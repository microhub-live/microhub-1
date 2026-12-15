/* HR policy engine: attendance -> late marks, half days, leave, overtime, comp-off, salary.
   Pure functions so it can be tested on its own. */
(function (root) {
  "use strict";
  function mins(t) { if (!t) return null; var p = String(t).split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function daysInMonth(ym) { return new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(); }
  function r2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // Classify one attendance row on a working day (used for hints in the daily grid too)
  function dayInfo(a, s, lateUsedBefore) {
    var info = { late: false, lateAllowed: false, halfDay: false, otMinutes: 0 };
    if (!a || a.status !== "Present") return info;
    var tin = mins(a.in_time), tout = mins(a.out_time);
    if (tin != null && tin > mins(s.grace_time)) {
      info.late = true;
      if (tin <= mins(s.late_limit) && lateUsedBefore < (+s.late_allowed || 0)) info.lateAllowed = true;
      else info.halfDay = true;
    }
    if (tout != null && tout > mins(s.office_end)) {
      var ot = tout - mins(s.office_end);
      if (ot >= (+s.ot_min_minutes || 0)) info.otMinutes = ot;
    }
    return info;
  }

  /* o = {
       month: "YYYY-MM-01", settings: hr_settings row, emp: {category}, pay: {base_salary, ot_rate},
       att: [attendance rows of this employee in the month], holidays: ["YYYY-MM-DD"],
       usedBefore: {SL, CL, PL}  (leave of that type taken earlier in the same calendar year),
       extras: [{kind:"Addition"|"Deduction", amount}], loanDeduction: number }  */
  function calc(o) {
    var s = o.settings, ym = o.month.slice(0, 7), nd = daysInMonth(ym);
    var base = +(o.pay && o.pay.base_salary) || 0;
    var divisor = s.day_basis === "26" ? 26 : s.day_basis === "30" ? 30 : nd;
    var perDay = base / divisor;
    var workHours = (mins(s.office_end) - mins(s.office_start)) / 60;
    var otRate = +(o.pay && o.pay.ot_rate) || (workHours > 0 ? perDay / workHours : 0);
    var tech = o.emp.category === "Technician";
    var weekly = (s.weekly_off || [0]).map(Number);
    var hol = {}; (o.holidays || []).forEach(function (h) { hol[String(h).slice(0, 10)] = 1; });
    var att = {}; (o.att || []).forEach(function (a) { att[String(a.a_date).slice(0, 10)] = a; });
    var r = {
      days: nd, divisor: divisor, perDay: r2(perDay), otRate: r2(otRate), workingDays: 0, offDays: 0,
      present: 0, absent: 0, notMarked: 0, lateTotal: 0, lateAllowed: 0, halfLate: 0, halfManual: 0,
      otMinutes: 0, weekoffWork: 0, leaveReq: { SL: 0, CL: 0, PL: 0, COMP: 0, LWP: 0 }, leavePaid: { SL: 0, CL: 0, PL: 0, COMP: 0 }
    };
    for (var d = 1; d <= nd; d++) {
      var ds = ym + "-" + pad(d);
      var dow = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, d).getDay();
      var a = att[ds];
      if (weekly.indexOf(dow) >= 0 || hol[ds]) {
        r.offDays++;
        if (a && a.status === "Present") r.weekoffWork++;
        continue;
      }
      r.workingDays++;
      if (!a) { r.absent++; r.notMarked++; continue; }
      if (a.status === "Absent") { r.absent++; continue; }
      if (a.status === "Leave") { r.leaveReq[a.leave_type || "LWP"] = (r.leaveReq[a.leave_type || "LWP"] || 0) + 1; continue; }
      if (a.status === "Half Day") { r.halfManual++; r.present += 0.5; continue; }
      r.present++;
      var info = dayInfo(a, s, r.lateAllowed);
      if (info.late) r.lateTotal++;
      if (info.lateAllowed) r.lateAllowed++;
      if (info.halfDay) r.halfLate++;
      r.otMinutes += info.otMinutes;
    }
    // yearly leave quota
    var unpaidLeave = r.leaveReq.LWP;
    ["SL", "CL", "PL"].forEach(function (t) {
      var quota = +s[t.toLowerCase() + "_quota"] || 0;
      var left = Math.max(0, quota - ((o.usedBefore && o.usedBefore[t]) || 0));
      r.leavePaid[t] = Math.min(r.leaveReq[t], left);
      unpaidLeave += r.leaveReq[t] - r.leavePaid[t];
    });
    // overtime: technicians are paid per hour; engineering / admin earn comp-off that lapses at month end
    r.otHours = r2(r.otMinutes / 60);
    var compHalfUnit = (+s.comp_hours_per_day || 8) / 2;
    r.compEarned = tech ? 0 : Math.floor(r.otHours / compHalfUnit) * 0.5 + r.weekoffWork;
    r.leavePaid.COMP = Math.min(r.leaveReq.COMP, r.compEarned);
    unpaidLeave += r.leaveReq.COMP - r.leavePaid.COMP;
    r.compLapsed = r2(r.compEarned - r.leavePaid.COMP);
    r.unpaidLeave = unpaidLeave;
    r.unpaidDays = r2(r.absent + unpaidLeave + 0.5 * (r.halfLate + r.halfManual));
    r.paidDays = r2(Math.max(0, divisor - r.unpaidDays));
    r.base = r2(base);
    r.leaveDeduction = r2(Math.min(base, perDay * r.unpaidDays));
    r.otAmount = tech ? r2(r.otHours * otRate) : 0;
    r.weekoffAmount = tech ? r2(r.weekoffWork * perDay) : 0;
    r.additions = r2((o.extras || []).filter(function (x) { return x.kind === "Addition"; }).reduce(function (t, x) { return t + (+x.amount || 0); }, 0));
    r.deductions = r2((o.extras || []).filter(function (x) { return x.kind === "Deduction"; }).reduce(function (t, x) { return t + (+x.amount || 0); }, 0));
    r.gross = r2(base - r.leaveDeduction + r.otAmount + r.weekoffAmount + r.additions);
    r.loanDeduction = r2(+o.loanDeduction || 0);
    r.net = Math.round(r.gross - r.deductions - r.loanDeduction);
    return r;
  }

  var api = { calc: calc, dayInfo: dayInfo, mins: mins, daysInMonth: daysInMonth };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HRCalc = api;
})(this);
