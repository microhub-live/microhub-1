// Card Scanner AI: reads visiting cards (OCR) and drafts emails with OpenAI.
// The OpenAI key is kept in Supabase Vault; it is read here with the service role and never sent to the browser.
// Every call must carry the signed-in user's token; access is checked by the database.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MAX_IMG = 4_000_000; // characters of base64 per side
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const OCR_PROMPT = `You read business (visiting) cards. You get the FRONT and, if given, the BACK of ONE card.
Return ONLY a JSON object with these keys (use "" or [] when not on the card, never invent data):
{"company":"","contact_name":"","designation":"","mobiles":[],"phones":[],"emails":[],"website":"","address":"","city":"","state":"","country":"","pincode":"","gst":"","products":"","raw_text":""}
Rules:
- mobiles = mobile / cell / WhatsApp numbers; phones = landline / office / fax numbers. Keep each number as printed, including country code if printed.
- emails: every email on the card, lowercase.
- address: full postal address in one line; also split city, state, country, pincode when present.
- gst: GSTIN if printed.
- products: short comma-separated list of products / services / business type shown on the card.
- If two people are on the card, use the first person and mention the other in raw_text.
- raw_text: all text you can read, front then back, separated by " | ".`;

async function openai(key: string, body: unknown) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 60_000);
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = j?.error?.message ?? `OpenAI error ${r.status}`;
      if (r.status === 401) throw new Error("OpenAI rejected the API key. Check it in Administration > Integrations.");
      if (r.status === 429) throw new Error("OpenAI limit reached or no credit left on the account: " + m);
      throw new Error(m);
    }
    const text = j?.choices?.[0]?.message?.content ?? "";
    return JSON.parse(text);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new Error("OpenAI took too long. Try again.");
    throw e;
  } finally {
    clearTimeout(t);
  }
}

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 120)).filter(Boolean).slice(0, 10) : []);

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

  // who may do what
  const can = async (tabs: string[], write: boolean) => {
    const r = await caller.rpc(write ? "can_write" : "has_any_tab", { p_module: "cards", p_tabs: tabs });
    return !r.error && r.data === true;
  };
  if (action === "test") {
    const r = await caller.rpc("is_portal_admin");
    if (r.error || r.data !== true) return reply({ error: "Admins only." }, 403);
  } else if (action === "ocr") {
    if (!(await can(["scan", "leads"], true))) return reply({ error: "You do not have access to scan cards." }, 403);
  } else if (action === "draft") {
    if (!(await can(["mail"], true))) return reply({ error: "You do not have access to Send Mail." }, 403);
  } else return reply({ error: "Unknown action." }, 400);

  const cfg = await admin.rpc("server_openai");
  const k = cfg.data as { key?: string; model?: string; about?: string } | null;
  if (cfg.error || !k?.key || k.key === "removed") return reply({ error: "The OpenAI API key is not set. An admin can add it in Administration > Integrations." }, 400);
  const model = k.model || "gpt-4o-mini";

  try {
    if (action === "test") {
      const out = await openai(k.key, { model, max_tokens: 20, response_format: { type: "json_object" },
        messages: [{ role: "user", content: 'Reply with the JSON {"ok":true}' }] });
      return reply({ ok: out?.ok === true, model });
    }

    if (action === "ocr") {
      const front = String(b.front ?? ""), back = String(b.back ?? "");
      if (!IMG.test(front) || front.length > MAX_IMG) return reply({ error: "Front photo missing or too large." }, 400);
      if (back && (!IMG.test(back) || back.length > MAX_IMG)) return reply({ error: "Back photo is too large." }, 400);
      const content: unknown[] = [{ type: "text", text: back ? "Front and back of one card:" : "Front of the card:" },
        { type: "image_url", image_url: { url: front, detail: "high" } }];
      if (back) content.push({ type: "image_url", image_url: { url: back, detail: "high" } });
      const o = await openai(k.key, { model, temperature: 0, max_tokens: 1500, response_format: { type: "json_object" },
        messages: [{ role: "system", content: OCR_PROMPT }, { role: "user", content }] });
      return reply({
        card: {
          company: str(o.company), contact_name: str(o.contact_name), designation: str(o.designation),
          mobiles: list(o.mobiles), phones: list(o.phones), emails: list(o.emails).map((x) => x.toLowerCase()),
          website: str(o.website), address: str(o.address, 600), city: str(o.city, 80), state: str(o.state, 80),
          country: str(o.country, 80), pincode: str(o.pincode, 20), gst: str(o.gst, 20), products: str(o.products, 600),
          raw_text: str(o.raw_text, 3000),
        },
      });
    }

    // draft
    const instruction = str(b.instruction, 3000);
    if (!instruction) return reply({ error: "Write what the email should say." }, 400);
    const sys = `You write short, clear, professional business emails (B2B, India). Plain text only, no markdown.
The user may give instructions in Gujarati, Hindi or English; write the email in English unless they ask for another language.
Use the placeholders {{name}} for the person's name and {{company}} for their company where natural; they are filled in for each lead.
Do not invent prices, dates, offers or facts that the user did not give. End with a polite sign-off without a name unless the user gives one.
${k.about ? "About the sender's company: " + k.about : ""}
Return ONLY JSON: {"subject":"...","body":"..."}`;
    const cur = str(b.subject, 300) || str(b.body, 6000)
      ? `\nCurrent draft to improve:\nSubject: ${str(b.subject, 300)}\n${str(b.body, 6000)}` : "";
    const o = await openai(k.key, { model, temperature: 0.5, max_tokens: 1200, response_format: { type: "json_object" },
      messages: [{ role: "system", content: sys }, { role: "user", content: instruction + cur }] });
    return reply({ subject: str(o.subject, 300), body: str(o.body, 8000) });
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "AI error." }, 502);
  }
});
