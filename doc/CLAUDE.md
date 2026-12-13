# CLAUDE.md - working rules for SmartVAT365

## Project
Bangladesh VAT (Mushak) + accounts software. Laravel 12 (PHP 8.2) backend, React 19 + Vite 7 + Tailwind 4 frontend, MySQL/MariaDB.
Targets: shared cPanel hosting and a local Windows 10 PC (XAMPP: `C:\xampp\php\php.exe`, MariaDB 10.4, user root, no password, DB `smartvat365`).

## Hard rules
- **English only** in the UI and in every print (Mushak forms too). No Bangla text in the software.
- Keep PHP at 8.2 compatibility (shared hosting). Do not add packages that need newer PHP.
- The JSON API lives in `routes/web.php` under `/api` and uses the normal session cookie + CSRF. Do not move it to Sanctum/`api.php`.
- Every company-owned model uses the `CompanyScoped` trait; never query another company's rows.
- Money: `decimal(16,2)`; quantities `decimal(16,3)`; round with `round(x, 2)` before saving.
- A month whose Mushak-9.1 return is submitted is **locked**: call `ensureOpen($date)` before any create/update/approve/cancel in that month.
- Never commit `.env`, `DEMO_LOGIN.txt`, `vendor/`, `node_modules/`, `public/build/`.
- The product name is SmartVAT365. Do not copy any other vendor's name, logo or design, and do not put real client data in docs or seeders.

## Code map
- `app/Models` - Eloquent models. `Voucher::TYPES` defines every voucher type (prefix, stock sign, party kind).
- `app/Services/VoucherService.php` - line maths (`calcLine`, `calcImportLine`), numbering, saving and **posting** (rebuilds `ledger_entries`).
- `app/Services/AccountVoucherService.php` - payment / receipt / journal / contra (Dr/Cr lines in `account_lines`).
- `app/Services/Mushak91.php` - VAT return notes 1-68, classification, formulas, sub-forms, warnings.
- `app/Services/VdsService.php` - VDS register (deductions, deposits, certificates).
- `app/Services/CompanySetup.php` - default groups, system ledgers (`system_key`), units, fiscal year.
- `app/Http/Controllers/Api/*` - API. `VoucherController` routes by slug and delegates account slugs to `AccountVoucherController`.
- `resources/js/pages/*` - React pages; `voucherTypes.js` maps slugs/types; `lib/format.js` has money and VAT maths mirrored from PHP.

## Gotchas learned
- Two Laravel routes with the same URI string overwrite each other even with different `where()` - use one slug regex.
- Arrow functions (`fn`) capture by value; use `function () use (&$n)` when later changes must be seen (Mushak-9.1 formulas).
- PowerShell `Set-Content -Encoding utf8` writes a BOM that breaks PHP files - edit with an editor/bash/python.
- `php artisan tinker file.php` hangs on Windows; use a small bootstrap script instead.
- A child controller method must keep the parent's signature (e.g. do not redeclare `index()`/`show()` with other params).
- Validated arrays omit keys that were not sent - use `$d[$k] ?? null`.

## VAT maths
- Local: SD on value; VAT on value + SD. Rebate = VAT when rebatable (purchase side).
- Import: CD, RD on assessable value (AV); SD on AV+CD+RD; VAT and AT on AV+CD+RD+SD; AIT on AV.

## Commands
```
php artisan migrate        # schema
php artisan migrate --seed # + demo company
npm run build              # frontend to public/build
php artisan serve          # http://127.0.0.1:8000
php artisan smartvat:backup # .sql.gz to storage/app/backups (cron)
php artisan test           # feature tests on MySQL database smartvat365_test (create it once; never the working DB)
```
