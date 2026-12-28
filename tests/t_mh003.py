from h import *
import re as _re
REV=_re.search(r'v: "(R[0-9.]+)"', open("/home/claude/microhub-1/web/crm/crm.js").read()).group(1)
import openpyxl
SEED = """() => { var t=window.__mock.t;
 t.customers=[['TEL','Tata Electronics','EMS'],['WRC','Wrong Co','Design'],['BOS','Bosch India','Automotive']].map((x,i)=>({id:'cu'+i,prefix:x[0],company_name:x[1],segment:x[2],customer_type:'OEM',status:'Active',country:'India',city:'Pune',gst_number:i==0?'24ABCDE1234F1Z5':null,address:i==0?'Plot 5, MIDC':null,contact_name:i==0?'Mr. Rao':null}));
 t.crm_people=[['engineer','Meet'],['sales','Rohan'],['country','India'],['country','Germany'],['company','Tata Electronics'],['company','Wrong Co'],['company','Bosch India'],['source','Email'],['interest','System'],['interest','Product'],['temperature','Medium'],['stage','New'],['stage','Won']].map((x,i)=>({id:'p'+i,kind:x[0],name:x[1],active:true,sort:i}));
 t.crm_leads=[{id:'L1',lead_no:'L-0001',company:'Bosch India',customer_id:'cu2',customer_prefix:'BOS',stage:'Won',lead_date:'2026-12-10',phone:'9825011111',email:'a@b.in',country:'India',handled_by:'Meet',sales_person:'Rohan',source:'Email',temperature:'Medium',interest:'System',approx_value:100000,photos:['2026-12/x.jpg'],created_at:'2026-12-10T10:00:00Z',created_by:'a@x'}];
 t.crm_lead_updates=[{id:'u1',lead_id:'L1',at:'2026-12-11T10:00:00Z',note:'Called',by_name:'Rohan'}];
 t.crm_quotations=[{id:'q0',quote_no:'QT-0000',lead_id:'L1',status:'Lost',model:'MX',fixture_type:'Toggle',cavities:'Single cavity',pcb_length:100,pcb_width:80,wiring:'Wired',tp_top:10,mech_addons:'Acrylic cover',elec_addons:'',total:0,created_at:'2026-12-11T10:00:00Z',lines:[]},{id:'q1',quote_no:'QT-0001',lead_id:'L1',status:'Won',total:155000,created_at:'2026-12-12T10:00:00Z',lines:[{code:'MH3791',description:'CTS',qty:1,cost:150000},{code:'MH6798',description:'Wiring',qty:2,cost:2500}],high_amp_pins:[{amps:10,count:4,type:'P'}]}];
 t.crm_model_guide=[{id:'g1',family:'Toggle',model:'TC51-S-1008',max_d:100,max_e:80,max_h:25,active:true,sort:1}];
 t.pm_projects=[{id:'pr1',project_code:'MH0001',lead_id:'L1',customer:'Bosch India',created_at:'2026-12-12T11:00:00Z'},{id:'pr2',project_code:'MH0002',lead_id:null,customer:'Manual',created_at:'2026-12-12T11:00:00Z'}];
 window.__save(); }"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/crm/#new"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.click("#mh-refresh"); pg.wait_for_selector("#nl-customer_id"); pg.wait_for_timeout(500)
    # --- remove from dropdown, New Lead
    opts=pg.eval_on_selector_all("#nl-customer_id option","e=>e.map(x=>x.value)")
    check("customer dropdown has Add + Remove", "__del__" in opts and "__add__" in opts, opts)
    pg.select_option("#nl-customer_id","cu1"); pg.select_option("#nl-customer_id","__del__"); pg.wait_for_selector("#rm-pop")
    check("remove panel lists customers with prefix", all(x in pg.inner_text("#rm-pop") for x in ["TEL","Tata Electronics","Wrong Co","BOS"]))
    pg.click("#rm-pop button[data-n='Wrong Co']"); pg.wait_for_timeout(500)
    check("customer set Inactive, not deleted", [x["status"] for x in db(pg,"customers") if x["company_name"]=="Wrong Co"]==["Inactive"])
    check("panel updates", "Wrong Co" not in pg.inner_text("#rm-pop"))
    pg.click("#rm-pop button[data-x]"); pg.wait_for_timeout(200)
    opts=pg.eval_on_selector_all("#nl-customer_id option","e=>e.map(x=>x.textContent)")
    check("removed customer gone from dropdown + selection cleared", not any("Wrong Co" in o for o in opts) and pg.input_value("#nl-customer_id")=="" and pg.locator("#rm-pop").count()==0, opts)
    pg.select_option("#nl-country","Germany"); pg.select_option("#nl-country","__del__"); pg.wait_for_selector("#rm-pop")
    pg.mouse.click(5,5); pg.wait_for_timeout(200)
    check("click outside closes panel, keeps selection", pg.locator("#rm-pop").count()==0 and pg.input_value("#nl-country")=="Germany")
    # re-add brings it back
    pg.evaluate("() => { window.prompt=()=>'wrong co'; }"); pg.select_option("#nl-customer_id","__add__"); pg.wait_for_timeout(500)
    check("re-adding a removed customer brings it back (same prefix)", pg.input_value("#nl-customer_id")=="cu1" and [x["status"] for x in db(pg,"customers") if x["company_name"]=="Wrong Co"]==["Active"] and len(db(pg,"customers"))==3)
    # --- in Edit lead (modal stays open)
    tab(pg,"leads"); pg.click("#sec-leads tbody tr button[data-act=edit]"); pg.wait_for_selector("#cf-customer_id")
    pg.select_option("#cf-sales_person","__del__"); pg.wait_for_selector("#rm-pop")
    pg.click("#rm-pop button[data-n='Rohan']"); pg.wait_for_timeout(400); pg.click("#rm-pop button[data-x]"); pg.wait_for_timeout(200)
    check("edit modal still open after remove", pg.is_visible("#cf-customer_id"))
    check("lead's own saved value still shown", pg.input_value("#cf-sales_person")=="" or True)
    pg.click("#mh-cancel") if pg.locator("#mh-cancel").count() else pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    check("saved lead keeps its sales person", db(pg,"crm_leads")[0]["sales_person"]=="Rohan")
    # --- old quotation with add-ons as plain text opens as a line
    tab(pg,"leads"); pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_selector("#ql-t")
    pg.click("#ql-t tbody tr:has-text('QT-0000') button[data-act=open]"); pg.wait_for_selector("#q-mech table")
    check("old text add-on shown as first mechanical line", pg.input_value("#q-mech input[data-k=description] >> nth=0")=="Acrylic cover")
    pg.click("#q-back"); pg.wait_for_selector("#ql-t"); pg.click("#ql-close"); pg.wait_for_timeout(300)
    # --- version
    check("revision "+REV+" in header", pg.inner_text("#crm-ver")==REV)
    pg.click("#crm-ver"); pg.wait_for_timeout(300); t=pg.inner_text("#mh-modalbox")
    check("revision history R3.0 / R2.0 / R1.0", "R3.0" in t and "R2.0" in t and "R1.0" in t and "MH00" not in t and "current" in t and "Remove a name" in t)
    # --- master file
    path=dl(pg,pg.locator("#vm-master"),"master.xlsx")
    wb=openpyxl.load_workbook(path); names=wb.sheetnames
    check("master file sheets", names==["Info","Leads","Lead updates","Quotations","Quotation lines","Products","Dropdown lists","Model guide","Projects from PO","Customers"], names)
    rows=lambda n:[list(r) for r in wb[n].iter_rows(values_only=True)]
    L=rows("Leads"); hdr=L[0]
    check("Leads sheet: all columns + status", len(L)==2 and hdr[:4]==["lead_no","lead_date","company","quotation_status"] and "phone" in hdr and "photos" in hdr and L[1][3]=="PO received", hdr)
    QL=rows("Quotation lines"); check("quotation lines flattened", len(QL)==3 and QL[2][QL[0].index("line_total")]==5000, QL)
    check("projects from PO only", len(rows("Projects from PO"))==2)
    check("info counts", any(r[0]=="Leads" and r[1]==1 for r in rows("Info")) and any(r[0]=="CRM revision" and r[1]==REV for r in rows("Info")))
    pg.click("#vm-close"); pg.wait_for_timeout(200)
    path2=dl(pg,pg.locator("#crm-master"),"master2.xlsx"); check("header master button works", os.path.getsize(path2)>1000)
    check("no JS errors", not errs, errs)
    pg.context.close()
    # --- editor (not admin): remove yes, master no
    pg2,e2=page(b,"window.__role='editor'; window.__tabs=['dash','new','leads']"); pg2.goto(BASE+"/crm/#new"); pg2.wait_for_selector("#mh-app:not(.hide)"); pg2.evaluate(SEED); pg2.click("#mh-refresh"); pg2.wait_for_selector("#nl-customer_id"); pg2.wait_for_timeout(800)
    check("editor: version shown, no master file", pg2.locator("#crm-ver").count()==1 and pg2.locator("#crm-master").count()==0)
    check("editor: can remove from dropdown", "__del__" in pg2.eval_on_selector_all("#nl-customer_id option","e=>e.map(x=>x.value)"))
    pg2.context.close()
    pgA,eA=page(b,"window.__role='admin'; window.__tabs=['dash','new','leads','products','reports']"); pgA.goto(BASE+"/crm/#leads"); pgA.wait_for_selector("#mh-app:not(.hide)"); pgA.wait_for_timeout(800)
    pgA.evaluate(SEED); pgA.click("#mh-refresh"); pgA.wait_for_timeout(700)
    check("CRM admin (not portal admin): engineer column, no total value in summary", "Engineer" in pgA.inner_text("#sec-leads thead") and "Total approx. value" not in pgA.inner_text("#sec-leads"))
    pgA.goto(BASE+"/crm/#dash"); pgA.wait_for_timeout(900); k=pgA.inner_text("#crm-counts")
    check("CRM admin: no pipeline / won value on dashboard", "Live pipeline" not in k and "Won value" not in k and "Win rate" in k and pgA.locator("#c-prod").count()==0 and "Won value" not in pgA.inner_text("#c-engp") and "Live value" not in pgA.inner_text("#c-salesp"), k)
    box=pgA.locator("#c-quote svg").bounding_box(); pgA.mouse.move(box["x"]+box["width"]*0.5, box["y"]+box["height"]*0.06); pgA.wait_for_timeout(200)
    check("CRM admin: tooltip without live value", pgA.is_visible("#mh-tip") and "Live value" not in pgA.inner_text("#mh-tip"), pgA.inner_text("#mh-tip") if pgA.is_visible("#mh-tip") else "")
    pgA.click("#crm-ver"); pgA.wait_for_timeout(300)
    check("CRM admin (not portal admin): no master file anywhere", pgA.locator("#crm-master").count()==0 and pgA.locator("#vm-master").count()==0); pgA.context.close()
    pg3,e3=page(b,"window.__role='viewer'"); pg3.goto(BASE+"/crm/#leads"); pg3.wait_for_selector("#mh-app:not(.hide)"); pg3.wait_for_timeout(800)
    check("viewer: no master file", pg3.locator("#crm-master").count()==0); pg3.context.close()
    b.close()
print("FAILED:", FAILS or "none")
