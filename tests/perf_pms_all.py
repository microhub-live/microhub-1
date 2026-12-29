from h import *
import time
exec(open("t_pms_perf.py").read().split("with sync_playwright")[0].split("from h import *")[1].split("import time, sys")[1])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/projects/"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED); pg.click("#mh-refresh"); pg.wait_for_timeout(800)
    for c in ["*","Completed","Active","*"]:
        t0=time.time(); pg.click("#b-chips [data-stc='%s']"%c); pg.wait_for_function("document.querySelector('#b-chips [data-stc=\"%s\"]').classList.contains('on')"%c); pg.wait_for_timeout(30)
        print(c, round(time.time()-t0-0.03,2), "s rows", pg.locator("#b-t tbody tr").count())
    t0=time.time(); pg.fill("#b-q","MH04"); pg.wait_for_timeout(30); print("search typed", round(time.time()-t0,2))
    t0=time.time(); pg.hover("#b-t .pc >> nth=3"); print("hover", round(time.time()-t0,2))
    t0=time.time(); pg.locator("#b-t .pc").nth(2).click(); pg.wait_for_selector("#mh-modal:not(.hide)"); print("open project", round(time.time()-t0,2))
    print(errs[:2]); b.close()
