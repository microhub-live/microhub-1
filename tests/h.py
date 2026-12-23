import subprocess, os, openpyxl
from playwright.sync_api import sync_playwright
BASE="http://127.0.0.1:8766"
MOCK=open(os.path.join(os.path.dirname(__file__),"mock_sb.js")).read()
FAILS=[]
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ")+name+((" -> "+str(extra)[:300]) if (not cond and extra!="") else "")); 
    if not cond: FAILS.append(name)
def page(b, init="", w=1366, h=900):
    ctx=b.new_context(viewport={"width":w,"height":h}, accept_downloads=True)
    pg=ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" and "Failed to load resource" not in m.text else None)
    pg.on("dialog", lambda d: d.accept())
    pg.route("**/supabase-js@2.120.0", lambda r: r.fulfill(body=MOCK, content_type="application/javascript"))
    if init: pg.add_init_script(init)
    return pg, errs
def db(pg, t): return pg.evaluate("(t)=>window.__mock.t[t]||[]", t)
def tab(pg, key): pg.click('#mh-tabs .tab[data-tab="%s"]'%key); pg.wait_for_timeout(350)
def modal_ok(pg): pg.click("#mh-ok"); pg.wait_for_timeout(350)
def merr(pg): return pg.inner_text("#mh-merr") if pg.is_visible("#mh-merr") else ""
def download(pg, selector, path):
    with pg.expect_download() as d: pg.click(selector)
    d.value.save_as(path); return path
def xlsx_rows(path, sheet=0):
    wb=openpyxl.load_workbook(path); ws=wb.worksheets[sheet]; return [list(r) for r in ws.iter_rows(values_only=True)]
def pdf_text(path):
    ok=subprocess.run(["qpdf","--check",path],capture_output=True,text=True).returncode==0
    return ok, subprocess.run(["pdftotext","-layout",path,"-"],capture_output=True,text=True).stdout
def export_btns(pg, scope):
    xs=pg.locator(scope+" button:has-text('Excel')").first; ps=pg.locator(scope+" button:has-text('PDF')").first
    return xs, ps
def dl(pg, loc, path):
    with pg.expect_download() as d: loc.click()
    d.value.save_as(path); return path
def fillwk(pg, a="3", b="4"):
    pg.evaluate("([a,b]) => { var x=document.getElementById('q-wk1'); if (x && !x.value) { x.value=a; document.getElementById('q-wk2').value=b; x.dispatchEvent(new Event('input',{bubbles:true})); } }", [a,b])
def place(pg, state="Gujarat", city="Vadodara"):
    pg.wait_for_selector(".place-ask", timeout=3000); pg.select_option("#pa-state", state); pg.select_option("#pa-city", city); pg.click("#pa-ok"); pg.wait_for_timeout(400)
