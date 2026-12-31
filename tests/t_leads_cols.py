from h import *
import datetime
d=lambda n: (datetime.date.today()-datetime.timedelta(days=n)).isoformat()
SEED="""(x) => { var t=window.__mock.t;
 t.crm_leads=[{id:'l1',lead_no:'L-001',lead_date:x.d20,company:'Tata Electronics',temperature:'Hot',stage:'Inquiry stage',approx_value:500000},
  {id:'l2',lead_no:'L-002',lead_date:x.d10,company:'Bosch',temperature:'Hot',stage:'Quotation Sent',approx_value:300000},
  {id:'l3',lead_no:'L-003',lead_date:x.d3,company:'Siemens',temperature:'Cold',stage:'New',approx_value:100000},
  {id:'l4',lead_no:'L-004',lead_date:x.d40,company:'Old Co',temperature:'Hot',stage:'Won',approx_value:100000}];
 t.crm_quotations=[{id:'q1',lead_id:'l2',quote_no:'CSQ/101/26-27',status:'Sent',total:250000,currency:'INR',sent_at:x.d8+'T10:00:00Z'},
  {id:'q2',lead_id:'l2',quote_no:'CSQ/115/26-27',status:'Sent',total:236000,currency:'INR',sent_at:x.d5+'T10:00:00Z'},
  {id:'q3',lead_id:'l2',quote_no:'CSQ/120/26-27',status:'Draft',total:999999,currency:'INR'},
  {id:'q4',lead_id:'l4',quote_no:'CSQ/090/26-27',status:'Won',total:95000,currency:'INR',sent_at:x.d38+'T10:00:00Z'}];
 window.__save(); }"""
X={"d20":d(20),"d10":d(10),"d3":d(3),"d40":d(40),"d8":d(8),"d5":d(5),"d38":d(38)}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,w=1500); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED,X); pg.click("#mh-refresh"); pg.wait_for_timeout(800)
    row=lambda n: pg.inner_text("#sec-leads tbody tr:has-text('%s')"%n)
    check("hot open leads have the red dot (2), won hot lead not", pg.locator("#sec-leads .hotdot").count()==2)
    check("L-001: 20 days, no quotation yet, red", "20 days" in row("L-001") and "no quotation yet" in row("L-001") and pg.locator("#sec-leads tr:has-text('L-001') .agebad").count()>=1, row("L-001"))
    check("L-002: quoted in 2 days, last value 2,36,000 with '2 quotes'", "quoted in 2 days" in row("L-002") and "2,36,000" in row("L-002") and pg.inner_text("#sec-leads tr:has-text('L-002') .qn")=="2 quotes", row("L-002"))
    pg.hover("#sec-leads tr:has-text('L-002') .qn"); pg.wait_for_timeout(150); tip=pg.inner_text(".qtip")
    check("hover card: each quotation no., date, value – not the draft; last on top", pg.is_visible(".qtip") and "CSQ/101" in tip and "CSQ/115" in tip and "2,50,000" in tip and "CSQ/120" not in tip and tip.index("CSQ/115")<tip.index("CSQ/101"), tip)
    pg.screenshot(path="leads_qtip.png", clip={"x":500,"y":250,"width":1000,"height":350})
    pg.mouse.move(5,5); pg.wait_for_timeout(100); check("card hides when the mouse leaves", not pg.is_visible(".qtip"))
    check("L-004: PO received", "PO received" in row("L-004"))
    s=pg.inner_text("#sec-leads .summary")
    check("summary: quoted total + waiting count", "Quoted" in s and "without quotation for more than 7 days" in s, s)
    check("light red line only for the hot lead without quotation (L-001), not the quoted one (L-002)", pg.locator("#sec-leads tr.hotrow").count()==1 and "L-001" in pg.inner_text("#sec-leads tr.hotrow"))
    ths=pg.eval_on_selector_all("#sec-leads thead tr.fltrow th","e=>e.map(x=>{var s=x.querySelector('select'); return s? s.options[0].textContent : ''})")
    check("filters under their columns", ths[:8]==["Type: all","Follow-up: all","Age: all","Company: all","","Engineer: all","Stage: all","Quotation: all"], ths)
    pg.select_option("#sec-leads tr.fltrow select >> nth=3","Bosch"); pg.wait_for_timeout(300)
    check("company filter under the column works", pg.locator("#sec-leads tbody tr").count()==1 and "Bosch" in pg.inner_text("#sec-leads tbody") and pg.locator("#sec-leads tr.fltrow select").count()>=7)
    pg.select_option("#sec-leads tr.fltrow select >> nth=3",""); pg.wait_for_timeout(300)
    check("still under the columns after the table is drawn again", pg.locator("#sec-leads tbody tr").count()==4 and pg.locator("#sec-leads tr.fltrow select").count()>=7)
    pg.evaluate("()=>{ var t=window.__mock.t; t.crm_leads[0].next_followup='2020-01-01'; window.__save(); }"); pg.click("#mh-refresh"); pg.wait_for_timeout(600)
    pg.select_option("#sec-leads tr.fltrow select >> nth=1","Overdue"); pg.wait_for_timeout(300)
    check("follow-up filter: overdue", pg.locator("#sec-leads tbody tr").count()==1 and "L-001" in pg.inner_text("#sec-leads tbody"))
    pg.screenshot(path="leads_filters.png", clip={"x":0,"y":140,"width":1500,"height":420})
    pg.select_option("#sec-leads tr.fltrow select >> nth=1",""); pg.wait_for_timeout(300)
    pg.evaluate("()=>{ var l=window.__mock.t.crm_leads[0]; l.project_name='Very long project name for the automatic end of line testing station with vision'; window.__save(); }"); pg.click("#mh-refresh"); pg.wait_for_timeout(600)
    cl=pg.locator("#sec-leads .clip:not(.co)").first
    pg.screenshot(path="leads_hot.png", clip={"x":0,"y":280,"width":1500,"height":330})
    def boxes(lead):
        return pg.evaluate("(n)=>{ var tr=[...document.querySelectorAll('#sec-leads tbody tr')].find(t=>t.textContent.includes(n)); var o={}; tr.querySelectorAll('td.act .btn').forEach(b=>{ var r=b.getBoundingClientRect(); o[b.dataset.act]=[Math.round(r.left),Math.round(r.top),Math.round(r.width)]; }); return o; }", lead)
    a,bb=boxes("L-004"),boxes("L-003")
    check("buttons: View+Update on top, Quotation across, Edit+Delete under", a["view"][1]==a["upd"][1] and a["quote"][1]>a["view"][1] and a["edit"][1]>a["quote"][1] and a["edit"][1]==a["del"][1] and a["quote"][2]>a["view"][2]*1.8, a)
    check("same size with PO (L-004) as with pending quotation (L-003)", a["quote"][2]==bb["quote"][2] and a["view"][2]==bb["view"][2], (a,bb))
    pg.screenshot(path="leads_btns.png", clip={"x":900,"y":280,"width":600,"height":460})
    check("long project name is cut, full name on hover", cl.get_attribute("title").startswith("Very long project name") and cl.evaluate("e=>e.scrollWidth>e.clientWidth") and cl.evaluate("e=>e.getBoundingClientRect().width")<=172)
    # lead without quotation: the Multi/Single window closes (Close and ✕)
    pg.click("#sec-leads tr:has-text('L-003') button[data-act=quote]"); pg.wait_for_selector(".modebtn")
    pg.click("#cm-close"); pg.wait_for_timeout(300)
    check("no quotation yet: Close shuts the Multi/Single window", not pg.is_visible("#mh-modal"))
    pg.click("#sec-leads tr:has-text('L-003') button[data-act=quote]"); pg.wait_for_selector(".modebtn")
    pg.click("#mh-modalbox .mh-x"); pg.wait_for_timeout(300)
    check("…and ✕ shuts it too", not pg.is_visible("#mh-modal"))
    pg.click("#sec-leads tr:has-text('L-002') button[data-act=quote]"); pg.wait_for_selector("#ql-new"); pg.click("#ql-new"); pg.wait_for_selector(".modebtn")
    pg.click("#cm-back"); pg.wait_for_selector("#ql-t")
    check("from the list: ← Back goes back to the quotation list", pg.is_visible("#ql-t")); pg.click("#ql-close"); pg.wait_for_timeout(300)
    # quotation View (preview without download)
    pg.click("#sec-leads tr:has-text('L-002') button[data-act=quote]"); pg.wait_for_selector("#ql-t")
    hdr=pg.inner_text("#ql-t tbody tr >> nth=0")
    check("quotation list: 👁 View next to Edit", "👁 View" in hdr and "Edit" in hdr and "PDF" in hdr, hdr)
    pg.click("#ql-t tbody tr >> nth=0 >> button[data-act=view]"); pg.wait_for_selector("iframe.qvframe", timeout=8000)
    src=pg.get_attribute("iframe.qvframe","src")
    check("View shows the quotation on screen (no download)", src.startswith("blob:"), src)
    pg.click("#qv-edit"); pg.wait_for_timeout(500)
    check("✎ Edit from the view opens the quotation form", pg.locator("#q-uuts, #q-code-0, #q-back").count()>0)
    pg.select_option("#sec-leads select[data-f=age]","No quotation after 7 days") if pg.locator("#sec-leads select[data-f=age]").count() else None
    pg.screenshot(path="leads_cols.png", clip={"x":0,"y":0,"width":1500,"height":700})
    check("no JS errors", not errs, errs)
    pg2,e2=page(b, init="window.__role='editor'; window.__values=false;"); pg2.goto(BASE+"/crm/#leads"); pg2.wait_for_selector("#mh-app:not(.hide)"); pg2.evaluate(SEED,X); pg2.click("#mh-refresh"); pg2.wait_for_timeout(800)
    check("user without value right also sees Quote value (works on leads/quotations)", "Quote value" in pg2.inner_text("#sec-leads thead") and pg2.locator("#sec-leads .qv").count()==2, pg2.inner_text("#sec-leads thead"))
    check("…but not the approx. value total", "Total approx. value" not in pg2.inner_text("#sec-leads .summary") and "my quoted value" in pg2.inner_text("#sec-leads .summary"))
    check("…but sees hot dot and age", pg2.locator("#sec-leads .hotdot").count()==2 and "20 days" in pg2.inner_text("#sec-leads tbody"))
    b.close()
print("FAILED:", FAILS or "none")
