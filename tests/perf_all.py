# time page open + every tab with 100 ms per request (like the real network)
from h import *
import time, json, sys
LAT=int(sys.argv[1]) if len(sys.argv)>1 else 100
PAGES=["/crm/","/projects/","/cnc/","/customers/","/hr/","/inventory/electrical/","/pogopin/","/pr/","/rework/","/cards/","/mail/"]
def settle(pg, t0):
    last=-1; same=0
    while time.time()-t0<20:
        n=pg.evaluate("window.__nreq||0"); busy=pg.evaluate("!!Array.from(document.querySelectorAll('section:not(.hide) .nodata')).find(e=>/Loading/.test(e.textContent))")
        if n==last and not busy: same+=1
        else: same=0
        if same>=4: break
        last=n; pg.wait_for_timeout(50)
    return round(time.time()-t0-0.2,2)
out={}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    for path in PAGES:
        pg,errs=page(b, init="window.__lat=%d;"%LAT)
        t0=time.time(); pg.goto(BASE+path)
        try: pg.wait_for_selector("#mh-app:not(.hide)", timeout=8000)
        except Exception: out[path]="no app"; pg.context.close(); continue
        r={"open":(settle(pg,t0), pg.evaluate("window.__nreq||0"))}
        n=pg.locator("#mh-tabs .tab").count()
        for i in list(range(1,n))+[0]:
            name=pg.locator("#mh-tabs .tab").nth(i).inner_text()
            pg.evaluate("window.__nreq=0; window.__reqs=[]")
            t0=time.time(); pg.locator("#mh-tabs .tab").nth(i).click(); s=settle(pg,t0)
            r[name]=(s, pg.evaluate("window.__nreq||0"))
        pg.evaluate("window.__nreq=0; window.__reqs=[]"); t0=time.time(); pg.click("#mh-refresh"); r["↻"]=(settle(pg,t0), pg.evaluate("window.__nreq||0"))
        r["reqs_on_refresh"]=pg.evaluate("window.__reqs")
        out[path]=r; pg.context.close()
    b.close()
for k,v in out.items():
    if isinstance(v,str): print(k,v); continue
    print(k, {a:b for a,b in v.items() if a!="reqs_on_refresh"})
    print("   refresh loads:", v["reqs_on_refresh"])
