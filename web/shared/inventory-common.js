/* Inventory (Pogo Pin Stock + Electrical + Mechanical Inventory): revision history and the master Excel backup.
   Used by /pogopin/, /inventory/ and the Inventory group on the portal. */
(function (g) {
  "use strict";
  // newest first; the first entry is the current revision
  var CHANGELOG = [
    { v: "R2.0", date: "2026-12-25", items: [
      "Inventory has three boards: Pogo Pin, Electrical Inventory and Mechanical Inventory (General Inventory is split into Electrical and Mechanical)",
      "Each board is its own system: the admin gives access per board, so each department sees and manages only its own stock (everyone who had General Inventory got both boards with the same role)",
      "Simple item fields: product name, part number, make, category, quantity, unit, rate, minimum qty, vendor, remarks – the department is fixed by the board, so it is not asked",
      "Location / rack (bin) removed from the item screens, lists, filters and charts",
      "Item codes (PREFIX-001 …) stay unique across both boards"] },
    { v: "R1.5", date: "2026-12-22", items: [
      "Pogo Pin Stock: tip style is compulsory too; the four compulsory fields (tip style, collar height, current rating, spring force) are together on the first line, optional fields below"] },
    { v: "R1.4", date: "2026-12-22", items: [
      "Pogo Pin Stock: new big tab ＋ Add New Pin (right after Dashboard) – pin, specification and stock in numbered steps; Add and add another; paste-from-Excel import moved here",
      "Pogo Pin Stock: Receive / Remove Stock (renamed) and Issue to Project only list pins that already exist – no add options in their Family / Type / Pin dropdowns"] },
    { v: "R1.3", date: "2026-12-22", items: [
      "Pogo Pin Stock: \"Series / model\" field removed – the part number already identifies the pin",
      "Pogo Pin Stock: collar height, current rating and spring force are compulsory when a pin is added or edited (so every pin can be filtered); the other specification fields stay optional"] },
    { v: "R1.2", date: "2026-12-22", items: [
      "Pogo Pin Stock: every pin can keep its specification – tip style (＋ add), tip diameter, collar height, current rating (A), full length, working travel, spring force, plating (＋ add) and termination (＋ add)",
      "Pogo Pin Stock: Specification column and new filters – tip style, tip Ø, collar height, current rating, plating, termination; search also looks in the specification",
      "Pogo Pin Stock: dashboard charts by tip style and by current rating (click to see the pins); pin dropdowns show tip style, Ø and current",
      "Labels: Pitch (mil) / group, Type (probe / receptacle), Make / brand; specification in all Excel exports and the master Excel"] },
    { v: "R1.1", date: "2026-12-22", items: [
      "Back button in Pogo Pin Stock and General Inventory goes to the Inventory page (Pogo Pin Stock / General Inventory), not the portal home",
      "General Inventory: separate tabs ＋ Add New Item, ⬇ Stock In and ⬆ Stock Out (simple screens, numbered steps, stock before / after shown)",
      "General Inventory: every new item gets a Microhub prefix (2–4 letters, suggested from the product name) and an automatic code PREFIX-001, PREFIX-002 …; the code cannot be changed later, so tracking goes by it",
      "Items list: filter by prefix; prefix in the Excel exports"] },
    { v: "R1.0", date: "2026-12-22", items: [
      "Inventory revisions start here (R1.0) – every later change is listed in this history",
      "Pogo Pin Stock: interactive dashboard – click any chart slice, bar or count to see the matching pins / entries; dashboard filters (group, brand, type, location)",
      "Pogo Pin Stock: new charts – stock value by group, last 30 days in / issued / removed, most issued pins, issued per person",
      "Pogo Pin Stock: more filters on Stock (location, vendor, in stock / zero) and Issue Log (date from / to, group, brand, reference)",
      "Pogo Pin Stock: ＋ Add new / － Remove in the Group, Type, Brand and Remove-reason dropdowns (Add item, Edit, Receive, Issue, Remove); ＋ Add new pin straight from the Pin dropdown",
      "Pogo Pin Stock: Issue to Project picks the project from a dropdown (Project Management projects + codes used before) with ＋ Add project code",
      "Pogo Pin Stock: pins keep location / rack, rate, vendor and remarks; stock value shown; Receive stock records the invoice / PO / inward reference and vendor",
      "General Inventory: product name, part number, make, quantity, rate, vendor, remarks and department (Electrical / Mechanical / General, ＋ add more)",
      "General Inventory: interactive dashboard with filters (department, category, make, vendor, location, status); click any chart to see the items",
      "General Inventory: more filters on Items (department, make, vendor, category, location, status, active)",
      "Stock entries keep a source / reference / project field, ready for the later link with Inward and PR",
      "⬇ Master Excel of the whole inventory (Pogo pins, Pogo log, General items, General movements, lists) for backup – admin only"] }
  ];
  var VERSION = CHANGELOG[0].v;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // a small stand-alone pop-up (works on every page, with or without the shared app library)
  function popup(html) {
    var bg = document.createElement("div");
    bg.className = "mhinv-bg";
    bg.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:flex-start;justify-content:center;z-index:9999;overflow:auto;padding:40px 12px";
    bg.innerHTML = '<div class="mhinv-box" style="background:var(--card,#fff);color:inherit;border-radius:14px;max-width:720px;width:100%;padding:18px 20px;box-shadow:0 20px 50px rgba(0,0,0,.25)">' + html +
      '<div style="text-align:right;margin-top:14px"><button class="btn" data-x="1">Close</button></div></div>';
    document.body.appendChild(bg);
    var close = function () { bg.remove(); document.removeEventListener("keydown", key); };
    var key = function (e) { if (e.key === "Escape" && !bg.querySelector("input:not([type=hidden]):not([disabled]), textarea, select")) close(); };
    // only the Close button closes it – a click outside does not
    bg.addEventListener("click", function (e) { if (e.target.closest("[data-x]")) close(); });
    document.addEventListener("keydown", key);
    return bg;
  }

  function versionModal() {
    popup("<h2 style=\"margin-top:0\">Inventory – revision history</h2><p style=\"opacity:.75;margin-top:-6px\">Current revision <b>" + esc(VERSION) + "</b> (Pogo Pin Stock + General Inventory)</p>" +
      CHANGELOG.map(function (c) {
        return '<div style="border-top:1px solid #e5e7eb;padding:10px 0"><b>' + esc(c.v) + '</b> <span style="opacity:.65">' + esc(c.date) + "</span><ul style=\"margin:6px 0 0 18px;padding:0\">" +
          c.items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul></div>";
      }).join(""));
  }

  function ensureLib() {
    if (g.MH && g.MH.xlsxBlob) return Promise.resolve(g.MH);
    return new Promise(function (ok, bad) {
      var s = document.createElement("script"); s.src = "/shared/app.js";
      s.onload = function () { g.MH && g.MH.xlsxBlob ? ok(g.MH) : bad(new Error("Could not load the Excel writer.")); };
      s.onerror = function () { bad(new Error("Could not load the Excel writer.")); };
      document.head.appendChild(s);
    });
  }
  function fetchAll(sb, table, order, select) {
    var out = [], from = 0, step = 1000;
    function page() {
      return sb.from(table).select(select || "*").order(order, { ascending: true }).range(from, from + step - 1).then(function (r) {
        if (r.error) return { rows: out, err: r.error.message || String(r.error) };
        out = out.concat(r.data || []);
        if ((r.data || []).length < step) return { rows: out };
        from += step; return page();
      });
    }
    return page().catch(function (e) { return { rows: [], err: e.message || String(e) }; });
  }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function dt(v) { if (!v) return ""; var d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function pinStatus(p) { return n(p.qty) <= 0 ? "Out" : n(p.qty) <= n(p.min) ? "Low" : "Available"; }
  function invStatus(i) { return n(i.qty) <= 0 ? "Out" : (n(i.min_qty) > 0 && n(i.qty) <= n(i.min_qty) ? "Low" : "OK"); }

  // master Excel: everything in Pogo Pin Stock and General Inventory that this user can read
  function masterExcel(sb, who, noMoney) {
    sb = sb || g.__mhSb;
    return ensureLib().then(function (MH) {
      return Promise.all([
        fetchAll(sb, "pins", "grp"), fetchAll(sb, "log", "ts"), fetchAll(sb, "pin_lists", "kind"),
        fetchAll(sb, "inv_items", "name"), fetchAll(sb, "inv_movements", "ts", "*, item:inv_items(name,code,part_no,unit)"), fetchAll(sb, "inv_lists", "kind")
      ]).then(function (r) {
        var pins = r[0].rows, log = r[1].rows, pl = r[2].rows, items = r[3].rows, mv = r[4].rows, il = r[5].rows;
        var notes = r.map(function (x, i) { return x.err ? ["Pogo pins", "Pogo log", "Pogo lists", "Electrical / Mechanical items", "Electrical / Mechanical movements", "Inventory lists"][i] + ": not included (" + x.err + ")" : null; }).filter(Boolean);
        var names = { issue: "Issued", "in": "Stock in", rm: "Removed" };
        var sheets = [
          { name: "Info", header: ["Field", "Value"], rows: [
            ["File", "Microhub inventory master (backup)"], ["Revision", VERSION], ["Created", dt(new Date())], ["Created by", who || ""],
            ["Pogo pin items", pins.length], ["Pogo log entries", log.length], ["Electrical items", items.filter(function (i) { return i.department === "Electrical"; }).length], ["Mechanical items", items.filter(function (i) { return i.department === "Mechanical"; }).length], ["Electrical / Mechanical movements", mv.length]].concat(notes.map(function (x) { return ["Note", x]; })) },
          { name: "Pogo pins", header: ["Pitch / group", "Type", "Make / brand", "Part number", "Qty", "Min", "Max", "Status", "Order qty (to max)", "Location", "Rate", "Stock value", "Vendor", "Remarks",
              "Tip style", "Tip diameter (mm)", "Collar height (mm)", "Current (A)", "Full length (mm)", "Working travel (mm)", "Spring force (gf)", "Plating", "Termination", "Created"],
            rows: pins.map(function (p) { var e = function (v) { return v == null ? "" : v; }; return [p.grp, p.type, p.brand, p.part, n(p.qty), n(p.min), n(p.max), pinStatus(p), pinStatus(p) === "Available" ? 0 : Math.max(0, n(p.max) - n(p.qty)), p.location || "", n(p.unit_cost), Math.round(n(p.qty) * n(p.unit_cost) * 100) / 100, p.vendor || "", p.remarks || "",
              e(p.tip_style), e(p.tip_dia), e(p.collar_height), e(p.current_a), e(p.full_length), e(p.travel), e(p.spring_force), e(p.plating), e(p.termination), dt(p.created_at)]; }) },
          { name: "Pogo log", header: ["Date", "Entry", "Pin", "Qty (+/-)", "Project / reason", "Issued to / supplier / remarks", "By", "Reference"],
            rows: log.slice().reverse().map(function (l) { return [dt(l.ts), names[l.type] || l.type, l.label, (l.type === "in" ? 1 : -1) * n(l.qty), l.project || "", l.to_name || "", l.by_name || "", l.ref || ""]; }) },
          { name: "Pogo lists", header: ["List", "Name", "Active"], rows: pl.map(function (x) { return [x.kind, x.name, x.active ? "Yes" : "No"]; }) },
          { name: "Elec & Mech items", header: ["Code", "Product name", "Part number", "Make", "Department", "Category", "Unit", "Location", "Qty", "Min qty", "Rate", "Stock value", "Status", "Vendor", "Remarks", "Active", "Description"],
            rows: items.map(function (i) { return [i.code || "", i.name, i.part_no || "", i.make || "", i.department || "", i.category || "", i.unit || "", i.location || "", n(i.qty), n(i.min_qty), n(i.unit_cost), Math.round(n(i.qty) * n(i.unit_cost) * 100) / 100, invStatus(i), i.vendor || "", i.remarks || "", i.active ? "Yes" : "No", i.description || ""]; }) },
          { name: "Elec & Mech movements", header: ["Date", "Code", "Product", "Part number", "Entry", "Qty (+/-)", "Unit", "Balance after", "Reference", "Project", "Source", "Source ref", "Done by", "Notes"],
            rows: mv.slice().reverse().map(function (m) { var it = m.item || {}; return [dt(m.ts), it.code || "", it.name || "(deleted)", it.part_no || "", m.type === "in" ? "IN" : "OUT", (m.type === "in" ? 1 : -1) * n(m.qty), it.unit || "", m.balance_after == null ? "" : n(m.balance_after), m.reference || "", m.project_code || "", m.source || "", m.source_ref || "", m.by_name || "", m.notes || ""]; }) },
          { name: "Inventory lists", header: ["List", "Name", "Active"], rows: il.map(function (x) { return [x.kind, x.name, x.active ? "Yes" : "No"]; }) }];
        // values hidden for this user: drop the rate / stock value columns
        if (noMoney) sheets.forEach(function (sh) { var ix = []; sh.header.forEach(function (h, i) { if (h === "Rate" || h === "Stock value") ix.push(i); });
          if (ix.length) { sh.header = sh.header.filter(function (h, i) { return ix.indexOf(i) < 0; }); sh.rows = sh.rows.map(function (r) { return r.filter(function (x, i) { return ix.indexOf(i) < 0; }); }); } });
        var d = new Date(), ymd = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
        MH.saveBlob(MH.xlsxBlob(sheets), "Microhub-Inventory-master-" + ymd + ".xlsx");
        return { pins: pins.length, items: items.length, notes: notes };
      });
    });
  }

  g.MHInv = { CHANGELOG: CHANGELOG, VERSION: VERSION, versionModal: versionModal, masterExcel: masterExcel, popup: popup };
})(window);
