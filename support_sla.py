"""Contract-specific clocks and monthly Integrator usage, independent of the RUB deposit."""
from datetime import date, datetime, time, timedelta, timezone
import json
from typing import Annotated, Literal

from fastapi import Cookie, HTTPException
from pydantic import BaseModel, Field

import team_management

MSK = timezone(timedelta(hours=3))
PRIORITY = {"urgent": 0, "high": 1, "normal": 2, "low": 3}
PLANS = {
    "standard": dict(name="Стандарт", fee=29900, quota=240, response=[480, 960, 1440, 1440],
                     start=[960, 1440, None, None]),
    "plus": dict(name="Плюс", fee=59900, quota=480, response=[120, 240, 480, 480],
                 start=[240, 480, 1200, None]),
    "pro": dict(name="Про", fee=119900, quota=960, response=[60, 120, 240, 240],
                start=[120, 240, 600, None]),
    "premium": dict(name="Премиум", fee=219900, quota=1920, response=None, start=None),
}
KINDS = {"diagnosis": "Диагностика", "consultation": "Консультация",
         "administration": "Администрирование", "update": "Плановое обновление"}
Month = Annotated[str, Field(pattern=r"^20[0-9]{2}-(0[1-9]|1[0-2])$")]
Minutes = Annotated[int, Field(strict=True, gt=0, le=60000)]


def migrate(conn):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS support_plans(
            id INTEGER PRIMARY KEY, client_key TEXT NOT NULL, month TEXT NOT NULL,
            terms TEXT NOT NULL, actor_id INTEGER NOT NULL, created_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS support_version ON support_plans(client_key,month,id);
        CREATE TABLE IF NOT EXISTS support_usage(
            entry_id INTEGER PRIMARY KEY REFERENCES time_entries(id) ON DELETE CASCADE,
            plan_id INTEGER NOT NULL REFERENCES support_plans(id), month TEXT NOT NULL,
            units INTEGER NOT NULL CHECK(units>0 AND units%15=0));
        CREATE INDEX IF NOT EXISTS support_period ON support_usage(plan_id,month);
        CREATE TABLE IF NOT EXISTS support_pauses(
            id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
            reason TEXT NOT NULL, started TEXT NOT NULL, ended TEXT);
        CREATE INDEX IF NOT EXISTS support_pause_ticket ON support_pauses(ticket_id,started);
        CREATE TABLE IF NOT EXISTS support_credits(
            client_key TEXT NOT NULL, month TEXT NOT NULL, units INTEGER NOT NULL,
            evidence TEXT NOT NULL, actor_id INTEGER NOT NULL, created_at TEXT NOT NULL,
            PRIMARY KEY(client_key,month));
    """)
    for table, fields in {
        "tickets": {"support_plan_id": "INTEGER REFERENCES support_plans(id)", "support_kind": "TEXT",
                    "start_due_at": "TEXT", "work_started_at": "TEXT", "sla_wait_since": "TEXT",
                    "sla_hold_until": "TEXT", "response_priority": "TEXT"},
        "invoices": {"support_month": "TEXT", "support_through": "TEXT"},
    }.items():
        existing = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}
        for name, spec in fields.items():
            if name not in existing:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {spec}")


def local(stamp):
    value = datetime.fromisoformat(stamp)
    return value.replace(tzinfo=value.tzinfo or timezone.utc).astimezone(MSK)


def month_of(stamp):
    return local(stamp).strftime("%Y-%m")


def next_month(month):
    return (date.fromisoformat(month + "-01") + timedelta(days=32)).strftime("%Y-%m")


def boundary(month):
    return datetime.fromisoformat(month + "-01").replace(tzinfo=MSK).astimezone(timezone.utc).isoformat()


def client_key(ticket):
    return f"org-{ticket['organization_id']}" if ticket["organization_id"] else f"user-{ticket['customer_id']}"


def version(conn, key, month):
    row = conn.execute("""SELECT * FROM support_plans WHERE client_key=? AND month<=?
                          ORDER BY month DESC,id DESC LIMIT 1""", (key, month)).fetchone()
    return dict(json.loads(row["terms"]), id=row["id"], since=row["month"]) if row else None


def active(conn, key, month):
    plan = version(conn, key, month)
    return plan if plan and plan["code"] != "off" else None


def workday(day, plan):
    return day.isoformat() in plan["workdays"] or (day.weekday() < 5 and day.isoformat() not in plan["holidays"])


def add_time(start, duration, plan, continuous=False):
    if continuous:
        return start + duration
    point = start.astimezone(MSK)
    while True:
        opening = datetime.combine(point.date(), time(9), MSK)
        closing = opening + timedelta(hours=10)
        if workday(point.date(), plan) and point < closing:
            point = max(point, opening)
            if point + duration <= closing:
                return point + duration
            duration -= closing - point
        point = opening + timedelta(days=1)


def deadline(ticket, plan, pauses, target, tolerance=False):
    """Shift by the union of pauses, preserving deadlines already missed."""
    priority = (ticket["response_priority"] if target == "response" else None) or ticket["priority"]
    minutes = plan[target][PRIORITY[priority]]
    if minutes is None:
        return None
    around_clock = priority == "urgent" and plan["continuous"]
    start = local(ticket["created_at"])
    duration = timedelta(minutes=minutes)
    if tolerance:
        duration += duration * 15 / 100
    due = add_time(start, duration, plan, around_clock)
    covered = start
    for span in pauses:
        begin = max(covered, local(span["started"]))
        if begin >= due:
            break
        if not span["ended"]:
            return None
        end = local(span["ended"])
        if end <= begin:
            continue
        if around_clock:
            due += end - begin
        else:
            # Only working time between the two instants was lost.
            while begin < end:
                opening = datetime.combine(begin.date(), time(9), MSK)
                if workday(begin.date(), plan):
                    delta = min(end, opening + timedelta(hours=10)) - max(begin, opening)
                    if delta > timedelta():
                        due = add_time(due, delta, plan)
                begin = opening + timedelta(days=1)
        covered = end
    return due.astimezone(timezone.utc).isoformat()


def clock_data(conn, ticket):
    plan = json.loads(conn.execute("SELECT terms FROM support_plans WHERE id=?",
                                   (ticket["support_plan_id"],)).fetchone()[0])
    pauses = conn.execute("SELECT * FROM support_pauses WHERE ticket_id=? ORDER BY started,id",
                          (ticket["id"],)).fetchall()
    return plan, pauses


def refresh(conn, tid):
    ticket = conn.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone()
    plan, pauses = clock_data(conn, ticket)
    response = ticket["response_due_at"] if ticket["first_staff_response_at"] else deadline(ticket, plan, pauses, "response")
    start = ticket["start_due_at"] if ticket["work_started_at"] else deadline(ticket, plan, pauses, "start")
    conn.execute("UPDATE tickets SET response_due_at=?,start_due_at=?,estimate_due_at=NULL WHERE id=?",
                 (response, start, tid))


def register(conn, tid):
    if not conn.execute("SELECT 1 FROM support_plans LIMIT 1").fetchone():
        return False
    ticket = conn.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone()
    if ticket["service_type"] in ("development", "new_development", "integration"):
        return False
    month = month_of(ticket["created_at"])
    plan = active(conn, client_key(ticket), month)
    if not plan:
        return False
    conn.execute("UPDATE tickets SET support_plan_id=? WHERE id=?", (plan["id"], tid))
    if balance(conn, plan, month)["remaining"] < 15:
        hold(conn, tid, ticket["created_at"], month)
    else:
        refresh(conn, tid)
    return True


def hold(conn, tid, stamp, month):
    until = boundary(next_month(month))
    conn.execute("INSERT INTO support_pauses(ticket_id,reason,started,ended) VALUES(?,'quota',?,?)",
                 (tid, stamp, until))
    conn.execute("UPDATE tickets SET sla_hold_until=? WHERE id=?", (until, tid))
    refresh(conn, tid)


def release_hold(conn, ticket, stamp):
    if not ticket["sla_hold_until"] or ticket["sla_hold_until"] <= stamp:
        return
    conn.execute("UPDATE support_pauses SET ended=? WHERE ticket_id=? AND reason='quota' AND ended>?",
                 (stamp, ticket["id"], stamp))
    conn.execute("UPDATE tickets SET sla_hold_until=NULL WHERE id=?", (ticket["id"],))
    refresh(conn, ticket["id"])


def waiting(conn, ticket, stamp, pause):
    if not ticket["support_plan_id"] or bool(ticket["sla_wait_since"]) == pause:
        return
    if pause:
        conn.execute("INSERT INTO support_pauses(ticket_id,reason,started) VALUES(?,'customer',?)",
                     (ticket["id"], stamp))
    else:
        conn.execute("UPDATE support_pauses SET ended=? WHERE ticket_id=? AND ended IS NULL",
                     (stamp, ticket["id"]))
    conn.execute("UPDATE tickets SET sla_wait_since=? WHERE id=?", (stamp if pause else None, ticket["id"]))
    refresh(conn, ticket["id"])


def respond(conn, ticket, stamp):
    if ticket["first_staff_response_at"] is None:
        if ticket["support_plan_id"] and ticket["sla_wait_since"] and not ticket["response_due_at"]:
            # An answer during a pause is timely. Freeze the due date at the time of this answer.
            plan, spans = clock_data(conn, ticket)
            spans = [dict(s, ended=s["ended"] or stamp) for s in spans]
            due = deadline(ticket, plan, spans, "response")
            conn.execute("UPDATE tickets SET response_due_at=? WHERE id=?", (due, ticket["id"]))
        conn.execute("""UPDATE tickets SET first_staff_response_at=?,response_priority=priority
                        WHERE id=? AND first_staff_response_at IS NULL""", (stamp, ticket["id"]))


def balance(conn, plan, month):
    used = conn.execute("SELECT COALESCE(SUM(units),0) FROM support_usage WHERE plan_id=? AND month=?",
                        (plan["id"], month)).fetchone()[0]
    credit = conn.execute("""SELECT c.units FROM support_credits c JOIN support_plans p
                             ON c.client_key=p.client_key WHERE p.id=? AND c.month=?""",
                          (plan["id"], month)).fetchone()
    credit = credit[0] if credit else 0
    return dict(used=used, credit=credit, remaining=plan["quota"] + credit - used)


def allowed(plan):
    return {k: v for k, v in KINDS.items()
            if (k != "update" or plan["code"] in ("pro", "premium"))
            and (k != "administration" or plan["code"] != "standard")}


def integrator(conn, uid):
    return "integrator" in team_management.function_codes(conn, uid) or bool(conn.execute(
        "SELECT 1 FROM users WHERE id=? AND team_role='integrator'", (uid,)).fetchone())


def emergency(ticket):
    return bool(ticket["support_kind"] and ticket["priority"] in ("high", "urgent"))


def units(minutes):
    return ((minutes + 14) // 15) * 15


def available(conn, ticket, month, needed=15):
    plan = active(conn, client_key(ticket), month)
    if not plan or ticket["support_kind"] not in allowed(plan):
        raise HTTPException(409, "Эти работы не входят в пакет выбранного месяца")
    if balance(conn, plan, month)["remaining"] < needed:
        raise HTTPException(409, "Недостаточно часов пакета. Перенесите работу или согласуйте отдельную платную заявку")
    return plan


def offer(conn, ticket, stamp, effort, data):
    if emergency(ticket):
        raise HTTPException(409, "Для аварийных работ в пакете можно сразу начать диагностику")
    if data.pm_effort_minutes or data.custom_amount_rub:
        raise HTTPException(422, "Часы PM и отдельную оплату оформите в другой заявке")
    available(conn, ticket, month_of(stamp), units(effort))
    return f"Из пакета Интегратора — до {units(effort)} мин. Без доплаты. " + data.client_note.strip()


def check_entry(conn, ticket, work_date, minutes, approved, stamp):
    if not integrator(conn, ticket["assignee_id"]):
        raise HTTPException(403, "В пакет входит только работа Интегратора")
    if work_date < local(ticket["created_at"]).date():
        raise HTTPException(422, "Работа по пакету не может предшествовать регистрации заявки")
    if ticket["status"] == "waiting" or ticket["sla_wait_since"]:
        raise HTTPException(409, "Сначала возобновите работу по заявке")
    if not emergency(ticket) or approved:
        spent = conn.execute("""SELECT COALESCE(SUM(s.units),0) FROM support_usage s
                                JOIN time_entries e ON e.id=s.entry_id WHERE e.ticket_id=?""", (ticket["id"],)).fetchone()[0]
        if spent + units(minutes) > units(approved):
            raise HTTPException(409, "С учётом шага 15 минут превышен согласованный объём")
    return available(conn, ticket, work_date.isoformat()[:7], units(minutes))


def post_entry(domain, conn, ticket, plan, entry_id, month, minutes, stamp):
    conn.execute("INSERT INTO support_usage VALUES(?,?,?,?)", (entry_id, plan["id"], month, units(minutes)))
    conn.execute("UPDATE tickets SET work_started_at=COALESCE(work_started_at,?) WHERE id=?", (stamp, ticket["id"]))
    if month != month_of(stamp) or balance(conn, plan, month)["remaining"] >= 15:
        return
    scope, params = domain.client_condition("org" if ticket["organization_id"] else "user",
                                            ticket["organization_id"] or ticket["customer_id"])
    for row in conn.execute(f"""SELECT id FROM tickets WHERE {scope} AND support_plan_id IS NOT NULL
                            AND status NOT IN ('done','closed') AND (support_kind IS NOT NULL OR NOT EXISTS
                            (SELECT 1 FROM estimates e WHERE e.ticket_id=tickets.id AND e.state='approved'
                             AND e.amount_rub>0))""", params).fetchall():
        hold(conn, row["id"], stamp, month)
    for recipient in domain.customer_decision_recipients(conn, ticket) | domain.dispatcher_ids(conn):
        domain.notify(conn, recipient, ticket["id"], "status",
                      "Пакет Интегратора исчерпан. SLA приостановлен. Согласуйте доплату или перенос на следующий месяц.")


def ticket_info(conn, ticket, staff, stamp):
    month = month_of(stamp)
    terms, _ = clock_data(conn, ticket)
    plan = active(conn, client_key(ticket), month)
    info = dict(name=terms["name"], level=PRIORITY[ticket["priority"]] + 1,
                kind=KINDS.get(ticket["support_kind"]), emergency=emergency(ticket),
                hold=bool(ticket["sla_hold_until"] and ticket["sla_hold_until"] > stamp))
    if ticket["support_kind"]:
        info["charged"] = conn.execute("""SELECT COALESCE(SUM(s.units),0) FROM support_usage s
            JOIN time_entries e ON e.id=s.entry_id WHERE e.ticket_id=?""", (ticket["id"],)).fetchone()[0]
    if staff:
        info.update(options=allowed(plan) if plan else {}, integrator=integrator(conn, ticket["assignee_id"]),
                    remaining=balance(conn, plan, month)["remaining"] if plan else 0)
    return info


class PlanInput(BaseModel):
    model_config = {"extra": "forbid"}
    code: Literal["standard", "plus", "pro", "premium", "off"]
    month: Month
    revision: int = 0
    fee: int | None = Field(default=None, strict=True, ge=219900, le=100000000)
    quota: int | None = Field(default=None, strict=True, ge=1920, le=60000, multiple_of=15)
    response: list[Minutes] | None = Field(default=None, min_length=4, max_length=4)
    start: list[Minutes | None] | None = Field(default=None, min_length=4, max_length=4)
    continuous: bool = False
    holidays: list[date] = Field(default_factory=list, max_length=366)
    workdays: list[date] = Field(default_factory=list, max_length=366)

    def terms(self):
        if self.code == "off":
            return {"code": "off", "name": "Без пакета"}
        plan = dict(PLANS[self.code], code=self.code, continuous=self.continuous,
                    holidays=sorted(set(map(str, self.holidays))), workdays=sorted(set(map(str, self.workdays))))
        if set(self.holidays) & set(self.workdays):
            raise HTTPException(422, "Одна дата указана как рабочая и выходная")
        if self.code == "premium":
            if not all((self.fee, self.quota, self.response, self.start)):
                raise HTTPException(422, "Укажите цену, лимит и сроки из индивидуальной спецификации")
            plan.update(fee=self.fee, quota=self.quota, response=self.response, start=self.start)
        elif self.continuous or any(x is not None for x in (self.fee, self.quota, self.response, self.start)):
            raise HTTPException(422, "Индивидуальные параметры доступны на Премиуме")
        return plan


class Coverage(BaseModel):
    kind: Literal["diagnosis", "consultation", "administration", "update"] | None


class Claim(BaseModel):
    month: Month
    received: date
    evidence: str = Field(min_length=3, max_length=1000)


def credit_percent(met, total):
    if total < 5 or met * 10 >= total * 9:
        return 0
    return 10 if met * 10 >= total * 8 else 20


def invoice_for(conn, client_type, client_id, month, through=None):
    where = "organization_id=?" if client_type == "org" else "customer_id=? AND organization_id IS NULL"
    return conn.execute(f"""SELECT id,number,status,support_month,support_through FROM invoices WHERE {where}
                           AND support_month<=? AND COALESCE(support_through,support_month)>=?
                           AND status!='cancelled'""", (client_id, through or month, month)).fetchone()


def annual_fee(plan):
    return (plan["fee"] * 108 + 5) // 10


def quote(conn, data, stamp):
    key = f"{data.client_type}-{data.client_id}"
    month = data.support_month
    current = month_of(stamp)
    terms = active(conn, key, month)
    if not terms or month > next_month(current):
        raise HTTPException(409, "Выберите месяц действующего договора")
    if data.support_revision is not None and data.support_revision != terms["id"]:
        raise HTTPException(409, "Условия изменились. Обновите расчёт")
    through = month
    amount = terms["fee"]
    if data.support_annual:
        if month < current:
            raise HTTPException(422, "Годовая оплата доступна только авансом")
        for _ in range(11):
            through = next_month(through)
        if version(conn, key, through)["id"] != terms["id"]:
            raise HTTPException(409, "В течение года запланирована смена тарифа. Уточните период счёта")
        amount = annual_fee(terms)
    if invoice_for(conn, data.client_type, data.client_id, month, through):
        raise HTTPException(409, "За этот период уже выставлен счёт за сопровождение")
    period = month if month == through else f"{month} — {through}, скидка 10%"
    return amount, through, f"Сопровождение LMS по тарифу «{terms['name']}» за {period}"


def report(domain, conn, client_type, client_id, month, user, stamp):
    staff = user["role"] != "customer"
    key = f"{client_type}-{client_id}"
    current = month_of(stamp)
    selected = version(conn, key, month)
    plan = selected if selected and selected["code"] != "off" else None
    data = dict(month=month, current=current, next=next_month(current), plan=plan)
    if staff:
        data.update(catalog=PLANS, revision=selected["id"] if selected else 0,
                    can_edit=month == next_month(current) or (month == current and not plan))
    dispatcher = user["role"] == "admin" or (staff and user["is_manager"])
    if dispatcher:
        deal = conn.execute("SELECT deal FROM monthly_deal_refs WHERE client_key=? AND month=?", (key, month)).fetchone()
        data["deal"] = deal[0] if deal else None
    if not plan:
        return data
    if not staff:
        data["plan"] = {k: plan[k] for k in ("name", "code", "fee", "quota", "response", "start", "continuous")}
    data.update(balance(conn, plan, month), annual_fee=annual_fee(plan))
    invoice = invoice_for(conn, client_type, client_id, month)
    data["invoice"] = dict(invoice) if invoice else None
    if invoice:
        data["can_edit"] = False
    where, params = domain.client_condition(client_type, client_id, "t.")
    rows = conn.execute(f"""SELECT t.*,i.payload,a.name AS assignee,COALESCE(s.spent,0) AS spent,
                e.state AS decision, e.effort_minutes AS estimate
        FROM tickets t LEFT JOIN ticket_intake i ON i.ticket_id=t.id
        LEFT JOIN users a ON t.assignee_id=a.id
        LEFT JOIN estimates e ON e.id=(SELECT id FROM estimates WHERE ticket_id=t.id ORDER BY version DESC LIMIT 1)
        LEFT JOIN (SELECT w.ticket_id, SUM(u.units) AS spent FROM support_usage u
                   JOIN time_entries w ON w.id=u.entry_id WHERE u.plan_id=? AND u.month=? GROUP BY w.ticket_id) s
                   ON s.ticket_id=t.id
        WHERE {where} AND t.support_plan_id IS NOT NULL AND
        ((t.created_at>=? AND t.created_at<?) OR s.spent IS NOT NULL OR
         (? AND t.status NOT IN ('closed','done') AND t.created_at<?))
        ORDER BY CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,t.id""",
        (plan["id"], month, *params, boundary(month), boundary(next_month(month)),
         current == month, boundary(month))).fetchall()
    met = total = pending = committed = proposed = 0
    visible = []
    for row in rows:
        priority = row["response_priority"] or row["priority"]
        eligible = row["support_kind"] and priority in ("urgent", "high") and month_of(row["created_at"]) == month
        result = None
        if eligible and staff:
            terms, pauses = clock_data(conn, row)
            response = row["first_staff_response_at"]
            if response:
                pauses = [dict(p, ended=min(p["ended"] or response, response))
                          for p in pauses if p["started"] < response]
            limit = deadline(row, terms, pauses, "response", tolerance=True)
            if not limit or (not response and stamp < limit):
                pending += 1
                result = "pending"
            else:
                total += 1
                success = bool(response and response < limit)
                met += int(success)
                result = "met" if success else "late"
        if not staff and (not row["support_kind"] or not domain.customer_can_view_ticket(conn, row, user)):
            continue
        item = dict(id=row["id"], title=row["title"], status=row["status"], level=PRIORITY[row["priority"]] + 1,
                    spent=row["spent"], kind=KINDS.get(row["support_kind"]))
        if staff:
            if row["support_kind"] and row["status"] not in ("done", "closed") and row["estimate"]:
                if row["decision"] == "approved":
                    consumed = conn.execute("""SELECT COALESCE(SUM(u.units),0) FROM support_usage u
                        JOIN time_entries e ON e.id=u.entry_id WHERE e.ticket_id=? AND u.month<=?""",
                        (row["id"], month)).fetchone()[0]
                    committed += max(0, units(row["estimate"]) - consumed)
                elif row["decision"] == "pending":
                    proposed += units(row["estimate"])
            if not dispatcher:
                try:
                    domain.ticket_for(conn, row["id"], user, write=False)
                except HTTPException as error:
                    if error.status_code != 404:
                        raise
                    continue
            intake = json.loads(row["payload"] or "{}") if dispatcher else {}
            item.update(assignee=row["assignee"], plan=intake.get("plan"), inputs=intake.get("inputs"),
                        decision=row["decision"], estimate=row["estimate"], response=result)
        elif row["decision"] == "pending":
            item["decision"] = "pending"
        visible.append(item)
    data["tickets"] = visible
    if staff:
        percent = credit_percent(met, total) if not pending else 0
        granted = conn.execute("SELECT units FROM support_credits WHERE client_key=? AND month=?",
                               (key, next_month(month))).fetchone()
        data.update(met=met, total=total, pending=pending, percent=percent, committed=committed, proposed=proposed,
                    can_claim=next_month(month) == current and bool(active(conn, key, current)),
                    suggested=plan["quota"] * percent // 100, granted=granted[0] if granted else 0)
    return data


def install_routes(app, domain):
    path = "/api/billing/support/{client_type}/{client_id}"

    @app.get(path)
    def read_plan(client_type: str, client_id: int, month: Month | None = None, desk_session: str | None = Cookie(None)):
        user = domain.current_user(desk_session)
        if user["role"] != "customer":
            domain.require_finance(user)
        with domain.db() as conn:
            conn.execute("BEGIN")
            if user["role"] == "customer":
                org = domain.customer_organization(conn, user["id"])
                own = ("org", org["id"]) if org else ("user", user["id"])
                if (client_type, client_id) != own:
                    raise HTTPException(403, "Доступен только ваш договор")
            domain.get_client_billing_info(conn, client_type, client_id)
            stamp = domain.now()
            return report(domain, conn, client_type, client_id, month or month_of(stamp), user, stamp)

    @app.put(path)
    def save_plan(client_type: str, client_id: int, data: PlanInput, desk_session: str | None = Cookie(None)):
        user = domain.current_user(desk_session)
        domain.require_finance(user, write=True)
        with domain.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            domain.get_client_billing_info(conn, client_type, client_id)
            if client_type == "user" and domain.customer_organization(conn, client_id):
                raise HTTPException(409, "Выберите договор организации")
            key = f"{client_type}-{client_id}"
            stamp = domain.now()
            current = month_of(stamp)
            existing = version(conn, key, data.month)
            if data.revision != (existing["id"] if existing else 0):
                raise HTTPException(409, "Условия изменились. Обновите страницу")
            if data.month != next_month(current) and (data.month != current or active(conn, key, current) or data.code == "off"):
                raise HTTPException(409, "Изменить действующий пакет можно с первого числа следующего месяца")
            if invoice_for(conn, client_type, client_id, data.month):
                raise HTTPException(409, "За месяц уже выставлен счёт за пакет")
            terms = data.terms()
            conn.execute("INSERT INTO support_plans(client_key,month,terms,actor_id,created_at) VALUES(?,?,?,?,?)",
                         (key, data.month, json.dumps(terms, ensure_ascii=False), user["id"], stamp))
            return {"ok": True}

    @app.post(path + "/credit")
    def grant_credit(client_type: str, client_id: int, data: Claim, desk_session: str | None = Cookie(None)):
        user = domain.current_user(desk_session)
        domain.require_finance(user, write=True)
        with domain.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            domain.get_client_billing_info(conn, client_type, client_id)
            stamp = domain.now()
            month = next_month(data.month)
            key = f"{client_type}-{client_id}"
            if month != month_of(stamp) or not active(conn, key, month):
                raise HTTPException(409, "Кредит доступен за прошлый месяц при действующем договоре")
            summary = report(domain, conn, client_type, client_id, data.month, user, stamp)
            if not summary.get("suggested") or summary["granted"]:
                raise HTTPException(409, "Нет основания для нового кредита")
            start = date.fromisoformat(month + "-01")
            days = (data.received - start).days
            if (days < 0 or data.received > local(stamp).date() or len(data.evidence.strip()) < 3 or
                    sum(workday(start + timedelta(days=n), summary["plan"]) for n in range(days+1)) > 10):
                raise HTTPException(422, "Проверьте основание и срок претензии в 10 рабочих дней")
            conn.execute("INSERT INTO support_credits VALUES(?,?,?,?,?,?)",
                         (key, month, summary["suggested"], data.model_dump_json(), user["id"], stamp))
            where, params = domain.client_condition(client_type, client_id)
            for t in conn.execute(f"SELECT id,sla_hold_until FROM tickets WHERE {where} AND sla_hold_until>?",
                                  (*params, stamp)).fetchall():
                release_hold(conn, t, stamp)
            return {"ok": True, "credit": summary["suggested"]}

    @app.put("/api/billing/support-ticket/{ticket_id}")
    def cover(ticket_id: int, data: Coverage, desk_session: str | None = Cookie(None)):
        user = domain.current_user(desk_session)
        domain.require_dispatcher(user)
        with domain.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            t = domain.ticket_for(conn, ticket_id, user)
            if not t["support_plan_id"] or t["status"] != "new" or t["act_invoice_id"] or domain.latest_estimate(conn, ticket_id):
                raise HTTPException(409, "Выберите способ расчёта до оценки и начала работ")
            if conn.execute("""SELECT 1 FROM time_entries WHERE ticket_id=? UNION ALL
                               SELECT 1 FROM service_entries WHERE ticket_id=? AND is_billable=1""",
                            (ticket_id, ticket_id)).fetchone():
                raise HTTPException(409, "По заявке уже учтена работа")
            stamp = domain.now()
            if data.kind:
                if t["service_type"] in ("new_development", "development", "integration"):
                    raise HTTPException(409, "Разработка и интеграции оплачиваются отдельно")
                if not integrator(conn, t["assignee_id"]):
                    raise HTTPException(409, "Назначьте сотрудника с функцией «Интегратор»")
                available(conn, dict(t, support_kind=data.kind), month_of(stamp))
            conn.execute("UPDATE tickets SET support_kind=?,updated_at=? WHERE id=?", (data.kind, stamp, ticket_id))
            conn.execute("""INSERT INTO ticket_events(ticket_id,actor_id,kind,old_value,new_value,created_at)
                            VALUES(?,?,'support',?,?,?)""",
                         (ticket_id, user["id"], t["support_kind"], data.kind or "separate", stamp))
            return {"ok": True}
