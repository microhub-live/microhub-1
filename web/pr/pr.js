/* PR Module - purchase requisitions */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var STATUSES = ["Open", "Ordered", "Inward", "Closed", "Hold", "Cancelled"];
  var REASONS = ["Link not working", "Quotation not provided", "Lacking of information", "Hold by user", "Cost increase", "Approval pending (above limit)", "Other"];
  var VERIFY = ["As per PR", "Partial", "Not as per PR"];
  var ST_KIND = { Open: "info", Ordered: "brand", Inward: "warn", Closed: "ok", Hold: "warn", Cancelled: "bad" };
  var AP_KIND = { Pending: "warn", Approved: "ok", Rejected: "bad" };
  var ST_COLORS = { Open: "#0ea5e9", Ordered: "#6366f1", Inward: "#f59e0b", Closed: "#22c55e", Hold: "#eab308", Cancelled: "#ef4444" };
  var LIVE = ["Open", "Ordered", "Hold"];
  var PURCHASED = ["Ordered", "Inward", "Closed"];

  var prs = [], lines = {}, settings = { approval_limit: 5000, approvers: ["Parth", "Mayank"], people: [] };
  var REF_TYPES = ["Quotation no.", "Link", "Other reference"];
  function loadLines() {
    return M.all("pr_lines", { order: "sno", asc: true }).then(function (r) {
      lines = {}; r.forEach(function (l) { if (!l.dropped) (lines[l.pr_id] || (lines[l.pr_id] = [])).push(l); }); return lines;
    }).catch(function () { lines = {}; return lines; });
  }
  function loadAll() { return Promise.all([loadPrs(), loadLines(), loadSettings()]); }
  function L(p) { return lines[p.id] || []; }
  // material progress of one PR: lines fully received, value received
  function prog(p) {
    var ls = L(p), pend = ls.filter(function (l) { return M.num(l.recv_qty) < M.num(l.qty); });
    var rv = ls.reduce(function (s, l) { return s + Math.min(M.num(l.recv_qty), M.num(l.qty)) * M.num(l.rate); }, 0);
    return { n: ls.length, pend: pend.length, got: ls.length - pend.length, full: ls.length > 0 && !pend.length, recvVal: rv, pendLines: pend };
  }
  function ordered(p) { return p.status === "Ordered" || p.status === "Inward"; }
  function canClose(p) { var g = prog(p); return ordered(p) && g.full && p.invoice_received; }
  // "2/3 lines · invoice pending" for PRs that are ordered
  function trackHtml(p) {
    if (p.status === "Closed") return M.pill("All in ✓", "ok");
    if (!ordered(p)) return '<span class="hint">-</span>';
    var g = prog(p);
    return M.pill(g.got + "/" + g.n + " lines", g.full ? "ok" : g.got ? "warn" : "info") + " " + (p.invoice_received ? M.pill("Invoice ✓", "ok") : M.pill("Invoice pending", "warn"));
  }
  function trackText(p) {
    if (p.status === "Closed") return "All received";
    if (!ordered(p)) return "";
    var g = prog(p); return g.got + "/" + g.n + " lines, invoice " + (p.invoice_received ? "received" : "pending");
  }
  function itemsText(p) { var ls = L(p); return ls.length ? ls.map(function (l) { return l.item; }).join(", ") : p.item; }
  function loadSettings() { return M.one("pr_settings", { eq: { id: 1 } }).then(function (s) { if (s) settings = s; return settings; }); }
  function loadPrs() { return M.all("pr_requests", { order: "pr_date", asc: false }).then(function (r) { prs = r; return r; }); }
  function delayed(p) { return !!p.expected_date && p.expected_date < M.today() && LIVE.indexOf(p.status) >= 0; }
  function isOpen(p) { return LIVE.indexOf(p.status) >= 0 || p.status === "Inward"; }
  function linkHtml(v) {
    if (!v) return "";
    return /^https?:\/\//i.test(v) ? '<a href="' + esc(v) + '" target="_blank" rel="noopener noreferrer">Open link</a>' : esc(v);
  }
  function stPill(p) { return M.pill(p.status, ST_KIND[p.status]) + (delayed(p) ? " " + M.pill("Delayed", "bad") : ""); }
  function apPill(p) { return p.approval_status === "Not needed" ? '<span class="hint">-</span>' : M.pill(p.approval_status, AP_KIND[p.approval_status]); }
  var can = function (tab) { return A.canWrite() && A.hasTab(tab); };

  /* ---------- PR form: header + line items (used by New PR and Edit) ---------- */
  function peopleSel(id, val) {
    var list = M.uniq((settings.people || []).concat(val ? [val] : [])).sort();
    return '<div class="pp-row"><select id="' + id + '"><option value="">Select…</option>' + list.map(function (n) {
      return '<option' + (n === val ? " selected" : "") + ">" + esc(n) + "</option>"; }).join("") + "</select>" +
      '<button type="button" class="btn sm" data-pp="add" data-for="' + id + '" title="Add a new name to the list">+</button>' +
      '<button type="button" class="btn sm" data-pp="del" data-for="' + id + '" title="Remove the selected name from the list">−</button></div>' +
      '<div class="pp-new hide" id="' + id + '-new"><input type="text" id="' + id + '-nm" placeholder="New name"><button type="button" class="btn sm pri" data-pp="save" data-for="' + id + '">Save name</button><button type="button" class="btn sm" data-pp="cancel" data-for="' + id + '">Cancel</button></div>';
  }
  function lineRow(l, i) {
    l = l || {}; var locked = M.num(l.recv_qty) > 0;
    return '<tr data-id="' + esc(l.id || "") + '"><td class="hint">' + (i + 1) + '</td><td><input data-k="item" value="' + esc(l.item || "") + '" placeholder="Item / material"></td>' +
      '<td><input data-k="qty" type="number" min="0" step="any" inputmode="decimal" value="' + (l.qty != null ? esc(l.qty) : "") + '"></td>' +
      '<td><input data-k="unit" value="' + esc(l.unit || "Nos") + '"></td>' +
      '<td><input data-k="rate" type="number" min="0" step="any" inputmode="decimal" value="' + (l.rate != null ? esc(l.rate) : "") + '" placeholder="₹"></td>' +
      '<td class="num" data-amt></td><td>' + (locked ? '<span class="hint" title="Material already received">🔒</span>' : '<button type="button" class="btn sm bad" data-rm title="Remove line">✕</button>') + "</td></tr>";
  }
  function formHtml(p, ls, X) {
    p = p || {};
    var codes = M.uniq(prs.map(function (x) { return x.project_code; })), parties = M.uniq(prs.map(function (x) { return x.party_name; }));
    var me = p.id ? p.pr_person : ((settings.people || []).filter(function (n) { return A.me.name && A.me.name.toLowerCase().indexOf(n.toLowerCase()) === 0; })[0] || A.me.name);
    return '<div class="prwrap"><div class="fgrid prf">' +
      '<div><label for="' + X + 'date">PR date <span class="req">*</span></label><input type="date" id="' + X + 'date" value="' + esc(p.pr_date || M.today()) + '"></div>' +
      '<div><label for="' + X + 'person">PR person (raised by) <span class="req">*</span></label>' + peopleSel(X + "person", me) + "</div>" +
      '<div><label for="' + X + 'proj">Project code <span class="req">*</span></label><input id="' + X + 'proj" list="' + X + 'proj-dl" value="' + esc(p.project_code || "") + '"><datalist id="' + X + 'proj-dl">' + codes.map(function (c) { return '<option value="' + esc(c) + '">'; }).join("") + "</datalist></div>" +
      '<div><label for="' + X + 'buyer">Person name (purchase by)</label>' + peopleSel(X + "buyer", p.person_name || "") + "</div>" +
      '<div><label for="' + X + 'rtype">Reference type <span class="req">*</span></label><select id="' + X + 'rtype">' + REF_TYPES.map(function (t) { return "<option" + (t === (p.ref_type || "Quotation no.") ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("") + "</select></div>" +
      '<div><label for="' + X + 'ref">Quotation no. / link / reference <span class="req">*</span></label><input id="' + X + 'ref" value="' + esc(p.link || "") + '" placeholder="e.g. QTN-1234 or https://…"><div class="err" id="' + X + 'refwarn"></div></div>' +
      '<div><label for="' + X + 'party">Party name (vendor)</label><input id="' + X + 'party" list="' + X + 'party-dl" value="' + esc(p.party_name || "") + '"><datalist id="' + X + 'party-dl">' + parties.map(function (c) { return '<option value="' + esc(c) + '">'; }).join("") + "</datalist></div>" +
      '<div><label for="' + X + 'exp">Expected delivery</label><input type="date" id="' + X + 'exp" value="' + esc(p.expected_date || "") + '"></div>' +
      '<div><label for="' + X + 'pri">Priority</label><select id="' + X + 'pri">' + ["Normal", "Urgent"].map(function (t) { return "<option" + (t === (p.priority || "Normal") ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select></div>" +
      '<div class="full"><label for="' + X + 'why">Why it is needed</label><textarea id="' + X + 'why" rows="2">' + esc(p.purpose || "") + "</textarea></div></div>" +
      '<h3 class="gap">Line items</h3><div class="wrap"><table class="t prl"><thead><tr><th>#</th><th>Item / material *</th><th>Qty *</th><th>Unit</th><th>Cost / unit (₹)</th><th class="num">Amount</th><th></th></tr></thead><tbody id="' + X + 'lines">' +
      (ls && ls.length ? ls : [{}, {}, {}]).map(lineRow).join("") + "</tbody></table></div>" +
      '<div class="bar"><button type="button" class="btn" id="' + X + 'addl">+ Add line</button><span class="grow"></span><span class="summary">Approx total <b id="' + X + 'total">₹0</b></span></div><div class="hint" id="' + X + 'aphint"></div></div>';
  }
  function wireForm(p, X) {
    var tb = $(X + "lines");
    function renum() { tb.querySelectorAll("tr").forEach(function (tr, i) { tr.firstChild.textContent = i + 1; }); }
    function total() {
      var t = 0;
      tb.querySelectorAll("tr").forEach(function (tr) {
        var q = M.num(tr.querySelector("[data-k=qty]").value), r = M.num(tr.querySelector("[data-k=rate]").value);
        tr.querySelector("[data-amt]").textContent = q && r ? M.money(M.r2(q * r)) : ""; t += q * r;
      });
      $(X + "total").textContent = M.money(M.r2(t));
      $(X + "aphint").textContent = t > settings.approval_limit ? "Above ₹" + M.fmtNum(settings.approval_limit) + ": needs approval (" + settings.approvers.join(" / ") + ") before PO." : "";
    }
    tb.oninput = total;
    tb.onclick = function (e) { var b = e.target.closest("[data-rm]"); if (!b) return; b.closest("tr").remove(); if (!tb.children.length) tb.insertAdjacentHTML("beforeend", lineRow({}, 0)); renum(); total(); };
    $(X + "addl").onclick = function () { tb.insertAdjacentHTML("beforeend", lineRow({}, tb.children.length)); renum(); tb.lastChild.querySelector("input").focus(); };
    total();
    // reference already used?
    var chk = M.debounce(function () {
      if (!$(X + "ref")) return;
      var v = $(X + "ref").value.trim(); $(X + "refwarn").textContent = "";
      if (!v) return;
      M.rpc("pr_ref_check", { p_ref: v, p_id: p && p.id || null }).then(function (d) {
        if (d && $(X + "refwarn")) $(X + "refwarn").textContent = "This reference is already in " + d.pr_no + " (" + d.pr_person + ", " + d.project_code + ", " + d.status + "). Add your items to that PR instead.";
      }).catch(function () {});
    }, 400);
    $(X + "ref").oninput = chk; if ($(X + "ref").value) chk();
    // + Add / − Remove names
    function refreshSel() {
      [X + "person", X + "buyer"].forEach(function (id) {
        var s = $(id); if (!s) return; var v = s.value;
        var tmp = document.createElement("div"); tmp.innerHTML = peopleSel(id, v);
        s.parentNode.replaceWith(tmp.firstChild); $(id + "-new").replaceWith(tmp.lastChild);
      });
    }
    tb.closest(".prwrap").onclick = function (e) {
      var b = e.target.closest("[data-pp]"); if (!b) return;
      var id = b.dataset.for, act = b.dataset.pp;
      if (act === "add") { $(id + "-new").classList.remove("hide"); $(id + "-nm").focus(); }
      else if (act === "cancel") { $(id + "-new").classList.add("hide"); }
      else {
        var name = act === "save" ? $(id + "-nm").value.trim() : $(id).value;
        if (!name) { M.toast(act === "save" ? "Type a name first." : "Select the name to remove."); return; }
        M.rpc("pr_people_edit", { p_name: name, p_add: act === "save" }).then(function (r) {
          settings.people = r || []; refreshSel();
          if (act === "save") $(id).value = name;
          M.toast(act === "save" ? "Added " + name + "." : "Removed " + name + " from the list (old PRs keep the name).");
        }).catch(function (er) { M.toast(M.msg(er)); });
      }
    };
  }
  function readPrForm(X) {
    var head = { pr_date: $(X + "date").value, pr_person: $(X + "person").value, project_code: $(X + "proj").value.trim().toUpperCase(), person_name: $(X + "buyer").value,
      ref_type: $(X + "rtype").value, link: $(X + "ref").value.trim(), party_name: $(X + "party").value.trim(), expected_date: $(X + "exp").value, priority: $(X + "pri").value, purpose: $(X + "why").value.trim() };
    if (!head.pr_person) throw new Error("Select the PR person (raised by).");
    if (!head.project_code) throw new Error("Project code is required.");
    if (!head.link) throw new Error("Quotation no. / link / reference is compulsory.");
    var ls = [];
    $(X + "lines").querySelectorAll("tr").forEach(function (tr, i) {
      var g = function (k) { return tr.querySelector("[data-k=" + k + "]").value.trim(); };
      var o = { id: tr.dataset.id || null, item: g("item"), qty: g("qty"), unit: g("unit") || "Nos", rate: g("rate") };
      if (!o.item && !o.qty && !o.rate && !o.id) return;
      if (!o.item) throw new Error("Line " + (i + 1) + ": item name is missing.");
      if (!(Number(o.qty) > 0)) throw new Error("Line " + (i + 1) + " (" + o.item + "): enter qty.");
      if (o.rate === "") throw new Error("Line " + (i + 1) + " (" + o.item + "): enter cost per unit (approx is fine).");
      o.qty = Number(o.qty); o.rate = Number(o.rate); ls.push(o);
    });
    if (!ls.length) throw new Error("Add at least one line item.");
    return { head: head, lines: ls };
  }
  function savePr(p, X) {
    var d = readPrForm(X);
    return M.rpc("pr_save", { p_id: p && p.id || null, p_head: d.head, p_lines: d.lines });
  }
  function editModal(p, after) {
    M.modalForm("<h2>Edit " + esc(p.pr_no) + "</h2>" + formHtml(p, L(p), "pe-"), "Save PR", function () {
      return savePr(p, "pe-").then(function () { M.toast("PR saved."); after(); });
    }, { wide: true });
    wireForm(p, "pe-");
  }
  function canEditPr(p) { return (can("list") || (A.canWrite() && p.created_by === A.me.email && p.status === "Open")) && ["Closed", "Cancelled"].indexOf(p.status) < 0; }

  /* ---------- actions ---------- */
  function poModal(p, after) {
    var f = [{ key: "po_number", label: "PO number / order ID", required: true },
      { key: "party_name", label: "Party name", "default": p.party_name },
      { key: "expected_date", label: "Expected delivery", type: "date", "default": p.expected_date || "" }];
    M.modalForm("<h2>PO provided: " + esc(p.pr_no) + '</h2><div class="sub">' + esc(itemsText(p)) + " &middot; " + esc(p.ref_type || "Ref") + ": " + esc(p.link) + '</div><p class="hint">If the final cost changed, use Edit to update the line items.</p>' + M.formHtml(f, p, "po-"), "Mark ordered", function () {
      var o = M.readForm(f, "po-"); o.status = "Ordered";
      return M.update("pr_requests", p.id, o).then(function () { M.toast("Marked as ordered."); after(); });
    });
  }
  function reasonModal(p, status, after) {
    var f = [{ key: "reason", label: status === "Closed" ? "Close reason (optional)" : "Reason", type: "select", options: REASONS, blank: status === "Closed" ? "(none)" : "Select…", required: status !== "Closed" },
      { key: "reason_note", label: "Details", type: "textarea", rows: 2 }];
    var title = status === "Closed" ? "Close PR" : status === "Hold" ? "Put PR on hold" : status === "Cancelled" ? "Cancel PR" : "Delay reason";
    M.modalForm("<h2>" + title + ": " + esc(p.pr_no) + '</h2><div class="sub">' + esc(p.item) + "</div>" + M.formHtml(f, p, "rs-"), title, function () {
      var o = M.readForm(f, "rs-"); if (status) o.status = status;
      return M.update("pr_requests", p.id, o).then(function () { M.toast("Saved."); after(); });
    }, { danger: status === "Cancelled" });
  }
  function approveModal(p, ok, after) {
    var f = [{ key: "approved_by", label: "Approved by", type: "select", options: settings.approvers, required: true },
      { key: "approval_note", label: "Note", type: "textarea", rows: 2 }];
    M.modalForm("<h2>" + (ok ? "Approve" : "Reject") + " " + esc(p.pr_no) + '</h2><div class="sub">' + esc(p.item) + (SV() ? " &middot; " + M.money(p.value) : "") + " &middot; " + esc(p.project_code) + "</div>" + M.formHtml(f, {}, "ap-"),
      ok ? "Approve" : "Reject", function () {
        var o = M.readForm(f, "ap-"); o.approval_status = ok ? "Approved" : "Rejected";
        return M.update("pr_requests", p.id, o).then(function () { M.toast(ok ? "Approved." : "Rejected."); after(); });
      }, { danger: !ok });
  }
  function inwardModal(p, after) {
    var ls = L(p), g = prog(p);
    var rows = ls.map(function (l) {
      var left = M.num(l.qty) - M.num(l.recv_qty);
      return "<tr><td>" + esc(l.item) + '</td><td class="num">' + M.fmtNum(l.qty) + " " + esc(l.unit) + '</td><td class="num">' + M.fmtNum(l.recv_qty) + '</td><td class="num">' + (left > 0 ? "<b>" + M.fmtNum(left) + "</b>" : "✓") + "</td>" +
        "<td>" + (left > 0 ? '<input type="number" min="0" step="any" inputmode="decimal" max="' + left + '" data-line="' + esc(l.id) + '" placeholder="0">' + ' <button type="button" class="btn sm" data-all="' + left + '">All ' + M.fmtNum(left) + "</button>" : '<span class="hint">Fully received</span>') + "</td></tr>";
    }).join("");
    var html = '<div id="iw-box"><h2>Inward: ' + esc(p.pr_no) + '</h2><div class="sub">' + esc(p.party_name || "") + " &middot; PO " + esc(p.po_number || "-") + " &middot; " + esc(p.project_code) + "</div>" +
      '<h3>1. Material check (as per PR: ' + g.n + " line items)</h3><div class=\"wrap\"><table class=\"t\"><thead><tr><th>Item</th><th class=\"num\">Ordered</th><th class=\"num\">Already in</th><th class=\"num\">Pending</th><th>Received now</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
      '<div class="fgrid gap"><div><label for="iw-date">Inward date</label><input type="date" id="iw-date" value="' + M.today() + '"></div>' +
      '<div><label class="chk"><input type="checkbox" id="iw-inv"' + (p.invoice_received ? " checked disabled" : "") + "> 2. Invoice received" + (p.invoice_no ? " (" + esc(p.invoice_no) + ")" : "") + "</label></div>" +
      '<div><label for="iw-invno">Invoice no.</label><input id="iw-invno" placeholder="' + (p.invoice_no ? "add another invoice no. (optional)" : "e.g. INV-2231") + '"></div>' +
      '<div class="full"><label for="iw-note">Remarks (e.g. 1 item coming next week)</label><textarea id="iw-note" rows="2"></textarea></div>' +
      '<div class="full"><label class="chk"><input type="checkbox" id="iw-close"> 3. Close this PR now (only when all material and the invoice are in)</label></div></div>' +
      '<div class="hint" id="iw-state"></div></div>';
    M.modalForm(html, "Save inward", function () {
      var items = [];
      document.querySelectorAll("[data-line]").forEach(function (i) { if (i.value.trim() !== "") items.push({ id: i.dataset.line, qty: Number(i.value) }); });
      return M.rpc("pr_inward", { p_pr: p.id, p_date: $("iw-date").value || M.today(), p_lines: items, p_invoice_no: $("iw-invno").value.trim(),
        p_invoice: $("iw-inv").checked, p_note: $("iw-note").value.trim(), p_close: $("iw-close").checked }).then(function (r) {
        M.toast(r === "closed" ? "Inward saved and PR closed." : r === "complete" ? "Everything is in. You can close the PR now." : "Inward saved. PR stays open until all material and the invoice are in.");
        after();
      });
    }, { wide: true });
    function state() {
      var pend = 0;
      ls.forEach(function (l) {
        var i = document.querySelector('[data-line="' + l.id + '"]'), now = i ? M.num(i.value) : 0;
        if (M.num(l.recv_qty) + now < M.num(l.qty)) pend++;
      });
      var inv = $("iw-inv").checked, ok = !pend && inv;
      $("iw-close").disabled = !ok; if (!ok) $("iw-close").checked = false;
      $("iw-state").textContent = ok ? "All material and the invoice are in: the PR can be closed." :
        "PR will stay open: " + [pend ? pend + " line item(s) still pending" : "", inv ? "" : "invoice not received"].filter(Boolean).join(", ") + ".";
    }
    document.querySelectorAll("[data-all]").forEach(function (b) { b.onclick = function () { b.previousElementSibling.value = b.dataset.all; state(); }; });
    $("iw-box").oninput = state; $("iw-inv").onchange = state; state();
  }

  function linesTable(p) {
    var sv = SV(), ls = L(p);
    if (!ls.length) return "";
    return '<div class="wrap"><table class="t"><thead><tr><th>#</th><th>Item</th><th class="num">Qty</th>' + (sv ? '<th class="num">Cost / unit</th><th class="num">Amount</th>' : "") + '<th class="num">Received</th><th class="num">Pending</th></tr></thead><tbody>' +
      ls.map(function (l, i) {
        var left = M.num(l.qty) - M.num(l.recv_qty);
        return "<tr><td>" + (i + 1) + "</td><td>" + esc(l.item) + '</td><td class="num">' + M.fmtNum(l.qty) + " " + esc(l.unit) + "</td>" +
          (sv ? '<td class="num">' + M.money(l.rate) + '</td><td class="num">' + M.money(M.r2(l.qty * l.rate)) + "</td>" : "") +
          '<td class="num">' + M.fmtNum(l.recv_qty) + '</td><td class="num">' + (left > 0 ? '<b class="bad-t">' + M.fmtNum(left) + "</b>" : "✓") + "</td></tr>";
      }).join("") + (sv ? '<tr class="tot"><td></td><td><b>Total</b></td><td></td><td></td><td class="num"><b>' + M.money(p.value) + '</b></td><td></td><td></td></tr>' : "") + "</tbody></table></div>";
  }
  function prView(p) {
    var rows = [["PR date", M.fmtDate(p.pr_date)], ["PR person", p.pr_person], ["Project code", p.project_code], ["Person name (purchase by)", p.person_name],
      ["Why needed", p.purpose]].concat(SV() ? [["Value (approx)", M.money(p.value)]] : []).concat([
      [p.ref_type || "Reference", null], ["Party name", p.party_name], ["Expected delivery", M.fmtDate(p.expected_date) + (delayed(p) ? "  (DELAYED)" : "")],
      ["Priority", p.priority], ["PO / order ID", p.po_number + (p.ordered_at ? " on " + M.fmtDate(p.ordered_at) : "")], ["Approval", p.approval_status + (p.approved_by ? " by " + p.approved_by + " on " + M.fmtDateTime(p.approved_at) : "") + (p.approval_note ? " - " + p.approval_note : "")],
      ["Status", p.status + (p.closed_at ? " on " + M.fmtDateTime(p.closed_at) : "")], ["Material / invoice", trackText(p)],
      ["Invoice", p.invoice_received ? "Received" + (p.invoice_no ? " - " + p.invoice_no : "") + (p.invoice_date ? " on " + M.fmtDate(p.invoice_date) : "") : "Pending" + (p.invoice_no ? " (no. " + p.invoice_no + ")" : "")],
      ["Reason", p.reason + (p.reason_note ? " - " + p.reason_note : "")], ["Created", M.fmtDateTime(p.created_at) + " by " + p.created_by]]);
    return '<div class="sub">' + esc(p.pr_no) + " &middot; " + stPill(p) + "</div>" + linesTable(p) + "<dl class=\"view\">" + rows.map(function (x) {
      return "<dt>" + esc(x[0]) + "</dt><dd>" + (x[1] === null ? linkHtml(p.link) : esc(x[1] || "")) + "</dd>";
    }).join("") + '</dl><h3 class="gap">Inward history</h3><div id="pv-inw" class="hint">Loading…</div>';
  }
  function afterView(p) {
    M.all("pr_inwards", { eq: { pr_id: p.id }, order: "created_at", asc: true }).then(function (r) {
      var el = $("pv-inw"); if (!el) return;
      el.classList.remove("hint");
      M.table(el, { columns: [{ key: "inward_date", label: "Date", fmt: function (x) { return esc(M.fmtDate(x.inward_date)); } }, { key: "person", label: "By" },
        { key: "lines", label: "Received", fmt: function (x) { return (x.lines || []).map(function (l) { return esc(l.item) + ": <b>" + M.fmtNum(l.qty) + "</b> " + esc(l.unit || ""); }).join("<br>") || '<span class="hint">-</span>'; } },
        { key: "invoice_no", label: "Invoice", fmt: function (x) { return (x.invoice_received ? "✓ " : "") + esc(x.invoice_no); } }, { key: "note", label: "Remarks" }], rows: r, empty: "No inward yet." });
    }).catch(function () { if ($("pv-inw")) $("pv-inw").textContent = ""; });
  }
  function viewModal(p) { M.openModal("<h2>" + esc(p.pr_no) + " &middot; " + esc(p.project_code) + "</h2>" + prView(p) + '<div class="foot"><button class="btn pri" id="pv-close">Close</button></div>', { wide: true, noFocus: true }); $("pv-close").onclick = M.closeModal; afterView(p); }

  function SV() { return A.seeValues(); }
  var COLS = [
    { key: "pr_no", label: "PR No" },
    { key: "pr_date", label: "Date", fmt: function (p) { return esc(M.fmtDate(p.pr_date)); }, text: function (p) { return p.pr_date; } },
    { key: "pr_person", label: "PR person" }, { key: "project_code", label: "Project" }, { key: "person_name", label: "Person name" },
    { key: "item", label: "Items", cls: "wrapcell", fmt: function (p) { var ls = L(p); return ls.length > 1 ? '<span title="' + esc(itemsText(p)) + '">' + esc(ls[0].item) + ' <span class="hint">+ ' + (ls.length - 1) + " more</span></span>" : esc(ls.length ? ls[0].item : p.item); }, text: itemsText },
    { key: "qty", label: "Lines", num: true, fmt: function (p) { var n = L(p).length; return n ? String(n) : M.fmtNum(p.qty) + " " + esc(p.unit); }, text: function (p) { return L(p).length; } },
    { key: "value", label: "Value", num: true, money: true, fmt: function (p) { return M.money(p.value); }, text: function (p) { return M.num(p.value); } },
    { key: "link", label: "Reference", fmt: function (p) { return linkHtml(p.link); } },
    { key: "party_name", label: "Party" },
    { key: "expected_date", label: "Expected", fmt: function (p) { return esc(M.fmtDate(p.expected_date)); }, text: function (p) { return p.expected_date || ""; } },
    { key: "po_number", label: "PO / order ID" },
    { key: "approval_status", label: "Approval", fmt: apPill, text: function (p) { return p.approval_status + (p.approved_by ? " (" + p.approved_by + ")" : ""); } },
    { key: "status", label: "Status", fmt: stPill, text: function (p) { return p.status + (delayed(p) ? " (Delayed)" : ""); } },
    { key: "reason", label: "Reason" },
    { key: "track", label: "Material / invoice", fmt: trackHtml, text: trackText, sort: function (p) { return trackText(p); } }];
  var C = {}; COLS.forEach(function (c) { C[c.key] = c; });

  /* ---------- tabs ---------- */
  function sumBy(rows, key, fn) {
    var g = {};
    rows.forEach(function (p) { var k = (typeof key === "function" ? key(p) : p[key]) || "(blank)"; var x = g[k] || (g[k] = { k: k, n: 0, v: 0, rv: 0, open: 0, pend: 0, inv: 0, rows: [] }); fn(x, p); x.rows.push(p); });
    return Object.keys(g).map(function (k) { return g[k]; });
  }
  function acc(x, p) {
    var g = prog(p); x.n++;
    if (p.status !== "Cancelled") { x.v += M.num(p.value); x.rv += g.recvVal; }
    if (isOpen(p)) x.open++;
    if (ordered(p) && !g.full) x.pend++;
    if (ordered(p) && !p.invoice_received) x.inv++;
  }
  function listModal(title, rows) {
    M.openModal("<h2>" + esc(title) + '</h2><div id="lm-t"></div><div class="foot"><button class="btn pri" id="lm-close">Close</button></div>', { wide: true, noFocus: true });
    $("lm-close").onclick = M.closeModal;
    M.table($("lm-t"), { columns: [C.pr_no, C.pr_date, C.pr_person, C.project_code, C.item, C.value, C.status, C.track], rows: rows, empty: "None.",
      actions: function () { return M.actBtn("view", "View"); }, on: { view: viewModal } });
  }
  function dash(el) {
    return loadAll().then(function () {
      var sv = SV();
      el.innerHTML = '<div id="d-counts"></div>' +
        '<div class="card gap"><h3>By person (PR raised)</h3><div id="d-ppl"></div></div><div class="card gap"><h3>By project code</h3><div id="d-prj"></div></div>' +
        '<div class="card gap"><h3>Open tracking: material / invoice pending</h3><p class="hint">PR closes only when every line item is received and the invoice is in.</p><div id="d-track"></div></div>' +
        '<div class="card gap"><div class="bar"><b>Purchase</b>' +
        '<select id="d-period"><option value="day">Today</option><option value="month" selected>This month</option><option value="year">This year</option><option value="all">All time</option><option value="custom">Custom…</option></select>' +
        '<label class="hint d-cust hide">From <input type="date" id="d-from"></label><label class="hint d-cust hide">To <input type="date" id="d-to"></label><span class="grow"></span><span id="d-total" class="summary"></span></div>' +
        '<div class="grid"><div><h3>By employee (PR person)</h3><div id="d-emp"></div></div><div><h3>By project</h3><div id="d-proj"></div></div><div><h3>By day</h3><div id="d-day"></div></div></div></div>' +
        '<div class="grid gap"><div class="card"><h3>PR status</h3><div id="d-st"></div></div><div class="card"><h3>Close / delay reasons</h3><div id="d-rs"></div></div>' +
        '<div class="card"><h3>Approvals (above ₹' + M.fmtNum(settings.approval_limit) + ')</h3><div id="d-ap"></div></div></div>' +
        '<div class="card gap"><h3>Delayed &amp; urgent PRs</h3><div id="d-late"></div></div>';
      var open = prs.filter(isOpen), late = prs.filter(delayed);
      var urgent = prs.filter(function (p) { return p.priority === "Urgent" && isOpen(p); });
      var matPend = prs.filter(function (p) { return ordered(p) && !prog(p).full; }), invPend = prs.filter(function (p) { return ordered(p) && !p.invoice_received; });
      var ready = prs.filter(canClose);
      M.counts("d-counts", [
        { label: "Open PRs", value: open.length, cls: "g1", onClick: function () { listModal("Open PRs", open); } },
        { label: "Material pending", value: matPend.length, cls: "g4", sub: "ordered, not fully received", onClick: function () { listModal("Material pending", matPend); } },
        { label: "Invoice pending", value: invPend.length, cls: "g3", onClick: function () { listModal("Invoice pending", invPend); } },
        { label: "Ready to close", value: ready.length, cls: "g2", sub: "all in + invoice", onClick: function () { listModal("Ready to close", ready); } },
        { label: "Delayed PRs", value: late.length, cls: "g4", onClick: function () { listModal("Delayed PRs", late); } },
        { label: "Waiting approval", value: prs.filter(function (p) { return p.approval_status === "Pending" && p.status !== "Cancelled"; }).length, cls: "g6" },
      ].concat(sv ? [{ label: "Open PR value", value: M.money(open.reduce(function (s, p) { return s + M.num(p.value); }, 0)), cls: "g5" }] : []));
      // per person / per project tables
      function grpTable(id, key, label) {
        var list = sumBy(prs, key, acc).sort(function (a, b) { return sv ? b.v - a.v : b.n - a.n; });
        M.table($(id), {
          columns: [{ key: "k", label: label }, { key: "n", label: "PRs", num: true }, { key: "open", label: "Open", num: true },
            { key: "v", label: "PR value", num: true, money: true, fmt: function (x) { return M.money(M.r2(x.v)); } },
            { key: "rv", label: "Material received", num: true, money: true, fmt: function (x) { return M.money(M.r2(x.rv)) + (x.v ? ' <span class="hint">' + Math.round(x.rv / x.v * 100) + "%</span>" : ""); } },
            { key: "pend", label: "Material pending", num: true, fmt: function (x) { return x.pend ? '<b class="bad-t">' + x.pend + "</b>" : "0"; } },
            { key: "inv", label: "Invoice pending", num: true, fmt: function (x) { return x.inv ? '<b class="bad-t">' + x.inv + "</b>" : "0"; } }],
          rows: list, empty: "No PRs yet.", actions: function () { return M.actBtn("ls", "PRs"); }, on: { ls: function (x) { listModal(label + ": " + x.k, x.rows); } }
        });
      }
      grpTable("d-ppl", "pr_person", "Person"); grpTable("d-prj", "project_code", "Project");
      M.table($("d-track"), {
        columns: [C.pr_no, C.project_code, C.pr_person, C.party_name, C.po_number, { key: "ord", label: "Ordered", fmt: function (p) { return esc(M.fmtDate(p.ordered_at)); }, text: function (p) { return p.ordered_at || ""; } },
          { key: "pl", label: "Pending items", cls: "wrapcell", fmt: function (p) { return prog(p).pendLines.map(function (l) { return esc(l.item) + " <b>" + M.fmtNum(l.qty - l.recv_qty) + "</b> " + esc(l.unit); }).join("<br>") || '<span class="hint">-</span>'; } }, C.track],
        rows: prs.filter(function (p) { return ordered(p); }).sort(function (a, b) { return String(a.ordered_at).localeCompare(String(b.ordered_at)); }), empty: "Nothing pending. All ordered PRs are complete.",
        actions: function () { return M.actBtn("view", "View"); }, on: { view: viewModal }
      });
      M.pie("d-st", M.groupSum(prs, function (p) { return p.status; }), { donut: true, colors: ST_COLORS, centerLabel: "PRs" });
      M.pie("d-rs", M.groupSum(prs.filter(function (p) { return p.reason; }), function (p) { return p.reason; }), { donut: true, centerLabel: "with reason" });
      M.pie("d-ap", M.groupSum(prs.filter(function (p) { return p.approval_status !== "Not needed"; }), function (p) { return p.approval_status; }), { donut: true, colors: { Pending: "#f59e0b", Approved: "#22c55e", Rejected: "#ef4444" }, centerLabel: "PRs" });
      M.table($("d-late"), {
        columns: [C.pr_no, C.project_code, C.item, C.value, C.party_name, C.expected_date, { key: "priority", label: "Priority", fmt: function (p) { return p.priority === "Urgent" ? M.pill("Urgent", "bad") : "Normal"; } }, C.status, C.track],
        rows: prs.filter(function (p) { return delayed(p) || (p.priority === "Urgent" && isOpen(p)); }), empty: "No delayed or urgent PRs."
      });
      function period() {
        var v = $("d-period").value, t = M.today(), from = "", to = t;
        document.querySelectorAll(".d-cust").forEach(function (x) { x.classList.toggle("hide", v !== "custom"); });
        if (v === "day") from = t; else if (v === "month") from = t.slice(0, 8) + "01"; else if (v === "year") from = t.slice(0, 5) + "01-01";
        else if (v === "custom") { from = $("d-from").value; to = $("d-to").value || t; }
        var rows = prs.filter(function (p) { return PURCHASED.indexOf(p.status) >= 0 && (!from || p.pr_date >= from) && (!to || p.pr_date <= to); });
        var vf = sv ? function (p) { return p.value; } : undefined, fo = sv ? { fmt: M.money } : {};
        $("d-total").innerHTML = sv ? "Total purchase <b>" + M.money(rows.reduce(function (s, p) { return s + M.num(p.value); }, 0)) + "</b> in " + rows.length + " PR(s)" : "<b>" + rows.length + "</b> PR(s) purchased";
        M.pie("d-emp", M.groupSum(rows, function (p) { return p.pr_person; }, vf), Object.assign({ donut: true, top: 8, centerLabel: sv ? "purchase" : "PRs" }, fo));
        M.pie("d-proj", M.groupSum(rows, function (p) { return p.project_code; }, vf), Object.assign({ donut: true, top: 8, centerLabel: sv ? "purchase" : "PRs" }, fo));
        var days = M.groupSum(rows, function (p) { return p.pr_date; }, vf).sort(function (a, b) { return b.label.localeCompare(a.label); });
        M.bars("d-day", days.map(function (d) { return { label: M.fmtDate(d.label), value: d.value }; }), Object.assign({ top: 15 }, fo));
      }
      ["d-period", "d-from", "d-to"].forEach(function (id) { $(id).onchange = period; });
      period();
    });
  }

  function newPr(el) {
    if (!A.canWrite()) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    return Promise.all([loadSettings(), loadPrs().catch(function () { prs = []; }), loadLines()]).then(function () {
      el.innerHTML = '<div class="card"><h3>New purchase requisition</h3><p class="hint">One PR per quotation: put all items of that quotation as line items here.</p>' + formHtml(null, null, "pf-") +
        '<div class="err" id="np-err"></div><div class="foot"><button class="btn pri" id="np-go">Submit PR</button></div></div>' +
        '<div class="card gap"><h3>My recent PRs</h3><div id="np-mine"></div></div>';
      wireForm(null, "pf-");
      var mine = prs.filter(function (p) { return p.created_by === A.me.email; }).slice(0, 15);
      M.table($("np-mine"), { columns: [C.pr_no, C.pr_date, C.project_code, C.item, C.value, C.status, C.track], rows: mine, empty: "You have not raised any PRs yet.",
        actions: function (p) { return M.actBtn("view", "View") + (canEditPr(p) ? M.actBtn("edit", "Edit") : ""); },
        on: { view: viewModal, edit: function (p) { editModal(p, function () { newPr(el); }); } } });
      $("np-go").onclick = function () {
        var b = this; b.disabled = true; $("np-err").textContent = "";
        Promise.resolve().then(function () { return savePr(null, "pf-"); })
          .then(function () { M.toast("PR submitted."); return newPr(el); })
          .catch(function (e) { $("np-err").textContent = M.msg(e); b.disabled = false; });
      };
    });
  }

  function sheet(el) {
    var w = can("list");
    return loadSettings().then(function () {
      return M.crud(el, {
        title: "PR Sheet", itemName: "PR", table: "pr_requests", exportName: "PR-Sheet", load: function () { return Promise.all([loadPrs(), loadLines()]).then(function () { return prs; }); }, wideView: true,
        canAdd: false, canEdit: false, canDelete: A.canDelete(), headFilters: true,
        search: function (p) { return [p.pr_no, itemsText(p), p.purpose, p.party_name, p.po_number, p.link, p.project_code, p.pr_person, p.person_name, p.invoice_no].join(" "); },
        filters: [
          { key: "status", col: "status", label: "Status", options: STATUSES.concat(["Delayed", "Open (all live)"]), match: function (p, v) { return v === "Delayed" ? delayed(p) : v === "Open (all live)" ? isOpen(p) : p.status === v; } },
          { key: "track", col: "track", label: "Tracking", options: ["Material pending", "Invoice pending", "Ready to close"], match: function (p, v) { return v === "Material pending" ? ordered(p) && !prog(p).full : v === "Invoice pending" ? ordered(p) && !p.invoice_received : canClose(p); } },
          { key: "project_code", col: "project_code", label: "Project", options: function (r) { return M.uniq(r.map(function (p) { return p.project_code; })); } },
          { key: "pr_person", col: "pr_person", label: "PR person", options: function (r) { return M.uniq(r.map(function (p) { return p.pr_person; })); } },
          { key: "person_name", col: "person_name", label: "Person name", options: function (r) { return M.uniq(r.map(function (p) { return p.person_name; })); } },
          { key: "party_name", col: "party_name", label: "Party", options: function (r) { return M.uniq(r.map(function (p) { return p.party_name; })); } },
          { key: "approval_status", col: "approval_status", label: "Approval", options: ["Not needed", "Pending", "Approved", "Rejected"] },
          { key: "pr_date", col: "pr_date", label: "Month", options: function (r) { return M.uniq(r.map(function (p) { return p.pr_date.slice(0, 7); })).reverse(); }, match: function (p, v) { return p.pr_date.slice(0, 7) === v; } }],
        columns: [C.pr_no, C.pr_date, C.pr_person, C.project_code, C.person_name, C.item, C.qty, C.value, C.link, C.party_name, C.expected_date, C.po_number, C.approval_status, C.status, C.track],
        summary: function (rows) {
          return '<p class="summary"><b>' + rows.length + "</b> PR(s)" + (SV() ? " &middot; Value <b>" + M.money(rows.reduce(function (s, p) { return s + M.num(p.value); }, 0)) + "</b>" : "") + " &middot; Delayed <b>" +
            rows.filter(delayed).length + "</b> &middot; Material pending <b>" + rows.filter(function (p) { return ordered(p) && !prog(p).full; }).length + "</b> &middot; Invoice pending <b>" + rows.filter(function (p) { return ordered(p) && !p.invoice_received; }).length + "</b></p>";
        },
        viewTitle: function (p) { return p.pr_no + " · " + p.project_code; }, view: prView, afterView: afterView,
        extraActions: function (p) {
          var h = canEditPr(p) ? M.actBtn("pedit", "Edit") : "";
          if (!w) return h;
          if (p.status === "Open" || p.status === "Hold") h += M.actBtn("po", "PO");
          if (canClose(p)) h += M.actBtn("close", "Close", "go");
          if (p.status === "Open" || p.status === "Ordered" || p.status === "Hold") h += M.actBtn("hold", "Hold / cancel");
          return h;
        },
        on: {
          pedit: function (p) { editModal(p, function () { sheetCtx.reload(); }); },
          po: function (p) { poModal(p, function () { sheetCtx.reload(); }); },
          close: function (p) { reasonModal(p, "Closed", function () { sheetCtx.reload(); }); },
          hold: function (p) {
            M.openModal("<h2>" + esc(p.pr_no) + '</h2><div class="sub">' + esc(itemsText(p)) + '</div><div class="foot" style="justify-content:flex-start">' +
              '<button class="btn" id="h-hold">Put on hold</button><button class="btn" id="h-delay">Record delay reason only</button><button class="btn bad" id="h-cancel">Cancel PR</button></div>');
            $("h-hold").onclick = function () { reasonModal(p, "Hold", function () { sheetCtx.reload(); }); };
            $("h-delay").onclick = function () { reasonModal(p, null, function () { sheetCtx.reload(); }); };
            $("h-cancel").onclick = function () { reasonModal(p, "Cancelled", function () { sheetCtx.reload(); }); };
          }
        }
      }).then(function (ctx) { sheetCtx = ctx; });
    });
  }
  var sheetCtx = { reload: function () {} };

  function approvals(el) {
    var isApprover = A.me.role === "admin";
    return loadAll().then(function () {
      var pend = prs.filter(function (p) { return p.approval_status === "Pending" && p.status !== "Cancelled"; });
      var done = prs.filter(function (p) { return p.approval_status === "Approved" || p.approval_status === "Rejected"; })
        .sort(function (a, b) { return String(b.approved_at).localeCompare(String(a.approved_at)); }).slice(0, 50);
      el.innerHTML = '<div class="card"><h3>Waiting for approval (' + pend.length + ")</h3><p class=\"hint\">PRs above ₹" + M.fmtNum(settings.approval_limit) + " need approval by " + esc(settings.approvers.join(" / ")) +
        " before a PO can be placed." + (isApprover ? "" : " You can view these; only an admin of this system can approve.") + '</p><div id="ap-p"></div></div><div class="card gap"><h3>Recently approved / rejected</h3><div id="ap-d"></div></div>';
      var refresh = function () { approvals(el); };
      M.table($("ap-p"), {
        columns: [C.pr_no, C.pr_date, C.pr_person, C.project_code, C.item, C.value, C.link, C.party_name, { key: "priority", label: "Priority" }],
        rows: pend, empty: "Nothing waiting for approval.",
        actions: function () { return M.actBtn("view", "View") + (isApprover ? M.actBtn("ok", "Approve", "") + M.actBtn("no", "Reject", "bad") : ""); },
        on: { view: viewModal, ok: function (p) { approveModal(p, true, refresh); }, no: function (p) { approveModal(p, false, refresh); } }
      });
      M.table($("ap-d"), {
        columns: [C.pr_no, C.item, C.value, { key: "approval_status", label: "Decision", fmt: apPill }, { key: "approved_by", label: "By" },
          { key: "approved_at", label: "When", fmt: function (p) { return esc(M.fmtDateTime(p.approved_at)); } }, { key: "approval_note", label: "Note" }],
        rows: done, empty: "No decisions yet."
      });
    });
  }

  function inward(el) {
    var w = can("inward");
    return Promise.all([loadPrs(), loadLines()]).then(function () {
      var waiting = prs.filter(ordered).sort(function (a, b) { return String(a.ordered_at).localeCompare(String(b.ordered_at)); });
      var done = prs.filter(function (p) { return p.status === "Closed"; }).sort(function (a, b) { return String(b.closed_at).localeCompare(String(a.closed_at)); }).slice(0, 50);
      el.innerHTML = '<div class="card"><h3>Ordered, waiting for material / invoice (' + waiting.length + ')</h3><p class="hint">Record each delivery against the PR line items. More than one inward is fine (part now, rest later). The PR closes only when every line is received and the invoice is in.</p><div id="iw-w"></div></div>' +
        '<div class="card gap"><h3>Recently closed</h3><div id="iw-h"></div></div>';
      var refresh = function () { inward(el); };
      M.table($("iw-w"), {
        columns: [C.pr_no, C.project_code, C.item, C.party_name, C.po_number, C.expected_date,
          { key: "pl", label: "Pending items", cls: "wrapcell", fmt: function (p) { return prog(p).pendLines.map(function (l) { return esc(l.item) + " <b>" + M.fmtNum(l.qty - l.recv_qty) + "</b> " + esc(l.unit); }).join("<br>") || "✓ all in"; } }, C.track],
        rows: waiting, empty: "Nothing waiting for inward.",
        actions: function (p) { return M.actBtn("view", "View") + (w ? M.actBtn("in", "Record inward", "go") + (canClose(p) ? M.actBtn("close", "Close PR") : "") : ""); },
        on: { view: viewModal, "in": function (p) { inwardModal(p, refresh); }, close: function (p) { reasonModal(p, "Closed", refresh); } }
      });
      M.table($("iw-h"), {
        columns: [C.pr_no, C.project_code, C.item, { key: "inward_date", label: "Last inward", fmt: function (p) { return esc(M.fmtDate(p.inward_date)); } }, { key: "invoice_no", label: "Invoice no." },
          { key: "closed_at", label: "Closed", fmt: function (p) { return esc(M.fmtDateTime(p.closed_at)); } }],
        rows: done, empty: "No closed PRs yet.", actions: function () { return M.actBtn("view", "View"); }, on: { view: viewModal }
      });
    });
  }

  function reports(el) {
    return loadAll().then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><label class="hint">From <input type="date" id="r-from"></label><label class="hint">To <input type="date" id="r-to"></label>' +
        '<select id="r-by"><option value="project_code">By project</option><option value="pr_person">By employee (PR person)</option><option value="person_name">By person name</option><option value="party_name">By party</option><option value="month">By month</option><option value="pr_date">By day</option><option value="status">By status</option><option value="reason">By reason</option></select>' +
        '<label class="hint"><input type="checkbox" id="r-purch"> Purchased only (ordered / inward / closed)</label><span class="grow"></span><span id="r-x"></span></div><div class="grid"><div id="r-chart"></div><div id="r-tbl"></div></div></div>';
      var cur;
      function filtered() {
        var f = $("r-from").value, t = $("r-to").value, pu = $("r-purch").checked;
        return prs.filter(function (p) { return (!f || p.pr_date >= f) && (!t || p.pr_date <= t) && (!pu || PURCHASED.indexOf(p.status) >= 0); });
      }
      function build() {
        var by = $("r-by").value, rows = filtered(), g = {};
        rows.forEach(function (p) {
          var k = by === "month" ? p.pr_date.slice(0, 7) : (p[by] || "(blank)");
          var x = g[k] || (g[k] = { k: k, n: 0, v: 0, open: 0, closed: 0, late: 0, urgent: 0 });
          x.n++; x.v += M.num(p.value); if (isOpen(p)) x.open++; if (p.status === "Closed") x.closed++; if (delayed(p)) x.late++; if (p.priority === "Urgent") x.urgent++;
        });
        var list = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return by === "month" || by === "pr_date" ? b.k.localeCompare(a.k) : b.v - a.v; });
        var label = $("r-by").selectedOptions[0].text.replace("By ", "");
        var header = [label.charAt(0).toUpperCase() + label.slice(1), "PRs", "Value", "Open", "Closed", "Delayed", "Urgent"];
        var trow = list.map(function (x) { return [by === "pr_date" ? x.k : x.k, x.n, M.r2(x.v), x.open, x.closed, x.late, x.urgent]; });
        var tot = ["Total"].concat([1, 2, 3, 4, 5, 6].map(function (i) { return M.r2(trow.reduce(function (s, r) { return s + r[i]; }, 0)); }));
        var keepI = function (r) { return SV() ? r : r.filter(function (x, i) { return i !== 2; }); };
        header = keepI(header); trow = trow.map(keepI); tot = keepI(tot);
        cur = { title: "PR report " + $("r-by").selectedOptions[0].text.toLowerCase(), subtitle: ($("r-from").value || "start") + " to " + ($("r-to").value || "today") + ($("r-purch").checked ? " - purchased only" : ""), header: header, rows: trow.concat(trow.length ? [tot] : []), boldLast: true, all: rows };
        M.pie("r-chart", list.map(function (x) { return { label: x.k, value: SV() ? M.r2(x.v) : x.n }; }), SV() ? { donut: true, fmt: M.money, top: 9, centerLabel: "value" } : { donut: true, top: 9, centerLabel: "PRs" });
        M.table($("r-tbl"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: i > 0, fmt: function (r) { return i === 2 && SV() ? M.money(r[i]) : esc(r[i]); }, sort: function (r) { return r[i]; } }; }), rows: cur.rows, empty: "No PRs in this period." });
      }
      $("r-x").innerHTML = M.exportBar(function () {
        var EC = M.vis(COLS);
        var full = { name: "PR Sheet", header: EC.map(function (c) { return c.label; }).concat(["Purpose", "Priority", "Reason details", "Inward person", "Inward qty", "Inward date", "Verification"]),
          rows: cur.all.map(function (p) { return EC.map(function (c) { return c.text ? c.text(p) : (p[c.key] == null ? "" : p[c.key]); }).concat([p.purpose, p.priority, p.reason_note, p.inward_person, p.inward_qty == null ? "" : M.num(p.inward_qty), p.inward_date || "", p.verification]); }) };
        return Object.assign({}, cur, { sheets: [{ name: "Summary", header: cur.header, rows: cur.rows }, full] });
      }, function () { return "PR-report-" + M.today(); });
      ["r-from", "r-to", "r-by", "r-purch"].forEach(function (id) { $(id).onchange = build; });
      build();
    });
  }

  function settingsTab(el) {
    return loadSettings().then(function () {
      var admin = A.me.role === "admin";
      var f = [{ key: "approval_limit", label: "PR value that needs approval (above ₹)", type: "number", min: 0, required: true },
        { key: "approvers", label: "Approvers (comma separated)", required: true, help: "Names shown when approving, e.g. Parth, Mayank" }];
      el.innerHTML = '<div class="card" style="max-width:640px"><h3>PR settings</h3>' + M.formHtml(f, { approval_limit: settings.approval_limit, approvers: settings.approvers.join(", ") }, "st-") +
        '<div class="err" id="st-err"></div><div class="foot">' + (admin ? '<button class="btn pri" id="st-go">Save</button>' : '<span class="hint">Only an admin of this system can change settings.</span>') + "</div></div>";
      if (!admin) el.querySelectorAll("input").forEach(function (i) { i.disabled = true; });
      if ($("st-go")) $("st-go").onclick = function () {
        Promise.resolve().then(function () {
          var o = M.readForm(f, "st-");
          o.approvers = o.approvers.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
          if (!o.approvers.length) throw new Error("Add at least one approver.");
          return M.update("pr_settings", 1, o);
        }).then(function () { M.toast("Settings saved."); }).catch(function (e) { $("st-err").textContent = M.msg(e); });
      };
    });
  }

  A.start({
    module: "pr", title: "PR Module",
    tabs: [
      { key: "dash", label: "Dashboard", render: dash },
      { key: "new", label: "New PR", render: newPr },
      { key: "list", label: "PR Sheet", render: sheet },
      { key: "approvals", label: "Approvals", render: approvals },
      { key: "inward", label: "Inward", render: inward },
      { key: "reports", label: "Reports", render: reports },
      { key: "settings", label: "Settings", render: settingsTab }]
  });
})();
