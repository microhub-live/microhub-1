/**
 * Pogo Pin Stock Dashboard - Google Apps Script backend.
 * Container-bound to the Google Sheet that stores the data.
 * Sheets used: Pins, Log, Users (created by setup()).
 */
const SHEETS = {
  Pins: ["id", "group", "type", "brand", "part", "qty", "min", "max"],
  Log: ["id", "ts", "type", "pinId", "label", "qty", "project", "to", "byName", "byEmail"],
  Users: ["email", "name", "role"]
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu("Stock App").addItem("Set up sheets (run once)", "setup").addToUi();
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile("Index")
    .setTitle("Pogo Pin Stock Dashboard")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

/** Run once from the editor: creates the sheets and makes you the first admin. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (n) {
    const s = ss.getSheetByName(n) || ss.insertSheet(n);
    if (s.getLastRow() === 0) {
      s.appendRow(SHEETS[n]);
      s.setFrozenRows(1);
      s.getRange(1, 1, 1, SHEETS[n].length).setFontWeight("bold");
    }
  });
  ss.getSheetByName("Pins").getRange("B:E").setNumberFormat("@");
  ss.getSheetByName("Log").getRange("E:E").setNumberFormat("@");
  const u = ss.getSheetByName("Users");
  if (u.getLastRow() < 2) u.appendRow([Session.getActiveUser().getEmail(), "Admin", "admin"]);
  const d = ss.getSheetByName("Sheet1");
  if (d && d.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(d);
}

function sheet_(n) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n);
  if (!s) throw new Error("Sheet '" + n + "' is missing. Run setup() first.");
  return s;
}

function rows_(n) {
  const v = sheet_(n).getDataRange().getValues();
  const h = v.shift();
  return v.filter(function (r) { return r[0] !== ""; }).map(function (r) {
    const o = {};
    h.forEach(function (k, i) { o[k] = r[i]; });
    return o;
  });
}

function me_() {
  const email = String(Session.getActiveUser().getEmail() || "").toLowerCase();
  const u = rows_("Users").find(function (x) { return String(x.email).trim().toLowerCase() === email; });
  if (!email || !u) throw new Error("NOT_AUTHORISED:" + email);
  return { email: email, name: String(u.name || email), role: String(u.role || "viewer").trim().toLowerCase() };
}

function need_(me, roles) {
  if (roles.indexOf(me.role) < 0) throw new Error("You are not authorised to do this.");
}

function locked_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
}

function qty_(q) {
  q = Number(q);
  if (!(q > 0) || q % 1 !== 0) throw new Error("Enter a whole quantity above 0.");
  return q;
}

function pinRow_(s, id) {
  const v = s.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]) === String(id)) return { row: i + 1, v: v[i] };
  throw new Error("Item not found.");
}

function label_(v) {
  return v[1] + " | " + (v[2] ? v[2] + " | " : "") + v[3] + " | " + v[4];
}

function newId_(p) {
  return p + Date.now() + Math.floor(Math.random() * 1000);
}

function addLog_(me, type, pinId, label, qty, project, to, byName) {
  sheet_("Log").appendRow([newId_("l"), Date.now(), type, pinId, label, qty, project, to, byName, me.email]);
}

function change_(me, pinId, delta, type, project, to, byName) {
  return locked_(function () {
    const s = sheet_("Pins");
    const r = pinRow_(s, pinId);
    const cur = Number(r.v[5]) || 0;
    if (delta < 0 && -delta > cur) throw new Error("Only " + cur + " in stock.");
    s.getRange(r.row, 6).setValue(cur + delta);
    addLog_(me, type, pinId, label_(r.v), Math.abs(delta), project, to, byName);
    return cur + delta;
  });
}

/* ---------- functions called from the web page ---------- */

function getData() {
  const me = me_();
  const pins = rows_("Pins").map(function (p) {
    return { id: String(p.id), group: String(p.group), type: String(p.type || ""), brand: String(p.brand),
             part: String(p.part), qty: Number(p.qty) || 0, min: Number(p.min) || 0, max: Number(p.max) || 0 };
  });
  const logs = rows_("Log").map(function (l) {
    return { id: String(l.id), ts: Number(l.ts) || 0, type: String(l.type || "issue"), pinId: String(l.pinId),
             label: String(l.label), qty: Number(l.qty) || 0, project: String(l.project || ""),
             to: String(l.to || ""), byName: String(l.byName || "") };
  });
  return { me: me, pins: pins, logs: logs };
}

function addPin(o) {
  const me = me_();
  need_(me, ["admin"]);
  if (!o || !o.group || !o.brand || !o.part) throw new Error("Group, brand and part number are required.");
  locked_(function () {
    sheet_("Pins").appendRow([newId_("p"), String(o.group), String(o.type || ""), String(o.brand).trim(),
      String(o.part).trim(), Math.max(0, Number(o.qty) || 0), Math.max(0, Number(o.min) || 0), Math.max(0, Number(o.max) || 0)]);
  });
}

function receive(pinId, q) {
  const me = me_();
  need_(me, ["admin", "storekeeper"]);
  return change_(me, pinId, qty_(q), "in", "", "", me.name);
}

function issue(pinId, q, project, to, byName) {
  const me = me_();
  need_(me, ["admin", "storekeeper"]);
  project = String(project || "").trim().toUpperCase();
  if (!project) throw new Error("Project code is required.");
  byName = String(byName || "").trim() || me.name;
  return change_(me, pinId, -qty_(q), "issue", project, String(to || "").trim(), byName);
}

function removeStock(pinId, q, reason, remarks) {
  const me = me_();
  need_(me, ["admin"]);
  return change_(me, pinId, -qty_(q), "rm", String(reason || "Removed"), String(remarks || "").trim(), me.name);
}

function bulkImport(rows) {
  const me = me_();
  need_(me, ["admin"]);
  return locked_(function () {
    const s = sheet_("Pins");
    const v = s.getDataRange().getValues();
    let added = 0, updated = 0;
    (rows || []).forEach(function (o) {
      const q = Number(o.qty);
      if (!o.group || !o.brand || !o.part || isNaN(q)) return;
      let hit = -1;
      for (let i = 1; i < v.length; i++) {
        if (v[i][1] === o.group && String(v[i][3]).toLowerCase() === String(o.brand).toLowerCase() &&
            String(v[i][4]).toLowerCase() === String(o.part).toLowerCase()) { hit = i; break; }
      }
      if (hit > 0) {
        v[hit][5] = (Number(v[hit][5]) || 0) + q;
        s.getRange(hit + 1, 6).setValue(v[hit][5]);
        updated++;
      } else {
        const row = [newId_("p"), o.group, o.type || "", String(o.brand).trim(), String(o.part).trim(), q,
          Number(o.min) || 0, Number(o.max) || 0];
        s.appendRow(row);
        v.push(row);
        added++;
      }
    });
    return { added: added, updated: updated };
  });
}
