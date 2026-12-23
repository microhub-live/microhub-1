/* Card Scanner (Lead Management): scan visiting cards -> leads -> bulk email with drafts */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var IMG_BUCKET = "card-images", FILE_BUCKET = "card-mail-files";
  var LEAD_ST = ["New", "Contacted", "Interested", "Not interested", "Converted"];
  var MAIL_KIND = { "Sent": "ok", "Failed": "bad", "In process": "warn", "No email": "bad", "Not sent": "" };
  var setup = { ai: false, model: "gpt-4o-mini", accounts: 0 };
  var leads = [], logs = [], drafts = [];

  var canWrite = function (tab) { return A.canWrite() && A.hasTab(tab); };
  function uid() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2); }
  function arr(s) { return String(s || "").split(/[,;\n]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function digits(s) { return String(s || "").replace(/\D/g, "").slice(-10); }
  function loadSetup() { return M.rpc("cards_setup").then(function (s) { if (s) setup = s; return setup; }).catch(function () { return setup; }); }
  function loadLeads() { return M.all("card_leads", { order: "created_at", asc: false }).then(function (r) { leads = r; return r; }); }
  function loadLogs() { return M.all("card_mail_log", { order: "created_at", asc: false }).then(function (r) { logs = r; return r; }).catch(function () { logs = []; return logs; }); }
  function loadDrafts() { return M.all("card_drafts", { order: "updated_at", asc: false }).then(function (r) { drafts = r; return r; }).catch(function () { drafts = []; return drafts; }); }
  function loadAccounts() {
    return M.sb.from("mail_accounts").select("id, label, from_name, email, is_default, active, removed, pass_set").order("label").then(function (r) {
      if (r.error) throw r.error; return (r.data || []).filter(function (a) { return a.active && !a.removed && a.pass_set; });
    });
  }
  async function fn(name, body) {
    var r = await M.sb.functions.invoke(name, { body: body });
    if (r.error) {
      var m = r.error.message;
      try { var j = await r.error.context.json(); if (j && j.error) m = j.error; } catch (e) {}
      if (/Failed to send a request|FunctionsFetchError/i.test(m)) m = "Could not reach the server. Check the internet connection and try again.";
      throw new Error(m);
    }
    if (r.data && r.data.error) throw new Error(r.data.error);
    return r.data;
  }

  // mail status of a lead = its latest mail log entry
  function mailStatus(l) {
    var mine = logs.filter(function (x) { return x.lead_id === l.id; });
    if (!mine.length) return (l.emails || []).length ? "Not sent" : "No email";
    var s = mine[0].status;
    return s === "Queued" || s === "Sending" ? "In process" : s;
  }
  function mailPill(s) { return M.pill(s, MAIL_KIND[s]); }
  function firstOf(a) { return (a || [])[0] || ""; }

  /* ======================= photos ======================= */
  async function signed(paths) {
    paths = paths.filter(Boolean); if (!paths.length) return {};
    var r = await M.sb.storage.from(IMG_BUCKET).createSignedUrls(paths, 3600);
    if (r.error) throw r.error;
    var o = {}; (r.data || []).forEach(function (x) { if (x.signedUrl) o[x.path] = x.signedUrl; }); return o;
  }
  function dataUrlToBlob(d) {
    var p = d.split(","), bin = atob(p[1]), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: "image/jpeg" });
  }
  async function uploadShot(dataUrl, side) {
    if (!dataUrl) return null;
    var path = M.today().slice(0, 7) + "/" + uid() + "-" + side + ".jpg";
    var r = await M.sb.storage.from(IMG_BUCKET).upload(path, dataUrlToBlob(dataUrl), { contentType: "image/jpeg", upsert: false });
    if (r.error) throw r.error;
    return path;
  }
  function fileToDataUrl(file, max) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.88));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("This file is not a photo the browser can read. Use JPG or PNG.")); };
      img.src = url;
    });
  }
  document.addEventListener("click", function (e) {
    var im = e.target.closest && e.target.closest("img[data-full]");
    if (!im) return;
    var lb = document.createElement("div"); lb.className = "lightbox"; lb.innerHTML = '<img src="' + esc(im.dataset.full) + '" alt="">';
    lb.onclick = function () { lb.remove(); }; document.body.appendChild(lb);
  });

  /* ======================= camera with a card-shaped frame ======================= */
  var CARD_RATIO = 1.6; // visiting card ~ 89 x 55 mm
  function Camera(box) {
    this.box = box; this.stream = null;
  }
  Camera.prototype.start = async function (facing) {
    this.stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("This browser cannot open the camera. Use \"Upload photo\" instead.");
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false,
        video: { facingMode: { ideal: facing || "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (e) {
      if (e && e.name === "NotAllowedError") throw new Error("Camera permission was blocked. Allow the camera for this site in the browser settings, or use \"Upload photo\".");
      throw new Error("Could not open the camera (" + (e && e.message || e) + "). Use \"Upload photo\" instead.");
    }
    var track = this.stream.getVideoTracks()[0];
    // no digital zoom, keep focusing continuously where the phone allows it
    try {
      var cap = track.getCapabilities ? track.getCapabilities() : {}, adv = {};
      if (cap.zoom) adv.zoom = cap.zoom.min || 1;
      if (cap.focusMode && cap.focusMode.indexOf("continuous") >= 0) adv.focusMode = "continuous";
      if (Object.keys(adv).length) await track.applyConstraints({ advanced: [adv] });
    } catch (e) {}
    var v = this.box.querySelector("video");
    v.srcObject = this.stream; v.setAttribute("playsinline", ""); v.muted = true;
    await v.play().catch(function () {});
    await new Promise(function (res) { if (v.videoWidth) res(); else v.onloadedmetadata = function () { res(); }; });
    this.layout();
    var self = this; this._r = function () { self.layout(); }; window.addEventListener("resize", this._r);
  };
  // the video is shown whole (no hidden crop), so the frame maps 1:1 to the picture
  Camera.prototype.layout = function () {
    var v = this.box.querySelector("video"), f = this.box.querySelector(".frame");
    if (!v.videoWidth) return;
    var maxH = Math.max(260, window.innerHeight * 0.68), w = Math.min(900, this.box.parentNode.clientWidth);
    var h = w * v.videoHeight / v.videoWidth;
    if (h > maxH) { h = maxH; w = h * v.videoWidth / v.videoHeight; }
    this.box.style.width = w + "px"; this.box.style.height = h + "px";
    var fw = w * 0.86, fh = fw / CARD_RATIO;
    if (fh > h * 0.8) { fh = h * 0.8; fw = fh * CARD_RATIO; }
    f.style.width = fw + "px"; f.style.height = fh + "px"; f.style.left = (w - fw) / 2 + "px"; f.style.top = (h - fh) / 2 + "px";
    this.rect = { x: (w - fw) / 2 / w, y: (h - fh) / 2 / h, w: fw / w, h: fh / h };
  };
  Camera.prototype.capture = function () {
    var v = this.box.querySelector("video"), r = this.rect;
    if (!v.videoWidth || !r) throw new Error("Camera is not ready yet.");
    var pad = 0.03; // a little margin around the frame so card edges are not cut
    var sx = Math.max(0, (r.x - pad * r.w) * v.videoWidth), sy = Math.max(0, (r.y - pad * r.h) * v.videoHeight);
    var sw = Math.min(v.videoWidth - sx, r.w * (1 + 2 * pad) * v.videoWidth), sh = Math.min(v.videoHeight - sy, r.h * (1 + 2 * pad) * v.videoHeight);
    var sc = Math.min(1, 1600 / sw), c = document.createElement("canvas");
    c.width = Math.round(sw * sc); c.height = Math.round(sh * sc);
    c.getContext("2d").drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.88);
  };
  Camera.prototype.stop = function () {
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    this.stream = null;
    if (this._r) window.removeEventListener("resize", this._r);
  };
  var cam = null;
  window.addEventListener("hashchange", function () { if (cam) cam.stop(); });
  document.addEventListener("visibilitychange", function () { if (document.hidden && cam) cam.stop(); });

  /* ======================= lead fields (scan result / edit) ======================= */
  var FIELDS = [
    ["company", "Company name"], ["contact_name", "Person name"], ["designation", "Designation"],
    ["mobiles", "Mobile number(s)", "list"], ["phones", "Office / landline number(s)", "list"], ["emails", "Email ID(s)", "list"],
    ["website", "Website"], ["gst", "GST No."], ["address", "Address", "full"], ["country", "Country"], ["state", "State"], ["city", "City"], ["pincode", "Pincode"],
    ["products", "Business / products", "full"], ["event", "Where we met (event / visit)"], ["lead_status", "Lead status", "status"], ["notes", "Notes", "full"]];
  function leadFormHtml(c) {
    return '<div class="fg2">' + FIELDS.map(function (f) {
      var v = c[f[0]], id = "lf-" + f[0];
      var inp = f[2] === "status" ? '<select id="' + id + '">' + LEAD_ST.map(function (s) { return "<option" + ((v || "New") === s ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select>"
        : f[2] === "full" ? '<textarea id="' + id + '" rows="2">' + esc(v || "") + "</textarea>"
        : '<input type="' + (f[0] === "emails" ? "text" : "text") + '" id="' + id + '" value="' + esc(f[2] === "list" ? (v || []).join(", ") : (v || "")) + '"' +
          (f[2] === "list" ? ' placeholder="separate more than one with a comma"' : "") + (f[0] === "emails" ? ' inputmode="email"' : /mobiles|phones/.test(f[0]) ? ' inputmode="tel"' : "") + ">";
      return '<div class="' + (f[2] === "full" ? "full" : "") + '"><label for="' + id + '">' + esc(f[1]) + "</label>" + inp + "</div>";
    }).join("") + "</div>";
  }
  // State -> City dropdowns (India); a scanned "Baroda" shows as Vadodara, Gujarat
  function placeWire(root) {
    if (!root || !window.MHPlaces) return;
    var q = function (k) { return root.querySelector("#lf-" + k); };
    var co = q("country"); if (co && !co.value.trim()) co.value = "India";
    MHPlaces.wire({ state: q("state"), city: q("city"), country: co });
  }
  function readLeadForm(root) {
    var o = {};
    FIELDS.forEach(function (f) {
      var el = root.querySelector("#lf-" + f[0]); if (!el) return;
      o[f[0]] = f[2] === "list" ? arr(el.value) : el.value.trim();
    });
    o.emails = (o.emails || []).map(function (x) { return x.toLowerCase(); });
    var bad = o.emails.filter(function (x) { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); });
    if (bad.length) throw new Error("This email ID does not look right: " + bad[0]);
    if (!o.company && !o.contact_name) throw new Error("Enter at least the company or the person name.");
    return o;
  }
  function duplicates(o, exceptId) {
    var em = o.emails || [], mo = (o.mobiles || []).concat(o.phones || []).map(digits).filter(function (x) { return x.length >= 8; });
    return leads.filter(function (l) {
      if (l.id === exceptId) return false;
      return (l.emails || []).some(function (e) { return em.indexOf(e) >= 0; }) ||
        (l.mobiles || []).concat(l.phones || []).map(digits).some(function (d) { return d.length >= 8 && mo.indexOf(d) >= 0; });
    });
  }

  /* ======================= Scan tab ======================= */
  function scanTab(el) {
    if (!canWrite("scan")) { el.innerHTML = '<div class="card">You have view-only access.</div>'; return; }
    var st = { front: null, back: null, card: null };
    var lastEvent = ""; try { lastEvent = localStorage.getItem("mh_card_event") || ""; } catch (e) {}
    return Promise.all([loadSetup(), loadLeads()]).then(function () { start(); });

    function start() {
      if (cam) cam.stop();
      st = { front: null, back: null, card: null };
      el.innerHTML = (setup.ai ? "" : '<div class="setup">Automatic reading of cards is off because the OpenAI key is not set. An admin can add it in <b>Administration &gt; Integrations</b>. You can still take the photos and type the details.</div>') +
        '<div class="card scan-start"><button class="btn pri bigbtn" id="sc-go">📷 Scan card</button>' +
        '<div class="row2"><label class="btn" style="cursor:pointer">⬆ Upload photo<input type="file" id="sc-up" accept="image/*" class="hide"></label><button class="btn" id="sc-manual">✎ Type details</button></div>' +
        '<p>Hold the card flat in good light, inside the green frame. Front first, then the back if it has details.</p></div>' +
        '<div class="card gap"><h3>Recently added</h3><div id="sc-recent"></div></div>';
      $("sc-go").onclick = function () { camera("front"); };
      $("sc-up").onchange = function () { var f = this.files[0]; if (f) fileToDataUrl(f, 1600).then(function (d) { st.front = d; askBack(); }).catch(function (e) { M.toast(M.msg(e), true); }); };
      $("sc-manual").onclick = function () { st.card = {}; result(); };
      M.table($("sc-recent"), { columns: [{ key: "lead_no", label: "No." }, { key: "company", label: "Company" }, { key: "contact_name", label: "Person" },
        { key: "mobiles", label: "Mobile", fmt: function (r) { return esc(firstOf(r.mobiles)); } }, { key: "emails", label: "Email", fmt: function (r) { return esc(firstOf(r.emails)); } },
        { key: "created_at", label: "Added", fmt: function (r) { return esc(M.fmtDateTime(r.created_at)); } }],
        rows: leads.filter(function (l) { return l.created_by === A.me.email; }).slice(0, 8), empty: "No cards scanned yet." });
    }
    function camera(side) {
      el.innerHTML = '<div class="card"><div style="width:100%"><div class="cam" id="sc-cam"><video autoplay playsinline muted></video><div class="frame"></div>' +
        '<div class="say">' + (side === "front" ? "FRONT side of the card" : "BACK side of the card") + "</div></div></div>" +
        '<div class="camctl"><button class="btn" id="sc-cancel">Cancel</button><button class="shutter" id="sc-shot" aria-label="Capture">Capture</button>' +
        '<label class="btn" style="cursor:pointer">⬆ Upload<input type="file" id="sc-up2" accept="image/*" class="hide"></label></div>' +
        '<p class="hint" style="text-align:center;margin:0">Fill the frame with the card. Avoid glare from lights.</p><div class="err" id="sc-err"></div></div>';
      cam = new Camera($("sc-cam"));
      var took = function (d) { if (cam) cam.stop(); st[side] = d; if (side === "front") askBack(); else read(); };
      cam.start("environment").catch(function (e) { $("sc-err").textContent = M.msg(e); });
      $("sc-shot").onclick = function () { try { took(cam.capture()); } catch (e) { $("sc-err").textContent = M.msg(e); } };
      $("sc-cancel").onclick = function () { cam.stop(); if (side === "back") askBack(); else start(); };
      $("sc-up2").onchange = function () { var f = this.files[0]; if (f) fileToDataUrl(f, 1600).then(took).catch(function (e) { $("sc-err").textContent = M.msg(e); }); };
    }
    function shots() {
      return '<div class="shots">' + (st.front ? '<figure><img src="' + st.front + '" data-full="' + st.front + '" alt="front"><figcaption>Front</figcaption></figure>' : "") +
        (st.back ? '<figure><img src="' + st.back + '" data-full="' + st.back + '" alt="back"><figcaption>Back</figcaption></figure>' : "") + "</div>";
    }
    function askBack() {
      el.innerHTML = '<div class="card ask">' + shots() + "<h3>Scan the back side of this card?</h3>" +
        '<div class="camctl"><button class="btn pri bigbtn" id="sc-back">📷 Scan back</button><button class="btn bigbtn" id="sc-skip">Skip ➜</button></div>' +
        '<button class="btn sm" id="sc-redo">Retake front</button></div>';
      $("sc-back").onclick = function () { camera("back"); };
      $("sc-skip").onclick = function () { st.back = null; read(); };
      $("sc-redo").onclick = function () { st.front = null; camera("front"); };
    }
    function read() {
      if (!setup.ai) { st.card = {}; result(); return; }
      el.innerHTML = '<div class="card ask">' + shots() + '<div class="spinner"></div><h3>Reading the card…</h3><p class="hint">Usually 5–15 seconds.</p></div>';
      fn("cards-ai", { action: "ocr", front: st.front, back: st.back || "" })
        .then(function (r) { st.card = r.card || {}; result(); })
        .catch(function (e) { st.card = {}; result("Could not read the card automatically: " + M.msg(e) + " You can type the details."); });
    }
    function result(warn) {
      var c = Object.assign({ event: lastEvent, lead_status: "New" }, st.card);
      el.innerHTML = '<div class="card found"><h3 style="margin-top:0">' + (setup.ai && !warn && st.front ? "Details found on the card - check and approve" : "Card details") + "</h3>" +
        (warn ? '<div class="setup">' + esc(warn) + "</div>" : "") + shots() + '<div id="sc-dup"></div><div id="sc-form">' + leadFormHtml(c) + "</div>" +
        (c.raw_text ? '<details style="margin-top:10px"><summary class="hint">All text read from the card</summary><p class="hint">' + esc(c.raw_text) + "</p></details>" : "") +
        '<div class="err" id="sc-err"></div><div class="foot" style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px">' +
        '<button class="btn" id="sc-discard">Discard</button>' + (st.front ? '<button class="btn" id="sc-again">Scan again</button>' : "") +
        '<button class="btn pri bigbtn" id="sc-save">✔ Approve &amp; save lead</button></div></div>';
      placeWire($("sc-form"));
      var dupCheck = function () {
        var o; try { o = readLeadForm($("sc-form")); } catch (e) { $("sc-dup").innerHTML = ""; return; }
        var d = duplicates(o);
        $("sc-dup").innerHTML = d.length ? '<div class="dup">⚠ Already in leads: ' + d.slice(0, 3).map(function (l) { return "<b>" + esc(l.lead_no) + "</b> " + esc(l.company || l.contact_name); }).join(", ") + ". You can still save it.</div>" : "";
      };
      $("sc-form").addEventListener("change", dupCheck); dupCheck();
      $("sc-discard").onclick = function () { if (confirm("Discard this card?")) start(); };
      if ($("sc-again")) $("sc-again").onclick = function () { camera("front"); };
      $("sc-save").onclick = function () {
        var b = this, o;
        try { o = readLeadForm($("sc-form")); } catch (e) { $("sc-err").textContent = M.msg(e); return; }
        b.disabled = true; b.textContent = "Saving…"; $("sc-err").textContent = "";
        o.raw_text = (st.card && st.card.raw_text) || "";
        Promise.all([uploadShot(st.front, "front"), uploadShot(st.back, "back")]).then(function (p) {
          o.front_path = p[0]; o.back_path = p[1];
          return M.insert("card_leads", o);
        }).then(function () {
          try { localStorage.setItem("mh_card_event", o.event || ""); } catch (e) {} lastEvent = o.event || "";
          M.toast("Lead saved."); return loadLeads().then(start);
        }).catch(function (e) { $("sc-err").textContent = M.msg(e); b.disabled = false; b.innerHTML = "✔ Approve &amp; save lead"; });
      };
    }
  }

  /* ======================= Leads tab ======================= */
  var COLS = [
    { key: "lead_no", label: "No." },
    { key: "company", label: "Company", fmt: function (r) { return "<b>" + esc(r.company) + "</b>" + (r.products ? '<div class="hint">' + esc(r.products.slice(0, 70)) + "</div>" : ""); }, text: function (r) { return r.company; } },
    { key: "contact_name", label: "Person", fmt: function (r) { return esc(r.contact_name) + (r.designation ? '<div class="hint">' + esc(r.designation) + "</div>" : ""); }, text: function (r) { return r.contact_name; } },
    { key: "mobiles", label: "Mobile", fmt: function (r) { return (r.mobiles || []).map(function (x) { return '<a href="tel:' + esc(x.replace(/[^\d+]/g, "")) + '">' + esc(x) + "</a>"; }).join("<br>"); }, text: function (r) { return (r.mobiles || []).join(", "); }, sort: function (r) { return firstOf(r.mobiles); } },
    { key: "emails", label: "Email", fmt: function (r) { return (r.emails || []).map(esc).join("<br>"); }, text: function (r) { return (r.emails || []).join(", "); }, sort: function (r) { return firstOf(r.emails); } },
    { key: "city", label: "City" },
    { key: "event", label: "Where met" },
    { key: "lead_status", label: "Status", fmt: function (r) { return M.pill(r.lead_status, { New: "info", Interested: "ok", Converted: "ok", "Not interested": "bad", Contacted: "warn" }[r.lead_status]); } },
    { key: "mail", label: "Mail", fmt: function (r) { return mailPill(mailStatus(r)); }, text: function (r) { return mailStatus(r); }, sort: function (r) { return mailStatus(r); } },
    { key: "created_at", label: "Added", fmt: function (r) { return esc(M.fmtDate(r.created_at)) + '<div class="hint">' + esc(r.created_by) + "</div>"; }, text: function (r) { return M.fmtDate(r.created_at); }, sort: function (r) { return r.created_at; } }];
  var EXPORT = [["lead_no", "Lead No."], ["company", "Company"], ["contact_name", "Person"], ["designation", "Designation"], ["mobiles", "Mobile"], ["phones", "Office phone"],
    ["emails", "Email"], ["website", "Website"], ["address", "Address"], ["city", "City"], ["state", "State"], ["country", "Country"], ["pincode", "Pincode"], ["gst", "GST"],
    ["products", "Business / products"], ["event", "Where met"], ["lead_status", "Lead status"], ["mail", "Mail status"], ["notes", "Notes"], ["created_by", "Added by"], ["created_at", "Added on"]]
    .map(function (c) {
      return { key: c[0], label: c[1], text: function (r) {
        if (c[0] === "mail") return mailStatus(r);
        if (c[0] === "created_at") return M.fmtDateTime(r.created_at);
        var v = r[c[0]]; return Array.isArray(v) ? v.join(", ") : (v == null ? "" : v);
      } };
    });
  function csv(rows) {
    var q = function (v) { v = String(v == null ? "" : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [EXPORT.map(function (c) { return q(c.label); }).join(",")].concat(rows.map(function (r) { return EXPORT.map(function (c) { return q(c.text(r)); }).join(","); }));
    return new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  }
  var leadsCtx = { reload: function () {} };
  function leadsTab(el) {
    var w = canWrite("leads");
    return loadLogs().then(function () {
      return M.crud(el, {
        title: "Leads", table: "card_leads", exportName: "Card-Leads", load: function () { return Promise.all([loadLeads(), loadLogs()]).then(function () { return leads; }); },
        canAdd: false, canEdit: w, canDelete: A.canDelete(),
        search: function (r) { return [r.lead_no, r.company, r.contact_name, r.designation, r.city, r.event, r.products, r.notes, r.website].concat(r.emails, r.mobiles, r.phones).join(" "); },
        filters: [
          { key: "lead_status", label: "Status", options: LEAD_ST },
          { key: "mail", label: "Mail", options: ["Not sent", "Sent", "In process", "Failed", "No email"], match: function (r, v) { return mailStatus(r) === v; } },
          { key: "event", label: "Where met", options: function (l) { return M.uniq(l.map(function (r) { return r.event; })); } },
          { key: "city", label: "City", options: function (l) { return M.uniq(l.map(function (r) { return r.city; })); } },
          { key: "created_by", label: "Added by", options: function (l) { return M.uniq(l.map(function (r) { return r.created_by; })); } },
          { key: "created_at", label: "Month", options: function (l) { return M.uniq(l.map(function (r) { return String(r.created_at).slice(0, 7); })).reverse(); }, match: function (r, v) { return String(r.created_at).slice(0, 7) === v; } }],
        columns: COLS, exportCols: EXPORT,
        summary: function (l) {
          return '<p class="summary"><b>' + l.length + "</b> lead(s) &middot; with email <b>" + l.filter(function (r) { return (r.emails || []).length; }).length +
            "</b> &middot; mailed <b>" + l.filter(function (r) { return mailStatus(r) === "Sent"; }).length + "</b></p>";
        },
        toolbar: function (tb, ctx) {
          tb.innerHTML = '<button class="btn" id="ld-csv">⬇ CSV</button> ' + (canWrite("scan") ? '<button class="btn" id="ld-add">✎ Add manually</button> <button class="btn pri" id="ld-scan">📷 Scan card</button> ' : "");
          $("ld-csv").onclick = function () { M.saveBlob(csv(ctx.filtered), "Card-Leads-" + M.today() + ".csv"); };
          if ($("ld-scan")) { $("ld-scan").onclick = function () { A.go("scan"); }; $("ld-add").onclick = function () { editLead(null); }; }
        },
        on: { view: function (r) { viewLead(r); }, edit: function (r) { editLead(r); } }
      }).then(function (c) { leadsCtx = c; });
    });
  }
  function viewLead(r) {
    var rows = [["Lead No.", r.lead_no], ["Company", r.company], ["Person", r.contact_name], ["Designation", r.designation], ["Mobile", (r.mobiles || []).join(", ")],
      ["Office phone", (r.phones || []).join(", ")], ["Email", (r.emails || []).join(", ")], ["Website", r.website], ["Address", r.address],
      ["City / State", [r.city, r.state, r.pincode].filter(Boolean).join(", ")], ["Country", r.country], ["GST", r.gst], ["Business / products", r.products],
      ["Where met", r.event], ["Lead status", r.lead_status], ["Notes", r.notes], ["Added", M.fmtDateTime(r.created_at) + " by " + r.created_by]];
    var hist = logs.filter(function (x) { return x.lead_id === r.id; });
    M.openModal("<h2>" + esc(r.company || r.contact_name) + "</h2><div class=\"sub\">" + esc(r.lead_no) + " &middot; " + mailPill(mailStatus(r)) + '</div><div class="shots" id="lv-ph"></div>' +
      '<dl class="view">' + rows.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1] || "") + "</dd>"; }).join("") + "</dl>" +
      (r.raw_text ? '<details><summary class="hint">Text read from the card</summary><p class="hint">' + esc(r.raw_text) + "</p></details>" : "") +
      '<h3 style="margin:14px 0 4px">Emails sent</h3><div id="lv-mail"></div>' +
      '<div class="foot">' + (canWrite("leads") ? '<button class="btn" id="lv-edit">Edit</button>' : "") + '<button class="btn pri" id="lv-close">Close</button></div>', { wide: true, noFocus: true });
    M.table($("lv-mail"), { columns: [{ key: "created_at", label: "When", fmt: function (x) { return esc(M.fmtDateTime(x.sent_at || x.created_at)); } }, { key: "subject", label: "Subject" },
      { key: "status", label: "Status", fmt: function (x) { return mailPill(x.status === "Queued" || x.status === "Sending" ? "In process" : x.status) + (x.error ? '<div class="hint">' + esc(x.error) + "</div>" : ""); } }],
      rows: hist, empty: "No email sent yet." });
    signed([r.front_path, r.back_path]).then(function (u) {
      var h = [[r.front_path, "Front"], [r.back_path, "Back"]].filter(function (x) { return x[0] && u[x[0]]; })
        .map(function (x) { return '<figure><img src="' + esc(u[x[0]]) + '" data-full="' + esc(u[x[0]]) + '" alt=""><figcaption>' + x[1] + "</figcaption></figure>"; }).join("");
      if ($("lv-ph")) $("lv-ph").innerHTML = h;
    }).catch(function () {});
    $("lv-close").onclick = M.closeModal;
    if ($("lv-edit")) $("lv-edit").onclick = function () { editLead(r); };
  }
  function editLead(r) {
    M.openModal("<h2>" + (r ? "Edit lead " + esc(r.lead_no) : "Add lead") + '</h2><div id="le-form">' + leadFormHtml(r || { lead_status: "New" }) + '</div><div id="le-dup"></div>' +
      '<div class="err" id="mh-merr"></div><div class="foot"><button class="btn" id="mh-cancel">Cancel</button><button class="btn pri" id="mh-ok">Save</button></div>', { wide: true });
    $("mh-cancel").onclick = M.closeModal;
    placeWire($("le-form"));
    $("mh-ok").onclick = function () {
      var b = this, o;
      try { o = readLeadForm($("le-form")); } catch (e) { $("mh-merr").textContent = M.msg(e); return; }
      var d = duplicates(o, r && r.id);
      if (d.length && !b.dataset.ok) { $("le-dup").innerHTML = '<div class="dup">⚠ Already in leads: ' + d.slice(0, 3).map(function (l) { return esc(l.lead_no + " " + (l.company || l.contact_name)); }).join(", ") + ". Click Save again to save anyway.</div>"; b.dataset.ok = "1"; return; }
      b.disabled = true;
      (r ? M.update("card_leads", r.id, o) : M.insert("card_leads", o)).then(function () { M.closeModal(); M.toast("Saved."); return leadsCtx.reload(); })
        .catch(function (e) { $("mh-merr").textContent = M.msg(e); b.disabled = false; });
    };
  }

  /* ======================= Send Mail tab ======================= */
  function mailTab(el) {
    var w = canWrite("mail"), cur = null, accounts = [], files = [], picked = {};
    return Promise.all([loadSetup(), loadDrafts(), loadLeads(), loadLogs(), loadAccounts().catch(function () { return []; })]).then(function (r) {
      accounts = r[4];
      el.innerHTML = (setup.accounts ? "" : '<div class="setup">No email account is set up yet. An admin can add one (email ID + app password) in <b>Administration &gt; Integrations</b>. You can still write drafts.</div>') +
        '<div class="mailgrid"><div class="card"><div class="bar"><h3 style="margin:0">Drafts</h3><span class="grow"></span>' + (w ? '<button class="btn pri sm" id="ml-new">+ New draft</button>' : "") + '</div><div class="dlist" id="ml-list"></div></div>' +
        '<div class="card ed" id="ml-ed"></div></div>' +
        '<div class="card gap"><h3>Send mail</h3><div class="steps"><div class="step"><b>Draft</b><select id="sd-draft"></select></div>' +
        '<div class="step"><b>Send from</b><select id="sd-acc">' + (accounts.length ? accounts.map(function (a) { return '<option value="' + a.id + '"' + (a.is_default ? " selected" : "") + ">" + esc(a.label + " <" + a.email + ">") + "</option>"; }).join("") : '<option value="">No email account set up</option>') + "</select></div>" +
        '<div class="step"><b>Choose leads</b><input type="search" id="sd-q" placeholder="Search…"><select id="sd-ev"><option value="">Where met: all</option>' +
        M.uniq(leads.map(function (l) { return l.event; })).map(function (x) { return "<option>" + esc(x) + "</option>"; }).join("") + '</select><select id="sd-st"><option value="">Status: all</option>' +
        LEAD_ST.map(function (s) { return "<option>" + s + "</option>"; }).join("") + '</select><label class="hint"><input type="checkbox" id="sd-hide" checked> hide leads that already got this draft</label></div></div>' +
        '<div class="pick" id="sd-pick"></div><div class="bar" style="margin-top:10px"><span id="sd-count" class="hint"></span><span class="grow"></span>' +
        (w ? '<button class="btn pri bigbtn" id="sd-go">✉ Send mail</button>' : "") + '</div><div id="sd-prog"></div></div>';
      drawList(); edit(drafts[0] || null); fillDraftSel(); drawPick();
      if (w) $("ml-new").onclick = function () { edit(null); };
      ["sd-q", "sd-ev", "sd-st", "sd-hide", "sd-draft"].forEach(function (id) { $(id).addEventListener(id === "sd-q" ? "input" : "change", drawPick); });
      if (w) $("sd-go").onclick = send;
    });

    function drawList() {
      $("ml-list").innerHTML = drafts.length ? drafts.map(function (d, i) {
        return '<div class="d' + (cur && cur.id === d.id ? " on" : "") + '" data-i="' + i + '"><b>' + esc(d.name) + "</b><span>" + esc(d.subject || "(no subject)") + "</span>" +
          ((d.attachments || []).length ? "<span> &middot; 📎 " + d.attachments.length + "</span>" : "") + "</div>";
      }).join("") : '<div class="empty">No drafts yet.</div>';
      $("ml-list").onclick = function (e) { var d = e.target.closest(".d"); if (d) edit(drafts[+d.dataset.i]); };
    }
    function fillDraftSel() {
      var v = $("sd-draft").value;
      $("sd-draft").innerHTML = drafts.length ? drafts.map(function (d) { return '<option value="' + d.id + '">' + esc(d.name) + "</option>"; }).join("") : '<option value="">Save a draft first</option>';
      if (v && drafts.some(function (d) { return d.id === v; })) $("sd-draft").value = v;
    }
    function edit(d) {
      cur = d; files = d ? (d.attachments || []).slice() : [];
      if ($("ml-list")) drawList();
      var ro = !w ? " disabled" : "";
      $("ml-ed").innerHTML = (w ? '<div class="ai"><b>✨ Write with AI</b> <span class="hint">Say in your own words (English / Gujarati / Hindi) what the email should say.</span>' +
        '<textarea id="ai-in" placeholder="e.g. Thank them for visiting our stall at the exhibition, introduce our PCB test fixtures and ask for a meeting next week"></textarea>' +
        '<div class="bar" style="margin:6px 0 0"><button class="btn pri" id="ai-go"' + (setup.ai ? "" : " disabled") + ">✨ Write draft</button>" +
        (setup.ai ? '<span class="hint">AI fills the subject and message below. Check it, then Save.</span>' : '<span class="hint">AI is off: the OpenAI key is not set in Administration &gt; Integrations.</span>') + '</div><div class="err" id="ai-err"></div></div>' : "") +
        '<label class="f">Draft name</label><input type="text" id="ed-name" value="' + esc(d ? d.name : "") + '" placeholder="e.g. Exhibition follow-up"' + ro + ">" +
        '<label class="f">Subject</label><input type="text" id="ed-subj" value="' + esc(d ? d.subject : "") + '"' + ro + ">" +
        '<label class="f">Message <span class="hint">- {{name}} and {{company}} are replaced with each lead\'s name and company</span></label><textarea id="ed-body"' + ro + ">" + esc(d ? d.body : "") + "</textarea>" +
        '<label class="f">Attachments (up to 10 MB each)</label><div class="files" id="ed-files"></div>' +
        (w ? '<label class="btn sm" style="cursor:pointer">📎 Attach file<input type="file" id="ed-file" multiple class="hide"></label>' : "") +
        '<div class="err" id="ed-err"></div><div class="bar" style="margin-top:10px"><span class="grow"></span>' +
        (w && d ? '<button class="btn bad" id="ed-del">Delete</button><button class="btn" id="ed-copy">Copy</button>' : "") + (w ? '<button class="btn pri" id="ed-save">Save draft</button>' : "") + "</div>";
      drawFiles();
      if (!w) return;
      $("ed-file").onchange = function () {
        var list = Array.prototype.slice.call(this.files); this.value = "";
        var big = list.filter(function (f) { return f.size > 10 * 1024 * 1024; });
        if (big.length) { M.toast(big[0].name + " is larger than 10 MB.", true); return; }
        $("ed-err").textContent = "Uploading…";
        Promise.all(list.map(function (f) {
          var path = M.today().slice(0, 7) + "/" + uid() + "/" + f.name.replace(/[^\w.\- ]+/g, "_");
          return M.sb.storage.from(FILE_BUCKET).upload(path, f, { contentType: f.type || "application/octet-stream", upsert: false })
            .then(function (r) { if (r.error) throw r.error; files.push({ path: path, name: f.name, size: f.size, type: f.type || "" }); });
        })).then(function () { $("ed-err").textContent = ""; drawFiles(); }).catch(function (e) { $("ed-err").textContent = M.msg(e); drawFiles(); });
      };
      $("ai-go").onclick = function () {
        var b = this, ins = $("ai-in").value.trim();
        if (!ins) { $("ai-err").textContent = "Write what the email should say."; return; }
        b.disabled = true; b.textContent = "Writing…"; $("ai-err").textContent = "";
        fn("cards-ai", { action: "draft", instruction: ins, subject: $("ed-subj").value, body: $("ed-body").value }).then(function (r) {
          if (r.subject) $("ed-subj").value = r.subject;
          $("ed-body").value = r.body || ""; if (!$("ed-name").value.trim()) $("ed-name").value = (r.subject || "AI draft").slice(0, 60);
          M.toast("Draft written. Check it and click Save.");
        }).catch(function (e) { $("ai-err").textContent = M.msg(e); }).then(function () { b.disabled = false; b.textContent = "✨ Write draft"; });
      };
      $("ed-save").onclick = function () {
        var o = { name: $("ed-name").value.trim(), subject: $("ed-subj").value.trim(), body: $("ed-body").value, attachments: files };
        if (!o.name) { $("ed-err").textContent = "Give the draft a name."; return; }
        if (!o.subject) { $("ed-err").textContent = "Write a subject."; return; }
        if (!o.body.trim()) { $("ed-err").textContent = "Write the message."; return; }
        var b = this; b.disabled = true;
        (cur ? M.update("card_drafts", cur.id, o).then(function () { return cur.id; })
          : M.sb.from("card_drafts").insert(o).select("id").single().then(function (r) { if (r.error) throw r.error; return r.data.id; }))
          .then(function (id) { M.toast("Draft saved."); return loadDrafts().then(function () { edit(drafts.filter(function (x) { return x.id === id; })[0] || null); fillDraftSel(); $("sd-draft").value = id; drawPick(); }); })
          .catch(function (e) { $("ed-err").textContent = M.msg(e); b.disabled = false; });
      };
      if ($("ed-del")) $("ed-del").onclick = function () {
        if (!confirm("Delete the draft \"" + cur.name + "\"?")) return;
        M.remove("card_drafts", cur.id).then(function () { M.toast("Deleted."); return loadDrafts(); }).then(function () { edit(drafts[0] || null); fillDraftSel(); drawPick(); }).catch(function (e) { M.toast(M.msg(e), true); });
      };
      if ($("ed-copy")) $("ed-copy").onclick = function () { var c = Object.assign({}, cur); delete c.id; c.name = cur.name + " (copy)"; edit(null); $("ed-name").value = c.name; $("ed-subj").value = c.subject; $("ed-body").value = c.body; files = (c.attachments || []).slice(); drawFiles(); };
    }
    function drawFiles() {
      $("ed-files").innerHTML = files.length ? files.map(function (f, i) { return "<span>📎 " + esc(f.name) + " (" + Math.max(1, Math.round(f.size / 1024)) + " KB)" + (w ? '<button data-i="' + i + '" title="Remove">×</button>' : "") + "</span>"; }).join("") : '<span class="hint" style="border:0;background:none">No attachments</span>';
      $("ed-files").onclick = function (e) { var b = e.target.closest("button[data-i]"); if (b) { files.splice(+b.dataset.i, 1); drawFiles(); } };
    }
    function pickList() {
      var q = $("sd-q").value.trim().toLowerCase(), ev = $("sd-ev").value, st = $("sd-st").value, hide = $("sd-hide").checked, did = $("sd-draft").value;
      var got = {}; if (hide && did) logs.forEach(function (x) { if (x.draft_id === did && (x.status === "Sent" || x.status === "Queued" || x.status === "Sending")) got[x.lead_id] = 1; });
      return leads.filter(function (l) {
        if (ev && l.event !== ev) return false; if (st && l.lead_status !== st) return false; if (got[l.id]) return false;
        return !q || [l.lead_no, l.company, l.contact_name, l.city, l.products].concat(l.emails).join(" ").toLowerCase().indexOf(q) >= 0;
      });
    }
    function drawPick() {
      var list = pickList();
      $("sd-pick").innerHTML = '<table><thead><tr><th><input type="checkbox" id="sd-all" title="Select all with email"></th><th>No.</th><th>Company</th><th>Person</th><th>Email</th><th>Where met</th><th>Mail</th></tr></thead><tbody>' +
        (list.length ? list.map(function (l) {
          var has = (l.emails || []).length;
          return '<tr class="' + (has ? "" : "off") + '"><td><input type="checkbox" data-id="' + l.id + '"' + (has ? "" : " disabled") + (picked[l.id] && has ? " checked" : "") + "></td><td>" + esc(l.lead_no) + "</td><td>" + esc(l.company) + "</td><td>" + esc(l.contact_name) +
            "</td><td>" + (has ? esc(l.emails.join(", ")) : '<span class="hint">no email ID</span>') + "</td><td>" + esc(l.event) + "</td><td>" + mailPill(mailStatus(l)) + "</td></tr>";
        }).join("") : '<tr><td colspan="7" class="empty">No leads match.</td></tr>') + "</tbody></table>";
      $("sd-all").onchange = function () { var on = this.checked; list.forEach(function (l) { if ((l.emails || []).length) { if (on) picked[l.id] = 1; else delete picked[l.id]; } }); drawPick(); };
      $("sd-pick").onchange = function (e) { var c = e.target.closest("input[data-id]"); if (!c) return; if (c.checked) picked[c.dataset.id] = 1; else delete picked[c.dataset.id]; count(); };
      count();
    }
    function count() {
      var vis = pickList().filter(function (l) { return picked[l.id]; });
      $("sd-count").innerHTML = "<b>" + vis.length + "</b> lead(s) selected";
      if ($("sd-all")) $("sd-all").checked = vis.length > 0 && vis.length === pickList().filter(function (l) { return (l.emails || []).length; }).length;
    }
    async function send() {
      var did = $("sd-draft").value, acc = $("sd-acc").value;
      var sel = pickList().filter(function (l) { return picked[l.id] && (l.emails || []).length; });
      if (!did) { M.toast("Save and choose a draft first.", true); return; }
      if (!acc) { M.toast("No email account is set up. Ask an admin (Administration > Integrations).", true); return; }
      if (!sel.length) { M.toast("Tick the leads to send to.", true); return; }
      var d = drafts.filter(function (x) { return x.id === did; })[0];
      if (!confirm("Send \"" + d.subject + "\" to " + sel.length + " lead(s) now?")) return;
      var b = $("sd-go"); b.disabled = true;
      var batch = uid(), done = 0, ok = 0, bad = 0;
      $("sd-prog").innerHTML = '<div class="progress"><div id="sd-bar"></div></div><div class="hint" id="sd-ptxt">Preparing…</div>';
      try {
        await M.insert("card_mail_log", sel.map(function (l) { return { batch_id: batch, lead_id: l.id, draft_id: did, account_id: acc }; }));
        var q = await M.sb.from("card_mail_log").select("id, status").eq("batch_id", batch);
        if (q.error) throw q.error;
        var ids = q.data.filter(function (x) { return x.status === "Queued"; }).map(function (x) { return x.id; });
        for (var i = 0; i < ids.length; i += 10) {
          var part = ids.slice(i, i + 10);
          try {
            var r = await fn("cards-mail", { action: "send", log_ids: part });
            (r.results || []).forEach(function (x) { if (x.status === "Sent") ok++; else bad++; });
          } catch (e) { bad += part.length; $("sd-ptxt").textContent = M.msg(e); }
          done += part.length;
          $("sd-bar").style.width = Math.round(done / ids.length * 100) + "%";
          $("sd-ptxt").textContent = "Sent " + ok + " of " + ids.length + (bad ? " · failed " + bad : "") + "…";
        }
        $("sd-ptxt").innerHTML = "Done: <b>" + ok + "</b> sent" + (bad ? ", <b>" + bad + "</b> failed (see Mail Report to retry)" : "") + ".";
        M.toast(ok + " mail(s) sent." + (bad ? " " + bad + " failed." : ""), !!bad);
        picked = {};
      } catch (e) { $("sd-ptxt").textContent = M.msg(e); }
      b.disabled = false;
      await loadLogs(); drawPick();
    }
  }

  /* ======================= Mail Report tab ======================= */
  function reportTab(el) {
    return Promise.all([loadLeads(), loadLogs(), loadDrafts()]).then(function () {
      var stale = Date.now() - 2 * 60000;
      var inproc = function (x) { return x.status === "Queued" || x.status === "Sending"; };
      var byLead = leads.map(function (l) { return mailStatus(l); });
      var c = function (s) { return byLead.filter(function (x) { return x === s; }).length; };
      el.innerHTML = '<div id="rp-k"></div><div class="grid"><div class="card"><h3>Leads by mail status</h3><div id="rp-pie"></div></div>' +
        '<div class="card"><h3>Mails by draft</h3><div id="rp-dr"></div></div></div>' +
        '<div class="card gap"><div class="bar"><h3 style="margin:0">Mail log</h3><span class="grow"></span>' + (canWrite("mail") ? '<button class="btn" id="rp-retry">↻ Retry failed / stuck</button>' : "") + '</div><div id="rp-log"></div></div>' +
        '<div class="grid gap"><div class="card"><h3>Leads without an email ID</h3><div id="rp-noem"></div></div><div class="card"><h3>Leads not mailed yet</h3><div id="rp-not"></div></div></div>';
      M.counts("rp-k", [{ label: "Sent", value: c("Sent"), cls: "g2" }, { label: "Not sent yet", value: c("Not sent"), cls: "g1" }, { label: "In process", value: c("In process"), cls: "g3" },
        { label: "Failed", value: c("Failed"), cls: "g4" }, { label: "No email ID", value: c("No email"), cls: "g6" }, { label: "Total leads", value: leads.length, cls: "g5" }]);
      M.pie("rp-pie", ["Sent", "Not sent", "In process", "Failed", "No email"].map(function (s) { return { label: s === "Not sent" ? "Not sent yet" : s === "No email" ? "No email ID" : s, value: c(s) }; }).filter(function (x) { return x.value; }),
        { donut: true, centerLabel: "leads", colors: { "Sent": "#16a34a", "Not sent yet": "#94a3b8", "In process": "#f59e0b", "Failed": "#dc2626", "No email ID": "#7c3aed" } });
      var dn = {}; drafts.forEach(function (d) { dn[d.id] = d.name; });
      M.bars("rp-dr", M.groupSum(logs.filter(function (x) { return x.status === "Sent"; }), function (x) { return dn[x.draft_id] || x.subject || "(deleted draft)"; }));
      M.crud($("rp-log"), {
        title: "Mail log", table: "card_mail_log", exportName: "Mail-Report", load: function () { return loadLogs(); }, canAdd: false, canEdit: false, canDelete: A.canDelete(),
        search: function (r) { return [r.lead_no, r.lead_name, r.company, r.subject, r.error].concat(r.to_emails).join(" "); },
        filters: [{ key: "status", label: "Status", options: ["Sent", "Failed", "In process", "No email"], match: function (r, v) { return v === "In process" ? inproc(r) : r.status === v; } },
          { key: "draft_id", label: "Draft", options: function (l) { return M.uniq(l.map(function (r) { return dn[r.draft_id] || r.subject; })); }, match: function (r, v) { return (dn[r.draft_id] || r.subject) === v; } },
          { key: "created_by", label: "Sent by", options: function (l) { return M.uniq(l.map(function (r) { return r.created_by; })); } },
          { key: "created_at", label: "Date", options: function (l) { return M.uniq(l.map(function (r) { return String(r.created_at).slice(0, 10); })).reverse(); }, match: function (r, v) { return String(r.created_at).slice(0, 10) === v; } }],
        columns: [{ key: "created_at", label: "When", fmt: function (r) { return esc(M.fmtDateTime(r.sent_at || r.created_at)); }, text: function (r) { return M.fmtDateTime(r.sent_at || r.created_at); }, sort: function (r) { return r.created_at; } },
          { key: "lead_no", label: "Lead" }, { key: "company", label: "Company" }, { key: "lead_name", label: "Person" },
          { key: "to_emails", label: "To", fmt: function (r) { return esc((r.to_emails || []).join(", ")); }, text: function (r) { return (r.to_emails || []).join(", "); } },
          { key: "subject", label: "Subject" },
          { key: "status", label: "Status", fmt: function (r) { return mailPill(inproc(r) ? "In process" : r.status) + (r.error ? '<div class="hint">' + esc(r.error) + "</div>" : ""); }, text: function (r) { return (inproc(r) ? "In process" : r.status) + (r.error ? " - " + r.error : ""); } },
          { key: "created_by", label: "Sent by" }]
      });
      var mini = function (id, rows) {
        M.table($(id), { columns: [{ key: "lead_no", label: "No." }, { key: "company", label: "Company" }, { key: "contact_name", label: "Person" },
          { key: "mobiles", label: "Mobile", fmt: function (r) { return esc(firstOf(r.mobiles)); } }, { key: "event", label: "Where met" }], rows: rows, empty: "None." });
      };
      mini("rp-noem", leads.filter(function (l) { return !(l.emails || []).length; }));
      mini("rp-not", leads.filter(function (l) { return mailStatus(l) === "Not sent"; }));
      if ($("rp-retry")) $("rp-retry").onclick = async function () {
        var ids = logs.filter(function (x) { return x.status === "Failed" || (inproc(x) && new Date(x.updated_at).getTime() < stale); }).map(function (x) { return x.id; });
        if (!ids.length) { M.toast("Nothing to retry."); return; }
        if (!confirm("Try sending " + ids.length + " mail(s) again?")) return;
        var b = this, ok = 0; b.disabled = true;
        for (var i = 0; i < ids.length; i += 10) {
          try { var r = await fn("cards-mail", { action: "send", log_ids: ids.slice(i, i + 10) }); (r.results || []).forEach(function (x) { if (x.status === "Sent") ok++; }); }
          catch (e) { M.toast(M.msg(e), true); break; }
        }
        M.toast(ok + " sent on retry."); b.disabled = false; reportTab(el);
      };
    });
  }

  A.start({
    module: "cards", title: "Card Scanner",
    tabs: [
      { key: "scan", label: "📷 Scan Card", render: scanTab },
      { key: "leads", label: "Leads", render: leadsTab },
      { key: "mail", label: "✉ Send Mail", render: mailTab },
      { key: "reports", label: "Mail Report", render: reportTab }]
  });
})();
