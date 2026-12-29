/* Team Share: extra earning from project profit.
   Every delivered + paid project puts a part of its profit in one pool for the period. The pool is shared by
   COUNTED HOURS: 1 hour written on ANY project = 1 counted hour (helping another project is worth as much as your own),
   help-request hours count a bit more, and the pool grows when projects are delivered on time.
   Share = counted hours × the rupee rate of the period – anyone can check it with a calculator. */
(function () {
  "use strict";
  var M = MH, A = M.App, $ = M.$, esc = M.esc;
  var VERSION = "R1.2";
  var S = { from: "", rules: null, people: [] };

  function rpc(n, a) { return M.rpc(n, a); }
  function inr(n) { n = M.num(n); return "₹" + Math.round(n).toLocaleString("en-IN"); }
  function lakh(n) { n = M.num(n); return n >= 1e7 ? "₹" + M.r2(n / 1e7) + " Cr" : n >= 1e5 ? "₹" + M.r2(n / 1e5) + " L" : inr(n); }
  function rupee(n) { n = M.num(n); return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pts(n) { return M.r2(M.num(n)).toLocaleString("en-IN"); }
  function hrs(n) { n = M.num(n); return n ? M.r2(n) + " h" : "0 h"; }
  function isAdm() { return A.me && (A.me.is_admin === true || (A.me.role === "admin" && A.seeValues())); }

  /* ---------- periods: quarters of the financial year (Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar) or months ---------- */
  function periodType() { return (S.rules && S.rules.period) || "quarter"; }
  function startOf(d) {
    d = new Date(d.getFullYear(), d.getMonth(), 1);
    if (periodType() === "quarter") { var m = d.getMonth(), q = m >= 3 ? Math.floor((m - 3) / 3) * 3 + 3 : (m >= 0 && m < 3 ? 0 : m); d.setMonth(q); }
    return d;
  }
  function addP(d, k) { var x = new Date(d); x.setMonth(x.getMonth() + k * (periodType() === "quarter" ? 3 : 1)); return x; }
  function pLabel(from) {
    var d = M.parseYmd(from); if (periodType() === "month") return M.monthLabel(from);
    var m = d.getMonth(), fy = m >= 3 ? d.getFullYear() : d.getFullYear() - 1, q = m >= 3 ? (m - 3) / 3 + 1 : 4;
    var end = addP(d, 1); end.setDate(0);
    return "Q" + q + " FY" + String(fy % 100).padStart(2, "0") + "-" + String((fy + 1) % 100).padStart(2, "0") + " (" + d.toLocaleDateString("en-GB", { month: "short" }) + "–" + end.toLocaleDateString("en-GB", { month: "short", year: "numeric" }) + ")";
  }
  function periods() { var out = [], s = startOf(new Date()); for (var i = 0; i < 8; i++) out.push(M.ymd(addP(s, -i))); return out; }
  function loadRules() {
    return M.sb.from("share_rules").select("rules").eq("id", 1).maybeSingle().then(function (r) { S.rules = (r.data && r.data.rules) || S.rules || {}; if (!S.from) S.from = periods()[0]; return S.rules; });
  }
  function periodSel(id) {
    return '<select id="' + id + '">' + periods().map(function (p) { return '<option value="' + p + '"' + (p === S.from ? " selected" : "") + ">" + esc(pLabel(p)) + "</option>"; }).join("") + "</select>";
  }
  function people() { return rpc("share_people").then(function (r) { S.people = (r || []).map(function (x) { return x.name; }).filter(Boolean); return S.people; }).catch(function () { return S.people; }); }

  /* ---------- how it works (shown to everybody) ---------- */
  function howHtml(r) {
    r = r || {};
    return '<div class="how"><h3>How Team Share works – 3 simple rules</h3><ol>' +
      "<li><b>Every hour you write counts.</b> 1 hour on any project = 1 counted hour – your own project or someone else's, it is the same. " +
      "Hours where you <b>🙋 helped</b> on a request count <b>" + esc(1 + M.num(r.help_pct) / 100) + "×</b> (10 hours of help = " + esc(10 * (1 + M.num(r.help_pct) / 100)) + " counted hours).</li>" +
      "<li><b>One rate for everybody:</b> every period has one rupee rate per counted hour, the same for all.</li>" +
      "<li><b>Your share = your counted hours × the rate.</b> Project owners also get " + esc(r.owner_pct) + "% of the pool of their own projects.</li></ol>" +
      '<p class="why" style="margin:8px 0 0">Where the money comes from: every delivered project whose payment has come gives ' + esc(r.pool_pct) + "% of its profit. " +
      "<b>Delivered on time → +" + esc(r.ontime_pct) + "%, late → −" + esc(r.late_pct) + "%</b> for that project – everybody gains when projects go out on time. " +
      "Write your hours every day in PMS → ✍ My work. Something not right? Press “Not fair? Tell the admin”.</p></div>";
  }

  /* ======================= "how was it worked out" windows ======================= */
  function infoModal(title, html) {
    M.openModal("<h2>" + title + "</h2>" + html + '<div class="foot"><button class="btn pri" id="inf-x">Close</button></div>', { wide: true, noFocus: true });
    $("inf-x").onclick = M.closeModal;
  }
  function line(label, val, cls) { return '<tr class="' + (cls || "") + '"><td>' + label + '</td><td class="num">' + val + "</td></tr>"; }
  function calcTable(rows) { return '<table class="calc">' + rows.join("") + "</table>"; }
  function helpX(r) { return 1 + M.num((r || S.rules || {}).help_pct) / 100; }
  // staff: my hours on one project, stage by stage → counted hours → rupees (no project cost or profit)
  function myProjectHow(x, rate) {
    rpc("share_my_hours", { p_project: x.id }).then(function (d) {
      d = d || {}; var rows = d.rows || [], hx = 1 + M.num(d.help_pct) / 100, own = 0, help = 0;
      rows.forEach(function (r) { if (r.help) help += M.num(r.hours); else own += M.num(r.hours); });
      var adj = d.adjust && M.num(d.adjust.pct) ? d.adjust : null, counted = M.num(x.points);
      infoModal(esc(d.code || x.code) + " · how my share was worked out", '<div class="sub">' + esc(d.title || "") + "</div>" +
        '<div id="mh-t"></div>' + calcTable([
          line("My hours on my own stages", esc(hrs(own))),
          help ? line("My help hours (accepted help request) × " + esc(hx), esc(hrs(help)) + " × " + esc(hx) + " = " + esc(hrs(M.r2(help * hx)))) : "",
          adj ? line("Admin change " + esc((adj.pct > 0 ? "+" : "") + adj.pct + "%") + ' <span class="why">' + esc(adj.reason || "") + "</span>", esc((adj.pct > 0 ? "+" : "") + adj.pct + "%")) : "",
          line("<b>Counted hours</b>", "<b>" + esc(pts(counted)) + "</b>", "tot"),
          line("× rate of the period (same for everybody)", esc(rupee(rate))),
          line("<b>My share from this project</b>", "<b>" + esc(inr(x.amount)) + "</b>", "big")]));
      M.table($("mh-t"), { rows: rows, empty: "No hours written.", columns: [{ key: "date", label: "Date", fmt: function (r) { return esc(M.fmtDate(r.date)); } },
        { key: "stage", label: "Stage", fmt: function (r) { return esc(r.stage || "") + (r.help ? ' <span class="pill ok">🙋 help</span>' : ""); } }, { key: "hours", label: "Hours", num: true }, { key: "note", label: "What" }] });
    }).catch(function (e) { M.toast(M.msg(e), true); });
  }
  // admin: one project step by step – value → costs → profit → pool → owner part / team part
  function projectHow(p, rate) {
    var R = S.rules || {}, q = M.num(p.quality), base = M.r2(Math.max(M.num(p.net), 0) * M.num(R.pool_pct) / 100);
    infoModal(esc(p.code) + " · how the pool was worked out", '<div class="sub">' + esc(p.title || "") + " · owner " + esc(p.owner || "-") + "</div>" + calcTable([
      line("Order value", esc(inr(p.value))),
      line("− Material", esc(inr(p.material))), line("− Bought-out", esc(inr(p.bought_out))), line("− Other cost", esc(inr(p.other))),
      line("− Work hours cost (hours written × rate per person)", esc(inr(p.labour))),
      line("− Office cost (" + esc(R.overhead_pct) + "% of the order value)", esc(inr(p.overhead))),
      line("<b>= Profit</b>", "<b>" + esc(inr(p.net)) + "</b>", "tot"),
      line("× " + esc(R.pool_pct) + "% to Team Share", esc(inr(base))),
      line(q > 1 ? "× " + esc(q) + " delivered on time (+" + esc(R.ontime_pct) + "%)" : q < 1 ? "× " + esc(q) + " delivered late (−" + esc(R.late_pct) + "%)" : "× 1 (no deadline given)",
        esc(p.target_date ? "deadline " + M.fmtDate(p.target_date) + " · delivered " + M.fmtDate(p.done_date) : "-")),
      line("<b>= Pool of this project</b>", "<b>" + esc(inr(p.pool)) + "</b>", "big"),
      line("→ Owner part (" + esc(R.owner_pct) + "%) to " + esc(p.owner || "-"), esc(inr(p.owner_amt))),
      line("→ Team part: goes to the common pot, shared by counted hours at " + esc(rupee(rate)) + "/h", esc(inr(M.num(p.pool) - M.num(p.owner_amt))))]) +
      '<h3>Who worked</h3><div id="ph-t"></div>');
    M.table($("ph-t"), { rows: p.people || [], empty: "No hours written on this project.", columns: [{ key: "person", label: "Person" },
      { key: "hours", label: "Hours", num: true, fmt: function (x) { return esc(hrs(x.hours)) + (M.num(x.help_hours) ? ' <span class="why">(' + esc(hrs(x.help_hours)) + " help)</span>" : ""); } },
      { key: "points", label: "Counted h", num: true }, { key: "amt", label: "× " + rupee(rate), num: true, fmt: function (x) { return "<b>" + esc(inr(M.num(x.points) * rate)) + "</b>"; } },
      { key: "adj", label: "Admin change", fmt: function (x) { return x.adj ? esc((x.adj > 0 ? "+" : "") + x.adj + "% · " + (x.adj_reason || "")) : ""; } }] });
  }
  // admin: one person – every project, counted hours × rate, + owner part
  function personHow(x, rate) {
    var rows = (x.projects || []).map(function (p) { return { code: p.code, kind: "Hours", hours: p.hours, help: p.help_hours, points: p.points, amount: p.amount }; })
      .concat((x.owned || []).map(function (p) { return { code: p.code, kind: "Owner part", hours: "", help: "", points: "", amount: p.amount }; }));
    infoModal(esc(x.person) + " · how the share was worked out", calcTable([
      line("Counted hours (all projects)", esc(pts(x.points))), line("× rate of the period", esc(rupee(rate))),
      line("= From hours", esc(inr(x.team_amt))), line("+ Owner part of own projects", esc(inr(x.owner_amt))),
      line("<b>= Total</b>", "<b>" + esc(inr(x.total)) + "</b>", "big")]) + '<div id="ps-t"></div>');
    M.table($("ps-t"), { rows: rows, columns: [{ key: "code", label: "Project" }, { key: "kind", label: "As" },
      { key: "hours", label: "Hours", num: true, fmt: function (r) { return r.hours === "" ? "" : esc(hrs(r.hours)) + (M.num(r.help) ? ' <span class="why">(' + esc(hrs(r.help)) + " help)</span>" : ""); } },
      { key: "points", label: "Counted h", num: true }, { key: "amount", label: "₹", num: true, fmt: function (r) { return "<b>" + esc(inr(r.amount)) + "</b>"; } }] });
  }

  /* ======================= 💰 My share ======================= */
  function myTab(el) {
    return loadRules().then(function () { return rpc("share_my", { p_from: S.from }); }).then(function (d) {
      var p = d.period || {}, w = d.waiting || {}, r = d.rules || {};
      var runH = (d.running || []).reduce(function (a, x) { return a + M.num(x.hours); }, 0);
      el.innerHTML = '<div class="card"><div class="bar"><h3 style="margin:0">💰 My share · ' + esc(d.me) + "</h3>" + periodSel("my-p") +
        (d.approved ? '<span class="pill ok">✔ Approved – final</span>' : '<span class="pill warn">Not approved yet – it can still change</span>') +
        '<span class="grow"></span><button class="btn sm" id="my-flag">✋ Not fair? Tell the admin</button></div><div id="my-k"></div></div>' +
        '<div class="grid gap"><div class="card"><h3 style="margin-top:0">This period – projects that brought my share</h3><div id="my-pr"></div></div>' +
        '<div class="card"><h3 style="margin-top:0">Coming next</h3><div id="my-next"></div></div></div>' +
        '<div class="grid gap"><div class="card"><h3 style="margin-top:0">My hours written (last 40)</h3><div class="why">Entries written by a team lead for you are marked ✍. Check them – if something is wrong, tell the admin.</div><div id="my-en"></div></div>' +
        '<div class="card"><h3 style="margin-top:0">Earlier periods</h3><div id="my-h"></div>' + ((d.flags || []).length ? '<h3>My notes to the admin</h3><div id="my-fl"></div>' : "") + "</div></div>" +
        '<div class="card gap">' + howHtml(r) + "</div>";
      var rate = M.num((d.period_totals || {}).rate), extra = M.r2(M.num(p.points) - M.num(p.hours));
      $("my-k").insertAdjacentHTML("beforebegin", '<div class="sum"><div class="sum-r">This period: <b>1 counted hour = ' + esc(rupee(rate)) + "</b></div>" +
        '<div class="sum-l">My hours <b>' + esc(M.r2(M.num(p.hours))) + "</b>" + (extra > 0 ? " + help extra <b>" + esc(extra) + "</b>" : extra < 0 ? " − admin change <b>" + esc(-extra) + "</b>" : "") +
        " = <b>" + esc(M.r2(M.num(p.points))) + " counted hours</b> × " + esc(rupee(rate)) + " = <b>" + esc(inr(p.team_amt)) + "</b>" +
        (M.num(p.owner_amt) ? " + owner part <b>" + esc(inr(p.owner_amt)) + "</b>" : "") + ' = <b class="big">' + esc(inr(p.total)) + "</b></div></div>");
      var mine = function (title, list, note) {
        infoModal(title, (note ? '<p class="why">' + note + "</p>" : "") + '<div id="my-how"></div>');
        M.table($("my-how"), { rows: list, empty: "Nothing here yet.", columns: [{ key: "code", label: "Project" }, { key: "kind", label: "As" },
          { key: "hours", label: "My hours", num: true, fmt: function (x) { return x.hours === "" ? "" : esc(hrs(x.hours)) + (M.num(x.help) ? ' <span class="why">(' + esc(hrs(x.help)) + " help)</span>" : ""); } },
          { key: "points", label: "Counted h", num: true, fmt: function (x) { return x.points === "" ? "" : esc(pts(x.points)); } },
          { key: "amount", label: "₹", num: true, fmt: function (x) { return x.amount == null ? '<span class="why">when paid</span>' : "<b>" + esc(inr(x.amount)) + "</b>"; } }],
          actions: function (x) { return x.id && x.kind === "Hours" ? '<button class="btn sm" data-act="how">How?</button>' : ""; }, on: { how: function (x) { myProjectHow(x, rate); } },
          foot: function (rs) { return ["Total", "", "", "", inr(rs.reduce(function (a, x) { return a + M.num(x.amount); }, 0)), ""]; } });
      };
      var workRows = (p.projects || []).map(function (x) { return { id: x.id, code: x.code, kind: "Hours", hours: x.hours, help: x.help_hours, points: x.points, amount: x.amount }; });
      var ownRows = (p.owned || []).map(function (x) { return { id: x.id, code: x.code, kind: "Owner part", hours: "", help: "", points: "", amount: x.amount }; });
      M.counts("my-k", [{ label: d.approved ? "My share (final)" : "My share so far", value: inr(p.total), cls: "g6", sub: M.r2(M.num(p.points)) + " counted hours",
          onClick: function () { mine("How my share was worked out", workRows.concat(ownRows), "Each project: my counted hours × " + rupee(rate) + ". Press “How?” to see the hours stage by stage."); } },
        { label: "From my hours", value: inr(p.team_amt), cls: "g1", sub: M.num(p.help_hours) ? hrs(p.help_hours) + " as helper" : "",
          onClick: function () { mine("My hours, project by project", workRows, "Counted hours × " + rupee(rate) + " (help hours count " + helpX(r) + "×)."); } },
        { label: "As project owner", value: inr(p.owner_amt), cls: "g2", sub: (p.owned || []).length + " project(s)",
          onClick: function () { mine("Owner part of my projects", ownRows, "As owner I get " + esc(r.owner_pct) + "% of the pool of my own delivered and paid projects."); } },
        { label: "Waiting for payment", value: inr(w.total), cls: "g3", sub: "about – comes when the customer pays",
          onClick: function () { mine("Delivered – waiting for the customer's payment", (w.projects || []).map(function (x) { return { id: x.id, code: x.code, kind: "Hours", hours: x.hours, help: x.help_hours, points: x.points, amount: x.amount }; })
            .concat((w.owned || []).map(function (x) { return { code: x.code, kind: "Owner part", hours: "", help: "", points: "", amount: x.amount }; })), "About – the exact amount is known when the payment comes and the period is approved."); } },
        { label: "Hours on running projects", value: hrs(runH), cls: "g5", sub: (d.running || []).length + " project(s) – they count when delivered and paid",
          onClick: function () { mine("My hours on projects still running", (d.running || []).map(function (x) { return { code: x.code, kind: x.state === "On hold" ? "On hold" : "Running", hours: x.hours, help: 0, points: "", amount: null }; }), "These hours count when the project is delivered and paid."); } }]);
      var rows = (p.projects || []).map(function (x) { return { id: x.id, code: x.code, hours: x.hours, help: x.help_hours, points: x.points, amount: x.amount, kind: "Work" }; })
        .concat((p.owned || []).map(function (x) { return { code: x.code, hours: "", help: "", points: "", amount: x.amount, kind: "Owner" }; }));
      M.table($("my-pr"), { rows: rows, empty: "Nothing in this period yet. Your share comes when projects you worked on are delivered and paid.", columns: [
        { key: "code", label: "Project" }, { key: "kind", label: "As" }, { key: "hours", label: "Hours", num: true, fmt: function (x) { return x.hours === "" ? "" : esc(hrs(x.hours)) + (M.num(x.help) ? ' <span class="why">(' + esc(hrs(x.help)) + " help)</span>" : ""); } },
        { key: "points", label: "Counted h", num: true, fmt: function (x) { return x.points === "" ? "" : esc(pts(x.points)); } }, { key: "amount", label: "Share", num: true, fmt: function (x) { return "<b>" + esc(inr(x.amount)) + "</b>"; } }],
        actions: function (x) { return x.kind === "Work" ? '<button class="btn sm" data-act="how">How?</button>' : ""; }, on: { how: function (x) { myProjectHow(x, rate); } } });
      var next = (w.projects || []).map(function (x) { return { code: x.code, what: "Delivered – waiting for payment", hours: x.hours, amount: x.amount }; })
        .concat((d.running || []).map(function (x) { return { code: x.code, what: x.state === "On hold" ? "On hold" : "Running", hours: x.hours, amount: null }; }));
      M.table($("my-next"), { rows: next, empty: "No hours on running projects yet.", columns: [{ key: "code", label: "Project" }, { key: "what", label: "Now" },
        { key: "hours", label: "My hours", num: true, fmt: function (x) { return esc(hrs(x.hours)); } }, { key: "amount", label: "About", num: true, fmt: function (x) { return x.amount == null ? '<span class="why">when paid</span>' : esc(inr(x.amount)); } }] });
      M.table($("my-en"), { rows: d.entries || [], empty: "No hours written yet. Write them in PMS → ✍ My work.", columns: [
        { key: "date", label: "Date", fmt: function (x) { return esc(M.fmtDate(x.date)); } }, { key: "code", label: "Project", fmt: function (x) { return esc(x.code) + '<div class="why">' + esc(x.stage || "") + "</div>"; } },
        { key: "hours", label: "h", num: true }, { key: "note", label: "What", fmt: function (x) { return (x.by_other ? "✍ " : "") + esc(x.note || ""); } }] });
      M.table($("my-h"), { rows: d.history || [], empty: "No approved period yet.", columns: [{ key: "from", label: "Period", fmt: function (x) { return esc(pLabel(x.from)); } }, { key: "total", label: "My share", num: true, fmt: function (x) { return "<b>" + esc(inr(x.total)) + "</b>"; } }] });
      if ($("my-fl")) M.table($("my-fl"), { rows: d.flags, columns: [{ key: "created_at", label: "Date", fmt: function (x) { return esc(M.fmtDate(String(x.created_at).slice(0, 10))); } }, { key: "note", label: "I wrote" },
        { key: "answer", label: "Answer", fmt: function (x) { return x.status === "Answered" ? esc(x.answer || "") : '<span class="why">waiting</span>'; } }] });
      $("my-p").onchange = function () { S.from = this.value; A.show("my"); };
      $("my-flag").onclick = function () {
        M.modalForm('<h2>✋ Not fair? Tell the admin</h2><p class="why">Write what is not right – hours, a project, the share. Only the admin reads it and answers here.</p><textarea id="fl-n" rows="4" style="width:100%"></textarea>', "Send to the admin", function () {
          return rpc("share_flag", { p: { note: $("fl-n").value, period: S.from } }).then(function () { M.toast("Sent to the admin."); A.show("my", true); });
        });
      };
    });
  }

  /* ======================= 🙋 Help requests ======================= */
  function helpTab(el) {
    return Promise.all([rpc("share_help_list"), people(), loadRules()]).then(function (r) {
      var d = r[0] || {}, toMe = d.to_me || [], open = toMe.filter(function (x) { return x.status === "Asked"; });
      el.innerHTML = '<div class="card"><h3 style="margin-top:0">🙋 Help requests</h3><p class="why">Stuck or late on a stage? Ask a colleague for help. When they accept, they are put on that stage and their hours there count <b>' + esc(1 + M.num(S.rules.help_pct) / 100) + "×</b> (10 hours of help = " + esc(10 * (1 + M.num(S.rules.help_pct) / 100)) + " counted hours). Helping is worth as much as working on your own project – and the whole team gains when a project goes out on time.</p>" +
        '<div class="bar"><button class="btn pri" id="hp-new">＋ Ask for help</button></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">Asked to me' + (open.length ? ' <span class="pill warn">' + open.length + " waiting</span>" : "") + '</h3><div id="hp-me"></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">Asked by me</h3><div id="hp-by"></div></div>';
      var stCls = function (s) { return s === "Accepted" ? "ok" : s === "Asked" ? "warn" : s === "Declined" ? "bad" : ""; };
      M.table($("hp-me"), { rows: toMe, empty: "Nobody asked you yet.", columns: [
        { key: "code", label: "Project · stage", fmt: function (x) { return "<b>" + esc(x.code) + "</b> · " + esc(x.stage || "") + '<div class="why">' + esc(x.title || "") + "</div>"; } },
        { key: "asked_by", label: "Asked by" }, { key: "hours", label: "About", num: true, fmt: function (x) { return x.hours ? esc(hrs(x.hours)) : ""; } }, { key: "note", label: "What" },
        { key: "status", label: "Status", fmt: function (x) { return '<span class="pill ' + stCls(x.status) + '">' + esc(x.status) + "</span>" + (x.answer_note ? '<div class="why">' + esc(x.answer_note) + "</div>" : ""); } }],
        actions: function (x) { return x.status === "Asked" ? '<button class="btn sm pri" data-act="yes">✔ I will help</button> <button class="btn sm" data-act="no">Not now</button>' : ""; },
        on: { yes: function (x) { rpc("share_help_answer", { p_id: x.id, p_accept: true, p_note: "" }).then(function () { M.toast("Thank you! You are on the stage now – write your hours there."); A.show("help", true); }).catch(function (e) { M.toast(M.msg(e), true); }); },
          no: function (x) { M.modalForm('<h2>Not now</h2><p class="why">Write in one line why (e.g. busy with MH0560 until Friday). It helps the owner plan.</p><input id="hn-n" style="width:100%">', "Send", function () {
            return rpc("share_help_answer", { p_id: x.id, p_accept: false, p_note: $("hn-n").value }).then(function () { A.show("help", true); }); }); } } });
      M.table($("hp-by"), { rows: d.by_me || [], empty: "You did not ask anybody yet.", columns: [
        { key: "code", label: "Project · stage", fmt: function (x) { return "<b>" + esc(x.code) + "</b> · " + esc(x.stage || ""); } }, { key: "person", label: "Asked" }, { key: "note", label: "What" },
        { key: "status", label: "Status", fmt: function (x) { return '<span class="pill ' + stCls(x.status) + '">' + esc(x.status) + "</span>" + (x.answer_note ? '<div class="why">' + esc(x.answer_note) + "</div>" : ""); } }],
        actions: function (x) { return x.status === "Asked" ? '<button class="btn sm" data-act="cancel">Cancel</button>' : ""; },
        on: { cancel: function (x) { rpc("share_help_answer", { p_id: x.id, p_accept: false, p_note: "" }).then(function () { A.show("help", true); }).catch(function (e) { M.toast(M.msg(e), true); }); } } });
      $("hp-new").onclick = function () { stagePicker("Ask for help", true, function (o) { return rpc("share_help_ask", { p: o }).then(function () { M.toast("Asked " + o.person + "."); A.show("help", true); }); }); };
    });
  }

  // choose a pending project and one of its open stages (+ person, hours, note)
  function stagePicker(title, isHelp, save) {
    return Promise.all([M.all("pm_projects", { order: "project_code" }), M.all("pm_stages", { order: "id" }), people()]).then(function (r) {
      var ps = r[0].filter(function (p) { return p.state === "Active" || p.state === "On hold"; }), st = r[1];
      var stOf = function (id) { return st.filter(function (s) { return s.project_id === id && s.status !== "Done" && s.status !== "Skipped"; }).sort(function (a, b) { return a.seq - b.seq; }); };
      M.modalForm("<h2>" + esc(title) + '</h2><div class="fgrid">' +
        '<div class="full"><label>Project</label><input id="sp-q" list="sp-ql" placeholder="Type the code or name (e.g. MH0560)"><datalist id="sp-ql">' + ps.map(function (p) { return '<option value="' + esc(p.project_code + " · " + (p.title || "")) + '">'; }).join("") + "</datalist></div>" +
        '<div class="full"><label>Stage</label><select id="sp-s"><option value="">First choose the project</option></select></div>' +
        '<div><label>' + (isHelp ? "Who should help" : "Person") + '</label><select id="sp-w"><option value="">Choose</option>' + S.people.map(function (n) { return "<option>" + esc(n) + "</option>"; }).join("") + "</select></div>" +
        '<div><label>' + (isHelp ? "About how many hours" : "Hours") + '</label><input id="sp-h" type="number" step="0.25" min="0" max="16" inputmode="decimal"></div>' +
        (isHelp ? "" : '<div><label>Date</label><input id="sp-d" type="date" value="' + M.today() + '"></div>') +
        '<div class="full"><label>' + (isHelp ? "What is needed" : "What was done (one line)") + '</label><input id="sp-n"></div></div>', isHelp ? "Ask" : "Save", function () {
        var p = pick(); if (!p) throw new Error("Choose the project from the list.");
        return save({ stage_id: $("sp-s").value, person: $("sp-w").value, hours: $("sp-h").value, note: $("sp-n").value, u_date: $("sp-d") ? $("sp-d").value : "" });
      });
      var pick = function () { var v = $("sp-q").value.split(" · ")[0].trim().toUpperCase(); return ps.filter(function (p) { return p.project_code === v; })[0]; };
      $("sp-q").oninput = function () { var p = pick(); $("sp-s").innerHTML = p ? stOf(p.id).map(function (s) { return '<option value="' + s.id + '">' + esc(s.name) + (s.owners && s.owners.length ? " · " + esc(s.owners.join(", ")) : "") + "</option>"; }).join("") || '<option value="">No open stage</option>' : '<option value="">First choose the project</option>'; };
    });
  }

  /* ======================= ✍ Team entry (team lead: people without a login) ======================= */
  function entryTab(el) {
    el.innerHTML = '<div class="card"><h3 style="margin-top:0">✍ Team entry</h3><p class="why">For team leads: write hours for a person who has no login (e.g. technicians), within the last 14 days. The entry shows “written by you”, and the person sees it in their share. People with a login write their own hours in PMS → ✍ My work.</p>' +
      '<div class="bar"><button class="btn pri" id="te-new">＋ Write hours for someone</button></div></div>';
    $("te-new").onclick = function () { stagePicker("Write hours for someone", false, function (o) { return rpc("share_log_for", { p: o }).then(function () { M.toast("Saved for " + o.person + "."); }); }); };
    return Promise.resolve();
  }

  /* ======================= admin data ======================= */
  function adminData() { return loadRules().then(function () { return rpc("share_admin", { p_from: S.from }); }); }

  /* ======================= 📊 Dashboard (admin) ======================= */
  function dashTab(el) {
    return adminData().then(function (d) {
      var c = d.calc || {}, t = c.totals || {}, w = d.waiting || {};
      el.innerHTML = '<div class="card"><div class="bar"><h3 style="margin:0">📊 Team Share</h3>' + periodSel("ds-p") + (d.approved ? '<span class="pill ok">✔ Approved</span>' : '<span class="pill warn">Open</span>') + "</div><div id='ds-k'></div></div>" +
        ((d.flags || []).length ? '<div class="card gap warnbox"><b>✋ ' + d.flags.length + " note(s) from the team</b> – answer them in ✅ Approve.</div>" : "") +
        '<div class="grid dgrid gap">' + ["Share per person", "Pool per project", "Counted hours per team (stage type)", "Helper hours per person", "Owner part per owner", "Waiting for payment – per project"].map(function (h, i) { return '<div class="card"><h3>' + h + '</h3><div id="ds-' + i + '"></div></div>'; }).join("") + "</div>" +
        '<p class="why gap">Click any card or chart slice to see how it was worked out.</p><div class="card gap"><h3 style="margin-top:0">To check</h3><div id="ds-chk"></div></div>';
      var rate = M.num(t.rate), wrate = M.num((w.totals || {}).rate);
      var projList = function (title, list, r2, note) {
        infoModal(title, (note ? '<p class="why">' + note + "</p>" : "") + '<div id="pl-t"></div>');
        M.table($("pl-t"), { rows: list, empty: "No project here.", columns: [{ key: "code", label: "Project", fmt: function (p) { return "<b>" + esc(p.code) + '</b><div class="why">' + esc(p.owner || "") + "</div>"; } },
          { key: "value", label: "Value", num: true, fmt: function (p) { return esc(inr(p.value)); } },
          { key: "cost", label: "Costs", num: true, fmt: function (p) { return esc(inr(M.num(p.material) + M.num(p.bought_out) + M.num(p.other))); } },
          { key: "labour", label: "Hours cost", num: true, fmt: function (p) { return esc(inr(p.labour)); } }, { key: "overhead", label: "Office", num: true, fmt: function (p) { return esc(inr(p.overhead)); } },
          { key: "net", label: "Profit", num: true, fmt: function (p) { return esc(inr(p.net)); } }, { key: "quality", label: "On time ×", num: true },
          { key: "pool", label: "Pool", num: true, fmt: function (p) { return "<b>" + esc(inr(p.pool)) + "</b>"; } }, { key: "owner_amt", label: "Owner part", num: true, fmt: function (p) { return esc(inr(p.owner_amt)); } }],
          actions: function () { return '<button class="btn sm" data-act="how">How?</button>'; }, on: { how: function (p) { projectHow(p, r2); } },
          foot: function (rs) { var sm = function (k) { return inr(rs.reduce(function (a, p) { return a + M.num(p[k]); }, 0)); }; return ["Total", sm("value"), "", sm("labour"), sm("overhead"), sm("net"), "", sm("pool"), sm("owner_amt"), ""]; } });
      };
      var pplList = function (title) {
        infoModal(title, '<p class="why">Counted hours × ' + esc(rupee(rate)) + " + owner part = share.</p><div id='pp-t'></div>");
        M.table($("pp-t"), { rows: c.people || [], columns: [{ key: "person", label: "Person" }, { key: "hours", label: "Hours", num: true, fmt: function (x) { return esc(hrs(x.hours)); } },
          { key: "points", label: "Counted h", num: true }, { key: "team_amt", label: "× " + rupee(rate), num: true, fmt: function (x) { return esc(inr(x.team_amt)); } },
          { key: "owner_amt", label: "+ Owner part", num: true, fmt: function (x) { return esc(inr(x.owner_amt)); } }, { key: "total", label: "= Total", num: true, fmt: function (x) { return "<b>" + esc(inr(x.total)) + "</b>"; } }],
          actions: function () { return '<button class="btn sm" data-act="how">How?</button>'; }, on: { how: function (x) { personHow(x, rate); } },
          foot: function (rs) { return ["Total", "", "", "", "", inr(rs.reduce(function (a, x) { return a + M.num(x.total); }, 0)), ""]; } });
      };
      M.counts("ds-k", [{ label: "Pool this period", value: lakh(t.pool), cls: "g6", sub: (t.projects || 0) + " paid project(s)", onClick: function () { projList("Pool of the period – project by project", c.projects || [], rate, "Profit × " + esc((S.rules || {}).pool_pct) + "% × on-time factor = pool. Press “How?” for the steps."); } },
        { label: "Owner part", value: lakh(t.owner_part), cls: "g2", onClick: function () { projList("Owner part – " + esc((S.rules || {}).owner_pct) + "% of each project's pool", c.projects || [], rate); } },
        { label: "Shared by hours", value: lakh(t.team_pot), cls: "g1", sub: "1 counted hour = " + rupee(t.rate) + " · " + pts(t.points) + " h", onClick: function () { pplList("Rate per hour: " + inr(t.team_pot) + " ÷ " + pts(t.points) + " counted hours = " + rupee(rate)); } },
        { label: "Waiting for payment", value: lakh((w.totals || {}).pool), cls: "g3", sub: ((w.totals || {}).projects || 0) + " delivered project(s)", onClick: function () { projList("Delivered – waiting for payment", w.projects || [], wrate, "These count in the period in which the payment comes."); } },
        { label: "People", value: (c.people || []).length, cls: "g5", onClick: function () { pplList("Everybody's share"); } }]);
      var ppl = c.people || [];
      var byName = function (l, k, v) { return (l || []).filter(function (x) { return x[k] === v; })[0]; };
      M.pie("ds-0", ppl.map(function (p) { return { label: p.person, value: M.num(p.total) }; }), { donut: true, fmt: lakh, centerLabel: "to share", onClick: function (l) { var x = byName(ppl, "person", l); if (x) personHow(x, rate); } });
      M.pie("ds-1", (c.projects || []).map(function (p) { return { label: p.code, value: M.num(p.pool) }; }).sort(function (a, b) { return b.value - a.value; }), { donut: true, top: 8, fmt: lakh, centerLabel: "pool", onClick: function (l) { var x = byName(c.projects, "code", l); if (x) projectHow(x, rate); } });
      M.pie("ds-2", teamPoints(c), { donut: true, centerLabel: "hours", fmt: hrs });
      M.pie("ds-3", ppl.filter(function (p) { return M.num(p.help_hours); }).map(function (p) { return { label: p.person, value: M.num(p.help_hours) }; }), { donut: true, centerLabel: "help hours", fmt: hrs });
      M.pie("ds-4", ppl.filter(function (p) { return M.num(p.owner_amt); }).map(function (p) { return { label: p.person, value: M.num(p.owner_amt) }; }), { donut: true, fmt: lakh, centerLabel: "owner part", onClick: function (l) { var x = byName(ppl, "person", l); if (x) personHow(x, rate); } });
      M.pie("ds-5", (w.projects || []).map(function (p) { return { label: p.code, value: M.num(p.pool) }; }).sort(function (a, b) { return b.value - a.value; }), { donut: true, top: 8, fmt: lakh, centerLabel: "waiting", onClick: function (l) { var x = byName(w.projects, "code", l); if (x) projectHow(x, wrate); } });
      var chk = [];
      (c.projects || []).concat(w.projects || []).forEach(function (p) {
        if (!M.num(p.material) && !M.num(p.bought_out)) chk.push({ code: p.code, what: "No material / bought-out cost entered – profit looks too high" });
        if (!(p.people || []).length) chk.push({ code: p.code, what: "No hours written on this project – the team part has nobody to go to" });
        if (M.num(p.net) < 0) chk.push({ code: p.code, what: "Loss: costs are more than the order value – no pool" });
      });
      (c.over_plan || []).forEach(function (o) { chk.push({ code: o.code, what: o.stage + ": " + hrs(o.hours) + " written, plan " + hrs(o.plan) + " – check, and change in 📁 Projects → People if needed" }); });
      M.table($("ds-chk"), { rows: chk, empty: "Nothing to check. 👍", columns: [{ key: "code", label: "Project" }, { key: "what", label: "Check" }] });
      $("ds-p").onchange = function () { S.from = this.value; A.show("dash"); };
    });
  }
  // points per team (from the stage -> team list); falls back to the main team of each person
  function teamPoints(c) {
    if ((c.teams || []).length) return c.teams.map(function (t) { return { label: t.team, value: M.num(t.points) }; }).filter(function (x) { return x.value > 0; });
    var o = {}; (c.people || []).forEach(function (p) { var t = (S.rateTeam || {})[p.person] || "Not set"; o[t] = (o[t] || 0) + M.num(p.points); });
    return Object.keys(o).map(function (k) { return { label: k, value: M.r2(o[k]) }; }).filter(function (x) { return x.value > 0; }).sort(function (a, b) { return b.value - a.value; });
  }

  /* ======================= 📁 Projects (admin): costs, payment, people ======================= */
  function projectsTab(el) {
    return Promise.all([adminData(), M.all("pm_projects", { order: "project_code" }), M.all("share_projects"), M.all("pm_money"), M.all("share_adjust")]).then(function (r) {
      var d = r[0], all = r[1].filter(function (p) { return p.state === "Completed"; }), sp = {}, mon = {}, calcBy = {};
      r[2].forEach(function (x) { sp[x.project_id] = x; }); r[3].forEach(function (x) { mon[x.project_id] = x; });
      ((d.calc || {}).projects || []).concat((d.waiting || {}).projects || []).forEach(function (p) { calcBy[p.id] = p; });
      var F = { q: "", show: "todo" };
      el.innerHTML = '<div class="card"><h3 style="margin-top:0">📁 Delivered projects</h3><p class="why">Enter the costs of each delivered project and tick <b>Payment received</b> with the date – the project then counts in the period of that date. Untick “count in” for a project that should not be shared (e.g. trading, repair). Projects from the Excel list (delivered before Team Share) are kept apart under “Old”.</p>' +
        '<div class="bar"><input id="pj-q" type="search" placeholder="🔍 Code, name, owner"><select id="pj-s"><option value="todo">Waiting for payment</option><option value="period">Paid in ' + esc(pLabel(S.from)) + '</option><option value="nocost">No cost entered</option><option value="out">Not counted</option><option value="old">Old – from the Excel list</option><option value="*">All delivered</option></select>' + periodSel("pj-p") + '</div><div id="pj-t"></div></div>';
      var draw = function () {
        F.q = $("pj-q").value.trim().toLowerCase(); F.show = $("pj-s").value;
        var rows = all.filter(function (p) {
          var x = sp[p.id] || {}, inc = x.include !== false, old = p.created_by === "excel-import" && !sp[p.id];
          // projects from the Excel list (delivered before Team Share) stay out unless the admin opens one
          if (F.show === "old") { if (!old) return false; }
          else if (F.show !== "*" && old) return false;
          if (F.show === "todo" && !(inc && !x.paid)) return false;
          if (F.show === "period" && !(calcBy[p.id] && x.paid)) return false;
          if (F.show === "nocost" && !(inc && !M.num(x.material) && !M.num(x.bought_out))) return false;
          if (F.show === "out" && inc) return false;
          return !F.q || [p.project_code, p.title, p.engineer].join(" ").toLowerCase().indexOf(F.q) >= 0;
        });
        M.table($("pj-t"), { rows: rows, empty: "No projects here.", columns: [
          { key: "project_code", label: "Project", fmt: function (p) { return "<b>" + esc(p.project_code) + '</b><div class="why">' + esc(p.title || "") + "</div>"; } }, { key: "engineer", label: "Owner" },
          { key: "v", label: "Value", num: true, fmt: function (p) { var m = mon[p.id]; return m ? esc((m.po_currency === "USD" ? "USD " + M.num(m.po_value).toLocaleString("en-US") : inr(m.po_value))) : "-"; } },
          { key: "c", label: "Costs", num: true, fmt: function (p) { var x = sp[p.id] || {}, s = M.num(x.material) + M.num(x.bought_out) + M.num(x.other_cost); return s ? esc(inr(s)) : '<span class="late">not entered</span>'; } },
          { key: "net", label: "Profit", num: true, fmt: function (p) { var c = calcBy[p.id]; return c ? esc(inr(c.net)) : '<span class="why">-</span>'; } },
          { key: "pool", label: "Pool", num: true, fmt: function (p) { var c = calcBy[p.id]; return c ? "<b>" + esc(inr(c.pool)) + "</b>" : ""; } },
          { key: "pay", label: "Payment", fmt: function (p) { var x = sp[p.id] || {}; return x.include === false ? '<span class="why">not counted</span>' : x.paid ? '<span class="pill ok">✔ ' + esc(M.fmtDate(x.paid_date)) + "</span>" : '<span class="pill warn">waiting</span>'; } }],
          actions: function (p) { return '<button class="btn sm" data-act="edit">Costs / payment</button> <button class="btn sm" data-act="ppl">People</button>' + (calcBy[p.id] ? ' <button class="btn sm" data-act="how">How?</button>' : ""); },
          on: { edit: function (p) { editCosts(p, sp[p.id] || {}); }, ppl: function (p) { peopleModal(p, calcBy[p.id], r[4]); },
            how: function (p) { var c = calcBy[p.id], paidIn = ((d.calc || {}).projects || []).some(function (x) { return x.id === p.id; }); projectHow(c, M.num(((paidIn ? d.calc : d.waiting) || {}).totals ? ((paidIn ? d.calc : d.waiting).totals.rate) : 0)); } } });
      };
      $("pj-q").oninput = M.debounce(draw, 150); $("pj-s").onchange = draw; $("pj-p").onchange = function () { S.from = this.value; A.show("projects"); }; draw();
    });
  }
  function editCosts(p, x) {
    M.modalForm("<h2>" + esc(p.project_code) + " · costs and payment</h2><div class='sub'>" + esc(p.title || "") + "</div>" + M.formHtml([
      { key: "material", label: "Material cost (₹)", type: "number", min: 0 }, { key: "bought_out", label: "Bought-out items (₹)", type: "number", min: 0 },
      { key: "other_cost", label: "Other cost (₹) – courier, travel, outside work", type: "number", min: 0 }, { key: "include", label: "Count this project in Team Share", type: "checkbox", "default": true },
      { key: "paid", label: "Payment received", type: "checkbox" }, { key: "paid_date", label: "Payment date", type: "date" }, { key: "note", label: "Note", full: true }],
      { material: x.material, bought_out: x.bought_out, other_cost: x.other_cost, include: x.include !== false, paid: !!x.paid, paid_date: x.paid_date, note: x.note }, "ec-") +
      '<p class="why">Work hours cost is added by itself from the hours written in PMS (rate per person in ⚙ Rules).</p>', "Save", function () {
      var o = M.readForm([{ key: "material", type: "number" }, { key: "bought_out", type: "number" }, { key: "other_cost", type: "number" }, { key: "include", type: "checkbox" }, { key: "paid", type: "checkbox" }, { key: "paid_date", type: "date" }, { key: "note" }], "ec-");
      if (o.paid && !o.paid_date) throw new Error("Enter the payment date.");
      o.project_id = p.id; o.updated_by = A.me.name; o.updated_at = new Date().toISOString();
      return M.upsert("share_projects", [o], "project_id").then(function () { M.toast("Saved."); A.show("projects", true); });
    });
  }
  function peopleModal(p, c, adj) {
    var ppl = (c && c.people) || [], max = M.num((S.rules || {}).max_adjust) || 25;
    M.openModal("<h2>" + esc(p.project_code) + " · who worked</h2><div class='sub'>Hours written in PMS. The admin can change a person's counted hours by up to ±" + max + "% with a reason (e.g. worked without writing hours, or wrote too many).</div><div id='pm-t'></div>" +
      '<div class="foot"><button class="btn pri" id="pm-x">Close</button></div>', { wide: true, noFocus: true });
    M.table($("pm-t"), { rows: ppl, empty: c ? "No hours written on this project." : "Enter the costs first (or tick payment) to see the people.", columns: [
      { key: "person", label: "Person" }, { key: "hours", label: "Hours", num: true, fmt: function (x) { return esc(hrs(x.hours)) + (M.num(x.help_hours) ? ' <span class="why">(' + esc(hrs(x.help_hours)) + " help)</span>" : ""); } },
      { key: "points", label: "Counted h", num: true }, { key: "adj", label: "Change", fmt: function (x) { return x.adj ? esc((x.adj > 0 ? "+" : "") + x.adj + "% · " + (x.adj_reason || "")) : ""; } }],
      actions: function () { return '<button class="btn sm" data-act="adj">± Change</button>'; },
      on: { adj: function (x) {
        var cur = adj.filter(function (a) { return a.project_id === p.id && a.person === x.person; })[0];
        M.modalForm("<h2>" + esc(x.person) + " on " + esc(p.project_code) + "</h2>" + M.formHtml([{ key: "pct", label: "Change counted hours by % (−" + max + " to +" + max + ", 0 = none)", type: "number" }, { key: "reason", label: "Reason (the person sees the result)", full: true }],
          { pct: cur ? cur.pct : 0, reason: cur ? cur.reason : "" }, "aj-"), "Save", function () {
          var o = M.readForm([{ key: "pct", type: "number" }, { key: "reason" }], "aj-");
          if (Math.abs(o.pct) > max) throw new Error("Change can be at most ±" + max + "%.");
          if (o.pct && !o.reason) throw new Error("Write the reason.");
          var job = o.pct ? M.upsert("share_adjust", [{ project_id: p.id, person: x.person, pct: o.pct, reason: o.reason, created_by: A.me.name }], "project_id,person")
            : cur ? M.update("share_adjust", cur.id, { pct: 0, reason: "back to 0" }) : Promise.resolve();
          return job.then(function () { M.toast("Saved."); A.show("projects", true); });
        }); } } });
    $("pm-x").onclick = M.closeModal;
  }

  /* ======================= ✅ Approve (admin) ======================= */
  function approveTab(el) {
    return adminData().then(function (d) {
      var c = d.calc || {}, ppl = c.people || [];
      el.innerHTML = '<div class="card"><div class="bar"><h3 style="margin:0">✅ Approve the period</h3>' + periodSel("ap-p") +
        (d.approved ? '<span class="pill ok">✔ Approved ' + esc(M.fmtDate(String(d.approved_at || "").slice(0, 10))) + " by " + esc(d.approved_by || "") + '</span><button class="btn sm" id="ap-re">Open again</button>'
          : '<button class="btn pri" id="ap-ok"' + (ppl.length ? "" : " disabled") + ">✔ Approve – make it final</button>") +
        '<span class="grow"></span><button class="btn sm" id="ap-x">⬇ Excel</button></div><p class="why"><b>1 counted hour = ' + esc(rupee((c.totals || {}).rate)) + '</b> in this period. After approval the amounts are fixed (later changes in hours or costs do not change them) and every person sees “final”. Give the amounts with the salary (HR → Add-ons).</p><div id="ap-t"></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">✋ Notes from the team</h3><div id="ap-f"></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">Approved periods</h3><div id="ap-h"></div></div>';
      M.table($("ap-t"), { rows: ppl, empty: "Nothing to share in this period: no project is delivered + paid in it yet (📁 Projects).", columns: [
        { key: "person", label: "Person" }, { key: "hours", label: "Hours", num: true, fmt: function (x) { return esc(hrs(x.hours)); } }, { key: "help_hours", label: "Help hours", num: true, fmt: function (x) { return esc(hrs(x.help_hours)); } },
        { key: "points", label: "Counted h", num: true }, { key: "team_amt", label: "From hours", num: true, fmt: function (x) { return esc(inr(x.team_amt)); } }, { key: "owner_amt", label: "As owner", num: true, fmt: function (x) { return esc(inr(x.owner_amt)); } },
        { key: "total", label: "Total", num: true, fmt: function (x) { return "<b>" + esc(inr(x.total)) + "</b>"; } }],
        actions: function () { return '<button class="btn sm" data-act="how">How?</button>'; }, on: { how: function (x) { personHow(x, M.num((c.totals || {}).rate)); } },
        foot: function (rows) { return ["Total", "", "", "", "", "", inr(rows.reduce(function (a, x) { return a + M.num(x.total); }, 0)), ""]; } });
      M.table($("ap-f"), { rows: d.flags || [], empty: "No open notes. 👍", columns: [{ key: "person", label: "From" }, { key: "created_at", label: "Date", fmt: function (x) { return esc(M.fmtDate(String(x.created_at).slice(0, 10))); } }, { key: "note", label: "Note" }],
        actions: function () { return '<button class="btn sm" data-act="ans">Answer</button>'; },
        on: { ans: function (x) { M.modalForm("<h2>Answer " + esc(x.person) + '</h2><p class="why">' + esc(x.note) + '</p><textarea id="an-t" rows="3" style="width:100%"></textarea>', "Send answer", function () {
          return rpc("share_flag_answer", { p_id: x.id, p_answer: $("an-t").value }).then(function () { A.show("approve", true); }); }); } } });
      M.table($("ap-h"), { rows: (d.periods || []).filter(function (x) { return x.status !== "Reopened"; }), empty: "None yet.", columns: [{ key: "from", label: "Period", fmt: function (x) { return esc(pLabel(x.from)); } }, { key: "pool", label: "Pool", num: true, fmt: function (x) { return esc(inr(x.pool)); } }, { key: "at", label: "Approved", fmt: function (x) { return esc(M.fmtDate(String(x.at || "").slice(0, 10))); } }] });
      $("ap-p").onchange = function () { S.from = this.value; A.show("approve"); };
      if ($("ap-ok")) $("ap-ok").onclick = function () { if (!confirm("Approve " + pLabel(S.from) + "? The amounts become final.")) return; rpc("share_approve", { p_from: S.from, p_approve: true }).then(function () { M.toast("Approved."); A.show("approve", true); }).catch(function (e) { M.toast(M.msg(e), true); }); };
      if ($("ap-re")) $("ap-re").onclick = function () { if (!confirm("Open " + pLabel(S.from) + " again? The amounts are worked out fresh until you approve again.")) return; rpc("share_approve", { p_from: S.from, p_approve: false }).then(function () { A.show("approve", true); }).catch(function (e) { M.toast(M.msg(e), true); }); };
      $("ap-x").onclick = function () {
        M.exportExcel("Team share " + pLabel(S.from), [{ name: "People", header: ["Person", "Hours", "Help hours", "Counted hours", "Rate ₹/h", "From hours", "As owner", "Total"], rows: ppl.map(function (x) { return [x.person, M.num(x.hours), M.num(x.help_hours), M.num(x.points), M.num((c.totals || {}).rate), M.num(x.team_amt), M.num(x.owner_amt), M.num(x.total)]; }) },
          { name: "Projects", header: ["Project", "Owner", "Value", "Material", "Bought-out", "Other", "Work hours cost", "Office cost", "Profit", "On time ×", "Pool", "Owner part"], rows: (c.projects || []).map(function (p) { return [p.code, p.owner, M.num(p.value), M.num(p.material), M.num(p.bought_out), M.num(p.other), M.num(p.labour), M.num(p.overhead), M.num(p.net), M.num(p.quality), M.num(p.pool), M.num(p.owner_amt)]; }) }]);
      };
    });
  }

  /* ======================= ⚙ Rules (admin) ======================= */
  var TEAMS = ["Owner / Sales", "Mechanical design", "Electrical", "Software", "Purchase", "Machining", "Assembly", "Testing & QC", "Other"];
  var RULE_FIELDS = [
    { key: "pool_pct", label: "Pool: % of project profit", help: "e.g. 10 = ₹10,000 from ₹1,00,000 profit" }, { key: "overhead_pct", label: "Office cost: % of order value", help: "rent, power, office – taken off before profit" },
    { key: "owner_pct", label: "Project owner: % of the pool of own projects" }, { key: "help_pct", label: "Help hours count extra: + %", help: "20 = 10 hours of help count as 12" },
    { key: "ontime_pct", label: "Delivered on time: + % pool" }, { key: "late_pct", label: "Delivered late: − % pool" },
    { key: "cap_pct", label: "Show in “To check” when a stage has more than % of its plan", help: "120 = more than plan +20% (all hours still count)" }, { key: "max_adjust", label: "Admin change of counted hours: at most ± %" },
    { key: "default_rate", label: "Work hour cost when no rate is given (₹/h)" }, { key: "usd_rate", label: "USD → ₹ rate for USD orders" }];
  function rulesTab(el) {
    return Promise.all([loadRules(), M.all("share_rates", { order: "person" }), M.all("share_stage_team", { order: "stage" }), people(), M.all("pm_stages", { select: "name" })]).then(function (r) {
      var R = S.rules, rates = r[1], map = r[2], teams = TEAMS.slice();
      var stageNames = M.uniq(r[4].map(function (x) { return x.name; }).concat(map.map(function (x) { return x.stage; })));
      el.innerHTML = '<div class="grid"><div class="card"><h3 style="margin-top:0">⚙ Rules</h3><div class="fgrid">' + RULE_FIELDS.map(function (f) { return M.fieldHtml({ key: f.key, label: f.label, type: "number", help: f.help }, R[f.key], "ru-"); }).join("") +
        M.fieldHtml({ key: "period", label: "Period", type: "select", options: [{ value: "quarter", label: "Quarter (Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar)" }, { value: "month", label: "Month" }] }, R.period, "ru-") +
        M.fieldHtml({ key: "show_pool", label: "Team can see the total pool of the period", type: "checkbox" }, !!R.show_pool, "ru-") +
        '</div><div class="err" id="ru-err"></div><div class="foot"><button class="btn pri" id="ru-ok">Save rules</button></div></div>' +
        '<div><div class="card"><h3 style="margin-top:0">Stage → team</h3><p class="why">Which team a PMS stage belongs to (only for the team chart).</p><div id="st-t"></div></div>' +
        '<div class="card gap"><h3 style="margin-top:0">Work hour cost per person (₹/h)</h3><p class="why">Used to take the work hours cost off the profit. Monthly salary ÷ 208 is a good start (26 days × 8 h). Only the admin sees this.</p><div class="bar"><button class="btn sm" id="rt-new">＋ Person</button></div><div id="rt-t"></div></div></div></div>' +
        '<div class="card gap"><p class="why">Team Share ' + VERSION + "</p></div>";
      $("ru-ok").onclick = function () {
        try {
          var o = {}; RULE_FIELDS.forEach(function (f) { var v = Number($("ru-" + f.key).value); if (!isFinite(v) || v < 0) throw new Error(f.label + ": enter a number."); o[f.key] = v; });
          if (o.pool_pct > 50) throw new Error("Pool above 50% of profit is not allowed.");
          if (o.owner_pct > 50) throw new Error("Owner part above 50% is not allowed.");
          if (o.max_adjust > 50) throw new Error("Admin change above ±50% is not allowed.");
          o.period = $("ru-period").value; o.show_pool = $("ru-show_pool").checked;
        } catch (e) { $("ru-err").textContent = M.msg(e); return; }
        M.update("share_rules", 1, { rules: o, updated_by: A.me.name, updated_at: new Date().toISOString() }).then(function () { S.rules = o; M.toast("Rules saved."); }).catch(function (e) { $("ru-err").textContent = M.msg(e); });
      };
      var tm = {}; map.forEach(function (x) { tm[x.stage] = x.team; });
      $("st-t").innerHTML = '<table class="mini"><tbody>' + stageNames.map(function (n, i) { return "<tr><td>" + esc(n) + '</td><td><select data-st="' + esc(n) + '">' + teams.map(function (t) { return "<option" + ((tm[n] || "Other") === t ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("") + "</select></td></tr>"; }).join("") + "</tbody></table>";
      $("st-t").onchange = function (e) { var s = e.target.closest("[data-st]"); if (!s) return; M.upsert("share_stage_team", [{ stage: s.dataset.st, team: s.value }], "stage").then(function () { M.toast("Saved."); }).catch(function (er) { M.toast(M.msg(er), true); }); };
      S.rateTeam = {}; rates.forEach(function (x) { S.rateTeam[x.person] = x.team; });
      M.table($("rt-t"), { rows: rates, empty: "No rates yet – " + inr(R.default_rate) + "/h is used for everybody.", columns: [{ key: "person", label: "Person" }, { key: "team", label: "Main team" }, { key: "rate", label: "₹/h", num: true, fmt: function (x) { return esc(inr(x.rate)); } }],
        actions: function () { return '<button class="btn sm" data-act="ed">Edit</button>'; }, on: { ed: function (x) { rateForm(x, teams); } } });
      $("rt-new").onclick = function () { rateForm(null, teams); };
    });
  }
  function rateForm(x, teams) {
    M.modalForm("<h2>" + (x ? esc(x.person) : "Work hour cost") + "</h2>" + M.formHtml([
      { key: "person", label: "Person (name as in PMS)", type: x ? "text" : "select", options: S.people, blank: "Choose", readonly: !!x, required: true },
      { key: "team", label: "Main team", type: "select", options: teams, blank: "-" }, { key: "rate", label: "₹ per hour", type: "number", min: 0, required: true }], x || {}, "rf-"), "Save", function () {
      var o = M.readForm([{ key: "person", type: x ? "text" : "select", readonly: !!x }, { key: "team", type: "select" }, { key: "rate", type: "number", min: 0 }], "rf-");
      if (x) o.person = x.person; if (!o.person) throw new Error("Choose the person.");
      return M.upsert("share_rates", [{ person: o.person, team: o.team || null, rate: o.rate, updated_at: new Date().toISOString() }], "person").then(function () { M.toast("Saved."); A.show("rules", true); });
    });
  }

  A.start({
    module: "share", title: "Team Share", wide: true,
    tabs: [
      { key: "my", label: "💰 My share", render: myTab },
      { key: "help", label: "🙋 Help requests", render: helpTab },
      { key: "entry", label: "✍ Team entry", render: entryTab },
      { key: "dash", label: "📊 Dashboard", render: function (el) { return Promise.all([M.all("share_rates").then(function (r) { S.rateTeam = {}; r.forEach(function (x) { S.rateTeam[x.person] = x.team; }); }).catch(function () {})]).then(function () { return dashTab(el); }); } },
      { key: "projects", label: "📁 Projects", render: projectsTab },
      { key: "approve", label: "✅ Approve", render: approveTab },
      { key: "rules", label: "⚙ Rules", render: rulesTab }]
  });
})();
