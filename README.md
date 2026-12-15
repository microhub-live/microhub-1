# Pogo Pin Stock Dashboard

Inventory control for pogo pins: stock table, receive / issue / remove, activity log, bulk import, and role-based access.

There are two versions in this repo:

| Folder | Stack | Use |
|---|---|---|
| `web/` | Static page + Supabase (Postgres, Auth) hosted on Vercel | The hosted app |
| `apps-script/` | Google Apps Script + Google Sheet | The original version, kept as a backup |

## Web app (`web/`)

- `web/index.html` is a single static page using `supabase-js`. No build step.
- Data lives in Supabase: `pins`, `log`, `app_users`. Row-level security means only signed-in users on the access list can read anything.
- All stock changes go through database functions (`receive_stock`, `issue_stock`, `remove_stock`, `add_pin`, `bulk_import`, `set_user`, `delete_user`) that check the caller's role, lock the row, and write the log entry in the same transaction, so stock can never go negative and the log always matches.
- Roles: `admin` (everything), `storekeeper` (receive and issue), `viewer` (read only).
- The publishable key in `index.html` is meant to be public. Never put a `service_role` key in this repo.

### Tabs

Dashboard (counts and pie charts) · Stock · To Order (with CSV) · Issue to Project · Issue Log (filters, summary, CSV) · Add / Receive Stock (new item, receive, remove, bulk paste) · Users (admin).

Status rules: **Out** if qty <= 0, **Low** if qty <= min, otherwise **Available**. Order qty = max - qty for Low and Out items.

Groups, types and brands follow the Microhub list (40/50/75/100/125 mil, High Amp 25A/40A, Guide Pin, Other; Probe / Receptacle / Other; Microhub, Ingun, Fenimental, MSB, Other). Groups and types are enforced by the database too.

**Logo:** drop your Microhub logo (transparent PNG) into `web/logo.png`. It appears at the left of the header and turns light automatically in dark mode. Without the file the header just shows the title.

### First use

1. Open the site and choose **Create account** with your email. Confirm the email if asked, then sign in.
2. The first person to sign in becomes the admin. Do this before sharing the link.
3. Users tab > add teammates' emails and roles. They create their own accounts, then get access.
4. Add / Receive Stock tab > Bulk add opening stock: paste Excel lines as `Group, Brand, Part No, Qty, Min, Max, Type`.

### Deploy

Any static host works. On Vercel, set the root directory to `web` and framework to "Other".

## Apps Script version (`apps-script/`)

1. Create a Google Sheet, then Extensions > Apps Script.
2. Add `Code.gs`, `Index.html` and `appsscript.json`.
3. Run `setup()` once (you become the first admin), then Deploy > New deployment > Web app.
4. Add teammates in the `Users` sheet and share the Sheet with them.
