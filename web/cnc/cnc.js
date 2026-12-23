/* CNC Machine Planning: plates per project -> designer releases file -> programmer -> machine plan -> operator cuts.
   Every step is saved on the server with who / when / file / revision (cnc_events) for traceability. */
(function () {
  "use strict";
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var C = { jobs: [], machines: [], lists: [], std: [], settings: {}, projects: [], events: [] };
  var CHANGELOG = [
    { v: "R1.0", date: "2026-12-23", items: [
      "New system: CNC Machine Planning – 2 machines, designers, programmer and operator in one flow",
      "Plates per project code: plate name, material, thickness, approx. size, qty and approx. cutting time (auto-estimated if left empty)",
      "Flow: With designer → Released (design file + revision) → Programmed (program file) → Planned on a machine → Cutting → Cut",
      "Auto plan: priority first (Urgent / High / need-by date), plates of the same sheet (material + thickness) kept together to save sheet changes, the two machines balanced by hours",
      "Same-sheet plates of projects due in the next days (look-ahead) and standard parts are cut along with the loaded sheet / in free machine time",
      "Operator screen (Cut Now): shows the exact file name + revision to load, sheet-change warning, Start → Done with time taken; cutting is refused if the file or revision does not match",
      "Report a problem: wrong file / drawing / program / material / machine – the plate goes back to the right person and the mistake is recorded with the person's name",
      "Design and program files can be uploaded here so the operator downloads exactly the right revision (optional; the file name is always recorded)",
      "Reports: output and machine use per machine / operator, mistakes by cause and person, estimated vs actual time, full traceability log (Excel)"] }
  ];
  var ST = ["Design", "Released", "Programmed", "Cutting", "Done", "Hold"];
  var ST_LABEL = { Design: "With designer", Released: "Waiting for program", Programmed: "Ready to cut", Cutting: "Cutting now", Done: "Cut", Hold: "On hold" };
  var ST_KIND = { Design: "", Released: "warn", Programmed: "info", Cutting: "ok", Done: "ok", Hold: "bad" };
  var PRIO = ["Normal", "High", "Urgent"], RANK = { Urgent: 0, High: 1, Normal: 2 };
  var BLAME = [["Design", "Design / drawing (designer)"], ["Program", "Program (programmer)"], ["Cutting", "Cutting (operator)"], ["Material", "Material / sheet"], ["Machine", "Machine / tool"], ["Other", "Other"]];
  var BUCKET = "cnc-files";

  /* ---------- roles ---------- */
  function role() { return (A.me && A.me.role) || "viewer"; }
  function is() { var r = role(); if (r === "admin") return true; for (var i = 0; i < arguments.length; i++) if (arguments[i] === r) return true; return false; }
  var canDesign = function () { return is("designer"); }, canProg = function () { return is("programmer"); }, canCut = function () { return is("operator", "programmer"); };
  var canAdd = function () { return is("designer", "programmer"); }, canWork = function () { return role() !== "viewer"; };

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
  function list(kind) { return C.lists.filter(function (x) { return x.kind === kind && x.active; }).sort(function (a, b) { return a.sort - b.sort || a.name.localeCompare(b.name, undefined, { numeric: true }); }).map(function (x) { return x.name; }); }
  function activeMachines() { return C.machines.filter(function (m) { return m.active; }).sort(function (a, b) { return a.sort - b.sort || a.name.localeCompare(b.name); }); }
  function S() { return C.settings || {}; }
  function shiftMin() { return num(S().shift_hours || 8) * 60; }
  function estimate(x, y, t, q) { x = num(x); y = num(y); t = num(t); if (!(x > 0 && y > 0 && t > 0)) return null; return Math.round((num(q) || 1) * (num(S().base_min) + x * y / 10000 * t * num(S().min_per_dm2_mm))); }
  function waitingOn(j) {
    if (j.status === "Design") return j.designer || "Designer";
    if (j.status === "Released") return "Programmer";
    if (j.status === "Programmed") return j.machine ? "Operator (" + j.machine + ")" : "Planning";
    if (j.status === "Cutting") return j.started_by || "Operator";
    if (j.status === "Hold") return "On hold: " + (j.hold_reason || "");
    return "";
  }
  function open(j) { return j.status !== "Done"; }
  function rpc(n, a) { return M.rpc(n, a); }
  function act(j, action, data) { return rpc("cnc_act", { p_id: j.id, p_action: action, p: data || {} }); }
  function sorted(rows) {
    return rows.slice().sort(function (a, b) { return RANK[a.priority] - RANK[b.priority] || String(a.need_by || "9999").localeCompare(String(b.need_by || "9999")) || (a.is_standard ? 1 : 0) - (b.is_standard ? 1 : 0) || String(a.job_no).localeCompare(String(b.job_no), undefined, { numeric: true }); });
  }

  /* ---------- data ---------- */
  function loadAll() {
    return Promise.all([
      M.all("cnc_jobs", { order: "created_at" }), M.all("cnc_machines", { order: "sort" }), M.all("cnc_lists", { order: "sort" }),
      M.all("cnc_std", { order: "name" }), M.sb.from("cnc_settings").select("*").eq("id", 1).maybeSingle().then(function (r) { return r.data || {}; }),
      rpc("cnc_projects").catch(function () { return []; })
    ]).then(function (r) { C.jobs = r[0]; C.machines = r[1]; C.lists = r[2]; C.std = r[3]; C.settings = r[4]; C.projects = r[5] || []; return C; });
  }
  function reload() { return loadAll().then(function () { A.show(A.cur, true); }); }
  function done(msgText) { return function () { M.closeModal(); if (msgText) M.toast(msgText); return reload(); }; }

  /* ---------- files (optional upload; name + revision is always recorded) ---------- */
  function uploadFile(job, rev, kind, file) {
    if (!file) return Promise.resolve(null);
    var path = job.job_no + "/R" + rev + "/" + kind + "-" + Date.now() + "-" + file.name.replace(/[^\w.\-]+/g, "_");
    return M.sb.storage.from(BUCKET).upload(path, file, { upsert: false }).then(function (r) { if (r.error) throw r.error; return path; });
  }
  function download(path) {
    M.sb.storage.from(BUCKET).createSignedUrls([path], 900).then(function (r) {
      var u = r.data && r.data[0] && r.data[0].signedUrl; if (!u) throw new Error("File not found.");
      var a = document.createElement("a"); a.href = u; a.target = "_blank"; a.rel = "noopener"; a.download = path.split("/").pop(); document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  function fileBtn(path) { return path ? ' <button class="btn sm" data-dl="' + esc(path) + '">⬇ Download</button>' : ""; }
  document.addEventListener("click", function (e) {
    var d = e.target.closest("[data-dl]"); if (d) { e.preventDefault(); download(d.getAttribute("data-dl")); return; }
    var j = e.target.closest("[data-job]"); if (j && !e.target.closest("button")) { var job = byId(j.getAttribute("data-job")); if (job) jobView(job); }
  });

  /* ---------- one plate: details, files, history, actions ---------- */
  function jobView(j) {
    var info = [["Project", j.is_standard ? "Standard part (stock)" : j.project_code + (j.project_title ? " – " + j.project_title : "")], ["Plate / part", j.part_name],
      ["Sheet", sheet(j)], ["Approx. size (mm)", size(j)], ["Qty", j.qty], ["Approx. time", hm(j.est_min) + (j.actual_min ? " · actual " + hm(j.actual_min) : "")],
      ["Priority", j.priority], ["Need by", j.need_by ? M.fmtDate(j.need_by) + (isLate(j) ? " ⚠ late" : "") : "-"], ["Designer", j.designer || "-"], ["Programmer", j.programmer || "-"],
      ["Machine", (j.machine || "not planned") + (j.plan_date ? " · " + M.fmtDate(j.plan_date) : "")], ["Waiting on", waitingOn(j) || "-"],
      ["Scrap / re-cuts", j.qty_scrap || j.recuts ? (j.qty_scrap || 0) + " scrap · " + (j.recuts || 0) + " re-cut" : "-"], ["Notes", j.notes || ""]];
    var stale = j.status === "Programmed" && j.program_rev !== j.rev;
    var b = [];
    if (canDesign() && j.status === "Design") b.push(["release", "✔ Release file", "pri"]);
    if (canProg() && j.status === "Released") b.push(["program", "⚙ Program made", "pri"]);
    if (canWork() && ["Design", "Hold"].indexOf(j.status) < 0) b.push(["problem", "⚠ Report problem", "bad"]);
    if (canDesign() && ["Released", "Programmed", "Hold", "Done"].indexOf(j.status) >= 0) b.push(["revise", "✎ Revise drawing", ""]);
    if (is("designer", "programmer") && j.status === "Design") b.push(["edit", "✎ Edit plate", ""]);
    if (is("designer", "programmer") && j.status !== "Done") b.push(["set", "Priority / need by", ""]);
    if (is("designer", "programmer") && ["Cutting", "Done", "Hold"].indexOf(j.status) < 0) b.push(["hold", "⏸ Hold", ""]);
    if (is("designer", "programmer") && j.status === "Hold") b.push(["unhold", "▶ Remove hold", ""]);
    if ((role() === "admin" && j.status !== "Cutting") || (canDesign() && j.status === "Design" && !j.rev)) b.push(["delete", "Delete", "bad"]);
    M.openModal("<h2>" + esc(j.job_no) + " · " + esc(j.part_name) + '</h2><div class="sub">' + stPill(j.status) + " " + prPill(j.priority) + (isLate(j) ? ' <span class="late">late</span>' : "") +
      (j.status === "Hold" ? " · " + esc(j.hold_reason || "") : "") + "</div>" +
      (stale ? '<div class="badbox">The program is for design R' + esc(j.program_rev) + " but the design is R" + esc(j.rev) + ". It cannot be cut until it is programmed again.</div>" : "") +
      '<div class="files"><div><div class="hint">Design file (designer)</div>' + (j.design_file ? '<div class="fn">' + esc(j.design_file) + "</div>R" + esc(j.rev) + fileBtn(j.design_path) : '<div class="hint">Not released yet</div>') + "</div>" +
      '<div><div class="hint">Program file to cut (programmer)</div>' + (j.program_file ? '<div class="fn">' + esc(j.program_file) + "</div>for design R" + esc(j.program_rev == null ? "-" : j.program_rev) + fileBtn(j.program_path) : '<div class="hint">Not programmed yet</div>') + "</div></div>" +
      '<dl class="view">' + info.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] == null ? "" : x[1]) + "</dd>"; }).join("") + "</dl>" +
      '<div class="foot" style="justify-content:flex-start;flex-wrap:wrap">' + b.map(function (x) { return '<button class="btn ' + x[2] + '" data-a="' + x[0] + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>" +
      '<h3 style="margin:14px 0 4px">History (who did what)</h3><div id="jv-hist" class="hist"><div class="hint">Loading…</div></div>' +
      '<div class="foot"><button class="btn" id="jv-close">Close</button></div>', { wide: true, noFocus: true });
    $("jv-close").onclick = M.closeModal;
    document.querySelectorAll("#mh-modalbox [data-a]").forEach(function (x) { x.onclick = function () { doAction(j, x.getAttribute("data-a")); }; });
    M.all("cnc_events", { eq: { job_id: j.id }, order: "at" }).then(function (ev) {
      if (!$("jv-hist")) return;
      $("jv-hist").innerHTML = ev.length ? ev.map(evHtml).join("") : '<div class="hint">No history.</div>';
    }).catch(function (e) { if ($("jv-hist")) $("jv-hist").innerHTML = '<div class="err">' + esc(M.msg(e)) + "</div>"; });
  }
  function evHtml(e) {
    return '<div class="ev' + (e.action === "Problem" ? " prob" : "") + '"><div class="h">' + esc(M.fmtDateTime(e.at)) + " · " + esc(e.by_name || e.by_email || "") + (e.machine ? " · " + esc(e.machine) : "") + " · R" + esc(e.rev) + "</div>" +
      '<div><span class="a">' + esc(e.action) + "</span>" + (e.file ? ' · <code>' + esc(e.file) + "</code>" : "") +
      (e.problem ? " · " + esc(e.problem) + " · <b>" + esc(e.blame) + " mistake" + (e.person ? " (" + esc(e.person) + ")" : "") + "</b>" : "") + (e.note ? ' · <span class="hint">' + esc(e.note) + "</span>" : "") + "</div></div>";
  }
  function doAction(j, a) {
    if (a === "release") return fileModal([j], "release");
    if (a === "program") return fileModal([j], "program");
    if (a === "problem") return problemModal(j);
    if (a === "edit") return plateEditModal(j);
    if (a === "set") return setModal(j);
    if (a === "revise" || a === "hold") {
      return M.modalForm("<h2>" + (a === "revise" ? "Revise drawing · " : "Hold · ") + esc(j.job_no) + '</h2><p class="hint">' +
        (a === "revise" ? "The plate goes back to the designer. The old program can no longer be cut; after the new release it gets the next revision (R" + (j.rev + 1) + ")." : "The plate is kept out of the machine plan until the hold is removed.") +
        '</p><label for="nt">' + (a === "revise" ? "What changes in the drawing?" : "Why on hold?") + ' <span class="req">*</span></label><textarea id="nt" rows="3" style="width:100%"></textarea>',
        a === "revise" ? "Send back to designer" : "Put on hold", function () { return act(j, a, { note: $("nt").value }).then(done(j.job_no + (a === "revise" ? " is back with the designer." : " is on hold."))); });
    }
    if (a === "unhold") return act(j, "unhold", {}).then(done(j.job_no + " is active again.")).catch(function (e) { M.toast(M.msg(e), true); });
    if (a === "delete") {
      if (!window.confirm("Delete " + j.job_no + " (" + j.part_name + ")? Its history is deleted too.")) return;
      return act(j, "delete", {}).then(done(j.job_no + " deleted.")).catch(function (e) { M.toast(M.msg(e), true); });
    }
  }

  /* release (designer) / program (programmer) for one or many plates */
  function fileModal(jobs, kind) {
    var rel = kind === "release";
    var name = function (j) { return rel ? j.job_no + "_R" + (j.rev + 1) + ".dxf" : (j.design_file ? j.design_file.replace(/\.[^.]+$/, "") : j.job_no + "_R" + j.rev) + ".nc"; };
    M.modalForm("<h2>" + (rel ? "Release design file" : "Program made") + (jobs.length > 1 ? " · " + jobs.length + " plates" : " · " + esc(jobs[0].job_no)) + "</h2>" +
      '<p class="hint">' + (rel ? "Release only when the drawing is final. Keep the plate number and revision in the file name (as suggested) so the programmer and operator pick the right file from the common drive. Uploading the file here is optional."
        : "Enter the program file the operator must load. The cutting time from the CAM software replaces the approx. time. The operator can only start this plate with this exact file.") + "</p>" +
      '<table class="rows-t"><thead><tr><th>Plate</th><th>' + (rel ? "Design file name" : "Program file name") + " *</th>" + (rel ? "" : "<th>Cut time (min)</th>") + "<th>Upload (optional)</th></tr></thead><tbody>" +
      jobs.map(function (j, i) {
        return "<tr><td><b>" + esc(j.job_no) + '</b><div class="why">' + esc(j.part_name) + " · " + esc(sheet(j)) + (rel ? "" : " · design R" + esc(j.rev)) + "</div></td>" +
          '<td><input id="fn' + i + '" value="' + esc(name(j)) + '"><div class="why" id="fw' + i + '"></div></td>' + (rel ? "" : '<td><input id="fm' + i + '" type="number" min="0" style="max-width:90px" value="' + esc(j.est_min == null ? "" : j.est_min) + '"></td>') +
          '<td><input type="file" id="ff' + i + '"></td></tr>';
      }).join("") + "</tbody></table>" + '<label for="fnote" style="margin-top:8px;display:block">Note (optional)</label><input id="fnote" style="width:100%">',
      rel ? "Release" : "Save – ready to cut", function () {
        var chain = Promise.resolve(), okN = 0;
        jobs.forEach(function (j, i) {
          chain = chain.then(function () {
            var f = $("ff" + i).files[0], fname = $("fn" + i).value.trim();
            if (!fname) throw new Error("Enter the file name for " + j.job_no + ".");
            return uploadFile(j, rel ? j.rev + 1 : j.rev, rel ? "design" : "program", f).then(function (path) {
              var p = { file: fname, path: path || "", note: $("fnote").value };
              if (!rel) p.est_min = $("fm" + i).value;
              return act(j, kind, p);
            }).then(function () { okN++; });
          });
        });
        return chain.then(done(okN + " plate(s) " + (rel ? "released to the programmer." : "ready to cut.")), function (e) { if (okN) reload(); throw e; });
      }, { wide: true });
    jobs.forEach(function (j, i) {
      $("ff" + i).onchange = function () {
        var f = this.files[0]; if (!f) return; $("fn" + i).value = f.name;
        $("fw" + i).innerHTML = f.name.toUpperCase().indexOf(j.job_no.toUpperCase()) < 0 ? '<span class="late">⚠ The file name does not have ' + esc(j.job_no) + " – rename it so it can be found.</span>" : "";
      };
    });
  }

  function problemModal(j) {
    var guess = function (p) { p = String(p || "").toLowerCase(); return /file cut|cut wrong|operator/.test(p) ? "Cutting" : /drawing|dimension|design/.test(p) ? "Design" : /program|tool path|offset/.test(p) ? "Program" : /material|thickness|sheet/.test(p) ? "Material" : /tool|machine/.test(p) ? "Machine" : ""; };
    var who = { Design: j.designer, Program: j.programmer, Cutting: j.started_by || j.done_by };
    M.modalForm("<h2>Report a problem · " + esc(j.job_no) + '</h2><p class="hint">The plate goes back to the right step and the mistake is saved in the history and the Reports (with the person\'s name).</p>' +
      '<label for="pp">Problem <span class="req">*</span></label><select id="pp" style="width:100%"><option value="">Select…</option>' + list("problem").map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select>" +
      '<label style="display:block;margin-top:8px">Whose mistake / what went wrong? <span class="req">*</span></label><div class="blame">' + BLAME.map(function (x) {
        return '<label><input type="radio" name="bl" value="' + x[0] + '"> ' + esc(x[1]) + (who[x[0]] ? ' <span class="why">' + esc(who[x[0]]) + "</span>" : "") + "</label>";
      }).join("") + "</div>" +
      '<div class="why" id="pp-next"></div>' +
      '<div class="fgrid" style="margin-top:6px"><div><label for="ps">Scrap qty</label><input id="ps" type="number" min="0" value="0"></div></div>' +
      '<label for="pn">Details</label><textarea id="pn" rows="2" style="width:100%" placeholder="e.g. hole 2 mm off, cut old revision"></textarea>', "Save problem", function () {
        var bl = document.querySelector('input[name="bl"]:checked');
        if (!$("pp").value) throw new Error("Choose the problem.");
        if (!bl) throw new Error("Choose whose mistake it was.");
        return act(j, "problem", { problem: $("pp").value, blame: bl.value, qty_scrap: $("ps").value, note: $("pn").value }).then(done("Problem saved. " + j.job_no + " is sent back."));
      });
    var next = function () {
      var bl = document.querySelector('input[name="bl"]:checked'); if (!bl) { $("pp-next").textContent = ""; return; }
      $("pp-next").textContent = "→ " + (bl.value === "Design" ? "back to the designer (" + (j.designer || "") + ") for a new revision" : bl.value === "Program" ? "back to the programmer for a new program" : "stays ready to cut – it will be cut again");
    };
    $("pp").onchange = function () { var g = guess(this.value); if (g) { var r = document.querySelector('input[name="bl"][value="' + g + '"]'); if (r) r.checked = true; next(); } };
    document.querySelectorAll('input[name="bl"]').forEach(function (r) { r.onchange = next; });
  }

  function setModal(j) {
    M.modalForm("<h2>Priority / need by · " + esc(j.job_no) + "</h2>" +
      '<div class="fgrid"><div><label for="sp">Priority</label><select id="sp">' + PRIO.map(function (p) { return "<option" + (p === j.priority ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select></div>" +
      '<div><label for="sn">Need by</label><input id="sn" type="date" value="' + esc(j.need_by || "") + '"></div></div><label for="so">Notes</label><textarea id="so" rows="2" style="width:100%">' + esc(j.notes || "") + "</textarea>",
      "Save", function () { return act(j, "set", { priority: $("sp").value, need_by: $("sn").value, notes: $("so").value }).then(done("Saved.")); });
  }

  /* ---------- add plates (several rows at once) ---------- */
  function selOpts(vals, cur, first) { return (first ? '<option value="">' + esc(first) + "</option>" : "") + vals.map(function (v) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + esc(v) + "</option>"; }).join(""); }
  function matOpts(cur) { var v = list("material"); if (cur && v.indexOf(cur) < 0) v.unshift(cur); return selOpts(v, cur, "Select…") + (canAdd() ? '<option value="__add__">＋ Add material…</option>' : ""); }
  function thOpts(cur) { var v = list("thickness"); if (cur && v.indexOf(th(cur)) < 0) v.unshift(th(cur)); return selOpts(v, cur == null ? "" : th(cur), "mm…") + (canAdd() ? '<option value="__add__">＋ Add…</option>' : ""); }
  function addListValue(kind, sel) {
    var n = (window.prompt(kind === "material" ? "New material:" : "New thickness (mm):") || "").trim();
    if (kind === "thickness") n = n.replace(",", ".").replace(/\s*mm$/i, "");
    if (!n || (kind === "thickness" && !(+n > 0))) { sel.value = ""; return; }
    var ex = C.lists.filter(function (x) { return x.kind === kind && x.name.toLowerCase() === n.toLowerCase(); })[0];
    (ex ? M.update("cnc_lists", ex.id, { active: true }) : M.insert("cnc_lists", { kind: kind, name: n, sort: 500, created_by: A.me.email }))
      .then(function () { return M.all("cnc_lists", { order: "sort" }); }).then(function (r) {
        C.lists = r;
        document.querySelectorAll(kind === "material" ? "select.r-mat" : "select.r-th").forEach(function (s) { var v = s === sel ? n : s.value; s.innerHTML = kind === "material" ? matOpts(v) : thOpts(v); s.value = v; });
        M.toast(n + " added.");
      }).catch(function (e) { sel.value = ""; M.toast(M.msg(e), true); });
  }
  function rowHtml(r) {
    r = r || {};
    return '<tr><td><input class="r-name" value="' + esc(r.part_name || "") + '" placeholder="e.g. Top plate"></td><td><select class="r-mat">' + matOpts(r.material) + '</select></td><td><select class="r-th">' + thOpts(r.thickness) + "</select></td>" +
      '<td><input class="r-x" type="number" min="0" value="' + esc(r.size_x || "") + '" placeholder="X"></td><td><input class="r-y" type="number" min="0" value="' + esc(r.size_y || "") + '" placeholder="Y"></td>' +
      '<td><input class="r-q" type="number" min="1" value="' + esc(r.qty || 1) + '"></td><td><input class="r-m" type="number" min="0" value="' + esc(r.est_min || "") + '" placeholder="auto"></td><td class="x"><button type="button" class="btn sm r-del" title="Remove row">✕</button></td></tr>';
  }
  function wireRows(tb) {
    tb.onchange = function (e) {
      var s = e.target;
      if (s.matches("select.r-mat, select.r-th") && s.value === "__add__") addListValue(s.classList.contains("r-mat") ? "material" : "thickness", s);
      autoEst(tb);
    };
    tb.oninput = function () { autoEst(tb); };
    tb.onclick = function (e) { var d = e.target.closest(".r-del"); if (d && tb.rows.length > 1) { d.closest("tr").remove(); autoEst(tb); } };
  }
  function autoEst(tb) {
    var tot = 0;
    Array.prototype.forEach.call(tb.rows, function (tr) {
      var q = function (c) { return tr.querySelector(c).value; }, e = estimate(q(".r-x"), q(".r-y"), q(".r-th"), q(".r-q"));
      tr.querySelector(".r-m").placeholder = e == null ? "auto" : "≈ " + e; tot += num(q(".r-m")) || num(e);
    });
    if ($("ap-tot")) $("ap-tot").textContent = tb.rows.length + " plate(s) · approx. " + hm(tot);
  }
  function addPlatesModal(preCode) {
    var projs = C.projects.map(function (p) { return { value: p.project_code, label: p.project_code + " – " + (p.title || "") + (p.target_date ? " · due " + M.fmtDate(p.target_date) : "") }; });
    var people = M.uniq(C.jobs.map(function (j) { return j.designer; }).concat([A.me.name]).filter(Boolean)).sort();
    M.modalForm('<h2>＋ Add plates to cut</h2><p class="hint">One row per plate. Only name, material and thickness are needed; size and qty give an approx. time automatically (you can type your own).</p>' +
      '<div class="fgrid"><div><label for="ap-p">Project code <span class="req">*</span></label><select id="ap-p"><option value="">Select…</option>' +
      projs.map(function (p) { return '<option value="' + esc(p.value) + '"' + (p.value === preCode ? " selected" : "") + ">" + esc(p.label) + "</option>"; }).join("") +
      '<option value="STOCK"' + (preCode === "STOCK" ? " selected" : "") + ">STOCK – standard / common parts</option></select></div>" +
      '<div><label for="ap-d">Designer</label><select id="ap-d">' + selOpts(people, A.me.name) + "</select></div>" +
      '<div><label for="ap-n">Need by</label><input id="ap-n" type="date"><div class="why" id="ap-nh"></div></div>' +
      '<div><label for="ap-pr">Priority</label><select id="ap-pr">' + selOpts(PRIO, "Normal") + "</select></div></div>" +
      '<table class="rows-t" style="margin-top:8px"><thead><tr><th>Plate / part name *</th><th>Material *</th><th>Thickness *</th><th>Size X (mm)</th><th>Size Y (mm)</th><th>Qty</th><th>Time (min)</th><th></th></tr></thead><tbody id="ap-rows">' +
      rowHtml() + rowHtml() + rowHtml() + '</tbody></table><div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px"><button type="button" class="btn sm" id="ap-more">＋ Row</button><span class="hint" id="ap-tot"></span></div>',
      "Save plates", function () {
        var code = $("ap-p").value; if (!code) throw new Error("Choose the project code.");
        var rows = [];
        Array.prototype.forEach.call($("ap-rows").rows, function (tr) {
          var q = function (c) { return tr.querySelector(c).value.trim(); };
          if (!q(".r-name") && !q(".r-x") && !q(".r-m")) return;
          if (!q(".r-name")) throw new Error("Enter the plate name in every filled row.");
          if (!q(".r-mat") || q(".r-mat") === "__add__") throw new Error("Choose the material for " + q(".r-name") + ".");
          if (!q(".r-th") || q(".r-th") === "__add__") throw new Error("Choose the thickness for " + q(".r-name") + ".");
          rows.push({ project_code: code, part_name: q(".r-name"), material: q(".r-mat"), thickness: q(".r-th"), size_x: q(".r-x"), size_y: q(".r-y"), qty: q(".r-q") || 1, est_min: q(".r-m"),
            designer: $("ap-d").value, need_by: $("ap-n").value, priority: $("ap-pr").value });
        });
        if (!rows.length) throw new Error("Fill at least one plate.");
        return rpc("cnc_add", { p_rows: rows }).then(function (nos) { M.closeModal(); M.toast((nos || []).length + " plate(s) added: " + (nos || []).join(", ")); return reload(); });
      }, { wide: true });
    var tb = $("ap-rows"); wireRows(tb); autoEst(tb);
    $("ap-more").onclick = function () { tb.insertAdjacentHTML("beforeend", rowHtml()); };
    var pick = function () {
      var p = C.projects.filter(function (x) { return x.project_code === $("ap-p").value; })[0];
      $("ap-nh").textContent = p && p.target_date ? "Project delivery " + M.fmtDate(p.target_date) + " – empty = that date" : "";
      if (p && (p.priority === "High" || p.priority === "Urgent")) $("ap-pr").value = p.priority;
    };
    $("ap-p").onchange = pick; pick();
  }
  function plateEditModal(j) {
    M.modalForm("<h2>Edit plate · " + esc(j.job_no) + '</h2><table class="rows-t"><thead><tr><th>Plate / part name *</th><th>Material *</th><th>Thickness *</th><th>Size X</th><th>Size Y</th><th>Qty</th><th>Time (min)</th><th></th></tr></thead><tbody id="ap-rows">' +
      rowHtml(j) + "</tbody></table>", "Save", function () {
        var tr = $("ap-rows").rows[0], q = function (c) { return tr.querySelector(c).value.trim(); };
        return act(j, "edit", { part_name: q(".r-name"), material: q(".r-mat"), thickness: q(".r-th"), size_x: q(".r-x"), size_y: q(".r-y"), qty: q(".r-q"), est_min: q(".r-m") }).then(done("Saved."));
      }, { wide: true });
    var tb = $("ap-rows"); wireRows(tb); autoEst(tb); tb.querySelector(".r-del").remove();
  }

  /* ======================= planning ======================= */
  // queue of each machine in order, with start minute (from now), day and sheet changes
  function queues() {
    var out = {}, sm = shiftMin(), chg = num(S().sheet_change_min);
    activeMachines().forEach(function (m) {
      var cut = C.jobs.filter(function (j) { return j.status === "Cutting" && j.machine === m.name; })[0];
      var load = 0, sh = m.loaded_sheet || "";
      if (cut) { load = Math.max(0, mins(cut) - (Date.now() - Date.parse(cut.started_at)) / 60000); sh = sheet(cut); }
      var q = C.jobs.filter(function (j) { return j.status === "Programmed" && j.machine === m.name; })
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
    var left = sorted(C.jobs.filter(function (j) { return j.status === "Programmed"; }));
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
  // what can fill free machine time: same-sheet plates of later projects are already pulled by the plan;
  // here: standard parts (same sheet first) and what is blocked with the programmer / designers
  function fillers(q) {
    var last = q.items.length ? sheet(q.items[q.items.length - 1].job) : q.cutting ? sheet(q.cutting) : q.m.loaded_sheet || "";
    var std = C.std.filter(function (s) { return s.active !== false; }).sort(function (a, b) { return (sheet(b) === last ? 1 : 0) - (sheet(a) === last ? 1 : 0); });
    return { last: last, std: std.slice(0, 4), released: C.jobs.filter(function (j) { return j.status === "Released"; }), design: C.jobs.filter(function (j) { return j.status === "Design"; }) };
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
        waiting: M.uniq(op.map(waitingOn).filter(Boolean)).join(", ") };
    }).filter(function (r) { return showAll || r.open; });
  }
  function projectModal(code) {
    var r = projectRows(true).filter(function (x) { return x.code === code; })[0]; if (!r) return;
    M.openModal("<h2>" + esc(code) + (r.title ? " · " + esc(r.title) : "") + '</h2><div class="sub">' + r.done + " of " + r.total + " plates cut · " + hm(r.left) + " left" + (r.need ? " · need by " + esc(M.fmtDate(r.need)) : "") + "</div>" +
      '<div id="pm-t"></div><div class="foot">' + (canAdd() && code !== "STOCK" ? '<button class="btn" id="pm-add">＋ Add plates</button>' : "") + '<button class="btn" id="pm-x">Close</button></div>', { wide: true, noFocus: true });
    M.table($("pm-t"), { rows: sorted(r.jobs), columns: [
      { key: "job_no", label: "Plate no.", fmt: jobLink }, { key: "part_name", label: "Plate / part" }, { key: "material", label: "Material" }, { key: "thickness", label: "Thk (mm)", num: true, fmt: function (j) { return th(j.thickness); } },
      { key: "size", label: "Approx. size (mm)", fmt: function (j) { return esc(size(j)); } }, { key: "qty", label: "Qty", num: true }, { key: "est_min", label: "Approx. time", num: true, fmt: function (j) { return hm(j.est_min); } },
      { key: "status", label: "Status", fmt: function (j) { return stPill(j.status) + (isLate(j) ? ' <span class="late">late</span>' : ""); } },
      { key: "file", label: "File / rev", fmt: function (j) { return j.program_file ? "<code>" + esc(j.program_file) + "</code>" : j.design_file ? "<code>" + esc(j.design_file) + "</code>" : '<span class="why">' + esc(waitingOn(j)) + "</span>"; } },
      { key: "machine", label: "Machine", fmt: function (j) { return esc(j.machine || "") + (j.plan_date && j.status === "Programmed" ? '<div class="why">' + esc(M.fmtDate(j.plan_date)) + "</div>" : ""); } }] });
    $("pm-x").onclick = M.closeModal;
    if ($("pm-add")) $("pm-add").onclick = function () { addPlatesModal(code); };
  }
  function dashTab(el) {
    return loadAll().then(function () {
      var J = C.jobs, op = J.filter(open), Q = queues();
      var cnt = function (s) { var r = J.filter(function (j) { return j.status === s; }); return { n: r.length, m: r.reduce(function (a, j) { return a + mins(j); }, 0) }; };
      var doneToday = J.filter(function (j) { return j.status === "Done" && String(j.done_at || "").slice(0, 10) === today(); });
      var late = op.filter(isLate);
      var flow = [["Design", "With designers"], ["Released", "Waiting for program"], ["Programmed", "Ready to cut"], ["Cutting", "Cutting now"], ["Done", "Cut today"], ["Late", "Late plates"]];
      el.innerHTML = '<div class="tip-line">Plates move: <b>Designer</b> releases the file → <b>Programmer</b> makes the program → <b>Machine plan</b> → <b>Operator</b> cuts. Click any box, project or chart to see the plates.</div>' +
        '<div class="cn-flow">' + flow.map(function (f) {
          var c = f[0] === "Done" ? { n: doneToday.length, m: doneToday.reduce(function (a, j) { return a + num(j.actual_min || j.est_min); }, 0) } : f[0] === "Late" ? { n: late.length, m: late.reduce(function (a, j) { return a + mins(j); }, 0) } : cnt(f[0]);
          return '<button class="st-' + f[0] + '" data-go="' + f[0] + '"><div class="n">' + c.n + '</div><div class="l">' + esc(f[1]) + '</div><div class="s">' + hm(c.m) + "</div></button>";
        }).join("") + "</div>" +
        '<div class="cn-machines" id="d-mc"></div>' +
        '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">Projects to cut</h3>' +
        '<span><label class="hint"><input type="checkbox" id="d-all"> show finished too</label> ' + (canAdd() ? '<button class="btn pri" id="d-add">＋ Add plates</button>' : "") + "</span></div>" +
        '<p class="hint" style="margin:4px 0 8px">Click a project to see its plates: material, thickness, size, time and status.</p><div id="d-proj"></div></div>' +
        '<div class="grid" style="margin-top:12px"><div class="card"><h3>Work waiting by sheet (material + thickness)</h3><p class="hint">Hours of plates not yet cut – plan sheets and keep the same sheet on one machine.</p><div id="d-sheet"></div></div>' +
        '<div class="card"><h3>Who are we waiting on?</h3><p class="hint">Plates not cut yet, by the person / step they are waiting for.</p><div id="d-wait"></div></div></div>' +
        '<div class="grid" style="margin-top:12px"><div class="card"><h3>Problems – last 30 days (by cause)</h3><div id="d-prob"></div></div><div class="card"><h3>Hours cut per day – last 14 days</h3><div id="d-out"></div></div></div>';
      el.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { platesFilter = b.dataset.go === "Late" ? { late: "1" } : b.dataset.go === "Done" ? { status: "Done", day: today() } : { status: b.dataset.go }; A.go("plates"); }; });
      if ($("d-add")) $("d-add").onclick = function () { addPlatesModal(); };
      // machines
      $("d-mc").innerHTML = Object.keys(Q).map(function (k) {
        var q = Q[k], c = q.cutting, pct = Math.round(q.todayLoad / shiftMin() * 100), f = fillers(q);
        var el2 = c ? Math.round((Date.now() - Date.parse(c.started_at)) / 60000) : 0;
        return '<div class="cn-mc"><h3><span>' + esc(k) + "</span>" + (q.m.loaded_sheet || c ? '<span class="sheet" title="Sheet on the machine">' + esc(c ? sheet(c) : q.m.loaded_sheet) + "</span>" : "") + "</h3>" +
          (c ? '<div class="now"><b>Cutting:</b> ' + jobLink(c) + " " + esc(c.part_name) + '<div class="why">' + esc(c.started_by || "") + " · since " + esc(M.fmtDateTime(c.started_at)) + " · " + el2 + " of ~" + hm(c.est_min) + "</div></div>" : '<div class="why">Not cutting now</div>') +
          '<div class="why" style="margin-top:6px">Queue: <b>' + q.items.length + "</b> plate(s) · " + hm(q.load) + (q.changes ? " · " + q.changes + " sheet change(s)" : "") + (q.items.length ? " · busy till ~" + esc(M.fmtDate(q.items[q.items.length - 1].day)) : "") + "</div>" +
          '<div class="loadbar" title="Today: planned ' + hm(q.todayLoad) + " of " + hm(shiftMin()) + '"><span class="' + (pct >= 100 ? "over" : "") + '" style="width:' + Math.min(100, pct) + '%"></span></div><div class="why">Today ' + pct + "% of the shift planned</div>" +
          (q.free > 30 ? '<div class="idle"><b>Free ' + hm(q.free) + " today.</b> " + (f.released.length ? f.released.length + " plate(s) wait for the programmer (" + hm(f.released.reduce(function (a, j) { return a + mins(j); }, 0)) + "). " : "") +
            (f.std.length ? "Cut standard parts" + (f.last ? " (" + esc(f.last) + " first)" : "") + ': <span class="chips">' + f.std.map(function (s) { return '<span><a href="#" data-std="' + esc(s.id) + '">' + esc(s.name) + " · " + esc(sheet(s)) + "</a></span>"; }).join("") + "</span>" : (is("programmer") ? 'Add common parts in <a href="#std">Standard Parts</a> to fill free time.' : "")) + "</div>" : "") +
          '<div style="margin-top:6px"><a href="#plan">Open plan →</a></div></div>';
      }).join("") || '<div class="card">No machines. Add them in Settings.</div>';
      $("d-mc").querySelectorAll("[data-std]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var s = C.std.filter(function (x) { return x.id === a.dataset.std; })[0]; if (!s) return; if (!is("programmer")) return M.toast("Ask the programmer to add it to the queue."); addStd(s); }; });
      var drawProj = function () {
        var rows = projectRows($("d-all").checked).sort(function (a, b) { return (a.open ? 0 : 1) - (b.open ? 0 : 1) || RANK[a.prio] - RANK[b.prio] || String(a.need || "9999").localeCompare(String(b.need || "9999")); });
        M.table($("d-proj"), { rows: rows, empty: "No plates yet. " + (canAdd() ? "Use ＋ Add plates." : ""), columns: [
          { key: "code", label: "Project", fmt: function (r) { return '<b class="jobno" data-proj="' + esc(r.code) + '">' + esc(r.code) + '</b><div class="why">' + esc(r.title) + "</div>"; } },
          { key: "prio", label: "Priority", fmt: function (r) { return prPill(r.prio) || "Normal"; }, sort: function (r) { return RANK[r.prio]; } },
          { key: "need", label: "Need by", fmt: function (r) { return r.need ? '<span class="' + (r.late ? "late" : "") + '">' + esc(M.fmtDate(r.need)) + (r.late ? " ⚠" : "") + "</span>" : ""; } },
          { key: "done", label: "Plates cut", fmt: function (r) { return r.done + " / " + r.total; }, sort: function (r) { return r.done / r.total; } },
          { key: "left", label: "Time left", num: true, fmt: function (r) { return hm(r.left); } },
          { key: "st", label: "Stage", fmt: function (r) { return '<span class="chips">' + ST.filter(function (s) { return r.st[s]; }).map(function (s) { return '<span class="c-' + s + '">' + r.st[s] + " " + esc(ST_LABEL[s].toLowerCase()) + "</span>"; }).join("") + "</span>"; }, sort: function (r) { return r.open; } },
          { key: "waiting", label: "Waiting on", fmt: function (r) { return '<span class="why">' + esc(r.waiting) + "</span>"; } }] });
        $("d-proj").querySelectorAll("tbody tr").forEach(function (tr) { var b = tr.querySelector("[data-proj]"); if (b) { tr.classList.add("clickable"); tr.style.cursor = "pointer"; tr.onclick = function () { projectModal(b.dataset.proj); }; } });
      };
      $("d-all").onchange = drawProj; drawProj();
      M.bars("d-sheet", M.groupSum(op.filter(function (j) { return j.status !== "Hold"; }), sheet, mins).map(function (x) { return { label: x.label, value: hrs(x.value) }; }),
        { fmt: function (v) { return v + " h"; }, onClick: function (l) { platesFilter = { sheet: l }; A.go("plates"); } });
      M.bars("d-wait", M.groupSum(op, function (j) { return j.status === "Hold" ? "On hold" : waitingOn(j); }, function () { return 1; }),
        { fmt: function (v) { return v + " plate" + (v > 1 ? "s" : ""); }, onClick: function (l) { platesFilter = { waiting: l }; A.go("plates"); } });
      M.all("cnc_events", { gte: { at: addDays(today(), -30) }, order: "at" }).then(function (ev) {
        C.events = ev;
        var pr = ev.filter(function (e) { return e.action === "Problem"; });
        if (pr.length) M.pie("d-prob", M.groupSum(pr, function (e) { return e.blame + " – " + (e.problem || ""); }, function () { return 1; }), { donut: true, onClick: function () { A.go("reports"); } });
        else $("d-prob").innerHTML = '<div class="nodata">No problems reported 👍</div>';
        var days = []; for (var i = 13; i >= 0; i--) days.push(addDays(today(), -i));
        var cut = ev.filter(function (e) { return e.action === "Cut done"; });
        M.bars("d-out", days.map(function (d) {
          return { label: M.fmtDate(d), value: hrs(cut.filter(function (e) { return String(e.at).slice(0, 10) === d; }).reduce(function (s, e) { var m = /,\s*(\d+(?:\.\d+)?) min/.exec(e.note || ""); return s + (m ? +m[1] : 0); }, 0)) };
        }), { fmt: function (v) { return v + " h"; }, top: 14, noPct: true });
      }).catch(function () {});
    });
  }

  /* ======================= Machine plan ======================= */
  function planTab(el) {
    return loadAll().then(function () {
      var Q = queues(), canPlan = is("programmer");
      var unplanned = sorted(C.jobs.filter(function (j) { return j.status === "Programmed" && !Q[j.machine]; }));
      var rel = sorted(C.jobs.filter(function (j) { return j.status === "Released"; })), des = sorted(C.jobs.filter(function (j) { return j.status === "Design"; }));
      el.innerHTML = '<div class="card" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><h3 style="margin:0">Machine plan</h3>' +
        '<div class="hint">Shift ' + esc(th(S().shift_hours)) + " h · sheet change " + esc(th(S().sheet_change_min)) + " min · look-ahead " + esc(S().lookahead_days) + " days (Settings)</div></div>" +
        (canPlan ? '<button class="btn pri" id="pl-auto">⚡ Auto plan</button>' : "") + "</div>" +
        '<p class="hint" style="margin:6px 0 0">Auto plan puts Urgent / High and the earliest need-by dates first, keeps plates of the same sheet together (fewer sheet changes), pulls same-sheet plates of projects due in the next ' + esc(S().lookahead_days) +
        " days and standard parts onto the loaded sheet, and balances both machines by hours. You can still move plates with ▲ ▼ and ⇄.</p></div>" +
        '<div class="plan-cols" id="pl-cols"></div>' +
        '<div class="grid" style="margin-top:12px"><div class="card"><h3>Ready but not planned (' + unplanned.length + ")</h3><div id='pl-un'></div></div>" +
        '<div class="card"><h3>Coming: waiting for program (' + rel.length + " · " + hm(rel.reduce(function (a, j) { return a + mins(j); }, 0)) + ")</h3><div id='pl-rel'></div>" +
        '<h3 style="margin-top:12px">With designers (' + des.length + " · " + hm(des.reduce(function (a, j) { return a + mins(j); }, 0)) + ")</h3><div id='pl-des'></div></div></div>";
      var mini = function (j, extra) { return '<div class="qitem st-' + (isLate(j) ? "Late" : j.status) + '"><div class="main">' + jobLink(j) + " " + prPill(j.priority) + " " + esc(j.part_name) + '<div class="why">' + esc(j.project_code) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty " + esc(j.qty) + " · " + hm(j.est_min) + (j.need_by ? ' · <span class="' + (isLate(j) ? "late" : "") + '">need ' + esc(M.fmtDate(j.need_by)) + "</span>" : "") + "</div></div>" + (extra || "") + "</div>"; };
      $("pl-cols").innerHTML = Object.keys(Q).map(function (k) {
        var q = Q[k], lastDay = null;
        return '<div class="qcol"><h3>' + esc(k) + '</h3><div class="why">' + q.items.length + " plate(s) · " + hm(q.load) + (q.changes ? " · " + q.changes + " sheet change(s)" : "") + "</div>" +
          (q.cutting ? '<div class="qday">Cutting now</div>' + mini(q.cutting) : "") +
          q.items.map(function (it, i) {
            var h = "";
            if (it.day !== lastDay) { h += '<div class="qday">' + (it.day === today() ? "Today" : esc(M.fmtDate(it.day))) + "</div>"; lastDay = it.day; }
            if (it.change) h += '<div class="qchange">↻ change sheet: ' + esc(it.from) + " → " + esc(sheet(it.job)) + "</div>";
            return h + mini(it.job, canPlan ? '<div class="ops"><button class="btn sm" data-up="' + esc(k) + "|" + i + '" title="Earlier"' + (i ? "" : " disabled") + '>▲</button><button class="btn sm" data-dn="' + esc(k) + "|" + i + '" title="Later"' + (i < q.items.length - 1 ? "" : " disabled") + '>▼</button><button class="btn sm" data-mv="' + esc(it.job.id) + '" title="Move to the other machine / unplan">⇄</button></div>' : "");
          }).join("") + (q.items.length ? "" : '<div class="nodata">Nothing planned</div>') +
          (q.free > 30 ? '<div class="idle" style="margin-top:8px">Free ~' + hm(q.free) + " today – see Dashboard for standard parts to cut.</div>" : "") + "</div>";
      }).join("");
      $("pl-un").innerHTML = unplanned.length ? unplanned.map(function (j) { return mini(j, canPlan ? '<div class="ops">' + Object.keys(Q).map(function (k) { return '<button class="btn sm" data-to="' + esc(j.id) + "|" + esc(k) + '">→ ' + esc(k) + "</button>"; }).join("") + "</div>" : ""); }).join("") : '<div class="nodata">All ready plates are planned</div>';
      $("pl-rel").innerHTML = rel.length ? rel.map(function (j) { return mini(j, canProg() ? '<div class="ops"><button class="btn sm pri" data-prog="' + esc(j.id) + '">⚙ Program</button></div>' : ""); }).join("") : '<div class="nodata">Nothing waiting for the programmer</div>';
      $("pl-des").innerHTML = des.length ? des.map(function (j) { return mini(j, '<div class="ops"><span class="why">' + esc(j.designer || "") + "</span></div>"); }).join("") : '<div class="nodata">Nothing with designers</div>';
      if ($("pl-auto")) $("pl-auto").onclick = function () {
        var b = this; b.disabled = true;
        Promise.resolve().then(autoPlan).then(function (items) { if (!items.length) { M.toast("Nothing ready to plan."); return; } return savePlan(items, items.length + " plate(s) planned on " + activeMachines().length + " machines."); })
          .catch(function (e) { M.toast(M.msg(e), true); }).then(function () { b.disabled = false; });
      };
      el.onclick = function (e) {
        var b = e.target.closest("button"); if (!b) return;
        var Q2 = queues();
        if (b.dataset.up || b.dataset.dn) {
          var s = (b.dataset.up || b.dataset.dn).split("|"), q = Q2[s[0]], i = +s[1], o = q.items.map(function (x) { return x.job; }), t = b.dataset.up ? i - 1 : i + 1;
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
        if (b.dataset.prog) fileModal([byId(b.dataset.prog)], "program");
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
      var others = sorted(C.jobs.filter(function (j) { return j.status === "Programmed" && j.machine !== mc; }));
      var loaded = c ? sheet(c) : q.m.loaded_sheet || "";
      var card = function (j, now) {
        var stale = j.program_rev !== j.rev;
        return '<div class="cut-big' + (now ? " now" : "") + '"><div class="why">' + (now ? "NOW CUTTING on " + esc(mc) + " · started " + esc(M.fmtDateTime(j.started_at)) + " by " + esc(j.started_by || "") : "NEXT on " + esc(mc)) + "</div>" +
          '<div class="t1">' + jobLink(j) + " · " + esc(j.part_name) + " " + prPill(j.priority) + "</div>" +
          '<div style="margin:4px 0">' + esc(j.is_standard ? "Standard part (stock)" : j.project_code + " – " + (j.project_title || "")) + "</div>" +
          '<div style="font-size:16px">' + sheetHtml(j) + " · size " + esc(size(j)) + " mm · <b>qty " + esc(j.qty) + "</b> · ~" + hm(j.est_min) + (j.need_by ? " · need " + esc(M.fmtDate(j.need_by)) : "") + "</div>" +
          (!now && loaded && loaded !== sheet(j) ? '<div class="warnbox">↻ Change the sheet: ' + esc(loaded) + " → " + esc(sheet(j)) + "</div>" : "") +
          '<div class="hint" style="margin-top:8px">Load exactly this file (design R' + esc(j.rev) + "):</div>" + '<div class="file">' + esc(j.program_file || "-") + fileBtn(j.program_path) + "</div>" +
          (stale ? '<div class="badbox">The drawing was revised after this program. Do not cut – the programmer must update it.</div>' : "") +
          (j.notes ? '<div class="why">Note: ' + esc(j.notes) + "</div>" : "") +
          (canCut() ? '<div class="bigbtns">' + (now ? '<button class="btn pri" data-cdone="' + esc(j.id) + '">✔ Done</button><button class="btn bad" data-cprob="' + esc(j.id) + '">⚠ Problem</button>'
            : '<button class="btn pri" data-cstart="' + esc(j.id) + '"' + (c || stale ? " disabled" : "") + ">▶ Start cutting</button>" + (c ? '<span class="why">Finish the plate being cut first.</span>' : "") + '<button class="btn" data-cprob="' + esc(j.id) + '">⚠ Problem with file / drawing</button>') + "</div>" : "") + "</div>";
      };
      el.innerHTML = '<div class="mcpick">' + names.map(function (n) { return '<button data-mc="' + esc(n) + '" class="' + (n === mc ? "on" : "") + '">' + esc(n) + (Q[n].cutting ? " ●" : "") + "</button>"; }).join("") +
        (loaded ? '<span class="why" style="align-self:center">Sheet on machine: <span class="sheet">' + esc(loaded) + "</span></span>" : "") + "</div>" +
        (c ? card(c, true) : "") + (next ? card(next, false) : (!c ? '<div class="cut-big"><div class="t1">Nothing planned on ' + esc(mc) + '</div><p class="hint">Ask the programmer to plan plates' + (others.length ? ", or start one of the ready plates below." : ".") + "</p></div>" : "")) +
        '<div class="card"><h3>Then on ' + esc(mc) + " (" + Math.max(0, q.items.length - 1) + ')</h3><div id="ct-q"></div>' +
        (others.length ? '<h3 style="margin-top:12px">Other plates ready to cut (' + others.length + ')</h3><p class="hint">Planned on another machine or not planned. Start one only if the planner agrees.</p><div id="ct-o"></div>' : "") + "</div>";
      var rows = function (js, start) { return js.map(function (j) { return '<div class="qitem st-' + (isLate(j) ? "Late" : j.status) + '"><div class="main">' + jobLink(j) + " " + prPill(j.priority) + " " + esc(j.part_name) + '<div class="why">' + esc(j.project_code) + " · " + sheetHtml(j) + " · " + esc(size(j)) + " · qty " + esc(j.qty) + " · " + hm(j.est_min) + (j.machine ? " · " + esc(j.machine) : "") + "</div></div>" + (start && canCut() && !c ? '<div class="ops"><button class="btn sm" data-cstart="' + esc(j.id) + '">▶ Start</button></div>' : "") + "</div>"; }).join(""); };
      $("ct-q").innerHTML = q.items.length > 1 ? rows(q.items.slice(1).map(function (x) { return x.job; }), false) : '<div class="nodata">Nothing more planned</div>';
      if ($("ct-o")) $("ct-o").innerHTML = rows(others, true);
      el.onclick = function (e) {
        var b = e.target.closest("button"); if (!b) return;
        if (b.dataset.mc) { setMyMachine(b.dataset.mc); return cutTab(el); }
        if (b.dataset.cstart) return startModal(byId(b.dataset.cstart), mc, loaded);
        if (b.dataset.cdone) return doneModal(byId(b.dataset.cdone));
        if (b.dataset.cprob) return problemModal(byId(b.dataset.cprob));
      };
    });
  }
  function startModal(j, mc, loaded) {
    M.modalForm("<h2>Start cutting · " + esc(j.job_no) + "</h2>" +
      '<p>Machine <b>' + esc(mc) + "</b> · " + sheetHtml(j) + " · qty " + esc(j.qty) + "</p>" +
      (loaded && loaded !== sheet(j) ? '<div class="warnbox">↻ Change the sheet first: ' + esc(loaded) + " → " + esc(sheet(j)) + "</div>" : "") +
      '<div class="hint">File to load on the machine:</div><div class="cut-big" style="padding:8px 12px"><div class="file" style="margin:0">' + esc(j.program_file) + "</div></div>" +
      (j.machine && j.machine !== mc ? '<div class="warnbox">This plate was planned on ' + esc(j.machine) + ". It will be cut on " + esc(mc) + ".</div>" : "") +
      '<label style="display:flex;gap:8px;align-items:center;font-size:16px;margin-top:8px"><input type="checkbox" id="cs-ok" style="width:20px;height:20px"> I have loaded exactly this file and the ' + esc(sheet(j)) + " sheet</label>",
      "▶ Start", function () {
        if (!$("cs-ok").checked) throw new Error("Tick the box after checking the file name on the machine.");
        return act(j, "start", { machine: mc, file: j.program_file }).then(done(j.job_no + " cutting on " + mc + "."));
      });
  }
  function doneModal(j) {
    var el = Math.max(1, Math.round((Date.now() - Date.parse(j.started_at)) / 60000));
    M.modalForm("<h2>Cutting done · " + esc(j.job_no) + "</h2><p>" + esc(j.part_name) + " · " + esc(sheet(j)) + "</p>" +
      '<div class="fgrid"><div><label for="cd-q">Good plates</label><input id="cd-q" type="number" min="0" value="' + esc(j.qty) + '"></div>' +
      '<div><label for="cd-s">Scrap</label><input id="cd-s" type="number" min="0" value="0"></div><div><label for="cd-m">Time taken (min)</label><input id="cd-m" type="number" min="0" value="' + el + '"></div></div>' +
      '<label for="cd-n">Note (optional)</label><input id="cd-n" style="width:100%">', "✔ Save – done", function () {
        if (+$("cd-s").value > 0 && !window.confirm("Scrap " + $("cd-s").value + ": if it was a file / drawing / program mistake, use ⚠ Problem instead so it is recorded. Save as done anyway?")) return false;
        return act(j, "done", { qty_done: $("cd-q").value, qty_scrap: $("cd-s").value, actual_min: $("cd-m").value, note: $("cd-n").value }).then(done(j.job_no + " cut."));
      });
  }

  /* ======================= Plates / jobs list ======================= */
  var platesFilter = null;
  function platesTab(el) {
    return loadAll().then(function () {
      var f = platesFilter || {}; platesFilter = null;
      var uniq = function (fn) { return M.uniq(C.jobs.map(fn).filter(Boolean)).sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true }); }); };
      var opts = function (id, label, vals, cur) { return '<select id="' + id + '"><option value="">' + esc(label) + "</option>" + vals.map(function (v) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur || "") ? " selected" : "") + ">" + esc(v) + "</option>"; }).join("") + "</select>"; };
      el.innerHTML = '<div class="card"><div class="filters"><input id="pf-q" placeholder="Search plate, file, project…" value="' + esc(f.q || "") + '">' +
        opts("pf-p", "All projects", uniq(function (j) { return j.project_code; }), f.project) +
        '<select id="pf-s"><option value="">Not cut yet</option><option value="*"' + (f.status === "*" ? " selected" : "") + ">All</option>" + ST.map(function (s) { return '<option value="' + s + '"' + (f.status === s ? " selected" : "") + ">" + esc(ST_LABEL[s]) + "</option>"; }).join("") + "</select>" +
        opts("pf-sh", "All sheets", uniq(sheet), f.sheet) + opts("pf-d", "All designers", uniq(function (j) { return j.designer; }), f.designer) + opts("pf-m", "All machines", uniq(function (j) { return j.machine; }), f.machine) +
        opts("pf-w", "Waiting on: anyone", uniq(function (j) { return open(j) ? (j.status === "Hold" ? "On hold" : waitingOn(j)) : ""; }), f.waiting) +
        '<label class="hint"><input type="checkbox" id="pf-late"' + (f.late ? " checked" : "") + "> late only</label>" +
        '<span style="flex:1"></span>' + (canAdd() ? '<button class="btn pri" id="pf-add">＋ Add plates</button>' : "") + ' <button class="btn" id="pf-x">⬇ Excel</button></div>' +
        '<div class="bulkbar hide" id="pf-bulk"><b id="pf-bn"></b>' + (canDesign() ? '<button class="btn sm" id="pf-brel">✔ Release selected</button>' : "") + (canProg() ? '<button class="btn sm" id="pf-bprog">⚙ Program selected</button>' : "") + '<button class="btn sm" id="pf-bclr">Clear</button></div>' +
        '<div id="pf-sum" class="summary"></div><div id="pf-t"></div></div>';
      var sel = {};
      var rows = function () {
        var q = $("pf-q").value.trim().toLowerCase(), s = $("pf-s").value;
        return sorted(C.jobs.filter(function (j) {
          if (s === "" && !open(j)) return false;
          if (s && s !== "*" && j.status !== s) return false;
          if (f.day && String(j.done_at || "").slice(0, 10) !== f.day) return false;
          if ($("pf-p").value && j.project_code !== $("pf-p").value) return false;
          if ($("pf-sh").value && sheet(j) !== $("pf-sh").value) return false;
          if ($("pf-d").value && j.designer !== $("pf-d").value) return false;
          if ($("pf-m").value && j.machine !== $("pf-m").value) return false;
          if ($("pf-w").value && (j.status === "Hold" ? "On hold" : waitingOn(j)) !== $("pf-w").value) return false;
          if ($("pf-late").checked && !isLate(j)) return false;
          return !q || [j.job_no, j.part_name, j.project_code, j.project_title, j.design_file, j.program_file, j.material, j.designer, j.programmer].join(" ").toLowerCase().indexOf(q) >= 0;
        }));
      };
      var bulkable = function (j) { return (canDesign() && j.status === "Design") || (canProg() && j.status === "Released"); };
      var draw = function () {
        var r = rows();
        $("pf-sum").innerHTML = "<b>" + r.length + "</b> plate(s) · " + hm(r.reduce(function (a, j) { return a + mins(j); }, 0)) + " · qty " + r.reduce(function (a, j) { return a + num(j.qty); }, 0);
        M.table($("pf-t"), { rows: r, empty: "No plates match.", limit: 500, columns: [
          { key: "ck", label: "", cls: "ck", fmt: function (j) { return bulkable(j) ? '<input type="checkbox" data-ck="' + esc(j.id) + '"' + (sel[j.id] ? " checked" : "") + ">" : ""; }, sort: function () { return 0; } },
          { key: "job_no", label: "Plate no.", fmt: function (j) { return jobLink(j) + '<div class="why">' + esc(j.project_code) + "</div>"; } },
          { key: "part_name", label: "Plate / part", fmt: function (j) { return esc(j.part_name) + " " + prPill(j.priority); } },
          { key: "sheet", label: "Sheet", fmt: sheetHtml, sort: sheet }, { key: "size", label: "Size (mm)", fmt: function (j) { return esc(size(j)); } }, { key: "qty", label: "Qty", num: true },
          { key: "est_min", label: "Time", num: true, fmt: function (j) { return hm(j.est_min) + (j.actual_min ? '<div class="why">actual ' + hm(j.actual_min) + "</div>" : ""); } },
          { key: "need_by", label: "Need by", fmt: function (j) { return j.need_by ? '<span class="' + (isLate(j) ? "late" : "") + '">' + esc(M.fmtDate(j.need_by)) + "</span>" : ""; } },
          { key: "status", label: "Status", fmt: function (j) { return stPill(j.status) + '<div class="why">' + esc(waitingOn(j)) + "</div>"; }, sort: function (j) { return ST.indexOf(j.status); } },
          { key: "file", label: "File · rev", fmt: function (j) { var fl = j.program_file || j.design_file; return fl ? "<code>" + esc(fl) + '</code><div class="why">R' + esc(j.rev) + "</div>" : ""; } },
          { key: "machine", label: "Machine", fmt: function (j) { return esc(j.machine || ""); } }],
          actions: function (j) {
            return (canDesign() && j.status === "Design" ? M.actBtn("rel", "✔ Release", "pri") : "") + (canProg() && j.status === "Released" ? M.actBtn("prog", "⚙ Program", "pri") : "") + M.actBtn("view", "Open");
          }, on: { rel: function (j) { fileModal([j], "release"); }, prog: function (j) { fileModal([j], "program"); }, view: jobView } });
        var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
        $("pf-bulk").classList.toggle("hide", !n); $("pf-bn").textContent = n + " selected";
      };
      ["pf-q", "pf-p", "pf-s", "pf-sh", "pf-d", "pf-m", "pf-w", "pf-late"].forEach(function (id) { $(id)[id === "pf-q" ? "oninput" : "onchange"] = function () { f.day = null; draw(); }; });
      $("pf-t").addEventListener("change", function (e) { var c = e.target.closest("[data-ck]"); if (c) { sel[c.dataset.ck] = c.checked; draw(); } });
      var bulk = function (status, kind) { var js = Object.keys(sel).filter(function (k) { return sel[k]; }).map(byId).filter(function (j) { return j && j.status === status; }); if (!js.length) return M.toast("Select plates that are " + ST_LABEL[status].toLowerCase() + ".", true); fileModal(js, kind); };
      if ($("pf-brel")) $("pf-brel").onclick = function () { bulk("Design", "release"); };
      if ($("pf-bprog")) $("pf-bprog").onclick = function () { bulk("Released", "program"); };
      $("pf-bclr").onclick = function () { sel = {}; draw(); };
      if ($("pf-add")) $("pf-add").onclick = function () { addPlatesModal($("pf-p").value || ""); };
      $("pf-x").onclick = function () { M.exportExcel("CNC plates " + today(), [{ name: "Plates", header: XCOLS.map(function (c) { return c[1]; }), rows: rows().map(xrow) }]); };
      draw();
    });
  }
  var XCOLS = [["job_no", "Plate no."], ["project_code", "Project"], ["project_title", "Project title"], ["part_name", "Plate / part"], ["material", "Material"], ["thickness", "Thickness (mm)"], ["size_x", "Size X"], ["size_y", "Size Y"],
    ["qty", "Qty"], ["est_min", "Approx. min"], ["actual_min", "Actual min"], ["priority", "Priority"], ["need_by", "Need by"], ["status", "Status"], ["designer", "Designer"], ["rev", "Design rev"], ["design_file", "Design file"],
    ["programmer", "Programmer"], ["program_file", "Program file"], ["program_rev", "Program for rev"], ["machine", "Machine"], ["plan_date", "Planned day"], ["started_by", "Cut by"], ["done_at", "Cut on"], ["qty_done", "Good qty"], ["qty_scrap", "Scrap"], ["recuts", "Re-cuts"], ["notes", "Notes"]];
  function xrow(j) { return XCOLS.map(function (c) { var v = j[c[0]]; if (c[0] === "status") return ST_LABEL[v] || v; if (c[0] === "done_at") return v ? M.fmtDateTime(v) : ""; return v == null ? "" : v; }); }

  /* ======================= Standard parts ======================= */
  function stdTab(el) {
    return loadAll().then(function () {
      var can = is("programmer");
      el.innerHTML = '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><div><h3 style="margin:0">Standard / common parts</h3>' +
        '<p class="hint" style="margin:4px 0 0">Parts used in many fixtures. Cut them for stock when a machine is free – the Dashboard suggests them, the same sheet first.</p></div>' +
        (can ? '<button class="btn pri" id="sd-add">＋ Add standard part</button>' : "") + '</div><div id="sd-t" style="margin-top:8px"></div></div>';
      M.table($("sd-t"), { rows: C.std.filter(function (s) { return s.active !== false; }), empty: "No standard parts yet.", columns: [
        { key: "name", label: "Part" }, { key: "sheet", label: "Sheet", fmt: sheetHtml, sort: sheet }, { key: "size", label: "Size (mm)", fmt: function (s) { return esc(size(s)); } },
        { key: "qty", label: "Qty / batch", num: true }, { key: "est_min", label: "Time / batch", num: true, fmt: function (s) { return hm(s.est_min); } }, { key: "program_file", label: "Program file", fmt: function (s) { return "<code>" + esc(s.program_file) + "</code>"; } },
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
      '<div><label for="sf-f">Program file <span class="req">*</span></label><input id="sf-f" value="' + esc(s.program_file || "") + '" placeholder="e.g. STD-PRESSURE-PIN-PLATE_R1.nc"></div></div>' +
      '<label for="sf-o">Notes</label><input id="sf-o" style="width:100%" value="' + esc(s.notes || "") + '">', "Save", function () {
        var o = { name: $("sf-n").value.trim(), material: $("sf-m").value, thickness: $("sf-t").value, size_x: $("sf-x").value || null, size_y: $("sf-y").value || null, qty: +$("sf-q").value || 1,
          est_min: $("sf-e").value || estimate($("sf-x").value, $("sf-y").value, $("sf-t").value, $("sf-q").value), program_file: $("sf-f").value.trim(), notes: $("sf-o").value.trim() || null };
        if (!o.name || !o.material || o.material === "__add__" || !o.thickness || o.thickness === "__add__" || !o.program_file) throw new Error("Name, material, thickness and program file are needed.");
        return (s.id ? M.update("cnc_std", s.id, o) : M.insert("cnc_std", Object.assign(o, { created_by: A.me.email }))).then(done("Saved."));
      });
    ["sf-m", "sf-t"].forEach(function (id) { $(id).addEventListener("change", function () { if (this.value === "__add__") addListValue(id === "sf-m" ? "material" : "thickness", this); }); });
  }

  /* ======================= Reports ======================= */
  function reportsTab(el) {
    var from = M.monthStart ? M.monthStart() : today().slice(0, 8) + "01", to = today();
    el.innerHTML = '<div class="card"><div class="filters"><label>From <input type="date" id="rp-f" value="' + from + '"></label><label>To <input type="date" id="rp-t" value="' + to + '"></label>' +
      '<button class="btn" id="rp-go">Show</button><span style="flex:1"></span><button class="btn" id="rp-x">⬇ Excel (plates + full log + problems)</button></div><div id="rp-body"><div class="nodata">Loading…</div></div></div>';
    var run = function () {
      var f = $("rp-f").value, t = $("rp-t").value;
      return Promise.all([loadAll(), M.all("cnc_events", { gte: { at: f }, lt: { at: addDays(t, 1) }, order: "at" })]).then(function (r) {
        var ev = r[1], cut = ev.filter(function (e) { return e.action === "Cut done"; }), prob = ev.filter(function (e) { return e.action === "Problem"; });
        var minOf = function (e) { var m = /,\s*(\d+(?:\.\d+)?) min/.exec(e.note || ""); return m ? +m[1] : 0; };
        var days = 0; for (var d = f; d <= t; d = addDays(d, 1)) if (M.parseYmd(d).getDay() !== 0) days++;
        var avail = days * shiftMin();
        var mrows = activeMachines().map(function (m) { var c = cut.filter(function (e) { return e.machine === m.name; }), u = c.reduce(function (s, e) { return s + minOf(e); }, 0); return { name: m.name, n: c.length, min: u, pct: avail ? Math.round(u / avail * 100) : 0 }; });
        var ops = M.groupSum(cut, function (e) { return e.by_name || e.by_email; }, minOf);
        var doneJobs = C.jobs.filter(function (j) { return j.status === "Done" && j.done_at && j.done_at.slice(0, 10) >= f && j.done_at.slice(0, 10) <= t && j.est_min && j.actual_min; });
        var est = doneJobs.reduce(function (s, j) { return s + num(j.est_min); }, 0), actual = doneJobs.reduce(function (s, j) { return s + num(j.actual_min); }, 0);
        $("rp-body").innerHTML = '<div id="rp-k"></div>' +
          '<div class="grid" style="margin-top:12px"><div><h3>Machine use (' + days + " working days × " + th(S().shift_hours) + ' h)</h3><div id="rp-m"></div></div><div><h3>Cutting hours by operator</h3><div id="rp-o"></div></div></div>' +
          '<div class="grid" style="margin-top:12px"><div><h3>Mistakes by cause</h3><div id="rp-b"></div></div><div><h3>Mistakes by person</h3><p class="hint">Design → designer, Program → programmer, Cutting → operator</p><div id="rp-p"></div></div></div>' +
          '<h3 style="margin-top:14px">Problems (traceability)</h3><div id="rp-pt"></div>';
        M.counts($("rp-k"), [{ label: "Plates cut", value: cut.length }, { label: "Cutting hours", value: hrs(cut.reduce(function (s, e) { return s + minOf(e); }, 0)) }, { label: "Problems", value: prob.length, cls: prob.length ? "g4" : "" },
          { label: "Released files", value: ev.filter(function (e) { return e.action === "Released"; }).length }, { label: "Programs made", value: ev.filter(function (e) { return e.action === "Programmed"; }).length },
          { label: "Time: actual vs approx.", value: est ? Math.round(actual / est * 100) + "%" : "-", sub: est ? hm(actual) + " vs " + hm(est) : "" }]);
        M.table($("rp-m"), { rows: mrows, columns: [{ key: "name", label: "Machine" }, { key: "n", label: "Plates", num: true }, { key: "min", label: "Cut hours", num: true, fmt: function (x) { return hrs(x.min); } }, { key: "pct", label: "Use %", num: true, fmt: function (x) { return x.pct + "%"; } }] });
        M.bars("rp-o", ops.map(function (x) { return { label: x.label, value: hrs(x.value) }; }), { fmt: function (v) { return v + " h"; } });
        if (prob.length) { M.pie("rp-b", M.groupSum(prob, function (e) { return e.blame; }, function () { return 1; }), { donut: true }); M.bars("rp-p", M.groupSum(prob, function (e) { return (e.person || "-") + " (" + e.blame + ")"; }, function () { return 1; }), { fmt: function (v) { return v + "×"; } }); }
        else { $("rp-b").innerHTML = $("rp-p").innerHTML = '<div class="nodata">No problems in this period</div>'; }
        M.table($("rp-pt"), { rows: prob.slice().reverse(), empty: "No problems in this period.", columns: [
          { key: "at", label: "When", fmt: function (e) { return esc(M.fmtDateTime(e.at)); } }, { key: "job_no", label: "Plate", fmt: function (e) { var j = byId(e.job_id); return j ? jobLink(j) : esc(e.job_no); } },
          { key: "problem", label: "Problem" }, { key: "blame", label: "Cause", fmt: function (e) { return M.pill(e.blame, e.blame === "Design" || e.blame === "Program" || e.blame === "Cutting" ? "bad" : "warn"); } },
          { key: "person", label: "Responsible" }, { key: "file", label: "File", fmt: function (e) { return e.file ? "<code>" + esc(e.file) + "</code> R" + esc(e.rev) : ""; } }, { key: "by_name", label: "Reported by" }, { key: "note", label: "Details" }] });
        $("rp-x").onclick = function () {
          M.exportExcel("CNC report " + f + " to " + t, [
            { name: "Plates", header: XCOLS.map(function (c) { return c[1]; }), rows: C.jobs.map(xrow) },
            { name: "Log", header: ["When", "Plate", "Action", "By", "Status after", "Rev", "File", "Machine", "Problem", "Cause", "Responsible", "Note"], rows: ev.map(function (e) { return [M.fmtDateTime(e.at), e.job_no, e.action, e.by_name || e.by_email, ST_LABEL[e.status] || e.status, e.rev, e.file || "", e.machine || "", e.problem || "", e.blame || "", e.person || "", e.note || ""]; }) },
            { name: "Problems", header: ["When", "Plate", "Problem", "Cause", "Responsible", "Reported by", "File", "Rev", "Details"], rows: prob.map(function (e) { return [M.fmtDateTime(e.at), e.job_no, e.problem, e.blame, e.person || "", e.by_name || "", e.file || "", e.rev, e.note || ""]; }) },
            { name: "Machines", header: ["Machine", "Plates cut", "Cut hours", "Use %"], rows: mrows.map(function (x) { return [x.name, x.n, hrs(x.min), x.pct]; }) }]);
        };
      });
    };
    $("rp-go").onclick = function () { run().catch(function (e) { M.toast(M.msg(e), true); }); };
    return run();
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
        '<div class="grid" style="margin-top:12px">' + ["material", "thickness", "problem"].map(function (k) { return '<div class="card"><h3>' + { material: "Materials", thickness: "Thicknesses (mm)", problem: "Problem list" }[k] + '</h3><div id="cs-l-' + k + '"></div>' + (is("designer", "programmer") ? '<button class="btn sm" data-ladd="' + k + '">＋ Add</button>' : "") + "</div>"; }).join("") + "</div>" +
        '<div class="card" style="margin-top:12px"><h3>Who does what</h3><p class="hint">Give each person a role for CNC Machine Planning in the portal (Administration → Users): <b>designer</b> adds plates and releases files, <b>programmer</b> makes programs, plans the machines and adds standard parts, <b>operator</b> starts / finishes cutting and reports problems, <b>viewer</b> only sees. Admin can do everything.</p>' +
        '<p class="hint">Version ' + esc(CHANGELOG[0].v) + ' · <a href="#" id="cs-ver">what is new</a></p></div>';
      M.table($("cs-m"), { rows: C.machines, columns: [{ key: "name", label: "Machine" }, { key: "bed", label: "Bed / notes" }, { key: "loaded_sheet", label: "Sheet on machine" }, { key: "active", label: "Active", fmt: function (m) { return m.active ? "Yes" : "No"; } }],
        actions: adm ? function (m) { return M.actBtn("ed", "Edit") + M.actBtn("tg", m.active ? "Stop using" : "Use again"); } : null,
        on: { ed: function (m) { machineForm(m); }, tg: function (m) { M.update("cnc_machines", m.id, { active: !m.active }).then(reload).catch(function (e) { M.toast(M.msg(e), true); }); } } });
      ["material", "thickness", "problem"].forEach(function (k) {
        var rows = C.lists.filter(function (x) { return x.kind === k; }).sort(function (a, b) { return a.sort - b.sort; });
        $("cs-l-" + k).innerHTML = '<div class="chips" style="margin-bottom:8px">' + rows.map(function (x) { return '<span style="' + (x.active ? "" : "opacity:.45;text-decoration:line-through") + '">' + esc(x.name) + (is("designer", "programmer") ? ' <a href="#" data-ltog="' + esc(x.id) + '" title="' + (x.active ? "Hide" : "Show") + '">' + (x.active ? "✕" : "↺") + "</a>" : "") + "</span>"; }).join("") + "</div>";
      });
      el.querySelectorAll("[data-ltog]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var x = C.lists.filter(function (y) { return y.id === a.dataset.ltog; })[0]; M.update("cnc_lists", x.id, { active: !x.active }).then(reload).catch(function (er) { M.toast(M.msg(er), true); }); }; });
      el.querySelectorAll("[data-ladd]").forEach(function (b) { b.onclick = function () {
        var k = b.dataset.ladd, n = (window.prompt({ material: "New material:", thickness: "New thickness (mm):", problem: "New problem:" }[k]) || "").trim(); if (!n) return;
        var ex = C.lists.filter(function (x) { return x.kind === k && x.name.toLowerCase() === n.toLowerCase(); })[0];
        (ex ? M.update("cnc_lists", ex.id, { active: true }) : M.insert("cnc_lists", { kind: k, name: n, sort: 500, created_by: A.me.email })).then(reload).catch(function (e) { M.toast(M.msg(e), true); });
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
    { key: "plan", label: "Machine Plan", render: planTab },
    { key: "cut", label: "Cut Now (operator)", render: cutTab },
    { key: "plates", label: "Plates / Jobs", render: platesTab },
    { key: "std", label: "Standard Parts", render: stdTab },
    { key: "reports", label: "Reports", render: reportsTab },
    { key: "settings", label: "Settings", render: settingsTab }
  ] });
})();
