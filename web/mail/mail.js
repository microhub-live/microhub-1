/* Mail Management with AI: inbox / sent / drafts, AI assistant chat, AI-sorted categories,
   closing chance per conversation and a contacts sheet built from email signatures. */
(function () {
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var CATS = [
    ["Lead / Enquiry", "#4f46e5"], ["Quotation request", "#0891b2"], ["Purchase order", "#16a34a"], ["Service / Support", "#f59e0b"],
    ["Payment / Accounts", "#db2777"], ["Vendor / Supplier", "#7c3aed"], ["Internal", "#64748b"], ["Other", "#94a3b8"]];
  var CAT_COLOR = {}; CATS.forEach(function (c) { CAT_COLOR[c[0]] = c[1]; });
  var SALES = ["Lead / Enquiry", "Quotation request", "Purchase order", "Service / Support"];
  var LIGHT = "id, account_id, folder, uid, message_id, thread_key, from_email, from_name, to_emails, cc_emails, subject, sent_at, snippet, attachments, is_read, starred, done, ai_status, category, summary, lead_score, next_action, contact, sent_by";
  var S = { rows: [], drafts: [], accounts: [], setup: { ai: false, accounts: [], pending: 0 }, folder: "inbox", acc: "", q: "", cat: "Lead / Enquiry", hideDone: true, focus: null, syncing: false, synced: false };
  var chat = []; try { chat = JSON.parse(sessionStorage.getItem("mh_mail_chat") || "[]"); } catch (e) { chat = []; }
  function saveChat() { try { sessionStorage.setItem("mh_mail_chat", JSON.stringify(chat.slice(-30))); } catch (e) {} }
  var canSend = function () { return A.canWrite() && A.hasTab("mailbox"); };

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
  function loadSetup() { return M.rpc("mail_setup").then(function (s) { if (s) S.setup = s; return s; }).catch(function () { return S.setup; }); }
  function loadRows() {
    var q = M.sb.from("mail_messages").select(LIGHT).order("sent_at", { ascending: false }).limit(1500);
    return q.then(function (r) { if (r.error) throw r.error; S.rows = r.data || []; return S.rows; });
  }
  function loadDrafts() { return M.all("mail_compose", { order: "updated_at", asc: false }).then(function (r) { S.drafts = r; return r; }).catch(function () { S.drafts = []; return []; }); }
  function loadAccounts() {
    return M.sb.from("mail_accounts").select("id, label, email, from_name, is_default, active, removed, pass_set").order("label").then(function (r) {
      S.accounts = (r.data || []).filter(function (a) { return a.active && !a.removed && a.pass_set; }); return S.accounts;
    });
  }
  function when(d) {
    if (!d) return ""; var t = new Date(d), now = new Date();
    if (t.toDateString() === now.toDateString()) return t.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    return t.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) + (t.getFullYear() !== now.getFullYear() ? " " + t.getFullYear() : "");
  }
  function scorePill(s) { if (s == null) return ""; var k = s >= 70 ? "s-hot" : s >= 40 ? "s-warm" : "s-cold"; return '<span class="score ' + k + '" title="AI closing chance">' + s + "%</span>"; }
  function catPill(c) { return c ? '<span class="cat" style="background:' + (CAT_COLOR[c] || "#94a3b8") + '22;color:' + (CAT_COLOR[c] || "#64748b") + '">' + esc(c) + "</span>" : ""; }
  function who(m) { return m.folder === "sent" ? "To: " + (m.to_emails || []).join(", ") : (m.from_name || m.from_email); }
  function md(t) {
    var lines = esc(t).split("\n"), out = [], i = 0, inl = function (s) { return s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"); };
    while (i < lines.length) {
      if (/^\s*\|.*\|\s*$/.test(lines[i])) {
        var rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i]); i++; }
        rows = rows.filter(function (r) { return !/^\s*\|[\s:\-|]+\|\s*$/.test(r); });
        out.push("<table>" + rows.map(function (r, k) { return "<tr>" + r.trim().replace(/^\||\|$/g, "").split("|").map(function (c) { return (k ? "<td>" : "<th>") + inl(c.trim()) + (k ? "</td>" : "</th>"); }).join("") + "</tr>"; }).join("") + "</table>");
        continue;
      }
      if (/^\s*([-*•]|\d+\.)\s+/.test(lines[i])) {
        var it = []; while (i < lines.length && /^\s*([-*•]|\d+\.)\s+/.test(lines[i])) { it.push(lines[i].replace(/^\s*([-*•]|\d+\.)\s+/, "")); i++; }
        out.push("<ul>" + it.map(function (x) { return "<li>" + inl(x) + "</li>"; }).join("") + "</ul>"); continue;
      }
      out.push(lines[i].trim() ? "<p>" + inl(lines[i]).replace(/^#{1,4}\s*/, "") + "</p>" : ""); i++;
    }
    return out.join("");
  }
  function uid() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2); }

  /* ======================= sync + AI sorting ======================= */
  var redraw = function () {};
  async function sync(manual) {
    if (S.syncing) return; S.syncing = true;
    var st = function (t) { if ($("mx-status")) $("mx-status").textContent = t; };
    try {
      if (!S.setup.accounts.length) { st("No mailbox connected. An admin can add one in Administration > Integrations."); return; }
      st("Checking for new mail…");
      var errs = [];
      for (var i = 0; i < 8; i++) {
        var r = await fn("mailbox", { action: "sync" });
        (r.accounts || []).forEach(function (a) { if (a.error) errs.push(a.account + ": " + a.error); });
        await loadRows(); redraw();
        if (!r.more || errs.length) break;
        st("Downloading more mail…");
      }
      if (errs.length) { st("⚠ " + errs[0]); M.toast(errs[0], true); }
      if (S.setup.ai) {
        for (var k = 0; k < 30; k++) {
          var c = await fn("mail-ai", { action: "classify" });
          await loadRows(); redraw();
          if (!c.pending || !c.processed) break;
          st("AI is sorting mail… " + c.pending + " left");
        }
      }
      await loadSetup();
      if (!errs.length) st("Up to date · " + new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }));
      if (manual) M.toast("Mailbox updated.");
    } catch (e) { st("⚠ " + M.msg(e)); if (manual) M.toast(M.msg(e), true); }
    finally { S.syncing = false; S.synced = true; }
  }
  setInterval(function () { if (!document.hidden && A.cur === "mailbox") sync(false); }, 5 * 60000);

  /* ======================= Mailbox tab (3 panes) ======================= */
  function mailbox(el) {
    return Promise.all([loadSetup(), loadRows(), loadDrafts(), loadAccounts()]).then(function () {
      el.innerHTML = (S.setup.ai ? "" : '<div class="card" style="margin-bottom:10px;border-color:#f5c27a">AI sorting and the assistant are off: an admin must add the OpenAI key in Administration &gt; Integrations.</div>') +
        '<div class="mx">' +
        '<div class="pane"><div class="pane-h"><h3>📬 Mail</h3>' + (canSend() ? '<button class="btn pri sm" id="mx-new">✎ Compose</button>' : "") + '<button class="btn sm" id="mx-sync">↻ Sync</button></div>' +
        '<div class="status" style="padding:4px 12px" id="mx-status">' + (S.setup.accounts.length ? "" : "No mailbox connected yet.") + "</div>" +
        (S.setup.accounts.length > 1 ? '<div style="padding:0 10px"><select id="mx-acc" style="width:100%"><option value="">All mailboxes</option>' + S.setup.accounts.map(function (a) { return '<option value="' + a.id + '">' + esc(a.label + " <" + a.email + ">") + "</option>"; }).join("") + "</select></div>" : "") +
        '<div class="folders" id="mx-folders"></div><div class="search"><input type="search" id="mx-q" placeholder="Search mail…"></div><div class="pane-b ml" id="mx-list"></div></div>' +
        '<div class="pane"><div class="pane-h"><h3>✨ Mail Assistant</h3><button class="btn sm" id="ch-new" title="Start a new chat">↺ New chat</button></div><div id="ch-focus"></div>' +
        '<div class="chat" id="ch-log"></div><div class="chatf"><textarea id="ch-in" placeholder="Ask about your mails, get a summary, or say: write a reply to…"></textarea><button class="btn pri" id="ch-go">Send</button></div></div>' +
        '<div class="pane"><div class="pane-h"><h3>🗂 Sorted by AI</h3><label class="hint"><input type="checkbox" id="cx-hide"' + (S.hideDone ? " checked" : "") + "> hide done</label></div>" +
        '<div class="cats" id="cx-cats"></div><div class="pane-b ml" id="cx-list"></div></div></div>';
      if ($("mx-new")) $("mx-new").onclick = function () { compose({}); };
      $("mx-sync").onclick = function () { sync(true); };
      if ($("mx-acc")) $("mx-acc").onchange = function () { S.acc = this.value; drawAll(); };
      $("mx-q").oninput = function () { S.q = this.value.trim().toLowerCase(); drawList(); };
      $("cx-hide").onchange = function () { S.hideDone = this.checked; drawCats(); };
      $("ch-go").onclick = ask;
      $("ch-in").onkeydown = function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } };
      $("ch-new").onclick = function () { chat = []; S.focus = null; saveChat(); drawChat(); };
      redraw = drawAll; drawAll(); drawChat();
      if (!S.synced) sync(false);
    });
  }
  function base() { return S.rows.filter(function (m) { return !S.acc || m.account_id === S.acc; }); }
  function drawAll() { if (!$("mx-list")) return; drawFolders(); drawList(); drawCats(); }
  function drawFolders() {
    var b = base(), unread = b.filter(function (m) { return m.folder === "inbox" && !m.is_read; }).length;
    var f = [["inbox", "Inbox", unread], ["sent", "Sent", 0], ["drafts", "Drafts", S.drafts.length], ["starred", "★ Starred", 0]];
    $("mx-folders").innerHTML = f.map(function (x) { return '<button data-f="' + x[0] + '" class="' + (S.folder === x[0] ? "on" : "") + '">' + x[1] + (x[2] ? '<span class="n">' + x[2] + "</span>" : "") + "</button>"; }).join("");
    $("mx-folders").onclick = function (e) { var b2 = e.target.closest("button[data-f]"); if (b2) { S.folder = b2.dataset.f; drawFolders(); drawList(); } };
  }
  function itemHtml(m, showSummary) {
    return '<div class="it' + (m.folder === "inbox" && !m.is_read ? " unread" : "") + '" data-id="' + m.id + '"><div class="row1"><span class="fr">' + (m.starred ? "★ " : "") + esc(who(m)) + '</span><span class="dt">' + esc(when(m.sent_at)) + "</span></div>" +
      '<div class="sj">' + esc(m.subject || "(no subject)") + ((m.attachments || []).length ? " 📎" : "") + "</div>" +
      '<div class="sn">' + esc(showSummary && m.summary ? m.summary : m.snippet) + "</div>" +
      '<div class="tags">' + catPill(m.category) + scorePill(m.lead_score) + (m.done ? '<span class="cat">✔ done</span>' : "") + (m.ai_status === "pending" && m.folder === "inbox" ? '<span class="cat">sorting…</span>' : "") + "</div></div>";
  }
  function drawList() {
    var el = $("mx-list"); if (!el) return;
    if (S.folder === "drafts") {
      el.innerHTML = S.drafts.length ? S.drafts.map(function (d, i) {
        return '<div class="it" data-d="' + i + '"><div class="row1"><span class="fr">To: ' + esc((d.to_emails || []).join(", ") || "(no one yet)") + '</span><span class="dt">' + esc(when(d.updated_at)) + '</span></div><div class="sj">' + esc(d.subject || "(no subject)") + '</div><div class="sn">' + esc(String(d.body || "").slice(0, 140)) + "</div></div>";
      }).join("") : '<div class="empty" style="margin:10px">No drafts.</div>';
      el.onclick = function (e) { var it = e.target.closest(".it[data-d]"); if (it) { var d = S.drafts[+it.dataset.d]; compose({ draft: d }); } };
      return;
    }
    var l = base().filter(function (m) { return S.folder === "starred" ? m.starred : m.folder === S.folder; });
    if (S.q) l = l.filter(function (m) { return [m.subject, m.from_email, m.from_name, m.snippet, m.summary, m.category].concat(m.to_emails).join(" ").toLowerCase().indexOf(S.q) >= 0; });
    el.innerHTML = l.length ? l.slice(0, 300).map(function (m) { return itemHtml(m, false); }).join("") : '<div class="empty" style="margin:10px">' + (S.rows.length ? "No mail here." : "No mail yet. Press ↻ Sync.") + "</div>";
    el.onclick = function (e) { var it = e.target.closest(".it[data-id]"); if (it) openMail(it.dataset.id); };
  }
  function drawCats() {
    var inbox = base().filter(function (m) { return m.folder === "inbox" && (!S.hideDone || !m.done); });
    var list = [["Hot ≥ 60%", "#16a34a"]].concat(CATS).concat([["Not sorted yet", "#cbd5e1"]]);
    var pick = function (c) {
      if (c === "Hot ≥ 60%") return inbox.filter(function (m) { return m.lead_score >= 60; }).sort(function (a, b) { return b.lead_score - a.lead_score; });
      if (c === "Not sorted yet") return inbox.filter(function (m) { return !m.category; });
      return inbox.filter(function (m) { return m.category === c; });
    };
    $("cx-cats").innerHTML = list.map(function (c) {
      var n = pick(c[0]).length; if (c[0] === "Not sorted yet" && !n) return "";
      return '<button data-c="' + esc(c[0]) + '" class="' + (S.cat === c[0] ? "on" : "") + '"><span class="d" style="background:' + c[1] + '"></span>' + esc(c[0]) + '<span class="c">' + n + "</span></button>";
    }).join("");
    $("cx-cats").onclick = function (e) { var b = e.target.closest("button[data-c]"); if (b) { S.cat = b.dataset.c; drawCats(); } };
    var l = pick(S.cat);
    $("cx-list").innerHTML = l.length ? l.slice(0, 200).map(function (m) { return itemHtml(m, true); }).join("") : '<div class="empty" style="margin:10px">Nothing here.</div>';
    $("cx-list").onclick = function (e) { var it = e.target.closest(".it[data-id]"); if (it) openMail(it.dataset.id); };
  }

  /* ======================= reading a mail ======================= */
  async function openMail(id) {
    var r = await M.sb.from("mail_messages").select("*").eq("id", id).maybeSingle();
    if (r.error || !r.data) { M.toast(M.msg(r.error || "Mail not found."), true); return; }
    var m = r.data, acc = S.accounts.filter(function (a) { return a.id === m.account_id; })[0];
    if (m.folder === "inbox" && !m.is_read) { M.sb.from("mail_messages").update({ is_read: true }).eq("id", m.id).then(function () {}); var lm = S.rows.filter(function (x) { return x.id === m.id; })[0]; if (lm) lm.is_read = true; drawAll(); }
    var th = S.rows.filter(function (x) { return x.thread_key === m.thread_key && x.id !== m.id; }).sort(function (a, b) { return String(a.sent_at).localeCompare(String(b.sent_at)); });
    var c = m.contact || {}, cinfo = [c.name, c.designation, c.company, c.mobile || c.phone, c.website].filter(Boolean).join(" · ");
    var w = canSend();
    M.openModal("<h2>" + esc(m.subject || "(no subject)") + '</h2><div class="rd-meta"><b>' + esc(m.from_name || m.from_email) + "</b> &lt;" + esc(m.from_email) + "&gt; · " + esc(M.fmtDateTime(m.sent_at)) +
      '<br>To: ' + esc((m.to_emails || []).join(", ")) + ((m.cc_emails || []).length ? " · Cc: " + esc(m.cc_emails.join(", ")) : "") + (acc ? " · Mailbox: " + esc(acc.label) : "") + (m.sent_by ? " · sent by " + esc(m.sent_by) : "") + "</div>" +
      (m.folder === "inbox" ? '<div class="rd-h">' + (w ? '<select id="rd-cat">' + ['<option value="">Category…</option>'].concat(CATS.map(function (x) { return "<option" + (m.category === x[0] ? " selected" : "") + ">" + esc(x[0]) + "</option>"; })).join("") + "</select>" : catPill(m.category)) +
        '<span class="hint">Closing chance</span>' + (w ? '<input type="number" id="rd-score" min="0" max="100" style="width:80px" value="' + (m.lead_score == null ? "" : m.lead_score) + '"> %' : scorePill(m.lead_score)) +
        (w ? '<label class="hint"><input type="checkbox" id="rd-done"' + (m.done ? " checked" : "") + '> done</label><label class="hint"><input type="checkbox" id="rd-star"' + (m.starred ? " checked" : "") + "> ★ star</label>" : "") + "</div>" : "") +
      (m.summary || m.next_action || cinfo ? '<div class="ai-box">' + (m.summary ? "<b>✨ Summary:</b> " + esc(m.summary) : "") + (m.next_action ? "<br><b>Next step:</b> " + esc(m.next_action) : "") + (cinfo ? '<br><b>From signature:</b> ' + esc(cinfo) : "") + "</div>" : "") +
      '<div class="mbody">' + esc(m.body_text || m.snippet || "") + "</div>" +
      ((m.attachments || []).length ? '<div class="atts">' + m.attachments.map(function (a, i) { return '<button class="btn sm" data-att="' + i + '">📎 ' + esc(a.name) + (a.size ? " (" + Math.max(1, Math.round(a.size / 1024)) + " KB)" : "") + "</button>"; }).join("") + "</div>" : "") +
      (th.length ? '<h3 style="margin:12px 0 4px;font-size:14px">Conversation (' + (th.length + 1) + " mails)</h3><div class=\"thread\">" + th.map(function (t) { return '<div class="t" data-id="' + t.id + '"><b>' + esc(t.folder === "sent" ? "You" : t.from_name || t.from_email) + "</b> · " + esc(when(t.sent_at)) + " — " + esc(t.summary || t.snippet) + "</div>"; }).join("") + "</div>" : "") +
      '<div class="err" id="rd-err"></div><div class="foot" style="flex-wrap:wrap">' +
      '<button class="btn" id="rd-ask">💬 Ask assistant</button>' + (w ? '<button class="btn" id="rd-fwd">↪ Forward</button><button class="btn" id="rd-rep">↩ Reply</button><button class="btn pri" id="rd-ai">✨ AI reply</button>' : "") +
      '<button class="btn" id="rd-close">Close</button></div>', { wide: true, noFocus: true });
    $("rd-close").onclick = M.closeModal;
    $("rd-ask").onclick = function () { S.focus = { id: m.id, subject: m.subject }; M.closeModal(); if (A.cur !== "mailbox") A.go("mailbox"); setTimeout(function () { drawChat(); if ($("ch-in")) $("ch-in").focus(); }, 300); };
    document.querySelectorAll(".thread .t").forEach(function (t) { t.onclick = function () { openMail(t.dataset.id); }; });
    document.querySelectorAll("button[data-att]").forEach(function (b) {
      b.onclick = function () {
        var a = m.attachments[+b.dataset.att]; b.disabled = true;
        (a.path ? M.sb.storage.from("mail-files").download(a.path).then(function (r2) { if (r2.error) throw r2.error; return r2.data; })
          : fn("mailbox", { action: "attachment", message_id: m.id, part: a.part }))
          .then(function (blob) { M.saveBlob(blob instanceof Blob ? blob : new Blob([blob]), a.name); }).catch(function (e) { M.toast(M.msg(e), true); }).then(function () { b.disabled = false; });
      };
    });
    var save = function (o) { return M.sb.from("mail_messages").update(o).eq("id", m.id).then(function (r2) { if (r2.error) M.toast(M.msg(r2.error), true); else { var lm = S.rows.filter(function (x) { return x.id === m.id; })[0]; if (lm) Object.assign(lm, o); drawAll(); } }); };
    if ($("rd-cat")) $("rd-cat").onchange = function () { save({ category: this.value }); };
    if ($("rd-score")) $("rd-score").onchange = function () { var v = this.value === "" ? null : Math.max(0, Math.min(100, Math.round(+this.value))); save({ lead_score: v }); };
    if ($("rd-done")) $("rd-done").onchange = function () { save({ done: this.checked }); };
    if ($("rd-star")) $("rd-star").onchange = function () { save({ starred: this.checked }); };
    var quote = function () { return "\n\n\nOn " + M.fmtDateTime(m.sent_at) + ", " + (m.from_name || m.from_email) + " wrote:\n" + String(m.body_text || "").split("\n").slice(0, 80).map(function (l) { return "> " + l; }).join("\n"); };
    var re = /^re:/i.test(m.subject) ? m.subject : "Re: " + m.subject;
    var replyTo = m.folder === "sent" ? (m.to_emails || []) : [m.from_email];
    if ($("rd-rep")) $("rd-rep").onclick = function () { compose({ to: replyTo, cc: [], subject: re, body: quote(), reply_to: m.id, account_id: m.account_id }); };
    if ($("rd-ai")) $("rd-ai").onclick = function () { compose({ to: replyTo, subject: re, body: quote(), reply_to: m.id, account_id: m.account_id, autoAI: true }); };
    if ($("rd-fwd")) $("rd-fwd").onclick = function () { compose({ to: [], subject: "Fwd: " + m.subject, body: "\n\n---------- Forwarded message ----------\nFrom: " + (m.from_name || "") + " <" + m.from_email + ">\nDate: " + M.fmtDateTime(m.sent_at) + "\nSubject: " + m.subject + "\n\n" + (m.body_text || ""), account_id: m.account_id }); };
  }

  /* ======================= compose / reply ======================= */
  function compose(o) {
    if (!canSend()) { M.toast("You have view-only access.", true); return; }
    var d = o.draft || {}, files = (d.attachments || o.attachments || []).slice();
    var to = d.to_emails || o.to || [], cc = d.cc_emails || o.cc || [], reply = d.reply_to || o.reply_to || null;
    var acc = d.account_id || o.account_id || ((S.accounts.filter(function (a) { return a.is_default; })[0] || S.accounts[0] || {}).id);
    if (!S.accounts.length) { M.toast("No email account is set up. Ask an admin (Administration > Integrations).", true); return; }
    M.openModal("<h2>" + (reply ? "Reply" : "New mail") + '</h2><div class="cmp">' +
      '<label>From</label><select id="cp-acc">' + S.accounts.map(function (a) { return '<option value="' + a.id + '"' + (a.id === acc ? " selected" : "") + ">" + esc((a.from_name || a.label) + " <" + a.email + ">") + "</option>"; }).join("") + "</select>" +
      '<label>To <span class="hint">(separate with commas)</span></label><input type="text" id="cp-to" value="' + esc(to.join(", ")) + '">' +
      '<label>Cc</label><input type="text" id="cp-cc" value="' + esc(cc.join(", ")) + '">' +
      '<label>Subject</label><input type="text" id="cp-subj" value="' + esc(d.subject || o.subject || "") + '">' +
      (S.setup.ai ? '<div class="ai-box"><b>✨ Write with AI</b> <span class="hint">Tell it what to say in any language; check the result before sending.</span><div class="bar2" style="margin-top:6px"><input type="text" id="cp-ai" style="flex:1" placeholder="' +
        (reply ? "e.g. thank them, price will be shared by Friday, ask for drawing" : "e.g. follow up on our quotation sent last week") + '"><button class="btn pri" id="cp-ai-go">✨ Write</button></div></div>' : "") +
      '<label>Message</label><textarea id="cp-body">' + esc(d.body || o.body || "") + "</textarea>" +
      '<label>Attachments</label><div class="files" id="cp-files"></div><label class="btn sm" style="cursor:pointer;display:inline-block;color:var(--ink)">📎 Attach file<input type="file" id="cp-file" multiple class="hide"></label>' +
      '</div><div class="err" id="cp-err"></div><div class="foot"><button class="btn" id="cp-cancel">Cancel</button>' + (d.id ? '<button class="btn bad" id="cp-del">Delete draft</button>' : "") +
      '<button class="btn" id="cp-save">Save draft</button><button class="btn pri" id="cp-send">➤ Send</button></div>', { wide: true });
    var drawFiles = function () {
      $("cp-files").innerHTML = files.map(function (f, i) { return "<span>📎 " + esc(f.name) + ' <button data-i="' + i + '" title="Remove">×</button></span>'; }).join("") || '<span class="hint" style="border:0;background:none">None</span>';
      $("cp-files").onclick = function (e) { var b = e.target.closest("button[data-i]"); if (b) { files.splice(+b.dataset.i, 1); drawFiles(); } };
    };
    drawFiles();
    var list = function (v) { return String(v || "").split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean); };
    var read = function () { return { account_id: $("cp-acc").value, to_emails: list($("cp-to").value), cc_emails: list($("cp-cc").value), subject: $("cp-subj").value.trim(), body: $("cp-body").value, reply_to: reply, attachments: files }; };
    $("cp-cancel").onclick = M.closeModal;
    $("cp-file").onchange = function () {
      var l = Array.prototype.slice.call(this.files); this.value = "";
      if (l.some(function (f) { return f.size > 15 * 1024 * 1024; })) { $("cp-err").textContent = "Each file must be under 15 MB."; return; }
      $("cp-err").textContent = "Uploading…";
      Promise.all(l.map(function (f) {
        var path = M.today().slice(0, 7) + "/" + uid() + "/" + f.name.replace(/[^\w.\- ]+/g, "_");
        return M.sb.storage.from("mail-files").upload(path, f, { contentType: f.type || "application/octet-stream", upsert: false }).then(function (r) { if (r.error) throw r.error; files.push({ path: path, name: f.name, size: f.size, type: f.type || "" }); });
      })).then(function () { $("cp-err").textContent = ""; drawFiles(); }).catch(function (e) { $("cp-err").textContent = M.msg(e); drawFiles(); });
    };
    var ai = function () {
      var b = $("cp-ai-go"); b.disabled = true; b.textContent = "Writing…"; $("cp-err").textContent = "";
      var full = $("cp-body").value, ix = full.search(/(^|\n)\n*On [^\n]+ wrote:\n/), top = ix >= 0 ? full.slice(0, ix) : full, q = ix >= 0 ? full.slice(ix) : "";
      fn("mail-ai", { action: "draft", instruction: $("cp-ai").value.trim(), reply_to: reply, body: top.trim() })
        .then(function (r) {
          if (r.subject && !reply) $("cp-subj").value = r.subject;
          $("cp-body").value = (r.body || "") + (q ? "\n\n\n" + q.replace(/^\n+/, "") : "");
          M.toast("Draft written. Check it before sending.");
        }).catch(function (e) { $("cp-err").textContent = M.msg(e); }).then(function () { b.disabled = false; b.textContent = "✨ Write"; });
    };
    if ($("cp-ai-go")) $("cp-ai-go").onclick = ai;
    if (o.autoAI && $("cp-ai-go")) ai();
    $("cp-save").onclick = function () {
      var v = read(); delete v.reply_to; v.reply_to = reply;
      (d.id ? M.update("mail_compose", d.id, v) : M.insert("mail_compose", v)).then(function () { M.closeModal(); M.toast("Draft saved."); return loadDrafts(); }).then(drawAll).catch(function (e) { $("cp-err").textContent = M.msg(e); });
    };
    if ($("cp-del")) $("cp-del").onclick = function () { if (!confirm("Delete this draft?")) return; M.remove("mail_compose", d.id).then(function () { M.closeModal(); return loadDrafts(); }).then(drawAll).catch(function (e) { $("cp-err").textContent = M.msg(e); }); };
    $("cp-send").onclick = function () {
      var v = read(), b = this;
      if (!v.to_emails.length) { $("cp-err").textContent = "Add who to send it to."; return; }
      var bad = v.to_emails.concat(v.cc_emails).filter(function (x) { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); });
      if (bad.length) { $("cp-err").textContent = "This email address does not look right: " + bad[0]; return; }
      if (!v.subject) { $("cp-err").textContent = "Write a subject."; return; }
      if (!v.body.trim()) { $("cp-err").textContent = "Write the message."; return; }
      b.disabled = true; b.textContent = "Sending…"; $("cp-err").textContent = "";
      fn("mailbox", { action: "send", account_id: v.account_id, to: v.to_emails, cc: v.cc_emails, subject: v.subject, body: v.body, reply_to: reply, attachments: files, draft_id: d.id || null })
        .then(function () { M.closeModal(); M.toast("Mail sent."); return Promise.all([loadRows(), loadDrafts()]); }).then(drawAll)
        .catch(function (e) { $("cp-err").textContent = M.msg(e); b.disabled = false; b.textContent = "➤ Send"; });
    };
  }

  /* ======================= assistant chat ======================= */
  var thinking = false;
  function drawChat() {
    var log = $("ch-log"); if (!log) return;
    $("ch-focus").innerHTML = S.focus ? '<div class="focus">📧 <span>About: ' + esc(S.focus.subject || "this mail") + '</span><button id="ch-unfocus" title="Remove">×</button></div>' : "";
    if ($("ch-unfocus")) $("ch-unfocus").onclick = function () { S.focus = null; drawChat(); };
    var h = chat.length ? "" : '<div class="bub a"><p>Hi! I read your mailbox for you. Ask me to <b>summarise</b>, <b>find</b> mails, check <b>leads and quotations</b>, or <b>write a reply</b> that you can send from here.</p></div>' +
      '<div class="sugs">' + ["Summarise today's mails", "Which quotation requests are still not answered?", "Top 5 leads by closing chance", "Any purchase orders this week?", "Write a follow-up to the latest enquiry"].map(function (s) { return '<button data-s="' + esc(s) + '">' + esc(s) + "</button>"; }).join("") + "</div>";
    chat.forEach(function (c, i) {
      if (c.role === "user") { h += '<div class="bub u">' + esc(c.content) + "</div>"; return; }
      var refs = (c.refs || []).map(function (id) { return S.rows.filter(function (r) { return r.id === id; })[0]; }).filter(Boolean).slice(0, 8);
      h += '<div class="bub a' + (c.err ? " err" : "") + '">' + md(c.content) + (refs.length ? '<div class="refs">' + refs.map(function (r) { return '<button data-open="' + r.id + '" title="' + esc(r.subject) + '">📧 ' + esc(r.subject || r.from_email) + "</button>"; }).join("") + "</div>" : "") + "</div>";
      (c.drafts || []).forEach(function (d, k) {
        h += '<div class="dcard"><h4>✉ DRAFT FOR YOU TO CHECK' + (d.sent ? " · ✔ SENT" : "") + "</h4><div><b>To:</b> " + esc((d.to || []).join(", ")) + ((d.cc || []).length ? " · <b>Cc:</b> " + esc(d.cc.join(", ")) : "") + "</div><div><b>Subject:</b> " + esc(d.subject) + "</div><pre>" + esc(d.body) + "</pre>" +
          (canSend() && !d.sent ? '<div class="bar2"><button class="btn" data-edit="' + i + ":" + k + '">✏ Edit</button><button class="btn pri" data-send="' + i + ":" + k + '">➤ Send now</button></div>' : "") + "</div>";
      });
    });
    if (thinking) h += '<div class="hint">Assistant is reading your mails…</div>';
    log.innerHTML = h; log.scrollTop = log.scrollHeight;
    log.onclick = function (e) {
      var s = e.target.closest("button[data-s]"); if (s) { $("ch-in").value = s.dataset.s; ask(); return; }
      var op = e.target.closest("button[data-open]"); if (op) { openMail(op.dataset.open); return; }
      var ed = e.target.closest("button[data-edit]"), sd = e.target.closest("button[data-send]");
      var ref = (ed || sd); if (!ref) return;
      var p = (ref.dataset.edit || ref.dataset.send).split(":"), d = chat[+p[0]].drafts[+p[1]];
      var orig = d.reply_to ? S.rows.filter(function (r) { return r.id === d.reply_to; })[0] : null;
      var acc = orig ? orig.account_id : null;
      if (ed) { compose({ to: d.to, cc: d.cc, subject: d.subject, body: d.body, reply_to: d.reply_to, account_id: acc }); return; }
      if (!confirm("Send this mail to " + (d.to || []).join(", ") + " now?")) return;
      var a = acc || ((S.accounts.filter(function (x) { return x.is_default; })[0] || S.accounts[0] || {}).id);
      sd.disabled = true;
      fn("mailbox", { action: "send", account_id: a, to: d.to, cc: d.cc || [], subject: d.subject, body: d.body, reply_to: d.reply_to })
        .then(function () { d.sent = true; saveChat(); M.toast("Mail sent."); return loadRows(); }).then(function () { drawAll(); drawChat(); })
        .catch(function (e2) { sd.disabled = false; M.toast(M.msg(e2), true); });
    };
    if ($("ch-go")) $("ch-go").disabled = thinking;
  }
  async function ask() {
    var inp = $("ch-in"), t = inp.value.trim(); if (!t || thinking) return;
    if (!S.setup.ai) { M.toast("The assistant needs the OpenAI key (Administration > Integrations).", true); return; }
    inp.value = ""; chat.push({ role: "user", content: t }); thinking = true; saveChat(); drawChat();
    try {
      var r = await fn("mail-ai", { action: "chat", focus: S.focus ? S.focus.id : null, messages: chat.filter(function (c) { return !c.err; }).map(function (c) {
        var x = c.content; if (c.drafts && c.drafts.length) x += "\n[Drafts shown: " + c.drafts.map(function (d) { return d.subject + (d.sent ? " (sent)" : " (not sent)"); }).join("; ") + "]"; return { role: c.role, content: x }; }) });
      chat.push({ role: "assistant", content: r.reply || "", drafts: r.drafts || [], refs: r.refs || [] });
    } catch (e) { chat.push({ role: "assistant", content: M.msg(e), err: true }); }
    thinking = false; saveChat(); drawChat();
  }

  /* ======================= Closing chance (pipeline) ======================= */
  function threads() {
    var by = {};
    S.rows.forEach(function (m) { (by[m.thread_key] = by[m.thread_key] || []).push(m); });
    return Object.keys(by).map(function (k) {
      var l = by[k].sort(function (a, b) { return String(a.sent_at).localeCompare(String(b.sent_at)); });
      var ins = l.filter(function (m) { return m.folder === "inbox"; });
      var cat = ins.filter(function (m) { return m.category; }).slice(-1)[0];
      if (!cat || SALES.indexOf(cat.category) < 0) return null;
      var sc = ins.filter(function (m) { return m.lead_score != null; }).slice(-1)[0];
      var last = l[l.length - 1], lastIn = ins[ins.length - 1];
      return { key: k, category: cat.category, score: sc ? sc.lead_score : null, last: last, lastIn: lastIn, n: l.length, email: lastIn.from_email, name: lastIn.from_name,
        contact: lastIn.contact || {}, waiting: last.folder === "inbox" && !lastIn.done, subject: lastIn.subject, next: lastIn.next_action, summary: lastIn.summary };
    }).filter(Boolean).sort(function (a, b) { return (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score); });
  }
  function pipeline(el) {
    return Promise.all([loadRows(), loadSetup(), loadAccounts()]).then(function () {
      var t = threads(), sc = t.filter(function (x) { return x.score != null; });
      var avg = sc.length ? Math.round(sc.reduce(function (s, x) { return s + x.score; }, 0) / sc.length) : 0;
      var hot = sc.filter(function (x) { return x.score >= 70; }), warm = sc.filter(function (x) { return x.score >= 40 && x.score < 70; }), cold = sc.filter(function (x) { return x.score < 40; });
      el.innerHTML = '<div id="pl-c"></div><div class="grid"><div class="card"><h3>Closing chance</h3><div id="pl-pie"></div></div><div class="card"><h3>Conversations by type</h3><div id="pl-cat"></div></div></div>' +
        '<div class="card gap"><div class="bar"><h3 style="margin:0">Customer conversations, most likely to close first</h3><span class="grow"></span><span id="pl-x"></span></div>' +
        '<p class="hint" style="margin-top:0">Closing chance is the AI\'s estimate from the mails (need, budget, timeline, PO talk, how fast they reply). You can correct it on any mail.</p><div id="pl-t"></div></div>';
      M.counts("pl-c", [{ label: "Open conversations", value: t.length, cls: "g1" }, { label: "Average closing chance", value: avg + "%", cls: "g5" },
        { label: "Hot (70%+)", value: hot.length, cls: "g2" }, { label: "Warm (40–69%)", value: warm.length, cls: "g3" }, { label: "Cold (<40%)", value: cold.length, cls: "g6" },
        { label: "Waiting for our reply", value: t.filter(function (x) { return x.waiting; }).length, cls: "g4" }]);
      M.pie("pl-pie", [{ label: "Hot 70%+", value: hot.length }, { label: "Warm 40–69%", value: warm.length }, { label: "Cold <40%", value: cold.length }, { label: "Not scored", value: t.length - sc.length }].filter(function (x) { return x.value; }),
        { donut: true, centerLabel: "conversations", colors: { "Hot 70%+": "#16a34a", "Warm 40–69%": "#f59e0b", "Cold <40%": "#94a3b8", "Not scored": "#cbd5e1" } });
      M.bars("pl-cat", M.groupSum(t, function (x) { return x.category; }));
      var cols = [
        { key: "name", label: "Customer", fmt: function (x) { var c = x.contact; return "<b>" + esc(c.name || x.name || x.email) + "</b>" + '<div class="hint">' + esc([c.designation, c.company].filter(Boolean).join(", ") || x.email) + "</div>"; }, text: function (x) { return (x.contact.name || x.name || x.email) + (x.contact.company ? " (" + x.contact.company + ")" : ""); } },
        { key: "subject", label: "About", cls: "wrapcell", fmt: function (x) { return esc(x.subject) + '<div class="hint">' + esc(x.summary || "") + "</div>"; }, text: function (x) { return x.subject; } },
        { key: "category", label: "Type", fmt: function (x) { return catPill(x.category); }, text: function (x) { return x.category; } },
        { key: "score", label: "Closing chance", num: true, sort: function (x) { return x.score == null ? -1 : x.score; }, fmt: function (x) {
          if (x.score == null) return '<span class="hint">not scored</span>';
          var c = x.score >= 70 ? "#16a34a" : x.score >= 40 ? "#f59e0b" : "#94a3b8";
          return '<div class="bar2"><div class="pbar"><div style="width:' + x.score + "%;background:" + c + '"></div></div><b>' + x.score + "%</b></div>"; }, text: function (x) { return x.score == null ? "" : x.score; } },
        { key: "waiting", label: "Status", fmt: function (x) { return x.waiting ? M.pill("Waiting for our reply", "warn") : M.pill("Waiting for them", "info"); }, text: function (x) { return x.waiting ? "Waiting for our reply" : "Waiting for them"; } },
        { key: "next", label: "Next step", cls: "wrapcell" },
        { key: "last", label: "Last mail", fmt: function (x) { return esc(when(x.last.sent_at)); }, text: function (x) { return M.fmtDate(x.last.sent_at); }, sort: function (x) { return x.last.sent_at; } },
        { key: "n", label: "Mails", num: true }];
      M.table($("pl-t"), { columns: cols, rows: t, empty: "No customer conversations yet. Sync the mailbox first.",
        actions: function () { return M.actBtn("open", "Open") + (canSend() ? M.actBtn("rep", "✨ Reply", "pri") : ""); },
        on: { open: function (x) { openMail(x.lastIn.id); },
          rep: function (x) { var m = x.lastIn; compose({ to: [m.from_email], subject: /^re:/i.test(m.subject) ? m.subject : "Re: " + m.subject, reply_to: m.id, account_id: m.account_id, autoAI: true }); } } });
      var x = document.createElement("span"); x.innerHTML = '<button class="btn sm">⬇ Excel</button>'; $("pl-x").appendChild(x);
      x.querySelector("button").onclick = function () {
        M.exportExcel("Closing-chance-" + M.today(), [{ name: "Conversations", header: cols.map(function (c) { return c.label; }).concat(["Email", "Designation", "Phone"]),
          rows: t.map(function (r) { return cols.map(function (c) { return c.text ? c.text(r) : r[c.key]; }).concat([r.email, r.contact.designation || "", r.contact.mobile || r.contact.phone || ""]); }) }]);
      };
    });
  }

  /* ======================= Contacts sheet ======================= */
  var CCOLS = [
    { key: "name", label: "Name", fmt: function (r) { return "<b>" + esc(r.name) + "</b>"; }, text: function (r) { return r.name; } },
    { key: "designation", label: "Designation" }, { key: "company", label: "Company" }, { key: "email", label: "Email" },
    { key: "mobile", label: "Mobile" }, { key: "phone", label: "Phone" }, { key: "website", label: "Website" },
    { key: "category", label: "Type", fmt: function (r) { return catPill(r.category); }, text: function (r) { return r.category; } },
    { key: "lead_score", label: "Closing %", num: true, fmt: function (r) { return scorePill(r.lead_score); }, text: function (r) { return r.lead_score == null ? "" : r.lead_score; } },
    { key: "mails_in", label: "Mails in", num: true }, { key: "mails_out", label: "Mails out", num: true },
    { key: "last_seen", label: "Last mail", fmt: function (r) { return esc(M.fmtDate(r.last_seen)); }, text: function (r) { return M.fmtDate(r.last_seen); }, sort: function (r) { return r.last_seen; } }];
  function contacts(el) {
    var w = A.canWrite() && (A.hasTab("contacts") || A.hasTab("mailbox"));
    return M.crud(el, {
      title: "Contacts from email", table: "mail_contacts", exportName: "Mail-Contacts", load: function () { return M.all("mail_contacts", { order: "last_seen", asc: false }); },
      canAdd: false, canEdit: w, canDelete: false, columns: CCOLS,
      exportCols: CCOLS.concat([{ key: "address", label: "Address" }, { key: "notes", label: "Notes" }]),
      search: function (r) { return [r.name, r.designation, r.company, r.email, r.mobile, r.phone, r.website].join(" "); },
      filters: [{ key: "category", label: "Type", options: CATS.map(function (c) { return c[0]; }) },
        { key: "company", label: "Company", options: function (l) { return M.uniq(l.map(function (r) { return r.company; })); } },
        { key: "designation", label: "Has designation", options: ["Yes", "No"], match: function (r, v) { return (v === "Yes") === !!r.designation; } }],
      fields: [{ key: "name", label: "Name" }, { key: "designation", label: "Designation" }, { key: "company", label: "Company" }, { key: "mobile", label: "Mobile" },
        { key: "phone", label: "Phone" }, { key: "website", label: "Website" }, { key: "address", label: "Address", full: true }, { key: "notes", label: "Notes", type: "textarea", full: true }],
      save: function (o, r) { return M.sb.from("mail_contacts").update(o).eq("email", r.email).then(function (x) { if (x.error) throw x.error; }); },
      summary: function (l) { return '<p class="summary"><b>' + l.length + "</b> contact(s) · with designation <b>" + l.filter(function (r) { return r.designation; }).length + "</b> · with mobile <b>" + l.filter(function (r) { return r.mobile || r.phone; }).length + "</b></p>"; },
      toolbar: function (tb, ctx) {
        tb.innerHTML = '<button class="btn" id="ct-csv">⬇ CSV</button> ';
        $("ct-csv").onclick = function () {
          var q = function (v) { v = String(v == null ? "" : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
          var cols = CCOLS.concat([{ key: "address", label: "Address" }]);
          var lines = [cols.map(function (c) { return q(c.label); }).join(",")].concat(ctx.filtered.map(function (r) { return cols.map(function (c) { return q(c.text ? c.text(r) : r[c.key]); }).join(","); }));
          M.saveBlob(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), "Mail-Contacts-" + M.today() + ".csv");
        };
      }
    });
  }

  A.start({ module: "mail", title: "Mail Management with AI", wide: true,
    tabs: [{ key: "mailbox", label: "📬 Mailbox", render: mailbox, always: false }, { key: "pipeline", label: "📈 Closing chance", render: pipeline }, { key: "contacts", label: "👥 Contacts sheet", render: contacts }] });
})();
