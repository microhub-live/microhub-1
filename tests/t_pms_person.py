from h import *
exec(open("t_pms_perf.py").read().split("with sync_playwright")[0].split("from h import *")[1].split("import time, sys")[1])
MONEY="""()=>{ var t=window.__mock.t; t.pm_money=t.pm_projects.map(function(p,i){ return {project_id:p.id,po_value:50000+i*1000,po_currency:'INR'}; }); t.pm_projects.forEach(function(p,i){ if(i%5==0) p.customer='BOS'; }); t.customers.push({id:'cu1',prefix:'BOS',company_name:'Bosch India',status:'Active'}); window.__save(); }"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,w=1440,h=2400); pg.goto(BASE+"/projects/#dash"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.evaluate(MONEY); pg.click("#mh-refresh"); pg.wait_for_timeout(900)
    t=pg.inner_text("#sec-dash")
    check("admin: per person section", "Per person" in t and pg.locator("#dp-val svg").count()==1 and pg.locator("#dp-cust svg").count()==1 and pg.locator("#dp-avg .bars").count()==1, t[:200])
    check("pending value per owner in lakh", ("L" in pg.inner_text("#dp-val") or "Cr" in pg.inner_text("#dp-val")), pg.inner_text("#dp-val"))
    pg.select_option("#dp-who","Meet"); pg.wait_for_timeout(300)
    check("one person: 4 charts", pg.locator("#dp-one .chart").count()==4 and "Bosch India" in pg.inner_text("#dp-one"), pg.inner_text("#dp-one")[:200])
    pg.locator("#dpo-cust .legend [data-i]").first.click(); pg.wait_for_timeout(300)
    check("slice opens the list", pg.is_visible("#lm-t")); pg.click("#lm-x")
    pg.screenshot(path="pms_person.png", full_page=True)
    check("no JS errors", not errs, errs)
    # a user without values right: no per-person section
    pg2,e2=page(b, init="window.__role='editor'; window.__name='Parth'; window.__email='parth@x.com';"); pg2.goto(BASE+"/projects/#dash"); pg2.wait_for_selector("#mh-app:not(.hide)"); pg2.evaluate(SEED); pg2.evaluate(MONEY); pg2.click("#mh-refresh"); pg2.wait_for_timeout(900)
    check("user without values: no per-person money section", "Per person" not in pg2.inner_text("#sec-dash") and pg2.locator("#d-val").count()==0)
    b.close()
print("FAILED:", FAILS or "none")
