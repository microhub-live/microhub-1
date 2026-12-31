/* Microhub shared app library: page shell, access, data, tables, forms, charts, Excel / PDF export, file import.
   No outside libraries apart from supabase-js. */
(function (global) {
  "use strict";
  var SUPABASE_URL = "https://pmgtullddcendspvyogg.supabase.co";
  var SUPABASE_KEY = "sb_publishable_D_eYgwr1Jk-Abgov7qFgFw_vaoktTWF"; // publishable key: safe in the browser; data is protected by row-level security
  // a thin moving line at the top (and a busy mouse pointer) while the server is answering: every click shows at once that it was taken
  if (global.fetch && !global.__mhBusy) {
    global.__mhBusy = { n: 0, t: null };
    var st = document.createElement("style");
    st.textContent = "html.mh-busy body{cursor:progress}html.mh-busy:before{content:'';position:fixed;z-index:99999;top:0;left:0;height:3px;width:40%;background:#2563eb;border-radius:0 3px 3px 0;animation:mhbusy 1s ease-in-out infinite}@keyframes mhbusy{0%{left:-40%}100%{left:100%}}";
    (document.head || document.documentElement).appendChild(st);
    var busy = function (d) {
      var b = global.__mhBusy; b.n = Math.max(0, b.n + d); clearTimeout(b.t);
      if (b.n) b.t = setTimeout(function () { document.documentElement.classList.add("mh-busy"); }, 120);
      else document.documentElement.classList.remove("mh-busy");
    };
    var fetch0 = global.fetch.bind(global);
    global.fetch = function () { busy(1); var p; try { p = fetch0.apply(null, arguments); } catch (e) { busy(-1); throw e; } return p.then(function (r) { busy(-1); return r; }, function (e) { busy(-1); throw e; }); };
  }
  var sb = global.__mhSb || (global.__mhSb = global.supabase.createClient(SUPABASE_URL, SUPABASE_KEY));
  /* "View as" (admin): look at the portal and the systems as another user. Read only: every database call runs as a
     read-only request (rpc over GET), and writes / uploads / sending are refused in the browser. */
  var VIEWAS = (function () { try { return (global.localStorage.getItem("mh_viewas") || "").toLowerCase(); } catch (e) { return ""; } })();
  function viewLock(c) {
    if (!VIEWAS || !c || c.__mhLocked) return; c.__mhLocked = true;
    var RO = { message: "👁 View as: read only – nothing can be saved. Click “Exit view as” to work as yourself." };
    var deny = function () { var pr = Promise.resolve({ data: null, error: RO }); var px = new Proxy(pr, { get: function (t, k) { if (k === "then" || k === "catch" || k === "finally") return t[k].bind(t); return function () { return px; }; } }); return px; };
    var _rpc = c.rpc.bind(c); c.rpc = function (n, a, o) { return _rpc(n, a, Object.assign({}, o || {}, { get: true })); };
    var _from = c.from.bind(c); c.from = function (t) { var q = _from(t); ["insert", "update", "upsert", "delete"].forEach(function (k) { q[k] = deny; }); return q; };
    if (c.storage && c.storage.from) { var _st = c.storage.from.bind(c.storage); c.storage.from = function (b) { var x = _st(b); x.upload = deny; x.remove = deny; x.update = deny; return x; }; }
    if (c.functions) c.functions.invoke = deny;
  }
  viewLock(sb);
  function viewBanner(me) {
    if (!VIEWAS || document.getElementById("mh-viewas")) return;
    var d = document.createElement("div"); d.id = "mh-viewas";
    d.style.cssText = "position:sticky;top:0;z-index:3000;background:#7c3aed;color:#fff;padding:8px 14px;font:600 14px system-ui,sans-serif;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap";
    d.innerHTML = "👁 Viewing as <b>" + esc((me && me.name) || VIEWAS) + "</b>" + (me && me.role ? " (" + esc(me.role) + ")" : "") + ' – read only, nothing is saved <button id="mh-viewas-x" style="background:#fff;color:#5b21b6;border:0;border-radius:8px;padding:4px 12px;font-weight:700;cursor:pointer">Exit view as</button>';
    document.body.insertBefore(d, document.body.firstChild);
    document.getElementById("mh-viewas-x").onclick = function () { try { localStorage.removeItem("mh_viewas"); } catch (e) {} location.href = "/"; };
  }

  /* ======================= small utilities ======================= */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function msg(e) {
    var m = String((e && (e.message || e.error_description)) || e || "Something went wrong.").replace(/^Error:\s*/, "");
    if (/duplicate key value/.test(m)) return "This already exists (duplicate name, code or number).";
    if (/row-level security|permission denied/.test(m)) return "You do not have permission to do this.";
    if (/violates check constraint/.test(m)) return "Some values are not allowed. Please check the form.";
    if (/violates foreign key/.test(m)) return "This is linked to other records and cannot be changed this way.";
    if (/invalid input syntax for type (date|time)/.test(m)) return "Please enter a valid date / time.";
    if (/invalid input syntax for type (numeric|integer)/.test(m)) return "Please enter a valid number.";
    return m;
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round((num(n) + Number.EPSILON) * 100) / 100; }
  function fmtNum(n, dec) { return num(n).toLocaleString("en-IN", { maximumFractionDigits: dec == null ? 2 : dec }); }
  function money(n) { return "₹" + num(n).toLocaleString("en-IN", { maximumFractionDigits: 2 }); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { return ymd(new Date()); }
  function parseYmd(s) { var p = String(s).slice(0, 10).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtDate(s) {
    if (!s) return "";
    var d = String(s).length <= 10 ? parseYmd(s) : new Date(s);
    if (isNaN(d)) return String(s);
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }
  function fmtDateTime(s) {
    if (!s) return "";
    var d = new Date(s);
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) + " " +
      d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  function monthStart(s) { return String(s || today()).slice(0, 7) + "-01"; }
  function monthLabel(s) { var d = parseYmd(monthStart(s)); return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }); }
  function uniq(arr) { var o = {}; arr.forEach(function (x) { if (x !== "" && x != null) o[x] = 1; }); return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }); }
  function groupSum(list, keyFn, valFn) {
    var o = {};
    list.forEach(function (x) { var k = keyFn(x); if (k === "" || k == null) k = "(blank)"; o[k] = (o[k] || 0) + (valFn ? num(valFn(x)) : 1); });
    return Object.keys(o).map(function (k) { return { label: k, value: r2(o[k]) }; }).sort(function (a, b) { return b.value - a.value; });
  }
  function toast(t, bad) {
    var el = $("toast"); if (!el) return;
    el.textContent = t; el.className = "on" + (bad ? " bad" : "");
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 3200);
  }

  /* ======================= data ======================= */
  // Short memory of what was read, so moving between tabs is instant (no fetching everything again).
  // Anything that changes data (insert / update / delete / an action), the ↻ Refresh button and
  // every reload after a save empty it, so the screen never keeps old data after a change.
  var CACHE = {}, CACHE_MS = 30000;
  var READ_RPC = /^(my_access|my_access_as|portal_me|portal_me_as|pm_people|pm_is_admin|pm_values|cnc_projects|cnc_rights|hr_loan_summary|hr_loan_history|mail_setup|cards_setup|rework_pending_count|inv_next_code|crm_project_owners|admin_overview|admin_integrations|agent_schema)$/;
  function cacheClear() { CACHE = {}; }
  // wait until typing pauses before redrawing a long list
  function debounce(fn, ms) { var t; return function () { var a = arguments, me = this; clearTimeout(t); t = setTimeout(function () { fn.apply(me, a); }, ms || 150); }; }
  function copy(x) { try { return typeof structuredClone === "function" ? structuredClone(x) : JSON.parse(JSON.stringify(x)); } catch (e) { return JSON.parse(JSON.stringify(x)); } }
  // a write empties the memory when it starts and again when the answer comes
  function afterWrite(o) {
    if (!o || typeof o.then !== "function") return o;
    var th = o.then;
    o.then = function (a, b) { return th.call(o, function (v) { cacheClear(); return a ? a(v) : v; }, function (e) { cacheClear(); if (b) return b(e); throw e; }); };
    return o;
  }
  if (!sb.__mhWrapped) {
    sb.__mhWrapped = true;
    var from0 = sb.from.bind(sb);
    sb.from = function (t) {
      var q = from0(t);
      ["insert", "update", "upsert", "delete"].forEach(function (m) {
        var f = q[m]; if (typeof f !== "function") return;
        q[m] = function () { cacheClear(); return afterWrite(f.apply(q, arguments)); };
      });
      return q;
    };
    var rpc0 = sb.rpc.bind(sb);
    sb.rpc = function (n) { var r = rpc0.apply(null, arguments); return READ_RPC.test(n) ? r : (cacheClear(), afterWrite(r)); };
    if (sb.functions && sb.functions.invoke) { var inv0 = sb.functions.invoke.bind(sb.functions); sb.functions.invoke = function () { cacheClear(); return afterWrite(inv0.apply(null, arguments)); }; }
  }
  async function rpcFresh(name, args) { var r = await sb.rpc(name, args || {}); if (r.error) throw r.error; return r.data; }
  // read-only answers (lists, rights, settings) are kept like table reads; the rest always go to the server
  var RPC_KEEP = /^(pm_people|pm_is_admin|pm_values|pm_customer_names|cnc_projects|cnc_rights|hr_loan_summary|mail_setup|cards_setup|crm_project_owners)$/;
  function rpc(name, args) {
    if (!RPC_KEEP.test(name)) return rpcFresh(name, args);
    var key = "rpc:" + name + "|" + JSON.stringify(args || {}), c = CACHE[key];
    if (!c || Date.now() - c.t > CACHE_MS) {
      c = CACHE[key] = { t: Date.now(), p: rpcFresh(name, args) };
      var mine = CACHE; c.p.catch(function () { if (mine[key] === c) delete mine[key]; });
    }
    return c.p.then(copy);
  }
  function applyFilters(q, o) {
    o = o || {};
    Object.keys(o.eq || {}).forEach(function (k) { q = q.eq(k, o.eq[k]); });
    Object.keys(o.gte || {}).forEach(function (k) { q = q.gte(k, o.gte[k]); });
    Object.keys(o.lte || {}).forEach(function (k) { q = q.lte(k, o.lte[k]); });
    Object.keys(o.lt || {}).forEach(function (k) { q = q.lt(k, o.lt[k]); });
    Object.keys(o.inn || {}).forEach(function (k) { q = q.in(k, o.inn[k]); });
    return q;
  }
  function all(table, o) {
    var key = table + "|" + JSON.stringify(o || {}), c = CACHE[key];
    if (!c || Date.now() - c.t > CACHE_MS) {
      c = CACHE[key] = { t: Date.now(), p: allFresh(table, o) };
      var mine = CACHE;
      c.p.catch(function () { if (mine[key] === c) delete mine[key]; });
    }
    return c.p.then(copy);
  }
  async function allFresh(table, o) {
    o = o || {};
    var out = [], from = 0, step = 1000;
    for (;;) {
      var q = sb.from(table).select(o.select || "*");
      q = applyFilters(q, o);
      if (o.order) q = q.order(o.order, { ascending: o.asc !== false });
      var r = await q.range(from, from + step - 1);
      if (r.error) throw r.error;
      out = out.concat(r.data);
      if (r.data.length < step) break;
      from += step;
    }
    return out;
  }
  async function one(table, o) { var rows = await all(table, o); return rows[0] || null; }
  async function insert(table, obj) {
    var r = await sb.from(table).insert(obj);
    if (r.error) throw r.error;
    return true;
  }
  async function update(table, id, obj, idCol) {
    var r = await sb.from(table).update(obj).eq(idCol || "id", id).select(idCol || "id");
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw new Error("You do not have permission, or the record no longer exists.");
    return true;
  }
  async function remove(table, id, idCol) {
    var r = await sb.from(table).delete().eq(idCol || "id", id).select(idCol || "id");
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw new Error("You do not have permission to delete this, or it no longer exists.");
    return true;
  }
  async function upsert(table, rows, onConflict) {
    var r = await sb.from(table).upsert(rows, { onConflict: onConflict });
    if (r.error) throw r.error;
    return true;
  }

  /* ======================= modal ======================= */
  function openModal(html, opts) {
    var box = $("mh-modalbox");
    box.className = "modal" + (opts && opts.wide ? " wide" : "");
    box.innerHTML = html;
    // ✕ at the top: works like the window's own Back / Cancel / Close button (so a form can save a draft first)
    var x = document.createElement("button"); x.type = "button"; x.className = "mh-x"; x.title = "Close"; x.textContent = "✕";
    x.onclick = function () {
      var sels = ["[data-back]", "#mh-cancel", "button[id$='-back']", "button[id$='-close']", "button[id$='-cancel']", "button[id$='-x']"], b = null;
      for (var i = 0; i < sels.length && !b; i++) b = box.querySelector(sels[i]);
      if (b) b.click(); else closeModal();
    };
    box.insertBefore(x, box.firstChild);
    $("mh-modal").classList.remove("hide");
    var f = box.querySelector("input:not([type=hidden]):not([disabled]), select, textarea");
    if (f && !(opts && opts.noFocus)) setTimeout(function () { try { f.focus(); } catch (e) {} }, 30);
    return box;
  }
  function closeModal() { $("mh-modal").classList.add("hide"); $("mh-modalbox").innerHTML = ""; }
  // standard footer + submit wiring. fn may return a promise; resolves -> close (unless keepOpen)
  function modalForm(html, label, fn, opts) {
    opts = opts || {};
    openModal(html + '<div class="err" id="mh-merr" role="alert"></div><div class="foot"><button class="btn" id="mh-cancel" type="button">Cancel</button>' +
      '<button class="btn ' + (opts.danger ? "badfill" : "pri") + '" id="mh-ok" type="button">' + esc(label) + "</button></div>", opts);
    $("mh-cancel").onclick = closeModal;
    $("mh-ok").onclick = function () {
      var b = $("mh-ok"); b.disabled = true; $("mh-merr").textContent = "";
      Promise.resolve().then(fn).then(function (res) {
        if (res !== false && !opts.keepOpen) closeModal();
      }).catch(function (e) { $("mh-merr").textContent = msg(e); }).then(function () { if ($("mh-ok")) $("mh-ok").disabled = false; });
    };
  }

  /* ======================= forms ======================= */
  function optList(options) {
    return (typeof options === "function" ? options() : options || []).map(function (o) {
      return typeof o === "object" ? o : { value: o, label: o };
    });
  }
  function fieldHtml(f, v, prefix) {
    var id = (prefix || "f-") + f.key, val = v == null ? (f["default"] != null ? f["default"] : "") : v;
    var req = f.required ? ' <span class="req">*</span>' : "";
    var dis = f.readonly ? " disabled" : "";
    var ph = f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : "";
    var cls = (f.full || f.type === "textarea") ? ' class="full"' : "";
    if (f.type === "checkbox") {
      return "<div" + cls + '><label class="chk"><input type="checkbox" id="' + id + '"' + (val === true || val === "true" ? " checked" : "") + dis + "> " + esc(f.label) + "</label></div>";
    }
    var h = "<div" + cls + '><label for="' + id + '">' + esc(f.label) + req + "</label>";
    if (f.type === "select") {
      h += '<select id="' + id + '"' + dis + ">" + (f.blank != null ? '<option value="">' + esc(f.blank) + "</option>" : "") +
        optList(f.options).map(function (o) { return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(val) ? " selected" : "") + ">" + esc(o.label) + "</option>"; }).join("") + "</select>";
    } else if (f.type === "textarea") {
      h += '<textarea id="' + id + '" rows="' + (f.rows || 3) + '"' + ph + dis + ">" + esc(val) + "</textarea>";
    } else {
      var t = f.type === "datalist" ? "text" : (f.type || "text");
      var extra = (f.step != null ? ' step="' + f.step + '"' : (t === "number" ? ' step="any"' : "")) + (f.min != null ? ' min="' + f.min + '"' : "") + (f.max != null ? ' max="' + f.max + '"' : "");
      var list = f.list ? ' list="' + id + '-dl"' : "";
      h += '<input type="' + t + '" id="' + id + '" value="' + esc(val) + '"' + extra + ph + list + dis + (t === "number" ? ' inputmode="decimal"' : "") + ">";
      if (f.list) h += '<datalist id="' + id + '-dl">' + optList(f.list).map(function (o) { return '<option value="' + esc(o.value) + '">'; }).join("") + "</datalist>";
    }
    if (f.help) h += '<div class="hint">' + esc(f.help) + "</div>";
    return h + "</div>";
  }
  // columns / fields / filters marked money:true are left out when the user may not see values; null entries are skipped
  function vis(arr) { var ok = typeof App === "undefined" || !App.me || App.seeValues(); return (arr || []).filter(function (x) { return x && (ok || !x.money); }); }
  function formHtml(fields, values, prefix) {
    values = values || {}; fields = vis(fields);
    return '<div class="fgrid">' + fields.filter(function (f) { return !f.hidden; }).map(function (f) { return fieldHtml(f, values[f.key], prefix); }).join("") + "</div>";
  }
  function readForm(fields, prefix) {
    var o = {}; fields = vis(fields);
    fields.filter(function (f) { return !f.hidden && !f.readonly; }).forEach(function (f) {
      var el = $((prefix || "f-") + f.key); if (!el) return;
      var v;
      if (f.type === "checkbox") v = el.checked;
      else if (f.type === "number") {
        var s = el.value.trim();
        if (s === "") v = f.emptyNull ? null : 0;
        else { v = Number(s); if (!isFinite(v)) throw new Error(f.label + ": enter a valid number."); }
        if (v != null && f.min != null && v < f.min) throw new Error(f.label + " cannot be less than " + f.min + ".");
      } else {
        v = el.value.trim();
        if ((f.type === "date" || f.type === "time" || f.type === "select") && v === "" && f.emptyNull !== false) v = f.type === "select" ? "" : null;
      }
      if (f.required && (v === "" || v == null)) throw new Error(f.label + " is required.");
      if (f.type === "email" && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new Error(f.label + ": enter a valid email.");
      if (f.type === "url" && v && !/^https?:\/\//i.test(v)) throw new Error(f.label + " must start with http:// or https://");
      if (f.upper && typeof v === "string") v = v.toUpperCase();
      o[f.key] = v;
    });
    return o;
  }

  /* ======================= tables ======================= */
  // cfg: {columns:[{key,label,num,fmt(row),sort(row),text(row),cls}], rows, actions(row)->html, on:{act: fn(row)}, empty, foot(rows)->[cells]}
  function table(el, cfg) {
    var st = el._mhSort || (el._mhSort = { key: null, dir: 1 });
    var cols = vis(cfg.columns), rows = cfg.rows.slice();
    if (st.key) {
      var c = cols.filter(function (x) { return x.key === st.key; })[0];
      if (c) {
        var sv = c.sort || function (r) { return r[c.key]; };
        rows.sort(function (a, b) {
          var x = sv(a), y = sv(b);
          if (x == null) x = ""; if (y == null) y = "";
          if (typeof x === "number" && typeof y === "number") return (x - y) * st.dir;
          return String(x).localeCompare(String(y), undefined, { numeric: true }) * st.dir;
        });
      }
    }
    var h = '<div class="wrap"><table class="t"><thead><tr>' + cols.map(function (c) {
      return '<th class="sort' + (c.num ? " num" : "") + (c.cls ? " " + c.cls : "") + '" data-sort="' + esc(c.key) + '">' + esc(c.label) + (st.key === c.key ? (st.dir > 0 ? " ▲" : " ▼") : "") + "</th>";
    }).join("") + (cfg.actions ? "<th></th>" : "") + "</tr></thead><tbody>";
    if (!rows.length) h += '<tr><td colspan="' + (cols.length + 1) + '" class="empty">' + esc(cfg.empty || "Nothing to show.") + "</td></tr>";
    var limit = cfg.limit || 1000;
    rows.slice(0, limit).forEach(function (r) {
      var idx = cfg.rows.indexOf(r);
      var rc = cfg.rowClass ? cfg.rowClass(r) : "";   // e.g. a light colour for rows that need action
      h += "<tr" + (rc ? ' class="' + esc(rc) + '"' : "") + ">" + cols.map(function (c) {
        var v = c.fmt ? c.fmt(r) : esc(r[c.key] == null ? "" : r[c.key]);
        return "<td" + ((c.num ? ' class="num' : ' class="') + (c.cls ? " " + c.cls : "") + '"') + ">" + v + "</td>";
      }).join("") + (cfg.actions ? '<td class="act" data-i="' + idx + '"><div class="acts">' + cfg.actions(r) + "</div></td>" : "") + "</tr>";
    });
    if (rows.length > limit) h += '<tr><td colspan="' + (cols.length + 1) + '" class="empty">Showing ' + limit + " of " + rows.length + ". Narrow the filters or export for all.</td></tr>";
    h += "</tbody>";
    if (cfg.foot && rows.length) {
      var f = cfg.foot(rows);
      h += "<tfoot><tr>" + f.map(function (x, i) { return "<td" + (cols[i] && cols[i].num ? ' class="num"' : "") + ">" + x + "</td>"; }).join("") + (cfg.actions ? "<td></td>" : "") + "</tr></tfoot>";
    }
    h += "</table></div>";
    el.innerHTML = h;
    el.onclick = function (e) {
      var th = e.target.closest("th[data-sort]");
      if (th) { var k = th.dataset.sort; if (st.key === k) st.dir = -st.dir; else { st.key = k; st.dir = 1; } table(el, cfg); return; }
      var b = e.target.closest("button[data-act]");
      if (b && !b.disabled && cfg.on && cfg.on[b.dataset.act]) {
        var td = b.closest("td[data-i]");
        cfg.on[b.dataset.act](cfg.rows[+td.dataset.i], b);
      }
    };
  }
  function actBtn(act, label, cls) { return '<button class="btn sm ' + (cls || "") + '" data-act="' + act + '">' + esc(label) + "</button> "; }
  function pill(text, kind) { return '<span class="pill ' + (kind || "") + '">' + esc(text) + "</span>"; }

  /* ======================= charts (no libraries) ======================= */
  var PALETTE = ["#6366f1", "#06b6d4", "#f97316", "#ec4899", "#84cc16", "#a855f7", "#14b8a6", "#eab308", "#ef4444", "#64748b", "#0ea5e9", "#22c55e"];
  function pie(el, items, opts) {
    opts = opts || {};
    if (typeof el === "string") el = $(el);
    var colors = opts.colors || {};
    items = items.filter(function (i) { return i.value > 0; });
    if (opts.top && items.length > opts.top) {
      var rest = items.slice(opts.top).reduce(function (s, i) { return s + i.value; }, 0);
      items = items.slice(0, opts.top).concat([{ label: "Others", value: r2(rest) }]);
    }
    var tot = items.reduce(function (s, i) { return s + i.value; }, 0);
    if (!tot) { el.innerHTML = '<div class="nodata">No data yet</div>'; return; }
    items.forEach(function (it, i) { it.color = colors[it.label] || PALETTE[i % PALETTE.length]; });
    var C = 80, R = 74, r = opts.donut ? 44 : 0, svg = '<svg viewBox="0 0 160 160" role="img" aria-label="' + esc(opts.title || "chart") + '">';
    var fv = opts.fmt || function (v) { return fmtNum(v); };
    if (items.length === 1) {
      svg += opts.donut ? '<circle data-i="0" cx="80" cy="80" r="' + ((R + r) / 2) + '" fill="none" stroke="' + items[0].color + '" stroke-width="' + (R - r) + '"></circle>'
        : '<circle data-i="0" cx="80" cy="80" r="' + R + '" fill="' + items[0].color + '"></circle>';
    } else {
      var a0 = -Math.PI / 2;
      items.forEach(function (it, ix) {
        var a1 = a0 + it.value / tot * 2 * Math.PI, big = (a1 - a0) > Math.PI ? 1 : 0;
        var p = function (rad, a) { return (C + rad * Math.cos(a)).toFixed(2) + " " + (C + rad * Math.sin(a)).toFixed(2); };
        var d = r ? "M" + p(R, a0) + " A" + R + " " + R + " 0 " + big + " 1 " + p(R, a1) + " L" + p(r, a1) + " A" + r + " " + r + " 0 " + big + " 0 " + p(r, a0) + " Z"
          : "M80 80 L" + p(R, a0) + " A" + R + " " + R + " 0 " + big + " 1 " + p(R, a1) + " Z";
        svg += '<path data-i="' + ix + '" d="' + d + '" fill="' + it.color + '" stroke="var(--card)" stroke-width="1.5"></path>';
        a0 = a1;
      });
    }
    if (opts.donut) svg += '<text x="80" y="78" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">' + esc(opts.center != null ? opts.center : fv(tot)) + '</text><text x="80" y="95" text-anchor="middle" font-size="9" fill="currentColor" opacity=".6">' + esc(opts.centerLabel || "total") + "</text>";
    svg += "</svg>";
    el.innerHTML = '<div class="chart' + (opts.onClick ? " clickable" : "") + '">' + svg + '<div class="legend">' + items.map(function (it, ix) {
      return '<div data-i="' + ix + '"><i style="background:' + it.color + '"></i>' + esc(it.label) + '<span class="v">' + esc(fv(it.value)) + " (" + Math.round(it.value / tot * 100) + "%)</span></div>";
    }).join("") + "</div></div>";
    chartEvents(el, items, tot, fv, opts);
  }
  // hover tooltip (+ optional click) for pie / bar charts
  function chartTip() {
    var t = document.getElementById("mh-tip");
    if (!t) { t = document.createElement("div"); t.id = "mh-tip"; t.className = "mh-tip"; document.body.appendChild(t); }
    return t;
  }
  function chartEvents(el, items, tot, fv, opts) {
    var tip = chartTip();
    var show = function (e, it) {
      var pct = tot ? Math.round(it.value / tot * 100) : 0;
      tip.innerHTML = '<div class="h"><i style="background:' + (it.color || "var(--brand)") + '"></i>' + esc(it.label) + "</div><div><b>" + esc(fv(it.value)) + "</b>" + (tot ? " · " + pct + "%" : "") + "</div>" +
        (opts.tip ? opts.tip(it.label, it) || "" : "") + (opts.onClick ? '<div class="hint">Click to see the list</div>' : "");
      tip.style.display = "block";
      var x = e.clientX + 14, y = e.clientY + 14, w = tip.offsetWidth, h = tip.offsetHeight;
      if (x + w > window.innerWidth - 8) x = e.clientX - w - 14;
      if (y + h > window.innerHeight - 8) y = e.clientY - h - 14;
      tip.style.left = Math.max(4, x) + "px"; tip.style.top = Math.max(4, y) + "px";
    };
    el.querySelectorAll("[data-i]").forEach(function (n) {
      var it = items[+n.getAttribute("data-i")]; if (!it) return;
      n.addEventListener("mousemove", function (e) { show(e, it); n.classList.add("hov"); });
      n.addEventListener("mouseleave", function () { tip.style.display = "none"; n.classList.remove("hov"); });
      if (opts.onClick && it.label !== "Others") n.addEventListener("click", function () { tip.style.display = "none"; opts.onClick(it.label, it); });
    });
  }
  function bars(el, items, opts) {
    opts = opts || {};
    if (typeof el === "string") el = $(el);
    items = items.filter(function (i) { return i.value > 0; }).slice(0, opts.top || 12);
    if (!items.length) { el.innerHTML = '<div class="nodata">No data yet</div>'; return; }
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }));
    var fv = opts.fmt || function (v) { return fmtNum(v); };
    el.innerHTML = '<div class="bars' + (opts.onClick ? " clickable" : "") + '">' + items.map(function (it, ix) {
      return '<div class="row" data-i="' + ix + '"><span class="lab" title="' + esc(it.label) + '">' + esc(it.label) + '</span><span class="track"><span class="fill" style="display:block;width:' +
        Math.max(2, it.value / max * 100).toFixed(1) + '%"></span></span><span class="val">' + esc(fv(it.value)) + "</span></div>";
    }).join("") + "</div>";
    chartEvents(el, items, opts.noPct ? 0 : items.reduce(function (s, i) { return s + i.value; }, 0), fv, opts);
  }
  // c.onClick (optional): the card becomes a button (e.g. "how was this worked out")
  function counts(el, list) {
    if (typeof el === "string") el = $(el);
    el.innerHTML = '<div class="counts">' + list.map(function (c, i) {
      return '<div class="count ' + (c.cls || "g" + (i % 6 + 1)) + (c.onClick ? ' clk" role="button" tabindex="0" data-ci="' + i + '" title="' + esc(c.tip || "Click to see how") : "") + '"><div class="n">' + esc(c.value) + '</div><div class="l">' + esc(c.label) + (c.onClick ? ' <span class="ci">ⓘ</span>' : "") + "</div>" + (c.sub ? '<div class="s">' + esc(c.sub) + "</div>" : "") + "</div>";
    }).join("") + "</div>";
    el.querySelectorAll("[data-ci]").forEach(function (d) {
      var c = list[+d.dataset.ci];
      d.onclick = function () { c.onClick(c); };
      d.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); c.onClick(c); } };
    });
  }

  /* ======================= Excel (.xlsx) writer ======================= */
  var CRC_TABLE = (function () {
    var t = [], c, n, k;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function zipStore(files) {
    var parts = [], central = [], offset = 0, d = new Date();
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(function (f) {
      var name = utf8(f.name), data = typeof f.data === "string" ? utf8(f.data) : f.data, crc = crc32(data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  function xmlEsc(s) { return String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function colName(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetXml(header, rows) {
    var all = [header].concat(rows), widths = header.map(function () { return 8; });
    all.forEach(function (r) { r.forEach(function (v, i) { var l = String(v == null ? "" : v).length; if (l + 2 > widths[i]) widths[i] = Math.min(60, l + 2); }); });
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
      widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join("") + "</cols><sheetData>";
    all.forEach(function (r, ri) {
      x += '<row r="' + (ri + 1) + '">';
      r.forEach(function (v, ci) {
        var ref = colName(ci) + (ri + 1), s = ri === 0 ? ' s="1"' : "";
        if (v == null || v === "") return;
        if (typeof v === "number" && isFinite(v)) x += '<c r="' + ref + '"' + s + "><v>" + v + "</v></c>";
        else x += '<c r="' + ref + '" t="inlineStr"' + s + "><is><t xml:space=\"preserve\">" + xmlEsc(typeof v === "boolean" ? (v ? "Yes" : "No") : v) + "</t></is></c>";
      });
      x += "</row>";
    });
    return x + "</sheetData></worksheet>";
  }
  function xlsxBlob(sheets) {
    var ns = "http://schemas.openxmlformats.org/", used = {};
    var names = sheets.map(function (s, i) {
      var n = String(s.name || "Sheet" + (i + 1)).replace(/[\[\]:*?\/\\]/g, " ").slice(0, 31) || "Sheet" + (i + 1);
      while (used[n.toLowerCase()]) n = n.slice(0, 28) + " " + (i + 1);
      used[n.toLowerCase()] = 1; return n;
    });
    var files = [
      { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + "</Types>" },
      { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + ns + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="' + ns + 'spreadsheetml/2006/main" xmlns:r="' + ns + 'officeDocument/2006/relationships"><sheets>' +
          names.map(function (n, i) { return '<sheet name="' + xmlEsc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets></workbook>" },
      { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + ns + 'package/2006/relationships">' +
          sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + ns + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
          '<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + ns + 'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: "xl/styles.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="' + ns + 'spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' }
    ];
    sheets.forEach(function (s, i) { files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: sheetXml(s.header, s.rows) }); });
    return zipStore(files);
  }
  function saveBlob(blob, filename) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function safeName(s) { return String(s).replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "report"; }
  function exportExcel(filename, sheets) { saveBlob(xlsxBlob(sheets), safeName(filename) + ".xlsx"); }

  /* ======================= PDF writer ======================= */
  var HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  function pdfSafe(s) {
    return String(s == null ? "" : s).replace(/₹/g, "Rs.").replace(/[–—]/g, "-").replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[•·]/g, "\x95").replace(/[\r\n\t]+/g, " ").replace(/[^\x20-\x7E\x95\xA0-\xFF]/g, "?");
  }
  function PDFDoc(opt) {
    opt = opt || {};
    this.w = opt.landscape ? 842 : 595; this.h = opt.landscape ? 595 : 842;
    this.theme = opt.theme || "#4f46e5"; this.themeLight = opt.themeLight || "#e8e8f8";
    this.pages = []; this.addPage();
  }
  PDFDoc.prototype.addPage = function () { this.page = []; this.pages.push(this.page); return this; };
  PDFDoc.prototype.rgb = function (c) {
    c = (c || "#000000").replace("#", "");
    return [0, 2, 4].map(function (i) { return (parseInt(c.substr(i, 2), 16) / 255).toFixed(3); }).join(" ");
  };
  PDFDoc.prototype.width = function (s, size, bold) {
    s = pdfSafe(s); var w = 0;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); w += (c >= 32 && c <= 126) ? HELV[c - 32] : c === 0x95 ? 350 : 556; }
    return w * (size || 10) / 1000 * (bold ? 1.07 : 1);
  };
  PDFDoc.prototype.fit = function (s, size, bold, max) {
    s = pdfSafe(s);
    if (this.width(s, size, bold) <= max) return s;
    while (s.length > 1 && this.width(s + "...", size, bold) > max) s = s.slice(0, -1);
    return s + "...";
  };
  PDFDoc.prototype.text = function (x, y, s, o) {
    o = o || {}; var size = o.size || 10;
    s = o.maxWidth ? this.fit(s, size, o.bold, o.maxWidth) : pdfSafe(s);
    var w = this.width(s, size, o.bold);
    if (o.align === "right") x -= w; else if (o.align === "center") x -= w / 2;
    var e = s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    this.page.push("BT /" + (o.bold ? "F2" : o.italic ? "F3" : "F1") + " " + size + " Tf " + this.rgb(o.color) + " rg " + x.toFixed(2) + " " + (this.h - y).toFixed(2) + " Td (" + e + ") Tj ET");
    return w;
  };
  PDFDoc.prototype.line = function (x1, y1, x2, y2, o) {
    o = o || {};
    this.page.push(this.rgb(o.color || "#cccccc") + " RG " + (o.width || 0.5) + " w " + x1.toFixed(2) + " " + (this.h - y1).toFixed(2) + " m " + x2.toFixed(2) + " " + (this.h - y2).toFixed(2) + " l S");
  };
  PDFDoc.prototype.rect = function (x, y, w, h, o) {
    o = o || {};
    if (o.fill) this.page.push(this.rgb(o.fill) + " rg " + x.toFixed(2) + " " + (this.h - y - h).toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re f");
    if (o.stroke) this.page.push(this.rgb(o.stroke) + " RG " + (o.width || 0.5) + " w " + x.toFixed(2) + " " + (this.h - y - h).toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re S");
  };
  // JPEG image (bytes from a canvas JPEG); x, y = top-left in points
  PDFDoc.prototype.image = function (bytes, pw, ph, x, y, w, h) {
    this.imgs = this.imgs || [];
    var pi = this.pages.indexOf(this.page);
    // the same picture on many pages (logo, watermark) is stored once
    var im = this.imgs.filter(function (x) { return x.bytes === bytes; })[0];
    if (!im) { im = { name: "Im" + (this.imgs.length + 1), bytes: bytes, w: pw, h: ph, pages: [] }; this.imgs.push(im); }
    if (im.pages.indexOf(pi) < 0) im.pages.push(pi);
    var name = im.name;
    this.page.push("q " + w.toFixed(2) + " 0 0 " + h.toFixed(2) + " " + x.toFixed(2) + " " + (this.h - y - h).toFixed(2) + " cm /" + name + " Do Q");
  };
  PDFDoc.prototype.wrap = function (text, size, max, bold) {
    var out = [], self = this;
    String(text == null ? "" : text).split(/\r?\n/).forEach(function (para) {
      var line = "";
      para.split(/\s+/).forEach(function (w) {
        var t = line ? line + " " + w : w;
        if (self.width(t, size, bold) <= max || !line) line = t; else { out.push(line); line = w; }
      });
      out.push(line);
    });
    return out;
  };
  PDFDoc.prototype.blob = function () {
    var objs = [], self = this, imgs = this.imgs || [], P0 = 6, imgBase = P0 + this.pages.length * 2;
    objs.push("<< /Type /Catalog /Pages 2 0 R >>");
    var kids = this.pages.map(function (p, i) { return (P0 + i * 2) + " 0 R"; }).join(" ");
    objs.push("<< /Type /Pages /Kids [" + kids + "] /Count " + this.pages.length + " >>");
    objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>");
    this.pages.forEach(function (p, i) {
      var content = p.join("\n");
      var xo = imgs.map(function (im, k) { return im.pages.indexOf(i) >= 0 ? "/" + im.name + " " + (imgBase + k) + " 0 R" : ""; }).join(" ").trim();
      objs.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + self.w + " " + self.h + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>" + (xo ? " /XObject << " + xo + " >>" : "") + " >> /Contents " + (P0 + 1 + i * 2) + " 0 R >>");
      objs.push("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
    });
    imgs.forEach(function (im) {
      var bin = "";
      for (var j = 0; j < im.bytes.length; j += 8192) bin += String.fromCharCode.apply(null, im.bytes.subarray(j, j + 8192));
      objs.push("<< /Type /XObject /Subtype /Image /Width " + im.w + " /Height " + im.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + im.bytes.length + " >>\nstream\n" + bin + "\nendstream");
    });
    var out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", offsets = [];
    objs.forEach(function (o, i) { offsets.push(out.length); out += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; });
    var xref = out.length;
    out += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + offsets.map(function (o) { return ("0000000000" + o).slice(-10) + " 00000 n \n"; }).join("");
    out += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
    var bytes = new Uint8Array(out.length);
    for (var i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xFF;
    return new Blob([bytes], { type: "application/pdf" });
  };
  PDFDoc.prototype.footer = function (label, extra) {
    var n = this.pages.length, self = this, keep = this.page;
    this.pages.forEach(function (p, i) {
      self.page = p;
      if (extra) self.text(self.w / 2, self.h - 36, extra, { size: 8, bold: true, color: self.theme, align: "center" });
      self.line(36, self.h - 28, self.w - 36, self.h - 28, { color: "#dddddd" });
      self.text(36, self.h - 16, label || "Microhub Portal", { size: 7, color: "#888888" });
      self.text(self.w - 36, self.h - 16, "Page " + (i + 1) + " of " + n, { size: 7, color: "#888888", align: "right" });
    });
    this.page = keep;
  };
  function cellText(v) { return typeof v === "number" ? fmtNum(v) : (typeof v === "boolean" ? (v ? "Yes" : "No") : String(v == null ? "" : v)); }
  // draws a table from y; returns the y after the table (may add pages)
  PDFDoc.prototype.table = function (y, header, rows, o) {
    o = o || {};
    var self = this, M = 36, W = this.w - 2 * M, size = o.size || (header.length > 10 ? 7 : 8), rh = size + 8;
    var cellText2 = function (v) { return typeof v === "number" && o.numFmt ? o.numFmt(v) : cellText(v); };
    var isNum = header.map(function (h, i) { var any = false; return rows.every(function (r) { var v = r[i]; if (v === "" || v == null) return true; any = true; return typeof v === "number"; }) && any; });
    var widths = header.map(function (h, i) {
      var w = self.width(h, size, true);
      rows.slice(0, 400).forEach(function (r) { w = Math.max(w, self.width(cellText2(r[i]), size)); });
      return Math.min(w + 10, W * 0.38);
    });
    var sum = widths.reduce(function (a, b) { return a + b; }, 0);
    widths = widths.map(function (w) { return w * W / sum; });
    function headRow() {
      self.rect(M, y, W, rh, { fill: self.theme });
      var x = M;
      header.forEach(function (h, i) {
        self.text(isNum[i] ? x + widths[i] - 5 : x + 5, y + rh - 5.5, h, { size: size, bold: true, color: "#ffffff", maxWidth: widths[i] - 8, align: isNum[i] ? "right" : "left" });
        x += widths[i];
      });
      y += rh;
    }
    headRow();
    rows.forEach(function (r, ri) {
      if (y + rh > self.h - 40) { self.addPage(); y = 40; headRow(); }
      var bold = o.boldLast && ri === rows.length - 1;
      if (ri % 2 === 1 || bold) self.rect(M, y, W, rh, { fill: bold ? self.themeLight : "#f4f5fa" });
      var x = M;
      header.forEach(function (h, i) {
        self.text(isNum[i] ? x + widths[i] - 5 : x + 5, y + rh - 5.5, cellText2(r[i]), { size: size, bold: bold, maxWidth: widths[i] - 8, align: isNum[i] ? "right" : "left", color: "#1b2236" });
        x += widths[i];
      });
      y += rh;
    });
    if (!rows.length) { self.text(M + 5, y + rh - 5, "No records.", { size: size, color: "#888888" }); y += rh; }
    return y;
  };
  // full report: title + subtitle + table
  function exportPdf(filename, rep) {
    var doc = new PDFDoc({ landscape: rep.landscape != null ? rep.landscape : rep.header.length > 6 });
    var y = 44;
    doc.text(36, y, rep.title || "Report", { size: 16, bold: true, color: "#1b2236" });
    doc.text(doc.w - 36, y, "Generated " + fmtDateTime(new Date().toISOString()), { size: 8, color: "#888888", align: "right" });
    y += 16;
    if (rep.subtitle) { doc.text(36, y, rep.subtitle, { size: 9, color: "#555555", maxWidth: doc.w - 72 }); y += 14; }
    (rep.summary || []).forEach(function (s) { doc.text(36, y, s, { size: 9, color: "#333333", maxWidth: doc.w - 72 }); y += 13; });
    y += 4;
    doc.table(y, rep.header, rep.rows, { boldLast: rep.boldLast });
    doc.footer(rep.footer || "Microhub Portal - " + (rep.title || "Report"));
    saveBlob(doc.blob(), safeName(filename) + ".pdf");
  }

  /* ======================= Excel / CSV reader ======================= */
  async function inflateRaw(u8) {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot read .xlsx files. Please save the sheet as CSV.");
    var stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), eocd = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("This does not look like an .xlsx file.");
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), ents = {};
    var dec = new TextDecoder();
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      var start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      ents[name] = { method: method, data: u8.subarray(start, start + csize) };
      p += 46 + nlen + elen + clen;
    }
    return {
      has: function (nm) { return !!ents[nm]; },
      text: async function (nm) {
        var e = ents[nm]; if (!e) return null;
        var d = e.method === 0 ? e.data : await inflateRaw(e.data);
        return dec.decode(d);
      }
    };
  }
  function xmlDoc(s) { return new DOMParser().parseFromString(s, "application/xml"); }
  async function readXlsx(buf) {
    var z = await unzip(buf);
    var shared = [];
    var ss = await z.text("xl/sharedStrings.xml");
    if (ss) Array.prototype.forEach.call(xmlDoc(ss).getElementsByTagName("si"), function (si) {
      var t = ""; Array.prototype.forEach.call(si.getElementsByTagName("t"), function (x) { if (x.parentNode.nodeName !== "rPh") t += x.textContent; }); shared.push(t);
    });
    var path = "xl/worksheets/sheet1.xml";
    var wb = await z.text("xl/workbook.xml"), rels = await z.text("xl/_rels/workbook.xml.rels");
    if (wb && rels) {
      var sh = xmlDoc(wb).getElementsByTagName("sheet")[0];
      var rid = sh && (sh.getAttribute("r:id") || sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"));
      Array.prototype.forEach.call(xmlDoc(rels).getElementsByTagName("Relationship"), function (r) {
        if (r.getAttribute("Id") === rid) { var t = r.getAttribute("Target"); path = t.charAt(0) === "/" ? t.slice(1) : "xl/" + t; }
      });
    }
    var sx = await z.text(path);
    if (!sx) throw new Error("Could not find the first sheet in this file.");
    var out = [];
    Array.prototype.forEach.call(xmlDoc(sx).getElementsByTagName("row"), function (row) {
      var arr = [];
      Array.prototype.forEach.call(row.getElementsByTagName("c"), function (c) {
        var ref = c.getAttribute("r") || "", letters = ref.replace(/\d+/g, ""), ci = 0;
        for (var i = 0; i < letters.length; i++) ci = ci * 26 + (letters.charCodeAt(i) - 64);
        ci = letters ? ci - 1 : arr.length;
        var t = c.getAttribute("t"), vEl = c.getElementsByTagName("v")[0], v = vEl ? vEl.textContent : "";
        if (t === "s") v = shared[+v] || "";
        else if (t === "inlineStr") { var isEl = c.getElementsByTagName("t")[0]; v = isEl ? isEl.textContent : ""; }
        else if (t === "b") v = v === "1";
        else if (t !== "str" && t !== "e" && v !== "" && isFinite(Number(v))) v = Number(v);
        arr[ci] = v;
      });
      var rn = +(row.getAttribute("r") || out.length + 1);
      out[rn - 1] = arr;
    });
    return out.map(function (r) { return r || []; });
  }
  function parseCsv(text) {
    text = text.replace(/^﻿/, "");
    var first = text.split(/\r?\n/)[0] || "", delim = ",";
    if ((first.match(/\t/g) || []).length > (first.match(/,/g) || []).length) delim = "\t";
    else if ((first.match(/;/g) || []).length > (first.match(/,/g) || []).length) delim = ";";
    var rows = [], row = [], cur = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function normKey(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  // returns array of objects keyed by normalised header (e.g. "Product Name" -> productname)
  async function readSheet(file) {
    var name = (file.name || "").toLowerCase(), rows;
    if (/\.csv$|\.txt$/.test(name)) rows = parseCsv(await file.text());
    else if (/\.xlsx$/.test(name)) rows = await readXlsx(await file.arrayBuffer());
    else throw new Error("Please upload an .xlsx or .csv file (old .xls is not supported: use Save As > .xlsx).");
    rows = rows.filter(function (r) { return r && r.some(function (v) { return String(v == null ? "" : v).trim() !== ""; }); });
    if (!rows.length) return [];
    var head = rows[0].map(normKey);
    return rows.slice(1).map(function (r) {
      var o = {}; head.forEach(function (k, i) { if (k) o[k] = r[i] == null ? "" : (typeof r[i] === "string" ? r[i].trim() : r[i]); }); return o;
    });
  }
  function pick(o, keys) { for (var i = 0; i < keys.length; i++) { var v = o[normKey(keys[i])]; if (v !== undefined && v !== "") return v; } return ""; }
  function excelDate(v) {
    if (v === "" || v == null) return "";
    if (typeof v === "number") { var d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.toISOString().slice(0, 10); }
    var s = String(v).trim(), m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + "-" + pad(+m[2]) + "-" + pad(+m[3]);
    if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) { var y = +m[3]; if (y < 100) y += 2000; return y + "-" + pad(+m[2]) + "-" + pad(+m[1]); }
    var d2 = new Date(s); return isNaN(d2) ? "" : ymd(d2);
  }
  function excelTime(v) {
    if (v === "" || v == null) return "";
    if (typeof v === "number") { var mins = Math.round((v % 1) * 1440); return pad(Math.floor(mins / 60) % 24) + ":" + pad(mins % 60); }
    var m = String(v).trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?$/i);
    if (!m) return "";
    var h = +m[1]; if (m[3]) { var pm = /pm/i.test(m[3]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    return pad(h) + ":" + m[2];
  }
  // opens a file picker; returns the parsed rows
  function pickFile() {
    return new Promise(function (res, rej) {
      var inp = document.createElement("input"); inp.type = "file"; inp.accept = ".xlsx,.csv";
      inp.onchange = function () { if (!inp.files[0]) return; readSheet(inp.files[0]).then(res, rej); };
      inp.click();
    });
  }

  /* ======================= page shell ======================= */
  var App = {
    sb: sb, me: null, cfg: null, cur: null, sections: {},
    canWrite: function () { return !!App.me && (App.me.role === "admin" || App.me.role === "editor"); },
    viewAs: false, viewAsEmail: VIEWAS, viewLock: viewLock, viewBanner: viewBanner,
    canDelete: function () { return !!App.me && App.me.role === "admin"; },
    isPortalAdmin: function () { return !!App.me && App.me.is_admin === true; },
    // 💰 values / cost: the admin ticks this per user and per system in Administration
    seeValues: function () { return !!App.me && (App.me.is_admin === true || App.me.values === true); },
    hasTab: function (k) { return !!App.me && (!App.me.tabs || App.me.tabs.indexOf(k) >= 0); },
    start: function (cfg) {
      App.cfg = cfg;
      document.title = cfg.title + " - Microhub";
      document.body.innerHTML =
        '<div id="mh-gate" class="center hide"></div>' +
        '<div id="mh-app" class="hide"><header class="app-head"><div class="l"><a class="portal-btn" href="' + esc((cfg.back && cfg.back.href) || "/") + '" title="' + esc((cfg.back && cfg.back.title) || "Back to all systems") + '"><span class="ic">' + ((cfg.back && cfg.back.icon) || "⌂") + '</span><span class="tx">' + esc((cfg.back && cfg.back.label) || "Portal") + '</span></a>' +
        '<img class="logo" src="/logo.png" alt="" onerror="this.style.display=\'none\'"><h1>' + esc(cfg.title) + "</h1></div>" +
        '<div class="r"><span class="who" id="mh-who"></span><button class="btn sm" id="mh-refresh">↻ Refresh</button><button class="btn sm" id="mh-out">Sign out</button></div></header>' +
        '<main class="app' + (cfg.wide ? " wide" : "") + '"><nav class="tabs" id="mh-tabs"></nav><div id="mh-sections"></div></main></div>' +
        '<div id="mh-modal" class="modal-bg hide"><div class="modal" id="mh-modalbox"></div></div><div id="toast"></div>';
      // a click outside a window never closes it (no lost work); Esc closes only windows without boxes to fill in
      document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape" || $("mh-modal").classList.contains("hide")) return;
        if ($("mh-modalbox").querySelector("input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])")) return;
        closeModal();
      });
      $("mh-out").onclick = function () { try { localStorage.removeItem("mh_viewas"); } catch (e) {} sb.auth.signOut().then(function () { location.replace("/"); }); };
      $("mh-refresh").onclick = function () { App.show(App.cur, true); };
      sb.auth.onAuthStateChange(function (ev) { if (ev === "SIGNED_OUT") location.replace("/"); });
      sb.auth.getSession().then(function (r) {
        if (!(r.data && r.data.session)) { location.replace("/"); return; }
        return (VIEWAS ? rpc("my_access_as", { p_module: cfg.module, p_email: VIEWAS }) : rpc("my_access", { p_module: cfg.module })).then(function (me) {
          App.me = me; App.viewAs = !!VIEWAS; viewBanner(me);
          // a tab may use another tab's permission (perm), e.g. "Stock In" and "Stock Out" both use "move"
          var tabs = cfg.tabs.filter(function (t) { return App.hasTab(t.perm || t.key) && (!t.adminOnly || me.role === "admin") && (!t.write || App.canWrite()) && (!t.values || me.is_admin === true || me.values === true); });
          if (!tabs.length) throw new Error("NOT_AUTHORISED:" + me.email);
          App.tabs = tabs;
          $("mh-who").innerHTML = esc(me.name) + ' <span class="badge">' + esc(me.role) + "</span>";
          $("mh-tabs").innerHTML = tabs.map(function (t) { return '<button class="tab" data-tab="' + t.key + '">' + esc(t.label) + "</button>"; }).join("");
          $("mh-tabs").style.setProperty("--n", tabs.length);
          $("mh-sections").innerHTML = tabs.map(function (t) { return '<section id="sec-' + t.key + '" class="hide"></section>'; }).join("");
          $("mh-tabs").onclick = function (e) { var b = e.target.closest("button[data-tab]"); if (b) location.hash = b.dataset.tab; };
          window.addEventListener("hashchange", function () { App.show(location.hash.slice(1)); });
          $("mh-app").classList.remove("hide");
          App.show(location.hash.slice(1));
          // Microhub Agent on every page (not while viewing as someone else)
          if (VIEWAS) return;
          var ag = document.createElement("script"); ag.src = "/shared/agent.js";
          ag.onload = function () { if (window.MHAgent) MHAgent.init({ sb: sb, module: cfg.module, onChange: function () { App.show(App.cur, true); } }); };
          document.body.appendChild(ag);
        });
      }).catch(function (e) {
        var m = msg(e);
        viewBanner(null);
        if (m.indexOf("NOT_AUTHORISED") >= 0) {
          $("mh-gate").innerHTML = '<div class="card"><h2 style="margin-top:0">Access denied</h2><p>Your account does not have access to ' + esc(cfg.title) +
            '. Ask your administrator.</p><div class="foot" style="justify-content:flex-start"><a class="btn" href="/">Back to portal</a><button class="btn" id="mh-gout">Sign out</button></div></div>';
          $("mh-gate").classList.remove("hide");
          $("mh-gout").onclick = function () { sb.auth.signOut().then(function () { location.replace("/"); }); };
        } else { $("mh-gate").innerHTML = '<div class="card"><p>' + esc(m) + '</p><a class="btn" href="">Try again</a></div>'; $("mh-gate").classList.remove("hide"); }
      });
    },
    show: function (key, force) {
      if (force) cacheClear();
      var t = App.tabs.filter(function (x) { return x.key === key; })[0] || App.tabs[0];
      App.cur = t.key;
      document.querySelectorAll("#mh-tabs .tab").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === t.key); });
      App.tabs.forEach(function (x) { $("sec-" + x.key).classList.toggle("hide", x.key !== t.key); });
      var el = $("sec-" + t.key);
      if (!el.innerHTML || force || t.always !== false) {
        el.innerHTML = '<div class="nodata">Loading…</div>';
        Promise.resolve().then(function () { return t.render(el); }).catch(function (e) {
          el.innerHTML = '<div class="card"><p class="err">' + esc(msg(e)) + "</p></div>";
        });
      }
    },
    go: function (key) { if (location.hash.slice(1) === key) App.show(key, true); else location.hash = key; }
  };

  /* ======================= export bar ======================= */
  // get() -> {title, subtitle, header, rows, summary, landscape, sheets?}
  function exportBar(get, filename) {
    var id = "x" + Math.random().toString(36).slice(2, 8);
    setTimeout(function () {
      var a = $(id + "-x"), b = $(id + "-p");
      if (a) a.onclick = function () { try { var r = get(); exportExcel(filename(), r.sheets || [{ name: r.title, header: r.header, rows: r.rows }]); } catch (e) { toast(msg(e), true); } };
      if (b) b.onclick = function () { try { exportPdf(filename(), get("pdf")); } catch (e) { toast(msg(e), true); } };
    }, 0);
    return '<button class="btn" id="' + id + '-x">⬇ Excel</button> <button class="btn" id="' + id + '-p">⬇ PDF</button>';
  }

  /* customer prefix suggestions: 2-4 letters made from the company name, not in `taken` */
  var PFX_SKIP = ["PVT", "PRIVATE", "LTD", "LIMITED", "LLP", "INC", "CO", "COMPANY", "CORP", "CORPORATION", "PLC", "GMBH", "LLC", "THE", "AND", "OF", "INDIA", "INTERNATIONAL", "INTL", "SA", "AG", "BV", "SRL"];
  function suggestPrefixes(name, taken) {
    taken = taken || [];
    var all = String(name || "").toUpperCase().replace(/&/g, " ").replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).map(function (w) { return w.replace(/[^A-Z]/g, ""); }).filter(Boolean);
    if (!all.length) return [];
    var core = all.filter(function (w) { return PFX_SKIP.indexOf(w) < 0; }); if (!core.length) core = all;
    var c = [], ini = core.map(function (w) { return w[0]; }).join(""), f = core[0], last = core[core.length - 1];
    if (ini.length === 2 && last.length > 1) c.push(ini + last[1]);                           // Tata Electronics -> TEL
    if (ini.length >= 2) c.push(ini.slice(0, 4));                                             // TE, ARB
    var allIni = all.map(function (w) { return w[0]; }).join(""); if (ini.length >= 2 && allIni.length >= 3) c.push(allIni.slice(0, 4)); // HAL
    c.push(f.slice(0, 3));                                                                     // TAT
    c.push((f[0] + f.slice(1).replace(/[AEIOU]/g, "")).slice(0, 3));                            // Bosch -> BSC
    if (core.length > 1) c.push(f.slice(0, 2) + core[1][0]);                                   // TAE
    c.push(f.slice(0, 4));
    var out = [];
    c.forEach(function (x) { if (/^[A-Z]{2,4}$/.test(x) && out.indexOf(x) < 0 && taken.indexOf(x) < 0) out.push(x); });
    var base = ini.length >= 2 ? ini.slice(0, 2) : f.length >= 2 ? f.slice(0, 2) : (f + f).slice(0, 2);
    for (var i = 0; out.length < 3 && i < 26; i++) { var x = base + String.fromCharCode(65 + i); if (out.indexOf(x) < 0 && taken.indexOf(x) < 0) out.push(x); }
    return out.slice(0, 5);
  }

  /* ======================= generic list with view / edit / delete ======================= */
  // cfg: {title, table, fields, columns, load(), filters:[{key,label,options(rows),match(row,v)}], search(row),
  //       canAdd, canEdit, canDelete, addLabel, view(row)->html, prepare(obj,row), save(obj,row), remove(row),
  //       extraActions(row)->html, on:{}, summary(rows)->html, exportName, exportCols, pdfCols, empty, toolbar(el, ctx)}
  function crud(el, cfg) {
    var ctx = { rows: [], filtered: [] };
    cfg.columns = vis(cfg.columns); cfg.filters = vis(cfg.filters);
    if (cfg.exportCols) cfg.exportCols = vis(cfg.exportCols); if (cfg.pdfCols) cfg.pdfCols = vis(cfg.pdfCols);
    if (cfg.fields) { var f0 = cfg.fields; cfg.fields = typeof f0 === "function" ? function (r) { return vis(f0(r)); } : vis(f0); }
    var fid = "c" + Math.random().toString(36).slice(2, 7);
    var flt = cfg.filters || [];
    el.innerHTML = '<div class="bar">' + (cfg.search ? '<input type="search" id="' + fid + '-q" placeholder="Search…">' : "") +
      flt.map(function (f, i) {
        if (f.type === "date") return '<label class="hint">' + esc(f.label) + ' <input type="date" id="' + fid + "-f" + i + '"></label>';
        return '<select id="' + fid + "-f" + i + '"></select>';
      }).join("") +
      '<span id="' + fid + '-park" class="fltpark"></span><span class="grow"></span><span id="' + fid + '-tb"></span>' +
      exportBar(function (kind) { return exportData(kind); }, function () { return (cfg.exportName || cfg.title) + "-" + today(); }) +
      (cfg.canAdd ? ' <button class="btn pri" id="' + fid + '-add">' + esc(cfg.addLabel || "+ Add") + "</button>" : "") + "</div>" +
      '<div id="' + fid + '-sum"></div><div id="' + fid + '-tbl"></div>';
    function exportData(kind) {
      var cols = (kind === "pdf" && cfg.pdfCols) || cfg.exportCols || cfg.columns.filter(function (c) { return c.key !== "_act"; });
      return {
        title: cfg.title, subtitle: activeFilterText(),
        header: cols.map(function (c) { return c.label; }),
        rows: ctx.filtered.map(function (r) { return cols.map(function (c) { return c.text ? c.text(r) : (r[c.key] == null ? "" : r[c.key]); }); })
      };
    }
    function activeFilterText() {
      var parts = [];
      flt.forEach(function (f, i) { var v = $(fid + "-f" + i).value; if (v) parts.push(f.label + ": " + v); });
      var q = cfg.search && $(fid + "-q").value.trim(); if (q) parts.push('Search: "' + q + '"');
      return (parts.length ? "Filters - " + parts.join(", ") + ". " : "") + ctx.filtered.length + " record(s).";
    }
    function fillFilters() {
      flt.forEach(function (f, i) {
        if (f.type === "date") return;
        var s = $(fid + "-f" + i), prev = s.value;
        var opts = typeof f.options === "function" ? f.options(ctx.rows) : f.options;
        s.innerHTML = '<option value="">' + esc(f.label) + ": all</option>" + optList(opts).map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + "</option>"; }).join("");
        if (prev && Array.prototype.some.call(s.options, function (o) { return o.value === prev; })) s.value = prev;
      });
    }
    function apply() {
      var q = cfg.search ? $(fid + "-q").value.trim().toLowerCase() : "";
      ctx.filtered = ctx.rows.filter(function (r) {
        for (var i = 0; i < flt.length; i++) {
          var v = $(fid + "-f" + i).value;
          if (v && !(flt[i].match ? flt[i].match(r, v) : String(r[flt[i].key]) === v)) return false;
        }
        return !q || cfg.search(r).toLowerCase().indexOf(q) >= 0;
      });
      if (cfg.summary) $(fid + "-sum").innerHTML = cfg.summary(ctx.filtered, ctx.rows);
      if (cfg.headFilters) parkFilters();
      table($(fid + "-tbl"), { rowClass: cfg.rowClass,
        columns: cfg.columns, rows: ctx.filtered, empty: cfg.empty || "No records.", foot: cfg.foot,
        actions: function (r) {
          return actBtn("view", "View") + (cfg.extraActions ? cfg.extraActions(r) : "") +
            (cfg.canEdit && (!cfg.editable || cfg.editable(r)) ? actBtn("edit", "Edit") : "") +
            (cfg.canDelete ? actBtn("del", "Delete", "bad") : "");
        },
        on: Object.assign({ view: view, edit: function (r) { form(r); }, del: del }, cfg.on || {})
      });
      if (cfg.headFilters) headFilterRow();
    }
    // cfg.headFilters: a filter whose key (or f.col) is a column goes in a row under that column's title; the rest stay in the bar
    function parkFilters() {
      var park = $(fid + "-park");
      flt.forEach(function (f, i) { var e = $(fid + "-f" + i); if (e && e.closest(".fltrow")) park.appendChild(e); });
    }
    function headFilterRow() {
      var thead = $(fid + "-tbl").querySelector("thead"); if (!thead) return;
      var n = thead.querySelector("tr").children.length, tr = document.createElement("tr"); tr.className = "fltrow";
      cfg.columns.forEach(function (c) {
        var th = document.createElement("th");
        flt.forEach(function (f, i) { if ((f.col || f.key) === c.key) { var e = $(fid + "-f" + i); if (e) th.appendChild(e); } });
        tr.appendChild(th);
      });
      for (var k = cfg.columns.length; k < n; k++) tr.appendChild(document.createElement("th"));
      tr.addEventListener("click", function (e) { e.stopPropagation(); });
      thead.appendChild(tr);
    }
    function view(r) {
      var flds = typeof cfg.fields === "function" ? cfg.fields(r) : (cfg.fields || []);
      var body = cfg.view ? cfg.view(r) : '<dl class="view">' + cfg.columns.concat(flds.filter(function (f) {
        return !cfg.columns.some(function (c) { return c.key === f.key; });
      })).map(function (c) {
        var v = c.text ? c.text(r) : (c.fmt ? null : r[c.key]);
        return "<dt>" + esc(c.label) + "</dt><dd>" + (v == null && c.fmt ? c.fmt(r) : esc(v == null ? "" : (typeof v === "boolean" ? (v ? "Yes" : "No") : v))) + "</dd>";
      }).join("") + "</dl>";
      openModal("<h2>" + esc(cfg.viewTitle ? cfg.viewTitle(r) : cfg.title) + "</h2>" + body +
        '<div class="foot">' + (cfg.canEdit && (!cfg.editable || cfg.editable(r)) ? '<button class="btn" id="mh-vedit">Edit</button>' : "") + '<button class="btn pri" id="mh-vclose">Close</button></div>', { wide: !!cfg.wideView, noFocus: true });
      $("mh-vclose").onclick = closeModal;
      if ($("mh-vedit")) $("mh-vedit").onclick = function () { form(r); };
      if (cfg.afterView) cfg.afterView(r);
    }
    function form(r) {
      var fields = typeof cfg.fields === "function" ? cfg.fields(r) : cfg.fields;
      modalForm("<h2>" + (r ? "Edit " : "Add ") + esc(cfg.itemName || cfg.title) + "</h2>" + formHtml(fields, r || {}, "cf-"), r ? "Save" : "Add", function () {
        var o = readForm(fields, "cf-");
        if (cfg.prepare) o = cfg.prepare(o, r) || o;
        var p = cfg.save ? cfg.save(o, r) : (r ? update(cfg.table, r.id, o) : insert(cfg.table, o));
        return Promise.resolve(p).then(function () { toast(r ? "Saved." : "Added."); return ctx.reload(); });
      }, { wide: fields.length > 8 });
      if (cfg.afterForm) cfg.afterForm(r);
    }
    function del(r) {
      if (!confirm("Delete this record? This cannot be undone.")) return;
      Promise.resolve(cfg.remove ? cfg.remove(r) : remove(cfg.table, r.id))
        .then(function () { toast("Deleted."); return ctx.reload(); })
        .catch(function (e) { toast(msg(e), true); });
    }
    ctx.reload = function () {
      return Promise.resolve(cfg.load ? cfg.load() : all(cfg.table, { order: cfg.order || "created_at", asc: !!cfg.asc })).then(function (rows) {
        ctx.rows = rows; fillFilters(); apply(); return rows;
      });
    };
    ctx.form = form; ctx.view = view; ctx.apply = apply;
    if (cfg.search) $(fid + "-q").oninput = debounce(apply, 150);
    flt.forEach(function (f, i) { $(fid + "-f" + i).onchange = apply; });
    if (cfg.canAdd) $(fid + "-add").onclick = function () { form(null); };
    if (cfg.toolbar) cfg.toolbar($(fid + "-tb"), ctx);
    return ctx.reload().then(function () { return ctx; });
  }

  /* ======================= Indian number words (for payslips) ======================= */
  function words(n) {
    n = Math.round(num(n));
    if (n === 0) return "Zero";
    var a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
    var b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
    function two(x) { return x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? " " + a[x % 10] : ""); }
    function three(x) { return (x >= 100 ? a[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " : "") : "") + (x % 100 ? two(x % 100) : ""); }
    var neg = n < 0; n = Math.abs(n);
    var parts = [], cr = Math.floor(n / 10000000), lk = Math.floor(n / 100000) % 100, th = Math.floor(n / 1000) % 100, rest = n % 1000;
    if (cr) parts.push(three(cr) + " Crore");
    if (lk) parts.push(two(lk) + " Lakh");
    if (th) parts.push(two(th) + " Thousand");
    if (rest) parts.push(three(rest));
    return (neg ? "Minus " : "") + parts.join(" ");
  }

  global.MH = {
    sb: sb, cacheClear: cacheClear, debounce: debounce, App: App, $: $, esc: esc, msg: msg, num: num, r2: r2, fmtNum: fmtNum, money: money, pad: pad, ymd: ymd, today: today,
    parseYmd: parseYmd, fmtDate: fmtDate, fmtDateTime: fmtDateTime, monthStart: monthStart, monthLabel: monthLabel, uniq: uniq,
    groupSum: groupSum, toast: toast, rpc: rpc, all: all, one: one, insert: insert, update: update, remove: remove, upsert: upsert,
    openModal: openModal, closeModal: closeModal, modalForm: modalForm, formHtml: formHtml, vis: vis, readForm: readForm, fieldHtml: fieldHtml,
    suggestPrefixes: suggestPrefixes, table: table, actBtn: actBtn, pill: pill, pie: pie, bars: bars, counts: counts, PALETTE: PALETTE,
    exportExcel: exportExcel, exportPdf: exportPdf, exportBar: exportBar, PDFDoc: PDFDoc, saveBlob: saveBlob, safeName: safeName, xlsxBlob: xlsxBlob,
    readSheet: readSheet, parseCsv: parseCsv, pickFile: pickFile, pick: pick, normKey: normKey, excelDate: excelDate, excelTime: excelTime,
    crud: crud, words: words
  };
})(window);
