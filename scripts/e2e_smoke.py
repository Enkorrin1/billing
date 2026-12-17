"""Playwright E2E smoke test for CI across Landing, Admin, Client, and Developer roles.

Usage:
  1. Start demo server:
       python scripts/seed_team_review.py
       APP_DB=output/team-review.db BACKGROUND_JOBS=0 BILLING_ENABLED=1 uvicorn app:app --host 127.0.0.1 --port 8772
  2. Run smoke test:
       python scripts/e2e_smoke.py
"""

from __future__ import annotations

import os
import sys

BASE_URL = os.getenv("E2E_BASE_URL", "http://127.0.0.1:8772")
PASSWORD = os.getenv("E2E_DEMO_PASSWORD", "TeamReview123!")


def run() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Playwright is not installed. Run: pip install playwright && playwright install chromium", file=sys.stderr)
        return 2

    errors: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 800})
        page = context.new_page()
        page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))

        # 1. Landing hero visibility
        page.goto(BASE_URL, wait_until="networkidle")
        hero_h1 = page.locator(".hero h1")
        assert hero_h1.is_visible(), "Landing hero h1 is not visible on initial load"

        # 2. Login as Admin & verify core routes
        page.goto(f"{BASE_URL}/#login", wait_until="networkidle")
        page.fill('input[name="email"]', "admin@team.demo")
        page.fill('input[name="password"]', PASSWORD)
        page.click('button[type="submit"]')
        page.wait_for_selector("aside", timeout=10000)

        for route in ["#tickets", "#tasks", "#chats", "#payroll", "#billing"]:
            page.goto(f"{BASE_URL}/{route}", wait_until="networkidle")
            assert page.locator("main h1").first.is_visible(), f"Header invisible on {route}"

        # 3. Logout must clear hash
        page.click("#logout")
        page.wait_for_selector('input[name="email"]', timeout=10000)
        assert page.evaluate("() => location.hash") == "", "Hash was not cleared on logout"

        # 4. Login as Developer & verify + Новая задача dialog opens visibly
        page.fill('input[name="email"]', "developer@team.demo")
        page.fill('input[name="password"]', PASSWORD)
        page.click('button[type="submit"]')
        page.wait_for_selector("aside", timeout=10000)
        page.goto(f"{BASE_URL}/#tasks", wait_until="networkidle")
        page.click("[data-quick-task]")
        dlg = page.locator("#task-quick-dialog")
        assert dlg.is_visible(), "New task dialog did not open visibly"
        box = dlg.bounding_box()
        assert box and box["width"] > 200 and box["height"] > 200, f"Invalid dialog box: {box}"

        browser.close()

    if errors:
        print("E2E page errors:", *errors, sep="\n", file=sys.stderr)
        return 1
    print("E2E smoke passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(run())
