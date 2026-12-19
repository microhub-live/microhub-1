# Microhub Portal

A password-protected company portal. After signing in, each person sees large tiles for the systems they have access to. Admins decide, per user, which systems and even which tabs inside a system they can open, and with what role.

| Path | System |
|---|---|
| `web/index.html` | Portal: sign-in, launcher, Administration (users, passwords, system & tab access, systems list) |
| `web/crm/` | **Sales CRM**: new leads (source, handler, product / system, approx. cost, hot / medium / cold), conversation updates, filters, product master with Excel upload, editable dropdown lists, interactive dashboard, **Quotations** per lead (model, type, PCB size, cavities, test points, wiring, high-amp pins, add-ons, MH code lines with cost; MH code master with descriptions; Toggle (TC51 / TC71) and PSM model picked automatically from PCB size and component height via the editable model selection guide) – entering the PO creates the project in Project Management; quotation sent = green, not sent = orange; dashboard shows quotations sent vs total inquiries |
| `web/pr/` | **PR Module**: purchase requisitions, approval above a limit (Parth / Mayank), PO / order ID, inward with verification, close / delay reasons, delayed & urgent tracking |
| `web/inventory/` | **Inventory**: items with opening stock, stock in / out (+ / -) with who / reference, movement log, reorder list |
| `web/hr/` | **HR & Payroll**: employee master, daily attendance with late / half-day / overtime rules, leave (SL / CL / PL, comp-off), holidays, add-ons & deductions, loans / advance with monthly EMI, payroll with PDF payslips |
| `web/rework/` | **Rework Digital**: the paper "Rework Request – Quick Record" as an online form (reasons, material, time, prevention, compulsory photo), admin approval in place of a signature, register, dashboard, reports by project / reason / design person / material / month, editable master lists, import of the old Google Form responses |
| `web/cards/` | **Card Scanner (Lead Management)**: camera scan of visiting cards (front + optional back) read by OpenAI (gpt-4o-mini), approve into Leads, Excel / CSV export, email drafts (written by hand or with AI) with attachments, bulk send from your own email account, mail report (sent / failed / in process / no email ID) |
| `web/mail/` | **Mail Management with AI**: reads the connected mailboxes (IMAP), 3-pane screen (mail list / AI assistant chat / AI-sorted categories: Lead, Quotation, PO, Service, Payment, Vendor, Internal, Other), reply / AI reply / compose with attachments, closing-chance % per conversation, contacts sheet from email signatures (Excel / CSV) |
| `web/shared/agent.js` | **Microhub Agent** on every page: answers only from Microhub data the user may see, refuses outside questions, proposes changes that apply only after the user presses Approve (logged in `agent_actions`) |
| `supabase/functions/` | Server functions: `cards-ai`, `cards-mail` (Card Scanner), `mailbox` (IMAP sync, attachments, sending), `mail-ai` (sorting, chat, replies), `micro-agent` (Microhub Agent). `admin-users` is deployed separately |
| `web/pogopin/` | **Pogo Pin Stock** (opened from the **Inventory** tile, which groups Pogo Pin Stock and General Inventory) |
| `web/customers/` | **Customer Master**: customers with a unique 2–4 letter prefix (suggested from the name), segment, type, contacts, location, GST / PAN, payment terms, remarks; dashboard by segment / type / country / status; leads and projects linked – after the lead only the prefix is used |
| `web/projects/` | **Project Management**: project per PO with MH code (series editable by admin), engineer / team, status board, daily time updates (design / assembly / machine / manufacturing…), hours reports, dashboard |
| `web/shared/` | Shared library: layout, access check, tables with view / edit / delete, pie & donut charts, Excel (.xlsx) and PDF export, Excel / CSV upload |
| `supabase/run-once.sql` | One SQL block to run once in the Supabase SQL Editor (see below) |
| `supabase/remove-demo-data.sql` | Removes all demo records and the 3 demo users (run in the SQL Editor before entering real data) |
| `apps-script/` | Original Google Sheets version (backup) |

Every system has a dashboard with charts, and every list / report can be exported to Excel and PDF. No AI or outside APIs are used.

## Access model

- `app_users`: who may sign in (admins see everything). `modules`: the tiles, each with its list of tabs. `user_modules`: per user, which system, which role, and optionally which tabs.
- Roles in the new systems: **admin** (everything including delete and approvals), **editor** (add / edit), **viewer** (view only). Pogo Pin uses admin / storekeeper / viewer.
- All rules are enforced in the database (row-level security + checked functions), not only by hiding buttons. A user restricted to some tabs cannot read the data of the other tabs (for example, an attendance-only user cannot see salaries or loans).

## One-time step

Open Supabase, then **SQL Editor > New query**, paste `supabase/run-once.sql`, and click **Run**. It only replaces two functions (saving tab-wise access, deleting a pin); no data is deleted. Until it is run, users can still be given full access to a system, but tab-wise restriction and Pogo Pin delete will show an error.

## Integrations (Administration > Integrations)

- **OpenAI key**: paste the key once. It is stored encrypted in Supabase Vault and only the server functions can read it; the browser only ever sees `sk-...abcd`. Model defaults to gpt-4o-mini. Use **Test** to check it.
- **Email accounts**: add one or more sending accounts with an *app password* (Gmail / Google Workspace: Google Account > Security > 2-Step Verification > App passwords). Mail goes out over SSL on port 465 (port 587 is blocked on Supabase), so Gmail, Google Workspace, Zoho, GoDaddy and Hostinger mail work; Outlook / Microsoft 365 does not. Use **Send test** after adding.

## Demo data

Every system has 5–10 demo records with mixed statuses (marked "(demo)", codes starting `DEMO-`, or entered by `demo@seed`), and there are 3 demo users so access rules can be tried:

| User | Access |
|---|---|
| sales.demo@mhlive.in | CRM editor; PR editor (New PR + Dashboard tabs only); Inventory view-only |
| store.demo@mhlive.in | Inventory editor; Pogo Pin storekeeper; PR editor (PR List + Inward tabs); Rework editor (New / Register / Dashboard) |
| hr.demo@mhlive.in | HR admin; Rework admin (approver); PR view-only; CRM Dashboard + Reports only |

Passwords were given separately; an admin can change them in Administration. To clear everything demo, run `supabase/remove-demo-data.sql`.

## HR policy (editable in HR > Policy Settings)

- Office 09:00 to 17:45. On time up to 09:15. 09:15 to 09:30 is allowed 2 times a month; after that, or after 09:30, it is a half day.
- Leave: SL 3, CL 3, PL 3 a year (total 9). Leave beyond the quota is unpaid. Holidays list is editable.
- Overtime after 17:45 (minimum 30 min): Technicians are paid per hour; Engineering / Admin get comp-off (8 h = 1 day, in half days), which lapses at month end. Sunday / holiday work is paid for technicians and is comp-off for staff.
- Net pay = base - unpaid days x per-day salary + overtime + Sunday work + add-ons - deductions - loan EMI. Finalizing a month locks the payslip and records the loan recovery; an HR admin can reopen it.

## Admin guide

- **Users**: Administration > Add user > name, email, password (Generate), then tick systems, choose a role, and either keep *All tabs* or tick only the tabs that person should see.
- **New system later**: add its folder under `web/`, use `MH.App.start({module, title, tabs})` from `web/shared/app.js`, add its tables with `internal.make_policies(...)`, and add it in Administration > Systems.

## Setup notes

- Turn off public sign-ups in Supabase (Authentication > Sign In / Providers) and turn on leaked-password protection (Authentication > Passwords).
- The publishable key in the pages is meant to be public. Never put a `service_role` key in this repo.
- Vercel: root directory `web`, framework "Other". Logo: put a transparent PNG at `web/logo.png`.
