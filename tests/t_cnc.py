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
def upload(pg, code, rows, fname, need=""):
    tab(pg,"upload"); pg.wait_for_selector("#up-rows")
    pg.select_option("#up-p", code)
    if need: pg.fill("#up-n", need)
    pg.set_input_files("#up-f", files=[dict(DXF, name=fname)])
    while pg.locator("#up-rows tr").count()<len(rows): pg.click("#up-more")
    for i,r in enumerate(rows): fill_row(pg,"#up-rows",i,*r)
    pg.click("#up-go"); pg.wait_for_timeout(900)
def order(pg): return pg.eval_on_selector_all("#q-list .strip .sp","e=>e.map(x=>x.textContent.slice(0,6))")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,INIT); pg.goto(BASE+"/cnc/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED,[d(5),d(2),d(8)])
    check("tabs: queue, dashboard, upload", pg.eval_on_selector_all("#mh-tabs .tab","e=>e.map(x=>x.textContent)")==["Dashboard","Cutting Queue","⬆ Upload File"])
    check("revision button R1.1", pg.inner_text("#cnc-ver")=="📄 R1.1")
    pg.click("#cnc-ver"); pg.wait_for_selector("#vm-xl"); path=dl(pg, pg.locator("#vm-xl"), "/tmp/cnc_rev.xlsx")
    check("revision file (Excel)", openpyxl.load_workbook(path).active["A2"].value=="R1.1"); pg.click("#vm-x")
    as_role(pg,"designer","Parth","upload")
    opts=pg.eval_on_selector_all("#up-d option","e=>e.map(x=>x.value)")
    check("designer dropdown + add", pg.input_value("#up-d")=="Parth" and "__add__" in opts)
    pg.evaluate("()=>{window.prompt=()=> 'Ravi Shah';}"); pg.select_option("#up-d","__add__"); pg.wait_for_timeout(600)
    check("new designer added", pg.input_value("#up-d")=="Ravi Shah")
    pg.select_option("#up-p","MH0004"); pg.set_input_files("#up-f", files=[DXF])
    fill_row(pg,"#up-rows",0,"Top plate (red)","FR4","5","300","200","2"); fill_row(pg,"#up-rows",1,"","Acrylic","10","400","300","1","90"); fill_row(pg,"#up-rows",2,"Probe (blue)","FR4","5","250","200","1")
    pg.click("#up-go"); pg.wait_for_timeout(1000)
    check("after upload → queue with the strip", pg.locator("#sec-queue:not(.hide) .strip").count()==1)
    U=db(pg,"cnc_uploads"); check("upload saved by Ravi Shah, seq 1", U[0]["uploaded_by"]=="Ravi Shah" and U[0]["seq"]==1, U)
    upload(pg,"MH0005",[["Pin plate","FR4","3","200","150","1","30"]],"MH0005 pins.dxf")
    upload(pg,"MH0009",[["Cover","FR4","5","200","200","1","25"],["Base","G10","8","350","250","1",""]],"MH0009.dwg", need=d(-1))
    check("new files go to the end", order(pg)==["MH0004","MH0005","MH0009"], order(pg))
    st=pg.inner_text("#q-list .strip:nth-child(1)")
    check("strip: project, plates + sheets, designer, need by, priority", all(x in st for x in ["MH0004","TC51 Toggle fixture","3 plates","FR4 5 mm ×3","Acrylic 10 mm","Ravi Shah","Normal","⏳ Pending"]), st)
    check("urgent strip coloured + late need-by marked", "pr-Urgent" in pg.get_attribute("#q-list .strip:nth-child(2)","class") and "st-Late" in pg.get_attribute("#q-list .strip:nth-child(3)","class"))
    pg.click("#q-list .strip:nth-child(1) .sm1"); pg.wait_for_timeout(200)
    check("click strip → plates shown", pg.locator("#q-list .strip.open .plates .pl").count()==3 and "Plate 2" in pg.inner_text("#q-list .strip.open .plates"))
    # ▲ / ▼
    pg.click("#q-list .strip:nth-child(3) button[data-q=up]"); pg.wait_for_timeout(700)
    check("▲ moves MH0009 up", order(pg)==["MH0004","MH0009","MH0005"], order(pg))
    # drag MH0005 to the top
    pg.drag_and_drop("#q-list .strip:nth-child(3) .grip", "#q-list .strip:nth-child(1)", target_position={"x":20,"y":5}); pg.wait_for_timeout(900)
    check("drag strip to the top", order(pg)[0]=="MH0005", order(pg))
    seqs={u["project_code"]:u["seq"] for u in db(pg,"cnc_uploads")}; check("order saved", seqs["MH0005"]==1, seqs)
    pg.select_option("#q-list .strip:nth-child(2) select[data-prio]","High"); pg.wait_for_timeout(700)
    check("priority changed on the strip", any(u["priority"]=="High" for u in db(pg,"cnc_uploads")))
    check("designer: no start / done", pg.locator("button[data-q=start], button[data-q=done]").count()==0)
    check("program pending shown on strips", pg.locator("#q-list .spg .pg-wait").count()==3 and "3 program(s) pending" in pg.inner_text(".qhead"))
    check("designer: no program button", pg.locator("button[data-q=prog]").count()==0)
    # ---- programmer marks programs
    as_role(pg,"programmer","Vishwas","queue")
    pg.click("#q-list .strip:nth-child(1) button[data-q=prog]"); pg.wait_for_timeout(700)
    u1=[u for u in db(pg,"cnc_uploads") if u["project_code"]=="MH0005"][0]
    check("program done saved (who/when) + logged", u1.get("programmed_by")=="Vishwas" and u1.get("programmed_at") and any(e["action"]=="Programming done" for e in db(pg,"cnc_events")), u1)
    check("strip shows ✔ program", "✔ Done" in pg.inner_text("#q-list .strip:nth-child(1) .spg") and "Vishwas" in pg.inner_text("#q-list .strip:nth-child(1) .spg"))
    # dashboard
    tab(pg,"dash"); pg.wait_for_timeout(500)
    h=pg.inner_text("#d-h"); check("dashboard: total cutting hours pending in big + split", "CUTTING PENDING" in h.upper() and "4.3 h" in h and "PROGRAM READY" in h.upper(), h)
    k=pg.inner_text("#d-k"); check("dashboard KPIs: plates, qty, area, time, programs pending", all(x in k for x in ["Plates","Total qty","Sheet area","Programs pending"]) and "0.45 m²" in pg.inner_text("#d-sheet"), k)
    t=pg.inner_text("#d-sheet"); check("by sheet table", "FR4 5 mm" in t and "Acrylic 10 mm" in t and "G10 8 mm" in t, t)
    pg.select_option("select[data-f=material]","Acrylic"); pg.wait_for_timeout(400)
    check("filter by material", pg.locator("#d-sheet tbody tr").count()==1 and "Acrylic" in pg.inner_text("#d-sheet"))
    pg.click("#df-clr"); pg.wait_for_timeout(300)
    pg.select_option("select[data-f=designer]","Ravi Shah"); pg.wait_for_timeout(300)
    check("filter by designer", "MH0004" in pg.inner_text("#d-pg") and "MH0005" not in pg.inner_text("#d-pg"))
    pg.click("#df-clr"); pg.wait_for_timeout(300); pg.select_option("select[data-f=program]","Pending"); pg.wait_for_timeout(300)
    check("filter: program pending", pg.locator("#d-pg tbody tr").count()==2)
    pg.click("#df-clr"); pg.wait_for_timeout(300)
    pg.click("#d-sheet [data-sh]"); pg.wait_for_timeout(300); check("click sheet row → filter", pg.locator("#d-sheet tbody tr").count()==1)
    path=dl(pg, pg.locator("#df-x"), "/tmp/cnc_dash.xlsx"); check("dashboard Excel", openpyxl.load_workbook(path).sheetnames==["By sheet","Plates","Files"])
    pg.click("#df-clr")
    # ---- operator
    as_role(pg,"operator","Naresh","queue")
    check("operator: no program button", pg.locator("button[data-q=prog]").count()==0)
    check("operator: no drag / ▲▼ / priority", pg.locator(".grip, button[data-q=up], select[data-prio]").count()==0)
    check("operator: download on strips", pg.locator("#q-list [data-dlu]").count()==3)
    pg.evaluate("()=>{ HTMLAnchorElement.prototype.click=function(){ window.__dl=(window.__dl||[]).concat([this.download]); }; }")
    pg.click("#q-list .strip:nth-child(1) [data-dlu]"); pg.wait_for_timeout(500)
    check("download logged", pg.evaluate("window.__dl||[]")!=[] and any(e["action"]=="Downloaded" and e["by_name"]=="Naresh" for e in db(pg,"cnc_events")))
    check("no start button; cutting pending + done button", pg.locator("button[data-q=start]").count()==0 and "⏳ Pending" in pg.inner_text("#q-list .strip:nth-child(1) .sst") and pg.locator("#q-list .strip:nth-child(1) button[data-q=done]").inner_text()=="✔ Cutting done")
    pg.click("#q-list .strip:nth-child(1) button[data-q=done]"); pg.wait_for_selector(".donechk")
    check("done asks: all these plates cut? (lists plates)", "Pin plate" in pg.inner_text(".donechk"))
    pg.click("#mh-ok"); pg.wait_for_timeout(800)
    check("OK: strip moves down to recently cut", order(pg)[0]!="MH0005" and "MH0005" in pg.inner_text(".qlist.done") and all(j["status"]=="Done" and j["done_by"]=="Naresh" for j in db(pg,"cnc_jobs") if j["project_code"]=="MH0005"), order(pg))
    pg.click("#q-list .strip:nth-child(1) button[data-q=done]"); pg.wait_for_selector(".donechk"); pg.click("#mh-ok"); pg.wait_for_timeout(800)
    check("second file done", pg.locator("#q-list .strip").count()==1)
    pg.click(".qlist.done .strip:has-text('MH0005') button[data-q=again]"); pg.wait_for_selector("#nt"); pg.fill("#nt","edge chipped"); pg.click("#mh-ok"); pg.wait_for_timeout(700)
    check("cut again → back in queue at its place", order(pg)[0]=="MH0005" and any(j["recuts"]==1 for j in db(pg,"cnc_jobs") if j["project_code"]=="MH0005"), order(pg))
    # ---- designer: ⋯ → add plates, new version, delete
    as_role(pg,"designer","Parth","queue")
    pg.click("#q-list .strip:has-text('MH0005') button[data-q=more]"); pg.wait_for_selector("#uv-t")
    check("⋯ → file + plates", "MH0005 pins.dxf" in pg.inner_text("#mh-modalbox"))
    pg.click("#uv-new"); pg.wait_for_selector("#nv-f"); pg.set_input_files("#nv-f", files=[dict(DXF,name="MH0005 pins v2.dxf")]); pg.click("#mh-ok"); pg.wait_for_timeout(800)
    check("new version shows on strip + program mark cleared", "v2" in pg.inner_text("#q-list .strip:has-text('MH0005')") and not [u for u in db(pg,"cnc_uploads") if u["project_code"]=="MH0005"][0].get("programmed_at"))
    # viewer
    as_role(pg,"viewer","V","queue")
    check("viewer: only sees", pg.locator("button[data-q=start], .grip, #q-up").count()==0 and pg.locator("#q-list .strip").count()>=1)
    check("no JS errors", not errs, errs)
    for tk in ["queue","dash","upload"]:
        pp,e2=page(b,INIT,w=390,h=844); pp.goto(BASE+"/cnc/#"+tk); pp.wait_for_selector("#mh-app:not(.hide)"); pp.wait_for_timeout(500)
        check("phone %s: no horizontal scroll"%tk, pp.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
print("FAILED:", FAILS or "none")
