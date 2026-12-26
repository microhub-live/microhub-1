/* CNC Machine Planning (simple): designer uploads one cutting file (DXF / DWG, sub-plates by colour inside) for a project
   and lists its plates (material, thickness, approx. size, time). Plates are "to cut" at once; programmer / operator download
   the same file here, plan the two machines and mark cutting done. Every step is logged on the server (who / when / file version). */
(function () {
  "use strict";
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var C = { sheets: [], jobs: [], uploads: [], machines: [], lists: [], std: [], settings: {}, projects: [], events: [], old: [] };
  // revision file of the CNC Cutting Queue – the version that went live on 24 Dec 2026 is R1.0; every later change gets a new revision here
  var CHANGELOG = [
    { v: "R1.15", date: "2026-12-26", items: [
      "No customer details in CNC: the project search and ＋ New show only code, name and date",
      "＋ New code: either a Project code (given by the project team, e.g. MH0123) or a Cutting code (CUT-0001 …) for urgent small cutting when there is no project code yet – only name and date are asked"] },
    { v: "R1.14", date: "2026-12-26", items: [
      "Shift time is editable: ⏱ Shift (queue, admin) – machine working hours per day (e.g. 8, 2 shifts = 16, 24); the start / cut-by / late on every strip and in ⇅ Arrange update at once"] },
    { v: "R1.13", date: "2026-12-26", items: [
      "Cutting time (min) is compulsory for every plate when uploading / adding / editing plates (the suggested time is shown as a hint)",
      "Queue: every strip shows its cutting time big and bold; click the strip to see the time of each plate",
      "Queue: each strip shows when it starts and when it will be cut (by shift hours), and warns ⚠ when it will be late for its need-by date",
      "Queue: ⇅ Arrange – shortest first, earliest need-by first, urgent first, or late first; see the new order with times before you apply it"] },
    { v: "R1.12", date: "2026-12-26", items: [
      "Rights: the admin decides who may mark ✔ Programming done and ✔ Cutting done (header → 👤 Rights, tick per person) – the role alone is not enough any more; the server checks it on every click",
      "Programming done now asks “Are you sure?” first (like Cutting done); only the admin can remove a programming mark",
      "Need-by date: the designer who uploaded the file (or the admin) can change it right on the strip (✎ next to the date)",
      "Check point master: header → ☑ Check point master – add many at once (one per line or from Excel), rename, remove; in every check point box the 📋 Master list opens all of them to tick quickly, and you can still type your own"] },
    { v: "R1.11", date: "2026-12-26", items: [
      "Upload File: the project code is a search box – type the code, project name or customer and pick it from the list",
      "＋ New project: designers, the programmer and the admin can add a project code right there (code empty = next number, e.g. MH0009); it is saved in Project Management too, so the same project is used later"] },
    { v: "R1.10", date: "2026-12-26", items: [
      "Standard parts keep two files in one place: 📐 Drawing file and ⚙ Program file – both are compulsory, and both can be downloaded from the library",
      "Standard parts have check points too (what to check after cutting) – write at least one or tick “No check points”; ＋ Cut takes them to the queue, and the operator ticks them at Cutting done",
      "A standard part in the cutting queue also shows a 📐 Drawing button"] },
    { v: "R1.9", date: "2026-12-25", items: [
      "Check points: one long text box (saved check points come up as you type, or write a new one of any length) with ＋ Add; every added check point is listed below it, one per line, in full",
      "Dashboard rework summary: total reworks, plates reworked, rework to cut / cut again, rework hours (total and pending), projects with rework; pie charts of reworks by project and by reason; bars of rework hours by project; Excel has the rework hours"] },
    { v: "R1.8", date: "2026-12-25", items: [
      "Check points per plate: every plate row in Upload File (and Add plates, Edit plate, Rework) has its own check points right below it – choose from the list, ＋ add new, or type",
      "A plate must have at least one check point, or “No check points” ticked – so it is always clear whether something was asked to check",
      "Cutting done shows the check points plate by plate; the operator ticks every one before confirming; ☑ Check points in the file view edits them per plate"] },
    { v: "R1.7", date: "2026-12-25", items: [
      "“Cut again” is now 🛠 Rework: write the reason, tick the plate(s) that need rework (1, 2, 3 …) and upload the new file – the new file is compulsory",
      "After a rework the plate goes back to the cutting queue with the new file; the programming must be done again for the new file (interlock), the strip shows which plate is in rework, the reason and the new file",
      "Old file locked: when a new file replaces a file (rework or corrected version), the old file cannot be downloaded any more – only the new one (the admin can still open the old one)",
      "Check points for the operator: when uploading, choose check points from the list (＋ add new) or type them; the operator ticks every check point when marking Cutting done",
      "Dashboard: project summary – per project code the files, plates cut / to cut, materials, hours cut / pending, programming pending and rework; filters for status (incl. rework), project, designer, material, thickness, uploaded from / to; rework list with the reason and the new file; Excel"] },
    { v: "R1.6", date: "2026-12-24", items: [
      "Programming is shown as quantity, not time: how many files / plates / pieces are still to be programmed (dashboard, queue header and the Programming box); time is used only for cutting"] },
    { v: "R1.5", date: "2026-12-24", items: [
      "Standard Parts library: code (STD-001…), category (＋ add), part name, material, thickness, size, pieces per batch, time, the cutting file in one place, pieces in store + min",
      "＋ Cut puts a standard part into the cutting queue (programming already done – the library file is ready); when it is cut, the pieces are added to the store",
      "Store: − taken out / count, with history; Low when below min; filter by category, search, low in store"] },
    { v: "R1.4", date: "2026-12-24", items: [
      "Interlock: Cutting can be marked only after Programming is done – the Cutting box says “Programming first” and the server refuses it too"] },
    { v: "R1.3", date: "2026-12-24", items: [
      "Programming / Cutting boxes: light red while pending (with waiting time), green when done with who and when inside the box (as before)",
      "Cleaner, more premium look of the queue strips (number badge, softer cards, clearer columns)"] },
    { v: "R1.2", date: "2026-12-24", items: [
      "Each strip has two big boxes: Programming (top) and Cutting (below) – dark orange while pending, green when done; small text “If … is done, click here”; no “done” words",
      "Dashboard: pie charts of what is to be cut by sheet (material + thickness) and by thickness; stock column in the sheet table",
      "Sheet Stock (small tab): sheet types with material, thickness and sheet size (＋ add new sheet type), sheets in stock, ＋ In / − Out / Count, min level",
      "Stock vs pending cutting: needed sheets for the files in the queue, what remains after cutting, and Short / Low / OK",
      "When cutting is done, the area of the plates (size × qty) is taken out of the matching sheet stock automatically (history kept)"] },
    { v: "R1.1", date: "2026-12-24", items: [
      "No Start button: each strip shows Program (done / pending) and Cutting (pending); the operator only presses ✔ Cutting done, confirms, and the strip moves down to Recently cut",
      "Tabs in this order: Dashboard, Cutting Queue, Upload File",
      "Dashboard: total cutting hours pending in big (for planning extra hours / overtime) – split into program ready and program pending, and by need-by date (late, this week, later)"] },
    { v: "R1.0", date: "2026-12-24", items: [
      "Cutting Queue: one long strip per project file – project, number of plates with material / thickness, designer, need by, priority",
      "Order of cutting: drag a strip (⠿) or ▲ ▼ (designer / programmer); priority can be changed on the strip; new files go to the end",
      "No machine to choose – both machines are the same, whichever is free cuts the next strip from the top",
      "⚙ Program done: the programmer marks each file when its program is ready (who and when is saved); a corrected file clears the mark; starting a file without a program asks first",
      "▶ Start / ✔ Done for the whole strip; time from upload → program → cut is saved; ↺ Cut again with a reason",
      "Upload File: project code, designer (＋ add new designer in the dropdown), need by, priority, one DXF / DWG for all plates (or a file per plate), plates 1, 2, 3 … with material, thickness, size, qty, time (auto if empty)",
      "Download the file from the strip – who downloaded which version is saved",
      "Dashboard: total material to cut (plates, qty, sheet area, hours) by material, thickness, sheet, designer, priority and project, with filters; programs pending and time to program / to cut; Excel"] }
  ];
  var VERSION = CHANGELOG[0].v;
  var ST = ["Waiting", "Cutting", "Done", "Hold"];
  var ST_LABEL = { Waiting: "To cut", Cutting: "Cutting now", Done: "Cut", Hold: "On hold" };
  var ST_KIND = { Waiting: "info", Cutting: "ok", Done: "ok", Hold: "bad" };
  var PRIO = ["Normal", "High", "Urgent"], RANK = { Urgent: 0, High: 1, Normal: 2 };
  var BUCKET = "cnc-files";

  /* ---------- roles ---------- */
  function role() { return (A.me && A.me.role) || "viewer"; }
  function is() { var r = role(); if (r === "admin") return true; for (var i = 0; i < arguments.length; i++) if (arguments[i] === r) return true; return false; }
  function myEmail() { return String((A.me && A.me.email) || "").toLowerCase(); }
  // admin decides per person (cnc_settings.prog_users / cut_users); the server checks it again
  function hasRight(k) { if (role() === "admin") return true; var l = (C.settings && C.settings[k === "prog" ? "prog_users" : "cut_users"]) || []; return l.map(function (x) { return String(x).toLowerCase(); }).indexOf(myEmail()) >= 0; }
  var canUpload = function () { return is("designer", "programmer"); }, canProg = function () { return hasRight("prog"); }, canCut = function () { return hasRight("cut"); };
  function canNeed(u) { return role() === "admin" || (!!u && String(u.uploaded_email || "").toLowerCase() === myEmail()); }
  var canAdd = canUpload;

  /* ---------- small helpers ---------- */
  function num(v) { return M.num(v); }
  function th(t) { return String(+num(t)); }
  function sheet(j) { return j.material + " " + th(j.thickness) + " mm"; }
  function sheetHtml(j) { return '<span class="sheet">' + esc(sheet(j)) + "</span>"; }
  function size(j) { return j.size_x && j.size_y ? th(j.size_x) + " × " + th(j.size_y) : j.size_x || j.size_y ? th(j.size_x || j.size_y) : "-"; }
  function mins(j) { return num(j.est_min); }
  function hm(m) { m = Math.round(num(m)); if (!m) return "0 min"; return m >= 60 ? M.r2(m / 60).toFixed(1).replace(/\.0$/, "") + " h" : m + " min"; }
  function hrs(m) { return M.r2(num(m) / 60); }
  function today() { return M.today(); }
  function addDays(d, n) { var x = M.parseYmd(d); x.setDate(x.getDate() + n); return M.ymd(x); }
  function workday(d, n) { var x = M.parseYmd(d); while (x.getDay() === 0) x.setDate(x.getDate() + 1); while (n > 0) { x.setDate(x.getDate() + 1); if (x.getDay() !== 0) n--; } return M.ymd(x); }
  function stPill(s) { return M.pill(ST_LABEL[s] || s, ST_KIND[s]); }
  function prPill(p) { return p === "Urgent" ? M.pill("Urgent", "bad") : p === "High" ? M.pill("High", "warn") : ""; }
  function isLate(j) { return j.status !== "Done" && j.need_by && j.need_by < today(); }
  function jobLink(j) { return '<span class="jobno" data-job="' + esc(j.id) + '">' + esc(j.job_no) + "</span>"; }
  function byId(id) { return C.jobs.filter(function (j) { return j.id === id; })[0]; }
  function upOf(j) { return C.uploads.filter(function (u) { return u.id === j.upload_id; })[0]; }
  function upById(id) { return C.uploads.filter(function (u) { return u.id === id; })[0]; }
  function list(kind) { return C.lists.filter(function (x) { return x.kind === kind && x.active; }).sort(function (a, b) { return a.sort - b.sort || a.name.localeCompare(b.name, undefined, { numeric: true }); }).map(function (x) { return x.name; }); }
  function activeMachines() { return C.machines.filter(function (m) { return m.active; }).sort(function (a, b) { return a.sort - b.sort || a.name.localeCompare(b.name); }); }
  function S() { return C.settings || {}; }
  function shiftMin() { return num(S().shift_hours || 8) * 60; }
  function estimate(x, y, t, q) { x = num(x); y = num(y); t = num(t); if (!(x > 0 && y > 0 && t > 0)) return null; return Math.round((num(q) || 1) * (num(S().base_min) + x * y / 10000 * t * num(S().min_per_dm2_mm))); }
  function waitingOn(j) {
    if (j.status === "Waiting") return j.machine ? "Planned on " + j.machine : "Not planned yet";
    if (j.status === "Cutting") return "Cutting on " + (j.machine || "") + (j.started_by ? " (" + j.started_by + ")" : "");
    if (j.status === "Hold") return "On hold: " + (j.hold_reason || "");
    return j.done_by ? "Cut by " + j.done_by : "";
  }
  function open(j) { return j.status !== "Done"; }
  function rpc(n, a) { return M.rpc(n, a); }
  function act(j, action, data) { return rpc("cnc_act", { p_id: j.id, p_action: action, p: data || {} }); }
  function sorted(rows) {
    return rows.slice().sort(function (a, b) { return RANK[a.priority] - RANK[b.priority] || String(a.need_by || "9999").localeCompare(String(b.need_by || "9999")) || (a.is_standard ? 1 : 0) - (b.is_standard ? 1 : 0) || String(a.job_no).localeCompare(String(b.job_no), undefined, { numeric: true }); });
  }
  function fileSize(b) { b = num(b); return !b ? "" : b > 1048576 ? M.r2(b / 1048576) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; }

  /* ---------- data ---------- */
  function loadAll() {
    return Promise.all([
      M.all("cnc_jobs", { order: "created_at" }), M.all("cnc_machines", { order: "sort" }), M.all("cnc_lists", { order: "sort" }),
      M.all("cnc_std", { order: "name" }), M.sb.from("cnc_settings").select("*").eq("id", 1).maybeSingle().then(function (r) { return r.data || {}; }),
      rpc("cnc_projects").catch(function () { return []; }), M.all("cnc_uploads", { order: "created_at", asc: false }), M.all("cnc_sheets", { order: "material" }).catch(function () { return []; }),
      M.all("cnc_old_files", { order: "at" }).catch(function () { return []; })
    ]).then(function (r) { C.old = r[8] || []; C.sheets = r[7] || []; C.jobs = r[0]; C.machines = r[1]; C.lists = r[2]; C.std = r[3]; C.settings = r[4]; C.projects = r[5] || []; C.uploads = r[6]; return C; });
  }
  function reload() { return loadAll().then(function () { A.show(A.cur, true); }); }
  function done(msgText) { return function () { M.closeModal(); if (msgText) M.toast(msgText); return reload(); }; }

  /* ---------- the cutting file: upload once, everybody downloads the same file ---------- */
  function putFile(code, file) {
    var path = code + "/" + Date.now() + "-" + file.name.replace(/[^\w.\-]+/g, "_");
    return M.sb.storage.from(BUCKET).upload(path, file, { upsert: false }).then(function (r) { if (r.error) throw r.error; return path; });
  }
  // the file of one plate: its own file, or the file of its upload
  function fileOf(u, j) {
    if (j && j.design_path) return { path: j.design_path, name: j.design_file, own: !u || j.design_path !== u.file_path };
    return u && u.file_path ? { path: u.file_path, name: u.file_name, own: false } : null;
  }
  function oldOf(path) { return C.old.filter(function (o) { return o.path === path; })[0]; }
  function download(u, jobId) {
    var j = jobId ? byId(jobId) : null, f = fileOf(u, j);
    if (!f) return M.toast("No file uploaded for this plate.", true);
    var od = oldOf(f.path);
    if (od && role() !== "admin") {
      M.openModal('<h2>🔒 Old file – locked</h2><p style="font-size:15px"><b>' + esc(od.file_name || f.name || "") + "</b> was replaced by <b>" + esc(od.replaced_by || "a new file") + "</b>" + (od.at ? " on " + esc(M.fmtDateTime(od.at)) : "") + ".</p>" +
        (od.why ? '<p class="hint">' + esc(od.why) + "</p>" : "") + "<p>Use the new file. The old file cannot be downloaded any more.</p>" + '<div class="foot"><button class="btn pri" id="od-ok">OK</button></div>', { noFocus: true });
      $("od-ok").onclick = M.closeModal; return;
    }
    if (od && !window.confirm("This is the OLD file (replaced by " + (od.replaced_by || "a new file") + "). Download it anyway (admin)?")) return;
    M.sb.storage.from(BUCKET).createSignedUrls([f.path], 900).then(function (r) {
      var url = r.data && r.data[0] && r.data[0].signedUrl; if (!url) throw new Error("File not found.");
      var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.download = f.name || "cnc-file"; document.body.appendChild(a); a.click(); a.remove();
      if (u) rpc("cnc_log_download", { p_upload: u.id, p_job: jobId || null }).catch(function () {});
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  function dlBtn(u, jobId, big) { var f = fileOf(u, jobId ? byId(jobId) : null); if (f && oldOf(f.path)) return u ? '<button class="btn ' + (big ? "" : "sm") + ' oldf" data-dlu="' + esc(u.id) + '"' + (jobId ? ' data-dlj="' + esc(jobId) + '"' : "") + ' title="Replaced by a new file">🔒 Old file</button>' : ""; return f && u ? '<button class="btn ' + (big ? "pri" : "sm") + '" data-dlu="' + esc(u.id) + '"' + (jobId ? ' data-dlj="' + esc(jobId) + '"' : "") + ">⬇ " + (big ? "Download file" : "File") + "</button>" : ""; }
  function fileLine(u, j) {
    var f = fileOf(u, j); if (!f && !u) return "";
    return '<span class="fn">' + esc((f && f.name) || "-") + "</span>" + (u && u.version > 1 && !(f && f.own) ? ' <span class="pill warn">v' + esc(u.version) + "</span>" : "");
  }
  document.addEventListener("click", function (e) {
    var d = e.target.closest("[data-dlu]"); if (d) { e.preventDefault(); download(upById(d.getAttribute("data-dlu")), d.getAttribute("data-dlj")); return; }
    var f = e.target.closest("[data-up]"); if (f && !e.target.closest("button")) { var u = upById(f.getAttribute("data-up")); if (u) uploadView(u); return; }
    var j = e.target.closest("[data-job]"); if (j && !e.target.closest("button")) { var job = byId(j.getAttribute("data-job")); if (job) jobView(job); }
  });

  /* ---------- one plate ---------- */
  function jobView(j) {
    var u = upOf(j);
    var info = [["Project", j.is_standard ? "Standard part (stock)" : j.project_code + (j.project_title ? " – " + j.project_title : "")], ["Plate", j.part_name],
      ["Sheet", sheet(j)], ["Approx. size (mm)", size(j)], ["Qty", j.qty], ["Approx. time", hm(j.est_min) + (j.actual_min ? " · actual " + hm(j.actual_min) : "")],
      ["Priority", j.priority], ["Need by", j.need_by ? M.fmtDate(j.need_by) + (isLate(j) ? " ⚠ late" : "") : "-"], ["Uploaded by", j.designer || "-"],
      ["Machine", (j.machine || "not planned") + (j.plan_date && j.status === "Waiting" ? " · " + M.fmtDate(j.plan_date) : "")], ["Status", waitingOn(j)],
      ["Rework", j.recuts ? j.recuts + "×" + (j.rework_reason ? " · last: " + j.rework_reason + " (" + (j.rework_by || "") + " · " + M.fmtDateTime(j.rework_at) + ")" : "") : "-"],
      ["Check points", j.checkpoints ? jobChecks(j).join(" · ") || "No check points" : "not set"], ["Notes", j.notes || ""]];
    var b = [];
    if (canUpload() && (j.status === "Waiting" || j.status === "Hold")) b.push(["edit", "✎ Edit plate", ""]);
    if (canUpload() && j.status !== "Done") b.push(["set", "Priority / need by", ""]);
    if (canUpload() && j.status === "Waiting") b.push(["hold", "⏸ Hold", ""]);
    if (canUpload() && j.status === "Hold") b.push(["unhold", "▶ Remove hold", ""]);
    if (canUpload() && j.status === "Done" && u) b.push(["again", "🛠 Rework", ""]);
    if ((role() === "admin" && j.status !== "Cutting") || (canUpload() && j.status !== "Done" && j.status !== "Cutting")) b.push(["delete", "Delete", "bad"]);
    M.openModal("<h2>" + esc(j.job_no) + " · " + esc(j.part_name) + '</h2><div class="sub">' + stPill(j.status) + " " + prPill(j.priority) + (isLate(j) ? ' <span class="late">late</span>' : "") + "</div>" +
      (u || j.design_file ? '<div class="filebox"><div><div class="hint">Cutting file</div>' + (u ? fileLine(u, j) + ' <a href="#" data-up="' + esc(u.id) + '">' + esc(u.upload_no) + "</a>" : '<span class="fn">' + esc(j.design_file) + "</span>") + "</div>" + dlBtn(u, j.id, true) + "</div>" : "") +
      '<dl class="view">' + info.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] == null ? "" : x[1]) + "</dd>"; }).join("") + "</dl>" +
      '<div class="foot" style="justify-content:flex-start;flex-wrap:wrap">' + b.map(function (x) { return '<button class="btn ' + x[2] + '" data-a="' + x[0] + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>" +
      '<h3 style="margin:14px 0 4px">History</h3><div id="jv-hist" class="hist"><div class="hint">Loading…</div></div>' +
      '<div class="foot"><button class="btn" id="jv-close">Close</button></div>', { wide: true, noFocus: true });
    $("jv-close").onclick = M.closeModal;
    document.querySelectorAll("#mh-modalbox [data-a]").forEach(function (x) { x.onclick = function () { doAction(j, x.getAttribute("data-a")); }; });
    M.all("cnc_events", { eq: { job_id: j.id }, order: "at" }).then(function (ev) {
      if (!$("jv-hist")) return;
      $("jv-hist").innerHTML = ev.length ? ev.map(evHtml).join("") : '<div class="hint">No history.</div>';
    }).catch(function (e) { if ($("jv-hist")) $("jv-hist").innerHTML = '<div class="err">' + esc(M.msg(e)) + "</div>"; });
  }
  function evHtml(e) {
    return '<div class="ev' + (e.action === "To cut again" || e.action === "Rework" ? " prob" : "") + '"><div class="h">' + esc(M.fmtDateTime(e.at)) + " · " + esc(e.by_name || e.by_email || "") + (e.machine ? " · " + esc(e.machine) : "") + (e.rev ? " · v" + esc(e.rev) : "") + "</div>" +
      '<div><span class="a">' + esc(e.action) + "</span>" + (e.file ? " · <code>" + esc(e.file) + "</code>" : "") + (e.note ? ' · <span class="hint">' + esc(e.note) + "</span>" : "") + "</div></div>";
  }
  function noteModal(title, hint, label, okLabel, fn) {
    M.modalForm("<h2>" + esc(title) + "</h2>" + (hint ? '<p class="hint">' + esc(hint) + "</p>" : "") + '<label for="nt">' + esc(label) + ' <span class="req">*</span></label><textarea id="nt" rows="3" style="width:100%"></textarea>', okLabel, function () { return fn($("nt").value); });
  }
  function doAction(j, a) {
    if (a === "edit") return plateEditModal(j);
    if (a === "set") return setModal(j);
    if (a === "again") return reworkModal(upOf(j), j.id);
    if (a === "hold") return noteModal("Hold · " + j.job_no, "The plate stays out of the machine plan until the hold is removed.", "Why on hold?", "Put on hold", function (n) { return act(j, "hold", { note: n }).then(done(j.job_no + " is on hold.")); });
    if (a === "unhold") return act(j, "unhold", {}).then(done(j.job_no + " is to cut again.")).catch(function (e) { M.toast(M.msg(e), true); });
    if (a === "delete") {
      if (!window.confirm("Delete " + j.job_no + " (" + j.part_name + ")?")) return;
      return act(j, "delete", {}).then(done(j.job_no + " deleted.")).catch(function (e) { M.toast(M.msg(e), true); });
    }
  }
  function setModal(j) {
    M.modalForm("<h2>Priority / need by · " + esc(j.job_no) + "</h2>" +
      '<div class="fgrid"><div><label for="sp">Priority</label><select id="sp">' + PRIO.map(function (p) { return "<option" + (p === j.priority ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select></div>" +
      '<div><label for="sn">Need by</label><input id="sn" type="date" value="' + esc(j.need_by || "") + '"></div></div><label for="so">Notes</label><textarea id="so" rows="2" style="width:100%">' + esc(j.notes || "") + "</textarea>",
      "Save", function () { return act(j, "set", { priority: $("sp").value, need_by: $("sn").value, notes: $("so").value }).then(done("Saved.")); });
  }

  /* ---------- one uploaded file with its plates ---------- */
  function uploadView(u) {
    var js = C.jobs.filter(function (j) { return j.upload_id === u.id; }).sort(function (a, b) { return String(a.job_no).localeCompare(String(b.job_no), undefined, { numeric: true }); });
    var cut = js.filter(function (j) { return j.status === "Done"; }).length;
    M.openModal("<h2>" + esc(u.upload_no) + " · " + esc(u.project_code) + (u.project_title ? " – " + esc(u.project_title) : "") + '</h2><div class="sub">Uploaded by ' + esc(u.uploaded_by || "") + " · " + esc(M.fmtDateTime(u.created_at)) +
      " · " + cut + " of " + js.length + " plates cut" + (u.need_by ? " · need by " + esc(M.fmtDate(u.need_by)) : "") + " " + prPill(u.priority) + (u.programmed_at ? " · program ✔ " + esc(u.programmed_by || "") + " " + esc(M.fmtDateTime(u.programmed_at)) : " · program pending") + "</div>" +
      '<div class="filebox"><div><div class="hint">Cutting file' + (u.file_size ? " · " + esc(fileSize(u.file_size)) : "") + "</div>" + fileLine(u) + "</div>" + dlBtn(u, null, true) + "</div>" +
      (u.notes ? '<p class="hint">Note: ' + esc(u.notes) + "</p>" : "") +
      '<div id="uv-t"></div><div class="foot" style="justify-content:flex-start;flex-wrap:wrap">' +
      (canUpload() ? '<button class="btn" id="uv-new">⬆ Upload corrected file (new version)</button><button class="btn" id="uv-add">＋ Add plates</button><button class="btn" id="uv-set">Priority / need by</button><button class="btn" id="uv-ck">☑ Check points</button>' + (cut ? '<button class="btn" id="uv-rw">🛠 Rework</button>' : "") : "") +
      (role() === "admin" && u.programmed_at ? '<button class="btn" id="uv-unprog">Remove “program done” mark</button>' : "") + (canUpload() || role() === "admin" ? '<button class="btn bad" id="uv-del">Delete file + plates</button>' : "") + '<span style="flex:1"></span><button class="btn" id="uv-x">Close</button></div>' +
      '<h3 style="margin:12px 0 4px">History of this file</h3><div id="uv-h" class="hist"><div class="hint">Loading…</div></div>', { wide: true, noFocus: true });
    M.table($("uv-t"), { rows: js, columns: [
      { key: "job_no", label: "Plate no.", fmt: jobLink }, { key: "part_name", label: "Plate" }, { key: "sheet", label: "Sheet", fmt: sheetHtml, sort: sheet },
      { key: "size", label: "Approx. size (mm)", fmt: function (j) { return esc(size(j)); } }, { key: "qty", label: "Qty", num: true }, { key: "est_min", label: "Approx. time", num: true, fmt: function (j) { return hm(j.est_min); } },
      { key: "ck", label: "Check points", fmt: function (j) { return checksLine(j) || '<span class="late">not set</span>'; }, sort: function (j) { return jobChecks(j).length; } },
      { key: "status", label: "Status", fmt: function (j) { return stPill(j.status) + (j.rework_at && j.status !== "Done" ? ' <span class="rwtag">🛠 rework</span>' : "") + '<div class="why">' + esc(j.rework_at && j.status !== "Done" ? j.rework_reason + " · 📄 " + (j.design_file || "") : waitingOn(j)) + "</div>"; } }],
      foot: function (r) { return ["", "<b>" + r.length + " plates</b>", "", "", "<b>" + r.reduce(function (s, j) { return s + num(j.qty); }, 0) + "</b>", "<b>" + hm(r.reduce(function (s, j) { return s + mins(j); }, 0)) + "</b>", "", ""]; } });
    $("uv-x").onclick = M.closeModal;
    if ($("uv-new")) $("uv-new").onclick = function () { newVersionModal(u); };
    if ($("uv-add")) $("uv-add").onclick = function () { addRowsModal(u); };
    if ($("uv-ck")) $("uv-ck").onclick = function () { checksModal(u); };
    if ($("uv-rw")) $("uv-rw").onclick = function () { reworkModal(u); };
    if ($("uv-set")) $("uv-set").onclick = function () {
      M.modalForm("<h2>Priority / need by · " + esc(u.upload_no) + '</h2><p class="hint">Applies to all plates of this file that are not cut yet.</p><div class="fgrid"><div><label for="sp">Priority</label><select id="sp">' +
        PRIO.map(function (p) { return "<option" + (p === u.priority ? " selected" : "") + ">" + p + "</option>"; }).join("") + '</select></div><div><label for="sn">Need by</label><input id="sn" type="date" value="' + esc(u.need_by || "") + '"></div></div>',
        "Save", function () { return rpc("cnc_upload_set", { p_upload: u.id, p: { priority: $("sp").value, need_by: $("sn").value } }).then(done("Saved.")); });
    };
    if ($("uv-unprog")) $("uv-unprog").onclick = function () { if (!window.confirm("Remove the “programming done” mark of " + u.upload_no + "?")) return; rpc("cnc_upload_program", { p_upload: u.id, p_done: false }).then(done("Program mark removed.")).catch(function (e) { M.toast(M.msg(e), true); }); };
    if ($("uv-del")) $("uv-del").onclick = function () {
      if (!window.confirm("Delete " + u.upload_no + " (" + (u.file_name || "") + ") and its " + js.length + " plate(s)?")) return;
      rpc("cnc_upload_delete", { p_upload: u.id }).then(done(u.upload_no + " deleted.")).catch(function (e) { M.toast(M.msg(e), true); });
    };
    M.all("cnc_events", { eq: { upload_id: u.id }, order: "at" }).then(function (ev) {
      if (!$("uv-h")) return;
      ev = ev.filter(function (e) { return !e.job_id || e.action === "Downloaded"; });
      $("uv-h").innerHTML = ev.length ? ev.map(evHtml).join("") : '<div class="hint">No history.</div>';
    }).catch(function () {});
  }
  function newVersionModal(u) {
    M.modalForm("<h2>Upload corrected file · " + esc(u.upload_no) + '</h2><p class="hint">The plates not cut yet will use the new file (v' + (u.version + 1) + "). Plates already cut stay as they are – use “🛠 Rework” on them if needed. The old file gets locked.</p>" +
      '<label for="nv-f">New file <span class="req">*</span></label><input type="file" id="nv-f"><label for="nv-n" style="display:block;margin-top:8px">What changed?</label><input id="nv-n" style="width:100%">',
      "Upload new version", function () {
        var f = $("nv-f").files[0]; if (!f) throw new Error("Choose the new file.");
        return putFile(u.project_code, f).then(function (path) { return rpc("cnc_upload_file", { p_upload: u.id, p_file: f.name, p_path: path, p_size: f.size, p_note: $("nv-n").value }); }).then(done("New version uploaded."));
      });
  }

  /* ---------- check points: what the operator checks on the cut parts ---------- */
  // dropdown of saved check points (＋ add new) + a text box; chosen ones are shown as chips with ✕
  // one plate: chips + dropdown (saved list, ＋ add new) + text box + "No check points"
  var chkSeq = 0;
  function checksHtml(cls) {
    var dl = "chkdl-" + (++chkSeq);
    return '<div class="chk-ed' + (cls ? " " + cls : "") + '"><div class="chk-add"><input class="chk-txt" list="' + dl + '" placeholder="Write a check point (any length) or pick a saved one from the list – then ＋ Add"><datalist id="' + dl + '" class="chk-dl"></datalist>' +
      '<button type="button" class="btn sm chk-mst" title="Pick from the check point master list">📋 Master list ▾</button><button type="button" class="btn sm pri chk-btn">＋ Add</button></div>' +
      '<div class="chk-pop hide"><input class="chk-q" placeholder="🔍 Search the master list…"><div class="chk-pl"></div>' +
      '<div class="chk-pnew"><input class="chk-nm" placeholder="New check point for the master list"><button type="button" class="btn sm chk-nadd">＋ Add to master</button></div><div class="chk-pf"><button type="button" class="btn sm pri chk-pok">Done</button></div></div>' +
      '<ol class="chk-chips"></ol>' +
      '<label class="chk-none"><input type="checkbox" class="chk-no"> No check points</label></div>';
  }
  function wireChecks(box, cur) {
    if (!box || box._wired) return box; box._wired = true;
    var dl = box.querySelector(".chk-dl"), txt = box.querySelector(".chk-txt"), chips = box.querySelector(".chk-chips"), no = box.querySelector(".chk-no"), val = (cur || []).slice();
    var opts = function () {
      dl.innerHTML = list("checkpoint").filter(function (x) { return val.indexOf(x) < 0; }).map(function (x) { return '<option value="' + esc(x) + '"></option>'; }).join("");
    };
    var draw = function () {
      chips.innerHTML = val.map(function (x, i) { return '<li class="chk-chip"><span>☑ ' + esc(x) + '</span><button type="button" data-i="' + i + '" title="Remove">✕</button></li>'; }).join("");
      if (val.length) no.checked = false;
      box.classList.toggle("none", no.checked); box.classList.toggle("has", !!val.length); opts(); box._val = val;
    };
    var add = function (x) { x = String(x || "").trim().replace(/\\s+/g, " "); if (!x) return; if (!val.some(function (v) { return v.toLowerCase() === x.toLowerCase(); })) val.push(x); draw(); };
    txt.onchange = function (e) { e.stopPropagation(); };
    box.querySelector(".chk-btn").onclick = function () { add(txt.value); txt.value = ""; txt.focus(); };
    txt.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); add(txt.value); txt.value = ""; } };
    chips.onclick = function (e) { var b = e.target.closest("button[data-i]"); if (b) { val.splice(+b.dataset.i, 1); draw(); } };
    no.onchange = function (e) { e.stopPropagation(); if (no.checked) { val.length = 0; txt.value = ""; } draw(); };
    // 📋 master list: tick to add / untick to remove
    var pop = box.querySelector(".chk-pop"), pl = box.querySelector(".chk-pl"), pq = box.querySelector(".chk-q");
    var drawPop = function () {
      var q = pq.value.trim().toLowerCase(), all = list("checkpoint").filter(function (x) { return !q || x.toLowerCase().indexOf(q) >= 0; });
      pl.innerHTML = all.length ? all.map(function (x) { var on = val.some(function (v) { return v.toLowerCase() === x.toLowerCase(); }); return '<label class="chk-pi' + (on ? " on" : "") + '"><input type="checkbox" value="' + esc(x) + '"' + (on ? " checked" : "") + "> " + esc(x) + "</label>"; }).join("") : '<div class="why" style="padding:8px">' + (q ? "Nothing found." : "The master list is empty – add check points below or in ☑ Check point master.") + "</div>";
    };
    box.querySelector(".chk-mst").onclick = function () { var show = pop.classList.contains("hide"); pop.classList.toggle("hide", !show); if (show) { pq.value = ""; drawPop(); pq.focus(); } };
    box.querySelector(".chk-pok").onclick = function () { pop.classList.add("hide"); };
    pq.oninput = drawPop; pq.onkeydown = function (e) { if (e.key === "Enter") e.preventDefault(); };
    pl.onchange = function (e) {
      e.stopPropagation(); var c = e.target; if (!c.matches("input[type=checkbox]")) return;
      if (c.checked) add(c.value); else { var k = val.map(function (v) { return v.toLowerCase(); }).indexOf(c.value.toLowerCase()); if (k >= 0) { val.splice(k, 1); draw(); } }
      c.closest(".chk-pi").classList.toggle("on", c.checked);
    };
    var nm = box.querySelector(".chk-nm");
    nm.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); box.querySelector(".chk-nadd").click(); } };
    box.querySelector(".chk-nadd").onclick = function () {
      var n = nm.value.trim().replace(/\s+/g, " "); if (!n) return;
      rpc("cnc_checks_master_add", { p_names: [n] }).then(function () {
        if (!list("checkpoint").some(function (x) { return x.toLowerCase() === n.toLowerCase(); })) C.lists.push({ id: "tmp" + Date.now(), kind: "checkpoint", name: n, active: true, sort: 100 });
        nm.value = ""; add(n); drawPop(); M.toast("Added to the master list.");
      }).catch(function (er) { M.toast(M.msg(er), true); });
    };
    if (cur && !cur.length) no.checked = true;   // saved as "no check points"
    draw(); return box;
  }
  // [] = "No check points" ticked; null = nothing given (not allowed)
  function readChecks(box) {
    if (!box) return null;
    var v = (box._val || []).slice(), t = box.querySelector(".chk-txt").value.trim();
    if (t && v.indexOf(t) < 0) v.push(t);
    if (v.length) return v;
    return box.querySelector(".chk-no").checked ? [] : null;
  }
  function jobChecks(j) { return j.checkpoints || []; }
  function checksLine(j) { var c = jobChecks(j); return c.length ? ' <span class="chk-line">' + c.map(function (x) { return "<span>☑ " + esc(x) + "</span>"; }).join("") + "</span>" : j.checkpoints ? ' <span class="why">no check points</span>' : ""; }
  function checksModal(u) {
    var js = stripJobs(u);
    M.modalForm("<h2>☑ Check points · " + esc(u.upload_no) + '</h2><p class="hint">What the operator must check on each cut plate. Write at least one, or tick “No check points”. The operator ticks each one when marking Cutting done.</p>' +
      js.map(function (j, n) { return '<div class="ckp"><div class="ckp-h"><span class="rw-no">' + (n + 1) + "</span> <b>" + esc(j.part_name) + "</b> · " + sheetHtml(j) + ' <span class="why">' + esc(j.job_no) + "</span></div>" + checksHtml() + "</div>"; }).join(""),
      "Save", function () {
        var items = js.map(function (j, n) { var c = readChecks(document.querySelectorAll("#mh-modalbox .chk-ed")[n]); if (c == null) throw new Error("Plate " + (n + 1) + " (" + j.part_name + "): write a check point, or tick “No check points”."); return { id: j.id, checks: c }; });
        return rpc("cnc_job_checks", { p_items: items }).then(done("Check points saved."));
      }, { wide: true });
    document.querySelectorAll("#mh-modalbox .chk-ed").forEach(function (b, n) { wireChecks(b, js[n].checkpoints); });
  }

  /* ---------- 🛠 Rework: reason + which plate(s) + new file (compulsory) ---------- */
  function reworkModal(u, preJob) {
    if (!u) return M.toast("File not found. Refresh the page.", true);
    var js = stripJobs(u);
    M.modalForm("<h2>🛠 Rework · " + esc(u.project_code) + " · " + esc(u.upload_no) + '</h2><p class="hint">The ticked plate(s) go back to the cutting queue with the new file. The old file is locked, and the programming must be done again for the new file.</p>' +
      '<label for="rw-r">Reason for the rework <span class="req">*</span></label><textarea id="rw-r" rows="2" style="width:100%" placeholder="e.g. hole position wrong, size changed by customer"></textarea>' +
      '<label style="display:block;margin-top:10px">Which plate needs rework? <span class="req">*</span> <span class="why">(tick one or more)</span></label><div class="rw-pl">' +
      js.map(function (j, n) {
        var ok = j.status === "Done";
        return '<label class="rw-row' + (ok ? "" : " dis") + '"><input type="checkbox" class="rw-c" value="' + esc(j.id) + '"' + (ok ? "" : " disabled") + (j.id === preJob ? " checked" : "") + '><span class="rw-no">' + (n + 1) + "</span><span><b>" + esc(j.part_name) + "</b> · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty " + esc(j.qty) +
          ' <span class="why">' + esc(j.job_no) + (ok ? "" : " · not cut yet") + (j.recuts ? " · rework " + j.recuts + "×" : "") + "</span></span></label>" +
          (ok ? '<div class="rw-ck hide" data-j="' + esc(j.id) + '"><div class="ck-lb">☑ Check points for plate ' + (n + 1) + ' <span class="req">*</span></div>' + checksHtml() + "</div>" : "");
      }).join("") + "</div>" +
      '<label style="display:block;margin-top:10px">New file for the rework <span class="req">*</span></label><label class="dropzone" for="rw-f"><input type="file" id="rw-f" class="hide"><span id="rw-fl">Click to choose the new DXF / DWG file</span></label>',
      "🛠 Send to rework", function () {
        var reason = $("rw-r").value.trim(), ids = Array.prototype.map.call(document.querySelectorAll(".rw-c:checked"), function (x) { return x.value; }), f = $("rw-f").files[0];
        if (!reason) throw new Error("Write the reason for the rework.");
        if (!ids.length) throw new Error("Tick the plate(s) that need rework.");
        if (!f) throw new Error("Upload the new file – it is compulsory for a rework.");
        var items = ids.map(function (id) { var j = byId(id), c = readChecks(document.querySelector('.rw-ck[data-j="' + id + '"] .chk-ed')); if (c == null) throw new Error("Plate " + (js.indexOf(j) + 1) + " (" + j.part_name + "): write a check point, or tick “No check points”."); return { id: id, checks: c }; });
        return putFile(u.project_code, f).then(function (path) { return rpc("cnc_rework", { p_upload: u.id, p_jobs: ids, p_reason: reason, p_file: f.name, p_path: path, p_size: f.size }); })
          .then(function (r) { return rpc("cnc_job_checks", { p_items: items }).then(function () { return r; }); })
          .then(function (r) { M.closeModal(); M.toast(u.upload_no + " – rework: " + ((r && r.plates) || []).join(", ") + ". Programming needed for the new file."); return loadAll().then(function () { A.go("queue"); }); });
      }, { wide: true });
    $("rw-f").onchange = function () { var x = this.files[0]; $("rw-fl").innerHTML = x ? "📄 <b>" + esc(x.name) + "</b> · " + esc(fileSize(x.size)) : "Click to choose the new DXF / DWG file"; this.parentNode.classList.toggle("has", !!x); };
    document.querySelectorAll(".rw-ck").forEach(function (b) { wireChecks(b.querySelector(".chk-ed"), (byId(b.dataset.j) || {}).checkpoints); });
    document.querySelectorAll(".rw-c").forEach(function (c) { var show = function () { var b = document.querySelector('.rw-ck[data-j="' + c.value + '"]'); if (b) b.classList.toggle("hide", !c.checked); }; c.onchange = show; show(); });
  }

  /* ---------- plate rows (used by Upload and Add plates) ---------- */
  function selOpts(vals, cur, first) { return (first ? '<option value="">' + esc(first) + "</option>" : "") + vals.map(function (v) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + esc(v) + "</option>"; }).join(""); }
  function matOpts(cur) { var v = list("material"); if (cur && v.indexOf(cur) < 0) v.unshift(cur); return selOpts(v, cur, "Select…") + (canAdd() ? '<option value="__add__">＋ Add material…</option>' : ""); }
  function thOpts(cur) { var v = list("thickness"); if (cur && v.indexOf(th(cur)) < 0) v.unshift(th(cur)); return selOpts(v, cur == null ? "" : th(cur), "mm…") + (canAdd() ? '<option value="__add__">＋ Add…</option>' : ""); }
  function addListValue(kind, sel) {
    var n = (window.prompt(kind === "material" ? "New material:" : "New thickness (mm):") || "").trim();
    if (kind === "thickness") n = n.replace(",", ".").replace(/\s*mm$/i, "");
    if (!n || (kind === "thickness" && !(+n > 0))) { sel.value = ""; return; }
    var ex = C.lists.filter(function (x) { return x.kind === kind && x.name.toLowerCase() === n.toLowerCase(); })[0];
    (ex ? M.update("cnc_lists", ex.id, { active: true }) : M.insert("cnc_lists", { kind: kind, name: n, active: true, sort: 500, created_by: A.me.email }))
      .then(function () { return M.all("cnc_lists", { order: "sort" }); }).then(function (r) {
        C.lists = r;
        document.querySelectorAll(kind === "material" ? "select.r-mat" : "select.r-th").forEach(function (s) { var v = s === sel ? n : s.value; s.innerHTML = kind === "material" ? matOpts(v) : thOpts(v); s.value = v; });
        M.toast(n + " added.");
      }).catch(function (e) { sel.value = ""; M.toast(M.msg(e), true); });
  }
  function rowHtml(r, n) {
    r = r || {};
    return '<tr><td class="no">' + (n || "") + '</td><td><input class="r-name" value="' + esc(r.part_name || "") + '" placeholder="e.g. Top plate (red)"></td><td><select class="r-mat">' + matOpts(r.material) + '</select></td><td><select class="r-th">' + thOpts(r.thickness) + "</select></td>" +
      '<td><input class="r-x" type="number" min="0" value="' + esc(r.size_x || "") + '" placeholder="X"></td><td><input class="r-y" type="number" min="0" value="' + esc(r.size_y || "") + '" placeholder="Y"></td>' +
      '<td><input class="r-q" type="number" min="1" value="' + esc(r.qty || 1) + '"></td><td><input class="r-m" type="number" min="1" value="' + esc(r.est_min || "") + '" placeholder="min *"></td>' +
      (r.noFile ? "" : '<td class="rf"><label class="rfile" title="Only if this plate is in another file"><input type="file" class="r-f hide"><span class="r-fl">same file</span></label></td>') +
      '<td class="x"><button type="button" class="btn sm r-del" title="Remove row">✕</button></td></tr>' +
      '<tr class="ckrow"><td></td><td colspan="' + (r.noFile ? 8 : 9) + '"><div class="ck-lb">☑ Check points for this plate <span class="req">*</span> <span class="why">(what the operator checks after cutting – write it or pick from the list, then ＋ Add; or tick “No check points”)</span></div>' + checksHtml() + "</td></tr>";
  }
  function plateRows(tb) { return Array.prototype.filter.call(tb.rows, function (tr) { return !tr.classList.contains("ckrow"); }); }
  var ROWS_HEAD = '<thead><tr><th>#</th><th>Plate name (optional)</th><th>Material *</th><th>Thickness *</th><th>Size X (mm)</th><th>Size Y (mm)</th><th>Qty</th><th>Cutting time (min) *</th><th>Own file?</th><th></th></tr></thead>';
  var ROWS_HEAD_NF = ROWS_HEAD.replace("<th>Own file?</th>", "");
  function wireRows(tb, totId) {
    var renum = function () {
      plateRows(tb).forEach(function (tr, i) { tr.querySelector(".no").textContent = i + 1; var ck = tr.nextElementSibling; if (ck && ck.classList.contains("ckrow")) wireChecks(ck.querySelector(".chk-ed"), tr._checks); });
    };
    tb.onchange = function (e) {
      var s = e.target;
      if (s.matches("select.r-mat, select.r-th") && s.value === "__add__") addListValue(s.classList.contains("r-mat") ? "material" : "thickness", s);
      if (s.matches("input.r-f")) { var f = s.files[0], l = s.parentNode.querySelector(".r-fl"); l.textContent = f ? "📄 " + f.name : "same file"; s.parentNode.classList.toggle("has", !!f); }
      autoEst(tb, totId);
    };
    tb.oninput = function () { autoEst(tb, totId); };
    tb.onclick = function (e) { var d = e.target.closest(".r-del"); if (d && plateRows(tb).length > 1) { var tr = d.closest("tr"), ck = tr.nextElementSibling; if (ck && ck.classList.contains("ckrow")) ck.remove(); tr.remove(); renum(); autoEst(tb, totId); } };
    renum(); autoEst(tb, totId);
    return renum;
  }
  function autoEst(tb, totId) {
    var tot = 0, n = 0;
    plateRows(tb).forEach(function (tr) {
      var q = function (c) { return tr.querySelector(c).value; }, e = estimate(q(".r-x"), q(".r-y"), q(".r-th"), q(".r-q"));
      tr.querySelector(".r-m").placeholder = e == null ? "min *" : "≈ " + e + " ?"; tot += num(q(".r-m"));
      if (q(".r-mat") || q(".r-name")) n++;
    });
    if (totId && $(totId)) $(totId).textContent = n + " plate(s) · approx. " + hm(tot);
  }
  function readRows(tb) {
    var rows = [];
    plateRows(tb).forEach(function (tr, i) {
      var q = function (c) { return tr.querySelector(c).value.trim(); };
      var rf0 = tr.querySelector(".r-f");
      if (!q(".r-name") && !q(".r-mat") && !q(".r-x") && !q(".r-m") && !(rf0 && rf0.files[0])) return;
      if (!q(".r-mat") || q(".r-mat") === "__add__") throw new Error("Choose the material for plate " + (i + 1) + ".");
      if (!q(".r-th") || q(".r-th") === "__add__") throw new Error("Choose the thickness for plate " + (i + 1) + ".");
      if (!(num(q(".r-m")) > 0)) { tr.querySelector(".r-m").focus(); throw new Error("Write the cutting time (minutes) for plate " + (i + 1) + (q(".r-name") ? " (" + q(".r-name") + ")" : "") + " – it is compulsory."); }
      var rf = tr.querySelector(".r-f"), ckr = tr.nextElementSibling, ck = ckr && ckr.classList.contains("ckrow") ? readChecks(ckr.querySelector(".chk-ed")) : [];
      if (ck == null) throw new Error("Plate " + (i + 1) + (q(".r-name") ? " (" + q(".r-name") + ")" : "") + ": write the check points, or tick “No check points”.");
      rows.push({ _checks: ck, part_name: q(".r-name"), material: q(".r-mat"), thickness: q(".r-th"), size_x: q(".r-x"), size_y: q(".r-y"), qty: q(".r-q") || 1, est_min: q(".r-m"), _file: rf && rf.files[0] || null });
    });
    if (!rows.length) throw new Error("Enter at least one plate (material and thickness).");
    return rows;
  }
  // upload the plate's own files (if any) and send rows without the File objects
  function rowChecks(rows) { return rows.map(function (r) { var c = r._checks; delete r._checks; return c || []; }); }
  // after cnc_upload: save each new plate's check points (plates come back in row order)
  function saveRowChecks(res, checks) {
    var nos = (res && res.plates) || [], items = nos.map(function (no, i) { return { job_no: no, checks: checks[i] || [] }; });
    return items.length ? rpc("cnc_job_checks", { p_items: items }).then(function () { return res; }) : Promise.resolve(res);
  }
  function putRowFiles(code, rows) {
    var ch = Promise.resolve();
    rows.forEach(function (r) { var f = r._file; delete r._file; if (f) ch = ch.then(function () { return putFile(code, f).then(function (path) { r.file_name = f.name; r.file_path = path; }); }); });
    return ch.then(function () { return rows; });
  }
  function addRowsModal(u) {
    M.modalForm("<h2>＋ Add plates · " + esc(u.upload_no) + '</h2><p class="hint">Plates that are in the same file ' + (u.file_path ? fileLine(u) : "– choose each plate's file") + '.</p><div class="wrapx"><table class="rows-t">' + ROWS_HEAD + '<tbody id="ar-rows">' + rowHtml(null) + rowHtml(null) +
      '</tbody></table></div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px"><button type="button" class="btn sm" id="ar-more">＋ Row</button><span class="hint" id="ar-tot"></span></div>',
      "Add plates", function () { var rows = readRows($("ar-rows")), cks = rowChecks(rows); if (!u.file_path && rows.some(function (r) { return !r._file; })) throw new Error("Choose the file for every plate (this upload has no common file)."); return putRowFiles(u.project_code, rows).then(function (rr) { return rpc("cnc_upload", { p: { upload_id: u.id, rows: rr } }); }).then(function (r) { return saveRowChecks(r, cks); }).then(function (r) { M.closeModal(); M.toast(((r && r.plates) || []).length + " plate(s) added."); return reload(); }); }, { wide: true });
    var tb = $("ar-rows"), renum = wireRows(tb, "ar-tot");
    $("ar-more").onclick = function () { tb.insertAdjacentHTML("beforeend", rowHtml(null)); renum(); };
  }
  function plateEditModal(j) {
    M.modalForm("<h2>Edit plate · " + esc(j.job_no) + '</h2><div class="wrapx"><table class="rows-t">' + ROWS_HEAD_NF + '<tbody id="ap-rows">' + rowHtml(Object.assign({}, j, { noFile: true }), 1) + "</tbody></table></div>", "Save", function () {
      var tr = $("ap-rows").rows[0], q = function (c) { return tr.querySelector(c).value.trim(); }, ck = readChecks($("ap-rows").querySelector(".chk-ed"));
      if (ck == null) throw new Error("Write the check points, or tick “No check points”.");
      if (!(num(q(".r-m")) > 0)) throw new Error("Write the cutting time (minutes) – it is compulsory.");
      return act(j, "edit", { part_name: q(".r-name"), material: q(".r-mat"), thickness: q(".r-th"), size_x: q(".r-x"), size_y: q(".r-y"), qty: q(".r-q"), est_min: q(".r-m") })
        .then(function () { return rpc("cnc_job_checks", { p_items: [{ id: j.id, checks: ck }] }); }).then(done("Saved."));
    }, { wide: true });
    var tb = $("ap-rows"); tb.rows[0]._checks = j.checkpoints; wireRows(tb); tb.querySelector(".r-del").remove();
  }

  /* designer names: the list (Settings) + who uploaded before + me; ＋ Add designer… in the dropdown */
  function designers() {
    var n = list("designer").concat(C.uploads.map(function (u) { return u.uploaded_by; })).concat([A.me.name]).filter(Boolean);
    var hidden = C.lists.filter(function (x) { return x.kind === "designer" && !x.active; }).map(function (x) { return x.name.toLowerCase(); });
    var seen = {}; return n.filter(function (x) { var k = x.trim().toLowerCase(); if (seen[k] || (hidden.indexOf(k) >= 0 && x !== A.me.name)) return false; seen[k] = 1; return true; }).sort(function (a, b) { return a.localeCompare(b); });
  }
  function designerOpts(cur) { return selOpts(designers(), cur, "Select…") + '<option value="__add__">＋ Add designer…</option>'; }
  function wireDesigner(sel) {
    var prev = sel.value;
    sel.onchange = function () {
      if (sel.value !== "__add__") { prev = sel.value; return; }
      var n = (window.prompt("New designer name:") || "").trim().replace(/\s+/g, " ");
      if (!n) { sel.value = prev; return; }
      var ex = C.lists.filter(function (x) { return x.kind === "designer" && x.name.toLowerCase() === n.toLowerCase(); })[0];
      (ex ? M.update("cnc_lists", ex.id, { active: true }) : M.insert("cnc_lists", { kind: "designer", name: n, active: true, sort: 100, created_by: A.me.email }))
        .then(function () { return M.all("cnc_lists", { order: "sort" }); })
        .then(function (r) { C.lists = r; sel.innerHTML = designerOpts(n); sel.value = n; prev = n; M.toast(n + " added."); })
        .catch(function (e) { sel.value = prev; M.toast(M.msg(e), true); });
    };
  }

  var upPre = null;
  /* ======================= Upload File (designer) ======================= */
  /* ---------- project code: search box + ＋ New project ---------- */
  function projLabel(code) { if (code === "STOCK") return "STOCK – standard / common parts"; var p = C.projects.filter(function (x) { return x.project_code === code; })[0]; return p ? p.project_code + " – " + (p.title || "") : code; }
  function projPickHtml(px) {
    return '<div class="pjpick"><input id="' + px + '-ps" autocomplete="off" placeholder="🔍 Search project / cutting code or name…"><input type="hidden" id="' + px + '-p">' +
      '<div class="pjlist hide" id="' + px + '-pl"></div></div><button type="button" class="btn sm pjadd" id="' + px + '-padd">＋ New code</button>';
  }
  function setProj(px, code) { $(px + "-p").value = code || ""; $(px + "-ps").value = code ? projLabel(code) : ""; $(px + "-ps").classList.toggle("ok", !!code); if ($(px + "-p").onchange) $(px + "-p").onchange(); }
  function wireProjPick(px) {
    var inp = $(px + "-ps"), lst = $(px + "-pl"), hid = $(px + "-p"), act = 0, items = [];
    var all = function () { return C.projects.map(function (p) { return { code: p.project_code, t: p.title || "", d: p.target_date }; }).concat([{ code: "STOCK", t: "standard / common parts", d: null }]); };
    var draw = function () {
      var q = inp.value.trim().toLowerCase(); if (hid.value && inp.value === projLabel(hid.value)) q = "";
      items = all().filter(function (x) { return !q || (x.code + " " + x.t).toLowerCase().indexOf(q) >= 0; }).slice(0, 50);
      if (act >= items.length) act = 0;
      lst.innerHTML = items.map(function (x, i) { return '<div class="pjit' + (i === act ? " on" : "") + '" data-c="' + esc(x.code) + '"><b>' + esc(x.code) + "</b> " + esc(x.t) + (/^CUT-/.test(x.code) ? ' <span class="cuttag">cutting code</span>' : "") + (x.d ? ' <span class="why">· due ' + esc(M.fmtDate(x.d)) + "</span>" : "") + "</div>"; }).join("") +
        (!items.length ? '<div class="pjnone">No project “' + esc(inp.value.trim()) + '”.</div>' : "") +
        '<div class="pjit pjnew" data-new="1">＋ New project code / cutting code' + (q && !items.length ? " “" + esc(inp.value.trim().toUpperCase()) + "”" : "") + "</div>";
      lst.classList.remove("hide");
    };
    inp.onfocus = function () { inp.select(); act = 0; draw(); };
    inp.oninput = function () { hid.value = ""; inp.classList.remove("ok"); act = 0; draw(); };
    inp.onkeydown = function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); act = Math.min(act + 1, items.length - 1); draw(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); act = Math.max(act - 1, 0); draw(); }
      else if (e.key === "Enter") { e.preventDefault(); if (items[act]) { setProj(px, items[act].code); lst.classList.add("hide"); } }
      else if (e.key === "Escape") lst.classList.add("hide");
    };
    inp.onblur = function () { setTimeout(function () { lst.classList.add("hide"); if (!hid.value) { inp.value = ""; } else inp.value = projLabel(hid.value); }, 180); };
    lst.onmousedown = function (e) {
      e.preventDefault();
      var it = e.target.closest(".pjit"); if (!it) return;
      lst.classList.add("hide");
      if (it.dataset.new) return newProjModal(px, hid.value ? "" : inp.value.trim());
      setProj(px, it.dataset.c); inp.blur();
    };
    $(px + "-padd").onclick = function () { newProjModal(px, ""); };
  }
  function newProjModal(px, guess) {
    var g = String(guess || "").trim(), isCode = /^[A-Za-z]{1,4}[0-9]{2,}$/.test(g) && !/^cut/i.test(g);
    var box = document.createElement("div"); box.className = "mh-sub"; // small dialog over the page (upload form stays filled)
    box.innerHTML = '<div class="mh-subcard"><h2 style="margin-top:0">＋ New code</h2>' +
      '<div class="npk"><label class="npo"><input type="radio" name="np-k" value="project"' + (isCode ? " checked" : "") + '><span><b>Project code</b><br><span class="why">The project team gave a code (e.g. MH0123)</span></span></label>' +
      '<label class="npo"><input type="radio" name="np-k" value="cutting"' + (isCode ? "" : " checked") + '><span><b>Cutting code</b> <span class="cuttag">CUT-0001 …</span><br><span class="why">Urgent small cutting – no project code yet. The next number is given automatically.</span></span></label></div>' +
      '<div class="fgrid"><div id="np-cw"><label for="np-c">Project code <span class="req">*</span></label><input id="np-c" placeholder="e.g. MH0123" value="' + esc(isCode ? g.toUpperCase() : "") + '" style="text-transform:uppercase"></div>' +
      '<div><label for="np-t">Name <span class="req">*</span></label><input id="np-t" value="' + esc(isCode ? "" : g) + '" placeholder="e.g. TC51 Toggle fixture / spacer plates"></div>' +
      '<div><label for="np-d">Date (need by / delivery)</label><input id="np-d" type="date"></div></div>' +
      '<div class="err" id="np-err"></div><div class="foot"><button type="button" class="btn" id="np-x">Cancel</button><button type="button" class="btn pri" id="np-ok">＋ Add</button></div></div>';
    document.body.appendChild(box);
    var close = function () { box.remove(); }, kind = function () { return (box.querySelector("input[name=np-k]:checked") || {}).value; };
    var sync = function () { var cut = kind() === "cutting"; $("np-cw").classList.toggle("hide", cut); $("np-ok").textContent = cut ? "＋ Add cutting code" : "＋ Add project code"; };
    box.querySelectorAll("input[name=np-k]").forEach(function (r) { r.onchange = sync; }); sync();
    $("np-x").onclick = close; box.onclick = function (e) { if (e.target === box) close(); };
    (isCode ? $("np-t") : kind() === "cutting" ? $("np-t") : $("np-c")).focus();
    $("np-ok").onclick = function () {
      var b = this; $("np-err").textContent = ""; b.disabled = true;
      rpc("cnc_project_add", { p: { kind: kind(), project_code: kind() === "cutting" ? "" : $("np-c").value.trim(), title: $("np-t").value.trim(), target_date: $("np-d").value } })
        .then(function (pr) {
          return rpc("cnc_projects").catch(function () { return C.projects.concat([pr]); }).then(function (r) {
            C.projects = r || []; if (!C.projects.some(function (x) { return x.project_code === pr.project_code; })) C.projects.push(pr);
            close(); setProj(px, pr.project_code); M.toast((/^CUT-/.test(pr.project_code) ? "Cutting code " : "Project ") + pr.project_code + " added.");
          });
        }).catch(function (e) { $("np-err").textContent = M.msg(e); b.disabled = false; });
    };
  }

  function uploadTab(el) {
    return loadAll().then(function () {
      if (!canUpload()) { el.innerHTML = '<div class="card">Only designers, the programmer and the admin can upload files.</div>'; return; }
      el.innerHTML = '<div class="card upl"><h2 style="margin-top:0">⬆ Upload cutting file</h2>' +
        '<p class="hint">Upload the DXF / DWG as it is (all sub-plates with their colours inside). Then write the plates in it: 1, 2, 3 … with material, thickness, approx. size and time. Write the cutting time of every plate (minutes) – it is compulsory; a suggestion from size + qty shows in the box.</p>' +
        '<div class="step"><span class="sn">1</span><div class="fgrid"><div class="pjcell"><label for="up-ps">Project / cutting code <span class="req">*</span></label>' + projPickHtml("up") + "</div>" +
        '<div><label for="up-d">Designer <span class="req">*</span></label><select id="up-d">' + designerOpts(A.me.name) + '</select></div><div><label for="up-n">Need by</label><input id="up-n" type="date"><div class="why" id="up-nh"></div></div><div><label for="up-pr">Priority</label><select id="up-pr">' + selOpts(PRIO, "Normal") + "</select></div></div></div>" +
        '<div class="step"><span class="sn">2</span><div style="flex:1"><label>File for these plates <span class="req">*</span> <span class="why">(one DXF / DWG with all plates – or choose a file on each plate below)</span></label><label class="dropzone" id="up-dz" for="up-f"><input type="file" id="up-f" class="hide"><span id="up-fl">Click to choose the DXF / DWG file – or drop it here</span></label></div></div>' +
        '<div class="step"><span class="sn">3</span><div style="flex:1;min-width:0"><label>Plates in this file</label><div class="wrapx"><table class="rows-t">' + ROWS_HEAD + '<tbody id="up-rows">' + rowHtml(null) + rowHtml(null) + rowHtml(null) + "</tbody></table></div>" +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px"><button type="button" class="btn sm" id="up-more">＋ Row</button><span class="hint" id="up-tot"></span></div></div></div>' +
        '<label for="up-no">Note for programmer / operator (optional)</label><input id="up-no" style="width:100%" placeholder="e.g. red = 5 mm FR4 top, blue = 3 mm pin plate">' +
        '<div class="err" id="up-err"></div><div class="foot"><button class="btn pri bigbtn" id="up-go">⬆ Upload – add to cutting queue</button></div></div>';
      var tb = $("up-rows"), renum = wireRows(tb, "up-tot"), file = null;
      wireDesigner($("up-d"));
      $("up-more").onclick = function () { tb.insertAdjacentHTML("beforeend", rowHtml(null)); renum(); };
      var setFile = function (f) { file = f || null; $("up-fl").innerHTML = file ? "📄 <b>" + esc(file.name) + "</b> · " + esc(fileSize(file.size)) + ' <span class="why">(click to change)</span>' : "Click to choose the DXF / DWG file – or drop it here"; $("up-dz").classList.toggle("has", !!file); };
      $("up-f").onchange = function () { setFile(this.files[0]); };
      var dz = $("up-dz");
      dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("drag"); });
      dz.addEventListener("dragleave", function () { dz.classList.remove("drag"); });
      dz.addEventListener("drop", function (e) { e.preventDefault(); dz.classList.remove("drag"); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); });
      wireProjPick("up");
      $("up-p").onchange = function () {
        var p = C.projects.filter(function (x) { return x.project_code === $("up-p").value; })[0];
        $("up-nh").textContent = p && p.target_date ? "Empty = project delivery " + M.fmtDate(p.target_date) : "";
        if (p && (p.priority === "High" || p.priority === "Urgent")) $("up-pr").value = p.priority;
      };
      $("up-go").onclick = function () {
        var b = this; $("up-err").textContent = "";
        Promise.resolve().then(function () {
          var code = $("up-p").value; if (!code) throw new Error("Choose the project code.");
          if (!$("up-d").value || $("up-d").value === "__add__") throw new Error("Choose the designer.");
          var rows = readRows(tb), cks = rowChecks(rows);
          if (!file && rows.some(function (r) { return !r._file; })) throw new Error("Choose the file (one file for all plates, or a file on every plate).");
          b.disabled = true; b.textContent = "Uploading…";
          return (file ? putFile(code, file) : Promise.resolve(null)).then(function (path) {
            return putRowFiles(code, rows).then(function (rr) {
              return rpc("cnc_upload", { p: { project_code: code, designer: $("up-d").value, file_name: file ? file.name : "", file_path: path || "", file_size: file ? file.size : "", need_by: $("up-n").value, priority: $("up-pr").value, notes: $("up-no").value, rows: rr } });
            }).then(function (r) { return saveRowChecks(r, cks); });
          });
        }).then(function (r) { M.toast(r.upload_no + " added at the end of the cutting queue · " + r.plates.length + " plate(s). Drag it up if it is needed earlier."); return loadAll().then(function () { A.go("queue"); }); })
          .catch(function (e) { $("up-err").textContent = M.msg(e); }).then(function () { if ($("up-go")) { b.disabled = false; b.textContent = "⬆ Upload – add to cutting queue"; } });
      };
      if (upPre && C.projects.some(function (p) { return p.project_code === upPre; }) || upPre === "STOCK") setProj("up", upPre);
      upPre = null;
    });
  }

  /* ======================= Cutting Queue ======================= */
  var canOrder = function () { return is("designer", "programmer"); };
  function stripJobs(u) { return C.jobs.filter(function (j) { return j.upload_id === u.id; }).sort(function (a, b) { return String(a.job_no).localeCompare(String(b.job_no), undefined, { numeric: true }); }); }
  function stripInfo(u) {
    var js = stripJobs(u), op = js.filter(open);
    var st = op.some(function (j) { return j.status === "Cutting"; }) ? "Cutting" : op.length && op.every(function (j) { return j.status === "Hold"; }) ? "Hold" : op.length ? "Waiting" : js.length ? "Done" : "Empty";
    var sh = {}; op.forEach(function (j) { var k = sheet(j); sh[k] = (sh[k] || 0) + num(j.qty); });
    var cutting = js.filter(function (j) { return j.status === "Cutting"; })[0];
    var doneAt = js.map(function (j) { return j.done_at; }).filter(Boolean).sort().pop();
    var startAt = js.map(function (j) { return j.started_at; }).filter(Boolean).sort()[0] || null;
    return { jobs: js, open: op, status: st, sheets: sh, time: op.reduce(function (a, j) { return a + mins(j); }, 0), cutting: cutting, doneAt: doneAt, startAt: startAt, late: u.need_by && u.need_by < today() && op.length };
  }
  function queueTab(el) {
    return loadAll().then(function () {
      var all = C.uploads.map(function (u) { return { u: u, i: stripInfo(u) }; });
      var q = all.filter(function (x) { return x.i.status !== "Done" && x.i.status !== "Empty"; })
        .sort(function (a, b) { return (a.u.seq == null ? 1e9 : num(a.u.seq)) - (b.u.seq == null ? 1e9 : num(b.u.seq)) || String(a.u.created_at).localeCompare(String(b.u.created_at)); });
      var doneList = all.filter(function (x) { return x.i.status === "Done"; }).sort(function (a, b) { return String(b.i.doneAt).localeCompare(String(a.i.doneAt)); }).slice(0, 15);
      var plates = q.reduce(function (a, x) { return a + x.i.open.length; }, 0), time = q.reduce(function (a, x) { return a + x.i.time; }, 0), now = q.filter(function (x) { return x.i.status === "Cutting"; }).length;
      el.innerHTML = '<div class="qhead"><div><h2 style="margin:0">Cutting queue</h2><div class="hint">' + q.length + " file(s) · " + plates + " plate(s) · approx. " + hm(time) +  (function () { var pp = q.filter(function (x) { return !x.u.programmed_at; }).length; return pp ? ' · <span class="late">' + pp + " program(s) pending</span>" : " · all programs done ✔"; })() +
        "</div><div class=\"hint\">Cut from the top. Red = still to do, green = done. Click Programming / Cutting when it is done." + (canOrder() ? " Drag a strip (⠿) or use ▲ ▼ to change the order." : "") + "</div></div>" +
        (canUpload() ? '<button class="btn pri bigbtn" id="q-up">⬆ Upload File</button>' : "") + "</div>" +
        '<div class="qshift">⏱ Shift: <b>' + esc(M.r2(num(S().shift_hours) || 8)) + " h per day</b> · Mon–Sat <span class=\"why\">(used for “starts after” and “cut by”)</span>" + (role() === "admin" ? ' <button class="btn xs" id="q-shift">✎ Edit shift</button>' : "") + "</div>" +
        (canOrder() && q.length > 1 ? '<div class="qarr"><b>⇅ Arrange the queue:</b> <button class="btn sm" data-arr="short">⚡ Shortest first</button><button class="btn sm" data-arr="need">📅 Earliest need-by first</button><button class="btn sm" data-arr="urg">🔥 Urgent first, then need-by</button><button class="btn sm" data-arr="late">⚠ Late first</button><span class="why">You see the new order before it is saved.</span></div>' : "") +
        '<div id="q-list" class="qlist">' + (q.length ? (function () { var cum = 0; return q.map(function (x, n) { var h = stripHtml(x.u, x.i, n + 1, n, q.length, cum); cum += x.i.time; return h; }).join(""); })() : '<div class="card nodata">Nothing to cut. ' + (canUpload() ? "Upload a file to add it here." : "") + "</div>") + "</div>" +
        (doneList.length ? '<h3 style="margin:22px 0 6px">Recently cut</h3><div class="qlist done">' + doneList.map(function (x) { return stripHtml(x.u, x.i, "✔", -1, 0); }).join("") + "</div>" : "");
      if ($("q-up")) $("q-up").onclick = function () { A.go("upload"); };
      if ($("q-shift")) $("q-shift").onclick = function (e) { e.stopPropagation(); shiftModal(); };
      el.querySelectorAll("[data-arr]").forEach(function (bt) { bt.onclick = function (e) { e.stopPropagation(); arrangeModal(bt.dataset.arr, q); }; });
      var list = $("q-list");
      el.onclick = function (e) {
        var b = e.target.closest("button[data-q]"); if (b && !b.dataset.q) return;
        if (!b) { var s = e.target.closest(".strip"); if (s && !e.target.closest("button, a, select, .plates")) s.classList.toggle("open"); return; }
        var u = upById(b.closest(".strip").dataset.id), a = b.dataset.q;
        if (a === "up" || a === "dn") { var ids = Array.prototype.map.call(list.querySelectorAll(".strip"), function (x) { return x.dataset.id; }), i = ids.indexOf(u.id), t = a === "up" ? i - 1 : i + 1; if (t < 0 || t >= ids.length) return; ids.splice(t, 0, ids.splice(i, 1)[0]); return saveOrder(ids); }
        if (a === "top") { var ids2 = Array.prototype.map.call(list.querySelectorAll(".strip"), function (x) { return x.dataset.id; }).filter(function (x) { return x !== u.id; }); ids2.unshift(u.id); return saveOrder(ids2); }
        if (a === "start") { if (!u.programmed_at && !window.confirm("The program of " + u.upload_no + " is not marked done. Start cutting anyway?")) return; return setStrip(u, "Cutting", null, b); }
        if (a === "prog") return progDoneModal(u, stripInfo(u));
        if (a === "need") return needModal(u);
        if (a === "done") return cutDoneModal(u, stripInfo(u));
        if (a === "needprog") { M.openModal('<h2>🔒 Programming first</h2><p style="font-size:16px">The programming of <b>' + esc(u.project_code) + " · " + esc(u.upload_no) + "</b> is not done yet.</p><p>Ask the programmer to finish the program and click <b>Programming</b>. Then Cutting can be marked.</p>" + '<div class="foot"><button class="btn pri" id="np-ok">OK</button></div>', { noFocus: true }); $("np-ok").onclick = M.closeModal; return; }
        if (a === "back") return setStrip(u, "Waiting", null, b);
        if (a === "again") return reworkModal(u);
        if (a === "drw") { var sd = C.std.filter(function (x) { return x.id === u.std_id; })[0]; return sd && sd.drawing_path ? dlPath(sd.drawing_path, sd.drawing_name) : M.toast("No drawing for this standard part.", true); }
        if (a === "more") return uploadView(u);
      };
      el.onchange = function (e) {
        var s = e.target.closest("select[data-prio]"); if (!s) return;
        var u = upById(s.closest(".strip").dataset.id);
        rpc("cnc_upload_set", { p_upload: u.id, p: { priority: s.value } }).then(function () { M.toast(u.upload_no + ": " + s.value); return reload(); }).catch(function (er) { M.toast(M.msg(er), true); });
      };
      if (canOrder()) dragSort(list);
    });
  }
  // date when a strip is cut if the machine works shift hours per day, Mon–Sat, from today
  function etaDay(minFromNow) { var h = num(S().shift_hours) || 8; return workday(today(), Math.floor(num(minFromNow) / (h * 60))); }
  function stripHtml(u, i, no, idx, n, cum) {
    var pr = u.priority || "Normal", c = i.cutting, isDone = i.status === "Done";
    var eta = !isDone && cum != null ? etaDay(cum + i.time) : null, willLate = !!(eta && u.need_by && eta > u.need_by);
    var shs = Object.keys(i.sheets).map(function (k) { return "<span>" + esc(k) + (i.sheets[k] > 1 ? " ×" + i.sheets[k] : "") + "</span>"; }).join("");
    var ops = "";
    if (canUpload() && i.jobs.some(function (j) { return j.status === "Done"; })) ops = '<button class="btn" data-q="again" title="Reason + which plate + new file">🛠 Rework</button>';
    var rw = i.open.filter(function (j) { return j.rework_at; });
    var rwHtml = rw.length ? '<div class="rwbox">🛠 <b>Rework</b> – ' + rw.map(function (j) { return "plate " + (i.jobs.indexOf(j) + 1) + " <b>" + esc(j.part_name) + "</b>"; }).join(", ") + ": " + esc(rw[0].rework_reason || "") +
      ' <span class="why">· new file 📄 ' + esc(rw[0].design_file || "") + " · " + esc(rw[0].rework_by || "") + " " + esc(M.fmtDateTime(rw[0].rework_at)) + "</span></div>" : "";
    var dlJob = (function () { var ps = M.uniq(i.open.map(function (j) { return j.design_path; }).filter(Boolean)); return ps.length === 1 && ps[0] !== u.file_path ? i.open.filter(function (j) { return j.design_path === ps[0]; })[0].id : null; })();


    return '<div class="strip st-' + (i.late ? "Late" : i.status) + " pr-" + pr + '" data-id="' + esc(u.id) + '"' + (canOrder() && !isDone ? ' draggable="true"' : "") + ">" +
      '<div class="sl">' + (canOrder() && !isDone ? '<span class="grip" title="Drag to move">⠿</span>' : "") + '<span class="sno">' + no + "</span></div>" +
      '<div class="sm1"><div class="sp">' + esc(u.project_code) + (u.project_title ? ' <span class="stt">' + esc(u.project_title) + "</span>" : "") + "</div>" +
        '<div class="ss"><b>' + (isDone ? i.jobs.length : i.open.length) + " plate" + ((isDone ? i.jobs.length : i.open.length) === 1 ? "" : "s") + "</b>" + (shs ? ' <span class="chips">' + shs + "</span>" : "") + "</div>" +
        '<div class="why">' + (dlJob ? "📄 " + esc(byId(dlJob).design_file || "") + ' <span class="rwtag">new file</span>' : u.file_name ? "📄 " + esc(u.file_name) + (u.version > 1 ? " (v" + esc(u.version) + ")" : "") : i.jobs.some(function (j) { return j.design_path; }) ? "📄 file per plate" : '<span class="late">no file</span>') + (u.notes ? " · " + esc(u.notes) : "") +
          (function () { var js2 = isDone ? i.jobs : i.open, n2 = js2.reduce(function (a, j) { return a + jobChecks(j).length; }, 0); return n2 ? ' · <span class="chkn">☑ ' + n2 + " check point" + (n2 === 1 ? "" : "s") + "</span>" : ""; })() + "</div>" + rwHtml + "</div>" +
      '<div class="sf stime' + (willLate ? " wl" : "") + '"><div class="lb">Cutting time</div><div class="hv">' + (isDone ? hm(i.jobs.reduce(function (a, j) { return a + (num(j.actual_min) || mins(j)); }, 0)) : hm(i.time)) + "</div>" +
        (eta ? '<div class="why">' + (cum ? "starts after " + hm(cum) : "next to cut") + '</div><div class="eta">≈ cut by ' + esc(M.fmtDate(eta)) + (willLate ? ' <b class="late">⚠ late</b>' : "") + "</div>" : "") + "</div>" +
      '<div class="sf"><div class="lb">Designer</div><div>' + esc(u.uploaded_by || "-") + "</div></div>" +
      '<div class="sf"><div class="lb">Need by</div><div class="' + (i.late ? "late" : "") + '">' + (u.need_by ? esc(M.fmtDate(u.need_by)) + (i.late ? " ⚠" : "") : "-") +
        (canNeed(u) && !isDone ? ' <button class="btn xs needbtn" data-q="need" title="Change the need-by date">✎</button>' : "") + "</div></div>" +
      '<div class="sf"><div class="lb">Priority</div>' + (canOrder() && !isDone ? '<select data-prio class="prio-' + pr + '">' + PRIO.map(function (p) { return "<option" + (p === pr ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select>" : '<div class="prio-' + pr + '">' + esc(pr) + "</div>") + "</div>" +
      tilesHtml(u, i, isDone) +
      '<div class="sops">' + dlBtn(u, dlJob, false) + (u.std_id && C.std.some(function (x) { return x.id === u.std_id && x.drawing_path; }) ? '<button class="btn sm" data-q="drw" title="Drawing of the standard part">📐 Drawing</button>' : "") + ops + '<button class="btn sm" data-q="more" title="Plates, file, priority, delete">⋯</button>' +
        (canOrder() && !isDone ? '<span class="updn"><button class="btn sm" data-q="up" title="Up"' + (idx > 0 ? "" : " disabled") + '>▲</button><button class="btn sm" data-q="dn" title="Down"' + (idx < n - 1 ? "" : " disabled") + ">▼</button></span>" : "") + "</div>" +
      '<div class="plates">' + i.jobs.map(function (j, n) { return '<div class="pl"><b>' + (n + 1) + ".</b> " + jobLink(j) + " " + esc(j.part_name) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty " + esc(j.qty) + " · " + hm(j.est_min) + " " + stPill(j.status) + (j.rework_at && j.status !== "Done" ? ' <span class="rwtag">🛠 rework</span>' : "") + checksLine(j) + "</div>"; }).join("") + "</div>" +
      "</div>";
  }
  function ago(from, to) { var m = Math.max(0, Math.round(((to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 60000)); return m < 60 ? m + " min" : m < 1440 ? M.r2(m / 60).toFixed(1).replace(/\.0$/, "") + " h" : M.r2(m / 1440).toFixed(1).replace(/\.0$/, "") + " days"; }
  // two big boxes: Programming (top) and Cutting (below); orange = still to do, green = done
  function tilesHtml(u, i, isDone) {
    var pOk = !!u.programmed_at, cOk = isDone, canP = canProg() && !pOk && !isDone, canC = canCut() && !cOk;
    var box = function (q, ok, can, label, sub, hint) {
      return (can ? '<div class="th">' + hint + "</div>" : "") +
        '<button class="tile ' + (ok ? "ok" : "todo") + '" data-q="' + (can ? q : "") + '"><span class="tl">' + (ok ? "✔ " : "") + label + '</span><span class="ts">' + esc(sub) + "</span></button>";
    };
    var doneBy = (i.jobs[0] && i.jobs[0].done_by) || "";
    return '<div class="tiles">' +
      box("prog", pOk, canP, "Programming", pOk ? (u.programmed_by || "") + " · " + M.fmtDateTime(u.programmed_at) : "pending · " + i.open.length + " plate" + (i.open.length === 1 ? "" : "s") + " · " + i.open.reduce(function (a, j) { return a + num(j.qty); }, 0) + " pcs", "If programming is done, click here") +
      (canC && !pOk ? '<div class="th">Programming must be done first</div><button class="tile todo locked" data-q="needprog"><span class="tl">🔒 Cutting</span><span class="ts">after programming</span></button>' :
      box("done", cOk, canC, "Cutting", cOk ? doneBy + " · " + M.fmtDateTime(i.doneAt) : "pending" + (pOk ? " · " + ago(u.programmed_at) + " since program" : ""), "If cutting is done, click here")) + "</div>";
  }
  function progHtml(u, i) {
    if (u.programmed_at) return '<div class="lb">Program</div><div class="pg-ok">✔ Done</div><div class="why">' + esc(u.programmed_by || "") + " · " + esc(M.fmtDateTime(u.programmed_at)) + "<br>" + ago(u.created_at, u.programmed_at) + " after upload</div>";
    if (i.status === "Done") return '<div class="lb">Program</div><div class="why">not marked</div>';
    var h = (Date.now() - Date.parse(u.created_at)) / 3600000;
    return '<div class="lb">Program</div><div class="pg-wait' + (h > 4 ? " late" : "") + '">⏳ Pending</div><div class="why">waiting ' + ago(u.created_at) + "</div>";
  }
  // ⏱ machine working hours per day (admin)
  function shiftModal() {
    var h = num(S().shift_hours) || 8, q = function (v, l) { return '<button type="button" class="btn sm" data-h="' + v + '">' + l + "</button>"; };
    M.modalForm('<h2>⏱ Shift time</h2><p class="hint">How many hours per day the CNC machine cuts. “Starts after” and “cut by” on every strip, and ⇅ Arrange, are worked out with this. Sunday is off.</p>' +
      '<label for="sh-h">Machine working hours per day</label><input id="sh-h" type="number" min="1" max="24" step="0.5" value="' + esc(h) + '" style="font-size:18px;width:140px"> <span class="why">hours</span>' +
      '<div class="nbq">' + q(8, "1 shift – 8 h") + q(10, "10 h") + q(12, "12 h") + q(16, "2 shifts – 16 h") + q(24, "3 shifts – 24 h") + "</div>",
      "Save shift", function () {
        var v = num($("sh-h").value); if (!(v > 0 && v <= 24)) throw new Error("Hours per day must be between 1 and 24.");
        return M.update("cnc_settings", 1, { shift_hours: v }).then(done("Shift saved: " + v + " h per day."));
      });
    document.querySelectorAll("[data-h]").forEach(function (b) { b.onclick = function () { $("sh-h").value = b.dataset.h; }; });
  }
  // ⇅ suggested order: preview with start / cut-by / late, then save
  function arrangeModal(kind, q) {
    var PR = { Urgent: 0, High: 1, Normal: 2 }, nb = function (x) { return x.u.need_by || "9999-12-31"; };
    var cut = q.filter(function (x) { return x.i.status === "Cutting"; }), rest = q.filter(function (x) { return x.i.status !== "Cutting"; });
    var late0 = function (x) { var c = 0; for (var k = 0; k < q.indexOf(x); k++) c += q[k].i.time; return x.u.need_by && etaDay(c + x.i.time) > x.u.need_by ? 0 : 1; };
    var cmp = { short: function (a, b) { return a.i.time - b.i.time || nb(a).localeCompare(nb(b)); },
      need: function (a, b) { return nb(a).localeCompare(nb(b)) || a.i.time - b.i.time; },
      urg: function (a, b) { return (PR[a.u.priority] || 2) - (PR[b.u.priority] || 2) || nb(a).localeCompare(nb(b)) || a.i.time - b.i.time; },
      late: function (a, b) { return late0(a) - late0(b) || nb(a).localeCompare(nb(b)) || a.i.time - b.i.time; } }[kind];
    var title = { short: "⚡ Shortest first", need: "📅 Earliest need-by first", urg: "🔥 Urgent first, then need-by", late: "⚠ Late first" }[kind];
    var nw = cut.concat(rest.slice().sort(cmp)), row = function (list) {
      var c = 0, lateN = 0;
      var h = list.map(function (x, n) { var e = etaDay(c + x.i.time), l = x.u.need_by && e > x.u.need_by; if (l) lateN++; var r = "<tr" + (l ? ' class="rl"' : "") + "><td>" + (n + 1) + "</td><td><b>" + esc(x.u.project_code) + '</b> <span class="why">' + esc(x.u.upload_no) + "</span></td><td><b>" + hm(x.i.time) + "</b></td><td>" + (x.u.priority !== "Normal" ? esc(x.u.priority) : "") + "</td><td>" + (x.u.need_by ? esc(M.fmtDate(x.u.need_by)) : "-") + "</td><td>" + esc(M.fmtDate(e)) + (l ? " ⚠" : "") + "</td></tr>"; c += x.i.time; return r; }).join("");
      return { h: h, late: lateN };
    };
    var a = row(q), b = row(nw), head = "<thead><tr><th>#</th><th>File</th><th>Time</th><th>Priority</th><th>Need by</th><th>≈ Cut by</th></tr></thead>";
    M.modalForm("<h2>⇅ " + title + '</h2><p class="hint">Files that are cutting now stay on top. Cut by = with ' + (num(S().shift_hours) || 8) + " h per day, Mon–Sat.</p>" +
      '<div class="arrg"><div><h3>Now <span class="why">' + a.late + " late</span></h3><table class='tbl'>" + head + "<tbody>" + a.h + '</tbody></table></div><div><h3>New order <span class="why">' + b.late + " late</span></h3><table class='tbl'>" + head + "<tbody>" + b.h + "</tbody></table></div></div>",
      "✔ Apply this order", function () { return rpc("cnc_queue_order", { p_ids: nw.map(function (x) { return x.u.id; }) }).then(done("Queue arranged: " + title + ".")); }, { wide: true });
  }
  function progDoneModal(u, i) {
    M.modalForm("<h2>✔ Programming done? · " + esc(u.project_code) + '</h2><p class="hint">' + esc(u.upload_no) + (u.file_name ? " · " + esc(u.file_name) : "") + "</p>" +
      '<p style="font-size:16px">Is the program ready for all these plates?</p><div class="donechk">' + i.open.map(function (j) { return "<div>⚙ " + esc(j.part_name) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty <b>" + esc(j.qty) + "</b></div>"; }).join("") + "</div>" +
      '<div class="warnbox">Are you sure? After this the operator can cut. Only the admin can remove the mark.</div>',
      "Yes – programming done", function () { return rpc("cnc_upload_program", { p_upload: u.id, p_done: true }).then(done(u.upload_no + " – programming done.")); });
  }
  function needModal(u) {
    var d0 = u.need_by || "", btn = function (n, l) { return '<button type="button" class="btn sm" data-d="' + addDays(today(), n) + '">' + l + "</button>"; };
    M.modalForm("<h2>Need by · " + esc(u.project_code) + " · " + esc(u.upload_no) + '</h2><p class="hint">For all plates of this file that are not cut yet. Only the designer who uploaded it (' + esc(u.uploaded_by || "") + ") or the admin can change it.</p>" +
      '<label for="nb-d">Need by</label><input id="nb-d" type="date" value="' + esc(d0) + '" style="font-size:16px">' +
      '<div class="nbq">' + btn(1, "Tomorrow") + btn(2, "+2 days") + btn(3, "+3 days") + btn(7, "+1 week") + '<button type="button" class="btn sm" data-d="">No date</button></div>',
      "Save", function () { return rpc("cnc_upload_set", { p_upload: u.id, p: { need_by: $("nb-d").value } }).then(done("Need by saved.")); });
    document.querySelectorAll(".nbq [data-d]").forEach(function (b) { b.onclick = function () { $("nb-d").value = b.dataset.d; }; });
  }
  function cutDoneModal(u, i) {
    M.modalForm("<h2>Cutting done · " + esc(u.project_code) + '</h2><p class="hint">' + esc(u.upload_no) + (u.file_name ? " · " + esc(u.file_name) : "") + "</p>" +
      '<p style="font-size:16px">Are all these plates cut?</p><div class="donechk">' + i.open.map(function (j) { return "<div>✔ " + esc(j.part_name) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty <b>" + esc(j.qty) + "</b></div>"; }).join("") + "</div>" +
      (!u.programmed_at ? '<div class="warnbox">The program of this file was not marked done.</div>' : "") +
      (i.open.some(function (j) { return jobChecks(j).length; }) ? '<p style="font-size:15px;margin:12px 0 4px"><b>☑ Check the cut parts</b> – tick every check point:</p><div class="cd-ck">' +
        i.open.map(function (j) { var c = jobChecks(j); return '<div class="cd-pl"><b>' + (i.jobs.indexOf(j) + 1) + ". " + esc(j.part_name) + "</b>" + (c.length ? c.map(function (x) { return '<label><input type="checkbox" class="cd-c" value="' + esc(x) + '"> ' + esc(x) + "</label>"; }).join("") : ' <span class="why">no check points</span>') + "</div>"; }).join("") + "</div>" : ""),
      "OK – all cut", function () {
        var all = document.querySelectorAll(".cd-c"), ticked = document.querySelectorAll(".cd-c:checked");
        if (ticked.length < all.length) throw new Error("Tick every check point after checking the parts (" + ticked.length + " of " + all.length + " ticked).");
        var note = i.open.filter(function (j) { return jobChecks(j).length; }).map(function (j) { return (i.jobs.indexOf(j) + 1) + ". " + j.part_name + ": " + jobChecks(j).join(", "); }).join(" · ");
        return rpc("cnc_upload_status", { p_upload: u.id, p_status: "Done", p_note: note ? "Check points OK – " + note : null }).then(done(u.project_code + " – cutting done."));
      });
  }
  function setStrip(u, st, note, b) {
    if (b) b.disabled = true;
    return rpc("cnc_upload_status", { p_upload: u.id, p_status: st, p_note: note }).then(function () { M.toast(u.upload_no + (st === "Cutting" ? " – cutting started." : st === "Done" ? " – cut." : " – back in the queue.")); return reload(); })
      .catch(function (e) { if (b) b.disabled = false; M.toast(M.msg(e), true); });
  }
  function saveOrder(ids) { return rpc("cnc_queue_order", { p_ids: ids }).then(reload).catch(function (e) { M.toast(M.msg(e), true); return reload(); }); }
  function dragSort(list) {
    var drag = null;
    list.addEventListener("dragstart", function (e) { drag = e.target.closest(".strip"); if (!drag) return; drag.classList.add("dragging"); try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", drag.dataset.id); } catch (x) {} });
    list.addEventListener("dragover", function (e) {
      if (!drag) return; e.preventDefault();
      var over = e.target.closest(".strip"); if (!over || over === drag) return;
      var r = over.getBoundingClientRect();
      list.insertBefore(drag, e.clientY > r.top + r.height / 2 ? over.nextSibling : over);
    });
    list.addEventListener("drop", function (e) { e.preventDefault(); });
    list.addEventListener("dragend", function () {
      if (!drag) return; drag.classList.remove("dragging"); drag = null;
      var ids = Array.prototype.map.call(list.querySelectorAll(".strip"), function (x) { return x.dataset.id; });
      var old = C.uploads.filter(function (u) { return ids.indexOf(u.id) >= 0; }).sort(function (a, b) { return num(a.seq) - num(b.seq); }).map(function (u) { return u.id; });
      if (ids.join() !== old.join()) saveOrder(ids);
    });
  }


  /* ======================= Dashboard ======================= */
  function area(j) { return j.size_x && j.size_y ? num(j.size_x) * num(j.size_y) * num(j.qty) / 1e6 : 0; }
  function m2(v) { return M.r2(v) + " m²"; }
  var dashF = {};
  function dashTab(el) {
    return loadAll().then(function () {
      var rows = C.jobs.map(function (j) { var u = upOf(j) || {}; return { j: j, u: u }; });
      var uq = function (fn) { return M.uniq(rows.map(fn).filter(Boolean)).sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true }); }); };
      var sel = function (k, label, vals) { return '<select data-f="' + k + '"><option value="">' + esc(label) + "</option>" + vals.map(function (v) { return '<option value="' + esc(v) + '"' + (String(dashF[k] || "") === String(v) ? " selected" : "") + ">" + esc(v) + "</option>"; }).join("") + "</select>"; };
      el.innerHTML = '<div class="card"><div class="filters">' +
        '<select data-f="status">' + [["", "Not cut yet"], ["Waiting", "To cut"], ["Cutting", "Cutting now"], ["Rework", "🛠 Rework (to cut)"], ["Done30", "Cut – last 30 days"], ["Done", "Cut – all"], ["*", "All"]].map(function (o) { return '<option value="' + o[0] + '"' + ((dashF.status || "") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" +
        sel("project", "All projects", uq(function (r) { return r.j.project_code; })) + sel("designer", "All designers", uq(function (r) { return r.j.designer; })) +
        sel("material", "All materials", uq(function (r) { return r.j.material; })) + sel("thickness", "All thicknesses", uq(function (r) { return th(r.j.thickness) + " mm"; })) +
        sel("priority", "All priorities", PRIO.slice().reverse()) + sel("program", "Program: all", ["Done", "Pending"]) + sel("need", "Need by: any", ["Late", "Next 7 days"]) +
        '<label class="dfr">Uploaded from <input type="date" data-f="from" value="' + esc(dashF.from || "") + '"></label><label class="dfr">to <input type="date" data-f="to" value="' + esc(dashF.to || "") + '"></label>' +
        '<button class="btn sm" id="df-clr">Clear</button><span style="flex:1"></span><button class="btn" id="df-x">⬇ Excel</button></div>' +
        '<div id="df-on" class="hint"></div></div>' +
        '<div class="hours" id="d-h"></div>' +
        '<div id="d-k" style="margin:12px 0"></div>' +
        '<div class="card"><h3>Projects – plates, material, hours, programming, cutting</h3><p class="hint">Every project code with the filters above (all statuses). Click a project to look only at it.</p><div id="d-prs"></div></div>' +
        '<div class="card" style="margin-top:12px"><h3>🛠 Rework – total, hours, by project</h3><p class="hint">All reworks with the filters above (all statuses). Rework hours = approx. cutting time of the plate × times reworked.</p><div class="rwk" id="d-rwk"></div>' +
          '<div class="grid"><div><h3>Reworks by project</h3><div id="d-rwp"></div></div><div><h3>Reworks by reason</h3><div id="d-rwr"></div></div></div>' +
          '<div style="margin-top:10px"><h3>Rework hours by project</h3><div id="d-rwh"></div></div>' +
          '<h3 style="margin-top:14px">Which plate, why, new file</h3><div id="d-rw"></div></div>' +
        '<div style="height:12px"></div>' +
        '<div class="card"><h3>What to cut – by sheet (material + thickness)</h3><p class="hint">Plates, quantity, sheet area (size × qty) and approx. hours. Click a row to filter.</p><div id="d-sheet"></div></div>' +
        '<div class="grid" style="margin-top:12px"><div class="card"><h3>Sheets to cut – material + thickness (m²)</h3><div id="d-pie1"></div></div><div class="card"><h3>Plates by thickness</h3><div id="d-pie2"></div></div></div>' +
        '<div class="grid" style="margin-top:12px"><div class="card"><h3>By designer (hours)</h3><div id="d-des"></div></div><div class="card"><h3>By project (hours)</h3><div id="d-prj"></div></div></div>' +
        '<div class="card" style="margin-top:12px"><h3>Programming and cutting time per file</h3><p class="hint" id="d-avg"></p><div id="d-pg"></div></div>';
      var pass = function (r, skip) {
        var j = r.j, u = r.u, f = dashF;
        var st = skip === "status" ? "*" : f.status || "";
        if (f.from && String(u.created_at || j.created_at || "").slice(0, 10) < f.from) return false;
        if (f.to && String(u.created_at || j.created_at || "").slice(0, 10) > f.to) return false;
        if (st === "" && j.status === "Done") return false;
        if (st === "Rework" && !(j.rework_at && j.status !== "Done")) return false;
        if (st === "Done" && j.status !== "Done") return false;
        if (st === "Waiting" && j.status !== "Waiting") return false;
        if (st === "Cutting" && j.status !== "Cutting") return false;
        if (st === "Done30" && !(j.status === "Done" && j.done_at && j.done_at.slice(0, 10) >= addDays(today(), -30))) return false;
        if (skip !== "project" && f.project && j.project_code !== f.project) return false;
        if (skip !== "designer" && f.designer && j.designer !== f.designer) return false;
        if (skip !== "material" && f.material && j.material !== f.material) return false;
        if (skip !== "thickness" && f.thickness && th(j.thickness) + " mm" !== f.thickness) return false;
        if (f.priority && j.priority !== f.priority) return false;
        if (f.program === "Done" && !u.programmed_at) return false;
        if (f.program === "Pending" && u.programmed_at) return false;
        if (f.need === "Late" && !isLate(j)) return false;
        if (f.need === "Next 7 days" && !(j.need_by && j.need_by >= today() && j.need_by <= addDays(today(), 7))) return false;
        return true;
      };
      var R = rows.filter(function (r) { return pass(r); }), J = R.map(function (r) { return r.j; });
      var files = M.uniq(R.map(function (r) { return r.u.id; }).filter(Boolean)).map(upById).filter(Boolean);
      var on = Object.keys(dashF).filter(function (k) { return dashF[k]; });
      $("df-on").textContent = on.length ? "Filters: " + on.map(function (k) { return k + " = " + dashF[k]; }).join(" · ") : "Showing everything not cut yet. Pick a filter to look at one material, thickness, designer…";
      var openJ = J.filter(function (j) { return j.status !== "Done"; }), sumH = function (r) { return r.reduce(function (a, j) { return a + mins(j); }, 0); };
      var ready = openJ.filter(function (j) { return (upOf(j) || {}).programmed_at; });
      var progBox = function (all, rd) {
        var pend = all.filter(function (j) { return rd.indexOf(j) < 0; }), fl = M.uniq(pend.map(function (j) { return j.upload_id; }).filter(Boolean)).length;
        return '<div class="hsm hprog' + (pend.length ? " todo" : " done") + '"><div class="lb">Programming pending</div><div class="hn2">' + fl + " file" + (fl === 1 ? "" : "s") + '</div><div class="why">' + pend.length + " plate(s) · " + pend.reduce(function (a, j) { return a + num(j.qty); }, 0) + " pcs</div></div>" +
          '<div class="hsm"><div class="lb">Programmed, to cut</div><div class="hn2 pg-ok">' + (function (n) { return n + " file" + (n === 1 ? "" : "s"); })(M.uniq(rd.map(function (j) { return j.upload_id; }).filter(Boolean)).length) + '</div><div class="why">' + rd.length + " plate(s) · " + hm(sumH(rd)) + " cutting</div></div>";
      };
      var late0 = 0, late = openJ.filter(isLate), wk = openJ.filter(function (j) { return !isLate(j) && j.need_by && j.need_by <= addDays(today(), 7); });
      $("d-h").innerHTML = '<div class="hbig"><div class="lb">Cutting pending</div><div class="hn">' + hm(sumH(openJ)) + '</div><div class="why">' + openJ.length + " plate(s) not cut yet</div></div>" +
        progBox(openJ, ready) +
        '<div class="hsm"><div class="lb">Late</div><div class="hn2 late">' + hm(sumH(late)) + '</div></div><div class="hsm"><div class="lb">Due in 7 days</div><div class="hn2">' + hm(sumH(wk)) + '</div></div><div class="hsm"><div class="lb">Later / no date</div><div class="hn2">' + hm(sumH(openJ) - sumH(late) - sumH(wk)) + "</div></div>";
      M.counts($("d-k"), [
        { label: "Files", value: files.length }, { label: "Plates", value: J.length }, { label: "Total qty", value: J.reduce(function (a, j) { return a + num(j.qty); }, 0) },
        { label: "Sheet area", value: m2(J.reduce(function (a, j) { return a + area(j); }, 0)) }, { label: "Approx. cutting time", value: hm(J.reduce(function (a, j) { return a + mins(j); }, 0)) },
        { label: "Programs pending", value: files.filter(function (u) { return !u.programmed_at && stripInfo(u).status !== "Done"; }).length, cls: "g3" },
        { label: "Late plates", value: J.filter(isLate).length, cls: "g4" },
        { label: "Rework to cut", value: J.filter(function (j) { return j.rework_at && j.status !== "Done"; }).length, cls: "g4" }]);
      // projects summary (filters except status)
      var PR = rows.filter(function (r) { return pass(r, "status"); }), pg2 = {};
      PR.forEach(function (r) {
        var j = r.j, k = j.project_code, x = pg2[k] || (pg2[k] = { code: k, title: j.project_title || "", files: {}, plates: 0, cut: 0, qty: 0, mat: {}, minCut: 0, minOpen: 0, progFiles: {}, rework: 0, reworkOpen: 0, last: "" });
        x.plates++; x.qty += num(j.qty); if (r.u.id) x.files[r.u.id] = 1;
        var mk = sheet(j); x.mat[mk] = (x.mat[mk] || 0) + num(j.qty);
        if (j.status === "Done") { x.cut++; x.minCut += num(j.actual_min) || mins(j); if (String(j.done_at || "") > x.last) x.last = j.done_at; } else { x.minOpen += mins(j); if (r.u.id && !r.u.programmed_at) x.progFiles[r.u.id] = 1; }
        if (j.recuts) x.rework += num(j.recuts); if (j.rework_at && j.status !== "Done") x.reworkOpen++;
      });
      var prs = Object.keys(pg2).map(function (k) { var x = pg2[k]; x.nFiles = Object.keys(x.files).length; x.nProg = Object.keys(x.progFiles).length; x.state = x.cut === x.plates ? "All cut" : x.nProg ? "Programming pending" : "Cutting pending"; return x; })
        .sort(function (a, b) { return b.minOpen - a.minOpen || String(a.code).localeCompare(String(b.code), undefined, { numeric: true }); });
      M.table($("d-prs"), { rows: prs, empty: "No projects for these filters.", columns: [
        { key: "code", label: "Project", fmt: function (x) { return '<span class="jobno" data-prj="' + esc(x.code) + '">' + esc(x.code) + '</span><div class="why">' + esc(x.title) + "</div>"; } },
        { key: "nFiles", label: "Files", num: true },
        { key: "cut", label: "Plates cut", num: true, fmt: function (x) { return "<b>" + x.cut + "</b> / " + x.plates; } },
        { key: "open", label: "Plates to cut", num: true, fmt: function (x) { return x.plates - x.cut ? "<b>" + (x.plates - x.cut) + "</b>" : "-"; }, sort: function (x) { return x.plates - x.cut; } },
        { key: "qty", label: "Qty (pcs)", num: true },
        { key: "mat", label: "Material", fmt: function (x) { return '<span class="chips">' + Object.keys(x.mat).map(function (m) { return "<span>" + esc(m) + " ×" + x.mat[m] + "</span>"; }).join("") + "</span>"; }, sort: function (x) { return Object.keys(x.mat).join(","); } },
        { key: "minCut", label: "Hours cut", num: true, fmt: function (x) { return hm(x.minCut); } },
        { key: "minOpen", label: "Hours pending", num: true, fmt: function (x) { return x.minOpen ? "<b>" + hm(x.minOpen) + "</b>" : "-"; } },
        { key: "nProg", label: "Programming pending", num: true, fmt: function (x) { return x.nProg ? '<span class="late">' + x.nProg + " file" + (x.nProg === 1 ? "" : "s") + "</span>" : x.cut === x.plates ? "-" : '<span class="pg-ok">✔ done</span>'; } },
        { key: "state", label: "Status", fmt: function (x) { return M.pill(x.state, x.state === "All cut" ? "ok" : x.state === "Programming pending" ? "bad" : "warn"); } },
        { key: "rework", label: "Rework", num: true, fmt: function (x) { return x.rework ? x.rework + (x.reworkOpen ? ' <span class="rwtag">' + x.reworkOpen + " to cut</span>" : "") : "-"; } },
        { key: "last", label: "Last cut", fmt: function (x) { return x.last ? esc(M.fmtDate(x.last.slice(0, 10))) : "-"; } }],
        foot: function (r) { var t = function (k) { return r.reduce(function (a, x) { return a + num(x[k]); }, 0); }; return ["<b>" + r.length + " projects</b>", "<b>" + t("nFiles") + "</b>", "<b>" + t("cut") + " / " + t("plates") + "</b>", "<b>" + (t("plates") - t("cut")) + "</b>", "<b>" + t("qty") + "</b>", "", "<b>" + hm(t("minCut")) + "</b>", "<b>" + hm(t("minOpen")) + "</b>", "<b>" + t("nProg") + "</b>", "", "<b>" + t("rework") + "</b>", ""]; } });
      $("d-prs").querySelectorAll("[data-prj]").forEach(function (x) { x.onclick = function () { dashF.project = x.dataset.prj; dashF.status = "*"; dashTab(el); }; });
      // rework list
      var rwl = PR.filter(function (r) { return r.j.recuts > 0 || r.j.rework_at; }).sort(function (a, b) { return String(b.j.rework_at || "").localeCompare(String(a.j.rework_at || "")); });
      var rwN = function (r) { return Math.max(1, num(r.j.recuts)); }, rwMin = function (r) { return mins(r.j) * rwN(r); };
      var rwOpen = rwl.filter(function (r) { return r.j.status !== "Done"; }), rwDone = rwl.filter(function (r) { return r.j.status === "Done"; });
      var rwProj = M.uniq(rwl.map(function (r) { return r.j.project_code; })).length;
      $("d-rwk").innerHTML = [["Total reworks", rwl.reduce(function (a, r) { return a + rwN(r); }, 0)], ["Plates reworked", rwl.length], ["Rework to cut", rwOpen.length], ["Rework cut again", rwDone.length],
        ["Rework hours (total)", hm(rwl.reduce(function (a, r) { return a + rwMin(r); }, 0))], ["Rework hours pending", hm(rwOpen.reduce(function (a, r) { return a + mins(r.j); }, 0))], ["Projects with rework", rwProj]]
        .map(function (x) { return '<div><div class="n">' + esc(x[1]) + '</div><div class="lb">' + esc(x[0]) + "</div></div>"; }).join("");
      if (rwl.length) {
        M.pie("d-rwp", M.groupSum(rwl, function (r) { return r.j.project_code; }, rwN), { donut: true, top: 8, fmt: function (v) { return v + " rework" + (v === 1 ? "" : "s"); }, onClick: function (l) { dashF.project = l; dashF.status = "*"; dashTab(el); } });
        M.pie("d-rwr", M.groupSum(rwl, function (r) { return r.j.rework_reason || "(no reason – old cut again)"; }, rwN), { donut: true, top: 8, fmt: function (v) { return v + " rework" + (v === 1 ? "" : "s"); } });
        M.bars("d-rwh", M.groupSum(rwl, function (r) { return r.j.project_code; }, function (r) { return rwMin(r) / 60; }).map(function (x) { return { label: x.label, value: M.r2(x.value) }; }), { fmt: function (v) { return v + " h"; }, onClick: function (l) { dashF.project = l; dashF.status = "*"; dashTab(el); } });
      } else ["d-rwp", "d-rwr", "d-rwh"].forEach(function (id) { $(id).innerHTML = '<div class="hint">No rework.</div>'; });
      M.table($("d-rw"), { rows: rwl, empty: "No rework for these filters.", columns: [
        { key: "p", label: "Project · file", fmt: function (r) { return "<b>" + esc(r.j.project_code) + '</b><div class="why"><span class="jobno" data-up="' + esc(r.u.id || "") + '">' + esc(r.u.upload_no || "") + "</span></div>"; }, sort: function (r) { return r.j.project_code; } },
        { key: "pl", label: "Plate", fmt: function (r) { var n = stripJobs(r.u).indexOf(r.j) + 1; return "<b>Plate " + n + "</b> · " + jobLink(r.j) + '<div class="why">' + esc(r.j.part_name) + " · " + esc(sheet(r.j)) + " · qty " + esc(r.j.qty) + "</div>"; }, sort: function (r) { return r.j.job_no; } },
        { key: "why", label: "Reason", fmt: function (r) { return esc(r.j.rework_reason || "-") + (r.j.recuts > 1 ? ' <span class="why">(' + r.j.recuts + "×)</span>" : ""); }, sort: function (r) { return r.j.rework_reason || ""; } },
        { key: "f", label: "New file", fmt: function (r) { return r.j.rework_at ? "📄 " + esc(r.j.design_file || "") + (r.j.rework_from ? '<div class="why">old: <s>' + esc(r.j.rework_from) + "</s> 🔒</div>" : "") : "-"; }, sort: function (r) { return r.j.design_file || ""; } },
        { key: "by", label: "By / when", fmt: function (r) { return esc(r.j.rework_by || "") + '<div class="why">' + esc(r.j.rework_at ? M.fmtDateTime(r.j.rework_at) : "") + "</div>"; }, sort: function (r) { return r.j.rework_at || ""; } },
        { key: "st", label: "Status", fmt: function (r) { var u2 = r.u; return r.j.status === "Done" ? '<span class="pg-ok">✔ cut again</span><div class="why">' + esc(r.j.done_by || "") + " · " + esc(M.fmtDateTime(r.j.done_at)) + "</div>" : !u2.programmed_at ? '<span class="late">programming pending</span>' : '<span class="pg-wait">to cut</span>'; }, sort: function (r) { return r.j.status; } },
        { key: "d", label: "", fmt: function (r) { return r.j.rework_at ? dlBtn(r.u, r.j.id, false) : ""; } }] });
      // by sheet
      var g = {}; J.forEach(function (j) { var k = sheet(j); var x = g[k] || (g[k] = { sheet: k, material: j.material, thickness: th(j.thickness) + " mm", plates: 0, qty: 0, area: 0, min: 0 }); x.plates++; x.qty += num(j.qty); x.area += area(j); x.min += mins(j); });
      var sh = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.min - a.min; });
      M.table($("d-sheet"), { rows: sh, empty: "Nothing to cut for these filters.", columns: [
        { key: "sheet", label: "Sheet", fmt: function (x) { return '<span class="sheet" style="cursor:pointer" data-sh="' + esc(x.material) + "|" + esc(x.thickness) + '">' + esc(x.sheet) + "</span>"; } },
        { key: "plates", label: "Plates", num: true }, { key: "qty", label: "Qty", num: true }, { key: "area", label: "Area", num: true, fmt: function (x) { return m2(x.area); } }, { key: "min", label: "Approx. time", num: true, fmt: function (x) { return hm(x.min); } },
        { key: "stock", label: "Sheet stock", fmt: function (x) { var st = stockOf(x.material, x.thickness); return st ? esc(M.r2(st.qty)) + " sheets " + stockPill(st) : '<span class="why">not in stock list</span>'; }, sort: function (x) { var st = stockOf(x.material, x.thickness); return st ? st.qty : -1; } }],
        foot: function (r) { return ["<b>Total</b>", "<b>" + r.reduce(function (a, x) { return a + x.plates; }, 0) + "</b>", "<b>" + r.reduce(function (a, x) { return a + x.qty; }, 0) + "</b>", "<b>" + m2(r.reduce(function (a, x) { return a + x.area; }, 0)) + "</b>", "<b>" + hm(r.reduce(function (a, x) { return a + x.min; }, 0)) + "</b>", ""]; } });
      $("d-sheet").querySelectorAll("[data-sh]").forEach(function (x) { x.onclick = function () { var p2 = x.dataset.sh.split("|"); dashF.material = p2[0]; dashF.thickness = p2[1]; dashTab(el); }; });
      var bars = function (id, key, fn, val, fmt) { M.bars(id, M.groupSum(J, fn, val).map(function (x) { return { label: x.label, value: M.r2(x.value) }; }), { fmt: fmt, onClick: function (l) { dashF[key] = l; dashTab(el); } }); };
      var hv = function (j) { return mins(j) / 60; }, hf = function (v) { return v + " h"; };
      var av = function (j) { return area(j) || 0.0001; };
      M.pie("d-pie1", M.groupSum(J.filter(function (j) { return area(j) > 0; }), sheet, area).map(function (x) { return { label: x.label, value: M.r2(x.value) }; }),
        { donut: true, top: 8, fmt: function (v) { return v + " m²"; }, onClick: function (l) { var t = l.match(/^(.*) (\d+(?:\.\d+)?) mm$/); if (t) { dashF.material = t[1]; dashF.thickness = t[2] + " mm"; dashTab(el); } } });
      M.pie("d-pie2", M.groupSum(J, function (j) { return th(j.thickness) + " mm"; }, function (j) { return num(j.qty); }),
        { donut: true, top: 8, fmt: function (v) { return v + " plate" + (v === 1 ? "" : "s"); }, onClick: function (l) { dashF.thickness = l; dashTab(el); } });
      bars("d-des", "designer", function (j) { return j.designer || "-"; }, hv, hf);
      bars("d-prj", "project", function (j) { return j.project_code; }, hv, hf);
      // programming / cutting time per file
      var ft = files.map(function (u) {
        var i = stripInfo(u);
        return { u: u, i: i, wait: u.programmed_at ? (Date.parse(u.programmed_at) - Date.parse(u.created_at)) / 60000 : null, cut: u.programmed_at && i.doneAt ? Math.max(0, (Date.parse(i.doneAt) - Date.parse(u.programmed_at)) / 60000) : null,
          toDone: i.doneAt ? (Date.parse(i.doneAt) - Date.parse(u.created_at)) / 60000 : null };
      }).sort(function (a, b) { return String(b.u.created_at).localeCompare(String(a.u.created_at)); });
      var avg = function (k) { var v = ft.map(function (x) { return x[k]; }).filter(function (x) { return x != null; }); return v.length ? hm(v.reduce(function (a, x) { return a + x; }, 0) / v.length) : "-"; };
      $("d-avg").innerHTML = "Average: program done → cutting done <b>" + avg("cut") + "</b> · upload → cutting done <b>" + avg("toDone") + "</b>";
      M.table($("d-pg"), { rows: ft, empty: "No files for these filters.", columns: [
        { key: "no", label: "File", fmt: function (x) { return '<span class="jobno" data-up="' + esc(x.u.id) + '">' + esc(x.u.upload_no) + '</span><div class="why">' + esc(x.u.project_code) + "</div>"; }, sort: function (x) { return x.u.upload_no; } },
        { key: "des", label: "Designer", fmt: function (x) { return esc(x.u.uploaded_by || ""); }, sort: function (x) { return x.u.uploaded_by; } },
        { key: "up", label: "Uploaded", fmt: function (x) { return esc(M.fmtDateTime(x.u.created_at)); }, sort: function (x) { return x.u.created_at; } },
        { key: "pg", label: "Program done", fmt: function (x) { return x.u.programmed_at ? '<span class="pg-ok">✔</span> ' + esc(M.fmtDateTime(x.u.programmed_at)) + '<div class="why">' + esc(x.u.programmed_by || "") + "</div>" : '<span class="pg-wait' + ((Date.now() - Date.parse(x.u.created_at)) > 4 * 3600000 && x.i.status !== "Done" ? " late" : "") + '">⏳ pending</span><div class="why">' + (x.i.status === "Done" ? "not marked" : x.i.open.length + " plate(s) · " + x.i.open.reduce(function (t, j) { return t + num(j.qty); }, 0) + " pcs") + "</div>"; }, sort: function (x) { return x.u.programmed_at || "0"; } },
        { key: "dn", label: "Cutting done", fmt: function (x) { return x.i.status === "Done" ? '<span class="pg-ok">✔</span> ' + esc(M.fmtDateTime(x.i.doneAt)) + '<div class="why">' + esc((x.i.jobs[0] && x.i.jobs[0].done_by) || "") + (x.cut != null ? " · " + hm(x.cut) + " after program" : "") + "</div>" : '<span class="pg-wait">⏳ pending</span>' + (x.u.programmed_at ? '<div class="why">' + ago(x.u.programmed_at) + " since program</div>" : ""); }, sort: function (x) { return x.i.doneAt || ""; } }] });
      el.querySelectorAll("select[data-f], input[data-f]").forEach(function (s2) { s2.onchange = function () { dashF[s2.dataset.f] = s2.value; dashTab(el); }; });
      $("df-clr").onclick = function () { dashF = {}; dashTab(el); };
      $("df-x").onclick = function () {
        M.exportExcel("CNC dashboard " + today(), [
          { name: "By project", header: ["Project", "Title", "Files", "Plates", "Plates cut", "Plates to cut", "Qty", "Material", "Hours cut", "Hours pending", "Files programming pending", "Status", "Rework", "Last cut"],
            rows: prs.map(function (x) { return [x.code, x.title, x.nFiles, x.plates, x.cut, x.plates - x.cut, x.qty, Object.keys(x.mat).map(function (m) { return m + " x" + x.mat[m]; }).join(", "), hrs(x.minCut), hrs(x.minOpen), x.nProg, x.state, x.rework, x.last ? x.last.slice(0, 10) : ""]; }) },
          { name: "Rework", header: ["Project", "File", "Plate no.", "Plate", "Material", "Thickness", "Qty", "Reason", "Times", "Rework hours", "New file", "Old file", "By", "When", "Status"],
            rows: rwl.map(function (r) { return [r.j.project_code, r.u.upload_no || "", r.j.job_no, r.j.part_name, r.j.material, num(r.j.thickness), r.j.qty, r.j.rework_reason || "", rwN(r), hrs(rwMin(r)), r.j.rework_at ? r.j.design_file : "", r.j.rework_from || "", r.j.rework_by || "", r.j.rework_at ? M.fmtDateTime(r.j.rework_at) : "", r.j.status === "Done" ? "Cut again" : "To cut"]; }) },
          { name: "By sheet", header: ["Material", "Thickness", "Plates", "Qty", "Area m2", "Approx hours"], rows: sh.map(function (x) { return [x.material, x.thickness, x.plates, x.qty, M.r2(x.area), hrs(x.min)]; }) },
          { name: "Plates", header: ["Plate no.", "Project", "File", "Plate", "Material", "Thickness", "Size X", "Size Y", "Qty", "Approx min", "Designer", "Need by", "Priority", "Status", "Rework", "Cut by", "Cut on"],
            rows: J.map(function (j) { return [j.job_no, j.project_code, (upOf(j) || {}).upload_no || "", j.part_name, j.material, num(j.thickness), j.size_x || "", j.size_y || "", j.qty, j.est_min || "", j.designer || "", j.need_by || "", j.priority, ST_LABEL[j.status], j.recuts || "", j.done_by || "", j.done_at ? M.fmtDateTime(j.done_at) : ""]; }) },
          { name: "Files", header: ["File", "Project", "Designer", "Uploaded", "Program done", "Programmed by", "Upload to program (h)", "Cutting done", "Program to cutting done (h)"],
            rows: ft.map(function (x) { return [x.u.upload_no, x.u.project_code, x.u.uploaded_by || "", M.fmtDateTime(x.u.created_at), x.u.programmed_at ? M.fmtDateTime(x.u.programmed_at) : "pending", x.u.programmed_by || "", x.wait != null ? hrs(x.wait) : "", x.i.doneAt ? M.fmtDateTime(x.i.doneAt) : "", x.cut != null ? hrs(x.cut) : ""]; }) }]);
      };
    });
  }

  /* ---------- revision file (header button) ---------- */
  function headerBits() {
    var r = document.querySelector(".app-head .r"); if (!r || document.getElementById("cnc-ver")) return;
    var b = document.createElement("button"); b.className = "btn sm"; b.id = "cnc-ver"; b.title = "Revision history"; b.textContent = "📄 " + VERSION;
    b.onclick = versionModal; r.insertBefore(b, r.firstChild);
    if (canUpload()) { var m = document.createElement("button"); m.className = "btn sm"; m.id = "cnc-mst"; m.textContent = "☑ Check point master"; m.onclick = masterModal; r.insertBefore(m, r.firstChild); }
    if (role() === "admin") { var g = document.createElement("button"); g.className = "btn sm"; g.id = "cnc-rights"; g.textContent = "👤 Rights"; g.onclick = rightsModal; r.insertBefore(g, r.firstChild); }
  }
  /* ---------- 👤 Rights: who may mark Programming / Cutting (admin) ---------- */
  function rightsModal() {
    rpc("cnc_rights").then(function (us) {
      us = us || [];
      M.modalForm('<h2>👤 Rights – who may mark done</h2><p class="hint">Only the people ticked here (and the admin) can click ✔ Programming done or ✔ Cutting done. Give the right to people by name, not to everybody.</p>' +
        '<div class="wrapx"><table class="tbl rt"><thead><tr><th>Person</th><th>CNC role</th><th style="text-align:center">✔ Programming done</th><th style="text-align:center">✔ Cutting done</th></tr></thead><tbody>' +
        us.map(function (x) { var adm = x.role === "admin"; return "<tr><td><b>" + esc(x.name) + '</b><div class="why">' + esc(x.email) + "</div></td><td>" + esc(x.role) + "</td>" +
          '<td style="text-align:center"><input type="checkbox" class="rt-p" value="' + esc(x.email) + '"' + (x.prog || adm ? " checked" : "") + (adm ? " disabled title=\"Admin can always\"" : "") + "></td>" +
          '<td style="text-align:center"><input type="checkbox" class="rt-c" value="' + esc(x.email) + '"' + (x.cut || adm ? " checked" : "") + (adm ? " disabled title=\"Admin can always\"" : "") + "></td></tr>"; }).join("") +
        "</tbody></table></div>" + (us.length ? "" : '<p class="why">No users have CNC access yet – give access in the portal Admin page.</p>') + '<p class="why">Admin can always mark. A person must also have access to CNC (portal Admin page).</p>',
        "Save rights", function () {
          var g = function (c) { return Array.prototype.map.call(document.querySelectorAll("." + c + ":checked:not(:disabled)"), function (x) { return x.value; }); };
          return rpc("cnc_rights_set", { p_prog: g("rt-p"), p_cut: g("rt-c") }).then(done("Rights saved."));
        }, { wide: true });
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  /* ---------- ☑ Check point master ---------- */
  function masterModal() {
    var rows = C.lists.filter(function (x) { return x.kind === "checkpoint" && x.active; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    M.openModal('<h2>☑ Check point master</h2><p class="hint">Fixed check points that come again and again. They show in every check point box (📋 Master list) so the plate is filled in a few clicks.</p>' +
      '<label for="cm-new">Add check points <span class="why">(one per line – you can paste many)</span></label><textarea id="cm-new" rows="4" style="width:100%" placeholder="All holes through and clean&#10;No burr on edges&#10;Size as per drawing ±0.1 mm"></textarea>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px"><button class="btn pri" id="cm-add">＋ Add to master</button><label class="btn" for="cm-xl">⬆ From Excel (first column)</label><input type="file" id="cm-xl" class="hide" accept=".xlsx,.csv"><button class="btn" id="cm-tpl">⬇ Excel template</button></div>' +
      '<input id="cm-q" placeholder="🔍 Search…" style="width:100%;margin-bottom:6px"><div id="cm-list" class="cm-list"></div><div class="foot"><button class="btn" id="cm-x">Close</button></div>', { wide: true, noFocus: true });
    var draw = function () {
      var q = $("cm-q").value.trim().toLowerCase(), r = C.lists.filter(function (x) { return x.kind === "checkpoint" && x.active && (!q || x.name.toLowerCase().indexOf(q) >= 0); }).sort(function (a, b) { return a.name.localeCompare(b.name); });
      $("cm-list").innerHTML = r.length ? r.map(function (x, n) { return '<div class="cm-row" data-id="' + esc(x.id) + '"><span class="cm-n">' + (n + 1) + '</span><span class="cm-t">' + esc(x.name) + '</span><button class="btn xs" data-e="1" title="Rename">✎</button><button class="btn xs bad" data-r="1" title="Remove from the master">✕</button></div>'; }).join("") : '<div class="why">No check points in the master yet.</div>';
    };
    var addMany = function (names) {
      names = names.map(function (x) { return String(x || "").trim(); }).filter(Boolean); if (!names.length) return M.toast("Write at least one check point.", true);
      return rpc("cnc_checks_master_add", { p_names: names }).then(function (n) { M.toast(n + " check point(s) in the master."); return loadAll(); }).then(function () { $("cm-new").value = ""; draw(); }).catch(function (e) { M.toast(M.msg(e), true); });
    };
    $("cm-add").onclick = function () { addMany($("cm-new").value.split(/\r?\n/)); };
    $("cm-tpl").onclick = function () { M.exportExcel("check-point-master-template", [{ name: "Check points", header: ["Check point"], rows: [["All holes through and clean"], ["No burr on edges"]] }]); };
    $("cm-xl").onchange = function () { var f = this.files[0]; if (!f) return; M.readSheet(f).then(function (rs) { return addMany(rs.map(function (o) { var k = Object.keys(o)[0]; return k ? o[k] : ""; })); }).catch(function (e) { M.toast(M.msg(e), true); }); this.value = ""; };
    $("cm-q").oninput = draw;
    $("cm-list").onclick = function (e) {
      var row = e.target.closest(".cm-row"); if (!row) return; var it = C.lists.filter(function (x) { return x.id === row.dataset.id; })[0]; if (!it) return;
      if (e.target.dataset.r) { if (!window.confirm("Remove “" + it.name + "” from the master list? (Plates that already have it keep it.)")) return; M.update("cnc_lists", it.id, { active: false }).then(function () { it.active = false; draw(); }).catch(function (er) { M.toast(M.msg(er), true); }); }
      if (e.target.dataset.e) { var n = (window.prompt("Check point:", it.name) || "").trim(); if (!n || n === it.name) return; M.update("cnc_lists", it.id, { name: n }).then(function () { it.name = n; draw(); }).catch(function (er) { M.toast(M.msg(er), true); }); }
    };
    $("cm-x").onclick = M.closeModal; draw();
  }
  function versionModal() {
    M.openModal("<h2>CNC Cutting Queue – revisions</h2><p class=\"hint\">Current revision <b>" + esc(VERSION) + "</b>. Every change to this system gets the next revision here.</p>" +
      CHANGELOG.map(function (c) { return "<h3>" + esc(c.v) + ' <span class="hint">' + esc(M.fmtDate(c.date)) + "</span></h3><ul>" + c.items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul>"; }).join("") +
      '<div class="foot"><button class="btn" id="vm-xl">⬇ Revision file (Excel)</button><button class="btn" id="vm-x">Close</button></div>', { wide: true, noFocus: true });
    $("vm-x").onclick = M.closeModal;
    $("vm-xl").onclick = function () { var rows = []; CHANGELOG.forEach(function (c) { c.items.forEach(function (i, n) { rows.push([n ? "" : c.v, n ? "" : c.date, i]); }); }); M.exportExcel("CNC Cutting Queue revisions", [{ name: "Revisions", header: ["Revision", "Date", "Change"], rows: rows }]); };
  }


  /* ======================= Sheet stock ======================= */
  // pending need per material + thickness (plates not cut yet, size x qty)
  function needOf(mat, t) {
    return C.jobs.filter(function (j) { return j.status !== "Done" && j.material.toLowerCase() === String(mat).toLowerCase() && th(j.thickness) === th(String(t).replace(/\s*mm$/, "")); })
      .reduce(function (a, j) { return a + area(j); }, 0);
  }
  function sheetArea(sh) { return num(sh.size_x) * num(sh.size_y) / 1e6; }
  function sameSheets(mat, t) { return C.sheets.filter(function (x) { return x.active !== false && x.material.toLowerCase() === String(mat).toLowerCase() && th(x.thickness) === th(String(t).replace(/\s*mm$/, "")); }); }
  function stockRow(sh) {
    var need = needOf(sh.material, sh.thickness), others = sameSheets(sh.material, sh.thickness);
    // if the same material + thickness is kept in more than one sheet size, the need is shared by the area in stock
    var tot = others.reduce(function (a, x) { return a + sheetArea(x) * Math.max(0, num(x.qty)); }, 0);
    var share = others.length > 1 ? (tot ? need * sheetArea(sh) * Math.max(0, num(sh.qty)) / tot : need / others.length) : need;
    var needSheets = share / sheetArea(sh), after = num(sh.qty) - needSheets;
    return { sh: sh, need: share, needSheets: needSheets, after: after, status: after < 0 ? "Short" : after < num(sh.min_qty) ? "Low" : "OK" };
  }
  function stockOf(mat, t) {
    var rows = sameSheets(mat, t); if (!rows.length) return null;
    var worst = rows.map(stockRow).sort(function (a, b) { return (a.status === "Short" ? 0 : a.status === "Low" ? 1 : 2) - (b.status === "Short" ? 0 : b.status === "Low" ? 1 : 2); })[0];
    return { qty: rows.reduce(function (a, x) { return a + num(x.qty); }, 0), status: worst.status };
  }
  function stockPill(st) { return M.pill(st.status, st.status === "Short" ? "bad" : st.status === "Low" ? "warn" : "ok"); }
  function stockTab(el) {
    return loadAll().then(function () {
      var canS = role() !== "viewer";
      var rows = C.sheets.filter(function (x) { return x.active !== false; }).map(stockRow);
      var missing = {};
      C.jobs.forEach(function (j) { if (j.status !== "Done" && !stockOf(j.material, j.thickness)) { var k = sheet(j); missing[k] = missing[k] || { material: j.material, thickness: th(j.thickness), area: 0 }; missing[k].area += area(j); } });
      var bad = rows.filter(function (r) { return r.status !== "OK"; }).length;
      el.innerHTML = '<div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><h3 style="margin:0">Sheet stock</h3>' +
        '<div class="hint">Sheets in the office, what the files in the cutting queue need, and what remains. “Cutting” done takes the plates\' area out automatically.</div></div>' +
        (canS ? '<button class="btn pri" id="sk-add">＋ Add sheet type</button>' : "") + "</div>" +
        (bad ? '<div class="warnbox" style="margin-top:10px">' + bad + " sheet type(s) short or low for the cutting queue.</div>" : "") +
        '<div id="sk-t" style="margin-top:8px"></div>' +
        (Object.keys(missing).length ? '<h3 style="margin-top:16px">To cut, but not in the stock list</h3><div class="chips">' + Object.keys(missing).map(function (k) {
          var m = missing[k]; return "<span>" + esc(k) + (m.area ? " · " + m2(m.area) : "") + (canS ? ' <a href="#" data-new="' + esc(m.material) + "|" + esc(m.thickness) + '">＋ add</a>' : "") + "</span>";
        }).join("") + "</div>" : "") + "</div>";
      M.table($("sk-t"), { rows: rows, empty: "No sheets yet. Add the sheet types you keep in the office (material, thickness, sheet size) and how many sheets you have.", columns: [
        { key: "mat", label: "Material", fmt: function (r) { return "<b>" + esc(r.sh.material) + "</b>"; }, sort: function (r) { return r.sh.material; } },
        { key: "th", label: "Thickness", fmt: function (r) { return esc(th(r.sh.thickness)) + " mm"; }, sort: function (r) { return num(r.sh.thickness); } },
        { key: "size", label: "Sheet size (mm)", fmt: function (r) { return esc(th(r.sh.size_x)) + " × " + esc(th(r.sh.size_y)); } },
        { key: "qty", label: "In stock", num: true, fmt: function (r) { return "<b>" + M.r2(r.sh.qty) + '</b> sheets<div class="why">' + m2(num(r.sh.qty) * sheetArea(r.sh)) + "</div>"; }, sort: function (r) { return num(r.sh.qty); } },
        { key: "need", label: "Needed for the queue", num: true, fmt: function (r) { return M.r2(r.needSheets) + ' sheets<div class="why">' + m2(r.need) + "</div>"; }, sort: function (r) { return r.needSheets; } },
        { key: "after", label: "After cutting", num: true, fmt: function (r) { return '<b class="' + (r.after < 0 ? "late" : "") + '">' + M.r2(r.after) + "</b> sheets"; }, sort: function (r) { return r.after; } },
        { key: "min", label: "Min", num: true, fmt: function (r) { return esc(M.r2(r.sh.min_qty)); } },
        { key: "status", label: "Status", fmt: function (r) { return M.pill(r.status, r.status === "Short" ? "bad" : r.status === "Low" ? "warn" : "ok"); }, sort: function (r) { return r.after - num(r.sh.min_qty); } }],
        actions: function () { return (canS ? M.actBtn("in", "＋ In", "pri") + M.actBtn("out", "− Out") + M.actBtn("count", "Count") + M.actBtn("edit", "Edit") : "") + M.actBtn("hist", "History"); },
        on: { "in": function (r) { moveModal(r.sh, "In"); }, out: function (r) { moveModal(r.sh, "Out"); }, count: function (r) { moveModal(r.sh, "Count"); }, edit: function (r) { sheetModal(r.sh); }, hist: function (r) { sheetHistory(r.sh); } } });
      if ($("sk-add")) $("sk-add").onclick = function () { sheetModal(null); };
      el.querySelectorAll("[data-new]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var p2 = a.dataset.new.split("|"); sheetModal({ material: p2[0], thickness: p2[1] }); }; });
    });
  }
  function sheetModal(sh) {
    sh = sh || {}; var isNew = !sh.id;
    M.modalForm("<h2>" + (isNew ? "＋ Add sheet type" : "Edit sheet · " + esc(sh.material) + " " + esc(th(sh.thickness)) + " mm") + "</h2>" +
      '<div class="fgrid"><div><label for="sh-m">Material <span class="req">*</span></label><select id="sh-m" class="r-mat">' + matOpts(sh.material) + "</select></div>" +
      '<div><label for="sh-t">Thickness (mm) <span class="req">*</span></label><select id="sh-t" class="r-th">' + thOpts(sh.thickness) + "</select></div>" +
      '<div><label for="sh-x">Sheet size X (mm) <span class="req">*</span></label><input id="sh-x" type="number" min="1" value="' + esc(sh.size_x || "") + '" placeholder="e.g. 1220"></div>' +
      '<div><label for="sh-y">Sheet size Y (mm) <span class="req">*</span></label><input id="sh-y" type="number" min="1" value="' + esc(sh.size_y || "") + '" placeholder="e.g. 2440"></div>' +
      (isNew ? '<div><label for="sh-q">Sheets in stock now</label><input id="sh-q" type="number" min="0" step="0.5" value="0"></div>' : "") +
      '<div><label for="sh-min">Min sheets (Low below this)</label><input id="sh-min" type="number" min="0" step="0.5" value="' + esc(sh.min_qty == null ? 1 : sh.min_qty) + '"></div></div>' +
      '<label for="sh-n">Notes (vendor, rack…)</label><input id="sh-n" style="width:100%" value="' + esc(sh.notes || "") + '">' +
      (!isNew ? '<label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="sh-off"> Not used any more (hide)</label>' : ""), "Save", function () {
        var p = { id: sh.id || "", material: $("sh-m").value, thickness: $("sh-t").value, size_x: $("sh-x").value, size_y: $("sh-y").value, qty: $("sh-q") ? $("sh-q").value : "", min_qty: $("sh-min").value, notes: $("sh-n").value, active: !($("sh-off") && $("sh-off").checked) };
        if (!p.material || !p.thickness || p.material === "__add__" || p.thickness === "__add__") throw new Error("Choose the material and thickness.");
        return rpc("cnc_sheet_save", { p: p }).then(done("Saved."));
      });
    ["sh-m", "sh-t"].forEach(function (id) { $(id).addEventListener("change", function () { if (this.value === "__add__") addListValue(id === "sh-m" ? "material" : "thickness", this); }); });
  }
  function moveModal(sh, kind) {
    var t = { In: "＋ Sheets received", Out: "− Sheets taken out (other use / damaged)", Count: "Count – sheets actually in the office" }[kind];
    M.modalForm("<h2>" + esc(t) + '</h2><p class="hint">' + esc(sh.material) + " " + esc(th(sh.thickness)) + " mm · " + esc(th(sh.size_x)) + " × " + esc(th(sh.size_y)) + " mm · now <b>" + esc(M.r2(sh.qty)) + "</b> sheets</p>" +
      '<div class="fgrid"><div><label for="mv-q">' + (kind === "Count" ? "Sheets counted" : "Sheets") + ' <span class="req">*</span></label><input id="mv-q" type="number" min="0" step="0.5"></div></div>' +
      '<label for="mv-n">Note</label><input id="mv-n" style="width:100%" placeholder="' + (kind === "In" ? "e.g. bill no. / vendor" : "") + '">', "Save", function () {
        if ($("mv-q").value === "") throw new Error("Enter the number of sheets.");
        return rpc("cnc_sheet_move", { p_sheet: sh.id, p_kind: kind, p_qty: +$("mv-q").value, p_note: $("mv-n").value }).then(done("Stock saved."));
      });
  }
  function sheetHistory(sh) {
    M.openModal("<h2>Stock history · " + esc(sh.material) + " " + esc(th(sh.thickness)) + ' mm</h2><div id="sh-h"><div class="hint">Loading…</div></div><div class="foot"><button class="btn" id="sh-x">Close</button></div>', { wide: true, noFocus: true });
    $("sh-x").onclick = M.closeModal;
    M.all("cnc_sheet_moves", { eq: { sheet_id: sh.id }, order: "at", asc: false }).then(function (mv) {
      M.table($("sh-h"), { rows: mv, empty: "No entries.", columns: [
        { key: "at", label: "When", fmt: function (m) { return esc(M.fmtDateTime(m.at)); } }, { key: "kind", label: "Entry", fmt: function (m) { return m.kind === "Used" ? "Used for cutting" : esc(m.kind); } },
        { key: "qty", label: "Sheets", num: true, fmt: function (m) { return (num(m.qty) > 0 ? "+" : "") + M.r2(m.qty); } }, { key: "balance", label: "Balance", num: true, fmt: function (m) { return esc(M.r2(m.balance)); } },
        { key: "area_m2", label: "m²", num: true, fmt: function (m) { return esc(M.r2(m.area_m2)); } }, { key: "by_name", label: "By" }, { key: "note", label: "Note" }] });
    }).catch(function (e) { $("sh-h").innerHTML = '<div class="err">' + esc(M.msg(e)) + "</div>"; });
  }


  /* ======================= Standard parts library ======================= */
  function dlPath(path, name) {
    if (!path) return M.toast("No file for this part.", true);
    M.sb.storage.from(BUCKET).createSignedUrls([path], 900).then(function (r) {
      var url = r.data && r.data[0] && r.data[0].signedUrl; if (!url) throw new Error("File not found.");
      var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.download = name || "part-file"; document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  function stdOpen(s) { return C.uploads.filter(function (u) { return u.std_id === s.id && stripInfo(u).status !== "Done"; }).length; }
  function stdLow(s) { return num(s.stock_qty) < num(s.min_qty); }
  var stdF = { q: "", cat: "", low: false };
  function stdTab(el) {
    return loadAll().then(function () {
      var can = canUpload(), canS = role() !== "viewer";
      var parts = C.std.filter(function (s) { return s.active !== false && s.code; });
      var cats = M.uniq(parts.map(function (s) { return s.category || "Other"; })).sort();
      el.innerHTML = '<div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><h3 style="margin:0">Standard parts library</h3>' +
        '<div class="hint">Common parts used in many fixtures – one place for the drawing, the program and the check points. When a machine is free, press <b>＋ Cut</b>: the part goes into the cutting queue (programming already done). When it is cut, the pieces are added to the store.</div></div>' +
        (can ? '<button class="btn pri" id="sp-add">＋ Add standard part</button>' : "") + "</div>" +
        '<div class="filters" style="margin-top:10px"><input id="sp-q" placeholder="Search code, part, material…" value="' + esc(stdF.q) + '">' +
        '<span class="catchips"><button class="btn sm' + (!stdF.cat ? " pri" : "") + '" data-cat="">All (' + parts.length + ")</button>" + cats.map(function (c) { var n = parts.filter(function (s) { return (s.category || "Other") === c; }).length; return '<button class="btn sm' + (stdF.cat === c ? " pri" : "") + '" data-cat="' + esc(c) + '">' + esc(c) + " (" + n + ")</button>"; }).join("") + "</span>" +
        '<label class="hint"><input type="checkbox" id="sp-low"' + (stdF.low ? " checked" : "") + "> low in store</label></div>" +
        '<div id="sp-t"></div></div>';
      var draw = function () {
        var q = stdF.q.toLowerCase();
        var rows = parts.filter(function (s) {
          if (stdF.cat && (s.category || "Other") !== stdF.cat) return false;
          if (stdF.low && !stdLow(s)) return false;
          return !q || [s.code, s.name, s.category, s.material, th(s.thickness), s.file_name, s.drawing_name, s.notes, (s.checkpoints || []).join(" ")].join(" ").toLowerCase().indexOf(q) >= 0;
        }).sort(function (a, b) { return String(a.category || "Other").localeCompare(String(b.category || "Other")) || String(a.code).localeCompare(String(b.code), undefined, { numeric: true }); });
        M.table($("sp-t"), { rows: rows, empty: parts.length ? "No part matches." : "No standard parts yet." + (can ? " Use ＋ Add standard part." : ""), columns: [
          { key: "code", label: "Code", fmt: function (s) { return '<b class="jobno">' + esc(s.code) + "</b>"; } },
          { key: "category", label: "Category", fmt: function (s) { return '<span class="chips"><span>' + esc(s.category || "Other") + "</span></span>"; } },
          { key: "name", label: "Part", fmt: function (s) { return "<b>" + esc(s.name) + "</b>" + (s.notes ? '<div class="why">' + esc(s.notes) + "</div>" : ""); } },
          { key: "sheet", label: "Sheet", fmt: sheetHtml, sort: sheet }, { key: "size", label: "Size (mm)", fmt: function (s) { return esc(size(s)); } },
          { key: "qty", label: "Pcs / batch", num: true }, { key: "est_min", label: "Time / batch", num: true, fmt: function (s) { return s.est_min ? hm(s.est_min) : '<span class="why">auto</span>'; } },
          { key: "drw", label: "Drawing", fmt: function (s) { return s.drawing_path ? '<button class="btn sm" data-spdw="' + esc(s.id) + '" title="' + esc(s.drawing_name || "") + '">📐 Drawing</button>' : '<span class="late">missing</span>'; }, sort: function (s) { return s.drawing_name || ""; } },
          { key: "file", label: "Program", fmt: function (s) { return s.file_path ? '<button class="btn sm" data-spdl="' + esc(s.id) + '" title="' + esc(s.file_name || "") + '">⚙ Program</button>' : '<span class="late">missing</span>'; }, sort: function (s) { return s.file_name || ""; } },
          { key: "ck", label: "Check points", fmt: function (s) { return s.checkpoints ? (s.checkpoints.length ? '<span class="chkn" title="' + esc(s.checkpoints.join(" · ")) + '">☑ ' + s.checkpoints.length + "</span>" : '<span class="why">none</span>') : '<span class="late">not set</span>'; }, sort: function (s) { return (s.checkpoints || []).length; } },
          { key: "stock_qty", label: "In store", num: true, fmt: function (s) { return "<b>" + esc(M.r2(s.stock_qty)) + "</b> pcs " + (stdLow(s) ? M.pill("Low", "warn") : M.pill("OK", "ok")) + '<div class="why">min ' + esc(M.r2(s.min_qty)) + "</div>"; } },
          { key: "inq", label: "In queue", fmt: function (s) { var n = stdOpen(s); return n ? '<span class="pill info">' + n + " to cut</span>" : ""; }, sort: stdOpen }],
          actions: function () { return (can ? M.actBtn("cut", "＋ Cut", "pri") : "") + (canS ? M.actBtn("store", "Store") : "") + (can ? M.actBtn("edit", "Edit") : ""); },
          on: { cut: stdCutModal, store: stdStoreModal, edit: stdPartModal } });
        $("sp-t").querySelectorAll("[data-spdl]").forEach(function (b) { b.onclick = function () { var s = C.std.filter(function (x) { return x.id === b.dataset.spdl; })[0]; dlPath(s.file_path, s.file_name); }; });
        $("sp-t").querySelectorAll("[data-spdw]").forEach(function (b) { b.onclick = function () { var s = C.std.filter(function (x) { return x.id === b.dataset.spdw; })[0]; dlPath(s.drawing_path, s.drawing_name); }; });
      };
      $("sp-q").oninput = function () { stdF.q = this.value; draw(); };
      $("sp-low").onchange = function () { stdF.low = this.checked; draw(); };
      el.querySelectorAll("[data-cat]").forEach(function (b) { b.onclick = function () { stdF.cat = b.dataset.cat; stdTab(el); }; });
      if ($("sp-add")) $("sp-add").onclick = function () { stdPartModal(null); };
      draw();
    });
  }
  function catOpts(cur) { var v = list("category"); if (cur && v.indexOf(cur) < 0) v.unshift(cur); return selOpts(v, cur, "Select…") + '<option value="__add__">＋ Add category…</option>'; }
  function stdPartModal(s) {
    s = s || {}; var isNew = !s.id;
    M.modalForm("<h2>" + (isNew ? "＋ Standard part" : "Edit · " + esc(s.code) + " " + esc(s.name)) + "</h2>" +
      '<div class="fgrid"><div><label for="sp-c">Category</label><select id="sp-c">' + catOpts(s.category) + "</select></div>" +
      '<div><label for="sp-n">Part name <span class="req">*</span></label><input id="sp-n" value="' + esc(s.name || "") + '" placeholder="e.g. Pressure plate 150 × 100"></div>' +
      '<div><label for="sp-m">Material <span class="req">*</span></label><select id="sp-m" class="r-mat">' + matOpts(s.material) + "</select></div>" +
      '<div><label for="sp-t2">Thickness (mm) <span class="req">*</span></label><select id="sp-t2" class="r-th">' + thOpts(s.thickness) + "</select></div>" +
      '<div><label for="sp-x">Size X (mm)</label><input id="sp-x" type="number" min="0" value="' + esc(s.size_x || "") + '"></div><div><label for="sp-y">Size Y (mm)</label><input id="sp-y" type="number" min="0" value="' + esc(s.size_y || "") + '"></div>' +
      '<div><label for="sp-b">Pieces per batch</label><input id="sp-b" type="number" min="1" value="' + esc(s.qty || 1) + '"></div><div><label for="sp-e">Time per batch (min)</label><input id="sp-e" type="number" min="0" value="' + esc(s.est_min || "") + '" placeholder="auto"></div>' +
      (isNew ? '<div><label for="sp-s">Pieces in store now</label><input id="sp-s" type="number" min="0" value="0"></div>' : "") +
      '<div><label for="sp-min">Min pieces in store</label><input id="sp-min" type="number" min="0" value="' + esc(s.min_qty == null ? 0 : s.min_qty) + '"></div></div>' +
      '<div class="fgrid" style="margin-top:8px"><div><label for="sp-dw">📐 Drawing file <span class="req">*</span>' + (s.drawing_path ? ' <span class="why">(now: ' + esc(s.drawing_name) + " – choose only to replace)</span>" : "") + '</label><input type="file" id="sp-dw"></div>' +
      '<div><label for="sp-f">⚙ Program file <span class="req">*</span>' + (s.file_path ? ' <span class="why">(now: ' + esc(s.file_name) + " – choose only to replace)</span>" : "") + '</label><input type="file" id="sp-f"></div></div>' +
      '<label style="display:block;margin-top:8px">☑ Check points after cutting <span class="req">*</span> <span class="why">(write it or pick from the list, then ＋ Add; or tick “No check points”)</span></label>' + checksHtml("sp-ck") +
      '<label for="sp-o" style="display:block;margin-top:8px">Notes</label><input id="sp-o" style="width:100%" value="' + esc(s.notes || "") + '" placeholder="e.g. used in all toggle fixtures">' +
      (!isNew ? '<label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="sp-off"> Not used any more (remove from library)</label>' : ""), "Save", function () {
        var f = $("sp-f").files[0], fd = $("sp-dw").files[0], ck = readChecks(document.querySelector("#mh-modalbox .sp-ck"));
        var p = { id: s.id || "", category: $("sp-c").value === "__add__" ? "" : $("sp-c").value, name: $("sp-n").value, material: $("sp-m").value, thickness: $("sp-t2").value, size_x: $("sp-x").value, size_y: $("sp-y").value,
          qty: $("sp-b").value, est_min: $("sp-e").value, stock_qty: $("sp-s") ? $("sp-s").value : "", min_qty: $("sp-min").value, notes: $("sp-o").value, active: !($("sp-off") && $("sp-off").checked), checkpoints: ck || [] };
        if (p.material === "__add__" || p.thickness === "__add__") throw new Error("Choose the material and thickness.");
        if (p.active) {
          if (!fd && !s.drawing_path) throw new Error("Upload the 📐 drawing file of the part – it is compulsory.");
          if (!f && !s.file_path) throw new Error("Upload the ⚙ program file of the part – it is compulsory.");
          if (ck == null) throw new Error("Write the check points after cutting, or tick “No check points”.");
        }
        return (fd ? putFile("STD", fd).then(function (path) { p.drawing_name = fd.name; p.drawing_path = path; }) : Promise.resolve())
          .then(function () { return f ? putFile("STD", f).then(function (path) { p.file_name = f.name; p.file_path = path; }) : null; })
          .then(function () { return rpc("cnc_std_save", { p: p }); })
          .then(function (r) { M.closeModal(); M.toast((r && r.code ? r.code + " " : "") + "saved."); return reload(); });
      });
    wireChecks(document.querySelector("#mh-modalbox .sp-ck"), s.checkpoints);
    ["sp-m", "sp-t2"].forEach(function (id) { $(id).addEventListener("change", function () { if (this.value === "__add__") addListValue(id === "sp-m" ? "material" : "thickness", this); }); });
    $("sp-c").addEventListener("change", function () {
      var sel = this; if (sel.value !== "__add__") return;
      var n = (window.prompt("New category:") || "").trim(); if (!n) { sel.value = ""; return; }
      M.insert("cnc_lists", { kind: "category", name: n, active: true, sort: 500, created_by: A.me.email }).catch(function () {})
        .then(function () { return M.all("cnc_lists", { order: "sort" }); }).then(function (r) { C.lists = r; sel.innerHTML = catOpts(n); sel.value = n; });
    });
  }
  function stdCutModal(s) {
    M.modalForm("<h2>＋ Cut · " + esc(s.code) + " " + esc(s.name) + '</h2><p class="hint">' + esc(sheet(s)) + " · " + esc(size(s)) + " mm · drawing " + esc(s.drawing_name || "missing") + " · program " + esc(s.file_name || "missing") + ". It goes to the end of the cutting queue with programming already done.</p>" +
      '<div class="fgrid"><div><label for="sc-q">Pieces to cut</label><input id="sc-q" type="number" min="1" value="' + esc(s.qty || 1) + '"></div>' +
      '<div><label for="sc-n">Need by</label><input id="sc-n" type="date"></div><div><label for="sc-p">Priority</label><select id="sc-p">' + selOpts(PRIO, "Normal") + "</select></div></div>" +
      (s.checkpoints && s.checkpoints.length ? '<div class="chk-line"><b>☑ Check points:</b> ' + s.checkpoints.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div>" : "") +
      (!s.drawing_path || !s.file_path || !s.checkpoints ? '<div class="warnbox">First add ' + [!s.drawing_path ? "the 📐 drawing file" : "", !s.file_path ? "the ⚙ program file" : "", !s.checkpoints ? "the check points" : ""].filter(Boolean).join(", ") + " with Edit.</div>" : "") +
      '<p class="hint">In store now: <b>' + esc(M.r2(s.stock_qty)) + "</b> pcs" + (stdOpen(s) ? " · already in the queue: " + stdOpen(s) : "") + "</p>", "＋ Add to cutting queue", function () {
        return rpc("cnc_std_to_queue", { p_std: s.id, p_qty: +$("sc-q").value || null, p_need: $("sc-n").value || null, p_priority: $("sc-p").value })
          .then(function (r) { M.closeModal(); M.toast(s.code + " added to the cutting queue (" + r.upload_no + ")."); return reload(); });
      });
  }
  function stdStoreModal(s) {
    M.modalForm("<h2>Store · " + esc(s.code) + " " + esc(s.name) + '</h2><p class="hint">In store now: <b>' + esc(M.r2(s.stock_qty)) + "</b> pcs. Cut pieces are added automatically.</p>" +
      '<div class="fgrid"><div><label for="ss-k">Entry</label><select id="ss-k"><option value="Out">− Taken out (used in a fixture)</option><option value="Count">Count (pieces actually in store)</option></select></div>' +
      '<div><label for="ss-q">Pieces <span class="req">*</span></label><input id="ss-q" type="number" min="0"></div></div><label for="ss-n">Note</label><input id="ss-n" style="width:100%" placeholder="e.g. for MH0004">' +
      '<h3 style="margin:12px 0 4px">History</h3><div id="ss-h" class="hint">Loading…</div>', "Save", function () {
        if ($("ss-q").value === "") throw new Error("Enter the number of pieces.");
        return rpc("cnc_std_stock", { p_std: s.id, p_kind: $("ss-k").value, p_qty: +$("ss-q").value, p_note: $("ss-n").value }).then(done("Store saved."));
      });
    M.all("cnc_std_moves", { eq: { std_id: s.id }, order: "at", asc: false }).then(function (mv) {
      if (!$("ss-h")) return;
      $("ss-h").innerHTML = mv.length ? mv.slice(0, 15).map(function (m) { return "<div>" + esc(M.fmtDateTime(m.at)) + " · " + esc(m.kind === "Cut" ? "Cut" : m.kind) + " " + (num(m.qty) > 0 ? "+" : "") + esc(M.r2(m.qty)) + " → " + esc(M.r2(m.balance)) + " · " + esc(m.by_name || "") + (m.note ? " · " + esc(m.note) : "") + "</div>"; }).join("") : "No entries yet.";
    }).catch(function () {});
  }

  /* ======================= start ======================= */
  window.__cnc = { C: C };
  A.start({ module: "cnc", title: "CNC Cutting Queue", wide: true, tabs: [
    { key: "dash", label: "Dashboard", render: function (el) { headerBits(); return dashTab(el); } },
    { key: "queue", label: "Cutting Queue", render: function (el) { headerBits(); return queueTab(el); } },
    { key: "upload", label: "⬆ Upload File", render: function (el) { headerBits(); return uploadTab(el); } },
    { key: "std", label: "Standard Parts", render: function (el) { headerBits(); return stdTab(el); } },
    { key: "stock", label: "📦 Stock", render: function (el) { headerBits(); return stockTab(el); } }
  ] });
})();
