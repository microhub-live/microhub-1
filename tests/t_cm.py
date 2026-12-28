from h import *
import subprocess
exec(open("t_q9.py").read().split("def pdftext")[0].split("from h import *")[1].split("import subprocess",1)[1])   # SEED
def dl(pg, loc, name):
    with pg.expect_download() as d: loc.click()
    d.value.save_as(name); return name
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED)
    pg.evaluate("() => { var t=window.__mock.t, c=t.crm_people.find(x=>x.name=='MH1792'); c.long_desc='## Mechanical\\nRigid aluminium profile\\n## Electrical\\nWiring of pogo pins'; window.__save(); }")
    pg.click("#mh-refresh"); pg.wait_for_timeout(700)
    check("Code master button in the CRM header", pg.locator("#crm-codes").count()==1)
    pg.click("#crm-codes"); pg.wait_for_selector(".cmlist")
    check("code master lists codes", pg.locator(".cmlist button").count()==3 and "MH1792" in pg.inner_text(".cmedit h3"), pg.inner_text(".cmlist"))
    pg.fill("#cm-q","ingun"); pg.wait_for_timeout(150)
    check("search filters", pg.locator(".cmlist button").count()==1 and pg.input_value("#cm-q")=="ingun", pg.inner_text(".cmlist"))
    pg.fill("#cm-q",""); pg.wait_for_timeout(100)
    pg.click("#cm-new"); pg.fill("#cm-code","mh9794"); pg.fill("#cm-detail","Test code note"); pg.fill("#cm-title","New Tester"); pg.fill("#cm-hsn","84663020"); pg.fill("#cm-desc","## Mechanical\nPoint A\nPoint B")
    pg.click("#cm-save"); pg.wait_for_timeout(500)
    P=[x for x in db(pg,"crm_people") if x.get("kind")=="qcode"]
    n=[x for x in P if x["name"]=="MH9794"]
    check("new code added", len(n)==1 and n[0]["title"]=="New Tester" and n[0]["hsn"]=="84663020" and n[0]["active"] and "Point B" in n[0]["long_desc"] and "MH9794" in pg.inner_text(".cmedit h3"), n)
    pg.click("#cm-new"); pg.fill("#cm-code","MH1792"); pg.click("#cm-save"); pg.wait_for_timeout(200)
    check("duplicate code refused", "already in the list" in pg.inner_text("#cm-err"))
    pg.click(".cmlist button[data-c=MH6798]"); pg.fill("#cm-title","Fixture wiring"); pg.fill("#cm-desc","Wiring point 1"); pg.click("#cm-save"); pg.wait_for_timeout(400)
    c=[x for x in db(pg,"crm_people") if x.get("name")=="MH6798"][0]
    check("edit saved in master", c["title"]=="Fixture wiring" and c["long_desc"]=="Wiring point 1")
    pg.click("#cm-hide"); pg.wait_for_timeout(400)
    check("hide code", [x for x in db(pg,"crm_people") if x.get("name")=="MH6798"][0]["active"]==False and "hidden" in pg.inner_text(".cmedit h3"))
    pg.click("#cm-hide"); pg.wait_for_timeout(400)
    pg.click("#cm-close"); pg.wait_for_timeout(200)
    # quotation picks up the master text; on-the-spot edit; ↻ master text
    pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_timeout(400); pg.click(".modebtn[data-m=multi]"); pg.wait_for_selector("#q-code-0")
    pg.select_option("#q-code-0","MH9794"); pg.wait_for_timeout(150)
    card=lambda k: pg.locator(".qcode-card").nth(0).locator("[data-k=%s]" % k)
    check("new code fills from master", card("title").input_value()=="New Tester" and "Point A" in card("description").input_value() and card("hsn").input_value()=="84663020")
    card("description").fill("only for this customer")
    pg.click("button[data-lmaster='0']"); pg.wait_for_timeout(200)
    check("↻ Master text brings the master back", "Point B" in card("description").input_value())
    pg.select_option("#q-code-0","MH1792"); pg.wait_for_timeout(150)
    pg.select_option("#q-fixture_type","Toggle"); pg.select_option("#q-cavities","Single cavity")
    pg.fill("#q-uuts [data-u='0'][data-k='name']","Main PCB"); pg.fill("#q-uuts [data-u='0'][data-k='length']","180"); pg.fill("#q-uuts [data-u='0'][data-k='width']","120"); pg.check("#q-has-bottom"); pg.fill("#q-tp-bottom","56"); pg.select_option("#q-wiring","No wiring")
    card("cost").fill("1000"); fillwk(pg); pg.click("#q-save"); pg.wait_for_timeout(700)
    path=dl(pg, pg.locator("#ql-t tbody tr button[data-act=pdf]").first, "q_cm.pdf")
    t=subprocess.run(["pdftotext","-layout",path,"-"],capture_output=True,text=True).stdout
    check("PDF: ## lines become sub-headings without bullets", "Mechanical" in t and "• Mechanical" not in t and "## " not in t and "• Rigid aluminium profile" in t and "Electrical" in t, t[:1500])
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
