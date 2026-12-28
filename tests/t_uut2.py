from h import *
import subprocess
exec(open("t_q9.py").read().split("def pdftext")[0].split("from h import *")[1].split("import subprocess",1)[1])   # SEED
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED)
    pg.click("#mh-refresh"); pg.wait_for_timeout(600)
    pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_timeout(400); pg.click(".modebtn[data-m=multi]"); pg.wait_for_selector("#q-code-0")
    hs=pg.eval_on_selector_all(".qform h3","e=>e.map(x=>x.innerText)")
    check("order: 1 UUT details, 2 Fixture, 3 Test point details", hs[0].startswith("1. UUT details") and hs[1].startswith("2. Fixture") and hs[2].startswith("3. Test point details"), hs[:4])
    check("UUT row: name, length, width, thickness only", pg.eval_on_selector_all("#q-uuts [data-k]","e=>e.map(x=>x.dataset.k)")==["name","length","width","thickness"])
    check("no max component height", pg.locator("#q-max_comp_height").count()==0 and "component height" not in pg.inner_text(".qform").lower().replace("component height up to",""))
    pg.click("#q-uut-add"); pg.wait_for_timeout(100)
    check("＋ Add UUT gives UUT 2", pg.locator("#q-uuts .quut").count()==2 and "UUT 2" in pg.inner_text("#q-uuts"))
    pg.click("#q-uut-add"); pg.click("#q-uuts [data-urm='2']"); pg.wait_for_timeout(100)
    check("✕ removes a UUT", pg.locator("#q-uuts .quut").count()==2)
    U=lambda i,k: "#q-uuts [data-u='%d'][data-k='%s']"%(i,k)
    pg.fill(U(0,"name"),"Main PCB"); pg.fill(U(0,"length"),"180"); pg.fill(U(0,"width"),"120"); pg.fill(U(0,"thickness"),"1.6")
    pg.select_option("#q-fixture_type","Toggle"); pg.select_option("#q-cavities","Single cavity"); pg.wait_for_timeout(200)
    m1=pg.input_value("#q-model")
    pg.fill(U(1,"name"),"Display PCB"); pg.fill(U(1,"length"),"250"); pg.fill(U(1,"width"),"200"); pg.wait_for_timeout(200)
    check("model guide checks the biggest UUT", "250 x 200" in pg.inner_text("#q-mg"), (m1, pg.inner_text("#q-mg")))
    pg.fill(U(1,"length"),"200"); pg.fill(U(1,"width"),"150"); pg.wait_for_timeout(200)
    pg.fill("#q-test_points","120"); pg.check("#q-has-top"); pg.fill("#q-tp-top","80"); pg.check("#q-has-bottom"); pg.fill("#q-tp-bottom","40"); pg.select_option("#q-wiring","Wired")
    pg.select_option("#q-code-0","MH1792"); pg.wait_for_timeout(100); pg.locator(".qcode-card").nth(0).locator("[data-k=cost]").fill("5000")
    pg.fill(U(1,"name"),""); fillwk(pg); pg.click("#q-save"); pg.wait_for_timeout(300)
    check("every UUT needs a name", "name of UUT 2" in pg.inner_text("#q-err"), pg.inner_text("#q-err"))
    pg.fill(U(1,"name"),"Display PCB"); pg.click("#q-sent"); pg.wait_for_timeout(900)
    Q=db(pg,"crm_quotations")
    check("saved: 2 UUTs, UUT 1 also in the old fields", Q and len(Q[0]["uuts"])==2 and Q[0]["uuts"][1]=={"name":"Display PCB","length":"200","width":"150","thickness":None} and Q[0]["pcb_length"]=="180" and Q[0]["pcb_thickness"]=="1.6", Q and Q[0].get("uuts"))
    with pg.expect_download() as d: pg.locator("#ql-t tbody tr button[data-act=pdf]").first.click()
    d.value.save_as("q_uut2.pdf")
    t=subprocess.run(["pdftotext","-layout","q_uut2.pdf","-"],capture_output=True,text=True).stdout
    order=["UUT 1 - Main PCB : 180 x 120 x 1.6 mm","UUT 2 - Display PCB : 200 x 150 mm","Cavities : Single cavity","Type of fixture : Toggle","Model number :","Total test points : 120","Test point location : Top (80), Bottom (40)"]
    pos=[t.find(x) for x in order]
    check("PDF: UUT 1, UUT 2, cavities, type of fixture, model, test points – in this order, no separate UUT name line", "UUT name" not in t and all(x>=0 for x in pos) and pos==sorted(pos), list(zip(order,pos)))
    check("PDF: no component height", "component height" not in t.lower())
    # reopen keeps both UUTs
    pg.locator("#ql-t tbody tr button[data-act=open], #ql-t tbody tr button[data-act=view]").first.click(); pg.wait_for_timeout(400)
    check("reopen shows both UUTs", pg.locator("#q-uuts .quut").count()==2 and pg.input_value(U(1,"name"))=="Display PCB")
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
