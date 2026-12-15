/* Microhub Agent: floating assistant on every page. Answers from Microhub's database only;
   any change it suggests is shown for approval and applied with the user's own access. */
(function () {
  if (window.MHAgent) return;
  var KEY = "mh_agent_chat", sb = null, mod = "", onChange = null, busy = false, open = false;
  var hist = []; try { hist = JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch (e) { hist = []; }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(hist.slice(-40))); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function val(v) { if (v === null || v === undefined) return "—"; if (typeof v === "object") return JSON.stringify(v); return String(v); }
  // small, safe markdown: bold, inline code, bullets, numbered lists, tables
  function md(t) {
    var lines = esc(t).split("\n"), out = [], i = 0;
    var inl = function (s) { return s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>"); };
    while (i < lines.length) {
      var l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l)) {
        var rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i]); i++; }
        rows = rows.filter(function (r) { return !/^\s*\|[\s:\-|]+\|\s*$/.test(r); });
        out.push('<div class="mha-tw"><table>' + rows.map(function (r, k) {
          var c = r.trim().replace(/^\||\|$/g, "").split("|");
          return "<tr>" + c.map(function (x) { return (k ? "<td>" : "<th>") + inl(x.trim()) + (k ? "</td>" : "</th>"); }).join("") + "</tr>";
        }).join("") + "</table></div>");
        continue;
      }
      if (/^\s*([-*•]|\d+\.)\s+/.test(l)) {
        var items = []; while (i < lines.length && /^\s*([-*•]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*•]|\d+\.)\s+/, "")); i++; }
        out.push("<ul>" + items.map(function (x) { return "<li>" + inl(x) + "</li>"; }).join("") + "</ul>");
        continue;
      }
      out.push(l.trim() ? "<p>" + inl(l).replace(/^#{1,4}\s*/, "") + "</p>" : "");
      i++;
    }
    return out.join("");
  }
  var CSS = "body{padding-bottom:84px}.mha-fab{position:fixed;right:18px;bottom:18px;z-index:15;border:0;border-radius:999px;padding:12px 18px;font-weight:700;font-size:15px;color:#fff;background:linear-gradient(135deg,#4f46e5,#06b6d4);box-shadow:0 8px 24px rgba(40,50,120,.35);cursor:pointer;display:flex;align-items:center;gap:8px}" +
    ".mha-fab .dot{width:9px;height:9px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 3px rgba(255,255,255,.35)}" +
    ".mha{position:fixed;right:18px;bottom:18px;z-index:61;width:410px;max-width:calc(100vw - 20px);height:600px;max-height:calc(100vh - 30px);background:var(--card,#fff);color:var(--ink,#1b2236);border:1px solid var(--line,#e4e8f0);border-radius:18px;box-shadow:0 18px 50px rgba(20,30,70,.3);display:flex;flex-direction:column;overflow:hidden;font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}" +
    ".mha-h{display:flex;align-items:center;gap:10px;padding:12px 14px;background:linear-gradient(135deg,#4f46e5,#06b6d4);color:#fff}.mha-h b{font-size:16px}.mha-h span{font-size:12px;opacity:.9}.mha-h .g{flex:1}" +
    ".mha-h button{border:0;background:rgba(255,255,255,.2);color:#fff;border-radius:8px;width:32px;height:32px;font-size:16px;cursor:pointer}" +
    ".mha-b{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px;background:var(--bg,#f3f5fb)}" +
    ".mha-m{max-width:88%;padding:9px 12px;border-radius:14px;word-wrap:break-word}.mha-m p{margin:0 0 6px}.mha-m p:last-child{margin:0}.mha-m ul{margin:4px 0;padding-left:18px}" +
    ".mha-u{align-self:flex-end;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;border-bottom-right-radius:4px;white-space:pre-wrap}" +
    ".mha-a{align-self:flex-start;background:var(--card,#fff);border:1px solid var(--line,#e4e8f0);border-bottom-left-radius:4px}" +
    ".mha-tw{overflow:auto;margin:4px 0}.mha-tw table{border-collapse:collapse;font-size:12px}.mha-tw td,.mha-tw th{border:1px solid var(--line,#e4e8f0);padding:3px 6px;text-align:left}.mha-tw th{background:var(--head,#f8f9fc)}" +
    ".mha-p{align-self:stretch;border:2px solid #f59e0b;background:var(--card,#fff);border-radius:12px;padding:10px}.mha-p h4{margin:0 0 6px;font-size:13px;color:#b45309}.mha-p .s{font-weight:600;margin-bottom:6px}" +
    ".mha-p table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:8px}.mha-p td,.mha-p th{border-bottom:1px solid var(--line,#e4e8f0);padding:3px 4px;text-align:left;vertical-align:top;word-break:break-word}.mha-p .old{color:#b91c1c;text-decoration:line-through}.mha-p .new{color:#15803d;font-weight:600}" +
    ".mha-p .acts{display:flex;gap:8px}.mha-p .acts button{flex:1;border:0;border-radius:9px;padding:9px;font-weight:700;cursor:pointer}.mha-ok{background:#16a34a;color:#fff}.mha-no{background:var(--hover,#f0f2f8);color:var(--ink,#1b2236)}" +
    ".mha-p.done{border-color:#16a34a}.mha-p.fail{border-color:#dc2626}.mha-p.rej{border-color:#94a3b8;opacity:.75}.mha-st{font-weight:700;font-size:13px}" +
    ".mha-f{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line,#e4e8f0);background:var(--card,#fff)}.mha-f textarea{flex:1;resize:none;height:44px;max-height:120px;border:1px solid var(--line,#e4e8f0);border-radius:10px;padding:10px;font:inherit;background:var(--card,#fff);color:inherit}" +
    ".mha-f button{border:0;border-radius:10px;padding:0 16px;font-weight:700;color:#fff;background:linear-gradient(135deg,#4f46e5,#06b6d4);cursor:pointer}.mha-f button:disabled{opacity:.5}" +
    ".mha-sug{display:flex;flex-wrap:wrap;gap:6px}.mha-sug button{border:1px solid var(--line,#e4e8f0);background:var(--card,#fff);color:inherit;border-radius:999px;padding:5px 10px;font-size:12px;cursor:pointer}" +
    ".mha-typing{align-self:flex-start;color:var(--mute,#667085);font-size:12px}.mha-err{color:#dc2626}" +
    "@media (max-width:640px){.mha{right:0;bottom:0;width:100vw;max-width:100vw;height:85vh;border-radius:18px 18px 0 0}.mha-fab{right:12px;bottom:12px;padding:12px 14px}.mha-fab .t{display:none}}" +
    "@media print{.mha,.mha-fab{display:none!important}}";
  var SUG = { "": ["Which systems can I open?", "Summary of today in all my systems"], pogopin: ["Which pins are below minimum?", "Pins issued this month by project"],
    crm: ["Hot leads with follow-up this week", "Total value of open leads"], pr: ["Open PRs waiting for approval", "Purchase this month by project"],
    inventory: ["Items below minimum stock", "Stock value by category"], hr: ["Who was absent today?", "Loans still outstanding"],
    rework: ["Reworks waiting for approval", "Top rework reasons this month"], cards: ["Leads scanned this week", "Leads without email ID"],
    mail: ["Unread quotation requests", "Leads with closing chance above 70%"] };

  function ui() {
    if (document.getElementById("mha-fab")) return;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    var fab = document.createElement("button"); fab.id = "mha-fab"; fab.className = "mha-fab"; fab.innerHTML = '<span class="dot"></span>🤖 <span class="t">Microhub Agent</span>';
    fab.title = "Ask Microhub Agent"; document.body.appendChild(fab);
    var box = document.createElement("div"); box.id = "mha"; box.className = "mha"; box.style.display = "none";
    box.innerHTML = '<div class="mha-h"><div style="font-size:22px">🤖</div><div class="g"><b>Microhub Agent</b><br><span>Answers from your Microhub data only</span></div>' +
      '<button id="mha-new" title="New chat">↺</button><button id="mha-min" title="Minimise">—</button></div><div class="mha-b" id="mha-b"></div>' +
      '<div class="mha-f"><textarea id="mha-in" placeholder="Ask about your data, or ask me to update something…"></textarea><button id="mha-go">Send</button></div>';
    document.body.appendChild(box);
    fab.onclick = function () { setOpen(true); };
    document.getElementById("mha-min").onclick = function () { setOpen(false); };
    document.getElementById("mha-new").onclick = function () { if (busy) return; hist = []; save(); draw(); };
    document.getElementById("mha-go").onclick = send;
    document.getElementById("mha-in").onkeydown = function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } };
    try { if (sessionStorage.getItem(KEY + "_open") === "1") setOpen(true); } catch (e) {}
    draw();
  }
  function setOpen(v) {
    open = v; document.getElementById("mha").style.display = v ? "flex" : "none"; document.getElementById("mha-fab").style.display = v ? "none" : "flex";
    try { sessionStorage.setItem(KEY + "_open", v ? "1" : "0"); } catch (e) {}
    if (v) { var b = document.getElementById("mha-b"); b.scrollTop = b.scrollHeight; document.getElementById("mha-in").focus(); }
  }
  function propHtml(p, i) {
    var rows = "";
    if (p.action === "update") rows = Object.keys(p.values).map(function (k) { return "<tr><td>" + esc(k) + '</td><td class="old">' + esc(val(p.before && p.before[k])) + '</td><td class="new">' + esc(val(p.values[k])) + "</td></tr>"; }).join("");
    else if (p.action === "insert") rows = Object.keys(p.values).map(function (k) { return "<tr><td>" + esc(k) + '</td><td colspan="2" class="new">' + esc(val(p.values[k])) + "</td></tr>"; }).join("");
    else rows = Object.keys(p.before || {}).slice(0, 8).map(function (k) { return "<tr><td>" + esc(k) + '</td><td colspan="2" class="old">' + esc(val(p.before[k])) + "</td></tr>"; }).join("");
    var label = { insert: "Add new record", update: "Change", delete: "Delete record" }[p.action];
    var state = p.state === "done" ? '<div class="mha-st" style="color:#16a34a">✔ Approved and saved</div>' : p.state === "rejected" ? '<div class="mha-st" style="color:#64748b">✖ Not approved</div>'
      : p.state === "failed" ? '<div class="mha-st mha-err">Could not save: ' + esc(p.error) + "</div>" : p.state === "working" ? '<div class="mha-st">Saving…</div>'
      : '<div class="acts"><button class="mha-ok" data-ok="' + i + '">✔ Approve</button><button class="mha-no" data-no="' + i + '">✖ Reject</button></div>';
    return '<div class="mha-p ' + ({ done: "done", failed: "fail", rejected: "rej" }[p.state] || "") + '"><h4>APPROVAL NEEDED · ' + esc(label) + " · " + esc(p.module_name) + " (" + esc(p.table) + ")</h4>" +
      '<div class="s">' + esc(p.summary) + "</div>" + (rows ? "<table>" + (p.action === "update" ? "<tr><th>Field</th><th>Now</th><th>New</th></tr>" : "") + rows + "</table>" : "") + state + "</div>";
  }
  function draw() {
    var b = document.getElementById("mha-b"); if (!b) return;
    var h = hist.length ? "" : '<div class="mha-m mha-a"><p>Namaste! I am <b>Microhub Agent</b>. Ask me anything about your Microhub data, for example stock, leads, PRs, attendance or mails. I can also update records for you after you approve.</p></div>' +
      '<div class="mha-sug">' + (SUG[mod] || SUG[""]).concat(mod ? SUG[""].slice(1) : []).map(function (s) { return '<button data-s="' + esc(s) + '">' + esc(s) + "</button>"; }).join("") + "</div>";
    hist.forEach(function (m, i) {
      if (m.role === "user") h += '<div class="mha-m mha-u">' + esc(m.content) + "</div>";
      else {
        h += '<div class="mha-m mha-a' + (m.err ? " mha-err" : "") + '">' + md(m.content) + "</div>";
        (m.proposals || []).forEach(function (p, k) { h += propHtml(p, i + ":" + k); });
      }
    });
    if (busy) h += '<div class="mha-typing">Microhub Agent is checking your data…</div>';
    b.innerHTML = h; b.scrollTop = b.scrollHeight;
    b.onclick = function (e) {
      var s = e.target.closest("button[data-s]"); if (s) { document.getElementById("mha-in").value = s.dataset.s; send(); return; }
      var ok = e.target.closest("button[data-ok]"), no = e.target.closest("button[data-no]");
      if (ok) decide(ok.dataset.ok, true); else if (no) decide(no.dataset.no, false);
    };
    document.getElementById("mha-go").disabled = busy;
  }
  function getP(ref) { var a = ref.split(":"); return hist[+a[0]].proposals[+a[1]]; }
  async function decide(ref, yes) {
    var p = getP(ref); if (p.state) return;
    var q = hist[+ref.split(":")[0] - 1]; var question = q && q.role === "user" ? q.content : "";
    var logIt = function (status, err) {
      sb.from("agent_actions").insert({ module: p.module || mod, question: question.slice(0, 1000), table_name: p.table, action: p.action, row_id: String(p.key_value || ""),
        change: { values: p.values, before: p.before }, summary: p.summary, status: status, error: err || "" }).then(function () {}, function () {});
    };
    if (!yes) { p.state = "rejected"; save(); draw(); logIt("rejected"); return; }
    p.state = "working"; draw();
    try {
      var t = sb.from(p.table), r;
      if (p.action === "insert") r = await t.insert(p.values).select();
      else if (p.action === "update") r = await t.update(p.values).eq(p.key_column, p.key_value).select();
      else r = await t.delete().eq(p.key_column, p.key_value).select();
      if (r.error) throw r.error;
      if (!r.data || !r.data.length) throw new Error("You are not allowed to change this record, or it no longer exists.");
      p.state = "done"; logIt("done");
      if (onChange) try { onChange(p); } catch (e) {}
    } catch (e) {
      p.state = "failed"; p.error = String((e && e.message) || e); logIt("failed", p.error);
    }
    save(); draw();
  }
  async function send() {
    var inp = document.getElementById("mha-in"), text = inp.value.trim();
    if (!text || busy) return;
    inp.value = ""; hist.push({ role: "user", content: text }); busy = true; save(); draw();
    try {
      var r = await sb.functions.invoke("micro-agent", { body: { module: mod, messages: hist.filter(function (m) { return !m.err; }).map(function (m) {
        var c = m.content; if (m.proposals && m.proposals.length) c += "\n[Proposals: " + m.proposals.map(function (p) { return p.summary + " -> " + (p.state || "waiting"); }).join("; ") + "]";
        return { role: m.role, content: c }; }) } });
      if (r.error) { var m2 = r.error.message; try { var j = await r.error.context.json(); if (j && j.error) m2 = j.error; } catch (e) {} throw new Error(m2); }
      if (r.data && r.data.error) throw new Error(r.data.error);
      hist.push({ role: "assistant", content: (r.data && r.data.reply) || "", proposals: (r.data && r.data.proposals) || [] });
    } catch (e) {
      var m = String((e && e.message) || e);
      if (/Failed to send a request|FunctionsFetchError/i.test(m)) m = "Could not reach the server. Check the internet connection.";
      hist.push({ role: "assistant", content: m, err: true });
    }
    busy = false; save(); draw();
  }
  window.MHAgent = { init: function (o) { try { hist = JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch (e) { hist = []; } sb = o.sb; mod = o.module || ""; onChange = o.onChange || null; if (document.body) ui(); else document.addEventListener("DOMContentLoaded", ui); } };
})();
