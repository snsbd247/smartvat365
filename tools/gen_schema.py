# Regenerates doc/database_schema.md from the local database; table notes kept in NOTES.
import subprocess, glob, os, sys
os.chdir(sys.argv[1])
NOTES = {
 'companies':'One row per client company (multi-company in one database).',
 'users':'Login users. `role`: admin | manager | operator | viewer. `username` or email can log in.',
 'branches':'Company branches; BIN and address print on Mushak forms.',
 'locations':'Stores / godowns under a branch; stock moves per location.',
 'financial_years':'Bangladesh fiscal year 1 July - 30 June. Voucher numbers restart each year (`/26-27`).',
 'account_groups':'Chart of accounts tree. `nature`: asset | liability | income | expense.',
 'ledgers':'All ledgers incl. customers/suppliers/cash/bank. `kind`: general | customer | supplier | cash | bank | sales | purchase | vat. `system_key` marks system ledgers: vat_output, vat_input, sd_payable, vds_receivable, vds_payable, at_paid, ait_paid, tds_payable, customs_payable, import_duty_loss. `party_type`: registered | enlisted | unregistered | export.',
 'item_groups':'Stock groups (tree).',
 'units':'Units of measure.',
 'items':'Stock items. `item_type`: raw | finished | trading | service. `vat_type`: standard | exempt | zero | mrp | specific | trade (drives Mushak-9.1 notes). `cd/rd/at/ait_rate` are default import duty rates.',
 'custom_houses':'Customs stations picked on Import Purchase (Bill of Entry).',
 'vouchers':'Header of every voucher. `vtype`: SALES | PURCHASE | IMPORT | CREDIT_NOTE | DEBIT_NOTE | PAYMENT | RECEIPT | JOURNAL | CONTRA. `status`: draft | approved | cancelled. `supply_type`: local | export | deemed_export | import (a DEBIT_NOTE with `import` returns an import). `against_id`: bill a credit/debit note is issued against. `meta` (JSON): import LC/BE/release order/custom house etc., or cheque/VDS/treasury details. `number` like `SI#000001/26-27`.',
 'voucher_lines':'Item lines of bill vouchers with all duty/tax maths. `stock_qty` is signed (+in / -out) and 0 when cancelled.',
 'account_lines':'Dr/Cr lines of payment/receipt/journal/contra. `against_id` = bill reference (bill-wise settlement).',
 'ledger_entries':'Double-entry postings rebuilt from each voucher by `VoucherService::post()`. Source of ledgers, trial balance, outstanding.',
 'vat_returns':'Mushak-9.1. `revision` 0 = original, 1+ = amended. `return_type` A/B/C. JSON: `manual` (note => amount), `challans` (part 9 rows; rows with `source: tr6` are frozen TR-6 copies), `declaration`, `notes` (snapshot frozen on submit). Unique (company, year, month, revision).',
 'treasury_challans':'T.R. Form 6. `purpose`: vat | sd | vds | excise | dev_surcharge | ict_surcharge | health_surcharge | env_surcharge | other. `voucher_id` = its payment voucher (status comes from it). `period_year/month` = tax period (feeds 9.1 notes 58-64).',
 'treasury_challan_items':'VDS deductions (payment vouchers) deposited by a VDS challan.',
 'vds_certificates':'Mushak-6.6. `direction`: issued (to supplier, auto number) | received (from customer, their number). `status`: active | cancelled.',
 'io_declarations':'Mushak-4.3 price declarations. `status`: draft | submitted | cancelled. `value_additions` JSON [{head, amount}] for `output_qty`. `sale_price` is per unit excl. SD and VAT.',
 'io_declaration_inputs':'Raw / packing materials of a declaration; `value` = qty x (1 + wastage %) x rate.',
 'sales_orders':'Customer orders. `status`: draft | approved | closed | cancelled. Number like `SO#000001/26-27`. Invoices point here with `vouchers.sales_order_id`.',
 'sales_order_lines':'Items ordered (one line per item) with value, SD, VAT and amount.',
 'contract_challans':'Mushak-6.4 challans. `direction`: send (inputs to contract manufacturer) | return (produced goods back to owner). `status`: draft | approved | cancelled. Number like `CM#000001/26-27`. No stock or ledger effect.',
 'contract_challan_lines':'Items on a contract manufacturing challan.',
 'disposals':'Mushak-4.4 unused raw materials (`form` 4.4, UR#), 4.5 finished goods damage (FD#, `source` stock / sales / transfer) and 4.6 wastage settlement (WS#, against a sales invoice). `status`: draft | applied | disposed | cancelled. 4.4 and 4.5 leave `location_id` on `disposal_date` once disposed; 4.6 is a register only.',
 'productions':'Production voucher (PR#): finished good `item_id` x `qty` made at `location_id` from the inputs in `production_lines`, optionally per a submitted Mushak-4.3 (`io_declaration_id`). `total_cost` = material cost + value addition is the cost of the goods made. `status`: draft | approved | cancelled; only approved ones move stock.',
 'production_lines':'Inputs consumed by a production: item, quantity (with wastage), rate (average cost) and amount.',
 'audit_logs':'Written by the `AuditTrail` middleware after every API request that is not a GET: user, action (create / update / delete / approve / cancel / ... / login / login failed), entity (API path without ids), record id and document number, HTTP status, IP and the request data without passwords (max 4,000 characters). Time is in the app time zone (Asia/Dhaka). Read-only in the app (Settings → Audit Log, admin).',
 'price_levels':'Named sales price levels (e.g. Wholesale, Dealer). A customer ledger can carry a default `price_level_id`; a sales voucher records the level it used.',
 'sales_prices':'Price list rows: item rate and discount % in a price level from `applicable_from`, for quantities of at least `min_qty` (slabs). In force = latest `applicable_from` not after the date, per item and slab.',
 'batches':'Lots of an item (`batch_no` unique per item) with manufacture and expiry dates; `status` active | suspended | complete. Created from the Batches master or on the fly when goods come in (purchase, import, sales return) with a new batch no. Batch stock = sum of `voucher_lines.stock_qty` with that `batch_id` (non-cancelled vouchers).',
 'cost_centres':'Departments / projects / units that income and expenses are booked to (`category` free text). Set per line on payment / receipt / journal / contra (`account_lines.cost_centre_id`) or once on a sales / purchase / import voucher (`vouchers.cost_centre_id`, applied to the sales / purchase ledger row). Posting copies it to `ledger_entries.cost_centre_id`.',
 'fixed_assets':"Asset register: code (unique), category, branch, optional asset ledger, put-to-use date, cost, salvage value, method straight_line | reducing_balance, yearly `rate_pct`, depreciation charged before this software (`opening_depreciation`), disposal date (no depreciation after it). The cost itself is booked by the user's own purchase / payment voucher.",
 'depreciation_runs':'One run per period (`DP#serial/FY`), periods of posted runs never overlap. Posts an approved journal (`voucher_id`): Dr Depreciation, Cr Accumulated Depreciation (system ledgers `depreciation`, `accum_depreciation`). Only the latest posted run can be cancelled; cancelling also cancels the journal.',
 'depreciation_lines':'Per asset in a run: written-down value at the start of the period, days in use inside it, amount = base x rate x days / 365 (base: cost - salvage for straight line, WDV for reducing balance), never below the salvage value.',
 'vds_refunds':'Excess VDS given back (`VR#serial/FY`). `direction` issued: we deducted too much from a supplier, the VDS is already deposited (TR-6); journal Dr VDS Payable, Cr Supplier; added to Mushak-9.1 note 32 of the refund month. received: a customer gives back what it deducted too much from us; journal Dr Customer, Cr VDS Receivable; added to note 27. `source_voucher_id` = the payment / receipt / journal that deducted the VDS; refunds never exceed its VDS. `voucher_id` = the journal; cancelling the refund cancels it.',
 'return_applications':'Mushak-9.3 late submission (`form` 9.3, LS#, `proposed_date` after the due date = 15th of next month) and Mushak-9.4 return correction (RC#, `vat_return_id` = submitted return, `corrections` JSON rows nature / note / existing / corrected / reason). `status`: draft | submitted | approved | rejected | cancelled.',
 'disposal_lines':'Inputs to dispose: purchase value, VAT on them and the recommended scrap value.',
 'stock_transfers':'Mushak-6.5 transfer challan between locations. `status`: draft | approved | cancelled. Number like `TC#000001/26-27`. No ledger posting.',
 'stock_transfer_lines':'Items on a transfer; `tax_amount` (SD+VAT on value) is for the Mushak-6.5 print only.',
 'vds_certificate_lines':'One line per payment/receipt voucher on the certificate, with the bill, value, VAT and VDS amount.',
}
SKIP = "('cache','cache_locks','jobs','job_batches','failed_jobs','sessions','password_reset_tokens','personal_access_tokens','migrations')"
q = ("SELECT c.table_name, c.column_name, c.column_type, c.is_nullable, IFNULL(k.referenced_table_name,'-') FROM information_schema.columns c "
     "LEFT JOIN information_schema.key_column_usage k ON k.table_schema=c.table_schema AND k.table_name=c.table_name AND k.column_name=c.column_name AND k.referenced_table_name IS NOT NULL "
     f"WHERE c.table_schema='smartvat365' AND c.table_name NOT IN {SKIP} AND c.column_name NOT IN ('id','created_at','updated_at') ORDER BY c.table_name, c.ordinal_position")
out = subprocess.run([r'C:/xampp/mysql/bin/mysql.exe','-uroot','smartvat365','-N','-e',q],capture_output=True,text=True,check=True).stdout
md = ["# Database Schema", "",
 "MySQL / MariaDB, InnoDB, utf8mb4. Created by the migrations in `database/migrations`. Laravel's own tables (cache, jobs, sessions, password_reset_tokens, personal_access_tokens, migrations) are not listed.", "",
 "Conventions: every table has `id` (bigint PK). `created_at`/`updated_at` timestamps are omitted below. Money is `decimal(16,2)`, quantity `decimal(16,3)`, rates `decimal(6,2)`.", "",
 "## Migrations", ""] + [f"- `{os.path.basename(f)}`" for f in sorted(glob.glob('database/migrations/*.php'))]
t = None
for line in out.splitlines():
    tb, col, typ, nul, ref = line.split('\t')
    if tb != t:
        t = tb; md += ["", f"## {tb}", ""] + ([NOTES[tb], ""] if tb in NOTES else []) + ["| Column | Type | Null | References |", "|---|---|---|---|"]
    md.append(f"| {col} | {typ} | {'yes' if nul=='YES' else ''} | {'' if ref=='-' else ref} |")
open('doc/database_schema.md','w',encoding='utf-8',newline='\n').write("\n".join(md)+"\n")
print("tables", sum(1 for l in md if l.startswith('## '))-1)
