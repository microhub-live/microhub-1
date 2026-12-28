from h import *
import subprocess
exec(open("t_q9.py").read().split("def pdftext")[0].split("from h import *")[1].split("import subprocess",1)[1])   # SEED
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED)
    pg.click("#mh-refresh"); pg.wait_for_timeout(600)
    pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_timeout(400); pg.click(".modebtn[data-m=multi]"); pg.wait_for_selector("#q-code-0")
    U=lambda i,k: "#q-uuts [data-u='%d'][data-k='%s']"%(i,k)
    # add-ons: optional green box, closed
    check("add-ons in their own box, closed", pg.locator("#q-addons").count()==1 and pg.evaluate("!document.getElementById('q-addons').open") and not pg.is_visible("#q-mech"))
    check("box says optional", "optional" in pg.inner_text("#q-addons summary").lower())
    hs=pg.eval_on_selector_all(".qform > h3, .qform h3","e=>e.filter(x=>x.offsetParent).map(x=>x.innerText)")
    check("form goes on to Microhub codes", any(h.startswith("8. Microhub codes") for h in hs), hs)
    pg.click("#q-addons summary"); pg.wait_for_timeout(100); check("opens on click", pg.is_visible("#q-mech"))
    pg.click("#q-addons summary")
    # outside click and Esc do not close
    pg.fill(U(0,"name"),"Main PCB"); pg.fill(U(0,"length"),"180"); pg.fill(U(0,"width"),"120")
    pg.mouse.click(5,5); pg.wait_for_timeout(200)
    check("click outside does not close the quotation", pg.is_visible("#q-uuts"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check("Esc does not close the quotation", pg.is_visible("#q-uuts"))
    check("✕ and ← Back on top", pg.locator("#mh-modalbox > .mh-x").count()==1 and pg.is_visible("#q-back-top"))
    n0=len(db(pg,"crm_quotations"))
    pg.click("#q-back-top"); pg.wait_for_timeout(700)
    Q=db(pg,"crm_quotations")
    check("← Back keeps it as a draft", len(Q)==n0+1 and Q[-1]["status"]=="Draft" and Q[-1]["uuts"][0]["name"]=="Main PCB", Q[-1] if Q else None)
    check("back on the quotation list", pg.locator("#ql-t").count()==1)
    # open draft, change, ✕ saves
    pg.locator("#ql-t tbody tr button[data-act=open], #ql-t tbody tr button[data-act=edit], #ql-t tbody tr button[data-act=view]").first.click(); pg.wait_for_selector("#q-uuts")
    check("draft opens with what was filled", pg.input_value(U(0,"name"))=="Main PCB")
    pg.fill(U(0,"thickness"),"1.6"); pg.click("#mh-modalbox > .mh-x"); pg.wait_for_timeout(700)
    Q=db(pg,"crm_quotations")
    check("✕ also keeps the change", len(Q)==n0+1 and Q[-1]["uuts"][0]["thickness"]=="1.6", Q[-1]["uuts"])
    # no change: nothing saved
    pg.locator("#ql-t tbody tr button[data-act=open], #ql-t tbody tr button[data-act=edit], #ql-t tbody tr button[data-act=view]").first.click(); pg.wait_for_selector("#q-uuts")
    u0=Q[-1].get("updated_at"); pg.click("#q-back"); pg.wait_for_timeout(500)
    check("no change → nothing saved again", db(pg,"crm_quotations")[-1].get("updated_at")==u0)
    # other windows: outside click does not close a form window either
    pg.click("#ql-close"); pg.wait_for_timeout(300)
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
