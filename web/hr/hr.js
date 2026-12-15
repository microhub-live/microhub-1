/* HR & Payroll */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc, H = window.HRCalc;
  var CATS = ["Technician", "Engineering", "Admin"];
  var STATUSES = ["Present", "Absent", "Leave", "Half Day"];
  var LTYPES = [{ value: "SL", label: "SL - sick" }, { value: "CL", label: "CL - casual" }, { value: "PL", label: "PL - privilege" }, { value: "COMP", label: "Comp-off" }, { value: "LWP", label: "LWP - without pay" }];
  var EXTRA_CATS = ["Sunday / holiday work", "Extra official work", "Bonus", "Incentive", "Arrears", "Half day (manual)", "Excess leave", "Late coming", "Damage / recovery", "Other"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  var S = null, emps = [], pays = {}, hols = [];
  function loadSettings() { return M.one("hr_settings", { eq: { id: 1 } }).then(function (s) { S = s; return s; }); }
  function loadEmps() { return M.all("hr_employees", { order: "name" }).then(function (r) { emps = r; return r; }); }
  function loadPays() { return M.all("hr_pay").then(function (r) { pays = {}; r.forEach(function (p) { pays[p.employee_id] = p; }); return pays; }); }
  function loadHols() { return M.all("hr_holidays", { order: "h_date" }).then(function (r) { hols = r; return r; }); }
  function base() { return Promise.all([loadSettings(), loadEmps(), loadHols()]); }
  function emp(id) { return emps.filter(function (e) { return e.id === id; })[0] || { name: "(deleted)", code: "", category: "" }; }
  function empLabel(e) { return (e.code ? e.code + " - " : "") + e.name; }
  function empOptions(all) { return emps.filter(function (e) { return all || e.active; }).map(function (e) { return { value: e.id, label: empLabel(e) + " (" + e.category + ")" }; }); }
  function ym(d) { return String(d).slice(0, 7); }
  function monthEnd(m) { return ym(m) + "-" + H.daysInMonth(ym(m)); }
  function curMonth() { return M.today().slice(0, 7); }
  function isOff(ds) {
    var d = M.parseYmd(ds);
    return (S.weekly_off || [0]).map(Number).indexOf(d.getDay()) >= 0 || hols.some(function (h) { return h.h_date === ds; });
  }
  function holidayName(ds) { var h = hols.filter(function (x) { return x.h_date === ds; })[0]; return h ? h.name : ""; }
  function t5(t) { return t ? String(t).slice(0, 5) : ""; }
  function hm(minutes) { var h = Math.floor(minutes / 60), m = Math.round(minutes % 60); return h + "h" + (m ? " " + m + "m" : ""); }
  var canTab = function (t) { return A.canWrite() && A.hasTab(t); };

  /* ======================= payroll computation ======================= */
  function computeMonth(month) {
    month = ym(month) + "-01";
    var end = monthEnd(month), yearStart = month.slice(0, 4) + "-01-01";
    return Promise.all([loadSettings(), loadEmps(), loadPays(), loadHols()]).then(function () {
      return Promise.all([
        M.all("hr_attendance", { gte: { a_date: yearStart }, lte: { a_date: end } }),
        M.all("hr_extras", { eq: { month: month } }),
        M.all("hr_loans"), M.rpc("hr_loan_summary"),
        M.all("hr_payroll", { eq: { month: month } })]);
    }).then(function (res) {
      var att = res[0], extras = res[1], loans = res[2], bal = {}, existing = {};
      res[3].forEach(function (s) { bal[s.loan_id] = M.num(s.balance); });
      res[4].forEach(function (p) { existing[p.employee_id] = p; });
      var holDates = hols.map(function (h) { return h.h_date; });
      return emps.filter(function (e) { return e.active || existing[e.id]; }).map(function (e) {
        var ex = existing[e.id];
        var eLoans = loans.filter(function (l) { return l.employee_id === e.id; });
        var outstanding = eLoans.reduce(function (s, l) { return s + Math.max(0, bal[l.id] || 0); }, 0);
        if (ex && ex.status === "Final") {
          var d = ex.details || {};
          return { emp: e, row: ex, final: true, calc: d.calc, extras: d.extras || [], loanBalanceAfter: M.num(d.loan_balance_after), outstanding: outstanding, noPay: false };
        }
        var eAtt = att.filter(function (a) { return a.employee_id === e.id; });
        var used = { SL: 0, CL: 0, PL: 0 };
        eAtt.forEach(function (a) { if (a.a_date < month && a.status === "Leave" && used[a.leave_type] != null) used[a.leave_type]++; });
        var defLoan = eLoans.filter(function (l) { return l.start_month <= month; })
          .reduce(function (s, l) { return s + Math.min(M.num(l.emi), Math.max(0, bal[l.id] || 0)); }, 0);
        var loanDed = Math.min(ex ? M.num(ex.loan_deduction) : defLoan, outstanding);
        var eEx = extras.filter(function (x) { return x.employee_id === e.id; });
        var c = H.calc({ month: month, settings: S, emp: e, pay: pays[e.id] || { base_salary: 0 }, att: eAtt.filter(function (a) { return a.a_date >= month; }),
          holidays: holDates, usedBefore: used, extras: eEx, loanDeduction: loanDed });
        return { emp: e, row: ex, final: false, calc: c, extras: eEx.map(function (x) { return { kind: x.kind, category: x.category, amount: M.num(x.amount), note: x.note }; }),
          loanBalanceAfter: M.r2(outstanding - loanDed), outstanding: outstanding, noPay: !pays[e.id] || !M.num(pays[e.id].base_salary) };
      });
    });
  }
  function recalcWithLoan(x, month, loan) {
    // re-run the engine with a different loan amount (draft rows only)
    var c = Object.assign({}, x.calc);
    c.loanDeduction = M.r2(loan); c.net = Math.round(c.gross - c.deductions - c.loanDeduction);
    return Object.assign({}, x, { calc: c, loanBalanceAfter: M.r2(x.outstanding - loan) });
  }
  function toRow(x, month) {
    var c = x.calc, e = x.emp;
    return {
      month: month, employee_id: e.id, status: "Draft", base_salary: c.base, paid_days: c.paidDays, unpaid_days: c.unpaidDays,
      ot_hours: c.otHours, ot_amount: c.otAmount, weekoff_amount: c.weekoffAmount, additions: c.additions, deductions: c.deductions,
      leave_deduction: c.leaveDeduction, loan_deduction: c.loanDeduction, gross: c.gross, net: c.net,
      details: { calc: c, extras: x.extras, loan_balance_after: x.loanBalanceAfter,
        emp: { name: e.name, code: e.code, category: e.category, designation: e.designation, department: e.department, join_date: e.join_date } }
    };
  }

  /* ======================= payslip PDF ======================= */
  function drawPayslip(doc, x, month) {
    var c = x.calc, e = (x.row && x.row.details && x.row.details.emp) || x.emp, W = doc.w, L = 40, R = W - 40, y = 40;
    doc.rect(L, y, R - L, 58, { fill: "#4f46e5" });
    doc.text(L + 16, y + 24, S.company_name, { size: 18, bold: true, color: "#ffffff" });
    doc.text(L + 16, y + 42, S.company_address, { size: 9, color: "#e0e3ff", maxWidth: 300 });
    doc.text(R - 16, y + 24, "SALARY SLIP", { size: 14, bold: true, color: "#ffffff", align: "right" });
    doc.text(R - 16, y + 42, M.monthLabel(month), { size: 10, color: "#ffffff", align: "right" });
    y += 82;
    var left = [["Employee", e.name], ["Code", e.code || "-"], ["Category", e.category], ["Designation", e.designation || "-"], ["Department", e.department || "-"]];
    var right = [["Days in month / basis", c.days + " / " + c.divisor], ["Working days", c.workingDays], ["Paid days", M.fmtNum(c.paidDays)], ["Unpaid days", M.fmtNum(c.unpaidDays)],
      ["Late marks (allowed / half-day)", c.lateAllowed + " / " + c.halfLate]];
    left.forEach(function (r, i) { doc.text(L, y + i * 16, r[0], { size: 9, color: "#666666" }); doc.text(L + 90, y + i * 16, String(r[1]), { size: 9.5, bold: true, maxWidth: 180, color: "#1b2236" }); });
    right.forEach(function (r, i) { doc.text(W / 2 + 10, y + i * 16, r[0], { size: 9, color: "#666666" }); doc.text(R, y + i * 16, String(r[1]), { size: 9.5, bold: true, align: "right", color: "#1b2236" }); });
    y += 5 * 16 + 14;
    var earn = [["Base salary (monthly)", c.base]];
    if (c.otAmount) earn.push(["Overtime (" + M.fmtNum(c.otHours) + " h @ Rs." + M.fmtNum(c.otRate) + ")", c.otAmount]);
    if (c.weekoffAmount) earn.push(["Sunday / holiday work (" + c.weekoffWork + " day)", c.weekoffAmount]);
    var ded = [];
    if (c.leaveDeduction) ded.push(["Unpaid days (" + M.fmtNum(c.unpaidDays) + " x Rs." + M.fmtNum(c.perDay) + ")", c.leaveDeduction]);
    (x.extras || []).forEach(function (t) { (t.kind === "Addition" ? earn : ded).push([t.category + (t.note ? " - " + t.note : ""), M.num(t.amount)]); });
    if (c.loanDeduction) ded.push(["Loan / advance recovery", c.loanDeduction]);
    var totE = earn.reduce(function (s, r) { return s + r[1]; }, 0), totD = ded.reduce(function (s, r) { return s + r[1]; }, 0);
    var colW = (R - L - 12) / 2, rh = 18, n = Math.max(earn.length, ded.length);
    [[L, "EARNINGS", earn, totE], [L + colW + 12, "DEDUCTIONS", ded, totD]].forEach(function (col) {
      var x0 = col[0], yy = y;
      doc.rect(x0, yy, colW, rh, { fill: "#eef0fb" });
      doc.text(x0 + 8, yy + 12.5, col[1], { size: 9, bold: true, color: "#4f46e5" });
      doc.text(x0 + colW - 8, yy + 12.5, "Rs.", { size: 9, bold: true, color: "#4f46e5", align: "right" });
      yy += rh;
      for (var i = 0; i < n; i++) {
        var r = col[2][i];
        if (r) { doc.text(x0 + 8, yy + 12.5, r[0], { size: 9, maxWidth: colW - 90, color: "#1b2236" }); doc.text(x0 + colW - 8, yy + 12.5, M.fmtNum(r[1]), { size: 9, align: "right", color: "#1b2236" }); }
        doc.line(x0, yy + rh, x0 + colW, yy + rh, { color: "#e5e7ef" });
        yy += rh;
      }
      doc.rect(x0, yy, colW, rh, { fill: "#f4f5fa" });
      doc.text(x0 + 8, yy + 12.5, "Total " + col[1].toLowerCase(), { size: 9, bold: true, color: "#1b2236" });
      doc.text(x0 + colW - 8, yy + 12.5, M.fmtNum(col[3]), { size: 9, bold: true, align: "right", color: "#1b2236" });
    });
    y += rh * (n + 2) + 16;
    doc.rect(L, y, R - L, 52, { fill: "#e8ebff" });
    doc.text(L + 16, y + 22, "NET PAY", { size: 12, bold: true, color: "#1b2236" });
    doc.text(R - 16, y + 24, "Rs. " + M.fmtNum(c.net), { size: 20, bold: true, align: "right", color: "#1b2236" });
    doc.text(L + 16, y + 41, "Rupees " + M.words(c.net) + " Only", { size: 8.5, color: "#444444", maxWidth: R - L - 32 });
    y += 72;
    var lv = "Leave this month: SL " + c.leavePaid.SL + ", CL " + c.leavePaid.CL + ", PL " + c.leavePaid.PL + ", comp-off " + c.leavePaid.COMP + ", unpaid leave " + c.unpaidLeave +
      ", absent " + c.absent + (c.notMarked ? " (" + c.notMarked + " not marked)" : "") + ".";
    doc.text(L, y, lv, { size: 8.5, color: "#444444", maxWidth: R - L }); y += 13;
    if (e.category !== "Technician") { doc.text(L, y, "Overtime " + M.fmtNum(c.otHours) + " h converted to comp-off: earned " + c.compEarned + " day(s), used " + c.leavePaid.COMP + ", lapsed " + c.compLapsed + " (comp-off lapses at month end).", { size: 8.5, color: "#444444", maxWidth: R - L }); y += 13; }
    if (M.num(x.loanBalanceAfter) > 0 || c.loanDeduction) { doc.text(L, y, "Loan / advance balance after this month: Rs. " + M.fmtNum(Math.max(0, x.loanBalanceAfter)), { size: 8.5, color: "#444444" }); y += 13; }
    y += 50;
    doc.line(L, y, L + 160, y, { color: "#999999" }); doc.line(R - 160, y, R, y, { color: "#999999" });
    doc.text(L, y + 13, "Employee signature", { size: 8.5, color: "#666666" });
    doc.text(R, y + 13, "Authorised signatory", { size: 8.5, color: "#666666", align: "right" });
    doc.text(W / 2, doc.h - 30, "This is a computer-generated payslip." + (x.final ? "" : " DRAFT - not final."), { size: 7.5, color: "#888888", align: "center" });
  }
  function payslipPdf(list, month, name) {
    var doc = new M.PDFDoc();
    list.forEach(function (x, i) { if (i) doc.addPage(); drawPayslip(doc, x, month); });
    M.saveBlob(doc.blob(), M.safeName(name) + ".pdf");
  }

  /* ======================= dashboard ======================= */
  function dash(el) {
    var t = M.today(), m = curMonth() + "-01";
    return base().then(function () {
      return Promise.all([
        M.all("hr_attendance", { gte: { a_date: m }, lte: { a_date: monthEnd(m) } }),
        M.all("hr_payroll", { eq: { month: m } }).catch(function () { return null; }),
        M.rpc("hr_loan_summary").catch(function () { return null; })]);
    }).then(function (res) {
      var att = res[0], pay = res[1], loans = res[2], act = emps.filter(function (e) { return e.active; });
      var todayAtt = att.filter(function (a) { return a.a_date === t; });
      var st = function (s) { return todayAtt.filter(function (a) { return a.status === s; }).length; };
      var late = 0, ot = 0;
      act.forEach(function (e) {
        var used = 0;
        att.filter(function (a) { return a.employee_id === e.id; }).sort(function (a, b) { return a.a_date.localeCompare(b.a_date); }).forEach(function (a) {
          if (isOff(a.a_date)) return;
          var i = H.dayInfo(a, S, used); if (i.lateAllowed) used++; if (i.late) late++; ot += i.otMinutes;
        });
      });
      el.innerHTML = '<div id="d-c"></div><div class="grid"><div class="card"><h3>Team by category</h3><div id="d-cat"></div></div>' +
        '<div class="card"><h3>Today (' + M.fmtDate(t) + (isOff(t) ? ", " + (holidayName(t) || "weekly off") : "") + ')</h3><div id="d-today"></div></div>' +
        '<div class="card"><h3>This month attendance</h3><div id="d-month"></div></div>' + (pay ? '<div class="card"><h3>Payroll ' + M.monthLabel(m) + ' (net, by category)</h3><div id="d-pay"></div></div>' : "") + "</div>" +
        '<div class="card gap"><h3>Upcoming holidays</h3><div id="d-hol"></div></div>';
      var cards = [{ label: "Active employees", value: act.length, cls: "g1" }, { label: "Present today", value: st("Present") + st("Half Day"), cls: "g2" },
        { label: "On leave today", value: st("Leave"), cls: "g3" }, { label: "Late marks this month", value: late, cls: "g4" }, { label: "Overtime this month", value: hm(ot), cls: "g5" }];
      if (loans) cards.push({ label: "Loans outstanding", value: M.money(loans.reduce(function (s, l) { return s + Math.max(0, M.num(l.balance)); }, 0)), cls: "g6" });
      M.counts("d-c", cards);
      M.pie("d-cat", M.groupSum(act, function (e) { return e.category; }), { donut: true, centerLabel: "employees" });
      M.pie("d-today", [{ label: "Present", value: st("Present") }, { label: "Half day", value: st("Half Day") }, { label: "Leave", value: st("Leave") }, { label: "Absent", value: st("Absent") },
        { label: "Not marked", value: Math.max(0, act.length - todayAtt.length) }], { colors: { Present: "#22c55e", "Half day": "#eab308", Leave: "#f59e0b", Absent: "#ef4444", "Not marked": "#94a3b8" } });
      M.pie("d-month", M.groupSum(att, function (a) { return a.status === "Leave" ? "Leave - " + a.leave_type : a.status; }), { donut: true, centerLabel: "entries" });
      if (pay) M.bars("d-pay", M.groupSum(pay, function (p) { return emp(p.employee_id).category; }, function (p) { return p.net; }), { fmt: M.money });
      var up = hols.filter(function (h) { return h.h_date >= t; }).slice(0, 8);
      M.table($("d-hol"), { columns: [{ key: "h_date", label: "Date", fmt: function (h) { return esc(M.fmtDate(h.h_date) + " (" + DAYS[M.parseYmd(h.h_date).getDay()] + ")"); } }, { key: "name", label: "Holiday" }], rows: up, empty: "No upcoming holidays in the list." });
    });
  }

  /* ======================= employees ======================= */
  function employeesTab(el) {
    var can = canTab("employees");
    return M.crud(el, {
      title: "Employees", itemName: "employee", table: "hr_employees", exportName: "HR-Employees",
      load: function () { return Promise.all([loadEmps(), loadPays()]).then(function () { return emps.map(function (e) { var p = pays[e.id] || {}; return Object.assign({}, e, { base_salary: M.num(p.base_salary), ot_rate: M.num(p.ot_rate) }); }); }); },
      canAdd: can, canEdit: can, canDelete: A.canDelete(),
      fields: [
        { key: "code", label: "Employee code" }, { key: "name", label: "Full name", required: true },
        { key: "category", label: "Category", type: "select", options: CATS, required: true, help: "Technician: overtime paid per hour. Engineering / Admin: overtime becomes comp-off." },
        { key: "designation", label: "Designation" }, { key: "department", label: "Department" },
        { key: "phone", label: "Phone", type: "tel" }, { key: "email", label: "Email", type: "email" }, { key: "join_date", label: "Joining date", type: "date" },
        { key: "base_salary", label: "Standard monthly salary (₹)", type: "number", min: 0 },
        { key: "ot_rate", label: "Overtime rate per hour (₹)", type: "number", min: 0, help: "Leave 0 to use salary ÷ days ÷ office hours." },
        { key: "active", label: "Active", type: "checkbox", "default": true }, { key: "notes", label: "Notes", type: "textarea" }],
      search: function (e) { return [e.code, e.name, e.designation, e.department, e.phone, e.email].join(" "); },
      filters: [{ key: "category", label: "Category", options: CATS },
        { key: "department", label: "Department", options: function (r) { return M.uniq(r.map(function (e) { return e.department; })); } },
        { key: "active", label: "Status", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }], match: function (e, v) { return String(e.active) === v; } }],
      columns: [
        { key: "code", label: "Code" }, { key: "name", label: "Name" }, { key: "category", label: "Category" }, { key: "designation", label: "Designation" },
        { key: "department", label: "Department" }, { key: "phone", label: "Phone" },
        { key: "join_date", label: "Joined", fmt: function (e) { return esc(M.fmtDate(e.join_date)); }, text: function (e) { return e.join_date || ""; } },
        { key: "base_salary", label: "Salary", num: true, fmt: function (e) { return M.money(e.base_salary); }, text: function (e) { return e.base_salary; } },
        { key: "ot_rate", label: "OT / hr", num: true, fmt: function (e) { return e.ot_rate ? M.money(e.ot_rate) : '<span class="hint">auto</span>'; }, text: function (e) { return e.ot_rate; } },
        { key: "active", label: "Status", fmt: function (e) { return e.active ? M.pill("Active", "ok") : M.pill("Inactive"); }, text: function (e) { return e.active ? "Active" : "Inactive"; } }],
      summary: function (rows) {
        return '<p class="summary"><b>' + rows.length + "</b> employee(s) &middot; Monthly salary total <b>" + M.money(rows.filter(function (e) { return e.active; }).reduce(function (s, e) { return s + e.base_salary; }, 0)) + "</b></p>";
      },
      save: function (o, r) {
        var pay = { base_salary: o.base_salary || 0, ot_rate: o.ot_rate || 0 }; delete o.base_salary; delete o.ot_rate;
        if (r) return M.update("hr_employees", r.id, o).then(function () { return M.upsert("hr_pay", [Object.assign({ employee_id: r.id }, pay)], "employee_id"); });
        return M.sb.from("hr_employees").insert(o).select("id").single().then(function (res) {
          if (res.error) throw res.error;
          return M.upsert("hr_pay", [Object.assign({ employee_id: res.data.id }, pay)], "employee_id");
        });
      },
      toolbar: function (tb, ctx) {
        if (!can) return;
        tb.innerHTML = '<button class="btn" id="em-tpl">Template</button> <button class="btn" id="em-up">⬆ Upload Excel</button> ';
        $("em-tpl").onclick = function () {
          M.exportExcel("employee-upload-template", [{ name: "Employees", header: ["Code", "Name", "Category", "Designation", "Department", "Phone", "Email", "Join Date", "Salary", "OT Rate"],
            rows: [["E001", "Example Name", "Technician", "Wireman", "Production", "", "", "2024-04-01", 18000, 0]] }]);
        };
        $("em-up").onclick = function () { M.pickFile().then(importEmployees).then(function (m) { if (m) { M.toast(m); return ctx.reload(); } }).catch(function (e) { M.toast(M.msg(e), true); }); };
      }
    });
  }
  function importEmployees(rows) {
    var byKey = {}; emps.forEach(function (e) { byKey[e.name.toLowerCase()] = e; if (e.code) byKey["#" + e.code.toLowerCase()] = e; });
    var todo = [], bad = 0;
    rows.forEach(function (r) {
      var name = String(M.pick(r, ["Name", "Employee Name", "Full Name"]) || "").trim(); if (!name) { bad++; return; }
      var catRaw = String(M.pick(r, ["Category", "Group", "Type"]) || "");
      var cat = CATS.filter(function (c) { return c.toLowerCase() === catRaw.toLowerCase(); })[0] || (/tech/i.test(catRaw) ? "Technician" : /eng/i.test(catRaw) ? "Engineering" : /adm/i.test(catRaw) ? "Admin" : null);
      if (!cat) { bad++; return; }
      var code = String(M.pick(r, ["Code", "Employee Code", "Emp Code"]) || "");
      var o = { name: name, category: cat, code: code, designation: String(M.pick(r, ["Designation"]) || ""), department: String(M.pick(r, ["Department"]) || ""),
        phone: String(M.pick(r, ["Phone", "Mobile"]) || ""), email: String(M.pick(r, ["Email"]) || "") };
      var jd = M.excelDate(M.pick(r, ["Join Date", "Joining Date", "DOJ"])); if (jd) o.join_date = jd;
      var sal = Number(M.pick(r, ["Salary", "Base Salary", "Monthly Salary"])), otr = Number(M.pick(r, ["OT Rate", "Overtime Rate"]));
      todo.push({ o: o, ex: (code && byKey["#" + code.toLowerCase()]) || byKey[name.toLowerCase()], pay: { base_salary: isFinite(sal) ? sal : 0, ot_rate: isFinite(otr) ? otr : 0 } });
    });
    if (!todo.length) throw new Error("No valid rows. Each row needs Name and Category (Technician / Engineering / Admin).");
    if (!confirm("Import " + todo.length + " employee(s)?" + (bad ? " " + bad + " row(s) will be skipped (missing name or category)." : ""))) return null;
    return todo.reduce(function (ch, t) {
      return ch.then(function () {
        if (t.ex) return M.update("hr_employees", t.ex.id, t.o).then(function () { return M.upsert("hr_pay", [Object.assign({ employee_id: t.ex.id }, t.pay)], "employee_id"); });
        return M.sb.from("hr_employees").insert(t.o).select("id").single().then(function (res) { if (res.error) throw res.error; return M.upsert("hr_pay", [Object.assign({ employee_id: res.data.id }, t.pay)], "employee_id"); });
      });
    }, Promise.resolve()).then(function () { return "Imported " + todo.length + " employee(s)."; });
  }

  /* ======================= attendance ======================= */
  function attendanceTab(el) {
    return base().then(function () {
      el.innerHTML = '<div class="bar"><button class="btn pri" id="at-m-day">Daily entry</button><button class="btn" id="at-m-reg">Monthly register</button><span class="grow"></span>' +
        (canTab("attendance") ? '<button class="btn" id="at-tpl">Template</button><button class="btn" id="at-up">⬆ Import Excel</button>' : "") + '</div><div id="at-body"></div>';
      var mode = "day";
      $("at-m-day").onclick = function () { mode = "day"; this.className = "btn pri"; $("at-m-reg").className = "btn"; daily($("at-body"), M.today()); };
      $("at-m-reg").onclick = function () { mode = "reg"; this.className = "btn pri"; $("at-m-day").className = "btn"; register($("at-body"), curMonth()); };
      if ($("at-tpl")) {
        $("at-tpl").onclick = function () {
          M.exportExcel("attendance-import-template", [{ name: "Attendance", header: ["Code", "Name", "Date", "In", "Out", "Status", "Leave Type", "Remarks"],
            rows: emps.filter(function (e) { return e.active; }).map(function (e) { return [e.code, e.name, M.today(), "09:00", "17:45", "Present", "", ""]; }) }]);
        };
        $("at-up").onclick = function () { M.pickFile().then(importAttendance).then(function (m) { if (m) { M.toast(m); daily($("at-body"), M.today()); } }).catch(function (e) { M.toast(M.msg(e), true); }); };
      }
      return daily($("at-body"), M.today());
    });
  }
  function importAttendance(rows) {
    var out = [], bad = [];
    rows.forEach(function (r, i) {
      var code = String(M.pick(r, ["Code", "Employee Code"]) || "").toLowerCase(), name = String(M.pick(r, ["Name", "Employee"]) || "").toLowerCase();
      var e = emps.filter(function (x) { return (code && x.code.toLowerCase() === code) || (!code && x.name.toLowerCase() === name); })[0];
      var d = M.excelDate(M.pick(r, ["Date"]));
      if (!e || !d) { bad.push(i + 2); return; }
      var st = String(M.pick(r, ["Status"]) || "Present"); st = STATUSES.filter(function (s) { return s.toLowerCase() === st.toLowerCase(); })[0] || "Present";
      var lt = String(M.pick(r, ["Leave Type", "Leave"]) || "").toUpperCase(); if (lt === "CO" || lt === "COMPOFF") lt = "COMP";
      var o = { employee_id: e.id, a_date: d, status: st, in_time: M.excelTime(M.pick(r, ["In", "In Time"])) || null, out_time: M.excelTime(M.pick(r, ["Out", "Out Time"])) || null,
        leave_type: st === "Leave" ? (["SL", "CL", "PL", "COMP", "LWP"].indexOf(lt) >= 0 ? lt : "LWP") : null, remarks: String(M.pick(r, ["Remarks"]) || "") };
      if (st !== "Present") { o.in_time = st === "Half Day" ? o.in_time : null; o.out_time = st === "Half Day" ? o.out_time : null; }
      out.push(o);
    });
    if (!out.length) throw new Error("No rows could be matched. Use the template: Code (or Name), Date, In, Out, Status, Leave Type.");
    if (!confirm("Import " + out.length + " attendance row(s)?" + (bad.length ? " Skipped rows (employee or date not found): " + bad.slice(0, 15).join(", ") + (bad.length > 15 ? "…" : "") : ""))) return null;
    var chunks = []; for (var i = 0; i < out.length; i += 500) chunks.push(out.slice(i, i + 500));
    return chunks.reduce(function (ch, c) { return ch.then(function () { return M.upsert("hr_attendance", c, "employee_id,a_date"); }); }, Promise.resolve())
      .then(function () { return "Imported " + out.length + " attendance row(s)."; });
  }

  function daily(el, date) {
    var can = canTab("attendance");
    var mStart = date.slice(0, 8) + "01";
    return M.all("hr_attendance", { gte: { a_date: mStart }, lte: { a_date: date } }).then(function (att) {
      var act = emps.filter(function (e) { return e.active; });
      var today = {}; att.filter(function (a) { return a.a_date === date; }).forEach(function (a) { today[a.employee_id] = a; });
      // late marks already used this month (before this date) per employee
      var usedBefore = {};
      act.forEach(function (e) {
        var u = 0;
        att.filter(function (a) { return a.employee_id === e.id && a.a_date < date; }).sort(function (a, b) { return a.a_date.localeCompare(b.a_date); })
          .forEach(function (a) { if (!isOff(a.a_date) && H.dayInfo(a, S, u).lateAllowed) u++; });
        usedBefore[e.id] = u;
      });
      var off = isOff(date), dname = DAYS[M.parseYmd(date).getDay()];
      var h = '<div class="card"><div class="bar"><label class="hint">Date <input type="date" id="dy-date" value="' + date + '"></label><b>' + dname + "</b>" +
        (off ? M.pill(holidayName(date) || "Weekly off", "warn") + '<span class="hint">Work on this day is counted as Sunday / holiday work.</span>' : "") +
        '<span class="grow"></span>' + (can ? '<button class="btn" id="dy-fill">Fill office time for unmarked</button><button class="btn pri" id="dy-save">Save attendance</button>' : "") + "</div>" +
        '<p class="hint">Office ' + t5(S.office_start) + " to " + t5(S.office_end) + ". Late after " + t5(S.grace_time) + "; up to " + t5(S.late_limit) + " allowed " + S.late_allowed +
        " times a month, after that (or after " + t5(S.late_limit) + ") it is a half day. Overtime counts after " + t5(S.office_end) + " (minimum " + S.ot_min_minutes + " min).</p>" +
        '<div class="wrap"><table class="t"><thead><tr><th>Employee</th><th>Category</th><th>Status</th><th>In</th><th>Out</th><th>Leave type</th><th>Remarks</th><th>Result</th></tr></thead><tbody>';
      act.forEach(function (e) {
        var a = today[e.id] || {};
        var dis = can ? "" : " disabled";
        h += '<tr data-e="' + e.id + '"><td>' + esc(empLabel(e)) + "</td><td>" + esc(e.category) + "</td>" +
          '<td><select class="dy-st"' + dis + '><option value="">— not marked —</option>' + STATUSES.map(function (s) { return "<option" + (a.status === s ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select></td>" +
          '<td><input type="time" class="dy-in" value="' + t5(a.in_time) + '"' + dis + '></td><td><input type="time" class="dy-out" value="' + t5(a.out_time) + '"' + dis + "></td>" +
          '<td><select class="dy-lt"' + dis + '><option value=""></option>' + LTYPES.map(function (l) { return '<option value="' + l.value + '"' + (a.leave_type === l.value ? " selected" : "") + ">" + l.label + "</option>"; }).join("") + "</select></td>" +
          '<td><input class="dy-rm" value="' + esc(a.remarks || "") + '"' + dis + ' style="min-width:140px"></td><td class="dy-res"></td></tr>';
      });
      h += "</tbody></table></div>" + (act.length ? "" : '<div class="empty">Add employees first.</div>') + '<div class="err" id="dy-err"></div></div>';
      el.innerHTML = h;
      function hint(tr) {
        var st = tr.querySelector(".dy-st").value, res = tr.querySelector(".dy-res");
        tr.querySelector(".dy-lt").disabled = !can || st !== "Leave";
        if (!st) { res.innerHTML = off ? "" : M.pill("Not marked", "bad"); return; }
        if (off) { res.innerHTML = st === "Present" ? M.pill("Sunday / holiday work", "info") : ""; return; }
        if (st !== "Present") { res.innerHTML = st === "Leave" ? M.pill(tr.querySelector(".dy-lt").value || "choose type", "warn") : st === "Absent" ? M.pill("Absent", "bad") : M.pill("Half day", "warn"); return; }
        var i = H.dayInfo({ status: "Present", in_time: tr.querySelector(".dy-in").value, out_time: tr.querySelector(".dy-out").value }, S, usedBefore[tr.dataset.e]);
        var parts = [];
        if (i.lateAllowed) parts.push(M.pill("Late - allowed (" + (usedBefore[tr.dataset.e] + 1) + " of " + S.late_allowed + ")", "warn"));
        else if (i.halfDay) parts.push(M.pill("Late - half day", "bad"));
        else parts.push(M.pill("On time", "ok"));
        if (i.otMinutes) parts.push(M.pill("OT " + hm(i.otMinutes), "info"));
        res.innerHTML = parts.join(" ");
      }
      el.querySelectorAll("tbody tr").forEach(function (tr) {
        hint(tr);
        tr.oninput = tr.onchange = function () { hint(tr); };
      });
      $("dy-date").onchange = function () { if (this.value) daily(el, this.value); };
      if (!can) return;
      $("dy-fill").onclick = function () {
        el.querySelectorAll("tbody tr").forEach(function (tr) {
          if (tr.querySelector(".dy-st").value) return;
          tr.querySelector(".dy-st").value = "Present"; tr.querySelector(".dy-in").value = t5(S.office_start); tr.querySelector(".dy-out").value = t5(S.office_end); hint(tr);
        });
      };
      $("dy-save").onclick = function () {
        var b = this, rows = [], err = "";
        el.querySelectorAll("tbody tr").forEach(function (tr) {
          var st = tr.querySelector(".dy-st").value; if (!st) return;
          var e = emp(tr.dataset.e), lt = tr.querySelector(".dy-lt").value, tin = tr.querySelector(".dy-in").value, tout = tr.querySelector(".dy-out").value;
          if (st === "Leave" && !lt) err = err || e.name + ": choose the leave type.";
          if (tin && tout && tout <= tin) err = err || e.name + ": out time must be after in time.";
          rows.push({ employee_id: e.id, a_date: date, status: st, in_time: st === "Present" || st === "Half Day" ? (tin || null) : null,
            out_time: st === "Present" || st === "Half Day" ? (tout || null) : null, leave_type: st === "Leave" ? lt : null, remarks: tr.querySelector(".dy-rm").value.trim() });
        });
        if (err) { $("dy-err").textContent = err; return; }
        if (!rows.length) { $("dy-err").textContent = "Nothing marked yet."; return; }
        b.disabled = true; $("dy-err").textContent = "";
        M.upsert("hr_attendance", rows, "employee_id,a_date").then(function () { M.toast("Attendance saved for " + rows.length + " employee(s)."); return daily(el, date); })
          .catch(function (e) { $("dy-err").textContent = M.msg(e); b.disabled = false; });
      };
    });
  }

  function registerData(month) {
    month = ym(month) + "-01";
    var nd = H.daysInMonth(ym(month));
    return M.all("hr_attendance", { gte: { a_date: month }, lte: { a_date: monthEnd(month) } }).then(function (att) {
      var list = emps.filter(function (e) { return e.active || att.some(function (a) { return a.employee_id === e.id; }); });
      var header = ["Employee", "Category"];
      for (var d = 1; d <= nd; d++) header.push(String(d));
      header = header.concat(["Present", "Absent", "Leave", "Late", "Half day", "OT hrs"]);
      var rows = list.map(function (e) {
        var mine = {}; att.filter(function (a) { return a.employee_id === e.id; }).forEach(function (a) { mine[a.a_date] = a; });
        var used = 0, row = [empLabel(e), e.category], P = 0, Ab = 0, Lv = 0, Lt = 0, Hd = 0, Ot = 0;
        for (var d = 1; d <= nd; d++) {
          var ds = ym(month) + "-" + M.pad(d), a = mine[ds], off = isOff(ds), code;
          if (off) code = a && a.status === "Present" ? "W*" : (holidayName(ds) ? "HO" : "WO");
          else if (!a) { code = "-"; Ab++; }
          else if (a.status === "Absent") { code = "A"; Ab++; }
          else if (a.status === "Leave") { code = a.leave_type === "COMP" ? "CO" : a.leave_type; Lv++; }
          else if (a.status === "Half Day") { code = "HD"; Hd++; P += 0.5; }
          else {
            var i = H.dayInfo(a, S, used); P++;
            if (i.lateAllowed) { used++; Lt++; code = "PL*"; } else if (i.halfDay) { Lt++; Hd++; code = "H"; } else code = "P";
            if (code === "PL*") code = "P'";
            Ot += i.otMinutes;
          }
          row.push(code);
        }
        return row.concat([P, Ab, Lv, Lt, Hd, M.r2(Ot / 60)]);
      });
      return { title: "Attendance register - " + M.monthLabel(month), subtitle: "P present, P' late (allowed), H half day (late), HD half day, A absent, - not marked, SL/CL/PL/CO/LWP leave, WO weekly off, HO holiday, W* worked on off day",
        header: header, rows: rows, landscape: true };
    });
  }
  function register(el, month) {
    return registerData(month).then(function (rep) {
      el.innerHTML = '<div class="card"><div class="bar"><label class="hint">Month <input type="month" id="rg-m" value="' + ym(month) + '"></label><span class="grow"></span>' +
        M.exportBar(function () { return rep; }, function () { return "Attendance-" + ym(month); }) + '</div><p class="hint">' + esc(rep.subtitle) + '</p><div id="rg-t"></div></div>';
      var color = { A: "minus", "-": "minus", H: "minus", "P'": "", HD: "minus" };
      M.table($("rg-t"), {
        columns: rep.header.map(function (h, i) { return { key: "c" + i, label: h, num: i >= rep.header.length - 6, fmt: function (r) { var v = r[i]; return color[v] ? '<span class="' + color[v] + '">' + esc(v) + "</span>" : esc(v); }, sort: function (r) { return r[i]; } }; }),
        rows: rep.rows, empty: "No employees."
      });
      $("rg-m").onchange = function () { if (this.value) register(el, this.value + "-01"); };
    });
  }

  /* ======================= leaves ======================= */
  function leaveData(year, month) {
    return Promise.all([M.all("hr_attendance", { gte: { a_date: year + "-01-01" }, lte: { a_date: year + "-12-31" } })]).then(function (res) {
      var att = res[0], m0 = ym(month) + "-01";
      var rows = emps.filter(function (e) { return e.active; }).map(function (e) {
        var mine = att.filter(function (a) { return a.employee_id === e.id; });
        var used = { SL: 0, CL: 0, PL: 0, COMP: 0, LWP: 0 };
        mine.forEach(function (a) { if (a.status === "Leave") used[a.leave_type] = (used[a.leave_type] || 0) + 1; });
        var before = { SL: 0, CL: 0, PL: 0 };
        mine.forEach(function (a) { if (a.a_date < m0 && a.status === "Leave" && before[a.leave_type] != null) before[a.leave_type]++; });
        var c = m0.slice(0, 4) === String(year) ? H.calc({ month: m0, settings: S, emp: e, pay: { base_salary: 0 }, att: mine.filter(function (a) { return a.a_date >= m0 && a.a_date <= monthEnd(m0); }),
          holidays: hols.map(function (h) { return h.h_date; }), usedBefore: before, extras: [] }) : null;
        var q = { SL: +S.sl_quota, CL: +S.cl_quota, PL: +S.pl_quota };
        return { e: e, used: used, q: q, bal: { SL: Math.max(0, q.SL - used.SL), CL: Math.max(0, q.CL - used.CL), PL: Math.max(0, q.PL - used.PL) }, c: c };
      });
      return { rows: rows, att: att };
    });
  }
  function leavesTab(el, year, month) {
    year = year || +M.today().slice(0, 4); month = month || curMonth() + "-01";
    var can = canTab("leaves") || canTab("attendance");
    return base().then(function () { return leaveData(year, month); }).then(function (d) {
      el.innerHTML = '<div class="bar"><label class="hint">Year <input type="number" id="lv-y" value="' + year + '" style="width:90px"></label><label class="hint">Comp-off month <input type="month" id="lv-m" value="' + ym(month) + '"></label><span class="grow"></span><span id="lv-x"></span>' +
        (can ? '<button class="btn pri" id="lv-apply">+ Apply leave</button>' : "") + '</div><p class="hint">Yearly quota: SL ' + S.sl_quota + ", CL " + S.cl_quota + ", PL " + S.pl_quota +
        " (total " + (+S.sl_quota + +S.cl_quota + +S.pl_quota) + "). Leave beyond the quota is unpaid. Comp-off is earned by Engineering / Admin from overtime (" + S.comp_hours_per_day + " h = 1 day, in half days) and Sunday / holiday work, and lapses at month end." +
        '</p><div class="grid"><div class="card"><h3>Leave taken in ' + year + '</h3><div id="lv-pie"></div></div></div><div class="gap" id="lv-t"></div>';
      var header = ["Employee", "Category", "SL used", "SL left", "CL used", "CL left", "PL used", "PL left", "Total left", "LWP (year)", "Comp earned", "Comp used", "Comp lapsed"];
      var rows = d.rows.map(function (x) {
        var staff = x.e.category !== "Technician";
        return [empLabel(x.e), x.e.category, x.used.SL, x.bal.SL, x.used.CL, x.bal.CL, x.used.PL, x.bal.PL, x.bal.SL + x.bal.CL + x.bal.PL, x.used.LWP,
          staff && x.c ? x.c.compEarned : "", staff && x.c ? x.c.leavePaid.COMP : "", staff && x.c ? x.c.compLapsed : ""];
      });
      var rep = { title: "Leave balance " + year, subtitle: "Comp-off for " + M.monthLabel(month), header: header, rows: rows, landscape: true };
      $("lv-x").innerHTML = M.exportBar(function () { return rep; }, function () { return "Leave-balance-" + year; });
      M.table($("lv-t"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: i > 1, sort: function (r) { return r[i]; }, fmt: function (r) { return esc(r[i]); } }; }), rows: rows, empty: "No active employees." });
      M.pie("lv-pie", M.groupSum(d.att.filter(function (a) { return a.status === "Leave"; }), function (a) { return a.leave_type; }), { donut: true, centerLabel: "leave days" });
      $("lv-y").onchange = function () { leavesTab(el, +this.value, month); };
      $("lv-m").onchange = function () { if (this.value) leavesTab(el, year, this.value + "-01"); };
      if ($("lv-apply")) $("lv-apply").onclick = function () {
        var f = [{ key: "employee_id", label: "Employee", type: "select", options: empOptions(), required: true, blank: "Select…" },
          { key: "leave_type", label: "Leave type", type: "select", options: LTYPES, required: true },
          { key: "from", label: "From", type: "date", "default": M.today(), required: true }, { key: "to", label: "To", type: "date", "default": M.today(), required: true },
          { key: "remarks", label: "Reason / remarks", full: true }];
        M.modalForm("<h2>Apply leave</h2><p class=\"hint\">Weekly offs and holidays inside the range are skipped. Existing entries on those days are replaced.</p>" + M.formHtml(f, {}, "al-"), "Save leave", function () {
          var o = M.readForm(f, "al-");
          if (o.to < o.from) throw new Error("'To' must be on or after 'From'.");
          var rows = [], d = M.parseYmd(o.from), end = M.parseYmd(o.to);
          while (d <= end) { var ds = M.ymd(d); if (!isOff(ds)) rows.push({ employee_id: o.employee_id, a_date: ds, status: "Leave", leave_type: o.leave_type, in_time: null, out_time: null, remarks: o.remarks }); d.setDate(d.getDate() + 1); }
          if (!rows.length) throw new Error("All selected days are weekly offs or holidays.");
          if (rows.length > 60) throw new Error("Please apply at most 60 days at a time.");
          return M.upsert("hr_attendance", rows, "employee_id,a_date").then(function () { M.toast(rows.length + " leave day(s) saved."); leavesTab(el, year, month); });
        });
      };
    });
  }

  /* ======================= holidays ======================= */
  function holidaysTab(el) {
    var can = canTab("holidays");
    return M.crud(el, {
      title: "Holidays", itemName: "holiday", table: "hr_holidays", exportName: "HR-Holidays", load: function () { return loadHols(); }, asc: true,
      canAdd: can, canEdit: can, canDelete: A.canDelete(),
      fields: [{ key: "h_date", label: "Date", type: "date", required: true }, { key: "name", label: "Holiday name", required: true }],
      search: function (h) { return h.name; },
      filters: [{ key: "h_date", label: "Year", options: function (r) { return M.uniq(r.map(function (h) { return h.h_date.slice(0, 4); })); }, match: function (h, v) { return h.h_date.slice(0, 4) === v; } }],
      columns: [{ key: "h_date", label: "Date", fmt: function (h) { return esc(M.fmtDate(h.h_date)); }, text: function (h) { return h.h_date; } },
        { key: "day", label: "Day", fmt: function (h) { return DAYS[M.parseYmd(h.h_date).getDay()]; }, text: function (h) { return DAYS[M.parseYmd(h.h_date).getDay()]; }, sort: function (h) { return h.h_date; } },
        { key: "name", label: "Holiday" }],
      toolbar: function (tb, ctx) {
        if (!can) return;
        tb.innerHTML = '<button class="btn" id="hl-tpl">Template</button> <button class="btn" id="hl-up">⬆ Upload Excel</button> ';
        $("hl-tpl").onclick = function () { M.exportExcel("holiday-upload-template", [{ name: "Holidays", header: ["Date", "Holiday"], rows: [[M.today().slice(0, 4) + "-01-26", "Republic Day"], [M.today().slice(0, 4) + "-08-15", "Independence Day"]] }]); };
        $("hl-up").onclick = function () {
          M.pickFile().then(function (rows) {
            var list = rows.map(function (r) { return { h_date: M.excelDate(M.pick(r, ["Date"])), name: String(M.pick(r, ["Holiday", "Name", "Occasion"]) || "").trim() }; }).filter(function (h) { return h.h_date && h.name; });
            if (!list.length) throw new Error("No rows found. Use columns Date and Holiday.");
            if (!confirm("Save " + list.length + " holiday(s)? Same dates are updated.")) return null;
            return M.upsert("hr_holidays", list, "h_date").then(function () { return list.length + " holiday(s) saved."; });
          }).then(function (m) { if (m) { M.toast(m); return ctx.reload(); } }).catch(function (e) { M.toast(M.msg(e), true); });
        };
      }
    });
  }

  /* ======================= add-ons & deductions ======================= */
  function extrasTab(el) {
    var can = canTab("extras");
    return loadEmps().then(function () {
      return M.crud(el, {
        title: "Add-ons & Deductions", itemName: "entry", table: "hr_extras", exportName: "HR-Addons-Deductions",
        load: function () { return M.all("hr_extras", { order: "month", asc: false }).then(function (r) { return r.map(function (x) { return Object.assign(x, { month_ym: ym(x.month), emp_name: empLabel(emp(x.employee_id)) }); }); }); },
        canAdd: can, canEdit: can, canDelete: A.canDelete(),
        fields: [{ key: "employee_id", label: "Employee", type: "select", options: empOptions(true), blank: "Select…", required: true },
          { key: "month_ym", label: "Salary month", type: "month", "default": curMonth(), required: true },
          { key: "kind", label: "Type", type: "select", options: ["Addition", "Deduction"], required: true },
          { key: "category", label: "Reason", type: "datalist", list: EXTRA_CATS, required: true },
          { key: "amount", label: "Amount (₹)", type: "number", min: 0, required: true }, { key: "note", label: "Note", full: true }],
        prepare: function (o) { if (!(o.amount > 0)) throw new Error("Amount must be more than 0."); o.month = o.month_ym + "-01"; delete o.month_ym; return o; },
        search: function (x) { return [x.emp_name, x.category, x.note].join(" "); },
        filters: [{ key: "month_ym", label: "Month", options: function (r) { return M.uniq(r.map(function (x) { return x.month_ym; })).reverse(); } },
          { key: "emp_name", label: "Employee", options: function (r) { return M.uniq(r.map(function (x) { return x.emp_name; })); } },
          { key: "kind", label: "Type", options: ["Addition", "Deduction"] }, { key: "category", label: "Reason", options: function (r) { return M.uniq(r.map(function (x) { return x.category; })); } }],
        columns: [{ key: "month_ym", label: "Month", fmt: function (x) { return esc(M.monthLabel(x.month)); } }, { key: "emp_name", label: "Employee" },
          { key: "kind", label: "Type", fmt: function (x) { return x.kind === "Addition" ? '<span class="plus">+ Addition</span>' : '<span class="minus">− Deduction</span>'; }, text: function (x) { return x.kind; } },
          { key: "category", label: "Reason" },
          { key: "amount", label: "Amount", num: true, fmt: function (x) { return M.money(x.amount); }, text: function (x) { return M.num(x.amount); } }, { key: "note", label: "Note", cls: "wrapcell" }],
        summary: function (rows) {
          var s = function (k) { return rows.filter(function (x) { return x.kind === k; }).reduce(function (t, x) { return t + M.num(x.amount); }, 0); };
          return '<p class="summary"><b>' + rows.length + '</b> entries &middot; Additions <b class="plus">' + M.money(s("Addition")) + '</b> &middot; Deductions <b class="minus">' + M.money(s("Deduction")) +
            '</b></p><p class="hint" style="margin-top:-6px">These are added to / taken from the salary of that month in Payroll. Unpaid leave, late half-days and loan EMI are calculated automatically; use this only for anything extra.</p>';
        }
      });
    });
  }

  /* ======================= loans ======================= */
  function loansTab(el) {
    var can = canTab("loans");
    var sum = {};
    return loadEmps().then(function () {
      return M.crud(el, {
        title: "Loans / Advance", itemName: "loan", table: "hr_loans", exportName: "HR-Loans", wideView: true,
        load: function () {
          return Promise.all([M.all("hr_loans", { order: "loan_date", asc: false }), M.rpc("hr_loan_summary")]).then(function (res) {
            sum = {}; res[1].forEach(function (s) { sum[s.loan_id] = s; });
            return res[0].map(function (l) {
              var s = sum[l.id] || { paid_manual: 0, paid_payroll: 0, balance: l.amount };
              return Object.assign(l, { emp_name: empLabel(emp(l.employee_id)), start_ym: ym(l.start_month), paid: M.r2(M.num(s.paid_manual) + M.num(s.paid_payroll)), balance: M.r2(Math.max(0, M.num(s.balance))), st: M.num(s.balance) > 0.005 ? "Active" : "Closed" });
            });
          });
        },
        canAdd: can, canEdit: can, canDelete: A.canDelete(),
        fields: [{ key: "employee_id", label: "Employee", type: "select", options: empOptions(true), blank: "Select…", required: true },
          { key: "loan_date", label: "Date given", type: "date", "default": M.today(), required: true },
          { key: "amount", label: "Loan / advance amount (₹)", type: "number", min: 0, required: true },
          { key: "emi", label: "Deduct per month (₹)", type: "number", min: 0, required: true, help: "Change any time. It is deducted every month until the balance is zero." },
          { key: "start_ym", label: "Start deducting from", type: "month", "default": curMonth(), required: true },
          { key: "note", label: "Note", full: true }],
        prepare: function (o) {
          if (!(o.amount > 0)) throw new Error("Amount must be more than 0.");
          if (o.emi > o.amount) throw new Error("Monthly deduction cannot be more than the loan amount.");
          o.start_month = o.start_ym + "-01"; delete o.start_ym; return o;
        },
        search: function (l) { return [l.emp_name, l.note].join(" "); },
        filters: [{ key: "st", label: "Status", options: ["Active", "Closed"] }, { key: "emp_name", label: "Employee", options: function (r) { return M.uniq(r.map(function (l) { return l.emp_name; })); } }],
        columns: [{ key: "emp_name", label: "Employee" }, { key: "loan_date", label: "Date", fmt: function (l) { return esc(M.fmtDate(l.loan_date)); }, text: function (l) { return l.loan_date; } },
          { key: "amount", label: "Amount", num: true, fmt: function (l) { return M.money(l.amount); }, text: function (l) { return M.num(l.amount); } },
          { key: "emi", label: "Per month", num: true, fmt: function (l) { return M.money(l.emi); }, text: function (l) { return M.num(l.emi); } },
          { key: "start_ym", label: "From", fmt: function (l) { return esc(M.monthLabel(l.start_month)); } },
          { key: "paid", label: "Recovered", num: true, fmt: function (l) { return M.money(l.paid); }, text: function (l) { return l.paid; } },
          { key: "balance", label: "Balance", num: true, fmt: function (l) { return "<b>" + M.money(l.balance) + "</b>"; }, text: function (l) { return l.balance; } },
          { key: "st", label: "Status", fmt: function (l) { return M.pill(l.st, l.st === "Active" ? "warn" : "ok"); } }, { key: "note", label: "Note" }],
        summary: function (rows) {
          return '<p class="summary"><b>' + rows.length + "</b> loan(s) &middot; Given <b>" + M.money(rows.reduce(function (s, l) { return s + M.num(l.amount); }, 0)) +
            "</b> &middot; Outstanding <b>" + M.money(rows.reduce(function (s, l) { return s + l.balance; }, 0)) + "</b></p>";
        },
        viewTitle: function (l) { return "Loan - " + l.emp_name; },
        view: function (l) {
          return '<dl class="view">' + [["Employee", l.emp_name], ["Date given", M.fmtDate(l.loan_date)], ["Amount", M.money(l.amount)], ["Deduct per month", M.money(l.emi)],
            ["Start month", M.monthLabel(l.start_month)], ["Recovered", M.money(l.paid)], ["Balance", M.money(l.balance)], ["Note", l.note]].map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") +
            '</dl><h3 style="margin:16px 0 6px">Recovery history</h3><div id="ln-h"><div class="hint">Loading…</div></div>';
        },
        afterView: function (l) {
          M.rpc("hr_loan_history", { p_loan: l.id }).then(function (r) {
            if ($("ln-h")) M.table($("ln-h"), { columns: [{ key: "month", label: "Month", fmt: function (x) { return esc(M.monthLabel(x.month)); } }, { key: "source", label: "From" },
              { key: "amount", label: "Amount", num: true, fmt: function (x) { return M.money(x.amount); } }, { key: "note", label: "Note" }], rows: r, empty: "Nothing recovered yet." });
          });
        },
        extraActions: function (l) { return can && l.balance > 0 ? M.actBtn("pay", "Cash repayment") : ""; },
        on: {
          pay: function (l) {
            var f = [{ key: "month_ym", label: "Month", type: "month", "default": curMonth(), required: true }, { key: "amount", label: "Amount (₹), balance " + M.money(l.balance), type: "number", min: 0, required: true }, { key: "note", label: "Note" }];
            M.modalForm("<h2>Cash repayment</h2><div class=\"sub\">" + esc(l.emp_name) + "</div>" + M.formHtml(f, {}, "lp-"), "Save", function () {
              var o = M.readForm(f, "lp-");
              if (!(o.amount > 0) || o.amount > l.balance + 0.005) throw new Error("Enter an amount between 1 and the balance.");
              return M.insert("hr_loan_payments", { loan_id: l.id, month: o.month_ym + "-01", amount: o.amount, note: o.note }).then(function () { M.toast("Repayment saved."); loanCtx.reload(); });
            });
          }
        }
      }).then(function (c) { loanCtx = c; });
    });
  }
  var loanCtx = { reload: function () {} };

  /* ======================= payroll ======================= */
  var PAY_COLS = [
    { key: "emp", label: "Employee", fmt: function (x) { return esc(empLabel(x.emp)) + (x.noPay ? ' <span class="pill bad">no salary set</span>' : ""); }, text: function (x) { return empLabel(x.emp); }, sort: function (x) { return x.emp.name; } },
    { key: "cat", label: "Category", fmt: function (x) { return esc(x.emp.category); }, text: function (x) { return x.emp.category; }, sort: function (x) { return x.emp.category; } },
    { key: "base", label: "Base", num: true, fmt: function (x) { return M.money(x.calc.base); }, text: function (x) { return x.calc.base; }, sort: function (x) { return x.calc.base; } },
    { key: "paid", label: "Paid days", num: true, fmt: function (x) { return M.fmtNum(x.calc.paidDays) + (x.calc.notMarked ? ' <span class="pill bad" title="working days with no attendance">' + x.calc.notMarked + " not marked</span>" : ""); }, text: function (x) { return x.calc.paidDays; }, sort: function (x) { return x.calc.paidDays; } },
    { key: "late", label: "Late / half", num: true, fmt: function (x) { return x.calc.lateAllowed + " / " + x.calc.halfLate; }, text: function (x) { return x.calc.lateAllowed + " / " + x.calc.halfLate; }, sort: function (x) { return x.calc.halfLate; } },
    { key: "unpaid", label: "Unpaid ded.", num: true, fmt: function (x) { return M.money(x.calc.leaveDeduction); }, text: function (x) { return x.calc.leaveDeduction; }, sort: function (x) { return x.calc.leaveDeduction; } },
    { key: "ot", label: "OT", num: true, fmt: function (x) { return x.emp.category === "Technician" ? M.money(x.calc.otAmount) + ' <span class="hint">' + M.fmtNum(x.calc.otHours) + "h</span>" : '<span class="hint">' + M.fmtNum(x.calc.otHours) + "h → comp " + x.calc.compEarned + "</span>"; }, text: function (x) { return x.calc.otAmount; }, sort: function (x) { return x.calc.otAmount; } },
    { key: "wo", label: "Sunday work", num: true, fmt: function (x) { return M.money(x.calc.weekoffAmount); }, text: function (x) { return x.calc.weekoffAmount; }, sort: function (x) { return x.calc.weekoffAmount; } },
    { key: "add", label: "Add-ons", num: true, fmt: function (x) { return M.money(x.calc.additions); }, text: function (x) { return x.calc.additions; }, sort: function (x) { return x.calc.additions; } },
    { key: "ded", label: "Other ded.", num: true, fmt: function (x) { return M.money(x.calc.deductions); }, text: function (x) { return x.calc.deductions; }, sort: function (x) { return x.calc.deductions; } },
    { key: "loan", label: "Loan", num: true, fmt: function (x) { return M.money(x.calc.loanDeduction); }, text: function (x) { return x.calc.loanDeduction; }, sort: function (x) { return x.calc.loanDeduction; } },
    { key: "gross", label: "Gross", num: true, fmt: function (x) { return M.money(x.calc.gross); }, text: function (x) { return x.calc.gross; }, sort: function (x) { return x.calc.gross; } },
    { key: "net", label: "Net pay", num: true, fmt: function (x) { return "<b>" + M.money(x.calc.net) + "</b>"; }, text: function (x) { return x.calc.net; }, sort: function (x) { return x.calc.net; } },
    { key: "st", label: "Status", fmt: function (x) { return x.final ? M.pill("Final", "ok") : x.row ? M.pill("Draft", "warn") : M.pill("Not saved"); }, text: function (x) { return x.final ? "Final" : x.row ? "Draft" : "Not saved"; }, sort: function (x) { return x.final ? 2 : x.row ? 1 : 0; } }];
  function payrollRep(list, month) {
    var rows = list.map(function (x) { return PAY_COLS.map(function (c) { return c.text(x); }); });
    var tot = ["Total", ""].concat(PAY_COLS.slice(2).map(function (c, i) { return c.key === "st" || c.key === "late" || c.key === "paid" ? "" : M.r2(list.reduce(function (s, x) { return s + M.num(c.text(x)); }, 0)); }));
    return { title: "Payroll sheet - " + M.monthLabel(month), subtitle: list.length + " employee(s)", header: PAY_COLS.map(function (c) { return c.label; }), rows: rows.concat(list.length ? [tot] : []), boldLast: true, landscape: true };
  }
  function payrollTab(el, month) {
    month = (month || curMonth()) .slice(0, 7) + "-01";
    var can = canTab("payroll"), admin = A.me.role === "admin";
    el.innerHTML = '<div class="nodata">Calculating…</div>';
    return computeMonth(month).then(function (list) {
      var drafts = list.filter(function (x) { return !x.final; });
      var tot = function (k) { return list.reduce(function (s, x) { return s + M.num(x.calc[k]); }, 0); };
      var unmarked = list.filter(function (x) { return x.calc.notMarked; }).length, nopay = list.filter(function (x) { return x.noPay; }).length;
      el.innerHTML = '<div class="bar"><label class="hint">Salary month <input type="month" id="py-m" value="' + ym(month) + '"></label><span class="grow"></span><span id="py-x"></span>' +
        '<button class="btn" id="py-slips">⬇ All payslips (PDF)</button>' +
        (can ? '<button class="btn" id="py-save">Save as draft</button><button class="btn pri" id="py-final">Finalize all</button>' : "") + "</div>" +
        '<div id="py-c"></div>' +
        (unmarked ? '<p class="err">' + unmarked + " employee(s) have working days with no attendance marked; those days are counted as absent. Fill attendance first.</p>" : "") +
        (nopay ? '<p class="err">' + nopay + " employee(s) have no salary set (Employees tab).</p>" : "") +
        '<p class="hint">Rows marked Final are locked and their loan recovery is recorded. Draft and not-saved rows are recalculated live from attendance, add-ons / deductions and loans.</p><div id="py-t"></div>';
      M.counts("py-c", [{ label: "Employees", value: list.length, cls: "g1" }, { label: "Gross", value: M.money(tot("gross")), cls: "g5" },
        { label: "Deductions (other)", value: M.money(tot("deductions")), cls: "g3" }, { label: "Loan recovery", value: M.money(tot("loanDeduction")), cls: "g6" },
        { label: "Net payable", value: M.money(list.reduce(function (s, x) { return s + x.calc.net; }, 0)), cls: "g2" },
        { label: "Final / total", value: list.filter(function (x) { return x.final; }).length + " / " + list.length, cls: "g4" }]);
      $("py-x").innerHTML = M.exportBar(function () { return payrollRep(list, month); }, function () { return "Payroll-" + ym(month); });
      $("py-m").onchange = function () { if (this.value) payrollTab(el, this.value + "-01"); };
      $("py-slips").onclick = function () { if (!list.length) return M.toast("No employees.", true); payslipPdf(list, month, "Payslips-" + ym(month)); };
      var again = function () { return payrollTab(el, month); };
      M.table($("py-t"), {
        columns: PAY_COLS, rows: list, empty: "No active employees.", foot: function (rows) {
          return ["Total", ""].concat(PAY_COLS.slice(2).map(function (c) { return c.key === "st" || c.key === "late" || c.key === "paid" ? "" : (c.key === "ot" ? M.money(rows.reduce(function (s, x) { return s + x.calc.otAmount; }, 0)) : M.money(rows.reduce(function (s, x) { return s + M.num(c.text(x)); }, 0))); }));
        },
        actions: function (x) {
          return M.actBtn("slip", "Payslip") + (can && !x.final ? M.actBtn("loan", "Loan ₹") + M.actBtn("fin", "Finalize", "go") : "") + (x.final && can && admin ? M.actBtn("reopen", "Reopen", "bad") : "");
        },
        on: {
          slip: function (x) { payslipPdf([x], month, "Payslip-" + (x.emp.code || x.emp.name) + "-" + ym(month)); },
          loan: function (x) {
            if (!x.outstanding) return M.toast("No outstanding loan for " + x.emp.name + ".");
            var f = [{ key: "amt", label: "Loan deduction this month (₹), outstanding " + M.money(x.outstanding), type: "number", min: 0, "default": x.calc.loanDeduction, required: true }];
            M.modalForm("<h2>Loan recovery</h2><div class=\"sub\">" + esc(x.emp.name) + " &middot; " + M.monthLabel(month) + "</div>" + M.formHtml(f, {}, "pl-"), "Save draft", function () {
              var a = M.readForm(f, "pl-").amt;
              if (a > x.outstanding + 0.005) throw new Error("Cannot be more than the outstanding balance.");
              return M.upsert("hr_payroll", [toRow(recalcWithLoan(x, month, a), month)], "month,employee_id").then(function () { M.toast("Saved as draft."); again(); });
            });
          },
          fin: function (x) {
            if (!confirm("Finalize " + x.emp.name + "'s salary for " + M.monthLabel(month) + "? Net " + M.money(x.calc.net) + ". Loan recovery will be recorded.")) return;
            M.upsert("hr_payroll", [toRow(x, month)], "month,employee_id")
              .then(function () { return M.one("hr_payroll", { eq: { month: month, employee_id: x.emp.id } }); })
              .then(function (r) { return M.update("hr_payroll", r.id, { status: "Final" }); })
              .then(function () { M.toast("Finalized."); again(); }).catch(function (e) { M.toast(M.msg(e), true); });
          },
          reopen: function (x) {
            if (!confirm("Reopen " + x.emp.name + "'s final payslip? Its loan recovery will be undone until finalized again.")) return;
            M.update("hr_payroll", x.row.id, { status: "Draft" }).then(function () { M.toast("Reopened as draft."); again(); }).catch(function (e) { M.toast(M.msg(e), true); });
          }
        }
      });
      if (!can) return;
      function saveDrafts() { return drafts.length ? M.upsert("hr_payroll", drafts.map(function (x) { return toRow(x, month); }), "month,employee_id") : Promise.resolve(); }
      $("py-save").onclick = function () { saveDrafts().then(function () { M.toast(drafts.length + " draft(s) saved."); again(); }).catch(function (e) { M.toast(M.msg(e), true); }); };
      $("py-final").onclick = function () {
        if (!drafts.length) return M.toast("Everything is already final.");
        if (!confirm("Finalize " + drafts.length + " payslip(s) for " + M.monthLabel(month) + "? Loan recovery will be recorded.")) return;
        var b = this; b.disabled = true;
        saveDrafts().then(function () { return M.all("hr_payroll", { eq: { month: month, status: "Draft" } }); })
          .then(function (rows) { return rows.reduce(function (ch, r) { return ch.then(function () { return M.update("hr_payroll", r.id, { status: "Final" }); }); }, Promise.resolve()); })
          .then(function () { M.toast("All finalized."); again(); }).catch(function (e) { M.toast(M.msg(e), true); b.disabled = false; again(); });
      };
    });
  }

  /* ======================= reports ======================= */
  function reportsTab(el) {
    return base().then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><select id="rp-k"><option value="pay">Payroll sheet (month)</option><option value="att">Attendance register (month)</option>' +
        '<option value="ot">Overtime &amp; late (month)</option><option value="leave">Leave balance (year)</option><option value="emp">Employee master</option><option value="loan">Loans statement</option></select>' +
        '<label class="hint">Month <input type="month" id="rp-m" value="' + curMonth() + '"></label><span class="grow"></span><span id="rp-x"></span></div><div id="rp-chart" style="max-width:520px"></div><div id="rp-t" class="gap"></div></div>';
      var cur = null;
      function show(rep, chart) {
        cur = rep;
        if (chart) M.pie("rp-chart", chart.items, chart.opts); else $("rp-chart").innerHTML = "";
        M.table($("rp-t"), { columns: rep.header.map(function (h, i) { return { key: "c" + i, label: h, num: rep.rows.some(function (r) { return typeof r[i] === "number"; }), sort: function (r) { return r[i]; }, fmt: function (r) { return esc(typeof r[i] === "number" ? M.fmtNum(r[i]) : r[i]); } }; }), rows: rep.rows, empty: "No data." });
      }
      function build() {
        var k = $("rp-k").value, m = ($("rp-m").value || curMonth()) + "-01";
        $("rp-t").innerHTML = '<div class="nodata">Loading…</div>';
        var p;
        if (k === "pay") p = computeMonth(m).then(function (list) { show(payrollRep(list, m), { items: M.groupSum(list, function (x) { return x.emp.category; }, function (x) { return x.calc.net; }), opts: { donut: true, fmt: M.money, centerLabel: "net pay" } }); });
        else if (k === "att") p = registerData(m).then(function (rep) { show(rep); });
        else if (k === "ot") p = computeMonth(m).then(function (list) {
          var header = ["Employee", "Category", "Late (allowed)", "Half day (late)", "OT hours", "OT amount", "Comp-off earned", "Comp used", "Comp lapsed", "Sunday / holiday worked"];
          var rows = list.map(function (x) { var c = x.calc, t = x.emp.category === "Technician"; return [empLabel(x.emp), x.emp.category, c.lateAllowed, c.halfLate, c.otHours, c.otAmount, t ? "" : c.compEarned, t ? "" : c.leavePaid.COMP, t ? "" : c.compLapsed, c.weekoffWork]; });
          show({ title: "Overtime & late - " + M.monthLabel(m), header: header, rows: rows, landscape: true }, { items: list.map(function (x) { return { label: x.emp.name, value: x.calc.otHours }; }), opts: { donut: true, top: 8, centerLabel: "OT hours" } });
        });
        else if (k === "leave") { var y = +m.slice(0, 4); p = leaveData(y, m).then(function (d) {
          var header = ["Employee", "Category", "SL used", "SL left", "CL used", "CL left", "PL used", "PL left", "LWP"];
          show({ title: "Leave balance " + y, header: header, rows: d.rows.map(function (x) { return [empLabel(x.e), x.e.category, x.used.SL, x.bal.SL, x.used.CL, x.bal.CL, x.used.PL, x.bal.PL, x.used.LWP]; }) },
            { items: M.groupSum(d.att.filter(function (a) { return a.status === "Leave"; }), function (a) { return a.leave_type; }), opts: { donut: true, centerLabel: "leave days" } });
        }); }
        else if (k === "emp") p = loadPays().catch(function () { return {}; }).then(function () {
          var header = ["Code", "Name", "Category", "Designation", "Department", "Phone", "Email", "Joined", "Salary", "OT rate", "Status"];
          show({ title: "Employee master", header: header, landscape: true, rows: emps.map(function (e) { var py = pays[e.id] || {}; return [e.code, e.name, e.category, e.designation, e.department, e.phone, e.email, e.join_date || "", M.num(py.base_salary), M.num(py.ot_rate), e.active ? "Active" : "Inactive"]; }) },
            { items: M.groupSum(emps.filter(function (e) { return e.active; }), function (e) { return e.category; }), opts: { donut: true, centerLabel: "employees" } });
        });
        else p = Promise.all([M.all("hr_loans", { order: "loan_date" }), M.rpc("hr_loan_summary")]).then(function (res) {
          var s = {}; res[1].forEach(function (x) { s[x.loan_id] = x; });
          var header = ["Employee", "Date", "Amount", "Per month", "Start month", "Recovered (payroll)", "Recovered (cash)", "Balance", "Status"];
          show({ title: "Loans statement", header: header, rows: res[0].map(function (l) { var x = s[l.id] || {}; return [empLabel(emp(l.employee_id)), l.loan_date, M.num(l.amount), M.num(l.emi), ym(l.start_month), M.num(x.paid_payroll), M.num(x.paid_manual), M.r2(Math.max(0, M.num(x.balance))), M.num(x.balance) > 0.005 ? "Active" : "Closed"]; }) },
            { items: res[0].map(function (l) { return { label: emp(l.employee_id).name, value: M.r2(Math.max(0, M.num((s[l.id] || {}).balance))) }; }), opts: { donut: true, fmt: M.money, centerLabel: "outstanding" } });
        });
        p.catch(function (e) { $("rp-t").innerHTML = '<p class="err">' + esc(M.msg(e)) + "</p>"; });
      }
      $("rp-x").innerHTML = M.exportBar(function () { if (!cur) throw new Error("Report is still loading."); return cur; }, function () { return M.safeName(cur ? cur.title : "HR-report"); });
      $("rp-k").onchange = build; $("rp-m").onchange = build;
      build();
    });
  }

  /* ======================= settings ======================= */
  function settingsTab(el) {
    return loadSettings().then(function () {
      var admin = A.me.role === "admin";
      var f = [
        { key: "office_start", label: "Office starts", type: "time", required: true }, { key: "office_end", label: "Office ends", type: "time", required: true },
        { key: "grace_time", label: "Allowed up to (grace)", type: "time", required: true }, { key: "late_limit", label: "Late allowed up to", type: "time", required: true },
        { key: "late_allowed", label: "Late marks allowed per month", type: "number", min: 0, required: true, help: "After this many late marks, any late arrival is a half day." },
        { key: "ot_min_minutes", label: "Minimum overtime (minutes)", type: "number", min: 0, required: true },
        { key: "comp_hours_per_day", label: "Overtime hours = 1 comp-off day (Engineering / Admin)", type: "number", min: 1, required: true },
        { key: "sl_quota", label: "SL per year", type: "number", min: 0 }, { key: "cl_quota", label: "CL per year", type: "number", min: 0 }, { key: "pl_quota", label: "PL per year", type: "number", min: 0 },
        { key: "day_basis", label: "Per-day salary =", type: "select", options: [{ value: "calendar", label: "Salary ÷ days in month" }, { value: "26", label: "Salary ÷ 26" }, { value: "30", label: "Salary ÷ 30" }] },
        { key: "company_name", label: "Company name (payslip)", required: true }, { key: "company_address", label: "Company address (payslip)", full: true }];
      var vals = Object.assign({}, S); ["office_start", "office_end", "grace_time", "late_limit"].forEach(function (k) { vals[k] = t5(S[k]); });
      el.innerHTML = '<div class="card" style="max-width:860px"><h3>Leave &amp; attendance policy</h3>' + M.formHtml(f, vals, "hs-") +
        '<label class="hint" style="display:block;margin-top:12px">Weekly off days</label><div class="bar">' + DAYS.map(function (d, i) { return '<label><input type="checkbox" class="hs-wo" value="' + i + '"' + ((S.weekly_off || []).indexOf(i) >= 0 ? " checked" : "") + "> " + d + "</label>"; }).join("") + "</div>" +
        '<div class="err" id="hs-err"></div><div class="foot">' + (admin ? '<button class="btn pri" id="hs-go">Save policy</button>' : '<span class="hint">Only an HR admin can change the policy.</span>') + "</div></div>" +
        '<div class="card gap" style="max-width:860px"><h3>How salary is calculated</h3><ul class="hint" style="line-height:1.7">' +
        "<li>Per-day salary = monthly salary ÷ the basis chosen above. Unpaid days × per-day salary is deducted.</li>" +
        "<li>Unpaid days = absent days (including working days with no attendance) + leave beyond the yearly quota + LWP + unused comp-off requests + ½ for each half day.</li>" +
        "<li>Late after the grace time but within the late limit is allowed the set number of times a month; after that, or after the late limit, it is a half day.</li>" +
        "<li>Technicians: overtime after office end is paid per hour (rate from the employee, or salary ÷ days ÷ office hours), and Sunday / holiday work is paid one extra day.</li>" +
        "<li>Engineering / Admin: overtime and Sunday / holiday work become comp-off days that must be used in the same month, otherwise they lapse.</li>" +
        "<li>Add-ons and deductions of the month are added / taken off. Loan EMI is deducted until the loan balance is zero.</li></ul></div>";
      if (!admin) el.querySelectorAll("input,select").forEach(function (i) { i.disabled = true; });
      if ($("hs-go")) $("hs-go").onclick = function () {
        Promise.resolve().then(function () {
          var o = M.readForm(f, "hs-");
          o.weekly_off = Array.prototype.filter.call(el.querySelectorAll(".hs-wo"), function (c) { return c.checked; }).map(function (c) { return +c.value; });
          if (o.grace_time < o.office_start || o.late_limit < o.grace_time) throw new Error("Times must be in order: office start, grace, late limit.");
          return M.update("hr_settings", 1, o);
        }).then(function () { M.toast("Policy saved."); return loadSettings(); }).catch(function (e) { $("hs-err").textContent = M.msg(e); });
      };
    });
  }

  A.start({
    module: "hr", title: "HR & Payroll",
    tabs: [
      { key: "dash", label: "Dashboard", render: dash },
      { key: "employees", label: "Employees", render: employeesTab },
      { key: "attendance", label: "Attendance", render: attendanceTab },
      { key: "leaves", label: "Leaves", render: function (el) { return leavesTab(el); } },
      { key: "holidays", label: "Holidays", render: holidaysTab },
      { key: "extras", label: "Add-ons & Deductions", render: extrasTab },
      { key: "loans", label: "Loans / Advance", render: loansTab },
      { key: "payroll", label: "Payroll", render: function (el) { return payrollTab(el); } },
      { key: "reports", label: "Reports", render: reportsTab },
      { key: "settings", label: "Policy Settings", render: settingsTab }]
  });
})();
