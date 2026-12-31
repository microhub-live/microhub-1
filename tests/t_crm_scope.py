from h import *
import datetime
d=lambda n: (datetime.date.today()-datetime.timedelta(days=n)).isoformat()
SEED="""(x) => { var t=window.__mock.t;
 t.crm_leads=[{id:'l1',lead_no:'L-001',lead_date:x.d20,company:'Tata',temperature:'Hot',stage:'Inquiry stage',approx_value:500000,sales_person:'Yash',handled_by:'Dhruv Patel',created_by:'yash@x.com'},
  {id:'l2',lead_no:'L-002',lead_date:x.d10,company:'Bosch',temperature:'Medium',stage:'Quotation Sent',approx_value:300000,sales_person:'Meet',handled_by:'Dhruv',created_by:'meet@x.com'},
  {id:'l3',lead_no:'L-003',lead_date:x.d3,company:'Siemens',temperature:'Cold',stage:'New',approx_value:100000,sales_person:'Meet',handled_by:'Vishwas',created_by:'meet@x.com'},
  {id:'l4',lead_no:'L-004',lead_date:x.d3,company:'ABB',temperature:'Cold',stage:'New',approx_value:100000,sales_person:'Meet',handled_by:'Vishwas',created_by:'meet@x.com'}];
 t.crm_quotations=[{id:'q1',lead_id:'l2',quote_no:'Q1',status:'Sent',total:250000,currency:'INR',sent_at:x.d8+'T10:00:00Z'},
  {id:'q2',lead_id:'l3',quote_no:'Q2',status:'Sent',total:9000000,currency:'INR',sent_at:x.d2+'T10:00:00Z'},
  {id:'q3',lead_id:'l1',quote_no:'Q3',status:'Sent',total:1200,currency:'USD',sent_at:x.d2+'T10:00:00Z'}];
 window.__save(); }"""
X={"d20":d(20),"d10":d(10),"d3":d(3),"d8":d(8),"d2":d(2)}
def cnt(pg): return " ".join(pg.eval_on_selector_all("#crm-counts .count","e=>e.map(x=>x.querySelector('.n').textContent+'|'+x.querySelector('.l').textContent)"))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,"window.__role='editor';window.__tabs=['dash','new','leads','reports'];window.__email='dhruv@x.com';window.__name='Dhruv Patel';window.__values=false",w=1500)
    pg.goto(BASE+"/crm/#dash"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED,X); pg.click("#mh-refresh"); pg.wait_for_timeout(900)
    c=cnt(pg)
    check("staff dashboard: only my 2 leads", "2|My inquiries" in c and "Total inquiries" not in c, c)
    check("staff: my quoted value (INR + USD), not team 90 lakh", "₹2,50,000 + USD 1,200" in c and "90,00,000" not in c, c)
    check("scope note shown", pg.locator("#sec-dash .scope-note").count()==1)
    check("charts only mine", "Siemens" not in pg.inner_text("#sec-dash") and "ABB" not in pg.inner_text("#sec-dash"))
    tab(pg,"leads"); sm=pg.inner_text("#sec-leads .summary")
    check("leads summary: my leads only", "My leads 2" in sm and "90,00,000" not in sm and "lead(s)" not in sm, sm)
    check("lead list itself still has all leads to work on", pg.locator("#sec-leads tbody tr:has-text('L-003')").count()==1)
    tab(pg,"reports"); check("reports only mine", "Vishwas" not in pg.inner_text("#sec-reports"), pg.inner_text("#sec-reports")[:300])
    check("no JS errors", not errs, errs)
    pg2,e2=page(b,w=1500); pg2.goto(BASE+"/crm/#dash"); pg2.wait_for_selector("#mh-app:not(.hide)"); pg2.evaluate(SEED,X); pg2.click("#mh-refresh"); pg2.wait_for_timeout(900)
    c=cnt(pg2); check("admin: team totals", "4|Total inquiries" in c and "Live pipeline" in c and pg2.locator("#sec-dash .scope-note").count()==0, c)
    tab(pg2,"leads"); sm=pg2.inner_text("#sec-leads .summary"); check("admin summary all leads", "4 lead(s)" in sm and "92,50,000" in sm, sm)
    check("no JS errors admin", not e2, e2)
    b.close()
print("FAILED:", FAILS or "none")
