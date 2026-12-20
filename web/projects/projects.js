/* Project Management: fixture projects from PO to dispatch, engineer load, daily time updates */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var ADD = "__add__";
  var P = { projects: [], updates: [], team: [], lists: [], settings: null, customers: [] };
  var LEGACY = "__legacy__";
  // "{FY}" in the quotation suffix -> financial year (April to March), e.g. 26-27
  function fy(suffix) {
    var d = new Date(), y = d.getFullYear() % 100, st = d.getMonth() >= 3 ? y : y - 1;
    var f = String(st).padStart(2, "0") + "-" + String((st + 1) % 100).padStart(2, "0");
    return String(suffix || "").replace(/\{FY\}/g, f);
  }
  var PRIO = ["Normal", "High", "Urgent"], PRIO_KIND = { Normal: "", High: "warn", Urgent: "bad" };

  function loadAll() {
    return Promise.all([
      M.all("pm_projects", { order: "created_at", asc: false }), M.all("pm_updates", { order: "u_date", asc: false }),
      M.all("pm_team", { order: "name" }), M.all("pm_lists", { order: "sort" }),
      M.sb.from("pm_settings").select("*").eq("id", 1).maybeSingle().then(function (r) { return r.data; }),
      M.all("customers", { order: "prefix" }).catch(function () { return []; })
    ]).then(function (r) { P.projects = r[0]; P.updates = r[1]; P.team = r[2]; P.lists = r[3]; P.settings = r[4]; P.customers = r[5]; return P; });
  }
  function list(kind, all) { return P.lists.filter(function (x) { return x.kind === kind && (all || x.active); }).sort(function (a, b) { return a.sort - b.sort || a.name.localeCompare(b.name); }); }
  function statuses() { return list("status").map(function (x) { return x.name; }); }
  function closed() { return P.lists.filter(function (x) { return x.kind === "status" && x.closed; }).map(function (x) { return x.name; }); }
  var today = function () { return M.today(); };
  function isLive(p) { return closed().indexOf(p.status) < 0; }
  function isLate(p) { return isLive(p) && p.target_date && p.target_date < today(); }
  function dueSoon(p) { if (!isLive(p) || !p.target_date || p.target_date < today()) return false; return (Date.parse(p.target_date) - Date.parse(today())) / 86400000 <= 7; }
  function hours(rows) { return M.r2(rows.reduce(function (s, u) { return s + M.num(u.hours); }, 0)); }
  function projHours(p) { return hours(P.updates.filter(function (u) { return u.project_id === p.id; })); }
  function monthUpdates() { var m = today().slice(0, 7); return P.updates.filter(function (u) { return String(u.u_date).slice(0, 7) === m; }); }
  function people() {
    var n = P.team.filter(function (t) { return t.active; }).map(function (t) { return t.name; });
    P.projects.forEach(function (p) { if (p.engineer && n.indexOf(p.engineer) < 0) n.push(p.engineer); });
    return n.sort();
  }
  function prog(v) { return '<div style="display:flex;gap:6px;align-items:center"><div class="prog" style="flex:1"><div style="width:' + (v || 0) + '%"></div></div><span>' + (v || 0) + "%</span></div>"; }
  function stPill(s) { return M.pill(s, s === "Dispatched" ? "ok" : s === "Cancelled" ? "bad" : s === "On hold" ? "warn" : "info"); }
  function targetCell(p) { return p.target_date ? '<span class="' + (isLate(p) ? "late" : "") + '">' + esc(M.fmtDate(p.target_date)) + (isLate(p) ? " ⚠" : "") + "</span>" : ""; }
  var canW = function (tab) { return A.canWrite() && A.hasTab(tab); };

  // dropdown with "＋ Add new…" (adds to the team or to a list)
  function pick(id, values, current, addLabel, onAdd) {
    var sel = $(id); if (!sel) return;
    var fill = function (v) {
      var vals = values().slice(); if (v && vals.indexOf(v) < 0) vals.unshift(v);
      sel.innerHTML = '<option value="">Select…</option>' + vals.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + "</option>"; }).join("") + (onAdd ? '<option value="' + ADD + '">' + esc(addLabel) + "</option>" : "");
      sel.value = v || "";
    };
    var prev = current || ""; fill(prev);
    sel.onchange = function () {
      if (sel.value !== ADD) { prev = sel.value; return; }
      var n = (window.prompt(addLabel.replace(/[＋…]/g, "").trim() + ":") || "").trim();
      if (!n) { sel.value = prev; return; }
      onAdd(n).then(function () { prev = n; fill(n); M.toast(n + " added."); }).catch(function (e) { sel.value = prev; M.toast(/duplicate|unique/i.test(M.msg(e)) ? "Already in the list." : M.msg(e), true); });
    };
  }
  function addTeam(name, role) { return M.insert("pm_team", { name: name, role: role || "", active: true }).then(function () { return M.all("pm_team", { order: "name" }); }).then(function (r) { P.team = r; }); }
  function addList(kind, name) { return M.insert("pm_lists", { kind: kind, name: name, sort: 50 }).then(function () { return M.all("pm_lists", { order: "sort" }); }).then(function (r) { P.lists = r; }); }

  /* ---------- project details (view) ---------- */
  function projectView(p) {
    var ups = P.updates.filter(function (u) { return u.project_id === p.id; });
    var byWork = M.groupSum(ups, function (u) { return u.work_type; }, function (u) { return u.hours; });
    var info = [["Project code", p.project_code], ["Title", p.title], ["Customer", p.customer], ["PO", (p.po_number || "-") + (p.po_date ? " · " + M.fmtDate(p.po_date) : "")],
      ["Order value", p.po_value ? (p.po_currency === "USD" ? "USD " + M.num(p.po_value).toLocaleString("en-US", { minimumFractionDigits: 2 }) : M.money(p.po_value)) : ""], ["Model / type", [p.model, p.fixture_type].filter(Boolean).join(" · ")], ["Engineer", p.engineer], ["Team", (p.team || []).join(", ")],
      ["Status", p.status], ["Priority", p.priority], ["Start", M.fmtDate(p.start_date)], ["Target delivery", M.fmtDate(p.target_date)], ["Delivered", M.fmtDate(p.delivered_date)],
      ["Progress", (p.progress || 0) + "%"], ["Total hours", projHours(p) + " h"], ["Notes", p.notes]];
    return '<div class="sub">' + esc(p.project_code) + " · " + stPill(p.status) + (isLate(p) ? ' <span class="late">overdue</span>' : "") + "</div>" +
      '<dl class="view">' + info.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") + "</dl>" +
      '<div class="grid"><div><h3 style="margin:12px 0 4px">Time by work type</h3><div id="pv-work"></div></div><div><h3 style="margin:12px 0 4px">Time by person</h3><div id="pv-person"></div></div></div>' +
      '<h3 style="margin:14px 0 4px">Daily updates (' + ups.length + ")</h3>" + (canW("updates") ? '<button class="btn sm pri" id="pv-add">+ Add update</button>' : "") +
      '<div class="tl">' + (ups.length ? ups.map(function (u) {
        return '<div class="ev"><div class="h">' + esc(M.fmtDate(u.u_date)) + " · <b>" + esc(u.person) + "</b> · " + esc(u.work_type) + " · " + M.r2(u.hours) + " h" + (u.status ? " · status → " + esc(u.status) : "") + (u.progress != null ? " · " + u.progress + "%" : "") + "</div><div>" + esc(u.note) + "</div></div>";
      }).join("") : '<div class="hint">No updates yet.</div>') + "</div>" +
      (byWork.length ? "" : "");
  }
  function afterProjectView(p, back) {
    M.bars("pv-work", M.groupSum(P.updates.filter(function (u) { return u.project_id === p.id; }), function (u) { return u.work_type; }, function (u) { return u.hours; }), { fmt: function (v) { return M.r2(v) + " h"; } });
    M.bars("pv-person", M.groupSum(P.updates.filter(function (u) { return u.project_id === p.id; }), function (u) { return u.person; }, function (u) { return u.hours; }), { fmt: function (v) { return M.r2(v) + " h"; } });
    if ($("pv-add")) $("pv-add").onclick = function () { updateModal(p, back); };
  }
  function openProject(p, back) {
    M.openModal("<h2>" + esc(p.project_code + " · " + (p.customer || p.title)) + "</h2>" + projectView(p) + '<div class="foot">' + (back ? '<button class="btn" id="op-back">← Back</button>' : "") + '<button class="btn pri" id="op-close">Close</button></div>', { wide: true, noFocus: true });
    afterProjectView(p, function () { openProject(P.projects.filter(function (x) { return x.id === p.id; })[0] || p, back); });
    $("op-close").onclick = M.closeModal;
    if ($("op-back")) $("op-back").onclick = back;
  }
  function projectList(title, rows) {
    M.openModal("<h2>" + esc(title) + '</h2><div class="sub">' + rows.length + ' project(s) · click to open</div><div id="pl-t"></div><div class="foot"><button class="btn pri" id="pl-close">Close</button></div>', { wide: true, noFocus: true });
    $("pl-close").onclick = M.closeModal;
    M.table($("pl-t"), { columns: COLS.slice(0, 8), rows: rows, empty: "None.", actions: function () { return M.actBtn("view", "Open"); },
      on: { view: function (p) { openProject(p, function () { projectList(title, rows); }); } } });
  }

  /* ---------- daily update ---------- */
  function updateFields() {
    return [{ key: "u_date", label: "Date", type: "date", "default": today(), required: true },
      { key: "person", label: "Person", type: "select", options: [], required: true },
      { key: "project_id", label: "Project", type: "select", options: [], required: true },
      { key: "work_type", label: "Work type", type: "select", options: [], required: true },
      { key: "hours", label: "Hours spent", type: "number", min: 0, step: 0.25, required: true },
      { key: "status", label: "Change project status to (optional)", type: "select", options: [] },
      { key: "progress", label: "Progress % (optional)", type: "number", min: 0, max: 100 },
      { key: "note", label: "What was done", type: "textarea", full: true, required: true }];
  }
  function wireUpdate(prefix, p) {
    var me = A.me.name;
    pick(prefix + "person", people, people().indexOf(me) >= 0 ? me : "", "＋ Add new person…", canW("team") || canW("updates") ? function (n) { return addTeam(n, ""); } : null);
    var live = P.projects.filter(isLive);
    var ps = $(prefix + "project_id");
    ps.innerHTML = '<option value="">Select…</option>' + live.concat(p && !isLive(p) ? [p] : []).map(function (x) { return '<option value="' + x.id + '">' + esc(x.project_code + " · " + (x.customer || x.title)) + "</option>"; }).join("");
    if (p) ps.value = p.id;
    pick(prefix + "work_type", function () { return list("work").map(function (x) { return x.name; }); }, "", "＋ Add new work type…", function (n) { return addList("work", n); });
    var st = $(prefix + "status");
    st.innerHTML = '<option value="">(no change)</option>' + statuses().map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("");
  }
  function readUpdate(f, prefix) {
    var o = M.readForm(f, prefix);
    if (o.person === ADD || o.work_type === ADD) throw new Error("Choose the person and work type.");
    var pv = $(prefix + "progress").value.trim();
    o.status = o.status || null; o.progress = pv === "" ? null : Math.max(0, Math.min(100, Math.round(+pv)));
    if (+o.hours > 24) throw new Error("Hours cannot be more than 24 in a day.");
    return o;
  }
  function updateModal(p, after) {
    var f = updateFields();
    M.openModal("<h2>Daily update" + (p ? " · " + esc(p.project_code) : "") + "</h2>" + M.formHtml(f, {}, "um-") + '<div class="err" id="um-err"></div><div class="foot"><button class="btn" id="um-cancel">Cancel</button><button class="btn pri" id="um-ok">Save update</button></div>', { wide: true });
    wireUpdate("um-", p);
    $("um-cancel").onclick = function () { if (after) after(); else M.closeModal(); };
    $("um-ok").onclick = function () {
      var o; try { o = readUpdate(f, "um-"); } catch (e) { $("um-err").textContent = M.msg(e); return; }
      var b = this; b.disabled = true;
      M.insert("pm_updates", o).then(loadAll).then(function () { M.toast("Update saved."); if (after) after(); else { M.closeModal(); A.show(A.cur, true); } })
        .catch(function (e) { $("um-err").textContent = M.msg(e); b.disabled = false; });
    };
  }

  /* ---------- Dashboard ---------- */
  function perEngineer() {
    var g = {}, mu = monthUpdates();
    P.projects.forEach(function (p) {
      var k = p.engineer || "(not set)", x = g[k] || (g[k] = { name: k, live: 0, late: 0, soon: 0, progSum: 0, done: 0, total: 0, hours: 0 });
      x.total++;
      if (isLive(p)) { x.live++; x.progSum += p.progress || 0; if (isLate(p)) x.late++; if (dueSoon(p)) x.soon++; } else if (p.status === "Dispatched") x.done++;
      x.hours += hours(mu.filter(function (u) { return u.project_id === p.id; }));
    });
    return Object.keys(g).map(function (k) { var x = g[k]; x.avg = x.live ? Math.round(x.progSum / x.live) : 0; x.hours = M.r2(x.hours); return x; }).sort(function (a, b) { return b.live - a.live; });
  }
  function dash(el) {
    return loadAll().then(function () {
      var live = P.projects.filter(isLive), late = live.filter(isLate), soon = live.filter(dueSoon), mu = monthUpdates();
      var doneM = P.projects.filter(function (p) { return p.status === "Dispatched" && String(p.delivered_date || "").slice(0, 7) === today().slice(0, 7); });
      el.innerHTML = '<div id="d-c"></div><div class="grid">' +
        '<div class="card"><h3>Live projects by status</h3><div id="d-st"></div></div>' +
        '<div class="card"><h3>Live projects per engineer</h3><div id="d-eng"></div></div>' +
        '<div class="card"><h3>Hours this month by work type</h3><div id="d-work"></div></div>' +
        '<div class="card"><h3>Hours this month by person</h3><div id="d-person"></div></div>' +
        '<div class="card"><h3>Hours this month by project</h3><div id="d-proj"></div></div>' +
        '<div class="card"><h3>Live projects by priority</h3><div id="d-prio"></div></div></div>' +
        '<div class="card gap"><h3>👷 Engineer load (user-wise projects)</h3><div id="d-load"></div></div>' +
        '<div class="card gap"><h3>⚠ Overdue and due in 7 days</h3><div id="d-late"></div></div>';
      M.counts("d-c", [{ label: "Live projects", value: live.length, cls: "g1" }, { label: "Overdue", value: late.length, cls: "g4" }, { label: "Due in 7 days", value: soon.length, cls: "g3" },
        { label: "Dispatched this month", value: doneM.length, cls: "g2" }, { label: "Hours logged this month", value: hours(mu), cls: "g5" }, { label: "Team members", value: P.team.filter(function (t) { return t.active; }).length, cls: "g6" }]);
      var seg = function (rows, kf, title, extra) {
        return Object.assign({
          tip: function (label) {
            var l = rows.filter(function (p) { return kf(p) === label; });
            return "<table><tr><td>Projects</td><td><b>" + l.length + "</b> · overdue " + l.filter(isLate).length + "</td></tr><tr><td>Codes</td><td>" + esc(l.slice(0, 5).map(function (p) { return p.project_code; }).join(", ") + (l.length > 5 ? "…" : "")) + "</td></tr></table>";
          },
          onClick: function (label) { projectList(title + ": " + label, rows.filter(function (p) { return kf(p) === label; })); }
        }, extra || {});
      };
      M.pie("d-st", M.groupSum(live, function (p) { return p.status; }), seg(live, function (p) { return p.status; }, "Status", { donut: true, centerLabel: "live" }));
      M.bars("d-eng", M.groupSum(live, function (p) { return p.engineer || "(not set)"; }), seg(live, function (p) { return p.engineer || "(not set)"; }, "Engineer"));
      M.pie("d-prio", M.groupSum(live, function (p) { return p.priority; }), seg(live, function (p) { return p.priority; }, "Priority", { colors: { Normal: "#94a3b8", High: "#f59e0b", Urgent: "#ef4444" } }));
      var hfmt = function (v) { return M.r2(v) + " h"; };
      var useg = function (kf, title) {
        return { fmt: hfmt, tip: function (label) { var l = mu.filter(function (u) { return kf(u) === label; }); return "<table><tr><td>Entries</td><td>" + l.length + "</td></tr><tr><td>People</td><td>" + esc(M.uniq(l.map(function (u) { return u.person; })).join(", ")) + "</td></tr></table>"; },
          onClick: function (label) { updatesList(title + ": " + label, mu.filter(function (u) { return kf(u) === label; })); } };
      };
      var pcode = function (u) { var p = P.projects.filter(function (x) { return x.id === u.project_id; })[0]; return p ? p.project_code : "?"; };
      M.pie("d-work", M.groupSum(mu, function (u) { return u.work_type; }, function (u) { return u.hours; }), useg(function (u) { return u.work_type; }, "Work type"));
      M.bars("d-person", M.groupSum(mu, function (u) { return u.person; }, function (u) { return u.hours; }), useg(function (u) { return u.person; }, "Person"));
      M.bars("d-proj", M.groupSum(mu, pcode, function (u) { return u.hours; }), useg(pcode, "Project"));
      var pe = perEngineer(), max = Math.max.apply(null, pe.map(function (x) { return x.live; }).concat([0]));
      M.table($("d-load"), {
        columns: [{ key: "name", label: "Engineer", fmt: function (x) { return "<b>" + esc(x.name) + "</b>"; }, text: function (x) { return x.name; } },
          { key: "live", label: "Live projects", num: true, fmt: function (x) { var w = max ? Math.round(x.live * 100 / max) : 0; return '<div style="display:flex;gap:6px;align-items:center"><div class="prog" style="flex:1;min-width:80px"><div style="width:' + w + '%"></div></div><b>' + x.live + "</b></div>"; } },
          { key: "late", label: "Overdue", num: true, fmt: function (x) { return x.late ? '<span class="late">' + x.late + "</span>" : "0"; } },
          { key: "soon", label: "Due in 7 days", num: true }, { key: "avg", label: "Avg progress", num: true, fmt: function (x) { return x.avg + "%"; } },
          { key: "hours", label: "Hours this month", num: true }, { key: "done", label: "Dispatched", num: true }, { key: "total", label: "Total projects", num: true }],
        rows: pe, empty: "No projects yet.",
        actions: function () { return M.actBtn("list", "Projects"); },
        on: { list: function (x) { projectList("Engineer: " + x.name, P.projects.filter(function (p) { return (p.engineer || "(not set)") === x.name && isLive(p); })); } }
      });
      M.table($("d-late"), { columns: COLS.slice(0, 8), rows: late.concat(soon), empty: "Nothing overdue or due this week.",
        actions: function () { return M.actBtn("view", "Open"); }, on: { view: function (p) { openProject(p); } } });
    });
  }
  function updatesList(title, rows) {
    M.openModal("<h2>" + esc(title) + '</h2><div class="sub">' + rows.length + " entr" + (rows.length === 1 ? "y" : "ies") + " · " + hours(rows) + ' h</div><div id="ul-t"></div><div class="foot"><button class="btn pri" id="ul-close">Close</button></div>', { wide: true, noFocus: true });
    $("ul-close").onclick = M.closeModal;
    M.table($("ul-t"), { columns: UCOLS, rows: rows, empty: "None." });
  }

  /* ---------- Projects ---------- */
  var COLS = [
    { key: "project_code", label: "Project", fmt: function (p) { return "<b>" + esc(p.project_code) + "</b>"; }, text: function (p) { return p.project_code; } },
    { key: "customer", label: "Customer" }, { key: "title", label: "Title" }, { key: "engineer", label: "Engineer" },
    { key: "status", label: "Status", fmt: function (p) { return stPill(p.status); }, text: function (p) { return p.status; } },
    { key: "priority", label: "Priority", fmt: function (p) { return M.pill(p.priority, PRIO_KIND[p.priority]); }, text: function (p) { return p.priority; } },
    { key: "progress", label: "Progress", num: true, fmt: function (p) { return prog(p.progress); }, text: function (p) { return (p.progress || 0) + "%"; } },
    { key: "target_date", label: "Target", fmt: targetCell, text: function (p) { return p.target_date || ""; } },
    { key: "hours", label: "Hours", num: true, fmt: function (p) { return projHours(p); }, text: projHours, sort: projHours },
    { key: "po_number", label: "PO" }];
  // customer comes from the Customer Master; the project keeps only its prefix
  function customerOptions(r) {
    var o = r && !r.customer_id && r.customer ? [{ value: LEGACY, label: r.customer + " (old entry)" }] : [];
    return o.concat(P.customers.filter(function (c) { return c.status !== "Inactive" || (r && c.id === r.customer_id); }).map(function (c) { return { value: c.id, label: c.prefix + " – " + c.company_name }; }));
  }
  function projectFields(r) {
    return [{ key: "title", label: "Title / description", required: true },
      { key: "customer_id", label: "Customer (prefix)", type: "select", blank: "Select customer…", options: function () { return customerOptions(r); }, required: true, "default": r && !r.customer_id && r.customer ? LEGACY : "", help: "Customers are added in Customer Master. Only the prefix is shown on projects." },
      { key: "engineer", label: "Engineer", type: "select", options: [], required: true },
      { key: "status", label: "Status", type: "select", options: function () { return statuses(); }, required: true },
      { key: "priority", label: "Priority", type: "select", options: PRIO, "default": "Normal" },
      { key: "start_date", label: "Start date", type: "date", "default": today() }, { key: "target_date", label: "Target delivery", type: "date" },
      { key: "delivered_date", label: "Delivered on", type: "date" }, { key: "progress", label: "Progress %", type: "number", min: 0, max: 100, "default": 0 },
      { key: "po_number", label: "PO number" }, { key: "po_date", label: "PO date", type: "date" }, { key: "po_value", label: "Order value", type: "number", min: 0 }, { key: "po_currency", label: "Currency", type: "select", options: ["INR", "USD"] },
      { key: "model", label: "Model" }, { key: "fixture_type", label: "Fixture type" },
      { key: "notes", label: "Notes", type: "textarea", full: true }];
  }
  function teamPicker(r) {
    var cur = (r && r.team) || [];
    return '<div class="full" style="grid-column:1/-1"><label>Team members</label><div class="chips" id="cf-teamchips">' +
      people().concat(cur.filter(function (n) { return people().indexOf(n) < 0; })).map(function (n) { return '<label><input type="checkbox" value="' + esc(n) + '"' + (cur.indexOf(n) >= 0 ? " checked" : "") + ">" + esc(n) + "</label>"; }).join("") + "</div></div>";
  }
  function projectsTab(el) {
    return loadAll().then(function () {
      return M.crud(el, {
        title: "Projects", itemName: "project", table: "pm_projects", exportName: "Projects", wideView: true,
        load: function () { return loadAll().then(function () { return P.projects; }); },
        fields: function (r) { return projectFields(r); },
        canAdd: canW("projects"), canEdit: canW("projects"), canDelete: A.canDelete(), addLabel: "+ New project",
        search: function (p) { return [p.project_code, p.title, p.customer, p.engineer, p.po_number, p.model, (p.team || []).join(" "), p.notes].join(" "); },
        filters: [{ key: "engineer", label: "Engineer", options: function (r) { return M.uniq(r.map(function (p) { return p.engineer; })); } },
          { key: "status", label: "Status", options: function (r) { return M.uniq(statuses().concat(r.map(function (p) { return p.status; }))); } },
          { key: "live", label: "Show", options: ["Live", "Overdue", "Due in 7 days", "Closed"], match: function (p, v) { return v === "Live" ? isLive(p) : v === "Overdue" ? isLate(p) : v === "Due in 7 days" ? dueSoon(p) : !isLive(p); } },
          { key: "priority", label: "Priority", options: PRIO },
          { key: "customer", label: "Customer", options: function (r) { return M.uniq(r.map(function (p) { return p.customer; })); } }],
        columns: COLS,
        summary: function (r) { return '<p class="summary"><b>' + r.length + "</b> project(s) · live <b>" + r.filter(isLive).length + "</b> · overdue <b>" + r.filter(isLate).length + "</b> · hours <b>" + hours(P.updates.filter(function (u) { return r.some(function (p) { return p.id === u.project_id; }); })) + "</b></p>"; },
        viewTitle: function (p) { return p.project_code + " · " + (p.customer || p.title); }, view: projectView,
        afterView: function (p) { afterProjectView(p, function () { A.show(A.cur, true); }); },
        afterForm: function (r) {
          pick("cf-engineer", people, r ? r.engineer : (people().indexOf(A.me.name) >= 0 ? A.me.name : ""), "＋ Add new person…", canW("team") || canW("projects") ? function (n) { return addTeam(n, "Engineer"); } : null);
          var g = document.querySelector(".modal .fgrid"); if (g) g.insertAdjacentHTML("beforeend", teamPicker(r));
          if (!r) { var c = document.querySelector(".modal h2"); if (c && P.settings) c.insertAdjacentHTML("afterend", '<div class="sub">The project code is given automatically (next: ' + esc(P.settings.project_prefix + String(P.settings.project_next).padStart(P.settings.project_pad, "0")) + ")</div>"); }
        },
        prepare: function (o) {
          if (o.engineer === ADD) throw new Error("Choose the engineer.");
          if (o.customer_id === LEGACY) delete o.customer_id; else if (!o.customer_id) throw new Error("Choose the customer.");
          o.team = Array.prototype.slice.call(document.querySelectorAll("#cf-teamchips input:checked")).map(function (x) { return x.value; });
          if (o.engineer && o.team.indexOf(o.engineer) < 0) o.team.unshift(o.engineer);
          ["target_date", "delivered_date", "po_date", "start_date"].forEach(function (k) { if (!o[k]) o[k] = k === "start_date" ? today() : null; });
          o.progress = Math.max(0, Math.min(100, Math.round(M.num(o.progress)))); o.po_value = M.num(o.po_value);
          return o;
        },
        extraActions: function () { return canW("updates") ? M.actBtn("upd", "+ Update") : ""; },
        on: { upd: function (p) { updateModal(p); } }
      });
    });
  }

  /* ---------- Status board ---------- */
  function board(el) {
    return loadAll().then(function () {
      var st = statuses(), eng = M.uniq(P.projects.map(function (p) { return p.engineer; }));
      el.innerHTML = '<div class="bar"><select id="b-eng"><option value="">All engineers</option>' + eng.map(function (e) { return "<option>" + esc(e) + "</option>"; }).join("") + '</select><label class="hint"><input type="checkbox" id="b-closed"> show dispatched / cancelled</label></div><div class="board" id="b-cols"></div>';
      var draw = function () {
        var e = $("b-eng").value, sc = $("b-closed").checked;
        var cols = st.filter(function (s) { return sc || closed().indexOf(s) < 0; });
        var rows = P.projects.filter(function (p) { return !e || p.engineer === e; });
        $("b-cols").innerHTML = cols.map(function (s) {
          var l = rows.filter(function (p) { return p.status === s; });
          return '<div class="col"><h4><span>' + esc(s) + "</span><span>" + l.length + "</span></h4>" + l.map(function (p) {
            return '<div class="pcard" data-id="' + p.id + '"><div class="c">' + esc(p.project_code) + " " + (p.priority !== "Normal" ? M.pill(p.priority, PRIO_KIND[p.priority]) : "") + '</div><div class="t">' + esc(p.customer) + " · " + esc(p.engineer || "-") + "<br>Target " + targetCell(p) + "</div>" + prog(p.progress) +
              (canW("board") ? '<select data-move="' + p.id + '"><option value="">Move to…</option>' + st.filter(function (x) { return x !== s; }).map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select>" : "") + "</div>";
          }).join("") + "</div>";
        }).join("");
      };
      draw();
      $("b-eng").onchange = draw; $("b-closed").onchange = draw;
      $("b-cols").onclick = function (e) {
        if (e.target.closest("select")) return;
        var c = e.target.closest(".pcard"); if (c) openProject(P.projects.filter(function (p) { return p.id === c.dataset.id; })[0]);
      };
      $("b-cols").onchange = function (e) {
        var s = e.target.closest("select[data-move]"); if (!s || !s.value) return;
        var p = P.projects.filter(function (x) { return x.id === s.dataset.move; })[0];
        M.insert("pm_updates", { project_id: p.id, person: A.me.name, work_type: "Other", hours: 0, note: "Status changed on the board: " + p.status + " → " + s.value, status: s.value })
          .then(loadAll).then(function () { M.toast(p.project_code + " moved to " + s.value + "."); draw(); }).catch(function (e2) { M.toast(M.msg(e2), true); s.value = ""; });
      };
    });
  }

  /* ---------- Daily updates ---------- */
  var UCOLS = [
    { key: "u_date", label: "Date", fmt: function (u) { return esc(M.fmtDate(u.u_date)); }, text: function (u) { return u.u_date; } },
    { key: "person", label: "Person" },
    { key: "project_id", label: "Project", fmt: function (u) { var p = P.projects.filter(function (x) { return x.id === u.project_id; })[0]; return p ? "<b>" + esc(p.project_code) + "</b> " + esc(p.customer) : ""; },
      text: function (u) { var p = P.projects.filter(function (x) { return x.id === u.project_id; })[0]; return p ? p.project_code : ""; } },
    { key: "work_type", label: "Work type" }, { key: "hours", label: "Hours", num: true, fmt: function (u) { return M.r2(u.hours); } },
    { key: "status", label: "Status change" }, { key: "progress", label: "Progress", num: true, fmt: function (u) { return u.progress == null ? "" : u.progress + "%"; } },
    { key: "note", label: "Work done" }];
  function updatesTab(el) {
    return loadAll().then(function () {
      var f = updateFields();
      el.innerHTML = (canW("updates") ? '<div class="card"><h3>Add today\'s work</h3><p class="hint" style="margin-top:0">Each person fills what they did on which project and how many hours (design, assembly, machine, manufacturing…).</p>' + M.formHtml(f, {}, "du-") +
        '<div class="err" id="du-err"></div><div class="foot"><button class="btn pri" id="du-go">Save update</button></div></div>' : "") + '<div class="gap" id="du-list"></div>';
      if (canW("updates")) {
        wireUpdate("du-", null);
        $("du-go").onclick = function () {
          var o; try { o = readUpdate(f, "du-"); } catch (e) { $("du-err").textContent = M.msg(e); return; }
          var b = this; b.disabled = true; $("du-err").textContent = "";
          M.insert("pm_updates", o).then(function () { M.toast("Update saved."); return updatesTab(el); }).catch(function (e) { $("du-err").textContent = M.msg(e); b.disabled = false; });
        };
      }
      return M.crud($("du-list"), {
        title: "All updates", itemName: "update", table: "pm_updates", exportName: "Project-updates",
        load: function () { return loadAll().then(function () { return P.updates; }); },
        canAdd: false, canEdit: false, canDelete: A.canDelete(),
        search: function (u) { return [u.person, u.work_type, u.note, UCOLS[2].text(u)].join(" "); },
        filters: [{ key: "person", label: "Person", options: function (r) { return M.uniq(r.map(function (u) { return u.person; })); } },
          { key: "project_id", label: "Project", options: function () { return P.projects.map(function (p) { return { value: p.id, label: p.project_code }; }); } },
          { key: "work_type", label: "Work type", options: function (r) { return M.uniq(r.map(function (u) { return u.work_type; })); } },
          { key: "u_date", label: "Month", options: function (r) { return M.uniq(r.map(function (u) { return String(u.u_date).slice(0, 7); })).sort().reverse(); }, match: function (u, v) { return String(u.u_date).slice(0, 7) === v; } }],
        columns: UCOLS,
        summary: function (r) { return '<p class="summary"><b>' + r.length + "</b> entries · <b>" + hours(r) + "</b> hours</p>"; }
      });
    });
  }

  /* ---------- Team ---------- */
  function teamTab(el) {
    return loadAll().then(function () {
      var mu = monthUpdates();
      var h = function (t) { return hours(mu.filter(function (u) { return u.person === t.name; })); };
      var np = function (t) { return P.projects.filter(function (p) { return isLive(p) && (p.engineer === t.name || (p.team || []).indexOf(t.name) >= 0); }).length; };
      return M.crud(el, {
        title: "Team", itemName: "member", table: "pm_team", exportName: "Project-team",
        load: function () { return M.all("pm_team", { order: "name" }).then(function (r) { P.team = r; return r; }); },
        canAdd: canW("team"), canEdit: canW("team"), canDelete: false, addLabel: "+ Add member",
        fields: function () { return [{ key: "name", label: "Name", required: true }, { key: "role", label: "Role", type: "select", options: function () { return list("role").map(function (x) { return x.name; }); }, blank: "Select…" }, { key: "active", label: "Active", type: "checkbox", "default": true }]; },
        search: function (t) { return t.name + " " + t.role; },
        filters: [{ key: "role", label: "Role", options: function () { return list("role").map(function (x) { return x.name; }); } }, { key: "active", label: "Status", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }], match: function (t, v) { return String(t.active) === v; } }],
        columns: [{ key: "name", label: "Name", fmt: function (t) { return "<b>" + esc(t.name) + "</b>"; }, text: function (t) { return t.name; } }, { key: "role", label: "Role" },
          { key: "live", label: "Live projects", num: true, fmt: np, text: np, sort: np }, { key: "hours", label: "Hours this month", num: true, fmt: h, text: h, sort: h },
          { key: "active", label: "Status", fmt: function (t) { return t.active ? M.pill("Active", "ok") : M.pill("Inactive"); }, text: function (t) { return t.active ? "Active" : "Inactive"; } }],
        summary: function (r) { return '<p class="summary"><b>' + r.filter(function (t) { return t.active; }).length + "</b> active member(s) · <b>" + hours(mu) + "</b> hours logged this month</p>"; }
      });
    });
  }

  /* ---------- Reports ---------- */
  function reports(el) {
    return loadAll().then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><label class="hint">From <input type="date" id="r-from"></label><label class="hint">To <input type="date" id="r-to"></label>' +
        '<select id="r-by"><option value="project">Time per project</option><option value="person">Time per person</option><option value="engineer">Time per engineer\'s projects</option><option value="customer">Time per customer</option><option value="month">Time per month</option></select>' +
        '<span class="grow"></span><span id="r-x"></span></div><div class="grid"><div id="r-chart"></div><div></div></div><div id="r-tbl" class="gap"></div></div>';
      var cur = null;
      var build = function () {
        var f = $("r-from").value, t = $("r-to").value, by = $("r-by").value;
        var rows = P.updates.filter(function (u) { return (!f || u.u_date >= f) && (!t || u.u_date <= t); });
        var works = M.uniq(list("work").map(function (x) { return x.name; }).concat(rows.map(function (u) { return u.work_type; }))).filter(function (w) { return rows.some(function (u) { return u.work_type === w; }); });
        var proj = function (u) { return P.projects.filter(function (p) { return p.id === u.project_id; })[0] || {}; };
        var key = function (u) { var p = proj(u); return by === "project" ? (p.project_code || "?") + (p.customer ? " · " + p.customer : "") : by === "person" ? u.person : by === "engineer" ? p.engineer || "(not set)" : by === "customer" ? p.customer || "(not set)" : String(u.u_date).slice(0, 7); };
        var g = {};
        rows.forEach(function (u) { var k = key(u), x = g[k] || (g[k] = { k: k, tot: 0 }); x[u.work_type] = (x[u.work_type] || 0) + M.num(u.hours); x.tot += M.num(u.hours); });
        var list2 = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return by === "month" ? a.k.localeCompare(b.k) : b.tot - a.tot; });
        var header = [$("r-by").selectedOptions[0].text.replace("Time per ", "")].concat(works).concat(["Total hours"]);
        var trows = list2.map(function (x) { return [x.k].concat(works.map(function (w) { return M.r2(x[w] || 0); })).concat([M.r2(x.tot)]); });
        var tot = ["Total"].concat(works.map(function (w, i) { return M.r2(trows.reduce(function (s, r) { return s + r[i + 1]; }, 0)); })).concat([M.r2(trows.reduce(function (s, r) { return s + r[r.length - 1]; }, 0))]);
        cur = { title: "Project time - " + $("r-by").selectedOptions[0].text.toLowerCase(), subtitle: (f || "start") + " to " + (t || "today") + " - " + rows.length + " update(s)", header: header, rows: trows.concat(trows.length ? [tot] : []), boldLast: true };
        M.pie("r-chart", works.map(function (w) { return { label: w, value: M.r2(rows.filter(function (u) { return u.work_type === w; }).reduce(function (s, u) { return s + M.num(u.hours); }, 0)) }; }), { donut: true, centerLabel: "hours", fmt: function (v) { return M.r2(v) + " h"; } });
        M.table($("r-tbl"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: i > 0, fmt: function (r) { return esc(r[i]); }, sort: function (r) { return r[i]; } }; }), rows: cur.rows, empty: "No updates in this period." });
      };
      $("r-x").innerHTML = M.exportBar(function () {
        var all = P.updates.filter(function (u) { var f = $("r-from").value, t = $("r-to").value; return (!f || u.u_date >= f) && (!t || u.u_date <= t); });
        return Object.assign({}, cur, { sheets: [{ name: "Summary", header: cur.header, rows: cur.rows },
          { name: "All updates", header: ["Date", "Person", "Project", "Customer", "Work type", "Hours", "Status change", "Progress", "Work done"],
            rows: all.map(function (u) { var p = P.projects.filter(function (x) { return x.id === u.project_id; })[0] || {}; return [u.u_date, u.person, p.project_code || "", p.customer || "", u.work_type, M.num(u.hours), u.status || "", u.progress == null ? "" : u.progress, u.note]; }) },
          { name: "Projects", header: ["Project", "Customer", "Title", "Engineer", "Team", "Status", "Priority", "Progress %", "Start", "Target", "Delivered", "PO", "Order value", "Currency", "Hours"],
            rows: P.projects.map(function (p) { return [p.project_code, p.customer, p.title, p.engineer, (p.team || []).join(", "), p.status, p.priority, p.progress, p.start_date || "", p.target_date || "", p.delivered_date || "", p.po_number, M.num(p.po_value), p.po_currency || "INR", projHours(p)]; }) }] });
      }, function () { return "Project-report-" + M.today(); });
      ["r-from", "r-to", "r-by"].forEach(function (id) { $(id).onchange = build; });
      build();
    });
  }

  /* ---------- Settings (admin) ---------- */
  function settings(el) {
    return loadAll().then(function () {
      var s = P.settings || {}, admin = A.me.role === "admin";
      var prev = function (pre, n, pad) { return esc(pre + String(n).padStart(+pad || 1, "0")); };
      el.innerHTML = '<div class="card"><h3>Numbering series</h3><p class="hint" style="margin-top:0">Project codes are given when a PO is entered against a quotation in Sales CRM (or when a project is added here). Set the number the series should continue from.</p>' +
        '<div class="fgrid"><div><label>Project code prefix</label><input id="s-pp" value="' + esc(s.project_prefix || "MH") + '"></div><div><label>Next project number</label><input type="number" min="1" id="s-pn" value="' + (s.project_next || 1) + '"></div><div><label>Digits</label><input type="number" min="1" max="8" id="s-pd" value="' + (s.project_pad || 4) + '"></div>' +
        '<div><label>Quotation prefix</label><input id="s-qp" value="' + esc(s.quote_prefix || "QT-") + '"></div><div><label>Next quotation number</label><input type="number" min="1" id="s-qn" value="' + (s.quote_next || 1) + '"></div><div><label>Digits</label><input type="number" min="1" max="8" id="s-qd" value="' + (s.quote_pad || 4) + '"></div>' +
        '<div><label>Quotation suffix <span class="hint">({FY} = financial year)</span></label><input id="s-qs" placeholder="e.g. /{FY}" value="' + esc(s.quote_suffix || "") + '"></div></div>' +
        '<p>Next project code: <b id="s-pv">' + prev(s.project_prefix, s.project_next, s.project_pad) + '</b> · next quotation: <b id="s-qv">' + prev(s.quote_prefix, s.quote_next, s.quote_pad) + fy(s.quote_suffix) + "</b></p>" +
        '<div class="err" id="s-err"></div>' + (admin ? '<div class="foot"><button class="btn pri" id="s-save">Save series</button></div>' : '<p class="hint">Only an admin can change the series.</p>') + "</div>" +
        '<div class="grid gap"><div class="card"><h3>Project status steps</h3><div id="s-status"></div></div><div class="card"><h3>Work types (for daily updates)</h3><div id="s-work"></div></div><div class="card"><h3>Team roles</h3><div id="s-role"></div></div></div>';
      var upd = function () { $("s-pv").textContent = $("s-pp").value + String($("s-pn").value).padStart(+$("s-pd").value || 1, "0"); $("s-qv").textContent = $("s-qp").value + String($("s-qn").value).padStart(+$("s-qd").value || 1, "0") + fy($("s-qs").value); };
      ["s-pp", "s-pn", "s-pd", "s-qp", "s-qn", "s-qd", "s-qs"].forEach(function (id) { $(id).oninput = upd; if (!admin) $(id).disabled = true; });
      if ($("s-save")) $("s-save").onclick = function () {
        var o = { project_prefix: $("s-pp").value.trim(), project_next: Math.max(1, Math.round(+$("s-pn").value)), project_pad: Math.min(8, Math.max(1, Math.round(+$("s-pd").value))),
          quote_prefix: $("s-qp").value.trim(), quote_next: Math.max(1, Math.round(+$("s-qn").value)), quote_pad: Math.min(8, Math.max(1, Math.round(+$("s-qd").value))), quote_suffix: $("s-qs").value.trim(), updated_by: A.me.email, updated_at: new Date().toISOString() };
        if (!o.project_prefix) { $("s-err").textContent = "Enter the project prefix."; return; }
        M.sb.from("pm_settings").update(o).eq("id", 1).select().then(function (r) {
          if (r.error) throw r.error; if (!r.data || !r.data.length) throw new Error("Only an admin can change the series.");
          M.toast("Series saved."); return settings(el);
        }).catch(function (e) { $("s-err").textContent = M.msg(e); });
      };
      var listEditor = function (kind, box) {
        var items = list(kind, true);
        $(box).innerHTML = '<div class="wrap"><table><tbody>' + items.map(function (x, i) {
          return '<tr><td><input data-n="' + i + '" value="' + esc(x.name) + '" style="width:100%"' + (admin ? "" : " disabled") + '></td><td class="num"><input type="number" data-o="' + i + '" value="' + x.sort + '" style="width:60px" title="Order"' + (admin ? "" : " disabled") + "></td>" +
            (kind === "status" ? '<td><label class="chk" title="Counts as finished"><input type="checkbox" data-c="' + i + '"' + (x.closed ? " checked" : "") + (admin ? "" : " disabled") + "> finished</label></td>" : "") +
            '<td><label class="chk"><input type="checkbox" data-a="' + i + '"' + (x.active ? " checked" : "") + (admin ? "" : " disabled") + "> shown</label></td><td>" + (admin ? '<button class="btn sm" data-s="' + i + '">Save</button>' : "") + "</td></tr>";
        }).join("") + "</tbody></table></div>" + (admin ? '<div class="bar"><input id="' + box + '-new" placeholder="New ' + kind + '" style="flex:1"><button class="btn sm pri" id="' + box + '-add">+ Add</button></div>' : "");
        if (!admin) return;
        $(box + "-add").onclick = function () { var n = $(box + "-new").value.trim(); if (!n) return; addList(kind, n).then(function () { listEditor(kind, box); }).catch(function (e) { M.toast(M.msg(e), true); }); };
        $(box).querySelectorAll("button[data-s]").forEach(function (b) {
          b.onclick = function () {
            var i = +b.dataset.s, x = items[i], q = function (a) { return $(box).querySelector("[data-" + a + '="' + i + '"]'); };
            var o = { name: q("n").value.trim(), sort: +q("o").value || 100, active: q("a").checked }; if (kind === "status") o.closed = q("c").checked;
            M.update("pm_lists", x.id, o).then(function () { return loadAll(); }).then(function () { M.toast("Saved."); listEditor(kind, box); }).catch(function (e) { M.toast(M.msg(e), true); });
          };
        });
      };
      listEditor("status", "s-status"); listEditor("work", "s-work"); listEditor("role", "s-role");
    });
  }

  A.start({
    module: "projects", title: "Project Management",
    tabs: [{ key: "dash", label: "Dashboard", render: dash }, { key: "projects", label: "Projects", render: projectsTab }, { key: "board", label: "Status board", render: board },
      { key: "updates", label: "Daily updates", render: updatesTab }, { key: "team", label: "Team", render: teamTab }, { key: "reports", label: "Reports", render: reports },
      { key: "settings", label: "Settings", render: settings }]
  });
})();
