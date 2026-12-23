/* CNC Machine Planning (simple): designer uploads one cutting file (DXF / DWG, sub-plates by colour inside) for a project
   and lists its plates (material, thickness, approx. size, time). Plates are "to cut" at once; programmer / operator download
   the same file here, plan the two machines and mark cutting done. Every step is logged on the server (who / when / file version). */
(function () {
  "use strict";
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var C = { jobs: [], uploads: [], machines: [], lists: [], std: [], settings: {}, projects: [], events: [] };
  var CHANGELOG = [
    { v: "R3.0", date: "2026-12-24", items: [
      "One Cutting Queue: one long strip per project file – project, plates (material / thickness), designer, need by, priority",
      "Drag a strip (or ▲ ▼) to change the cutting order; programmer and operator cut from the top – no machine to choose, whichever machine is free takes the next strip",
      "▶ Start / ✔ Done for the whole strip; recently cut files below with “Cut again”",
      "Only two tabs: Cutting Queue and Upload File – plans, reports, standard parts and the files list were removed to keep it simple"] },
    { v: "R2.0", date: "2026-12-23", items: [
      "Simpler: the designer uploads the cutting file (DXF / DWG with all sub-plates inside) and lists the plates in it – 1, 2, 3 … with material, thickness, approx. size and time",
      "No release / program steps and no file-name matching: once uploaded, the plates are “to cut” and everyone sees them on the Dashboard and the Machine Plan",
      "Programmer and operator download the same file from the portal (one click); who downloaded which version is saved automatically",
      "A corrected drawing is uploaded as a new version of the same file – the plates not yet cut get the new version",
      "Operator: ▶ Start and ✔ Done (or Done directly); “Cut again” if a plate has to be re-cut",
      "Machine Plan: today and the next days per machine, by priority / need-by date, same sheet kept together",
      "Designer dropdown on the upload page with ＋ Add designer (new designers can be added there or in Settings)",
      "A plate can have its own file (“Own file?” on its line) when it is not in the common file"] },
    { v: "R1.0", date: "2026-12-23", items: ["First version: plates per project, designer / programmer / operator steps, auto plan, operator screen, reports"] }
  ];
  var ST = ["Waiting", "Cutting", "Done", "Hold"];
  var ST_LABEL = { Waiting: "To cut", Cutting: "Cutting now", Done: "Cut", Hold: "On hold" };
  var ST_KIND = { Waiting: "info", Cutting: "ok", Done: "ok", Hold: "bad" };
  var PRIO = ["Normal", "High", "Urgent"], RANK = { Urgent: 0, High: 1, Normal: 2 };
  var BUCKET = "cnc-files";

  /* ---------- roles ---------- */
  function role() { return (A.me && A.me.role) || "viewer"; }
  function is() { var r = role(); if (r === "admin") return true; for (var i = 0; i < arguments.length; i++) if (arguments[i] === r) return true; return false; }
  var canUpload = function () { return is("designer", "programmer"); }, canProg = function () { return is("programmer"); }, canCut = function () { return is("operator", "programmer"); };
  var canAdd = canUpload;

  /* ---------- small helpers ---------- */
  function num(v) { return M.num(v); }
  function th(t) { return String(+num(t)); }
  function sheet(j) { return j.material + " " + th(j.thickness) + " mm"; }
  function sheetHtml(j) { return '<span class="sheet">' + esc(sheet(j)) + "</span>"; }
  function size(j) { return j.size_x && j.size_y ? th(j.size_x) + " × " + th(j.size_y) : j.size_x || j.size_y ? th(j.size_x || j.size_y) : "-"; }
  function mins(j) { return num(j.est_min); }
  function hm(m) { m = Math.round(num(m)); if (!m) return "0"; return m >= 60 ? M.r2(m / 60).toFixed(1).replace(/\.0$/, "") + " h" : m + " min"; }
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
      rpc("cnc_projects").catch(function () { return []; }), M.all("cnc_uploads", { order: "created_at", asc: false })
    ]).then(function (r) { C.jobs = r[0]; C.machines = r[1]; C.lists = r[2]; C.std = r[3]; C.settings = r[4]; C.projects = r[5] || []; C.uploads = r[6]; return C; });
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
  function download(u, jobId) {
    var j = jobId ? byId(jobId) : null, f = fileOf(u, j);
    if (!f) return M.toast("No file uploaded for this plate.", true);
    M.sb.storage.from(BUCKET).createSignedUrls([f.path], 900).then(function (r) {
      var url = r.data && r.data[0] && r.data[0].signedUrl; if (!url) throw new Error("File not found.");
      var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.download = f.name || "cnc-file"; document.body.appendChild(a); a.click(); a.remove();
      if (u) rpc("cnc_log_download", { p_upload: u.id, p_job: jobId || null }).catch(function () {});
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  function dlBtn(u, jobId, big) { var f = fileOf(u, jobId ? byId(jobId) : null); return f && u ? '<button class="btn ' + (big ? "pri" : "sm") + '" data-dlu="' + esc(u.id) + '"' + (jobId ? ' data-dlj="' + esc(jobId) + '"' : "") + ">⬇ " + (big ? "Download file" : "File") + "</button>" : ""; }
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
      ["Re-cuts", j.recuts ? j.recuts : "-"], ["Notes", j.notes || ""]];
    var b = [];
    if (canUpload() && (j.status === "Waiting" || j.status === "Hold")) b.push(["edit", "✎ Edit plate", ""]);
    if (canUpload() && j.status !== "Done") b.push(["set", "Priority / need by", ""]);
    if (canUpload() && j.status === "Waiting") b.push(["hold", "⏸ Hold", ""]);
    if (canUpload() && j.status === "Hold") b.push(["unhold", "▶ Remove hold", ""]);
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
    return '<div class="ev' + (e.action === "To cut again" ? " prob" : "") + '"><div class="h">' + esc(M.fmtDateTime(e.at)) + " · " + esc(e.by_name || e.by_email || "") + (e.machine ? " · " + esc(e.machine) : "") + (e.rev ? " · v" + esc(e.rev) : "") + "</div>" +
      '<div><span class="a">' + esc(e.action) + "</span>" + (e.file ? " · <code>" + esc(e.file) + "</code>" : "") + (e.note ? ' · <span class="hint">' + esc(e.note) + "</span>" : "") + "</div></div>";
  }
  function noteModal(title, hint, label, okLabel, fn) {
    M.modalForm("<h2>" + esc(title) + "</h2>" + (hint ? '<p class="hint">' + esc(hint) + "</p>" : "") + '<label for="nt">' + esc(label) + ' <span class="req">*</span></label><textarea id="nt" rows="3" style="width:100%"></textarea>', okLabel, function () { return fn($("nt").value); });
  }
  function doAction(j, a) {
    if (a === "edit") return plateEditModal(j);
    if (a === "set") return setModal(j);
    if (a === "again") return noteModal("Cut again · " + j.job_no, "The plate goes back to “to cut”. The reason is kept in the history and the reports.", "Why must it be cut again?", "Back to “to cut”", function (n) { return act(j, "undo", { note: n }).then(done(j.job_no + " is to cut again.")); });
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
      " · " + cut + " of " + js.length + " plates cut" + (u.need_by ? " · need by " + esc(M.fmtDate(u.need_by)) : "") + " " + prPill(u.priority) + "</div>" +
      '<div class="filebox"><div><div class="hint">Cutting file' + (u.file_size ? " · " + esc(fileSize(u.file_size)) : "") + "</div>" + fileLine(u) + "</div>" + dlBtn(u, null, true) + "</div>" +
      (u.notes ? '<p class="hint">Note: ' + esc(u.notes) + "</p>" : "") +
      '<div id="uv-t"></div><div class="foot" style="justify-content:flex-start;flex-wrap:wrap">' +
      (canUpload() ? '<button class="btn" id="uv-new">⬆ Upload corrected file (new version)</button><button class="btn" id="uv-add">＋ Add plates</button><button class="btn" id="uv-set">Priority / need by</button>' : "") +
      (canUpload() || role() === "admin" ? '<button class="btn bad" id="uv-del">Delete file + plates</button>' : "") + '<span style="flex:1"></span><button class="btn" id="uv-x">Close</button></div>' +
      '<h3 style="margin:12px 0 4px">History of this file</h3><div id="uv-h" class="hist"><div class="hint">Loading…</div></div>', { wide: true, noFocus: true });
    M.table($("uv-t"), { rows: js, columns: [
      { key: "job_no", label: "Plate no.", fmt: jobLink }, { key: "part_name", label: "Plate" }, { key: "sheet", label: "Sheet", fmt: sheetHtml, sort: sheet },
      { key: "size", label: "Approx. size (mm)", fmt: function (j) { return esc(size(j)); } }, { key: "qty", label: "Qty", num: true }, { key: "est_min", label: "Approx. time", num: true, fmt: function (j) { return hm(j.est_min); } },
      { key: "status", label: "Status", fmt: function (j) { return stPill(j.status) + '<div class="why">' + esc(waitingOn(j)) + "</div>"; } }],
      foot: function (r) { return ["", "<b>" + r.length + " plates</b>", "", "", "<b>" + r.reduce(function (s, j) { return s + num(j.qty); }, 0) + "</b>", "<b>" + hm(r.reduce(function (s, j) { return s + mins(j); }, 0)) + "</b>", ""]; } });
    $("uv-x").onclick = M.closeModal;
    if ($("uv-new")) $("uv-new").onclick = function () { newVersionModal(u); };
    if ($("uv-add")) $("uv-add").onclick = function () { addRowsModal(u); };
    if ($("uv-set")) $("uv-set").onclick = function () {
      M.modalForm("<h2>Priority / need by · " + esc(u.upload_no) + '</h2><p class="hint">Applies to all plates of this file that are not cut yet.</p><div class="fgrid"><div><label for="sp">Priority</label><select id="sp">' +
        PRIO.map(function (p) { return "<option" + (p === u.priority ? " selected" : "") + ">" + p + "</option>"; }).join("") + '</select></div><div><label for="sn">Need by</label><input id="sn" type="date" value="' + esc(u.need_by || "") + '"></div></div>',
        "Save", function () { return rpc("cnc_upload_set", { p_upload: u.id, p: { priority: $("sp").value, need_by: $("sn").value } }).then(done("Saved.")); });
    };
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
    M.modalForm("<h2>Upload corrected file · " + esc(u.upload_no) + '</h2><p class="hint">The plates not cut yet will use the new file (v' + (u.version + 1) + "). Plates already cut stay as they are – use “Cut again” on them if needed.</p>" +
      '<label for="nv-f">New file <span class="req">*</span></label><input type="file" id="nv-f"><label for="nv-n" style="display:block;margin-top:8px">What changed?</label><input id="nv-n" style="width:100%">',
      "Upload new version", function () {
        var f = $("nv-f").files[0]; if (!f) throw new Error("Choose the new file.");
        return putFile(u.project_code, f).then(function (path) { return rpc("cnc_upload_file", { p_upload: u.id, p_file: f.name, p_path: path, p_size: f.size, p_note: $("nv-n").value }); }).then(done("New version uploaded."));
      });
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
      '<td><input class="r-q" type="number" min="1" value="' + esc(r.qty || 1) + '"></td><td><input class="r-m" type="number" min="0" value="' + esc(r.est_min || "") + '" placeholder="auto"></td>' +
      (r.noFile ? "" : '<td class="rf"><label class="rfile" title="Only if this plate is in another file"><input type="file" class="r-f hide"><span class="r-fl">same file</span></label></td>') +
      '<td class="x"><button type="button" class="btn sm r-del" title="Remove row">✕</button></td></tr>';
  }
  var ROWS_HEAD = '<thead><tr><th>#</th><th>Plate name (optional)</th><th>Material *</th><th>Thickness *</th><th>Size X (mm)</th><th>Size Y (mm)</th><th>Qty</th><th>Time (min)</th><th>Own file?</th><th></th></tr></thead>';
  var ROWS_HEAD_NF = ROWS_HEAD.replace("<th>Own file?</th>", "");
  function wireRows(tb, totId) {
    var renum = function () { Array.prototype.forEach.call(tb.rows, function (tr, i) { tr.querySelector(".no").textContent = i + 1; }); };
    tb.onchange = function (e) {
      var s = e.target;
      if (s.matches("select.r-mat, select.r-th") && s.value === "__add__") addListValue(s.classList.contains("r-mat") ? "material" : "thickness", s);
      if (s.matches("input.r-f")) { var f = s.files[0], l = s.parentNode.querySelector(".r-fl"); l.textContent = f ? "📄 " + f.name : "same file"; s.parentNode.classList.toggle("has", !!f); }
      autoEst(tb, totId);
    };
    tb.oninput = function () { autoEst(tb, totId); };
    tb.onclick = function (e) { var d = e.target.closest(".r-del"); if (d && tb.rows.length > 1) { d.closest("tr").remove(); renum(); autoEst(tb, totId); } };
    renum(); autoEst(tb, totId);
    return renum;
  }
  function autoEst(tb, totId) {
    var tot = 0, n = 0;
    Array.prototype.forEach.call(tb.rows, function (tr) {
      var q = function (c) { return tr.querySelector(c).value; }, e = estimate(q(".r-x"), q(".r-y"), q(".r-th"), q(".r-q"));
      tr.querySelector(".r-m").placeholder = e == null ? "auto" : "≈ " + e; tot += num(q(".r-m")) || num(e);
      if (q(".r-mat") || q(".r-name")) n++;
    });
    if (totId && $(totId)) $(totId).textContent = n + " plate(s) · approx. " + hm(tot);
  }
  function readRows(tb) {
    var rows = [];
    Array.prototype.forEach.call(tb.rows, function (tr, i) {
      var q = function (c) { return tr.querySelector(c).value.trim(); };
      var rf0 = tr.querySelector(".r-f");
      if (!q(".r-name") && !q(".r-mat") && !q(".r-x") && !q(".r-m") && !(rf0 && rf0.files[0])) return;
      if (!q(".r-mat") || q(".r-mat") === "__add__") throw new Error("Choose the material for plate " + (i + 1) + ".");
      if (!q(".r-th") || q(".r-th") === "__add__") throw new Error("Choose the thickness for plate " + (i + 1) + ".");
      var rf = tr.querySelector(".r-f");
      rows.push({ part_name: q(".r-name"), material: q(".r-mat"), thickness: q(".r-th"), size_x: q(".r-x"), size_y: q(".r-y"), qty: q(".r-q") || 1, est_min: q(".r-m"), _file: rf && rf.files[0] || null });
    });
    if (!rows.length) throw new Error("Enter at least one plate (material and thickness).");
    return rows;
  }
  // upload the plate's own files (if any) and send rows without the File objects
  function putRowFiles(code, rows) {
    var ch = Promise.resolve();
    rows.forEach(function (r) { var f = r._file; delete r._file; if (f) ch = ch.then(function () { return putFile(code, f).then(function (path) { r.file_name = f.name; r.file_path = path; }); }); });
    return ch.then(function () { return rows; });
  }
  function addRowsModal(u) {
    M.modalForm("<h2>＋ Add plates · " + esc(u.upload_no) + '</h2><p class="hint">Plates that are in the same file ' + (u.file_path ? fileLine(u) : "– choose each plate's file") + '.</p><div class="wrapx"><table class="rows-t">' + ROWS_HEAD + '<tbody id="ar-rows">' + rowHtml(null) + rowHtml(null) +
      '</tbody></table></div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px"><button type="button" class="btn sm" id="ar-more">＋ Row</button><span class="hint" id="ar-tot"></span></div>',
      "Add plates", function () { var rows = readRows($("ar-rows")); if (!u.file_path && rows.some(function (r) { return !r._file; })) throw new Error("Choose the file for every plate (this upload has no common file)."); return putRowFiles(u.project_code, rows).then(function (rr) { return rpc("cnc_upload", { p: { upload_id: u.id, rows: rr } }); }).then(function (r) { M.closeModal(); M.toast(((r && r.plates) || []).length + " plate(s) added."); return reload(); }); }, { wide: true });
    var tb = $("ar-rows"), renum = wireRows(tb, "ar-tot");
    $("ar-more").onclick = function () { tb.insertAdjacentHTML("beforeend", rowHtml(null)); renum(); };
  }
  function plateEditModal(j) {
    M.modalForm("<h2>Edit plate · " + esc(j.job_no) + '</h2><div class="wrapx"><table class="rows-t">' + ROWS_HEAD_NF + '<tbody id="ap-rows">' + rowHtml(Object.assign({}, j, { noFile: true }), 1) + "</tbody></table></div>", "Save", function () {
      var tr = $("ap-rows").rows[0], q = function (c) { return tr.querySelector(c).value.trim(); };
      return act(j, "edit", { part_name: q(".r-name"), material: q(".r-mat"), thickness: q(".r-th"), size_x: q(".r-x"), size_y: q(".r-y"), qty: q(".r-q"), est_min: q(".r-m") }).then(done("Saved."));
    }, { wide: true });
    var tb = $("ap-rows"); wireRows(tb); tb.querySelector(".r-del").remove();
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
  function uploadTab(el) {
    return loadAll().then(function () {
      if (!canUpload()) { el.innerHTML = '<div class="card">Only designers, the programmer and the admin can upload files.</div>'; return; }
      var projs = C.projects.map(function (p) { return '<option value="' + esc(p.project_code) + '">' + esc(p.project_code + " – " + (p.title || "") + (p.target_date ? " · due " + M.fmtDate(p.target_date) : "")) + "</option>"; }).join("");
      el.innerHTML = '<div class="card upl"><h2 style="margin-top:0">⬆ Upload cutting file</h2>' +
        '<p class="hint">Upload the DXF / DWG as it is (all sub-plates with their colours inside). Then write the plates in it: 1, 2, 3 … with material, thickness, approx. size and time. Size + qty give the time automatically if you leave it empty.</p>' +
        '<div class="step"><span class="sn">1</span><div class="fgrid"><div><label for="up-p">Project code <span class="req">*</span></label><select id="up-p"><option value="">Select…</option>' + projs + '<option value="STOCK">STOCK – standard / common parts</option></select></div>' +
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
          var rows = readRows(tb);
          if (!file && rows.some(function (r) { return !r._file; })) throw new Error("Choose the file (one file for all plates, or a file on every plate).");
          b.disabled = true; b.textContent = "Uploading…";
          return (file ? putFile(code, file) : Promise.resolve(null)).then(function (path) {
            return putRowFiles(code, rows).then(function (rr) {
              return rpc("cnc_upload", { p: { project_code: code, designer: $("up-d").value, file_name: file ? file.name : "", file_path: path || "", file_size: file ? file.size : "", need_by: $("up-n").value, priority: $("up-pr").value, notes: $("up-no").value, rows: rr } });
            });
          });
        }).then(function (r) { M.toast(r.upload_no + " added at the end of the cutting queue · " + r.plates.length + " plate(s). Drag it up if it is needed earlier."); return loadAll().then(function () { A.go("queue"); }); })
          .catch(function (e) { $("up-err").textContent = M.msg(e); }).then(function () { if ($("up-go")) { b.disabled = false; b.textContent = "⬆ Upload – add to cutting queue"; } });
      };
      if (upPre && C.projects.some(function (p) { return p.project_code === upPre; }) || upPre === "STOCK") { $("up-p").value = upPre; $("up-p").onchange(); }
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
    return { jobs: js, open: op, status: st, sheets: sh, time: op.reduce(function (a, j) { return a + mins(j); }, 0), cutting: cutting, doneAt: doneAt, late: u.need_by && u.need_by < today() && op.length };
  }
  function queueTab(el) {
    return loadAll().then(function () {
      var all = C.uploads.map(function (u) { return { u: u, i: stripInfo(u) }; });
      var q = all.filter(function (x) { return x.i.status !== "Done" && x.i.status !== "Empty"; })
        .sort(function (a, b) { return (a.u.seq == null ? 1e9 : num(a.u.seq)) - (b.u.seq == null ? 1e9 : num(b.u.seq)) || String(a.u.created_at).localeCompare(String(b.u.created_at)); });
      var doneList = all.filter(function (x) { return x.i.status === "Done"; }).sort(function (a, b) { return String(b.i.doneAt).localeCompare(String(a.i.doneAt)); }).slice(0, 15);
      var plates = q.reduce(function (a, x) { return a + x.i.open.length; }, 0), time = q.reduce(function (a, x) { return a + x.i.time; }, 0), now = q.filter(function (x) { return x.i.status === "Cutting"; }).length;
      el.innerHTML = '<div class="qhead"><div><h2 style="margin:0">Cutting queue</h2><div class="hint">' + q.length + " file(s) · " + plates + " plate(s) · approx. " + hm(time) + (now ? " · <b>" + now + " cutting now</b>" : "") +
        "</div><div class=\"hint\">Cut from the top. Whichever machine is free takes the next strip." + (canOrder() ? " Drag a strip (⠿) or use ▲ ▼ to change the order." : "") + "</div></div>" +
        (canUpload() ? '<button class="btn pri bigbtn" id="q-up">⬆ Upload File</button>' : "") + "</div>" +
        '<div id="q-list" class="qlist">' + (q.length ? q.map(function (x, n) { return stripHtml(x.u, x.i, n + 1, n, q.length); }).join("") : '<div class="card nodata">Nothing to cut. ' + (canUpload() ? "Upload a file to add it here." : "") + "</div>") + "</div>" +
        (doneList.length ? '<h3 style="margin:22px 0 6px">Recently cut</h3><div class="qlist done">' + doneList.map(function (x) { return stripHtml(x.u, x.i, "✔", -1, 0); }).join("") + "</div>" : "");
      if ($("q-up")) $("q-up").onclick = function () { A.go("upload"); };
      var list = $("q-list");
      el.onclick = function (e) {
        var b = e.target.closest("button[data-q]");
        if (!b) { var s = e.target.closest(".strip"); if (s && !e.target.closest("button, a, select, .plates")) s.classList.toggle("open"); return; }
        var u = upById(b.closest(".strip").dataset.id), a = b.dataset.q;
        if (a === "up" || a === "dn") { var ids = Array.prototype.map.call(list.querySelectorAll(".strip"), function (x) { return x.dataset.id; }), i = ids.indexOf(u.id), t = a === "up" ? i - 1 : i + 1; if (t < 0 || t >= ids.length) return; ids.splice(t, 0, ids.splice(i, 1)[0]); return saveOrder(ids); }
        if (a === "top") { var ids2 = Array.prototype.map.call(list.querySelectorAll(".strip"), function (x) { return x.dataset.id; }).filter(function (x) { return x !== u.id; }); ids2.unshift(u.id); return saveOrder(ids2); }
        if (a === "start") return setStrip(u, "Cutting", null, b);
        if (a === "done") { if (!window.confirm("All plates of " + u.upload_no + " (" + u.project_code + ") are cut?")) return; return setStrip(u, "Done", null, b); }
        if (a === "back") return setStrip(u, "Waiting", null, b);
        if (a === "again") return noteModal("Cut again · " + u.upload_no, "The file goes back into the queue (at its old place).", "Why must it be cut again?", "Back to the queue", function (n) { return rpc("cnc_upload_status", { p_upload: u.id, p_status: "Waiting", p_note: n }).then(done(u.upload_no + " is back in the queue.")); });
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
  function stripHtml(u, i, no, idx, n) {
    var pr = u.priority || "Normal", c = i.cutting, isDone = i.status === "Done";
    var shs = Object.keys(i.sheets).map(function (k) { return "<span>" + esc(k) + (i.sheets[k] > 1 ? " ×" + i.sheets[k] : "") + "</span>"; }).join("");
    var ops = "";
    if (isDone) ops = (canCut() ? '<button class="btn" data-q="again">↺ Cut again</button>' : "");
    else if (canCut()) ops = i.status === "Cutting" ? '<button class="btn pri" data-q="done">✔ Done</button><button class="btn sm" data-q="back" title="Started by mistake">Cancel start</button>'
      : '<button class="btn pri" data-q="start">▶ Start</button><button class="btn" data-q="done">✔ Done</button>';
    return '<div class="strip st-' + (i.late ? "Late" : i.status) + " pr-" + pr + '" data-id="' + esc(u.id) + '"' + (canOrder() && !isDone ? ' draggable="true"' : "") + ">" +
      '<div class="sl">' + (canOrder() && !isDone ? '<span class="grip" title="Drag to move">⠿</span>' : "") + '<span class="sno">' + no + "</span></div>" +
      '<div class="sm1"><div class="sp">' + esc(u.project_code) + (u.project_title ? ' <span class="stt">' + esc(u.project_title) + "</span>" : "") + "</div>" +
        '<div class="ss"><b>' + (isDone ? i.jobs.length : i.open.length) + " plate" + ((isDone ? i.jobs.length : i.open.length) === 1 ? "" : "s") + "</b>" + (shs ? ' <span class="chips">' + shs + "</span>" : "") + (i.time ? ' <span class="why">~' + hm(i.time) + "</span>" : "") + "</div>" +
        '<div class="why">' + (u.file_name ? "📄 " + esc(u.file_name) + (u.version > 1 ? " (v" + esc(u.version) + ")" : "") : i.jobs.some(function (j) { return j.design_path; }) ? "📄 file per plate" : '<span class="late">no file</span>') + (u.notes ? " · " + esc(u.notes) : "") + "</div></div>" +
      '<div class="sf"><div class="lb">Designer</div><div>' + esc(u.uploaded_by || "-") + "</div></div>" +
      '<div class="sf"><div class="lb">Need by</div><div class="' + (i.late ? "late" : "") + '">' + (u.need_by ? esc(M.fmtDate(u.need_by)) + (i.late ? " ⚠" : "") : "-") + "</div></div>" +
      '<div class="sf"><div class="lb">Priority</div>' + (canOrder() && !isDone ? '<select data-prio class="prio-' + pr + '">' + PRIO.map(function (p) { return "<option" + (p === pr ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select>" : '<div class="prio-' + pr + '">' + esc(pr) + "</div>") + "</div>" +
      '<div class="sst">' + (isDone ? M.pill("Cut", "ok") + '<div class="why">' + esc(M.fmtDateTime(i.doneAt)) + "</div>" : c ? M.pill("Cutting", "ok") + '<div class="why">' + esc(c.started_by || "") + " · " + esc(M.fmtDateTime(c.started_at)) + "</div>" : i.status === "Hold" ? M.pill("On hold", "bad") : M.pill("To cut", "info")) + "</div>" +
      '<div class="sops">' + dlBtn(u, null, false) + ops + '<button class="btn sm" data-q="more" title="Plates, file, priority, delete">⋯</button>' +
        (canOrder() && !isDone ? '<span class="updn"><button class="btn sm" data-q="up" title="Up"' + (idx > 0 ? "" : " disabled") + '>▲</button><button class="btn sm" data-q="dn" title="Down"' + (idx < n - 1 ? "" : " disabled") + ">▼</button></span>" : "") + "</div>" +
      '<div class="plates">' + i.jobs.map(function (j) { return '<div class="pl">' + jobLink(j) + " " + esc(j.part_name) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty " + esc(j.qty) + " · " + hm(j.est_min) + " " + stPill(j.status) + "</div>"; }).join("") + "</div>" +
      "</div>";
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

  /* ======================= start ======================= */
  window.__cnc = { C: C };
  A.start({ module: "cnc", title: "CNC Cutting Queue", wide: true, tabs: [
    { key: "queue", label: "Cutting Queue", render: queueTab },
    { key: "upload", label: "⬆ Upload File", render: uploadTab }
  ] });
})();
