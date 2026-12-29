from h import *
SEED="""() => { var t=window.__mock.t;
 t.pm_projects=[{id:'p1',project_code:'MH0700',title:'Toggle fixture',engineer:'Meet',state:'Completed',customer:'TEL'},{id:'p2',project_code:'MH0701',title:'ATE',engineer:'Parth',state:'Active',customer:'BOS'}];
 t.pm_stages=[{id:'s1',project_id:'p1',seq:1,name:'Mechanical Assembly',status:'Done',owners:['Ramesh']},{id:'s2',project_id:'p2',seq:1,name:'Electrical Wiring',status:'Pending',owners:['Parth']}];
 t.pm_money=[{project_id:'p1',po_value:500000,po_currency:'INR'}];
 t.pm_updates=[{id:'u1',project_id:'p1',stage_id:'s1',person:'Ramesh',hours:30,kind:'work',u_date:'2026-12-01',note:'assembly',work_type:'Mechanical Assembly'},{id:'u2',project_id:'p1',stage_id:'s1',person:'Admin User',hours:10,kind:'work',u_date:'2026-12-02',note:'help',work_type:'Mechanical Assembly'}];
 window.__save(); }"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b,w=1440,h=1400); pg.goto(BASE+"/share/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.click("#mh-refresh"); pg.wait_for_timeout(700)
    tabs=pg.eval_on_selector_all("#mh-tabs .tab","e=>e.map(x=>x.textContent)")
    check("admin: 7 tabs", len(tabs)==7 and tabs[0]=="💰 My share", tabs)
    t=pg.inner_text("#sec-my")
    check("my share: counts + how it works", "My share so far" in t and "3 simple rules" in t and "1 hour on any project = 1 counted hour" in t, t[:300])
    sm=pg.inner_text("#sec-my .sum")
    check("one-line sum: hours × rate = share", "1 counted hour = ₹" in sm and "counted hours ×" in sm and "=" in sm, sm)
    pg.screenshot(path="share_my.png", full_page=True)
    # not fair note
    pg.click("#my-flag"); pg.fill("#fl-n","My 4 hours on MH0700 are missing"); pg.click("#mh-ok"); pg.wait_for_timeout(500)
    check("not fair note saved", len(db(pg,"share_flags"))==1)
    # projects tab: costs + payment
    pg.click("#mh-tabs .tab[data-tab='projects']"); pg.wait_for_timeout(600)
    check("projects: delivered project waiting", "MH0700" in pg.inner_text("#pj-t") and "not entered" in pg.inner_text("#pj-t"), pg.inner_text("#pj-t")[:200])
    pg.click("#pj-t button[data-act=edit]"); pg.wait_for_selector("#ec-material"); pg.fill("#ec-material","150000"); pg.check("#ec-paid"); pg.click("#mh-ok"); pg.wait_for_timeout(300)
    check("payment needs a date", "payment date" in merr(pg).lower(), merr(pg))
    pg.fill("#ec-paid_date","2026-12-20"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    sp=db(pg,"share_projects")
    check("costs + payment saved", len(sp)==1 and sp[0]["material"]==150000 and sp[0]["paid"]==True and sp[0]["paid_date"]=="2026-12-20", sp)
    pg.select_option("#pj-s","*"); pg.wait_for_timeout(300)
    pg.click("#pj-t button[data-act=ppl]"); pg.wait_for_timeout(300)
    check("people on the project", "Ramesh" in pg.inner_text("#pm-t"))
    pg.click("#pm-t button[data-act=adj]"); pg.wait_for_selector("#aj-pct"); pg.fill("#aj-pct","40"); pg.click("#mh-ok"); pg.wait_for_timeout(300)
    check("change above max refused", "at most" in merr(pg), merr(pg))
    pg.fill("#aj-pct","10"); pg.click("#mh-ok"); pg.wait_for_timeout(300); check("change needs a reason", "reason" in merr(pg).lower(), merr(pg))
    pg.fill("#aj-reason","Worked Saturday without writing hours"); pg.click("#mh-ok"); pg.wait_for_timeout(500)
    check("change saved", len(db(pg,"share_adjust"))==1 and db(pg,"share_adjust")[0]["pct"]==10)
    # dashboard
    pg.click("#mh-tabs .tab[data-tab='dash']"); pg.wait_for_timeout(600)
    check("dashboard: counts and pies", "Pool this period" in pg.inner_text("#sec-dash") and pg.locator("#sec-dash .chart svg").count()>=2, pg.inner_text("#sec-dash")[:300])
    pg.screenshot(path="share_dash.png", full_page=True)
    # approve
    pg.click("#mh-tabs .tab[data-tab='approve']"); pg.wait_for_timeout(600)
    check("approve: people listed + note from team", "Ramesh" in pg.inner_text("#ap-t") and "missing" in pg.inner_text("#ap-f"))
    pg.click("#ap-f button[data-act=ans]"); pg.fill("#an-t","Added, thanks"); pg.click("#mh-ok"); pg.wait_for_timeout(500)
    check("note answered", db(pg,"share_flags")[0]["status"]=="Answered")
    pg.click("#ap-ok"); pg.wait_for_timeout(600)
    check("period approved", any(x["status"]=="Approved" for x in db(pg,"share_periods")) and pg.locator("#ap-re").count()==1)
    # rules
    pg.click("#mh-tabs .tab[data-tab='rules']"); pg.wait_for_timeout(600)
    pg.fill("#ru-pool_pct","60"); pg.click("#ru-ok"); pg.wait_for_timeout(300)
    check("rules: pool above 50% refused", "50%" in pg.inner_text("#ru-err"), pg.inner_text("#ru-err"))
    pg.fill("#ru-pool_pct","12"); pg.click("#ru-ok"); pg.wait_for_timeout(400)
    check("rules saved", db(pg,"share_rules")[0]["rules"]["pool_pct"]==12, db(pg,"share_rules"))
    pg.select_option("#st-t select >> nth=0", "Assembly"); pg.wait_for_timeout(400)
    check("stage team saved", len(db(pg,"share_stage_team"))>=1)
    pg.click("#rt-new"); pg.select_option("#rf-person","Ramesh"); pg.fill("#rf-rate","250"); pg.click("#mh-ok"); pg.wait_for_timeout(400)
    check("rate saved", db(pg,"share_rates")[0]["rate"]==250)
    # help: ask + answer
    pg.click("#mh-tabs .tab[data-tab='help']"); pg.wait_for_timeout(600)
    pg.click("#hp-new"); pg.wait_for_selector("#sp-q"); pg.fill("#sp-q","MH0701 · ATE"); pg.dispatch_event("#sp-q","input"); pg.wait_for_timeout(100)
    check("stage list fills from the project", "Electrical Wiring" in pg.inner_text("#sp-s"))
    pg.select_option("#sp-w","Meet"); pg.fill("#sp-h","4"); pg.fill("#sp-n","Wiring help"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    check("help asked", len(db(pg,"share_help"))==1 and "Meet" in pg.inner_text("#hp-by"))
    # team entry
    pg.click("#mh-tabs .tab[data-tab='entry']"); pg.wait_for_timeout(300); pg.click("#te-new"); pg.wait_for_selector("#sp-q")
    pg.fill("#sp-q","MH0701 · ATE"); pg.dispatch_event("#sp-q","input"); pg.select_option("#sp-w","Ramesh"); pg.fill("#sp-h","3"); pg.fill("#sp-n","Wiring"); pg.click("#mh-ok"); pg.wait_for_timeout(600)
    check("team entry saved for Ramesh", any(u["person"]=="Ramesh" and "written by" in u["note"] for u in db(pg,"pm_updates")))
    check("no JS errors", not errs, errs)
    # Meet (member): only My share + Help, answers the help request
    pg2,e2=page(b, init="window.__role='member'; window.__name='Meet'; window.__email='meet@x.com'; window.__tabs=['my','help'];")
    pg2.goto(BASE+"/share/"); pg2.wait_for_selector("#mh-app:not(.hide)")
    pg2.evaluate("(h)=>{ window.__mock.t.share_help=h; window.__save(); }", db(pg,"share_help")); pg2.click("#mh-refresh"); pg2.wait_for_timeout(500)
    tabs2=pg2.eval_on_selector_all("#mh-tabs .tab","e=>e.map(x=>x.textContent)")
    check("member: only My share + Help", tabs2==["💰 My share","🙋 Help requests"], tabs2)
    pg2.click("#mh-tabs .tab[data-tab='help']"); pg2.wait_for_timeout(500)
    pg2.click("#hp-me button[data-act=no]"); pg2.click("#mh-ok"); pg2.wait_for_timeout(300)
    check("declining needs a reason", "why" in merr(pg2).lower(), merr(pg2)); pg2.click("#mh-cancel")
    pg2.click("#hp-me button[data-act=yes]"); pg2.wait_for_timeout(500)
    check("member accepts help", "Accepted" in pg2.inner_text("#hp-me"))
    check("member: no JS errors", not e2, e2)
    b.close()
print("FAILED:", FAILS or "none")
