from h import *
import importlib.util, sys
spec=importlib.util.spec_from_file_location("tc","t_cards.py")
src=open("t_cards.py").read(); cdef=src[src.index("def cpage"):src.index("with sync_playwright")]
exec(cdef)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=cpage(b); pg.goto(BASE+"/cards/"); pg.wait_for_selector("#mh-app:not(.hide)")
    pg.evaluate("()=>{var t=window.__mock.t; t.card_leads=[{id:'k1',lead_no:'CL-0001',company:'Acme',city:'Baroda',state:'',country:'',emails:[],mobiles:[],phones:[],lead_status:'New',created_at:'2026-12-20T10:00:00Z',created_by:'a@x'}]; window.__save();}")
    pg.click("#mh-refresh"); pg.wait_for_timeout(400); tab(pg,"leads")
    pg.click("#sec-leads tbody tr:has-text('Acme') button[data-act=edit]"); pg.wait_for_selector("#lf-state")
    check("card form: state/city dropdowns, Baroda -> Gujarat / Vadodara", pg.eval_on_selector("#lf-state","e=>e.tagName")=="SELECT" and pg.input_value("#lf-state")=="Gujarat" and pg.input_value("#lf-city")=="Vadodara", (pg.input_value("#lf-state"), pg.input_value("#lf-city")))
    pg.click("#mh-ok"); pg.wait_for_timeout(500)
    r=db(pg,"card_leads")[0]; check("saved with clean spelling", (r["state"],r["city"],r["country"])==("Gujarat","Vadodara","India"), r)
    pg2,e2=page(b,"window.__portalAdmin=true"); pg2.goto(BASE+"/customers/#new"); pg2.wait_for_selector("#nc-state")
    pg2.select_option("#nc-state","Gujarat"); pg2.select_option("#nc-city","Savli")
    pg2.locator("#nc-state").scroll_into_view_if_needed(); pg2.wait_for_timeout(200)
    box=pg2.locator(".cust-sec:has-text('Location')").bounding_box(); pg2.screenshot(path="place_form.png", clip={"x":0,"y":max(0,box["y"]-10),"width":1366,"height":260})
    check("no JS errors", not errs and not e2, errs+e2)
