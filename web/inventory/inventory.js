/* Inventory - standard stock management */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var items = [], moves = [], depts = [];
  var DEPT_DEFAULT = ["Electrical", "Mechanical", "General"], ADD = "__add__";
  function loadItems() {
    return Promise.all([M.all("inv_items", { order: "name" }), M.all("inv_lists", { order: "sort" }).catch(function () { return []; })]).then(function (r) {
      items = r[0]; depts = r[1].filter(function (x) { return x.kind === "department" && x.active; }).map(function (x) { return x.name; }); return items;
    });
  }
  function deptList() {
    var seen = {}, out = [];
    DEPT_DEFAULT.concat(depts).concat(items.map(function (i) { return i.department; }).sort()).forEach(function (d) { if (d && !seen[d.toLowerCase()]) { seen[d.toLowerCase()] = 1; out.push(d); } });
    return out;
  }
  // department dropdown in the item form: ＋ Add new department (saved in inv_lists)
  function wireDept(sel) {
    if (!sel) return;
    var cur = sel.value;
    sel.innerHTML = deptList().map(function (d) { return '<option value="' + esc(d) + '">' + esc(d) + "</option>"; }).join("") + (canItems() ? '<option value="' + ADD + '">＋ Add new department…</option>' : "");
    sel.value = cur && deptList().indexOf(cur) >= 0 ? cur : "General";
    var prev = sel.value;
    sel.onchange = function () {
      if (sel.value !== ADD) { prev = sel.value; return; }
      sel.value = prev;
      var n = window.prompt("New department:", ""); if (!n || !n.trim()) return;
      n = n.trim();
      M.insert("inv_lists", { kind: "department", name: n, sort: 100 }).catch(function (e) { if (!/already exists|duplicate/i.test(M.msg(e))) throw e; })
        .then(function () { if (depts.indexOf(n) < 0) depts.push(n); wireDept(sel); sel.value = n; prev = n; M.toast("Department " + n + " added."); })
        .catch(function (e) { M.toast(M.msg(e), true); });
    };
  }
  function loadMoves(opts) {
    return M.all("inv_movements", Object.assign({ select: "*, item:inv_items(name,code,unit)", order: "ts", asc: false }, opts || {}))
      .then(function (r) { r.forEach(function (m) { m.item_name = m.item ? m.item.name : "(deleted)"; m.item_code = m.item ? m.item.code : ""; m.unit = m.item ? m.item.unit : ""; }); moves = r; return r; });
  }
  function status(i) { return M.num(i.qty) <= 0 ? "Out" : (M.num(i.min_qty) > 0 && M.num(i.qty) <= M.num(i.min_qty) ? "Low" : "OK"); }
  var ST_KIND = { OK: "ok", Low: "warn", Out: "bad" };
  function value(i) { return M.r2(M.num(i.qty) * M.num(i.unit_cost)); }
  function label(i) { return (i.code ? i.code + " - " : "") + i.name + (i.part_no ? " (" + i.part_no + ")" : ""); }
  var ITEM_COLS = [
    { key: "name", label: "Product", fmt: function (i) { return "<b>" + esc(i.name) + "</b>" + (i.code ? '<div class="hint">' + esc(i.code) + "</div>" : ""); } },
    { key: "part_no", label: "Part no." }, { key: "make", label: "Make" }, { key: "department", label: "Department" },
    { key: "qty", label: "In stock", num: true, fmt: function (i) { return "<b>" + M.fmtNum(i.qty) + "</b> " + esc(i.unit); }, text: function (i) { return M.num(i.qty); } },
    { key: "unit_cost", label: "Rate", num: true, fmt: function (i) { return M.money(i.unit_cost); }, text: function (i) { return M.num(i.unit_cost); } },
    { key: "value", label: "Value", num: true, fmt: function (i) { return M.money(value(i)); }, text: value, sort: value },
    { key: "vendor", label: "Vendor" },
    { key: "status", label: "Status", fmt: function (i) { return M.pill(status(i), ST_KIND[status(i)]); }, text: status, sort: status },
    { key: "location", label: "Location" }];
  var ITEM_EXPORT = [{ key: "code", label: "Code" }, { key: "prefix", label: "Prefix" }, { key: "name", label: "Product name" }, { key: "part_no", label: "Part number" }, { key: "make", label: "Make" },
    { key: "department", label: "Department" }, { key: "category", label: "Category" }, { key: "unit", label: "Unit" }, { key: "location", label: "Location" },
    { key: "qty", label: "Qty", text: function (i) { return M.num(i.qty); } }, { key: "min_qty", label: "Min qty", text: function (i) { return M.num(i.min_qty); } },
    { key: "unit_cost", label: "Rate", text: function (i) { return M.num(i.unit_cost); } }, { key: "value", label: "Value", text: value }, { key: "status", label: "Status", text: status },
    { key: "vendor", label: "Vendor" }, { key: "remarks", label: "Remarks" }, { key: "active", label: "Active", text: function (i) { return i.active ? "Yes" : "No"; } }, { key: "description", label: "Description" }];
  // pop-up list behind a chart / count
  function drillItems(title, rows) {
    rows = rows.slice().sort(function (a, b) { return value(b) - value(a) || a.name.localeCompare(b.name); });
    M.openModal("<h2>" + esc(title) + '</h2><div class="sub">' + rows.length + " item(s) · stock value " + M.money(rows.reduce(function (s, i) { return s + value(i); }, 0)) + '</div><div id="dr-t" style="max-height:60vh;overflow:auto"></div>' +
      '<div class="foot"><button class="btn" id="dr-x">⬇ Excel</button><button class="btn pri" id="dr-c">Close</button></div>', { wide: true });
    M.table($("dr-t"), { columns: ITEM_COLS, rows: rows, empty: "Nothing here." });
    $("dr-c").onclick = M.closeModal;
    $("dr-x").onclick = function () { M.exportExcel(title, [{ name: "Items", header: ITEM_EXPORT.map(function (c) { return c.label; }), rows: rows.map(function (i) { return ITEM_EXPORT.map(function (c) { return c.text ? c.text(i) : (i[c.key] == null ? "" : i[c.key]); }); }) }]); };
  }
  function drillMoves(title, rows) {
    M.openModal("<h2>" + esc(title) + '</h2><div class="sub">' + rows.length + ' entr' + (rows.length === 1 ? "y" : "ies") + '</div><div id="dr-t" style="max-height:60vh;overflow:auto"></div><div class="foot"><button class="btn pri" id="dr-c">Close</button></div>', { wide: true });
    M.table($("dr-t"), { columns: MOVE_COLS, rows: rows, empty: "Nothing here." });
    $("dr-c").onclick = M.closeModal;
  }
  var canItems = function () { return A.canWrite() && A.hasTab("items"); };
  var canMove = function () { return A.canWrite() && (A.hasTab("move") || A.hasTab("items")); };

  /* stock in / out dialog (also used from the item list) */
  function moveModal(item, type, after) {
    var f = [
      { key: "type", label: "Entry", type: "select", options: [{ value: "in", label: "Stock IN (+)" }, { value: "out", label: "Stock OUT (-)" }], "default": type || "in", required: true },
      { key: "qty", label: "Quantity (" + item.unit + ")", type: "number", min: 0, required: true },
      { key: "reference", label: "Reference (project / PO / reason)" },
      { key: "by_name", label: "Done by", "default": A.me.name, required: true },
      { key: "notes", label: "Notes", type: "textarea", rows: 2 }];
    M.modalForm("<h2>" + esc(item.name) + '</h2><div class="sub">In stock now: <b>' + M.fmtNum(item.qty) + " " + esc(item.unit) + "</b></div>" + M.formHtml(f, {}, "mv-"), "Save", function () {
      var o = M.readForm(f, "mv-");
      if (!(o.qty > 0)) throw new Error("Quantity must be more than 0.");
      o.item_id = item.id;
      return M.insert("inv_movements", o).then(function () { M.toast("Stock " + (o.type === "in" ? "added." : "reduced.")); if (after) after(); });
    });
  }

  var MOVE_COLS = [
    { key: "ts", label: "Date & time", fmt: function (m) { return esc(M.fmtDateTime(m.ts)); }, text: function (m) { return M.fmtDateTime(m.ts); } },
    { key: "item_code", label: "Code" }, { key: "item_name", label: "Item" },
    { key: "type", label: "Entry", fmt: function (m) { return m.type === "in" ? '<span class="plus">IN</span>' : '<span class="minus">OUT</span>'; }, text: function (m) { return m.type === "in" ? "IN" : "OUT"; } },
    { key: "qty", label: "Qty", num: true, fmt: function (m) { return '<span class="' + (m.type === "in" ? "plus" : "minus") + '">' + (m.type === "in" ? "+" : "-") + M.fmtNum(m.qty) + "</span> " + esc(m.unit); }, text: function (m) { return (m.type === "in" ? 1 : -1) * M.num(m.qty); } },
    { key: "balance_after", label: "Balance after", num: true, fmt: function (m) { return m.balance_after == null ? "" : M.fmtNum(m.balance_after); }, text: function (m) { return m.balance_after == null ? "" : M.num(m.balance_after); } },
    { key: "reference", label: "Reference" }, { key: "by_name", label: "Done by" }, { key: "notes", label: "Notes", cls: "wrapcell" }];

  /* ---------- tabs ---------- */
  function dash(el) {
    var since = M.ymd(new Date(Date.now() - 30 * 86400000));
    return Promise.all([loadItems(), loadMoves({ gte: { ts: since } })]).then(function () {
      var all = items.filter(function (i) { return i.active; });
      var F = [["department", "All departments"], ["category", "All categories"], ["make", "All makes"], ["vendor", "All vendors"], ["location", "All locations"]];
      el.innerHTML = '<div class="card dfilt"><div class="bar" style="margin:0"><b class="hint" style="margin:0">Filter the dashboard:</b>' +
        F.map(function (f) { return '<select id="df-' + f[0] + '"><option value="">' + f[1] + "</option>" + M.uniq(all.map(function (i) { return i[f[0]]; })).map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + "</option>"; }).join("") + "</select>"; }).join("") +
        '<select id="df-status"><option value="">All status</option><option>OK</option><option>Low</option><option>Out</option></select><button class="btn sm" id="df-clear">Clear</button>' +
        '<span class="hint" style="margin:0">Click any chart, bar or count to see the items.</span></div></div>' +
        '<div id="d-c"></div><div class="grid"><div class="card"><h3>Stock status</h3><div id="d-st"></div></div>' +
        '<div class="card"><h3>Stock value by department</h3><div id="d-dep"></div></div>' +
        '<div class="card"><h3>Stock value by category</h3><div id="d-cat"></div></div><div class="card"><h3>Items by make</h3><div id="d-make"></div></div>' +
        '<div class="card"><h3>Stock value by vendor</h3><div id="d-ven"></div></div><div class="card"><h3>In vs out (last 30 days, qty)</h3><div id="d-io"></div></div>' +
        '<div class="card"><h3>Most used items (out, 30 days)</h3><div id="d-top"></div></div><div class="card"><h3>Stock value by location</h3><div id="d-loc"></div></div>' +
        '<div class="card"><h3>Low / out – shortfall to minimum</h3><div id="d-short"></div></div></div>' +
        '<div class="card gap"><h3>Latest movements</h3><div id="d-mv"></div></div>';
      function draw() {
        var fv = {}; F.forEach(function (f) { fv[f[0]] = $("df-" + f[0]).value; }); var fs = $("df-status").value;
        var act = all.filter(function (i) { return F.every(function (f) { return !fv[f[0]] || i[f[0]] === fv[f[0]]; }) && (!fs || status(i) === fs); });
        var ids = {}; act.forEach(function (i) { ids[i.id] = 1; });
        var filtered = F.some(function (f) { return fv[f[0]]; }) || fs;
        var mv = moves.filter(function (m) { return !filtered || ids[m.item_id]; });
        var today = M.today();
        M.counts("d-c", [
          { label: "Items", value: act.length, cls: "g1" }, { label: "Stock value", value: M.money(act.reduce(function (s, i) { return s + value(i); }, 0)), cls: "g5" },
          { label: "Low stock", value: act.filter(function (i) { return status(i) === "Low"; }).length, cls: "g3" },
          { label: "Out of stock", value: act.filter(function (i) { return status(i) === "Out"; }).length, cls: "g4" },
          { label: "Movements today", value: mv.filter(function (m) { return M.ymd(new Date(m.ts)) === today; }).length, cls: "g2" }]);
        var cards = $("d-c").querySelectorAll(".count");
        var clicks = [function () { drillItems("All items", act); }, function () { drillItems("Stock value", act.filter(function (i) { return value(i) > 0; })); },
          function () { drillItems("Low stock", act.filter(function (i) { return status(i) === "Low"; })); }, function () { drillItems("Out of stock", act.filter(function (i) { return status(i) === "Out"; })); },
          function () { drillMoves("Movements today", mv.filter(function (m) { return M.ymd(new Date(m.ts)) === today; })); }];
        cards.forEach(function (c, ix) { c.style.cursor = "pointer"; c.title = "Click to see the list"; c.onclick = clicks[ix]; });
        var by = function (key, title) { return function (lab) { drillItems(title + ": " + lab, act.filter(function (i) { return (i[key] || "(blank)") === lab; })); }; };
        var g = function (key) { return function (i) { return i[key] || "(blank)"; }; };
        M.pie("d-st", M.groupSum(act, status), { colors: { OK: "#22c55e", Low: "#f59e0b", Out: "#ef4444" }, onClick: function (lab) { drillItems(lab + " items", act.filter(function (i) { return status(i) === lab; })); } });
        M.pie("d-dep", M.groupSum(act, g("department"), value), { donut: true, fmt: M.money, centerLabel: "value", onClick: by("department", "Department") });
        M.pie("d-cat", M.groupSum(act, g("category"), value), { donut: true, fmt: M.money, top: 8, centerLabel: "value", onClick: by("category", "Category") });
        M.pie("d-make", M.groupSum(act, g("make")), { top: 8, onClick: by("make", "Make") });
        M.bars("d-ven", M.groupSum(act, g("vendor"), value), { fmt: M.money, onClick: by("vendor", "Vendor") });
        var ioIn = mv.filter(function (m) { return m.type === "in" && m.reference !== "Opening stock"; }), ioOut = mv.filter(function (m) { return m.type === "out"; });
        M.pie("d-io", [{ label: "In", value: ioIn.reduce(function (s, m) { return s + M.num(m.qty); }, 0) }, { label: "Out", value: ioOut.reduce(function (s, m) { return s + M.num(m.qty); }, 0) }],
          { colors: { In: "#22c55e", Out: "#ef4444" }, onClick: function (lab) { drillMoves("Stock " + lab.toUpperCase() + " – last 30 days", lab === "In" ? ioIn : ioOut); } });
        M.bars("d-top", M.groupSum(ioOut, function (m) { return m.item_name; }, function (m) { return m.qty; }), { onClick: function (lab) { drillMoves("Used: " + lab + " – last 30 days", ioOut.filter(function (m) { return m.item_name === lab; })); } });
        M.bars("d-loc", M.groupSum(act, g("location"), value), { fmt: M.money, onClick: by("location", "Location") });
        var low = act.filter(function (i) { return status(i) !== "OK"; });
        M.bars("d-short", low.map(function (i) { return { label: i.name, value: Math.max(0, M.num(i.min_qty) - M.num(i.qty)) }; }).sort(function (a, b) { return b.value - a.value; }),
          { onClick: function (lab) { drillItems("To reorder: " + lab, low.filter(function (i) { return i.name === lab; })); } });
        M.table($("d-mv"), { columns: MOVE_COLS.slice(0, 8), rows: mv.slice(0, 12), empty: "No movements in the last 30 days." });
      }
      el.querySelectorAll(".dfilt select").forEach(function (s2) { s2.onchange = draw; });
      $("df-clear").onclick = function () { el.querySelectorAll(".dfilt select").forEach(function (s2) { s2.value = ""; }); draw(); };
      draw();
    });
  }

  function itemsTab(el) {
    var can = canItems();
    return M.crud(el, {
      title: "Items", itemName: "item", table: "inv_items", exportName: "Inventory-Items", load: loadItems, wideView: true,
      canAdd: false, canEdit: can, canDelete: A.canDelete(),
      fields: function (i) {
        return [
          { key: "name", label: "Product name", required: true }, { key: "part_no", label: "Part number" },
          { key: "make", label: "Make", type: "datalist", list: M.uniq(items.map(function (x) { return x.make; })) },
          { key: "department", label: "Department", type: "select", options: deptList(), "default": "General", required: true },
          i ? { key: "qty", label: "Current qty (change via Stock In / Out)", type: "number", readonly: true } : { key: "qty", label: "Opening qty", type: "number", min: 0 },
          { key: "unit", label: "Unit", "default": "Nos", type: "datalist", list: ["Nos", "Pcs", "Set", "Kg", "Mtr", "Box", "Ltr", "Roll"] },
          { key: "unit_cost", label: "Rate (₹ per unit)", type: "number", min: 0 },
          { key: "vendor", label: "Vendor", type: "datalist", list: M.uniq(items.map(function (x) { return x.vendor; })) },
          { key: "category", label: "Category", type: "datalist", list: M.uniq(items.map(function (x) { return x.category; })), "default": "General" },
          { key: "location", label: "Location / rack", type: "datalist", list: M.uniq(items.map(function (x) { return x.location; })) },
          { key: "min_qty", label: "Minimum qty (reorder level)", type: "number", min: 0 },
          { key: "code", label: "Item code (Microhub prefix – fixed)", readonly: true },
          { key: "active", label: "Active", type: "checkbox", "default": true },
          { key: "remarks", label: "Remarks", type: "textarea", rows: 2 },
          { key: "description", label: "Description / specification", type: "textarea" }];
      },
      search: function (i) { return [i.code, i.prefix, i.name, i.part_no, i.make, i.vendor, i.department, i.category, i.location, i.remarks, i.description].join(" "); },
      afterForm: function () { wireDept($("cf-department")); },
      exportCols: ITEM_EXPORT,
      filters: [
        { key: "department", label: "Department", options: function (r) { return M.uniq(r.map(function (i) { return i.department; })); } },
        { key: "prefix", label: "Prefix", options: function (r) { return M.uniq(r.map(function (i) { return i.prefix; })); } },
        { key: "make", label: "Make", options: function (r) { return M.uniq(r.map(function (i) { return i.make; })); } },
        { key: "vendor", label: "Vendor", options: function (r) { return M.uniq(r.map(function (i) { return i.vendor; })); } },
        { key: "category", label: "Category", options: function (r) { return M.uniq(r.map(function (i) { return i.category; })); } },
        { key: "location", label: "Location", options: function (r) { return M.uniq(r.map(function (i) { return i.location; })); } },
        { key: "qty", label: "Status", options: ["OK", "Low", "Out"], match: function (i, v) { return status(i) === v; } },
        { key: "active", label: "Active", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }], match: function (i, v) { return String(i.active) === v; } }],
      columns: ITEM_COLS,
      summary: function (rows) {
        return '<p class="summary"><b>' + rows.length + "</b> item(s) &middot; Stock value <b>" + M.money(rows.reduce(function (s, i) { return s + value(i); }, 0)) +
          "</b> &middot; Low <b>" + rows.filter(function (i) { return status(i) === "Low"; }).length + "</b> &middot; Out <b>" + rows.filter(function (i) { return status(i) === "Out"; }).length + "</b></p>";
      },
      prepare: function (o, i) { if (i) delete o.qty; return o; },
      viewTitle: function (i) { return i.name; },
      view: function (i) {
        return '<dl class="view">' + [["Part number", i.part_no], ["Make", i.make], ["Department", i.department], ["Code", i.code], ["Category", i.category], ["Location", i.location], ["In stock", M.fmtNum(i.qty) + " " + i.unit],
          ["Minimum qty", M.fmtNum(i.min_qty)], ["Status", status(i)], ["Rate", M.money(i.unit_cost)], ["Stock value", M.money(value(i))], ["Vendor", i.vendor],
          ["Active", i.active ? "Yes" : "No"], ["Remarks", i.remarks], ["Description", i.description]].map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") +
          '</dl><h3 style="margin:16px 0 6px">Movement history</h3><div id="iv-hist"><div class="hint">Loading…</div></div>';
      },
      afterView: function (i) {
        M.all("inv_movements", { eq: { item_id: i.id }, order: "ts", asc: false }).then(function (r) {
          r.forEach(function (m) { m.item_name = i.name; m.item_code = i.code; m.unit = i.unit; });
          if ($("iv-hist")) M.table($("iv-hist"), { columns: [MOVE_COLS[0], MOVE_COLS[3], MOVE_COLS[4], MOVE_COLS[5], MOVE_COLS[6], MOVE_COLS[7]], rows: r, empty: "No movements yet." });
        });
      },
      extraActions: function () { return canMove() ? M.actBtn("in", "+ In", "") + M.actBtn("out", "− Out", "") : ""; },
      on: {
        "in": function (i) { moveModal(i, "in", function () { itemCtx.reload(); }); },
        out: function (i) { moveModal(i, "out", function () { itemCtx.reload(); }); }
      },
      toolbar: function (tb, ctx) {
        if (!can) return;
        tb.innerHTML = '<button class="btn pri" id="iv-new">＋ Add new item</button> <button class="btn" id="iv-tpl">Template</button> <button class="btn" id="iv-up">⬆ Upload Excel</button> ';
        $("iv-new").onclick = function () { A.go("add"); };
        $("iv-tpl").onclick = function () {
          M.exportExcel("inventory-upload-template", [{ name: "Items", header: ["Product Name", "Part No", "Make", "Department", "Qty", "Rate", "Vendor", "Remarks", "Unit", "Category", "Location", "Min Qty", "Code", "Description"],
            rows: [["Resistor 10k 0805", "RC0805FR-0710KL", "Yageo", "Electrical", 500, 0.5, "Element14", "", "Nos", "Electronics", "Rack A1", 100, "", ""],
              ["SS linear rod 8 mm", "LR-8-300", "Misumi", "Mechanical", 20, 450, "Misumi India", "300 mm length", "Nos", "Hardware", "Rack M2", 4, "", ""]] }]);
        };
        $("iv-up").onclick = function () {
          M.pickFile().then(importItems).then(function (r) { if (r) { M.toast(r); return ctx.reload(); } }).catch(function (e) { M.toast(M.msg(e), true); });
        };
      }
    }).then(function (c) { itemCtx = c; });
  }
  var itemCtx = { reload: function () {} };

  function importItems(rows) {
    var byName = {}; items.forEach(function (i) { byName[i.name.toLowerCase()] = i; });
    var add = [], upd = [], seen = {}, skipped = 0;
    rows.forEach(function (r) {
      var name = String(M.pick(r, ["Product Name", "Item Name", "Name", "Item", "Product", "Description"]) || "").trim();
      if (!name || seen[name.toLowerCase()]) { skipped++; return; }
      seen[name.toLowerCase()] = 1;
      var n = function (keys) { var v = M.pick(r, keys); return v !== "" && isFinite(Number(v)) ? Math.max(0, Number(v)) : null; };
      var o = { name: name };
      var code = String(M.pick(r, ["Code", "Item Code", "SKU", "Part No"]) || ""); if (code) o.code = code;
      ["category", "unit", "location"].forEach(function (k) { var v = String(M.pick(r, [k, k === "unit" ? "UOM" : k === "location" ? "Rack" : "Group"]) || ""); if (v) o[k] = v; });
      [["part_no", ["Part No", "Part Number", "Part No.", "MPN"]], ["make", ["Make", "Brand", "Manufacturer"]], ["vendor", ["Vendor", "Supplier"]], ["department", ["Department", "Dept"]], ["remarks", ["Remarks", "Remark", "Notes"]]]
        .forEach(function (x) { var v = String(M.pick(r, x[1]) || "").trim(); if (v) o[x[0]] = v; });
      var desc = String(M.pick(r, ["Description", "Specification"]) || ""); if (desc && desc !== name) o.description = desc;
      var mn = n(["Min Qty", "Minimum", "Reorder Level", "Min"]); if (mn != null) o.min_qty = mn;
      var uc = n(["Unit Cost", "Rate", "Price", "Cost"]); if (uc != null) o.unit_cost = uc;
      var ex = byName[name.toLowerCase()];
      if (ex) upd.push([ex.id, o]);
      else { var q = n(["Opening Qty", "Qty", "Quantity", "Stock"]); if (q != null) o.qty = q; add.push(o); }
    });
    if (!add.length && !upd.length) throw new Error("No item names found. The first row must be headings, with an 'Item Name' column.");
    if (!confirm("Add " + add.length + " new item(s) and update " + upd.length + " existing item(s)? (Quantities of existing items are not changed; use Stock In / Out.)")) return null;
    return (add.length ? M.insert("inv_items", add) : Promise.resolve()).then(function () {
      return upd.reduce(function (ch, u) { return ch.then(function () { return M.update("inv_items", u[0], u[1]); }); }, Promise.resolve());
    }).then(function () { return "Imported: " + add.length + " added, " + upd.length + " updated" + (skipped ? ", " + skipped + " skipped" : "") + "."; });
  }

  /* ---------- Add New Item (own tab, step by step) ---------- */
  // next code for a prefix, as the database will give it (PREFIX-001, PREFIX-002 …)
  function nextCode(pfx) {
    pfx = String(pfx || "").toUpperCase(); if (!/^[A-Z0-9]{2,4}$/.test(pfx)) return "";
    var re = new RegExp("^" + pfx + "-(\\d+)$", "i"), mx = 0;
    items.forEach(function (i) { var m = re.exec(i.code || ""); if (m) mx = Math.max(mx, +m[1]); });
    return pfx + "-" + ("00" + (mx + 1)).slice(-Math.max(3, String(mx + 1).length));
  }
  function addTab(el) {
    if (!canItems()) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    return loadItems().then(function () {
      var used = {}; items.forEach(function (i) { if (i.prefix) used[i.prefix] = (used[i.prefix] || 0) + 1; });
      var dl = function (id, list) { return '<datalist id="' + id + '">' + M.uniq(list).map(function (v) { return '<option value="' + esc(v) + '">'; }).join("") + "</datalist>"; };
      el.innerHTML = '<div class="card addcard"><h2 style="margin-top:0">＋ Add new item</h2><p class="hint" style="margin-top:-6px">Fill the boxes from top to bottom. Boxes with <span class="req">*</span> are required.</p>' +
        '<div class="astep"><div class="anum">1</div><div class="abody"><h3>What is the item?</h3><div class="fgrid">' +
          '<div class="full"><label for="an-name">Product name <span class="req">*</span></label><input id="an-name" placeholder="e.g. Resistor 10k 0805, SS linear rod 8 mm" autocomplete="off"></div>' +
          '<div><label for="an-part">Part number</label><input id="an-part"></div>' +
          '<div><label for="an-make">Make</label><input id="an-make" list="an-dl-make"></div>' +
          '<div><label for="an-dept">Department <span class="req">*</span></label><select id="an-dept"></select></div>' +
          '<div><label for="an-cat">Category</label><input id="an-cat" list="an-dl-cat" placeholder="e.g. Electronics, Hardware"></div></div></div></div>' +
        '<div class="astep"><div class="anum">2</div><div class="abody"><h3>Microhub prefix &amp; item code</h3>' +
          '<p class="hint">The prefix (2–4 letters) names the item family, e.g. <b>RES</b> for resistors. The system gives the next number: RES-001, RES-002 … The code cannot be changed later, so every movement can be tracked by it.</p>' +
          '<div class="fgrid"><div><label for="an-pfx">Prefix <span class="req">*</span></label><input id="an-pfx" maxlength="4" style="text-transform:uppercase;font-weight:700;letter-spacing:1px" placeholder="e.g. RES"></div>' +
          '<div><label>Item code will be</label><div class="acode" id="an-code">–</div></div></div>' +
          '<div class="pfxrow"><span class="hint">Suggested:</span> <span id="an-sug"></span></div>' +
          (Object.keys(used).length ? '<div class="pfxrow"><span class="hint">Already used:</span> ' + Object.keys(used).sort().map(function (k) { return '<button type="button" class="chip pfx" data-p="' + esc(k) + '">' + esc(k) + " <small>(" + used[k] + ")</small></button>"; }).join(" ") + "</div>" : "") +
        "</div></div>" +
        '<div class="astep"><div class="anum">3</div><div class="abody"><h3>Stock &amp; price</h3><div class="fgrid">' +
          '<div><label for="an-qty">Opening quantity</label><input id="an-qty" type="number" min="0" step="any" value="0"></div>' +
          '<div><label for="an-unit">Unit</label><input id="an-unit" list="an-dl-unit" value="Nos"></div>' +
          '<div><label for="an-rate">Rate (₹ per unit)</label><input id="an-rate" type="number" min="0" step="any"></div>' +
          '<div><label for="an-min">Minimum qty (reorder level)</label><input id="an-min" type="number" min="0" step="any"></div>' +
          '<div><label for="an-loc">Location / rack</label><input id="an-loc" list="an-dl-loc"></div></div></div></div>' +
        '<div class="astep"><div class="anum">4</div><div class="abody"><h3>Supplier &amp; notes</h3><div class="fgrid">' +
          '<div><label for="an-vendor">Vendor</label><input id="an-vendor" list="an-dl-vendor"></div>' +
          '<div class="full"><label for="an-rem">Remarks</label><input id="an-rem"></div>' +
          '<div class="full"><label for="an-desc">Description / specification</label><textarea id="an-desc" rows="2"></textarea></div></div></div></div>' +
        '<div class="err" id="an-err"></div><div class="foot" style="justify-content:flex-start"><button class="btn pri big" id="an-save">✔ Add item</button><button class="btn big" id="an-save2">✔ Add and add another</button></div></div>' +
        dl("an-dl-make", items.map(function (x) { return x.make; })) + dl("an-dl-cat", items.map(function (x) { return x.category; }).concat(["General"])) +
        dl("an-dl-unit", ["Nos", "Pcs", "Set", "Kg", "Mtr", "Box", "Ltr", "Roll"]) + dl("an-dl-loc", items.map(function (x) { return x.location; })) + dl("an-dl-vendor", items.map(function (x) { return x.vendor; }));
      wireDept($("an-dept"));
      var pfxTouched = false;
      var showCode = function () { var c = nextCode($("an-pfx").value); $("an-code").textContent = c || "–"; $("an-code").classList.toggle("ok", !!c); };
      var suggest = function () {
        // item families: first letters of the first word (RES for Resistor), an already-used family first
        var w = String($("an-name").value || "").toUpperCase().replace(/[^A-Z ]+/g, " ").trim().split(/\s+/)[0] || "";
        var base = w.length >= 2 ? [w.slice(0, 3), w.slice(0, 4), (w[0] + w.slice(1).replace(/[AEIOU]/g, "")).slice(0, 3)] : [];
        var fam = Object.keys(used).filter(function (k) { return base.indexOf(k) >= 0 || (w && k.length >= 3 && w.indexOf(k) === 0); });
        var sug = fam.concat(base).concat(M.suggestPrefixes($("an-name").value, [])).filter(function (k, ix, arr) { return k && k.length >= 2 && arr.indexOf(k) === ix; }).slice(0, 6);
        $("an-sug").innerHTML = sug.length ? sug.map(function (k) { return '<button type="button" class="chip pfx" data-p="' + esc(k) + '">' + esc(k) + (used[k] ? " <small>(" + used[k] + " used)</small>" : "") + "</button>"; }).join(" ") : '<span class="hint">type the product name</span>';
        if (!pfxTouched) { $("an-pfx").value = sug[0] || ""; showCode(); }
      };
      $("an-name").oninput = suggest;
      $("an-pfx").oninput = function () { pfxTouched = !!this.value; this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4); showCode(); };
      el.onclick = function (e) { var c = e.target.closest(".chip.pfx"); if (!c) return; $("an-pfx").value = c.dataset.p; pfxTouched = true; showCode(); };
      suggest();
      var save = function (again) {
        var b = again ? $("an-save2") : $("an-save"); $("an-err").textContent = "";
        var o = { name: $("an-name").value.trim(), part_no: $("an-part").value.trim() || null, make: $("an-make").value.trim() || null, department: $("an-dept").value,
          category: $("an-cat").value.trim() || "General", prefix: $("an-pfx").value.trim().toUpperCase(), qty: M.num($("an-qty").value), unit: $("an-unit").value.trim() || "Nos",
          unit_cost: M.num($("an-rate").value), min_qty: M.num($("an-min").value), location: $("an-loc").value.trim() || null, vendor: $("an-vendor").value.trim() || null,
          remarks: $("an-rem").value.trim() || null, description: $("an-desc").value.trim() || null, active: true };
        try {
          if (!o.name) { $("an-name").focus(); throw new Error("Enter the product name."); }
          if (!o.department || o.department === ADD) throw new Error("Choose the department.");
          if (!/^[A-Z0-9]{2,4}$/.test(o.prefix)) { $("an-pfx").focus(); throw new Error("Enter a prefix of 2 to 4 letters (or pick a suggestion)."); }
          if (o.qty < 0 || o.unit_cost < 0 || o.min_qty < 0) throw new Error("Quantity, rate and minimum cannot be negative.");
        } catch (e) { $("an-err").textContent = e.message; return; }
        b.disabled = true;
        M.insert("inv_items", o).then(loadItems).then(function () {
          var mine = items.filter(function (i) { return i.prefix === o.prefix && i.name === o.name; }).sort(function (a, c) { return String(c.created_at || "").localeCompare(String(a.created_at || "")) || String(c.code).localeCompare(String(a.code)); })[0];
          M.toast("Added " + (mine && mine.code ? mine.code + " – " : "") + o.name + ".");
          if (again) { var dep = o.department, pf = o.prefix; return addTab(el).then(function () { $("an-dept").value = dep; $("an-pfx").value = pf; $("an-pfx").dispatchEvent(new Event("input")); $("an-name").focus(); }); }
          A.go("items");
        }).catch(function (e) { $("an-err").textContent = M.msg(e); b.disabled = false; });
      };
      $("an-save").onclick = function () { save(false); };
      $("an-save2").onclick = function () { save(true); };
      $("an-name").focus();
    });
  }

  /* ---------- Stock In / Stock Out (separate, simple screens) ---------- */
  function moveTab(el, type) {
    if (!canMove()) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    var IN = type === "in";
    return Promise.all([loadItems(), loadMoves({ gte: { ts: M.ymd(new Date(Date.now() - 7 * 86400000)) } })]).then(function () {
      var act = items.filter(function (i) { return i.active; }), recent = moves.filter(function (m) { return m.type === type; });
      el.innerHTML = '<div class="card movecard ' + (IN ? "in" : "out") + '"><h2 style="margin-top:0">' + (IN ? "⬇ Stock IN – material received" : "⬆ Stock OUT – material issued / used") + "</h2>" +
        '<p class="hint" style="margin-top:-6px">' + (IN ? "Use this when material comes into the store. The quantity is added." : "Use this when material is taken out of the store. The quantity is reduced.") + "</p>" +
        '<div class="fgrid"><div class="full"><label for="sm-item">1. Item <span class="req">*</span></label><input id="sm-item" list="sm-items" placeholder="Type the code, name or part number…" autocomplete="off"><datalist id="sm-items">' +
        act.map(function (i) { return '<option value="' + esc(label(i)) + '">'; }).join("") + '</datalist><div class="sm-now" id="sm-now"></div></div>' +
        '<div><label for="sm-qty">2. Quantity ' + (IN ? "received" : "taken out") + ' <span class="req">*</span></label><input id="sm-qty" type="number" min="0" step="any" inputmode="decimal" class="bigin"></div>' +
        '<div><label for="sm-ref">3. ' + (IN ? "Invoice / PO / challan no." : "Project code / reason") + '</label><input id="sm-ref" list="sm-refs"><datalist id="sm-refs">' +
        M.uniq(recent.map(function (m) { return m.reference; })).map(function (v) { return '<option value="' + esc(v) + '">'; }).join("") + "</datalist></div>" +
        '<div><label for="sm-by">4. ' + (IN ? "Received by" : "Taken by / issued to") + ' <span class="req">*</span></label><input id="sm-by" value="' + esc(A.me.name) + '"></div>' +
        '<div><label for="sm-notes">Notes</label><input id="sm-notes"></div></div>' +
        '<div class="err" id="sm-err"></div><div class="foot" style="justify-content:flex-start"><button class="btn big ' + (IN ? "go" : "badfill") + '" id="sm-go">' + (IN ? "⬇ Save Stock IN" : "⬆ Save Stock OUT") + "</button></div></div>" +
        '<div class="card gap"><h3>' + (IN ? "Stock IN" : "Stock OUT") + " entries in the last 7 days</h3><div id=\"sm-recent\"></div></div>";
      function find() { var v = $("sm-item").value.trim().toLowerCase(); return act.filter(function (i) { return label(i).toLowerCase() === v || i.name.toLowerCase() === v || (i.code && i.code.toLowerCase() === v) || (i.part_no && i.part_no.toLowerCase() === v); })[0]; }
      var now = function () {
        var i = find(), q = M.num($("sm-qty").value);
        $("sm-now").innerHTML = i ? "<b>" + esc(i.code || "") + "</b> " + esc(i.name) + " &middot; in stock now: <b>" + M.fmtNum(i.qty) + " " + esc(i.unit) + "</b> " + M.pill(status(i), ST_KIND[status(i)]) +
          (q > 0 ? " &middot; after this entry: <b>" + M.fmtNum(IN ? M.num(i.qty) + q : M.num(i.qty) - q) + " " + esc(i.unit) + "</b>" : "") : "";
      };
      $("sm-item").oninput = now; $("sm-qty").oninput = now;
      M.table($("sm-recent"), { columns: MOVE_COLS, rows: recent, empty: "No entries in the last 7 days." });
      $("sm-go").onclick = function () {
        var b = this; b.disabled = true; $("sm-err").textContent = "";
        Promise.resolve().then(function () {
          var i = find(); if (!i) throw new Error("Choose the item from the list.");
          var q = Number($("sm-qty").value); if (!(q > 0)) throw new Error("Quantity must be more than 0.");
          if (!IN && q > M.num(i.qty)) throw new Error("Only " + M.fmtNum(i.qty) + " " + i.unit + " in stock.");
          var by = $("sm-by").value.trim(); if (!by) throw new Error((IN ? "Received by" : "Taken by") + " is required.");
          return M.insert("inv_movements", { item_id: i.id, type: type, qty: q, reference: $("sm-ref").value.trim(), by_name: by, notes: $("sm-notes").value.trim() });
        }).then(function () { M.toast(IN ? "Stock IN saved." : "Stock OUT saved."); return moveTab(el, type); }).catch(function (e) { $("sm-err").textContent = M.msg(e); b.disabled = false; });
      };
      $("sm-item").focus();
    });
  }

  function logTab(el) {
    return M.crud(el, {
      title: "Movement Log", itemName: "entry", table: "inv_movements", exportName: "Inventory-Movements", load: function () { return loadMoves(); },
      canAdd: false, canEdit: false, canDelete: A.canDelete(),
      remove: function (m) { return M.remove("inv_movements", m.id); },
      search: function (m) { return [m.item_name, m.item_code, m.reference, m.by_name, m.notes].join(" "); },
      filters: [
        { key: "type", label: "Entry", options: [{ value: "in", label: "IN" }, { value: "out", label: "OUT" }] },
        { key: "item_name", label: "Item", options: function (r) { return M.uniq(r.map(function (m) { return m.item_name; })); } },
        { key: "by_name", label: "Done by", options: function (r) { return M.uniq(r.map(function (m) { return m.by_name; })); } },
        { key: "reference", label: "Reference", options: function (r) { return M.uniq(r.map(function (m) { return m.reference; })); } },
        { key: "ts", label: "Month", options: function (r) { return M.uniq(r.map(function (m) { return M.ymd(new Date(m.ts)).slice(0, 7); })).reverse(); }, match: function (m, v) { return M.ymd(new Date(m.ts)).slice(0, 7) === v; } }],
      columns: MOVE_COLS,
      summary: function (rows) {
        var s = function (t) { return rows.filter(function (m) { return m.type === t; }).reduce(function (a, m) { return a + M.num(m.qty); }, 0); };
        return '<p class="summary"><b>' + rows.length + "</b> entries &middot; IN <b class=\"plus\">+" + M.fmtNum(s("in")) + "</b> &middot; OUT <b class=\"minus\">-" + M.fmtNum(s("out")) +
          '</b></p><p class="hint" style="margin-top:-6px">Log entries cannot be edited. An admin can delete a wrong entry (its stock effect is reversed) and add a correct one.</p>';
      }
    });
  }

  function reorderTab(el) {
    return loadItems().then(function () {
      var rows = items.filter(function (i) { return i.active && status(i) !== "OK"; });
      var short = function (i) { return Math.max(0, M.num(i.min_qty) - M.num(i.qty)); };
      var cols = [{ key: "code", label: "Code" }, { key: "name", label: "Item" }, { key: "category", label: "Category" }, { key: "location", label: "Location" },
        { key: "qty", label: "In stock", num: true, fmt: function (i) { return M.fmtNum(i.qty) + " " + esc(i.unit); }, text: function (i) { return M.num(i.qty); } },
        { key: "min_qty", label: "Min", num: true, fmt: function (i) { return M.fmtNum(i.min_qty); }, text: function (i) { return M.num(i.min_qty); } },
        { key: "status", label: "Status", fmt: function (i) { return M.pill(status(i), ST_KIND[status(i)]); }, text: status },
        { key: "short", label: "Shortfall", num: true, fmt: function (i) { return "<b>" + M.fmtNum(short(i)) + "</b>"; }, text: short, sort: short },
        { key: "cost", label: "Shortfall value", num: true, fmt: function (i) { return M.money(short(i) * M.num(i.unit_cost)); }, text: function (i) { return M.r2(short(i) * M.num(i.unit_cost)); } }];
      el.innerHTML = '<div class="bar"><p class="summary grow"><b>' + rows.length + "</b> item(s) at or below their minimum level. Shortfall = minimum qty minus current stock.</p>" +
        M.exportBar(function () { return { title: "Inventory - reorder list", subtitle: rows.length + " item(s) low or out", header: cols.map(function (c) { return c.label; }), rows: rows.map(function (i) { return cols.map(function (c) { return c.text ? c.text(i) : i[c.key]; }); }) }; },
          function () { return "Reorder-list-" + M.today(); }) + '</div><div id="ro-t"></div>';
      M.table($("ro-t"), { columns: cols, rows: rows, empty: "Nothing to reorder." });
    });
  }

  function reports(el) {
    return Promise.all([loadItems(), loadMoves()]).then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><select id="r-kind"><option value="stock">Stock summary by category</option><option value="dept">Stock summary by department</option><option value="make">Stock summary by make</option><option value="vendor">Stock summary by vendor</option><option value="loc">Stock summary by location</option><option value="move">Movement summary per item</option><option value="person">Movements by person</option></select>' +
        '<label class="hint">From <input type="date" id="r-from"></label><label class="hint">To <input type="date" id="r-to"></label><span class="grow"></span><span id="r-x"></span></div><div class="grid"><div id="r-chart"></div><div id="r-tbl"></div></div></div>';
      var cur;
      function build() {
        var k = $("r-kind").value, f = $("r-from").value, t = $("r-to").value, header, rows, chart;
        var mv = moves.filter(function (m) { var d = M.ymd(new Date(m.ts)); return (!f || d >= f) && (!t || d <= t); });
        var GRP = { stock: ["category", "Category"], dept: ["department", "Department"], make: ["make", "Make"], vendor: ["vendor", "Vendor"], loc: ["location", "Location"] };
        if (GRP[k]) {
          var g = {};
          items.filter(function (i) { return i.active; }).forEach(function (i) {
            var key = i[GRP[k][0]] || "(blank)";
            var x = g[key] || (g[key] = { k: key, n: 0, v: 0, low: 0, out: 0 }); x.n++; x.v += value(i); if (status(i) === "Low") x.low++; if (status(i) === "Out") x.out++;
          });
          var list = Object.keys(g).map(function (x) { return g[x]; }).sort(function (a, b) { return b.v - a.v; });
          header = [GRP[k][1], "Items", "Stock value", "Low", "Out"];
          rows = list.map(function (x) { return [x.k, x.n, M.r2(x.v), x.low, x.out]; });
          chart = list.map(function (x) { return { label: x.k, value: M.r2(x.v) }; });
        } else {
          var g2 = {};
          mv.forEach(function (m) {
            var key = k === "move" ? m.item_name : m.by_name;
            var x = g2[key] || (g2[key] = { k: key, code: m.item_code, unit: m.unit, i: 0, o: 0, n: 0 }); x.n++; if (m.type === "in") x.i += M.num(m.qty); else x.o += M.num(m.qty);
          });
          var l2 = Object.keys(g2).map(function (x) { return g2[x]; }).sort(function (a, b) { return b.o - a.o; });
          if (k === "move") { header = ["Item", "Code", "Unit", "Entries", "Qty in", "Qty out", "Net"]; rows = l2.map(function (x) { return [x.k, x.code, x.unit, x.n, M.r2(x.i), M.r2(x.o), M.r2(x.i - x.o)]; }); }
          else { header = ["Person", "Entries", "Qty in", "Qty out"]; rows = l2.map(function (x) { return [x.k, x.n, M.r2(x.i), M.r2(x.o)]; }); }
          chart = l2.map(function (x) { return { label: x.k, value: M.r2(x.o) }; });
        }
        cur = { title: "Inventory - " + $("r-kind").selectedOptions[0].text.toLowerCase(), subtitle: GRP[k] ? "Stock as on " + M.fmtDate(M.today()) : (f || "start") + " to " + (t || "today"), header: header, rows: rows };
        M.pie("r-chart", chart, { donut: true, top: 9, fmt: GRP[k] ? M.money : null, centerLabel: GRP[k] ? "value" : "qty out" });
        M.table($("r-tbl"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: typeof (rows[0] || [])[i] === "number", fmt: function (r) { return h === "Stock value" ? M.money(r[i]) : esc(typeof r[i] === "number" ? M.fmtNum(r[i]) : r[i]); }, sort: function (r) { return r[i]; } }; }), rows: rows, empty: "No data." });
      }
      $("r-x").innerHTML = M.exportBar(function () {
        var stock = { name: "Stock", header: ITEM_EXPORT.map(function (c) { return c.label; }),
          rows: items.map(function (i) { return ITEM_EXPORT.map(function (c) { return c.text ? c.text(i) : (i[c.key] == null ? "" : i[c.key]); }); }) };
        return Object.assign({}, cur, { sheets: [{ name: "Report", header: cur.header, rows: cur.rows }, stock] });
      }, function () { return "Inventory-report-" + M.today(); });
      ["r-kind", "r-from", "r-to"].forEach(function (id) { $(id).onchange = build; });
      build();
    });
  }

  // header: inventory revision + master Excel (portal admin)
  (function headerBits() {
    var h = document.querySelector(".app-head h1");
    if (!h || !A.me || !window.MHInv) { setTimeout(headerBits, 300); return; }
    if ($("inv-ver")) return;
    h.insertAdjacentHTML("afterend", '<button class="ver-btn btn sm" id="inv-ver" title="Inventory revision history">' + esc(MHInv.VERSION) + "</button>");
    $("inv-ver").onclick = MHInv.versionModal;
    var hr = document.querySelector(".app-head .r");
    if (hr && A.isPortalAdmin()) {
      hr.insertAdjacentHTML("afterbegin", '<button class="btn sm" id="inv-master" title="Backup of the whole inventory (Pogo pins + General inventory)">⬇ Master Excel</button>');
      $("inv-master").onclick = function () {
        var b = this; b.disabled = true; M.toast("Preparing the master Excel…");
        MHInv.masterExcel(M.sb, A.me.name).then(function (r) { M.toast("Master Excel downloaded: " + r.pins + " pogo pins, " + r.items + " general items."); })
          .catch(function (e) { M.toast(M.msg(e), true); }).then(function () { b.disabled = false; });
      };
    }
  })();

  A.start({
    module: "inventory", title: "General Inventory", back: { href: "/#group=inventory", label: "Inventory", icon: "←", title: "Back to Inventory (Pogo Pin Stock / General Inventory)" },
    tabs: [
      { key: "dash", label: "Dashboard", render: dash },
      { key: "add", perm: "items", write: true, label: "＋ Add New Item", render: addTab },
      { key: "in", perm: "move", write: true, label: "⬇ Stock In", render: function (el) { return moveTab(el, "in"); } },
      { key: "out", perm: "move", write: true, label: "⬆ Stock Out", render: function (el) { return moveTab(el, "out"); } },
      { key: "items", label: "Items", render: itemsTab },
      { key: "log", label: "Movement Log", render: logTab },
      { key: "reorder", label: "Reorder", render: reorderTab },
      { key: "reports", label: "Reports", render: reports }]
  });
})();
