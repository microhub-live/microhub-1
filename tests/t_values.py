from h import *
import json
# one data set with money in every module
DATA={"t":{
 "inv_items":[{"id":"i1","name":"Resistor 10k","code":"RES-001","prefix":"RES","qty":500,"unit":"Nos","unit_cost":0.5,"min_qty":100,"department":"Electrical","active":True,"category":"Electronics","vendor":"Mouser"}],
 "pr_requests":[{"id":"p1","pr_no":"PR-0001","pr_date":"2026-12-20","pr_person":"Mehul","project_code":"MH0001","person_name":"Mehul","item":"M3 screws","qty":200,"unit":"Nos","value":7777,"status":"Open","approval_status":"Not needed","priority":"Normal","created_at":"2026-12-20T10:00:00Z","created_by":"x"}],
 "crm_leads":[{"id":"l1","lead_no":"L-0001","lead_date":"2026-12-20","company":"Tata","approx_value":555555,"stage":"New","temperature":"Hot","created_at":"2026-12-20T10:00:00Z","created_by":"x"}],
 "crm_products":[{"id":"pp1","name":"ICT fixture","price":99999,"category":"Product"}]},"seq":{"lead":1,"pr":1},"n":10}
def init(values, role="editor"):
    return "if(!sessionStorage.getItem('__mockdb')) sessionStorage.setItem('__mockdb', %s); window.__role='%s'; window.__values=%s; window.__name='Ravi';" % (json.dumps(json.dumps(DATA)), role, "true" if values else "false")
def txt(pg): return pg.inner_text("#mh-app")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    for vals in (False, True):
        tag = "values ON" if vals else "values OFF"
        # Inventory
        pg,errs=page(b, init(vals)); pg.goto(BASE+"/inventory/electrical/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.wait_for_timeout(500)
        d=pg.inner_text("#d-c")
        check(f"[{tag}] inventory dashboard: stock value tile", ("Stock value" in d)==vals, d)
        tab(pg,"items"); pg.wait_for_timeout(300); t=txt(pg)
        check(f"[{tag}] inventory items: Rate / Value / ₹", (("Rate" in t) and ("₹" in t))==vals, t[:300])
        tab(pg,"add"); pg.wait_for_selector("#an-name")
        check(f"[{tag}] inventory add: rate box", (pg.locator("#an-rate").count()==1)==vals)
        tab(pg,"reports"); pg.wait_for_timeout(300); check(f"[{tag}] inventory reports: stock value", ("Stock value" in txt(pg))==vals)
        check(f"[{tag}] inventory: no JS errors", not errs, errs); pg.context.close()
        # PR
        pg,errs=page(b, init(vals)); pg.goto(BASE+"/pr/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.wait_for_timeout(500)
        t=txt(pg); check(f"[{tag}] PR dashboard: open PR value", ("Open PR value" in t)==vals, t[:200])
        tab(pg,"list"); pg.wait_for_timeout(300); t=txt(pg)
        check(f"[{tag}] PR sheet: 7,777 shown", ("7,777" in t)==vals, t[:300])
        tab(pg,"new"); check(f"[{tag}] New PR still asks the cost (needed for approval)", pg.locator("#pf-lines [data-k=rate]").count()>=1)
        tab(pg,"reports"); pg.wait_for_timeout(300); check(f"[{tag}] PR reports: value", ("7,777" in txt(pg))==vals)
        check(f"[{tag}] PR: no JS errors", not errs, errs); pg.context.close()
        # CRM
        pg,errs=page(b, init(vals)); pg.goto(BASE+"/crm/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.wait_for_timeout(600)
        tab(pg,"leads"); pg.wait_for_timeout(400); t=txt(pg)
        check(f"[{tag}] CRM leads: 5,55,555", ("5,55,555" in t)==vals, t[:300])
        tab(pg,"new"); pg.wait_for_timeout(300)
        check(f"[{tag}] CRM new lead: approx cost box", (pg.locator("[id$='approx_value']").count()>=1)==vals)
        tab(pg,"products"); pg.wait_for_timeout(300); check(f"[{tag}] CRM products: price", ("99,999" in txt(pg))==vals)
        tab(pg,"reports"); pg.wait_for_timeout(400); check(f"[{tag}] CRM reports: value", ("5,55,555" in txt(pg))==vals)
        check(f"[{tag}] CRM: no JS errors", not errs, errs); pg.context.close()
    b.close()
print("FAILED:", FAILS or "none")
