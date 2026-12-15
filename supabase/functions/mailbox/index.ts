// Mail Management: reads the inbox / sent folders of the connected email accounts over IMAP (SSL, 993),
// downloads attachments on request and sends mail (SMTP SSL 465) with proper reply threading.
// App passwords stay in Supabase Vault and are read only here (service role).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { ImapFlow } from "npm:imapflow@1.0.171";
import nodemailer from "npm:nodemailer@6.9.16";
import MailComposer from "npm:nodemailer@6.9.16/lib/mail-composer/index.js";
import { Buffer } from "node:buffer";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PER_FOLDER = 25;      // messages per folder per call (keeps each call short)
const FIRST_DAYS = 30;      // first sync looks back this many days
const FIRST_MAX = 80;       // ... and at most this many messages

type Account = { id: string; from_name: string; email: string; host: string; port: number; imap_host: string; read_inbox: boolean; active: boolean; password: string };
type Node = { part?: string; type?: string; size?: number; disposition?: string; parameters?: Record<string, string>; dispositionParameters?: Record<string, string>; childNodes?: Node[] };

const lower = (s: unknown) => String(s ?? "").trim().toLowerCase();
const addrs = (l: { address?: string }[] | undefined) => (l ?? []).map((a) => lower(a.address)).filter((x) => EMAIL.test(x));
export const normSubject = (s: string) => String(s || "").replace(/^\s*((re|fw|fwd|aw|sv)\s*(\[\d+\])?\s*:\s*)+/i, "").replace(/\s+/g, " ").trim().toLowerCase();

function htmlToText(h: string) {
  return h.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d|table)>/gi, "\n").replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function snippetOf(t: string) {
  const lines = t.split("\n"); const keep: string[] = [];
  for (const l of lines) {
    if (/^\s*>/.test(l)) continue;
    if (/^On .{5,120}wrote:\s*$/i.test(l.trim()) || /^-{2,}\s*Original Message/i.test(l.trim())) break;
    keep.push(l);
  }
  return keep.join(" ").replace(/\s+/g, " ").trim().slice(0, 220);
}
function walk(n: Node, out: { text?: Node; html?: Node; files: Node[] }) {
  const t = lower(n.type);
  const isFile = lower(n.disposition) === "attachment" || !!(n.dispositionParameters?.filename || (n.parameters?.name && !t.startsWith("text/")));
  if (n.childNodes?.length) { n.childNodes.forEach((c) => walk(c, out)); return; }
  if (isFile) { out.files.push(n); return; }
  if (t === "text/plain" && !out.text) out.text = n;
  else if (t === "text/html" && !out.html) out.html = n;
}
async function readStream(s: AsyncIterable<Uint8Array>, max = 400_000) {
  const parts: Uint8Array[] = []; let n = 0;
  for await (const c of s) { parts.push(c); n += c.length; if (n > max) break; }
  return Buffer.concat(parts);
}
function friendly(e: unknown) {
  const m = e instanceof Error ? (e.message + ((e as { responseText?: string }).responseText ? " " + (e as { responseText?: string }).responseText : "")) : String(e);
  if (/AUTHENTICATIONFAILED|Invalid credentials|535|Username and Password not accepted|Invalid login|authentication failed/i.test(m))
    return "The email account rejected the login. Check the email ID and app password in Administration > Integrations.";
  if (/IMAP access is disabled|IMAP is disabled/i.test(m)) return "IMAP is turned off for this mailbox. Turn on IMAP in the mail settings.";
  if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|timeout/i.test(m)) return "Could not reach the mail server (" + m.slice(0, 120) + ").";
  return m.slice(0, 300);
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
  const action = String(b.action ?? "");

  const tabOk = async (tabs: string[], write = false) => {
    const r = await caller.rpc(write ? "can_write" : "has_any_tab", { p_module: "mail", p_tabs: tabs });
    return !r.error && r.data === true;
  };
  const account = async (id: string): Promise<Account | null> => {
    const r = await db.rpc("server_mail_account", { p_id: id });
    const a = r.data as Account | null;
    return !r.error && a && a.password && a.password !== "removed" ? a : null;
  };
  const imap = (a: Account) => new ImapFlow({
    host: a.imap_host || "imap.gmail.com", port: 993, secure: true, auth: { user: a.email, pass: a.password },
    logger: false, emitLogs: false, socketTimeout: 60_000, greetingTimeout: 15_000, connectionTimeout: 15_000,
  });

  try {
    /* ---------------- sync ---------------- */
    if (action === "sync") {
      if (!(await tabOk(["mailbox", "pipeline", "contacts"]))) return reply({ error: "You do not have access to Mail Management." }, 403);
      const acc = await db.from("mail_accounts").select("id").eq("active", true).eq("removed", false).eq("pass_set", true).eq("read_inbox", true);
      let ids = (acc.data ?? []).map((x) => x.id as string);
      if (b.account_id && UUID.test(String(b.account_id))) ids = ids.filter((x) => x === b.account_id);
      const result: Record<string, unknown>[] = [];
      let more = false;
      for (const id of ids) {
        const a = await account(id);
        if (!a) continue;
        const res: Record<string, unknown> = { account: a.email, inbox: 0, sent: 0 };
        const c = imap(a);
        try {
          await c.connect();
          const boxes = await c.list();
          const sentBox = boxes.find((x) => x.specialUse === "\\Sent")?.path
            ?? boxes.find((x) => /^(\[gmail\]\/)?sent( mail| items| messages)?$/i.test(x.path) || /^inbox[./]sent$/i.test(x.path))?.path;
          const folders: [string, string][] = [["inbox", "INBOX"]];
          if (sentBox) folders.push(["sent", sentBox]);
          for (const [folder, path] of folders) {
            const st = (await db.from("mail_sync_state").select("*").eq("account_id", a.id).eq("folder", folder).maybeSingle()).data;
            const lock = await c.getMailboxLock(path);
            try {
              const mb = c.mailbox as unknown as { uidValidity: bigint | number; uidNext: number };
              const validity = Number(mb.uidValidity);
              let last = st && Number(st.uidvalidity) === validity ? Number(st.last_uid) : 0;
              let uids: number[];
              if (last === 0) {
                const since = new Date(Date.now() - FIRST_DAYS * 86400_000);
                uids = ((await c.search({ since }, { uid: true })) || []) as number[];
                uids = uids.sort((x, y) => x - y).slice(-FIRST_MAX);
                if (!uids.length) last = Math.max(0, Number(mb.uidNext) - 1);
              } else {
                uids = (((await c.search({ uid: `${last + 1}:*` }, { uid: true })) || []) as number[]).filter((u) => u > last).sort((x, y) => x - y);
              }
              const batch = uids.slice(0, PER_FOLDER);
              if (uids.length > PER_FOLDER) more = true;
              // 1) headers + structure
              const metas: { uid: number; env: Record<string, unknown>; bs: Node; date: Date; refs: string }[] = [];
              if (batch.length) {
                for await (const m of c.fetch(batch.join(","), { uid: true, envelope: true, bodyStructure: true, internalDate: true, headers: ["references"] }, { uid: true })) {
                  metas.push({ uid: Number(m.uid), env: (m.envelope ?? {}) as Record<string, unknown>, bs: (m.bodyStructure ?? {}) as Node,
                    date: new Date((m.envelope as { date?: Date })?.date ?? m.internalDate ?? Date.now()),
                    refs: m.headers ? Buffer.from(m.headers).toString("utf8").replace(/^references:\s*/i, "").replace(/\s+/g, " ").trim() : "" });
                }
              }
              // 2) text bodies
              const rows: Record<string, unknown>[] = [];
              for (const m of metas.sort((x, y) => x.uid - y.uid)) {
                const parts = { files: [] as Node[] } as { text?: Node; html?: Node; files: Node[] };
                walk(m.bs, parts);
                let text = "";
                const pick = parts.text ?? parts.html;
                if (pick) {
                  try {
                    const d = await c.download(String(m.uid), pick.part || "1", { uid: true });
                    const raw = (await readStream(d.content as AsyncIterable<Uint8Array>)).toString("utf8");
                    text = pick === parts.text ? raw : htmlToText(raw);
                  } catch (_) { text = ""; }
                }
                const env = m.env as { subject?: string; messageId?: string; inReplyTo?: string; from?: { name?: string; address?: string }[]; to?: { address?: string }[]; cc?: { address?: string }[] };
                const from = (env.from ?? [])[0] ?? {};
                const to = addrs(env.to), cc = addrs(env.cc);
                const other = folder === "inbox" ? lower(from.address) : (to[0] ?? "");
                text = text.replace(/\r\n/g, "\n").slice(0, 20000);
                rows.push({
                  account_id: a.id, folder, uid: m.uid, message_id: String(env.messageId ?? ""), in_reply_to: String(env.inReplyTo ?? ""), refs: m.refs.slice(0, 2000),
                  thread_key: normSubject(String(env.subject ?? "")) + "|" + other, from_email: lower(from.address), from_name: String(from.name ?? "").slice(0, 200),
                  to_emails: to, cc_emails: cc, subject: String(env.subject ?? "").slice(0, 500), sent_at: m.date.toISOString(),
                  snippet: snippetOf(text), body_text: text,
                  attachments: parts.files.map((f) => ({ part: f.part, name: f.dispositionParameters?.filename || f.parameters?.name || "attachment", size: f.size || 0, type: f.type || "" })),
                  ai_status: folder === "inbox" && lower(from.address) !== a.email ? "pending" : "skipped", is_read: folder === "sent",
                });
              }
              // 3) save (sent mail that was sent from the portal already exists without uid: attach the uid)
              let fresh: Record<string, unknown>[] = rows;
              if (folder === "sent" && rows.length) {
                const ids2 = rows.map((r) => r.message_id).filter(Boolean) as string[];
                const ex = ids2.length ? (await db.from("mail_messages").select("id, message_id").eq("account_id", a.id).eq("folder", "sent").is("uid", null).in("message_id", ids2)).data ?? [] : [];
                for (const e of ex) {
                  const r = rows.find((x) => x.message_id === e.message_id);
                  if (r) await db.from("mail_messages").update({ uid: r.uid }).eq("id", e.id);
                }
                fresh = rows.filter((r) => !ex.some((e) => e.message_id === r.message_id));
              }
              if (fresh.length) {
                const ins = await db.from("mail_messages").upsert(fresh, { onConflict: "account_id,folder,uid", ignoreDuplicates: true }).select("from_email, to_emails, from_name, sent_at");
                if (ins.error) throw ins.error;
                for (const r of ins.data ?? []) {
                  if (folder === "inbox") await db.rpc("server_merge_contact", { p_email: r.from_email, p_c: { name: r.from_name }, p_category: "", p_score: null, p_seen: r.sent_at, p_in: 1, p_out: 0 });
                  else for (const t of r.to_emails ?? []) await db.rpc("server_merge_contact", { p_email: t, p_c: {}, p_category: "", p_score: null, p_seen: r.sent_at, p_in: 0, p_out: 1 });
                }
                res[folder] = (ins.data ?? []).length;
              }
              const newLast = batch.length ? Math.max(last, ...batch) : last;
              await db.from("mail_sync_state").upsert({ account_id: a.id, folder, mailbox_path: path, uidvalidity: validity, last_uid: newLast, last_sync: new Date().toISOString(), last_error: "" });
            } finally { lock.release(); }
          }
          await c.logout();
        } catch (e) {
          const m = friendly(e);
          res.error = m;
          await db.from("mail_sync_state").upsert({ account_id: a.id, folder: "inbox", last_error: m, last_sync: new Date().toISOString() }, { onConflict: "account_id,folder" });
          try { c.close(); } catch (_) { /* ignore */ }
        }
        result.push(res);
      }
      return reply({ ok: true, more, accounts: result });
    }

    /* ---------------- attachment download ---------------- */
    if (action === "attachment") {
      if (!(await tabOk(["mailbox"]))) return reply({ error: "You do not have access to Mail Management." }, 403);
      const id = String(b.message_id ?? ""), part = String(b.part ?? "");
      if (!UUID.test(id) || !/^[\d.]+$/.test(part)) return reply({ error: "Bad request." }, 400);
      const m = (await caller.from("mail_messages").select("account_id, folder, uid, attachments").eq("id", id).maybeSingle()).data;
      if (!m || !m.uid) return reply({ error: "Mail not found." }, 404);
      const f = (m.attachments as { part: string; name: string; type: string }[]).find((x) => x.part === part);
      if (!f) return reply({ error: "Attachment not found." }, 404);
      const st = (await db.from("mail_sync_state").select("mailbox_path").eq("account_id", m.account_id).eq("folder", m.folder).maybeSingle()).data;
      const a = await account(m.account_id);
      if (!a || !st) return reply({ error: "Mail account not available." }, 400);
      const c = imap(a);
      await c.connect();
      const lock = await c.getMailboxLock(st.mailbox_path || "INBOX");
      try {
        const d = await c.download(String(m.uid), part, { uid: true });
        const buf = await readStream(d.content as AsyncIterable<Uint8Array>, 15_000_000);
        return new Response(buf, { headers: { ...cors, "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${encodeURIComponent(f.name)}"` } });
      } finally { lock.release(); await c.logout().catch(() => {}); }
    }

    /* ---------------- send ---------------- */
    if (action === "send") {
      if (!(await tabOk(["mailbox"], true))) return reply({ error: "You do not have access to send mail." }, 403);
      const me = (await caller.rpc("my_email")).data as string;
      const aid = String(b.account_id ?? "");
      if (!UUID.test(aid)) return reply({ error: "Choose the account to send from." }, 400);
      const a = await account(aid);
      if (!a) return reply({ error: "This email account is not set up." }, 400);
      const to = (Array.isArray(b.to) ? b.to : []).map(lower).filter((x) => EMAIL.test(x)).slice(0, 50);
      const cc = (Array.isArray(b.cc) ? b.cc : []).map(lower).filter((x) => EMAIL.test(x)).slice(0, 50);
      const subject = String(b.subject ?? "").slice(0, 500), body = String(b.body ?? "").slice(0, 100_000);
      if (!to.length) return reply({ error: "Add at least one valid email address in To." }, 400);
      if (!subject.trim()) return reply({ error: "Write a subject." }, 400);
      let orig: Record<string, string> | null = null;
      if (b.reply_to && UUID.test(String(b.reply_to))) {
        orig = (await caller.from("mail_messages").select("id, message_id, refs, thread_key, folder, from_email").eq("id", b.reply_to).maybeSingle()).data as Record<string, string> | null;
      }
      const files = [];
      for (const f of (Array.isArray(b.attachments) ? b.attachments : []) as { path: string; name: string; type?: string }[]) {
        const dl = await db.storage.from("mail-files").download(String(f.path));
        if (dl.error) return reply({ error: "Attachment " + f.name + " could not be read." }, 400);
        files.push({ filename: String(f.name), content: Buffer.from(await dl.data.arrayBuffer()), contentType: f.type || undefined });
      }
      const domain = a.email.split("@")[1];
      const messageId = `<${crypto.randomUUID()}@${domain}>`;
      const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
      const html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">' +
        esc(body).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\r?\n/g, "<br>") + "</div>";
      const opts: Record<string, unknown> = { from: { name: a.from_name || a.email, address: a.email }, to, cc: cc.length ? cc : undefined, subject, text: body, html, attachments: files, messageId };
      if (orig?.message_id) { opts.inReplyTo = orig.message_id; opts.references = ((orig.refs || "") + " " + orig.message_id).trim().split(/\s+/).slice(-20).join(" "); }
      const raw: Buffer = await new Promise((res, rej) => new MailComposer(opts).compile().build((e: Error | null, m: Buffer) => (e ? rej(e) : res(m))));
      const t = nodemailer.createTransport({ host: a.host, port: a.port, secure: true, auth: { user: a.email, pass: a.password }, connectionTimeout: 15_000, socketTimeout: 30_000 });
      try { await t.sendMail({ envelope: { from: a.email, to: [...to, ...cc] }, raw }); }
      catch (e) { return reply({ error: friendly(e) }, 400); } finally { t.close(); }
      // Gmail keeps a copy in Sent by itself; other providers need it added
      if (!/gmail\.com$/i.test(a.imap_host || "")) {
        try {
          const c = imap(a); await c.connect();
          const boxes = await c.list();
          const sentBox = boxes.find((x) => x.specialUse === "\\Sent")?.path;
          if (sentBox) await c.append(sentBox, raw, ["\\Seen"]);
          await c.logout();
        } catch (_) { /* the mail is sent; copy to Sent is best effort */ }
      }
      const other = to[0];
      const ins = await db.from("mail_messages").insert({
        account_id: a.id, folder: "sent", uid: null, message_id: messageId, in_reply_to: orig?.message_id ?? "", refs: String(opts.references ?? ""),
        thread_key: orig?.thread_key && orig.folder === "inbox" ? orig.thread_key : normSubject(subject) + "|" + other,
        from_email: a.email, from_name: a.from_name, to_emails: to, cc_emails: cc, subject, sent_at: new Date().toISOString(),
        snippet: snippetOf(body), body_text: body.slice(0, 20000), attachments: (b.attachments ?? []) as unknown[], ai_status: "skipped", is_read: true, sent_by: me ?? "",
      }).select("id").single();
      for (const x of to) await db.rpc("server_merge_contact", { p_email: x, p_c: {}, p_category: "", p_score: null, p_seen: new Date().toISOString(), p_in: 0, p_out: 1 });
      if (orig?.id) await db.from("mail_messages").update({ is_read: true, done: true }).eq("id", orig.id);
      if (b.draft_id && UUID.test(String(b.draft_id))) await caller.from("mail_compose").delete().eq("id", b.draft_id);
      return reply({ ok: true, id: ins.data?.id ?? null });
    }

    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    return reply({ error: friendly(e) }, 500);
  }
});
