from h import *
SEED="""() => { var t=window.__mock.t; t.customers=[{id:'cu0',prefix:'TEL',company_name:'Tata Electronics',status:'Active',country:'India'}]; window.__save(); }"""
def newp(pg,code,name,owner):
    pg.click("#b-new"); pg.wait_for_selector("#pf-t")
    if code: pg.fill("#pf-code",code)
    pg.fill("#pf-t",name); pg.select_option("#pf-c","cu0"); pg.select_option("#pf-o",owner); pg.click(".dchips [data-d='30']"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/projects/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.click("#mh-refresh"); pg.wait_for_timeout(500)
    newp(pg,"mh0618","Typed code fixture","Parth")
    pr=db(pg,"pm_projects")
    check("typed code is used (uppercase)", [x["project_code"] for x in pr]==["MH0618"], [x["project_code"] for x in pr])
    newp(pg,"MH0618","Same code","Meet")
    check("same code again is refused", "already used" in merr(pg), merr(pg))
    pg.click("#mh-cancel"); pg.wait_for_timeout(200)
    newp(pg,"","Auto code","Meet"); newp(pg,"","Auto 2","Meet")
    codes=sorted(x["project_code"] for x in db(pg,"pm_projects"))
    check("empty code = next in series", len(codes)==3 and "MH0618" in codes, codes)
    # deliver one, hold one
    pr=[x for x in db(pg,"pm_projects") if x["title"]=="Auto 2"][0]
    pg.evaluate("(id)=>{var x=window.__mock.t.pm_projects.find(p=>p.id===id); x.state='Completed'; window.__save();}", pr["id"])
    pr=[x for x in db(pg,"pm_projects") if x["title"]=="Auto code"][0]
    pg.evaluate("(id)=>{var x=window.__mock.t.pm_projects.find(p=>p.id===id); x.state='On hold'; window.__save();}", pr["id"])
    pg.click("#mh-refresh"); pg.wait_for_timeout(600)
    ch=pg.inner_text("#b-chips")
    check("chips: Pending 1, Hold 1, Delivered 1, All 3", "Pending 1" in ch and "Hold 1" in ch and "Delivered 1" in ch and "All 3" in ch, ch)
    pg.click("#b-chips [data-stc='Completed']"); pg.wait_for_timeout(300)
    check("Delivered chip shows delivered only", pg.locator("#b-t tbody tr").count()==1 and "on" in pg.get_attribute("#b-chips [data-stc='Completed']","class"))
    pg.click("#b-chips [data-stc='*']"); pg.wait_for_timeout(300)
    check("All chip shows 3", pg.locator("#b-t tbody tr").count()==3)
    ow=pg.eval_on_selector_all("#b-ow option","e=>e.map(x=>x.textContent)")
    check("owner filter shows pending count", any("Parth (1 pending)"==o for o in ow) and any("Meet (0 pending)"==o for o in ow), ow)
    st=pg.eval_on_selector_all("#b-st option","e=>e.map(x=>x.textContent)")
    check("state list words: Pending, Hold, Delivered", "Pending" in st and "Hold" in st and "Delivered" in st, st)
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
