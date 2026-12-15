# Development History

SmartVAT365 was built in December 2026 in a series of phases. Each phase was tested on a local demo company (no real client data).

## Phase 0 - Study (2026-12-13)
- An existing Bangladesh VAT system that the owner uses was studied **read-only**: every module and form was opened and documented (no data was entered there). The notes became the feature list: masters, sales chain, purchase, import, accounts, VDS, treasury, Mushak forms and the full Mushak-9.1 structure (notes 1-68).
- Stack decided by the owner: Laravel backend, React frontend, MySQL; must run on shared cPanel and on a Windows 10 PC.

## Phase 1 - Foundation (2026-12-13)
- Laravel 12 project pinned to PHP 8.2; React 19 + Vite 7 + Tailwind 4.
- JSON API inside `routes/web.php` (session + CSRF) so cPanel needs no extra domain config.
- Multi-company data model with `CompanyScoped`, roles, financial years, `CompanySetup` defaults.
- Masters, Sales Invoice Mushak-6.3, Local Purchase with rebate, draft/approve/cancel, posting to `ledger_entries`, stock by location.
- INSTALL.md for cPanel and Windows (XAMPP), `smartvat:install` command, demo seeder.

## Phase 2 - Notes and books (2026-12-13)
- Credit Note 6.7 and Debit Note 6.8 against invoices; Mushak-6.1 purchase book, 6.2 sales book; VAT summary; stock summary; ledger statement; trial balance; dashboard.

## Phase 3 - Mushak-9.1 and English UI (2026-12-13)
- Full VAT return: classification by supply type / party type / item VAT type / rate, sub-forms, manual notes, treasury challans, declaration, submit with snapshot, month lock, amended returns, carry-forward of notes 52-55, A4 print.
- Owner instruction: the software must be English only. All Bangla text, Bangla fields and the Bangla font were removed; Mushak prints are in English.
- Bug fixed: a PHP arrow function captured the notes array by value, giving a wrong note 34.

## Phase 4 - Import and accounts (2026-12-13)
- Import Purchase with Bill of Entry and duties (CD, RD, SD, VAT, AT, AIT); posting to AT Paid / AIT Paid / Customs Duty Payable.
- Payment, Receipt, Journal, Contra with bill-wise reference and VDS/TDS lines; rules per voucher type (cash/bank side, contra only cash/bank, journal no cash/bank).
- Imports feed 9.1 notes 11-22 and 30, Mushak-6.1 and stock average cost.
- Bug fixed: identical route URIs overwrote each other; merged into one slug regex.

## Phase 5 - VDS and TR-6 (2026-12-14)
- VDS Register, Mushak-6.6 certificates (issued/received), T.R. Form 6 treasury challans posting their own payment vouchers.
- 9.1 notes 58-64 filled from TR-6 and frozen on submit; amended returns do not double count; VDS warnings; sub-forms show certificates and deposits.
- Bugs fixed: missing optional fields caused a 500 on challan save; a newly prepared amended return had no figures until reload.

## Phase 6 - Party Outstanding (2026-12-14)
- Receivable/payable as on a date with bill-wise dues, ageing buckets, opening/on-account column, advances, credit-limit flag, print.

## Phase 7 - Import Debit Note (2026-12-14)
- Debit Note against Import Purchase (`against` = PURCHASE or IMPORT; `supply_type = import` marks it). Duty rates forced from the original Bill of Entry lines.
- Posting: Dr supplier (AV), Dr Import Duty on Returned Goods (CD+RD+SD+VAT), Cr purchase (landed cost), Cr VAT Input (rebate). Tested: 100 of 1,000 kg returned → AV 15,000, CD 750, VAT 2,362.50; note 26 = 2,362.50; trial balance unchanged apart from the known opening difference.

## Phase 8 - Duty rates and Custom House (2026-12-14)
- `items.cd_rate/rd_rate/at_rate/ait_rate`; `custom_houses` table and master screen (Purchase → Custom Houses).
- Import form fills duty rates from the item and lists custom houses. Tested: RM-001 set to CD 5 / AT 5 / AIT 5 fills the line; duplicate custom house name rejected; negative rate rejected.

## Phase 9 - Mushak-6.10 (2026-12-14)
- `GET /api/reports/mushak-6-10` and page `/reports/mushak-6.10` (menu Mushak). The test is on the invoice total incl. SD and VAT; purchases use the seller's invoice number. Tested with limit 10,000 on demo data (one purchase, one sale) and the default 2 lakh (nil).

## Phase 10 - Excel export (2026-12-14)
- `resources/js/lib/exportCsv.js` (client side, no server package needed on shared hosting) + `ExportBtn` in `components/ui.jsx`. Handles colSpan/rowSpan headers, skips action-button columns and selection boxes. Tested on trial balance, supplier outstanding and the sales list.

## Phase 11 - Stock Transfer, Mushak-6.5 (2026-12-14)
- Tables `stock_transfers`, `stock_transfer_lines`; `StockTransferController`; pages in `StockTransfer.jsx` (menu Stock → Stock Transfer). Number `TC#000001/26-27`.
- Tested: 400 kg RM-001 from Main Store to Factory Store → Main 2,000, Factory 400, company total unchanged at 2,400; same-location and over-stock transfers rejected; approved transfer cannot be edited.

## Phase 12 - Mushak-4.3 (2026-12-14)
- Tables `io_declarations` (value additions as JSON) and `io_declaration_inputs`; `IoDeclarationController`; pages in `IoDeclaration.jsx` (menu Mushak). Number `IO#000001/26-27`. `GET /api/io-declarations/current?date=` gives the price in force per item.
- Tested: FG-001, 100 pcs from 300 kg RM-001 + 2% wastage @160 = 48,960, value additions 23,000, cost/unit 719.60, price 850 submitted; price 500 rejected; raw-material output, self-input and duplicate inputs rejected; sales form warning at rate 800.

## Phase 13 - Sales Order and Delivery Challan (2026-12-14)
- Tables `sales_orders`, `sales_order_lines`; `vouchers.sales_order_id`. `SalesOrderController`; pages in `SalesOrder.jsx` (menu Sales → Sales Order). Number `SO#000001/26-27`.
- Tested: SO 20 chairs + 5 tables = 33,465; draft order, other customer, item not on order and over-pending (9 when 8 left) rejected; cancelling an order with live invoices rejected; cancelling the invoice frees the quantity; close / reopen.

## Phase 14 - Mushak-6.2.1 (2026-12-14)
- `GET /api/reports/mushak/6.2.1`; `Book621` in `Reports.jsx`. Tested RM-001 for December: opening 1,000 = 1,55,000; + PL 500 = 2,35,000; + IP 1,000 (AV 1,50,000 + CD 7,500) = 3,92,500; − DN 100 @157 = 3,76,800 (matches Stock Summary average 157).

## Phase 15 - Mushak-6.4 (2026-12-14)
- Tables `contract_challans`, `contract_challan_lines`; `ContractChallanController`; pages in `ContractChallan.jsx` (menu Stock). Number `CM#000001/26-27`. Tested: 200 kg RM-001 @157 = 31,400 sent to a supplier; bad type / bank ledger as party / no lines rejected; approved challan cannot be edited.

## Phase 16 - Mushak-4.4 (2026-12-14)
- Tables `disposals`, `disposal_lines`; `DisposalController`; pages in `Disposal.jsx` (menu Stock). Number `UR#000001/26-27`. Stock out via `Disposal::outLines()` in `Item::stockBalance`, stock summary and item books.
- Tested: 50 kg RM-001 against PL#000001 (value 8,000, VAT 1,200, scrap 500); item not on purchase / more than bought / dispose before apply / approval before application rejected; after disposal Main Store 2,000 → 1,950, company 2,400 → 2,350, 6.1 closing value 3,68,950 (−50 × 157).
- Not done: accounting entry for the write-off and the input-VAT reversal in Mushak-9.1 (to be confirmed with the VAT consultant); Mushak-4.5 / 4.6.

## Phase 17 - Automated tests (2026-12-14)
- `phpunit.xml` points to MySQL `smartvat365_test` (same SQL as production). `tests/Feature/VatTestCase.php` builds a fresh company with `CompanySetup::create`, an admin, a customer, a supplier, a raw material and a finished good. `php artisan test` → 10 passed, 69 assertions.

## Phase 18 - Mushak-4.5 and 4.6 (2026-12-14)
- `disposals.form` = 4.4 / 4.5 / 4.6; `Disposal::FORMS` holds prefix, allowed sources and whether it moves stock. Only 4.4 and 4.5 reduce stock. One React page set (`Disposal.jsx`) serves all three under `/disposals`, `/fg-damages`, `/wastage-settlements`. Tests: 11 passed.

## Phase 19 - Mushak-9.3 and 9.4 (2026-12-14)
- `ReturnApplicationController` + `return_applications`. Registers only: the return itself is still filed on Mushak-9.1 (after an approved 9.4, as an amended return). Menu Mushak → Late Submission (9.3) / Return Correction (9.4). Tests: 13 passed.

## Phase 20 - Final accounts (2026-12-14)
- `ReportController::profitLoss` / `balanceSheet`. Ledgers are classed by their top-level group: Sales Accounts, Purchase Accounts, Direct Expenses (and an optional Direct Incomes) make the trading part; other income / expense groups are indirect. Stock value comes from the stock summary at the day before the period and at its end. Tests: 14 passed (P&L figures and balance sheet totals).

## Phase 21 - Production (2026-12-14)
- `productions` / `production_lines`, `ProductionController`, `Production::movements()` (union of goods made and inputs consumed) used by `Item::stockBalance`, the stock summary and the item books. No ledger posting (stock moves at cost). Tests: 16 passed.

## Phase 22 - Audit log (2026-12-14)
- `App\Http\Middleware\AuditTrail` on the whole `/api` group; it never breaks a request (failures only go to the Laravel log). `AdminController::auditLog` pages 100 rows. Tests: 17 passed.

## Phase 23 - Backup (2026-12-14)
- `App\Services\Backup` (SHOW CREATE TABLE + batched INSERTs, gzip; session / cache / job rows left out), `AdminController::backup`, command `smartvat:backup`. INSTALL.md backup section rewritten. Tests: 18 passed.

## Phase 24 - Price levels (2026-12-15)
- `price_levels`, `sales_prices`, `ledgers.price_level_id`, `vouchers.price_level_id`; `SalesPriceController` (list, in-force, CRUD for managers); VoucherForm applies slabs. Tests: 19 passed.

## Phase 25 - Batch and expiry (2026-12-15)
- `batches`, `items.maintain_batch`, `voucher_lines.batch_id`; `VoucherController::resolveBatches`; `ReportController::batches`. Batches are tracked on vouchers only (production, transfers and disposals are not batch-wise yet). Tests: 20 passed.

## Phase 26 - Cost centres (2026-12-15)
- `cost_centres`; `cost_centre_id` on `vouchers`, `account_lines`, `ledger_entries`; `VoucherService::post` writes it; `ReportController::costCentres`. Tests: 21 passed.

## Phase 27 - Fixed assets and depreciation (2026-12-15)
- `fixed_assets`, `depreciation_runs`, `depreciation_lines`; `FixedAssetController`; `FixedAsset::chargeFor` / `depreciationTo`. A run's journal cannot be cancelled from the voucher screen. Asset cost, date, method and rate are locked while depreciation is posted. Tests: 22 passed.

## Phase 28 - Mushak 7.1, 10.1 and Chak forms (2026-12-15)
- `ReportController::chak` (`/reports/chak/{ka|kha|1|2}`) and `sdInputs`; `resources/js/pages/MushakForms.jsx`. No new tables. Form titles for 7.1 and 10.1 were taken from public NBR form lists; the Chak column layout is our own. Tests: 23 passed.

## Phase 29 - VDS refund (2026-12-15)
- `vds_refunds`; `VdsRefundController`; `Mushak91::compute` adds refunds to notes 27 / 32 (`auto` key). Tests: 25 passed.

## Phase 30 - POS sales (2026-12-15)
- `PosController` (extends `VoucherController` to reuse its sales validation); `vouchers.is_pos / payment_mode / tendered / sdc_invoice_no`; `resources/js/pages/Pos.jsx`; 80 mm print style `.pos-receipt`. Tests: 26 passed.

## Phase 31 - Menu by module, official register and invoice layouts, account books (2026-12-15)
Rearranged the sidebar into collapsible modules with Master / Transaction / Report / Mushak sections; reworked the Mushak-6.1, 6.2, 6.3 and 6.10 prints to the official NBR layouts; added Sales / Purchase Register, Day Book and Cash / Bank Book (AccountBooksTest).

## Phase 32 - Official print layouts for the remaining Mushak forms (2026-12-15)
Compared the remaining Mushak prints with the reference system (view / PDF preview only) and reworked 9.1, 4.4-4.6, 6.4, 6.5, 6.6 and TR-6 to the official layouts; shared GovHead / InfoRows / OfficerSign parts.

## Phase 33 - Reports and Mushak-9.1 matched to the reference (2026-12-15)
Compared trial balance, P&L, balance sheet, stock movement and the Mushak-9.1 PDF on the reference system (preview only) and aligned our reports; added receipt & payment, cash flow, group summary and stock movement.

## Phase 34 - MIS reports and Mushak-4.3 (2026-12-15)
Viewed the reference MIS statements and Mushak-4.3 (preview only); added MisController with 21 MIS statements, one generic MIS page and menus; rebuilt the Mushak-4.3 print.

## Phase 34.1 - MIS reports matched to the reference (2026-12-15)
Previewed every reference MIS report as PDF (no data entered) and rebuilt the MIS statements and menus to the same columns.

## Phase 34.2 - VDS Payable statement (2026-12-15)
Previewed the reference VDS Payable PDF and added the matching MIS statement.

## Phase 35 - Mushak-6.3 QR verification (2026-12-15)
Added the QR code (drawn in the browser with the qrcode package), the public verification API and page, and fixed portrait printing.

## Phase 36 - Party profiles, per-product delivery challans, contract manufacturing (2026-12-14)
Added GET /api/parties/{id}/profile (PartyController) and the PartyProfile page; one delivery challan per invoice line; Goods Received Note print; contract_challans gets party_challan_no / party_challan_date and two received directions (receive, receive_back); GET /api/contract-challans/statement and the ContractStatement page. Tests: PartyProfileTest.

## Phase 37 - Contract manufacturing flow (2026-12-14)
contract_challans.location_id and direction widened to 20; productions.contract_party_id / contract_no; ContractChallan::stockMovements() feeds Item::stockBalance, stockSummary, bookFor and the reconciliation MIS; ContractChallanController::materialBalance(), GET /api/contract-challans/balance, stock checks on approve / cancel, statement with materials and produced goods. Test: ContractManufacturingTest.

## Phase 37.1 - Default store for contract challans (2026-12-14)
ContractChallan.jsx: defaultStore() picks the 'Customer Goods Store' location for new challans. The location was created on the live company.

## Phase 37.2 - Production store for contract work (2026-12-14)
Production.jsx: storeFor() sets location_id when contract_party_id changes.

## Phase 38 - Demo data and 9.1 prepare fix (2026-12-14)
app/Console/Commands/DemoData.php calls the API controllers as the company admin inside a DB transaction. VatReturnController: new returns start with trader_option / refund_requested false and compute() gets a bool. Test: VatReturnPrepareTest.

## Phase 39 - Government form layouts with the seal (2026-12-14)
Shared heading NbrHead (seal, form box) with RLabels and OfficerQr in components/PrintParts.jsx; the seal is public/images/gov-seal.svg (public domain, Wikimedia Commons). 6.10 and 9.1 have the new heading only, their body is unchanged. The layout wrapper drops the menu padding in print.

## Phase 40 - Registers and 9.4 in the government layout (2026-12-14)
Only the print layout changed, the figures come from the same report data. Mushak-9.3 keeps its own body: no government layout was available to compare. The VAT office decision on a 9.4 is shown on screen only, not on the print.

## Phase 41 - Remaining government forms (2026-12-14)
Matched the remaining official forms with the government layout: 9.1 parts 1-12, 4.3 with its two sub-forms, TR-6 (landscape, List of Company & VAT page), 10.1 (four parts, blank) and the four Chak statements with new data from transfers, invoices and the stock books. No layout source was available for 7.1, 9.3 and 6.10 bodies, so only their headings follow the government style.

## Phase 42 - Forms 6.10, 7.1 and 9.3 from the gazette (2026-12-14)
Layout source: nbr.gov.bd (Mushak_6.10_.pdf, VATR2016.pdf pages 102, 103 and 119, and the Authentic English Text of the Rules, 2025). The earlier 7.1 listed local purchases with SD, which rule 45 does not cover: /api/reports/sd-inputs was replaced by /api/reports/mushak-7-1. Rule 55 no longer names form 10.1 since 11 June 2020 (SRO 142/2020); the blank form is kept.

## Phase 43 - Mushak-9.1 sub-forms (2026-12-15)
Source: nbr.gov.bd Mushak_9.1_1.pdf pages 4-5. Mushak91::subforms() groups goods by item and VAT rate; GET /api/vat-returns/{id}/subforms; page VatSubforms.jsx. The published file numbers the deposit notes 52-61; the current return uses 58-64, so Chha prints for 58-64. The trader category of Kha is left blank because items hold no such field.

## Test approach
- Each feature was checked through the real API in the browser (session + CSRF) on the demo company: expected maths against hand calculation, every validation rule returning 422, and print screenshots.
- Demo data now contains test vouchers of December 2026 (sales, purchase, import, payments, receipt, contra, TR-6, 6.6) and an amended draft return for December.

## Known gaps / next steps
- Price levels, POS.
- 9.3/9.4, service-sector forms.
- PDF export (use the browser's Print → Save as PDF); VDS refund/correction; treasury reconciliation report.
- Enforce the 30% limit for notes 56/57; test carry-forward across months.
