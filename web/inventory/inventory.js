/* Inventory - standard stock management */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var items = [], moves = [];
  function loadItems() { return M.all("inv_items", { order: "name" }).then(function (r) { items = r; return r; }); }
  function loadMoves(opts) {
    return M.all("inv_movements", Object.assign({ select: "*, item:inv_items(name,code,unit)", order: "ts", asc: false }, opts || {}))
      .then(function (r) { r.forEach(function (m) { m.item_name = m.item ? m.item.name : "(deleted)"; m.item_code = m.item ? m.item.code : ""; m.unit = m.item ? m.item.unit : ""; }); moves = r; return r; });
  }
  function status(i) { return M.num(i.qty) <= 0 ? "Out" : (M.num(i.min_qty) > 0 && M.num(i.qty) <= M.num(i.min_qty) ? "Low" : "OK"); }
  var ST_KIND = { OK: "ok", Low: "warn", Out: "bad" };
  function value(i) { return M.r2(M.num(i.qty) * M.num(i.unit_cost)); }
  function label(i) { return (i.code ? i.code + " - " : "") + i.name; }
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
      var act = items.filter(function (i) { return i.active; });
      el.innerHTML = '<div id="d-c"></div><div class="grid"><div class="card"><h3>Stock status</h3><div id="d-st"></div></div>' +
        '<div class="card"><h3>Stock value by category</h3><div id="d-cat"></div></div><div class="card"><h3>In vs out (last 30 days, qty)</h3><div id="d-io"></div></div>' +
        '<div class="card"><h3>Most used items (out, 30 days)</h3><div id="d-top"></div></div><div class="card"><h3>Stock value by location</h3><div id="d-loc"></div></div></div>' +
        '<div class="card gap"><h3>Latest movements</h3><div id="d-mv"></div></div>';
      var today = M.today();
      M.counts("d-c", [
        { label: "Items", value: act.length, cls: "g1" }, { label: "Stock value", value: M.money(act.reduce(function (s, i) { return s + value(i); }, 0)), cls: "g5" },
        { label: "Low stock", value: act.filter(function (i) { return status(i) === "Low"; }).length, cls: "g3" },
        { label: "Out of stock", value: act.filter(function (i) { return status(i) === "Out"; }).length, cls: "g4" },
        { label: "Movements today", value: moves.filter(function (m) { return M.ymd(new Date(m.ts)) === today; }).length, cls: "g2" }]);
      M.pie("d-st", M.groupSum(act, status), { colors: { OK: "#22c55e", Low: "#f59e0b", Out: "#ef4444" } });
      M.pie("d-cat", M.groupSum(act, function (i) { return i.category; }, value), { donut: true, fmt: M.money, top: 8, centerLabel: "value" });
      M.pie("d-io", [{ label: "In", value: moves.filter(function (m) { return m.type === "in" && m.reference !== "Opening stock"; }).reduce(function (s, m) { return s + M.num(m.qty); }, 0) },
        { label: "Out", value: moves.filter(function (m) { return m.type === "out"; }).reduce(function (s, m) { return s + M.num(m.qty); }, 0) }], { colors: { In: "#22c55e", Out: "#ef4444" } });
      M.bars("d-top", M.groupSum(moves.filter(function (m) { return m.type === "out"; }), function (m) { return m.item_name; }, function (m) { return m.qty; }));
      M.bars("d-loc", M.groupSum(act, function (i) { return i.location || "(no location)"; }, value), { fmt: M.money });
      M.table($("d-mv"), { columns: MOVE_COLS.slice(0, 8), rows: moves.slice(0, 12), empty: "No movements in the last 30 days." });
    });
  }

  function itemsTab(el) {
    var can = canItems();
    return M.crud(el, {
      title: "Items", itemName: "item", table: "inv_items", exportName: "Inventory-Items", load: loadItems, wideView: true,
      canAdd: can, canEdit: can, canDelete: A.canDelete(),
      fields: function (i) {
        return [
          { key: "code", label: "Item code" }, { key: "name", label: "Item name", required: true },
          { key: "category", label: "Category", type: "datalist", list: M.uniq(items.map(function (x) { return x.category; })), "default": "General" },
          { key: "unit", label: "Unit", "default": "Nos", type: "datalist", list: ["Nos", "Pcs", "Set", "Kg", "Mtr", "Box", "Ltr", "Roll"] },
          { key: "location", label: "Location / rack", type: "datalist", list: M.uniq(items.map(function (x) { return x.location; })) },
          { key: "min_qty", label: "Minimum qty (reorder level)", type: "number", min: 0 },
          { key: "unit_cost", label: "Unit cost (₹)", type: "number", min: 0 },
          i ? { key: "qty", label: "Current qty (change via Stock In / Out)", type: "number", readonly: true } : { key: "qty", label: "Opening qty", type: "number", min: 0 },
          { key: "active", label: "Active", type: "checkbox", "default": true },
          { key: "description", label: "Description", type: "textarea" }];
      },
      search: function (i) { return [i.code, i.name, i.category, i.location, i.description].join(" "); },
      filters: [
        { key: "category", label: "Category", options: function (r) { return M.uniq(r.map(function (i) { return i.category; })); } },
        { key: "location", label: "Location", options: function (r) { return M.uniq(r.map(function (i) { return i.location; })); } },
        { key: "qty", label: "Status", options: ["OK", "Low", "Out"], match: function (i, v) { return status(i) === v; } },
        { key: "active", label: "Active", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }], match: function (i, v) { return String(i.active) === v; } }],
      columns: [
        { key: "code", label: "Code" }, { key: "name", label: "Item" }, { key: "category", label: "Category" }, { key: "location", label: "Location" },
        { key: "qty", label: "In stock", num: true, fmt: function (i) { return "<b>" + M.fmtNum(i.qty) + "</b> " + esc(i.unit); }, text: function (i) { return M.num(i.qty); } },
        { key: "unit", label: "Unit" },
        { key: "min_qty", label: "Min", num: true, fmt: function (i) { return M.fmtNum(i.min_qty); }, text: function (i) { return M.num(i.min_qty); } },
        { key: "status", label: "Status", fmt: function (i) { return M.pill(status(i), ST_KIND[status(i)]); }, text: status, sort: status },
        { key: "unit_cost", label: "Unit cost", num: true, fmt: function (i) { return M.money(i.unit_cost); }, text: function (i) { return M.num(i.unit_cost); } },
        { key: "value", label: "Value", num: true, fmt: function (i) { return M.money(value(i)); }, text: value, sort: value }],
      summary: function (rows) {
        return '<p class="summary"><b>' + rows.length + "</b> item(s) &middot; Stock value <b>" + M.money(rows.reduce(function (s, i) { return s + value(i); }, 0)) +
          "</b> &middot; Low <b>" + rows.filter(function (i) { return status(i) === "Low"; }).length + "</b> &middot; Out <b>" + rows.filter(function (i) { return status(i) === "Out"; }).length + "</b></p>";
      },
      prepare: function (o, i) { if (i) delete o.qty; return o; },
      viewTitle: function (i) { return i.name; },
      view: function (i) {
        return '<dl class="view">' + [["Code", i.code], ["Category", i.category], ["Location", i.location], ["In stock", M.fmtNum(i.qty) + " " + i.unit],
          ["Minimum qty", M.fmtNum(i.min_qty)], ["Status", status(i)], ["Unit cost", M.money(i.unit_cost)], ["Stock value", M.money(value(i))],
          ["Active", i.active ? "Yes" : "No"], ["Description", i.description]].map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") +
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
        tb.innerHTML = '<button class="btn" id="iv-tpl">Template</button> <button class="btn" id="iv-up">⬆ Upload Excel</button> ';
        $("iv-tpl").onclick = function () {
          M.exportExcel("inventory-upload-template", [{ name: "Items", header: ["Code", "Item Name", "Category", "Unit", "Location", "Min Qty", "Opening Qty", "Unit Cost", "Description"],
            rows: [["RM-001", "Example resistor 10k", "Electronics", "Nos", "Rack A1", 100, 500, 0.5, ""]] }]);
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
      var name = String(M.pick(r, ["Item Name", "Name", "Item", "Description"]) || "").trim();
      if (!name || seen[name.toLowerCase()]) { skipped++; return; }
      seen[name.toLowerCase()] = 1;
      var n = function (keys) { var v = M.pick(r, keys); return v !== "" && isFinite(Number(v)) ? Math.max(0, Number(v)) : null; };
      var o = { name: name };
      var code = String(M.pick(r, ["Code", "Item Code", "SKU", "Part No"]) || ""); if (code) o.code = code;
      ["category", "unit", "location"].forEach(function (k) { var v = String(M.pick(r, [k, k === "unit" ? "UOM" : k === "location" ? "Rack" : "Group"]) || ""); if (v) o[k] = v; });
      var desc = String(M.pick(r, ["Description", "Remarks"]) || ""); if (desc && desc !== name) o.description = desc;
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

  function moveTab(el) {
    if (!A.canWrite()) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    return Promise.all([loadItems(), loadMoves({ gte: { ts: M.ymd(new Date(Date.now() - 7 * 86400000)) } })]).then(function () {
      var act = items.filter(function (i) { return i.active; });
      el.innerHTML = '<div class="card" style="max-width:760px"><h3>Stock in / out</h3>' +
        '<div class="fgrid"><div class="full"><label>Item <span class="req">*</span></label><input id="sm-item" list="sm-items" placeholder="Type code or name…"><datalist id="sm-items">' +
        act.map(function (i) { return '<option value="' + esc(label(i)) + '">'; }).join("") + '</datalist><div class="hint" id="sm-now"></div></div>' +
        '<div><label>Entry <span class="req">*</span></label><select id="sm-type"><option value="in">Stock IN (+)</option><option value="out">Stock OUT (-)</option></select></div>' +
        '<div><label>Quantity <span class="req">*</span></label><input id="sm-qty" type="number" min="0" step="any" inputmode="decimal"></div>' +
        '<div><label>Reference (project / PO / reason)</label><input id="sm-ref"></div>' +
        '<div><label>Done by <span class="req">*</span></label><input id="sm-by" value="' + esc(A.me.name) + '"></div>' +
        '<div class="full"><label>Notes</label><input id="sm-notes"></div></div>' +
        '<div class="err" id="sm-err"></div><div class="foot"><button class="btn pri" id="sm-go">Save entry</button></div></div>' +
        '<div class="card gap"><h3>Entries in the last 7 days</h3><div id="sm-recent"></div></div>';
      function find() { var v = $("sm-item").value.trim().toLowerCase(); return act.filter(function (i) { return label(i).toLowerCase() === v || i.name.toLowerCase() === v || (i.code && i.code.toLowerCase() === v); })[0]; }
      $("sm-item").oninput = function () { var i = find(); $("sm-now").innerHTML = i ? "In stock: <b>" + M.fmtNum(i.qty) + " " + esc(i.unit) + "</b> &middot; " + M.pill(status(i), ST_KIND[status(i)]) : ""; };
      M.table($("sm-recent"), { columns: MOVE_COLS, rows: moves, empty: "No entries in the last 7 days." });
      $("sm-go").onclick = function () {
        var b = this; b.disabled = true; $("sm-err").textContent = "";
        Promise.resolve().then(function () {
          var i = find(); if (!i) throw new Error("Choose an item from the list.");
          var q = Number($("sm-qty").value); if (!(q > 0)) throw new Error("Quantity must be more than 0.");
          var by = $("sm-by").value.trim(); if (!by) throw new Error("Done by is required.");
          return M.insert("inv_movements", { item_id: i.id, type: $("sm-type").value, qty: q, reference: $("sm-ref").value.trim(), by_name: by, notes: $("sm-notes").value.trim() });
        }).then(function () { M.toast("Entry saved."); return moveTab(el); }).catch(function (e) { $("sm-err").textContent = M.msg(e); b.disabled = false; });
      };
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
      el.innerHTML = '<div class="card"><div class="bar"><select id="r-kind"><option value="stock">Stock summary by category</option><option value="loc">Stock summary by location</option><option value="move">Movement summary per item</option><option value="person">Movements by person</option></select>' +
        '<label class="hint">From <input type="date" id="r-from"></label><label class="hint">To <input type="date" id="r-to"></label><span class="grow"></span><span id="r-x"></span></div><div class="grid"><div id="r-chart"></div><div id="r-tbl"></div></div></div>';
      var cur;
      function build() {
        var k = $("r-kind").value, f = $("r-from").value, t = $("r-to").value, header, rows, chart;
        var mv = moves.filter(function (m) { var d = M.ymd(new Date(m.ts)); return (!f || d >= f) && (!t || d <= t); });
        if (k === "stock" || k === "loc") {
          var g = {};
          items.filter(function (i) { return i.active; }).forEach(function (i) {
            var key = (k === "stock" ? i.category : i.location) || "(blank)";
            var x = g[key] || (g[key] = { k: key, n: 0, v: 0, low: 0, out: 0 }); x.n++; x.v += value(i); if (status(i) === "Low") x.low++; if (status(i) === "Out") x.out++;
          });
          var list = Object.keys(g).map(function (x) { return g[x]; }).sort(function (a, b) { return b.v - a.v; });
          header = [k === "stock" ? "Category" : "Location", "Items", "Stock value", "Low", "Out"];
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
        cur = { title: "Inventory - " + $("r-kind").selectedOptions[0].text.toLowerCase(), subtitle: k === "stock" || k === "loc" ? "Stock as on " + M.fmtDate(M.today()) : (f || "start") + " to " + (t || "today"), header: header, rows: rows };
        M.pie("r-chart", chart, { donut: true, top: 9, fmt: k === "stock" || k === "loc" ? M.money : null, centerLabel: k === "stock" || k === "loc" ? "value" : "qty out" });
        M.table($("r-tbl"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: typeof (rows[0] || [])[i] === "number", fmt: function (r) { return h === "Stock value" ? M.money(r[i]) : esc(typeof r[i] === "number" ? M.fmtNum(r[i]) : r[i]); }, sort: function (r) { return r[i]; } }; }), rows: rows, empty: "No data." });
      }
      $("r-x").innerHTML = M.exportBar(function () {
        var stock = { name: "Stock", header: ["Code", "Item", "Category", "Location", "Unit", "In stock", "Min", "Status", "Unit cost", "Value"],
          rows: items.map(function (i) { return [i.code, i.name, i.category, i.location, i.unit, M.num(i.qty), M.num(i.min_qty), status(i), M.num(i.unit_cost), value(i)]; }) };
        return Object.assign({}, cur, { sheets: [{ name: "Report", header: cur.header, rows: cur.rows }, stock] });
      }, function () { return "Inventory-report-" + M.today(); });
      ["r-kind", "r-from", "r-to"].forEach(function (id) { $(id).onchange = build; });
      build();
    });
  }

  A.start({
    module: "inventory", title: "Inventory",
    tabs: [
      { key: "dash", label: "Dashboard", render: dash },
      { key: "items", label: "Items", render: itemsTab },
      { key: "move", label: "Stock In / Out", render: moveTab },
      { key: "log", label: "Movement Log", render: logTab },
      { key: "reorder", label: "Reorder", render: reorderTab },
      { key: "reports", label: "Reports", render: reports }]
  });
})();
