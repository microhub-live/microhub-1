/* Sales CRM */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var SOURCES = ["Email", "LinkedIn", "Inquiry", "Call", "Website", "Reference", "Exhibition", "Other"];
  var STAGES = ["New", "Contacted", "Quotation Sent", "Negotiation", "Won", "Lost", "On Hold"];
  var TEMPS = ["Hot", "Medium", "Cold"];
  var CATS = ["Product", "System", "Service", "Spare", "Other"];
  var BANDS = [
    { value: "0-50000", label: "Up to ₹50,000" }, { value: "50000-200000", label: "₹50k to ₹2 lakh" },
    { value: "200000-1000000", label: "₹2 to 10 lakh" }, { value: "1000000-", label: "Above ₹10 lakh" }];
  var TEMP_KIND = { Hot: "bad", Medium: "warn", Cold: "info" };
  var STAGE_KIND = { Won: "ok", Lost: "bad", "On Hold": "warn", New: "brand" };
  var TEMP_COLORS = { Hot: "#ef4444", Medium: "#f59e0b", Cold: "#0ea5e9" };
  var OPEN = function (l) { return l.stage !== "Won" && l.stage !== "Lost"; };

  var products = [], leads = [], people = [];
  var ADD = "__add__";
  function loadPeople() { return M.all("crm_people", { order: "name" }).then(function (r) { people = r; return r; }).catch(function () { people = []; return people; }); }
  function peopleOptions(current) {
    var names = people.filter(function (p) { return p.active; }).map(function (p) { return p.name; });
    if (current && names.indexOf(current) < 0) names.unshift(current);  // keep an old name on an old lead
    return names.map(function (n) { return { value: n, label: n }; }).concat(canEditPeople() ? [{ value: ADD, label: "＋ Add new person…" }] : []);
  }
  var canEditPeople = function () { return A.canWrite() && (A.hasTab("new") || A.hasTab("leads")); };
  async function addPerson(name) {
    name = String(name || "").trim().replace(/\s+/g, " ");
    if (!name) return null;
    var same = people.filter(function (p) { return p.name.toLowerCase() === name.toLowerCase(); })[0];
    if (same) { if (!same.active) await M.update("crm_people", same.id, { active: true }); await loadPeople(); return same.name; }
    await M.insert("crm_people", { name: name });
    await loadPeople(); return name;
  }
  // handled-by dropdown: pick a person, or add a new one right there
  function wirePeople(prefix, current) {
    var sel = $(prefix + "handled_by"); if (!sel) return;
    var fill = function (val) {
      sel.innerHTML = '<option value="">Select person…</option>' + peopleOptions(val).map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + "</option>"; }).join("");
      sel.value = val || "";
    };
    var prev = current != null ? current : (people.some(function (p) { return p.active && p.name === A.me.name; }) ? A.me.name : "");
    fill(prev);
    sel.addEventListener("change", function () {
      if (sel.value !== ADD) { prev = sel.value; return; }
      var n = window.prompt("Name of the person handling leads:");
      if (!n || !n.trim()) { sel.value = prev; return; }
      addPerson(n).then(function (name) { prev = name; fill(name); M.toast(name + " added to the list."); })
        .catch(function (e) { sel.value = prev; M.toast(M.msg(e), true); });
    });
  }
  // manage the list: add, rename, hide / show (leads already saved keep their name)
  function peopleModal(after) {
    var draw = function () {
      M.openModal('<h2>Handled-by list</h2><div class="sub">These names appear in the "Handled by" dropdown. Renaming or hiding a name does not change leads that are already saved.</div>' +
        '<div class="bar" style="margin:10px 0"><input type="text" id="pp-new" placeholder="New person name" style="flex:1"><button class="btn pri" id="pp-add">+ Add</button></div>' +
        '<div class="wrap"><table><thead><tr><th>Name</th><th>Leads</th><th>Show in dropdown</th><th></th></tr></thead><tbody>' +
        people.map(function (p, i) {
          var n = leads.filter(function (l) { return l.handled_by === p.name; }).length;
          return '<tr><td><input type="text" data-n="' + i + '" value="' + esc(p.name) + '" style="width:100%"></td><td>' + n + '</td><td><label class="chk"><input type="checkbox" data-a="' + i + '"' + (p.active ? " checked" : "") +
            '> shown</label></td><td><button class="btn sm" data-s="' + i + '">Save</button></td></tr>';
        }).join("") + (people.length ? "" : '<tr><td colspan="4" class="hint">No names yet.</td></tr>') + '</tbody></table></div>' +
        '<div class="err" id="pp-err"></div><div class="foot"><button class="btn pri" id="pp-close">Done</button></div>', { wide: true });
      $("pp-close").onclick = function () { M.closeModal(); if (after) after(); };
      $("pp-add").onclick = function () {
        addPerson($("pp-new").value).then(function (n) { if (n) { M.toast(n + " added."); draw(); } }).catch(function (e) { $("pp-err").textContent = M.msg(e); });
      };
      $("pp-new").onkeydown = function (e) { if (e.key === "Enter") $("pp-add").click(); };
      document.querySelectorAll("button[data-s]").forEach(function (b) {
        b.onclick = function () {
          var i = +b.dataset.s, p = people[i];
          var name = document.querySelector('input[data-n="' + i + '"]').value.trim(), act = document.querySelector('input[data-a="' + i + '"]').checked;
          if (!name) { $("pp-err").textContent = "The name cannot be empty."; return; }
          M.update("crm_people", p.id, { name: name, active: act }).then(loadPeople).then(function () { M.toast("Saved."); draw(); })
            .catch(function (e) { $("pp-err").textContent = /duplicate|unique/i.test(M.msg(e)) ? "That name is already in the list." : M.msg(e); });
        };
      });
    };
    loadPeople().then(draw);
  }
  function loadProducts() { return M.all("crm_products", { order: "name" }).then(function (r) { products = r; return r; }); }
  function loadLeads() { return M.all("crm_leads", { order: "lead_date", asc: false }).then(function (r) { leads = r; return r; }); }
  function productName(l) { return l.product_name || ""; }
  function inBand(v, band) { var p = band.split("-"); v = M.num(v); return v >= +p[0] && (p[1] === "" || v < +p[1]); }
  var canLeads = function () { return A.canWrite() && A.hasTab("leads"); };

  function leadFields() {
    return [
      { key: "lead_date", label: "Date", type: "date", "default": M.today(), required: true },
      { key: "company", label: "Company / customer", required: true },
      { key: "contact_name", label: "Contact person" },
      { key: "phone", label: "Phone", type: "tel" },
      { key: "email", label: "Email", type: "email" },
      { key: "city", label: "City" },
      { key: "source", label: "Lead came from", type: "select", options: SOURCES, blank: "Select…", required: true },
      { key: "handled_by", label: "Handled by (person)", type: "select", blank: "Select person…", options: function () { return peopleOptions(""); }, required: true },
      { key: "interest", label: "Inquiry is for", type: "select", options: ["Product", "System"], required: true },
      { key: "product_id", label: "Product / system (from list)", type: "select", blank: "— not in list —",
        options: function () { return products.filter(function (p) { return p.active; }).map(function (p) { return { value: p.id, label: p.name + " (" + p.category + ")" }; }); } },
      { key: "product_name", label: "Or type product / system name" },
      { key: "approx_value", label: "Approx. cost (₹)", type: "number", min: 0 },
      { key: "temperature", label: "Lead type", type: "select", options: TEMPS, "default": "Medium", required: true },
      { key: "stage", label: "Stage", type: "select", options: STAGES, "default": "New" },
      { key: "next_followup", label: "Next follow-up", type: "date" },
      { key: "requirement", label: "Requirement / details", type: "textarea", full: true }
    ];
  }
  function prepLead(o) {
    if (!o.handled_by || o.handled_by === ADD) throw new Error("Choose who is handling this lead.");
    o.product_id = o.product_id || null;
    if (!o.product_id && !o.product_name) throw new Error("Choose a product / system or type its name.");
    return o;
  }
  // choosing a product fills in price and product / system
  function wireProductPick(prefix) {
    var sel = $(prefix + "product_id"); if (!sel) return;
    sel.addEventListener("change", function () {
      var p = products.filter(function (x) { return x.id === sel.value; })[0];
      if (!p) return;
      var v = $(prefix + "approx_value"); if (v && (!v.value || +v.value === 0)) v.value = p.price || "";
      var it = $(prefix + "interest"); if (it) it.value = p.category === "System" ? "System" : "Product";
      var pn = $(prefix + "product_name"); if (pn) pn.value = "";
    });
  }

  /* ---------- lead view + updates ---------- */
  function leadView(l) {
    return '<div class="sub">' + esc(l.lead_no) + " &middot; " + M.fmtDate(l.lead_date) + "</div>" +
      '<dl class="view">' +
      [["Company", l.company], ["Contact", l.contact_name], ["Phone", l.phone], ["Email", l.email], ["City", l.city],
       ["Lead came from", l.source], ["Handled by", l.handled_by], ["Inquiry for", l.interest], ["Product / system", productName(l)],
       ["Approx. cost", M.money(l.approx_value)], ["Lead type", l.temperature], ["Stage", l.stage],
       ["Next follow-up", M.fmtDate(l.next_followup)], ["Requirement", l.requirement], ["Created", M.fmtDateTime(l.created_at) + " by " + l.created_by]]
        .map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") + "</dl>" +
      '<h3 style="margin:16px 0 4px">Conversation updates</h3>' +
      (canLeads() ? '<button class="btn sm pri" id="crm-addupd">+ Add update</button>' : "") +
      '<div class="timeline" id="crm-tl"><div class="hint">Loading…</div></div>';
  }
  function loadTimeline(l) {
    return M.all("crm_lead_updates", { eq: { lead_id: l.id }, order: "at", asc: false }).then(function (ups) {
      var el = $("crm-tl"); if (!el) return;
      el.innerHTML = ups.length ? ups.map(function (u) {
        var ch = [u.stage ? "Stage → " + u.stage : "", u.temperature ? "Type → " + u.temperature : "", u.next_followup ? "Follow-up " + M.fmtDate(u.next_followup) : ""].filter(Boolean).join(" · ");
        return '<div class="ev"><div class="h">' + M.fmtDateTime(u.at) + " &middot; <b>" + esc(u.by_name) + "</b>" + (ch ? " &middot; " + esc(ch) : "") + "</div><div>" + esc(u.note) + "</div></div>";
      }).join("") : '<div class="hint">No updates yet.</div>';
    });
  }
  function updateModal(l, after) {
    var f = [
      { key: "by_name", label: "Your name", "default": A.me.name, required: true },
      { key: "note", label: "What happened / what was discussed", type: "textarea", required: true, rows: 4 },
      { key: "stage", label: "Change stage to", type: "select", options: STAGES, blank: "(no change)" },
      { key: "temperature", label: "Change lead type to", type: "select", options: TEMPS, blank: "(no change)" },
      { key: "next_followup", label: "Next follow-up", type: "date" }];
    M.modalForm("<h2>Update: " + esc(l.company) + '</h2><div class="sub">' + esc(l.lead_no) + " &middot; now " + esc(l.stage) + " / " + esc(l.temperature) + "</div>" + M.formHtml(f, {}, "u-"), "Save update", function () {
      var o = M.readForm(f, "u-");
      o.lead_id = l.id; o.stage = o.stage || null; o.temperature = o.temperature || null;
      return M.insert("crm_lead_updates", o).then(function () { M.toast("Update saved."); if (after) after(); });
    });
  }

  /* ---------- tabs ---------- */
  function dash(el) {
    return Promise.all([loadLeads(), loadProducts()]).then(function () {
      var open = leads.filter(OPEN);
      var won = leads.filter(function (l) { return l.stage === "Won"; });
      var sum = function (a) { return a.reduce(function (s, l) { return s + M.num(l.approx_value); }, 0); };
      var due = open.filter(function (l) { return l.next_followup && l.next_followup <= M.today(); });
      el.innerHTML = '<div id="crm-counts"></div><div class="grid">' +
        '<div class="card"><h3>Leads by source</h3><div id="c-src"></div></div>' +
        '<div class="card"><h3>Hot / medium / cold (open leads)</h3><div id="c-temp"></div></div>' +
        '<div class="card"><h3>Leads by stage</h3><div id="c-stage"></div></div>' +
        '<div class="card"><h3>Open value by person (₹)</h3><div id="c-person"></div></div>' +
        '<div class="card"><h3>Open value by product / system (₹)</h3><div id="c-prod"></div></div>' +
        '<div class="card"><h3>Product vs system inquiries</h3><div id="c-int"></div></div></div>' +
        '<div class="card gap"><h3>Follow-ups due (' + due.length + ")</h3><div id=\"c-due\"></div></div>";
      M.counts("crm-counts", [
        { label: "Total leads", value: leads.length }, { label: "Hot", value: open.filter(function (l) { return l.temperature === "Hot"; }).length, cls: "g4" },
        { label: "Medium", value: open.filter(function (l) { return l.temperature === "Medium"; }).length, cls: "g3" },
        { label: "Cold", value: open.filter(function (l) { return l.temperature === "Cold"; }).length, cls: "g5" },
        { label: "Open pipeline", value: M.money(sum(open)), cls: "g1" }, { label: "Won value", value: M.money(sum(won)), cls: "g2" }]);
      M.pie("c-src", M.groupSum(leads, function (l) { return l.source; }));
      M.pie("c-temp", M.groupSum(open, function (l) { return l.temperature; }), { colors: TEMP_COLORS });
      M.pie("c-stage", M.groupSum(leads, function (l) { return l.stage; }), { donut: true, centerLabel: "leads" });
      M.bars("c-person", M.groupSum(open, function (l) { return l.handled_by; }, function (l) { return l.approx_value; }), { fmt: M.money });
      M.bars("c-prod", M.groupSum(open, productName, function (l) { return l.approx_value; }), { fmt: M.money });
      M.pie("c-int", M.groupSum(leads, function (l) { return l.interest; }));
      M.table($("c-due"), {
        columns: [{ key: "next_followup", label: "Follow-up", fmt: function (l) { return esc(M.fmtDate(l.next_followup)); } },
          { key: "company", label: "Company" }, { key: "handled_by", label: "Handled by" }, { key: "product_name", label: "Product / system" },
          { key: "temperature", label: "Type", fmt: function (l) { return M.pill(l.temperature, TEMP_KIND[l.temperature]); } }, { key: "stage", label: "Stage" }],
        rows: due, empty: "No follow-ups due today."
      });
    });
  }

  function newLead(el) {
    if (!A.canWrite()) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    return Promise.all([loadProducts(), loadPeople(), loadLeads().catch(function () { leads = []; })]).then(function () {
      var f = leadFields();
      el.innerHTML = '<div class="card"><div class="bar"><h3 style="margin:0">New lead</h3><span class="grow"></span><button class="btn sm" id="nl-people">👥 Edit handled-by list</button></div>' + M.formHtml(f, {}, "nl-") +
        '<div class="err" id="nl-err"></div><div class="foot"><button class="btn pri" id="nl-go">Save lead</button></div></div>' +
        '<div class="card gap"><h3>Recently added</h3><div id="nl-recent"></div></div>';
      wireProductPick("nl-");
      wirePeople("nl-");
      $("nl-people").onclick = function () { peopleModal(function () { var v = $("nl-handled_by").value; var sel = $("nl-handled_by"); var c = sel.cloneNode(false); sel.parentNode.replaceChild(c, sel); wirePeople("nl-", v && v !== ADD ? v : null); }); };
      function recent() {
        M.table($("nl-recent"), {
          columns: [{ key: "lead_no", label: "Lead" }, { key: "lead_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.lead_date)); } },
            { key: "company", label: "Company" }, { key: "product_name", label: "Product / system" },
            { key: "approx_value", label: "Value", num: true, fmt: function (l) { return M.money(l.approx_value); } },
            { key: "temperature", label: "Type", fmt: function (l) { return M.pill(l.temperature, TEMP_KIND[l.temperature]); } }],
          rows: leads.slice(0, 10), empty: "No leads yet."
        });
      }
      recent();
      $("nl-go").onclick = function () {
        var b = this; b.disabled = true; $("nl-err").textContent = "";
        Promise.resolve().then(function () { return M.insert("crm_leads", prepLead(M.readForm(f, "nl-"))); })
          .then(function () { M.toast("Lead saved."); return newLead(el); })
          .catch(function (e) { $("nl-err").textContent = M.msg(e); b.disabled = false; });
      };
    });
  }

  function leadsTab(el) {
    return Promise.all([loadProducts(), loadPeople()]).then(function () {
      return M.crud(el, {
        title: "Leads", itemName: "lead", table: "crm_leads", exportName: "CRM-Leads", wideView: true,
        load: loadLeads, fields: function () { return leadFields(); }, prepare: prepLead,
        canAdd: canLeads(), canEdit: canLeads(), canDelete: A.canDelete(),
        search: function (l) { return [l.lead_no, l.company, l.contact_name, l.phone, l.email, l.city, l.product_name, l.requirement].join(" "); },
        filters: [
          { key: "handled_by", label: "Person", options: function (rows) { return M.uniq(rows.map(function (l) { return l.handled_by; })); } },
          { key: "product_name", label: "Product", options: function (rows) { return M.uniq(rows.map(productName)); } },
          { key: "approx_value", label: "Price", options: BANDS, match: function (l, v) { return inBand(l.approx_value, v); } },
          { key: "temperature", label: "Type", options: TEMPS },
          { key: "source", label: "Source", options: SOURCES },
          { key: "stage", label: "Stage", options: STAGES },
          { key: "interest", label: "Product/System", options: ["Product", "System"] }],
        columns: [
          { key: "lead_no", label: "Lead" },
          { key: "lead_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.lead_date)); }, text: function (l) { return l.lead_date; } },
          { key: "company", label: "Company" }, { key: "contact_name", label: "Contact" }, { key: "phone", label: "Phone" },
          { key: "source", label: "Source" }, { key: "handled_by", label: "Handled by" },
          { key: "interest", label: "For" }, { key: "product_name", label: "Product / system" },
          { key: "approx_value", label: "Approx. cost", num: true, fmt: function (l) { return M.money(l.approx_value); }, text: function (l) { return M.num(l.approx_value); } },
          { key: "temperature", label: "Type", fmt: function (l) { return M.pill(l.temperature, TEMP_KIND[l.temperature]); } },
          { key: "stage", label: "Stage", fmt: function (l) { return M.pill(l.stage, STAGE_KIND[l.stage]); } },
          { key: "next_followup", label: "Follow-up", fmt: function (l) { return esc(M.fmtDate(l.next_followup)); }, text: function (l) { return l.next_followup || ""; } }],
        summary: function (rows) {
          var tot = rows.reduce(function (s, l) { return s + M.num(l.approx_value); }, 0);
          var c = function (t) { return rows.filter(function (l) { return l.temperature === t; }).length; };
          return '<p class="summary"><b>' + rows.length + "</b> lead(s) &middot; Total approx. value <b>" + M.money(tot) + "</b> &middot; Hot <b>" + c("Hot") + "</b> &middot; Medium <b>" + c("Medium") + "</b> &middot; Cold <b>" + c("Cold") + "</b></p>";
        },
        viewTitle: function (l) { return l.company; }, view: leadView,
        afterView: function (l) {
          loadTimeline(l);
          if ($("crm-addupd")) $("crm-addupd").onclick = function () { updateModal(l, function () { ctxReload(); }); };
        },
        afterForm: function (r) { wireProductPick("cf-"); wirePeople("cf-", r ? r.handled_by : null); },
        toolbar: canEditPeople() ? function (tb) { tb.innerHTML = '<button class="btn" id="ld-people">👥 Edit handled-by list</button> '; $("ld-people").onclick = function () { peopleModal(); }; } : null,
        extraActions: function () { return canLeads() ? M.actBtn("upd", "+ Update") : ""; },
        on: { upd: function (l) { updateModal(l, function () { ctxReload(); }); } }
      }).then(function (ctx) { ctxReload = ctx.reload; });
    });
  }
  var ctxReload = function () {};

  function productsTab(el) {
    var can = A.canWrite() && A.hasTab("products");
    return M.crud(el, {
      title: "Products", itemName: "product", table: "crm_products", exportName: "CRM-Products",
      load: loadProducts, canAdd: can, canEdit: can, canDelete: A.canDelete(),
      fields: [
        { key: "name", label: "Product / system name", required: true },
        { key: "category", label: "Category", type: "select", options: CATS, required: true },
        { key: "price", label: "Standard price (₹)", type: "number", min: 0 },
        { key: "unit", label: "Unit", "default": "Nos" },
        { key: "active", label: "Active (shows in lead form)", type: "checkbox", "default": true },
        { key: "description", label: "Description", type: "textarea" }],
      search: function (p) { return p.name + " " + p.description; },
      filters: [{ key: "category", label: "Category", options: CATS },
        { key: "active", label: "Status", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }], match: function (p, v) { return String(p.active) === v; } }],
      columns: [
        { key: "name", label: "Name" }, { key: "category", label: "Category" },
        { key: "price", label: "Price", num: true, fmt: function (p) { return M.money(p.price); }, text: function (p) { return M.num(p.price); } },
        { key: "unit", label: "Unit" },
        { key: "active", label: "Status", fmt: function (p) { return p.active ? M.pill("Active", "ok") : M.pill("Inactive"); }, text: function (p) { return p.active ? "Active" : "Inactive"; } },
        { key: "description", label: "Description", cls: "wrapcell" }],
      toolbar: function (tb, ctx) {
        if (!can) return;
        tb.innerHTML = '<button class="btn" id="pr-tpl">Template</button> <button class="btn" id="pr-up">⬆ Upload Excel</button> ';
        $("pr-tpl").onclick = function () {
          M.exportExcel("product-upload-template", [{ name: "Products", header: ["Product Name", "Category", "Price", "Unit", "Description"],
            rows: [["Example ICT fixture", "System", 150000, "Nos", "Optional"], ["Example pogo pin", "Product", 15, "Nos", ""]] }]);
        };
        $("pr-up").onclick = function () {
          M.pickFile().then(function (rows) { return importProducts(rows); }).then(function (r) {
            if (r) { M.toast(r); return ctx.reload(); }
          }).catch(function (e) { M.toast(M.msg(e), true); });
        };
      }
    });
  }
  function importProducts(rows) {
    var byName = {}; products.forEach(function (p) { byName[p.name.toLowerCase()] = p; });
    var add = [], upd = [], seen = {}, skipped = 0;
    rows.forEach(function (r) {
      var name = String(M.pick(r, ["Product Name", "Name", "Product", "System", "Item", "Description"]) || "").trim();
      if (!name || seen[name.toLowerCase()]) { skipped++; return; }
      seen[name.toLowerCase()] = 1;
      var catRaw = String(M.pick(r, ["Category", "Type"]) || "");
      var cat = CATS.filter(function (c) { return c.toLowerCase() === catRaw.toLowerCase(); })[0] || (/system/i.test(catRaw) ? "System" : "Product");
      var price = M.pick(r, ["Price", "Rate", "Cost", "Unit Price", "MRP"]);
      var o = { name: name, category: cat, unit: String(M.pick(r, ["Unit", "UOM"]) || "Nos"), description: String(M.pick(r, ["Description", "Details", "Remarks"]) || "") };
      if (o.description === name) o.description = "";
      if (price !== "" && isFinite(Number(price))) o.price = Math.max(0, Number(price));
      var ex = byName[name.toLowerCase()];
      if (ex) upd.push([ex.id, o]); else add.push(o);
    });
    if (!add.length && !upd.length) throw new Error("No product names found. The first row must be headings, with a 'Product Name' column.");
    if (!confirm("Add " + add.length + " new product(s) and update " + upd.length + " existing?")) return null;
    var p = add.length ? M.insert("crm_products", add) : Promise.resolve();
    return p.then(function () {
      return upd.reduce(function (ch, u) { return ch.then(function () { return M.update("crm_products", u[0], u[1]); }); }, Promise.resolve());
    }).then(function () { return "Imported: " + add.length + " added, " + upd.length + " updated" + (skipped ? ", " + skipped + " row(s) skipped" : "") + "."; });
  }

  function reports(el) {
    return loadLeads().then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><label class="hint">From <input type="date" id="r-from"></label><label class="hint">To <input type="date" id="r-to"></label>' +
        '<select id="r-by"><option value="handled_by">By person</option><option value="product_name">By product / system</option><option value="source">By source</option><option value="stage">By stage</option><option value="temperature">By lead type</option><option value="month">By month</option></select>' +
        '<span class="grow"></span><span id="r-x"></span></div><div class="grid"><div id="r-chart"></div><div id="r-tbl"></div></div></div>';
      var cur = null;
      function filtered() {
        var f = $("r-from").value, t = $("r-to").value;
        return leads.filter(function (l) { return (!f || l.lead_date >= f) && (!t || l.lead_date <= t); });
      }
      function build() {
        var by = $("r-by").value, rows = filtered(), g = {};
        rows.forEach(function (l) {
          var k = by === "month" ? l.lead_date.slice(0, 7) : (l[by] || "(blank)");
          var x = g[k] || (g[k] = { k: k, n: 0, v: 0, hot: 0, med: 0, cold: 0, won: 0, wonv: 0, lost: 0 });
          x.n++; x.v += M.num(l.approx_value);
          if (l.temperature === "Hot") x.hot++; else if (l.temperature === "Medium") x.med++; else x.cold++;
          if (l.stage === "Won") { x.won++; x.wonv += M.num(l.approx_value); } if (l.stage === "Lost") x.lost++;
        });
        var list = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return by === "month" ? a.k.localeCompare(b.k) : b.v - a.v; });
        var label = $("r-by").selectedOptions[0].text.replace("By ", "");
        var header = [label.charAt(0).toUpperCase() + label.slice(1), "Leads", "Total value", "Hot", "Medium", "Cold", "Won", "Won value", "Lost"];
        var trow = list.map(function (x) { return [x.k, x.n, M.r2(x.v), x.hot, x.med, x.cold, x.won, M.r2(x.wonv), x.lost]; });
        var tot = ["Total"].concat([1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return M.r2(trow.reduce(function (s, r) { return s + r[i]; }, 0)); }));
        cur = { title: "Sales CRM - leads " + $("r-by").selectedOptions[0].text.toLowerCase(), subtitle: ($("r-from").value || "start") + " to " + ($("r-to").value || "today") + " - " + rows.length + " lead(s)", header: header, rows: trow.concat(trow.length ? [tot] : []), boldLast: true };
        M.pie("r-chart", list.map(function (x) { return { label: x.k, value: M.r2(x.v) }; }), { donut: true, fmt: M.money, top: 9, centerLabel: "value" });
        M.table($("r-tbl"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: i > 0, fmt: function (r) { return i === 2 || i === 7 ? M.money(r[i]) : esc(r[i]); }, sort: function (r) { return r[i]; } }; }),
          rows: cur.rows, empty: "No leads in this period." });
      }
      $("r-x").innerHTML = M.exportBar(function () {
        var all = filtered();
        var full = { name: "All leads", header: ["Lead", "Date", "Company", "Contact", "Phone", "Email", "City", "Source", "Handled by", "For", "Product / system", "Approx. cost", "Type", "Stage", "Next follow-up", "Requirement"],
          rows: all.map(function (l) { return [l.lead_no, l.lead_date, l.company, l.contact_name, l.phone, l.email, l.city, l.source, l.handled_by, l.interest, l.product_name, M.num(l.approx_value), l.temperature, l.stage, l.next_followup || "", l.requirement]; }) };
        return Object.assign({}, cur, { sheets: [{ name: "Summary", header: cur.header, rows: cur.rows }, full] });
      }, function () { return "CRM-report-" + M.today(); });
      ["r-from", "r-to", "r-by"].forEach(function (id) { $(id).onchange = build; });
      build();
    });
  }

  A.start({
    module: "crm", title: "Sales CRM",
    tabs: [
      { key: "dash", label: "Dashboard", render: dash },
      { key: "new", label: "New Lead", render: newLead },
      { key: "leads", label: "Leads", render: leadsTab },
      { key: "products", label: "Products", render: productsTab },
      { key: "reports", label: "Reports", render: reports }]
  });
})();
