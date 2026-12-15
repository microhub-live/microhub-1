// Card Scanner mail sender. Sends the saved draft to the queued leads through the chosen
// email account (SMTP over SSL, port 465, with the app password kept in Supabase Vault).
// The browser queues rows in card_mail_log; only this function marks them Sent / Failed.
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type Account = { id: string; from_name: string; email: string; host: string; port: number; password: string };

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const toHtml = (t: string) =>
  '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">' +
  escHtml(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\r?\n/g, "<br>") + "</div>";
const fill = (t: string, l: { contact_name?: string; company?: string; designation?: string }) =>
  t.replace(/\{\{\s*name\s*\}\}/gi, l.contact_name || "Sir / Madam")
    .replace(/\{\{\s*company\s*\}\}/gi, l.company || "your company")
    .replace(/\{\{\s*designation\s*\}\}/gi, l.designation || "");

function transport(a: Account) {
  return nodemailer.createTransport({
    host: a.host, port: a.port, secure: true,
    auth: { user: a.email, pass: a.password },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
}
function friendly(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  if (/535|Username and Password not accepted|Invalid login|authentication failed/i.test(m))
    return "The email account rejected the login. Check the email ID and app password in Administration > Integrations.";
  if (/ETIMEDOUT|ECONNREFUSED|timeout/i.test(m)) return "Could not reach the mail server (" + m + ").";
  return m.slice(0, 300);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply({ error: "POST only." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return reply({ error: "Sign in first." }, 401);
  const caller = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ error: "Bad request." }, 400); }
  const action = String(b.action ?? "");

  const accounts = new Map<string, Account | null>();
  const account = async (id: string) => {
    if (!accounts.has(id)) {
      const r = await admin.rpc("server_mail_account", { p_id: id });
      const a = r.data as Account | null;
      accounts.set(id, !r.error && a && a.password && a.password !== "removed" ? a : null);
    }
    return accounts.get(id)!;
  };

  try {
    if (action === "test") {
      const chk = await caller.rpc("is_portal_admin");
      if (chk.error || chk.data !== true) return reply({ error: "Admins only." }, 403);
      const id = String(b.account_id ?? ""), to = String(b.to ?? "").trim().toLowerCase();
      if (!UUID.test(id)) return reply({ error: "Choose an account." }, 400);
      if (!EMAIL.test(to)) return reply({ error: "Enter the email address to send the test to." }, 400);
      const a = await account(id);
      if (!a) return reply({ error: "This account has no app password saved." }, 400);
      const t = transport(a);
      try {
        await t.verify();
        await t.sendMail({ from: { name: a.from_name || a.email, address: a.email }, to,
          subject: "Test email from Microhub Portal", text: "This is a test. The email account " + a.email + " is set up correctly in the Microhub Portal." });
      } catch (e) { return reply({ error: friendly(e) }, 400); } finally { t.close(); }
      return reply({ ok: true });
    }

    if (action !== "send") return reply({ error: "Unknown action." }, 400);
    const ok = await caller.rpc("can_write", { p_module: "cards", p_tabs: ["mail"] });
    if (ok.error || ok.data !== true) return reply({ error: "You do not have access to Send Mail." }, 403);
    const ids = (Array.isArray(b.log_ids) ? b.log_ids : []).map(String).filter((x) => UUID.test(x)).slice(0, 25);
    if (!ids.length) return reply({ error: "Nothing to send." }, 400);

    const stale = new Date(Date.now() - 10 * 60_000).toISOString();
    const q = await admin.from("card_mail_log").select("*").in("id", ids);
    if (q.error) throw q.error;
    const rows = (q.data ?? []).filter((r) => r.status === "Queued" || r.status === "Failed" || (r.status === "Sending" && r.updated_at < stale));

    const drafts = new Map<string, { subject: string; body: string; files: { filename: string; content: Uint8Array; contentType?: string }[] } | null>();
    const draft = async (id: string) => {
      if (!drafts.has(id)) {
        const d = await admin.from("card_drafts").select("subject, body, attachments").eq("id", id).maybeSingle();
        if (d.error || !d.data) { drafts.set(id, null); return null; }
        const files = [];
        for (const f of (d.data.attachments ?? []) as { path: string; name: string; type?: string }[]) {
          const dl = await admin.storage.from("card-mail-files").download(f.path);
          if (dl.error) throw new Error("Attachment " + f.name + " could not be read.");
          files.push({ filename: f.name, content: new Uint8Array(await dl.data.arrayBuffer()), contentType: f.type || undefined });
        }
        drafts.set(id, { subject: d.data.subject, body: d.data.body, files });
      }
      return drafts.get(id)!;
    };
    const transports = new Map<string, ReturnType<typeof transport>>();
    const out: { id: string; status: string; error: string }[] = [];

    for (const r of rows) {
      const set = async (status: string, error = "") => {
        await admin.from("card_mail_log").update({ status, error, sent_at: status === "Sent" ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", r.id);
        out.push({ id: r.id, status, error });
      };
      await admin.from("card_mail_log").update({ status: "Sending", error: "", updated_at: new Date().toISOString() }).eq("id", r.id);
      try {
        const to = (r.to_emails ?? []).filter((x: string) => EMAIL.test(x));
        if (!to.length) { await set("No email", "No email ID on this lead"); continue; }
        const a = r.account_id ? await account(r.account_id) : null;
        if (!a) { await set("Failed", "Email account is not set up (Administration > Integrations)."); continue; }
        const d = r.draft_id ? await draft(r.draft_id) : null;
        if (!d) { await set("Failed", "The draft was deleted."); continue; }
        const lead = r.lead_id ? (await admin.from("card_leads").select("contact_name, company, designation").eq("id", r.lead_id).maybeSingle()).data : null;
        const who = lead ?? { contact_name: r.lead_name, company: r.company, designation: "" };
        if (!transports.has(a.id)) transports.set(a.id, transport(a));
        const body = fill(d.body, who);
        await transports.get(a.id)!.sendMail({
          from: { name: a.from_name || a.email, address: a.email }, to, subject: fill(d.subject, who),
          text: body, html: toHtml(body), attachments: d.files,
        });
        await set("Sent");
      } catch (e) {
        await set("Failed", friendly(e));
      }
    }
    transports.forEach((t) => t.close());
    return reply({ ok: true, results: out, skipped: ids.length - rows.length });
  } catch (e) {
    return reply({ error: friendly(e) }, 500);
  }
});
