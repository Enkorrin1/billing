"""Run with python scripts/e2e_billing_cycle.py and Chrome installed.

Uses the local 10-account preview fixture (including outstanding 9000 RUB
invoice). All mutations are confined to an ephemeral SQLite backup.
"""

from contextlib import closing, contextmanager
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
import time

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def isolated_server():
    source = ROOT / "output/local-demo/preview.db"
    with tempfile.TemporaryDirectory() as tmp:
        target = Path(tmp) / "cycle.db"
        with (
            closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as src,
            closing(sqlite3.connect(target)) as dst,
        ):
            src.backup(dst)
            dst.execute("DELETE FROM sessions")
            developer_id = dst.execute(
                "SELECT id FROM users WHERE email='developer@team.demo'"
            ).fetchone()[0]
            dst.commit()
        env = dict(
            os.environ,
            APP_DB=str(target),
            APP_SECURE_COOKIE="0",
            BACKGROUND_JOBS="0",
            BILLING_ENABLED="1",
            EMAIL_BACKEND="file",
            SMTP_HOST="",
        )
        log = Path(tmp) / "server.log"
        with (
            log.open("wb") as stream,
            subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "app:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    "0",
                    "--no-access-log",
                ],
                cwd=ROOT,
                env=env,
                stderr=stream,
            ) as server,
        ):
            try:
                for _ in range(300):
                    text = log.read_text(encoding="utf8", errors="replace")
                    match = re.search(
                        r"Uvicorn running on (http://127[.]0[.]0[.]1:[0-9]+)", text
                    )
                    if server.poll() is not None:
                        break
                    if match:
                        yield match.group(1), str(developer_id)
                        return
                    time.sleep(0.1)
                raise RuntimeError(text)
            finally:
                if server.poll() is None:
                    server.terminate()


def run(base, developer_id, b):
    errors = []

    def login(role):
        p = b.new_page(
            viewport=dict(width=375 if role == "client" else 1366, height=850),
            reduced_motion="reduce",
        )
        p.set_default_timeout(10000)
        p.set_default_navigation_timeout(30000)
        p.on("dialog", lambda dialog: dialog.accept())
        p.on("pageerror", lambda e: errors.append(str(e)) or print(role, e))
        assert p.request.post(
            base + "/api/login",
            data=dict(email=role + "@team.demo", password="TeamReview123!"),
        ).ok
        return p

    def visit(p, path=None):
        p.goto(
            base + "/#" + (path or "ticket/" + str(tid)), wait_until="domcontentloaded"
        )
        if not path:
            p.wait_for_selector("#pin-ticket")

    def step(p, selector, url, method="POST", twice=False):
        if twice:
            p.click(selector)
        with p.expect_response(
            lambda r: r.url.endswith(url) and r.request.method == method
        ) as res:
            p.click(selector)
        print(url, res.value.status)
        assert res.value.ok, res.value.text()
        p.wait_for_timeout(300)
        return res.value.json()

    def balance():
        j = c.request.get(base + "/api/billing/overview").json()
        vals = [
            j[k] for k in ("balance_rub", "held_rub", "available_rub", "unbilled_rub")
        ]
        print("balance", vals)
        return vals

    c = login("client")
    before = balance()
    visit(c, "new")
    c.fill(
        "#ticket-form [name=title]", "Проверка формы оплаты " + str(int(time.time()))
    )
    c.fill(
        "#ticket-form [name=description]",
        "Проверить отправку формы и обновить текст кнопки на странице заказа.",
    )
    topic = c.locator("#ticket-form [name=service_topic]")
    if topic.is_visible():
        topic.fill("Интернет-магазин")
    ticket = step(c, "#ticket-form > button.primary", "/tickets")
    tid = ticket["id"]
    print("ticket", tid)
    m = login("manager")
    visit(m)
    m.select_option("#assignee-specialty", "")
    with m.expect_response(lambda r: r.url.endswith("/assignee")) as res:
        m.select_option("#assignee", developer_id)
    assert res.value.ok
    d = login("developer")
    visit(d)

    def estimate():
        d.fill("#estimate-form [name=effort_hours]", "1")
        d.fill("#estimate-form [name=minutes]", "15")
        d.fill("#estimate-form [name=note]", "Обновить кнопку и проверить форму")
        step(d, "#estimate-form button.primary", "/estimates")

    estimate()

    pm = login("pm")
    visit(pm, "dashboard")
    pm.locator(".desk-row").filter(has_text=f"№{tid} ·").filter(
        has_text="Проверьте оценку"
    ).first.click()
    pm.click("#pm-reject-estimate")
    pm.fill("#pm-reject-form textarea", "Уточните объём работ")
    step(pm, "#pm-reject-form button.primary", "/pm-review")
    d.reload()
    estimate()

    def review():
        visit(pm, "chats")
        pm.click("[data-inbox-section=approvals]")
        pm.click(f'[data-ticket-chat="{tid}"]')
        pm.fill("#pm-review-form [name=client_note]", "Обновление и проверка кнопки")
        pm.fill("#pm-review-form [name=custom_amount_rub]", "3713")
        step(pm, "#pm-review-form button.primary", "/pm-review")

    review()

    c.reload()
    c.click("#revise-estimate")
    c.fill("#revision-form [name=comment]", "Уточните, входит ли тестирование")
    step(c, "#revision-form button.primary", "/estimates/decision")
    assert balance() == before
    d.reload()
    estimate()
    review()
    c.reload()
    step(c, "#approve-estimate", "/estimates/decision")
    assert balance() == [before[0], before[1] + 3713, before[2] - 3713, before[3]]
    visit(d, "chats")
    d.click('[data-inbox-section="tickets"]')
    d.click(f'[data-ticket-chat="{tid}"]')
    d.wait_for_selector("#open-ticket-card")
    if d.locator("[data-ticket-status=working]").count():
        step(d, "[data-ticket-status=working]", "/status", "PATCH")
    d.click("#go-to-time")
    d.fill("#time-entry-form [name=minutes]", "40")
    d.fill("#time-entry-form [name=note]", "Обновил подпись и проверил форму")
    step(d, "#time-entry-form button.primary", "/time-entries")
    step(d, "[data-ticket-status=done]", "/status", "PATCH")
    balance()
    c.reload()
    c.click("#return-work")
    c.fill("#return-form [name=comment]", "Проверьте ещё на мобильном")
    step(c, "#return-form button.primary", "/acceptance")
    visit(d)
    d.fill("#time-entry-form [name=minutes]", "20")
    d.fill("#time-entry-form [name=note]", "Проверил на телефоне")
    step(d, "#time-entry-form button.primary", "/time-entries")
    step(d, "[data-ticket-status=done]", "/status", "PATCH")
    c.reload()
    step(c, "#accept-work", "/acceptance")
    balance()
    f = login("fin")
    visit(f, "billing")
    f.click("#btn-create-act")
    key = (
        f.locator("#act-client-select option")
        .filter(has_text="Северная")
        .first.get_attribute("value")
    )
    f.select_option("#act-client-select", key)
    f.wait_for_selector("#act-submit-btn:enabled")
    f.locator("#act-select-all").click()
    if f.locator(".act-ticket-cb:checked").count():
        f.locator("#act-select-all").click()
    f.check("#act-cb-" + str(tid))
    assert f.locator(".act-ticket-cb:checked").evaluate_all(
        "els=>els.map(e=>e.value)"
    ) == [str(tid)]
    act = step(f, "#act-submit-btn", "/billing/invoices")
    print(act["id"], act["total_rub"])
    balance()
    assert act["total_rub"] == 3713
    assert balance() == [before[0] - 3713, before[1], before[2] - 3713, before[3]]
    f.click("#invoice-from-act")
    assert (
        f.input_value("#inv-hours") == "3713"
        and f.input_value("#inv-client-select") == key
    )
    inv = step(f, "#inv-submit-btn", "/billing/invoices")
    assert inv["total_rub"] == 3713
    visit(c, "billing")
    row = c.locator(".billing-table tbody tr").filter(has_text=inv["number"])
    row.wait_for()
    assert not row.locator("[data-mark-paid]").count()
    assert c.request.get(base + f"/api/billing/invoices/{inv['id']}/print").ok
    other = login("alpha")
    assert other.request.get(base + f"/api/billing/invoices/{inv['id']}").status == 403
    step(
        f,
        f"[data-mark-signed='{act['id']}']",
        f"/invoices/{act['id']}/status",
        "PATCH",
        True,
    )
    step(
        f,
        f"[data-mark-paid='{inv['id']}']",
        f"/invoices/{inv['id']}/status",
        "PATCH",
        True,
    )
    assert balance() == before
    assert f.request.patch(
        base + f"/api/billing/invoices/{inv['id']}/status", data={"status": "paid"}
    ).ok
    assert balance() == before
    c.reload()
    row.wait_for()
    assert "Оплачен" in row.inner_text()
    c.click("[data-billing-jump=tx]")
    c.wait_for_timeout(300)
    c.locator(".billing-table tbody tr").filter(has_text=inv["number"]).first.wait_for()

    c.click("#btn-pay-debt")
    c.fill("#cust-amount", "9000")
    c.wait_for_selector("#cust-inv-preview a")
    c.fill("#cust-amount", "1876")
    assert not c.locator("#cust-inv-preview a").count()
    new = step(c, "#cust-invoice-form button.primary", "/billing/invoices")
    c.locator("section.billing-formula").filter(has_text=new["number"]).wait_for()
    assert balance() == before
    limited = login("viewer")
    visit(limited, "ticket/" + str(tid))
    limited.click("#ticket-list-return")
    limited.wait_for_selector("#ticket-search")
    assert not errors, errors
    print("OK")


if __name__ == "__main__":
    with isolated_server() as (base_url, dev_id), sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        try:
            run(base_url, dev_id, browser)
        finally:
            browser.close()
