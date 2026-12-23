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
DXF={"name":"MH0004 all plates.dxf","mimeType":"application/dxf","buffer":b"0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n"}
def as_role(pg, r, n, tabkey=None):
    pg.evaluate("([r,n])=>{sessionStorage.setItem('__r',r);sessionStorage.setItem('__n',n);}", [r,n])
    pg.goto(BASE+"/cnc/"+("#"+tabkey if tabkey else "")); pg.reload(); pg.wait_for_selector("#mh-app:not(.hide)"); pg.wait_for_timeout(500)
def J(pg): return {j["job_no"]:j for j in db(pg,"cnc_jobs")}
def fill_row(pg, tb, i, name, mat, th, x="", y="", q="1", m=""):
    tr=pg.locator(tb+" tr").nth(i)
    tr.locator(".r-name").fill(name); tr.locator(".r-mat").select_option(mat); tr.locator(".r-th").select_option(th)
    tr.locator(".r-x").fill(x); tr.locator(".r-y").fill(y); tr.locator(".r-q").fill(q); tr.locator(".r-m").fill(m)
def upload(pg, code, rows, fname, pr=None):
    tab(pg,"upload"); pg.wait_for_selector("#up-rows")
    pg.select_option("#up-p", code)
    if pr: pg.select_option("#up-pr", pr)
    pg.set_input_files("#up-f", files=[dict(DXF, name=fname)])
    while pg.locator("#up-rows tr").count()<len(rows): pg.click("#up-more")
    for i,r in enumerate(rows): fill_row(pg,"#up-rows",i,*r)
    pg.click("#up-go"); pg.wait_for_timeout(900)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,INIT); pg.goto(BASE+"/cnc/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED,[d(5),d(2),d(8)])
    check("tabs", pg.eval_on_selector_all("#mh-tabs .tab","e=>e.map(x=>x.textContent)")==["Dashboard","⬆ Upload File","Machine Plan","Cut Now (operator)","Files & Plates","Standard Parts","Reports","Settings"])
    # ---- designer uploads one file with 3 plates
    as_role(pg,"designer","Parth","upload")
    pg.click("#up-go"); pg.wait_for_timeout(200); check("project needed", "project" in pg.inner_text("#up-err").lower())
    pg.select_option("#up-p","MH0004"); pg.click("#up-go"); pg.wait_for_timeout(200); check("file / plate needed", "file" in pg.inner_text("#up-err").lower() or "plate" in pg.inner_text("#up-err").lower())
    pg.set_input_files("#up-f", files=[DXF]); check("file shown in drop zone", "MH0004 all plates.dxf" in pg.inner_text("#up-dz"))
    pg.click("#up-go"); pg.wait_for_timeout(200); check("at least one plate needed", "plate" in pg.inner_text("#up-err").lower(), pg.inner_text("#up-err"))
    check("rows numbered 1 2 3", pg.eval_on_selector_all("#up-rows td.no","e=>e.map(x=>x.textContent)")==["1","2","3"])
    fill_row(pg,"#up-rows",0,"Top plate (red)","FR4","5","300","200","2")
    check("time auto-estimated", pg.get_attribute("#up-rows tr:nth-child(1) .r-m","placeholder")=="≈ 46")
    fill_row(pg,"#up-rows",1,"","Acrylic","10","400","300","1","90")
    fill_row(pg,"#up-rows",2,"Probe plate (blue)","FR4","5","250","200","1")
    check("total line", "3 plate(s)" in pg.inner_text("#up-tot"), pg.inner_text("#up-tot"))
    pg.fill("#up-no","red = top, green = base, blue = probe")
    opts=pg.eval_on_selector_all("#up-d option","e=>e.map(x=>x.value)")
    check("designer dropdown: me selected + ＋ Add designer", pg.input_value("#up-d")=="Parth" and "__add__" in opts, opts)
    pg.evaluate("()=>{window.prompt=()=> 'Ravi Shah';}"); pg.select_option("#up-d","__add__"); pg.wait_for_timeout(600)
    check("new designer added and selected", pg.input_value("#up-d")=="Ravi Shah" and any(x["kind"]=="designer" and x["name"]=="Ravi Shah" for x in db(pg,"cnc_lists")))
    pg.click("#up-go"); pg.wait_for_timeout(1000)
    U=db(pg,"cnc_uploads"); j=J(pg)
    check("one upload, file stored", len(U)==1 and U[0]["upload_no"]=="MH0004-F1" and U[0]["file_name"]=="MH0004 all plates.dxf" and U[0]["file_path"].startswith("MH0004/") and U[0]["uploaded_by"]=="Ravi Shah", U)
    check("3 plates to cut at once (no release step)", sorted(j)==["MH0004-01","MH0004-02","MH0004-03"] and all(x["status"]=="Waiting" and x["upload_id"]==U[0]["id"] for x in j.values()), {k:v["status"] for k,v in j.items()})
    check("empty name → Plate 2; time auto 46; need-by from project", j["MH0004-02"]["part_name"]=="Plate 2" and j["MH0004-01"]["est_min"]==46 and j["MH0004-01"]["need_by"]==d(5))
    check("after upload → dashboard", pg.locator("#sec-dash:not(.hide)").count()==1)
    upload(pg,"MH0005",[["Pin plate","FR4","3","200","150","1","30"]],"MH0005 pins.dxf")
    check("urgent project → plates urgent", J(pg)["MH0005-01"]["priority"]=="Urgent")
    upload(pg,"MH0009",[["Cover","FR4","5","200","200","1","25"]],"MH0009.dwg")
    # no common file: each plate its own file
    tab(pg,"upload"); pg.wait_for_selector("#up-rows"); pg.select_option("#up-p","MH0009")
    fill_row(pg,"#up-rows",0,"Side A","G10","8","300","100","1"); fill_row(pg,"#up-rows",1,"Side B","G10","8","300","100","1")
    pg.locator("#up-rows tr").nth(0).locator(".r-f").set_input_files(files=[dict(DXF,name="sideA.dxf")])
    check("own file shown on the line", "sideA.dxf" in pg.inner_text("#up-rows tr:nth-child(1) .rfile"))
    pg.click("#up-go"); pg.wait_for_timeout(300); check("every plate needs a file when no common file", "every plate" in pg.inner_text("#up-err"), pg.inner_text("#up-err"))
    pg.locator("#up-rows tr").nth(1).locator(".r-f").set_input_files(files=[dict(DXF,name="sideB.dxf")])
    pg.click("#up-go"); pg.wait_for_timeout(1200)
    jA=[x for x in db(pg,"cnc_jobs") if x["part_name"]=="Side A"]
    check("plates with own files saved", len(jA)==1 and jA[0]["design_file"]=="sideA.dxf" and jA[0]["design_path"].startswith("MH0009/"), jA)
    tab(pg,"dash"); pg.wait_for_timeout(500)
    check("dashboard: projects + latest files", all(c in pg.inner_text("#d-proj") for c in ["MH0004","MH0005","MH0009"]) and "MH0004-F1" in pg.inner_text("#d-files"))
    check("dashboard: To cut box = 7", pg.inner_text(".cn-flow [data-go=Waiting] .n")=="7")
    pg.click("#d-proj [data-proj='MH0004']"); pg.wait_for_selector("#pm-t")
    t=pg.inner_text("#mh-modalbox"); check("project → file + plates with material, thickness, size, time", all(x in t for x in ["MH0004 all plates.dxf","Top plate (red)","FR4","300 × 200","46 min","Acrylic","To cut"]), t[:300])
    pg.click("#pm-x")
    check("designer: no cut / plan buttons", pg.locator("#pl-auto").count()==0)
    tab(pg,"cut"); check("designer: no start", pg.locator("[data-cstart]").count()==0)
    # ---- programmer: plan + new version
    as_role(pg,"programmer","Vishwas","plan")
    pg.click("#pl-auto"); pg.wait_for_timeout(900)
    j=J(pg); q=pg.evaluate("()=>{var Q=window.__cnc.queues(); var o={}; Object.keys(Q).forEach(k=>o[k]=Q[k].items.map(x=>x.job.job_no)); return o;}")
    check("auto plan: all on a machine", all(x["machine"] for x in j.values()), q)
    check("auto plan: urgent first", "MH0005-01" in [v[0] for v in q.values() if v], q)
    m1=j["MH0004-01"]["machine"]; lst=q[m1]
    check("auto plan: FR4 5 mm plates together", j["MH0004-03"]["machine"]==m1 and abs(lst.index("MH0004-01")-lst.index("MH0004-03"))==1, q)
    check("plan shows days", pg.locator(".qday").count()>=2)
    tab(pg,"files"); pg.wait_for_timeout(400)
    check("files view lists uploads", pg.locator("#pf-t tbody tr").count()==4 and "MH0004-F1" in pg.inner_text("#pf-t"))
    pg.click("#pf-t .jobno[data-up]:has-text('MH0004-F1')"); pg.wait_for_selector("#uv-t")
    check("file view: plates + total", "3 plates" in pg.inner_text("#uv-t"))
    pg.click("#uv-new"); pg.wait_for_selector("#nv-f")
    pg.set_input_files("#nv-f", files=[dict(DXF, name="MH0004 all plates v2.dxf")]); pg.fill("#nv-n","hole moved on top plate"); pg.click("#mh-ok"); pg.wait_for_timeout(900)
    U=db(pg,"cnc_uploads"); u4=[u for u in U if u["upload_no"]=="MH0004-F1"][0]
    check("new version v2, plates follow", u4["version"]==2 and all(x["design_file"]=="MH0004 all plates v2.dxf" and x["rev"]==2 for x in J(pg).values() if x["project_code"]=="MH0004"), u4)
    # standard part
    tab(pg,"std"); pg.click("#sd-add"); pg.wait_for_selector("#sf-n")
    pg.fill("#sf-n","Pressure pin plate"); pg.select_option("#sf-m","FR4"); pg.select_option("#sf-t","5"); pg.fill("#sf-x","150"); pg.fill("#sf-y","100"); pg.fill("#sf-q","4"); pg.fill("#sf-f","STD-PPP.dxf"); pg.click("#mh-ok"); pg.wait_for_timeout(500)
    pg.evaluate("()=>{window.prompt=()=> '8';}"); pg.click("#sd-t button[data-act=cut]"); pg.wait_for_timeout(700)
    stk=[x for x in db(pg,"cnc_jobs") if x["is_standard"]]
    check("standard part → to cut, qty 8", len(stk)==1 and stk[0]["status"]=="Waiting" and stk[0]["qty"]==8, stk)
    # ---- operator
    as_role(pg,"operator","Naresh","cut")
    pg.click(".mcpick button:has-text('%s')"%m1); pg.wait_for_timeout(500)
    nxt=pg.evaluate("()=>window.__cnc.queues()['%s'].items[0].job"%m1)
    check("cut now: next plate + file + download", nxt["job_no"] in pg.inner_text(".cut-big") and pg.locator(".cut-big [data-dlu]").count()==1)
    pg.evaluate("()=>{ HTMLAnchorElement.prototype.click=function(){ window.__dl=(window.__dl||[]).concat([this.download]); }; }")
    pg.click(".cut-big [data-dlu]"); pg.wait_for_timeout(500)
    ev=[e for e in db(pg,"cnc_events") if e["action"]=="Downloaded"]
    check("download: file opened + who/which version logged", pg.evaluate("window.__dl||[]")!=[] and len(ev)==1 and ev[0]["by_name"]=="Naresh", (pg.evaluate("window.__dl||[]"), ev))
    check("operator: no upload", pg.locator("#up-go").count()==0)
    pg.click(".cut-big [data-cstart]"); pg.wait_for_timeout(700)
    jj=J(pg)[nxt["job_no"]]; check("start in one click", jj["status"]=="Cutting" and jj["started_by"]=="Naresh" and jj["machine"]==m1, jj)
    check("now-cutting card", pg.locator(".cut-big.now").count()==1)
    pg.click(".cut-big.now [data-cdone]"); pg.wait_for_selector("#cd-m"); pg.fill("#cd-m","40"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    jj=J(pg)[nxt["job_no"]]; check("done: time + qty", jj["status"]=="Done" and jj["actual_min"]==40 and jj["qty_done"]==jj["qty"], jj)
    # done directly without start
    nxt2=pg.evaluate("()=>window.__cnc.queues()['%s'].items[0].job"%m1)
    pg.click(".cut-big:not(.now) [data-cdone]"); pg.wait_for_selector("#cd-mc"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    jj=J(pg)[nxt2["job_no"]]; check("done directly (no start) on chosen machine", jj["status"]=="Done" and jj["machine"]==m1, jj)
    # cut again
    tab(pg,"files"); pg.click("button[data-v=plates]"); pg.wait_for_timeout(300); pg.select_option("#pf-s","Done"); pg.wait_for_timeout(300)
    pg.click("#pf-t .jobno:has-text('%s')"%nxt["job_no"]); pg.wait_for_selector("#jv-hist .ev")
    hist=pg.inner_text("#jv-hist"); check("history: added, new version, planned, downloaded? started, done with names", all(x in hist for x in ["Plate added","Cutting started","Cut done","Naresh"]), hist[:500])
    pg.click("[data-a=again]"); pg.wait_for_selector("#nt"); pg.click("#mh-ok"); pg.wait_for_timeout(200); check("cut again needs reason", "why" in merr(pg).lower(), merr(pg))
    pg.fill("#nt","edge chipped"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    jj=J(pg)[nxt["job_no"]]; check("cut again → to cut, counted", jj["status"]=="Waiting" and jj["recuts"]==1, jj)
    r=pg.evaluate("([id])=>window.MH.rpc('cnc_upload',{p:{upload_id:id,rows:[{material:'FR4',thickness:5}]}}).then(()=> 'ok',e=>e.message)", [u4["id"]])
    check("operator cannot add plates (server)", "cannot do this" in r, r)
    # ---- reports + excel
    as_role(pg,"admin","Admin User","reports"); pg.wait_for_selector("#rp-a")
    t=pg.inner_text("#rp-body"); check("reports: cut again with reason, uploads by designer", "edge chipped" in t and "Ravi Shah" in t, t[:300])
    path=dl(pg, pg.locator("#rp-x"), "/tmp/cnc_rep.xlsx"); wb=openpyxl.load_workbook(path)
    check("Excel: plates, files, log, machines", wb.sheetnames==["Plates","Files","Log","Machines"] and wb["Files"].max_row==5 and wb["Log"].max_row>10, (wb.sheetnames, wb["Files"].max_row))
    tab(pg,"dash"); pg.wait_for_timeout(500)
    check("dashboard machine cards + next list", pg.locator(".cn-mc").count()==2 and pg.locator(".nextline").count()>=1)
    pg.click(".cn-flow [data-go=Waiting]"); pg.wait_for_timeout(500)
    check("box → plates filtered", pg.input_value("#pf-s")=="Waiting" and pg.locator("#pf-t tbody tr").count()==len([x for x in db(pg,"cnc_jobs") if x["status"]=="Waiting"]))
    # delete file (admin)
    tab(pg,"files"); pg.click("button[data-v=files]"); pg.wait_for_timeout(300)
    pg.click("#pf-t .jobno[data-up]:has-text('MH0009-F1')"); pg.wait_for_selector("#uv-del"); pg.click("#uv-del"); pg.wait_for_timeout(600)
    check("delete file removes its plates", not any(x.get("upload_id")==[u for u in U if u["upload_no"]=="MH0009-F1"][0]["id"] for x in db(pg,"cnc_jobs")) and not any(u["upload_no"]=="MH0009-F1" for u in db(pg,"cnc_uploads")))
    # viewer
    as_role(pg,"viewer","Viewer","upload"); check("viewer: no upload form", pg.locator("#up-go").count()==0)
    tab(pg,"cut"); check("viewer: no start", pg.locator("[data-cstart]").count()==0)
    check("no JS errors", not errs, errs)
    for tk in ["upload","cut","dash"]:
        pp,e2=page(b,INIT,w=390,h=844); pp.goto(BASE+"/cnc/#"+tk); pp.wait_for_selector("#mh-app:not(.hide)"); pp.wait_for_timeout(500)
        check("phone %s: no horizontal scroll"%tk, pp.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
print("FAILED:", FAILS or "none")
