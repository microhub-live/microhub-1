from h import *
import datetime
d=lambda n: (datetime.date.today()-datetime.timedelta(days=n)).isoformat()
SEED="""(x) => { var t=window.__mock.t;
 t.crm_leads=[{id:'l1',lead_no:'L-001',lead_date:x.d20,company:'Tata Electronics',temperature:'Hot',stage:'Inquiry stage',approx_value:500000,created_by:'pratham@x.com'},
  {id:'l2',lead_no:'L-002',lead_date:x.d10,company:'Bosch',temperature:'Medium',stage:'Quotation Sent',approx_value:300000,created_by:'pratham@x.com'},
  {id:'l3',lead_no:'L-003',lead_date:x.d3,company:'Siemens',temperature:'Cold',stage:'New',approx_value:100000,created_by:'meet@x.com'}];
 t.crm_quotations=[{id:'q1',lead_id:'l2',quote_no:'CSQ/101/26-27',status:'Sent',total:250000,currency:'INR',sent_at:x.d8+'T10:00:00Z'},
  {id:'q5',lead_id:'l3',quote_no:'CSQ/130/26-27',status:'Sent',total:12500.5,currency:'USD',sent_at:x.d2+'T10:00:00Z'},
  {id:'q6',lead_id:'l3',quote_no:'CSQ/131/26-27',status:'Sent',total:11800,currency:'USD',sent_at:x.d1+'T10:00:00Z'}];
 window.__save(); }"""
X={"d20":d(20),"d10":d(10),"d3":d(3),"d8":d(8),"d2":d(2),"d1":d(1)}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,"window.__role='editor';window.__tabs=['new','myleads'];window.__email='pratham@x.com';window.__name='Pratham';window.__values=false")
    pg.goto(BASE+"/crm/#myleads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED,X); pg.click("#mh-refresh"); pg.wait_for_timeout(800)
    tabs=pg.eval_on_selector_all("#mh-tabs .tab","e=>e.map(x=>x.textContent)")
    check("marketing sees only New Lead + My leads", tabs==["New Lead","My leads"], tabs)
    t=pg.inner_text("#my-t")
    check("only my 2 leads", "L-001" in t and "L-002" in t and "L-003" not in t, t)
    check("status shown: pending / sent, 20 days", "Quotation pending" in t and "Quotation sent" in t and "20 days" in t and "quoted in 2 d" in t, t)
    check("no values / quotation numbers", "2,50,000" not in t and "CSQ" not in t and "₹" not in t)
    check("no Quotation button", pg.locator("#my-t button[data-act=quote]").count()==0)
    check("counts", "2|Leads I added" in " ".join(pg.eval_on_selector_all("#my-counts .count","e=>e.map(x=>x.querySelector('.n').textContent+'|'+x.querySelector('.l').textContent)")))
    pg.click("#my-t tr:has-text('L-002') button[data-act=view]"); pg.wait_for_timeout(300)
    v=pg.inner_text("#mh-modalbox")
    check("view: details, no quotation value", "Bosch" in v and "Quotation sent" in v and "250" not in v and "Approx" not in v, v[:400])
    pg.click("#ml-close")
    pg.click("#my-t tr:has-text('L-001') button[data-act=upd]")
    check("update form: note + follow-up only", pg.locator("#mu-stage").count()==0 and pg.locator("#mu-next_followup").count()==1)
    pg.fill("#mu-note","Called, they will send drawing"); pg.fill("#mu-next_followup", d(-3)); modal_ok(pg)
    u=[x for x in db(pg,"crm_lead_updates") if x["lead_id"]=="l1"]
    check("update saved", len(u)==1 and u[0]["note"].startswith("Called"), u)
    check("no JS errors", not errs, errs)
    # admin leads: USD under the value, centred column
    pg2,e2=page(b,w=1500); pg2.goto(BASE+"/crm/#leads"); pg2.wait_for_selector("#mh-app:not(.hide)"); pg2.wait_for_timeout(500)
    pg2.evaluate(SEED,X); pg2.click("#mh-refresh"); pg2.wait_for_timeout(800)
    c=pg2.inner_text("#sec-leads tr:has-text('L-003') td.qcol")
    check("USD value with USD below + 2 quotes", c.split("\n")[0]=="$11,800" and "USD" in c and "2 quotes" in c, c)
    check("column centred", pg2.eval_on_selector("#sec-leads th.qcol","e=>getComputedStyle(e).textAlign")=="center")
    pg2.screenshot(path="leads_qcol.png", clip={"x":700,"y":200,"width":800,"height":400})
    check("no JS errors admin", not e2, e2)
    b.close()
print("FAILED:", FAILS or "none")
