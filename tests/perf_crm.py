from h import *
import time
exec(open("t_q9.py").read().split("def pdftext")[0].split("from h import *")[1].split("import subprocess",1)[1])   # SEED
def step(pg, name, fn, wait_sel=None):
    pg.evaluate("window.__nreq=0; window.__reqs=[]"); t0=time.time(); fn()
    if wait_sel: pg.wait_for_selector(wait_sel, timeout=10000)
    last=-1; same=0
    while time.time()-t0<15:
        n=pg.evaluate("window.__nreq"); same=same+1 if n==last else 0; last=n
        if same>=4: break
        pg.wait_for_timeout(50)
    print("%-34s %5.2fs  %2d req  %s"%(name, time.time()-t0-0.2, pg.evaluate("window.__nreq"), pg.evaluate("window.__reqs.join(' ')")[:150]))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b, init="window.__lat=100;"); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED)
    step(pg,"refresh leads",lambda: pg.click("#mh-refresh"))
    step(pg,"open quotations of a lead",lambda: pg.click("#sec-leads tbody tr button[data-act=quote]"))
    step(pg,"new quotation form",lambda: pg.click(".modebtn[data-m=multi]"), "#q-code-0")
    pg.fill("#q-uuts [data-u='0'][data-k='name']","Main PCB")
    step(pg,"add UUT",lambda: pg.click("text=＋ Add UUT"))
    step(pg,"open add-ons",lambda: pg.click("#q-addons summary"))
    step(pg,"← Back (save draft)",lambda: pg.click("#q-back-top"), "#ql-t")
    step(pg,"open draft again",lambda: pg.locator("#ql-t tbody tr button[data-act=open], #ql-t tbody tr button[data-act=edit], #ql-t tbody tr button[data-act=view]").first.click(), "#q-uuts")
    step(pg,"close with ← Back",lambda: pg.click("#q-back"), "#ql-t")
    step(pg,"close list",lambda: pg.click("#ql-close"))
    step(pg,"open lead (view)",lambda: pg.locator("#sec-leads tbody tr td").first.click())
    print("errors:",errs[:3])
    b.close()
