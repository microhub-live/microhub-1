import json
exec(open("test_portal.py").read().split("with sync_playwright() as p:")[0])
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg, errs = new_page(b, "window.__usersExtra=[{email:'dhruv@x.com',name:'Dhruv',is_admin:false,active:true,modules:{pogopin:'viewer','inv-electrical':'editor'}}];"); pg.goto(BASE+"/"); pg.wait_for_selector("#home:not(.hide)")
    check("admin sees 👁 View as user", pg.is_visible("#to-viewas"))
    pg.click("#to-viewas"); pg.wait_for_selector("[data-va]")
    check("list of users to view as", pg.locator("[data-va]").count()==1 and "Dhruv" in pg.inner_text("#va-l"))
    pg.click("[data-va='dhruv@x.com']"); pg.wait_for_timeout(200)
    # mock state is lost on reload, so re-seed and reload the portal in place
    check("view-as saved", pg.evaluate("localStorage.getItem('mh_viewas')")=="dhruv@x.com")
    pg.wait_for_selector("#home:not(.hide)")
    pg.wait_for_timeout(300)
    check("banner: viewing as Dhruv, read only", pg.is_visible("#mh-viewas") and "Dhruv" in pg.inner_text("#mh-viewas") and "read only" in pg.inner_text("#mh-viewas"))
    check("home shows Dhruv's systems only (Inventory group) and his name", pg.eval_on_selector_all(".tile .tname","e=>e.map(x=>x.textContent)")==["Inventory"] and "Dhruv" in pg.inner_text("#hello"))
    check("no Administration / View as buttons while viewing", not pg.is_visible("#to-admin") and not pg.is_visible("#to-viewas"))
    pg.click("#mh-viewas-x"); pg.wait_for_selector("#home:not(.hide)"); pg.wait_for_timeout(300)
    check("exit view as → back to admin", pg.evaluate("localStorage.getItem('mh_viewas')") is None and not pg.is_visible("#mh-viewas") and pg.is_visible("#to-admin"))
    # row button in Users & access
    pg.click("#to-admin"); pg.wait_for_selector("#users tr")
    check("Users & access: 👁 View as on other users, not on self", pg.locator("#users [data-viewas]").count()==1)
    # non-admin cannot view as
    pg.evaluate("localStorage.removeItem('mh_viewas')")
    r = pg.evaluate("(()=>{ window.__me='dhruv@x.com'; return window.supabase.createClient().rpc('portal_me_as',{p_email:'a@x.com'}); })()")
    check("portal_me_as refused for non-admin", r.get("error") is not None)
    check("no JS errors", not [e for e in errs if "favicon" not in e], errs)
    b.close()
print("FAILED:", fails if fails else "none")
