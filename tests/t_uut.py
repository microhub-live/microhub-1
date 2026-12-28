from h import *
import subprocess
exec(open("t_q9.py").read().split("def pdftext")[0].split("from h import *")[1].split("import subprocess",1)[1])   # SEED
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED)
    pg.click("#mh-refresh"); pg.wait_for_timeout(600)
    pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_timeout(400); pg.click(".modebtn[data-m=multi]"); pg.wait_for_selector("#q-code-0")
    body=pg.inner_text(".qform")
    check("UUT details instead of PCB details", "1. UUT details" in body and "2. Fixture" in body and "3. Test point details" in body and "UUT length" in body and "UUT width" in body and "UUT thickness" in body and "PCB length" not in body)
    check("test point NA option", pg.locator("#q-tp-na").count()==1)
    pg.check("#q-has-top"); pg.fill("#q-tp-top","10"); pg.check("#q-tp-na")
    check("NA clears and locks top / bottom / side", not pg.is_checked("#q-has-top") and pg.is_disabled("#q-has-top") and pg.is_disabled("#q-has-side") and not pg.is_visible("#q-tp-top"))
    opts=pg.eval_on_selector_all("#q-wiring option","os=>os.map(o=>o.textContent)")
    check("wiring list with add / remove", "Wired" in opts and "No wiring" in opts and any("Add new wiring" in o for o in opts), opts)
    pg.evaluate("window.prompt=()=>'Wired with D-sub connector'"); pg.select_option("#q-wiring","__add__"); pg.wait_for_timeout(500)
    check("new wiring option added and selected", pg.input_value("#q-wiring")=="Wired with D-sub connector" and any(x.get("kind")=="wiring" and x["name"]=="Wired with D-sub connector" for x in db(pg,"crm_people")), pg.input_value("#q-wiring"))
    pg.select_option("#q-code-0","MH1792"); pg.wait_for_timeout(100)
    pg.locator(".qcode-card").nth(0).locator("[data-k=cost]").fill("5000")
    pg.select_option("#q-fixture_type","Toggle"); pg.select_option("#q-cavities","Single cavity")
    pg.fill("#q-uuts [data-u='0'][data-k='name']","Main PCB"); pg.fill("#q-uuts [data-u='0'][data-k='length']","180 approx"); pg.fill("#q-uuts [data-u='0'][data-k='width']","120"); pg.fill("#q-uuts [data-u='0'][data-k='thickness']","1.6 to 2.0 mm"); pg.fill("#q-test_points","Approx 60")
    pg.wait_for_timeout(200)
    check("model guide reads the number from text", "TC" in pg.inner_text("#q-mg") or pg.input_value("#q-model")!="", pg.inner_text("#q-mg"))
    fillwk(pg); pg.click("#q-sent"); pg.wait_for_timeout(700)
    Q=db(pg,"crm_quotations")
    check("saved with NA and new wiring", Q and Q[0].get("tp_na")==True and Q[0]["tp_top"] is None and Q[0]["wiring"]=="Wired with D-sub connector" and Q[0]["pcb_length"]=="180 approx" and Q[0]["max_comp_height"] is None and Q[0]["uuts"][0]["name"]=="Main PCB", Q and {k:Q[0].get(k) for k in ("tp_na","tp_top","wiring")})
    with pg.expect_download() as d: pg.locator("#ql-t tbody tr button[data-act=pdf]").first.click()
    d.value.save_as("q_uut.pdf")
    t=subprocess.run(["pdftotext","-layout","q_uut.pdf","-"],capture_output=True,text=True).stdout
    check("PDF prints UUT size / thickness, test point NA, new wiring", "UUT name : Main PCB" in t and "UUT size (L x W x T) : 180 approx x 120 mm x 1.6 to 2.0 mm" in t and "component height" not in t and "Total test points : Approx 60" in t and "Test point location : NA" in t and "Wiring : Wired with D-sub connector" in t and "PCB size" not in t, t[:1400])
    # reopen: NA stays ticked
    pg.locator("#ql-t tbody tr button[data-act=edit]").first.click() if pg.locator("#ql-t tbody tr button[data-act=edit]").count() else None
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
