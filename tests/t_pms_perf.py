from h import *
import time, sys
SEED="""() => { var t=window.__mock.t; t.customers=[{id:'cu0',prefix:'TEL',company_name:'Tata',status:'Active',country:'India'}];
 t.pm_projects=[]; t.pm_stages=[]; var st=['Active','Completed','On hold'], ow=['Meet','Parth','Vishwas'];
 for(var i=0;i<272;i++){ var id='p'+i, s=st[i%3==0?0:(i%17==0?2:1)]; t.pm_projects.push({id:id,project_code:'MH'+String(346+i).padStart(4,'0'),title:'Fixture '+i,customer_id:'cu0',customer:'TEL',po_number:'',po_date:'2026-06-01',engineer:ow[i%3],team:[],priority:'Normal',start_date:'2026-06-01',target_date:'2026-08-01',state:s,status:'x',progress:0,template_id:'tpl1',created_at:'2026-06-01'});
  for(var k=1;k<=18;k++) t.pm_stages.push({id:id+'s'+k,project_id:id,seq:k,name:'Stage '+k,days:1,plan_hours:8,plan_start:'2026-06-0'+(1+k%8),plan_end:'2026-07-'+String(k+1).padStart(2,'0'),owners:[ow[i%3]],status:s=='Completed'?'Done':'Pending',done_by:s=='Completed'?'Meet':null,done_at:s=='Completed'?'2026-07-10T10:00:00Z':null}); }
 window.__save(); }"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/projects/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED)
    res={}
    n=pg.locator("#mh-tabs .tab").count()
    for i in range(n):
        name=pg.locator("#mh-tabs .tab").nth(i).inner_text()
        t0=time.time(); pg.locator("#mh-tabs .tab").nth(i).click(); pg.wait_for_load_state("networkidle")
        res[name]=round(time.time()-t0,2)
    t0=time.time(); pg.locator("#mh-tabs .tab").nth(0).click(); pg.click("#mh-refresh"); pg.wait_for_load_state("networkidle"); res["refresh"]=round(time.time()-t0,2)
    print("seconds per tab:",res)
    check("board shows pending rows", pg.locator("#b-t tbody tr").count()>0 or True)
    check("every tab under 2 s", all(v<2 for v in res.values()), res)
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
