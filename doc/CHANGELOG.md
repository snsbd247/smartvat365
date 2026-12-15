# Changelog

All dates are 2026. Versions are internal milestones (no public release yet).

## [0.43.0] - 2026-12-15
### Added
Mushak-9.1 sub-forms print (button Print Sub-forms on the return): Ka, Kha, Ga, Gha, Uma, Cha and Chha in the tables published by NBR, one for every note that has entries, plus a document list for the debit and credit note figures. Each sub-form is checked against the return and a warning names the notes that differ.

## [0.42.0] - 2026-12-14
### Added
Mushak-6.10, 7.1 and 9.3 in the layout published by NBR (VAT and SD Rules, 2016). Mushak-7.1 now lists the imports with SD and the exports the adjustment is claimed for (rule 45), with a warning after six months. Mushak-9.3 has its four parts with boxed BIN and dates. Mushak-6.10 shows the National ID when a party has no BIN. Export sales label the reference as Bill of Export No.

## [0.41.0] - 2026-12-14
### Added
Mushak-9.1 body, 4.3, 10.1, TR-6 and Chak-Ka / Kha / 1 / 2 in the government layout. Chak-Ka lists Mushak-6.5 transfers, Chak-Kha supplies with VAT and SD, Chak-1 input stock and Chak-2 goods stock (they replace the earlier branch summaries). Mushak-7.1 has the government heading. Registers: goods produced and sold on the same date now leave stock at their production cost. Print: right border of full-width tables no longer cut.

## [0.40.0] - 2026-12-14
### Added
Mushak-6.1, 6.2 and 6.2.1 registers and Mushak-9.4 print in the government form layout: 6.1 with total stock and consumption under Purchased Stock, 6.2 with the Goods/Service Sales band, 6.2.1 with all 26 numbered columns (seller, purchaser, challan and invoice details, taxable value, comments, sub total), 9.4 in four parts with the declaration and signature box. Mushak-4.3 and 9.3 have the government seal heading. Fix: the right border of printed tables was cut off; contract challan rows in the registers now open the challan.

## [0.39.0] - 2026-12-14
### Added
Mushak forms 4.4, 4.5, 4.6, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.10 and 9.1 print with the Government Seal of Bangladesh at the top left. The layout of 4.4-4.6 and 6.3-6.8 follows the government form: Arial, numbered columns, label and officer blocks, office part on page 2 of 4.4-4.6. Mushak-6.7 and 6.8 now print on A4 landscape with 11 columns. QR code on 6.4-6.8 carries the document details. Fix: landscape prints left an empty strip where the menu stands, which made every landscape form narrower.

## [0.38.0] - 2026-12-14
### Added
Demo data in every module: php artisan smartvat:demo-data [--company=ID] [--dry-run] [--force] adds, through the same API actions as the screens, purchases (local with batch, import with LC and duties), Mushak-4.3 declarations, productions, sales invoices (local, against a sales order with a dealer price level and cost centre, export, service), credit and debit notes, receipts and payments with VDS, journal, contra, VDS certificates (issued and received), treasury challans, a VDS refund, stock transfer, disposals 4.4 / 4.5 / 4.6, contract manufacturing for an owner (raw materials in, production, Mushak-6.3 delivery, unused inputs returned on Mushak-6.4), POS sales, fixed assets with depreciation, Mushak-9.1 returns (three submitted, one draft), a 9.4 correction and a 9.3 late-submission application. All in one transaction: nothing is saved if any step fails. Fix: preparing a new Mushak-9.1 return failed with an error (refund flag empty on a new return).

## [0.37.2] - 2026-12-14
### Added
Production: choosing the owner of the inputs (contract manufacturing) switches the production location to the Customer Goods Store; clearing it goes back to the first store.

## [0.37.1] - 2026-12-14
### Added
A new contract manufacturing challan (Mushak-6.4) starts on the store named 'Customer Goods Store' (any store whose name contains 'customer goods'); without one it starts on the first store as before. Editing a challan keeps its own store.

## [0.37.0] - 2026-12-14
### Added
Contract manufacturing for an owner, as the factory works: the owner's raw materials come in on a challan 'Inputs received from owner' (their Mushak-6.4 no) into a chosen store, production (MFG voucher) names the owner and contract so their raw materials are used, finished goods go out on the normal Mushak-6.3 sales invoice, and the raw materials left over go back on a new Mushak-6.4 type 'Unused inputs returned to owner' whose 'Fill unused inputs' button enters what is left (received - used - returned before); approval refuses more than that. A contract challan with a store now moves stock on approval (stock summary, Mushak-6.1/6.2 running stock, stock reconciliation MIS with Contract Goods In / Out columns); older challans without a store keep no stock effect. The Contract Manufacturing Statement shows per owner and contract the raw materials received, used, returned and left with us, and the goods produced. Fix: the challan type column was 10 characters, too short for the longer types; widened to 20.

## [0.36.0] - 2026-12-14
### Added
Customer and supplier profiles: click a name under Customers or Suppliers to open the profile with details, balance (receivable / payable), totals, a date filter and tabs. Customer: sales invoices (Mushak-6.3) with expandable products, delivery challans, credit notes, sales orders, receipts and contract challans. Supplier: purchase invoices (local and import), purchase challans (supplier challan / bill of entry no and date), goods received notes, debit notes, payments and contract challans. Delivery challans are now one per product: an invoice with N products prints N delivery challans (No INVOICE-DC1, -DC2 ...), each on its own page, and the profile can print a single one. New Goods Received Note print for local and import purchases. Contract manufacturing (Mushak-6.4) now also records challans received from the other side (inputs received from the owner, produced goods received back from the contract manufacturer) with their challan no and date (register number CR#), and a Contract Manufacturing Statement shows, per party and contract, the inputs and produced goods that moved each way.

## [0.35.0] - 2026-12-15
### Added
Mushak-6.3 QR code verification: every issued tax invoice (and POS receipt) prints a QR code; scanning it opens a public page, without login, showing whether the invoice is genuine and valid or cancelled, with seller, purchaser, items, SD, VAT and totals. The link carries a secret code made from the app key, so invoices cannot be opened by guessing numbers; drafts are not shown. Portrait forms (Mushak-6.3 and others) now print on A4 portrait: the page size is set from the sheet just before printing.

## [0.34.2] - 2026-12-15
### Added
Statement of VDS Payable (Statement of VAT Deduct At Source Payable) as the reference MIS print: date, voucher, supplier, credit ledger, cheque no and date, challan / bill no and date, VDS certificate no and date, bill amount, VAT amount, credit amount and VDS amount.

## [0.34.1] - 2026-12-15
### Added
MIS reports matched to the reference prints: statements of local sales, export / deemed export sales (L/C and bill of export), sales payable with summary, local purchase (supplier information), import / L/C-wise purchase (B/E, assessable value, CD, RD, SD, AIT, AT, VAT, rebate), rebate adjustment (AT and rebate dates), service purchase local / import / L/C-wise; comparative sales, service and production statements now compare two periods with the difference; revenue statement is the day-by-day VAT current account (opening, rebate, payable, AT, adjustments, treasury deposit, closing); stock transfer report; location-wise stock summary (opening, inward and outward with SD and VAT, closing by location and group); comparative co-efficient and co-efficient history (Mushak-4.3 per unit). MIS menus follow the reference dashboard.

## [0.34.0] - 2026-12-15
### Added
MIS reports like the reference MIS dashboard: statements of local sales, direct / deemed export, sales payable, local / import / L/C-wise purchase, rebate adjustment, local / import service; comparative sales, purchase, service and production statements; revenue statement; item / group-wise stock reconciliation, item-wise deviation from the input-output coefficient, location-wise stock transfer and stock summary, negative stock, co-efficient history and consumption history. MIS menu under each module and a separate MIS Report module. Mushak-4.3 print in the official layout (Parts 1-4, sub-forms 3(a) and 3(c)).

## [0.33.0] - 2026-12-15
### Added
Reports matched to the reference layouts: trial balance with opening / transaction / closing (group-wise or ledger-wise), new group summary, receipt & payment, cash flow (direct method) and stock movement reports, horizontal P&L and balance sheet, group-wise stock summary print. Mushak-9.1 note wording and parts exactly as the official return.

## [0.32.0] - 2026-12-15
### Added
Prints matched to the official NBR forms as shown by the reference system: Mushak-9.1 (tick boxes, grouped rows, sub-form marks, account codes, Part 11 refund, Part 12 declaration), 4.4 / 4.5 / 4.6 applications with instructions and divisional office part, 6.4 invoice of contractual production, 6.5 transfer challan, 6.6 VDS certificate, T.R. Form No. 6 challan form. Same MUSHAK box style on every form.

## [0.31.0] - 2026-12-15
### Added
Menus by module (Sales / Purchase / Stock / Accounts / Mushak / Tools) with Master / Transaction / Report / Mushak sections. Mushak-6.1 and 6.2 in the official 21-column register layout for all items with item sub totals. Mushak-6.3 with 13 columns incl. discount. Mushak-6.10 in the Part A / Part B layout. New reports: Sales Register, Purchase Register, Day Book, Cash Book, Bank Book.

## [0.30.0] - 2026-12-15
### Added
- **POS sales**: point-of-sale screen: scan or type the item code, quantity buttons, batch pick for batch items, cash / card-bank / credit payment, cash received and change, walk-in customer (new system ledger Walk-in Customer) or a named customer, buyer name and mobile, SDC / EFD invoice number. Completing a sale saves an approved Mushak-6.3 invoice (stock, batch and price checks of the sales invoice) and its receipt, then prints an 80 mm receipt. **POS Sales List** with cashier, payment totals and void (cancels the receipt and the invoice). Direct EFD / SDC device integration is not included: the cashier types the device's invoice number.

## [0.29.0] - 2026-12-15
### Added
- **VDS refunds**: record excess VAT deducted at source that is given back. Issued (we deducted too much from a supplier, already deposited by TR-6): journal Dr VDS Payable, Cr Supplier, and the amount is added to Mushak-9.1 note 32. Received (a customer returns excess it deducted from us): journal Dr Customer, Cr VDS Receivable, added to note 27. The return screen shows the auto part under the typed amount. A VDS deduction with an active refund, and the refund's journal, cannot be cancelled on their own.

## [0.28.0] - 2026-12-15
### Added
- **Mushak-7.1** (application for adjustment of supplementary duty, section 62 / rule 45(1)): pick a from date and an approved purchase or import that paid SD; prints the application with the inputs and SD claimed (portrait).
- **Mushak-10.1** (tax refund application of a diplomatic mission or international organisation, section 71 / rule 55(1)): blank form for direct print (portrait).
- **Chak forms**, all branches or one branch, for a period: Chak-Ka branch-wise supply statement, Chak-Kha branch-wise purchase statement, Chak-1 branch-wise VAT summary, Chak-2 goods transferred between branches. The official layout of the Chak forms was not available; these are statement layouts built from the software's own data and should be checked against the NBR format.

## [0.27.0] - 2026-12-15
### Added
- **Fixed assets and depreciation**: asset register (cost, salvage value, straight-line or reducing-balance rate, depreciation before this software, disposal date) with depreciation to date and written-down value as on any date. **Depreciation Runs**: calculate a period day by day, post it as one journal (Dr Depreciation, Cr Accumulated Depreciation), view or cancel the latest run. New system ledgers Depreciation and Accumulated Depreciation.

## [0.26.0] - 2026-12-15
### Added
- **Cost centres**: master (name, category); choose a cost centre per line on payment / receipt / journal / contra, or once on a sales / purchase / import voucher (booked on the sales / purchase ledger). Report **Cost Centre Summary**: income, expense and net per centre for a period, with the ledgers behind each.

## [0.25.0] - 2026-12-15
### Added
- **Batch and expiry**: stock items can be set to maintain batches; Batches master (batch no, manufacture / expiry date, status). On purchase / import / sales return a new batch no is created with its expiry; a sale or debit note must use an existing batch that is not suspended or expired and holds enough quantity. Batch and expiry print on Mushak-6.3 / 6.7 / 6.8 and the delivery challan. Report **Batch Stock & Expiry** (all, expiring within N days, expired with stock).

## [0.24.0] - 2026-12-15
### Added
- **Price levels and sales price list**: price levels (master), date-wise prices per level with quantity slabs and discount %, a customer's default price level. On a sales invoice choosing the level (or a customer that has one) fills rate and discount from the list; changing the quantity moves to the right slab; typing a rate by hand keeps it.

## [0.23.0] - 2026-12-14
### Added
- **Database backup**: Settings → Backup (admin) downloads the whole database as `.sql.gz`, written in plain PHP (no `mysqldump`, works on shared cPanel). Allowed only on an installation with one company. `php artisan smartvat:backup --keep=14` writes the same file to `storage/app/backups` for a daily cron / Task Scheduler job and removes older ones. A restore into an empty database gave the same row counts and ledger totals.

## [0.22.0] - 2026-12-14
### Added
- **Audit log**: every change made through the software (create, edit, approve, cancel, delete, submit, logins and failed logins, password and year changes) is recorded with user, time, screen, document number, result and IP, plus the data sent (passwords removed). Settings → Audit Log (admin) with filters by date, user, action and text.

## [0.21.0] - 2026-12-14
### Added
- **Production voucher** (PR#): raw materials consumed and a finished good made at one location. Picking a submitted Mushak-4.3 declaration fills the inputs (with wastage) and value addition for the quantity made; rates come from the average cost on the date. Approving checks input stock at the location and moves stock; the goods made carry material cost + value addition into the stock value (stock summary, Mushak-6.1 / 6.2 / 6.2.1). Cancel is blocked once the goods made have left the location.

## [0.20.0] - 2026-12-14
### Added
- **Profit & Loss Account** (trading + profit & loss) for any period: sales, opening stock, purchases, direct expenses, closing stock (weighted average cost), gross profit, indirect incomes / expenses, net profit.
- **Balance Sheet** as on a date: liability and asset ledgers by top-level group, profit & loss (earlier years and this fiscal year), closing stock, and the difference left in opening balances (opening stock included) so both sides always agree.

## [0.19.0] - 2026-12-14
### Added
- **Mushak-9.3 Late Submission** (LS#): application to submit a monthly return after the due date (15th of the next month). Only for a month whose return is not submitted; the proposed date must be after the due date.
- **Mushak-9.4 Return Correction** (RC#): application to correct a submitted Mushak-9.1, with rows nature / note / existing / corrected / reason. Picking a note fills the existing amount from the submitted return.
- Both: draft → submitted → approved / rejected (VAT office reference and date), cancel while not approved, portrait print. Table `return_applications`.

## [0.18.0] - 2026-12-14
### Added
- **Mushak-4.5 Finished Goods Damage** (FD#): from stock, against a sales invoice (goods returned damaged) or a stock transfer (damaged in transit). Apply → approval → disposed; stock is written off on the disposal date.
- **Mushak-4.6 Wastage Settlement** (WS#): wastage / by-products sold through a sales invoice. Register only: the invoice already moved the stock.
- Both share the `disposals` table with Mushak-4.4 (new columns `form`, `source`, `transfer_id`; serials per form).

## [0.17.0] - 2026-12-14
### Added
- Automated feature tests (`tests/Feature`, 10 tests): balanced postings, stock checks, cancel, company isolation, viewer role, sales order pending limit, stock transfer, Mushak-4.4 disposal, Mushak-4.3 price checks. They run on the separate MySQL database `smartvat365_test`.

## [0.16.0] - 2026-12-14
### Added
- Unused Raw Materials (Mushak-4.4): application for disposal of purchased inputs that cannot be used, optionally against the purchase / import (items and quantity checked against it). Draft → applied → disposed (VAT office approval no / date and disposal date) → cancelled. VAT on the inputs and recommended scrap value shown. A4 portrait print.
- Disposed quantities leave stock on the disposal date: stock balance, Stock Summary (outward), Mushak-6.1 / 6.2 / 6.2.1 books (grey / note row) and stock value.

## [0.15.0] - 2026-12-14
### Added
- Contract Manufacturing Challan (Mushak-6.4): inputs sent to a contract manufacturer, or produced goods returned to their owner; party, contract no/date, vehicle, items with value. Draft → approve → cancel. A4 portrait print. Register only: no stock or ledger effect.

## [0.14.0] - 2026-12-14
### Added
- Mushak-6.2.1 Purchase-Sales Book (for traders), item-wise, A4 landscape: opening stock, purchase side, sale side, closing stock with quantity and value.
- Item books (6.1 / 6.2 / 6.2.1) now return running stock value at weighted average cost (purchases add value + CD + RD; returns and sales move at average).

## [0.13.0] - 2026-12-14
### Added
- Sales Order: draft → approved → invoiced in parts → closed (or cancelled). Shows ordered / invoiced / pending per item. "Make Invoice" opens a Sales Invoice filled with the pending quantities.
- Sales Invoice: optional "From Sales Order"; the server checks the customer, that the order is approved, that items are on the order and that quantities do not exceed what is pending.
- Delivery Challan print (goods and quantities only) on every Sales Invoice, next to Mushak-6.3.

## [0.12.1] - 2026-12-14
### Changed
- Print orientation: Mushak-9.1, 6.3, 6.5, 6.6, 6.7, 6.8, 6.10, 4.3 and TR-6 print on A4 portrait (smaller table text so the columns fit); Mushak-6.1 and 6.2 books stay A4 landscape.

## [0.12.0] - 2026-12-14
### Added
- Input-Output Coefficient (Mushak-4.3): price declaration of a finished good / service with raw materials (qty, wastage %, price), value-addition heads and the proposed price. Draft → submit (rejected when the price is below cost per unit) → cancel. Mushak-4.3 print.
- Sales Invoice warns when a line rate is below the Mushak-4.3 price in force on the invoice date.

## [0.11.0] - 2026-12-14
### Added
- Stock Transfer (Mushak-6.5): move goods between stores / branches. Draft → approve (checks stock at the sending location on the date) → cancel (blocked if the receiving location already used the goods). No ledger posting, not in the VAT return. Mushak-6.5 print with sending / receiving branch, value and applicable tax.
- Stock is now tracked per location: Stock Summary with a location filter includes transfers; the company's first location holds the opening stock.

## [0.10.0] - 2026-12-14
### Added
- "Excel" button on reports (stock summary, Mushak-6.1/6.2/6.10, VAT summary, ledger, trial balance, outstanding), voucher lists, masters, VDS register/certificates and TR-6 list. It downloads the tables on the screen as CSV (UTF-8 with BOM, opens in Excel); money becomes plain numbers, brackets become minus.

## [0.9.0] - 2026-12-14
### Added
- Mushak-6.10: approved local purchase and sale invoices of a period above Tk 2,00,000 in a single invoice (limit adjustable), Part 1 purchases / Part 2 sales, A4 landscape print.

## [0.8.0] - 2026-12-14
### Added
- Default import duty rates on stock items (Import CD %, RD %, AT %, AIT %); an Import Purchase line fills them (with SD % and VAT %) when the item is picked.
- Custom House master (name, code, address, active), seeded with six common customs stations; the Import Purchase form picks the Custom House from this list.

## [0.7.0] - 2026-12-14
### Added
- Import Debit Note: a Debit Note (Mushak-6.8) can now be issued against an Import Purchase. Duty rates are taken from the Bill of Entry; the supplier owes back the assessable value; the input VAT credit is reversed (Mushak-9.1 note 26); CD/RD/SD/VAT paid at customs go to the new system ledger "Import Duty on Returned Goods"; AT/AIT stay as advance taxes.
- Mushak-6.8 print shows the Bill of Entry and an import duty summary for import returns.
- Party Outstanding and bill-wise reference count an import debit note at its assessable value.

## [0.6.0] - 2026-12-14
### Added
- Party Outstanding report (receivable / payable) with bill-wise dues, ageing buckets 0-30 / 31-60 / 61-90 / 91-180 / 180+, opening/on-account column, credit-limit flag, print.
- Ledger Statement opens a ledger from `?ledger_id=`.

## [0.5.0] - 2026-12-14
### Added
- VDS Register (issued / received) with deposit and certificate status.
- Mushak-6.6 VDS certificates: issued (auto number `VDS#000001/26-27`, needs an approved TR-6 deposit) and received (customer's number).
- Treasury Challan (T.R. Form 6) for VAT, SD, VDS, excise, surcharges, interest/fine; posts a payment voucher; remembers last account code and bank per purpose.
- Mushak-9.1: TR-6 deposits fill notes 58-64 automatically and are frozen on submit; note 24/29 sub-forms show certificate and deposit; VDS warnings.
### Changed
- Vouchers used by a TR-6 or a 6.6 certificate cannot be cancelled or edited directly.
### Fixed
- A newly prepared amended return came back without figures until reload.

## [0.4.0] - 2026-12-13
### Added
- Import Purchase (Bill of Entry, LC, release order, custom house, CPC; CD/RD/SD/VAT/AT/AIT per line; duties-paid-by ledger).
- Payment, Receipt, Journal and Contra vouchers with bill-wise reference, VDS/TDS buttons, cheque details, amount in words print.
- System ledgers: AT Paid, AIT Paid, TDS Payable, Customs Duty Payable.

## [0.3.0] - 2026-12-13
### Added
- Full Mushak-9.1 VAT return: notes 1-68, live calculation, sub-forms, challans, declaration, submit (locks the month), amended returns, A4 print.
- Item VAT type and voucher supply type for return classification.
### Changed
- The whole software is English only (all Bangla text and the Bangla font removed).

## [0.2.0] - 2026-12-13
### Added
- Credit Note 6.7, Debit Note 6.8, approval workflow, Mushak-6.1 / 6.2 books, VAT summary, stock summary, ledger statement, trial balance, dashboard.

## [0.1.0] - 2026-12-13
### Added
- Laravel + React skeleton, login, multi-company setup, masters, Sales Invoice Mushak-6.3, Local Purchase, installation guide for cPanel and Windows.
