/* PMS – Project Management for a small fixture company: projects from PO to dispatch, stages from a template, owners, deadlines,
   one status board with dots, a very simple daily input, and each person's own performance. Values and customer names: admin only. */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var VERSION = "R3.5";
  var CHANGELOG = [
    { v: "R3.5", date: "2026-12-29", items: ["Stages not planned yet show an open (dashed) dot with nothing under it – “to schedule”; no late alarms until a plan is given",
      "Dashboard as clickable pie charts: status, owner, customer, stage now, planned / to schedule, deadline, value (admin), people, hours, PO month",
      "Hover a project-owner number (Team, My work): list of their pending projects; click for the full list",
      "Hover a project code: project name, company name, prefix, quotation, owner, PO",
      "Dashboard (admin): per person – pending value, total order value, customers handled, delivered, on-time %, average order value; pick one person for their projects by customer, value and stage"] },
    { v: "R3.4", date: "2026-12-29", items: [
      "Projects from the Microhub project code list (Excel) – PMS goes live",
      "States named as in the office: ⏳ Pending · ⏸ Hold · ✔ Delivered – quick chips with counts on top of the status board",
      "Project owner filter shows how many pending projects each owner handles",
      "New project: type the project code yourself (e.g. MH0618) or leave it empty for the next one",
      "Customer names only for people with the 💰 values right (admin); others see the prefix",
      "Standard fixture template = the 18 stages of the project code list"] },
    { v: "R3.3", date: "2026-12-28", items: [
      "Templates: clear words instead of “default” / “in use” – ⭐ New projects start with this template · ✔ Show this template when making a project"] },
    { v: "R3.2", date: "2026-12-28", items: [
      "Hours and minutes are set with ▲▼ buttons everywhere (template, stage plan, add stage, My work) – nothing is typed; minutes in steps of 15"] },
    { v: "R3.1", date: "2026-12-28", items: [
      "Status board cleaner: under a dot only the hours, small (16h, 1:30, 4/16h) – who, dates and reasons are in the hover card",
      "👤 Person filter: only the projects where that person still has work – with stages to do, hours still to do and late count; other people's stages are faded"] },
    { v: "R3.0", date: "2026-12-28", items: [
      "Everything planned in hours (and minutes): template stages, project stages, add stage – write 6h, 1h 30m, 1:30 or 45m",
      "Status board: under every dot – hours (written / planned), who does it, and the complete-by date (red when late, ✔ date when done)",
      "Not in the plan of a project: clear N/A mark instead of a tiny dot",
      "⏰ Why late: a late stage asks the reason (also when it is marked done late); shown on the board (💬), in the hover card and the project",
      "Admin: 🗑 on a stage name in the status board deletes that stage from every project and template – even when started or done",
      "Template saved with a stage taken out: admin can delete it from all projects of that template in the same step",
      "Team: hours still to do per person"] },
    { v: "R2.4", date: "2026-12-28", items: [
      "Status board: stage names written upwards again, each on one line – all stages fit across the screen",
      "Project column narrower: customer prefix under the project code",
      "No scroll bars on the board – the page scrolls and the stage names stay on top"] },
    { v: "R2.3", date: "2026-12-28", items: [
      "Status board is wider and taller: first column shows only the project code and customer prefix – hover it for name, customer, owner, PO, deadline and stage in hand",
      "Stage names are written in full across the top; bigger dots; progress is a small % column",
      "More filters: customer, owner, state, stage in hand, priority, template, deadline (passed / 7 / 30 days / none), late / stuck / mine, and ✕ Clear filters",
      "Click a stage name: only projects at that stage now (number on the header = how many are there)",
      "⛶ Full screen board for team discussion",
      "Value / cost follows the 💰 Values tick in Administration"] },
    { v: "R2.2", date: "2026-12-28", items: [
      "Status board: a stage added to a template now shows as a column straight away (projects that do not have it show ·)",
      "Saving a template asks whether to add new stages (and renames) to the running projects that use it",
      "📄 Revision button on the top bar of Project Management (no need to open Templates & settings)",
      "Fixed: saving a template as default gave “UPDATE requires a WHERE clause”"] },
    { v: "R2.1", date: "2026-12-28", items: [
      "Stages of one project can be changed: ＋ Add stage (anywhere), ✎ rename, ▲▼ move, ✕ remove (only a stage that has not started – otherwise Skip) – for management and the project owner",
      "Template names and stages can be changed in Templates & settings (rename, ＋ stage, ▲▼, ✕)",
      "View as user (admin): Project Management shows exactly what that person sees (values / customer names only if they are admin)"] },
    { v: "R2.0", date: "2026-12-26", items: [
      "New PMS: every project has stages from a template (Templates & settings – editable; Standard fixture and Simple fixture to start with)",
      "New project: name, customer prefix, PO, committed days (15 / 20 / 30 / 45 / 60 …) → deadline, owner, template; the stage dates are planned inside the committed days",
      "Status board: one window with all projects in rows and their stages as dots – ✔ done, ● working, ! stuck, late, waiting; hover a dot for who / hours / plan / reason; click to act",
      "Project on hold with the reason; value of projects on hold and running (admin only)",
      "My work: very simple daily input – project, stage, hours, one line; tick “stage finished” or “I am stuck” with the reason",
      "My performance for each person; team load for everybody; detailed team performance for the admin",
      "Order values and customer names are shown only to the admin (users see the customer prefix)"] },
    { v: "R1.x", date: "2026-12-15", items: ["Projects, status board by status, daily updates, team, reports, settings"] }];
  var P = { cn: {}, projects: [], stages: [], updates: [], templates: [], tstages: [], lists: [], settings: null, people: [], customers: [], values: {}, admin: false, money: false };
  var PRIO = ["Normal", "High", "Urgent"];
  var DAYS = [15, 20, 30, 45, 60, 90];
  var ST_ICON = { done: "✔", work: "●", stuck: "!", late: "⏰", wait: "", skip: "–" };

  function rpc(n, a) { return M.rpc(n, a); }
  // "{FY}" in the quotation suffix -> financial year (April to March), e.g. 26-27
  function fy(suffix) { var d = new Date(), y = d.getFullYear() % 100, st = d.getMonth() >= 3 ? y : y - 1; return String(suffix || "").replace(/\{FY\}/g, String(st).padStart(2, "0") + "-" + String((st + 1) % 100).padStart(2, "0")); }
  function loadAll() {
    var safe = function (p) { return p.catch(function () { return []; }); };
    return Promise.all([
      M.all("pm_projects", { order: "project_code" }), safe(M.all("pm_stages", { order: "id" })), M.all("pm_updates", { order: "created_at", asc: false }),
      safe(M.all("pm_templates", { order: "sort" })), safe(M.all("pm_template_stages", { order: "seq" })), M.all("pm_lists", { order: "sort" }),
      M.sb.from("pm_settings").select("*").eq("id", 1).maybeSingle().then(function (r) { return r.data; }),
      safe(rpc("pm_people")), safe(rpc("pm_is_admin").then(function (x) { return x; })), safe(rpc("pm_values")), safe(rpc("pm_customer_names"))
    ]).then(function (r) {
      P.projects = r[0].filter(function (p) { return !/^CUT-/.test(p.project_code) && p.status !== "CNC cutting"; });
      headerBits();
      P.stages = r[1]; index(); P.updates = r[2]; P.templates = r[3]; P.tstages = r[4]; P.lists = r[5]; P.settings = r[6]; P.people = r[7] || [];
      // while the admin views as another user, show what that user would see
      P.admin = A.viewAs ? (A.me.is_admin === true || A.me.role === "admin") : r[8] === true;
      P.money = A.seeValues();
      P.cn = {}; (r[10] || []).forEach(function (c) { P.cn[c.prefix] = c.company_name; });
      P.values = {}; if (P.money) (r[9] || []).forEach(function (v) { P.values[v.project_id] = v; });
      return (P.admin || P.money) && !P.customers.length ? safe(M.all("customers", { order: "prefix" })).then(function (c) { P.customers = c; return P; }) : P;
    });
  }
  // after a change: reload and draw the tab again
  function done(msg) { return function () { M.closeModal(); if (msg) M.toast(msg); return A.show(A.cur, true); }; }

  /* ---------- small helpers ---------- */
  var today = function () { return M.today(); };
  function me() { return (A.me && A.me.name) || ""; }
  function list(kind) { return P.lists.filter(function (x) { return x.kind === kind && x.active; }).map(function (x) { return x.name; }); }
  // look-ups by id, built once after each load (hundreds of projects x 18 stages: no searching the whole list each time)
  var IX = { p: {}, s: {}, ps: {} };
  function index() {
    IX = { p: {}, s: {}, ps: {} };
    P.projects.forEach(function (p) { IX.p[p.id] = p; });
    P.stages.forEach(function (s) { IX.s[s.id] = s; (IX.ps[s.project_id] = IX.ps[s.project_id] || []).push(s); });
    Object.keys(IX.ps).forEach(function (k) { IX.ps[k].sort(function (a, b) { return a.seq - b.seq; }); });
  }
  function byId(id) { return IX.p[id]; }
  function stOf(p) { return (IX.ps[p.id] || []).slice(); }
  function stById(id) { return IX.s[id]; }
  function cur(p) { var s = stOf(p); return s.filter(function (x) { return x.status === "Working" || x.status === "Stuck"; })[0] || s.filter(function (x) { return x.status === "Pending"; })[0] || null; }
  function open(s) { return s.status !== "Done" && s.status !== "Skipped"; }
  // a stage someone works on now: working / stuck, or the next stage of a running project (not stages far ahead)
  function nowSt(s) { var p = byId(s.project_id); if (!p || !active(p) || !open(s)) return false; if (s.status === "Working" || s.status === "Stuck") return true; var c = cur(p); return !!c && c.id === s.id; }
  function sLate(s) { return open(s) && s.plan_end && s.plan_end < today(); }
  function active(p) { return p.state === "Active"; }
  // what people call the states: Pending (being made), Hold, Delivered
  var ST_NAME = { Active: "Pending", "On hold": "Hold", Completed: "Delivered", Cancelled: "Cancelled" };
  function stName(s) { return ST_NAME[s] || s; }
  function live(p) { return p.state === "Active" || p.state === "On hold"; }
  function pLate(p) { return live(p) && p.target_date && p.target_date < today(); }
  function dLeft(p) { return p.target_date ? Math.round((Date.parse(p.target_date) - Date.parse(today())) / 86400000) : null; }
  function dot(s) { return s.status === "Done" ? "done" : s.status === "Skipped" ? "skip" : s.status === "Stuck" ? "stuck" : sLate(s) ? "late" : s.status === "Working" ? "work" : "wait"; }
  function hrs(rows) { return M.r2(rows.reduce(function (a, u) { return a + M.num(u.hours); }, 0)); }
  /* ---------- hours: everything is planned in hours (and minutes) ---------- */
  // 6 → "6h", 1.5 → "1h 30m", 0.75 → "45m"
  function fmtH(h) { h = M.num(h); if (!(h > 0)) return "0h"; var t = Math.round(h * 60), hh = Math.floor(t / 60), mm = t % 60; return (hh ? hh + "h" : "") + (hh && mm ? " " : "") + (mm ? mm + "m" : ""); }
  // "1:30", "1h 30m", "90m", "1.5", "2h" → hours (number); "" → null
  function parseH(v) {
    v = String(v == null ? "" : v).trim().toLowerCase(); if (!v) return null;
    var m = v.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] + +m[2] / 60;
    m = v.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?$/); if (m && (m[1] || m[2])) return M.num(m[1]) + M.num(m[2]) / 60;
    if (/^\d+(\.\d+)?$/.test(v)) return +v;
    return NaN;
  }
  // short form for under a dot: 16h, 1:30, 45m
  function fmtHs(h) { h = M.num(h); if (!(h > 0)) return "0"; var t = Math.round(h * 60), hh = Math.floor(t / 60), mm = t % 60; return !mm ? hh + "h" : !hh ? mm + "m" : hh + ":" + (mm < 10 ? "0" : "") + mm; }
  /* hours + minutes picker with ▲▼ buttons – nothing is typed, so the value is always right */
  var HM_STEP = 15;
  function hmPick(id, h, max) {
    var t = Math.max(0, Math.round(M.num(h) * 60 / HM_STEP) * HM_STEP), hh = Math.floor(t / 60), mm = t % 60;
    var b = function (k, l, t2) { return '<button type="button" class="hmb" data-hm="' + k + '" title="' + t2 + '">' + l + "</button>"; };
    return '<span class="hm" id="' + id + '" data-max="' + (max || 999) + '" data-v="' + t + '">' +
      '<span class="hmc">' + b("+h", "▲", "1 hour more") + '<b class="hv">' + hh + "</b>" + b("-h", "▼", "1 hour less") + '</span><span class="hml">h</span>' +
      '<span class="hmc">' + b("+m", "▲", HM_STEP + " minutes more") + '<b class="mv">' + (mm < 10 ? "0" : "") + mm + "</b>" + b("-m", "▼", HM_STEP + " minutes less") + '</span><span class="hml">min</span></span>';
  }
  function hmVal(id) { var e = $(id); return e ? M.r2(+e.dataset.v / 60) : null; }
  function hmSet(id, h) { var e = $(id); if (!e) return; var max = +e.dataset.max * 60, t = Math.min(max, Math.max(0, Math.round(M.num(h) * 60 / HM_STEP) * HM_STEP)); e.dataset.v = t;
    e.querySelector(".hv").textContent = Math.floor(t / 60); var mm = t % 60; e.querySelector(".mv").textContent = (mm < 10 ? "0" : "") + mm; e.dispatchEvent(new Event("change", { bubbles: true })); }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-hm]"); if (!b) return; var e = b.closest(".hm"); if (!e || e.classList.contains("off")) return;
    var k = b.dataset.hm, t = +e.dataset.v + (k === "+h" ? 60 : k === "-h" ? -60 : k === "+m" ? HM_STEP : -HM_STEP);
    hmSet(e.id, t / 60);
  });
  // a stage without plan date and hours is "not scheduled yet": an open dot, nothing under it
  function unplanned(s) { return !s.plan_end && !s.plan_start && !planH(s); }
  function planH(s) { return s.plan_hours != null ? M.num(s.plan_hours) : M.num(s.days) * 8; }
  function loggedH(s) { return hrs(sUps(s).filter(function (u) { return u.kind === "work"; })); }
  function firstName(n) { return String(n || "").split(/\s+/)[0]; }
  function shortD(d) { if (!d) return ""; var x = new Date(d + "T00:00:00"); return x.getDate() + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][x.getMonth()]; }
  function sUps(s) { return P.updates.filter(function (u) { return u.stage_id === s.id; }); }
  function pUps(p) { return P.updates.filter(function (u) { return u.project_id === p.id; }); }
  function custName(p) { if (!P.money) return ""; var c = P.customers.filter(function (x) { return x.id === p.customer_id || x.prefix === p.customer; })[0]; return c ? c.company_name : ""; }
  function custHtml(p) { var n = custName(p); return (p.customer ? '<span class="cpx">' + esc(p.customer) + "</span>" : "") + (n ? ' <span class="why">' + esc(n) + "</span>" : ""); }
  function val(p) { var v = P.values[p.id]; return v ? M.num(v.po_value) : 0; }
  function money(p) { var v = P.values[p.id]; if (!v || !M.num(v.po_value)) return ""; return v.po_currency === "USD" ? "USD " + M.num(v.po_value).toLocaleString("en-US") : M.money(v.po_value); }
  function lakh(n) { n = M.num(n); return n >= 1e7 ? "₹" + M.r2(n / 1e7) + " Cr" : n >= 1e5 ? "₹" + M.r2(n / 1e5) + " L" : M.money(n); }
  function canMgr() { return A.canWrite() && A.hasTab("projects"); }
  function canLog() { return A.canWrite() && (A.hasTab("updates") || A.hasTab("projects") || A.hasTab("board")); }
  function canStage(s) { var p = byId(s.project_id); return canMgr() || (canLog() && ((s.owners || []).indexOf(me()) >= 0 || (p && p.engineer === me()))); }
  function peopleNames() { var n = P.people.map(function (x) { return x.name; }); P.projects.forEach(function (p) { if (p.engineer && n.indexOf(p.engineer) < 0) n.push(p.engineer); }); return n.sort(); }
  function prioTag(p) { return p.priority === "Urgent" ? '<span class="ptag u">Urgent</span>' : p.priority === "High" ? '<span class="ptag h">High</span>' : ""; }
  function dueHtml(p) {
    if (p.state === "On hold") return '<span class="hold">⏸ Hold</span><div class="why">' + esc(p.hold_reason || "") + "</div>";
    if (p.state === "Completed") return '<span class="okc">✔ Delivered</span><div class="why">' + esc(M.fmtDate(p.delivered_date)) + "</div>";
    if (p.state === "Cancelled") return '<span class="why">Cancelled</span>';
    if (!p.target_date) return '<span class="why">no deadline</span>';
    var d = dLeft(p);
    return "<b>" + esc(M.fmtDate(p.target_date)) + '</b><div class="' + (d < 0 ? "late" : d <= 3 ? "soon" : "why") + '">' + (d < 0 ? -d + " d late" : d === 0 ? "today" : d + " d left") + "</div>";
  }
  function progBar(p) { var v = p.progress || 0; return '<div class="pbar"><div style="width:' + v + '%"></div></div><span class="why">' + v + "%</span>"; }
  function sel(id, opts, cur2, blank) { return '<select id="' + id + '">' + (blank != null ? '<option value="">' + esc(blank) + "</option>" : "") + opts.map(function (o) { var v = typeof o === "object" ? o.v : o, l = typeof o === "object" ? o.l : o; return '<option value="' + esc(v) + '"' + (String(v) === String(cur2 == null ? "" : cur2) ? " selected" : "") + ">" + esc(l) + "</option>"; }).join("") + "</select>"; }

  /* ---------- hover card for a stage dot ---------- */
  function tipHtml(s) {
    var p = byId(s.project_id), ups = sUps(s).filter(function (u) { return u.kind === "work"; }), by = M.groupSum(ups, function (u) { return u.person; }, function (u) { return u.hours; });
    var st = { done: "✔ Done", work: "● Working", stuck: "! Stuck", late: "⏰ Late", wait: unplanned(s) ? "○ To schedule" : "Waiting", skip: "Skipped" }[dot(s)];
    return "<b>" + esc(p ? p.project_code : "") + " · " + esc(s.name) + '</b><div class="tst ' + dot(s) + '">' + st + "</div>" +
      "<table>" + [["Who", (s.owners || []).join(", ") || "-"], (unplanned(s) && open(s) ? ["Plan", "Not scheduled yet – click to give hours and dates"] : null), (planH(s) ? ["Planned", fmtH(planH(s)) + " of work"] : null), (s.plan_end || s.plan_start ? ["Complete by", (s.plan_end ? M.fmtDate(s.plan_end) : "-") + (s.plan_start ? " (from " + M.fmtDate(s.plan_start) + ")" : "")] : null),
        s.status === "Done" ? ["Done", M.fmtDateTime(s.done_at) + " · " + (s.done_by || "")] : s.started_at ? ["Started", M.fmtDateTime(s.started_at)] : null,
        ["Hours written", fmtH(hrs(ups)) + (by.length ? " · " + by.map(function (x) { return x.label + " " + fmtH(x.value); }).join(", ") : "")],
        s.status === "Stuck" ? ["Stuck", (s.stuck_reason || "") + " · since " + M.fmtDate(String(s.stuck_since || "").slice(0, 10))] : null,
        s.delay_reason ? ["Why late", s.delay_reason] : sLate(s) ? ["Why late", "not written yet"] : null]
        .filter(Boolean).map(function (r) { return "<tr><td>" + esc(r[0]) + "</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>" + (canStage(s) ? '<div class="why">Click to update</div>' : "");
  }
  // pending projects of one owner (for the hover list on a number)
  function ownList(name) { return P.projects.filter(function (p) { return active(p) && p.engineer === name; }).sort(function (a, b) { return String(a.project_code).localeCompare(String(b.project_code), undefined, { numeric: true }); }); }
  function ownN(name, n) { return n ? '<span class="ownn" data-own="' + esc(name) + '" title="">' + n + "</span>" : "0"; }
  function ownTip(name) {
    var l = ownList(name), max = 25;
    return "<b>" + esc(name) + " · " + l.length + " pending project(s)</b><table>" + l.slice(0, max).map(function (p) {
      var n = custName(p) || (P.cn || {})[p.customer] || p.customer || "";
      return "<tr><td>" + esc(p.project_code) + "</td><td>" + esc(p.title || "") + (n ? ' <span class="why">· ' + esc(n) + "</span>" : "") + "</td></tr>"; }).join("") + "</table>" +
      (l.length > max ? '<div class="why">… and ' + (l.length - max) + " more</div>" : "") + '<div class="why">Click to open the list</div>';
  }
  function wireTips(box) {
    var tip = $("pm-tip");
    if (!tip) { tip = document.createElement("div"); tip.id = "pm-tip"; tip.className = "pm-tip hide"; document.body.appendChild(tip); }
    box.addEventListener("mouseover", function (e) {
      var ow = e.target.closest("[data-own]"); if (ow) { tip.innerHTML = ownTip(ow.dataset.own); tip.classList.remove("hide"); return; }
      var pt = e.target.closest("[data-pt]"); if (pt) { var pp = byId(pt.dataset.pt); if (pp) { tip.innerHTML = projTip(pp); tip.classList.remove("hide"); } return; }
      var d = e.target.closest("[data-st]"); if (!d) return; var s = stById(d.dataset.st); if (!s) return; tip.innerHTML = tipHtml(s); tip.classList.remove("hide"); });
    box.addEventListener("mousemove", function (e) { if (tip.classList.contains("hide")) return; var x = e.clientX + 16, y = e.clientY + 14; if (x + 330 > window.innerWidth) x = e.clientX - 340; if (y + tip.offsetHeight > window.innerHeight) y = e.clientY - tip.offsetHeight - 10; tip.style.left = x + "px"; tip.style.top = y + "px"; });
    box.addEventListener("mouseout", function (e) { if (e.target.closest("[data-st],[data-pt],[data-own]")) tip.classList.add("hide"); });
    box.addEventListener("click", function (e) { var ow = e.target.closest("[data-own]"); if (!ow) return; e.stopPropagation(); tip.classList.add("hide"); listModal(ow.dataset.own + " · pending projects", ownList(ow.dataset.own)); });
  }

  /* ======================= 📋 Status board ======================= */
  var BF = { q: "", owner: "", state: "Active", only: "", cust: "", prio: "", tpl: "", now: "", due: "", col: "", big: false, person: "" };
  // one cell of the board: dot + planned hours, who, complete-by date
  function cellHtml(s) {
    var d = dot(s), lg = loggedH(s), ph = planH(s), mine = !BF.person || (s.owners || []).indexOf(BF.person) >= 0;
    var hTxt = (s.status === "Working" || s.status === "Stuck" || s.status === "Done") && lg ? (ph ? fmtHs(lg).replace(/h$/, "") + "/" + fmtHs(ph) : fmtHs(lg)) : ph ? fmtHs(ph) : "";
    return '<div class="cw' + (mine ? "" : " dim") + '"><i class="d ' + d + (d === "wait" && unplanned(s) ? " ns" : "") + '" data-st="' + esc(s.id) + '">' + ST_ICON[d] + "</i>" + (s.status === "Skipped" || !hTxt ? "" : '<div class="dm' + (lg > ph && ph ? " lt" : "") + '" data-st="' + esc(s.id) + '">' + esc(hTxt) + "</div>") + "</div>";
  }
  // admin: delete a stage name from every project and template
  function purgeModal(name, after, tplId) {
    var lo = name.toLowerCase(), hit = P.stages.filter(function (x) { return x.name.toLowerCase() === lo && (!tplId || (byId(x.project_id) || {}).template_id === tplId); });
    var started = hit.filter(function (x) { return x.status !== "Pending"; }), hrsIn = hrs(P.updates.filter(function (u) { return u.kind === "work" && hit.some(function (x) { return x.id === u.stage_id; }); }));
    var tpls = P.templates.filter(function (t) { return P.tstages.some(function (x) { return x.template_id === t.id && x.name.toLowerCase() === lo; }); });
    M.modalForm('<h2>🗑 Delete stage “' + esc(name) + '”</h2><p>This removes the stage from <b>' + hit.length + " project(s)</b>" + (tplId ? "" : " and from <b>" + tpls.length + " template(s)</b>" + (tpls.length ? " (" + esc(tpls.map(function (t) { return t.name; }).join(", ")) + ")" : "")) + ".</p>" +
      (started.length ? '<div class="warnbox">' + started.length + " of them already started or done" + (hrsIn ? " · " + fmtH(hrsIn) + " written" : "") + ". They are deleted too – the written hours stay in the work history without the stage.</div>" : "") +
      '<p class="why">Use this to clean up a stage that is not needed any more. It cannot be undone.</p>', "🗑 Delete everywhere", function () {
        return rpc("pm_stage_purge", { p_name: name, p_template: tplId || null, p_templates: !tplId }).then(function (r) {
          M.toast("“" + name + "” deleted from " + ((r && r.projects) || 0) + " project(s)" + (tplId ? "" : " and " + ((r && r.templates) || 0) + " template(s)") + ".");
          if (BF.col === name) BF.col = "";
          return loadAll().then(function () { if (after) after(); });
        });
      });
    var ok = $("mh-ok"); if (ok) ok.classList.add("bad");
  }
  // tooltip on the project code: name, customer, owner, PO, deadline, stage in hand
  function projTip(p) {
    var c = cur(p), n = custName(p) || (P.cn || {})[p.customer] || "", qm = /Quotation: ([^\n]+)/.exec(p.notes || "");
    return "<b>" + esc(p.project_code) + " · " + esc(p.title || "") + "</b>" + (p.state !== "Active" ? '<div class="tst ' + (p.state === "On hold" ? "late" : "skip") + '">' + esc(stName(p.state)) + (p.hold_reason ? " – " + esc(p.hold_reason) : "") + "</div>" : "") +
      "<table>" + [["Company", n || p.customer || "-"], ["Prefix", p.customer || "-"], ["Owner", p.engineer || "-"]].concat(qm ? [["Quotation", qm[1]]] : []).concat([ ["PO", (p.po_number || "-") + (p.po_date ? " · " + M.fmtDate(p.po_date) : "")],
        ["Deadline", p.target_date ? M.fmtDate(p.target_date) + (dLeft(p) != null && live(p) ? " · " + (dLeft(p) < 0 ? -dLeft(p) + " d late" : dLeft(p) + " d left") : "") : "-"],
        ["Now", c ? c.name + ((c.owners || []).length ? " · " + c.owners.join(", ") : "") : "-"], ["Progress", (p.progress || 0) + "%"]])
        .concat(P.money && money(p) ? [["Value", money(p)]] : []).map(function (r) { return "<tr><td>" + esc(r[0]) + "</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + '</table><div class="why">Click to open</div>';
  }
  function board(el) {
    return loadAll().then(function () {
      var owners = M.uniq(P.projects.map(function (p) { return p.engineer; }).filter(Boolean)).sort().map(function (o) {
        var n = P.projects.filter(function (p) { return p.engineer === o && p.state === "Active"; }).length; return { v: o, l: o + " (" + n + " pending)" }; });
      var nSt = function (st) { return P.projects.filter(function (p) { return p.state === st; }).length; };
      var chips = '<div class="stchips" id="b-chips">' + [["Active", "⏳ Pending"], ["On hold", "⏸ Hold"], ["Completed", "✔ Delivered"], ["*", "All"]].map(function (c) {
        return '<button type="button" class="stchip' + (BF.state === c[0] ? " on" : "") + '" data-stc="' + c[0] + '">' + c[1] + " <b>" + (c[0] === "*" ? P.projects.length : nSt(c[0])) + "</b></button>"; }).join("") + "</div>";
      var custs = M.uniq(P.projects.map(function (p) { return p.customer; }).filter(Boolean)).sort().map(function (c) {
        var x = P.customers.filter(function (k) { return k.prefix === c; })[0]; return { v: c, l: c + (P.money && x ? " – " + x.company_name : "") }; });
      var tpls = P.templates.filter(function (t) { return P.projects.some(function (p) { return p.template_id === t.id; }); }).map(function (t) { return { v: t.id, l: t.name }; });
      var nowNames = M.uniq(P.projects.map(function (p) { var c = cur(p); return c ? c.name : ""; }).filter(Boolean));
      el.innerHTML = '<div class="bhead"><div><h2 style="margin:0">Status board</h2><div class="why">Hover a project code for its name and details, a dot for who / hours / dates. Click a stage name to see only projects at that stage.</div></div>' +
        '<div style="display:flex;gap:6px"><button class="btn" id="b-big" title="Bigger board for team discussion">' + (BF.big ? "⤡ Normal view" : "⛶ Full screen") + "</button>" + (canMgr() ? '<button class="btn pri" id="b-new">＋ New project</button>' : "") + "</div></div>" +
        chips + '<div class="bar bfl"><input id="b-q" placeholder="🔍 Code, name, customer, PO…" value="' + esc(BF.q) + '">' +
        sel("b-cu", custs, BF.cust, "All customers") + sel("b-pe", peopleNames(), BF.person, "👤 Anyone's work") + sel("b-ow", owners, BF.owner, "All project owners") +
        sel("b-st", [{ v: "Active", l: "Pending" }, { v: "On hold", l: "Hold" }, { v: "live", l: "Pending + Hold" }, { v: "Completed", l: "Delivered" }, { v: "Cancelled", l: "Cancelled" }, { v: "*", l: "All" }], BF.state) +
        sel("b-now", nowNames, BF.now, "Any stage in hand") + sel("b-pr", ["Urgent", "High", "Normal"], BF.prio, "Any priority") +
        (tpls.length > 1 ? sel("b-tp", tpls, BF.tpl, "All templates") : "") +
        sel("b-due", [{ v: "late", l: "⏰ Deadline passed" }, { v: "7", l: "Due in 7 days" }, { v: "30", l: "Due in 30 days" }, { v: "none", l: "No deadline" }], BF.due, "Any deadline") +
        sel("b-only", [{ v: "late", l: "⏰ Late (project or stage)" }, { v: "stuck", l: "! Stuck only" }, { v: "mine", l: "👤 Mine" }], BF.only, "All projects") +
        '<button class="btn sm" id="b-clr">✕ Clear filters</button></div>' +
        '<div class="bar"><span id="b-col" class="bcol"></span><span class="legend"><i class="d done">✔</i> done <i class="d work">●</i> working <i class="d stuck">!</i> stuck <i class="d late">⏰</i> late <i class="d wait"></i> waiting <i class="d wait ns"></i> to schedule <i class="d skip">–</i> skipped <span class="nd lg">N/A</span> not in plan · number under a dot = hours (written / planned) · hover a dot for who, dates and reasons</span></div>' +
        '<div id="b-k"></div><div class="bwrap' + (BF.big ? " big" : "") + '" id="b-t"></div>';
      document.body.classList.toggle("pm-big", BF.big);
      var ah = document.querySelector(".app-head"); if (ah) document.documentElement.style.setProperty("--pmhead", ah.offsetHeight + "px");
      var draw = function () {
        BF.q = $("b-q").value.trim().toLowerCase(); BF.owner = $("b-ow").value; BF.state = $("b-st").value; BF.only = $("b-only").value;
        BF.cust = $("b-cu").value; BF.person = $("b-pe").value; BF.now = $("b-now").value; BF.prio = $("b-pr").value; BF.tpl = $("b-tp") ? $("b-tp").value : ""; BF.due = $("b-due").value;
        var rows = P.projects.filter(function (p) {
          if (BF.state === "live" ? !live(p) : BF.state !== "*" && p.state !== BF.state) return false;
          if (BF.owner && p.engineer !== BF.owner) return false;
          if (BF.cust && p.customer !== BF.cust) return false;
          // person: projects where this person still has a stage to do
          if (BF.person && !stOf(p).some(function (x) { return open(x) && (x.owners || []).indexOf(BF.person) >= 0; })) return false;
          if (BF.prio && (p.priority || "Normal") !== BF.prio) return false;
          if (BF.tpl && p.template_id !== BF.tpl) return false;
          if (BF.now) { var c = cur(p); if (!c || c.name !== BF.now) return false; }
          if (BF.col) { var sc = stOf(p).filter(function (x) { return x.name === BF.col; })[0]; if (!sc || !(sc.status === "Working" || sc.status === "Stuck" || (cur(p) || {}).id === sc.id)) return false; }
          if (BF.due) { var dl = dLeft(p); if (BF.due === "none" ? !!p.target_date : BF.due === "late" ? !pLate(p) : !(dl != null && dl >= 0 && dl <= +BF.due)) return false; }
          if (BF.only === "late" && !(pLate(p) || stOf(p).some(sLate))) return false;
          if (BF.only === "stuck" && !stOf(p).some(function (s) { return s.status === "Stuck"; })) return false;
          if (BF.only === "mine" && p.engineer !== me() && !stOf(p).some(function (s) { return (s.owners || []).indexOf(me()) >= 0; })) return false;
          return !BF.q || [p.project_code, p.title, p.customer, custName(p), p.engineer, p.po_number].join(" ").toLowerCase().indexOf(BF.q) >= 0;
        }).sort(function (a, b) { return (a.target_date || "9999").localeCompare(b.target_date || "9999") || String(a.project_code).localeCompare(String(b.project_code), undefined, { numeric: true }); });
        var pinfo = "";
        if (BF.person) {
          var mineSt = []; rows.forEach(function (p) { stOf(p).forEach(function (x) { if (open(x) && (x.owners || []).indexOf(BF.person) >= 0) mineSt.push(x); }); });
          var left = mineSt.reduce(function (a, x) { return a + Math.max(planH(x) - loggedH(x), 0); }, 0);
          pinfo = '<span class="pinf">👤 <b>' + esc(BF.person) + "</b>: " + mineSt.length + " stage(s) to do in " + rows.length + " project(s) · <b>" + esc(fmtH(left)) + "</b> still to do" + (mineSt.filter(sLate).length ? ' · <span class="late">' + mineSt.filter(sLate).length + " late</span>" : "") + " – other people's stages are faded</span> ";
        }
        $("b-col").innerHTML = pinfo + (BF.col ? 'Showing projects at stage <b>' + esc(BF.col) + '</b> <button class="btn xs" id="b-colx">✕</button>' : "");
        if ($("b-colx")) $("b-colx").onclick = function () { BF.col = ""; draw(); };
        // stage columns: every stage name in the shown projects and their templates, in the default template order
        var cols = {}, addCol = function (n, seq) { var c = cols[n] || (cols[n] = { n: n, sum: 0, k: 0 }); c.sum += seq; c.k++; };
        rows.forEach(function (p) { stOf(p).forEach(function (s) { addCol(s.name, s.seq); }); });
        M.uniq(rows.map(function (p) { return p.template_id; }).filter(Boolean)).forEach(function (tid) { P.tstages.forEach(function (t) { if (t.template_id === tid) addCol(t.name, t.seq); }); });
        var defT = (P.templates.filter(function (t) { return t.is_default; })[0] || {}).id, defOrder = P.tstages.filter(function (t) { return t.template_id === defT; }).sort(function (a, b) { return a.seq - b.seq; }).map(function (t) { return t.name; });
        var pos = function (c) { var i = defOrder.indexOf(c.n); return i >= 0 ? i + 1 : c.sum / c.k + 0.5; };
        var cl = Object.keys(cols).map(function (k) { return cols[k]; }).sort(function (a, b) { return pos(a) - pos(b); });
        var act = rows.filter(active), stuck = P.stages.filter(function (s) { var p = byId(s.project_id); return p && active(p) && s.status === "Stuck"; });
        M.counts("b-k", [{ label: "Projects shown", value: rows.length, cls: "g1", sub: P.money ? lakh(rows.reduce(function (a, p) { return a + val(p); }, 0)) : "" },
          { label: "Late", value: rows.filter(pLate).length, cls: "g4" }, { label: "Stuck stages", value: stuck.filter(function (s) { return rows.indexOf(byId(s.project_id)) >= 0; }).length, cls: "g3" },
          { label: "Due in 7 days", value: act.filter(function (p) { var d = dLeft(p); return d != null && d >= 0 && d <= 7; }).length, cls: "g2" }]);
        if (!rows.length) { $("b-t").innerHTML = '<div class="card nodata">No projects for these filters.</div>'; return; }
        // per stage: how many of the shown projects are at it now
        var atNow = function (n) { return rows.filter(function (p) { var s = stOf(p).filter(function (x) { return x.name === n; })[0]; return s && (s.status === "Working" || s.status === "Stuck" || (active(p) && (cur(p) || {}).id === s.id)); }).length; };
        $("b-t").innerHTML = '<table class="bt"><thead><tr><th class="sc">Project</th><th class="ow">Owner</th><th class="dl">Deadline</th>' +
          cl.map(function (c) { var k = atNow(c.n); return '<th class="stc' + (BF.col === c.n ? " on" : "") + '" data-col="' + esc(c.n) + '" title="Click: only projects at ' + esc(c.n) + '"><span>' + esc(c.n) + "</span>" + (k ? '<em>' + k + "</em>" : "") +
            (P.admin ? '<button class="sdel" data-purge="' + esc(c.n) + '" title="Admin: delete “' + esc(c.n) + '” from every project and template">🗑</button>' : "") + "</th>"; }).join("") +
          '<th class="pg">%</th>' + (P.money ? '<th class="num">Value</th>' : "") + "</tr></thead><tbody>" +
          rows.map(function (p) {
            var ss = stOf(p);
            return '<tr class="' + (p.state === "On hold" ? "rh" : pLate(p) ? "rl" : "") + '"><td class="sc"><span class="pc" data-p="' + esc(p.id) + '" data-pt="' + esc(p.id) + '">' + esc(p.project_code) + "</span>" +
              ((p.customer || prioTag(p)) ? '<span class="sub">' + (p.customer ? '<span class="cpx">' + esc(p.customer) + "</span> " : "") + prioTag(p) + "</span>" : "") + "</td>" +
              '<td class="ow">' + esc(p.engineer || "-") + '</td><td class="dl">' + dueHtml(p) + "</td>" +
              cl.map(function (col) { var s = ss.filter(function (x) { return x.name === col.n; })[0]; return '<td class="dc">' + (s ? cellHtml(s) : '<span class="nd" title="Not in the plan of this project">N/A</span>') + "</td>"; }).join("") +
              '<td class="pg" title="' + (p.progress || 0) + '% done"><div class="pmini"><div style="width:' + (p.progress || 0) + '%"></div></div><span>' + (p.progress || 0) + "%</span></td>" + (P.money ? '<td class="num">' + esc(money(p)) + "</td>" : "") + "</tr>";
          }).join("") + "</tbody></table>";
      };
      $("b-q").oninput = M.debounce(draw, 150);
      $("b-chips").onclick = function (e) { var b = e.target.closest("[data-stc]"); if (!b) return; $("b-st").value = b.dataset.stc; BF.state = b.dataset.stc; board(el); };
      $("b-st").addEventListener("change", function () { document.querySelectorAll("#b-chips .stchip").forEach(function (x) { x.classList.toggle("on", x.dataset.stc === $("b-st").value); }); });
      ["b-ow", "b-st", "b-only", "b-cu", "b-pe", "b-now", "b-pr", "b-tp", "b-due"].forEach(function (id) { if ($(id)) $(id).onchange = draw; });
      $("b-clr").onclick = function () { BF = { q: "", owner: "", state: "Active", only: "", cust: "", prio: "", tpl: "", now: "", due: "", col: "", big: BF.big, person: "" }; board(el); };
      $("b-big").onclick = function () { BF.big = !BF.big; board(el); };
      if (!window.__pmEsc) { window.__pmEsc = 1; document.addEventListener("keydown", function (e) { if (e.key === "Escape" && BF.big && !document.querySelector("#mh-modal:not(.hide)")) { var bb = $("b-big"); if (bb) bb.click(); else { BF.big = false; document.body.classList.remove("pm-big"); } } }); }
      if ($("b-new")) $("b-new").onclick = function () { projectForm(null); };
      draw();
      wireTips($("b-t"));
      $("b-t").onclick = function (e) {
        var pg2 = e.target.closest("[data-purge]"); if (pg2) { e.stopPropagation(); return purgeModal(pg2.dataset.purge, function () { board(el); }); }
        var h = e.target.closest("[data-col]"); if (h) { BF.col = BF.col === h.dataset.col ? "" : h.dataset.col; return draw(); }
        var d = e.target.closest("[data-st]"); if (d) { var t = $("pm-tip"); if (t) t.classList.add("hide"); return stageModal(stById(d.dataset.st)); }
        var pc = e.target.closest("[data-p]"); if (pc) { var t2 = $("pm-tip"); if (t2) t2.classList.add("hide"); return projectModal(byId(pc.dataset.p)); }
      };
    });
  }


  /* ---------- one stage ---------- */
  function stageModal(s) {
    if (!s) return;
    var p = byId(s.project_id), ups = sUps(s), work = ups.filter(function (u) { return u.kind === "work"; }), can = canStage(s), ownerEdit = canMgr() || (p && p.engineer === me());
    var by = M.groupSum(work, function (u) { return u.person; }, function (u) { return u.hours; });
    var btn = function (a, l, cls) { return '<button class="btn ' + (cls || "") + '" data-a="' + a + '">' + l + "</button>"; };
    var acts = can && p.state === "Active" ? (s.status === "Pending" ? btn("start", "▶ Start") : "") + (open(s) ? btn("done", "✔ Stage done", "pri") : "") + (s.status === "Stuck" ? btn("unstuck", "▶ Moving again") : open(s) ? btn("stuck", "! Stuck – why?", "bad") : "") : "";
    var mg = canMgr() ? (open(s) ? btn("skip", "Skip") : btn("reopen", "Reopen")) : "";
    var lateDone = s.status === "Done" && s.plan_end && String(s.done_at || "").slice(0, 10) > s.plan_end;
    if (can && (sLate(s) || lateDone)) acts += btn("delay", s.delay_reason ? "⏰ Change why late" : "⏰ Why late?", "bad");
    M.openModal("<h2>" + esc(p.project_code) + " · " + esc(s.name) + '</h2><div class="sub"><i class="d ' + dot(s) + '">' + ST_ICON[dot(s)] + "</i> " + esc(s.status) + (sLate(s) ? ' · <span class="late">late (plan ' + esc(M.fmtDate(s.plan_end)) + ")</span>" : "") + " · " + esc(p.title) + "</div>" +
      (s.status === "Stuck" ? '<div class="warnbox"><b>Stuck:</b> ' + esc(s.stuck_reason || "") + " · since " + esc(M.fmtDateTime(s.stuck_since)) + "</div>" : "") +
      (s.delay_reason ? '<div class="warnbox"><b>Why late:</b> ' + esc(s.delay_reason) + (s.delay_at ? " · " + esc(M.fmtDateTime(s.delay_at)) : "") + "</div>" : sLate(s) ? '<div class="warnbox">⏰ Late – plan was ' + esc(M.fmtDate(s.plan_end)) + ". Please write why.</div>" : "") +
      '<div class="fgrid"><div><label>Who works on it</label>' + (ownerEdit ? '<div class="chips" id="sm-ow">' + peopleNames().map(function (n) { return '<label><input type="checkbox" value="' + esc(n) + '"' + ((s.owners || []).indexOf(n) >= 0 ? " checked" : "") + ">" + esc(n) + "</label>"; }).join("") + "</div>" : "<div>" + esc((s.owners || []).join(", ") || "-") + "</div>") + "</div>" +
      '<div><label>Planned work</label>' + (ownerEdit ? hmPick("sm-h", planH(s)) : "<div><b>" + esc(fmtH(planH(s))) + "</b></div>") +
        '<label style="margin-top:8px">Start → complete by</label>' + (ownerEdit ? '<div style="display:flex;gap:6px;align-items:center"><input type="date" id="sm-ps" value="' + esc(s.plan_start || "") + '"> → <input type="date" id="sm-pe" value="' + esc(s.plan_end || "") + '"></div>' : "<div>" + esc(M.fmtDate(s.plan_start)) + " → " + esc(M.fmtDate(s.plan_end)) + "</div>") +
      '<div class="why">' + (s.started_at ? "Started " + esc(M.fmtDateTime(s.started_at)) : "Not started") + (s.done_at ? " · done " + esc(M.fmtDateTime(s.done_at)) + " by " + esc(s.done_by || "") : "") + "</div></div></div>" +
      '<h3 style="margin:12px 0 4px">Hours: ' + fmtH(hrs(work)) + " written of " + fmtH(planH(s)) + " planned</h3>" + (by.length ? '<div class="why">' + by.map(function (x) { return esc(x.label) + " " + fmtH(x.value); }).join(" · ") + "</div>" : "") +
      '<div class="tl">' + (ups.length ? ups.slice(0, 30).map(function (u) { return '<div class="ev ' + esc(u.kind || "") + '"><div class="h">' + esc(M.fmtDate(u.u_date)) + " · <b>" + esc(u.person) + "</b>" + (M.num(u.hours) ? " · " + M.r2(u.hours) + " h" : "") + "</div><div>" + esc(u.note) + "</div></div>"; }).join("") : '<div class="why">Nothing written yet.</div>') + "</div>" +
      '<div class="err" id="sm-err"></div><div class="foot">' + acts + mg + (canLog() && p.state === "Active" ? '<button class="btn" id="sm-log">✍ Write my work</button>' : "") + (ownerEdit ? '<button class="btn" id="sm-save">Save who / plan</button>' : "") +
      '<span style="flex:1"></span><button class="btn" id="sm-p">Open project</button><button class="btn" id="sm-x">Close</button></div>', { wide: true, noFocus: true });
    var go = function (a, x) { $("sm-err").textContent = ""; return rpc("pm_stage_act", { p_stage: s.id, p_action: a, p: x || {} }).then(done(p.project_code + " · " + s.name + ": saved.")).catch(function (e) { $("sm-err").textContent = M.msg(e); }); };
    document.querySelectorAll("#mh-modalbox [data-a]").forEach(function (b) {
      b.onclick = function () {
        var a = b.dataset.a; if (a === "stuck") return stuckModal(s); if (a === "delay") return delayModal(s);
        if (a === "done") { if (sLate(s) && !s.delay_reason) return delayModal(s, true); if (!window.confirm("Is the stage “" + s.name + "” finished?")) return; }
        go(a);
      };
    });
    if ($("sm-save")) $("sm-save").onclick = function () {
      var ow = Array.prototype.map.call(document.querySelectorAll("#sm-ow input:checked"), function (x) { return x.value; });
      var ph = hmVal("sm-h");
      rpc("pm_stage_act", { p_stage: s.id, p_action: "owners", p: { owners: ow } }).then(function () { return rpc("pm_stage_act", { p_stage: s.id, p_action: "plan", p: { plan_start: $("sm-ps").value, plan_end: $("sm-pe").value, plan_hours: M.r2(ph) } }); })
        .then(done("Saved.")).catch(function (e) { $("sm-err").textContent = M.msg(e); });
    };
    if ($("sm-log")) $("sm-log").onclick = function () { logModal(p, s); };
    $("sm-p").onclick = function () { projectModal(p); };
    $("sm-x").onclick = M.closeModal;
  }
  function reasonPick(id, kind) { return sel(id, list(kind), "", "Choose a reason…") + '<input id="' + id + '-t" placeholder="or write it" style="margin-top:6px;width:100%">'; }
  function readReason(id) { return ($(id + "-t").value.trim() ? ($(id).value ? $(id).value + " – " : "") + $(id + "-t").value.trim() : $(id).value); }
  // why a stage is late; with done=true it is asked when a late stage is marked done
  function delayModal(s, done2) {
    var p = byId(s.project_id);
    M.modalForm("<h2>⏰ Why late · " + esc(p.project_code) + " · " + esc(s.name) + '</h2><p class="hint">Plan was <b>' + esc(M.fmtDate(s.plan_end)) + "</b>. Write the reason – it shows on the board and in the reports." + (done2 ? " The stage is marked done after this." : "") + "</p>" + reasonPick("dl", "stuck"),
      done2 ? "✔ Save reason and mark done" : "Save reason", function () {
        var r = readReason("dl"); if (!r) throw new Error("Choose or write the reason.");
        return rpc("pm_stage_act", { p_stage: s.id, p_action: done2 ? "done" : "delay", p: { reason: r } }).then(done(p.project_code + " · " + s.name + ": " + (done2 ? "done – late because " : "late because ") + r));
      });
  }
  function stuckModal(s) {
    var p = byId(s.project_id);
    M.modalForm("<h2>! Stuck · " + esc(p.project_code) + " · " + esc(s.name) + '</h2><p class="hint">Why can it not move? This shows on the board so everybody sees it.</p>' + reasonPick("sk", "stuck"),
      "Save – stuck", function () { var r = readReason("sk"); if (!r) throw new Error("Choose or write the reason."); return rpc("pm_stage_act", { p_stage: s.id, p_action: "stuck", p: { reason: r } }).then(done(p.project_code + ": stuck – " + r)); });
  }

  /* ---------- one project ---------- */
  function projectModal(p) {
    if (!p) return;
    var ss = stOf(p), ups = pUps(p), work = ups.filter(function (u) { return u.kind === "work"; }), mg = canMgr(), sted = mg || (canLog() && p.engineer === me());
    var btn = function (id, l, cls) { return '<button class="btn ' + (cls || "") + '" id="' + id + '">' + l + "</button>"; };
    M.openModal("<h2>" + esc(p.project_code) + " · " + esc(p.title) + "</h2>" +
      '<div class="sub">' + custHtml(p) + " · owner <b>" + esc(p.engineer || "-") + "</b> · " + esc(stName(p.state)) + (p.state === "On hold" ? " – " + esc(p.hold_reason || "") : "") + "</div>" +
      '<div class="pinfo">' + [["PO", (p.po_number || "-") + (p.po_date ? " · " + M.fmtDate(p.po_date) : "")], ["Committed", p.committed_days ? p.committed_days + " days" : "-"], ["Deadline", p.target_date ? M.fmtDate(p.target_date) : "-"],
        ["Progress", (p.progress || 0) + "%"], ["Hours", fmtH(hrs(work)) + " of " + fmtH(ss.reduce(function (a, x) { return a + (x.status === "Skipped" ? 0 : planH(x)); }, 0))], ["Template", (P.templates.filter(function (t) { return t.id === p.template_id; })[0] || {}).name || "-"]]
        .concat(P.money ? [["Value", money(p) || "-"]] : []).map(function (x) { return '<div><div class="why">' + esc(x[0]) + "</div><b>" + esc(x[1]) + "</b></div>"; }).join("") + "</div>" +
      '<div class="wrap"><table class="t stt"><thead><tr><th>#</th><th>Stage</th><th>Who</th><th class="num">Planned</th><th>Complete by</th><th>Done</th><th class="num">Written</th><th></th></tr></thead><tbody>' +
      ss.map(function (s, i) { var h = hrs(sUps(s).filter(function (u) { return u.kind === "work"; })); return '<tr data-s="' + esc(s.id) + '"><td>' + (i + 1) + '</td><td><i class="d ' + dot(s) + '">' + ST_ICON[dot(s)] + "</i> <b>" + esc(s.name) + "</b>" + (s.status === "Stuck" ? '<div class="late">' + esc(s.stuck_reason || "") + "</div>" : "") + (s.delay_reason ? '<div class="late">⏰ ' + esc(s.delay_reason) + "</div>" : "") + "</td><td>" + esc((s.owners || []).join(", ")) + '</td><td class="num">' + esc(fmtH(planH(s))) + "</td><td>" + esc(s.plan_end ? M.fmtDate(s.plan_end) : "-") + (sLate(s) ? ' <span class="late">late</span>' : "") + "</td><td>" + (s.done_at ? esc(M.fmtDate(String(s.done_at).slice(0, 10))) + (s.plan_end && String(s.done_at).slice(0, 10) > s.plan_end ? ' <span class="late">+' + Math.round((Date.parse(String(s.done_at).slice(0, 10)) - Date.parse(s.plan_end)) / 86400000) + "d</span>" : ' <span class="okc">on time</span>') : "") + '</td><td class="num' + (h > planH(s) && planH(s) ? " late" : "") + '">' + (h ? esc(fmtH(h)) : "") + '</td><td class="sact"><button class="btn sm" data-os="' + esc(s.id) + '">Open</button>' +
        (sted ? '<button class="btn xs" data-se="rename" data-sid="' + esc(s.id) + '" title="Rename">✎</button><button class="btn xs" data-se="up" data-sid="' + esc(s.id) + '" title="Move up">▲</button><button class="btn xs" data-se="down" data-sid="' + esc(s.id) + '" title="Move down">▼</button>' +
          (s.status === "Pending" ? '<button class="btn xs bad" data-se="remove" data-sid="' + esc(s.id) + '" title="Remove">✕</button>' : "") : "") + "</td></tr>"; }).join("") +
      (ss.length ? "" : '<tr><td colspan="8" class="empty">No stages yet.' + (mg ? " Choose a template below." : "") + "</td></tr>") + "</tbody></table></div>" + (sted ? '<div style="margin-top:6px"><button class="btn sm" id="pm-add">＋ Add stage</button> <span class="why">Add, rename, move or remove stages for this project only.</span></div>' : "") +
      '<h3 style="margin:14px 0 4px">History</h3><div class="tl">' + (ups.length ? ups.slice(0, 40).map(function (u) { var s = stById(u.stage_id); return '<div class="ev ' + esc(u.kind || "") + '"><div class="h">' + esc(M.fmtDate(u.u_date)) + " · <b>" + esc(u.person) + "</b>" + (s ? " · " + esc(s.name) : "") + (M.num(u.hours) ? " · " + M.r2(u.hours) + " h" : "") + "</div><div>" + esc(u.note) + "</div></div>"; }).join("") : '<div class="why">No history yet.</div>') + "</div>" +
      '<div class="err" id="pm-err"></div><div class="foot">' + (mg ? btn("pm-ed", "✎ Edit details") + (p.state === "Active" ? btn("pm-hold", "⏸ Put on hold") + btn("pm-done", "✔ Delivered", "pri") : p.state === "On hold" ? btn("pm-res", "▶ Resume", "pri") : btn("pm-res", "▶ Make active again")) + (p.state !== "Cancelled" ? btn("pm-can", "Cancel project", "bad") : "") + btn("pm-tpl", "Stages from template") : "") +
      (canLog() && p.state === "Active" ? btn("pm-log", "✍ Write my work") : "") + '<span style="flex:1"></span><button class="btn" id="pm-x">Close</button></div>', { wide: true, noFocus: true });
    $("pm-x").onclick = M.closeModal;
    document.querySelectorAll("#mh-modalbox [data-os]").forEach(function (b) { b.onclick = function () { stageModal(stById(b.dataset.os)); }; });
    var edit = function (a, x) { return rpc("pm_stage_edit", { p_project: p.id, p_action: a, p: x }).then(function () { return loadAll(); }).then(function () { projectModal(byId(p.id)); }).catch(function (e) { M.toast(M.msg(e), true); }); };
    document.querySelectorAll("#mh-modalbox [data-se]").forEach(function (b) {
      b.onclick = function () {
        var a = b.dataset.se, st2 = stById(b.dataset.sid);
        if (a === "rename") { var n = (window.prompt("Stage name:", st2.name) || "").trim(); if (n && n !== st2.name) edit("rename", { stage_id: st2.id, name: n }); return; }
        if (a === "remove" && !window.confirm("Remove the stage “" + st2.name + "” from " + p.project_code + "?")) return;
        edit(a, { stage_id: st2.id });
      };
    });
    if ($("pm-add")) $("pm-add").onclick = function () {
      M.modalForm("<h2>＋ Add stage · " + esc(p.project_code) + '</h2><div class="fgrid"><div class="full"><label for="as-n">Stage name <span class="req">*</span></label><input id="as-n" list="as-dl" placeholder="e.g. Second customer trial"><datalist id="as-dl">' +
        M.uniq(P.tstages.map(function (t) { return t.name; }).concat(P.stages.map(function (x) { return x.name; }))).map(function (n) { return '<option value="' + esc(n) + '">'; }).join("") + "</datalist></div>" +
        '<div><label for="as-a">Put it after</label>' + sel("as-a", [{ v: 0, l: "(at the start)" }].concat(ss.map(function (x, i) { return { v: x.seq, l: (i + 1) + ". " + x.name }; })), ss.length ? ss[ss.length - 1].seq : 0) + "</div>" +
        '<div><label>Planned work</label>' + hmPick("as-d", 8) + '</div><div><label for="as-e">Complete by (optional)</label><input id="as-e" type="date"></div></div>',
        "＋ Add stage", function () {
          var n = $("as-n").value.trim(); if (!n) throw new Error("Enter the stage name.");
          var ah = hmVal("as-d"); if (!(ah > 0)) throw new Error("Set the planned work with the ▲▼ buttons.");
          return rpc("pm_stage_edit", { p_project: p.id, p_action: "add", p: { name: n, after_seq: $("as-a").value, hours: M.r2(ah), plan_end: $("as-e").value } })
            .then(function () { return loadAll(); }).then(function () { M.toast("Stage added."); projectModal(byId(p.id)); return false; });
        });
    };
    var st = function (s2, r) { return rpc("pm_project_state", { p_project: p.id, p_state: s2, p_reason: r || null }).then(done(p.project_code + ": " + s2 + ".")).catch(function (e) { $("pm-err").textContent = M.msg(e); }); };
    if ($("pm-ed")) $("pm-ed").onclick = function () { projectForm(p); };
    if ($("pm-hold")) $("pm-hold").onclick = function () { M.modalForm("<h2>⏸ On hold · " + esc(p.project_code) + '</h2><p class="hint">Why is the project on hold?</p>' + reasonPick("hr", "hold"), "Put on hold", function () { var r = readReason("hr"); if (!r) throw new Error("Choose or write the reason."); return rpc("pm_project_state", { p_project: p.id, p_state: "On hold", p_reason: r }).then(done(p.project_code + " on hold.")); }); };
    if ($("pm-res")) $("pm-res").onclick = function () { st("Active"); };
    if ($("pm-done")) $("pm-done").onclick = function () { if (window.confirm("Mark " + p.project_code + " as delivered?")) st("Completed"); };
    if ($("pm-can")) $("pm-can").onclick = function () { var r = window.prompt("Why is " + p.project_code + " cancelled?"); if (r) st("Cancelled", r); };
    if ($("pm-log")) $("pm-log").onclick = function () { logModal(p, cur(p)); };
    if ($("pm-tpl")) $("pm-tpl").onclick = function () {
      M.modalForm("<h2>Stages from a template · " + esc(p.project_code) + '</h2><p class="hint">Stages that are still waiting are replaced; stages already started or done stay.</p><label>Template</label>' + sel("pt-t", P.templates.filter(function (t) { return t.active; }).map(function (t) { return { v: t.id, l: t.name }; }), p.template_id) +
        '<label style="margin-top:8px;display:block">Committed days (plan fits inside)</label><input id="pt-d" type="number" min="1" value="' + esc(p.committed_days || "") + '">', "Make stages",
        function () { return rpc("pm_project_template", { p_project: p.id, p_template: $("pt-t").value, p_days: +$("pt-d").value || null }).then(done("Stages made.")); });
    };
  }

  /* ---------- new / edit project (management) ---------- */
  function projectForm(p) {
    var r = p || {}, v = p ? P.values[p.id] || {} : {}, s = P.settings || {};
    var next = s.project_prefix ? s.project_prefix + String(s.project_next).padStart(s.project_pad || 1, "0") : "";
    var cust = P.customers.length ? P.customers.filter(function (c) { return c.status !== "Inactive" || c.id === r.customer_id; }).map(function (c) { return { v: c.id, l: c.prefix + (P.money ? " – " + c.company_name : "") }; }) : [];
    M.modalForm("<h2>" + (p ? "Edit " + esc(p.project_code) : "＋ New project") + "</h2>" +
      '<div class="fgrid">' + (p ? "" : '<div><label for="pf-code">Project code</label><input id="pf-code" placeholder="' + esc(next ? "empty = next: " + next : "e.g. MH0618") + '" style="text-transform:uppercase"><div class="why">Type the code you gave (e.g. MH0618), or leave it empty for the next one in the series.</div></div>') +
      '<div class="' + (p ? "full" : "") + '"><label for="pf-t">Project name <span class="req">*</span></label><input id="pf-t" value="' + esc(r.title || "") + '" placeholder="e.g. TC51 Toggle fixture"></div>' +
      '<div><label for="pf-c">Customer</label>' + (cust.length ? sel("pf-c", cust, r.customer_id, "Select…") : '<input id="pf-c" value="' + esc(r.customer || "") + '" placeholder="prefix">') + "</div>" +
      '<div><label for="pf-o">Owner (who takes care) <span class="req">*</span></label>' + sel("pf-o", peopleNames(), r.engineer || "", "Select…") + "</div>" +
      '<div><label for="pf-pn">PO number</label><input id="pf-pn" value="' + esc(r.po_number || "") + '"></div><div><label for="pf-pd">PO date</label><input id="pf-pd" type="date" value="' + esc(r.po_date || today()) + '"></div>' +
      '<div class="full"><label>Committed to the customer</label><div class="dchips">' + DAYS.map(function (d) { return '<button type="button" class="btn sm" data-d="' + d + '">' + d + " days</button>"; }).join("") +
        '<input id="pf-d" type="number" min="1" style="width:90px" value="' + esc(r.committed_days || "") + '" placeholder="days"> <span id="pf-dl" class="why"></span></div></div>' +
      '<div><label for="pf-tp">Stage template</label>' + sel("pf-tp", P.templates.filter(function (t) { return t.active; }).map(function (t) { return { v: t.id, l: t.name + (t.is_default ? " ⭐" : "") }; }), r.template_id || (P.templates.filter(function (t) { return t.is_default; })[0] || {}).id) + "</div>" +
      '<div><label for="pf-pr">Priority</label>' + sel("pf-pr", PRIO, r.priority || "Normal") + "</div>" +
      (P.money ? '<div><label for="pf-v">Order value</label><div style="display:flex;gap:6px"><input id="pf-v" type="number" min="0" value="' + esc(v.po_value || "") + '">' + sel("pf-cu", ["INR", "USD"], v.po_currency || "INR") + "</div></div>" : "") +
      '<div class="full"><label for="pf-n">Notes</label><input id="pf-n" value="' + esc(r.notes || "") + '"></div></div>',
      p ? "Save" : "＋ Create project", function () {
        var o = { id: p ? p.id : "", project_code: $("pf-code") ? $("pf-code").value.trim().toUpperCase() : "", title: $("pf-t").value.trim(), engineer: $("pf-o").value, po_number: $("pf-pn").value.trim(), po_date: $("pf-pd").value, committed_days: $("pf-d").value, template_id: $("pf-tp").value, priority: $("pf-pr").value, notes: $("pf-n").value.trim() };
        if (cust.length) o.customer_id = $("pf-c").value; else o.customer = $("pf-c").value.trim();
        if (P.money) { o.po_value = $("pf-v").value; o.po_currency = $("pf-cu").value; }
        if (!o.title) throw new Error("Enter the project name."); if (!o.engineer) throw new Error("Choose the owner."); if (!o.committed_days) throw new Error("Choose the committed days (deadline).");
        return rpc("pm_project_save", { p: o }).then(function (x) { M.closeModal(); M.toast((p ? "Saved " : "Created ") + x.project_code + "."); return A.show(A.cur, true); });
      }, { wide: true });
    var dl = function () { var d = +$("pf-d").value, pd = $("pf-pd").value || today(); $("pf-dl").textContent = d > 0 ? "→ deadline " + M.fmtDate(M.ymd(new Date(Date.parse(pd) + d * 86400000))) : ""; };
    document.querySelectorAll(".dchips [data-d]").forEach(function (b) { b.onclick = function () { $("pf-d").value = b.dataset.d; dl(); }; });
    $("pf-d").oninput = dl; $("pf-pd").onchange = dl; dl();
  }

  /* ======================= ✍ My work ======================= */
  function logHtml(px) {
    return '<div class="fgrid lgrid"><div><label for="' + px + 'p">Project</label><select id="' + px + 'p"></select></div><div><label for="' + px + 's">Stage</label><select id="' + px + 's"></select></div>' +
      '<div class="full"><label>Hours</label><div class="hchips">' + [0.5, 1, 2, 3, 4, 6, 8].map(function (h) { return '<button type="button" class="btn sm" data-h="' + h + '">' + h + " h</button>"; }).join("") + hmPick(px + "h", 0, 16) + "</div></div>" +
      '<div class="full"><label for="' + px + 'n">What did you do? (one line)</label><input id="' + px + 'n" placeholder="e.g. 3D model of pin plate done, sent drawing for approval"></div>' +
      '<div class="full lopts"><label><input type="checkbox" id="' + px + 'd"> ✔ This stage is finished</label><label><input type="checkbox" id="' + px + 'k"> ! I am stuck</label>' +
      '<label class="why">Date <input type="date" id="' + px + 'u" value="' + today() + '" max="' + today() + '"></label></div>' +
      '<div class="full hide" id="' + px + 'kr">' + reasonPick(px + "r", "stuck") + "</div></div>";
  }
  function wireLog(px, p0, s0) {
    var mine = function (p) { return p.engineer === me() || stOf(p).some(function (s) { return open(s) && (s.owners || []).indexOf(me()) >= 0; }); };
    var ps = P.projects.filter(active).sort(function (a, b) { return (mine(b) ? 1 : 0) - (mine(a) ? 1 : 0) || String(a.project_code).localeCompare(String(b.project_code), undefined, { numeric: true }); });
    $(px + "p").innerHTML = '<option value="">Select…</option>' + ps.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.project_code + " · " + p.title) + (mine(p) ? " ★" : "") + "</option>"; }).join("");
    var fillS = function (sid) {
      var p = byId($(px + "p").value), ss = p ? stOf(p).filter(open) : [], c = p ? cur(p) : null;
      $(px + "s").innerHTML = ss.length ? ss.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + " · " + esc(s.status === "Pending" ? "waiting" : s.status.toLowerCase()) + ((s.owners || []).indexOf(me()) >= 0 ? " ★" : "") + "</option>"; }).join("") : '<option value="">No open stage</option>';
      var pick = sid || (ss.filter(function (s) { return (s.owners || []).indexOf(me()) >= 0 && (s.status === "Working" || s.status === "Stuck"); })[0] || c || {}).id; if (pick) $(px + "s").value = pick;
    };
    $(px + "p").onchange = function () { fillS(); };
    if (p0) { $(px + "p").value = p0.id; fillS(s0 && s0.id); }
    document.querySelectorAll("[data-h]").forEach(function (b) { if (b.closest(".hchips") && b.closest(".hchips").contains($(px + "h"))) b.onclick = function () { hmSet(px + "h", +b.dataset.h); }; });
    $(px + "k").onchange = function () { $(px + "kr").classList.toggle("hide", !this.checked); if (this.checked) $(px + "d").checked = false; };
    $(px + "d").onchange = function () { if (this.checked) { $(px + "k").checked = false; $(px + "kr").classList.add("hide"); } };
  }
  function readLog(px) {
    var o = { stage_id: $(px + "s").value, hours: hmVal(px + "h"), note: $(px + "n").value.trim(), done: $(px + "d").checked, u_date: $(px + "u").value };
    if (!$(px + "p").value) throw new Error("Choose the project."); if (!o.stage_id) throw new Error("Choose the stage.");
    if ($(px + "k").checked) { o.stuck = readReason(px + "r"); if (!o.stuck) throw new Error("Choose or write why you are stuck."); }
    if (!(M.num(o.hours) > 0) && !o.done && !o.stuck) throw new Error("Write the hours you worked.");
    if (!o.note) throw new Error("Write in one line what you did.");
    return o;
  }
  function logModal(p, s) {
    M.modalForm("<h2>✍ Write my work</h2>" + logHtml("lm-"), "Save", function () { return rpc("pm_log", { p: readLog("lm-") }).then(done("Saved – thank you.")); }, { wide: true });
    wireLog("lm-", p, s);
  }
  // my numbers: stages done, on time, delay, hours (last N days)
  function perf(name, days) {
    var from = M.ymd(new Date(Date.now() - days * 86400000));
    var dn = P.stages.filter(function (s) { return s.status === "Done" && s.done_by === name && String(s.done_at || "").slice(0, 10) >= from && s.done_by !== "start of PMS"; });
    var ot = dn.filter(function (s) { return !s.plan_end || String(s.done_at).slice(0, 10) <= s.plan_end; });
    var late = dn.filter(function (s) { return s.plan_end && String(s.done_at).slice(0, 10) > s.plan_end; });
    var delay = late.length ? M.r2(late.reduce(function (a, s) { return a + (Date.parse(String(s.done_at).slice(0, 10)) - Date.parse(s.plan_end)) / 86400000; }, 0) / late.length) : 0;
    var h = hrs(P.updates.filter(function (u) { return u.person === name && u.kind === "work" && u.u_date >= from; }));
    var own = P.projects.filter(function (p) { return p.engineer === name; });
    var del = own.filter(function (p) { return p.state === "Completed" && String(p.delivered_date || p.completed_at || "").slice(0, 10) >= from; });
    var delOk = del.filter(function (p) { return !p.target_date || String(p.delivered_date || "").slice(0, 10) <= p.target_date; });
    var openSt = P.stages.filter(function (s) { return nowSt(s) && (s.owners || []).indexOf(name) >= 0; });
    return { name: name, done: dn.length, onTime: dn.length ? Math.round(ot.length * 100 / dn.length) : null, delay: delay, hours: h,
      owned: own.filter(active).length, openSt: openSt.length,
      // planned hours still to do on every open stage of the person (all running projects), shared when a stage has 2+ people
      loadH: M.r2(P.stages.filter(function (s) { var p = byId(s.project_id); return p && active(p) && open(s) && (s.owners || []).indexOf(name) >= 0; })
        .reduce(function (a, s) { return a + Math.max(planH(s) - loggedH(s), 0) / Math.max((s.owners || []).length, 1); }, 0)), stuck: openSt.filter(function (s) { return s.status === "Stuck"; }).length, lateSt: openSt.filter(sLate).length,
      delivered: del.length, delOnTime: del.length ? Math.round(delOk.length * 100 / del.length) : null };
  }
  function myWork(el) {
    return loadAll().then(function () {
      var nm = me(), mySt = P.stages.filter(function (s) { return (nowSt(s) || sLate(s) && byId(s.project_id) && active(byId(s.project_id))) && (s.owners || []).indexOf(nm) >= 0; })
        .sort(function (a, b) { return (a.plan_end || "9").localeCompare(b.plan_end || "9"); });
      var myP = P.projects.filter(function (p) { return live(p) && p.engineer === nm; });
      el.innerHTML = '<div class="mgrid"><div>' +
        (canLog() ? '<div class="card"><h3 style="margin-top:0">✍ What did you do today?</h3>' + logHtml("lg-") + '<div class="err" id="lg-err"></div><div class="foot"><button class="btn pri" id="lg-go">Save</button></div></div>' : "") +
        '<div class="card gap"><h3 style="margin-top:0">My stages now (' + mySt.length + ")</h3>" + (mySt.length ? '<div class="mylist">' + mySt.map(function (s) {
          var p = byId(s.project_id);
          return '<div class="myrow" data-st="' + esc(s.id) + '"><i class="d ' + dot(s) + '">' + ST_ICON[dot(s)] + "</i><div><b>" + esc(p.project_code) + "</b> · " + esc(s.name) + '<div class="why">' + esc(p.title) + " · plan " + esc(s.plan_end ? M.fmtDate(s.plan_end) : "-") + (sLate(s) ? ' <span class="late">late</span>' : "") + (s.status === "Stuck" ? ' · <span class="late">stuck: ' + esc(s.stuck_reason || "") + "</span>" : "") + "</div></div></div>";
        }).join("") + "</div>" : '<div class="why">No open stage with your name. 👍</div>') + "</div>" +
        '<div class="card gap"><h3 style="margin-top:0">Projects I own (' + myP.length + ')</h3><div id="my-p"></div></div></div>' +
        '<div><div class="card"><h3 style="margin-top:0">📈 My performance</h3><div class="why">Your own numbers – to see what is going well and what can be better. ' + sel("my-per", [{ v: 30, l: "Last 30 days" }, { v: 90, l: "Last 90 days" }, { v: 365, l: "Last year" }], 30) + '</div><div id="my-perf"></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">👥 Team load</h3><div class="why">Pending projects and open stages per person.</div><div id="my-team"></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">My last entries</h3><div id="my-last"></div></div></div></div>';
      if (canLog()) {
        wireLog("lg-", null, null);
        $("lg-go").onclick = function () {
          var b = this, o; $("lg-err").textContent = "";
          try { o = readLog("lg-"); } catch (e) { $("lg-err").textContent = M.msg(e); return; }
          b.disabled = true; rpc("pm_log", { p: o }).then(function () { M.toast("Saved – thank you."); return A.show(A.cur, true); }).catch(function (e) { $("lg-err").textContent = M.msg(e); b.disabled = false; });
        };
      }
      el.querySelectorAll(".myrow").forEach(function (r) { r.onclick = function () { stageModal(stById(r.dataset.st)); }; });
      M.table($("my-p"), { rows: myP, empty: "You do not own a running project.", columns: [
        { key: "project_code", label: "Project", fmt: function (p) { return '<span class="pc" data-p="' + esc(p.id) + '" data-pt="' + esc(p.id) + '">' + esc(p.project_code) + "</span> " + prioTag(p) + '<div class="why">' + esc(p.title) + "</div>"; } },
        { key: "cur", label: "Now at", fmt: function (p) { var c = cur(p); return c ? '<i class="d ' + dot(c) + '">' + ST_ICON[dot(c)] + "</i> " + esc(c.name) : "-"; } },
        { key: "progress", label: "Progress", fmt: progBar }, { key: "target_date", label: "Deadline", fmt: dueHtml }] });
      $("my-p").addEventListener("click", function (e) { var pc = e.target.closest("[data-p]"); if (pc) projectModal(byId(pc.dataset.p)); });
      var drawPerf = function () {
        var x = perf(nm, +$("my-per").value), team = peopleNames().map(function (n) { return perf(n, +$("my-per").value); }).filter(function (t) { return t.done || t.hours || t.owned; });
        var avg = function (k) { var l = team.filter(function (t) { return t[k] != null; }); return l.length ? M.r2(l.reduce(function (a, t) { return a + t[k]; }, 0) / l.length) : null; };
        M.counts("my-perf", [{ label: "Stages finished", value: x.done, cls: "g2", sub: "team avg " + (avg("done") == null ? "-" : avg("done")) }, { label: "On time", value: x.onTime == null ? "-" : x.onTime + "%", cls: "g1", sub: "team avg " + (avg("onTime") == null ? "-" : avg("onTime") + "%") },
          { label: "Avg delay when late", value: x.delay ? x.delay + " d" : "0 d", cls: "g4" }, { label: "Hours written", value: x.hours + " h", cls: "g5", sub: "team avg " + (avg("hours") == null ? "-" : avg("hours") + " h") },
          { label: "Projects delivered", value: x.delivered, cls: "g6", sub: x.delOnTime == null ? "" : x.delOnTime + "% on time" }, { label: "Stages in hand now", value: x.openSt, cls: "g3", sub: (x.lateSt ? x.lateSt + " late · " : "") + (x.stuck ? x.stuck + " stuck" : "") }]);
      };
      $("my-per").onchange = drawPerf; drawPerf();
      var tl = peopleNames().map(function (n) { return perf(n, 30); }).filter(function (t) { return t.owned || t.openSt; });
      M.table($("my-team"), { rows: tl, empty: "No running work.", columns: [{ key: "name", label: "Person", fmt: function (t) { return "<b>" + esc(t.name) + "</b>" + (t.name === nm ? " (you)" : ""); } },
        { key: "owned", label: "Projects owned", num: true, fmt: function (t) { return ownN(t.name, t.owned); } }, { key: "openSt", label: "Stages in hand", num: true }, { key: "loadH", label: "Hours still to do", num: true, fmt: function (t) { return t.loadH ? esc(fmtH(t.loadH)) : "-"; } }, { key: "lateSt", label: "Late", num: true, fmt: function (t) { return t.lateSt ? '<span class="late">' + t.lateSt + "</span>" : "0"; } }] });
      if (!$("my-team").__tips) { $("my-team").__tips = 1; wireTips($("my-team")); }
      var last = P.updates.filter(function (u) { return u.person === nm && u.kind === "work"; }).slice(0, 10);
      M.table($("my-last"), { rows: last, empty: "Nothing written yet.", columns: [{ key: "u_date", label: "Date", fmt: function (u) { return esc(M.fmtDate(u.u_date)); } },
        { key: "p", label: "Project · stage", fmt: function (u) { var p = byId(u.project_id), s = stById(u.stage_id); return esc((p ? p.project_code : "") + (s ? " · " + s.name : "")); } },
        { key: "hours", label: "h", num: true }, { key: "note", label: "What" }] });
    });
  }

  /* ======================= Dashboard ======================= */
  function dash(el) {
    return loadAll().then(function () {
      var act = P.projects.filter(active), hold = P.projects.filter(function (p) { return p.state === "On hold"; }), late = act.filter(pLate);
      var soon = act.filter(function (p) { var d = dLeft(p); return d != null && d >= 0 && d <= 7; });
      var stuck = P.stages.filter(function (s) { var p = byId(s.project_id); return p && active(p) && s.status === "Stuck"; });
      var m = today().slice(0, 7), doneM = P.projects.filter(function (p) { return p.state === "Completed" && String(p.delivered_date || "").slice(0, 7) === m; });
      var okM = doneM.filter(function (p) { return !p.target_date || p.delivered_date <= p.target_date; });
      var sum = function (l) { return l.reduce(function (a, p) { return a + val(p); }, 0); };
      var card = function (id, h, wide) { return '<div class="card' + (wide ? " dwide" : "") + '"><h3>' + h + '</h3><div id="' + id + '"></div></div>'; };
      el.innerHTML = '<div id="d-k"></div><div class="grid dgrid">' +
        card("d-state", "All projects – status") + card("d-own", "Pending projects per owner") + card("d-cust", "Pending projects per customer") +
        card("d-stage", "Pending – where are they now?") + card("d-plan", "Pending – planned or still to schedule") + card("d-due", "Pending – deadline") +
        (P.money ? card("d-val", "Pending value per customer") : "") + card("d-load", "Open stages per person") + card("d-hrs", "Hours this month per person") +
        card("d-why", "Why things get stuck / late (last 90 days)") + card("d-hold", "On hold – reasons") + card("d-po", "Projects per PO month (last 12 months)", true) + "</div>" +
        (P.money ? '<div class="card gap"><h3 style="margin-top:0">👤 Per person – who handles how much <span class="why">(admin only)</span></h3><div class="grid dgrid">' +
          card("dp-val", "Pending value per owner") + card("dp-allv", "Total order value per owner (all projects)") + card("dp-cust", "Customers handled now per owner") +
          card("dp-del", "Projects delivered per owner") + card("dp-ot", "On-time delivery per owner") + card("dp-avg", "Average order value per owner") + "</div>" +
          '<div class="bar" style="margin-top:12px"><b>One person:</b> ' + sel("dp-who", M.uniq(P.projects.map(function (p) { return p.engineer; }).filter(Boolean)), "", "Choose a project owner") + '</div><div class="grid dgrid" id="dp-one"></div></div>' : "");
      M.counts("d-k", [{ label: "Pending projects", value: act.length, cls: "g1", sub: P.money ? lakh(sum(act)) : "" }, { label: "On hold", value: hold.length, cls: "g3", sub: P.money ? lakh(sum(hold)) : "" },
        { label: "Late", value: late.length, cls: "g4", sub: P.money && late.length ? lakh(sum(late)) : "" }, { label: "Due in 7 days", value: soon.length, cls: "g2" },
        { label: "Stuck stages", value: stuck.length, cls: "g4" }, { label: "Completed this month", value: doneM.length, cls: "g6", sub: doneM.length ? okM.length + " on time" : "" }]);
      var plist = function (title, l) { listModal(title, l); };
      // every slice: hover = the first projects in it, click = the full list
      var codes = function (l) { var x = l.slice(0, 12).map(function (p) { return esc(p.project_code); }).join(", "); return '<div class="why" style="max-width:260px">' + x + (l.length > 12 ? " …" : "") + "</div>"; };
      var donut = function (id, list, keyFn, title, o) {
        o = o || {}; var groups = {};
        list.forEach(function (p) { var k = keyFn(p); (groups[k] = groups[k] || []).push(p); });
        var items = Object.keys(groups).map(function (k) { return { label: k, value: o.value ? groups[k].reduce(function (a, p) { return a + o.value(p); }, 0) : groups[k].length }; }).sort(function (a, b) { return o.order ? o.order.indexOf(a.label) - o.order.indexOf(b.label) : b.value - a.value; });
        M.pie(id, items, { donut: true, top: o.top || 8, colors: o.colors, fmt: o.fmt, centerLabel: o.center || "projects", center: o.value ? null : list.length,
          tip: function (l) { return groups[l] ? codes(groups[l]) : ""; }, onClick: function (l) { if (groups[l]) plist(title + ": " + l, groups[l]); } });
      };
      var cLabel = function (p) { return (P.cn || {})[p.customer] || custName(p) || p.customer || "(no customer)"; };
      var curName = function (p) { var c = cur(p); return c ? c.name : "(no stage)"; };
      donut("d-state", P.projects.filter(function (p) { return p.state !== "Cancelled"; }), function (p) { return stName(p.state); }, "Status",
        { order: ["Pending", "Hold", "Delivered"], colors: { Pending: "#2563eb", Hold: "#f59e0b", Delivered: "#16a34a" } });
      donut("d-own", act, function (p) { return p.engineer || "(no owner)"; }, "Owner");
      donut("d-cust", act, cLabel, "Customer");
      donut("d-stage", act, curName, "Now at");
      donut("d-plan", act, function (p) { var ss = stOf(p).filter(open); return !ss.length ? "Nothing open" : ss.every(unplanned) ? "To schedule" : ss.some(unplanned) ? "Partly planned" : "Planned"; }, "Plan",
        { colors: { "To schedule": "#94a3b8", "Partly planned": "#f59e0b", Planned: "#16a34a", "Nothing open": "#0ea5e9" } });
      donut("d-due", act, function (p) { var d = dLeft(p); return !p.target_date ? "No deadline yet" : d < 0 ? "Late" : d <= 7 ? "Due in 7 days" : "Later"; }, "Deadline",
        { order: ["Late", "Due in 7 days", "Later", "No deadline yet"], colors: { Late: "#dc2626", "Due in 7 days": "#f59e0b", Later: "#16a34a", "No deadline yet": "#94a3b8" } });
      if (P.money) donut("d-val", act.filter(function (p) { return val(p) > 0; }), cLabel, "Value", { value: val, fmt: lakh, center: "pending value" });
      var openSt = P.stages.filter(function (s) { return nowSt(s) && !unplanned(s); }), per = {};
      openSt.forEach(function (s) { (s.owners || []).forEach(function (o) { per[o] = (per[o] || 0) + 1; }); });
      M.pie("d-load", Object.keys(per).map(function (k) { return { label: k, value: per[k] }; }).sort(function (a, b) { return b.value - a.value; }), { donut: true, centerLabel: "stages" });
      var mu = P.updates.filter(function (u) { return u.kind === "work" && String(u.u_date).slice(0, 7) === m; });
      M.pie("d-hrs", M.groupSum(mu, function (u) { return u.person; }, function (u) { return u.hours; }), { donut: true, centerLabel: "hours", fmt: function (v) { return M.r2(v) + " h"; } });
      var from = M.ymd(new Date(Date.now() - 90 * 86400000)), why = P.updates.filter(function (u) { return u.kind === "stuck" && u.u_date >= from; });
      M.pie("d-why", M.groupSum(why, function (u) { return String(u.note || "").split(" – ")[0]; }), { donut: true, centerLabel: "times" });
      M.pie("d-hold", M.groupSum(hold, function (p) { return String(p.hold_reason || "").split(" – ")[0] || "-"; }), { donut: true, centerLabel: "on hold", onClick: function (l) { plist("On hold: " + l, hold.filter(function (p) { return (String(p.hold_reason || "").split(" – ")[0] || "-") === l; })); } });
      if (P.money) {
        var owners = M.uniq(P.projects.map(function (p) { return p.engineer || "(no owner)"; }));
        var ofP = function (o, l) { return l.filter(function (p) { return (p.engineer || "(no owner)") === o; }); };
        var dlv = P.projects.filter(function (p) { return p.state === "Completed"; });
        donut("dp-val", act.filter(function (p) { return val(p) > 0; }), function (p) { return p.engineer || "(no owner)"; }, "Pending value", { value: val, fmt: lakh, center: "pending value" });
        donut("dp-allv", P.projects.filter(function (p) { return p.state !== "Cancelled" && val(p) > 0; }), function (p) { return p.engineer || "(no owner)"; }, "Order value", { value: val, fmt: lakh, center: "order value" });
        var cust = owners.map(function (o) { return { label: o, value: M.uniq(ofP(o, act).map(function (p) { return p.customer || "-"; })).length }; }).sort(function (a, b) { return b.value - a.value; });
        M.pie("dp-cust", cust, { donut: true, centerLabel: "customers", tip: function (l) { return '<div class="why" style="max-width:260px">' + esc(M.uniq(ofP(l, act).map(cLabel)).join(", ")) + "</div>"; } });
        donut("dp-del", dlv, function (p) { return p.engineer || "(no owner)"; }, "Delivered");
        // on time = delivered on or before the deadline; projects without a deadline are not counted
        var ot = owners.map(function (o) { var d = ofP(o, dlv).filter(function (p) { return p.target_date && p.delivered_date; }); return { label: o, n: d.length, value: d.length ? Math.round(d.filter(function (p) { return p.delivered_date <= p.target_date; }).length * 100 / d.length) : 0 }; }).filter(function (x) { return x.n; });
        if (ot.length) M.bars("dp-ot", ot, { noPct: true, fmt: function (v) { return v + "%"; }, tip: function (l, it) { return '<div class="why">' + it.n + " delivered with a deadline</div>"; } });
        else $("dp-ot").innerHTML = '<div class="nodata">No data yet – it starts when delivered projects have a deadline.</div>';
        var avg = owners.map(function (o) { var l = ofP(o, P.projects).filter(function (p) { return val(p) > 0; }); return { label: o, value: l.length ? Math.round(l.reduce(function (a, p) { return a + val(p); }, 0) / l.length) : 0 }; }).sort(function (a, b) { return b.value - a.value; });
        M.bars("dp-avg", avg, { noPct: true, fmt: lakh });
        var one = function () {
          var o = $("dp-who").value, box = $("dp-one");
          if (!o) { box.innerHTML = '<div class="why">Choose a person to see their projects by customer, status and stage.</div>'; return; }
          var mine = ofP(o, P.projects), mineAct = ofP(o, act);
          box.innerHTML = card("dpo-st", o + " – all projects by status") + card("dpo-cust", o + " – pending projects per customer") + card("dpo-cv", o + " – pending value per customer") + card("dpo-stage", o + " – pending: where are they now?");
          donut("dpo-st", mine.filter(function (p) { return p.state !== "Cancelled"; }), function (p) { return stName(p.state); }, o, { order: ["Pending", "Hold", "Delivered"], colors: { Pending: "#2563eb", Hold: "#f59e0b", Delivered: "#16a34a" } });
          donut("dpo-cust", mineAct, cLabel, o + " · customer");
          donut("dpo-cv", mineAct.filter(function (p) { return val(p) > 0; }), cLabel, o + " · value", { value: val, fmt: lakh, center: "pending value" });
          donut("dpo-stage", mineAct, curName, o + " · now at");
        };
        $("dp-who").onchange = one; one();
      }
      // projects per PO month (bars: a time line reads better as bars)
      var mons = []; for (var i = 11; i >= 0; i--) { var d0 = new Date(); d0.setDate(1); d0.setMonth(d0.getMonth() - i); mons.push(M.ymd(d0).slice(0, 7)); }
      var byM = {}; P.projects.forEach(function (p) { var k = String(p.po_date || "").slice(0, 7); if (mons.indexOf(k) >= 0) (byM[k] = byM[k] || []).push(p); });
      M.bars("d-po", mons.map(function (k) { return { label: M.monthLabel(k + "-01"), value: (byM[k] || []).length, k: k }; }), { top: 12, noPct: true,
        onClick: function (l, it) { plist("PO month " + l, byM[it.k] || []); }, tip: function (l, it) { return codes(byM[it.k] || []); } });
    });
  }
  function projTable(box, rows, empty) {
    M.table(box, { rows: rows, empty: empty || "No projects.", columns: [
      { key: "project_code", label: "Project", fmt: function (p) { return '<span class="pc" data-p="' + esc(p.id) + '">' + esc(p.project_code) + "</span> " + prioTag(p) + '<div class="why">' + esc(p.title) + "</div>"; } },
      { key: "customer", label: "Customer", fmt: custHtml }, { key: "engineer", label: "Owner" },
      { key: "cur", label: "Now at / problem", fmt: function (p) { var c = cur(p), sk = stOf(p).filter(function (s) { return s.status === "Stuck"; })[0]; return (c ? '<i class="d ' + dot(c) + '">' + ST_ICON[dot(c)] + "</i> " + esc(c.name) : "-") + (sk ? '<div class="late">! ' + esc(sk.name) + ": " + esc(sk.stuck_reason || "") + "</div>" : "") + (p.state === "On hold" ? '<div class="hold">⏸ ' + esc(p.hold_reason || "") + "</div>" : ""); }, sort: function (p) { var c = cur(p); return c ? c.seq : 99; } },
      { key: "progress", label: "Progress", fmt: progBar, sort: function (p) { return p.progress || 0; } },
      { key: "target_date", label: "Deadline", fmt: dueHtml, sort: function (p) { return p.target_date || "9999"; } }].concat(P.money ? [{ key: "val", label: "Value", num: true, fmt: money, sort: val }] : []) });
    box.addEventListener("click", function (e) { var pc = e.target.closest("[data-p]"); if (pc) { var t = $("pm-tip"); if (t) t.classList.add("hide"); projectModal(byId(pc.dataset.p)); } });
    if (!box.__tips) { box.__tips = 1; wireTips(box); }
  }
  function listModal(title, rows) {
    M.openModal("<h2>" + esc(title) + '</h2><div class="sub">' + rows.length + ' project(s)</div><div id="lm-t"></div><div class="foot"><button class="btn pri" id="lm-x">Close</button></div>', { wide: true, noFocus: true });
    projTable($("lm-t"), rows); $("lm-x").onclick = M.closeModal;
  }

  /* ======================= Projects ======================= */
  function projectsTab(el) {
    return loadAll().then(function () {
      el.innerHTML = '<div class="bhead"><h2 style="margin:0">Projects</h2>' + (canMgr() ? '<button class="btn pri" id="pj-new">＋ New project</button>' : "") + "</div>" +
        '<div class="bar"><input id="pj-q" placeholder="🔍 Search…">' + sel("pj-s", [{ v: "Active", l: "Pending" }, { v: "On hold", l: "Hold" }, { v: "live", l: "Pending + Hold" }, { v: "Completed", l: "Delivered" }, { v: "Cancelled", l: "Cancelled" }, { v: "*", l: "All" }], "live") +
        sel("pj-o", M.uniq(P.projects.map(function (p) { return p.engineer; }).filter(Boolean)).sort(), "", "All owners") + '<span class="grow"></span><button class="btn sm" id="pj-x">⬇ Excel</button></div><div id="pj-t"></div>';
      var rows = function () {
        var q = $("pj-q").value.trim().toLowerCase(), s = $("pj-s").value, o = $("pj-o").value;
        return P.projects.filter(function (p) { return (s === "*" || (s === "live" ? live(p) : p.state === s)) && (!o || p.engineer === o) && (!q || [p.project_code, p.title, p.customer, custName(p), p.engineer, p.po_number].join(" ").toLowerCase().indexOf(q) >= 0); });
      };
      var draw = function () { projTable($("pj-t"), rows()); };
      $("pj-q").oninput = M.debounce(draw, 150); $("pj-s").onchange = draw; $("pj-o").onchange = draw; draw();
      if ($("pj-new")) $("pj-new").onclick = function () { projectForm(null); };
      $("pj-x").onclick = function () {
        M.exportExcel("Projects " + today(), [{ name: "Projects", header: ["Project", "Name", "Customer"].concat(P.admin ? ["Customer name"] : []).concat(["Owner", "State", "Hold reason", "Now at", "Progress %", "PO", "PO date", "Committed days", "Deadline", "Delivered", "Hours"]).concat(P.money ? ["Value", "Currency"] : []),
          rows: rows().map(function (p) { var c = cur(p), v = P.values[p.id] || {}; return [p.project_code, p.title, p.customer].concat(P.admin ? [custName(p)] : []).concat([p.engineer, p.state, p.hold_reason || "", c ? c.name : "", p.progress || 0, p.po_number, p.po_date || "", p.committed_days || "", p.target_date || "", p.delivered_date || "", hrs(pUps(p).filter(function (u) { return u.kind === "work"; }))]).concat(P.money ? [M.num(v.po_value), v.po_currency || "INR"] : []); }) },
          { name: "Stages", header: ["Project", "#", "Stage", "Who", "Status", "Plan start", "Plan end", "Started", "Done", "Done by", "Stuck reason", "Hours"],
            rows: (function () { var keep = {}; rows().forEach(function (p) { keep[p.id] = 1; }); return P.stages.filter(function (s) { return keep[s.project_id]; }); })().map(function (s) { var p = byId(s.project_id); return [p.project_code, s.seq, s.name, (s.owners || []).join(", "), s.status, s.plan_start || "", s.plan_end || "", s.started_at ? M.fmtDateTime(s.started_at) : "", s.done_at ? M.fmtDateTime(s.done_at) : "", s.done_by || "", s.stuck_reason || "", hrs(sUps(s).filter(function (u) { return u.kind === "work"; }))]; }) }]);
      };
    });
  }

  /* ======================= 👥 Team ======================= */
  function teamTab(el) {
    return loadAll().then(function () {
      el.innerHTML = '<div class="card"><h3 style="margin-top:0">👥 Team</h3><p class="hint">' + (P.admin ? "Work and performance per person – to see who needs help, who carries a lot, and where the process can be better." : "Running work per person.") + "</p>" +
        (P.admin ? '<div class="bar">' + sel("tm-per", [{ v: 30, l: "Last 30 days" }, { v: 90, l: "Last 90 days" }, { v: 365, l: "Last year" }], 90) + "</div>" : "") + '<div id="tm-t"></div></div>';
      var draw = function () {
        var d = P.admin ? +$("tm-per").value : 30, rows = peopleNames().map(function (n) { return perf(n, d); }).filter(function (t) { return t.owned || t.openSt || t.done || t.hours; });
        var cols = [{ key: "name", label: "Person", fmt: function (t) { return "<b>" + esc(t.name) + "</b>"; } }, { key: "owned", label: "Projects owned", num: true, fmt: function (t) { return ownN(t.name, t.owned); } }, { key: "openSt", label: "Stages in hand", num: true },
          { key: "loadH", label: "Hours still to do", num: true, fmt: function (t) { return t.loadH ? esc(fmtH(t.loadH)) : "-"; } },
          { key: "lateSt", label: "Late now", num: true, fmt: function (t) { return t.lateSt ? '<span class="late">' + t.lateSt + "</span>" : "0"; } }, { key: "stuck", label: "Stuck now", num: true }];
        if (P.admin) cols = cols.concat([{ key: "done", label: "Stages finished", num: true }, { key: "onTime", label: "On time", num: true, fmt: function (t) { return t.onTime == null ? "-" : t.onTime + "%"; }, sort: function (t) { return t.onTime == null ? -1 : t.onTime; } },
          { key: "delay", label: "Avg delay", num: true, fmt: function (t) { return t.delay ? t.delay + " d" : "-"; } }, { key: "hours", label: "Hours written", num: true },
          { key: "delivered", label: "Projects delivered", num: true, fmt: function (t) { return t.delivered + (t.delOnTime == null ? "" : ' <span class="why">' + t.delOnTime + "% on time</span>"); } }]);
        M.table($("tm-t"), { rows: rows, columns: cols, empty: "No work yet." });
        if (!$("tm-t").__tips) { $("tm-t").__tips = 1; wireTips($("tm-t")); }
      };
      if ($("tm-per")) $("tm-per").onchange = draw; draw();
    });
  }

  /* ======================= Reports ======================= */
  function reports(el) {
    return loadAll().then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><label class="why">From <input type="date" id="r-f"></label><label class="why">To <input type="date" id="r-t"></label>' +
        sel("r-by", [{ v: "project", l: "Hours per project" }, { v: "person", l: "Hours per person" }, { v: "stage", l: "Hours per stage" }, { v: "month", l: "Hours per month" }, { v: "stuck", l: "Stuck reasons" }], "project") +
        '<span class="grow"></span><button class="btn sm" id="r-x">⬇ Excel</button></div><div class="grid"><div id="r-c"></div><div id="r-tb"></div></div></div>';
      var cur2 = [];
      var build = function () {
        var f = $("r-f").value, t = $("r-t").value, by = $("r-by").value;
        var rows = P.updates.filter(function (u) { return (by === "stuck" ? u.kind === "stuck" : u.kind === "work") && (!f || u.u_date >= f) && (!t || u.u_date <= t); });
        var key = function (u) { var p = byId(u.project_id), s = stById(u.stage_id); return by === "project" ? (p ? p.project_code : "?") : by === "person" ? u.person : by === "stage" ? (s ? s.name : u.work_type) : by === "month" ? String(u.u_date).slice(0, 7) : String(u.note || "").split(" – ")[0]; };
        cur2 = M.groupSum(rows, key, by === "stuck" ? null : function (u) { return u.hours; });
        if (by === "month") cur2.sort(function (a, b) { return a.label.localeCompare(b.label); });
        M.bars("r-c", cur2, { fmt: function (v) { return by === "stuck" ? v + "×" : M.r2(v) + " h"; } });
        M.table($("r-tb"), { rows: cur2, empty: "Nothing in this period.", columns: [{ key: "label", label: $("r-by").selectedOptions[0].text.replace(/^Hours per /, "") }, { key: "value", label: by === "stuck" ? "Times" : "Hours", num: true, fmt: function (x) { return M.r2(x.value); } }] });
      };
      ["r-f", "r-t", "r-by"].forEach(function (id) { $(id).onchange = build; }); build();
      $("r-x").onclick = function () {
        M.exportExcel("PMS report " + today(), [{ name: "Summary", header: [$("r-by").selectedOptions[0].text, "Value"], rows: cur2.map(function (x) { return [x.label, M.r2(x.value)]; }) },
          { name: "All entries", header: ["Date", "Person", "Project", "Stage", "Kind", "Hours", "Note"], rows: P.updates.map(function (u) { var p = byId(u.project_id), s = stById(u.stage_id); return [u.u_date, u.person, p ? p.project_code : "", s ? s.name : u.work_type, u.kind || "", M.num(u.hours), u.note]; }) }]);
      };
    });
  }

  /* ======================= Templates & settings ======================= */
  function settings(el) {
    return loadAll().then(function () {
      var s = P.settings || {}, adm = P.admin || (A.canWrite() && A.hasTab("settings"));
      el.innerHTML = '<div class="grid"><div class="card"><h3 style="margin-top:0">Stage templates</h3><p class="hint">Most projects have the same stages. Make a template once; a new project gets its stages from it (and the stages can still be changed per project).</p>' +
        '<div class="bar">' + sel("tp-s", P.templates.map(function (t) { return { v: t.id, l: t.name + (t.is_default ? " ⭐ (new projects start with it)" : "") + (t.active ? "" : " – not shown") }; }), (P.templates[0] || {}).id) + (adm ? '<button class="btn sm" id="tp-new">＋ New template</button>' : "") + '</div><div id="tp-ed"></div></div>' +
        '<div><div class="card"><h3 style="margin-top:0">Numbering series</h3><p class="hint">The next project gets this code (also from Sales CRM when a PO comes). The quotation series is used by Sales CRM.</p><div class="fgrid"><div><label>Prefix</label><input id="s-pp" value="' + esc(s.project_prefix || "MH") + '"></div><div><label>Next number</label><input type="number" min="1" id="s-pn" value="' + (s.project_next || 1) + '"></div><div><label>Digits</label><input type="number" min="1" max="8" id="s-pd" value="' + (s.project_pad || 4) + '"></div>' +
        '<div><label>Quotation prefix</label><input id="s-qp" value="' + esc(s.quote_prefix || "QT-") + '"></div><div><label>Next quotation no.</label><input type="number" min="1" id="s-qn" value="' + (s.quote_next || 1) + '"></div><div><label>Digits</label><input type="number" min="1" max="8" id="s-qd" value="' + (s.quote_pad || 3) + '"></div>' +
        '<div class="full"><label>Quotation suffix <span class="why">({FY} = financial year)</span></label><input id="s-qs" placeholder="e.g. /{FY}" value="' + esc(s.quote_suffix || "") + '"></div></div>' +
        '<p>Next project code: <b id="s-pv"></b> · next quotation: <b id="s-qv"></b></p><div class="err" id="s-err"></div>' + (P.admin ? '<div class="foot"><button class="btn pri" id="s-save">Save series</button></div>' : '<p class="hint">Only the admin can change the series.</p>') + "</div>" +
        '<div class="card gap"><h3 style="margin-top:0">Reasons</h3><div class="grid"><div><b>On hold</b><div id="s-hold"></div></div><div><b>Stuck</b><div id="s-stuck"></div></div></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">Revision</h3><p>PMS <b>' + VERSION + '</b></p><button class="btn sm" id="s-ver">📄 Revision history</button></div></div></div>';
      var pv = function () { $("s-pv").textContent = $("s-pp").value + String($("s-pn").value).padStart(+$("s-pd").value || 1, "0"); $("s-qv").textContent = $("s-qp").value + String($("s-qn").value).padStart(+$("s-qd").value || 1, "0") + fy($("s-qs").value); };
      ["s-pp", "s-pn", "s-pd", "s-qp", "s-qn", "s-qd", "s-qs"].forEach(function (id) { $(id).oninput = pv; if (!P.admin) $(id).disabled = true; }); pv();
      if ($("s-save")) $("s-save").onclick = function () {
        var o = { project_prefix: $("s-pp").value.trim(), project_next: Math.max(1, Math.round(+$("s-pn").value)), project_pad: Math.min(8, Math.max(1, Math.round(+$("s-pd").value))),
          quote_prefix: $("s-qp").value.trim(), quote_next: Math.max(1, Math.round(+$("s-qn").value)), quote_pad: Math.min(8, Math.max(1, Math.round(+$("s-qd").value))), quote_suffix: $("s-qs").value.trim(), updated_by: A.me.email, updated_at: new Date().toISOString() };
        if (!o.project_prefix) { $("s-err").textContent = "Enter the prefix."; return; }
        M.sb.from("pm_settings").update(o).eq("id", 1).select().then(function (r) { if (r.error) throw r.error; if (!r.data || !r.data.length) throw new Error("Only the admin can change the series."); M.toast("Series saved."); })
          .catch(function (e) { $("s-err").textContent = M.msg(e); });
      };
      $("s-ver").onclick = versionModal;
      var tplEd = function (t) {
        var rows = t ? P.tstages.filter(function (x) { return x.template_id === t.id; }).sort(function (a, b) { return a.seq - b.seq; }).map(function (x) { return { name: x.name, hours: x.hours != null ? M.num(x.hours) : M.num(x.days) * 8 }; }) : [{ name: "", hours: 8 }];
        var draw = function () {
          $("tp-ed").innerHTML = '<div class="fgrid"><div><label>Name</label><input id="tp-n" value="' + esc(t ? t.name : "") + '"' + (adm ? "" : " disabled") + '></div><div class="full tpflags"><label><input type="checkbox" id="tp-def"' + (t && t.is_default ? " checked" : "") + (adm ? "" : " disabled") + "> ⭐ New projects start with this template</label><label><input type=\"checkbox\" id=\"tp-act\"" + (!t || t.active ? " checked" : "") + (adm ? "" : " disabled") + "> ✔ Show this template when making a project</label></div></div>" +
            '<p class="why" style="margin:4px 0 8px">⭐ only one template can be the starting one. Untick ✔ to stop using a template – projects already made with it stay as they are.</p>' +
            '<table class="t tpt"><thead><tr><th>#</th><th>Stage</th><th>Planned work</th><th></th></tr></thead><tbody>' + rows.map(function (r, i) {
              return "<tr><td>" + (i + 1) + '</td><td><input data-n="' + i + '" value="' + esc(r.name) + '"' + (adm ? "" : " disabled") + '></td><td>' + hmPick("tp-h-" + i, r.hours).replace('class="hm"', 'class="hm' + (adm ? "" : " off") + '"') + "</td><td>" +
                (adm ? '<button class="btn xs" data-up="' + i + '">▲</button><button class="btn xs" data-dn="' + i + '">▼</button><button class="btn xs bad" data-rm="' + i + '">✕</button>' : "") + "</td></tr>";
            }).join("") + '</tbody></table><p class="why">Total: <b id="tp-tot">' + fmtH(rows.reduce(function (a, r) { return a + M.num(r.hours); }, 0)) + "</b> of work. Set hours and minutes with ▲▼ (minutes in steps of " + HM_STEP + "). The complete-by dates of a project are spread inside its committed days by these hours.</p>" +
            (adm ? '<div class="foot"><button class="btn sm" id="tp-add">＋ Stage</button><button class="btn pri" id="tp-save">Save template</button></div>' : "") + '<div class="err" id="tp-err"></div>';
          var sync = function () { rows.forEach(function (r, i) { var n = $("tp-ed").querySelector('[data-n="' + i + '"]'), d = $("tp-ed").querySelector('[data-d="' + i + '"]'); if (n) r.name = n.value; if ($("tp-h-" + i)) r.hours = hmVal("tp-h-" + i); }); };
          if (!adm) return;
          $("tp-ed").addEventListener("change", function (e2) { if (e2.target.closest(".hm")) { sync(); $("tp-tot").textContent = fmtH(rows.reduce(function (a, r) { return a + M.num(r.hours); }, 0)); } });
          $("tp-add").onclick = function () { sync(); rows.push({ name: "", hours: 8 }); draw(); };
          $("tp-ed").querySelectorAll("[data-up],[data-dn],[data-rm]").forEach(function (b) {
            b.onclick = function () { sync(); var i = +(b.dataset.up || b.dataset.dn || b.dataset.rm); if (b.dataset.rm != null) rows.splice(i, 1); else { var j = b.dataset.up != null ? i - 1 : i + 1; if (j < 0 || j >= rows.length) return; var x = rows[i]; rows[i] = rows[j]; rows[j] = x; } draw(); };
          });
          $("tp-save").onclick = function () {
            sync(); $("tp-err").textContent = "";
            for (var k = 0; k < rows.length; k++) {
              if (!String(rows[k].name || "").trim()) continue;
              if (!(M.num(rows[k].hours) > 0)) { $("tp-err").textContent = "Stage " + (k + 1) + " (" + rows[k].name + "): set the planned work with ▲▼."; return; }
            }
            var old = t ? P.tstages.filter(function (x) { return x.template_id === t.id; }).sort(function (a, b) { return a.seq - b.seq; }).map(function (x) { return x.name; }) : [];
            rpc("pm_template_save", { p: { id: t ? t.id : "", name: $("tp-n").value.trim(), is_default: $("tp-def").checked, active: $("tp-act").checked, stages: rows } })
              .then(function () { M.toast("Template saved."); return t ? pushTemplate(t, old, rows.filter(function (r) { return String(r.name || "").trim(); })) : null; })
              .then(function () { return settings(el); }).catch(function (e) { $("tp-err").textContent = M.msg(e); });
          };
        };
        draw();
      };
      $("tp-s").onchange = function () { tplEd(P.templates.filter(function (t) { return t.id === $("tp-s").value; })[0]); };
      if ($("tp-new")) $("tp-new").onclick = function () { tplEd(null); };
      tplEd(P.templates[0]);
      var listEd = function (kind, box) {
        var items = P.lists.filter(function (x) { return x.kind === kind; });
        $(box).innerHTML = items.map(function (x) { return '<div class="lrow"><span' + (x.active ? "" : ' class="why"') + ">" + esc(x.name) + "</span>" + (adm ? '<button class="btn xs" data-t="' + esc(x.id) + '">' + (x.active ? "hide" : "show") + "</button>" : "") + "</div>"; }).join("") +
          (adm ? '<div style="display:flex;gap:6px;margin-top:6px"><input id="' + box + '-n" placeholder="New reason" style="flex:1"><button class="btn sm" id="' + box + '-a">＋</button></div>' : "");
        if (!adm) return;
        $(box + "-a").onclick = function () { var n = $(box + "-n").value.trim(); if (!n) return; M.insert("pm_lists", { kind: kind, name: n, sort: 50 }).then(function () { return loadAll(); }).then(function () { listEd(kind, box); }).catch(function (e) { M.toast(M.msg(e), true); }); };
        $(box).querySelectorAll("[data-t]").forEach(function (b) { b.onclick = function () { var x = items.filter(function (i) { return i.id === b.dataset.t; })[0]; M.update("pm_lists", x.id, { active: !x.active }).then(function () { return loadAll(); }).then(function () { listEd(kind, box); }).catch(function (e) { M.toast(M.msg(e), true); }); }; });
      };
      listEd("hold", "s-hold"); listEd("stuck", "s-stuck");
    });
  }
  /* after a template is changed: offer to put new stages / new names into the running projects that use it */
  function pushTemplate(t, old, rows) {
    var low = function (x) { return String(x || "").trim().toLowerCase(); };
    var nw = rows.map(function (r) { return String(r.name).trim(); }), oldL = old.map(low), nwL = nw.map(low);
    var ren = [], add = [];
    nw.forEach(function (n, i) {
      if (oldL.indexOf(low(n)) >= 0) return;
      if (i < old.length && nwL.indexOf(oldL[i]) < 0) ren.push({ from: old[i], to: n }); else add.push({ name: n, i: i, hours: rows[i].hours });
    });
    // stages taken out of the template (not renamed): the admin can delete them from every project of this template
    var renFrom = ren.map(function (r) { return low(r.from); });
    var rem = P.admin ? old.filter(function (o) { return nwL.indexOf(low(o)) < 0 && renFrom.indexOf(low(o)) < 0; }).map(function (o) {
      var ps = P.projects.filter(function (p) { return p.template_id === t.id && stOf(p).some(function (x) { return low(x.name) === low(o); }); });
      return { name: o, n: ps.length, started: ps.filter(function (p) { return stOf(p).some(function (x) { return low(x.name) === low(o) && x.status !== "Pending"; }); }).length };
    }).filter(function (r) { return r.n; }) : [];
    if (!ren.length && !add.length && !rem.length) return null;
    var projs = P.projects.filter(function (p) { return p.template_id === t.id && (p.state === "Active" || p.state === "On hold"); });
    var jobs = [];
    projs.forEach(function (p) {
      var ss = stOf(p), has = function (n) { return ss.filter(function (s) { return low(s.name) === low(n); })[0]; };
      ren.forEach(function (r) { var s = has(r.from); if (s && !has(r.to)) jobs.push({ p: p, a: "rename", x: { stage_id: s.id, name: r.to }, l: "rename “" + r.from + "” → “" + r.to + "”" }); });
      add.forEach(function (a) {
        if (has(a.name)) return;
        var after = 0; for (var k = a.i - 1; k >= 0; k--) { var s = has(nw[k]) || has(old[k]); if (s) { after = s.seq; break; } }
        if (!after && a.i > 0 && ss.length) after = ss[ss.length - 1].seq;
        jobs.push({ p: p, a: "add", x: { name: a.name, after_seq: after, hours: a.hours }, l: "add “" + a.name + "”" });
      });
    });
    if (!jobs.length && !rem.length) return null;
    return new Promise(function (res) {
      var by = {}; jobs.forEach(function (j) { (by[j.p.project_code] = by[j.p.project_code] || []).push(j.l); });
      var nP = M.uniq(jobs.map(function (j) { return j.p.id; })).length;
      M.modalForm("<h2>Update the projects too?</h2>" + (jobs.length ? "<p>" + projs.length + " running project(s) use <b>" + esc(t.name) + "</b>:</p><ul>" +
        Object.keys(by).map(function (k) { return "<li><b>" + esc(k) + "</b>: " + esc(by[k].join(", ")) + "</li>"; }).join("") + "</ul>" : "") +
        (rem.length ? "<p><b>Taken out of the template</b> – delete from the projects of this template (running, on hold and finished):</p>" + rem.map(function (r) {
          return '<label class="chk" style="display:block;margin:4px 0"><input type="checkbox" data-rem="' + esc(r.name) + '" checked> 🗑 “' + esc(r.name) + "” – " + r.n + " project(s)" + (r.started ? ', <span class="late">' + r.started + " started or done</span>" : "") + "</label>"; }).join("") : "") +
        '<p class="why">Stages already started or done are not renamed or moved. Deleted stages go from every project of this template, even when started – written hours stay in the work history.</p>',
        "Yes, update the projects", function () {
          var purge = Array.prototype.filter.call(document.querySelectorAll("#mh-modalbox [data-rem]"), function (x) { return x.checked; }).map(function (x) { return x.dataset.rem; });
          var ch = Promise.resolve(); jobs.forEach(function (j) { ch = ch.then(function () { return rpc("pm_stage_edit", { p_project: j.p.id, p_action: j.a, p: j.x }); }); });
          purge.forEach(function (n) { ch = ch.then(function () { return rpc("pm_stage_purge", { p_name: n, p_template: t.id, p_templates: false }); }); });
          return ch.then(function () { M.toast("Projects updated" + (nP ? " (" + nP + " changed)" : "") + (purge.length ? ", " + purge.length + " stage(s) deleted" : "") + "."); res(); });
        });
      $("mh-cancel").textContent = "Only the template";
      var c = $("mh-cancel").onclick; $("mh-cancel").onclick = function () { c(); res(); };
    });
  }
  /* 📄 revision button on the top bar */
  function headerBits() {
    var r = document.querySelector(".app-head .r"); if (!r || document.getElementById("pm-ver")) return;
    var b = document.createElement("button"); b.className = "btn sm"; b.id = "pm-ver"; b.title = "Revision history"; b.textContent = "📄 " + VERSION;
    b.onclick = versionModal; r.insertBefore(b, r.firstChild);
  }
  function versionModal() {
    M.openModal("<h2>PMS – revisions</h2>" + CHANGELOG.map(function (c) { return "<h3>" + esc(c.v) + ' <span class="hint">' + esc(M.fmtDate(c.date)) + "</span></h3><ul>" + c.items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul>"; }).join("") +
      '<div class="foot"><button class="btn pri" id="vm-x">Close</button></div>', { wide: true, noFocus: true });
    $("vm-x").onclick = M.closeModal;
  }

  A.start({
    module: "projects", title: "Project Management", wide: true,
    tabs: [{ key: "board", label: "📋 Status board", render: board }, { key: "updates", label: "✍ My work", render: myWork }, { key: "dash", label: "Dashboard", render: dash },
      { key: "projects", label: "Projects", render: projectsTab }, { key: "team", label: "👥 Team", render: teamTab }, { key: "reports", label: "Reports", render: reports },
      { key: "settings", label: "Templates & settings", render: settings }]
  });
})();
