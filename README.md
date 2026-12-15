# Microhub Portal

A password-protected company portal. After signing in, each person sees large tiles for the systems they have been given access to. **Pogo Pin Stock** is the first system.

| Path | What it is |
|---|---|
| `web/index.html` | Portal: sign-in, system launcher, administration (users and systems) |
| `web/pogopin/index.html` | Pogo Pin Stock system (dashboard, stock, issue, log, order list) |
| `web/vercel.json` | Security headers |
| `apps-script/` | Original Google Sheets version (kept as a backup, not used) |

Stack: static pages on Vercel, Supabase (Postgres + Auth + one Edge Function). No build step.

## How access works

- Sign-in uses Supabase Auth (email + password). There is no self-registration: an administrator creates each account.
- The `app_users` table is the allow-list. Signing in with a valid password is not enough; the email must be on the list and active.
- `modules` lists the systems (tiles). `user_modules` says who may open which system and with what role.
- **Administrators** open every system with full rights and can manage users and systems.
- Everything is enforced in the database (row-level security and role-checked functions), not by hiding buttons.
- Sessions are shared across the portal and every system on the same domain, so signing in once is enough.

## Admin guide

Sign in, then **Administration**:

- **Users & access > Add user**: name, email, a password (use *Generate*), and tick the systems they may open with a role for each. The sign-in details are shown once so you can pass them on.
- **Edit** changes name, systems, roles, or disables the account. **Password** sets a new one. **Delete** removes the login.
- **Systems > Add system**: name, 1-3 letter code, colour, description, link (a path on this site like `/quality/` or a full `https://` address) and the roles available in it.

## Adding another system later

1. Put its pages in a new folder, e.g. `web/quality/`. Use the same Supabase URL and publishable key so the shared sign-in works.
2. In Administration > Systems, add it (name, link `/quality/`, roles).
3. Give users access. The tile appears for them straight away.
4. In the new system's database functions, check access with a role helper like `app_role()` does for Pogo Pin (look up `user_modules` for its slug).

## Pogo Pin Stock

Status: **Out** if qty <= 0, **Low** if qty <= min, otherwise **Available**. Order qty = max - qty for Low and Out items. Roles inside the system: `admin` (everything), `storekeeper` (receive and issue), `viewer` (view only). Groups and types are enforced by the database. Bulk paste format: `Group, Brand, Part No, Qty, Min, Max, Type`.

Put the Microhub logo (transparent PNG) at `web/logo.png`; it shows in the portal and in the stock app, turning light in dark mode.

## Setup notes

- **Turn off public sign-ups** in Supabase: Authentication > Sign In / Providers > "Allow new users to sign up" = off. Even if left on, strangers cannot see any data, but it keeps the user list clean. Admin-created accounts still work.
- The publishable key in the pages is meant to be public. Never put a `service_role` key in this repo.
- Vercel: root directory `web`, framework "Other", production branch = the branch you deploy from.

## Apps Script version (`apps-script/`)

Original Google Sheet version. Add `Code.gs`, `Index.html`, `appsscript.json` to a Sheet's Apps Script project, run `setup()`, then deploy as a web app.
