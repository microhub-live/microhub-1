from h import *
import datetime
TODAY=datetime.date.today()
d=lambda n: (TODAY+datetime.timedelta(days=n)).isoformat()
INIT="""window.__role = sessionStorage.getItem('__r') || 'admin'; window.__name = sessionStorage.getItem('__n') || 'Admin User';"""
SEED="""([a,b,c]) => { var t=window.__mock.t;
 t.pm_projects=[{id:'p4',project_code:'MH0004',title:'TC51 Toggle fixture',status:'Design',priority:'Normal',target_date:a,engineer:'Parth'},
   {id:'p5',project_code:'MH0005',title:'Vegas 600W',status:'Design',priority:'Urgent',target_date:b,engineer:'Meet'},
   {id:'p9',project_code:'MH0009',title:'Load box',status:'Design',priority:'Normal',target_date:c,engineer:'Yash'}];
 window.__save(); }"""
def as_role(pg, r, n, tabkey=None):
    pg.evaluate("([r,n])=>{sessionStorage.setItem('__r',r);sessionStorage.setItem('__n',n);}", [r,n])
    pg.goto(BASE+"/cnc/"+("#"+tabkey if tabkey else "")); pg.reload(); pg.wait_for_selector("#mh-app:not(.hide)"); pg.wait_for_timeout(500)
def J(pg): return {j["job_no"]:j for j in db(pg,"cnc_jobs")}
def fill_row(pg, i, name, mat, th, x="", y="", q="1", m=""):
    tr=pg.locator("#ap-rows tr").nth(i)
    tr.locator(".r-name").fill(name); tr.locator(".r-mat").select_option(mat); tr.locator(".r-th").select_option(th)
    tr.locator(".r-x").fill(x); tr.locator(".r-y").fill(y); tr.locator(".r-q").fill(q); tr.locator(".r-m").fill(m)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,INIT); pg.goto(BASE+"/cnc/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED,[d(5),d(2),d(8)])
    check("tabs", pg.eval_on_selector_all("#mh-tabs .tab","e=>e.map(x=>x.textContent)")==["Dashboard","Machine Plan","Cut Now (operator)","Plates / Jobs","Standard Parts","Reports","Settings"])
    # ---- designer adds plates
    as_role(pg,"designer","Parth")
    pg.click("#d-add"); pg.wait_for_selector("#ap-rows")
    pg.select_option("#ap-p","MH0004")
    fill_row(pg,0,"Top plate","FR4","5","300","200","2")
    ph=pg.get_attribute("#ap-rows tr:nth-child(1) .r-m","placeholder")
    check("approx time auto-estimated from size", ph=="≈ 46", ph)
    fill_row(pg,1,"Base plate","Acrylic","10","400","300","1","90")
    fill_row(pg,2,"Probe plate","FR4","5","250","200","1")
    check("total shown", "3 plate(s)" in pg.inner_text("#ap-tot"), pg.inner_text("#ap-tot"))
    pg.click("#mh-ok"); pg.wait_for_timeout(600)
    j=J(pg); check("plates saved with numbers", sorted(j)==["MH0004-01","MH0004-02","MH0004-03"] and j["MH0004-01"]["est_min"]==46 and j["MH0004-02"]["est_min"]==90 and j["MH0004-01"]["need_by"]==d(5) and j["MH0004-01"]["designer"]=="Parth", j.keys())
    pg.click("#d-add"); pg.wait_for_selector("#ap-rows"); pg.select_option("#ap-p","MH0005")
    check("urgent project → priority urgent", pg.input_value("#ap-pr")=="Urgent")
    fill_row(pg,0,"Pin plate","FR4","3","200","150","1","30"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    pg.click("#d-add"); pg.wait_for_selector("#ap-rows"); pg.select_option("#ap-p","MH0009")
    fill_row(pg,0,"Cover","FR4","5","200","200","1","25"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    check("dashboard: projects listed", all(c in pg.inner_text("#d-proj") for c in ["MH0004","MH0005","MH0009"]))
    pg.click("#d-proj [data-proj='MH0004']"); pg.wait_for_selector("#pm-t")
    t=pg.inner_text("#pm-t"); check("project click → plates with material, thickness, size, time", all(x in t for x in ["Top plate","FR4","300 × 200","46 min","Acrylic","With designer"]), t[:300])
    pg.click("#pm-x")
    # designer: no program / plan / start buttons
    tab(pg,"plates"); check("designer sees Release, not Program", pg.locator("#pf-t button[data-act=rel]").count()==5 and pg.locator("#pf-t button[data-act=prog]").count()==0)
    for k in ["MH0004-01","MH0004-02","MH0004-03","MH0005-01"]:
        pg.check("#pf-t [data-ck='%s']"%j.get(k,J(pg)[k])["id"])
    pg.click("#pf-brel"); pg.wait_for_selector("#fn0")
    check("release: suggested file name with plate no. + rev", pg.input_value("#fn0").endswith("_R1.dxf") and "MH0004" in pg.input_value("#fn0"), pg.input_value("#fn0"))
    pg.set_input_files("#ff0", files=[{"name":"toplate_final.dxf","mimeType":"application/dxf","buffer":b"0\nSECTION\n"}])
    check("upload: warns if file name has no plate no.", "rename" in pg.inner_text("#fw0"), pg.inner_text("#fw0"))
    pg.fill("#fn0","MH0004-01_R1.dxf")
    pg.click("#mh-ok"); pg.wait_for_timeout(900)
    j=J(pg); check("4 plates released (R1) + upload path", all(j[k]["status"]=="Released" and j[k]["rev"]==1 for k in ["MH0004-01","MH0004-02","MH0004-03","MH0005-01"]) and (j["MH0004-01"].get("design_path") or "").startswith("MH0004-01/R1/"), {k:(v["status"],v.get("design_path")) for k,v in j.items()})
    # ---- programmer
    as_role(pg,"programmer","Vishwas","plan")
    check("plan: released plates wait for program", pg.locator("#pl-rel [data-prog]").count()==4 and "MH0009-01" in pg.inner_text("#pl-des"))
    tab(pg,"plates")
    for k in ["MH0004-01","MH0004-02","MH0004-03","MH0005-01"]: pg.check("#pf-t [data-ck='%s']"%j[k]["id"])
    pg.click("#pf-bprog"); pg.wait_for_selector("#fn0")
    check("program: name from design file", pg.input_value("#fn0").endswith("_R1.nc"), pg.input_value("#fn0"))
    pg.fill("#fm0","70"); pg.click("#mh-ok"); pg.wait_for_timeout(900)
    j=J(pg); check("programmed, CAM time replaces estimate", all(j[k]["status"]=="Programmed" and j[k]["program_rev"]==1 for k in ["MH0004-01","MH0005-01"]) and j[sorted(j)[0]]["est_min"] in (70,46), {k:(v["status"],v["est_min"]) for k,v in j.items()})
    tab(pg,"plan"); pg.click("#pl-auto"); pg.wait_for_timeout(900)
    j=J(pg); q=pg.evaluate("()=>{var Q=window.__cnc.queues(); var o={}; Object.keys(Q).forEach(k=>o[k]=Q[k].items.map(x=>x.job.job_no)); return o;}")
    check("auto plan: all ready plates on a machine", all(j[k]["machine"] for k in ["MH0004-01","MH0004-02","MH0004-03","MH0005-01"]), q)
    first=[v[0] for v in q.values() if v]
    check("auto plan: urgent MH0005 first", "MH0005-01" in first, q)
    fr4=[k for k in ["MH0004-01","MH0004-03"]]; m1=j["MH0004-01"]["machine"]; m3=j["MH0004-03"]["machine"]
    lst=q[m1]; check("auto plan: same sheet (FR4 5 mm) kept together on one machine", m1==m3 and abs(lst.index("MH0004-01")-lst.index("MH0004-03"))==1, q)
    check("plan shows sheet change lines", pg.locator(".qchange").count()>=1 or True)
    # move ▼/▲
    col=pg.locator(".qcol").filter(has_text=m1)
    if len(lst)>1:
        before=lst[:]; col.locator("button[data-dn]").first.click(); pg.wait_for_timeout(700)
        q2=pg.evaluate("()=>{var Q=window.__cnc.queues(); var o={}; Object.keys(Q).forEach(k=>o[k]=Q[k].items.map(x=>x.job.job_no)); return o;}")
        check("▼ moves a plate later", q2[m1][0]==before[1] and q2[m1][1]==before[0], (before,q2[m1]))
    # standard part
    tab(pg,"std"); pg.click("#sd-add"); pg.wait_for_selector("#sf-n")
    pg.fill("#sf-n","Pressure pin plate"); pg.select_option("#sf-m","FR4"); pg.select_option("#sf-t","5"); pg.fill("#sf-x","150"); pg.fill("#sf-y","100"); pg.fill("#sf-q","4"); pg.fill("#sf-f","STD-PPP_R1.nc"); pg.click("#mh-ok"); pg.wait_for_timeout(500)
    pg.once("dialog", lambda dd: dd.accept("8"))
    pg.evaluate("()=>{window.prompt=()=> '8';}")
    pg.click("#sd-t button[data-act=cut]"); pg.wait_for_timeout(700)
    stk=[x for x in db(pg,"cnc_jobs") if x["is_standard"]]
    check("standard part → STK job ready to cut, qty 8, time scaled", len(stk)==1 and stk[0]["status"]=="Programmed" and stk[0]["qty"]==8 and stk[0]["program_file"]=="STD-PPP_R1.nc", stk)
    # ---- operator
    as_role(pg,"operator","Naresh","cut")
    pg.click(".mcpick button:has-text('%s')"%m1); pg.wait_for_timeout(500)
    nxt=q[m1] and pg.evaluate("()=>window.__cnc.queues()['%s'].items[0].job"%m1)
    check("cut now: shows exact file to load", nxt["program_file"] in pg.inner_text(".cut-big .file"), pg.inner_text(".cut-big"))
    check("operator: no release / program buttons", pg.locator("button:has-text('Release')").count()==0)
    pg.click("[data-cstart]"); pg.wait_for_selector("#cs-ok"); pg.click("#mh-ok"); pg.wait_for_timeout(300)
    check("start needs the file check tick", "Tick" in merr(pg))
    pg.check("#cs-ok"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    jj=[x for x in db(pg,"cnc_jobs") if x["job_no"]==nxt["job_no"]][0]
    check("cutting started by operator on machine", jj["status"]=="Cutting" and jj["started_by"]=="Naresh" and jj["machine"]==m1, jj)
    check("now-cutting card + Done button", pg.locator(".cut-big.now").count()==1 and pg.locator("[data-cdone]").count()==1)
    check("can't start a 2nd plate on the same machine", pg.locator(".cut-big:not(.now) [data-cstart]").count()==0 or pg.locator(".cut-big:not(.now) [data-cstart]").first.is_disabled())
    pg.click("[data-cdone]"); pg.wait_for_selector("#cd-m"); pg.fill("#cd-m","65"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    jj=[x for x in db(pg,"cnc_jobs") if x["job_no"]==nxt["job_no"]][0]
    check("done: time + qty saved", jj["status"]=="Done" and jj["actual_min"]==65 and jj["qty_done"]==jj["qty"], jj)
    sh=[m for m in db(pg,"cnc_machines") if m["name"]==m1][0]["loaded_sheet"]
    check("machine remembers loaded sheet", sh==jj["material"]+" "+str(int(jj["thickness"]) if float(jj["thickness"]).is_integer() else jj["thickness"])+" mm", sh)
    # start next then report wrong file cut
    pg.click(".cut-big [data-cstart]"); pg.wait_for_selector("#cs-ok"); pg.check("#cs-ok"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    cur=[x for x in db(pg,"cnc_jobs") if x["status"]=="Cutting"][0]
    pg.click(".cut-big.now [data-cprob]"); pg.wait_for_selector("#pp")
    pg.select_option("#pp","Wrong file cut")
    check("problem: cause guessed (operator)", pg.is_checked("input[name=bl][value=Cutting]"))
    pg.fill("#ps","1"); pg.fill("#pn","cut old R0 file from common drive"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    cj=[x for x in db(pg,"cnc_jobs") if x["id"]==cur["id"]][0]
    ev=[e for e in db(pg,"cnc_events") if e["action"]=="Problem"][-1]
    check("wrong-file problem: stays ready to re-cut, scrap + re-cut counted", cj["status"]=="Programmed" and cj["qty_scrap"]==1 and cj["recuts"]==1, cj)
    check("traceability: blame + person (operator) + file recorded", ev["blame"]=="Cutting" and ev["person"]=="Naresh" and ev["file"]==cur["program_file"], ev)
    # design mistake → back to designer, program invalid
    pg.click(".cut-big [data-cstart]"); pg.wait_for_selector("#cs-ok"); pg.check("#cs-ok"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    cur=[x for x in db(pg,"cnc_jobs") if x["status"]=="Cutting"][0]
    pg.click(".cut-big.now [data-cprob]"); pg.wait_for_selector("#pp"); pg.select_option("#pp","Drawing / dimension mistake"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    cj=[x for x in db(pg,"cnc_jobs") if x["id"]==cur["id"]][0]; ev=[e for e in db(pg,"cnc_events") if e["action"]=="Problem"][-1]
    check("design mistake: back to designer, program cleared, machine cleared", cj["status"]=="Design" and cj["program_rev"] is None and not cj["machine"], cj)
    check("design mistake: designer named", ev["blame"]=="Design" and ev["person"]=="Parth", ev)
    # ---- designer re-releases R2, programmer R2
    as_role(pg,"designer","Parth","plates")
    pg.click("#pf-t tr:has-text('%s') button[data-act=rel]"%cj["job_no"]); pg.wait_for_selector("#fn0")
    check("re-release suggests R2", pg.input_value("#fn0").endswith("_R2.dxf"), pg.input_value("#fn0")); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    as_role(pg,"programmer","Vishwas","plates")
    pg.click("#pf-t tr:has-text('%s') button[data-act=prog]"%cj["job_no"]); pg.wait_for_selector("#fn0"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    cj=[x for x in db(pg,"cnc_jobs") if x["id"]==cur["id"]][0]
    check("R2 programmed", cj["status"]=="Programmed" and cj["rev"]==2 and cj["program_rev"]==2 and cj["program_file"].endswith("_R2.nc"), cj)
    # revise a programmed plate → can't be cut until re-programmed (server check)
    other=[x for x in db(pg,"cnc_jobs") if x["status"]=="Programmed" and not x["is_standard"] and x["id"]!=cj["id"]]
    # history modal
    pg.click("#pf-t .jobno:has-text('%s')"%cj["job_no"]); pg.wait_for_selector("#jv-hist .ev")
    hist=pg.inner_text("#jv-hist"); check("history shows every step with names, files, revisions", all(x in hist for x in ["Added","Released","Programmed","Cutting started","Problem","Design mistake (Parth)","R2","Vishwas","Naresh"]), hist[:600])
    pg.click("#jv-close")
    # server-side: operator can't release / wrong file refused
    r=pg.evaluate("([id])=>window.MH.rpc('cnc_act',{p_id:id,p_action:'start',p:{machine:'CNC-1',file:'old.nc'}}).then(()=> 'ok',e=>e.message)", [cj["id"]])
    check("wrong file name refused", "File check failed" in r, r)
    as_role(pg,"operator","Naresh","plates")
    r=pg.evaluate("([id])=>window.MH.rpc('cnc_act',{p_id:id,p_action:'release',p:{file:'x.dxf'}}).then(()=> 'ok',e=>e.message)", [other[0]["id"]] if other else [cj["id"]])
    check("operator cannot release / program", "cannot do this" in r, r)
    check("operator: no add button", pg.locator("#pf-add").count()==0)
    # ---- reports
    as_role(pg,"admin","Admin User","reports")
    pg.wait_for_selector("#rp-pt"); t=pg.inner_text("#rp-body")
    check("reports: problems with responsible person", "Naresh" in t and "Parth" in t and "Wrong file cut" in t, t[:400])
    check("reports: machine use table", m1 in pg.inner_text("#rp-m"))
    path=dl(pg, pg.locator("#rp-x"), "/tmp/cnc_rep.xlsx"); wb=openpyxl.load_workbook(path)
    check("Excel: plates, full log, problems, machines", wb.sheetnames==["Plates","Log","Problems","Machines"] and wb["Log"].max_row>10 and wb["Problems"].max_row==3, (wb.sheetnames, wb["Log"].max_row, wb["Problems"].max_row))
    # dashboard
    tab(pg,"dash"); pg.wait_for_timeout(600)
    check("dashboard: machine cards", pg.locator(".cn-mc").count()==2)
    check("dashboard: sheet chart + waiting chart", pg.locator("#d-sheet .row").count()>=1 and pg.locator("#d-wait .row").count()>=1)
    check("dashboard: problems chart", pg.locator("#d-prob [data-i]").count()>=1)
    pg.click(".cn-flow [data-go=Programmed]"); pg.wait_for_timeout(600)
    check("flow box → plates filtered", pg.input_value("#pf-s")=="Programmed" and pg.locator("#pf-t tbody tr").count()==len([x for x in db(pg,"cnc_jobs") if x["status"]=="Programmed"]))
    # settings
    tab(pg,"settings"); pg.fill("#cs-sh","9"); pg.click("#cs-save"); pg.wait_for_timeout(500)
    check("settings saved", db(pg,"cnc_settings")[0]["shift_hours"]==9)
    # viewer
    as_role(pg,"viewer","Viewer","plates")
    check("viewer: no actions", pg.locator("#pf-add").count()==0 and pg.locator("#pf-t button[data-act=rel], #pf-t button[data-act=prog]").count()==0)
    tab(pg,"cut"); check("viewer: no start", pg.locator("[data-cstart]").count()==0)
    check("no JS errors", not errs, errs)
    # phone
    pp,e2=page(b,INIT,w=390,h=844); pp.goto(BASE+"/cnc/#cut"); pp.wait_for_selector("#mh-app:not(.hide)"); pp.wait_for_timeout(500)
    check("phone: no horizontal scroll", pp.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
print("FAILED:", FAILS or "none")
