<?php

namespace Tests\Feature;

use App\Models\AccountGroup;
use App\Models\Company;
use App\Models\Item;
use App\Models\Ledger;
use App\Models\Location;
use App\Models\Unit;
use App\Models\User;
use App\Services\CompanySetup;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Base for API tests: a fresh company (default groups, system ledgers, head office, main store, fiscal year)
 * with an admin user logged in, one customer, one supplier, a raw material and a finished good.
 * Runs on the MySQL database `smartvat365_test` (see phpunit.xml), never on the working database.
 */
abstract class VatTestCase extends TestCase
{
    use RefreshDatabase;

    protected Company $company;
    protected User $admin;
    protected array $ids = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->company = CompanySetup::create(['name' => 'Test Co Ltd', 'bin' => '000000001-0101', 'address' => 'Dhaka']);
        $this->admin = $this->userWithRole('admin');
        $this->actingAs($this->admin);

        $cid = $this->company->id;
        $group = fn ($n) => AccountGroup::where('company_id', $cid)->where('name', $n)->value('id');
        $unit = Unit::where('company_id', $cid)->where('name', 'Kg')->value('id');
        $this->ids = [
            'branch' => $this->company->id ? \App\Models\Branch::where('company_id', $cid)->value('id') : null,
            'store' => Location::where('company_id', $cid)->orderBy('id')->value('id'),
            'customer' => $this->ledger('Test Customer', $group('Sundry Debtors'), 'customer'),
            'supplier' => $this->ledger('Test Supplier', $group('Sundry Creditors'), 'supplier'),
            'sales_ledger' => Ledger::where('company_id', $cid)->where('kind', 'sales')->orderBy('id')->value('id'),
            'purchase_ledger' => Ledger::where('company_id', $cid)->where('kind', 'purchase')->orderBy('id')->value('id'),
            'raw' => $this->item('RM-1', 'Resin', 'raw', $unit, 0, 100),
            'fg' => $this->item('FG-1', 'Chair', 'finished', $unit, 1000, 0),
        ];
    }

    protected function userWithRole(string $role, ?int $companyId = null): User
    {
        $u = new User(['name' => ucfirst($role), 'username' => $role.uniqid(), 'email' => $role.uniqid().'@example.test',
            'password' => 'secret-pass', 'role' => $role, 'is_active' => true]);
        $u->company_id = $companyId ?? $this->company->id;
        $u->save();

        return $u;
    }

    private function ledger(string $name, int $group, string $kind): int
    {
        $l = new Ledger(['name' => $name, 'account_group_id' => $group, 'kind' => $kind, 'party_type' => 'registered', 'bin' => '000000009-0101']);
        $l->company_id = $this->company->id;
        $l->save();

        return $l->id;
    }

    private function item(string $code, string $name, string $type, int $unit, float $price, float $cost): int
    {
        $i = new Item(['code' => $code, 'name' => $name, 'item_type' => $type, 'unit_id' => $unit, 'sale_price' => $price,
            'purchase_price' => $cost, 'vat_rate' => 15, 'sd_rate' => 0, 'vat_type' => 'standard', 'opening_qty' => 0, 'opening_rate' => 0]);
        $i->company_id = $this->company->id;
        $i->save();

        return $i->id;
    }

    protected function date(): string
    {
        return now()->toDateString();
    }

    /** Create and approve a local purchase; returns the voucher id. */
    protected function purchase(int $item, float $qty, float $rate): int
    {
        $v = $this->postJson('/api/vouchers/purchase', [
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'party_id' => $this->ids['supplier'], 'account_ledger_id' => $this->ids['purchase_ledger'], 'supply_type' => 'local',
            'supplier_challan_no' => 'CH-'.uniqid(), 'supplier_challan_date' => $this->date(),
            'lines' => [['item_id' => $item, 'qty' => $qty, 'rate' => $rate, 'sd_rate' => 0, 'vat_rate' => 15, 'rebatable' => true]],
        ])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/purchase/{$v}/approve")->assertOk();

        return $v;
    }

    protected function salesBody(array $lines, array $extra = []): array
    {
        return array_merge([
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'party_id' => $this->ids['customer'], 'account_ledger_id' => $this->ids['sales_ledger'], 'supply_type' => 'local',
            'lines' => $lines,
        ], $extra);
    }

    protected function stock(int $item, ?int $location = null): float
    {
        return Item::find($item)->stockBalance(null, $location);
    }
}
