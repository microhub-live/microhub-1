// Microhub Agent: answers questions ONLY from Microhub's own database, as the signed-in user
// (so it can see only what that user may see), and proposes changes that the user must approve.
// Changes are never made here: the browser applies an approved change with the user's own access.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const str = (v: unknown, n = 500) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const COL = /^[a-z_][a-z0-9_]*$/;
const OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "in", "is"];

// how each table is meant to be changed (the database enforces these rules too)
const NOTES: Record<string, string> = {
  pins: "Pogo pin stock. Quantities change only in the Pogo Pin page (issue / receive); do not propose qty changes. min/max/brand/part can be updated.",
  log: "Pogo pin issue log. Read only.",
  inv_items: "Inventory items. qty is read only: to add or remove stock propose an INSERT into inv_movements {item_id, type:'in'|'out', qty, reference, by_name, notes}.",
  inv_movements: "Stock in / out entries (type 'in' or 'out'). Inserting one changes the item's qty.",
  crm_leads: "Sales leads. stage: New, Contacted, Quotation Sent, Negotiation, Won, Lost, On Hold. temperature: Hot, Medium, Cold.",
  crm_lead_updates: "Conversation updates on a lead {lead_id, by_name, note, stage?, temperature?, next_followup?}; inserting one also updates the lead.",
  pr_requests: "Purchase requests. status: Open, Ordered, Inward, Closed, Hold, Cancelled. approval_status Approved/Rejected can be set only by approvers.",
  hr_attendance: "One row per employee per day {employee_id, a_date, status Present/Absent/Leave/Half day, in_time, out_time, leave_type SL/CL/PL/COMP/LWP}.",
  hr_payroll: "Payslips. Final payslips are locked; do not propose changes to them.",
  hr_pay: "Salary per employee (key employee_id).",
  rework_requests: "Rework entries. status Pending -> Approved/Rejected (admins only) -> Completed.",
  card_mail_log: "Card Scanner mail log. Read only.",
  mail_messages: "Synced emails. Only is_read, starred, done, category, lead_score, next_action can be changed. body_text is not listed but exists.",
  mail_contacts: "People from email signatures (key email).",
};

async function openai(key: string, body: Record<string, unknown>) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 60_000);
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 401) throw new Error("OpenAI rejected the API key. Check it in Administration > Integrations.");
      if (r.status === 429) throw new Error("OpenAI limit reached or no credit left: " + (j?.error?.message ?? ""));
      throw new Error(j?.error?.message ?? `OpenAI error ${r.status}`);
    }
    return j.choices[0].message as { content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] };
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("The agent took too long. Try again.");
    throw e;
  } finally { clearTimeout(t); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply({ error: "POST only." }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return reply({ error: "Sign in first." }, 401);
  const caller = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ error: "Bad request." }, 400); }

  const me = await caller.rpc("portal_me");
  if (me.error || !me.data) return reply({ error: "Your account does not have access to the portal." }, 403);
  const user = me.data as { email: string; name: string; is_admin: boolean };
  const schema = ((await caller.rpc("agent_schema")).data ?? []) as { module: string; module_name: string; role: string; table: string; columns: string[] }[];
  const tables = new Map(schema.map((s) => [s.table, s]));
  const cfg = (await db.rpc("server_openai")).data as { key?: string; model?: string; about?: string } | null;
  if (!cfg?.key || cfg.key === "removed") return reply({ error: "The agent is not set up yet: an admin must add the OpenAI key in Administration > Integrations." }, 400);

  const hist = (Array.isArray(b.messages) ? b.messages : []).slice(-12)
    .map((m: { role?: string; content?: string }) => ({ role: m.role === "assistant" ? "assistant" : "user", content: str(m.content, 4000) })).filter((m) => m.content);
  if (!hist.length) return reply({ error: "Ask something." }, 400);
  const page = str(b.module, 40);
  const pageName = schema.find((s) => s.module === page)?.module_name ?? "the portal home";
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  const catalog = schema.map((s) => `${s.table} [${s.module_name}; your role: ${s.role}] columns: ${s.columns.join(", ")}${NOTES[s.table] ? "\n  note: " + NOTES[s.table] : ""}`).join("\n");
  const sys = `You are "Microhub Agent", the assistant inside Microhub's company portal (Microhub, Vadodara). Today is ${today} (India).
The user is ${user.name} (${user.email}) and is on: ${pageName}.
STRICT RULES:
1. Answer ONLY from Microhub's database, using the tools. Never use outside knowledge, the internet or guesses. If the data is not there, say so.
2. If the question is not about Microhub's own data or how to use this portal (for example general knowledge, news, maths homework, coding, weather, other companies, personal advice), reply kindly in the user's language: "Sorry, this is outside my scope of work. I can only help with Microhub's portal data." Do not answer it.
3. To add, change or delete anything: first look up the exact row with query_table, then call propose_change ONCE per change. The change is NOT made until the user presses Approve. Say clearly that it is waiting for their approval. Never claim it is done.
4. Only use the tables below; they are the ones this user can access. Respect each note.
5. Keep answers short: numbers, bullets or a small markdown table. Use Indian formats (Rs., dd Mon yyyy). Reply in the user's language (Gujarati, Hindi or English).
TABLES:
${catalog || "(this user has no systems)"}`;

  const tools = [
    { type: "function", function: { name: "query_table", description: "Read rows from one table. Filters are ANDed.", parameters: { type: "object", properties: {
      table: { type: "string" }, columns: { type: "string", description: "comma separated, default *" },
      filters: { type: "array", items: { type: "object", properties: { column: { type: "string" }, op: { type: "string", enum: OPS }, value: {} }, required: ["column", "op", "value"] } },
      order: { type: "string" }, ascending: { type: "boolean" }, limit: { type: "number", description: "max 200" } }, required: ["table"] } } },
    { type: "function", function: { name: "count_rows", description: "Count rows in a table with optional filters.", parameters: { type: "object", properties: {
      table: { type: "string" }, filters: { type: "array", items: { type: "object", properties: { column: { type: "string" }, op: { type: "string", enum: OPS }, value: {} } } } }, required: ["table"] } } },
    { type: "function", function: { name: "propose_change", description: "Propose an insert, update or delete for the user to approve.", parameters: { type: "object", properties: {
      table: { type: "string" }, action: { type: "string", enum: ["insert", "update", "delete"] },
      key_column: { type: "string", description: "for update/delete: usually id" }, key_value: { type: "string" },
      values: { type: "object", description: "for insert/update: column -> new value" }, summary: { type: "string", description: "one line in the user's language describing the change" } },
      required: ["table", "action", "summary"] } } },
  ];
  // deno-lint-ignore no-explicit-any
  const applyFilters = (q: any, filters: unknown) => {
    for (const f of (Array.isArray(filters) ? filters : []).slice(0, 10) as { column: string; op: string; value: unknown }[]) {
      if (!COL.test(String(f.column)) || !OPS.includes(f.op)) throw new Error("Bad filter " + JSON.stringify(f));
      if (f.op === "in") q = q.in(f.column, Array.isArray(f.value) ? f.value : [f.value]);
      else if (f.op === "is") q = q.is(f.column, f.value === null || f.value === "null" ? null : f.value);
      else if (f.op === "ilike") q = q.ilike(f.column, "%" + String(f.value).replace(/[%_]/g, "") + "%");
      else q = q[f.op](f.column, f.value);
    }
    return q;
  };
  const trim = (rows: Record<string, unknown>[]) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && v.length > 300 ? v.slice(0, 300) + "…" : v])));
  const proposals: Record<string, unknown>[] = [];
  const run = async (name: string, a: Record<string, unknown>) => {
    const t = String(a.table ?? "");
    if (!tables.has(t)) return { error: `Table ${t} is not available to this user.` };
    if (name === "query_table") {
      const cols = String(a.columns || "*").split(",").map((c) => c.trim()).filter(Boolean);
      if (!cols.every((c) => c === "*" || COL.test(c))) return { error: "bad columns" };
      let q = caller.from(t).select(cols.join(","));
      q = applyFilters(q, a.filters);
      if (a.order && COL.test(String(a.order))) q = q.order(String(a.order), { ascending: a.ascending !== false });
      const r = await q.limit(Math.min(200, Number(a.limit) || 50));
      if (r.error) return { error: r.error.message };
      return { rows: trim((r.data ?? []) as Record<string, unknown>[]), count: (r.data ?? []).length };
    }
    if (name === "count_rows") {
      let q = caller.from(t).select("*", { count: "exact", head: true });
      q = applyFilters(q, a.filters);
      const r = await q; if (r.error) return { error: r.error.message };
      return { count: r.count };
    }
    if (name === "propose_change") {
      const s = tables.get(t)!;
      if (!["admin", "editor", "storekeeper"].includes(s.role)) return { error: `The user only has ${s.role} access to ${s.module_name}; they cannot change it.` };
      const act = String(a.action);
      const values = (a.values && typeof a.values === "object") ? a.values as Record<string, unknown> : {};
      if (!Object.keys(values).every((k) => COL.test(k))) return { error: "bad column name in values" };
      if (act !== "delete" && !Object.keys(values).length) return { error: "values are required" };
      let before: Record<string, unknown> | null = null;
      const kc = String(a.key_column || "id"), kv = String(a.key_value ?? "");
      if (act !== "insert") {
        if (!COL.test(kc) || !kv) return { error: "key_column and key_value are required" };
        const r = await caller.from(t).select("*").eq(kc, kv).limit(2);
        if (r.error) return { error: r.error.message };
        if ((r.data ?? []).length !== 1) return { error: "No single row matches that key. Look it up first." };
        before = (r.data ?? [])[0] as Record<string, unknown>;
        if (act === "update") before = Object.fromEntries(Object.keys(values).map((k) => [k, before![k]]));
      }
      const p = { id: crypto.randomUUID(), table: t, module: s.module, module_name: s.module_name, action: act, key_column: act === "insert" ? null : kc, key_value: act === "insert" ? null : kv,
        values: act === "delete" ? {} : values, before, summary: str(a.summary, 300) };
      proposals.push(p);
      return { proposed: true, waiting_for_user_approval: true };
    }
    return { error: "unknown tool" };
  };

  try {
    const msgs: Record<string, unknown>[] = [{ role: "system", content: sys }, ...hist];
    for (let i = 0; i < 7; i++) {
      const m = await openai(cfg.key, { model: cfg.model || "gpt-4o-mini", temperature: 0.1, max_tokens: 1500, tools, messages: msgs });
      if (!m.tool_calls?.length) return reply({ reply: m.content || "", proposals });
      msgs.push(m as unknown as Record<string, unknown>);
      for (const tc of m.tool_calls) {
        let args: Record<string, unknown> = {}; try { args = JSON.parse(tc.function.arguments || "{}"); } catch (_) { /* empty */ }
        let out: unknown; try { out = await run(tc.function.name, args); } catch (e) { out = { error: e instanceof Error ? e.message : String(e) }; }
        msgs.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(out).slice(0, 30000) });
      }
    }
    return reply({ reply: "That needed too many steps. Please ask in a simpler way.", proposals });
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "Agent error." }, 502);
  }
});
