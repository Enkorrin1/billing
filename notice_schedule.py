"""Personal delivery windows and durable, per-recipient notification digests."""
import html
import json
import time
from datetime import date, datetime, timezone
from functools import lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

from fastapi import HTTPException
from pydantic import BaseModel, Field, StrictInt, model_validator


class Schedule(BaseModel):
    model_config = {"extra": "forbid"}
    enabled: bool = Field(default=False, strict=True)
    immediate: list[str] = Field(default_factory=list, max_length=32)
    zone: str = Field(default="Europe/Minsk", max_length=80)
    days: list[StrictInt] = Field(default_factory=lambda: list(range(5)), min_length=1, max_length=7)
    start: str = Field(default="09:00", pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    end: str = Field(default="18:00", pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")

    @model_validator(mode="after")
    def check_window(self):
        if len(set(self.days)) != len(self.days) or not set(self.days) <= set(range(7)):
            raise ValueError("Выберите рабочие дни")
        if self.start == self.end:
            raise ValueError("Укажите разное время начала и окончания")
        try:
            ZoneInfo(self.zone)
        except (ValueError, ZoneInfoNotFoundError):
            raise ValueError("Неизвестный часовой пояс") from None
        return self

    def includes(self, instant):
        if not self.enabled:
            return True
        local = instant.astimezone(ZoneInfo(self.zone))
        day, clock = local.weekday(), local.strftime("%H:%M")
        if self.start < self.end:
            return day in self.days and self.start <= clock < self.end
        # The weekday of an overnight shift is its start day.
        return ((day in self.days and clock >= self.start) or
                ((day - 1) % 7 in self.days and clock < self.end))


@lru_cache(maxsize=1)
def zones():
    return sorted(available_timezones() - {"localtime", "Factory"})


def init(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS notice_schedules(
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            settings TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS held_notices(
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            channel TEXT NOT NULL, item TEXT NOT NULL,
            PRIMARY KEY(user_id,channel,item));
        CREATE TABLE IF NOT EXISTS notice_briefs(
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL, items TEXT NOT NULL);
    """)


def schedule(conn, uid):
    row = conn.execute("SELECT settings FROM notice_schedules WHERE user_id=?", (uid,)).fetchone()
    return Schedule.model_validate_json(row[0]) if row else Schedule()


def quiet(conn, uid, at=None):
    return not schedule(conn, uid).includes(at or datetime.now(timezone.utc))


def bypass(conn, domain, uid, target, rid, kind, reminder=None, rules=None):
    if rules is None:
        rules = schedule(conn, uid).immediate
    if not rules or not kind:
        return False
    if domain.notice_group(kind, reminder) in rules or (kind in ("sla_soon", "sla_overdue") and kind in rules):
        return True
    return bool(target == "ticket" and "critical" in rules and conn.execute(
        "SELECT 1 FROM tickets WHERE id=? AND priority='urgent'", (rid,)).fetchone())


def store(conn, uid, channel, items):
    conn.executemany("INSERT OR IGNORE INTO held_notices(user_id,channel,item) VALUES(?,?,?)",
                     [(uid, channel, json.dumps(item, sort_keys=True)) for item in items])


def connected(conn, domain, user):
    channels = {"banner", "push"}
    if domain.mailer.enabled() and domain.email_preferences(conn, user)["notify"]:
        channels.add("email")
    channels.update(r[0] for r in conn.execute("""SELECT l.provider FROM bot_links l
        JOIN bot_preferences p ON l.user_id=p.user_id WHERE l.user_id=? AND l.enabled=1
        AND (p.channel=l.provider OR p.channel='both')""", (user["id"],)))
    return channels


def defer(conn, domain, uid, target, notification_id, kind, reminder, *, local=False, at=None):
    if not quiet(conn, uid, at):
        return False
    user = conn.execute("SELECT * FROM users WHERE id=? AND active=1", (uid,)).fetchone()
    if user:
        channels = {"banner"} if local else connected(conn, domain, user)
        table = "notifications" if target == "ticket" else "chat_notifications"
        rid = conn.execute(f"SELECT {target}_id FROM {table} WHERE id=?", (notification_id,)).fetchone()[0]
        if bypass(conn, domain, uid, target, rid, kind, reminder):
            return False
        item = {"target": target, "record": rid, "id": notification_id, "reminder": reminder}
        for channel in channels.intersection(domain.notice_routes(conn, uid, kind, reminder)):
            store(conn, uid, channel, [item])
    return True


def service_event(conn, uid, kind, title, text, week=None, at=None):
    if not quiet(conn, uid, at):
        return False
    item = {"target": "service", "kind": kind, "title": title, "text": text, "week": week}
    for channel in ("banner", "push"):
        store(conn, uid, channel, [item])
    if kind == "balance_low":
        store(conn, uid, "email", [item])
    return True


def resolve(conn, domain, user, channel, items):
    """Fetch content at delivery time. Only references are stored overnight."""
    groups = {}
    for item in items:
        target = item["target"]
        if target == "service":
            if item["kind"] == "balance_low":
                status = domain.productivity.balance_status(domain, conn, user)
                if not status.get("visible") or not status.get("low"):
                    continue
            elif domain.productivity.week_minutes(conn, user["id"], date.fromisoformat(item["week"])):
                continue
            groups[("service", item["kind"])] = dict(target=target, id=item["kind"], title=item["title"],
                                                     text=item["text"], count=1)
            continue
        table = "notifications" if target == "ticket" else "chat_notifications"
        row = conn.execute(f"SELECT * FROM {table} WHERE id=? AND user_id=? AND read_at IS NULL",
                           (item["id"], user["id"])).fetchone()
        if not row:
            continue
        rid = row[target + "_id"]
        if rid != item["record"]:
            continue
        try:
            record = (domain.ticket_for(conn, rid, user, write=False) if target == "ticket"
                      else domain.chat_for(conn, rid, user))
        except HTTPException as error:
            if error.status_code in (403, 404):
                continue
            raise
        event = {"kind": row["kind"], "reminder": item.get("reminder")}
        if not domain.valid_notice(conn, user, target, record, event, channel):
            continue
        title = (f"№{rid} · {record['title']}" if target == "ticket"
                 else "Общий чат · " + record["customer_name"])
        key = (target, rid)
        group = groups.setdefault(key, dict(target=target, id=rid, title=title, count=0))
        group["count"] += 1
        detail = domain.snippet(domain.customer_notification_text(row["text"], user), 160)
        details = group.setdefault("details", [])
        if detail not in details:
            details.append(detail)
        group["text"] = " · ".join(details[-3:])
        if len(details) > 3:
            group["text"] += f" · ещё {len(details)-3}"
    for group in groups.values():
        group.pop("details", None)
    return list(groups.values())


def summary(groups):
    return f"Сводка за время отсутствия · событий: {sum(g['count'] for g in groups)}"


def lines(groups):
    return [f"{g['title']} ({g['count']}) — {g['text']}" for g in groups]


def email(conn, domain, user, items):
    groups = resolve(conn, domain, user, "email", items)
    if not groups:
        return None
    title = summary(groups)
    url = domain.public_base() + "/#chats"
    text = "\n\n".join([title, *lines(groups), url])
    content = "".join(f"<p>{html.escape(s)}</p>" for s in lines(groups))
    return domain.mailer.build([user["email"]], title, text,
                               domain.email_layout(title, content, [("Открыть центр коммуникаций", url)]))


def bot_message(groups, url):
    # Stay within one bot message even after a long absence.
    text = summary(groups)
    for i, line in enumerate(lines(groups)):
        if len(text) + len(line) > 1600:
            text += f"\nЕщё веток: {len(groups)-i}"
            break
        text += "\n\n" + line
    return {"text": text, "buttons": [[{"text": "Открыть в кабинете", "url": url + "/#chats"}]]}


def flush_user(conn, domain, user, at):
    uid = user["id"]
    rows = conn.execute("SELECT channel,item FROM held_notices WHERE user_id=? ORDER BY rowid", (uid,)).fetchall()
    batches = {}
    for row in rows:
        batches.setdefault(row["channel"], []).append(json.loads(row["item"]))
    # Repeat intervals start when the held reminder is released, not on Friday night.
    for target, rid, kind, ref in {(item["target"], item["record"], *item["reminder"][:2])
                                   for batch in batches.values() for item in batch if item.get("reminder")}:
        table = "customer_reminders" if target == "ticket" else "chat_reminders"
        conn.execute(f"""UPDATE {table} SET last_sent_at=? WHERE user_id=? AND {target}_id=?
                         AND kind=? AND ref_id=? AND last_sent_at<?""",
                     (at.isoformat(), uid, rid, kind, ref, at.isoformat()))
    alerts = {}
    for channel in connected(conn, domain, user).intersection(batches):
        items = batches[channel]
        groups = resolve(conn, domain, user, channel, items)
        if not groups:
            continue
        if channel == "banner":
            conn.execute("""INSERT OR REPLACE INTO notice_briefs(user_id,created_at,items)
                            VALUES(?,?,?)""", (uid, at.isoformat(), json.dumps(items)))
            alerts["banner"] = summary(groups)
        elif channel == "push":
            alerts["push"] = summary(groups)
        elif channel == "email":
            conn.execute("""INSERT INTO email_outbox(user_id,to_addr,kind,payload,available_at,created_at)
                VALUES(?,?,'notice_summary',?,?,?)""",
                (uid, user["email"], json.dumps({"items":items}), time.time(), at.isoformat()))
        else:
            link = conn.execute("SELECT * FROM bot_links WHERE user_id=? AND provider=? AND enabled=1",
                                (uid, channel)).fetchone()
            if link:
                domain.bot_engine.queue(conn, link, "", notification=True, notice={"items": items})
    conn.execute("DELETE FROM held_notices WHERE user_id=?", (uid,))
    return alerts


def flush(domain, at=None):
    at = at or datetime.now(timezone.utc)
    with domain.db(sync_billing=False) as conn:
        ids = [r[0] for r in conn.execute("SELECT DISTINCT user_id FROM held_notices")
               if not quiet(conn, r[0], at)]
    for uid in ids:
        with domain.db(sync_billing=False) as conn:
            conn.execute("BEGIN IMMEDIATE")
            user = conn.execute("SELECT * FROM users WHERE id=? AND active=1", (uid,)).fetchone()
            if not user or quiet(conn, uid, at):
                continue
            alerts = flush_user(conn, domain, user, at)
        if alerts:
            domain.realtime_bus.publish(uid, {"type": "notification", "kind": "notice_summary",
                "text": alerts.get("banner") or alerts["push"], "banner": "banner" in alerts, "push": "push" in alerts})
            if "push" in alerts:
                domain.web_push.enqueue(uid, {"title": "EdVion Desk", "body": alerts["push"],
                                              "url": "/#chats", "tag": "notice-summary"})
