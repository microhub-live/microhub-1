from h import *
SEED="""() => { var t=window.__mock.t;
 t.crm_leads=[{id:'l1',lead_no:'L-001',lead_date:'2026-12-20',company:'Tata',temperature:'Hot',stage:'Inquiry stage',handled_by:'Parth',entered_by:'Pratham',created_at:'2026-12-20T05:00:00Z'},
  {id:'l2',lead_no:'L-002',lead_date:'2026-12-22',company:'Bosch',temperature:'Medium',stage:'New',handled_by:'Mayank',entered_by:'Meet',created_at:'2026-12-22T05:00:00Z'}];
 t.crm_quotations=[]; window.__save(); }"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,w=1500); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.click("#mh-refresh"); pg.wait_for_timeout(800)
    r=pg.inner_text("#sec-leads tbody tr:has-text('L-001')")
    check("row shows engineer and entered by", "Parth" in r and "✍ Pratham" in r, r)
    check("header", "Engineer / entered by" in pg.inner_text("#sec-leads thead"))
    sel=pg.locator("#sec-leads select").filter(has_text="Entered by")
    check("Entered by filter under the column", sel.count()==1)
    sel.select_option("Meet"); pg.wait_for_timeout(300)
    check("filter works", pg.locator("#sec-leads tbody tr:has-text('L-002')").count()==1 and pg.locator("#sec-leads tbody tr:has-text('L-001')").count()==0)
    sel.select_option(index=0); pg.wait_for_timeout(300)
    pg.click("#sec-leads tbody tr:has-text('L-001') button[data-act=view]"); pg.wait_for_timeout(300)
    check("view shows Lead entered by", "Lead entered by" in pg.inner_text("#mh-modalbox") and "Pratham on" in pg.inner_text("#mh-modalbox"))
    pg.keyboard.press("Escape")
    pg.screenshot(path="entby.png", clip={"x":600,"y":150,"width":900,"height":350})
    tab(pg,"dash"); check("dashboard pie", "Pratham" in pg.inner_text("#c-entby"))
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
