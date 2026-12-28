from playwright.sync_api import sync_playwright
mock = open("mock_all.js").read()
fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (" -> " + str(extra)[:300] if (not cond and extra) else ""))
    if not cond: fails.append(name)
PIN = "window.__pinsExtra=[{id:'pz',grp:'40 mil',type:'Probe',brand:'Ingun',part:'GKS-100',qty:50,min:10,max:200,location:'Rack A1',unit_cost:12.5,vendor:'Ingun India',remarks:'',tip_style:'Crown (4 point)',collar_height:2,current_a:3,spring_force:150}];"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for vals in (False, True):
        tag = "values ON" if vals else "values OFF"
        pg = b.new_page(viewport={"width":1280,"height":900}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("**/supabase-js@2.120.0", lambda r: r.fulfill(body=mock, content_type="application/javascript"))
        pg.add_init_script(PIN + "window.__role='admin'; window.__values=%s;" % ("true" if vals else "false"))
        pg.goto("http://localhost:8765/pogopin/"); pg.wait_for_selector("#app:not(.hide)"); pg.wait_for_timeout(400)
        check(f"[{tag}] stock value tile", pg.is_visible("[data-st=val]")==vals)
        check(f"[{tag}] stock value pie", pg.is_visible("#pie-val")==vals)
        pg.click('[data-tab="stock"]'); pg.wait_for_timeout(300)
        t = pg.inner_text("#tab-stock")
        check(f"[{tag}] stock list: rate ₹12.5 / value ₹625", ("₹625" in t)==vals, t[:300])
        pg.click('[data-tab="newpin"]'); check(f"[{tag}] add pin: rate box", pg.is_visible("#ni-rate")==vals)
        pg.click('[data-tab="stock"]'); pg.wait_for_timeout(200); pg.click("#tab-stock [data-edit], #tab-stock button:has-text('Edit')"); pg.wait_for_timeout(300)
        check(f"[{tag}] edit pin: rate box", pg.is_visible("#e-rate")==vals)
        if not vals:
            pg.click("#e-ok"); pg.wait_for_timeout(400)
            check("[values OFF] pin saved", not pg.is_visible("#modal"))
            check("[values OFF] saving the pin keeps its rate 12.5", [x for x in pg.evaluate("__db.pins") if x["id"]=="pz"][0]["unit_cost"]==12.5, pg.evaluate("__db.pins"))
        else:
            pg.click("#e-cancel")
        pg.click('[data-tab="order"]'); pg.wait_for_timeout(200)
        check(f"[{tag}] no JS errors", not errs, errs)
        pg.close()
    b.close()
print("FAILED:", fails if fails else "none")
