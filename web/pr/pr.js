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

  var prs = [], settings = { approval_limit: 5000, approvers: ["Parth", "Mayank"] };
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

  function prFields(full) {
    var f = [
      { key: "pr_date", label: "PR date", type: "date", "default": M.today(), required: true },
      { key: "pr_person", label: "PR person (raised by)", "default": A.me.name, required: true, type: "datalist", list: M.uniq(prs.map(function (p) { return p.pr_person; })) },
      { key: "project_code", label: "Project code", required: true, upper: true, type: "datalist", list: M.uniq(prs.map(function (p) { return p.project_code; })) },
      { key: "person_name", label: "Person name (purchase by)", type: "datalist", list: M.uniq(prs.map(function (p) { return p.person_name; })) },
      { key: "item", label: "Item / material", required: true, full: true },
      { key: "purpose", label: "Why it is needed", type: "textarea", rows: 2 },
      { key: "qty", label: "Qty", type: "number", min: 0, required: true },
      { key: "unit", label: "Unit", "default": "Nos" },
      { key: "value", label: "Value (₹, total)", type: "number", min: 0, required: true, help: "Above ₹" + M.fmtNum(settings.approval_limit) + " needs approval (" + settings.approvers.join(" / ") + ")." },
      { key: "link", label: "Purchase link / quotation no." },
      { key: "party_name", label: "Party name (vendor)", type: "datalist", list: M.uniq(prs.map(function (p) { return p.party_name; })) },
      { key: "expected_date", label: "Expected lead (delivery date)", type: "date" },
      { key: "priority", label: "Priority", type: "select", options: ["Normal", "Urgent"] }];
    if (full) f = f.concat([
      { key: "po_number", label: "PO number / order ID" },
      { key: "status", label: "Status", type: "select", options: STATUSES },
      { key: "reason", label: "Close / delay reason", type: "select", options: REASONS, blank: "(none)" },
      { key: "reason_note", label: "Reason details" }]);
    return f;
  }
  function checkQty(o) { if (!(o.qty > 0)) throw new Error("Qty must be more than 0."); return o; }

  /* ---------- actions ---------- */
  function poModal(p, after) {
    var f = [{ key: "po_number", label: "PO number / order ID", required: true },
      { key: "party_name", label: "Party name", "default": p.party_name },
      { key: "expected_date", label: "Expected delivery", type: "date", "default": p.expected_date || "" },
      { key: "value", label: "Final value (₹)", type: "number", min: 0, money: true, "default": p.value }];
    M.modalForm("<h2>PO provided: " + esc(p.pr_no) + '</h2><div class="sub">' + esc(p.item) + "</div>" + M.formHtml(f, p, "po-"), "Mark ordered", function () {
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
    var f = [{ key: "inward_person", label: "Inward person", "default": A.me.name, required: true },
      { key: "inward_qty", label: "Qty received (ordered " + M.fmtNum(p.qty) + " " + p.unit + ")", type: "number", min: 0, "default": p.qty, required: true },
      { key: "inward_date", label: "Inward date", type: "date", "default": M.today(), required: true },
      { key: "verification", label: "Material verification as per PR", type: "select", options: VERIFY, required: true, blank: "Select…" },
      { key: "inward_note", label: "Remarks", type: "textarea", rows: 2 },
      { key: "close", label: "Close this PR now", type: "checkbox", "default": false }];
    M.modalForm("<h2>Inward: " + esc(p.pr_no) + '</h2><div class="sub">' + esc(p.item) + " &middot; " + esc(p.party_name || "") + " &middot; PO " + esc(p.po_number || "-") + "</div>" + M.formHtml(f, {}, "in-"), "Save inward", function () {
      var o = M.readForm(f, "in-"); var close = o.close; delete o.close;
      o.status = close ? "Closed" : "Inward";
      return M.update("pr_requests", p.id, o).then(function () { M.toast("Inward saved."); after(); });
    });
  }

  function prView(p) {
    var rows = [["PR date", M.fmtDate(p.pr_date)], ["PR person", p.pr_person], ["Project code", p.project_code], ["Person name (purchase by)", p.person_name],
      ["Item / material", p.item], ["Why needed", p.purpose], ["Qty", M.fmtNum(p.qty) + " " + p.unit]].concat(SV() ? [["Value", M.money(p.value)]] : []).concat([
      ["Purchase link / quotation", null], ["Party name", p.party_name], ["Expected lead", M.fmtDate(p.expected_date) + (delayed(p) ? "  (DELAYED)" : "")],
      ["Priority", p.priority], ["PO / order ID", p.po_number], ["Approval", p.approval_status + (p.approved_by ? " by " + p.approved_by + " on " + M.fmtDateTime(p.approved_at) : "") + (p.approval_note ? " - " + p.approval_note : "")],
      ["Status", p.status + (p.closed_at ? " on " + M.fmtDateTime(p.closed_at) : "")], ["Reason", p.reason + (p.reason_note ? " - " + p.reason_note : "")],
      ["Inward", p.inward_qty != null ? M.fmtNum(p.inward_qty) + " " + p.unit + " on " + M.fmtDate(p.inward_date) + " by " + p.inward_person : ""],
      ["Verification", p.verification + (p.inward_note ? " - " + p.inward_note : "")], ["Created", M.fmtDateTime(p.created_at) + " by " + p.created_by]]);
    return '<div class="sub">' + esc(p.pr_no) + " &middot; " + stPill(p) + "</div><dl class=\"view\">" + rows.map(function (x) {
      return "<dt>" + esc(x[0]) + "</dt><dd>" + (x[1] === null ? linkHtml(p.link) : esc(x[1] || "")) + "</dd>";
    }).join("") + "</dl>";
  }

  function SV() { return A.seeValues(); }
  var COLS = [
    { key: "pr_no", label: "PR No" },
    { key: "pr_date", label: "Date", fmt: function (p) { return esc(M.fmtDate(p.pr_date)); }, text: function (p) { return p.pr_date; } },
    { key: "pr_person", label: "PR person" }, { key: "project_code", label: "Project" }, { key: "person_name", label: "Person name" },
    { key: "item", label: "Item", cls: "wrapcell" },
    { key: "qty", label: "Qty", num: true, fmt: function (p) { return M.fmtNum(p.qty) + " " + esc(p.unit); }, text: function (p) { return M.num(p.qty); } },
    { key: "value", label: "Value", num: true, money: true, fmt: function (p) { return M.money(p.value); }, text: function (p) { return M.num(p.value); } },
    { key: "link", label: "Link / quotation", fmt: function (p) { return linkHtml(p.link); } },
    { key: "party_name", label: "Party" },
    { key: "expected_date", label: "Expected", fmt: function (p) { return esc(M.fmtDate(p.expected_date)); }, text: function (p) { return p.expected_date || ""; } },
    { key: "po_number", label: "PO / order ID" },
    { key: "approval_status", label: "Approval", fmt: apPill, text: function (p) { return p.approval_status + (p.approved_by ? " (" + p.approved_by + ")" : ""); } },
    { key: "status", label: "Status", fmt: stPill, text: function (p) { return p.status + (delayed(p) ? " (Delayed)" : ""); } },
    { key: "reason", label: "Reason" }];

  /* ---------- tabs ---------- */
  function dash(el) {
    return Promise.all([loadPrs(), loadSettings()]).then(function () {
      el.innerHTML = '<div id="d-counts"></div><div class="card"><div class="bar"><b>Purchase</b>' +
        '<select id="d-period"><option value="day">Today</option><option value="month" selected>This month</option><option value="year">This year</option><option value="all">All time</option><option value="custom">Custom…</option></select>' +
        '<label class="hint d-cust hide">From <input type="date" id="d-from"></label><label class="hint d-cust hide">To <input type="date" id="d-to"></label><span class="grow"></span><span id="d-total" class="summary"></span></div>' +
        '<div class="grid"><div><h3>By employee (PR person)</h3><div id="d-emp"></div></div><div><h3>By project</h3><div id="d-proj"></div></div><div><h3>By day</h3><div id="d-day"></div></div></div></div>' +
        '<div class="grid gap"><div class="card"><h3>PR status</h3><div id="d-st"></div></div><div class="card"><h3>Close / delay reasons</h3><div id="d-rs"></div></div>' +
        '<div class="card"><h3>Approvals (above ₹' + M.fmtNum(settings.approval_limit) + ')</h3><div id="d-ap"></div></div>' + (SV() ? '<div class="card"><h3>Open PR value by project</h3><div id="d-oproj"></div></div>' : "") + "</div>" +
        '<div class="card gap"><h3>Delayed &amp; urgent PRs</h3><div id="d-late"></div></div>';
      var open = prs.filter(isOpen), late = prs.filter(delayed);
      var urgent = prs.filter(function (p) { return p.priority === "Urgent" && isOpen(p); });
      M.counts("d-counts", [
        { label: "Open PRs", value: open.length, cls: "g1" }, { label: "Closed PRs", value: prs.filter(function (p) { return p.status === "Closed"; }).length, cls: "g2" },
        { label: "Delayed PRs", value: late.length, cls: "g4" }, { label: "Urgent PRs (open)", value: urgent.length, cls: "g3" },
        { label: "Waiting approval", value: prs.filter(function (p) { return p.approval_status === "Pending" && p.status !== "Cancelled"; }).length, cls: "g6" },
      ].concat(SV() ? [{ label: "Open PR value", value: M.money(open.reduce(function (s, p) { return s + M.num(p.value); }, 0)), cls: "g5" }] : []));
      M.pie("d-st", M.groupSum(prs, function (p) { return p.status; }), { donut: true, colors: ST_COLORS, centerLabel: "PRs" });
      M.pie("d-rs", M.groupSum(prs.filter(function (p) { return p.reason; }), function (p) { return p.reason; }), { donut: true, centerLabel: "with reason" });
      M.pie("d-ap", M.groupSum(prs.filter(function (p) { return p.approval_status !== "Not needed"; }), function (p) { return p.approval_status; }), { donut: true, colors: { Pending: "#f59e0b", Approved: "#22c55e", Rejected: "#ef4444" }, centerLabel: "PRs" });
      if (SV()) M.bars("d-oproj", M.groupSum(open, function (p) { return p.project_code; }, function (p) { return p.value; }), { fmt: M.money });
      M.table($("d-late"), {
        columns: [COLS[0], COLS[3], COLS[5], COLS[7], COLS[9], COLS[10], { key: "priority", label: "Priority", fmt: function (p) { return p.priority === "Urgent" ? M.pill("Urgent", "bad") : "Normal"; } }, COLS[13], COLS[14]],
        rows: prs.filter(function (p) { return delayed(p) || (p.priority === "Urgent" && isOpen(p)); }), empty: "No delayed or urgent PRs."
      });
      function period() {
        var v = $("d-period").value, t = M.today(), from = "", to = t;
        document.querySelectorAll(".d-cust").forEach(function (x) { x.classList.toggle("hide", v !== "custom"); });
        if (v === "day") from = t; else if (v === "month") from = t.slice(0, 8) + "01"; else if (v === "year") from = t.slice(0, 5) + "01-01";
        else if (v === "custom") { from = $("d-from").value; to = $("d-to").value || t; }
        var rows = prs.filter(function (p) { return PURCHASED.indexOf(p.status) >= 0 && (!from || p.pr_date >= from) && (!to || p.pr_date <= to); });
        var sv = SV(), vf = sv ? function (p) { return p.value; } : undefined, fo = sv ? { fmt: M.money } : {};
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
    return Promise.all([loadSettings(), loadPrs().catch(function () { prs = []; })]).then(function () {
      var f = prFields(false);
      el.innerHTML = '<div class="card"><h3>New purchase requisition</h3>' + M.formHtml(f, {}, "np-") +
        '<div class="err" id="np-err"></div><div class="foot"><button class="btn pri" id="np-go">Submit PR</button></div></div>' +
        '<div class="card gap"><h3>My recent PRs</h3><div id="np-mine"></div></div>';
      var mine = prs.filter(function (p) { return p.created_by === A.me.email; }).slice(0, 15);
      M.table($("np-mine"), { columns: [COLS[0], COLS[1], COLS[3], COLS[5], COLS[7], COLS[12], COLS[13]], rows: mine, empty: "You have not raised any PRs yet." });
      $("np-go").onclick = function () {
        var b = this; b.disabled = true; $("np-err").textContent = "";
        Promise.resolve().then(function () { return M.insert("pr_requests", checkQty(M.readForm(f, "np-"))); })
          .then(function () { M.toast("PR submitted."); return newPr(el); })
          .catch(function (e) { $("np-err").textContent = M.msg(e); b.disabled = false; });
      };
    });
  }

  function sheet(el) {
    var w = can("list");
    return loadSettings().then(function () {
      return M.crud(el, {
        title: "PR Sheet", itemName: "PR", table: "pr_requests", exportName: "PR-Sheet", load: loadPrs, wideView: true,
        fields: function (p) { return prFields(!!p); }, prepare: checkQty,
        canAdd: w, canEdit: w, canDelete: A.canDelete(),
        search: function (p) { return [p.pr_no, p.item, p.purpose, p.party_name, p.po_number, p.link, p.project_code, p.pr_person, p.person_name].join(" "); },
        filters: [
          { key: "status", label: "Status", options: STATUSES.concat(["Delayed", "Open (all live)"]), match: function (p, v) { return v === "Delayed" ? delayed(p) : v === "Open (all live)" ? isOpen(p) : p.status === v; } },
          { key: "project_code", label: "Project", options: function (r) { return M.uniq(r.map(function (p) { return p.project_code; })); } },
          { key: "pr_person", label: "PR person", options: function (r) { return M.uniq(r.map(function (p) { return p.pr_person; })); } },
          { key: "person_name", label: "Person name", options: function (r) { return M.uniq(r.map(function (p) { return p.person_name; })); } },
          { key: "party_name", label: "Party", options: function (r) { return M.uniq(r.map(function (p) { return p.party_name; })); } },
          { key: "priority", label: "Priority", options: ["Normal", "Urgent"] },
          { key: "approval_status", label: "Approval", options: ["Not needed", "Pending", "Approved", "Rejected"] },
          { key: "reason", label: "Reason", options: REASONS },
          { key: "pr_date", label: "Month", options: function (r) { return M.uniq(r.map(function (p) { return p.pr_date.slice(0, 7); })).reverse(); }, match: function (p, v) { return p.pr_date.slice(0, 7) === v; } }],
        columns: COLS,
        summary: function (rows) {
          return '<p class="summary"><b>' + rows.length + "</b> PR(s)" + (SV() ? " &middot; Value <b>" + M.money(rows.reduce(function (s, p) { return s + M.num(p.value); }, 0)) + "</b>" : "") + " &middot; Delayed <b>" +
            rows.filter(delayed).length + "</b> &middot; Urgent <b>" + rows.filter(function (p) { return p.priority === "Urgent"; }).length + "</b></p>";
        },
        viewTitle: function (p) { return p.item; }, view: prView,
        extraActions: function (p) {
          if (!w) return "";
          var h = "";
          if (p.status === "Open" || p.status === "Hold") h += M.actBtn("po", "PO");
          if (["Open", "Ordered", "Inward", "Hold"].indexOf(p.status) >= 0) h += M.actBtn("close", "Close");
          if (p.status === "Open" || p.status === "Ordered") h += M.actBtn("hold", "Hold / delay");
          return h;
        },
        on: {
          po: function (p) { poModal(p, function () { sheetCtx.reload(); }); },
          close: function (p) { reasonModal(p, "Closed", function () { sheetCtx.reload(); }); },
          hold: function (p) {
            M.openModal("<h2>" + esc(p.pr_no) + '</h2><div class="sub">' + esc(p.item) + '</div><div class="foot" style="justify-content:flex-start">' +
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
    return Promise.all([loadPrs(), loadSettings()]).then(function () {
      var pend = prs.filter(function (p) { return p.approval_status === "Pending" && p.status !== "Cancelled"; });
      var done = prs.filter(function (p) { return p.approval_status === "Approved" || p.approval_status === "Rejected"; })
        .sort(function (a, b) { return String(b.approved_at).localeCompare(String(a.approved_at)); }).slice(0, 50);
      el.innerHTML = '<div class="card"><h3>Waiting for approval (' + pend.length + ")</h3><p class=\"hint\">PRs above ₹" + M.fmtNum(settings.approval_limit) + " need approval by " + esc(settings.approvers.join(" / ")) +
        " before a PO can be placed." + (isApprover ? "" : " You can view these; only an admin of this system can approve.") + '</p><div id="ap-p"></div></div><div class="card gap"><h3>Recently approved / rejected</h3><div id="ap-d"></div></div>';
      var refresh = function () { approvals(el); };
      M.table($("ap-p"), {
        columns: [COLS[0], COLS[1], COLS[2], COLS[3], COLS[5], COLS[7], COLS[8], COLS[9], { key: "priority", label: "Priority" }],
        rows: pend, empty: "Nothing waiting for approval.",
        actions: function () { return M.actBtn("view", "View") + (isApprover ? M.actBtn("ok", "Approve", "") + M.actBtn("no", "Reject", "bad") : ""); },
        on: {
          view: function (p) { M.openModal("<h2>" + esc(p.item) + "</h2>" + prView(p)); },
          ok: function (p) { approveModal(p, true, refresh); }, no: function (p) { approveModal(p, false, refresh); }
        }
      });
      M.table($("ap-d"), {
        columns: [COLS[0], COLS[5], COLS[7], { key: "approval_status", label: "Decision", fmt: apPill }, { key: "approved_by", label: "By" },
          { key: "approved_at", label: "When", fmt: function (p) { return esc(M.fmtDateTime(p.approved_at)); } }, { key: "approval_note", label: "Note" }],
        rows: done, empty: "No decisions yet."
      });
    });
  }

  function inward(el) {
    var w = can("inward");
    return loadPrs().then(function () {
      var waiting = prs.filter(function (p) { return p.status === "Ordered"; });
      var recent = prs.filter(function (p) { return p.inward_qty != null; }).sort(function (a, b) { return String(b.inward_date).localeCompare(String(a.inward_date)); }).slice(0, 50);
      el.innerHTML = '<div class="card"><h3>Ordered, waiting for material (' + waiting.length + ')</h3><div id="iw-w"></div></div><div class="card gap"><h3>Inward history</h3><div id="iw-h"></div></div>';
      var refresh = function () { inward(el); };
      M.table($("iw-w"), {
        columns: [COLS[0], COLS[3], COLS[5], COLS[6], COLS[9], COLS[11], COLS[10], COLS[13]], rows: waiting, empty: "Nothing waiting for inward.",
        actions: function () { return w ? M.actBtn("in", "Record inward", "go") : ""; }, on: { "in": function (p) { inwardModal(p, refresh); } }
      });
      M.table($("iw-h"), {
        columns: [COLS[0], COLS[5], { key: "inward_date", label: "Inward date", fmt: function (p) { return esc(M.fmtDate(p.inward_date)); } },
          { key: "inward_person", label: "Inward person" },
          { key: "inward_qty", label: "Received / ordered", num: true, fmt: function (p) { return M.fmtNum(p.inward_qty) + " / " + M.fmtNum(p.qty) + " " + esc(p.unit); } },
          { key: "verification", label: "Verification", fmt: function (p) { return M.pill(p.verification, p.verification === "As per PR" ? "ok" : p.verification === "Partial" ? "warn" : "bad"); } },
          { key: "inward_note", label: "Remarks" }, COLS[13]],
        rows: recent, empty: "No inward entries yet.",
        actions: function (p) { return w && p.status === "Inward" ? M.actBtn("close", "Close PR") : ""; },
        on: { close: function (p) { reasonModal(p, "Closed", refresh); } }
      });
    });
  }

  function reports(el) {
    return loadPrs().then(function () {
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
