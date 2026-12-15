/* Rework Digital - replaces the paper "Rework Request - Quick Record" and the Google Form */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var BUCKET = "rework-photos";
  var ST_KIND = { Pending: "warn", Approved: "info", Rejected: "bad", Completed: "ok" };
  var ST_LABEL = { Pending: "Waiting approval", Approved: "Approved - OK for rework", Rejected: "Rejected", Completed: "Rework done" };
  var master = { reason: [], person: [], process: [] }, settings = { approvers: ["Mayank"] }, rows = [];

  function loadMaster() {
    return M.all("rework_master", { order: "sort" }).then(function (r) {
      master = { reason: [], person: [], process: [] };
      r.forEach(function (x) { if (master[x.kind]) master[x.kind].push(x); });
      return master;
    });
  }
  function loadSettings() { return M.one("rework_settings", { eq: { id: 1 } }).then(function (s) { if (s) settings = s; return settings; }); }
  function loadRows() { return M.all("rework_requests", { order: "rw_date", asc: false }).then(function (r) { rows = r; return r; }); }
  function names(kind) { return master[kind].filter(function (x) { return x.active; }).map(function (x) { return x.name; }); }
  function reasonList(r) { return (r.reasons || []).concat(r.other_reason ? ["Other: " + r.other_reason] : []); }
  function reasonKeys(r) { return (r.reasons || []).concat(r.other_reason ? ["Other"] : []); }
  function material(r) { return r.material_new && r.material_existing ? "New + existing" : r.material_new ? "New material" : r.material_existing ? "Existing reused" : "Not stated"; }
  function hrs(min) { return M.fmtNum(M.num(min) / 60, 1) + " h"; }
  function t5(t) { return t ? String(t).slice(0, 5) : ""; }
  function stPill(r) { return M.pill(ST_LABEL[r.status] || r.status, ST_KIND[r.status]); }
  var canWrite = function (tab) { return A.canWrite() && A.hasTab(tab); };
  var isAdmin = function () { return A.me.role === "admin"; };

  /* ======================= photos ======================= */
  function compress(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1600, sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) res(b); else rej(new Error("Could not read the photo.")); }, "image/jpeg", 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error(file.name + " is not a photo the browser can read. Use JPG or PNG.")); };
      img.src = url;
    });
  }
  function uid() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2); }
  async function uploadAll(files) {
    var paths = [];
    for (var i = 0; i < files.length; i++) {
      var b = await compress(files[i]);
      var path = M.today().slice(0, 7) + "/" + uid() + ".jpg";
      var r = await M.sb.storage.from(BUCKET).upload(path, b, { contentType: "image/jpeg", upsert: false });
      if (r.error) throw r.error;
      paths.push(path);
    }
    return paths;
  }
  async function signed(paths) {
    if (!paths || !paths.length) return {};
    var r = await M.sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (r.error) throw r.error;
    var o = {}; (r.data || []).forEach(function (x) { if (x.signedUrl) o[x.path] = x.signedUrl; });
    return o;
  }
  function safeLink(u) { return /^https?:\/\//i.test(u) || /^\/(?!\/)/.test(u) ? u : "#"; }
  function isImg(u) { return /\.(jpe?g|png|webp)(\?|$)/i.test(u); }
  // list of {src, link} for a record
  async function photoList(r) {
    var urls = await signed(r.photos || []).catch(function () { return {}; });
    return (r.photos || []).filter(function (p) { return urls[p]; }).map(function (p) { return { src: urls[p] }; })
      .concat((r.photo_links || []).map(function (u) { return isImg(u) ? { src: safeLink(u) } : { link: safeLink(u) }; }));
  }
  function photosHtml(list) {
    if (!list.length) return '<span class="hint">No photo.</span>';
    return '<div class="photos">' + list.map(function (p) {
      return p.src ? '<div class="ph-item"><img src="' + esc(p.src) + '" alt="rework photo" data-full="' + esc(p.src) + '"></div>'
        : '<a class="btn sm" href="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">Open photo link</a>';
    }).join("") + "</div>";
  }
  document.addEventListener("click", function (e) {
    var im = e.target.closest && e.target.closest("img[data-full]");
    if (im) {
      var lb = document.createElement("div"); lb.className = "lightbox"; lb.innerHTML = '<img src="' + esc(im.dataset.full) + '" alt="">';
      lb.onclick = function () { lb.remove(); }; document.body.appendChild(lb);
    }
  });

  /* ======================= the paper-style form ======================= */
  function opt(list, val, blank) {
    var l = list.slice(); if (val && l.indexOf(val) < 0) l.unshift(val);
    return (blank != null ? '<option value="">' + esc(blank) + "</option>" : "") + l.map(function (x) { return "<option" + (x === val ? " selected" : "") + ">" + esc(x) + "</option>"; }).join("");
  }
  // renders the form into el; returns {collect: async () => row data}
  function paperForm(el, r) {
    r = r || {};
    // look up inside this form only: the New tab and the Edit window can both hold a form at once
    var $ = function (id) { return el.querySelector("#" + id); };
    var people = names("person"), reasons = names("reason");
    (r.reasons || []).forEach(function (x) { if (reasons.indexOf(x) < 0) reasons.push(x); });
    var newFiles = [], keep = (r.photos || []).slice(), links = (r.photo_links || []).slice();
    el.innerHTML = '<div class="paper"><div class="ph"><div class="brand">MICROHUB</div><div class="ttl">REWORK REQUEST – QUICK RECORD</div>' +
      '<div class="subt">Complete this short form when rework is identified. Detailed investigation can follow later.</div>' + (r.rw_no ? '<div class="hint" style="margin-top:4px"><b>' + esc(r.rw_no) + "</b> &middot; " + stPill(r) + "</div>" : "") + "</div>" +
      '<table class="pt"><tr><th>Date <span class="req">*</span></th><td><input type="date" id="rw-date" value="' + esc(r.rw_date || M.today()) + '"></td>' +
      '<th>Project / Fixture <span class="req">*</span></th><td><input id="rw-project" list="rw-projects" value="' + esc(r.project_code || "") + '" placeholder="e.g. MH0515" style="text-transform:uppercase"><datalist id="rw-projects">' +
        M.uniq(rows.map(function (x) { return x.project_code; })).map(function (p) { return '<option value="' + esc(p) + '">'; }).join("") + "</datalist></td></tr>" +
      '<tr><th>Reported by <span class="req">*</span><div class="hint">rework identified by</div></th><td><select id="rw-reported">' + opt(people, r.reported_by, "Select…") + "</select></td>" +
      '<th>Design person</th><td><select id="rw-design">' + opt(people, r.design_person, "Select…") + "</select></td></tr>" +
      '<tr><th>Rework by</th><td><select id="rw-by">' + opt(people, r.rework_by, "Select…") + "</select></td>" +
      '<th>Who could have taken a little more care?</th><td><select id="rw-resp">' + opt(people.concat(["Customer", "Vendor / supplier"]), r.responsible, "Select…") + "</select></td></tr></table>" +
      "<h4>1. REWORK REASON <small>(tick all that apply)</small> <span class=\"req\">*</span></h4><div class=\"rgrid\">" +
        reasons.map(function (x, i) { return '<label><input type="checkbox" class="rw-reason" value="' + esc(x) + '"' + ((r.reasons || []).indexOf(x) >= 0 ? " checked" : "") + "> " + esc(x) + "</label>"; }).join("") +
        '<div class="other"><label style="border:0;padding:0"><input type="checkbox" id="rw-other-on"' + (r.other_reason ? " checked" : "") + '> Other:</label><input type="text" id="rw-other" value="' + esc(r.other_reason || "") + '" placeholder="type the reason"></div></div>' +
      '<h4>2. WHAT REWORK IS REQUIRED? <span class="req">*</span></h4><textarea class="bigbox" id="rw-work">' + esc(r.work_required || "") + "</textarea>" +
      '<h4>3. MATERIAL USED</h4><table class="pt"><tr><td><label><input type="checkbox" id="rw-mat-old" style="width:auto"' + (r.material_existing ? " checked" : "") + "> Existing material reused</label></td>" +
        '<td><label><input type="checkbox" id="rw-mat-new" style="width:auto"' + (r.material_new ? " checked" : "") + "> New material required / used</label></td></tr>" +
        '<tr><th>Material / part details (if known)</th><td><input id="rw-mat" value="' + esc(r.material_details || "") + '" placeholder="e.g. 8 mm green FR4"></td></tr></table>' +
      '<h4>4. TIME REQUIRED / SPENT</h4><table class="pt"><tr><th>Start time</th><th>End time</th><th>Machine / process</th><th>Total (minutes)</th></tr>' +
        '<tr><td><input type="time" id="rw-start" value="' + t5(r.start_time) + '"></td><td><input type="time" id="rw-end" value="' + t5(r.end_time) + '"></td>' +
        '<td><input id="rw-proc" list="rw-procs" value="' + esc(r.machine_process || "") + '"><datalist id="rw-procs">' + names("process").map(function (p) { return '<option value="' + esc(p) + '">'; }).join("") + "</datalist></td>" +
        '<td><input type="number" min="0" step="any" id="rw-min" value="' + (M.num(r.total_minutes) || "") + '" placeholder="auto from times"><div class="hint" id="rw-hrs"></div></td></tr>' +
        '<tr><th colspan="2">Assembly time wasted (minutes)</th><th colspan="2">New time for assembly (minutes)</th></tr>' +
        '<tr><td colspan="2"><input type="number" min="0" step="any" id="rw-waste" value="' + (M.num(r.assembly_waste_min) || "") + '"></td><td colspan="2"><input type="number" min="0" step="any" id="rw-newasm" value="' + (M.num(r.new_assembly_min) || "") + '"></td></tr></table>' +
      '<h4>5. HOW CAN WE PREVENT THIS FROM HAPPENING AGAIN?</h4><textarea class="bigbox" id="rw-prev">' + esc(r.prevention || "") + "</textarea>" +
      '<h4>6. PHOTO OF REWORK <span class="req">* compulsory</span></h4><div class="dropzone" id="rw-drop">📷 Click to take / choose photos, or drop them here<input type="file" id="rw-file" accept="image/*" capture="environment" multiple class="hide"></div><div id="rw-photos" class="photos"></div>' +
      '<div class="signrow"><div class="box">Rework person name<div class="line" id="rw-sign-by">' + esc(r.rework_by || "-") + '</div></div><div class="box" style="text-align:right">Approval (' + esc(settings.approvers.join(" / ")) + ')<div class="line">' +
        (r.status === "Approved" || r.status === "Completed" ? '<span class="stamp">Digitally approved by ' + esc(r.approved_by) + "</span><br>" + esc(M.fmtDateTime(r.approved_at)) : r.status === "Rejected" ? '<span class="stamp bad">Rejected by ' + esc(r.approved_by) + "</span>" : '<span class="stamp wait">Approval in the portal after saving</span>') +
      "</div></div></div></div>";
    function calc() {
      var s = $("rw-start").value, e = $("rw-end").value;
      if (s && e && e > s) { var m = (+e.slice(0, 2) * 60 + +e.slice(3)) - (+s.slice(0, 2) * 60 + +s.slice(3)); $("rw-min").value = m; }
      $("rw-hrs").textContent = $("rw-min").value ? hrs($("rw-min").value) : "";
    }
    $("rw-start").onchange = $("rw-end").onchange = calc; $("rw-min").oninput = function () { $("rw-hrs").textContent = this.value ? hrs(this.value) : ""; };
    $("rw-by").onchange = function () { $("rw-sign-by").textContent = this.value || "-"; };
    $("rw-other").oninput = function () { $("rw-other-on").checked = !!this.value.trim(); };
    calc();
    // photos
    var signedUrls = {};
    function drawPhotos() {
      var h = keep.map(function (p, i) { return '<div class="ph-item">' + (signedUrls[p] ? '<img src="' + esc(signedUrls[p]) + '" data-full="' + esc(signedUrls[p]) + '">' : '<div class="hint" style="padding:8px">saved photo</div>') + '<button type="button" data-k="' + i + '" title="Remove">×</button></div>'; }).join("") +
        links.map(function (u, i) { return '<div class="ph-item">' + (isImg(u) ? '<img src="' + esc(safeLink(u)) + '" data-full="' + esc(safeLink(u)) + '">' : '<a class="hint" style="display:block;padding:8px" href="' + esc(safeLink(u)) + '" target="_blank" rel="noopener noreferrer">photo link</a>') + '<button type="button" data-l="' + i + '" title="Remove">×</button></div>'; }).join("") +
        newFiles.map(function (f, i) { return '<div class="ph-item"><img src="' + esc(f.preview) + '"><button type="button" data-n="' + i + '" title="Remove">×</button></div>'; }).join("");
      $("rw-photos").innerHTML = h;
    }
    $("rw-photos").onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.k != null) keep.splice(+b.dataset.k, 1); else if (b.dataset.l != null) links.splice(+b.dataset.l, 1); else newFiles.splice(+b.dataset.n, 1);
      drawPhotos();
    };
    function addFiles(list) {
      Array.prototype.forEach.call(list, function (f) {
        if (!/^image\//.test(f.type)) { M.toast(f.name + " is not an image.", true); return; }
        if (f.size > 25 * 1024 * 1024) { M.toast(f.name + " is too large.", true); return; }
        f.preview = URL.createObjectURL(f); newFiles.push(f);
      });
      drawPhotos();
    }
    $("rw-drop").onclick = function (e) { if (e.target.id !== "rw-file") $("rw-file").click(); };
    $("rw-file").onchange = function () { addFiles(this.files); this.value = ""; };
    $("rw-drop").ondragover = function (e) { e.preventDefault(); this.classList.add("drag"); };
    $("rw-drop").ondragleave = function () { this.classList.remove("drag"); };
    $("rw-drop").ondrop = function (e) { e.preventDefault(); this.classList.remove("drag"); addFiles(e.dataTransfer.files); };
    signed(keep).then(function (u) { signedUrls = u; drawPhotos(); }).catch(function () { drawPhotos(); });
    drawPhotos();
    return {
      collect: async function () {
        var o = {
          rw_date: $("rw-date").value, project_code: $("rw-project").value.trim().toUpperCase(), reported_by: $("rw-reported").value,
          design_person: $("rw-design").value, rework_by: $("rw-by").value, responsible: $("rw-resp").value,
          reasons: Array.prototype.filter.call(el.querySelectorAll(".rw-reason"), function (c) { return c.checked; }).map(function (c) { return c.value; }),
          other_reason: $("rw-other-on").checked ? $("rw-other").value.trim() : "",
          work_required: $("rw-work").value.trim(), material_existing: $("rw-mat-old").checked, material_new: $("rw-mat-new").checked,
          material_details: $("rw-mat").value.trim(), start_time: $("rw-start").value || null, end_time: $("rw-end").value || null,
          machine_process: $("rw-proc").value.trim(), total_minutes: M.num($("rw-min").value), assembly_waste_min: M.num($("rw-waste").value),
          new_assembly_min: M.num($("rw-newasm").value), prevention: $("rw-prev").value.trim()
        };
        if (!o.rw_date) throw new Error("Date is required.");
        if (!o.project_code) throw new Error("Project / fixture is required.");
        if (!o.reported_by) throw new Error("Reported by is required.");
        if (!o.reasons.length && !o.other_reason) throw new Error("Tick at least one rework reason (or fill Other).");
        if ($("rw-other-on").checked && !o.other_reason) throw new Error("Type the 'Other' reason.");
        if (!o.work_required) throw new Error("Write what rework is required.");
        if (o.start_time && o.end_time && o.end_time <= o.start_time) throw new Error("End time must be after start time.");
        if (!keep.length && !links.length && !newFiles.length) throw new Error("A photo of the rework is compulsory.");
        var up = await uploadAll(newFiles);
        o.photos = keep.concat(up); o.photo_links = links;
        return o;
      }
    };
  }

  /* ======================= read-only view + PDF ======================= */
  function viewHtml(r) {
    var dl = [["Date", M.fmtDate(r.rw_date)], ["Project / fixture", r.project_code], ["Reported by", r.reported_by], ["Design person", r.design_person], ["Rework by", r.rework_by],
      ["Rework reasons", reasonList(r).join(", ")], ["What rework is required", r.work_required], ["Material", material(r) + (r.material_details ? " - " + r.material_details : "")],
      ["Time", (r.start_time ? t5(r.start_time) + " to " + t5(r.end_time) + " - " : "") + M.fmtNum(r.total_minutes) + " min" + (r.machine_process ? " on " + r.machine_process : "")],
      ["Assembly time wasted / new", M.fmtNum(r.assembly_waste_min) + " / " + M.fmtNum(r.new_assembly_min) + " min"], ["How to prevent", r.prevention],
      ["Who could have taken more care", r.responsible], ["Status", ST_LABEL[r.status]],
      ["Approval", r.approved_by ? r.approved_by + " (" + r.approved_email + ") on " + M.fmtDateTime(r.approved_at) + (r.approval_note ? " - " + r.approval_note : "") : "-"],
      ["Done on", M.fmtDateTime(r.completed_at)], ["Entered", M.fmtDateTime(r.created_at) + " by " + r.created_by]];
    return '<div class="sub">' + esc(r.rw_no) + " &middot; " + stPill(r) + '</div><dl class="view">' + dl.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") +
      '</dl><h3 style="margin:14px 0 4px">Photos</h3><div id="rv-ph"><div class="hint">Loading…</div></div>';
  }
  function jpegFromUrl(src) {
    return new Promise(function (res) {
      var img = new Image(); img.crossOrigin = "anonymous";
      img.onload = function () {
        try {
          var max = 1000, sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
          var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          var d = atob(c.toDataURL("image/jpeg", 0.8).split(",")[1]), u = new Uint8Array(d.length);
          for (var i = 0; i < d.length; i++) u[i] = d.charCodeAt(i);
          res({ bytes: u, w: c.width, h: c.height });
        } catch (e) { res(null); }
      };
      img.onerror = function () { res(null); };
      img.src = src;
    });
  }
  async function pdfOne(r) {
    var list = await photoList(r);
    var imgs = [];
    for (var i = 0; i < list.length && imgs.length < 4; i++) if (list[i].src) { var j = await jpegFromUrl(list[i].src); if (j) imgs.push(j); }
    var doc = new M.PDFDoc(), W = doc.w, L = 40, R = W - 40, y = 46, red = "#9b2c3c";
    doc.text(W / 2, y, "MICROHUB", { size: 16, bold: true, color: red, align: "center" }); y += 20;
    doc.text(W / 2, y, "REWORK REQUEST - QUICK RECORD", { size: 13, bold: true, color: red, align: "center" }); y += 14;
    doc.text(W / 2, y, r.rw_no + "  |  " + (ST_LABEL[r.status] || r.status), { size: 9, color: "#555555", align: "center" }); y += 14;
    function cell(x, yy, w, h, label, val) {
      doc.rect(x, yy, w, h, { stroke: "#b8bcc8" });
      if (label) { doc.rect(x, yy, w * 0.38, h, { fill: "#eef1f7" }); doc.rect(x, yy, w * 0.38, h, { stroke: "#b8bcc8" }); doc.text(x + 6, yy + h / 2 + 3.5, label, { size: 9, bold: true, color: "#333333", maxWidth: w * 0.38 - 10 }); }
      doc.text(x + (label ? w * 0.38 + 6 : 6), yy + h / 2 + 3.5, val || "", { size: 9.5, color: "#111111", maxWidth: w * (label ? 0.62 : 1) - 10 });
    }
    var half = (R - L) / 2, h = 22;
    cell(L, y, half, h, "Date", M.fmtDate(r.rw_date)); cell(L + half, y, half, h, "Project / Fixture", r.project_code); y += h;
    cell(L, y, half, h, "Reported by", r.reported_by); cell(L + half, y, half, h, "Design person", r.design_person); y += h;
    cell(L, y, half, h, "Rework by", r.rework_by); cell(L + half, y, half, h, "More care needed by", r.responsible); y += h + 14;
    function heading(t) { doc.text(L, y, t, { size: 10.5, bold: true, color: red }); y += 8; }
    function box(text, minH) {
      var lines = doc.wrap(text || "-", 9.5, R - L - 14), bh = Math.max(minH || 30, lines.length * 12 + 12);
      doc.rect(L, y, R - L, bh, { stroke: "#b8bcc8" });
      lines.forEach(function (ln, i) { doc.text(L + 7, y + 15 + i * 12, ln, { size: 9.5, color: "#111111" }); });
      y += bh + 14;
    }
    function tick(x, yy, on, label) {
      doc.rect(x, yy - 8, 9, 9, { stroke: "#555555" });
      if (on) { doc.line(x + 1.5, yy - 3.5, x + 4, yy - 0.5, { color: "#111111", width: 1.4 }); doc.line(x + 4, yy - 0.5, x + 8, yy - 7, { color: "#111111", width: 1.4 }); }
      doc.text(x + 14, yy, label, { size: 9, color: "#111111", maxWidth: half - 24 });
    }
    heading("1. REWORK REASON (tick all that apply)");
    var all = names("reason"); (r.reasons || []).forEach(function (x) { if (all.indexOf(x) < 0) all.push(x); });
    var top = y; doc.rect(L, top, R - L, Math.ceil(all.length / 2) * 16 + 24, { stroke: "#b8bcc8" });
    all.forEach(function (x, i) { tick(L + 8 + (i % 2) * half, top + 14 + Math.floor(i / 2) * 16, (r.reasons || []).indexOf(x) >= 0, x); });
    y = top + Math.ceil(all.length / 2) * 16 + 8;
    tick(L + 8, y + 6, !!r.other_reason, "Other: " + (r.other_reason || "")); y += 30;
    heading("2. WHAT REWORK IS REQUIRED?"); box(r.work_required, 40);
    heading("3. MATERIAL USED");
    doc.rect(L, y, R - L, 40, { stroke: "#b8bcc8" });
    tick(L + 8, y + 15, r.material_existing, "Existing material reused"); tick(L + 8 + half, y + 15, r.material_new, "New material required / used");
    doc.text(L + 8, y + 32, "Material / part details: " + (r.material_details || "-"), { size: 9, color: "#111111", maxWidth: R - L - 16 }); y += 54;
    heading("4. TIME REQUIRED / SPENT");
    var q = (R - L) / 4;
    [["Start time", t5(r.start_time)], ["End time", t5(r.end_time)], ["Machine / process", r.machine_process], ["Total", M.fmtNum(r.total_minutes) + " min (" + hrs(r.total_minutes) + ")"]].forEach(function (c, i) {
      doc.rect(L + i * q, y, q, 16, { fill: "#eef1f7" }); doc.rect(L + i * q, y, q, 16, { stroke: "#b8bcc8" }); doc.text(L + i * q + 6, y + 11.5, c[0], { size: 9, bold: true, color: "#333333" });
      doc.rect(L + i * q, y + 16, q, 20, { stroke: "#b8bcc8" }); doc.text(L + i * q + 6, y + 30, c[1] || "-", { size: 9.5, color: "#111111", maxWidth: q - 10 });
    });
    y += 44; doc.text(L, y, "Assembly time wasted: " + M.fmtNum(r.assembly_waste_min) + " min   |   New time for assembly: " + M.fmtNum(r.new_assembly_min) + " min", { size: 9, color: "#444444" }); y += 16;
    heading("5. HOW CAN WE PREVENT THIS FROM HAPPENING AGAIN?"); box(r.prevention, 36);
    function signs() {
      if (y > doc.h - 110) { doc.addPage(); y = 60; }
      doc.text(L, y + 10, "Rework person name", { size: 10, bold: true, color: red }); doc.text(R, y + 10, "Approval", { size: 10, bold: true, color: red, align: "right" });
      doc.line(L, y + 42, L + 190, y + 42, { color: red }); doc.line(R - 230, y + 42, R, y + 42, { color: red });
      doc.text(L, y + 36, r.rework_by || "-", { size: 10, color: "#111111" });
      var ap = r.approved_by ? (r.status === "Rejected" ? "REJECTED by " : "Digitally approved by ") + r.approved_by : "NOT YET APPROVED";
      doc.text(R, y + 36, ap, { size: 10, bold: true, color: r.status === "Rejected" ? "#c62828" : r.approved_by ? "#12805c" : "#b76e00", align: "right" });
      if (r.approved_at) doc.text(R, y + 54, M.fmtDateTime(r.approved_at) + (r.approved_email ? " - " + r.approved_email : ""), { size: 8, color: "#666666", align: "right" });
      y += 70;
    }
    signs();
    if (imgs.length || (r.photo_links || []).length) {
      doc.addPage(); y = 50;
      doc.text(L, y, r.rw_no + " - photos", { size: 12, bold: true, color: red }); y += 14;
      imgs.forEach(function (im) {
        var maxW = R - L, maxH = 340, sc = Math.min(maxW / im.w, maxH / im.h), w = im.w * sc, hh = im.h * sc;
        if (y + hh > doc.h - 40) { doc.addPage(); y = 50; }
        doc.image(im.bytes, im.w, im.h, L, y, w, hh); y += hh + 12;
      });
      (r.photo_links || []).filter(function (u) { return !isImg(u); }).forEach(function (u) { doc.text(L, y, "Photo link: " + u, { size: 8.5, color: "#3344aa", maxWidth: R - L }); y += 13; });
    }
    doc.footer("Microhub - Rework Digital - " + r.rw_no);
    M.saveBlob(doc.blob(), M.safeName("Rework-" + r.rw_no) + ".pdf");
  }

  /* ======================= actions ======================= */
  function openView(r, after) {
    M.openModal("<h2>" + esc(r.project_code) + " - rework</h2>" + viewHtml(r) +
      '<div class="foot"><button class="btn" id="rv-pdf">⬇ PDF</button>' + (canWrite("list") ? '<button class="btn" id="rv-edit">Edit</button>' : "") +
      (canWrite("list") && r.status === "Approved" ? '<button class="btn go" id="rv-done">Mark rework done</button>' : "") + '<button class="btn pri" id="rv-close">Close</button></div>', { wide: true, noFocus: true });
    photoList(r).then(function (l) { if ($("rv-ph")) $("rv-ph").innerHTML = photosHtml(l); });
    $("rv-close").onclick = M.closeModal;
    $("rv-pdf").onclick = function () { var b = this; b.disabled = true; pdfOne(r).catch(function (e) { M.toast(M.msg(e), true); }).then(function () { b.disabled = false; }); };
    if ($("rv-edit")) $("rv-edit").onclick = function () { openEdit(r, after); };
    if ($("rv-done")) $("rv-done").onclick = function () { doneModal(r, after); };
  }
  function openEdit(r, after) {
    M.openModal('<div id="rw-edit"></div><div class="err" id="mh-merr"></div><div class="foot"><button class="btn" id="mh-cancel">Cancel</button><button class="btn pri" id="mh-ok">' +
      (r.status === "Rejected" && !isAdmin() ? "Save &amp; re-submit for approval" : "Save") + "</button></div>", { wide: true, noFocus: true });
    var f = paperForm($("rw-edit"), r);
    $("mh-cancel").onclick = M.closeModal;
    $("mh-ok").onclick = function () {
      var b = this; b.disabled = true; $("mh-merr").textContent = "";
      f.collect().then(function (o) { return M.update("rework_requests", r.id, o); })
        .then(function () { M.closeModal(); M.toast("Saved."); if (after) after(); })
        .catch(function (e) { $("mh-merr").textContent = M.msg(e); b.disabled = false; });
    };
  }
  function doneModal(r, after) {
    var f = [{ key: "start_time", label: "Start time", type: "time", "default": t5(r.start_time) }, { key: "end_time", label: "End time", type: "time", "default": t5(r.end_time) },
      { key: "machine_process", label: "Machine / process", type: "datalist", list: names("process"), "default": r.machine_process },
      { key: "total_minutes", label: "Total minutes (blank = from times)", type: "number", min: 0, "default": M.num(r.total_minutes) || "" },
      { key: "material_details", label: "Material / part details", "default": r.material_details, full: true }];
    M.modalForm("<h2>Rework done: " + esc(r.rw_no) + '</h2><div class="sub">' + esc(r.project_code) + " &middot; " + esc(r.work_required) + "</div>" + M.formHtml(f, {}, "dn-"), "Mark done", function () {
      var o = M.readForm(f, "dn-"); o.status = "Completed";
      if (o.start_time && o.end_time && o.end_time <= o.start_time) throw new Error("End time must be after start time.");
      if (!o.total_minutes && o.start_time && o.end_time) o.total_minutes = 0;
      return M.update("rework_requests", r.id, o).then(function () { M.toast("Marked as done."); if (after) after(); });
    });
  }
  function decide(r, ok, after) {
    var f = [{ key: "approved_by", label: ok ? "Approved by" : "Rejected by", type: "select", options: settings.approvers, required: true },
      { key: "approval_note", label: ok ? "Note (optional)" : "Reason for rejection", type: "textarea", rows: 2, required: !ok }];
    M.modalForm("<h2>" + (ok ? "Approve" : "Reject") + " " + esc(r.rw_no) + '</h2><div class="sub">' + esc(r.project_code) + " &middot; " + esc(reasonList(r).join(", ")) + "</div>" +
      '<p class="hint">' + (ok ? "This is the digital signature: the rework is marked OK to proceed, with your login and the time recorded." : "The person who entered it can correct it and re-submit.") + "</p>" + M.formHtml(f, {}, "dc-"),
      ok ? "Approve" : "Reject", function () {
        var o = M.readForm(f, "dc-"); o.status = ok ? "Approved" : "Rejected";
        return M.update("rework_requests", r.id, o).then(function () { M.toast(ok ? "Approved - OK for rework." : "Rejected."); if (after) after(); });
      }, { danger: !ok });
  }

  /* ======================= tabs ======================= */
  function applyDashFilters(list) {
    var p = $("d-period").value, t = M.today(), from = "", to = t;
    if (p === "month") from = t.slice(0, 8) + "01";
    else if (p === "3m") { var d = M.parseYmd(t); d.setMonth(d.getMonth() - 2); from = M.ymd(d).slice(0, 8) + "01"; }
    else if (p === "year") from = t.slice(0, 5) + "01-01";
    else if (p === "custom") { from = $("d-from").value; to = $("d-to").value || t; }
    var pj = $("d-proj").value, dp = $("d-design").value, rs = $("d-reason").value;
    return list.filter(function (r) {
      return (!from || r.rw_date >= from) && (!to || r.rw_date <= to) && (!pj || r.project_code === pj) && (!dp || r.design_person === dp) &&
        (!rs || reasonKeys(r).indexOf(rs) >= 0) && r.status !== "Rejected";
    });
  }
  function dash(el) {
    return Promise.all([loadRows(), loadMaster()]).then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><b>Show</b><select id="d-period"><option value="month">This month</option><option value="3m">Last 3 months</option><option value="year">This year</option><option value="all" selected>All time</option><option value="custom">Custom…</option></select>' +
        '<label class="hint d-c hide">From <input type="date" id="d-from"></label><label class="hint d-c hide">To <input type="date" id="d-to"></label>' +
        '<select id="d-proj"><option value="">All projects</option>' + M.uniq(rows.map(function (r) { return r.project_code; })).map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select>" +
        '<select id="d-design"><option value="">All design persons</option>' + M.uniq(rows.map(function (r) { return r.design_person; })).map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select>" +
        '<select id="d-reason"><option value="">All reasons</option>' + M.uniq([].concat.apply([], rows.map(reasonKeys))).map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + "</select>" +
        '</div><p class="hint" style="margin:0">Rejected requests are not counted.</p></div><div id="d-c" class="gap"></div>' +
        '<div class="grid"><div class="card"><h3>Why rework happened (reasons)</h3><div id="d-rs"></div></div><div class="card"><h3>Rework by project</h3><div id="d-pj"></div></div>' +
        '<div class="card"><h3>By design person</h3><div id="d-dp"></div></div><div class="card"><h3>Who could have taken more care</h3><div id="d-resp"></div></div>' +
        '<div class="card"><h3>Material: new vs existing</h3><div id="d-mat"></div></div><div class="card"><h3>Status</h3><div id="d-st"></div></div>' +
        '<div class="card"><h3>Rework time by reason (hours)</h3><div id="d-time"></div></div><div class="card"><h3>Reworks per month</h3><div id="d-mo"></div></div></div>' +
        (isAdmin() ? '<div class="card gap"><h3>Waiting for your approval</h3><div id="d-pend"></div></div>' : "");
      function build() {
        document.querySelectorAll(".d-c").forEach(function (x) { x.classList.toggle("hide", $("d-period").value !== "custom"); });
        var list = applyDashFilters(rows), min = list.reduce(function (s, r) { return s + M.num(r.total_minutes); }, 0);
        M.counts("d-c", [{ label: "Reworks", value: list.length, cls: "g1" }, { label: "Waiting approval", value: list.filter(function (r) { return r.status === "Pending"; }).length, cls: "g3" },
          { label: "Approved / in work", value: list.filter(function (r) { return r.status === "Approved"; }).length, cls: "g5" }, { label: "Rework done", value: list.filter(function (r) { return r.status === "Completed"; }).length, cls: "g2" },
          { label: "Rework time", value: hrs(min), cls: "g6" }, { label: "New material used", value: list.filter(function (r) { return r.material_new; }).length, cls: "g4" }]);
        var byReason = {}; list.forEach(function (r) { reasonKeys(r).forEach(function (k) { byReason[k] = (byReason[k] || 0) + 1; }); });
        M.pie("d-rs", Object.keys(byReason).map(function (k) { return { label: k, value: byReason[k] }; }).sort(function (a, b) { return b.value - a.value; }), { top: 9 });
        M.bars("d-pj", M.groupSum(list, function (r) { return r.project_code; }));
        M.pie("d-dp", M.groupSum(list, function (r) { return r.design_person || "(not set)"; }), { donut: true, centerLabel: "reworks" });
        M.pie("d-resp", M.groupSum(list, function (r) { return r.responsible || "(not set)"; }), { top: 8 });
        M.pie("d-mat", M.groupSum(list, material), { donut: true, colors: { "New material": "#ef4444", "Existing reused": "#22c55e", "New + existing": "#f59e0b", "Not stated": "#94a3b8" }, centerLabel: "reworks" });
        M.pie("d-st", M.groupSum(list, function (r) { return ST_LABEL[r.status]; }), { donut: true, colors: { "Waiting approval": "#f59e0b", "Approved - OK for rework": "#0ea5e9", "Rework done": "#22c55e" }, centerLabel: "reworks" });
        var t = {}; list.forEach(function (r) { var k = reasonKeys(r); k.forEach(function (x) { t[x] = (t[x] || 0) + M.num(r.total_minutes) / 60 / k.length; }); });
        M.bars("d-time", Object.keys(t).map(function (k) { return { label: k, value: M.r2(t[k]) }; }).sort(function (a, b) { return b.value - a.value; }), { fmt: function (v) { return M.fmtNum(v, 1) + " h"; } });
        M.bars("d-mo", M.groupSum(list, function (r) { return r.rw_date.slice(0, 7); }).sort(function (a, b) { return b.label.localeCompare(a.label); }).map(function (x) { return { label: M.monthLabel(x.label + "-01"), value: x.value }; }));
      }
      ["d-period", "d-from", "d-to", "d-proj", "d-design", "d-reason"].forEach(function (id) { $(id).onchange = build; });
      build();
      if (isAdmin()) M.table($("d-pend"), { columns: COLS.slice(0, 5).concat([COLS[10]]), rows: rows.filter(function (r) { return r.status === "Pending"; }), empty: "Nothing waiting.",
        actions: function () { return M.actBtn("go", "Open approvals", "pri"); }, on: { go: function () { A.go("approvals"); } } });
    });
  }

  function newTab(el) {
    if (!A.canWrite()) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    return Promise.all([loadMaster(), loadSettings(), loadRows().catch(function () { rows = []; })]).then(function () {
      el.innerHTML = '<div id="nw-form"></div><div class="paper" style="margin-top:10px"><div class="err" id="nw-err"></div><div class="foot"><span class="hint">After saving, it goes to the admin for approval. Rework is OK to start only after approval.</span><button class="btn pri" id="nw-go">Save &amp; send for approval</button></div></div>' +
        '<div class="card gap"><h3>My recent rework entries</h3><div id="nw-mine"></div></div>';
      var f = paperForm($("nw-form"), {});
      M.table($("nw-mine"), { columns: COLS.slice(0, 5).concat([COLS[10]]), rows: rows.filter(function (r) { return r.created_by === A.me.email; }).slice(0, 10), empty: "Nothing entered yet." });
      $("nw-go").onclick = function () {
        var b = this; b.disabled = true; b.textContent = "Saving…"; $("nw-err").textContent = "";
        f.collect().then(function (o) { return M.insert("rework_requests", o); })
          .then(function () { M.toast("Saved - sent for approval."); window.scrollTo(0, 0); return newTab(el); })
          .catch(function (e) { $("nw-err").textContent = M.msg(e); b.disabled = false; b.innerHTML = "Save &amp; send for approval"; });
      };
    });
  }

  var COLS = [
    { key: "rw_no", label: "No." },
    { key: "rw_date", label: "Date", fmt: function (r) { return esc(M.fmtDate(r.rw_date)); }, text: function (r) { return r.rw_date; } },
    { key: "project_code", label: "Project" },
    { key: "reasons", label: "Reason(s)", cls: "wrapcell", fmt: function (r) { return '<div class="chips2">' + reasonList(r).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div>"; }, text: function (r) { return reasonList(r).join(", "); }, sort: function (r) { return reasonList(r).join(","); } },
    { key: "work_required", label: "Rework required", cls: "wrapcell" },
    { key: "design_person", label: "Design person" }, { key: "reported_by", label: "Identified by" }, { key: "rework_by", label: "Rework by" },
    { key: "material", label: "Material", fmt: function (r) { return esc(material(r)) + (r.material_details ? '<div class="hint">' + esc(r.material_details) + "</div>" : ""); }, text: function (r) { return material(r) + (r.material_details ? " - " + r.material_details : ""); }, sort: material },
    { key: "total_minutes", label: "Time (min)", num: true, fmt: function (r) { return M.fmtNum(r.total_minutes); }, text: function (r) { return M.num(r.total_minutes); } },
    { key: "status", label: "Status", fmt: stPill, text: function (r) { return ST_LABEL[r.status]; } },
    { key: "approved_by", label: "Approved by", fmt: function (r) { return r.approved_by ? esc(r.approved_by) + '<div class="hint">' + esc(M.fmtDate(r.approved_at)) + "</div>" : ""; }, text: function (r) { return r.approved_by; } },
    { key: "responsible", label: "More care needed by" }];

  function register(el) {
    var w = canWrite("list");
    return Promise.all([loadMaster(), loadSettings()]).then(function () {
      return M.crud(el, {
        title: "Rework Register", table: "rework_requests", exportName: "Rework-Register", load: loadRows,
        canAdd: false, canEdit: w, canDelete: A.canDelete(),
        search: function (r) { return [r.rw_no, r.project_code, r.work_required, r.material_details, r.prevention, r.other_reason].concat(r.reasons).join(" "); },
        filters: [
          { key: "status", label: "Status", options: Object.keys(ST_LABEL).map(function (k) { return { value: k, label: ST_LABEL[k] }; }) },
          { key: "project_code", label: "Project", options: function (l) { return M.uniq(l.map(function (r) { return r.project_code; })); } },
          { key: "reasons", label: "Reason", options: function (l) { return M.uniq([].concat.apply([], l.map(reasonKeys))); }, match: function (r, v) { return reasonKeys(r).indexOf(v) >= 0; } },
          { key: "design_person", label: "Design person", options: function (l) { return M.uniq(l.map(function (r) { return r.design_person; })); } },
          { key: "reported_by", label: "Identified by", options: function (l) { return M.uniq(l.map(function (r) { return r.reported_by; })); } },
          { key: "responsible", label: "More care by", options: function (l) { return M.uniq(l.map(function (r) { return r.responsible; })); } },
          { key: "material", label: "Material", options: ["New material", "Existing reused", "New + existing", "Not stated"], match: function (r, v) { return material(r) === v; } },
          { key: "rw_date", label: "Month", options: function (l) { return M.uniq(l.map(function (r) { return r.rw_date.slice(0, 7); })).reverse(); }, match: function (r, v) { return r.rw_date.slice(0, 7) === v; } }],
        columns: COLS,
        exportCols: COLS.concat([{ key: "other_reason", label: "Other reason" }, { key: "prevention", label: "How to prevent" }, { key: "machine_process", label: "Machine / process" },
          { key: "assembly_waste_min", label: "Assembly time wasted (min)", text: function (r) { return M.num(r.assembly_waste_min); } }, { key: "new_assembly_min", label: "New assembly time (min)", text: function (r) { return M.num(r.new_assembly_min); } }]),
        summary: function (l) {
          return '<p class="summary"><b>' + l.length + "</b> rework(s) &middot; Time <b>" + hrs(l.reduce(function (s, r) { return s + M.num(r.total_minutes); }, 0)) + "</b> &middot; New material <b>" +
            l.filter(function (r) { return r.material_new; }).length + "</b> &middot; Waiting approval <b>" + l.filter(function (r) { return r.status === "Pending"; }).length + "</b></p>";
        },
        toolbar: function (tb) { if (canWrite("new")) { tb.innerHTML = '<button class="btn pri" id="rg-new">+ New rework</button> '; $("rg-new").onclick = function () { A.go("new"); }; } },
        extraActions: function (r) { return M.actBtn("pdf", "PDF") + (w && r.status === "Approved" ? M.actBtn("done", "Done", "go") : ""); },
        on: {
          view: function (r) { openView(r, function () { regCtx.reload(); }); },
          edit: function (r) { openEdit(r, function () { regCtx.reload(); }); },
          pdf: function (r, b) { b.disabled = true; pdfOne(r).catch(function (e) { M.toast(M.msg(e), true); }).then(function () { b.disabled = false; }); },
          done: function (r) { doneModal(r, function () { regCtx.reload(); }); }
        }
      }).then(function (c) { regCtx = c; });
    });
  }
  var regCtx = { reload: function () {} };

  function approvals(el) {
    return Promise.all([loadRows(), loadMaster(), loadSettings()]).then(function () {
      var pend = rows.filter(function (r) { return r.status === "Pending"; });
      var done = rows.filter(function (r) { return r.approved_at; }).sort(function (a, b) { return String(b.approved_at).localeCompare(String(a.approved_at)); }).slice(0, 40);
      el.innerHTML = '<div class="card"><h3>Waiting for approval (' + pend.length + ')</h3><p class="hint">Approving here replaces the signature on the paper form. Approvers: ' + esc(settings.approvers.join(" / ")) + '.</p><div id="ap-list"></div></div>' +
        '<div class="card gap"><h3>Recent decisions</h3><div id="ap-done"></div></div>';
      var refresh = function () { approvals(el); };
      $("ap-list").innerHTML = pend.length ? pend.map(function (r, i) {
        return '<div class="rwcard"><div class="top"><div><b>' + esc(r.rw_no) + "</b> &middot; " + esc(M.fmtDate(r.rw_date)) + " &middot; <b>" + esc(r.project_code) + "</b> &middot; identified by " + esc(r.reported_by) +
          (r.design_person ? " &middot; design: " + esc(r.design_person) : "") + '</div><div><button class="btn sm" data-a="view" data-i="' + i + '">View</button> <button class="btn sm go" data-a="ok" data-i="' + i + '">Approve</button> <button class="btn sm bad" data-a="no" data-i="' + i + '">Reject</button></div></div>' +
          '<div class="chips2" style="margin:8px 0">' + reasonList(r).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div><div>" + esc(r.work_required) + '</div><div class="hint">Material: ' + esc(material(r)) +
          (r.material_details ? " - " + esc(r.material_details) : "") + " &middot; Time " + M.fmtNum(r.total_minutes) + ' min &middot; entered by ' + esc(r.created_by) + '</div><div id="ap-ph-' + i + '"></div></div>';
      }).join("") : '<div class="empty">Nothing is waiting for approval.</div>';
      pend.forEach(function (r, i) { photoList(r).then(function (l) { var x = $("ap-ph-" + i); if (x) x.innerHTML = photosHtml(l); }); });
      $("ap-list").onclick = function (e) {
        var b = e.target.closest("button[data-a]"); if (!b) return;
        var r = pend[+b.dataset.i];
        if (b.dataset.a === "view") openView(r, refresh); else decide(r, b.dataset.a === "ok", refresh);
      };
      M.table($("ap-done"), { columns: [COLS[0], COLS[1], COLS[2], COLS[3], COLS[10], COLS[11], { key: "approval_note", label: "Note" }], rows: done, empty: "No decisions yet.",
        actions: function () { return M.actBtn("view", "View"); }, on: { view: function (r) { openView(r, refresh); } } });
    });
  }

  function reports(el) {
    return Promise.all([loadRows(), loadMaster()]).then(function () {
      el.innerHTML = '<div class="card"><div class="bar"><select id="r-by"><option value="project">By project</option><option value="reason">By reason</option><option value="design">By design person</option>' +
        '<option value="identify">By identified by</option><option value="reworkby">By rework by</option><option value="resp">By who could have taken care</option><option value="material">By material (new / existing)</option><option value="month">By month</option></select>' +
        '<label class="hint">From <input type="date" id="r-from"></label><label class="hint">To <input type="date" id="r-to"></label><label class="hint"><input type="checkbox" id="r-rej"> include rejected</label><span class="grow"></span><span id="r-x"></span></div>' +
        '<div class="grid"><div id="r-chart"></div><div id="r-tbl"></div></div></div>';
      var cur;
      function keyOf(r, by) {
        return by === "project" ? [r.project_code] : by === "reason" ? reasonKeys(r) : by === "design" ? [r.design_person || "(not set)"] : by === "identify" ? [r.reported_by] :
          by === "reworkby" ? [r.rework_by || "(not set)"] : by === "resp" ? [r.responsible || "(not set)"] : by === "material" ? [material(r)] : [r.rw_date.slice(0, 7)];
      }
      function filtered() {
        var f = $("r-from").value, t = $("r-to").value, rej = $("r-rej").checked;
        return rows.filter(function (r) { return (!f || r.rw_date >= f) && (!t || r.rw_date <= t) && (rej || r.status !== "Rejected"); });
      }
      function build() {
        var by = $("r-by").value, list = filtered(), g = {};
        list.forEach(function (r) {
          keyOf(r, by).forEach(function (k) {
            var x = g[k] || (g[k] = { k: k, n: 0, min: 0, nw: 0, old: 0, waste: 0, done: 0, pend: 0, projects: {} });
            x.n++; x.min += M.num(r.total_minutes); if (r.material_new) x.nw++; if (r.material_existing) x.old++; x.waste += M.num(r.assembly_waste_min);
            if (r.status === "Completed") x.done++; if (r.status === "Pending") x.pend++; x.projects[r.project_code] = 1;
          });
        });
        var l = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return by === "month" ? b.k.localeCompare(a.k) : b.n - a.n; });
        var label = $("r-by").selectedOptions[0].text.replace("By ", "");
        var header = [label.charAt(0).toUpperCase() + label.slice(1), "Reworks", "Rework time (h)", "New material", "Existing reused", "Assembly time wasted (min)", "Done", "Waiting approval", "Projects"];
        var trow = l.map(function (x) { return [by === "month" ? M.monthLabel(x.k + "-01") : x.k, x.n, M.r2(x.min / 60), x.nw, x.old, M.r2(x.waste), x.done, x.pend, Object.keys(x.projects).length]; });
        var tot = ["Total", list.length, M.r2(list.reduce(function (s, r) { return s + M.num(r.total_minutes); }, 0) / 60), list.filter(function (r) { return r.material_new; }).length,
          list.filter(function (r) { return r.material_existing; }).length, M.r2(list.reduce(function (s, r) { return s + M.num(r.assembly_waste_min); }, 0)),
          list.filter(function (r) { return r.status === "Completed"; }).length, list.filter(function (r) { return r.status === "Pending"; }).length, M.uniq(list.map(function (r) { return r.project_code; })).length];
        cur = { title: "Rework report " + $("r-by").selectedOptions[0].text.toLowerCase(), subtitle: ($("r-from").value || "start") + " to " + ($("r-to").value || "today") + " - " + list.length + " rework(s)" + (by === "reason" ? " (a rework with several reasons counts once per reason)" : ""),
          header: header, rows: trow.concat(trow.length ? [tot] : []), boldLast: true, list: list };
        M.pie("r-chart", l.map(function (x) { return { label: by === "month" ? M.monthLabel(x.k + "-01") : x.k, value: x.n }; }), { donut: true, top: 9, centerLabel: "reworks" });
        M.table($("r-tbl"), { columns: header.map(function (h, i) { return { key: "c" + i, label: h, num: i > 0, sort: function (r) { return r[i]; }, fmt: function (r) { return esc(typeof r[i] === "number" ? M.fmtNum(r[i]) : r[i]); } }; }), rows: cur.rows, empty: "No rework in this period." });
      }
      $("r-x").innerHTML = M.exportBar(function () {
        var cols = COLS.concat([{ key: "other_reason", label: "Other reason" }, { key: "prevention", label: "How to prevent" }, { key: "machine_process", label: "Machine / process" }]);
        var reg = { name: "Register", header: cols.map(function (c) { return c.label; }), rows: cur.list.map(function (r) { return cols.map(function (c) { return c.text ? c.text(r) : (r[c.key] == null ? "" : r[c.key]); }); }) };
        return Object.assign({}, cur, { sheets: [{ name: "Summary", header: cur.header, rows: cur.rows }, reg] });
      }, function () { return "Rework-report-" + M.today(); });
      ["r-by", "r-from", "r-to", "r-rej"].forEach(function (id) { $(id).onchange = build; });
      build();
    });
  }

  function masterTab(el) {
    var adm = isAdmin();
    return Promise.all([loadMaster(), loadSettings(), loadRows().catch(function () { rows = []; })]).then(function () {
      var kinds = [["reason", "Rework reasons"], ["person", "People (identified by / design / rework by)"], ["process", "Machines / processes"]];
      el.innerHTML = (adm ? "" : '<p class="hint">Only an admin of this system can change the master lists.</p>') + '<div class="grid">' + kinds.map(function (k) {
        return '<div class="card"><h3>' + k[1] + "</h3>" + (adm ? '<div class="bar"><input id="ms-new-' + k[0] + '" placeholder="Add new…" style="flex:1"><button class="btn pri" data-add="' + k[0] + '">Add</button></div>' : "") + '<div id="ms-' + k[0] + '"></div></div>';
      }).join("") + "</div>" +
        '<div class="grid gap"><div class="card"><h3>Approvers</h3><p class="hint">Names shown when approving (the "Mayank sign" on paper). The person approving must also be an admin of this system.</p>' +
        '<div class="bar"><input id="ms-appr" value="' + esc(settings.approvers.join(", ")) + '" style="flex:1"' + (adm ? "" : " disabled") + ">" + (adm ? '<button class="btn pri" id="ms-appr-go">Save</button>' : "") + "</div></div>" +
        (adm ? '<div class="card"><h3>Import old Google Form responses</h3><p class="hint">Upload the "Form Responses" Excel. Each row is saved as an approved, completed rework (photo kept as the Drive link). New names and reasons are added to the master automatically.</p><button class="btn" id="ms-imp">⬆ Import Excel</button> <span class="hint" id="ms-imp-msg"></span></div>' : "") + "</div>";
      kinds.forEach(function (k) {
        M.table($("ms-" + k[0]), {
          columns: [{ key: "name", label: "Name" }, { key: "used", label: "Used", num: true, fmt: function (x) { return usage(k[0], x.name); }, sort: function (x) { return usage(k[0], x.name); } },
            { key: "active", label: "Shown in form", fmt: function (x) { return x.active ? M.pill("Yes", "ok") : M.pill("Hidden"); } }],
          rows: master[k[0]], empty: "Nothing yet.",
          actions: function (x) { return adm ? M.actBtn("ren", "Rename") + M.actBtn("tog", x.active ? "Hide" : "Show") : ""; },
          on: {
            ren: function (x) {
              var n = prompt("New name for \"" + x.name + "\" (old entries keep the old text):", x.name);
              if (!n || !n.trim() || n.trim() === x.name) return;
              M.update("rework_master", x.id, { name: n.trim() }).then(function () { M.toast("Renamed."); masterTab(el); }).catch(function (e) { M.toast(M.msg(e), true); });
            },
            tog: function (x) { M.update("rework_master", x.id, { active: !x.active }).then(function () { masterTab(el); }).catch(function (e) { M.toast(M.msg(e), true); }); }
          }
        });
      });
      if (!adm) return;
      el.querySelectorAll("button[data-add]").forEach(function (b) {
        b.onclick = function () {
          var kind = b.dataset.add, v = $("ms-new-" + kind).value.trim(); if (!v) return;
          M.insert("rework_master", { kind: kind, name: v, sort: (master[kind].length + 1) * 10 }).then(function () { M.toast("Added."); masterTab(el); }).catch(function (e) { M.toast(M.msg(e), true); });
        };
      });
      $("ms-appr-go").onclick = function () {
        var l = $("ms-appr").value.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
        if (!l.length) return M.toast("Add at least one approver.", true);
        M.update("rework_settings", 1, { approvers: l }).then(function () { M.toast("Approvers saved."); return loadSettings(); }).catch(function (e) { M.toast(M.msg(e), true); });
      };
      $("ms-imp").onclick = function () {
        M.pickFile().then(importForm).then(function (m) { if (m) { $("ms-imp-msg").textContent = m; M.toast(m); masterTab(el); } }).catch(function (e) { M.toast(M.msg(e), true); });
      };
    });
  }
  function usage(kind, name) {
    return rows.filter(function (r) {
      if (kind === "reason") return (r.reasons || []).indexOf(name) >= 0;
      if (kind === "person") return [r.reported_by, r.design_person, r.rework_by, r.responsible].indexOf(name) >= 0;
      return r.machine_process === name;
    }).length;
  }

  /* ---------- Google Form import ---------- */
  function lev(a, b) {
    a = a.toLowerCase().replace(/[^a-z0-9]/g, ""); b = b.toLowerCase().replace(/[^a-z0-9]/g, "");
    var d = []; for (var i = 0; i <= a.length; i++) { d[i] = [i]; for (var j = 1; j <= b.length; j++) d[i][j] = i ? Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : j; }
    return d[a.length][b.length];
  }
  function matchReason(txt) {
    var t = String(txt || "").trim(); if (!t) return null;
    var best = null, bd = 99;
    master.reason.forEach(function (m) {
      var cand = [m.name].concat(m.name.split("/").map(function (s) { return s.trim(); }));
      cand.forEach(function (c) { var d = lev(t, c); var lim = Math.max(2, Math.floor(c.replace(/[^a-z0-9]/gi, "").length * 0.25)); if (d <= lim && d < bd) { bd = d; best = m.name; } });
      if (m.name.toLowerCase().replace(/[^a-z0-9]/g, "").indexOf(t.toLowerCase().replace(/[^a-z0-9]/g, "")) === 0 && bd > 0) { best = m.name; bd = 0; }
    });
    return best;
  }
  function minutes(v) {
    if (v === "" || v == null) return 0;
    if (typeof v === "number") return v > 0 && v < 1 ? Math.round(v * 1440) : v;
    var m = String(v).match(/^(\d+):(\d{2})(?::\d{2})?$/); if (m) return +m[1] * 60 + +m[2];
    var n = parseFloat(v); return isFinite(n) ? n : 0;
  }
  function clean(v) { var s = String(v == null ? "" : v).trim(); return /^[-.\s]*$/.test(s) ? "" : s; }
  async function importForm(list) {
    var people = {}; master.person.forEach(function (p) { people[p.name.toLowerCase()] = p.name; });
    var newPeople = {}, newReasons = {}, out = [], skipped = 0;
    function person(v) {
      var s = clean(v); if (!s) return "";
      var hit = Object.keys(people).filter(function (k) { return lev(k, s) <= 1; })[0];
      if (hit) return people[hit];
      if (/^customer$/i.test(s)) return "Customer";
      newPeople[s.toLowerCase()] = s; people[s.toLowerCase()] = s; return s;
    }
    list.forEach(function (r) {
      var date = M.excelDate(M.pick(r, ["Date"])) || M.excelDate(M.pick(r, ["Timestamp"]));
      var proj = clean(M.pick(r, ["Project Code", "Project"])), work = clean(M.pick(r, ["What Rework Required", "Rework Required"]));
      if (!date || !proj || !work) { skipped++; return; }
      var reasonTxt = clean(M.pick(r, ["Rework Reason", "Reason"])), reasons = [], other = "";
      reasonTxt.split(/,|;/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (x) {
        var m = matchReason(x);
        if (m) { if (reasons.indexOf(m) < 0) reasons.push(m); }
        else { newReasons[x.toLowerCase()] = x; master.reason.push({ name: x, active: true }); reasons.push(x); }
      });
      if (!reasons.length) other = reasonTxt || "Not stated";
      var mat = clean(M.pick(r, ["Material Used", "Material"]));
      var links = String(M.pick(r, ["Need Images of Rework", "Images", "Photo"]) || "").split(/[,\s]+/).filter(function (u) { return /^https?:\/\//i.test(u); });
      out.push({
        rw_date: date, project_code: proj.toUpperCase(), design_person: person(M.pick(r, ["Design Person"])), reported_by: person(M.pick(r, ["Rework Identify By", "Identified By"])) || "Unknown",
        rework_by: person(M.pick(r, ["Rework By"])), reasons: reasons, other_reason: other, work_required: work,
        material_new: /new/i.test(mat), material_existing: /exist/i.test(mat), material_details: clean(M.pick(r, ["What New Material Required", "New Material"])),
        total_minutes: minutes(M.pick(r, ["Time Required for this Rework in Minute", "Time Required for this Rework", "Time Required"])),
        prevention: clean(M.pick(r, ["How Can We Prevent this", "How can we prevent"])),
        responsible: person(M.pick(r, ["Who could have taken a little more care to avoid this situation", "Who could have taken a little more care"])),
        assembly_waste_min: minutes(M.pick(r, ["Time Waste for Assembly in Minute", "Time Waste for Assembly"])), new_assembly_min: minutes(M.pick(r, ["New Time for Assembly in Minute", "New Time for Assembly"])),
        photo_links: links.length ? links : ["(no photo in Google Form)"], status: "Completed", approved_by: "Google Form (old record)", approval_note: "Imported from Google Form"
      });
    });
    if (!out.length) throw new Error("No rows found. Use the 'Form Responses' sheet exported from Google Forms.");
    var np = Object.keys(newPeople).map(function (k) { return newPeople[k]; }), nr = Object.keys(newReasons).map(function (k) { return newReasons[k]; });
    if (!confirm("Import " + out.length + " rework record(s)?" + (np.length ? "\nNew people: " + np.join(", ") : "") + (nr.length ? "\nNew reasons: " + nr.join(", ") : "") + (skipped ? "\n" + skipped + " row(s) skipped (no date / project / rework)." : ""))) return null;
    if (np.length) await M.insert("rework_master", np.map(function (n, i) { return { kind: "person", name: n, sort: 500 + i }; }));
    if (nr.length) await M.insert("rework_master", nr.map(function (n, i) { return { kind: "reason", name: n, sort: 500 + i }; }));
    await M.insert("rework_requests", out);
    return "Imported " + out.length + " rework record(s).";
  }

  A.start({
    module: "rework", title: "Rework Digital",
    tabs: [
      { key: "dash", label: "Dashboard", render: dash },
      { key: "new", label: "New Rework", render: newTab },
      { key: "list", label: "Rework Register", render: register },
      { key: "approvals", label: "Approvals", render: approvals, adminOnly: true },
      { key: "reports", label: "Reports", render: reports },
      { key: "master", label: "Master", render: masterTab }]
  });
})();
