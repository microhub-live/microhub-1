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
  var ADD = "__add__", DEL = "__del__";
  // editable dropdown lists (one table, by kind); old leads keep whatever they had
  var KINDS = { engineer: "Inquiry handling engineer", sales: "Sales person", country: "Country", company: "Company", source: "Lead came from", interest: "Inquiry is for", temperature: "Lead type", stage: "Stage",
    model: "Model number", fixture_type: "Fixture type", cavity: "Cavities", qcode: "Microhub code", tmode: "Mode of transport", wiring: "Wiring" };
  var ADD_LABEL = { engineer: "＋ Add new engineer…", sales: "＋ Add new sales person…", country: "＋ Add new country…", company: "＋ Add new company…",
    source: "＋ Add new source…", interest: "＋ Add new option…", temperature: "＋ Add new lead type…", stage: "＋ Add new stage…",
    model: "＋ Add new model…", fixture_type: "＋ Add new type…", cavity: "＋ Add new option…", qcode: "＋ Add new code…", tmode: "＋ Add new mode…", wiring: "＋ Add new wiring option…" };
  var FALLBACK = { source: SOURCES, interest: ["Product", "System"], temperature: TEMPS, stage: STAGES,
    fixture_type: ["Toggle", "PSM", "Test Bench"], cavity: ["Single cavity", "Dual cavity", "3 cavity", "4 cavity"], tmode: ["By Road", "By Courier", "By Air", "By Sea", "Customer pickup"], wiring: ["Wired", "Open wires", "No wiring"] };
  // active names of a list (falls back to the built-in list until the table is loaded)
  function names(kind) {
    var l = listOf(kind).filter(function (p) { return p.active; }).map(function (p) { return p.name; });
    return l.length ? l : (FALLBACK[kind] || []);
  }
  function loadPeople() {
    return Promise.all([M.all("crm_people", { order: "name" }).catch(function () { return []; }), loadCustomers()]).then(function (r) { people = r[0]; return people; });
  }
  /* ---------- Customer Master link: a lead picks a customer; its prefix travels on ---------- */
  var customers = [], LEGACY = "__legacy__";
  function loadCustomers() { return M.all("customers", { order: "prefix" }).then(function (r) { customers = r; return r; }).catch(function () { customers = []; return customers; }); }
  function custById(id) { return customers.filter(function (c) { return c.id === id; })[0]; }
  function pfxBadge(p) { return p ? '<span class="pfx">' + esc(p) + "</span> " : ""; }
  function wireCustomer(prefix, r) {
    r = r || {};
    var old = $(prefix + "customer_id"); if (!old) return;
    var sel = old.cloneNode(false); old.parentNode.replaceChild(sel, old);
    var badge = document.createElement("div"); badge.className = "cust-pick"; sel.parentNode.appendChild(badge);
    var prev = r.customer_id || (r.id && r.company ? LEGACY : "");
    var fill = function (val) {
      var list = customers.filter(function (c) { return c.status !== "Inactive" || c.id === val; });
      sel.innerHTML = '<option value="">Select customer…</option>' + (r.id && !r.customer_id && r.company ? '<option value="' + LEGACY + '">' + esc(r.company) + " (not in Customer Master)</option>" : "") +
        list.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.prefix + " – " + c.company_name) + "</option>"; }).join("") +
        (canEditPeople() ? '<option value="' + ADD + '">＋ Add new customer…</option>' + (list.length ? '<option value="' + DEL + '">－ Remove a customer from this list…</option>' : "") : "");
      sel.value = val || "";
      show();
    };
    var show = function () {
      var c = custById(sel.value);
      badge.innerHTML = c ? pfxBadge(c.prefix) + '<span class="hint">' + esc([c.segment, c.customer_type, [c.city, c.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ")) + "</span>" :
        sel.value === LEGACY ? '<span class="hint">Old entry – create this customer in Customer Master and pick it here to give it a prefix.</span>' : "";
    };
    // a new pick fills the empty contact fields from the Customer Master
    var fillFrom = function (c) {
      var set = function (k, v) { var e = $(prefix + k); if (e && v && !String(e.value || "").trim()) { e.value = v; e.dispatchEvent(new Event("change")); } };
      set("gst_number", c.gst_number); set("address", [c.address, [c.city, c.state, c.pincode].filter(Boolean).join(", ")].filter(Boolean).join("\n"));
      set("contact_name", c.contact_name); set("phone", c.phone); set("email", c.email); set("city", c.city);
      var cs = $(prefix + "country"); if (cs && c.country && !cs.value) { if (![].some.call(cs.options, function (o) { return o.value === c.country; })) { var o = document.createElement("option"); o.value = o.textContent = c.country; cs.insertBefore(o, cs.options[1] || null); } cs.value = c.country; }
    };
    fill(prev);
    sel.addEventListener("change", function () {
      if (sel.value === DEL) {
        sel.value = prev;
        removeCustomerPicker(sel, function (gone) { if (gone.indexOf(prev) >= 0) prev = ""; fill(prev); });
        return;
      }
      if (sel.value !== ADD) { prev = sel.value; show(); var c = custById(prev); if (c) fillFrom(c); return; }
      sel.value = prev;
      quickAddCustomer().then(function (c) { if (!c) return; prev = c.id; fill(prev); fillFrom(c); }).catch(function (e) { M.toast(M.msg(e), true); });
    });
  }
  async function quickAddCustomer() {
    var name = (window.prompt("New customer – company name:") || "").trim().replace(/\s+/g, " ");
    if (!name) return null;
    var same = customers.filter(function (c) { return c.company_name.toLowerCase() === name.toLowerCase(); })[0];
    if (same) {
      if (same.status === "Inactive") { await M.update("customers", same.id, { status: "Active" }).catch(function () {}); await loadCustomers(); }
      M.toast(name + " already exists as " + same.prefix + " – selected."); return custById(same.id) || same;
    }
    var sug = M.suggestPrefixes(name, customers.map(function (c) { return c.prefix; }));
    var pf = (window.prompt("Prefix (customer code, 2–4 letters) for " + name + ".\nSuggestions: " + sug.join(", "), sug[0] || "") || "").toUpperCase().replace(/[^A-Z]/g, "");
    if (!pf) return null;
    if (!/^[A-Z]{2,4}$/.test(pf)) throw new Error("The prefix must be 2 to 4 letters (A–Z).");
    if (customers.some(function (c) { return c.prefix === pf; })) throw new Error("Prefix " + pf + " is already used.");
    var tc = function (v) { return String(v || "").trim().replace(/\s+/g, " ").replace(/(^|[\s\-\/])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); };
    var city, state;
    if (window.MHPlaces) {
      var cityOf = function (st) { var o = []; customers.forEach(function (c) { if (c.state === st && c.city && o.indexOf(c.city) < 0) o.push(c.city); }); return o; };
      var pl = await MHPlaces.ask({ title: "Location of " + name, extra: cityOf });
      if (!pl) return null;
      state = pl.state; city = pl.city;
    } else {
      city = tc(window.prompt("City of " + name + ":") || "");
      if (!city) throw new Error("City is needed to add the customer.");
      state = tc(window.prompt("State of " + name + " (e.g. Gujarat):") || "");
      if (!state) throw new Error("State is needed to add the customer.");
    }
    await M.insert("customers", { company_name: name, prefix: pf, status: "Prospect", country: "India", city: city, state: state, created_by: A.me.email });
    await loadCustomers();
    M.toast(pf + " – " + name + " added. Fill segment, type and address later in Customer Master.");
    return customers.filter(function (c) { return c.prefix === pf; })[0];
  }
  function removeCustomerPicker(sel, done) {
    var old = document.getElementById("rm-pop"); if (old) old.remove();
    var gone = [], pop = document.createElement("div"); pop.id = "rm-pop"; pop.className = "rm-pop";
    var close = function () { pop.remove(); document.removeEventListener("mousedown", outside, true); done(gone); };
    var outside = function (e) { if (!pop.contains(e.target)) close(); };
    var draw = function () {
      var items = customers.filter(function (c) { return c.status !== "Inactive"; });
      pop.innerHTML = '<div class="rm-h"><b>Remove from customer list</b><button type="button" class="btn sm" data-x="1">Done</button></div>' +
        '<div class="hint" style="margin:2px 0 6px">The customer is set to Inactive in Customer Master (not deleted). Saved leads keep it.</div><div class="rm-list">' +
        items.map(function (c) { return '<div class="rm-row"><span>' + pfxBadge(c.prefix) + esc(c.company_name) + '</span><button type="button" class="btn sm bad" data-id="' + esc(c.id) + '" data-n="' + esc(c.company_name) + '">✕ Remove</button></div>'; }).join("") + "</div>";
    };
    pop.onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.x) { close(); return; }
      if (!window.confirm("Remove “" + b.dataset.n + "” from the customer list (set Inactive)?")) return;
      b.disabled = true;
      M.update("customers", b.dataset.id, { status: "Inactive" }).then(loadCustomers).then(function () { gone.push(b.dataset.id); M.toast(b.dataset.n + " removed from the list."); draw(); })
        .catch(function (err) { b.disabled = false; M.toast(/row-level|permission/i.test(M.msg(err)) ? "Only Customer Master editors can do this – ask the admin." : M.msg(err), true); });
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
  function listOf(kind) {
    return people.filter(function (p) { return (p.kind || "engineer") === kind; })
      .sort(function (a, b) { return (a.sort || 100) - (b.sort || 100) || a.name.localeCompare(b.name); });
  }
  function listOptions(kind, current) {
    var names = listOf(kind).filter(function (p) { return p.active; }).map(function (p) { return p.name; });
    if (!names.length && FALLBACK[kind]) names = FALLBACK[kind].slice();
    if (current && names.indexOf(current) < 0) names.unshift(current);
    var det = {}; if (kind === "qcode") listOf(kind).forEach(function (p) { if (p.detail) det[p.name] = p.detail; });
    return names.map(function (n) { return { value: n, label: det[n] ? n + " – " + det[n] : n }; }).concat(canEditPeople() ? [{ value: ADD, label: ADD_LABEL[kind] }].concat(listOf(kind).some(function (p) { return p.active; }) ? [{ value: DEL, label: "－ Remove a name from this list…" }] : []) : []);
  }
  function peopleOptions(current) { return listOptions("engineer", current); }
  var canEditPeople = function () { return A.canWrite() && (A.hasTab("new") || A.hasTab("leads")); };
  async function addItem(kind, name) {
    name = String(name || "").trim().replace(/\s+/g, " ");
    if (!name) return null;
    var same = listOf(kind).filter(function (p) { return p.name.toLowerCase() === name.toLowerCase(); })[0];
    if (same) { if (!same.active) await M.update("crm_people", same.id, { active: true }); await loadPeople(); return same.name; }
    await M.insert("crm_people", { kind: kind, name: name });
    await loadPeople(); return name;
  }
  // a dropdown that also lets you add a missing entry right there
  function wireList(prefix, field, kind, current, dflt) {
    var old = $(prefix + field); if (!old) return;
    var sel = old.cloneNode(false); old.parentNode.replaceChild(sel, old);
    var fill = function (val) {
      sel.innerHTML = '<option value="">Select…</option>' + listOptions(kind, val).map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + "</option>"; }).join("");
      sel.value = val || "";
    };
    var prev = current != null && current !== "" ? current : (dflt && names(kind).indexOf(dflt) >= 0 ? dflt : "");
    fill(prev);
    sel.addEventListener("change", function () {
      if (sel.value === DEL) {
        sel.value = prev;
        removePicker(sel, kind, function (removed) {
          if (removed.indexOf(prev) >= 0) prev = "";
          fill(prev); sel.dispatchEvent(new Event("change"));
        });
        return;
      }
      if (sel.value !== ADD) { prev = sel.value; return; }
      var n = window.prompt(KINDS[kind] + " - name to add:");
      if (!n || !n.trim()) { sel.value = prev; return; }
      addItem(kind, n).then(function (name) { prev = name; fill(name); M.toast(name + " added to the list."); sel.dispatchEvent(new Event("change")); })
        .catch(function (e) { sel.value = prev; M.toast(M.msg(e), true); });
    });
  }
  // small panel under the dropdown: remove (hide) wrong names right there; saved leads keep their value
  function removePicker(sel, kind, done) {
    var old = document.getElementById("rm-pop"); if (old) old.remove();
    var removed = [];
    var pop = document.createElement("div"); pop.id = "rm-pop"; pop.className = "rm-pop";
    var close = function () { pop.remove(); document.removeEventListener("mousedown", outside, true); done(removed); };
    var outside = function (e) { if (!pop.contains(e.target)) close(); };
    var draw = function () {
      var items = listOf(kind).filter(function (p) { return p.active; });
      pop.innerHTML = '<div class="rm-h"><b>Remove from ' + esc(KINDS[kind].toLowerCase()) + ' list</b><button type="button" class="btn sm" data-x="1">Done</button></div>' +
        '<div class="hint" style="margin:2px 0 6px">Leads already saved keep the name. You can bring it back with “＋ Add” or “✎ Edit dropdown lists”.</div><div class="rm-list">' +
        (items.length ? items.map(function (p) { return '<div class="rm-row"><span>' + esc(p.name) + '</span><button type="button" class="btn sm bad" data-id="' + esc(p.id) + '" data-n="' + esc(p.name) + '">✕ Remove</button></div>'; }).join("") : '<div class="hint">No names left.</div>') + "</div>";
    };
    pop.onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.x) { close(); return; }
      if (!window.confirm("Remove “" + b.dataset.n + "” from the list?")) return;
      b.disabled = true;
      M.update("crm_people", b.dataset.id, { active: false }).then(loadPeople).then(function () { removed.push(b.dataset.n); M.toast(b.dataset.n + " removed from the list."); draw(); })
        .catch(function (err) { b.disabled = false; M.toast(M.msg(err), true); });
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
  function wireLists(prefix, r) {
    r = r || {};
    wireList(prefix, "source", "source", r.source, null);
    wireList(prefix, "interest", "interest", r.interest, r.id ? null : "Product");
    wireList(prefix, "temperature", "temperature", r.temperature, r.id ? null : "Medium");
    wireList(prefix, "stage", "stage", r.stage, r.id ? null : "New");
    wireCustomer(prefix, r);
    wireList(prefix, "country", "country", r.country, r.id ? null : "India");
    wireList(prefix, "sales_person", "sales", r.sales_person, r.id ? null : A.me.name);
    wireList(prefix, "handled_by", "engineer", r.handled_by, r.id ? null : A.me.name);
  }
  function wirePeople(prefix, current) { wireList(prefix, "handled_by", "engineer", current, A.me.name); }
  // manage the lists: add, rename, hide / show
  function peopleModal(after, kind) {
    kind = kind || "engineer";
    var draw = function () {
      var col = { sales: "sales_person", engineer: "handled_by" }[kind] || kind;
      var items = listOf(kind);
      M.openModal('<h2>Edit dropdown lists</h2><div class="sub">Renaming or hiding a name does not change leads that are already saved.</div>' +
        '<div class="bar" style="margin:10px 0">' + Object.keys(KINDS).filter(function (k) { return k !== "company"; }).map(function (k) { return '<button class="btn sm' + (k === kind ? " pri" : "") + '" data-k="' + k + '">' + esc(KINDS[k]) + "</button>"; }).join("") + '<a class="btn sm" href="/customers/#list" title="Customers are kept in Customer Master">Customers →</a></div>' +
        '<div class="bar" style="margin:10px 0"><input type="text" id="pp-new" placeholder="New ' + esc(KINDS[kind].toLowerCase()) + '" style="flex:1"><button class="btn pri" id="pp-add">+ Add</button></div>' +
        '<div class="wrap" style="max-height:50vh;overflow:auto"><table><thead><tr><th>Name</th><th>Leads</th><th>Show in dropdown</th><th></th></tr></thead><tbody>' +
        items.map(function (p, i) {
          var n = leads.filter(function (l) { return l[col] === p.name; }).length;
          return '<tr><td><input type="text" data-n="' + i + '" value="' + esc(p.name) + '" style="width:100%"></td><td>' + n + '</td><td><label class="chk"><input type="checkbox" data-a="' + i + '"' + (p.active ? " checked" : "") +
            '> shown</label></td><td><button class="btn sm" data-s="' + i + '">Save</button></td></tr>';
        }).join("") + (items.length ? "" : '<tr><td colspan="4" class="hint">No names yet.</td></tr>') + '</tbody></table></div>' +
        '<div class="err" id="pp-err"></div><div class="foot"><button class="btn pri" id="pp-close">Done</button></div>', { wide: true });
      $("pp-close").onclick = function () { M.closeModal(); if (after) after(); };
      document.querySelectorAll("button[data-k]").forEach(function (b) { b.onclick = function () { kind = b.dataset.k; draw(); }; });
      $("pp-add").onclick = function () {
        addItem(kind, $("pp-new").value).then(function (n) { if (n) { M.toast(n + " added."); draw(); } }).catch(function (e) { $("pp-err").textContent = M.msg(e); });
      };
      $("pp-new").onkeydown = function (e) { if (e.key === "Enter") $("pp-add").click(); };
      document.querySelectorAll("button[data-s]").forEach(function (b) {
        b.onclick = function () {
          var i = +b.dataset.s, p = items[i];
          var name = document.querySelector('input[data-n="' + i + '"]').value.trim(), act = document.querySelector('input[data-a="' + i + '"]').checked;
          if (!name) { $("pp-err").textContent = "The name cannot be empty."; return; }
          M.update("crm_people", p.id, { name: name, active: act }).then(loadPeople).then(function () { M.toast("Saved."); draw(); })
            .catch(function (e) { $("pp-err").textContent = /duplicate|unique/i.test(M.msg(e)) ? "That name is already in the list." : M.msg(e); });
        };
      });
    };
    loadPeople().then(draw);
  }
  // chance to win: from the stage, adjusted by hot / medium / cold
  var STAGE_P = { New: 10, Contacted: 20, "Quotation Sent": 35, Negotiation: 60, "On Hold": 10, Won: 100, Lost: 0 };
  var TEMP_F = { Hot: 1.5, Medium: 1, Cold: 0.5 };
  function winChance(l) {
    if (l.stage === "Won") return 100; if (l.stage === "Lost") return 0;
    return Math.min(95, Math.round((STAGE_P[l.stage] != null ? STAGE_P[l.stage] : 10) * (TEMP_F[l.temperature] || 1)));
  }
  function expected(l) { return M.num(l.approx_value) * winChance(l) / 100; }
  function loadProducts() { return M.all("crm_products", { order: "name" }).then(function (r) { products = r; return r; }); }
  function allLeads() { return leads; }
  function loadLeads() {
    return Promise.all([M.all("crm_leads", { order: "lead_date", asc: false }), loadQStat()]).then(function (r) { leads = r[0]; return leads; });
  }
  /* quotation status per lead: sent (green) / not sent (orange) */
  /* orange = quotation pending, yellow = quotation sent, green = PO received (quotation won) */
  var qstat = {}, qcount = { all: 0, sent: 0, po: 0 };
  function loadQStat() {
    return M.all("crm_quotations", { select: "lead_id,status,quote_no,total,currency,sent_at,quote_date,created_at" }).then(function (qs) {
      qstat = {}; qcount = { all: qs.length, sent: 0, po: 0 };
      qs.forEach(function (q) {
        var s = qstat[q.lead_id] || (qstat[q.lead_id] = { n: 0, sent: 0, po: 0, list: [] });
        s.n++; if (q.status !== "Draft") { s.sent++; qcount.sent++; s.list.push(q); }
        if (q.status === "Won") { s.po++; qcount.po++; }
      });
      // sent quotations of a lead, oldest first: the last one is the value shown, the first one tells when the lead was first quoted
      Object.keys(qstat).forEach(function (k) { qstat[k].list.sort(function (a, b) { return String(qDate(a)).localeCompare(String(qDate(b))); }); });
    }).catch(function () { qstat = {}; qcount = { all: 0, sent: 0, po: 0 }; });
  }
  function qDate(q) { return q.sent_at ? String(q.sent_at).slice(0, 10) : q.quote_date || String(q.created_at || "").slice(0, 10); }
  function qMoney(q) { return (q.currency && q.currency !== "INR" ? q.currency + " " + M.num(q.total).toLocaleString("en-IN") : M.money(q.total)); }
  function lastQuote(l) { var s = qstat[l.id]; return s && s.list.length ? s.list[s.list.length - 1] : null; }
  function daysSince(d) { if (!d) return null; return Math.max(0, Math.round((Date.parse(M.today()) - Date.parse(String(d).slice(0, 10))) / 86400000)); }
  function isOpen(l) { return l.stage !== "Won" && l.stage !== "Lost"; }
  // red blinking dot: hot lead that is still open
  function hotDot(l) { return l.temperature === "Hot" && isOpen(l) ? '<span class="hotdot" title="Hot lead – needs action"></span>' : ""; }
  // age: days since the inquiry; quoted in how many days, or still waiting (red after 7 days)
  var AGE_WARN = 7;
  function ageInfo(l) {
    var d = daysSince(l.lead_date), s = qstat[l.id], first = s && s.list.length ? s.list[0] : null;
    if (d == null) return { d: null, html: '<span class="hint">–</span>', text: "" };
    var dTxt = d === 0 ? "today" : d + (d === 1 ? " day" : " days");
    if (poGot(l)) return { d: d, html: "<b>" + dTxt + '</b><div class="hint">✔ PO received</div>', text: dTxt + " · PO received" };
    if (first) { var q = Math.max(0, Math.round((Date.parse(qDate(first)) - Date.parse(l.lead_date)) / 86400000)); return { d: d, html: "<b>" + dTxt + '</b><div class="hint">✔ quoted in ' + q + (q === 1 ? " day" : " days") + "</div>", text: dTxt + " · quoted in " + q + " d" }; }
    if (!isOpen(l)) return { d: d, html: "<b>" + dTxt + '</b><div class="hint">' + esc(l.stage) + "</div>", text: dTxt + " · " + l.stage };
    var late = d > AGE_WARN;
    return { d: d, html: '<b class="' + (late ? "agebad" : "agewarn") + '">' + dTxt + '</b><div class="' + (late ? "agebad" : "hint") + '">⏳ no quotation yet</div>', text: dTxt + " · no quotation yet" };
  }
  // value of the last quotation sent; a dot with the count when there are more – hover lists all
  function quoteValHtml(l) {
    var s = qstat[l.id]; if (!s || !s.list.length) return '<span class="hint">–</span>';
    var last = s.list[s.list.length - 1], usd = last.currency && last.currency !== "INR";
    var amt = usd ? (last.currency === "USD" ? "$" : "") + M.num(last.total).toLocaleString("en-US", { maximumFractionDigits: 2 }) : M.money(last.total);
    return '<div class="qv"><b>' + esc(amt) + "</b>" + (usd ? '<span class="cur">' + esc(last.currency) + "</span>" : "") +
      (s.list.length > 1 ? '<span class="qn" data-ql="' + esc(l.id) + '" tabindex="0">' + s.list.length + " quotes</span>" : "") + "</div>";
  }
  // small card with every quotation of the lead: no., date, value (hover the "N quotes" mark, or tap it on a phone)
  function quoteListTip(id) {
    var s = qstat[id]; if (!s) return "";
    return "<b>" + s.list.length + ' quotations sent</b><table class="qt"><tr><th>Quotation</th><th>Date</th><th class="num">Value</th></tr>' + s.list.slice().reverse().map(function (q, i) {
      return "<tr" + (i === 0 ? ' class="last"' : "") + "><td>" + esc(q.quote_no || "-") + (q.status === "Won" ? ' <span class="pill ok">PO</span>' : q.status === "Lost" ? ' <span class="pill bad">lost</span>' : "") + "</td><td>" + esc(M.fmtDate(qDate(q))) + '</td><td class="num">' + esc(qMoney(q)) + "</td></tr>";
    }).join("") + '</table><div class="hint">Top line = last quotation (the value shown in the list)</div>';
  }
  (function () {
    var tip = null, show = function (el) {
      if (!tip) { tip = document.createElement("div"); tip.className = "qtip hide"; document.body.appendChild(tip); }
      tip.innerHTML = quoteListTip(el.dataset.ql); tip.classList.remove("hide");
      var r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + "px";
      tip.style.top = (r.bottom + h + 8 > window.innerHeight ? r.top - h - 6 : r.bottom + 6) + window.scrollY + "px";
    }, hide = function () { if (tip) tip.classList.add("hide"); };
    document.addEventListener("mouseover", function (e) { var el = e.target.closest && e.target.closest("[data-ql]"); if (el) show(el); });
    document.addEventListener("mouseout", function (e) { if (e.target.closest && e.target.closest("[data-ql]")) hide(); });
    document.addEventListener("click", function (e) { var el = e.target.closest && e.target.closest("[data-ql]"); if (el) { e.stopPropagation(); show(el); } else hide(); }, true);
    document.addEventListener("focusin", function (e) { var el = e.target.closest && e.target.closest("[data-ql]"); if (el) show(el); });
    document.addEventListener("focusout", function (e) { if (e.target.closest && e.target.closest("[data-ql]")) hide(); });
  })();
  function quoteSent(l) { var s = qstat[l.id]; return !!(s && s.sent); }
  /* quotation currency: INR (₹) or USD ($) */
  function curSym(c) { return c === "USD" ? "$" : "₹"; }
  function curMoney(c, n) { return c === "USD" ? "$" + M.num(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : M.money(n); }
  function curText(c, n) { return c === "USD" ? "USD " + M.num(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "Rs. " + M.num(n).toLocaleString("en-IN", { maximumFractionDigits: 2 }); }
  // rupee totals (pipeline, won value) are for the portal admin only
  function seeMoney() { return A.seeValues(); }
  // whole-team totals (all leads, all values) only for admins / users with "Values" ticked in Administration;
  // everybody else sees the numbers of the leads under their own name
  function seeAll() { return seeMoney(); }
  function nm1(s) { return String(s || "").trim().toLowerCase().split(/\s+/)[0]; }
  function isMine(l) { var me = nm1(A.me.name); return l.created_by === A.me.email || (!!me && (nm1(l.sales_person) === me || nm1(l.handled_by) === me)); }
  function scope(rows) { return seeAll() ? rows : rows.filter(isMine); }
  function quotedTotals(rows) {
    var o = {}; rows.forEach(function (l) { var q = lastQuote(l); if (!q) return; var c = q.currency || "INR"; o[c] = (o[c] || 0) + M.num(q.total); });
    var parts = Object.keys(o).sort().map(function (c) { return c === "INR" ? M.money(o[c]) : c + " " + M.num(o[c]).toLocaleString("en-US", { maximumFractionDigits: 2 }); });
    return parts.length ? parts.join(" + ") : M.money(0);
  }
  function scopeNote() { return seeAll() ? "" : '<p class="hint scope-note">👤 Showing only the leads under your name (' + esc(A.me.name || A.me.email) + "): as sales person, engineer, or added by you.</p>"; }
  function poGot(l) { var s = qstat[l.id]; return !!(s && s.po); }
  function qLabel(l) { return poGot(l) ? "PO received" : quoteSent(l) ? "Quotation sent" : "Quotation pending"; }
  function qPill(l) {
    var s = qstat[l.id];
    if (s && s.po) return '<span class="pill qs-po">PO received</span>';
    if (s && s.sent) return '<span class="pill qs-sent">Sent' + (s.sent > 1 ? " (" + s.sent + ")" : "") + "</span>";
    return '<span class="pill qs-pend">' + (s && s.n ? "Draft only" : "Not sent") + "</span>";
  }
  function productName(l) { return l.product_name || ""; }
  function inBand(v, band) { var p = band.split("-"); v = M.num(v); return v >= +p[0] && (p[1] === "" || v < +p[1]); }
  var canLeads = function () { return A.canWrite() && A.hasTab("leads"); };

  function leadFields() {
    return [
      { key: "lead_date", label: "Date", type: "date", "default": M.today(), required: true },
      { key: "customer_id", label: "Customer (from Customer Master)", type: "select", blank: "Select customer…", options: [], required: true },
      { key: "project_name", label: "Project name", required: true, placeholder: "e.g. Inverter control board ICT" },
      { key: "gst_number", label: "Customer GST number", placeholder: "optional, e.g. 24ABCDE1234F1Z5" },
      { key: "address", label: "Customer address", type: "textarea", full: true, placeholder: "optional – printed on the quotation" },
      { key: "contact_name", label: "Contact person" },
      { key: "phone", label: "Contact number", type: "tel" },
      { key: "email", label: "Email", type: "email" },
      { key: "country", label: "Country", type: "select", blank: "Select…", options: function () { return listOptions("country", ""); }, required: true },
      { key: "city", label: "City", placeholder: "comes from the customer – or pick from the list" },
      { key: "sales_person", label: "Sales person (inquiry came through)", type: "select", blank: "Select…", options: function () { return listOptions("sales", ""); }, required: true },
      { key: "source", label: "Lead came from", type: "select", options: function () { return listOptions("source", ""); }, blank: "Select…", required: true },
      { key: "handled_by", label: "Inquiry handling engineer", type: "select", blank: "Select…", options: function () { return peopleOptions(""); }, required: true },
      { key: "interest", label: "Inquiry is for", type: "select", blank: "Select…", options: function () { return listOptions("interest", ""); }, required: true },
      seeMoney() ? { key: "approx_value", label: "Approx. cost (₹)", type: "number", min: 0 } : null,
      { key: "temperature", label: "Lead type", type: "select", blank: "Select…", options: function () { return listOptions("temperature", ""); }, required: true },
      { key: "stage", label: "Stage", type: "select", blank: "Select…", options: function () { return listOptions("stage", ""); }, required: true },
      { key: "requirement", label: "Requirement / details", type: "textarea", full: true }
    ];
  }
  function prepLead(o) {
    if (o.customer_id === LEGACY) delete o.customer_id;
    else if (!o.customer_id || o.customer_id === ADD || o.customer_id === DEL) throw new Error("Choose the customer (or add it with “＋ Add new customer…”).");
    ["country", "sales_person", "handled_by", "source", "interest", "temperature", "stage"].forEach(function (k) { if (!o[k] || o[k] === ADD) throw new Error("Choose: " + (KINDS[{ sales_person: "sales", handled_by: "engineer" }[k] || k]) + "."); });
    if (o.product_id === ADD) o.product_id = "";
    o.project_name = String(o.project_name || "").trim();
    if ("gst_number" in o) { o.gst_number = String(o.gst_number || "").replace(/\s+/g, "").toUpperCase() || null;
      if (o.gst_number && !/^[0-9A-Z]{15}$/.test(o.gst_number)) throw new Error("GST number should be 15 letters / digits (e.g. 24ABCDE1234F1Z5), or leave it empty."); }
    if (!o.project_name) throw new Error("Enter the project name (one company can have several projects).");
    if (o.phone && String(o.phone).replace(/\D/g, "").length < 8) throw new Error("Check the contact number (at least 8 digits), or leave it empty.");
    if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(o.email).trim())) throw new Error("Check the email, or leave it empty.");
    o.email = String(o.email).trim().toLowerCase();
    if ("product_id" in o) o.product_id = o.product_id || null;
    return o;
  }
  // product dropdown with "add new product"
  function wireProductSelect(prefix, current) {
    var old = $(prefix + "product_id"); if (!old) return;
    var sel = old.cloneNode(false); old.parentNode.replaceChild(sel, old);
    var fill = function (val) {
      var opts = products.filter(function (p) { return p.active || p.id === val; }).map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name + " (" + p.category + ")") + "</option>"; }).join("");
      sel.innerHTML = '<option value="">— not in list —</option>' + opts + (canEditPeople() ? '<option value="' + ADD + '">＋ Add new product…</option>' : "");
      sel.value = val || "";
    };
    var prev = current || "";
    fill(prev);
    sel.addEventListener("change", function () {
      if (sel.value !== ADD) { prev = sel.value; return; }
      var n = window.prompt("New product / system name:");
      if (!n || !n.trim()) { sel.value = prev; return; }
      var pr = window.prompt("Approx. price in ₹ (optional):", "") || "";
      var it = $(prefix + "interest"), cat = it && (it.value === "System" || it.value === "Product") ? it.value : "Other";
      M.insert("crm_products", { name: n.trim(), category: cat, price: M.num(pr) || 0, active: true })
        .then(loadProducts).then(function () {
          var p = products.filter(function (x) { return x.name.toLowerCase() === n.trim().toLowerCase(); })[0];
          prev = p ? p.id : ""; fill(prev); M.toast(n.trim() + " added to products."); sel.dispatchEvent(new Event("change"));
        }).catch(function (e) { sel.value = prev; M.toast(/duplicate|unique/i.test(M.msg(e)) ? "That product already exists in the list." : M.msg(e), true); });
    });
  }
  // choosing a product fills in price and product / system
  function wireProductPick(prefix) {
    var sel = $(prefix + "product_id"); if (!sel) return;
    sel.addEventListener("change", function () {
      var p = products.filter(function (x) { return x.id === sel.value; })[0];
      if (!p) return;
      if (p.category !== "System" && p.category !== "Product") { var pn0 = $(prefix + "product_name"); if (pn0) pn0.value = ""; var v0 = $(prefix + "approx_value"); if (v0 && (!v0.value || +v0.value === 0)) v0.value = p.price || ""; return; }
      var v = $(prefix + "approx_value"); if (v && (!v.value || +v.value === 0)) v.value = p.price || "";
      var it = $(prefix + "interest"); if (it) it.value = p.category === "System" ? "System" : "Product";
      var pn = $(prefix + "product_name"); if (pn) pn.value = "";
    });
  }

  /* ---------- lead view + updates ---------- */
  /* ---------- requirement photos (drawings, PCB photos, samples) ---------- */
  var PH_BUCKET = "crm-lead-images";
  function compressImg(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1800, sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) res(b); else rej(new Error("Could not read the image.")); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error(file.name + " is not an image the browser can read. Use JPG or PNG.")); };
      img.src = url;
    });
  }
  function newId() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2); }
  async function uploadPhotos(files) {
    var out = [];
    for (var i = 0; i < files.length; i++) {
      var b = await compressImg(files[i]), path = M.today().slice(0, 7) + "/" + newId() + ".jpg";
      var r = await M.sb.storage.from(PH_BUCKET).upload(path, b, { contentType: "image/jpeg", upsert: false });
      if (r.error) throw r.error;
      out.push(path);
    }
    return out;
  }
  async function signedPhotos(paths) {
    if (!paths || !paths.length) return {};
    var r = await M.sb.storage.from(PH_BUCKET).createSignedUrls(paths, 3600);
    if (r.error) throw r.error;
    var o = {}; (r.data || []).forEach(function (x) { if (x.signedUrl) o[x.path] = x.signedUrl; }); return o;
  }
  function lightbox(src) {
    var d = document.createElement("div"); d.className = "lightbox"; d.innerHTML = '<img src="' + esc(src) + '" alt="">'; d.onclick = function () { d.remove(); };
    document.body.appendChild(d);
  }
  // picker placed under "Requirement / details"; returns { keep, files, save() -> all paths }
  function photoPicker(prefix, existing) {
    var st = { keep: (existing || []).slice(), files: [], urls: {} };
    var req = $(prefix + "requirement"), host = req ? req.parentNode : null; if (!host) return st;
    host.insertAdjacentHTML("afterend", '<div class="full lead-ph"><label>Photos / drawings of the requirement <span class="hint">(optional – PCB photo, drawing, sample, sketch)</span></label>' +
      '<div class="dropzone" id="' + prefix + 'ph-drop">📷 Click to take / choose photos, or drop them here<input type="file" id="' + prefix + 'ph-file" accept="image/*" multiple class="hide"></div><div class="photos" id="' + prefix + 'ph-list"></div></div>');
    var draw = function () {
      var el = $(prefix + "ph-list"); if (!el) return;
      el.innerHTML = st.keep.map(function (p, i) { return '<div class="ph-item">' + (st.urls[p] ? '<img src="' + esc(st.urls[p]) + '" data-full="' + esc(st.urls[p]) + '">' : '<div class="hint" style="padding:8px">saved photo</div>') + '<button type="button" data-k="' + i + '" title="Remove">×</button></div>'; }).join("") +
        st.files.map(function (f, i) { return '<div class="ph-item"><img src="' + esc(f.url) + '" data-full="' + esc(f.url) + '"><button type="button" data-n="' + i + '" title="Remove">×</button></div>'; }).join("");
    };
    var add = function (list) {
      [].forEach.call(list || [], function (f) { if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name)) st.files.push({ file: f, url: URL.createObjectURL(f) }); else M.toast(f.name + " is not an image.", true); });
      draw();
    };
    var drop = $(prefix + "ph-drop"), inp = $(prefix + "ph-file");
    drop.onclick = function (e) { if (e.target !== inp) inp.click(); };
    inp.onchange = function () { add(inp.files); inp.value = ""; };
    drop.ondragover = function (e) { e.preventDefault(); drop.classList.add("drag"); };
    drop.ondragleave = function () { drop.classList.remove("drag"); };
    drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove("drag"); add(e.dataTransfer.files); };
    $(prefix + "ph-list").onclick = function (e) {
      var b = e.target.closest("button");
      if (b && b.dataset.k != null) { st.keep.splice(+b.dataset.k, 1); draw(); return; }
      if (b && b.dataset.n != null) { st.files.splice(+b.dataset.n, 1); draw(); return; }
      var im = e.target.closest("img[data-full]"); if (im) lightbox(im.dataset.full);
    };
    signedPhotos(st.keep).then(function (u) { st.urls = u; draw(); }).catch(function () {});
    draw();
    st.save = function () { return uploadPhotos(st.files.map(function (f) { return f.file; })).then(function (up) { return st.keep.concat(up); }); };
    return st;
  }
  function fillLeadPhotos(l) {
    var el = $("crm-ph"); if (!el) return;
    var ps = l.photos || [];
    if (!ps.length) { el.innerHTML = '<span class="hint">No photo added.</span>'; return; }
    signedPhotos(ps).then(function (u) {
      el.innerHTML = '<div class="photos">' + ps.filter(function (p) { return u[p]; }).map(function (p) { return '<div class="ph-item big"><img src="' + esc(u[p]) + '" data-full="' + esc(u[p]) + '" alt="requirement photo"></div>'; }).join("") + "</div>";
      el.onclick = function (e) { var im = e.target.closest("img[data-full]"); if (im) lightbox(im.dataset.full); };
    }).catch(function (e) { el.innerHTML = '<span class="hint">Could not load photos: ' + esc(M.msg(e)) + "</span>"; });
  }
  function leadView(l) {
    return '<div class="sub">' + esc(l.lead_no) + " &middot; " + M.fmtDate(l.lead_date) + "</div>" +
      '<dl class="view">' +
      [["Customer", (l.customer_prefix ? l.customer_prefix + " – " : "") + (l.company || "")], ["Project name", l.project_name], ["GST number", l.gst_number], ["Address", l.address], ["Contact", l.contact_name], ["Contact number", l.phone], ["Email", l.email], ["Country", l.country], ["City", l.city],
       ["Lead came from", l.source], ["Lead entered by", (l.entered_by || "") + (l.created_at ? " on " + M.fmtDateTime(l.created_at) : "")], ["Sales person", l.sales_person], ["Inquiry handling engineer", l.handled_by], ["Chance to win (estimate)", l.stage === "Won" || l.stage === "Lost" ? l.stage : winChance(l) + "%"], ["Inquiry for", l.interest], ["Product / system", productName(l)],
       ["Approx. cost", seeMoney() ? M.money(l.approx_value) : ""], ["Lead type", l.temperature], ["Stage", l.stage],
       ["Next follow-up", M.fmtDate(l.next_followup)], ["Requirement", l.requirement], ["Created", M.fmtDateTime(l.created_at) + " by " + l.created_by]]
        .filter(function (x) { return x[0] !== "Approx. cost" || seeMoney(); }).map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") + "</dl>" +
      '<h3 style="margin:16px 0 4px">Requirement photos / drawings' + ((l.photos || []).length ? " (" + l.photos.length + ")" : "") + '</h3><div id="crm-ph"><div class="hint">Loading…</div></div>' +
      '<h3 style="margin:16px 0 4px">Quotations</h3><div id="crm-quotes"><div class="hint">Loading…</div></div>' +
      '<h3 style="margin:16px 0 4px">Conversation updates</h3>' +
      (canLeads() ? '<button class="btn sm pri" id="crm-addupd">+ Add update</button>' : "") +
      '<div class="timeline" id="crm-tl"><div class="hint">Loading…</div></div>';
  }
  /* ---------- quotations ---------- */
  var Q_STATUS_KIND = { Draft: "", Sent: "info", Won: "ok", Lost: "bad" };
  function loadQuotes(leadId) { return M.sb.from("crm_quotations").select("*").eq("lead_id", leadId).order("created_at", { ascending: false }).then(function (r) { if (r.error) throw r.error; return r.data || []; }); }
  function quoteSummaryHtml(qs) {
    if (!qs.length) return '<div class="hint">No quotation yet.</div>';
    return '<div class="wrap"><table><thead><tr><th>No.</th><th>Date</th><th>Model / type</th><th class="num">Total</th><th>Status</th><th>Project</th></tr></thead><tbody>' + qs.map(function (q) {
      return "<tr><td>" + esc(q.quote_no) + "</td><td>" + esc(M.fmtDate(q.created_at)) + "</td><td>" + esc([q.model, q.fixture_type].filter(Boolean).join(" · ")) + '</td><td class="num">' + curMoney(q.currency, q.total) + "</td><td>" + M.pill(q.status, Q_STATUS_KIND[q.status]) +
        "</td><td>" + (q.project_code ? "<b>" + esc(q.project_code) + "</b> (PO " + esc(q.po_number) + ")" : "") + "</td></tr>";
    }).join("") + "</tbody></table></div>";
  }
  // list of quotations for one lead, with New / Open / PDF / PO received / Lost
  function quoteList(l) {
    Promise.all([loadPeople(), loadQuotes(l.id)]).then(function (r) { var qs = r[1];
      if (!qs.length && canLeads()) { chooseMode(l); return; }
      M.openModal("<h2>Quotations · " + esc(l.company) + '</h2><div class="sub">' + esc(l.lead_no) + " · " + esc(l.contact_name || "") + " · engineer " + esc(l.handled_by || "-") + '</div><div id="ql-t"></div>' +
        '<div class="foot">' + (canLeads() ? '<button class="btn pri" id="ql-new">+ New quotation</button>' : "") + '<button class="btn" id="ql-close">Close</button></div>', { wide: true, noFocus: true });
      $("ql-close").onclick = function () { M.closeModal(); if (A.cur === "leads") ctxReload(); };
      if ($("ql-new")) $("ql-new").onclick = function () { chooseMode(l, null, true); };
      M.table($("ql-t"), {
        columns: [{ key: "quote_no", label: "No.", fmt: function (q) { return "<b>" + esc(q.quote_no) + "</b>" + (q.copied_from ? '<div class="hint">copy of ' + esc(q.copied_from) + "</div>" : ""); } },
          { key: "created_at", label: "Date", fmt: function (q) { return esc(M.fmtDate(q.quote_date || q.created_at)); } },
          { key: "model", label: "Model" }, { key: "fixture_type", label: "Type" },
          { key: "line_mode", label: "Lines", fmt: function (q) { return q.line_mode === "single" ? "Single-line" : "Multi-line"; } },
          { key: "total", label: "Total", num: true, fmt: function (q) { return curMoney(q.currency, q.total) + (M.num(q.discount_amount) > 0 ? '<div class="hint">discount ' + (q.discount_type === "pct" ? esc(M.num(q.discount_value)) + "% · " : "") + esc(curMoney(q.currency, q.discount_amount)) + (q.discount_show === false ? " (hidden)" : "") + "</div>" : ""); } },
          { key: "status", label: "Status", fmt: function (q) { return M.pill(q.status, Q_STATUS_KIND[q.status]); } },
          { key: "project_code", label: "Project", fmt: function (q) { return q.project_code ? "<b>" + esc(q.project_code) + "</b><div class=\"hint\">PO " + esc(q.po_number) + "</div>" : ""; } }],
        rows: qs, empty: "No quotations.",
        actions: function (q) {
          var w = canLeads() && q.status !== "Won" && q.status !== "Lost";
          return M.actBtn("view", "👁 View", "pri") + (w ? M.actBtn("open", "Edit") : "") + M.actBtn("pdf", "⬇ PDF") + (canLeads() ? M.actBtn("copy", "⧉ Copy as new") : "") + (w ? M.actBtn("po", "✔ PO received", "pri") + M.actBtn("lost", "Lost") : "");
        },
        on: {
          open: function (q) { quoteForm(l, q); }, pdf: function (q) { quotePdf(l, q); }, view: function (q) { quotePdf(l, q, true); },
          po: function (q) { poModal(l, q); }, copy: function (q) { copyQuote(l, q); },
          lost: function (q) { if (!confirm("Mark " + q.quote_no + " as lost?")) return; M.update("crm_quotations", q.id, { status: "Lost" }).then(function () { quoteList(l); }).catch(function (e) { M.toast(M.msg(e), true); }); }
        }
      });
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  function poModal(l, q) {
    // project owner: any portal user (not only the inquiry engineer); the project shows in that person's Project Management
    M.rpc("crm_project_owners", {}).catch(function () { return []; }).then(function (rows) {
      var names = (rows || []).map(function (r) { return typeof r === "string" ? r : r.name; }).filter(Boolean);
      if (l.handled_by && names.indexOf(l.handled_by) < 0) names.unshift(l.handled_by);
      var def = l.handled_by && names.indexOf(l.handled_by) >= 0 ? l.handled_by : "";
      M.openModal("<h2>PO received · " + esc(q.quote_no) + '</h2><div class="sub">' + esc(l.company) + (seeMoney() ? " · " + M.money(q.total) : "") + " · inquiry handled by " + esc(l.handled_by || "-") + "</div>" +
        '<p class="hint">Saving gives this order the next project code and creates the project in Project Management for the <b>project owner</b> you choose. The lead becomes Won.</p>' +
        M.formHtml([{ key: "po", label: "PO number / order ID", required: true }, { key: "po_date", label: "PO date", type: "date", "default": M.today() }, { key: "target", label: "Delivery target date", type: "date" }], {}, "po-") +
        '<div class="ownerbox"><label for="po-owner">Project owner <span class="req">*</span></label><select id="po-owner"><option value="">Select the person…</option>' +
          names.map(function (n) { return '<option value="' + esc(n) + '"' + (n === def ? " selected" : "") + ">" + esc(n) + (n === l.handled_by ? " (handled the inquiry)" : "") + "</option>"; }).join("") +
          '</select><div class="owner-pv" id="po-owner-pv"></div></div>' +
        '<div class="err" id="po-err"></div><div class="foot"><button class="btn" id="po-cancel">Cancel</button><button class="btn pri" id="po-ok">Create project</button></div>', { wide: false });
      var pv = function () {
        var o = $("po-owner").value;
        $("po-owner-pv").innerHTML = o ? '<span class="owner-av">' + esc(o.trim().charAt(0).toUpperCase()) + "</span><span>The project will be in <b>" + esc(o) + "</b>’s Project Management" + (o !== l.handled_by && l.handled_by ? " (inquiry was handled by " + esc(l.handled_by) + ")" : "") + ".</span>" : '<span class="hint">Choose who will own the project.</span>';
      };
      $("po-owner").onchange = pv; pv();
      $("po-cancel").onclick = function () { quoteList(l); };
      $("po-ok").onclick = function () {
        var b = this, po = $("po-po").value.trim(), owner = $("po-owner").value;
        if (!po) { $("po-err").textContent = "Enter the PO number."; return; }
        if (!owner) { $("po-err").textContent = "Choose the project owner."; $("po-owner").focus(); return; }
        b.disabled = true;
        M.rpc("crm_quote_to_project", { p_quote: q.id, p_po: po, p_po_date: $("po-po_date").value || null, p_target: $("po-target").value || null, p_owner: owner })
          .then(function (code) {
            M.openModal('<h2>✔ Project created</h2><p style="font-size:18px">Project code <b>' + esc(code) + "</b> is assigned to PO " + esc(po) + ".</p><p class=\"hint\">It now appears in Project Management under <b>" + esc(owner) + "</b>.</p>" +
              '<div class="foot"><a class="btn" href="/projects/" target="_blank">Open Project Management</a><button class="btn pri" id="po-done">Done</button></div>');
            $("po-done").onclick = function () { M.closeModal(); A.show(A.cur, true); };
          }).catch(function (e) { $("po-err").textContent = M.msg(e); b.disabled = false; });
      };
    });
  }
  /* model selection guide (Toggle TC51 / TC71, PSM100-300): PCB L x W must fit inside D x E,
     max component height R above the TC51 limit (25 mm) moves to TC71 */
  var guide = null;
  function loadGuide() { return M.all("crm_model_guide", { order: "sort" }).then(function (r) { guide = r; return r; }).catch(function () { guide = []; return guide; }); }
  function suggestModel(type, L, W, H) {
    var rows = (guide || []).filter(function (g) { return g.active && String(g.family).toLowerCase() === String(type || "").toLowerCase(); });
    if (!rows.length) return null;
    if (!L || !W) return { need: "Enter the UUT length and width to pick the " + type + " model." };
    var big = Math.max(L, W), small = Math.min(L, W), h = H || 0;
    var fit = rows.filter(function (g) {
      var gd = Math.max(M.num(g.max_d), M.num(g.max_e)), ge = Math.min(M.num(g.max_d), M.num(g.max_e));
      return big <= gd && small <= ge && (g.max_h == null || g.max_h === "" || h <= M.num(g.max_h));
    }).sort(function (a, b) { return M.num(a.max_d) * M.num(a.max_e) - M.num(b.max_d) * M.num(b.max_e) || (a.max_h == null ? 1e9 : +a.max_h) - (b.max_h == null ? 1e9 : +b.max_h) || (a.sort || 0) - (b.sort || 0); });
    if (!fit.length) return { none: "UUT " + L + " x " + W + " mm" + (h ? ", height " + h + " mm" : "") + " is bigger than every standard " + type + " model – custom design needed." };
    return { g: fit[0] };
  }
  function guideModal(after) {
    var can = A.isAdmin ? A.isAdmin() : A.canDelete();
    loadGuide().then(function () {
      var rows = guide.slice();
      var draw = function () {
        M.openModal('<h2>Model selection guide</h2><p class="hint">The quotation picks the smallest model of the chosen fixture type whose D x E holds the UUT (either way round) and whose height limit (R) covers the max. component height. Empty height = no limit (TC71 is used when R is above 25 mm). All sizes in mm.</p>' +
          '<div class="wrap"><table><thead><tr><th>Fixture type</th><th>Model</th><th class="num">D</th><th class="num">E</th><th class="num">Max height R</th><th>Fixture size / note</th><th>Active</th></tr></thead><tbody>' + rows.map(function (g, i) {
            var inp = function (k, w, t) { return can ? '<input data-g="' + i + '" data-k="' + k + '" type="' + (t || "text") + '" value="' + esc(g[k] == null ? "" : g[k]) + '" style="width:' + w + 'px">' : esc(g[k] == null ? "–" : g[k]); };
            return "<tr><td>" + inp("family", 90) + "</td><td>" + inp("model", 110) + '</td><td class="num">' + inp("max_d", 60, "number") + '</td><td class="num">' + inp("max_e", 60, "number") + '</td><td class="num">' + inp("max_h", 60, "number") + "</td><td>" + inp("dims", 220) + "</td><td>" +
              (can ? '<input type="checkbox" data-g="' + i + '" data-k="active"' + (g.active ? " checked" : "") + ">" : g.active ? "Yes" : "No") + "</td></tr>";
          }).join("") + "</tbody></table></div>" +
          '<div class="err" id="gd-err"></div><div class="foot">' + (can ? '<button class="btn" id="gd-add">+ Add model</button><button class="btn pri" id="gd-save">Save</button>' : "") + '<button class="btn" id="gd-close">Close</button></div>', { wide: true, noFocus: true });
        $("gd-close").onclick = function () { if (after) after(); else M.closeModal(); };
        if (!can) return;
        document.querySelectorAll("[data-g]").forEach(function (x) { x.oninput = x.onchange = function () { rows[+x.dataset.g][x.dataset.k] = x.type === "checkbox" ? x.checked : x.value; }; });
        $("gd-add").onclick = function () { rows.push({ family: "", model: "", max_d: "", max_e: "", max_h: "", dims: "", active: true, sort: rows.length + 1 }); draw(); };
        $("gd-save").onclick = function () {
          var b = this; b.disabled = true;
          var bad = rows.filter(function (g) { return g.family || g.model; }).filter(function (g) { return !g.family || !g.model || !M.num(g.max_d) || !M.num(g.max_e); });
          if (bad.length) { $("gd-err").textContent = "Every model needs fixture type, model, D and E."; b.disabled = false; return; }
          Promise.all(rows.filter(function (g) { return g.family && g.model; }).map(function (g, i) {
            var o = { family: String(g.family).trim(), model: String(g.model).trim(), max_d: M.num(g.max_d), max_e: M.num(g.max_e), max_h: g.max_h === "" || g.max_h == null ? null : M.num(g.max_h), dims: g.dims || null, active: !!g.active, sort: g.sort || i + 1 };
            return g.id ? M.update("crm_model_guide", g.id, o) : M.insert("crm_model_guide", o).then(function () { return addItem("model", o.model); });
          })).then(loadGuide).then(function () { M.toast("Model guide saved."); if (after) after(); else M.closeModal(); })
            .catch(function (e) { $("gd-err").textContent = M.msg(e); b.disabled = false; });
        };
      };
      draw();
    });
  }
  function codeDetail(code) { var p = listOf("qcode").filter(function (x) { return x.name === code; })[0]; return p && p.detail || ""; }
  // code master: title, HSN, unit and default description printed on the quotation
  function codeInfo(code) {
    var p = people.filter(function (x) { return x.kind === "qcode" && x.name === code; })[0] || {};
    var short = p.detail ? String(p.detail).split(" – ")[0] : "";
    return { title: p.title || short || code, hsn: p.hsn || "", unit: p.unit || "NOS", desc: p.long_desc || "", id: p.id };
  }
  var DEFAULT_TERMS = "50% Advance & 50% Before Delivery. GST 18% Extra on Quoted Amount.";
  /* ---------- Terms & Conditions (last page of the quotation) ---------- */
  // default set lives in crm_people (kind "tc"); each quotation keeps its own editable copy in crm_quotations.tc
  var TC_FALLBACK = [
    ["Payment Terms", "{payment}"],
    ["Delivery", "{weeks} weeks once confirmation of Order along with the PO & Advance Payment."],
    ["Mode of Transport", "{mode}. Transportation charges {transport}."],
    ["Taxes", "Will be extra as per actual on final invoice value. This is not applicable for transactions outside India."],
    ["Excise Duty", "As per actual by purchaser. (If required)"],
    ["Insurance", "To be borne by customer. (If required)"],
    ["Inspection", "At our works before dispatch. If required then inspect before we transport."],
    ["Manual", "System instruction manual will be supplied free of cost if mention in quotation."],
    ["Jurisdiction", "In case of any disputes all the claims are subjects to Vadodara Jurisdiction only."],
    ["Cancellation", "Once we confirm the technically & commercially clear order, we will take up the manufacturing process immediately in hand. Hence, we cannot accept any changes or cancellation of order and thus we cannot refund your advance amount back to you. The placing of an order with us implies acceptance of the conditions of sale here in stated regardless of any constricting clauses in the Buyers purchase order."],
    ["Warranty", "We provide warranty of 12 months from the date of dispatch against manufacturing defects Or Default workmanship. Warranty does not cover any physical damage in product."],
    ["Special Note", "All required works will be done with fine machine setup like CNC, VMC, Laser cutting as per requirement.\nMachine setup Cost is included in this quotation.\nAll required operation in metal/other material works are included in quotation."]];
  var TINCL = { "Included": "included in this quotation", "Not included": "not included – extra as per actual" };
  var DEFAULT_WEEKS = "10 to 12", DEFAULT_TMODE = "By Road", DEFAULT_TINCL = "Not included";
  function tcDefault() {
    var r = people.filter(function (x) { return x.kind === "tc" && x.active; }).sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
    return r.length ? r.map(function (x) { return { label: x.name, text: x.long_desc || "" }; }) : TC_FALLBACK.map(function (x) { return { label: x[0], text: x[1] }; });
  }
  // delivery is stored as "3 to 4" (or just "2"); printed as "3 to 4 weeks" / "1 week"
  function weeksSplit(w) { var m = String(w || "").match(/^\s*(\d+(?:\.\d+)?)\s*(?:(?:to|-)\s*(\d+(?:\.\d+)?))?/i); return m ? [m[1], m[2] || ""] : ["", ""]; }
  function weeksText(w) {
    var p = weeksSplit(w); if (!p[0]) return (w ? String(w) : DEFAULT_WEEKS) + " weeks";
    return p[1] ? p[0] + " to " + p[1] + " weeks" : p[0] + (+p[0] === 1 ? " week" : " weeks");
  }
  var CLOSE_FALLBACK = { greet: "Assuring you for Best Service and Quality", sign: "For MICROHUB\n8866882299\n9904353830",
    foot: "www.microhubtech.com\nE-mail : info@microhubtech.com , Tel. : 9904353830\nAddress : K1/518/3, Makarpura, GIDC, Vadodara - 390010, Gujarat, India" };
  function closeDefault() {
    var o = {}; ["greet", "sign", "foot"].forEach(function (k) { var r = people.filter(function (x) { return x.kind === "tcclose" && x.name === k; })[0]; o[k] = r && r.long_desc != null ? r.long_desc : CLOSE_FALLBACK[k]; });
    return o;
  }
  function tcFill(text, v) {
    return String(text || "").replace(/\{weeks\}( weeks?)?/g, weeksText(v.delivery_weeks)).replace(/\{payment\}/g, v.payment_terms || DEFAULT_TERMS)
      .replace(/\{mode\}/g, v.transport_mode || DEFAULT_TMODE).replace(/\{transport\}/g, TINCL[v.transport_incl || DEFAULT_TINCL] || String(v.transport_incl || "").toLowerCase());
  }
  // save the edited set as the default for new quotations
  function saveTcDefault(rows) {
    var have = people.filter(function (x) { return x.kind === "tc"; }), used = {};
    var jobs = rows.map(function (r, i) {
      var ex = have.filter(function (x) { return x.name.trim().toLowerCase() === r.label.trim().toLowerCase(); })[0];
      if (ex) { used[ex.id] = 1; return M.update("crm_people", ex.id, { long_desc: r.text, sort: i + 1, active: true }); }
      return M.sb.from("crm_people").insert({ kind: "tc", name: r.label.trim(), long_desc: r.text, sort: i + 1, active: true }).then(function (x) { if (x.error) throw x.error; });
    });
    have.forEach(function (x) { if (!used[x.id] && x.active && !rows.some(function (r) { return r.label.trim().toLowerCase() === x.name.trim().toLowerCase(); })) jobs.push(M.update("crm_people", x.id, { active: false })); });
    return Promise.all(jobs).then(loadPeople);
  }
  function saveCloseDefault(c) {
    var jobs = ["greet", "sign", "foot"].map(function (k, i) {
      var r = people.filter(function (x) { return x.kind === "tcclose" && x.name === k; })[0];
      if (r) return M.update("crm_people", r.id, { long_desc: c[k], active: true });
      return M.sb.from("crm_people").insert({ kind: "tcclose", name: k, long_desc: c[k], sort: i + 1, active: true }).then(function (x) { if (x.error) throw x.error; });
    });
    return Promise.all(jobs).then(loadPeople);
  }
  // new quotation: multi-line (every code priced) or single-line (one qty x one unit cost)
  // fromList: opened from the list of quotations (← Back goes there); otherwise (first quotation of the lead) Close shuts the window
  function chooseMode(l, base, fromList) {
    M.openModal("<h2>New quotation · " + esc(l.company) + '</h2><div class="sub">How should the prices be shown?</div>' +
      '<div class="modepick"><button class="modebtn" data-m="multi"><b>Multi-line items</b><span>Every Microhub code is its own line with qty and rate. Total = sum of the lines.</span></button>' +
      '<button class="modebtn" data-m="single"><b>Single-line item</b><span>Codes and their descriptions are listed, but the quotation has one qty and one unit cost. Total = qty × unit cost.</span></button></div>' +
      '<div class="foot">' + (fromList ? '<button class="btn" id="cm-back">← Back</button>' : '<button class="btn" id="cm-close">Close</button>') + "</div>", { wide: true, noFocus: true });
    if ($("cm-back")) $("cm-back").onclick = function () { quoteList(l); };
    if ($("cm-close")) $("cm-close").onclick = function () { M.closeModal(); if (A.cur === "leads") ctxReload(); };
    document.querySelectorAll(".modebtn").forEach(function (b) { b.onclick = function () { quoteForm(l, Object.assign({}, base || {}, { line_mode: b.dataset.m })); }; });
  }
  // revised quotation for the same inquiry: everything copied, new number, Draft
  function copyQuote(l, q) {
    var o = {};
    ["lead_id", "model", "fixture_type", "cavities", "pcb_length", "pcb_width", "pcb_thickness", "max_comp_height", "uuts", "test_points", "tp_top", "tp_bottom", "tp_side", "tp_na", "wiring", "high_amp", "high_amp_pins",
      "mech_lines", "elec_lines", "mech_addons", "elec_addons", "notes", "lines", "currency", "line_mode", "single_title", "single_hsn", "single_unit", "single_qty", "single_rate", "payment_terms", "tc", "tc_close", "delivery_weeks", "transport_mode", "transport_incl", "discount_type", "discount_value", "discount_show"].forEach(function (k) { if (q[k] !== undefined) o[k] = q[k]; });
    o.copied_from = q.quote_no;
    M.sb.from("crm_quotations").insert(o).select("id").single().then(function (r) {
      if (r.error) throw r.error;
      return M.sb.from("crm_quotations").select("*").eq("id", r.data.id).single();
    }).then(function (r) {
      if (r.error) throw r.error;
      M.toast(r.data.quote_no + " created as a copy of " + q.quote_no + " – change what is different and save.");
      quoteForm(l, r.data);
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  // edit titles, HSN, units and descriptions of the Microhub codes
  // Microhub code master: one place to keep every code's quotation text (product name, HSN / SAC, description points)
  function codeMasterModal(after, focus) {
    loadPeople().then(function () {
      var edit = canEditPeople(), cur = focus || null, isNew = false, query = "";
      var all = function () { return people.filter(function (x) { return x.kind === "qcode"; }).sort(function (a, b) { return (b.active ? 1 : 0) - (a.active ? 1 : 0) || (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name); }); };
      if (!cur) cur = (all()[0] || {}).name || null;
      var draw = function () {
        var codes = all(), c = isNew ? {} : (codes.filter(function (x) { return x.name === cur; })[0] || {});
        var info = { title: c.title || "", hsn: c.hsn || "", desc: c.long_desc || "" };
        var q = query.toLowerCase();
        var shown = codes.filter(function (x) { return !q || (x.name + " " + (x.title || "") + " " + (x.detail || "")).toLowerCase().indexOf(q) >= 0; });
        M.openModal('<h2>Microhub code master</h2><div class="sub">The text saved here comes into a quotation as soon as the code is chosen. You can still change it in the quotation for that customer only.</div>' +
          '<div class="cmgrid"><div><div class="bar" style="margin:0 0 6px"><input type="search" id="cm-q" placeholder="Search code or name" value="' + esc(query) + '" style="flex:1">' + (edit ? '<button class="btn sm pri" id="cm-new">＋ New code</button>' : "") + "</div>" +
          '<div class="cmlist">' + shown.map(function (x) {
            return '<button class="' + (!isNew && x.name === cur ? "on" : "") + (x.active ? "" : " off") + '" data-c="' + esc(x.name) + '"><b>' + esc(x.name) + (x.active ? "" : " · hidden") + "</b><span>" + esc(x.title || x.detail || "") + "</span>" + (x.long_desc ? "" : "<i>no description yet</i>") + "</button>";
          }).join("") + (shown.length ? "" : '<div class="hint">No code matches.</div>') + "</div></div>" +
          '<div class="cmedit">' + (isNew ? '<h3>New code</h3><label>Code <span class="req">*</span></label><input id="cm-code" placeholder="e.g. MH9794" style="text-transform:uppercase">' : "<h3>" + esc(cur || "") + (c.active === false ? ' <span class="hint">(hidden from the code list)</span>' : "") + "</h3>") +
          '<label>Short note in the code list</label><input id="cm-detail" value="' + esc(c.detail || "") + '" placeholder="e.g. Manual fixture – top or bottom side pogo pins">' +
          '<label>Product name (printed after the code)</label><input id="cm-title" value="' + esc(info.title) + '" placeholder="' + esc(c.detail ? String(c.detail).split(" – ")[0] : "") + '">' +
          '<label>HSN / SAC code</label><input id="cm-hsn" value="' + esc(info.hsn) + '">' +
          '<label>Description – one point per line</label><div class="hint">Each line is printed as one • point. Start a line with <b>##</b> for a bold sub-heading, e.g. <b>## Mechanical</b>.</div><textarea id="cm-desc" rows="16">' + esc(info.desc) + "</textarea>" +
          '<div class="err" id="cm-err"></div></div></div><div class="foot"><button class="btn" id="cm-close">' + (after ? "← Back to quotation" : "Close") + "</button>" +
          (edit && !isNew && c.id ? '<button class="btn" id="cm-hide">' + (c.active === false ? "Show in the code list" : "Hide from the code list") + "</button>" : "") +
          (edit && (isNew || c.id) ? '<button class="btn pri" id="cm-save">' + (isNew ? "Add code" : "Save " + esc(cur || "")) + "</button>" : "") + "</div>", { wide: true, noFocus: true });
        document.querySelectorAll(".cmlist button").forEach(function (b) { b.onclick = function () { cur = b.dataset.c; isNew = false; draw(); }; });
        $("cm-q").oninput = function () { query = this.value; var pos = this.selectionStart; draw(); var e = $("cm-q"); e.focus(); e.setSelectionRange(pos, pos); };
        if ($("cm-new")) $("cm-new").onclick = function () { isNew = true; draw(); $("cm-code").focus(); };
        $("cm-close").onclick = function () { if (after) after(); else M.closeModal(); };
        if (!edit) document.querySelectorAll(".cmedit input, .cmedit textarea").forEach(function (x) { x.disabled = true; });
        if ($("cm-hide")) $("cm-hide").onclick = function () {
          var b = this; b.disabled = true;
          M.update("crm_people", c.id, { active: c.active === false }).then(loadPeople).then(function () { M.toast(cur + (c.active === false ? " is back in the code list." : " is hidden from the code list.")); draw(); })
            .catch(function (e) { $("cm-err").textContent = M.msg(e); b.disabled = false; });
        };
        if ($("cm-save")) $("cm-save").onclick = function () {
          var b = this, o = { detail: $("cm-detail").value.trim() || null, title: $("cm-title").value.trim() || null, hsn: $("cm-hsn").value.trim() || null, long_desc: $("cm-desc").value.replace(/\s+$/, "") || null };
          var job;
          if (isNew) {
            var code = $("cm-code").value.trim().toUpperCase().replace(/\s+/g, "");
            if (!code) { $("cm-err").textContent = "Enter the code."; return; }
            if (all().some(function (x) { return x.name.toUpperCase() === code; })) { $("cm-err").textContent = code + " is already in the list – pick it on the left to change it."; return; }
            var mx = all().reduce(function (m, x) { return Math.max(m, x.sort || 0); }, 0);
            job = M.sb.from("crm_people").insert(Object.assign({ kind: "qcode", name: code, active: true, sort: mx + 1 }, o)).then(function (r) { if (r.error) throw r.error; cur = code; isNew = false; });
          } else job = M.update("crm_people", c.id, o);
          b.disabled = true;
          job.then(loadPeople).then(function () { M.toast(cur + " saved."); draw(); }).catch(function (e) { $("cm-err").textContent = M.msg(e); b.disabled = false; });
        };
      };
      draw();
    });
  }
  function hasAddons(q) {
    var has = function (a) { return (a || []).some(function (x) { return String(x.description || "").trim() || M.num(x.cost); }); };
    return has(q.mech_lines) || has(q.elec_lines) || !!String(q.mech_addons || "").trim() || !!String(q.elec_addons || "").trim();
  }
  function quoteForm(l, q) {
    if (guide === null) { loadGuide().then(function () { quoteForm(l, q); }); return; }
    q = q || {};
    var ro = q.status === "Won" || q.status === "Lost" || !canLeads();
    var mode = q.line_mode || "multi";
    // older lines kept a short description only: it becomes the product name
    var lines = (q.lines || []).map(function (x) { var o = Object.assign({}, x); if (o.title == null) { o.title = o.description || ""; o.description = o.code ? codeInfo(o.code).desc : ""; } if (!o.unit) o.unit = "NOS"; return o; });
    var pins = (q.high_amp_pins || []).map(function (x) { return Object.assign({}, x); });
    // UUTs: one or more boards / products in the same fixture
    var uuts = uutsOf(q).map(function (u) { return Object.assign({}, u); });
    if (!uuts.length) uuts.push({ name: "", length: "", width: "", thickness: "" });
    var EMPTY = function () { return { code: "", title: "", description: "", hsn: "", unit: "NOS", qty: 1, cost: "" }; };
    if (!lines.length) lines.push(EMPTY());
    var cust = custById(l.customer_id);
    var terms = q.payment_terms || (cust && cust.payment_terms ? cust.payment_terms.replace(/\.?\s*$/, ".") + " GST 18% Extra on Quoted Amount." : DEFAULT_TERMS);
    var num = function (id, label, v, unit) { return '<div><label for="q-' + id + '">' + esc(label) + (unit ? ' <span class="hint">(' + unit + ")</span>" : "") + '</label><input type="number" step="any" min="0" id="q-' + id + '" value="' + (v == null ? "" : esc(v)) + '"></div>'; };
    // UUT details: free text (numbers, ranges or words); the number at the start is used for the model guide
    var txt = function (id, label, v, unit, ph) { return '<div><label for="q-' + id + '">' + esc(label) + (unit ? ' <span class="hint">(' + unit + ")</span>" : "") + '</label><input type="text" id="q-' + id + '" value="' + (v == null ? "" : esc(v)) + '" placeholder="' + esc(ph || "") + '"></div>'; };
    var sel = function (id, label) { return '<div><label for="q-' + id + '">' + esc(label) + ' <span class="req">*</span></label><select id="q-' + id + '"></select></div>'; };
    var tp = function (k, label) {
      var v = q["tp_" + k]; return '<label class="chk" style="margin-right:14px"><input type="checkbox" id="q-has-' + k + '"' + (v != null ? " checked" : "") + "> " + label + '</label><input type="number" min="0" id="q-tp-' + k + '" placeholder="no. of points" style="width:130px;' + (v != null ? "" : "display:none") + '" value="' + (v == null ? "" : v) + '">';
    };
    M.openModal((ro ? "" : '<button type="button" class="btn sm qtopback" id="q-back-top" title="Back to the quotation list – what you filled in is kept as a draft">← Back <span class="hint">(keeps a draft)</span></button>') +
      "<h2>" + (q.id ? "Quotation " + esc(q.quote_no) : "New quotation") + " · " + esc(l.company) + '</h2><div class="sub">' + esc(l.lead_no) + " · " + esc(l.contact_name || "") + " · " + esc(l.country || "") + " · engineer " + esc(l.handled_by || "-") + (q.status ? " · " + q.status : "") + "</div>" +
      '<div class="qform">' +
      '<div class="qmode"><span>Quotation lines:</span><label><input type="radio" name="q-mode" value="multi"' + (mode === "multi" ? " checked" : "") + '> <b>Multi-line</b> – every code has its own qty and rate</label>' +
        '<label><input type="radio" name="q-mode" value="single"' + (mode === "single" ? " checked" : "") + '> <b>Single-line</b> – one qty × one unit cost for the whole quotation</label></div>' +
      '<div class="qcur"><label for="q-currency">Quotation currency</label><select id="q-currency"><option value="INR">INR – Indian rupees (₹)</option><option value="USD">USD – US dollars ($)</option></select><span class="hint">All costs and totals are in this currency.</span></div>' +
      '<h3>1. UUT details <span class="hint">(Unit Under Test – PCB, product or box; add a UUT when two or more boards go in the same fixture)</span></h3><div id="q-uuts"></div>' +
        (ro ? "" : '<button type="button" class="btn sm" id="q-uut-add">＋ Add UUT</button>') +
        '<div class="hint" style="margin-top:6px">You can write words too (e.g. "180 approx", "As per sample"). "mm" is added in the quotation only when the value is a plain number.</div>' +
      '<h3>2. Fixture</h3><div class="fgrid">' + sel("fixture_type", "Fixture type") + sel("model", "Model number") + sel("cavities", "Cavities") + "</div>" +
        '<div class="mguide" id="q-mg"></div>' +
      '<h3>3. Test point details</h3><div class="fgrid" style="max-width:300px">' + txt("test_points", "Total test points", q.test_points, "", "e.g. 56") + "</div>" +
        '<div class="tpbox">' + tp("top", "Top") + "<br>" + tp("bottom", "Bottom") + "<br>" + tp("side", "Side access") + "<br>" +
        '<label class="chk"><input type="checkbox" id="q-tp-na"' + (q.tp_na ? " checked" : "") + '> <b>NA</b> – not applicable (no test points, e.g. the UUT is a product / box)</label></div>' +
      '<h3>4. Wiring</h3><div class="fgrid"><div><label for="q-wiring">Wiring <span class="req">*</span></label><select id="q-wiring"></select><div class="hint" id="q-wire-hint"></div></div></div>' +
      '<h3>5. High ampere pogo pins</h3><div class="fgrid"><div><label for="q-high_amp">High ampere pins?</label><select id="q-high_amp"><option value="no">No</option><option value="yes">Yes</option></select></div></div>' +
        '<div id="q-pins"></div>' +
      // optional, internal costing: closed unless it already has something, so the form goes straight on to the Microhub codes
      '<details class="qaddon" id="q-addons"' + (hasAddons(q) ? " open" : "") + '><summary><span class="qa-t">6–7. Mechanical &amp; electrical add-ons</span> <span class="qa-tag">optional · internal costing</span>' +
        '<span class="qa-h">Open only when needed – not printed on the quotation, not in its total</span></summary>' +
        '<h3>6. Mechanical add-ons</h3><div id="q-mech"></div>' +
        '<h3>7. Electrical add-ons</h3><div id="q-elec"></div></details>' +
      '<h3>8. Microhub codes' + '<span id="q-h8"></span></h3><div id="q-lines"></div>' +
      '<div id="q-single"></div>' +
      '<div class="qdisc"><div class="qdisc-h"><b>Discount</b> <span class="hint">(when the customer asks – percent or direct value)</span></div>' +
        '<div class="qdisc-r"><select id="q-dtype"><option value="pct">%</option><option value="amt">Value</option></select>' +
        '<input id="q-dval" type="number" min="0" step="any" placeholder="0" value="' + (M.num(q.discount_value) > 0 ? esc(q.discount_value) : "") + '">' +
        '<label class="chk"><input type="checkbox" id="q-dshow"' + (q.discount_show === false ? "" : " checked") + '> Show the discount on the quotation</label></div>' +
        '<div class="hint" id="q-dhint"></div></div>' +
      '<div class="qgrand" id="q-sum"></div>' +
      '<h3>9. Terms &amp; Conditions <span class="hint">(printed on the last page of the quotation)</span></h3>' +
      '<div class="fgrid"><div class="full"><label for="q-terms">Payment terms (also printed at the bottom of every page)</label><input id="q-terms" value="' + esc(terms) + '"></div>' +
        '<div><label for="q-wk1">Delivery <span class="req">*</span></label><div class="wkbox"><input id="q-wk1" type="number" min="0" step="any" value="' + esc(weeksSplit(q.delivery_weeks)[0]) + '" placeholder="?"><span>to</span><input id="q-wk2" type="number" min="0" step="any" value="' + esc(weeksSplit(q.delivery_weeks)[1]) + '" placeholder="?"><span>weeks</span></div></div>' +
        '<div><label for="q-tmode">Mode of transport</label><select id="q-tmode"></select></div>' +
        '<div><label for="q-tincl">Transportation charges</label><select id="q-tincl"><option>Not included</option><option>Included</option></select></div></div>' +
      '<div class="tcbox"><div class="tchead"><b>All terms &amp; conditions</b><span class="hint">Edit any block for this quotation. {payment} {weeks} {mode} {transport} are filled from the fields above.</span>' +
        (ro ? "" : '<span class="tcbtns"><button type="button" class="btn sm" id="tc-reset" title="Take the default set again">↺ Default set</button>' + (canEditPeople() ? '<button type="button" class="btn sm" id="tc-savedef" title="New quotations start with this set">Save as default set</button>' : "") + "</span>") +
        '</div><div id="tc-rows"></div>' + (ro ? "" : '<button type="button" class="btn sm" id="tc-add">＋ Add a term</button>') + '<div id="tc-close" class="tcclose"></div></div>' +
      '<div class="fgrid"><div class="full"><label for="q-notes">Notes for the quotation person</label><textarea id="q-notes" rows="2">' + esc(q.notes || "") + "</textarea></div></div>" +
      '</div><div class="err" id="q-err"></div><div class="foot"><button class="btn" id="q-back" data-back="1" title="Back to the quotation list – what you filled in is kept as a draft">← Back</button>' + (q.id ? '<button class="btn" id="q-pdf">PDF</button>' : "") +
      (ro ? "" : '<button class="btn" id="q-save">Save draft</button><button class="btn pri" id="q-sent">Save &amp; mark sent</button>') + "</div>", { wide: true });
    wireList("q-", "model", "model", q.model || null, null);
    wireList("q-", "fixture_type", "fixture_type", q.fixture_type || null, null);
    wireList("q-", "cavities", "cavity", q.cavities || null, null);
    wireList("q-", "wiring", "wiring", q.wiring || null, null);
    var hintWire = function () {
      var t = $("q-fixture_type").value;
      if ((t === "Semi automatic" || t === "Full automatic") && !$("q-wiring").value) $("q-wiring").value = "Wired";
      $("q-wire-hint").textContent = t === "Semi automatic" || t === "Full automatic" ? "Semi / full automatic fixtures are wired by default." : t ? "Choose wired by Microhub or open wires." : "";
    };
    $("q-fixture_type").addEventListener("change", hintWire); hintWire();
    // automatic model from the selection guide (the person can still choose another model)
    var autoModel = null;
    var setModel = function (name) {
      var m = $("q-model");
      if (![].some.call(m.options, function (o) { return o.value === name; })) { var o = document.createElement("option"); o.value = o.textContent = name; m.insertBefore(o, m.options[1] || null); }
      m.value = name;
    };
    var drawUuts = function () {
      var many = uuts.length > 1;
      $("q-uuts").innerHTML = uuts.map(function (u, i) {
        var f = function (k, label, unit, ph, w) { return '<div' + (w ? ' class="' + w + '"' : "") + '><label>' + esc(label) + (unit ? ' <span class="hint">(' + unit + ")</span>" : "") + (k === "name" || k === "length" || k === "width" ? ' <span class="req">*</span>' : "") + '</label><input type="text" data-u="' + i + '" data-k="' + k + '" value="' + esc(u[k] == null ? "" : u[k]) + '" placeholder="' + esc(ph) + '"></div>'; };
        return '<div class="quut">' + (many ? '<div class="quut-h"><b>UUT ' + (i + 1) + "</b>" + (ro || i === 0 ? "" : '<button type="button" class="btn xs" data-urm="' + i + '" title="Remove this UUT">✕</button>') + "</div>" : "") +
          '<div class="fgrid">' + f("name", "UUT name", "", "e.g. Main control PCB") + f("length", "UUT length", "mm", "e.g. 180") + f("width", "UUT width", "mm", "e.g. 120") + f("thickness", "UUT thickness", "mm", "e.g. 1.6 or 1.6 to 2.0") + "</div></div>";
      }).join("");
      if (ro) $("q-uuts").querySelectorAll("input").forEach(function (x) { x.disabled = true; });
    };
    drawUuts();
    $("q-uuts").addEventListener("input", function (e) { var x = e.target.closest("[data-u]"); if (!x) return; uuts[+x.dataset.u][x.dataset.k] = x.value; if (x.dataset.k !== "name") pickModel(); });
    $("q-uuts").addEventListener("click", function (e) { var b = e.target.closest("[data-urm]"); if (!b) return; uuts.splice(+b.dataset.urm, 1); drawUuts(); pickModel(); });
    if ($("q-uut-add")) $("q-uut-add").onclick = function () { uuts.push({ name: "", length: "", width: "", thickness: "" }); drawUuts(); var ins = $("q-uuts").querySelectorAll('[data-k="name"]'); ins[ins.length - 1].focus(); };
    var cleanUuts = function () { return uuts.map(function (u) { var t = function (k) { var x = String(u[k] == null ? "" : u[k]).trim(); return x === "" ? null : x; }; return { name: t("name") || "", length: t("length"), width: t("width"), thickness: t("thickness") }; })
      .filter(function (u, i) { return i === 0 || u.name || u.length || u.width || u.thickness; }); };
    var pickModel = function () {
      if (ro) return;
      // the model guide uses the biggest UUT (length x width)
      var big = uuts.map(function (u) { return { L: leadNum(u.length) || 0, W: leadNum(u.width) || 0 }; }).sort(function (a, b) { return b.L * b.W - a.L * a.W; })[0] || { L: 0, W: 0 };
      var t = $("q-fixture_type").value;
      var r = suggestModel(t, big.L, big.W, 0);
      var box = $("q-mg");
      if (!r) { box.innerHTML = t && t !== ADD ? "" : '<span class="hint">Choose the fixture type – Toggle and PSM models are picked automatically from the UUT size.</span>'; return; }
      if (r.need || r.none) { box.innerHTML = '<span class="' + (r.none ? "mg-warn" : "hint") + '">' + esc(r.need || r.none) + '</span> <a href="#" id="q-gd">Model guide</a>'; }
      else {
        var g = r.g, cur = $("q-model").value;
        if (!cur || cur === autoModel || cur === ADD) { setModel(g.model); autoModel = g.model; }
        box.innerHTML = '✔ Suggested model <b>' + esc(g.model) + "</b> – UUT up to " + esc(g.max_d) + " x " + esc(g.max_e) + " mm" + (g.max_h != null && g.max_h !== "" ? ", component height up to " + esc(g.max_h) + " mm" : "") +
          (g.dims ? " · " + esc(g.dims) : "") + ($("q-model").value !== g.model ? ' <span class="mg-warn">(you chose ' + esc($("q-model").value) + ")</span>" : "") + ' · <a href="#" id="q-gd">Model guide</a>';
      }
      if ($("q-gd")) $("q-gd").onclick = function (e) { e.preventDefault(); var snap = readLoose(); guideModal(function () { quoteForm(l, Object.assign({}, q, snap, { __dirty: true })); }); };
    };
    $("q-fixture_type").addEventListener("change", pickModel);
    $("q-model").addEventListener("change", pickModel);
    if (q.model) autoModel = null;
    ["top", "bottom", "side"].forEach(function (k) { $("q-has-" + k).onchange = function () { $("q-tp-" + k).style.display = this.checked ? "" : "none"; if (this.checked) { $("q-tp-na").checked = false; } }; });
    // NA: no test point location – clears and locks top / bottom / side
    var tpNa = function () {
      var na = $("q-tp-na").checked;
      ["top", "bottom", "side"].forEach(function (k) { if (na) { $("q-has-" + k).checked = false; $("q-tp-" + k).style.display = "none"; } $("q-has-" + k).disabled = na || ro; });
    };
    $("q-tp-na").onchange = tpNa; tpNa();
    $("q-high_amp").value = q.high_amp ? "yes" : "no";
    var drawPins = function () {
      if ($("q-high_amp").value !== "yes") { $("q-pins").innerHTML = ""; return; }
      if (!pins.length) pins.push({ amps: "", qty: "", type: "" });
      $("q-pins").innerHTML = '<div class="wrap"><table><thead><tr><th>Ampere rating</th><th>No. of pins</th><th>Pin type / part</th><th></th></tr></thead><tbody>' + pins.map(function (p, i) {
        return '<tr><td><input type="number" step="any" min="0" data-p="' + i + '" data-k="amps" value="' + esc(p.amps) + '" style="width:110px"></td><td><input type="number" min="0" data-p="' + i + '" data-k="qty" value="' + esc(p.qty) + '" style="width:100px"></td>' +
          '<td><input type="text" data-p="' + i + '" data-k="type" value="' + esc(p.type) + '" style="width:100%"></td><td><button class="btn sm" data-pdel="' + i + '">×</button></td></tr>';
      }).join("") + '</tbody></table></div><button class="btn sm" id="q-pin-add">+ Add pin type</button>';
      $("q-pins").oninput = function (e) { var t = e.target; if (t.dataset.p != null) pins[+t.dataset.p][t.dataset.k] = t.value; };
      $("q-pins").onclick = function (e) { var d = e.target.closest("button[data-pdel]"); if (d) { pins.splice(+d.dataset.pdel, 1); drawPins(); } if (e.target.id === "q-pin-add") { pins.push({ amps: "", qty: "", type: "" }); drawPins(); } };
    };
    $("q-high_amp").onchange = drawPins; drawPins();
    var cur = q.currency || "INR";
    var money = function (n) { return curMoney(cur, n); };
    var lineSum = function (arr) { return mode === "single" ? 0 : arr.reduce(function (s, x) { return s + (M.num(x.qty) || 0) * M.num(x.cost); }, 0); };
    var total = function () { return lineSum(lines); };
    var single = { title: q.single_title || "", hsn: q.single_hsn || "", unit: q.single_unit || "NOS", qty: q.single_qty == null ? 1 : q.single_qty, rate: q.single_rate == null ? "" : q.single_rate };
    var singleTotal = function () { return (M.num(single.qty) || 0) * M.num(single.rate); };
    var drawSingle = function () {
      if (mode !== "single") { $("q-single").innerHTML = ""; return; }
      var first = lines.filter(function (x) { return x.code; })[0];
      if (!single.title && first) single.title = first.title || "";
      if (!single.hsn && first) single.hsn = first.hsn || "";
      $("q-single").innerHTML = '<div class="qsingle"><h3 style="margin-top:0">Single-line price</h3><div class="fgrid">' +
        '<div class="full"><label for="q-s-title">Item name (printed as the line)</label><input id="q-s-title" value="' + esc(single.title) + '" placeholder="e.g. PCBA Tester with Single Side Test Points"></div>' +
        '<div><label for="q-s-hsn">HSN / SAC</label><input id="q-s-hsn" value="' + esc(single.hsn) + '"></div>' +
        '<div><label for="q-s-qty">Qty</label><input id="q-s-qty" type="number" min="0" step="any" value="' + esc(single.qty) + '"></div>' +
        '<div><label for="q-s-rate">Rate per unit (' + curSym(cur) + ')</label><input id="q-s-rate" type="number" min="0" step="any" value="' + esc(single.rate) + '"></div>' +
        '<div><label>Total</label><div class="qs-tot" id="q-s-tot">' + money(singleTotal()) + "</div></div></div></div>";
      ["title", "hsn", "qty", "rate"].forEach(function (k) { $("q-s-" + k).oninput = function () { single[k] = this.value; $("q-s-tot").textContent = money(singleTotal()); drawSum(); }; });
      if (ro) $("q-single").querySelectorAll("input").forEach(function (x) { x.disabled = true; });
    };
    // add-on lines: description, qty, cost (old quotations had free text – it becomes the first line)
    var addonInit = function (arr, oldText) {
      var a = (arr || []).map(function (x) { return { description: x.description || "", qty: x.qty == null ? 1 : x.qty, cost: x.cost == null ? "" : x.cost }; });
      if (!a.length && oldText) a.push({ description: oldText, qty: 1, cost: "" });
      if (!a.length && !ro) a.push({ description: "", qty: 1, cost: "" });
      return a;
    };
    var mech = addonInit(q.mech_lines, q.mech_addons), elec = addonInit(q.elec_lines, q.elec_addons);
    var dInfo = function (sub) {
      var t = $("q-dtype") ? $("q-dtype").value : "pct", v = $("q-dval") ? $("q-dval").value : "", d = discAmt(sub, t, v);
      return { type: t, value: v, amt: d, show: $("q-dshow") ? $("q-dshow").checked : true, label: t === "pct" ? M.num(v) + "%" : "value" };
    };
    var drawSum = function () {
      var sub = mode === "single" ? singleTotal() : total(), di = dInfo(sub), fin = M.r2(sub - di.amt);
      var dl = di.amt ? '<span class="qsum-parts">Sub total <b>' + money(sub) + "</b> − discount " + (di.type === "pct" ? esc(M.num(di.value)) + "% " : "") + "<b>" + money(di.amt) + "</b>" + (di.show ? "" : ' <span class="pill">hidden on PDF</span>') + "</span>" : "";
      if ($("q-dhint")) $("q-dhint").textContent = !di.amt ? "" : di.show ? "The quotation shows Sub Total, Discount and the final Total." : "Discount not shown: the rates on the quotation are lowered so the lines add up to the final total.";
      if (mode === "single") { $("q-sum").innerHTML = '<span class="qsum-parts">Single-line: qty <b>' + esc(single.qty || 0) + "</b> × unit cost <b>" + money(single.rate || 0) + "</b></span>" + dl + '<span>' + (di.amt ? "Final total" : "Grand total") + '</span><b id="q-grand">' + money(fin) + "</b>"; return; }
      var m = lineSum(mech), e = lineSum(elec);
      $("q-sum").innerHTML = '<span class="qsum-parts">Quotation = Microhub codes only' + (m || e ? ' · internal add-ons (not quoted): mechanical <b>' + money(m) + "</b>, electrical <b>" + money(e) + "</b>" : "") + "</span>" + dl + '<span>' + (di.amt ? "Final total" : "Quotation total") + '</span><b id="q-grand">' + money(fin) + "</b>";
    };
    var addonTable = function (host, arr, what) {
      var draw = function () {
        var sg = mode === "single";
        $(host).innerHTML = '<div class="wrap"><table class="qlines qaddon"><thead><tr><th>' + what + ' add-on</th>' + (sg ? "" : '<th class="num">Qty</th><th class="num">Cost (' + curSym(cur) + ')</th><th class="num">Total (' + curSym(cur) + ")</th>") + '<th></th></tr></thead><tbody>' + arr.map(function (x, i) {
          return '<tr><td><input type="text" data-a="' + i + '" data-k="description" value="' + esc(x.description || "") + '" style="width:100%" placeholder="e.g. ' + (what === "Mechanical" ? "Extra guide pins, acrylic cover" : "Relay card, indicator lamps") + '"></td>' +
            (sg ? "" : '<td class="num"><input type="number" min="0" step="any" data-a="' + i + '" data-k="qty" value="' + esc(x.qty == null ? 1 : x.qty) + '" style="width:70px"></td>' +
            '<td class="num"><input type="number" min="0" step="any" data-a="' + i + '" data-k="cost" value="' + esc(x.cost == null ? "" : x.cost) + '" style="width:120px"></td>' +
            '<td class="num" data-at="' + i + '">' + money((M.num(x.qty) || 0) * M.num(x.cost)) + "</td>") + '<td>' + (ro ? "" : '<button class="btn sm" data-adel="' + i + '" title="Remove">×</button>') + "</td></tr>";
        }).join("") + "</tbody>" + (sg ? '</table><div class="hint">Single-line quotation: add-ons are listed in the description, without their own price.</div></div>' : '<tfoot><tr><td colspan="3" class="num"><b>' + what + ' add-ons total</b></td><td class="num"><b data-atot="1">' + money(lineSum(arr)) + "</b></td><td></td></tr></tfoot></table></div>") +
          (ro ? "" : '<button class="btn sm" data-aadd="1">+ Add ' + what.toLowerCase() + " add-on</button>");
      };
      $(host).oninput = function (e) {
        var t = e.target; if (t.dataset.a == null) return;
        arr[+t.dataset.a][t.dataset.k] = t.value;
        if (mode === "single") return;
        $(host).querySelector('[data-at="' + t.dataset.a + '"]').textContent = money((M.num(arr[+t.dataset.a].qty) || 0) * M.num(arr[+t.dataset.a].cost));
        $(host).querySelector("[data-atot]").textContent = money(lineSum(arr)); drawSum();
      };
      $(host).onclick = function (e) {
        var d = e.target.closest("button[data-adel]"); if (d) { arr.splice(+d.dataset.adel, 1); if (!arr.length) arr.push({ description: "", qty: 1, cost: "" }); draw(); drawSum(); }
        if (e.target.closest("button[data-aadd]")) { arr.push({ description: "", qty: 1, cost: "" }); draw(); }
      };
      draw();
    };
    var cleanAddons = function (arr) { return arr.filter(function (x) { return String(x.description || "").trim() || M.num(x.cost); }).map(function (x) { return { description: String(x.description || "").trim(), qty: M.num(x.qty) || 1, cost: M.num(x.cost) }; }); };
    var drawLines = function () {
      var sg = mode === "single";
      $("q-h8").innerHTML = sg ? " and descriptions" : " and cost";
      $("q-lines").innerHTML = '<div class="qcodes">' + lines.map(function (x, i) {
        return '<div class="qcode-card"><div class="qc-row"><div class="qc-n">' + (i + 1) + '</div><div class="qc-code"><label>Code</label><select data-l="' + i + '" data-k="code" class="qcode"></select></div>' +
          '<div class="qc-title"><label>Product name</label><input type="text" data-l="' + i + '" data-k="title" value="' + esc(x.title || "") + '"></div>' +
          '<div class="qc-hsn"><label>HSN / SAC</label><input type="text" data-l="' + i + '" data-k="hsn" value="' + esc(x.hsn || "") + '"></div>' +
          (sg ? "" : '<div class="qc-qty"><label>Qty</label><input type="number" min="0" step="any" data-l="' + i + '" data-k="qty" value="' + esc(x.qty == null ? 1 : x.qty) + '"></div>' +
          '<div class="qc-rate"><label>Rate (' + curSym(cur) + ')</label><input type="number" min="0" step="any" data-l="' + i + '" data-k="cost" value="' + esc(x.cost == null ? "" : x.cost) + '"></div>' +
          '<div class="qc-amt"><label>Amount</label><div id="q-lt-' + i + '">' + money((M.num(x.qty) || 0) * M.num(x.cost)) + "</div></div>") +
          (ro ? "" : '<button class="btn sm qc-del" data-ldel="' + i + '" title="Remove this code">×</button>') + "</div>" +
          '<div class="qc-dh"><label>Description – one point per line, ## for a sub-heading (filled from the code master, change it here for this quotation)' + (i === 0 ? ' · the fixture details (model, type, UUT size…) are printed above these points' : "") + '</label>' +
          (ro ? "" : '<button type="button" class="btn sm" data-lmaster="' + i + '" title="Take the product name, HSN and description from the code master again">↻ Master text</button>') + "</div>" +
          '<textarea rows="' + Math.min(12, Math.max(3, String(x.description || "").split("\n").length + 1)) + '" data-l="' + i + '" data-k="description">' + esc(x.description || "") + "</textarea></div>";
      }).join("") + "</div>" +
        (sg ? "" : '<div class="qcodes-tot">Microhub codes total <b id="q-total">' + money(total()) + "</b></div>") +
        (ro ? "" : '<button class="btn sm" id="q-line-add">+ Add code</button> <button class="btn sm" id="q-codemaster">✎ Code master</button>');
      lines.forEach(function (x, i) {
        var s0 = $("q-lines").querySelector('select[data-l="' + i + '"]'); s0.id = "q-code-" + i;
        wireList("q-", "code-" + i, "qcode", x.code || null, null);
        $("q-code-" + i).addEventListener("change", function () {
          if (!this.value || this.value === ADD || this.value === DEL) return;
          var was = codeInfo(lines[i].code), now = codeInfo(this.value), card = this.closest(".qcode-card");
          lines[i].code = this.value;
          // fill what is still empty or still the old code's default text
          [["title", was.title, now.title], ["hsn", was.hsn, now.hsn], ["description", was.desc, now.desc]].forEach(function (f) {
            if (!lines[i][f[0]] || lines[i][f[0]] === f[1] || (f[0] === "title" && lines[i].title === codeDetail(lines[i].code))) {
              lines[i][f[0]] = f[2]; var el = card.querySelector('[data-k="' + f[0] + '"]'); if (el) el.value = f[2];
            }
          });
          var ta = card.querySelector("textarea"); ta.rows = Math.min(12, Math.max(3, String(lines[i].description || "").split("\n").length + 1));
          if (mode === "single") drawSingle();
        });
      });
      $("q-lines").oninput = function (e) {
        var t = e.target; if (t.dataset.l == null || t.tagName === "SELECT") return;
        lines[+t.dataset.l][t.dataset.k] = t.value;
        if (mode === "single") return;
        $("q-lt-" + t.dataset.l).textContent = money((M.num(lines[+t.dataset.l].qty) || 0) * M.num(lines[+t.dataset.l].cost));
        $("q-total").textContent = money(total()); drawSum();
      };
      $("q-lines").onclick = function (e) {
        var mt = e.target.closest("button[data-lmaster]");
        if (mt) {
          var k = +mt.dataset.lmaster; if (!lines[k].code || lines[k].code === ADD) { M.toast("Choose the code first.", true); return; }
          var inf = codeInfo(lines[k].code);
          if (lines[k].description && lines[k].description !== inf.desc && !window.confirm("Replace the text of " + lines[k].code + " in this quotation with the code master text?")) return;
          lines[k].title = inf.title; lines[k].hsn = inf.hsn; lines[k].description = inf.desc; drawLines(); if (mode === "single") drawSingle(); return;
        }
        var d = e.target.closest("button[data-ldel]"); if (d) { lines.splice(+d.dataset.ldel, 1); if (!lines.length) lines.push(EMPTY()); drawLines(); drawSum(); }
        if (e.target.id === "q-line-add") { lines.push(EMPTY()); drawLines(); }
        if (e.target.id === "q-codemaster") { var snap = readLoose(); codeMasterModal(function () { quoteForm(l, Object.assign({}, q, snap, { __dirty: true })); }, (lines.filter(function (x) { return x.code; })[0] || {}).code); }
      };
    };
    var drawAll = function () { drawLines(); addonTable("q-mech", mech, "Mechanical"); addonTable("q-elec", elec, "Electrical"); drawSingle(); drawSum(); };
    document.querySelectorAll('input[name="q-mode"]').forEach(function (r) { r.onchange = function () { mode = this.value; drawAll(); }; });
    $("q-currency").value = cur;
    $("q-currency").onchange = function () { cur = this.value; drawAll(); };
    drawAll(); pickModel();
    $("q-dtype").value = q.discount_type === "amt" ? "amt" : "pct";
    ["q-dtype", "q-dval", "q-dshow"].forEach(function (id) { $(id).addEventListener("input", drawSum); $(id).addEventListener("change", drawSum); });
    if (ro) ["q-dtype", "q-dval", "q-dshow"].forEach(function (id) { $(id).disabled = true; });
    drawSum();
    // terms & conditions
    wireList("q-", "tmode", "tmode", q.transport_mode || null, DEFAULT_TMODE);
    $("q-tincl").value = q.transport_incl || DEFAULT_TINCL;
    var tc = (q.tc && q.tc.length ? q.tc : tcDefault()).map(function (r) { return { label: r.label || "", text: r.text || "" }; });
    var wkVal = function () { var a = $("q-wk1").value.trim(), b2 = $("q-wk2").value.trim(); return a ? (b2 ? a + " to " + b2 : a) : (b2 ? b2 : ""); };
    var open = {}, close = Object.assign({}, closeDefault(), q.tc_close || {}), closeOpen = false;
    var tcVars = function () { return { payment_terms: $("q-terms").value.trim(), delivery_weeks: wkVal() || "?", transport_mode: $("q-tmode").value !== ADD ? $("q-tmode").value : "", transport_incl: $("q-tincl").value }; };
    var tcPrev = function () { var v = tcVars(); tc.forEach(function (r, i) { var e = $("tc-pv-" + i); if (e) e.textContent = open[i] ? (/\{\w+\}/.test(r.text) ? "→ " + tcFill(r.text, v) : "") : tcFill(r.text, v); }); };
    var drawTc = function () {
      // every block shows as printed; ✎ opens it for editing (this quotation only)
      $("tc-rows").innerHTML = tc.map(function (r, i) {
        if (!open[i]) return '<div class="tcrow tcview"><b>' + esc(r.label || "(no heading)") + '</b><div class="tcpv" id="tc-pv-' + i + '"></div>' +
          (ro ? "" : '<button type="button" class="btn sm" data-tedit="' + i + '" title="Edit this term for this quotation">✎</button>') + "</div>";
        return '<div class="tcrow"><input data-t="' + i + '" data-k="label" value="' + esc(r.label) + '" placeholder="Heading">' +
          '<div><textarea data-t="' + i + '" data-k="text" rows="' + Math.min(6, Math.max(2, Math.ceil(r.text.length / 90) + (r.text.match(/\n/g) || []).length)) + '">' + esc(r.text) + '</textarea><div class="tcpv" id="tc-pv-' + i + '"></div></div>' +
          '<div class="tcact"><button type="button" class="btn sm" data-tdone="' + i + '" title="Done">✓</button><button type="button" class="btn sm" data-tdel="' + i + '" title="Remove this term">×</button></div></div>';
      }).join("");
      $("tc-rows").querySelectorAll("[data-tedit]").forEach(function (b) { b.onclick = function () { open[+this.dataset.tedit] = true; drawTc(); var t = $("tc-rows").querySelector('textarea[data-t="' + this.dataset.tedit + '"]'); if (t) t.focus(); }; });
      $("tc-rows").querySelectorAll("[data-tdone]").forEach(function (b) { b.onclick = function () { delete open[+this.dataset.tdone]; drawTc(); }; });
      $("tc-rows").querySelectorAll("[data-t]").forEach(function (x) { x.oninput = function () { tc[+this.dataset.t][this.dataset.k] = this.value; if (this.dataset.k === "text") tcPrev(); }; });
      $("tc-rows").querySelectorAll("[data-tdel]").forEach(function (b) { b.onclick = function () { tc.splice(+this.dataset.tdel, 1); open = {}; drawTc(); }; });
      if (ro) $("tc-rows").querySelectorAll("input, textarea").forEach(function (x) { x.disabled = true; });
      tcPrev();
    };
    drawTc();
    var drawClose = function () {
      var v = function (k) { return String(close[k] || ""); };
      $("tc-close").innerHTML = '<div class="tchead"><b>Closing &amp; footer (bottom of the last page)</b>' + (ro ? "" : '<button type="button" class="btn sm" id="tc-cedit">' + (closeOpen ? "✓ Done" : "✎") + "</button>") + "</div>" +
        (closeOpen ? '<label>Closing line (centre)</label><input id="tc-greet" value="' + esc(v("greet")) + '">' +
          '<label>Signature – one line each (right side)</label><textarea id="tc-sign" rows="3">' + esc(v("sign")) + "</textarea>" +
          '<label>Footer at the bottom of the page – one line each</label><textarea id="tc-foot" rows="3">' + esc(v("foot")) + "</textarea>"
        : '<div class="tccv"><div class="c">' + esc(v("greet")) + '</div><div class="r">' + esc(v("sign")).replace(/\n/g, "<br>") + '</div><div class="c f">' + esc(v("foot")).replace(/\n/g, "<br>") + "</div></div>");
      if ($("tc-cedit")) $("tc-cedit").onclick = function () { closeOpen = !closeOpen; drawClose(); };
      [["tc-greet", "greet"], ["tc-sign", "sign"], ["tc-foot", "foot"]].forEach(function (f) { if ($(f[0])) $(f[0]).oninput = function () { close[f[1]] = this.value; }; });
    };
    drawClose();
    ["q-terms", "q-wk1", "q-wk2"].forEach(function (id) { $(id).addEventListener("input", tcPrev); });
    ["q-tmode", "q-tincl"].forEach(function (id) { $(id).addEventListener("change", tcPrev); });
    if ($("tc-add")) $("tc-add").onclick = function () { tc.push({ label: "", text: "" }); open[tc.length - 1] = true; drawTc(); var t = $("tc-rows").querySelectorAll("input"); t[t.length - 1].focus(); };
    if ($("tc-reset")) $("tc-reset").onclick = function () { if (!window.confirm("Replace the terms of this quotation with the default set?")) return; tc = tcDefault(); open = {}; close = closeDefault(); closeOpen = false; drawTc(); drawClose(); };
    if ($("tc-savedef")) $("tc-savedef").onclick = function () {
      var rows = tc.filter(function (r) { return r.label.trim(); });
      if (!rows.length || !window.confirm("Make these " + rows.length + " terms and the closing & footer the default set for new quotations?")) return;
      var b = this; b.disabled = true;
      saveTcDefault(rows).then(function () { return saveCloseDefault(close); }).then(function () { M.toast("Default terms & conditions saved."); }).catch(function (e) { M.toast(M.msg(e), true); }).then(function () { b.disabled = false; });
    };
    var tcRead = function () { return tc.filter(function (r) { return r.label.trim() || r.text.trim(); }).map(function (r) { return { label: r.label.trim(), text: r.text.replace(/\s+$/, "") }; }); };
    var readLoose = function () {
      var v = function (id) { var x = $("q-" + id).value; return x === "" ? null : +x; };
      var tv = function (id) { var x = $("q-" + id).value.trim(); return x === "" ? null : x; };
      return { model: $("q-model").value !== ADD ? $("q-model").value : q.model, fixture_type: $("q-fixture_type").value, cavities: $("q-cavities").value,
        uuts: cleanUuts(), test_points: tv("test_points"),
        wiring: $("q-wiring").value, currency: cur, mech_lines: mech, elec_lines: elec, mech_addons: "", elec_addons: "", notes: $("q-notes").value, lines: lines, high_amp: $("q-high_amp").value === "yes", high_amp_pins: pins,
        line_mode: mode, single_title: single.title, single_hsn: single.hsn, single_unit: single.unit, single_qty: single.qty, single_rate: single.rate, payment_terms: $("q-terms").value,
        discount_type: $("q-dtype").value, discount_value: M.num($("q-dval").value), discount_show: $("q-dshow").checked,
        tc: tc, tc_close: close, delivery_weeks: wkVal(), transport_mode: $("q-tmode").value !== ADD ? $("q-tmode").value : q.transport_mode, transport_incl: $("q-tincl").value,
        tp_top: $("q-has-top").checked ? v("tp-top") || 0 : null, tp_bottom: $("q-has-bottom").checked ? v("tp-bottom") || 0 : null, tp_side: $("q-has-side").checked ? v("tp-side") || 0 : null, tp_na: $("q-tp-na").checked };
    };
    if (ro) document.querySelectorAll(".qform input, .qform select, .qform textarea").forEach(function (x) { x.disabled = true; });
    // ← Back / ✕: whatever was filled in is kept as a draft first – nothing is lost by leaving the form
    var dirty = !!q.__dirty, box = $("mh-modalbox");
    var mark = function () { dirty = true; };
    box.addEventListener("input", mark); box.addEventListener("change", mark);
    box.addEventListener("click", function (e) { var b = e.target.closest(".qform button"); if (b && !b.closest("#q-addons summary")) mark(); });
    var unload = function (e) { if (dirty && !ro) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", unload);
    var leave = function () { window.removeEventListener("beforeunload", unload); quoteList(l); };
    var autoDraft = function () {
      var o = readLoose(); o.lead_id = l.id;
      ["model", "fixture_type", "cavities", "wiring"].forEach(function (k) { if (!o[k] || o[k] === ADD) o[k] = ""; });
      if (o.transport_mode === ADD) o.transport_mode = null;
      o.mech_lines = cleanAddons(mech); o.elec_lines = cleanAddons(elec);
      o.lines = lines.filter(function (x) { return x.code || M.num(x.cost); }).map(function (x) { var c = Object.assign({}, x); if (c.code === ADD) c.code = ""; return c; });
      o.tc = tcRead(); o.notes = String(o.notes || "");
      if (o.uuts[0]) { o.pcb_length = o.uuts[0].length; o.pcb_width = o.uuts[0].width; o.pcb_thickness = o.uuts[0].thickness; }
      var bad = o.discount_value < 0 || (o.discount_type === "pct" && o.discount_value > 100) || (o.discount_type === "amt" && o.discount_value > (mode === "single" ? singleTotal() : total()));
      if (bad) o.discount_value = 0;
      return q.id ? M.update("crm_quotations", q.id, o).then(function () { return q.quote_no; })
        : M.sb.from("crm_quotations").insert(o).select("id, quote_no").single().then(function (r) { if (r.error) throw r.error; return r.data.quote_no; });
    };
    if ($("q-back-top")) $("q-back-top").onclick = function () { $("q-back").click(); };
    $("q-back").onclick = function () {
      if (ro || !dirty) return leave();
      var b = this; b.disabled = true; $("q-err").textContent = "";
      autoDraft().then(function (no) { M.toast((q.id && q.status && q.status !== "Draft" ? "Changes saved" : "Saved as draft") + (no ? " – " + no : "") + ". Open it again from the list to finish."); leave(); })
        .catch(function (e) {
          b.disabled = false;
          $("q-err").innerHTML = "Could not keep it as a draft: " + esc(M.msg(e)) + ' <button class="btn sm" id="q-leave">Leave without saving</button>';
          $("q-leave").onclick = leave;
        });
    };
    if ($("q-pdf")) $("q-pdf").onclick = function () { quotePdf(l, q); };
    var read = function () {
      var v = function (id) { var x = $("q-" + id).value; return x === "" ? null : +x; };
      var tv = function (id) { var x = $("q-" + id).value.trim(); return x === "" ? null : x; };
      var o = { lead_id: l.id, model: $("q-model").value, fixture_type: $("q-fixture_type").value, cavities: $("q-cavities").value,
        uuts: cleanUuts(), test_points: tv("test_points"),
        tp_top: $("q-has-top").checked ? v("tp-top") || 0 : null, tp_bottom: $("q-has-bottom").checked ? v("tp-bottom") || 0 : null, tp_side: $("q-has-side").checked ? v("tp-side") || 0 : null, tp_na: $("q-tp-na").checked,
        wiring: $("q-wiring").value, high_amp: $("q-high_amp").value === "yes",
        high_amp_pins: $("q-high_amp").value === "yes" ? pins.filter(function (p) { return p.amps || p.qty || p.type; }).map(function (p) { return { amps: M.num(p.amps), qty: M.num(p.qty), type: p.type || "" }; }) : [],
        mech_lines: cleanAddons(mech), elec_lines: cleanAddons(elec), notes: $("q-notes").value.trim(), currency: cur, line_mode: mode, payment_terms: $("q-terms").value.trim() || DEFAULT_TERMS,
        discount_type: $("q-dtype").value, discount_value: M.num($("q-dval").value), discount_show: $("q-dshow").checked,
        tc: tcRead(), tc_close: { greet: String(close.greet || "").trim(), sign: String(close.sign || "").trim(), foot: String(close.foot || "").trim() }, delivery_weeks: wkVal(), transport_mode: $("q-tmode").value, transport_incl: $("q-tincl").value,
        lines: lines.filter(function (x) { return x.code || M.num(x.cost); }).map(function (x) { return { code: x.code || "", title: String(x.title || "").trim(), description: String(x.description || "").replace(/\s+$/, ""), hsn: String(x.hsn || "").trim(), unit: String(x.unit || "").trim() || "NOS", qty: M.num(x.qty) || 1, cost: mode === "single" ? 0 : M.num(x.cost) }; }) };
      if (mode === "single") {
        if (!o.lines.length) throw new Error("Add at least one Microhub code.");
        o.single_title = String(single.title || "").trim() || (o.lines[0] && o.lines[0].title) || ""; o.single_hsn = String(single.hsn || "").trim(); o.single_unit = String(single.unit || "").trim() || "NOS";
        o.single_qty = M.num(single.qty); o.single_rate = M.num(single.rate);
        if (!(o.single_qty > 0)) throw new Error("Enter the quantity for the single-line quotation.");
        if (!(o.single_rate > 0)) throw new Error("Enter the unit cost for the single-line quotation.");
      }
      if (o.discount_value < 0) throw new Error("Discount cannot be negative.");
      if (o.discount_type === "pct" && o.discount_value > 100) throw new Error("Discount cannot be more than 100%.");
      if (o.discount_type === "amt" && o.discount_value > (mode === "single" ? singleTotal() : total())) throw new Error("Discount cannot be more than the quotation amount.");
      if (!o.fixture_type || o.fixture_type === ADD) throw new Error("Choose the fixture type.");
      o.uuts.forEach(function (u, i) {
        var w = o.uuts.length > 1 ? "UUT " + (i + 1) : "the UUT";
        if (!u.name) throw new Error("Enter the name of " + w + ".");
        if (!u.length || !u.width) throw new Error("Enter the length and width of " + w + ".");
      });
      // UUT 1 also in the old single fields (lists, the agent, older screens); max. component height is no longer asked
      o.pcb_length = o.uuts[0].length; o.pcb_width = o.uuts[0].width; o.pcb_thickness = o.uuts[0].thickness; o.max_comp_height = null;
      ["model", "cavities"].forEach(function (k) { if (!o[k] || o[k] === ADD) throw new Error("Choose the " + { model: "model number", cavities: "cavities" }[k] + "."); });
      if (!o.tp_na && o.tp_top == null && o.tp_bottom == null && o.tp_side == null) throw new Error("Tick where the test points are (top / bottom / side) or NA.");
      if (!o.wiring || o.wiring === ADD) throw new Error("Choose the wiring.");
      if (!$("q-wk1").value.trim()) { $("q-wk1").focus(); throw new Error("Enter the delivery time in weeks (terms & conditions)."); }
      if ($("q-wk2").value.trim() && +$("q-wk2").value < +$("q-wk1").value) { $("q-wk2").focus(); throw new Error("Delivery: the second number of weeks must not be smaller than the first."); }
      if (!o.transport_mode || o.transport_mode === ADD) throw new Error("Choose the mode of transport (terms & conditions).");
      if (o.tc.some(function (r) { return !r.label; })) throw new Error("Every term needs a heading (or remove the empty one).");
      if (o.high_amp && !o.high_amp_pins.length) throw new Error("Enter the high ampere pins (ampere and number of pins).");
      if (o.lines.some(function (x) { return !x.code || x.code === ADD; })) throw new Error("Choose a Microhub code on every cost line.");
      if (o.mech_lines.concat(o.elec_lines).some(function (x) { return !x.description; })) throw new Error("Write what the add-on is on every add-on line that has a cost.");
      // short text copy for lists, the agent and older screens
      o.mech_addons = o.mech_lines.map(function (x) { return x.description + (x.qty !== 1 ? " x" + x.qty : ""); }).join("; ");
      o.elec_addons = o.elec_lines.map(function (x) { return x.description + (x.qty !== 1 ? " x" + x.qty : ""); }).join("; ");
      return o;
    };
    var save = function (status) {
      return function () {
        var o; try { o = read(); } catch (e) { $("q-err").textContent = M.msg(e); return; }
        if (status) o.status = status;
        var b = this; b.disabled = true; $("q-err").textContent = "";
        (q.id ? M.update("crm_quotations", q.id, o).then(function () { return q.id; }) : M.sb.from("crm_quotations").insert(o).select("id, quote_no").single().then(function (r) { if (r.error) throw r.error; return r.data.id; }))
          .then(function (id) {
            if (!q.id && status) return M.update("crm_quotations", id, { status: status });
          })
          .then(function () { M.toast(status === "Sent" ? "Quotation saved and marked sent." : "Quotation saved."); window.removeEventListener("beforeunload", unload); quoteList(l); })
          .catch(function (e) { $("q-err").textContent = M.msg(e); b.disabled = false; });
      };
    };
    if ($("q-save")) $("q-save").onclick = save(null);
    if ($("q-sent")) $("q-sent").onclick = save("Sent");
  }
  var logoJpg = null;
  function loadLogo() {
    if (logoJpg) return Promise.resolve(logoJpg);
    return fetch("/logo.jpg").then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(function (b) { logoJpg = { bytes: new Uint8Array(b), w: 700, h: 122 }; return logoJpg; }).catch(function () { return null; });
  }
  var wmJpg = null;
  function loadWatermark() {
    if (wmJpg) return Promise.resolve(wmJpg);
    return fetch("/watermark.jpg").then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(function (b) { wmJpg = { bytes: new Uint8Array(b), w: 700, h: 709 }; return wmJpg; }).catch(function () { return null; });
  }
  function quotePdf(l, q, view) { Promise.all([loadLogo(), loadPeople(), loadWatermark()]).then(function (r) { quotePdfDoc(l, q, r[0], r[2], view); }); }
  // the quotation as it will be printed, on the screen (no download); Edit / Download from here
  function quoteView(l, q, blob, fname) {
    var url = URL.createObjectURL(blob), w = canLeads() && q.status !== "Won" && q.status !== "Lost";
    var small = window.matchMedia && window.matchMedia("(max-width: 700px)").matches;
    M.openModal('<div class="qvhead"><h2 style="margin:0">' + esc(q.quote_no || "Quotation") + '</h2><span class="grow"></span>' +
      (w ? '<button class="btn pri" id="qv-edit">✎ Edit</button> ' : "") + '<button class="btn" id="qv-dl">⬇ Download PDF</button> <button class="btn" id="qv-back">← Back to quotations</button></div>' +
      (small ? '<p class="hint">On a phone the quotation opens in a new tab: <a href="' + url + '" target="_blank" rel="noopener">open it</a>.</p>'
        : '<iframe class="qvframe" src="' + url + '#view=FitH" title="Quotation preview"></iframe>'), { wide: true, noFocus: true });
    var done = function () { setTimeout(function () { URL.revokeObjectURL(url); }, 60000); };
    if ($("qv-edit")) $("qv-edit").onclick = function () { done(); quoteForm(l, q); };
    $("qv-dl").onclick = function () { M.saveBlob(blob, fname); };
    $("qv-back").onclick = function () { done(); quoteList(l); };
    if (small) window.open(url, "_blank");
  }
  /* ---------- quotation PDF in the Microhub format (header box, M/s, Sr / Product / HSN / Qty / Rate / Amount) ---------- */
  var COMPANY = { address: "K1/518/3, Makarpura, GIDC, Vadodara - 390010, Gujarat, India", phone: "9904353830, 8866882299", email: "info@microhubtech.com", web: "www.microhubtech.com", gstin: "24AOMPC4147E1ZA" };
  function numWords(n, usd) {
    n = Math.round(M.num(n) * 100) / 100;
    var ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
    var tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
    var two = function (x) { return x < 20 ? ones[x] : tens[Math.floor(x / 10)] + (x % 10 ? " " + ones[x % 10] : ""); };
    var three = function (x) { return (x >= 100 ? ones[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " : "") : "") + (x % 100 ? two(x % 100) : ""); };
    var whole = Math.floor(n), frac = Math.round((n - whole) * 100), parts = [];
    if (usd) {
      [[1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"]].forEach(function (u) { if (whole >= u[0]) { parts.push(three(Math.floor(whole / u[0])) + " " + u[1]); whole %= u[0]; } });
    } else {
      [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"]].forEach(function (u) { if (whole >= u[0]) { parts.push((u[0] === 1e7 ? numWords(Math.floor(whole / u[0]), false).replace(/ Only$/, "") : two(Math.floor(whole / u[0]))) + " " + u[1]); whole %= u[0]; } });
    }
    if (whole) parts.push(three(whole));
    var w = parts.join(" ") || "Zero";
    if (usd) return "US Dollars " + w + (frac ? " and Cents " + two(frac) : "") + " Only";
    return w + (frac ? " and Paise " + two(frac) : "") + " Only";
  }
  // a plain number gets " mm"; text such as "180 approx" or "1.6 to 2.0 mm" is printed as written
  function isNum(v) { return /^\s*-?\d+(\.\d+)?\s*$/.test(String(v == null ? "" : v)); }
  function mm(v) { return isNum(v) ? String(v).trim() + " mm" : String(v).trim(); }
  function leadNum(v) { var m = String(v == null ? "" : v).match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; }
  // discount: percent or direct value off the codes total
  function discAmt(sub, type, val) { sub = M.num(sub); val = M.num(val); if (!(val > 0)) return 0; return M.r2(type === "amt" ? Math.min(val, sub) : sub * Math.min(val, 100) / 100); }
  // UUTs of a quotation; older quotations kept one UUT in pcb_length / pcb_width / pcb_thickness
  function uutsOf(q) {
    if (Array.isArray(q.uuts) && q.uuts.length) return q.uuts;
    return q.pcb_length != null || q.pcb_width != null ? [{ name: "", length: q.pcb_length, width: q.pcb_width, thickness: q.pcb_thickness }] : [];
  }
  // "180 x 120 x 1.6 mm" for plain numbers, words printed as written
  function uutSize(u) {
    var has = function (v) { return v != null && String(v).trim() !== ""; };
    var p = [u.length, u.width].concat(has(u.thickness) ? [u.thickness] : []).filter(has);
    if (!p.length) return null;
    return p.every(isNum) ? p.map(function (x) { return String(x).trim(); }).join(" x ") + " mm" : p.map(mm).join(" x ");
  }
  function fixtureBullets(q) {
    var loc = [["Top", q.tp_top], ["Bottom", q.tp_bottom], ["Side", q.tp_side]].filter(function (x) { return x[1] != null; });
    var locTxt = loc.length === 1 ? loc[0][0] : loc.map(function (x) { return x[0] + (x[1] ? " (" + x[1] + ")" : ""); }).join(", ");
    // UUT 1 – name : L x W x T, UUT 2 …, then cavities, type of fixture, model number
    var uRows = uutsOf(q).map(function (u, i) { return ["UUT " + (i + 1) + (u.name ? " – " + u.name : ""), uutSize(u)]; });
    return uRows.concat([["Cavities", q.cavities], ["Type of fixture", q.fixture_type], ["Model number", q.model],
      ["Total test points", q.test_points != null ? q.test_points : null], ["Test point location", q.tp_na ? "NA" : locTxt || null], ["Wiring", q.wiring || null],
      ["High ampere pogo pins", q.high_amp ? "Yes – " + (q.high_amp_pins || []).map(function (p) { return p.qty + " pins x " + p.amps + " A" + (p.type ? " (" + p.type + ")" : ""); }).join("; ") : "No"]])
      .filter(function (x) { return x[1] != null && x[1] !== ""; }).map(function (x) { return x[0] + " : " + x[1]; });
  }
  function descPoints(t) {
    return String(t || "").split(/\n+/).map(function (x) {
      var h = x.match(/^\s*##\s*(.+)$/); if (h) return { head: h[1].trim() };
      return x.replace(/^\s*[•\-\*·]\s*/, "").trim();
    }).filter(function (x) { return typeof x === "object" ? x.head : x; });
  }
  // rows of the quotation table
  function quoteItems(q) {
    var spec = fixtureBullets(q), items = [];
    var codeLines = (q.lines || []).map(function (x) {
      var t = x.title != null ? x.title : x.description, d = x.title != null ? x.description : codeInfo(x.code).desc;
      return { code: x.code, title: (x.code ? x.code + ": " : "") + (t || codeInfo(x.code).title || ""), points: descPoints(d), hsn: x.hsn != null ? x.hsn : codeInfo(x.code).hsn, unit: x.unit || "NOS", qty: M.num(x.qty) || 1, rate: M.num(x.cost) };
    });
    // mechanical / electrical add-ons are internal only – never printed on the quotation
    if (q.line_mode === "single") {
      var pts = spec.slice();
      codeLines.forEach(function (c) { pts.push({ head: c.title }); c.points.forEach(function (p) { pts.push(p); }); });
      items.push({ title: q.single_title || (codeLines[0] && codeLines[0].title) || "PCB Test Fixture", points: pts, hsn: q.single_hsn || (codeLines[0] && codeLines[0].hsn) || "", unit: q.single_unit || "NOS", qty: M.num(q.single_qty) || 1, rate: M.num(q.single_rate) });
    } else {
      // only the Microhub codes (fixture details under the first code)
      codeLines.forEach(function (c, i) { items.push({ title: c.title, points: (i === 0 ? spec : []).concat(c.points), hsn: c.hsn, unit: c.unit, qty: c.qty, rate: c.rate }); });
    }
    items.forEach(function (it) { it.amount = M.r2(it.qty * it.rate); });
    return items;
  }
  function quotePdfDoc(l, q, lg, wm, view) {
    var doc = new M.PDFDoc({}), K = "#000000", usd = q.currency === "USD";
    // Microhub mark as a light watermark in the middle of every page (drawn first, under everything)
    var wmark = function () { if (wm) { var ww = 482.75, wh = ww * wm.h / wm.w; doc.image(wm.bytes, wm.w, wm.h, (doc.w - ww) / 2, (doc.h - wh) / 2, ww, wh); } };
    var L = 28, R = 567, W = R - L;
    var X = { sr: L, prod: L + 20, hsn: 350, qty: 400, rate: 440, amt: 500 };   // column left edges
    var num2 = function (n) { return M.num(n).toFixed(2); };
    var grp = function (n) { return M.num(n).toLocaleString(usd ? "en-US" : "en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var c = custById(l.customer_id) || {};
    var name = c.company_name || l.company || "";
    var addr = String(l.address || c.address || "").split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var city = c.city || l.city || "", joined = addr.join(" ").toLowerCase();
    if (c.pincode && joined.indexOf(String(c.pincode)) < 0) addr.push((city ? city + " - " : "") + c.pincode + (c.state && joined.indexOf(c.state.toLowerCase()) < 0 ? ", " + c.state : ""));
    else if (city && joined.indexOf(city.toLowerCase()) < 0) addr.push([city, c.state].filter(Boolean).join(", "));
    if (!addr.length && l.country) addr.push(l.country);
    var gst = l.gst_number || c.gst_number || "URP";
    var qd = q.quote_date || String(q.created_at || M.today()).slice(0, 10);
    var dstr = qd.slice(8, 10) + "/" + qd.slice(5, 7) + "/" + qd.slice(0, 4);
    var items = quoteItems(q), sub = M.r2(items.reduce(function (s, it) { return s + it.amount; }, 0));
    var disc = discAmt(sub, q.discount_type, q.discount_value), grand = M.r2(sub - disc), showDisc = disc > 0 && q.discount_show !== false;
    if (disc > 0 && !showDisc) {
      // discount not shown: lower every rate in the same ratio so the lines add up to the final total
      var f = grand / sub, acc = 0;
      items.forEach(function (it, i) {
        var qty = M.num(it.qty) || 1;
        if (i < items.length - 1) { it.rate = M.r2(it.rate * f); it.amount = M.r2(qty * it.rate); acc += it.amount; }
        else { it.amount = M.r2(grand - acc); it.rate = M.r2(it.amount / qty); }
      });
    }
    var words = numWords(grand, usd);
    var terms = "Payments Terms : " + (q.payment_terms || DEFAULT_TERMS);  // as on the Microhub format
    var addrW = [];
    addr.forEach(function (a) { doc.wrap(a, 8.5, W - 60).forEach(function (x) { addrW.push(x); }); });
    var FOOT_H = 86, FOOT_Y = doc.h - 28 - FOOT_H;
    var bodyTop, bodyBottom = FOOT_Y - 8, y, running = 0;
    var header = function () {
      wmark();
      doc.text(doc.w / 2, 22, "QUOTATION", { size: 10, bold: true, color: K, align: "center" });
      doc.text(R, 22, "Original", { size: 7.5, bold: true, color: K, align: "right" });
      var top = 30, hh = 98, split = 370;
      doc.rect(L, top, W, hh, { stroke: K, width: 0.8 });
      doc.line(split, top, split, top + hh, { color: K, width: 0.8 });
      if (lg) { var lw = 280, lh = lw * lg.h / lg.w; doc.image(lg.bytes, lg.w, lg.h, L + (split - L - lw) / 2, top + 4, lw, lh); }
      var cx = L + (split - L) / 2;
      doc.text(cx, top + 66, COMPANY.address, { size: 7.5, color: K, align: "center" });
      doc.text(cx, top + 78, "M : " + COMPANY.phone + " Email : " + COMPANY.email, { size: 7.5, color: K, align: "center" });
      doc.text(cx, top + 90, COMPANY.web, { size: 7.5, color: K, align: "center" });
      [[top + 22, "Quot. No.", q.quote_no], [top + 56, "Date", dstr], [top + 84, "GSTIN No.", COMPANY.gstin]].forEach(function (r) {
        doc.text(split + 8, r[0], r[1], { size: 9.5, bold: true, color: K }); doc.text(split + 64, r[0], ":  " + r[2], { size: 9.5, bold: true, color: K });
      });
      doc.line(split, top + 34, R, top + 34, { color: K, width: 0.6 }); doc.line(split, top + 66, R, top + 66, { color: K, width: 0.6 });
      // customer
      var cy = top + hh, ch = 25 + addrW.length * 11.5 + 14;
      doc.rect(L, cy, W, ch, { stroke: K, width: 0.8 });
      doc.text(L + 8, cy + 15, "M/s :", { size: 10.5, bold: true, color: K }); doc.text(L + 42, cy + 15, name, { size: 10.5, bold: true, color: K, maxWidth: W - 52 });
      addrW.forEach(function (a, i) { doc.text(L + 42, cy + 30 + i * 11.5, a, { size: 8.5, color: K }); });
      doc.text(L + 8, cy + ch - 5, "GSTIN : " + gst, { size: 7.5, color: K });
      // table header
      var th = cy + ch;
      doc.rect(L, th, W, 22, { stroke: K, width: 0.8 });
      [["Sr\nNo", X.sr, X.prod], ["Product Name", X.prod, X.hsn], ["HSN/SAC\nCode", X.hsn, X.qty], ["Qty", X.qty, X.rate], ["Rate", X.rate, X.amt], ["Amount", X.amt, R]].forEach(function (h) {
        var ls = h[0].split("\n"), mid = (h[1] + h[2]) / 2;
        ls.forEach(function (t, i) { doc.text(mid, th + (ls.length > 1 ? 9 + i * 8 : 13.5), t, { size: 6.8, bold: true, color: K, align: "center" }); });
      });
      bodyTop = th + 22; y = bodyTop + 14;
    };
    var frame = function (last) {
      // column lines down to the footer, a closing row, then the footer box
      [X.prod, X.hsn, X.qty, X.rate, X.amt].forEach(function (x) { doc.line(x, bodyTop - 22, x, FOOT_Y, { color: K, width: 0.6 }); });
      doc.line(L, bodyTop - 22, L, FOOT_Y, { color: K, width: 0.8 }); doc.line(R, bodyTop - 22, R, FOOT_Y, { color: K, width: 0.8 });
      doc.line(L, FOOT_Y - 10, R, FOOT_Y - 10, { color: K, width: 0.6 });
      doc.rect(L, FOOT_Y, W, FOOT_H, { stroke: K, width: 0.8 });
      var sx = 412;
      doc.line(sx, FOOT_Y, sx, FOOT_Y + FOOT_H, { color: K, width: 0.6 });
      doc.line(sx, FOOT_Y + 20, R, FOOT_Y + 20, { color: K, width: 0.6 }); doc.line(L, FOOT_Y + 60, R, FOOT_Y + 60, { color: K, width: 0.6 });
      doc.wrap(terms, 7, sx - L - 10).slice(0, 4).forEach(function (t, i) { doc.text(L + 4, FOOT_Y + 12 + i * 9, t, { size: 7, color: K }); });
      doc.text(sx + 4, FOOT_Y + 13, "Sub Total", { size: 7.5, bold: true, color: K }); doc.text(R - 4, FOOT_Y + 13, num2(running), { size: 8, bold: true, color: K, align: "right" });
      doc.text(L + 4, FOOT_Y + 77, "Bill Amount :", { size: 8, bold: true, color: K });
      doc.text(L + 8 + doc.width("Bill Amount :", 8, true), FOOT_Y + 77, words, { size: 8, italic: true, color: K, maxWidth: sx - L - 70 });
      if (last && showDisc) {
        doc.text(sx + 4, FOOT_Y + 34, "Discount" + (q.discount_type === "pct" ? " (" + num2(q.discount_value).replace(/\.00$/, "") + "%)" : ""), { size: 7.5, bold: true, color: K });
        doc.text(R - 4, FOOT_Y + 34, "- " + num2(disc), { size: 8, bold: true, color: K, align: "right" });
        doc.line(sx, FOOT_Y + 42, R, FOOT_Y + 42, { color: K, width: 0.4 });
        doc.text(sx + 4, FOOT_Y + 54, "Amount after discount", { size: 7.2, color: K }); doc.text(R - 4, FOOT_Y + 54, num2(grand), { size: 8, color: K, align: "right" });
      }
      if (last) { doc.text(sx + 4, FOOT_Y + 77, "Total", { size: 7.5, bold: true, color: K }); doc.text(R - 4, FOOT_Y + 77, (usd ? "USD " : "") + grp(grand), { size: 8.5, bold: true, color: K, align: "right" }); }
    };
    var newPage = function () { frame(false); doc.addPage(); header(); };
    // last page: Terms and Conditions table, then the closing block
    function tcPage() {
      var rows = (q.tc && q.tc.length ? q.tc : tcDefault()).filter(function (r) { return r.label || r.text; });
      var RED = "#8B1A1A", LC = 135, LX = L + LC, TW = R - LX - 12, ty;
      var start = function (more) {
        doc.addPage(); wmark();
        doc.text(R, 22, "Ref : " + (q.quote_no || ""), { size: 7.5, color: K, align: "right" });
        doc.text(doc.w / 2, 50, "Terms and Conditions" + (more ? " (continued)" : ""), { size: 13, bold: true, color: RED, align: "center" });
        ty = 66;
      };
      start(false);
      rows.forEach(function (r) {
        var txt = tcFill(r.text, q), paras = txt.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean), bul = paras.length > 1, ls = [];
        paras.forEach(function (p) { doc.wrap(p, 8.5, TW - (bul ? 12 : 0)).forEach(function (t, i) { ls.push({ t: t, b: bul && i === 0, ind: bul }); }); });
        var rh = Math.max(36, ls.length * 11.5 + 18);
        if (ty + rh > doc.h - 60) start(true);
        doc.rect(L, ty, W, rh, { stroke: K, width: 0.7 });
        doc.line(LX, ty, LX, ty + rh, { color: K, width: 0.7 });
        var ll = doc.wrap(r.label, 8.5, LC - 10, true);
        ll.forEach(function (t, i) { doc.text(L + LC / 2, ty + rh / 2 + 3 - (ll.length - 1) * 5.5 + i * 11, t, { size: 8.5, bold: true, color: K, align: "center" }); });
        var y0 = ty + (rh - ls.length * 11.5) / 2 + 8.5;
        ls.forEach(function (x, i) { doc.text(LX + 6 + (x.ind ? 12 : 0), y0 + i * 11.5, x.t, { size: 8.5, color: K }); if (x.b) doc.text(LX + 8, y0 + i * 11.5, "\u2022", { size: 8.5, color: K }); });
        ty += rh;
      });
      // closing: greeting, two empty lines, signature (right); footer pinned to the bottom of the page
      var cl = q.tc_close ? Object.assign({}, CLOSE_FALLBACK, q.tc_close) : closeDefault(), lines = function (t) { return String(t || "").split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean); };
      var sg = lines(cl.sign), ft = lines(cl.foot), fh = ft.length * 12, fy = doc.h - 30 - fh;
      if (ty + 22 + 2 * 15 + 15 + sg.length * 15 + 20 > fy) start(true);
      ty += 26;
      if (String(cl.greet || "").trim()) doc.text(doc.w / 2, ty, String(cl.greet).trim(), { size: 11, bold: true, color: K, align: "center" });
      ty += 15 * 3;
      sg.forEach(function (t, i) { doc.text(R - 6, ty + i * 15, t, { size: 10.5, bold: true, color: K, align: "right" }); });
      ft.forEach(function (t, i) { doc.text(doc.w / 2, fy + 9 + i * 12, t, { size: 8.5, color: /^www\.|^https?:/i.test(t) ? "#1F4E9C" : K, align: "center" }); });
    }
    header();
    var PW = X.hsn - X.prod - 10, LH = 12.4;
    items.forEach(function (it, n) {
      var tl = doc.wrap(it.title, 7.8, PW, true);
      if (y + tl.length * LH + LH > bodyBottom) newPage();
      doc.text(X.sr + 10, y, String(n + 1), { size: 7.8, color: K, align: "center" });
      tl.forEach(function (t, i) { doc.text(X.prod + 3, y + i * LH, t, { size: 7.8, bold: true, color: K }); });
      doc.text((X.hsn + X.qty) / 2, y, it.hsn || "", { size: 7.2, color: K, align: "center" });
      doc.text(X.rate - 4, y, num2(it.qty), { size: 7.8, color: K, align: "right" });
      doc.text(X.amt - 4, y, num2(it.rate), { size: 7.8, color: K, align: "right" });
      doc.text(R - 3, y, num2(it.amount), { size: 7.8, color: K, align: "right" });
      running += it.amount;
      y += tl.length * LH + 4;
      it.points.forEach(function (p) {
        var head = typeof p === "object", ls = doc.wrap(head ? p.head : p, 7.4, PW - 10, head);
        if (head) y += 3;
        ls.forEach(function (t, i) {
          if (y > bodyBottom) newPage();
          if (head) doc.text(X.prod + 3, y, t, { size: 7.4, bold: true, color: K });
          else doc.text(X.prod + (i ? 9 : 3), y, (i ? "" : "\u2022 ") + t, { size: 7.4, color: K });
          y += LH;
        });
      });
      y += 10;
    });
    frame(true);
    tcPage();
    var fname = M.safeName((q.quote_no || "quotation") + " " + name) + ".pdf";
    if (view) return quoteView(l, q, doc.blob(), fname);
    M.saveBlob(doc.blob(), fname);
  }

  function loadTimeline(l) {
    fillLeadPhotos(l);
    loadQuotes(l.id).then(function (qs) {
      if (!$("crm-quotes")) return;
      $("crm-quotes").innerHTML = quoteSummaryHtml(qs) + '<button class="btn sm" id="crm-openq" style="margin-top:6px">📄 ' + (qs.length ? "Open quotations" : "Make a quotation") + "</button>";
      $("crm-openq").onclick = function () { quoteList(l); };
    }).catch(function () { if ($("crm-quotes")) $("crm-quotes").innerHTML = ""; });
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
      { key: "stage", label: "Change stage to", type: "select", options: function () { return names("stage"); }, blank: "(no change)" },
      { key: "temperature", label: "Change lead type to", type: "select", options: function () { return names("temperature"); }, blank: "(no change)" },
      { key: "next_followup", label: "Next follow-up", type: "date" }];
    M.modalForm("<h2>Update: " + esc(l.company) + '</h2><div class="sub">' + esc(l.lead_no) + " &middot; now " + esc(l.stage) + " / " + esc(l.temperature) + "</div>" + M.formHtml(f, {}, "u-"), "Save update", function () {
      var o = M.readForm(f, "u-");
      o.lead_id = l.id; o.stage = o.stage || null; o.temperature = o.temperature || null;
      return M.insert("crm_lead_updates", o).then(function () { M.toast("Update saved."); if (after) after(); });
    });
  }

  /* ---------- tabs ---------- */
  // performance per person (engineer or sales person)
  function perf(key, rows) {
    var g = {}, today = M.today();
    (rows || scope(leads)).forEach(function (l) {
      var k = l[key] || "(not set)";
      var x = g[k] || (g[k] = { name: k, total: 0, live: 0, hot: 0, overdue: 0, liveV: 0, expV: 0, won: 0, wonV: 0, lost: 0, ageSum: 0 });
      x.total++;
      if (OPEN(l)) {
        x.live++; x.liveV += M.num(l.approx_value); x.expV += expected(l);
        if (l.temperature === "Hot") x.hot++;
        if (l.next_followup && l.next_followup < today) x.overdue++;
        x.ageSum += Math.max(0, Math.round((Date.parse(today) - Date.parse(l.lead_date)) / 86400000));
      }
      if (l.stage === "Won") { x.won++; x.wonV += M.num(l.approx_value); }
      if (l.stage === "Lost") x.lost++;
    });
    return Object.keys(g).map(function (k) {
      var x = g[k], closed = x.won + x.lost;
      x.rate = closed ? Math.round(x.won * 100 / closed) : null; x.age = x.live ? Math.round(x.ageSum / x.live) : 0; return x;
    }).sort(function (a, b) { return b.live - a.live || b.total - a.total; });
  }
  function loadBar(v, max, color) {
    var w = max ? Math.round(v * 100 / max) : 0;
    return '<div style="display:flex;align-items:center;gap:6px"><div style="flex:1;min-width:70px;height:9px;background:var(--hover);border-radius:6px;overflow:hidden"><div style="width:' + w + "%;height:100%;background:" + color + '"></div></div><b>' + v + "</b></div>";
  }
  function leadList(title, rows) {
    M.openModal("<h2>" + esc(title) + '</h2><div class="sub">' + rows.length + " lead(s)" + (seeMoney() ? " · live value " + M.money(rows.filter(OPEN).reduce(function (s, l) { return s + M.num(l.approx_value); }, 0)) : "") + ' · click a lead to open it</div><div id="ll-t"></div><div class="foot"><button class="btn pri" id="ll-close">Close</button></div>', { wide: true, noFocus: true });
    $("ll-close").onclick = M.closeModal;
    M.table($("ll-t"), {
      columns: [{ key: "lead_no", label: "Lead" }, { key: "lead_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.lead_date)); }, text: function (l) { return l.lead_date; } },
        { key: "company", label: "Company" }, { key: "country", label: "Country" }, { key: "sales_person", label: "Sales person" }, { key: "handled_by", label: "Engineer" },
        { key: "product_name", label: "Product / system" },
        { key: "approx_value", label: "Value", num: true, money: true, fmt: function (l) { return M.money(l.approx_value); } },
        { key: "temperature", label: "Type", fmt: function (l) { return M.pill(l.temperature, TEMP_KIND[l.temperature]); } },
        { key: "stage", label: "Stage", fmt: function (l) { return M.pill(l.stage, STAGE_KIND[l.stage]); } }],
      rows: rows, empty: "No leads.",
      actions: function () { return M.actBtn("view", "Open"); }, on: { view: function (l) { openLead(l, function () { leadList(title, rows); }); } }
    });
    document.querySelectorAll("#ll-t tbody tr").forEach(function (tr, i) { tr.style.cursor = "pointer"; tr.addEventListener("click", function (e) { if (e.target.closest("button")) return; var b = tr.querySelector("button[data-act=view]"); if (b) b.click(); }); });
  }
  function openLead(l, back) {
    M.openModal("<h2>" + esc(l.company) + "</h2>" + leadView(l) + '<div class="foot">' + (back ? '<button class="btn" id="ol-back">← Back to list</button>' : "") + '<button class="btn pri" id="ol-close">Close</button></div>', { wide: true, noFocus: true });
    loadTimeline(l);
    if ($("crm-addupd")) $("crm-addupd").onclick = function () { updateModal(l, function () { A.show(A.cur, true); }); };
    $("ol-close").onclick = M.closeModal;
    if ($("ol-back")) $("ol-back").onclick = back;
  }
  function dash(el) {
    return Promise.all([loadLeads(), loadProducts()]).then(function () {
      var leads = scope(allLeads()), today = M.today(), open = leads.filter(OPEN);
      var won = leads.filter(function (l) { return l.stage === "Won"; }), lost = leads.filter(function (l) { return l.stage === "Lost"; });
      var sum = function (a) { return a.reduce(function (s, l) { return s + M.num(l.approx_value); }, 0); };
      var due = open.filter(function (l) { return l.next_followup && l.next_followup <= today; });
      var expV = open.reduce(function (s, l) { return s + expected(l); }, 0);
      var rate = won.length + lost.length ? Math.round(won.length * 100 / (won.length + lost.length)) : 0;
      el.innerHTML = scopeNote() + '<div id="crm-counts"></div>' +
        '<div class="card"><h3>🎯 Inquiries worth working on now</h3><p class="hint" style="margin-top:0">Live inquiries ranked by value × chance to win (chance comes from the stage, raised for Hot and lowered for Cold). Click a row to open it.</p><div id="c-focus"></div></div>' +
        '<div class="grid gap">' +
        '<div class="card"><h3>Quotation sent vs inquiries</h3><div id="c-quote"></div></div>' +
        '<div class="card"><h3>Inquiries by sales person</h3><div id="c-sales"></div></div>' +
        '<div class="card"><h3>Live inquiries per engineer (load)</h3><div id="c-eng"></div></div>' +
        '<div class="card"><h3>All inquiries by engineer</h3><div id="c-eng-all"></div></div>' +
        '<div class="card"><h3>Inquiries by country</h3><div id="c-country"></div></div>' +
        '<div class="card"><h3>Hot / medium / cold (live)</h3><div id="c-temp"></div></div>' +
        '<div class="card"><h3>Leads by stage</h3><div id="c-stage"></div></div>' +
        '<div class="card"><h3>Leads by source</h3><div id="c-src"></div></div>' +
        '<div class="card"><h3>Leads entered by</h3><div id="c-entby"></div></div>' +
        (seeMoney() ? '<div class="card"><h3>Live value by product / system (₹)</h3><div id="c-prod"></div></div>' : "") + "</div>" +
        '<div class="card gap"><h3>👷 Engineer workload &amp; performance</h3><div id="c-engp"></div></div>' +
        '<div class="card gap"><h3>🤝 Sales person performance</h3><div id="c-salesp"></div></div>' +
        '<div class="card gap"><h3>Follow-ups due (' + due.length + ")</h3><div id=\"c-due\"></div></div>";
      var quoted = leads.filter(quoteSent).length;
      M.counts("crm-counts", [
        { label: seeAll() ? "Total inquiries" : "My inquiries", value: leads.length, cls: "g1" },
        { label: "Inquiries quoted (of " + leads.length + ")", value: quoted, cls: "g2", sub: "Quotations sent: " + leads.reduce(function (n, l) { var q = qstat[l.id]; return n + (q ? q.list.length : 0); }, 0) + " · PO received: " + leads.filter(poGot).length },
        { label: "Live inquiries", value: open.length, cls: "g1" }, { label: "Hot live", value: open.filter(function (l) { return l.temperature === "Hot"; }).length, cls: "g4" },
        { label: "Follow-ups overdue", value: open.filter(function (l) { return l.next_followup && l.next_followup < today; }).length, cls: "g3" },
        { label: "Win rate", value: rate + "%", cls: "g6" }].concat(seeAll() ? [] : [
        { label: "My quoted value", value: quotedTotals(leads.filter(OPEN)), cls: "g5", sub: "last quotation of each of my live leads" }]).concat(seeMoney() ? [
        { label: "Live pipeline", value: M.money(sum(open)), cls: "g5" },
        { label: "Won value", value: M.money(sum(won)), cls: "g2" }] : []));
      var focus = open.slice().sort(function (a, b) { return expected(b) - expected(a) || (a.next_followup || "9").localeCompare(b.next_followup || "9"); }).slice(0, 10);
      M.table($("c-focus"), {
        columns: [{ key: "lead_no", label: "Lead" }, { key: "company", label: "Company" }, { key: "country", label: "Country" },
          { key: "handled_by", label: "Engineer" }, { key: "sales_person", label: "Sales person" },
          { key: "approx_value", label: "Value", num: true, money: true, fmt: function (l) { return M.money(l.approx_value); } },
          { key: "qstat", label: "Quotation", fmt: qPill },
          { key: "chance", label: "Chance", num: true, fmt: function (l) { return winChance(l) + "%"; }, sort: winChance },
          { key: "why", label: "Why now", fmt: function (l) {
            var c = [];
            if (l.temperature === "Hot") c.push(M.pill("Hot", "bad"));
            if (l.stage === "Negotiation" || l.stage === "Quotation Sent") c.push(M.pill(l.stage, "brand"));
            if (l.next_followup && l.next_followup < today) c.push(M.pill("Follow-up overdue", "warn"));
            else if (l.next_followup === today) c.push(M.pill("Follow-up today", "warn"));
            return c.join(" "); } }],
        rows: focus, empty: "No live inquiries.",
        actions: function () { return M.actBtn("view", "Open"); }, on: { view: function (l) { openLead(l); } }
      });
      var group = function (rows, key) { return M.groupSum(rows, function (l) { return l[key] || "(not set)"; }); };
      var keyOf = function (key) { return function (l) { return key === "product" ? productName(l) || "(not set)" : key === "qstat" ? qLabel(l) : l[key] || "(not set)"; }; };
      // hover: numbers behind a slice; click: the leads in it
      var seg = function (rows, key, title, extra) {
        var kf = keyOf(key);
        return Object.assign({
          tip: function (label) {
            var l = rows.filter(function (x) { return kf(x) === label; }), live = l.filter(OPEN);
            var who = function (k, t) { if (k === key) return ""; var g = M.groupSum(l, function (x) { return x[k] || "(not set)"; }).slice(0, 3); return g.length ? "<tr><td>" + t + "</td><td>" + g.map(function (x) { return esc(x.label) + " (" + x.value + ")"; }).join(", ") + "</td></tr>" : ""; };
            return "<table><tr><td>Leads</td><td><b>" + l.length + "</b> · live " + live.length + "</td></tr><tr><td>Won / Lost</td><td>" + l.filter(function (x) { return x.stage === "Won"; }).length + " / " + l.filter(function (x) { return x.stage === "Lost"; }).length +
              "</td></tr>" + (seeMoney() ? "<tr><td>Live value</td><td>" + M.money(sum(live)) + "</td></tr>" : "") + who("handled_by", "Engineer") + who("sales_person", "Sales") + "</table>";
          },
          onClick: function (label) { leadList(title + ": " + label, rows.filter(function (x) { return kf(x) === label; })); }
        }, extra || {});
      };
      M.pie("c-quote", M.groupSum(leads, qLabel), seg(leads, "qstat", "Inquiries", { donut: true, centerLabel: "inquiries", colors: { "PO received": "#16a34a", "Quotation sent": "#eab308", "Quotation pending": "#f97316" } }));
      M.pie("c-sales", group(leads, "sales_person"), seg(leads, "sales_person", "Sales person", { donut: true, centerLabel: "inquiries" }));
      M.bars("c-eng", group(open, "handled_by"), seg(open, "handled_by", "Live inquiries of engineer"));
      M.pie("c-eng-all", group(leads, "handled_by"), seg(leads, "handled_by", "Engineer"));
      M.pie("c-country", group(leads, "country"), seg(leads, "country", "Country"));
      M.pie("c-temp", M.groupSum(open, function (l) { return l.temperature; }), seg(open, "temperature", "Live leads", { colors: TEMP_COLORS }));
      M.pie("c-stage", M.groupSum(leads, function (l) { return l.stage; }), seg(leads, "stage", "Stage", { donut: true, centerLabel: "leads" }));
      M.pie("c-src", M.groupSum(leads, function (l) { return l.source; }), seg(leads, "source", "Source"));
      M.pie("c-entby", group(leads, "entered_by"), seg(leads, "entered_by", "Entered by", { donut: true, centerLabel: "leads" }));
      if (seeMoney()) M.bars("c-prod", M.groupSum(open, productName, function (l) { return l.approx_value; }), seg(open, "product", "Live leads for", { fmt: M.money, noPct: true }));
      var ep = perf("handled_by"), maxE = Math.max.apply(null, ep.map(function (x) { return x.live; }).concat([0]));
      var minE = ep.length > 1 ? Math.min.apply(null, ep.filter(function (x) { return x.name !== "(not set)"; }).map(function (x) { return x.live; })) : -1;
      M.table($("c-engp"), {
        columns: [{ key: "name", label: "Engineer", fmt: function (x) { return "<b>" + esc(x.name) + "</b>" + (ep.length > 1 && x.live === maxE && maxE > 0 ? " " + M.pill("highest load", "bad") : ep.length > 1 && x.live === minE && x.name !== "(not set)" ? " " + M.pill("lowest load", "info") : ""); }, text: function (x) { return x.name; } },
          { key: "live", label: "Live (load)", num: true, fmt: function (x) { return loadBar(x.live, maxE, "#4f46e5"); } },
          { key: "hot", label: "Hot live", num: true }, { key: "overdue", label: "Overdue follow-ups", num: true, fmt: function (x) { return x.overdue ? '<b style="color:var(--bad)">' + x.overdue + "</b>" : "0"; } },
          { key: "age", label: "Avg days open", num: true },
          { key: "liveV", label: "Live value", num: true, money: true, fmt: function (x) { return M.money(x.liveV); } },
          { key: "total", label: "Total handled", num: true }, { key: "won", label: "Won", num: true }, { key: "lost", label: "Lost", num: true },
          { key: "rate", label: "Win rate", num: true, fmt: function (x) { return x.rate == null ? "—" : x.rate + "%"; }, sort: function (x) { return x.rate == null ? -1 : x.rate; } },
          { key: "wonV", label: "Won value", num: true, money: true, fmt: function (x) { return M.money(x.wonV); } }].filter(function (c) { return !c.money || seeMoney(); }),
        rows: ep, empty: "No inquiries yet."
      });
      var sp = perf("sales_person"), maxS = Math.max.apply(null, sp.map(function (x) { return x.total; }).concat([0]));
      M.table($("c-salesp"), {
        columns: [{ key: "name", label: "Sales person", fmt: function (x) { return "<b>" + esc(x.name) + "</b>"; }, text: function (x) { return x.name; } },
          { key: "total", label: "Inquiries brought", num: true, fmt: function (x) { return loadBar(x.total, maxS, "#0891b2"); } },
          { key: "live", label: "Live", num: true }, { key: "liveV", label: "Live value", num: true, money: true, fmt: function (x) { return M.money(x.liveV); } },
          { key: "won", label: "Won", num: true }, { key: "lost", label: "Lost", num: true },
          { key: "rate", label: "Win rate", num: true, fmt: function (x) { return x.rate == null ? "—" : x.rate + "%"; }, sort: function (x) { return x.rate == null ? -1 : x.rate; } },
          { key: "wonV", label: "Won value", num: true, money: true, fmt: function (x) { return M.money(x.wonV); } }].filter(function (c) { return !c.money || seeMoney(); }),
        rows: sp.sort(function (a, b) { return b.wonV - a.wonV || b.total - a.total; }), empty: "No inquiries yet."
      });
      M.table($("c-due"), {
        columns: [{ key: "next_followup", label: "Follow-up", fmt: function (l) { return esc(M.fmtDate(l.next_followup)); } },
          { key: "company", label: "Company" }, { key: "handled_by", label: "Engineer" }, { key: "sales_person", label: "Sales person" }, { key: "product_name", label: "Product / system" },
          { key: "temperature", label: "Type", fmt: function (l) { return M.pill(l.temperature, TEMP_KIND[l.temperature]); } }, { key: "stage", label: "Stage" }],
        rows: due, empty: "No follow-ups due today."
      });
    });
  }

  function newLead(el) {
    if (!A.canWrite()) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    return Promise.all([loadProducts(), loadPeople(), loadLeads().catch(function () { leads = []; })]).then(function () {
      var f = leadFields();
      el.innerHTML = '<div class="card"><div class="bar"><h3 style="margin:0">New lead</h3><span class="grow"></span><button class="btn sm" id="nl-people">✎ Edit dropdown lists</button></div>' + M.formHtml(f, {}, "nl-") +
        '<div class="err" id="nl-err"></div><div class="foot"><button class="btn pri" id="nl-go">Save lead</button></div></div>' +
        '<div class="card gap"><h3>Recently added</h3><div id="nl-recent"></div></div>';
      wireLists("nl-");
      var nlPh = photoPicker("nl-", []);
      wireProductSelect("nl-");
      wireProductPick("nl-");
      $("nl-people").onclick = function () {
        peopleModal(function () {
          var map = { country: "country", sales_person: "sales", handled_by: "engineer", source: "source", interest: "interest", temperature: "temperature", stage: "stage" };
          var dflt = { country: "India", sales_person: A.me.name, handled_by: A.me.name, interest: "Product", temperature: "Medium", stage: "New" };
          Object.keys(map).forEach(function (k) { var v = $("nl-" + k).value; wireList("nl-", k, map[k], v && v !== ADD ? v : null, dflt[k] || null); });
        });
      };
      function recent() {
        M.table($("nl-recent"), {
          columns: [{ key: "lead_no", label: "Lead" }, { key: "lead_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.lead_date)); } },
            { key: "company", label: "Company" }, { key: "product_name", label: "Product / system" },
            { key: "approx_value", label: "Value", num: true, money: true, fmt: function (l) { return M.money(l.approx_value); } },
            { key: "temperature", label: "Type", fmt: function (l) { return M.pill(l.temperature, TEMP_KIND[l.temperature]); } }],
          rows: leads.slice(0, 10), empty: "No leads yet."
        });
      }
      recent();
      $("nl-go").onclick = function () {
        var b = this; b.disabled = true; $("nl-err").textContent = "";
        Promise.resolve().then(function () { var o = prepLead(M.readForm(f, "nl-")); return nlPh.save().then(function (ps) { o.photos = ps; return M.insert("crm_leads", o); }); })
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
        // light red = hot lead without a quotation yet (action needed); after the quotation it is a follow-up
        rowClass: function (l) { return l.temperature === "Hot" && isOpen(l) && !quoteSent(l) ? "hotrow" : ""; }, headFilters: true,
        canAdd: canLeads(), canEdit: canLeads(), canDelete: A.isPortalAdmin(),
        search: function (l) { return [l.lead_no, l.customer_prefix, l.company, l.project_name, l.contact_name, l.phone, l.email, l.city, l.country, l.sales_person, l.handled_by, l.entered_by, l.product_name, l.requirement].join(" "); },
        filters: [
          { key: "company", label: "Company", options: function (rows) { return M.uniq(rows.map(function (l) { return l.company; })).sort(function (a, b) { return String(a).localeCompare(String(b)); }); } },
          { key: "segment", label: "Segment", options: function (rows) { return M.uniq(rows.map(function (l) { var c = custById(l.customer_id); return c && c.segment; }).filter(Boolean)); }, match: function (l, v) { var c = custById(l.customer_id); return !!c && c.segment === v; } },
          { key: "handled_by", label: "Engineer", options: function (rows) { return M.uniq(rows.map(function (l) { return l.handled_by; })); } },
          { key: "sales_person", label: "Sales person", options: function (rows) { return M.uniq(rows.map(function (l) { return l.sales_person; })); } },
          { key: "entered_by", col: "handled_by", label: "Entered by", options: function (rows) { return M.uniq(rows.map(function (l) { return l.entered_by; })); } },
          { key: "country", label: "Country", options: function (rows) { return M.uniq(rows.map(function (l) { return l.country; })); } },
          { key: "product_name", label: "Product", options: function (rows) { return M.uniq(rows.map(productName)); } },
          { key: "approx_value", label: "Price", money: true, options: BANDS, match: function (l, v) { return inBand(l.approx_value, v); } },
          { key: "temperature", col: "lead_no", label: "Type", options: function (rows) { return M.uniq(names("temperature").concat(rows.map(function (l) { return l.temperature; }))); } },
          { key: "source", label: "Source", options: function (rows) { return M.uniq(names("source").concat(rows.map(function (l) { return l.source; }))); } },
          { key: "stage", label: "Stage", options: function (rows) { return M.uniq(names("stage").concat(rows.map(function (l) { return l.stage; }))); } },
          { key: "interest", label: "Product/System", options: function (rows) { return M.uniq(names("interest").concat(rows.map(function (l) { return l.interest; }))); } },
          { key: "qstat", col: "qval", label: "Quotation", options: ["Quotation pending", "Quotation sent", "PO received"], match: function (l, v) { return qLabel(l) === v; } },
          { key: "next_followup", col: "lead_date", label: "Follow-up", options: ["Overdue", "Today", "Next 7 days", "No follow-up date"], match: function (l, v) {
            if (!isOpen(l)) return false;
            var f = l.next_followup ? String(l.next_followup).slice(0, 10) : "", t = M.today(), wk = M.ymd(new Date(Date.now() + 7 * 86400000));
            return v === "Overdue" ? !!f && f < t : v === "Today" ? f === t : v === "Next 7 days" ? !!f && f > t && f <= wk : !f; } },
          { key: "age", label: "Age", options: ["0–7 days", "8–15 days", "16–30 days", "30+ days", "No quotation after 7 days"], match: function (l, v) {
            var d = daysSince(l.lead_date); if (d == null) return false;
            if (v === "No quotation after 7 days") return isOpen(l) && !quoteSent(l) && d > AGE_WARN;
            return v === "0–7 days" ? d <= 7 : v === "8–15 days" ? d >= 8 && d <= 15 : v === "16–30 days" ? d >= 16 && d <= 30 : d > 30; } }],
        // front: only what is needed to pick the lead; everything else is in View (and in the Excel export)
        columns: [
          { key: "lead_no", label: "Lead", fmt: function (l) { return hotDot(l) + esc(l.lead_no || ""); }, text: function (l) { return l.lead_no; } },
          { key: "lead_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.lead_date)); }, text: function (l) { return l.lead_date; } },
          { key: "age", label: "Age", fmt: function (l) { return ageInfo(l).html; }, text: function (l) { return ageInfo(l).text; }, sort: function (l) { return daysSince(l.lead_date) || 0; } },
          { key: "company", label: "Company", fmt: function (l) { return pfxBadge(l.customer_prefix) + '<b class="clip co" title="' + esc(l.company || "") + '">' + esc(l.company || "") + "</b>"; }, text: function (l) { return (l.customer_prefix ? l.customer_prefix + " – " : "") + (l.company || ""); }, sort: function (l) { return (l.company || "").toLowerCase(); } },
          { key: "project_name", label: "Project name", fmt: function (l) { return l.project_name ? '<span class="clip" title="' + esc(l.project_name) + '">' + esc(l.project_name) + "</span>" : '<span class="hint">–</span>'; }, text: function (l) { return l.project_name || ""; } },
          { key: "handled_by", label: "Engineer / entered by", fmt: function (l) { return (l.handled_by ? "👷 " + esc(l.handled_by) : '<span class="hint">👷 –</span>') + (l.entered_by ? '<div class="entby" title="Lead entered by ' + esc(l.entered_by) + '">✍ ' + esc(l.entered_by) + "</div>" : ""); }, text: function (l) { return l.handled_by || ""; } },
          { key: "stage", label: "Stage", fmt: function (l) { return M.pill(l.stage, STAGE_KIND[l.stage]); } },
          { key: "qval", label: "Quote value", cls: "qcol", fmt: quoteValHtml, text: function (l) { var q = lastQuote(l); return q ? M.num(q.total) : ""; }, sort: function (l) { var q = lastQuote(l); return q ? M.num(q.total) : -1; } }],
        exportCols: [
          { key: "lead_no", label: "Lead" },
          { key: "lead_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.lead_date)); }, text: function (l) { return l.lead_date; } },
          { key: "customer_prefix", label: "Prefix" }, { key: "company", label: "Company" }, { key: "project_name", label: "Project name" }, { key: "contact_name", label: "Contact" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" },
          { key: "country", label: "Country" }, { key: "source", label: "Source" }, { key: "sales_person", label: "Sales person" }, { key: "handled_by", label: "Engineer" }, { key: "entered_by", label: "Entered by" },
          { key: "interest", label: "For" }, { key: "product_name", label: "Product / system" },
          { key: "approx_value", label: "Approx. cost", num: true, money: true, fmt: function (l) { return M.money(l.approx_value); }, text: function (l) { return M.num(l.approx_value); } },
          { key: "temperature", label: "Type", fmt: function (l) { return M.pill(l.temperature, TEMP_KIND[l.temperature]); } },
          { key: "stage", label: "Stage", fmt: function (l) { return M.pill(l.stage, STAGE_KIND[l.stage]); } },
          { key: "qstat", label: "Quotation", fmt: qPill, text: function (l) { return poGot(l) ? "PO received" : quoteSent(l) ? "Sent" : "Not sent"; }, sort: function (l) { return poGot(l) ? 2 : quoteSent(l) ? 1 : 0; } },
          { key: "age", label: "Age", text: function (l) { return ageInfo(l).text; } },
          { key: "qcount", label: "Quotations sent", num: true, text: function (l) { var s = qstat[l.id]; return s ? s.list.length : 0; } },
          { key: "qval", label: "Last quote value", num: true, text: function (l) { var q = lastQuote(l); return q ? M.num(q.total) : ""; } },
          { key: "next_followup", label: "Follow-up", fmt: function (l) { return esc(M.fmtDate(l.next_followup)); }, text: function (l) { return l.next_followup || ""; } }],
        pdfCols: [{ key: "lead_no", label: "Lead" }, { key: "lead_date", label: "Date", text: function (l) { return M.fmtDate(l.lead_date); } },
          { key: "customer_prefix", label: "Prefix" }, { key: "company", label: "Company" }, { key: "project_name", label: "Project name" }, { key: "contact_name", label: "Contact" }, { key: "phone", label: "Phone" },
          { key: "sales_person", label: "Sales person" }, { key: "handled_by", label: "Engineer" }, { key: "entered_by", label: "Entered by" },
          { key: "stage", label: "Stage" }, { key: "qstat", label: "Quotation", text: function (l) { return poGot(l) ? "PO received" : quoteSent(l) ? "Sent" : "Pending"; } }],
        summary: function (rows) {
          var tot = rows.reduce(function (s, l) { return s + M.num(l.approx_value); }, 0);
          var c = function (t) { return rows.filter(function (l) { return l.temperature === t; }).length; };
          var qt = rows.reduce(function (s, l) { var q = lastQuote(l); return s + (q && (!q.currency || q.currency === "INR") ? M.num(q.total) : 0); }, 0);
          var wait = rows.filter(function (l) { return isOpen(l) && !quoteSent(l) && daysSince(l.lead_date) > AGE_WARN; }).length;
          if (!seeAll()) {
            var my = rows.filter(isMine), myLive = my.filter(isOpen);
            return '<p class="summary">👤 My leads <b>' + my.length + "</b> &middot; live <b>" + myLive.length + "</b> &middot; my quoted value (live) <b>" + quotedTotals(myLive) + "</b>" +
              (my.filter(function (l) { return isOpen(l) && !quoteSent(l) && daysSince(l.lead_date) > AGE_WARN; }).length ? ' &middot; <span class="agebad">⏳ <b>' + my.filter(function (l) { return isOpen(l) && !quoteSent(l) && daysSince(l.lead_date) > AGE_WARN; }).length + "</b> of mine without quotation for more than " + AGE_WARN + " days</span>" : "") + "</p>";
          }
          return '<p class="summary"><b>' + rows.length + "</b> lead(s)" + (seeMoney() ? " &middot; Total approx. value <b>" + M.money(tot) + "</b>" : "") + " &middot; Quoted (last quotation of each lead) <b>" + quotedTotals(rows) + "</b>" +
            (wait ? ' &middot; <span class="agebad">⏳ <b>' + wait + "</b> without quotation for more than " + AGE_WARN + " days</span>" : "") + " &middot; Hot <b>" + c("Hot") + "</b> &middot; Medium <b>" + c("Medium") + "</b> &middot; Cold <b>" + c("Cold") + "</b></p>";
        },
        viewTitle: function (l) { return l.company; }, view: leadView,
        afterView: function (l) {
          loadTimeline(l);
          if ($("crm-addupd")) $("crm-addupd").onclick = function () { updateModal(l, function () { ctxReload(); }); };
        },
        save: function (o, r) {
          if (o.city && window.MHPlaces) o.city = MHPlaces.normCity(o.city); // "Banglore" -> "Bengaluru"
          var ph = editPh; editPh = null;
          return (ph ? ph.save() : Promise.resolve(r ? r.photos || [] : [])).then(function (ps) { o.photos = ps; return r ? M.update("crm_leads", r.id, o) : M.insert("crm_leads", o); });
        },
        afterForm: function (r) { cityList("cf-city"); editPh = photoPicker("cf-", r ? r.photos : []); wireLists("cf-", r); wireProductSelect("cf-", r ? r.product_id : null); wireProductPick("cf-"); },
        toolbar: canEditPeople() ? function (tb) { tb.innerHTML = '<button class="btn" id="ld-people">✎ Edit dropdown lists</button> '; $("ld-people").onclick = function () { peopleModal(); }; } : null,
        extraActions: function (l) { return (canLeads() ? M.actBtn("upd", "+ Update") : "") + (poGot(l) ? M.actBtn("quote", "📄 Quotation ✔ PO", "qpo") : quoteSent(l) ? M.actBtn("quote", "📄 Quotation ✔", "qsent") : M.actBtn("quote", "📄 Quotation", "qpend")); },
        on: { upd: function (l) { updateModal(l, function () { ctxReload(); }); }, quote: function (l) { quoteList(l); } }
      }).then(function (ctx) { ctxReload = ctx.reload; });
    });
  }
  var ctxReload = function () {}, editPh = null;

  /* ---------- My leads: marketing sees the leads they added and what happened, without quotations / values ---------- */
  function myLeadsTab(el) {
    return Promise.all([M.all("crm_leads", { eq: { created_by: A.me.email }, order: "lead_date", asc: false }), M.rpc("crm_my_lead_status").catch(function () { return []; }), loadProducts().catch(function () {})]).then(function (r) {
      var mine = r[0], st = {};
      (r[1] || []).forEach(function (x) { st[x.lead_id] = x; });
      var qs = function (l) { var x = st[l.id]; return x && x.po ? "PO received" : x && x.sent ? "Quotation sent" : "Quotation pending"; };
      var canUpd = A.canWrite();
      var age = function (l) {
        var d = daysSince(l.lead_date), x = st[l.id]; if (d == null) return { h: "–", t: "" };
        var dt = d === 0 ? "today" : d + (d === 1 ? " day" : " days"), sub = x && x.po ? "✔ PO received" : x && x.sent ? "✔ quoted in " + Math.max(0, Math.round((Date.parse(x.first_sent) - Date.parse(l.lead_date)) / 86400000)) + " d" : isOpen(l) ? "⏳ no quotation yet" : l.stage;
        return { h: "<b>" + dt + '</b><div class="hint">' + esc(sub) + "</div>", t: dt + " · " + sub };
      };
      var open = mine.filter(isOpen), won = mine.filter(function (l) { return l.stage === "Won"; });
      el.innerHTML = '<div id="my-counts"></div><div class="card gap"><h3>Leads added by me</h3><p class="hint">See what happened to each lead you added. Add a note or a next follow-up date with "+ Update".</p><div id="my-t"></div></div>';
      M.counts("my-counts", [
        { label: "Leads I added", value: mine.length, cls: "g1", onClick: function () { draw(mine); } },
        { label: "Open", value: open.length, cls: "g3", onClick: function () { draw(open); } },
        { label: "Quotation sent", value: mine.filter(function (l) { return st[l.id] && st[l.id].sent; }).length, cls: "g5", onClick: function () { draw(mine.filter(function (l) { return st[l.id] && st[l.id].sent; })); } },
        { label: "Won (PO)", value: won.length, cls: "g2", onClick: function () { draw(won); } }]);
      function draw(rows) {
        M.table($("my-t"), {
          columns: [{ key: "lead_no", label: "Lead", fmt: function (l) { return hotDot(l) + esc(l.lead_no || ""); } },
            { key: "lead_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.lead_date)); }, text: function (l) { return l.lead_date; } },
            { key: "age", label: "Age", fmt: function (l) { return age(l).h; }, text: function (l) { return age(l).t; }, sort: function (l) { return daysSince(l.lead_date) || 0; } },
            { key: "company", label: "Company", fmt: function (l) { return '<b class="clip co" title="' + esc(l.company || "") + '">' + esc(l.company || "") + "</b>"; } },
            { key: "project_name", label: "Project name", fmt: function (l) { return l.project_name ? '<span class="clip" title="' + esc(l.project_name) + '">' + esc(l.project_name) + "</span>" : '<span class="hint">–</span>'; } },
            { key: "handled_by", label: "Engineer" },
            { key: "stage", label: "Stage", fmt: function (l) { return M.pill(l.stage, STAGE_KIND[l.stage]); } },
            { key: "qs", label: "Quotation", fmt: function (l) { var v = qs(l); return M.pill(v, v === "PO received" ? "ok" : v === "Quotation sent" ? "info" : "warn"); }, text: qs },
            { key: "next_followup", label: "Follow-up", fmt: function (l) { return esc(M.fmtDate(l.next_followup)); }, text: function (l) { return l.next_followup || ""; } }],
          rows: rows, empty: "You have not added any leads yet.", rowClass: function (l) { return l.temperature === "Hot" && isOpen(l) && !(st[l.id] && st[l.id].sent) ? "hotrow" : ""; },
          actions: function () { return M.actBtn("view", "👁 View") + (canUpd ? M.actBtn("upd", "+ Update") : ""); },
          on: { view: function (l) { myLeadView(l, qs(l)); }, upd: function (l) { myUpdate(l, function () { myLeadsTab(el); }); } }
        });
      }
      draw(mine);
    });
  }
  function myLeadView(l, qtext) {
    var rows = [["Customer", l.company], ["Project name", l.project_name], ["Contact", l.contact_name], ["Contact number", l.phone], ["Email", l.email], ["City", l.city], ["Country", l.country],
      ["Lead came from", l.source], ["Sales person", l.sales_person], ["Engineer", l.handled_by], ["Inquiry for", l.interest], ["Product / system", productName(l)],
      ["Lead type", l.temperature], ["Stage", l.stage], ["Quotation", qtext], ["Next follow-up", M.fmtDate(l.next_followup)], ["Requirement", l.requirement], ["Added", M.fmtDateTime(l.created_at)]];
    M.openModal("<h2>" + esc(l.company) + '</h2><div class="sub">' + esc(l.lead_no) + " &middot; " + M.fmtDate(l.lead_date) + '</div><dl class="view">' +
      rows.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") + "</dl>" +
      '<h3 style="margin:16px 0 4px">Requirement photos / drawings</h3><div id="crm-ph"><div class="hint">Loading…</div></div>' +
      '<h3 style="margin:16px 0 4px">Conversation updates</h3><div class="timeline" id="crm-tl"><div class="hint">Loading…</div></div>' +
      '<div class="foot"><button class="btn pri" id="ml-close">Close</button></div>', { wide: true, noFocus: true });
    $("ml-close").onclick = M.closeModal;
    fillLeadPhotos(l);
    M.all("crm_lead_updates", { eq: { lead_id: l.id }, order: "at", asc: false }).then(function (ups) {
      var el = $("crm-tl"); if (!el) return;
      el.innerHTML = ups.length ? ups.map(function (u) {
        var ch = [u.stage ? "Stage → " + u.stage : "", u.temperature ? "Type → " + u.temperature : "", u.next_followup ? "Follow-up " + M.fmtDate(u.next_followup) : ""].filter(Boolean).join(" · ");
        return '<div class="ev"><div class="h">' + M.fmtDateTime(u.at) + " &middot; <b>" + esc(u.by_name) + "</b>" + (ch ? " &middot; " + esc(ch) : "") + "</div><div>" + esc(u.note) + "</div></div>";
      }).join("") : '<div class="hint">No updates yet.</div>';
    }).catch(function () { if ($("crm-tl")) $("crm-tl").innerHTML = ""; });
  }
  function myUpdate(l, after) {
    var f = [{ key: "by_name", label: "Your name", "default": A.me.name, required: true },
      { key: "note", label: "What happened / what was discussed", type: "textarea", required: true, rows: 4 },
      { key: "next_followup", label: "Next follow-up", type: "date" }];
    M.modalForm("<h2>Update: " + esc(l.company) + '</h2><div class="sub">' + esc(l.lead_no) + " &middot; now " + esc(l.stage) + "</div>" + M.formHtml(f, {}, "mu-"), "Save update", function () {
      var o = M.readForm(f, "mu-"); o.lead_id = l.id;
      return M.insert("crm_lead_updates", o).then(function () { M.toast("Update saved."); if (after) after(); });
    });
  }
  // city input with the list of Indian cities (and the customers' cities), so the spelling stays the same
  function cityList(id) {
    var inp = $(id); if (!inp || !window.MHPlaces) return;
    var dl = document.getElementById("dl-cities");
    if (!dl) { dl = document.createElement("datalist"); dl.id = "dl-cities"; document.body.appendChild(dl); }
    var all = MHPlaces.allCities(); customers.forEach(function (c) { if (c.city && all.indexOf(c.city) < 0) all.push(c.city); });
    dl.innerHTML = all.sort().map(function (c) { return '<option value="' + esc(c) + '">'; }).join("");
    inp.setAttribute("list", "dl-cities"); inp.autocomplete = "off";
  }

  function productsTab(el) {
    var can = A.canWrite() && A.hasTab("products");
    return M.crud(el, {
      title: "Products", itemName: "product", table: "crm_products", exportName: "CRM-Products",
      load: loadProducts, canAdd: can, canEdit: can, canDelete: A.isPortalAdmin(),
      fields: [
        { key: "name", label: "Product / system name", required: true },
        { key: "category", label: "Category", type: "select", options: CATS, required: true },
        seeMoney() ? { key: "price", label: "Standard price (₹)", type: "number", min: 0 } : null,
        { key: "unit", label: "Unit", "default": "Nos" },
        { key: "active", label: "Active (shows in lead form)", type: "checkbox", "default": true },
        { key: "description", label: "Description", type: "textarea" }],
      search: function (p) { return p.name + " " + p.description; },
      filters: [{ key: "category", label: "Category", options: CATS },
        { key: "active", label: "Status", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }], match: function (p, v) { return String(p.active) === v; } }],
      columns: [
        { key: "name", label: "Name" }, { key: "category", label: "Category" },
        { key: "price", label: "Price", num: true, money: true, fmt: function (p) { return M.money(p.price); }, text: function (p) { return M.num(p.price); } },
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
      el.innerHTML = scopeNote() + '<div class="card"><div class="bar"><label class="hint">From <input type="date" id="r-from"></label><label class="hint">To <input type="date" id="r-to"></label>' +
        '<select id="r-by"><option value="handled_by">By engineer</option><option value="sales_person">By sales person</option><option value="entered_by">By entered by</option><option value="country">By country</option><option value="product_name">By product / system</option><option value="source">By source</option><option value="stage">By stage</option><option value="temperature">By lead type</option><option value="month">By month</option></select>' +
        '<span class="grow"></span><span id="r-x"></span></div><div class="grid"><div id="r-chart"></div><div id="r-tbl"></div></div></div>';
      var cur = null;
      function filtered() {
        var f = $("r-from").value, t = $("r-to").value;
        return scope(leads).filter(function (l) { return (!f || l.lead_date >= f) && (!t || l.lead_date <= t); });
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
        var keepI = function (r) { return seeMoney() ? r : r.filter(function (x, i) { return i !== 2 && i !== 7; }); };
        header = keepI(header); trow = trow.map(keepI); tot = keepI(tot);
        var mI = seeMoney() ? [2, 7] : [];
        cur = { title: "Sales CRM - leads " + $("r-by").selectedOptions[0].text.toLowerCase(), subtitle: ($("r-from").value || "start") + " to " + ($("r-to").value || "today") + " - " + rows.length + " lead(s)", header: header, rows: trow.concat(trow.length ? [tot] : []), boldLast: true };
        M.pie("r-chart", list.map(function (x) { return { label: x.k, value: seeMoney() ? M.r2(x.v) : x.n }; }), seeMoney() ? { donut: true, fmt: M.money, top: 9, centerLabel: "value" } : { donut: true, top: 9, centerLabel: "leads" });
        M.table($("r-tbl"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: i > 0, fmt: function (r) { return mI.indexOf(i) >= 0 ? M.money(r[i]) : esc(r[i]); }, sort: function (r) { return r[i]; } }; }),
          rows: cur.rows, empty: "No leads in this period." });
      }
      $("r-x").innerHTML = M.exportBar(function () {
        var all = filtered();
        var full = { name: "All leads", header: ["Lead", "Date", "Company", "Contact", "Phone", "Email", "Country", "City", "Source", "Sales person", "Engineer", "For", "Product / system", "Approx. cost", "Type", "Stage", "Next follow-up", "Requirement"],
          rows: all.map(function (l) { return [l.lead_no, l.lead_date, l.company, l.contact_name, l.phone, l.email, l.country, l.city, l.source, l.sales_person, l.handled_by, l.interest, l.product_name, M.num(l.approx_value), l.temperature, l.stage, l.next_followup || "", l.requirement]; }) };
        if (!seeMoney()) { full.header.splice(13, 1); full.rows.forEach(function (r) { r.splice(13, 1); }); }
        return Object.assign({}, cur, { sheets: [{ name: "Summary", header: cur.header, rows: cur.rows }, full] });
      }, function () { return "CRM-report-" + M.today(); });
      ["r-from", "r-to", "r-by"].forEach(function (id) { $(id).onchange = build; });
      build();
    });
  }

  /* ---------- version history (add a new entry on top for every update) ---------- */
  var CHANGELOG = [
    { v: "R10.10", date: "2026-12-30", items: ["Quotation: for a lead without any quotation, the “Multi-line / Single-line” window now closes with Close or ✕ (before, ← Back opened the same window again)"] },
    { v: "R10.9", date: "2026-12-30", items: ["Leads: buttons in three tidy lines on every row – View + Update, then the Quotation button across, then Edit + Delete; the same size whether the quotation is pending, sent or has a PO"] },
    { v: "R10.8", date: "2026-12-30", items: [
      "Leads: the light red line only for hot leads that have NO quotation yet (action needed); once the quotation is sent the lead is in follow-up and the line is normal (the red dot stays)",
      "Leads: filters sit right under their column – Type under Lead, Follow-up under Date, Age, Company, Engineer, Stage, Quotation under Quote value; the other filters stay on top",
      "Leads: new Follow-up filter – overdue, today, next 7 days, no follow-up date"] },
    { v: "R10.7", date: "2026-12-30", items: [
      "Quotation: 👁 View next to Edit – see the quotation on the screen without downloading; from there ✎ Edit or ⬇ Download",
      "Leads: hot leads – the whole line is light red (and the red dot stays), so they stand out",
      "Leads: Project name and Company columns are narrow; a long name is cut with … – hover it to read all of it; the page uses the full width of big screens and the buttons fold into two lines on small ones"] },
    { v: "R10.6", date: "2026-12-30", items: [
      "Leads: Quote value is shown to everybody who works on leads and quotations (not only the admin)",
      "Leads: when a lead has more than one quotation, hover (or tap) the small number for a list – quotation no., date and value of each"] },
    { v: "R10.5", date: "2026-12-30", items: [
      "Leads: hot leads get a red blinking dot – they need action",
      "Leads: “Age” column – days since the inquiry came, and whether the quotation went (and in how many days) or is still pending; red when a quotation waits too long",
      "Leads (admin / value right): “Quote value” column – the last quotation sent; with more than one, a small dot shows how many – hover it for every quotation, its date and value",
      "Leads: filter by age, and the summary line shows the total of the quotations sent"] },
    { v: "R10.4", date: "2026-12-28", items: [
      "Quotation: mechanical & electrical add-ons in their own green box, closed – open only when needed; the form goes straight on to the Microhub codes",
      "Quotation: a click outside no longer closes it; ← Back (top and bottom) or ✕ keeps what you filled in as a draft",
      "Closing or reloading the page with unsaved quotation work asks first",
      "Whole portal: a click outside a window never closes it; Esc closes only windows without boxes to fill in"] },
    { v: "R10.3", date: "2026-12-28", items: [
      "Quotation starts with UUT details: UUT name, length, width, thickness – ＋ Add UUT for two or more boards in the same fixture",
      "Then 2. Fixture (type, model, cavities) and 3. Test point details (total test points, top / bottom / side / NA)",
      "Max. component height removed from the quotation",
      "Printed quotation: UUT name, cavities, then each UUT's size, then model, type, test points",
      "Model guide uses the biggest UUT",
      "Printed order: UUT 1 – name : L x W x T, UUT 2 …, Cavities, Type of fixture, Model number, then test points, wiring, high ampere pins"] },
    { v: "R10.2", date: "2026-12-25", items: [
      "Contact number and email are optional in a new lead (checked only when filled)",
      "Customer Master filled from the client list (Excel): 260 customers added with their own prefix, GST, PAN, address, state / city"] },
    { v: "R10.1", date: "2026-12-23", items: [
      "State → City dropdowns: pick the state (e.g. Gujarat) and the city list shows that state's cities – no typing, same spelling everywhere for city-wise filters",
      "Built-in list of all Indian states / UTs and their cities (district HQs and industrial towns such as Savli, Waghodia, Halol, Sanand, Vapi, Ankleshwar); ＋ Other city adds a missing one",
      "Used in Customer Master, ＋ Add new customer (in the lead form) and Card Scanner; the lead City field suggests from the same list",
      "Common wrong spellings are corrected on save (Banglore → Bengaluru, Hyderbad → Hyderabad, Baroda → Vadodara)"] },
    { v: "R10.0", date: "2026-12-22", items: [
      "Quotation number series starts at SQ/562/26-27 (SQ/ + 3 digits + /financial year); the start number can be changed by the admin in Project Management → Settings",
      "Quotation PDF: Quot. No., Date and GSTIN one size bigger and bold; customer company name (M/s) one size bigger and bold"] },
    { v: "R9.9", date: "2026-12-21", items: [
      "Discount on the quotation: percent or direct value, final total = sub total − discount (also the PO / project value)",
      "Show the discount on the quotation or not: shown = Sub Total, Discount, Total on the PDF; hidden = the rates are lowered so the lines add up to the final total",
      "Quotation list shows the discount under the total"] },
    { v: "R9.8", date: "2026-12-21", items: [
      "PO received asks for the project owner (dropdown of portal users) – the project goes to that person in Project Management, who may differ from the inquiry engineer"] },
    { v: "R9.7", date: "2026-12-21", items: [
      "UUT details (length, width, thickness, max. component height, total test points) accept text too – e.g. 180 approx, 1.6 to 2.0, As per sample; the model guide uses the first number"] },
    { v: "R9.6", date: "2026-12-21", items: [
      "Quotation asks for UUT details (Unit Under Test): UUT length, width, thickness – printed as UUT size / UUT thickness",
      "Test point location: NA option (no test points, e.g. product / box level UUT) – printed as NA",
      "Wiring is a list with ＋ Add / － Remove like the other dropdowns"] },
    { v: "R9.5", date: "2026-12-20", items: [
      "T&C last page: closing line, two empty lines, then For MICROHUB and the mobile numbers (no dashes); address footer moved to the bottom of the page; closing & footer editable (✎) and part of the default set",
      "Delivery is entered as [ ] to [ ] weeks – empty on a new quotation and compulsory; 1 week / 2 to 3 weeks printed correctly",
      "Terms & conditions show as printed text with a small ✎ per block, so they are not edited by mistake"] },
    { v: "R9.4", date: "2026-12-20", items: [
      "Code descriptions from the Microhub quotation details file loaded into the code master (34 codes, incl. new MH9791–MH9793 ATS series)",
      "📘 Code master in the CRM header: search, add a new code, edit product name / HSN / description, hide or show a code",
      "Description lines starting with ## are printed as bold sub-headings (Mechanical, Electrical…)",
      "↻ Master text on every code in the quotation takes the latest code master text again"] },
    { v: "R9.3", date: "2026-12-20", items: [
      "Terms & Conditions page at the end of every quotation (Microhub T&C format): payment terms, delivery weeks, mode of transport and transportation included / not included chosen in the quotation; every block editable per quotation; default set editable (Save as default set)",
      "Light Microhub watermark in the middle of every quotation page"] },
    { v: "R9.2", date: "2026-12-20", items: [
      "Unit column removed: the quotation table is Sr No / Product Name / HSN/SAC Code / Qty / Rate / Amount (rate is per unit); no unit field in the quotation form or code master"] },
    { v: "R9.1", date: "2026-12-20", items: [
      "Mechanical and electrical add-ons are internal only: never printed on the quotation and not part of the quotation total – the quotation has only Microhub codes"] },
    { v: "R9.0", date: "2026-12-20", items: [
      "Quotation PDF in the Microhub quotation format: header with logo, address, GSTIN, Quot. No. and date; M/s block with customer address and GSTIN; Sr / Product / HSN / Qty / Unit / Rate / Amount with • points; runs over as many pages as needed; Sub Total, Bill Amount in words and Total",
      "New quotation asks: multi-line items (each code priced) or single-line item (one qty × one unit cost)",
      "Picking a Microhub code fills its product name, HSN, unit and description – all editable in the quotation; “✎ Code descriptions” keeps the master text",
      "“⧉ Copy as new” makes a revised quotation for the same inquiry (new number, everything copied)",
      "Payment terms on every quotation (from the Customer Master when set)"] },
    { v: "R8.1", date: "2026-12-19", items: [
      "“＋ Add new customer…” also asks for the city and state (needed for zone-wise filters in Customer Master)"] },
    { v: "R8.0", date: "2026-12-19", items: [
      "New Lead / Edit lead: the customer is picked from the new Customer Master; its prefix (customer code) shows next to it and fills empty contact, GST, address and country fields",
      "“＋ Add new customer…” in the dropdown creates the customer with a suggested 2–4 letter prefix; “－ Remove” sets it inactive",
      "Leads list shows the prefix with the company; search by prefix; new Segment filter; master file has a Customers sheet",
      "PO received → the project carries only the customer prefix"] },
    { v: "R7.0", date: "2026-12-19", items: [
      "Quotation currency: choose INR (₹) or USD ($) – all costs, totals and the PDF use it; the project from the PO keeps the currency",
      "Lead: optional customer GST number and address, printed on the quotation PDF",
      "Quotation PDF in the Microhub logo blue, with the Microhub address at the bottom of every page"] },
    { v: "R6.1", date: "2026-12-19", items: [
      "Quotation order: mechanical add-ons first, then electrical add-ons, Microhub codes and cost last (form, grand total breakdown and PDF)"] },
    { v: "R6.0", date: "2026-12-19", items: [
      "Quotation: mechanical and electrical add-ons are now lines with description, quantity and cost, each section with its own total",
      "Grand total = Microhub codes + mechanical add-ons + electrical add-ons (shown as a breakdown in the form and in the PDF)",
      "Quotation PDF has separate tables for codes, mechanical and electrical add-ons; master file lists add-on lines too"] },
    { v: "R5.0", date: "2026-12-18", items: [
      "Leads list: engineer handling the lead shown next to the project name",
      "Rupee totals (live pipeline, won value, live value by product, value columns in engineer / sales performance, total value in the leads summary) only for the admin"] },
    { v: "R4.0", date: "2026-12-18", items: [
      "New Lead / Edit lead: “Project name” right after the company (compulsory – one company can have several projects)",
      "Leads list shows only Lead no., Date, Company, Project name and the buttons View · Update · Quotation · Edit · Delete; all other details are in View",
      "Search finds the project name; Excel export still has every detail, the PDF export uses a shorter, readable set of columns",
      "PO received → the new project in Project Management is named after the lead’s project name"] },
    { v: "R3.0", date: "2026-12-17", items: [
      "Dropdowns in New Lead / Edit lead: “－ Remove a name from this list…” to take out a wrong or mistyped name right there",
      "Revision number in the CRM header (R1.0, R2.0, R3.0 …) – click it to see this history of changes",
      "CRM master file (portal admin only): one Excel download with all CRM data (leads, updates, quotations with code lines, products, dropdown lists, model guide, projects from PO) for weekly / monthly backup",
      "Quotation colours: orange = pending, yellow = sent, green = PO received",
      "Delete of leads, quotations, updates and products only for the portal admin",
      "Demo data removed; login page shows only the Microhub logo"] },
    { v: "R2.0", date: "2026-12-16", items: [
      "Quotation per lead: fixture type (Toggle / PSM / Test Bench), PCB size, cavities, test points (top / bottom / side), wiring, high-amp pins, max component height, add-ons, MH code lines with cost and grand total, PDF",
      "Toggle (TC51 / TC71) and PSM model picked automatically from PCB size and component height (editable model guide)",
      "MH code list with descriptions in the quotation dropdown",
      "PO received → project code (MH series) and project in Project Management for the inquiry engineer",
      "Dashboard: inquiries quoted vs total inquiries, total quotations sent",
      "Requirement photos on new / edit lead, shown in the lead view",
      "Company filter on leads; Microhub logo in header and quotation PDF",
      "New Lead form: product list, product name and next follow-up date removed"] },
    { v: "R1.0", date: "2026-12-15", items: [
      "Leads with conversation updates, follow-ups, stages and lead type (hot / medium / cold)",
      "Dropdown lists you can add to: company, country, sales person, inquiry engineer, source, product/system, stage",
      "Contact number and email compulsory",
      "Interactive dashboard: pies by sales person / engineer / country / stage (hover for details, click for the list), inquiries worth working on, engineer load and performance, sales person performance",
      "Products master with Excel upload, reports with Excel / PDF export"] }
  ];
  var VERSION = CHANGELOG[0].v;
  function versionModal() {
    M.openModal('<h2>Sales CRM – revision history</h2><div class="sub">Current revision <b>' + esc(VERSION) + "</b></div>" +
      CHANGELOG.map(function (c, i) {
        return '<div class="ver-box' + (i ? "" : " cur") + '"><div class="ver-h"><b>' + esc(c.v) + "</b><span>" + esc(M.fmtDate(c.date)) + (i ? "" : " · current") + "</span></div><ul>" +
          c.items.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>";
      }).join("") +
      '<div class="foot">' + (canMaster() ? '<button class="btn" id="vm-master">⬇ CRM master file</button>' : "") + '<button class="btn pri" id="vm-close">Close</button></div>', { wide: true });
    $("vm-close").onclick = M.closeModal;
    if ($("vm-master")) $("vm-master").onclick = function () { masterFile(this); };
  }
  var canMaster = function () { return A.isPortalAdmin(); };  // master file: portal admin only
  // every column of every CRM table, so the file can be kept as a full backup
  function sheetOf(name, rows, first) {
    var keys = (first || []).slice();
    rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
    return { name: name, header: keys, rows: rows.map(function (r) {
      return keys.map(function (k) { var v = r[k]; return v == null ? "" : Array.isArray(v) || typeof v === "object" ? JSON.stringify(v) : v; });
    }) };
  }
  async function masterFile(btn) {
    if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = "Preparing…"; }
    try {
      var safe = function (t, o) { return M.all(t, o).catch(function () { return []; }); };
      var r = await Promise.all([M.all("crm_leads", { order: "lead_date", asc: true }), M.all("crm_lead_updates", { order: "at", asc: true }), safe("crm_quotations", { order: "created_at", asc: true }),
        safe("crm_products", { order: "name" }), safe("crm_people", { order: "kind" }), safe("crm_model_guide", { order: "sort" }), safe("pm_projects", { order: "created_at", asc: true }), safe("customers", { order: "prefix" })]);
      var L = r[0], U = r[1], Q = r[2], P = r[3], LS = r[4], G = r[5], PR = r[6].filter(function (p) { return p.lead_id; });
      await loadQStat();
      var byId = {}; L.forEach(function (l) { byId[l.id] = l; });
      var leadRows = L.map(function (l) { return Object.assign({ quotation_status: qLabel(l), photo_count: (l.photos || []).length }, l); });
      var updRows = U.map(function (u) { var l = byId[u.lead_id] || {}; return Object.assign({ lead_no: l.lead_no, company: l.company }, u); });
      var qRows = Q.map(function (q) { var l = byId[q.lead_id] || {}; return Object.assign({ lead_no: l.lead_no, company: l.company }, q); });
      var lines = [];
      Q.forEach(function (q) { var l = byId[q.lead_id] || {}; (q.lines || []).forEach(function (x, i) {
        lines.push({ quote_no: q.quote_no, lead_no: l.lead_no, company: l.company, status: q.status, section: "Microhub code", line: i + 1, code: x.code, description: x.description, qty: M.num(x.qty || 1), cost: M.num(x.cost), line_total: M.num(x.qty || 1) * M.num(x.cost) }); });
        [["Mechanical add-on", q.mech_lines], ["Electrical add-on", q.elec_lines]].forEach(function (sec) { (sec[1] || []).forEach(function (x, i) {
          lines.push({ quote_no: q.quote_no, lead_no: l.lead_no, company: l.company, status: q.status, section: sec[0], line: i + 1, code: "", description: x.description, qty: M.num(x.qty || 1), cost: M.num(x.cost), line_total: M.num(x.qty || 1) * M.num(x.cost) }); }); }); });
      var info = { name: "Info", header: ["Item", "Value"], rows: [["File", "Microhub Sales CRM – master file"], ["CRM revision", VERSION], ["Downloaded on", M.fmtDateTime(new Date().toISOString())], ["Downloaded by", A.me.email],
        ["Leads", L.length], ["Lead updates", U.length], ["Quotations", Q.length], ["Quotation lines", lines.length], ["Products", P.length], ["Dropdown list entries", LS.length], ["Model guide rows", G.length], ["Projects from PO", PR.length], ["Customers", r[7].length],
        ["Note", "Every column of every table is included (lists are kept as JSON text) so this file works as a full backup. Photos stay in the portal; the Leads sheet lists their storage paths."]] };
      var sheets = [info, sheetOf("Leads", leadRows, ["lead_no", "lead_date", "company", "quotation_status"]), sheetOf("Lead updates", updRows, ["lead_no", "company", "at"]),
        sheetOf("Quotations", qRows, ["quote_no", "lead_no", "company", "status", "total"]), sheetOf("Quotation lines", lines, ["quote_no"]),
        sheetOf("Products", P), sheetOf("Dropdown lists", LS, ["kind", "name", "active"]), sheetOf("Model guide", G, ["family", "model"]), sheetOf("Projects from PO", PR, ["project_code"]), sheetOf("Customers", r[7], ["prefix", "company_name", "segment", "customer_type"])];
      M.saveBlob(M.xlsxBlob(sheets), "Microhub-CRM-Master-" + M.today() + ".xlsx");
      M.toast("CRM master file downloaded.");
    } catch (e) { M.toast(M.msg(e), true); }
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.t; }
  }
  (function headerBits() {
    var h = document.querySelector(".app-head h1");
    if (!h || !A.me) { setTimeout(headerBits, 300); return; }
    if (document.getElementById("crm-ver")) return;
    h.insertAdjacentHTML("afterend", '<button class="ver-btn" id="crm-ver" title="Revision history – what changed">' + esc(VERSION) + "</button>");
    $("crm-ver").onclick = versionModal;
    var hr = document.querySelector(".app-head .r");
    if (hr) { hr.insertAdjacentHTML("afterbegin", '<button class="btn sm" id="crm-codes" title="Microhub codes – product name, HSN and description used in quotations">📘 Code master</button>'); $("crm-codes").onclick = function () { codeMasterModal(null); }; }
    if (canMaster()) {
      var r = document.querySelector(".app-head .r");
      if (r) { r.insertAdjacentHTML("afterbegin", '<button class="btn sm" id="crm-master" title="Download all CRM data as one Excel file">⬇ CRM master file</button>'); $("crm-master").onclick = function () { masterFile(this); }; }
    }
  })();

  A.start({
    module: "crm", title: "Sales CRM", wide: true,
    tabs: [
      { key: "dash", label: "Dashboard", render: dash },
      { key: "new", label: "New Lead", render: newLead },
      { key: "myleads", label: "My leads", render: myLeadsTab },
      { key: "leads", label: "Leads", render: leadsTab },
      { key: "products", label: "Products", render: productsTab },
      { key: "reports", label: "Reports", render: reports }]
  });
})();
