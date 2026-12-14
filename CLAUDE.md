# SmartVAT365 — notes for Claude Code

Bangladesh VAT (Mushak) and accounts software. Laravel 12 + React 19 (Vite, Tailwind 4) + MySQL.

Coding rules, the full code map and lessons learned are in [doc/CLAUDE.md](doc/CLAUDE.md): read it before changing code.
Runs on a local Windows PC (XAMPP) and on shared cPanel hosting. The owner writes in Bangla: reply in Bangla.

## Working style (owner's standing instructions)
- Finish each step completely: build, test, update `doc/`, commit, push to `origin main`
  (github.com/snsbd247/smartvat365). Then continue with the next step without asking permission,
  and do not end a turn with "what next?".
- The software UI and every print are **English only**. No Bangla text in the app.
- Git author: `snsbd247 <snsbd247@users.noreply.github.com>`.

## Local environment
- PHP: `C:\xampp\php\php.exe` (8.2). MySQL: `C:\xampp\mysql\bin\mysql.exe -uroot`, database `smartvat365`,
  tests use `smartvat365_test`. Composer is not on PATH (`_tools` folder one level up holds a phar).
- Run: VS Code task "Start app" (or `start-local.bat`) → http://localhost:8000. Demo login: `DEMO_LOGIN.txt`.
- After React changes: `npm run build` (the app serves `public/build`). Tests: `php artisan test`.
- Edit PHP files with an editor or bash/python, not PowerShell `Set-Content` (it adds a BOM that breaks PHP).

## Code map
- API: `routes/web.php` under `/api` (session + CSRF, no Sanctum); controllers in `app/Http/Controllers/Api`.
- Mushak-9.1 return: `app/Services/Mushak91.php`. VDS: `app/Services/VdsService.php`.
- MIS statements: `MisController` + `resources/js/pages/Mis.jsx` (column definitions per report).
- Reports: `ReportController` + `resources/js/pages/Reports.jsx`. Menu: `resources/js/components/Layout.jsx`.
- Prints use `.print-sheet` (A4 landscape) or `.print-sheet.portrait` (A4 portrait, set before printing by
  `resources/js/lib/printOrientation.js`). Portrait: 9.1, 9.3, 9.4, 6.3–6.6, 6.10, 4.3–4.6, 7.1, 10.1, delivery challan,
  P&L, balance sheet, production. Landscape: 6.1, 6.2, 6.2.1, 6.7, 6.8, TR-6, Chak-Ka/Kha/1/2.
- Official forms use `NbrHead` (government seal) from `components/PrintParts.jsx` with `.print-sheet.nbr` (Arial).
- Mushak-6.3 QR: `Voucher::verifyCodeFor()` (HMAC of the id with APP_KEY) → public `/verify/invoice/{id}/{code}`.

## Docs after each step
`python tools/docstep.py VERSION "changelog" "Phase N - Title" "history" [notes.json]`
updates `doc/CHANGELOG.md`, `doc/development_history.md` and regenerates `doc/database_schema.md`.

## Live server (https://vat.smartpos365.click)
- Deploy: commit, then `bash tools/deploy.sh` (VS Code task "Deploy"). SSH by key `~/.ssh/smartvat_deploy`
  as `smartpo@169.40.116.146`. **Never log in with a password.**
- App folder `~/smartvat365`, database `smartpo_vat` (password only in the server `.env`).
- The same cPanel account runs another project (smartpos365.click, `public_html → smartpos365/backend/public`,
  database `smartpo_app`). **Never change its files or database.** The subdomain docroot is a folder inside it
  holding only a symlink `public → ~/smartvat365/public`; our `public/.htaccess` on the server answers only
  for vat.smartpos365.click. Do not symlink the whole app folder there (it exposed files once).
- After a deploy check that both sites return 200.

## Never
- Commit `.env`, `DEMO_LOGIN*.txt`, `vendor/`, `node_modules/`, `public/build/`, `storage/app/backups`.
- Repeat passwords in chat or docs.
- Enter, save or submit anything on the reference VAT system (http://27.131.14.21): it is someone's live
  software, view and preview only. Do not copy its company, customer or item data or its branding.
