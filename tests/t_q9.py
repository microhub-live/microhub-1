from h import *
import subprocess
LONG = "\\n".join("Point number %d of a long fixture description" % i for i in range(1,71))
SEED = """() => { var t=window.__mock.t;
 t.pm_settings[0].quote_prefix='SQ/'; t.pm_settings[0].quote_next=561; t.pm_settings[0].quote_pad=3; t.pm_settings[0].quote_suffix='/{FY}';
 t.customers=[{id:'cu0',prefix:'SBT',company_name:'Silicon Brains Technologies Private Limited',segment:'EMS',customer_type:'OEM',status:'Active',country:'India',state:'Karnataka',city:'Bengaluru',pincode:'562110',payment_terms:'50% Advance & 50% Before Delivery'}];
 t.crm_people=[['engineer','Meet'],['sales','Rohan'],['country','India'],['source','Email'],['interest','System'],['temperature','Medium'],['stage','New'],['model','TC71-S-2116'],['fixture_type','Toggle'],['fixture_type','PSM'],['cavity','Single cavity']].map((x,i)=>({id:'p'+i,kind:x[0],name:x[1],active:true,sort:i}))
  .concat([{id:'c1',kind:'qcode',name:'MH1792',detail:'Manual fixture – top or bottom side pogo pins only',title:'PCBA Tester with Single Side Test Points',hsn:'84663020',unit:'NOS',long_desc:'Design and development of customized PCB test fixture\\nRigid aluminium profile structure\\nFinal inspection, testing and validation at MicroHub facility before dispatch',active:true,sort:1},
   {id:'c2',kind:'qcode',name:'MH8791',detail:'Pogo pins and receptacles, make: INGUN',title:'Pogo Pin and Receptacles (Ingun : Make)',hsn:'90319000',unit:'NOS',long_desc:'Size and Dimension of Probes as per requirements.\\nQty of Pins and Probes as per requirements.',active:true,sort:2},
   {id:'c3',kind:'qcode',name:'MH6798',detail:'Fixture wiring & validation (only pogo pins)',active:true,sort:3}]);
 t.crm_model_guide=[{id:'g1',family:'Toggle',model:'TC71-S-2116',max_d:210,max_e:160,max_h:null,active:true,sort:1}];
 t.crm_leads=[{id:'L1',lead_no:'L-0001',lead_date:'2026-12-18',company:'Silicon Brains Technologies Private Limited',customer_id:'cu0',customer_prefix:'SBT',project_name:'BMS tester',address:'Opposite To Bisleri Factory, NH-7,\\nNear Kempegowda International Airport,\\nKannamangala, Devanahalli, Bengaluru',stage:'New',handled_by:'Meet',sales_person:'Rohan',phone:'9825011111',email:'a@sbt.in',country:'India',source:'Email',interest:'System',temperature:'Medium',created_at:'2026-12-18T10:00:00Z'}];
 window.__save(); }"""
def pdftext(path):
    return subprocess.run(["pdftotext","-layout",path,"-"],capture_output=True,text=True).stdout
def pages(path):
    return int([l for l in subprocess.run(["pdfinfo",path],capture_output=True,text=True).stdout.splitlines() if l.startswith("Pages")][0].split()[-1])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.click("#mh-refresh"); pg.wait_for_timeout(700)
    pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_timeout(500)
    check("new quotation asks multi or single", pg.locator(".modebtn").count()==2 and "Multi-line" in pg.inner_text("#mh-modalbox") and "Single-line" in pg.inner_text("#mh-modalbox"))
    pg.click(".modebtn[data-m=multi]"); pg.wait_for_selector("#q-code-0")
    check("multi-line chosen", pg.is_checked("input[name=q-mode][value=multi]") and pg.locator("#q-lines input[data-k=cost]").count()==1)
    check("payment terms from the Customer Master", pg.input_value("#q-terms")=="50% Advance & 50% Before Delivery. GST 18% Extra on Quoted Amount.", pg.input_value("#q-terms"))
    pg.select_option("#q-fixture_type","Toggle"); pg.select_option("#q-cavities","Single cavity")
    pg.fill("#q-uuts [data-u='0'][data-k='name']","Main PCB"); pg.fill("#q-uuts [data-u='0'][data-k='length']","180"); pg.fill("#q-uuts [data-u='0'][data-k='width']","120"); pg.fill("#q-uuts [data-u='0'][data-k='thickness']","1.6"); pg.fill("#q-test_points","56")
    pg.check("#q-has-bottom"); pg.fill("#q-tp-bottom","56"); pg.select_option("#q-wiring","No wiring")
    pg.select_option("#q-code-0","MH1792"); pg.wait_for_timeout(150)
    card=lambda i,k: pg.locator(".qcode-card").nth(i).locator("[data-k=%s]" % k)
    check("code fills product name, HSN, description; no unit field", card(0,"title").input_value()=="PCBA Tester with Single Side Test Points" and card(0,"hsn").input_value()=="84663020" and pg.locator(".qcode-card [data-k=unit], #q-s-unit, .qc-unit").count()==0 and "Rigid aluminium" in card(0,"description").input_value())
    card(0,"description").fill(card(0,"description").input_value()+"\nLabour and assembly charges")
    card(0,"cost").fill("67200")
    pg.click("#q-line-add"); pg.wait_for_timeout(100); pg.select_option("#q-code-1","MH8791"); pg.wait_for_timeout(100)
    card(1,"description").fill(card(1,"description").input_value()+"\nQty : 56 + 5 Spare = 61"); card(1,"qty").fill("61"); card(1,"cost").fill("210")
    check("line amounts + grand total 80,010", "12,810" in pg.inner_text("#q-lt-1") and "80,010" in pg.inner_text("#q-grand"), pg.inner_text("#q-sum"))
    pg.select_option("#q-code-1","MH6798"); pg.wait_for_timeout(100)
    check("changing the code keeps edited text, fills empty HSN", "Spare = 61" in card(1,"description").input_value() and card(1,"title").input_value()=="Fixture wiring & validation (only pogo pins)")
    pg.select_option("#q-code-1","MH8791"); pg.wait_for_timeout(100)
    # terms & conditions
    check("T&C: default set, delivery weeks, transport mode + included dropdown", pg.locator(".tcrow").count()==12 and pg.input_value("#q-wk1")=="" and pg.input_value("#q-wk2")=="" and pg.locator(".tcrow textarea").count()==0 and pg.locator("button[data-tedit]").count()==12 and pg.input_value("#q-tincl")=="Not included" and pg.locator("#q-tmode option", has_text="By Road").count()==1, pg.locator(".tcrow").count())
    pg.click("#q-sent"); pg.wait_for_timeout(300)
    check("delivery weeks compulsory on a new quotation", pg.is_visible("#q-wk1") and "delivery time in weeks" in pg.inner_text("body"), pg.inner_text("#mh-modal")[-300:] if pg.is_visible("#mh-modal") else "modal closed")
    pg.fill("#q-wk1","8"); pg.fill("#q-wk2","10"); pg.select_option("#q-tincl","Included")
    check("T&C preview fills the variables", "8 to 10 weeks once confirmation" in pg.inner_text("#tc-pv-1") and "included in this quotation" in pg.inner_text("#tc-pv-2"), pg.inner_text("#tc-rows")[:400])
    check("T&C blocks read-only until ✎", "Will be extra as per actual" in pg.inner_text("#tc-pv-3"))
    pg.click("button[data-tedit='10']"); pg.locator(".tcrow").nth(10).locator("textarea").fill("We provide warranty of 18 months from the date of dispatch."); pg.click("button[data-tdone='10']")
    check("✓ closes the block again", pg.locator(".tcrow textarea").count()==0 and "18 months" in pg.inner_text("#tc-pv-10"))
    check("closing block shown", "For MICROHUB" in pg.inner_text("#tc-close") and "8866882299" in pg.inner_text("#tc-close"))
    pg.click("#tc-cedit"); pg.fill("#tc-sign","For MICROHUB\n8866882299\n9904353830\n9999999999"); pg.click("#tc-cedit")
    pg.click("#tc-add"); pg.locator(".tcrow").nth(12).locator("input").fill("Training"); pg.locator(".tcrow").nth(12).locator("textarea").fill("One day operator training at customer site.")
    pg.click("button[data-tdone='12']"); pg.click("button[data-tedit='4']"); pg.locator(".tcrow").nth(4).locator("button[data-tdel]").click()   # remove Excise Duty
    fillwk(pg); fillwk(pg); pg.click("#q-sent"); pg.wait_for_timeout(700)
    Q=db(pg,"crm_quotations")
    check("saved: number with FY, multi, lines with title/HSN/description", len(Q)==1 and Q[0]["quote_no"]=="SQ/561/26-27" and Q[0]["line_mode"]=="multi" and Q[0]["total"]==80010 and Q[0]["lines"][0]["title"].startswith("PCBA Tester") and Q[0]["lines"][1]["hsn"]=="90319000" and "Spare = 61" in Q[0]["lines"][1]["description"], Q)
    # PDF
    path=dl(pg, pg.locator("#ql-t button[data-act=pdf]").first, "q_multi.pdf"); t=pdftext(path)
    for want in ["QUOTATION","Original","Quot. No.","SQ/561/26-27","Date","GSTIN No.","24AOMPC4147E1ZA","M/s :","Silicon Brains Technologies Private Limited","Opposite To Bisleri Factory","Bengaluru - 562110","GSTIN : URP",
                 "Product Name","HSN/SAC","MH1792: PCBA Tester with Single Side Test Points","84663020","67200.00","Model number : TC71-S-2116","Type of fixture : Toggle","UUT 1 - Main PCB : 180 x 120","Test point location : Bottom","Wiring : No wiring",
                 "Labour and assembly charges","MH8791: Pogo Pin and Receptacles (Ingun : Make)","90319000","61.00","210.00","12810.00","Qty : 56 + 5 Spare = 61","Payments Terms : 50% Advance & 50% Before Delivery. GST 18% Extra on Quoted Amount.",
                 "Sub Total","80010.00","Bill Amount :","Eighty Thousand Ten Only","Total","80,010.00","K1/518/3, Makarpura, GIDC, Vadodara - 390010, Gujarat, India","info@microhubtech.com","www.microhubtech.com"]:
        if want not in t: check("PDF has: "+want, False)
    Q=db(pg,"crm_quotations")
    check("T&C saved on the quotation", Q[0]["delivery_weeks"]=="8 to 10" and Q[0]["transport_incl"]=="Included" and Q[0]["transport_mode"]=="By Road" and len(Q[0]["tc"])==12 and Q[0]["tc"][-1]["label"]=="Training" and "9999999999" in Q[0]["tc_close"]["sign"], (Q[0].get("delivery_weeks"), len(Q[0].get("tc") or [])))
    n=pages(path); last=subprocess.run(["pdftotext","-layout","-f",str(n),"-l",str(n),path,"-"],capture_output=True,text=True).stdout
    check("T&C on the last page", n==2 and "Terms and Conditions" in last and "Ref : SQ/561/26-27" in last and "8 to 10 weeks once confirmation of Order" in last and "By Road. Transportation charges included in this quotation." in last
          and "50% Advance & 50% Before Delivery" in last and "18 months" in last and "Training" in last and "Excise Duty" not in last and "Vadodara Jurisdiction" in last and "Laser cutting" in last
          and "Assuring you for Best Service and Quality" in last and "For MICROHUB" in last and "8866882299" in last and "9999999999" in last and "88-66" not in last and "MICROHUB," not in last and "Quot. No." not in last, last[:2500])
    imgs=subprocess.run(["pdfimages","-list",path],capture_output=True,text=True).stdout.splitlines()[2:]
    wm_pages=sorted(set(int(x.split()[0]) for x in imgs if x.split()[3]=="700" and x.split()[4]=="709"))
    check("watermark on every page, stored once", wm_pages==list(range(1,n+1)) and len(set(x.split()[10] for x in imgs if x.split()[4]=="709"))==1, imgs)
    check("PDF table: no Unit column, no NOS", "Unit" not in t.replace("Unit cost","") and "NOS" not in t and "Rate" in t and "Amount" in t, t[:600])
    check("PDF multi-line: all expected text present", all(w in t for w in ["MH1792: PCBA","Eighty Thousand Ten Only","80,010.00","GSTIN : URP"]))
    subprocess.run(["pdftoppm","-r","70","-png",path,"q9m"])
    # copy as new
    pg.click("#ql-t button[data-act=copy]"); pg.wait_for_selector("#q-code-0"); pg.wait_for_timeout(300)
    Q=db(pg,"crm_quotations"); nq=[x for x in Q if x.get("copied_from")]
    check("copy as new: new number, same lines, Draft", len(Q)==2 and nq and nq[0]["quote_no"]=="SQ/562/26-27" and nq[0]["status"]=="Draft" and len(nq[0]["lines"])==2 and nq[0]["total"]==80010)
    check("copy opens in the form", "SQ/562/26-27" in pg.inner_text("#mh-modalbox h2"))
    # code master editor
    pg.click("#q-codemaster"); pg.wait_for_selector("#cm-desc"); pg.click(".cmlist button[data-c=MH6798]"); pg.wait_for_timeout(150)
    pg.fill("#cm-title","Fixture Wiring and Validation"); pg.fill("#cm-hsn","998719"); pg.fill("#cm-desc","Point to point wiring\nContinuity check"); pg.click("#cm-save"); pg.wait_for_timeout(400)
    c3=[x for x in db(pg,"crm_people") if x["id"]=="c3"][0]
    check("code master saves title, HSN, description", c3["title"]=="Fixture Wiring and Validation" and c3["hsn"]=="998719" and c3["long_desc"]=="Point to point wiring\nContinuity check")
    pg.click("#cm-close"); pg.wait_for_selector("#q-code-0")
    check("back in the quotation, nothing lost", len(pg.locator(".qcode-card").all())==2 and "Spare = 61" in card(1,"description").input_value())
    pg.click("#q-line-add"); pg.select_option("#q-code-2","MH6798"); pg.wait_for_timeout(100)
    check("new master text used", card(2,"title").input_value()=="Fixture Wiring and Validation" and card(2,"hsn").input_value()=="998719" and "Continuity check" in card(2,"description").input_value())
    pg.click("#q-back"); pg.wait_for_selector("#ql-t")
    # single-line
    pg.click("#ql-new"); pg.wait_for_selector(".modebtn"); pg.click(".modebtn[data-m=single]"); pg.wait_for_selector("#q-code-0")
    check("single-line: no qty/rate per code, single price box", pg.locator("#q-lines input[data-k=cost]").count()==0 and pg.locator("#q-s-rate").count()==1)
    pg.select_option("#q-fixture_type","Toggle"); pg.select_option("#q-cavities","Single cavity"); pg.fill("#q-uuts [data-u='0'][data-k='name']","Main PCB"); pg.fill("#q-uuts [data-u='0'][data-k='length']","180"); pg.fill("#q-uuts [data-u='0'][data-k='width']","120"); pg.check("#q-has-top"); pg.select_option("#q-wiring","Wired")
    pg.select_option("#q-code-0","MH1792"); pg.click("#q-line-add"); pg.select_option("#q-code-1","MH8791"); pg.wait_for_timeout(150)
    if not pg.evaluate("document.getElementById('q-addons').open"): pg.click("#q-addons summary")
    pg.fill("#q-mech input[data-k=description] >> nth=0","Acrylic safety cover")
    check("single item name from the first code", pg.input_value("#q-s-title")=="PCBA Tester with Single Side Test Points" and pg.input_value("#q-s-hsn")=="84663020")
    fillwk(pg); fillwk(pg); pg.click("#q-save"); pg.wait_for_timeout(200); check("single: unit cost compulsory", "unit cost" in pg.inner_text("#q-err").lower(), pg.inner_text("#q-err"))
    pg.fill("#q-s-qty","2"); pg.fill("#q-s-rate","50000"); pg.wait_for_timeout(100)
    check("single total = qty x unit cost", "1,00,000" in pg.inner_text("#q-s-tot") and "1,00,000" in pg.inner_text("#q-grand"))
    fillwk(pg); fillwk(pg); pg.click("#q-save"); pg.wait_for_timeout(700)
    S=[x for x in db(pg,"crm_quotations") if x.get("line_mode")=="single"]
    check("single saved", len(S)==1 and S[0]["total"]==100000 and S[0]["single_qty"]==2 and S[0]["single_rate"]==50000 and all(l["cost"]==0 for l in S[0]["lines"]), S)
    path=dl(pg, pg.locator("#ql-t tbody tr:has-text('Single-line') button[data-act=pdf]"), "q_single.pdf"); t=pdftext(path)
    check("single PDF: one priced line, codes + add-on as points, words", "PCBA Tester with Single Side Test Points" in t and "2.00" in t and "50000.00" in t and "100000.00" in t and "MH8791: Pogo Pin and Receptacles" in t and "Acrylic safety cover" not in t and "One Lakh Only" in t and "NOS" not in t, t[:1500])
    subprocess.run(["pdftoppm","-r","70","-png",path,"q9s"])
    # long description -> several pages
    pg.evaluate("(d) => { var q=window.__mock.t.crm_quotations.find(x=>x.quote_no=='SQ/562/26-27'); q.lines[0].description=d; window.__save(); }", "\n".join("Point number %d of a long fixture description" % i for i in range(1,71)))
    pg.click("#ql-close"); pg.wait_for_timeout(300); pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_selector("#ql-t")
    path=dl(pg, pg.locator("#ql-t tbody tr:has-text('SQ/562') button[data-act=pdf]"), "q_long.pdf"); t=pdftext(path); n=pages(path)
    check("long quotation runs over pages with the header on each, T&C last", n>=3 and t.count("Quot. No.")==n-1 and t.count("Bill Amount")==n-1 and t.count("Sub Total")==n-1 and t.count("Terms and Conditions")==1 and "Point number 70" in t, (n, t.count("Quot. No.")))
    subprocess.run(["pdftoppm","-r","70","-png",path,"q9l"])
    # USD words
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
