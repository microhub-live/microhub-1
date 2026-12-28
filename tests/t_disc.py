from h import *
import subprocess
exec(open("t_q9.py").read().split("def pdftext")[0].split("from h import *")[1].split("import subprocess",1)[1])   # SEED
def pdf(pg, name):
    with pg.expect_download() as d: pg.locator("#ql-t tbody tr button[data-act=pdf]").first.click()
    d.value.save_as(name); return subprocess.run(["pdftotext","-layout",name,"-"],capture_output=True,text=True).stdout
def fill(pg):
    pg.select_option("#q-code-0","MH1792"); pg.wait_for_timeout(100)
    c=pg.locator(".qcode-card").nth(0); c.locator("[data-k=qty]").fill("2"); c.locator("[data-k=cost]").fill("40000")
    pg.click("#q-addline") if pg.locator("#q-addline").count() else None
    pg.select_option("#q-fixture_type","Toggle"); pg.select_option("#q-cavities","Single cavity"); pg.fill("#q-uuts [data-u='0'][data-k='name']","Main PCB"); pg.fill("#q-uuts [data-u='0'][data-k='length']","180"); pg.fill("#q-uuts [data-u='0'][data-k='width']","120"); pg.check("#q-has-bottom"); pg.select_option("#q-wiring","Wired"); fillwk(pg)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    pg,errs=page(b); pg.goto(BASE+"/crm/#leads"); pg.wait_for_selector("#mh-app:not(.hide)"); pg.evaluate(SEED)
    pg.click("#mh-refresh"); pg.wait_for_timeout(600)
    pg.click("#sec-leads tbody tr button[data-act=quote]"); pg.wait_for_timeout(400); pg.click(".modebtn[data-m=multi]"); pg.wait_for_selector("#q-code-0")
    fill(pg)
    check("discount box", pg.locator("#q-dtype").count()==1 and pg.is_checked("#q-dshow"))
    pg.fill("#q-dval","10"); pg.wait_for_timeout(100)
    sm=pg.inner_text("#q-sum")
    check("10% discount: 80,000 - 8,000 = 72,000 live", "72,000" in pg.inner_text("#q-grand") and "8,000" in sm and "Final total" in sm, sm)
    pg.fill("#q-dval","150"); pg.click("#q-sent"); pg.wait_for_timeout(300)
    check("over 100% refused", "100%" in pg.inner_text("#q-err"), pg.inner_text("#q-err"))
    pg.fill("#q-dval","10"); pg.click("#q-sent"); pg.wait_for_timeout(700)
    Q=db(pg,"crm_quotations")[0]
    check("saved: codes 80000, discount 8000, total 72000", Q["codes_total"]==80000 and Q["discount_amount"]==8000 and Q["total"]==72000 and Q["discount_type"]=="pct" and Q["discount_show"]==True, {k:Q.get(k) for k in ("codes_total","discount_amount","total")})
    check("list shows discount", "discount 10%" in pg.inner_text("#ql-t"))
    t=pdf(pg,"q_disc_show.pdf")
    check("PDF shown: rate 40000, Sub Total 80000, Discount (10%) -8000, Total 72,000, words", "40000.00" in t and "80000.00" in t and "Discount (10%)" in t and "- 8000.00" in t and "72,000.00" in t and "Seventy Two Thousand Only" in t, t[t.find("Payments"):][:900])
    # copy as new, value discount hidden
    pg.locator("#ql-t tbody tr button[data-act=copy]").first.click(); pg.wait_for_selector("#q-dval"); pg.wait_for_timeout(300)
    check("copy keeps the discount", pg.input_value("#q-dval")=="10")
    pg.select_option("#q-dtype","amt"); pg.fill("#q-dval","5000"); pg.uncheck("#q-dshow"); pg.wait_for_timeout(100)
    check("value discount live 75,000 + hidden note", "75,000" in pg.inner_text("#q-grand") and "rates on the quotation are lowered" in pg.inner_text("#q-dhint"))
    fillwk(pg); pg.click("#q-sent"); pg.wait_for_timeout(700)
    Q=[x for x in db(pg,"crm_quotations") if x.get("copied_from")][0]
    check("saved value discount hidden", Q["discount_amount"]==5000 and Q["total"]==75000 and Q["discount_show"]==False)
    rows=pg.locator("#ql-t tbody tr")
    idx=[i for i in range(rows.count()) if Q["quote_no"] in rows.nth(i).inner_text()][0]
    with pg.expect_download() as d: rows.nth(idx).locator("button[data-act=pdf]").click()
    d.value.save_as("q_disc_hide.pdf"); t=subprocess.run(["pdftotext","-layout","q_disc_hide.pdf","-"],capture_output=True,text=True).stdout
    check("PDF hidden: no discount, rate 37500, amount 75000, total 75,000", "Discount" not in t and "37500.00" in t and "75000.00" in t and "75,000.00" in t and "40000.00" not in t and "Seventy Five Thousand Only" in t, t[t.find("Sr"):][:1500])
    check("no JS errors", not errs, errs)
    b.close()
print("FAILED:", FAILS or "none")
