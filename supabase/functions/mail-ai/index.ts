// Mail Management AI: sorts incoming mail into categories with a summary, closing chance and the sender's
// signature details; chats about the mailbox (search / read / stats / draft); writes replies.
// Reads go through the signed-in user's own access (row-level security); OpenAI key comes from Vault.
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CATEGORIES = ["Lead / Enquiry", "Quotation request", "Purchase order", "Service / Support", "Payment / Accounts", "Vendor / Supplier", "Internal", "Other"];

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
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("OpenAI took too long. Try again.");
    throw e;
  } finally { clearTimeout(t); }
}
const str = (v: unknown, n = 500) => (typeof v === "string" ? v.trim().slice(0, n) : "");
function stripQuoted(t: string) {
  const out: string[] = [];
  for (const l of String(t || "").split("\n")) {
    if (/^\s*>/.test(l)) continue;
    if (/^On .{5,160}wrote:\s*$/i.test(l.trim()) || /^-{2,}\s*Original Message/i.test(l.trim()) || /^From: .+Sent: /i.test(l.trim())) break;
    out.push(l);
  }
  return out.join("\n").trim();
}
const today = () => new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", year: "numeric", month: "long", day: "numeric" });

const CLASSIFY = `You sort incoming business emails for Microhub (an Indian company; PCB test fixtures and related products).
Return ONLY JSON:
{"category":"one of: ${CATEGORIES.join(" | ")}","summary":"1-2 short sentences: who wants what","lead_score":null or 0-100,"next_action":"short action for Microhub, or empty","contact":{"name":"","designation":"","company":"","phone":"","mobile":"","website":"","address":""}}
Rules:
- Lead / Enquiry = someone asking about our products/services, capabilities, meeting, details. Quotation request = asks for a price/quote/offer. Purchase order = sends or confirms a PO / order. Service / Support = problem, repair, warranty, calibration for something already supplied. Payment / Accounts = invoices, payments, GST, ledgers. Vendor / Supplier = someone selling TO Microhub or sending their quote/offer to us. Internal = from colleagues. Other = newsletters, notifications, promotions, spam, OTPs.
- lead_score = your estimate (0-100) of the chance that this conversation becomes or stays paying business for Microhub. Use the whole thread: clear need, budget, timeline, PO talk and quick replies raise it; vague, price-shopping, no reply, or "not now" lower it. Use null for categories Internal, Other, Payment / Accounts, Vendor / Supplier.
- contact: take the SENDER's details from the email signature (not from quoted older mails, not Microhub's own details). Leave empty when not present. Never invent.`;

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
  const action = String(b.action ?? "");

  const can = async (tabs: string[], write = false) => {
    const r = await caller.rpc(write ? "can_write" : "has_any_tab", { p_module: "mail", p_tabs: tabs });
    return !r.error && r.data === true;
  };
  if (!(await can(["mailbox", "pipeline", "contacts"]))) return reply({ error: "You do not have access to Mail Management." }, 403);
  const cfg = (await db.rpc("server_openai")).data as { key?: string; model?: string; about?: string } | null;
  if (!cfg?.key || cfg.key === "removed") return reply({ error: "The OpenAI API key is not set. An admin can add it in Administration > Integrations." }, 400);
  const model = cfg.model || "gpt-4o-mini";
  const about = cfg.about ? "About Microhub: " + cfg.about : "";

  try {
    /* ---------------- sort new mail ---------------- */
    if (action === "classify") {
      const q = await db.from("mail_messages").select("id, account_id, thread_key, from_email, from_name, subject, body_text, sent_at")
        .eq("ai_status", "pending").order("sent_at", { ascending: true }).limit(6);
      const rows = q.data ?? [];
      const done = await Promise.all(rows.map(async (m) => {
        try {
          const prev = (await db.from("mail_messages").select("folder, from_email, sent_at, summary, snippet").eq("thread_key", m.thread_key)
            .lt("sent_at", m.sent_at).order("sent_at", { ascending: false }).limit(4)).data ?? [];
          const hist = prev.reverse().map((p) => `- ${p.folder === "sent" ? "Microhub replied" : p.from_email + " wrote"} (${String(p.sent_at).slice(0, 10)}): ${p.summary || p.snippet}`).join("\n");
          const msg = await openai(cfg.key!, { model, temperature: 0, max_tokens: 500, response_format: { type: "json_object" },
            messages: [{ role: "system", content: CLASSIFY + "\n" + about },
              { role: "user", content: `From: ${m.from_name} <${m.from_email}>\nDate: ${m.sent_at}\nSubject: ${m.subject}\n\n${stripQuoted(m.body_text).slice(0, 6000)}` +
                (hist ? `\n\nEarlier in this conversation:\n${hist}` : "") }] });
          const o = JSON.parse(msg.content || "{}");
          const cat = CATEGORIES.includes(o.category) ? o.category : "Other";
          const score = typeof o.lead_score === "number" && ["Lead / Enquiry", "Quotation request", "Purchase order", "Service / Support"].includes(cat)
            ? Math.max(0, Math.min(100, Math.round(o.lead_score))) : null;
          const contact = Object.fromEntries(["name", "designation", "company", "phone", "mobile", "website", "address"].map((k) => [k, str(o.contact?.[k], 200)]));
          await db.from("mail_messages").update({ ai_status: "done", category: cat, summary: str(o.summary, 600), lead_score: score, next_action: str(o.next_action, 300), contact }).eq("id", m.id);
          await db.rpc("server_merge_contact", { p_email: m.from_email, p_c: contact, p_category: cat, p_score: score, p_seen: m.sent_at, p_in: 0, p_out: 0 });
          return true;
        } catch (e) {
          if (/API key|limit|credit/i.test(String(e))) throw e;
          await db.from("mail_messages").update({ ai_status: "error", summary: "AI could not read this mail." }).eq("id", m.id);
          return false;
        }
      }));
      const left = (await db.from("mail_messages").select("id", { count: "exact", head: true }).eq("ai_status", "pending")).count ?? 0;
      return reply({ ok: true, processed: done.filter(Boolean).length, pending: left });
    }

    /* ---------------- write a reply / new mail ---------------- */
    if (action === "draft") {
      if (!(await can(["mailbox"], true))) return reply({ error: "You do not have access to send mail." }, 403);
      const ins = str(b.instruction, 3000);
      let ctx = "";
      if (b.reply_to && UUID.test(String(b.reply_to))) {
        const m = (await caller.from("mail_messages").select("from_name, from_email, subject, body_text, thread_key, sent_at").eq("id", b.reply_to).maybeSingle()).data;
        if (m) {
          const th = (await caller.from("mail_messages").select("folder, from_email, sent_at, summary, snippet").eq("thread_key", m.thread_key).lt("sent_at", m.sent_at).order("sent_at", { ascending: false }).limit(4)).data ?? [];
          ctx = `You are replying to this email:\nFrom: ${m.from_name} <${m.from_email}>\nSubject: ${m.subject}\n\n${stripQuoted(m.body_text).slice(0, 5000)}` +
            (th.length ? "\n\nEarlier in the conversation:\n" + th.reverse().map((p) => `- ${p.folder === "sent" ? "Microhub" : p.from_email} (${String(p.sent_at).slice(0, 10)}): ${p.summary || p.snippet}`).join("\n") : "");
        }
      }
      if (!ins && !ctx) return reply({ error: "Write what the email should say." }, 400);
      const sys = `You write clear, polite, professional business emails for Microhub (B2B, India). Plain text, no markdown.
The user may write instructions in Gujarati, Hindi or English; write the email in English unless asked otherwise.
Do not invent prices, dates, stock, specifications or promises that the user did not give; where a detail is needed but unknown, write [ ] for the user to fill.
End with "Regards," and leave the name for the user unless given. ${about}
Return ONLY JSON: {"subject":"...","body":"..."}`;
      const cur = str(b.body, 6000) ? `\n\nCurrent draft to improve:\n${str(b.body, 6000)}` : "";
      const msg = await openai(cfg.key, { model, temperature: 0.4, max_tokens: 1200, response_format: { type: "json_object" },
        messages: [{ role: "system", content: sys }, { role: "user", content: (ctx ? ctx + "\n\n" : "") + "Instruction: " + (ins || "Write a suitable reply.") + cur }] });
      const o = JSON.parse(msg.content || "{}");
      return reply({ subject: str(o.subject, 300), body: str(o.body, 8000) });
    }

    /* ---------------- chat about the mailbox ---------------- */
    if (action === "chat") {
      const hist = (Array.isArray(b.messages) ? b.messages : []).slice(-12)
        .map((m: { role?: string; content?: string }) => ({ role: m.role === "assistant" ? "assistant" : "user", content: str(m.content, 4000) }))
        .filter((m) => m.content);
      if (!hist.length) return reply({ error: "Ask something." }, 400);
      const focus = b.focus && UUID.test(String(b.focus)) ? String(b.focus) : "";
      const sys = `You are the Mail Assistant inside Microhub's portal. Today is ${today()} (India time).
You can only see Microhub's own mailbox through the tools (search_mail, read_mail, mail_stats, find_contacts). Always use them before answering; never invent mails, people, numbers or dates.
If the user asks something unrelated to these emails or contacts, politely say it is outside your scope.
To write an email for the user, call draft_email; it is only SHOWN to the user, who reviews and presses Send. Never say a mail was sent.
For replies, pass reply_to_id with the mail's id so it threads correctly. Keep answers short and scannable (bullets). Mention dates and senders. Reply in the user's language (Gujarati, Hindi or English).
Categories: ${CATEGORIES.join(", ")}. lead_score is the AI's estimated closing chance in %.
${about}${focus ? `\nThe user has this mail open: id ${focus}. "This mail" means it.` : ""}`;
      const tools = [
        { type: "function", function: { name: "search_mail", description: "Find mails. Returns newest first with summary, category and closing chance.", parameters: { type: "object", properties: {
          text: { type: "string", description: "words to look for in subject, sender, summary or body" }, category: { type: "string", enum: CATEGORIES },
          folder: { type: "string", enum: ["inbox", "sent"] }, from: { type: "string", description: "sender email or name part" },
          days: { type: "number", description: "only the last N days" }, min_score: { type: "number" }, unread_only: { type: "boolean" }, not_done_only: { type: "boolean" },
          limit: { type: "number", description: "max 40" } } } } },
        { type: "function", function: { name: "read_mail", description: "Full text of one mail plus the rest of its conversation.", parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } } },
        { type: "function", function: { name: "mail_stats", description: "Counts by category and folder, unread count, average closing chance.", parameters: { type: "object", properties: { days: { type: "number" } } } } },
        { type: "function", function: { name: "find_contacts", description: "Look up people / companies from email signatures.", parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } } },
        { type: "function", function: { name: "draft_email", description: "Prepare an email for the user to review and send.", parameters: { type: "object", properties: {
          to: { type: "array", items: { type: "string" } }, cc: { type: "array", items: { type: "string" } }, subject: { type: "string" }, body: { type: "string" },
          reply_to_id: { type: "string", description: "id of the mail being answered" } }, required: ["to", "subject", "body"] } } },
      ];
      const drafts: Record<string, unknown>[] = [];
      const refs = new Set<string>();
      const LIGHT = "id, folder, sent_at, from_email, from_name, to_emails, subject, category, summary, snippet, lead_score, next_action, is_read, done";
      const run = async (name: string, a: Record<string, unknown>) => {
        if (name === "search_mail") {
          let q = caller.from("mail_messages").select(LIGHT).order("sent_at", { ascending: false }).limit(Math.min(40, Number(a.limit) || 20));
          if (a.category) q = q.eq("category", a.category);
          if (a.folder) q = q.eq("folder", a.folder);
          if (a.days) q = q.gte("sent_at", new Date(Date.now() - Number(a.days) * 86400_000).toISOString());
          if (a.min_score != null) q = q.gte("lead_score", Number(a.min_score));
          if (a.unread_only) q = q.eq("is_read", false);
          if (a.not_done_only) q = q.eq("done", false);
          const clean = (s: unknown) => String(s ?? "").replace(/[^\p{L}\p{N}@.\- ]/gu, " ").trim().slice(0, 60);
          if (a.from) { const f = clean(a.from); if (f) q = q.or(`from_email.ilike.*${f}*,from_name.ilike.*${f}*`); }
          if (a.text) { const t = clean(a.text); if (t) q = q.or(`subject.ilike.*${t}*,summary.ilike.*${t}*,from_name.ilike.*${t}*,from_email.ilike.*${t}*,body_text.ilike.*${t}*`); }
          const r = await q; if (r.error) return { error: r.error.message };
          (r.data ?? []).forEach((x) => refs.add(x.id));
          return r.data;
        }
        if (name === "read_mail") {
          const id = String(a.id ?? ""); if (!UUID.test(id)) return { error: "bad id" };
          const m = (await caller.from("mail_messages").select(LIGHT + ", cc_emails, body_text, attachments, thread_key, contact").eq("id", id).maybeSingle()).data;
          if (!m) return { error: "not found" };
          refs.add(id);
          const th = (await caller.from("mail_messages").select("id, folder, sent_at, from_email, subject, summary, snippet").eq("thread_key", m.thread_key).neq("id", id).order("sent_at").limit(10)).data ?? [];
          return { ...m, body_text: stripQuoted(m.body_text).slice(0, 6000), attachments: (m.attachments ?? []).map((x: { name: string }) => x.name), conversation: th };
        }
        if (name === "mail_stats") {
          let q = caller.from("mail_messages").select("folder, category, is_read, done, lead_score").limit(5000);
          if (a.days) q = q.gte("sent_at", new Date(Date.now() - Number(a.days) * 86400_000).toISOString());
          const r = await q; const l = r.data ?? [];
          const by: Record<string, number> = {}; l.filter((x) => x.folder === "inbox").forEach((x) => { const k = x.category || "Not sorted yet"; by[k] = (by[k] || 0) + 1; });
          const sc = l.filter((x) => x.lead_score != null).map((x) => x.lead_score as number);
          return { inbox: l.filter((x) => x.folder === "inbox").length, sent: l.filter((x) => x.folder === "sent").length, unread: l.filter((x) => x.folder === "inbox" && !x.is_read).length,
            open_not_done: l.filter((x) => x.folder === "inbox" && !x.done).length, by_category: by, avg_closing_chance: sc.length ? Math.round(sc.reduce((s, x) => s + x, 0) / sc.length) : null,
            hot_70_plus: sc.filter((x) => x >= 70).length };
        }
        if (name === "find_contacts") {
          const t = String(a.text ?? "").replace(/[^\p{L}\p{N}@.\- ]/gu, " ").trim().slice(0, 60);
          const r = await caller.from("mail_contacts").select("*").or(`email.ilike.*${t}*,name.ilike.*${t}*,company.ilike.*${t}*`).limit(15);
          return r.data ?? [];
        }
        if (name === "draft_email") {
          const d = { to: (Array.isArray(a.to) ? a.to : []).map(String), cc: (Array.isArray(a.cc) ? a.cc : []).map(String), subject: str(a.subject, 300), body: str(a.body, 8000),
            reply_to: UUID.test(String(a.reply_to_id ?? "")) ? String(a.reply_to_id) : null };
          drafts.push(d);
          return { shown_to_user: true, note: "The user will review and send it." };
        }
        return { error: "unknown tool" };
      };
      const msgs: Record<string, unknown>[] = [{ role: "system", content: sys }, ...hist];
      for (let i = 0; i < 6; i++) {
        const m = await openai(cfg.key, { model, temperature: 0.2, max_tokens: 1500, tools, messages: msgs });
        if (!m.tool_calls?.length) return reply({ reply: m.content || "", drafts, refs: [...refs].slice(0, 30) });
        msgs.push(m as unknown as Record<string, unknown>);
        for (const tc of m.tool_calls) {
          let args: Record<string, unknown> = {}; try { args = JSON.parse(tc.function.arguments || "{}"); } catch (_) { /* empty */ }
          const out = await run(tc.function.name, args);
          msgs.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(out).slice(0, 24000) });
        }
      }
      return reply({ reply: "I could not finish that. Please ask in a simpler way.", drafts, refs: [...refs] });
    }
    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "AI error." }, 502);
  }
});
// keep type import used
export type _C = SupabaseClient;
