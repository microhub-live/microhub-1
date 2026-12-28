from h import *
exec(open("t_pms.py").read().split("INIT_ED=")[0].split("from h import *")[1])
def setHM(pg, sel, h):
    # press ▲▼ until the picker shows h hours (15-minute steps)
    want=round(h*60/15)*15
    for _ in range(400):
        v=int(pg.get_attribute(sel,"data-v"))
        if v==want: return
        d=want-v
        k = "+h" if d>=60 else "-h" if d<=-60 else "+m" if d>0 else "-m"
        pg.click(sel+" [data-hm='%s']"%k)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,w=1500,h=950); pg.goto(BASE+"/projects/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.click("#mh-refresh"); pg.wait_for_timeout(500)
    # template in hours
    tab(pg,"settings"); pg.wait_for_selector("#tp-n")
    hdr=pg.inner_text("#tp-ed thead")
    check("template: Planned work column (no Days)", "Planned work" in hdr and "Days" not in hdr, hdr)
    check("template: ▲▼ hours and minutes, no text box", pg.locator("#tp-ed .hm").count()>=9 and pg.locator("#tp-ed td input:not([data-n])").count()==0)
    check("picker shows 16 h 00 min for 2 days", pg.inner_text("#tp-h-0 .hv")=="16" and pg.inner_text("#tp-h-0 .mv")=="00", pg.inner_text("#tp-h-0"))
    pg.click("#tp-h-0 [data-hm='+m']"); check("▲ minutes: 16:15", pg.inner_text("#tp-h-0 .mv")=="15")
    pg.click("#tp-h-0 [data-hm='-m']"); pg.click("#tp-h-0 [data-hm='-m']"); check("▼ minutes below 0 takes an hour: 15:45", pg.inner_text("#tp-h-0 .hv")=="15" and pg.inner_text("#tp-h-0 .mv")=="45")
    setHM(pg,"#tp-h-0",1.5); setHM(pg,"#tp-h-1",0.75); setHM(pg,"#tp-h-2",0)
    check("total updates live", "h" in pg.inner_text("#tp-tot"))
    pg.click("#tp-save"); pg.wait_for_timeout(300)
    check("0 hours refused", "set the planned work" in pg.inner_text("#tp-err"), pg.inner_text("#tp-err"))
    setHM(pg,"#tp-h-2",12); pg.click("#tp-save"); pg.wait_for_timeout(600)
    ts=sorted([x for x in db(pg,"pm_template_stages") if x["template_id"]=="tpl1"], key=lambda x:x["seq"])
    check("template saved in hours: 1:30 → 1.5, 45m → 0.75, 12h", ts[0]["hours"]==1.5 and ts[1]["hours"]==0.75 and ts[2]["hours"]==12, [(x["name"],x.get("hours")) for x in ts[:3]])
    # project from template
    tab(pg,"board"); pg.wait_for_timeout(200)
    pg.click("#b-new"); pg.wait_for_selector("#pf-t"); pg.fill("#pf-t","TC51 Toggle"); pg.select_option("#pf-c","cu0"); pg.select_option("#pf-o","Parth"); pg.click(".dchips [data-d='30']"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    st=sorted(db(pg,"pm_stages"), key=lambda x:x["seq"])
    check("project stages carry planned hours", st[0]["plan_hours"]==1.5 and st[2]["plan_hours"]==12, [x.get("plan_hours") for x in st[:3]])
    cell=pg.inner_text("#b-t tbody tr td.dc >> nth=0")
    check("board cell: only the hours, short", cell.strip()=="1:30", cell)
    # not in plan: add a stage to another project only
    pg.click("#b-new"); pg.wait_for_selector("#pf-t"); pg.fill("#pf-t","Load box"); pg.select_option("#pf-c","cu1"); pg.select_option("#pf-o","Meet"); pg.click(".dchips [data-d='15']"); pg.select_option("#pf-tp","tpl2"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    na=pg.locator("#b-t .nd")
    check("not in plan: clear N/A mark", na.count()>=1 and na.first.inner_text()=="N/A" and na.first.bounding_box()["width"]>=28)
    # stage modal: plan hours + late reason
    pg.locator("#b-t tbody tr:has-text('MH0001') .d").first.click(); pg.wait_for_selector("#sm-h")
    check("stage window: ▲▼ picker", pg.locator("#sm-h .hmb").count()==4)
    setHM(pg,"#sm-h",2.25); pg.fill("#sm-pe", "2020-01-05"); pg.click("#sm-save"); pg.wait_for_timeout(600)
    s0=sorted([x for x in db(pg,"pm_stages") if x["project_id"]==db(pg,"pm_projects")[0]["id"]], key=lambda x:x["seq"])[0]
    check("stage plan hours saved 2.25", s0["plan_hours"]==2.25 and s0["plan_end"]=="2020-01-05", (s0.get("plan_hours"), s0.get("plan_end")))
    cell=pg.inner_text("#b-t tbody tr:has-text('MH0001') td.dc >> nth=0")
    check("late cell: late dot", pg.locator("#b-t tbody tr:has-text('MH0001') td.dc >> nth=0").locator(".d.late").count()==1, cell)
    pg.locator("#b-t tbody tr:has-text('MH0001') .d").first.click(); pg.wait_for_selector("[data-a=delay]")
    check("late stage: Why late? button and note", "Please write why" in pg.inner_text("#mh-modalbox"))
    pg.click("[data-a=start]"); pg.wait_for_timeout(500)
    pg.locator("#b-t tbody tr:has-text('MH0001') .d").first.click(); pg.wait_for_selector("[data-a=done]")
    pg.click("[data-a=done]"); pg.wait_for_selector("#dl-t")
    check("marking a late stage done asks why late", "Why late" in pg.inner_text("#mh-modalbox"))
    pg.fill("#dl-t","Customer drawing came late"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    s0=[x for x in db(pg,"pm_stages") if x["id"]==s0["id"]][0]
    check("done with delay reason saved", s0["status"]=="Done" and s0.get("delay_reason")=="Customer drawing came late", (s0["status"], s0.get("delay_reason")))
    pg.hover("#b-t tbody tr:has-text('MH0001') .d >> nth=0"); pg.wait_for_timeout(150)
    tip=pg.inner_text("#pm-tip"); check("hover card: planned, complete by, why late", "Planned" in tip and "Complete by" in tip and "Customer drawing came late" in tip, tip)
    pg.mouse.move(5,5)
    # person filter
    pg.select_option("#b-pe","Meet"); pg.wait_for_timeout(300)
    check("person filter: only projects with Meet's open work", pg.locator("#b-t tbody tr").count()==1 and "MH0002" in pg.inner_text("#b-t tbody"), pg.inner_text("#b-t tbody")[:100])
    check("person summary: stages and hours still to do", "Meet" in pg.inner_text("#b-col") and "still to do" in pg.inner_text("#b-col"), pg.inner_text("#b-col"))
    pg.select_option("#b-pe",""); pg.wait_for_timeout(200)
    # add stage in hours
    pg.click("#b-t .pc:has-text('MH0001')"); pg.wait_for_selector("#pm-add"); pg.click("#pm-add"); pg.wait_for_selector("#as-n")
    pg.fill("#as-n","Second trial"); setHM(pg,"#as-d",3.5); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    ns=[x for x in db(pg,"pm_stages") if x["name"]=="Second trial"]
    check("add stage with 3h 30m", ns and ns[0]["plan_hours"]==3.5, ns and ns[0].get("plan_hours"))
    check("project window: Planned column in hours", "Planned" in pg.inner_text("#mh-modalbox .stt thead") and "3h 30m" in pg.inner_text("#mh-modalbox .stt"))
    pg.click("#pm-x"); pg.wait_for_timeout(200)
    # admin 🗑 on the board – delete everywhere even when done
    tab(pg,"board"); pg.wait_for_timeout(300)
    name0=s0["name"]
    pg.hover("#b-t th.stc[data-col='%s']" % name0); pg.click("#b-t th.stc[data-col='%s'] .sdel" % name0); pg.wait_for_selector("#mh-ok")
    t=pg.inner_text("#mh-modalbox"); check("delete-everywhere asks first, says started/done count", "Delete stage" in t and "already started or done" in t, t)
    pg.click("#mh-ok"); pg.wait_for_timeout(800)
    check("stage deleted from all projects and templates", not any(x["name"]==name0 for x in db(pg,"pm_stages")) and not any(x["name"]==name0 for x in db(pg,"pm_template_stages")))
    check("column gone from the board", pg.locator("#b-t th.stc[data-col='%s']" % name0).count()==0)
    seqs=sorted([x["seq"] for x in db(pg,"pm_stages") if x["project_id"]==db(pg,"pm_projects")[0]["id"]]); check("stage numbers closed up", seqs==list(range(1,len(seqs)+1)), seqs)
    # template: stage taken out → delete from projects of that template
    tab(pg,"settings"); pg.wait_for_selector("#tp-n")
    gone=pg.input_value("#tp-ed [data-n='0']"); pg.click("#tp-ed [data-rm='0']"); pg.click("#tp-save"); pg.wait_for_timeout(500)
    t=pg.inner_text("#mh-modalbox"); check("template stage taken out: offer to delete from projects", "Taken out of the template" in t and gone in t, t)
    pg.click("#mh-ok"); pg.wait_for_timeout(800)
    check("deleted from the projects of that template", not any(x["name"]==gone and x["project_id"]==db(pg,"pm_projects")[0]["id"] for x in db(pg,"pm_stages")))
    # team: hours still to do
    tab(pg,"team"); pg.wait_for_timeout(300); check("team: hours still to do", "Hours still to do" in pg.inner_text("#tm-t"))
    pg.screenshot(path="/tmp/pm_team.png")
    check("no JS errors", not errs, errs)
    pg.context.close()
    # non-admin: no 🗑
    pg,errs=page(b,"window.__role='editor'; window.__name='Parth';",w=1500,h=950); pg.goto(BASE+"/projects/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.wait_for_timeout(500)
    check("user: no 🗑 on stage names", pg.locator("#b-t .sdel").count()==0)
    b.close()
print("FAILED:", FAILS or "none")
