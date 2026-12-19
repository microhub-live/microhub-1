/* Customer Master: one record per customer with a short unique prefix (2-4 letters).
   Leads pick a customer from here; after the lead only the prefix is carried (projects, project codes). */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var ADD = "__add__", DEL = "__del__";
  var C = { customers: [], lists: [], leads: [], projects: [] };
  var STATUS = ["Active", "Prospect", "Inactive"], STATUS_KIND = { Active: "ok", Prospect: "info", Inactive: "" };
  var KIND_LABEL = { segment: "Segment", customer_type: "Customer type", payment_terms: "Payment terms" };
  var FALLBACK = { segment: ["EMS", "Design", "Manufacturing", "Aviation"], customer_type: ["OEM", "EMS provider", "Design house"], payment_terms: ["100% advance"] };
  var COUNTRIES = ["India", "USA", "Canada", "Germany", "Romania", "UAE (Dubai)", "UK", "Singapore", "China", "Japan", "Mexico", "Vietnam"];
  var SOURCES = ["Existing customer", "Exhibition", "Referral", "Website", "Email", "LinkedIn", "Cold call", "Card scanner"];

  var safe = function (p) { return p.catch(function () { return []; }); };
  function loadAll() {
    return Promise.all([M.all("customers", { order: "prefix" }), M.all("cust_lists", { order: "sort" }),
      safe(M.all("crm_leads", { select: "id,lead_no,lead_date,company,project_name,stage,handled_by,customer_id", order: "lead_date", asc: false })),
      safe(M.all("pm_projects", { select: "id,project_code,title,status,engineer,customer,customer_id,po_number,progress", order: "created_at", asc: false }))])
      .then(function (r) { C.customers = r[0]; C.lists = r[1]; C.leads = r[2]; C.projects = r[3]; return C; });
  }
  var canAdd = function () { return A.canWrite() && (A.hasTab("new") || A.hasTab("list")); };
  var canEdit = function () { return A.canWrite() && A.hasTab("list"); };
  function listOf(kind) { return C.lists.filter(function (x) { return x.kind === kind && x.active; }).sort(function (a, b) { return (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name); }).map(function (x) { return x.name; }); }
  function names(kind) { var n = listOf(kind); return n.length ? n : FALLBACK[kind] || []; }
  function leadsOf(c) { return C.leads.filter(function (l) { return l.customer_id === c.id; }); }
  function projectsOf(c) { return C.projects.filter(function (p) { return p.customer_id === c.id; }); }
  function pfx(p, lg) { return '<span class="pfx' + (lg ? " lg" : "") + '">' + esc(p || "–") + "</span>"; }

  /* ---------- prefix: 2-4 letters, easy to say, unique ---------- */
  function taken(except) { return C.customers.filter(function (c) { return c.id !== except; }).map(function (c) { return c.prefix; }); }
  function suggestPrefixes(name, except) { return M.suggestPrefixes(name, taken(except)); }

  /* ---------- dropdown with ＋ Add / － Remove ---------- */
  function wireSel(id, kind, current) {
    var sel = $(id); if (!sel) return;
    var prev = current || "";
    var fill = function (v) {
      var vals = names(kind).slice(); if (v && vals.indexOf(v) < 0) vals.unshift(v);
      sel.innerHTML = '<option value="">Select…</option>' + vals.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + "</option>"; }).join("") +
        (canAdd() ? '<option value="' + ADD + '">＋ Add new ' + esc(KIND_LABEL[kind].toLowerCase()) + "…</option>" + (listOf(kind).length ? '<option value="' + DEL + '">－ Remove a name from this list…</option>' : "") : "");
      sel.value = v || "";
    };
    fill(prev);
    sel.addEventListener("change", function () {
      if (sel.value === DEL) { sel.value = prev; removePicker(sel, kind, function (gone) { if (gone.indexOf(prev) >= 0) prev = ""; fill(prev); }); return; }
      if (sel.value !== ADD) { prev = sel.value; return; }
      var n = (window.prompt(KIND_LABEL[kind] + " – new name:") || "").trim();
      if (!n) { sel.value = prev; return; }
      addItem(kind, n).then(function () { prev = n; fill(n); M.toast(n + " added to the list."); }).catch(function (e) { sel.value = prev; M.toast(M.msg(e), true); });
    });
  }
  function addItem(kind, name) {
    var ex = C.lists.filter(function (x) { return x.kind === kind && x.name.toLowerCase() === name.toLowerCase(); })[0];
    var p = ex ? M.update("cust_lists", ex.id, { active: true }) : M.insert("cust_lists", { kind: kind, name: name, sort: 100, created_by: A.me.email });
    return p.then(function () { return M.all("cust_lists", { order: "sort" }); }).then(function (r) { C.lists = r; });
  }
  function removePicker(sel, kind, done) {
    var old = document.getElementById("rm-pop"); if (old) old.remove();
    var gone = [], pop = document.createElement("div"); pop.id = "rm-pop"; pop.className = "rm-pop";
    var close = function () { pop.remove(); document.removeEventListener("mousedown", outside, true); done(gone); };
    var outside = function (e) { if (!pop.contains(e.target)) close(); };
    var draw = function () {
      var items = C.lists.filter(function (x) { return x.kind === kind && x.active; });
      pop.innerHTML = '<div class="rm-h"><b>Remove from ' + esc(KIND_LABEL[kind].toLowerCase()) + ' list</b><button type="button" class="btn sm" data-x="1">Done</button></div>' +
        '<div class="hint" style="margin:2px 0 6px">Customers already saved keep the value. Add it again to bring it back.</div>' +
        items.map(function (p) { return '<div class="rm-row"><span>' + esc(p.name) + '</span><button type="button" class="btn sm bad" data-id="' + esc(p.id) + '" data-n="' + esc(p.name) + '">✕ Remove</button></div>'; }).join("");
    };
    pop.onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.x) { close(); return; }
      if (!window.confirm("Remove “" + b.dataset.n + "” from the list?")) return;
      b.disabled = true;
      M.update("cust_lists", b.dataset.id, { active: false }).then(function () { return M.all("cust_lists", { order: "sort" }); })
        .then(function (r) { C.lists = r; gone.push(b.dataset.n); draw(); }).catch(function (err) { b.disabled = false; M.toast(M.msg(err), true); });
    };
    draw();
    var r0 = sel.getBoundingClientRect();
    if (r0.top < 8 || r0.bottom > window.innerHeight - 8) sel.scrollIntoView({ block: "center" });
    var r = sel.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 330)) + "px";
    document.body.appendChild(pop);
    // below the dropdown, or above it when there is no room below
    var ph = pop.offsetHeight, top = r.bottom + 4;
    if (top + ph > window.innerHeight - 8) top = r.top - ph - 4;
    top = Math.max(8, Math.min(top, window.innerHeight - ph - 8));
    pop.style.top = top + "px";
    setTimeout(function () { document.addEventListener("mousedown", outside, true); }, 0);
  }

  /* ---------- the customer form (New Customer tab and Edit) ---------- */
  function fieldsOf() {
    return {
      company: [{ key: "company_name", label: "Company name", required: true, placeholder: "e.g. Tata Electronics Pvt Ltd" }],
      kind: [{ key: "customer_type", label: "Customer type", type: "select", options: [], required: true },
        { key: "segment", label: "Segment", type: "select", options: [], required: true },
        { key: "status", label: "Status", type: "select", options: STATUS, "default": "Active" },
        { key: "source", label: "How we got this customer", list: SOURCES, placeholder: "e.g. Exhibition" }],
      contact: [{ key: "contact_name", label: "Customer / contact person" }, { key: "designation", label: "Designation" },
        { key: "phone", label: "Phone" }, { key: "email", label: "Email", type: "email" },
        { key: "alt_contact", label: "Other contact (name, phone, email)" }, { key: "website", label: "Website" }],
      place: [{ key: "country", label: "Country", required: true, list: COUNTRIES, "default": "India" }, { key: "state", label: "State" },
        { key: "city", label: "City" }, { key: "pincode", label: "Pincode / ZIP" }, { key: "address", label: "Address", type: "textarea" }],
      tax: [{ key: "gst_number", label: "GST number", placeholder: "15 characters, optional" }, { key: "pan", label: "PAN", placeholder: "optional" },
        { key: "payment_terms", label: "Payment terms", type: "select", options: [] }, { key: "currency", label: "Usual quotation currency", type: "select", options: ["INR", "USD"], "default": "INR" }],
      notes: [{ key: "remarks", label: "Remarks", type: "textarea" }]
    };
  }
  function allFields() { var f = fieldsOf(); return [].concat(f.company, f.kind, f.contact, f.place, f.tax, f.notes); }
  function formHtml(p, r) {
    r = r || {}; var f = fieldsOf(), fh = function (list) { return list.map(function (x) { return M.fieldHtml(x, r[x.key], p); }).join(""); };
    var sec = function (t) { return '<div class="cust-sec">' + esc(t) + "</div>"; };
    var lockPrefix = r.id && !A.isPortalAdmin();
    return '<div class="fgrid">' + sec("Company") + fh(f.company) +
      '<div><label for="' + p + 'prefix">Prefix (customer code) <span class="req">*</span></label><input id="' + p + 'prefix" maxlength="4" autocomplete="off" style="text-transform:uppercase;font-weight:700;letter-spacing:.08em" value="' + esc(r.prefix || "") + '"' + (lockPrefix ? " disabled" : "") + ">" +
      '<div class="hint">' + (lockPrefix ? "Fixed once created – only the admin can change it." : r.id ? "Admin: changing it also changes it on every lead and project of this customer." : "2–4 letters, made from the company name – pick one or type your own.") + '</div><div class="sugg" id="' + p + 'sugg"></div></div>' +
      fh(f.kind) + sec("Contact") + fh(f.contact) + sec("Location") + fh(f.place) + sec("Tax and commercial") + fh(f.tax) + sec("Remarks") + fh(f.notes) + "</div>";
  }
  function wireForm(p, r) {
    r = r || {};
    wireSel(p + "segment", "segment", r.segment); wireSel(p + "customer_type", "customer_type", r.customer_type); wireSel(p + "payment_terms", "payment_terms", r.payment_terms);
    var inp = $(p + "prefix"), touched = !!r.id, box = $(p + "sugg");
    var draw = function () {
      if (inp.disabled) { box.innerHTML = ""; return; }
      var s = suggestPrefixes($(p + "company_name").value, r.id), v = inp.value;
      if (!touched) { inp.value = s[0] || ""; v = inp.value; }
      var dup = v && taken(r.id).indexOf(v) >= 0 ? C.customers.filter(function (c) { return c.prefix === v && c.id !== r.id; })[0] : null;
      box.innerHTML = (s.length ? '<span class="hint">Suggestions:</span>' + s.map(function (x) { return '<button type="button" data-p="' + x + '" class="' + (x === v ? "on" : "") + '">' + x + "</button>"; }).join("") : "") +
        (dup ? '<span class="taken">“' + esc(v) + "” is already used by " + esc(dup.company_name) + "</span>" : "");
    };
    $(p + "company_name").addEventListener("input", draw);
    inp.addEventListener("input", function () { inp.value = inp.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); touched = !!inp.value; draw(); });
    box.addEventListener("click", function (e) { var b = e.target.closest("button[data-p]"); if (!b) return; inp.value = b.dataset.p; touched = true; draw(); });
    draw();
  }
  function readCust(p, r) {
    var o = M.readForm(allFields(), p);
    [ "segment", "customer_type", "payment_terms" ].forEach(function (k) { if (o[k] === ADD || o[k] === DEL) o[k] = ""; });
    Object.keys(o).forEach(function (k) { if (typeof o[k] === "string") o[k] = o[k].trim(); if (o[k] === "") o[k] = null; });
    var inp = $(p + "prefix");
    if (!inp.disabled) o.prefix = inp.value.toUpperCase().replace(/[^A-Z]/g, "");
    if (!o.company_name) throw new Error("Enter the company name.");
    if (!inp.disabled && !/^[A-Z]{2,4}$/.test(o.prefix || "")) throw new Error("The prefix must be 2 to 4 letters (A–Z).");
    if (o.prefix && taken(r && r.id).indexOf(o.prefix) >= 0) throw new Error("Prefix " + o.prefix + " is already used by another customer.");
    var same = C.customers.filter(function (c) { return c.company_name.trim().toLowerCase() === o.company_name.toLowerCase() && (!r || c.id !== r.id); })[0];
    if (same) throw new Error(o.company_name + " already exists (prefix " + same.prefix + ").");
    if (!o.customer_type) throw new Error("Choose the customer type.");
    if (!o.segment) throw new Error("Choose the segment.");
    if (!o.country) throw new Error("Enter the country.");
    if (o.gst_number) { o.gst_number = o.gst_number.replace(/\s+/g, "").toUpperCase(); if (!/^[0-9A-Z]{15}$/.test(o.gst_number)) throw new Error("GST number should be 15 letters / digits, or leave it empty."); }
    if (o.pan) o.pan = o.pan.replace(/\s+/g, "").toUpperCase();
    if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) throw new Error("Check the email address.");
    if (o.email) o.email = o.email.toLowerCase();
    if (o.phone && o.phone.replace(/\D/g, "").length < 8) throw new Error("Check the phone number (at least 8 digits).");
    o.status = o.status || "Active"; o.currency = o.currency || "INR";
    return o;
  }
  function saveCust(o, r) {
    return r ? M.update("customers", r.id, o) : M.insert("customers", Object.assign({ created_by: A.me.email }, o));
  }
  function editModal(r, after) {
    M.openModal("<h2>" + (r ? "Edit customer " + esc(r.prefix) : "New customer") + "</h2>" + formHtml("ce-", r) +
      '<div class="err" id="ce-err"></div><div class="foot"><button class="btn" id="ce-cancel">Cancel</button><button class="btn pri" id="ce-ok">' + (r ? "Save" : "Add customer") + "</button></div>", { wide: true });
    wireForm("ce-", r);
    $("ce-cancel").onclick = M.closeModal;
    $("ce-ok").onclick = function () {
      var o; try { o = readCust("ce-", r); } catch (e) { $("ce-err").textContent = M.msg(e); return; }
      var b = this; b.disabled = true;
      saveCust(o, r).then(loadAll).then(function () { M.toast(r ? "Customer saved." : "Customer " + o.prefix + " added."); M.closeModal(); if (after) after(); })
        .catch(function (e) { $("ce-err").textContent = niceErr(e); b.disabled = false; });
    };
  }
  function niceErr(e) {
    var m = M.msg(e);
    if (/customers_prefix_uq/.test(m)) return "That prefix is already used by another customer.";
    if (/customers_company_uq/.test(m)) return "A customer with this company name already exists.";
    if (/customers_prefix_chk/.test(m)) return "The prefix must be 2 to 4 letters (A–Z).";
    return m;
  }

  /* ---------- view ---------- */
  function custView(c) {
    var L = leadsOf(c), P = projectsOf(c), row = function (k, v) { return v ? "<dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd>" : ""; };
    return '<div class="cv-head">' + pfx(c.prefix, true) + '<div><div class="n">' + esc(c.company_name) + "</div><div>" + M.pill(c.status, STATUS_KIND[c.status]) + " " + esc([c.customer_type, c.segment].filter(Boolean).join(" · ")) + "</div></div></div>" +
      '<dl class="view">' + row("Contact", [c.contact_name, c.designation].filter(Boolean).join(", ")) + row("Phone", c.phone) + row("Email", c.email) + row("Other contact", c.alt_contact) + row("Website", c.website) +
      row("Address", c.address) + row("City / state", [c.city, c.state, c.pincode].filter(Boolean).join(", ")) + row("Country", c.country) +
      row("GST number", c.gst_number) + row("PAN", c.pan) + row("Payment terms", c.payment_terms) + row("Quotation currency", c.currency) + row("Source", c.source) + row("Remarks", c.remarks) +
      row("Created", M.fmtDateTime(c.created_at) + " by " + (c.created_by || "")) + (c.updated_at ? row("Last changed", M.fmtDateTime(c.updated_at) + " by " + (c.updated_by || "")) : "") + "</dl>" +
      '<h3 style="margin:14px 0 4px">Inquiries / leads (' + L.length + ")</h3>" + (L.length ? '<div class="wrap"><table><thead><tr><th>Lead</th><th>Date</th><th>Project name</th><th>Engineer</th><th>Stage</th></tr></thead><tbody>' +
        L.map(function (l) { return "<tr><td>" + esc(l.lead_no) + "</td><td>" + esc(M.fmtDate(l.lead_date)) + "</td><td>" + esc(l.project_name || "") + "</td><td>" + esc(l.handled_by || "") + "</td><td>" + esc(l.stage || "") + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="hint">No lead linked yet. In Sales CRM → New Lead choose this customer.</div>') +
      '<h3 style="margin:14px 0 4px">Projects (' + P.length + ")</h3>" + (P.length ? '<div class="wrap"><table><thead><tr><th>Project</th><th>Title</th><th>Engineer</th><th>Status</th><th class="num">Progress</th></tr></thead><tbody>' +
        P.map(function (p) { return "<tr><td><b>" + esc(p.project_code) + "</b></td><td>" + esc(p.title || "") + "</td><td>" + esc(p.engineer || "") + "</td><td>" + esc(p.status || "") + '</td><td class="num">' + (p.progress || 0) + "%</td></tr>"; }).join("") + "</tbody></table></div>" : '<div class="hint">No project yet.</div>');
  }
  function openCust(c, back) {
    M.openModal("<h2>Customer " + esc(c.prefix) + "</h2>" + custView(c) + '<div class="foot">' + (back ? '<button class="btn" id="cv-back">← Back</button>' : "") +
      (canEdit() ? '<button class="btn" id="cv-edit">Edit</button>' : "") + '<button class="btn pri" id="cv-close">Close</button></div>', { wide: true, noFocus: true });
    $("cv-close").onclick = M.closeModal;
    if ($("cv-back")) $("cv-back").onclick = back;
    if ($("cv-edit")) $("cv-edit").onclick = function () { editModal(c, function () { A.show(A.cur, true); }); };
  }
  function custList(title, rows) {
    var draw = function () {
      M.openModal("<h2>" + esc(title) + '</h2><div class="sub">' + rows.length + " customer(s) · click one to open it</div>" +
        '<div class="wrap"><table><thead><tr><th>Prefix</th><th>Company</th><th>Segment</th><th>Type</th><th>City</th><th>Country</th><th class="num">Leads</th><th class="num">Projects</th></tr></thead><tbody>' +
        rows.map(function (c, i) { return '<tr class="clickable" data-i="' + i + '"><td>' + pfx(c.prefix) + "</td><td>" + esc(c.company_name) + "</td><td>" + esc(c.segment || "") + "</td><td>" + esc(c.customer_type || "") + "</td><td>" + esc(c.city || "") + "</td><td>" + esc(c.country || "") + '</td><td class="num">' + leadsOf(c).length + '</td><td class="num">' + projectsOf(c).length + "</td></tr>"; }).join("") +
        '</tbody></table></div><div class="foot"><button class="btn pri" id="cl-close">Close</button></div>', { wide: true, noFocus: true });
      $("cl-close").onclick = M.closeModal;
      document.querySelectorAll("#mh-modalbox tr[data-i]").forEach(function (tr) { tr.onclick = function () { openCust(rows[+tr.dataset.i], draw); }; });
    };
    draw();
  }

  /* ---------- Dashboard ---------- */
  function dash(el) {
    return loadAll().then(function () {
      var cs = C.customers, act = cs.filter(function (c) { return c.status === "Active"; });
      var withLeads = cs.filter(function (c) { return leadsOf(c).length; }), withProj = cs.filter(function (c) { return projectsOf(c).length; });
      el.innerHTML = '<div id="cd-c"></div><div class="grid">' +
        '<div class="card"><h3>Customers by segment</h3><div id="cd-seg"></div></div>' +
        '<div class="card"><h3>Customers by type</h3><div id="cd-type"></div></div>' +
        '<div class="card"><h3>Customers by country</h3><div id="cd-country"></div></div>' +
        '<div class="card"><h3>Customers by status</h3><div id="cd-status"></div></div>' +
        '<div class="card"><h3>Inquiries by segment</h3><div id="cd-lseg"></div></div>' +
        '<div class="card"><h3>Projects by segment</h3><div id="cd-pseg"></div></div></div>' +
        '<div class="card gap"><h3>Customers with the most inquiries and projects</h3><div id="cd-top"></div></div>';
      M.counts("cd-c", [{ label: "Customers", value: cs.length, cls: "g1" }, { label: "Active", value: act.length, cls: "g2" },
        { label: "Prospects", value: cs.filter(function (c) { return c.status === "Prospect"; }).length, cls: "g3" },
        { label: "Segments", value: M.uniq(cs.map(function (c) { return c.segment; }).filter(Boolean)).length, cls: "g5" },
        { label: "Countries", value: M.uniq(cs.map(function (c) { return c.country; }).filter(Boolean)).length, cls: "g6" },
        { label: "With inquiries / projects", value: withLeads.length + " / " + withProj.length, cls: "g4" }]);
      var seg = function (kf, title, extra) {
        return Object.assign({
          tip: function (label) { var l = cs.filter(function (c) { return kf(c) === label; }); return "<table><tr><td>Customers</td><td><b>" + l.length + "</b></td></tr><tr><td>Prefixes</td><td>" + esc(l.slice(0, 8).map(function (c) { return c.prefix; }).join(", ") + (l.length > 8 ? "…" : "")) + "</td></tr></table>"; },
          onClick: function (label) { custList(title + ": " + label, cs.filter(function (c) { return kf(c) === label; })); }
        }, extra || {});
      };
      var k = function (f) { return function (c) { return c[f] || "(not set)"; }; };
      M.pie("cd-seg", M.groupSum(cs, k("segment")), seg(k("segment"), "Segment", { donut: true, centerLabel: "customers" }));
      M.pie("cd-type", M.groupSum(cs, k("customer_type")), seg(k("customer_type"), "Type"));
      M.bars("cd-country", M.groupSum(cs, k("country")), seg(k("country"), "Country"));
      M.pie("cd-status", M.groupSum(cs, k("status")), seg(k("status"), "Status", { colors: { Active: "#16a34a", Prospect: "#3b82f6", Inactive: "#94a3b8" } }));
      var byId = {}; cs.forEach(function (c) { byId[c.id] = c; });
      var segOf = function (x) { var c = byId[x.customer_id]; return c ? c.segment || "(not set)" : null; };
      var L = C.leads.filter(function (l) { return segOf(l); }), P = C.projects.filter(function (p) { return segOf(p); });
      var custSeg = function (rows, title) { return { tip: function (label) { return "<table><tr><td>" + title + "</td><td><b>" + rows.filter(function (x) { return segOf(x) === label; }).length + "</b></td></tr></table>"; },
        onClick: function (label) { custList("Segment " + label, cs.filter(function (c) { return (c.segment || "(not set)") === label && rows.some(function (x) { return x.customer_id === c.id; }); })); } }; };
      if (L.length) M.bars("cd-lseg", M.groupSum(L, segOf), custSeg(L, "Inquiries")); else $("cd-lseg").innerHTML = '<div class="hint">No inquiry linked to a customer yet.</div>';
      if (P.length) M.bars("cd-pseg", M.groupSum(P, segOf), custSeg(P, "Projects")); else $("cd-pseg").innerHTML = '<div class="hint">No project linked to a customer yet.</div>';
      var top = cs.map(function (c) { return { c: c, l: leadsOf(c).length, p: projectsOf(c).length }; }).filter(function (x) { return x.l || x.p; })
        .sort(function (a, b) { return b.p - a.p || b.l - a.l; }).slice(0, 15);
      M.table($("cd-top"), { columns: [{ key: "prefix", label: "Prefix", fmt: function (x) { return pfx(x.c.prefix); }, sort: function (x) { return x.c.prefix; } }, { key: "company", label: "Company", fmt: function (x) { return esc(x.c.company_name); }, sort: function (x) { return x.c.company_name; } },
        { key: "segment", label: "Segment", fmt: function (x) { return esc(x.c.segment || ""); } }, { key: "l", label: "Inquiries", num: true }, { key: "p", label: "Projects", num: true },
        { key: "_act", label: "", fmt: function () { return M.actBtn("open", "Open"); } }], rows: top, empty: "No customer has inquiries or projects yet.",
        on: { open: function (x) { openCust(x.c); } } });
    });
  }

  /* ---------- Customers list ---------- */
  function listTab(el) {
    return loadAll().then(function () {
      var cols = [{ key: "prefix", label: "Prefix", fmt: function (c) { return pfx(c.prefix); }, text: function (c) { return c.prefix; } },
        { key: "company_name", label: "Company" }, { key: "segment", label: "Segment" }, { key: "customer_type", label: "Type" },
        { key: "city", label: "City" }, { key: "country", label: "Country" },
        { key: "status", label: "Status", fmt: function (c) { return M.pill(c.status, STATUS_KIND[c.status]); }, text: function (c) { return c.status; } },
        { key: "leads", label: "Leads", num: true, fmt: function (c) { return String(leadsOf(c).length); }, text: function (c) { return leadsOf(c).length; }, sort: function (c) { return leadsOf(c).length; } },
        { key: "projects", label: "Projects", num: true, fmt: function (c) { return String(projectsOf(c).length); }, text: function (c) { return projectsOf(c).length; }, sort: function (c) { return projectsOf(c).length; } }];
      var exp = [{ key: "prefix", label: "Prefix" }, { key: "company_name", label: "Company" }, { key: "customer_type", label: "Customer type" }, { key: "segment", label: "Segment" }, { key: "status", label: "Status" },
        { key: "contact_name", label: "Contact person" }, { key: "designation", label: "Designation" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "alt_contact", label: "Other contact" }, { key: "website", label: "Website" },
        { key: "address", label: "Address" }, { key: "city", label: "City" }, { key: "state", label: "State" }, { key: "pincode", label: "Pincode" }, { key: "country", label: "Country" },
        { key: "gst_number", label: "GST number" }, { key: "pan", label: "PAN" }, { key: "payment_terms", label: "Payment terms" }, { key: "currency", label: "Currency" }, { key: "source", label: "Source" }, { key: "remarks", label: "Remarks" },
        { key: "leads", label: "Leads", text: function (c) { return leadsOf(c).length; } }, { key: "projects", label: "Projects", text: function (c) { return projectsOf(c).length; } },
        { key: "created_at", label: "Created", text: function (c) { return M.fmtDateTime(c.created_at); } }, { key: "created_by", label: "Created by" }];
      var opt = function (k) { return function (rows) { return M.uniq(rows.map(function (c) { return c[k]; }).filter(Boolean)); }; };
      return M.crud(el, {
        title: "Customers", itemName: "customer", table: "customers", exportName: "Customers", wideView: true,
        load: function () { return loadAll().then(function () { return C.customers; }); },
        fields: allFields, columns: cols, exportCols: exp,
        pdfCols: [cols[0], cols[1], cols[2], cols[3], cols[4], cols[5], { key: "gst_number", label: "GST" }, { key: "phone", label: "Phone" }, cols[6]],
        canAdd: false, canEdit: false, canDelete: A.isPortalAdmin(),
        search: function (c) { return [c.prefix, c.company_name, c.contact_name, c.city, c.state, c.country, c.gst_number, c.email, c.phone, c.segment, c.customer_type, c.remarks].join(" "); },
        filters: [{ key: "segment", label: "Segment", options: opt("segment") }, { key: "customer_type", label: "Type", options: opt("customer_type") },
          { key: "country", label: "Country", options: opt("country") }, { key: "city", label: "City", options: opt("city") }, { key: "status", label: "Status", options: STATUS }],
        viewTitle: function (c) { return "Customer " + c.prefix; }, view: custView,
        extraActions: function () { return canEdit() ? M.actBtn("cedit", "Edit") : ""; },
        on: { cedit: function (c) { editModal(c, function () { A.show(A.cur, true); }); } },
        toolbar: function (tb) {
          if (!canAdd()) return;
          var b = document.createElement("button"); b.className = "btn pri"; b.textContent = "+ New customer";
          b.onclick = function () { editModal(null, function () { A.show(A.cur, true); }); }; tb.appendChild(b);
        },
        remove: function (c) {
          var n = leadsOf(c).length + projectsOf(c).length;
          if (n && !window.confirm(c.prefix + " is linked to " + n + " lead(s) / project(s). They keep the prefix text but lose the link. Delete anyway?")) return Promise.reject(new Error("Not deleted."));
          return M.remove("customers", c.id);
        },
        summary: function (rows) { return '<p class="summary"><b>' + rows.length + "</b> customer(s) · " + rows.filter(function (c) { return c.status === "Active"; }).length + " active</p>"; }
      });
    });
  }

  /* ---------- New Customer tab ---------- */
  function newTab(el) {
    return loadAll().then(function () {
      if (!canAdd()) { el.innerHTML = '<div class="card"><p>You can view customers but not add them.</p></div>'; return; }
      el.innerHTML = '<div class="card"><div id="nc-ok"></div><h3>New customer</h3>' + formHtml("nc-") + '<div class="err" id="nc-err"></div><div class="bar"><button class="btn pri" id="nc-go">Save customer</button><button class="btn" id="nc-clear">Clear</button></div></div>';
      wireForm("nc-");
      $("nc-clear").onclick = function () { A.show("new", true); };
      $("nc-go").onclick = function () {
        var o; try { o = readCust("nc-"); } catch (e) { $("nc-err").textContent = M.msg(e); return; }
        var b = this; b.disabled = true; $("nc-err").textContent = "";
        saveCust(o).then(loadAll).then(function () {
          M.toast("Customer " + o.prefix + " saved.");
          return newTab(el).then(function () {
            $("nc-ok").innerHTML = '<div class="new-ok">✔ ' + pfx(o.prefix) + " <b>" + esc(o.company_name) + "</b> saved. It is now available in Sales CRM → New Lead.</div>";
          });
        }).catch(function (e) { $("nc-err").textContent = niceErr(e); b.disabled = false; });
      };
    });
  }

  window.MHCustomers = { suggestPrefixes: suggestPrefixes };
  A.start({
    module: "customers", title: "Customer Master",
    tabs: [{ key: "dash", label: "Dashboard", render: dash }, { key: "list", label: "Customers", render: listTab }, { key: "new", label: "New Customer", render: newTab }]
  });
})();
