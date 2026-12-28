from playwright.sync_api import sync_playwright
mock = open("mock_all.js").read()
BASE = "http://localhost:8765"
fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (" -> " + str(extra) if (not cond and extra) else ""))
    if not cond: fails.append(name)
def new_page(b, init=""):
    pg = b.new_page(viewport={"width":1280,"height":900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" and "Failed to load resource" not in m.text else None)
    pg.route("**/supabase-js@2.120.0", lambda r: r.fulfill(body=mock, content_type="application/javascript"))
    if init: pg.add_init_script(init)
    return pg, errs
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])

    # ---- signed out -> login ----
    pg, errs = new_page(b, "window.__signed=false")
    pg.goto(BASE+"/"); pg.wait_for_selector("#login:not(.hide)")
    check("signed out sees login", True)
    check("no 'create account' option", "create account" not in pg.inner_text("#login").lower())
    pg.fill("#l-email","a@x.com"); pg.fill("#l-pass","wrong"); pg.click("#l-go"); pg.wait_for_timeout(300)
    check("wrong password shows error", "Invalid login" in pg.inner_text("#l-err"), pg.inner_text("#l-err"))
    pg.fill("#l-pass","good"); pg.click("#l-go"); pg.wait_for_selector("#home:not(.hide)")
    check("sign in opens home", "Welcome, Admin" in pg.inner_text("#hello"))
    check("tiles: Inventory group + Sales CRM", pg.eval_on_selector_all(".tile","e=>e.map(x=>x.querySelector('.tname').textContent)")==["Inventory","Sales CRM"])
    check("group tile shows large tag INV", pg.inner_text(".tile .mono")=="INV")
    pg.click(".tile >> nth=0"); pg.wait_for_timeout(200)
    check("Inventory opens three boards: Pogo Pin, Electrical, Mechanical", pg.eval_on_selector_all(".tile .tname","e=>e.map(x=>x.textContent)")==["Pogo Pin Stock","Electrical Inventory","Mechanical Inventory"] and pg.get_attribute(".tile","href")=="/pogopin/" and pg.get_attribute(".tile >> nth=1","href")=="/inventory/electrical/" and pg.is_visible("#grp-back"), pg.eval_on_selector_all(".tile .tname","e=>e.map(x=>x.textContent)"))
    check("Inventory group shows revision R2.0 and master Excel for admin", pg.inner_text("#inv-ver")=="R2.0" and pg.is_visible("#inv-master"))
    pg.evaluate("__db.pins.push({id:'pz',grp:'40 mil',type:'Probe',brand:'Ingun',part:'MASTER-1',qty:5,min:1,max:9})")
    with pg.expect_download(timeout=20000) as dd: pg.click("#inv-master")
    import zipfile as _z
    zz=_z.ZipFile(dd.value.path()); allx="".join(zz.read(n).decode("utf-8","ignore") for n in zz.namelist() if n.startswith("xl/"))
    check("inventory master Excel downloads with pogo pins", dd.value.suggested_filename.startswith("Microhub-Inventory-master-") and "MASTER-1" in allx, dd.value.suggested_filename)
    pg.click("#inv-ver"); pg.wait_for_selector(".mhinv-bg"); check("revision history from the hub", "R1.0" in pg.inner_text(".mhinv-bg")); pg.click(".mhinv-bg [data-x]")
    pg.evaluate("history.replaceState(null,'','/#group=inventory'); loadPortal()"); pg.wait_for_timeout(500)
    check("coming back with #group=inventory opens the Inventory group", pg.is_visible("#grp-back") and "Pogo Pin Stock" in pg.inner_text("#tiles") and pg.evaluate("location.hash")=="", pg.evaluate("location.hash"))
    pg.click("#grp-back"); pg.wait_for_timeout(200); check("back to all systems", pg.locator(".tile").count()==2)
    check("admin sees Administration button", pg.is_visible("#to-admin"))

    # ---- admin: add user ----
    pg.click("#to-admin"); pg.wait_for_selector("#admin:not(.hide)"); pg.wait_for_timeout(200)
    check("users table lists admin", "a@x.com" in pg.inner_text("#users") and "Administrator" in pg.inner_text("#users"))
    check("admin row has no Delete button", pg.eval_on_selector_all("#users button[data-del]","e=>e.length")==0)
    pg.click("#add-user")
    check("password pre-generated (>=8)", len(pg.input_value("#u-pass"))>=8)
    pg.fill("#u-name","Ravi Store"); pg.fill("#u-email","Ravi@X.com")
    pg.check('input[data-m="pogopin"]'); pg.select_option('select[data-r="pogopin"]',"storekeeper")
    pw = pg.input_value("#u-pass")
    pg.click("#mok"); pg.wait_for_timeout(300)
    check("credentials shown once", "ravi@x.com" in pg.inner_text("#modalbox") and pw in pg.inner_text("#modalbox"))
    call = pg.evaluate("__calls[__calls.length-1]")
    check("sent create_user with lowercased email and module role", call["action"]=="create_user" and call["email"]=="ravi@x.com" and call["modules"]=={"pogopin":{"role":"storekeeper","tabs":None,"values":True}}, call)
    pg.click("#c-done"); pg.wait_for_timeout(200)
    check("new user row shows module chip", "Pogo Pin Stock · storekeeper" in pg.inner_text("#users"), pg.inner_text("#users"))
    # tab-wise access
    pg.click("#add-user"); pg.fill("#u-name","Priya"); pg.fill("#u-email","priya@x.com")
    check("tab picker hidden until system ticked", pg.locator('.tabpick[data-tp="crm"]').is_hidden())
    pg.check('input[data-m="crm"]'); pg.select_option('select[data-r="crm"]',"editor")
    check("tab picker shows with All tabs ticked", pg.locator('.tabpick[data-tp="crm"]').is_visible() and pg.is_checked('input[data-all="crm"]') and pg.is_disabled('input[data-t="crm"][value="leads"]'))
    pg.uncheck('input[data-all="crm"]'); pg.uncheck('input[data-t="crm"][value="dash"]'); pg.uncheck('input[data-t="crm"][value="reports"]')
    pg.click("#mok"); pg.wait_for_timeout(300)
    call = pg.evaluate("__calls[__calls.length-1]")
    check("restricted tabs sent as {role, tabs}", call["modules"]=={"crm":{"role":"editor","tabs":["new","leads"],"values":False}}, call["modules"])
    pg.click("#c-done"); pg.wait_for_timeout(200)
    check("chip shows tab count", "Sales CRM · editor · 2 tabs" in pg.inner_text("#users"), pg.inner_text("#users"))
    pg.click("#add-user"); pg.fill("#u-email","z@x.com"); pg.check('input[data-m="crm"]'); pg.uncheck('input[data-all="crm"]')
    for v in ["dash","new","leads","reports"]: pg.uncheck('input[data-t="crm"][value="%s"]'%v)
    pg.click("#mok"); pg.wait_for_timeout(200); check("no tabs ticked is blocked", "at least one tab" in pg.inner_text("#merr"), pg.inner_text("#merr")); pg.click("#mcancel")
    # short password / duplicate
    pg.click("#add-user"); pg.fill("#u-email","bad@x.com"); pg.fill("#u-pass","short"); pg.click("#mok")
    check("short password blocked", "8 characters" in pg.inner_text("#merr"), pg.inner_text("#merr"))
    pg.fill("#u-email","ravi@x.com"); pg.fill("#u-pass","longenough1"); pg.click("#mok"); pg.wait_for_timeout(300)
    check("duplicate user blocked with server message", "already exists" in pg.inner_text("#merr"), pg.inner_text("#merr"))
    pg.click("#mcancel")
    # admin checkbox disables module rows
    pg.click("#add-user"); pg.check("#u-admin"); check("admin tick disables module boxes", pg.is_disabled('input[data-m="pogopin"]')); pg.click("#mcancel")
    # edit user: disable
    pg.click('button[data-edit="1"]'); pg.uncheck("#u-active"); pg.click("#mok"); pg.wait_for_timeout(300)
    check("user disabled", "Disabled" in pg.inner_text("#users"))
    # cannot lock self out
    pg.click('button[data-edit="0"]'); check("own admin/active boxes locked", pg.is_disabled("#u-admin") and pg.is_disabled("#u-active")); pg.click("#mcancel")
    # password reset
    pg.click('button[data-pw="1"]'); pg.fill("#u-pass","newpassword9"); pg.click("#mok"); pg.wait_for_timeout(300)
    check("password reset calls set_password", pg.evaluate("__calls[__calls.length-1].action")=="set_password" and "newpassword9" in pg.inner_text("#modalbox"))
    pg.click("#c-done")

    # ---- systems ----
    pg.click('.tab[data-tab="modules"]')
    check("systems tab lists Pogo Pin", "Pogo Pin Stock" in pg.inner_text("#mods"))
    pg.click("#add-mod"); pg.fill("#m-name","Quality Portal"); pg.fill("#m-tag","qp"); pg.select_option("#m-color","teal")
    pg.fill("#m-slug","quality"); pg.fill("#m-desc","Inspection <b>reports</b>"); pg.fill("#m-path","javascript:alert(1)"); pg.click("#mok"); pg.wait_for_timeout(300)
    check("bad link rejected", "must start with" in pg.inner_text("#merr"), pg.inner_text("#merr"))
    pg.fill("#m-path","/quality/"); pg.fill("#m-roles","admin, user"); pg.click("#mok"); pg.wait_for_timeout(300)
    check("system added", "Quality Portal" in pg.inner_text("#mods") and "QP" in pg.inner_text("#mods"))
    pg.click("#to-home"); pg.click("#out1") if False else None
    pg.evaluate("loadPortal()"); pg.wait_for_timeout(300)
    names = pg.eval_on_selector_all(".tile .tname","e=>e.map(x=>x.textContent)")
    check("new system appears as a tile", names==["Inventory","Sales CRM","Quality Portal"], names)
    check("description HTML is escaped, not rendered", pg.eval_on_selector_all(".tile .tdesc b","e=>e.length")==0)

    # ---- XSS / unsafe link ----
    pg.evaluate("__db.modules.push({slug:'evil',name:'<img src=x onerror=window.__x=1>',description:'d',path:'javascript:alert(1)',tag:'EV',color:'rose',roles:['user'],active:true,sort:50}); __db.users[0].modules={}")
    pg.evaluate("loadPortal()"); pg.wait_for_timeout(300)
    check("name with HTML not executed", pg.evaluate("window.__x")is None)
    hrefs = pg.eval_on_selector_all(".tile","e=>e.map(x=>x.getAttribute('href'))")
    check("javascript: link neutralised to #", "#" in hrefs and not any(h.startswith("javascript") for h in hrefs), hrefs)

    # ---- delete user ----
    pg.click("#to-admin"); pg.click('.tab[data-tab="users"]'); pg.wait_for_timeout(200)
    pg.once("dialog", lambda d: d.accept()); pg.click('button[data-del="1"]'); pg.wait_for_timeout(300)
    check("user deleted", "ravi@x.com" not in pg.inner_text("#users"))
    check("no JS errors (admin session)", not errs, errs)

    # ---- sign out ----
    pg.click("#to-home"); pg.click("#out1"); pg.wait_for_selector("#login:not(.hide)")
    check("sign out returns to login", True)
    pg.close()

    # ---- non-admin with one module ----
    pg, errs = new_page(b)
    pg.add_init_script("""window.addEventListener('DOMContentLoaded',()=>{});""")
    pg.goto(BASE+"/"); pg.wait_for_selector("#home:not(.hide)")
    # seed after load isn't possible with fresh mock; so assign via db then reload portal
    pg.evaluate("__db.users.push({email:'ravi@x.com',name:'Ravi',is_admin:false,active:true,modules:{pogopin:'viewer'}}); window.__me='ravi@x.com'")
    pg.evaluate("loadPortal()"); pg.wait_for_timeout(300)
    check("non-admin sees only assigned tile (in its group)", pg.eval_on_selector_all(".tile .tname","e=>e.map(x=>x.textContent)")==["Inventory"])
    pg.click(".tile >> nth=0"); pg.wait_for_timeout(200)
    check("tile shows their role", "viewer" in pg.inner_text(".tile .badge").lower() and pg.eval_on_selector_all(".tile .tname","e=>e.map(x=>x.textContent)")==["Pogo Pin Stock"])
    check("non-admin has no Administration button", not pg.is_visible("#to-admin"))
    pg.evaluate("__db.users.find(u=>u.email==='ravi@x.com').modules={}"); pg.evaluate("loadPortal()"); pg.wait_for_timeout(300)
    check("no modules -> friendly message", "No systems" in pg.inner_text("#tiles"))
    pg.evaluate("__db.users.find(u=>u.email==='ravi@x.com').active=false"); pg.evaluate("loadPortal()"); pg.wait_for_timeout(300)
    check("disabled user -> access denied", pg.is_visible("#denied") and "no access" in pg.inner_text("#denied-msg"), pg.inner_text("#denied-msg") if pg.is_visible("#denied") else "")
    # non-admin cannot use admin RPCs
    r = pg.evaluate("window.supabase.createClient().rpc('admin_overview')")
    check("admin_overview refused for non-admin", r.get("error") is not None)
    pg.close()

    # ---- phone layout ----
    pg, errs = new_page(b)
    pg.set_viewport_size({"width":390,"height":800}); pg.goto(BASE+"/"); pg.wait_for_selector("#home:not(.hide)")
    check("no horizontal scroll on phone (home)", not pg.evaluate("document.documentElement.scrollWidth>document.documentElement.clientWidth"))
    pg.screenshot(path="portal_phone.png")
    pg.set_viewport_size({"width":1280,"height":800}); pg.screenshot(path="portal_home.png")
    pg.click("#to-admin"); pg.wait_for_timeout(200); pg.screenshot(path="portal_admin.png")
    pg.emulate_media(color_scheme="dark"); pg.click("#to-home"); pg.screenshot(path="portal_dark.png")
    # login screen
    pg2, _ = new_page(b, "window.__signed=false"); pg2.goto(BASE+"/"); pg2.wait_for_selector("#login:not(.hide)"); pg2.screenshot(path="portal_login.png")
    b.close()
print("FAILED:", fails if fails else "none")
