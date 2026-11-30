"""Browser system test for the EWMP Portal (41 checks across the three roles).

Run the app first on a seeded database, then:
    pip install playwright && playwright install chromium
    EWMP_URL=http://localhost:4000 python3 tests/e2e/ui_test.py
Screenshots are written to EWMP_SHOTS (default: tests/e2e/screenshots).
"""
import asyncio, sys, json, os, urllib.request, time
from playwright.async_api import async_playwright
try:  # optional: serve web fonts locally when the machine has no internet access
    from fontroute import install
except ImportError:
    async def install(ctx):
        return None
U = os.environ.get("EWMP_URL", "http://localhost:4000").rstrip("/")
S = os.environ.get("EWMP_SHOTS", os.path.join(os.path.dirname(os.path.abspath(__file__)), "screenshots"))
os.makedirs(S, exist_ok=True)
results = []
def ok(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS  " if cond else "FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""), flush=True)

def api(method, path, token=None, body=None):
    req = urllib.request.Request(U + "/api" + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"content-type": "application/json", **({"authorization": "Bearer " + token} if token else {})})
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"null")

async def main():
    admin = api("POST", "/auth/login", None, {"email": "admin@ewmp.test", "password": "ewmp1234"})[1]["token"]
    meta = api("GET", "/meta", admin)[1]
    head = api("POST", "/auth/login", None, {"email": "head.fet@ewmp.test", "password": "ewmp1234"})[1]
    prog = next(p for p in meta["study_programs"] if p["faculty_id"] == head["user"]["faculty_id"])
    email = f"ui.{int(time.time())}@ewmp.test"
    st, _ = api("POST", "/admin/users", admin, {"role": "lecturer", "name": "Uli Tester", "email": email, "password": "ewmp1234", "study_program": prog["name"]})
    assert st == 201

    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1.5)
        await install(ctx)
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.dismiss()))

        async def login(em, pw="ewmp1234"):
            await pg.goto(U); await pg.evaluate("localStorage.clear()"); await pg.goto(U); await pg.wait_for_selector("#em")
            await pg.fill("#em", em); await pg.fill("#pw", pw); await pg.click("form button.btn-primary"); await pg.wait_for_selector(".sidebar", timeout=8000)

        # ---------- A. password eye on the login page, repeatedly, also after clicking away
        await pg.goto(U); await pg.wait_for_selector("#pw")
        await pg.fill("#pw", "secret123")
        seq = []
        for i in range(4):
            await pg.click(".pw-toggle"); seq.append(await pg.get_attribute("#pw", "type"))
            await pg.click("#em")  # blur the password field in between
        ok("Login: show/hide password works every time, even after clicking away", seq == ["text", "password", "text", "password"], str(seq))
        await pg.click(".pw-toggle"); await pg.screenshot(path=f"{S}/01-login-eye.png")

        # ---------- C. number limits in the activity form
        await login(email)
        await pg.goto(U + "/my-ewmp?semester=Fall"); await pg.wait_for_selector("text=No activities yet")
        await pg.get_by_role("button", name="Add activity").first.click(); await pg.wait_for_selector(".modal")
        await pg.select_option("#cat", label="Teaching")
        opts = await pg.eval_on_selector_all("#sub option", "os=>os.map(o=>o.textContent)")
        course = next(o for o in opts if "Lecture" in o or "Course" in o or "Teaching" in o) if any(("Lecture" in o or "Course" in o) for o in opts) else opts[1]
        await pg.select_option("#sub", label=course)
        await pg.wait_for_selector("#course_sks")
        await pg.fill("#desc", "Software Engineering, class A")
        await pg.click("#students"); await pg.keyboard.type("-25")
        ok("Activity form: a minus sign cannot be typed", await pg.input_value("#students") == "25", await pg.input_value("#students"))
        await pg.click("#course_sks"); await pg.keyboard.type("1e9")
        ok("Activity form: 'e' (for 1e9) cannot be typed", await pg.input_value("#course_sks") == "19", await pg.input_value("#course_sks"))
        await pg.fill("#students", "999999")
        await pg.wait_for_timeout(200)
        msg = await pg.locator(".field-error").all_inner_texts()
        save = pg.locator(".modal-foot .btn-primary")
        ok("Activity form: huge values show a message under the field", any("more than 1000" in m for m in msg) and any("more than 12" in m for m in msg), str(msg))
        ok("Activity form: cannot save while a value is out of range", await save.is_disabled())
        ok("Activity form: no credit is shown for invalid numbers", await pg.locator(".calc-credit").count() == 0)
        await pg.screenshot(path=f"{S}/02-number-limits.png")
        await pg.fill("#course_sks", "3"); await pg.fill("#students", "20.5"); await pg.wait_for_timeout(150)
        ok("Activity form: students must be a whole number", "20.5" != await pg.input_value("#students") or any("whole number" in m for m in await pg.locator(".field-error").all_inner_texts()))
        await pg.fill("#students", "30"); await pg.fill("#meetings_lecturer", "20"); await pg.fill("#meetings_all", "14"); await pg.wait_for_timeout(150)
        ok("Activity form: meetings taught cannot exceed total meetings", any("total meetings" in m for m in await pg.locator(".field-error").all_inner_texts()))
        await pg.fill("#meetings_lecturer", "14"); await pg.fill("#ev", "javascript:alert(1)"); await pg.wait_for_timeout(150)
        ok("Activity form: unsafe evidence link is refused", await save.is_disabled())
        await pg.fill("#ev", "https://drive.google.com/file/d/abc"); await pg.wait_for_timeout(200)
        ok("Activity form: valid values can be saved and show a credit", (not await save.is_disabled()) and await pg.locator(".calc-credit").count() == 1)
        await save.click(); await pg.wait_for_selector("table.t tbody tr")
        ok("Activity saved", await pg.locator("table.t tbody tr").count() == 1)

        # ---------- D. withdraw after submitting
        await pg.get_by_role("button", name="Submit for review").click(); await pg.wait_for_selector(".modal")
        await pg.locator(".modal-foot .btn-primary").click(); await pg.wait_for_selector("text=Withdraw to edit")
        ok("After submitting: a 'Withdraw to edit' button is offered", True)
        ok("After submitting: form is locked (no Add activity button)", await pg.get_by_role("button", name="Add activity").count() == 0)
        await pg.screenshot(path=f"{S}/03-withdraw-button.png")
        await pg.get_by_role("button", name="Withdraw to edit").click(); await pg.wait_for_selector(".modal")
        await pg.screenshot(path=f"{S}/04-withdraw-confirm.png")
        await pg.locator(".modal-foot .btn-primary").click(); await pg.wait_for_selector("text=Submit for review")
        ok("Withdraw: form is a draft again and can be edited", await pg.get_by_role("button", name="Add activity").count() >= 1 and await pg.locator(".pill.draft").count() >= 1)
        # delete dialog is the designed one
        await pg.locator('button[aria-label="Delete activity"]').click(); await pg.wait_for_selector(".modal")
        ok("Delete uses the in-app confirm dialog", "Delete this activity?" in await pg.locator(".modal-head").inner_text())
        await pg.locator(".modal-foot .btn").first.click()
        await pg.get_by_role("button", name="Submit for review").click(); await pg.locator(".modal-foot .btn-primary").click(); await pg.wait_for_selector("text=Withdraw to edit")

        # ---------- E. head approves, takes it back; then full approval; admin reopens
        await login("head.fet@ewmp.test")
        await pg.goto(U + "/review"); await pg.wait_for_selector("table.t")
        await pg.locator("tr.click", has_text="Uli Tester").click(); await pg.wait_for_selector("text=Your decision")
        ret = pg.get_by_role("button", name="Return for revision")
        ok("Review: 'Return' is disabled until a comment is written, with a hint", await ret.is_disabled() and await pg.locator("text=Write a comment to enable").count() == 1)
        await pg.get_by_role("button", name="Approve").click(); await pg.wait_for_selector("text=Changed your mind?")
        ok("Head: can still return the form after approving (before the Admin acts)", True)
        await pg.screenshot(path=f"{S}/05-head-take-back.png")
        await pg.get_by_role("button", name="Return for revision").click(); await pg.wait_for_selector(".modal")
        ok("Head take-back: reason is required", await pg.locator(".modal-foot .btn-danger-solid").is_disabled())
        await pg.fill("#bn", "Please add the second class."); await pg.locator(".modal-foot .btn-danger-solid").click(); await pg.wait_for_selector(".pill.returned")
        ok("Head take-back: form is returned to the lecturer", True)

        await login(email)
        await pg.goto(U + "/my-ewmp?semester=Fall"); await pg.wait_for_selector("text=Returned by the Head of Faculty")
        ok("Lecturer sees the Head's comment", await pg.locator("text=Please add the second class.").count() >= 1)
        await pg.get_by_role("button", name="Resubmit for review").click(); await pg.locator(".modal-foot .btn-primary").click(); await pg.wait_for_selector("text=Withdraw to edit")
        await login("head.fet@ewmp.test"); await pg.goto(U + "/review"); await pg.locator("tr.click", has_text="Uli Tester").click(); await pg.wait_for_selector("text=Your decision")
        await pg.get_by_role("button", name="Approve").click(); await pg.wait_for_selector("text=Changed your mind?")
        await login("admin@ewmp.test"); await pg.goto(U + "/review"); await pg.wait_for_selector("table.t")
        await pg.locator("tr.click", has_text="Uli Tester").click(); await pg.wait_for_selector("text=Your decision")
        await pg.get_by_role("button", name="Final approve").click(); await pg.wait_for_selector("text=Found a mistake after approval?")
        ok("Admin: a final approved form shows 'Reopen for revision'", True)
        await pg.screenshot(path=f"{S}/06-admin-reopen-panel.png")

        # ---------- F. feedback form on this final approved form
        await pg.select_option("#fps", ""); await pg.fill("#fs", "Solid teaching load.")
        await pg.get_by_role("button", name="Send feedback").click(); await pg.wait_for_timeout(300)
        ok("Feedback: cannot be sent without a semester", await pg.locator("text=Choose the semester and the academic year.").count() == 1 and await pg.locator("text=Your feedback").count() == 0)
        await pg.screenshot(path=f"{S}/07-feedback-required.png")
        await pg.select_option("#fps", "Spring"); await pg.select_option("#fpy", ""); await pg.get_by_role("button", name="Send feedback").click(); await pg.wait_for_timeout(300)
        ok("Feedback: cannot be sent without an academic year", await pg.locator("text=Choose the semester and the academic year.").count() == 1)
        yrs = await pg.eval_on_selector_all("#fpy option", "os=>os.map(o=>o.value).filter(Boolean)")
        await pg.select_option("#fpy", yrs[0])
        await pg.click("#ft"); await pg.keyboard.type("-9999"); await pg.wait_for_timeout(150)
        ok("Feedback: target credits has no minus and has a maximum", await pg.input_value("#ft") == "9999" and any("more than" in m for m in await pg.locator(".field-error").all_inner_texts()))
        await pg.fill("#ft", "12"); await pg.fill("#fs", ""); await pg.get_by_role("button", name="Send feedback").click(); await pg.wait_for_timeout(300)
        ok("Feedback: cannot be sent with both text boxes empty", await pg.locator("text=Write at least one of the two boxes.").count() == 1)
        await pg.fill("#fs", "Solid teaching load."); await pg.get_by_role("button", name="Send feedback").click(); await pg.wait_for_selector("text=Update feedback")
        ok("Feedback: a complete feedback is sent", True)

        # ---------- E2. admin reopens
        await pg.get_by_role("button", name="Reopen for revision").click(); await pg.wait_for_selector(".modal")
        ok("Reopen: reason is required", await pg.locator(".modal-foot .btn-danger-solid").is_disabled())
        await pg.fill("#bn", "Credits are incomplete: the research activity is missing.")
        await pg.screenshot(path=f"{S}/08-admin-reopen-confirm.png")
        await pg.locator(".modal-foot .btn-danger-solid").click(); await pg.wait_for_selector(".pill.returned")
        ok("Reopen: the final approved form is returned to the lecturer", "Returned by Admin" in await pg.locator(".pill.returned").first.inner_text())
        await login(email); await pg.wait_for_selector("text=was returned by the Admin")
        await pg.goto(U + "/my-ewmp?semester=Fall"); await pg.wait_for_selector("text=Returned by the Admin")
        ok("Reopen: lecturer sees the reason and can edit again", await pg.locator("text=Credits are incomplete").count() >= 1 and await pg.get_by_role("button", name="Add activity").count() >= 1)
        await pg.screenshot(path=f"{S}/09-lecturer-after-reopen.png")
        bell = await pg.locator(".bell .dot").count()
        ok("Reopen: lecturer got a notification", bell == 1)

        # ---------- B. change password with eye toggles and confirmation
        await pg.goto(U + "/profile"); await pg.wait_for_selector("#pc")
        await pg.fill("#pc", "ewmp1234"); await pg.fill("#pnw", "short"); await pg.fill("#pcf", "different")
        btn = pg.get_by_role("button", name="Change password")
        ok("Password: too short or not matching cannot be saved", await btn.is_disabled() and await pg.locator("text=do not match").count() == 1)
        toggles = pg.locator(".pw-toggle")
        seq = []
        for rnd in range(3):
            for i in range(3):
                await toggles.nth(i).click()
            seq.append([await pg.get_attribute(s, "type") for s in ("#pc", "#pnw", "#pcf")])
            await pg.click("#pn")  # click away
        ok("Password: all three fields can be shown and hidden again and again", seq == [["text"]*3, ["password"]*3, ["text"]*3], str(seq))
        await pg.screenshot(path=f"{S}/10-change-password.png")
        await pg.fill("#pnw", "ewmp1234"); await pg.fill("#pcf", "ewmp1234")
        ok("Password: same as current is refused", await btn.is_disabled())
        await pg.fill("#pnw", "brandnew123"); await pg.fill("#pcf", "brandnew123")
        ok("Password: valid new password enables the button", not await btn.is_disabled())
        await btn.click(); await pg.wait_for_timeout(600)
        ok("Password: changed, and the new one signs in", api("POST", "/auth/login", None, {"email": email, "password": "brandnew123"})[0] == 200 and api("POST", "/auth/login", None, {"email": email, "password": "ewmp1234"})[0] == 401)

        # ---------- G. admin number limits
        await login("admin@ewmp.test"); await pg.goto(U + "/rules"); await pg.wait_for_selector("table.t tbody tr")
        await pg.locator("table.t tbody tr .icon-btn").first.click(); await pg.wait_for_selector(".modal")
        await pg.click("#base_credit"); await pg.keyboard.press("Control+a"); await pg.keyboard.type("-99999"); await pg.wait_for_timeout(150)
        ok("Admin rules: negative and huge points are refused", await pg.input_value("#base_credit") == "99999" and await pg.locator(".modal-foot .btn-primary").is_disabled() and any("more than 100" in m for m in await pg.locator(".field-error").all_inner_texts()))
        await pg.screenshot(path=f"{S}/11-admin-rule-limits.png")
        await pg.keyboard.press("Escape")
        await pg.goto(U + "/deadlines"); await pg.wait_for_selector("#amax")
        await pg.fill("#amax", "999999"); await pg.wait_for_timeout(150)
        ok("Admin targets: huge yearly maximum is refused", await pg.get_by_role("button", name="Save targets").is_disabled())
        await pg.fill("#amax", "36"); await pg.fill("#amin", "50"); await pg.wait_for_timeout(150)
        ok("Admin targets: minimum above maximum is refused", await pg.get_by_role("button", name="Save targets").is_disabled())
        await pg.fill("#amin", "30"); await pg.fill("#rd", "7,3,soon"); await pg.wait_for_timeout(150)
        ok("Admin targets: reminder days must be numbers", await pg.get_by_role("button", name="Save targets").is_disabled())
        await pg.screenshot(path=f"{S}/12-admin-target-limits.png")
        await pg.goto(U + "/users"); await pg.wait_for_selector("table.t"); await pg.get_by_role("button", name="Add user").click(); await pg.wait_for_selector("#up")
        await pg.fill("#up", "abc12345"); await pg.locator(".modal .pw-toggle").click()
        ok("Admin users: password field has a show/hide button", await pg.get_attribute("#up", "type") == "text")

        ok("No JavaScript errors on any page", not errs, str(errs[:3]))
        await b.close()
    bad = [n for n, c in results if not c]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed")
    sys.exit(1 if bad else 0)
asyncio.run(main())
