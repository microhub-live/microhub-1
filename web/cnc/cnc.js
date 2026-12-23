/* CNC Machine Planning (simple): designer uploads one cutting file (DXF / DWG, sub-plates by colour inside) for a project
   and lists its plates (material, thickness, approx. size, time). Plates are "to cut" at once; programmer / operator download
   the same file here, plan the two machines and mark cutting done. Every step is logged on the server (who / when / file version). */
(function () {
  "use strict";
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var C = { jobs: [], uploads: [], machines: [], lists: [], std: [], settings: {}, projects: [], events: [] };
  var CHANGELOG = [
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
    if (canCut() && j.status === "Waiting") b.push(["done", "✔ Mark cut", "pri"]);
    if (canCut() && j.status === "Done") b.push(["again", "↺ Cut again", ""]);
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
    if (a === "done") return doneModal(j);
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

  /* ======================= Upload File (designer) ======================= */
  function uploadTab(el) {
    return loadAll().then(function () {
      if (!canUpload()) { el.innerHTML = '<div class="card">Only designers, the programmer and the admin can upload files.</div>'; return; }
      var projs = C.projects.map(function (p) { return '<option value="' + esc(p.project_code) + '">' + esc(p.project_code + " – " + (p.title || "") + (p.target_date ? " · due " + M.fmtDate(p.target_date) : "")) + "</option>"; }).join("");
      var mine = C.uploads.filter(function (u) { return u.uploaded_email === A.me.email; }).slice(0, 8);
      el.innerHTML = '<div class="card upl"><h2 style="margin-top:0">⬆ Upload cutting file</h2>' +
        '<p class="hint">Upload the DXF / DWG as it is (all sub-plates with their colours inside). Then write the plates in it: 1, 2, 3 … with material, thickness, approx. size and time. Size + qty give the time automatically if you leave it empty.</p>' +
        '<div class="step"><span class="sn">1</span><div class="fgrid"><div><label for="up-p">Project code <span class="req">*</span></label><select id="up-p"><option value="">Select…</option>' + projs + '<option value="STOCK">STOCK – standard / common parts</option></select></div>' +
        '<div><label for="up-d">Designer <span class="req">*</span></label><select id="up-d">' + designerOpts(A.me.name) + '</select></div><div><label for="up-n">Need by</label><input id="up-n" type="date"><div class="why" id="up-nh"></div></div><div><label for="up-pr">Priority</label><select id="up-pr">' + selOpts(PRIO, "Normal") + "</select></div></div></div>" +
        '<div class="step"><span class="sn">2</span><div style="flex:1"><label>File for these plates <span class="req">*</span> <span class="why">(one DXF / DWG with all plates – or choose a file on each plate below)</span></label><label class="dropzone" id="up-dz" for="up-f"><input type="file" id="up-f" class="hide"><span id="up-fl">Click to choose the DXF / DWG file – or drop it here</span></label></div></div>' +
        '<div class="step"><span class="sn">3</span><div style="flex:1;min-width:0"><label>Plates in this file</label><div class="wrapx"><table class="rows-t">' + ROWS_HEAD + '<tbody id="up-rows">' + rowHtml(null) + rowHtml(null) + rowHtml(null) + "</tbody></table></div>" +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px"><button type="button" class="btn sm" id="up-more">＋ Row</button><span class="hint" id="up-tot"></span></div></div></div>' +
        '<label for="up-no">Note for programmer / operator (optional)</label><input id="up-no" style="width:100%" placeholder="e.g. red = 5 mm FR4 top, blue = 3 mm pin plate">' +
        '<div class="err" id="up-err"></div><div class="foot"><button class="btn pri bigbtn" id="up-go">⬆ Upload – ready to cut</button></div></div>' +
        (mine.length ? '<div class="card" style="margin-top:12px"><h3>My recent uploads</h3><div id="up-mine"></div></div>' : "");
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
        }).then(function (r) { M.toast(r.upload_no + " uploaded · " + r.plates.length + " plate(s) to cut: " + r.plates.join(", ")); return loadAll().then(function () { A.go("dash"); }); })
          .catch(function (e) { $("up-err").textContent = M.msg(e); }).then(function () { if ($("up-go")) { b.disabled = false; b.textContent = "⬆ Upload – ready to cut"; } });
      };
      if ($("up-mine")) uploadsTable($("up-mine"), mine);
      if (upPre && C.projects.some(function (p) { return p.project_code === upPre; }) || upPre === "STOCK") { $("up-p").value = upPre; $("up-p").onchange(); }
      upPre = null;
    });
  }
  function uploadsTable(el, rows) {
    M.table(el, { rows: rows, empty: "No files uploaded yet.", columns: [
      { key: "upload_no", label: "File no.", fmt: function (u) { return '<span class="jobno" data-up="' + esc(u.id) + '">' + esc(u.upload_no) + '</span><div class="why">' + esc(u.project_code) + "</div>"; } },
      { key: "file_name", label: "File", fmt: function (u) { return fileLine(u) + (u.notes ? '<div class="why">' + esc(u.notes) + "</div>" : ""); } },
      { key: "plates", label: "Plates", fmt: function (u) { var js = C.jobs.filter(function (j) { return j.upload_id === u.id; }); var c = js.filter(function (j) { return j.status === "Done"; }).length; return c + " / " + js.length + " cut"; }, sort: function (u) { return C.jobs.filter(function (j) { return j.upload_id === u.id && open(j); }).length; } },
      { key: "sheets", label: "Sheets", fmt: function (u) { return '<span class="chips">' + M.uniq(C.jobs.filter(function (j) { return j.upload_id === u.id; }).map(sheet)).map(function (s) { return "<span>" + esc(s) + "</span>"; }).join("") + "</span>"; } },
      { key: "need_by", label: "Need by", fmt: function (u) { return u.need_by ? esc(M.fmtDate(u.need_by)) : ""; } },
      { key: "created_at", label: "Uploaded", fmt: function (u) { return esc(M.fmtDateTime(u.created_at)) + '<div class="why">' + esc(u.uploaded_by || "") + "</div>"; } }],
      actions: function (u) { return dlBtn(u) + M.actBtn("open", "Open"); }, on: { open: uploadView } });
  }

  /* ======================= planning ======================= */
  // queue of each machine in order, with start minute (from now), day and sheet changes
  function queues() {
    var out = {}, sm = shiftMin(), chg = num(S().sheet_change_min);
    activeMachines().forEach(function (m) {
      var cut = C.jobs.filter(function (j) { return j.status === "Cutting" && j.machine === m.name; })[0];
      var load = 0, sh = m.loaded_sheet || "";
      if (cut) { load = Math.max(0, mins(cut) - (Date.now() - Date.parse(cut.started_at)) / 60000); sh = sheet(cut); }
      var q = C.jobs.filter(function (j) { return j.status === "Waiting" && j.machine === m.name; })
        .sort(function (a, b) { var d = (a.seq == null ? 1e9 : num(a.seq)) - (b.seq == null ? 1e9 : num(b.seq)); return d || (sorted([a, b])[0] === a ? -1 : 1); });
      var items = [], changes = 0;
      q.forEach(function (j) {
        var change = sh && sheet(j) !== sh; if (change) { load += chg; changes++; }
        var it = { job: j, start: load, change: change, from: sh, day: workday(today(), Math.floor(load / sm)) };
        load += mins(j); sh = sheet(j); items.push(it);
      });
      out[m.name] = { m: m, cutting: cut, items: items, load: load, changes: changes, todayLoad: Math.min(load, sm), free: Math.max(0, sm - load) };
    });
    return out;
  }
  // auto plan: priority / need-by first, same sheet together, machines balanced by hours, standard parts last
  function autoPlan() {
    var sm = shiftMin(), chg = num(S().sheet_change_min), cutoff = addDays(today(), num(S().lookahead_days || 10));
    var ms = activeMachines().map(function (m) {
      var cut = C.jobs.filter(function (j) { return j.status === "Cutting" && j.machine === m.name; })[0];
      return { name: m.name, load: cut ? Math.max(0, mins(cut) - (Date.now() - Date.parse(cut.started_at)) / 60000) : 0, sheet: cut ? sheet(cut) : m.loaded_sheet || "", list: [] };
    });
    if (!ms.length) throw new Error("No active machine. Add one in Settings.");
    var left = sorted(C.jobs.filter(function (j) { return j.status === "Waiting"; }));
    var put = function (mc, j) { if (mc.sheet && mc.sheet !== sheet(j)) mc.load += chg; mc.sheet = sheet(j); mc.list.push({ id: j.id, start: mc.load }); mc.load += mins(j); };
    var near = function (a, b) { if (!a.need_by || !b.need_by) return a.need_by === b.need_by; return Math.abs(Date.parse(a.need_by) - Date.parse(b.need_by)) <= 86400000; };
    while (left.length) {
      var mc = ms.slice().sort(function (a, b) { return a.load - b.load; })[0], first = left[0], k = 0;
      // same urgency and about the same date: prefer the one on the sheet already loaded
      for (var i = 0; i < left.length; i++) { if (left[i].priority === first.priority && left[i].is_standard === first.is_standard && near(left[i], first) && sheet(left[i]) === mc.sheet) { k = i; break; } if (left[i].priority !== first.priority) break; }
      var j = left.splice(k, 1)[0], batch = mins(j); put(mc, j);
      // cut the same sheet for plates due within the look-ahead days and standard parts (up to one shift per batch)
      for (i = 0; i < left.length && batch < sm;) {
        var x = left[i];
        if (sheet(x) === sheet(j) && (x.is_standard || !x.need_by || x.need_by <= cutoff) && batch + mins(x) <= sm) { left.splice(i, 1); put(mc, x); batch += mins(x); } else i++;
      }
    }
    var items = [];
    ms.forEach(function (mc) { mc.list.forEach(function (x, n) { items.push({ id: x.id, machine: mc.name, seq: n + 1, plan_date: workday(today(), Math.floor(x.start / sm)) }); }); });
    return items;
  }
  function savePlan(items, msgText) { return rpc("cnc_plan", { p_items: items }).then(function () { if (msgText) M.toast(msgText); return reload(); }); }
  function replanMachine(name, ordered) {
    var sm = shiftMin(), chg = num(S().sheet_change_min), q = queues()[name], load = q && q.cutting ? Math.max(0, mins(q.cutting) - (Date.now() - Date.parse(q.cutting.started_at)) / 60000) : 0;
    var sh = q && q.cutting ? sheet(q.cutting) : (q ? q.m.loaded_sheet : "") || "";
    return ordered.map(function (j, n) { if (sh && sheet(j) !== sh) load += chg; var it = { id: j.id, machine: name, seq: n + 1, plan_date: workday(today(), Math.floor(load / sm)) }; load += mins(j); sh = sheet(j); return it; });
  }
  // what can fill free machine time: same-sheet plates of later projects are already pulled by the plan; here: standard parts (same sheet first)
  function fillers(q) {
    var last = q.items.length ? sheet(q.items[q.items.length - 1].job) : q.cutting ? sheet(q.cutting) : q.m.loaded_sheet || "";
    var std = C.std.filter(function (s) { return s.active !== false; }).sort(function (a, b) { return (sheet(b) === last ? 1 : 0) - (sheet(a) === last ? 1 : 0); });
    return { last: last, std: std.slice(0, 4) };
  }
  function addStd(s, after) {
    var q = window.prompt("Cut how many of " + s.name + " (" + sheet(s) + ") for stock?", s.qty);
    if (q == null) return;
    if (!(+q > 0)) return M.toast("Enter a quantity.", true);
    rpc("cnc_add_std", { p_std: s.id, p_qty: +q, p_need: null }).then(function (j) { M.toast((j && j.job_no ? j.job_no + " " : "") + "added – ready to cut."); return after ? after() : reload(); }).catch(function (e) { M.toast(M.msg(e), true); });
  }

  /* ======================= Dashboard ======================= */
  function projectRows(showAll) {
    var g = {};
    C.jobs.forEach(function (j) { (g[j.project_code] = g[j.project_code] || []).push(j); });
    return Object.keys(g).map(function (code) {
      var js = g[code], op = js.filter(open), p = C.projects.filter(function (x) { return x.project_code === code; })[0] || {};
      var need = op.map(function (j) { return j.need_by; }).filter(Boolean).sort()[0] || null;
      var st = {}; js.forEach(function (j) { st[j.status] = (st[j.status] || 0) + 1; });
      var pr = op.reduce(function (b, j) { return RANK[j.priority] < RANK[b] ? j.priority : b; }, "Normal");
      return { code: code, title: code === "STOCK" ? "Standard parts (stock)" : js[0].project_title || p.title || "", jobs: js, open: op.length, total: js.length, done: js.length - op.length,
        left: op.reduce(function (s, j) { return s + mins(j); }, 0), need: need, late: need && need < today(), prio: pr, st: st,
        files: M.uniq(js.map(function (j) { return j.upload_id; }).filter(Boolean)).length, sheets: M.uniq(op.map(sheet)) };
    }).filter(function (r) { return showAll || r.open; });
  }
  function projectModal(code) {
    var r = projectRows(true).filter(function (x) { return x.code === code; })[0]; if (!r) return;
    var ups = C.uploads.filter(function (u) { return u.project_code === code; });
    M.openModal("<h2>" + esc(code) + (r.title ? " · " + esc(r.title) : "") + '</h2><div class="sub">' + r.done + " of " + r.total + " plates cut · " + hm(r.left) + " left" + (r.need ? " · need by " + esc(M.fmtDate(r.need)) : "") + "</div>" +
      (ups.length ? '<div class="filelist">' + ups.map(function (u) { return '<div class="filebox"><div><a href="#" data-up="' + esc(u.id) + '">' + esc(u.upload_no) + "</a> · " + fileLine(u) + '<div class="why">' + esc(u.uploaded_by || "") + " · " + esc(M.fmtDateTime(u.created_at)) + "</div></div>" + dlBtn(u) + "</div>"; }).join("") + "</div>" : "") +
      '<div id="pm-t"></div><div class="foot">' + (canUpload() && code !== "STOCK" ? '<button class="btn" id="pm-add">⬆ Upload another file</button>' : "") + '<button class="btn" id="pm-x">Close</button></div>', { wide: true, noFocus: true });
    M.table($("pm-t"), { rows: sorted(r.jobs), columns: [
      { key: "job_no", label: "Plate no.", fmt: jobLink }, { key: "part_name", label: "Plate" }, { key: "material", label: "Material" }, { key: "thickness", label: "Thk (mm)", num: true, fmt: function (j) { return th(j.thickness); } },
      { key: "size", label: "Approx. size (mm)", fmt: function (j) { return esc(size(j)); } }, { key: "qty", label: "Qty", num: true }, { key: "est_min", label: "Approx. time", num: true, fmt: function (j) { return hm(j.est_min); } },
      { key: "status", label: "Status", fmt: function (j) { return stPill(j.status) + (isLate(j) ? ' <span class="late">late</span>' : ""); } },
      { key: "machine", label: "Machine / day", fmt: function (j) { return esc(j.machine || "") + (j.plan_date && j.status === "Waiting" ? '<div class="why">' + esc(M.fmtDate(j.plan_date)) + "</div>" : ""); } },
      { key: "file", label: "File", fmt: function (j) { return dlBtn(upOf(j), j.id); }, sort: function () { return 0; } }] });
    $("pm-x").onclick = M.closeModal;
    if ($("pm-add")) $("pm-add").onclick = function () { M.closeModal(); upPre = code; A.go("upload"); };
  }
  var upPre = null;
  function dashTab(el) {
    return loadAll().then(function () {
      var J = C.jobs, op = J.filter(open), Q = queues();
      var sum = function (r) { return r.reduce(function (a, j) { return a + mins(j); }, 0); };
      var todo = J.filter(function (j) { return j.status === "Waiting"; }), cutNow = J.filter(function (j) { return j.status === "Cutting"; });
      var doneToday = J.filter(function (j) { return j.status === "Done" && String(j.done_at || "").slice(0, 10) === today(); });
      var late = op.filter(isLate), week = todo.filter(function (j) { return j.need_by && j.need_by <= addDays(today(), 7); }), unpl = todo.filter(function (j) { return !Q[j.machine]; });
      var boxes = [["Waiting", "To cut", todo.length, hm(sum(todo))], ["Cutting", "Cutting now", cutNow.length, hm(sum(cutNow))], ["Done", "Cut today", doneToday.length, hm(doneToday.reduce(function (a, j) { return a + num(j.actual_min || j.est_min); }, 0))],
        ["Week", "Due in 7 days", week.length, hm(sum(week))], ["Late", "Late plates", late.length, hm(sum(late))], ["Unplanned", "Not planned yet", unpl.length, hm(sum(unpl))]];
      el.innerHTML = '<div class="tip-line"><b>Designer</b> uploads the file with its plates → everybody sees it here → <b>Programmer</b> plans the machines and downloads the file → <b>Operator</b> cuts and presses Done. Click any box, project or file.</div>' +
        '<div class="cn-flow">' + boxes.map(function (b) { return '<button class="st-' + b[0] + '" data-go="' + b[0] + '"><div class="n">' + b[2] + '</div><div class="l">' + esc(b[1]) + '</div><div class="s">' + b[3] + "</div></button>"; }).join("") + "</div>" +
        '<div class="cn-machines" id="d-mc"></div>' +
        '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">Projects to cut</h3>' +
        '<span><label class="hint"><input type="checkbox" id="d-all"> show finished too</label> ' + (canUpload() ? '<button class="btn pri" id="d-add">⬆ Upload file</button>' : "") + "</span></div>" +
        '<p class="hint" style="margin:4px 0 8px">Click a project to see its files and plates: material, thickness, size, time, machine and day.</p><div id="d-proj"></div></div>' +
        '<div class="card" style="margin-top:12px"><h3>Latest uploaded files</h3><div id="d-files"></div></div>' +
        '<div class="grid" style="margin-top:12px"><div class="card"><h3>Work waiting by sheet (material + thickness)</h3><p class="hint">Hours of plates not yet cut – plan the sheets and keep the same sheet on one machine.</p><div id="d-sheet"></div></div>' +
        '<div class="card"><h3>Hours cut per day – last 14 days</h3><div id="d-out"></div></div></div>';
      el.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () {
        var g = b.dataset.go; listFilter = g === "Late" ? { late: 1 } : g === "Done" ? { status: "Done", day: today() } : g === "Week" ? { week: 1 } : g === "Unplanned" ? { unplanned: 1 } : { status: g };
        A.go("files"); }; });
      if ($("d-add")) $("d-add").onclick = function () { A.go("upload"); };
      $("d-mc").innerHTML = Object.keys(Q).map(function (k) {
        var q = Q[k], c = q.cutting, pct = Math.round(q.todayLoad / shiftMin() * 100), f = fillers(q), nx = q.items.slice(0, 3);
        var el2 = c ? Math.round((Date.now() - Date.parse(c.started_at)) / 60000) : 0;
        return '<div class="cn-mc"><h3><span>' + esc(k) + "</span>" + (q.m.loaded_sheet || c ? '<span class="sheet" title="Sheet on the machine">' + esc(c ? sheet(c) : q.m.loaded_sheet) + "</span>" : "") + "</h3>" +
          (c ? '<div class="now"><b>Cutting:</b> ' + jobLink(c) + " " + esc(c.part_name) + " · " + sheetHtml(c) + '<div class="why">' + esc(c.started_by || "") + " · " + el2 + " of ~" + hm(c.est_min) + "</div></div>" : '<div class="why">Not cutting now</div>') +
          (nx.length ? '<div class="why" style="margin-top:6px">Next:</div>' + nx.map(function (it) { return '<div class="nextline">' + jobLink(it.job) + " " + esc(it.job.part_name) + " · " + sheetHtml(it.job) + " · " + hm(it.job.est_min) + (it.change ? ' <span class="qchange">↻ sheet</span>' : "") + "</div>"; }).join("") : "") +
          '<div class="why" style="margin-top:6px">Queue: <b>' + q.items.length + "</b> plate(s) · " + hm(q.load) + (q.changes ? " · " + q.changes + " sheet change(s)" : "") + (q.items.length ? " · busy till ~" + esc(M.fmtDate(q.items[q.items.length - 1].day)) : "") + "</div>" +
          '<div class="loadbar" title="Today: planned ' + hm(q.todayLoad) + " of " + hm(shiftMin()) + '"><span class="' + (pct >= 100 ? "over" : "") + '" style="width:' + Math.min(100, pct) + '%"></span></div><div class="why">Today ' + pct + "% of the shift planned</div>" +
          (q.free > 30 ? '<div class="idle"><b>Free ~' + hm(q.free) + " today.</b> " + (unpl.length ? unpl.length + " plate(s) not planned yet – Auto plan in Machine Plan. " : "") +
            (f.std.length ? "Standard parts" + (f.last ? " (" + esc(f.last) + " first)" : "") + ': <span class="chips">' + f.std.map(function (s) { return '<span><a href="#" data-std="' + esc(s.id) + '">' + esc(s.name) + " · " + esc(sheet(s)) + "</a></span>"; }).join("") + "</span>" : "") + "</div>" : "") +
          '<div style="margin-top:6px"><a href="#plan">Open plan →</a></div></div>';
      }).join("") || '<div class="card">No machines. Add them in Settings.</div>';
      $("d-mc").querySelectorAll("[data-std]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var s = C.std.filter(function (x) { return x.id === a.dataset.std; })[0]; if (!s) return; if (!is("programmer")) return M.toast("Ask the programmer to add it to the queue."); addStd(s); }; });
      var drawProj = function () {
        var rows = projectRows($("d-all").checked).sort(function (a, b) { return (a.open ? 0 : 1) - (b.open ? 0 : 1) || RANK[a.prio] - RANK[b.prio] || String(a.need || "9999").localeCompare(String(b.need || "9999")); });
        M.table($("d-proj"), { rows: rows, empty: "Nothing to cut. " + (canUpload() ? "Use ⬆ Upload file." : ""), columns: [
          { key: "code", label: "Project", fmt: function (r) { return '<b class="jobno" data-proj="' + esc(r.code) + '">' + esc(r.code) + '</b><div class="why">' + esc(r.title) + "</div>"; } },
          { key: "prio", label: "Priority", fmt: function (r) { return prPill(r.prio) || "Normal"; }, sort: function (r) { return RANK[r.prio]; } },
          { key: "need", label: "Need by", fmt: function (r) { return r.need ? '<span class="' + (r.late ? "late" : "") + '">' + esc(M.fmtDate(r.need)) + (r.late ? " ⚠" : "") + "</span>" : ""; } },
          { key: "done", label: "Plates cut", fmt: function (r) { return r.done + " / " + r.total; }, sort: function (r) { return r.done / r.total; } },
          { key: "left", label: "Time left", num: true, fmt: function (r) { return hm(r.left); } },
          { key: "sheets", label: "Sheets to cut", fmt: function (r) { return '<span class="chips">' + r.sheets.map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</span>"; }, sort: function (r) { return r.sheets.length; } },
          { key: "st", label: "Status", fmt: function (r) { return '<span class="chips">' + ST.filter(function (s) { return r.st[s]; }).map(function (s) { return '<span class="c-' + s + '">' + r.st[s] + " " + esc(ST_LABEL[s].toLowerCase()) + "</span>"; }).join("") + "</span>"; }, sort: function (r) { return r.open; } }] });
        $("d-proj").querySelectorAll("tbody tr").forEach(function (tr) { var b = tr.querySelector("[data-proj]"); if (b) { tr.style.cursor = "pointer"; tr.onclick = function () { projectModal(b.dataset.proj); }; } });
      };
      $("d-all").onchange = drawProj; drawProj();
      uploadsTable($("d-files"), C.uploads.slice(0, 6));
      M.bars("d-sheet", M.groupSum(op.filter(function (j) { return j.status !== "Hold"; }), sheet, mins).map(function (x) { return { label: x.label, value: hrs(x.value) }; }),
        { fmt: function (v) { return v + " h"; }, onClick: function (l) { listFilter = { sheet: l }; A.go("files"); } });
      M.all("cnc_events", { gte: { at: addDays(today(), -14) }, order: "at" }).then(function (ev) {
        var days = []; for (var i = 13; i >= 0; i--) days.push(addDays(today(), -i));
        var cut = ev.filter(function (e) { return e.action === "Cut done"; });
        M.bars("d-out", days.map(function (d) {
          return { label: M.fmtDate(d), value: hrs(cut.filter(function (e) { return String(e.at).slice(0, 10) === d; }).reduce(function (s, e) { return s + minOf(e); }, 0)) };
        }), { fmt: function (v) { return v + " h"; }, top: 14, noPct: true });
      }).catch(function () {});
    });
  }
  function minOf(e) { var m = /,\s*(\d+(?:\.\d+)?) min/.exec(e.note || ""); return m ? +m[1] : 0; }

  /* ======================= Machine plan ======================= */
  function planTab(el) {
    return loadAll().then(function () {
      var Q = queues(), canPlan = is("programmer");
      var unplanned = sorted(C.jobs.filter(function (j) { return j.status === "Waiting" && !Q[j.machine]; }));
      var hold = sorted(C.jobs.filter(function (j) { return j.status === "Hold"; }));
      el.innerHTML = '<div class="card" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><h3 style="margin:0">Machine plan – today and next days</h3>' +
        '<div class="hint">Shift ' + esc(th(S().shift_hours)) + " h · sheet change " + esc(th(S().sheet_change_min)) + " min · look-ahead " + esc(S().lookahead_days) + " days (Settings)</div></div>" +
        (canPlan ? '<button class="btn pri" id="pl-auto">⚡ Auto plan</button>' : "") + "</div>" +
        '<p class="hint" style="margin:6px 0 0">Auto plan: Urgent / High and the earliest need-by dates first, plates of the same sheet together (fewer sheet changes), same-sheet plates of projects due in the next ' + esc(S().lookahead_days) +
        " days and standard parts on the loaded sheet, both machines balanced by hours. Move plates with ▲ ▼ and ⇄ if needed.</p></div>" +
        '<div class="plan-cols" id="pl-cols"></div>' +
        '<div class="grid" style="margin-top:12px"><div class="card"><h3>To cut, not planned yet (' + unplanned.length + " · " + hm(unplanned.reduce(function (a, j) { return a + mins(j); }, 0)) + ")</h3><div id='pl-un'></div></div>" +
        '<div class="card"><h3>On hold (' + hold.length + ")</h3><div id='pl-hold'></div></div></div>";
      var mini = function (j, extra) { return '<div class="qitem st-' + (isLate(j) ? "Late" : j.status) + '"><div class="main">' + jobLink(j) + " " + prPill(j.priority) + " " + esc(j.part_name) + '<div class="why">' + esc(j.project_code) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty " + esc(j.qty) + " · " + hm(j.est_min) + (j.need_by ? ' · <span class="' + (isLate(j) ? "late" : "") + '">need ' + esc(M.fmtDate(j.need_by)) + "</span>" : "") + "</div></div>" + (extra || "") + "</div>"; };
      $("pl-cols").innerHTML = Object.keys(Q).map(function (k) {
        var q = Q[k], lastDay = null;
        return '<div class="qcol"><h3>' + esc(k) + '</h3><div class="why">' + q.items.length + " plate(s) · " + hm(q.load) + (q.changes ? " · " + q.changes + " sheet change(s)" : "") + "</div>" +
          (q.cutting ? '<div class="qday">Cutting now</div>' + mini(q.cutting) : "") +
          q.items.map(function (it, i) {
            var h = "";
            if (it.day !== lastDay) { h += '<div class="qday">' + (it.day === today() ? "Today" : esc(M.fmtDate(it.day))) + "</div>"; lastDay = it.day; }
            if (it.change) h += '<div class="qchange">↻ change sheet: ' + esc(it.from) + " → " + esc(sheet(it.job)) + "</div>";
            return h + mini(it.job, canPlan ? '<div class="ops"><button class="btn sm" data-up1="' + esc(k) + "|" + i + '" title="Earlier"' + (i ? "" : " disabled") + '>▲</button><button class="btn sm" data-dn="' + esc(k) + "|" + i + '" title="Later"' + (i < q.items.length - 1 ? "" : " disabled") + '>▼</button><button class="btn sm" data-mv="' + esc(it.job.id) + '" title="Move to the other machine / unplan">⇄</button></div>' : "");
          }).join("") + (q.items.length ? "" : '<div class="nodata">Nothing planned</div>') +
          (q.free > 30 ? '<div class="idle" style="margin-top:8px">Free ~' + hm(q.free) + " today – see Dashboard for standard parts to cut.</div>" : "") + "</div>";
      }).join("");
      $("pl-un").innerHTML = unplanned.length ? unplanned.map(function (j) { return mini(j, canPlan ? '<div class="ops">' + Object.keys(Q).map(function (k) { return '<button class="btn sm" data-to="' + esc(j.id) + "|" + esc(k) + '">→ ' + esc(k) + "</button>"; }).join("") + "</div>" : ""); }).join("") : '<div class="nodata">All plates to cut are planned</div>';
      $("pl-hold").innerHTML = hold.length ? hold.map(function (j) { return mini(j, '<div class="ops"><span class="why">' + esc(j.hold_reason || "") + "</span></div>"); }).join("") : '<div class="nodata">Nothing on hold</div>';
      if ($("pl-auto")) $("pl-auto").onclick = function () {
        var b = this; b.disabled = true;
        Promise.resolve().then(autoPlan).then(function (items) { if (!items.length) { M.toast("Nothing to plan."); return; } return savePlan(items, items.length + " plate(s) planned on " + activeMachines().length + " machines."); })
          .catch(function (e) { M.toast(M.msg(e), true); }).then(function () { b.disabled = false; });
      };
      el.onclick = function (e) {
        var b = e.target.closest("button"); if (!b) return;
        var Q2 = queues();
        if (b.dataset.up1 || b.dataset.dn) {
          var s = (b.dataset.up1 || b.dataset.dn).split("|"), q = Q2[s[0]], i = +s[1], o = q.items.map(function (x) { return x.job; }), t = b.dataset.up1 ? i - 1 : i + 1;
          var tmp = o[i]; o[i] = o[t]; o[t] = tmp;
          return savePlan(replanMachine(s[0], o)).catch(function (er) { M.toast(M.msg(er), true); });
        }
        if (b.dataset.to) { var p = b.dataset.to.split("|"), j = byId(p[0]); return savePlan(replanMachine(p[1], Q2[p[1]].items.map(function (x) { return x.job; }).concat([j])), j.job_no + " → " + p[1]).catch(function (er) { M.toast(M.msg(er), true); }); }
        if (b.dataset.mv) {
          var jj = byId(b.dataset.mv), names = Object.keys(Q2).filter(function (n) { return n !== jj.machine; });
          var ans = window.prompt("Move " + jj.job_no + " to which machine? (" + names.join(" / ") + ", or empty to unplan)", names[0] || "");
          if (ans == null) return;
          ans = ans.trim(); var target = Object.keys(Q2).filter(function (n) { return n.toLowerCase() === ans.toLowerCase(); })[0];
          if (ans && !target) return M.toast("No machine " + ans, true);
          var from = Q2[jj.machine].items.map(function (x) { return x.job; }).filter(function (x) { return x.id !== jj.id; });
          var items = replanMachine(jj.machine, from).concat(target ? replanMachine(target, Q2[target].items.map(function (x) { return x.job; }).concat([jj])) : [{ id: jj.id, machine: "", seq: "", plan_date: "" }]);
          return savePlan(items, jj.job_no + (target ? " → " + target : " unplanned")).catch(function (er) { M.toast(M.msg(er), true); });
        }
      };
    });
  }

  /* ======================= Cut Now (operator) ======================= */
  function myMachine() { try { return localStorage.getItem("cnc_machine") || ""; } catch (e) { return ""; } }
  function setMyMachine(n) { try { localStorage.setItem("cnc_machine", n); } catch (e) {} }
  function cutTab(el) {
    return loadAll().then(function () {
      var Q = queues(), names = Object.keys(Q); if (!names.length) { el.innerHTML = '<div class="card">No machines yet.</div>'; return; }
      var mc = names.indexOf(myMachine()) >= 0 ? myMachine() : names[0], q = Q[mc], c = q.cutting, next = q.items[0] ? q.items[0].job : null;
      var others = sorted(C.jobs.filter(function (j) { return j.status === "Waiting" && j.machine !== mc; }));
      var loaded = c ? sheet(c) : q.m.loaded_sheet || "";
      var card = function (j, now) {
        var u = upOf(j), sib = u ? C.jobs.filter(function (x) { return x.upload_id === u.id; }).length : 0;
        return '<div class="cut-big' + (now ? " now" : "") + '"><div class="why">' + (now ? "NOW CUTTING on " + esc(mc) + " · started " + esc(M.fmtDateTime(j.started_at)) + " by " + esc(j.started_by || "") : "NEXT on " + esc(mc)) + "</div>" +
          '<div class="t1">' + jobLink(j) + " · " + esc(j.part_name) + " " + prPill(j.priority) + "</div>" +
          '<div style="margin:4px 0">' + esc(j.is_standard ? "Standard part (stock)" : j.project_code + " – " + (j.project_title || "")) + "</div>" +
          '<div style="font-size:16px">' + sheetHtml(j) + " · size " + esc(size(j)) + " mm · <b>qty " + esc(j.qty) + "</b> · ~" + hm(j.est_min) + (j.need_by ? " · need " + esc(M.fmtDate(j.need_by)) : "") + "</div>" +
          (!now && loaded && loaded !== sheet(j) ? '<div class="warnbox">↻ Change the sheet: ' + esc(loaded) + " → " + esc(sheet(j)) + "</div>" : "") +
          (u ? '<div class="filebox big"><div><div class="hint">File' + (sib > 1 ? " (has " + sib + " plates – cut “" + esc(j.part_name) + "”)" : "") + "</div>" + fileLine(u, j) + "</div>" + dlBtn(u, j.id, true) + "</div>"
            : j.design_file ? '<div class="filebox big"><div><div class="hint">File (common drive)</div><span class="fn">' + esc(j.design_file) + "</span></div></div>" : "") +
          (j.notes || (u && u.notes) ? '<div class="why">Note: ' + esc([u && u.notes, j.notes].filter(Boolean).join(" · ")) + "</div>" : "") +
          (canCut() ? '<div class="bigbtns">' + (now ? '<button class="btn pri" data-cdone="' + esc(j.id) + '">✔ Done</button><button class="btn" data-cundo="' + esc(j.id) + '">Cancel start</button>'
            : '<button class="btn pri" data-cstart="' + esc(j.id) + '"' + (c ? " disabled" : "") + ">▶ Start cutting</button><button class=\"btn\" data-cdone=\"" + esc(j.id) + '">✔ Already cut – Done</button>' + (c ? '<span class="why">Finish the plate being cut first.</span>' : "")) + "</div>" : "") + "</div>";
      };
      el.innerHTML = '<div class="mcpick">' + names.map(function (n) { return '<button data-mc="' + esc(n) + '" class="' + (n === mc ? "on" : "") + '">' + esc(n) + (Q[n].cutting ? " ●" : "") + "</button>"; }).join("") +
        (loaded ? '<span class="why" style="align-self:center">Sheet on machine: <span class="sheet">' + esc(loaded) + "</span></span>" : "") + "</div>" +
        (c ? card(c, true) : "") + (next ? card(next, false) : (!c ? '<div class="cut-big"><div class="t1">Nothing planned on ' + esc(mc) + '</div><p class="hint">Ask the programmer to plan' + (others.length ? ", or start one of the plates below." : ".") + "</p></div>" : "")) +
        '<div class="card"><h3>Then on ' + esc(mc) + " (" + Math.max(0, q.items.length - 1) + ')</h3><div id="ct-q"></div>' +
        (others.length ? '<h3 style="margin-top:12px">Other plates to cut (' + others.length + ')</h3><p class="hint">Planned on another machine or not planned.</p><div id="ct-o"></div>' : "") + "</div>";
      var rows = function (js, start) { return js.map(function (j) { return '<div class="qitem st-' + (isLate(j) ? "Late" : j.status) + '"><div class="main">' + jobLink(j) + " " + prPill(j.priority) + " " + esc(j.part_name) + '<div class="why">' + esc(j.project_code) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty " + esc(j.qty) + " · " + hm(j.est_min) + (j.machine ? " · " + esc(j.machine) : "") + "</div></div>" +
        '<div class="ops">' + dlBtn(upOf(j), j.id) + (start && canCut() && !c ? '<button class="btn sm" data-cstart="' + esc(j.id) + '">▶ Start</button>' : "") + "</div></div>"; }).join(""); };
      $("ct-q").innerHTML = q.items.length > 1 ? rows(q.items.slice(1).map(function (x) { return x.job; }), false) : '<div class="nodata">Nothing more planned</div>';
      if ($("ct-o")) $("ct-o").innerHTML = rows(others, true);
      el.onclick = function (e) {
        var b = e.target.closest("button"); if (!b) return;
        if (b.dataset.mc) { setMyMachine(b.dataset.mc); return cutTab(el); }
        if (b.dataset.cstart) { var j = byId(b.dataset.cstart); b.disabled = true; return act(j, "start", { machine: mc }).then(function () { M.toast(j.job_no + " cutting on " + mc + "."); return reload(); }).catch(function (er) { b.disabled = false; M.toast(M.msg(er), true); }); }
        if (b.dataset.cdone) return doneModal(byId(b.dataset.cdone), mc);
        if (b.dataset.cundo) { var k = byId(b.dataset.cundo); return act(k, "undo", {}).then(function () { M.toast("Start cancelled."); return reload(); }).catch(function (er) { M.toast(M.msg(er), true); }); }
      };
    });
  }
  function doneModal(j, mc) {
    var el = j.started_at ? Math.max(1, Math.round((Date.now() - Date.parse(j.started_at)) / 60000)) : Math.round(mins(j)) || "";
    var ms = activeMachines().map(function (m) { return m.name; });
    M.modalForm("<h2>Cutting done · " + esc(j.job_no) + "</h2><p>" + esc(j.part_name) + " · " + esc(sheet(j)) + "</p>" +
      '<div class="fgrid">' + (j.status === "Waiting" ? '<div><label for="cd-mc">Cut on</label><select id="cd-mc">' + selOpts(ms, mc || j.machine || ms[0]) + "</select></div>" : "") +
      '<div><label for="cd-q">Good plates</label><input id="cd-q" type="number" min="0" value="' + esc(j.qty) + '"></div>' +
      '<div><label for="cd-s">Scrap</label><input id="cd-s" type="number" min="0" value="0"></div><div><label for="cd-m">Time taken (min)</label><input id="cd-m" type="number" min="0" value="' + el + '"></div></div>' +
      '<label for="cd-n">Note (optional)</label><input id="cd-n" style="width:100%">', "✔ Save – done", function () {
        return act(j, "done", { machine: $("cd-mc") ? $("cd-mc").value : "", qty_done: $("cd-q").value, qty_scrap: $("cd-s").value, actual_min: $("cd-m").value, note: $("cd-n").value }).then(done(j.job_no + " cut."));
      });
  }

  /* ======================= Files & Plates ======================= */
  var listFilter = null;
  function filesTab(el) {
    return loadAll().then(function () {
      var f = listFilter || {}; listFilter = null;
      var view = f.status || f.late || f.week || f.unplanned || f.sheet ? "plates" : filesTab.view || "files";
      var uniq = function (fn) { return M.uniq(C.jobs.map(fn).filter(Boolean)).sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true }); }); };
      var opts = function (id, label, vals, cur) { return '<select id="' + id + '"><option value="">' + esc(label) + "</option>" + vals.map(function (v) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur || "") ? " selected" : "") + ">" + esc(v) + "</option>"; }).join("") + "</select>"; };
      el.innerHTML = '<div class="card"><div class="filters"><span class="seg"><button class="btn sm' + (view === "files" ? " pri" : "") + '" data-v="files">📄 Files</button><button class="btn sm' + (view === "plates" ? " pri" : "") + '" data-v="plates">▦ Plates</button></span>' +
        '<input id="pf-q" placeholder="Search file, plate, project…" value="' + esc(f.q || "") + '">' + opts("pf-p", "All projects", uniq(function (j) { return j.project_code; }), f.project) +
        '<select id="pf-s"><option value="">Not cut yet</option><option value="*"' + (f.status === "*" ? " selected" : "") + ">All</option>" + ST.map(function (s) { return '<option value="' + s + '"' + (f.status === s ? " selected" : "") + ">" + esc(ST_LABEL[s]) + "</option>"; }).join("") + "</select>" +
        '<span id="pf-more"' + (view === "files" ? ' class="hide"' : "") + ">" + opts("pf-sh", "All sheets", uniq(sheet), f.sheet) + opts("pf-m", "All machines", uniq(function (j) { return j.machine; }), f.machine) +
        ' <label class="hint"><input type="checkbox" id="pf-late"' + (f.late ? " checked" : "") + '> late</label> <label class="hint"><input type="checkbox" id="pf-week"' + (f.week ? " checked" : "") + '> due in 7 days</label> <label class="hint"><input type="checkbox" id="pf-un"' + (f.unplanned ? " checked" : "") + "> not planned</label></span>" +
        '<span style="flex:1"></span>' + (canUpload() ? '<button class="btn pri" id="pf-add">⬆ Upload file</button>' : "") + ' <button class="btn" id="pf-x">⬇ Excel</button></div>' +
        '<div id="pf-sum" class="summary"></div><div id="pf-t"></div></div>';
      var Q = queues();
      var jobOk = function (j) {
        var q = $("pf-q").value.trim().toLowerCase(), s = $("pf-s").value;
        if (s === "" && !open(j)) return false;
        if (s && s !== "*" && j.status !== s) return false;
        if (f.day && String(j.done_at || "").slice(0, 10) !== f.day) return false;
        if ($("pf-p").value && j.project_code !== $("pf-p").value) return false;
        if (view === "plates") {
          if ($("pf-sh").value && sheet(j) !== $("pf-sh").value) return false;
          if ($("pf-m").value && j.machine !== $("pf-m").value) return false;
          if ($("pf-late").checked && !isLate(j)) return false;
          if ($("pf-week").checked && !(j.status === "Waiting" && j.need_by && j.need_by <= addDays(today(), 7))) return false;
          if ($("pf-un").checked && !(j.status === "Waiting" && !Q[j.machine])) return false;
        }
        var u = upOf(j);
        return !q || [j.job_no, j.part_name, j.project_code, j.project_title, j.design_file, j.material, j.designer, u && u.upload_no, u && u.notes].join(" ").toLowerCase().indexOf(q) >= 0;
      };
      var draw = function () {
        var r = sorted(C.jobs.filter(jobOk));
        if (view === "files") {
          var ids = {}; r.forEach(function (j) { if (j.upload_id) ids[j.upload_id] = 1; });
          var q = $("pf-q").value.trim().toLowerCase();
          var ups = C.uploads.filter(function (u) { return ids[u.id] || ($("pf-s").value === "*" && (!$("pf-p").value || u.project_code === $("pf-p").value) && (!q || [u.upload_no, u.file_name, u.project_code, u.notes].join(" ").toLowerCase().indexOf(q) >= 0)); });
          $("pf-sum").innerHTML = "<b>" + ups.length + "</b> file(s) · " + r.length + " plate(s) · " + hm(r.reduce(function (a, j) { return a + mins(j); }, 0));
          uploadsTable($("pf-t"), ups);
          return;
        }
        $("pf-sum").innerHTML = "<b>" + r.length + "</b> plate(s) · " + hm(r.reduce(function (a, j) { return a + mins(j); }, 0)) + " · qty " + r.reduce(function (a, j) { return a + num(j.qty); }, 0);
        M.table($("pf-t"), { rows: r, empty: "No plates match.", limit: 500, columns: [
          { key: "job_no", label: "Plate no.", fmt: function (j) { return jobLink(j) + '<div class="why">' + esc(j.project_code) + "</div>"; } },
          { key: "part_name", label: "Plate", fmt: function (j) { return esc(j.part_name) + " " + prPill(j.priority); } },
          { key: "sheet", label: "Sheet", fmt: sheetHtml, sort: sheet }, { key: "size", label: "Size (mm)", fmt: function (j) { return esc(size(j)); } }, { key: "qty", label: "Qty", num: true },
          { key: "est_min", label: "Time", num: true, fmt: function (j) { return hm(j.est_min) + (j.actual_min ? '<div class="why">actual ' + hm(j.actual_min) + "</div>" : ""); } },
          { key: "need_by", label: "Need by", fmt: function (j) { return j.need_by ? '<span class="' + (isLate(j) ? "late" : "") + '">' + esc(M.fmtDate(j.need_by)) + "</span>" : ""; } },
          { key: "status", label: "Status", fmt: function (j) { return stPill(j.status) + '<div class="why">' + esc(waitingOn(j)) + "</div>"; }, sort: function (j) { return ST.indexOf(j.status); } },
          { key: "plan_date", label: "Machine / day", fmt: function (j) { return esc(j.machine || "") + (j.plan_date && j.status === "Waiting" ? '<div class="why">' + esc(M.fmtDate(j.plan_date)) + "</div>" : ""); } }],
          actions: function (j) { return dlBtn(upOf(j), j.id) + (canCut() && j.status === "Waiting" ? M.actBtn("done", "✔ Cut") : "") + M.actBtn("view", "Open"); },
          on: { view: jobView, done: function (j) { doneModal(j, j.machine); } } });
      };
      el.querySelectorAll("[data-v]").forEach(function (b) { b.onclick = function () { filesTab.view = b.dataset.v; filesTab(el); }; });
      ["pf-q", "pf-p", "pf-s", "pf-sh", "pf-m", "pf-late", "pf-week", "pf-un"].forEach(function (id) { if ($(id)) $(id)[id === "pf-q" ? "oninput" : "onchange"] = function () { f.day = null; draw(); }; });
      if ($("pf-add")) $("pf-add").onclick = function () { upPre = $("pf-p").value || null; A.go("upload"); };
      $("pf-x").onclick = function () { M.exportExcel("CNC plates " + today(), [{ name: "Plates", header: XCOLS.map(function (c) { return c[1]; }), rows: sorted(C.jobs.filter(jobOk)).map(xrow) }]); };
      draw();
    });
  }
  var XCOLS = [["job_no", "Plate no."], ["project_code", "Project"], ["project_title", "Project title"], ["upload_no", "File no."], ["design_file", "File"], ["rev", "File version"], ["part_name", "Plate"],
    ["material", "Material"], ["thickness", "Thickness (mm)"], ["size_x", "Size X"], ["size_y", "Size Y"], ["qty", "Qty"], ["est_min", "Approx. min"], ["actual_min", "Actual min"], ["priority", "Priority"],
    ["need_by", "Need by"], ["status", "Status"], ["designer", "Uploaded by"], ["machine", "Machine"], ["plan_date", "Planned day"], ["started_by", "Cut by"], ["done_at", "Cut on"], ["qty_done", "Good qty"], ["qty_scrap", "Scrap"], ["recuts", "Cut again"], ["notes", "Notes"]];
  function xrow(j) { return XCOLS.map(function (c) { var v = c[0] === "upload_no" ? (upOf(j) || {}).upload_no : j[c[0]]; if (c[0] === "status") return ST_LABEL[v] || v; if (c[0] === "done_at") return v ? M.fmtDateTime(v) : ""; return v == null ? "" : v; }); }

  /* ======================= Reports ======================= */
  function reportsTab(el) {
    var from = M.monthStart(), to = today();
    el.innerHTML = '<div class="card"><div class="filters"><label>From <input type="date" id="rp-f" value="' + from + '"></label><label>To <input type="date" id="rp-t" value="' + to + '"></label>' +
      '<button class="btn" id="rp-go">Show</button><span style="flex:1"></span><button class="btn" id="rp-x">⬇ Excel (plates + files + full log)</button></div><div id="rp-body"><div class="nodata">Loading…</div></div></div>';
    var run = function () {
      var f = $("rp-f").value, t = $("rp-t").value;
      return Promise.all([loadAll(), M.all("cnc_events", { gte: { at: f }, lt: { at: addDays(t, 1) }, order: "at" })]).then(function (r) {
        var ev = r[1], cut = ev.filter(function (e) { return e.action === "Cut done"; }), again = ev.filter(function (e) { return e.action === "To cut again"; });
        var ups = ev.filter(function (e) { return e.action === "File uploaded"; }), vers = ev.filter(function (e) { return e.action === "New file version"; });
        var days = 0; for (var d = f; d <= t; d = addDays(d, 1)) if (M.parseYmd(d).getDay() !== 0) days++;
        var avail = days * shiftMin();
        var mrows = activeMachines().map(function (m) { var c = cut.filter(function (e) { return e.machine === m.name; }), u = c.reduce(function (s, e) { return s + minOf(e); }, 0); return { name: m.name, n: c.length, min: u, pct: avail ? Math.round(u / avail * 100) : 0 }; });
        var doneJobs = C.jobs.filter(function (j) { return j.status === "Done" && j.done_at && j.done_at.slice(0, 10) >= f && j.done_at.slice(0, 10) <= t && j.est_min && j.actual_min; });
        var est = doneJobs.reduce(function (s, j) { return s + num(j.est_min); }, 0), actual = doneJobs.reduce(function (s, j) { return s + num(j.actual_min); }, 0);
        $("rp-body").innerHTML = '<div id="rp-k"></div>' +
          '<div class="grid" style="margin-top:12px"><div><h3>Machine use (' + days + " working days × " + th(S().shift_hours) + ' h)</h3><div id="rp-m"></div></div><div><h3>Cutting hours by operator</h3><div id="rp-o"></div></div></div>' +
          '<div class="grid" style="margin-top:12px"><div><h3>Files uploaded by designer</h3><div id="rp-u"></div></div><div><h3>Corrected files (new versions) by designer</h3><div id="rp-v"></div></div></div>' +
          '<h3 style="margin-top:14px">Plates cut again</h3><div id="rp-a"></div>';
        M.counts($("rp-k"), [{ label: "Plates cut", value: cut.length }, { label: "Cutting hours", value: hrs(cut.reduce(function (s, e) { return s + minOf(e); }, 0)) },
          { label: "Files uploaded", value: ups.length }, { label: "Corrected files", value: vers.length, cls: vers.length ? "g3" : "" }, { label: "Cut again", value: again.length, cls: again.length ? "g4" : "" },
          { label: "Time: actual vs approx.", value: est ? Math.round(actual / est * 100) + "%" : "-", sub: est ? hm(actual) + " vs " + hm(est) : "" }]);
        M.table($("rp-m"), { rows: mrows, columns: [{ key: "name", label: "Machine" }, { key: "n", label: "Plates", num: true }, { key: "min", label: "Cut hours", num: true, fmt: function (x) { return hrs(x.min); } }, { key: "pct", label: "Use %", num: true, fmt: function (x) { return x.pct + "%"; } }] });
        M.bars("rp-o", M.groupSum(cut, function (e) { return e.by_name || e.by_email; }, minOf).map(function (x) { return { label: x.label, value: hrs(x.value) }; }), { fmt: function (v) { return v + " h"; } });
        M.bars("rp-u", M.groupSum(ups, function (e) { return e.by_name || e.by_email; }, function () { return 1; }), { fmt: function (v) { return v + " file" + (v > 1 ? "s" : ""); } });
        if (vers.length) M.bars("rp-v", M.groupSum(vers, function (e) { var u = upById(e.upload_id); return (u && u.uploaded_by) || e.by_name; }, function () { return 1; }), { fmt: function (v) { return v + "×"; } });
        else $("rp-v").innerHTML = '<div class="nodata">No corrected files 👍</div>';
        M.table($("rp-a"), { rows: again.slice().reverse(), empty: "No plate was cut again in this period.", columns: [
          { key: "at", label: "When", fmt: function (e) { return esc(M.fmtDateTime(e.at)); } }, { key: "job_no", label: "Plate", fmt: function (e) { var j = byId(e.job_id); return j ? jobLink(j) : esc(e.job_no); } },
          { key: "file", label: "File", fmt: function (e) { return e.file ? "<code>" + esc(e.file) + "</code> v" + esc(e.rev) : ""; } }, { key: "by_name", label: "By" }, { key: "note", label: "Why" }] });
        $("rp-x").onclick = function () {
          M.exportExcel("CNC report " + f + " to " + t, [
            { name: "Plates", header: XCOLS.map(function (c) { return c[1]; }), rows: C.jobs.map(xrow) },
            { name: "Files", header: ["File no.", "Project", "File", "Version", "Plates", "Uploaded by", "Uploaded on", "Need by", "Priority", "Note"], rows: C.uploads.map(function (u) { return [u.upload_no, u.project_code, u.file_name, u.version, C.jobs.filter(function (j) { return j.upload_id === u.id; }).length, u.uploaded_by, M.fmtDateTime(u.created_at), u.need_by || "", u.priority, u.notes || ""]; }) },
            { name: "Log", header: ["When", "Plate / file", "Action", "By", "Status after", "Version", "File", "Machine", "Note"], rows: ev.map(function (e) { return [M.fmtDateTime(e.at), e.job_no, e.action, e.by_name || e.by_email, ST_LABEL[e.status] || e.status || "", e.rev, e.file || "", e.machine || "", e.note || ""]; }) },
            { name: "Machines", header: ["Machine", "Plates cut", "Cut hours", "Use %"], rows: mrows.map(function (x) { return [x.name, x.n, hrs(x.min), x.pct]; }) }]);
        };
      });
    };
    $("rp-go").onclick = function () { run().catch(function (e) { M.toast(M.msg(e), true); }); };
    return run();
  }

  /* ======================= Standard parts ======================= */
  function stdTab(el) {
    return loadAll().then(function () {
      var can = is("programmer");
      el.innerHTML = '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><div><h3 style="margin:0">Standard / common parts</h3>' +
        '<p class="hint" style="margin:4px 0 0">Parts used in many fixtures. Cut them for stock when a machine is free – the Dashboard suggests them, the same sheet first.</p></div>' +
        (can ? '<button class="btn pri" id="sd-add">＋ Add standard part</button>' : "") + '</div><div id="sd-t" style="margin-top:8px"></div></div>';
      M.table($("sd-t"), { rows: C.std.filter(function (s) { return s.active !== false; }), empty: "No standard parts yet.", columns: [
        { key: "name", label: "Part" }, { key: "sheet", label: "Sheet", fmt: sheetHtml, sort: sheet }, { key: "size", label: "Size (mm)", fmt: function (s) { return esc(size(s)); } },
        { key: "qty", label: "Qty / batch", num: true }, { key: "est_min", label: "Time / batch", num: true, fmt: function (s) { return hm(s.est_min); } }, { key: "program_file", label: "File", fmt: function (s) { return "<code>" + esc(s.program_file) + "</code>"; } },
        { key: "stock", label: "In queue", fmt: function (s) { var n = C.jobs.filter(function (j) { return j.is_standard && j.part_name === s.name && open(j); }).length; return n ? n + " batch(es)" : ""; } }],
        actions: can ? function () { return M.actBtn("cut", "＋ Cut for stock", "pri") + M.actBtn("edit", "Edit") + M.actBtn("hide", "Remove"); } : null,
        on: { cut: function (s) { addStd(s); }, edit: function (s) { stdForm(s); }, hide: function (s) { if (window.confirm("Remove " + s.name + " from standard parts?")) M.update("cnc_std", s.id, { active: false }).then(reload).catch(function (e) { M.toast(M.msg(e), true); }); } } });
      if ($("sd-add")) $("sd-add").onclick = function () { stdForm(null); };
    });
  }
  function stdForm(s) {
    s = s || {};
    M.modalForm("<h2>" + (s.id ? "Edit standard part" : "＋ Standard part") + '</h2><div class="fgrid">' +
      '<div><label for="sf-n">Part name <span class="req">*</span></label><input id="sf-n" value="' + esc(s.name || "") + '"></div>' +
      '<div><label for="sf-m">Material <span class="req">*</span></label><select id="sf-m" class="r-mat">' + matOpts(s.material) + "</select></div>" +
      '<div><label for="sf-t">Thickness (mm) <span class="req">*</span></label><select id="sf-t" class="r-th">' + thOpts(s.thickness) + "</select></div>" +
      '<div><label for="sf-x">Size X (mm)</label><input id="sf-x" type="number" value="' + esc(s.size_x || "") + '"></div><div><label for="sf-y">Size Y (mm)</label><input id="sf-y" type="number" value="' + esc(s.size_y || "") + '"></div>' +
      '<div><label for="sf-q">Qty per batch</label><input id="sf-q" type="number" min="1" value="' + esc(s.qty || 1) + '"></div><div><label for="sf-e">Time per batch (min)</label><input id="sf-e" type="number" min="0" value="' + esc(s.est_min || "") + '"></div>' +
      '<div><label for="sf-f">File name (common drive) <span class="req">*</span></label><input id="sf-f" value="' + esc(s.program_file || "") + '" placeholder="e.g. STD-PRESSURE-PIN-PLATE_R1.nc"></div></div>' +
      '<label for="sf-o">Notes</label><input id="sf-o" style="width:100%" value="' + esc(s.notes || "") + '">', "Save", function () {
        var o = { name: $("sf-n").value.trim(), material: $("sf-m").value, thickness: $("sf-t").value, size_x: $("sf-x").value || null, size_y: $("sf-y").value || null, qty: +$("sf-q").value || 1,
          est_min: $("sf-e").value || estimate($("sf-x").value, $("sf-y").value, $("sf-t").value, $("sf-q").value), program_file: $("sf-f").value.trim(), notes: $("sf-o").value.trim() || null };
        if (!o.name || !o.material || o.material === "__add__" || !o.thickness || o.thickness === "__add__" || !o.program_file) throw new Error("Name, material, thickness and file name are needed.");
        return (s.id ? M.update("cnc_std", s.id, o) : M.insert("cnc_std", Object.assign(o, { created_by: A.me.email }))).then(done("Saved."));
      });
    ["sf-m", "sf-t"].forEach(function (id) { $(id).addEventListener("change", function () { if (this.value === "__add__") addListValue(id === "sf-m" ? "material" : "thickness", this); }); });
  }

  /* ======================= Settings ======================= */
  function settingsTab(el) {
    return loadAll().then(function () {
      var s = S(), adm = role() === "admin";
      el.innerHTML = '<div class="grid"><div class="card"><h3>Planning</h3><div class="fgrid">' +
        '<div><label for="cs-sh">Shift hours / machine / day</label><input id="cs-sh" type="number" step="0.5" min="1" value="' + esc(s.shift_hours) + '"></div>' +
        '<div><label for="cs-ch">Sheet change (min)</label><input id="cs-ch" type="number" min="0" value="' + esc(s.sheet_change_min) + '"></div>' +
        '<div><label for="cs-la">Look-ahead days</label><input id="cs-la" type="number" min="0" max="60" value="' + esc(s.lookahead_days) + '"><div class="why">Same-sheet plates due within these days are cut together</div></div>' +
        '<div><label for="cs-b">Approx. time: base min per plate</label><input id="cs-b" type="number" min="0" step="0.5" value="' + esc(s.base_min) + '"></div>' +
        '<div><label for="cs-k">min per dm² per mm thickness</label><input id="cs-k" type="number" min="0" step="0.05" value="' + esc(s.min_per_dm2_mm) + '"><div class="why">e.g. 300×200 mm, 5 mm, qty 1 → ' + esc(estimate(300, 200, 5, 1)) + " min</div></div></div>" +
        (adm ? '<div class="foot"><button class="btn pri" id="cs-save">Save</button></div>' : "") + "</div>" +
        '<div class="card"><h3>Machines</h3><div id="cs-m"></div>' + (adm ? '<button class="btn" id="cs-madd">＋ Add machine</button>' : "") + "</div></div>" +
        '<div class="grid" style="margin-top:12px">' + ["designer", "material", "thickness"].map(function (k) { return '<div class="card"><h3>' + { designer: "Designers", material: "Materials", thickness: "Thicknesses (mm)" }[k] + '</h3><div id="cs-l-' + k + '"></div>' + (canUpload() ? '<button class="btn sm" data-ladd="' + k + '">＋ Add</button>' : "") + "</div>"; }).join("") + "</div>" +
        '<div class="card" style="margin-top:12px"><h3>Who does what</h3><p class="hint">Give each person a role for CNC Machine Planning in the portal (Administration → Users): <b>designer</b> uploads files with their plates, <b>programmer</b> plans the machines, uploads and adds standard parts, <b>operator</b> downloads the file, starts and finishes cutting, <b>viewer</b> only sees. Admin can do everything.</p>' +
        '<p class="hint">Version ' + esc(CHANGELOG[0].v) + ' · <a href="#" id="cs-ver">what is new</a></p></div>';
      M.table($("cs-m"), { rows: C.machines, columns: [{ key: "name", label: "Machine" }, { key: "bed", label: "Bed / notes" }, { key: "loaded_sheet", label: "Sheet on machine" }, { key: "active", label: "Active", fmt: function (m) { return m.active ? "Yes" : "No"; } }],
        actions: adm ? function (m) { return M.actBtn("ed", "Edit") + M.actBtn("tg", m.active ? "Stop using" : "Use again"); } : null,
        on: { ed: function (m) { machineForm(m); }, tg: function (m) { M.update("cnc_machines", m.id, { active: !m.active }).then(reload).catch(function (e) { M.toast(M.msg(e), true); }); } } });
      ["designer", "material", "thickness"].forEach(function (k) {
        var rows = C.lists.filter(function (x) { return x.kind === k; }).sort(function (a, b) { return a.sort - b.sort; });
        $("cs-l-" + k).innerHTML = '<div class="chips" style="margin-bottom:8px">' + rows.map(function (x) { return '<span style="' + (x.active ? "" : "opacity:.45;text-decoration:line-through") + '">' + esc(x.name) + (canUpload() ? ' <a href="#" data-ltog="' + esc(x.id) + '" title="' + (x.active ? "Hide" : "Show") + '">' + (x.active ? "✕" : "↺") + "</a>" : "") + "</span>"; }).join("") + "</div>";
      });
      el.querySelectorAll("[data-ltog]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var x = C.lists.filter(function (y) { return y.id === a.dataset.ltog; })[0]; M.update("cnc_lists", x.id, { active: !x.active }).then(reload).catch(function (er) { M.toast(M.msg(er), true); }); }; });
      el.querySelectorAll("[data-ladd]").forEach(function (b) { b.onclick = function () {
        var k = b.dataset.ladd, n = (window.prompt({ designer: "New designer name:", material: "New material:", thickness: "New thickness (mm):", problem: "New problem:" }[k]) || "").trim(); if (!n) return;
        var ex = C.lists.filter(function (x) { return x.kind === k && x.name.toLowerCase() === n.toLowerCase(); })[0];
        (ex ? M.update("cnc_lists", ex.id, { active: true }) : M.insert("cnc_lists", { kind: k, name: n, active: true, sort: 500, created_by: A.me.email })).then(reload).catch(function (e) { M.toast(M.msg(e), true); });
      }; });
      if ($("cs-save")) $("cs-save").onclick = function () {
        M.update("cnc_settings", 1, { shift_hours: +$("cs-sh").value, sheet_change_min: +$("cs-ch").value, lookahead_days: +$("cs-la").value, base_min: +$("cs-b").value, min_per_dm2_mm: +$("cs-k").value, updated_at: new Date().toISOString() })
          .then(function () { M.toast("Saved."); return reload(); }).catch(function (e) { M.toast(M.msg(e), true); });
      };
      if ($("cs-madd")) $("cs-madd").onclick = function () { machineForm(null); };
      $("cs-ver").onclick = function (e) { e.preventDefault(); versionModal(); };
    });
  }
  function machineForm(m) {
    m = m || {};
    M.modalForm("<h2>" + (m.id ? "Edit machine" : "＋ Machine") + '</h2><div class="fgrid"><div><label for="mf-n">Name <span class="req">*</span></label><input id="mf-n" value="' + esc(m.name || "") + '"></div>' +
      '<div><label for="mf-b">Bed size / notes</label><input id="mf-b" value="' + esc(m.bed || "") + '"></div><div><label for="mf-s">Order</label><input id="mf-s" type="number" value="' + esc(m.sort || (C.machines.length + 1) * 10) + '"></div></div>' +
      (m.id ? '<p class="hint">Renaming does not change plates already planned on the old name; re-run Auto plan after renaming.</p>' : ""), "Save", function () {
        var o = { name: $("mf-n").value.trim(), bed: $("mf-b").value.trim(), sort: +$("mf-s").value || 100 };
        if (!o.name) throw new Error("Enter the machine name.");
        return (m.id ? M.update("cnc_machines", m.id, o) : M.insert("cnc_machines", o)).then(done("Saved."));
      });
  }
  function versionModal() {
    M.openModal("<h2>CNC Machine Planning – what is new</h2>" + CHANGELOG.map(function (c) { return "<h3>" + esc(c.v) + ' <span class="hint">' + esc(M.fmtDate(c.date)) + "</span></h3><ul>" + c.items.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul>"; }).join("") +
      '<div class="foot"><button class="btn" id="vm-x">Close</button></div>', { wide: true, noFocus: true });
    $("vm-x").onclick = M.closeModal;
  }

  /* ======================= start ======================= */
  window.__cnc = { autoPlan: autoPlan, queues: queues, C: C };
  A.start({ module: "cnc", title: "CNC Machine Planning", wide: true, tabs: [
    { key: "dash", label: "Dashboard", render: dashTab },
    { key: "upload", label: "⬆ Upload File", render: uploadTab },
    { key: "plan", label: "Machine Plan", render: planTab },
    { key: "cut", label: "Cut Now (operator)", render: cutTab },
    { key: "files", label: "Files & Plates", render: filesTab },
    { key: "std", label: "Standard Parts", render: stdTab },
    { key: "reports", label: "Reports", render: reportsTab },
    { key: "settings", label: "Settings", render: settingsTab }
  ] });
})();
