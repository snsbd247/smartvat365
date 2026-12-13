<?php

namespace App\Services;

use App\Models\AccountGroup;
use App\Models\Branch;
use App\Models\Company;
use App\Models\CustomHouse;
use App\Models\FinancialYear;
use App\Models\Ledger;
use App\Models\Location;
use App\Models\Unit;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/** Default chart of accounts, system ledgers, units, branch, store and fiscal year for a new company. */
class CompanySetup
{
    public const GROUPS = [
        ['Current Assets', 'asset', null],
        ['Fixed Assets', 'asset', null],
        ['Cash-in-Hand', 'asset', 'Current Assets'],
        ['Bank Accounts', 'asset', 'Current Assets'],
        ['Sundry Debtors', 'asset', 'Current Assets'],
        ['Duties & Taxes (Assets)', 'asset', 'Current Assets'],
        ['Stock-in-Hand', 'asset', 'Current Assets'],
        ['Capital Account', 'liability', null],
        ['Current Liabilities', 'liability', null],
        ['Loans (Liability)', 'liability', null],
        ['Sundry Creditors', 'liability', 'Current Liabilities'],
        ['Duties & Taxes', 'liability', 'Current Liabilities'],
        ['Sales Accounts', 'income', null],
        ['Indirect Incomes', 'income', null],
        ['Purchase Accounts', 'expense', null],
        ['Direct Expenses', 'expense', null],
        ['Indirect Expenses', 'expense', null],
    ];

    public const LEDGERS = [
        // name, group, kind, system_key
        ['Cash', 'Cash-in-Hand', 'cash', null],
        ['Local Sales', 'Sales Accounts', 'sales', null],
        ['Export Sales', 'Sales Accounts', 'sales', null],
        ['Local Purchase', 'Purchase Accounts', 'purchase', null],
        ['Import Purchase', 'Purchase Accounts', 'purchase', null],
        ['VAT Output (Payable)', 'Duties & Taxes', 'vat', 'vat_output'],
        ['SD Payable', 'Duties & Taxes', 'vat', 'sd_payable'],
        ['VAT Input (Rebate)', 'Duties & Taxes (Assets)', 'vat', 'vat_input'],
        ['VDS Receivable', 'Duties & Taxes (Assets)', 'vat', 'vds_receivable'],
        ['VDS Payable', 'Duties & Taxes', 'vat', 'vds_payable'],
        ['Advance Tax (AT) Paid', 'Duties & Taxes (Assets)', 'vat', 'at_paid'],
        ['Advance Income Tax (AIT) Paid', 'Duties & Taxes (Assets)', 'vat', 'ait_paid'],
        ['TDS Payable', 'Duties & Taxes', 'vat', 'tds_payable'],
        ['Customs Duty Payable', 'Current Liabilities', 'general', 'customs_payable'],
        // duties paid on imported goods that are sent back to the foreign supplier
        ['Import Duty on Returned Goods', 'Indirect Expenses', 'general', 'import_duty_loss'],
        // POS sales without a named customer
        ['Walk-in Customer', 'Sundry Debtors', 'customer', 'walk_in_customer'],
        // fixed asset depreciation (posted by depreciation runs)
        ['Accumulated Depreciation', 'Fixed Assets', 'general', 'accum_depreciation'],
        ['Depreciation', 'Indirect Expenses', 'general', 'depreciation'],
    ];

    /** Common customs stations; codes are left for the user to fill in. */
    public const CUSTOM_HOUSES = ['Custom House Chattogram', 'Custom House Dhaka', 'Custom House ICD Kamalapur',
        'Custom House Benapole', 'Custom House Mongla', 'Custom House Pangaon'];

    public const UNITS = [['Pcs', null], ['Kg', null], ['Ltr', null], ['Box', null],
        ['Carton', null], ['Mtr', null], ['Set', null], ['Service', null]];

    /** Bangladesh fiscal year: 1 July - 30 June */
    public static function fiscalYearFor(Carbon $d): array
    {
        $y = $d->month >= 7 ? $d->year : $d->year - 1;

        return [Carbon::create($y, 7, 1), Carbon::create($y + 1, 6, 30)];
    }

    public static function create(array $fields): Company
    {
        return DB::transaction(function () use ($fields) {
            $c = Company::create($fields);
            $cid = $c->id;
            $groups = [];
            foreach (self::GROUPS as [$name, $nature, $parent]) {
                $g = new AccountGroup(['name' => $name, 'nature' => $nature, 'parent_id' => $parent ? $groups[$parent] : null]);
                $g->company_id = $cid;
                $g->is_default = true;
                $g->save();
                $groups[$name] = $g->id;
            }
            foreach (self::LEDGERS as [$name, $group, $kind, $key]) {
                $l = new Ledger(['name' => $name, 'account_group_id' => $groups[$group], 'kind' => $kind] + ($kind === 'customer' ? ['party_type' => 'unregistered'] : []));
                $l->company_id = $cid;
                $l->system_key = $key;
                $l->save();
            }
            foreach (self::UNITS as [$name, $bn]) {
                $u = new Unit(['name' => $name, 'name_bn' => $bn]);
                $u->company_id = $cid;
                $u->save();
            }
            foreach (self::CUSTOM_HOUSES as $name) {
                $h = new CustomHouse(['name' => $name]);
                $h->company_id = $cid;
                $h->save();
            }
            $b = new Branch(['name' => 'Head Office', 'address' => $c->address, 'bin' => $c->bin, 'is_head_office' => true]);
            $b->company_id = $cid;
            $b->save();
            $loc = new Location(['name' => 'Main Store', 'branch_id' => $b->id]);
            $loc->company_id = $cid;
            $loc->save();
            [$s, $e] = self::fiscalYearFor(now());
            $fy = new FinancialYear(['start_date' => $s, 'end_date' => $e, 'is_active' => true]);
            $fy->company_id = $cid;
            $fy->save();

            return $c;
        });
    }
}
