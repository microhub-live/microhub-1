# Pogo Pin Stock Dashboard

Inventory control for pogo pins, built on Google Apps Script with a Google Sheet as the database.

## Files

| File | Purpose |
|---|---|
| `Code.gs` | Backend: reads/writes the `Pins`, `Log`, `Users` sheets, role checks, stock locking |
| `Index.html` | Front end served by `doGet()` (stock table, activity log, admin tools) |
| `appsscript.json` | Apps Script manifest (runs as the accessing user, Google accounts only) |

## Roles (set in the `Users` sheet)

- `admin`: everything (add items, bulk import, receive, issue, remove)
- `storekeeper`: receive and issue
- `viewer`: read only

## Setup

1. Create a Google Sheet, then **Extensions > Apps Script**.
2. Add `Code.gs`, `Index.html` and `appsscript.json` (or use [clasp](https://github.com/google/clasp): `clasp login`, `clasp clone <scriptId>`, copy these files in, `clasp push`).
3. Run `setup()` once (menu **Stock App > Set up sheets**). You become the first admin.
4. Add teammates in the `Users` sheet (`email`, `name`, `role`) and share the Sheet with them (they need access because the app runs as the signed-in user).
5. **Deploy > New deployment > Web app**, and share the URL.

## Note on hosting

This is an Apps Script app: it relies on `SpreadsheetApp`, `Session`, `LockService` and `google.script.run`, so it runs on Google's servers and cannot be hosted on Vercel as-is. Moving it to Vercel would need a backend rewrite (e.g. Vercel functions plus Supabase or the Sheets API).
