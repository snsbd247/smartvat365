<?php

namespace Database\Seeders;

use App\Models\AccountGroup;
use App\Models\Company;
use App\Models\Item;
use App\Models\ItemGroup;
use App\Models\Ledger;
use App\Models\Unit;
use App\Models\User;
use App\Services\CompanySetup;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/** Local demo data. Run: php artisan db:seed */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $c = Company::where('name', 'Demo Industries Ltd.')->first() ?? $this->demoCompany();

        if (! User::where('username', 'admin')->exists()) {
            $pwd = Str::password(12, symbols: false);
            User::create([
                'name' => 'Administrator', 'username' => 'admin', 'email' => 'admin@example.test',
                'password' => $pwd, 'company_id' => $c->id, 'branch_id' => $c->branches()->first()->id,
                'designation' => 'Administrator', 'role' => 'admin',
            ]);
            file_put_contents(base_path('DEMO_LOGIN.txt'),
                "Local demo login (change it after first login)\nusername: admin\npassword: {$pwd}\n");
            $this->command->info('Admin user created. Login saved in DEMO_LOGIN.txt');
        }
    }

    private function make(string $class, int $cid, array $attrs)
    {
        $m = new $class($attrs);
        $m->company_id = $cid;
        $m->save();

        return $m;
    }

    private function demoCompany(): Company
    {
        $c = CompanySetup::create([
            'name' => 'Demo Industries Ltd.',
            'bin' => '000123456-0101', 'tin' => '123456789012',
            'address' => 'House 10, Road 5, Gulshan, Dhaka-1212', 'phone' => '01700000000',
            'economic_activity' => 'Manufacturing', 'authorized_person' => 'Md. Karim',
            'authorized_designation' => 'Manager (VAT)',
        ]);
        $cid = $c->id;
        $grp = fn ($n) => AccountGroup::withoutGlobalScopes()->where('company_id', $cid)->where('name', $n)->value('id');
        $unit = fn ($n) => Unit::withoutGlobalScopes()->where('company_id', $cid)->where('name', $n)->value('id');

        foreach ([
            ['Rahman Traders', '001234567-0201', 'Motijheel, Dhaka', 'registered'],
            ['Chittagong Supply House', '002345678-0301', 'Agrabad, Chattogram', 'registered'],
            ['Walk-in Customer', null, null, 'unregistered'],
        ] as [$n, $bin, $addr, $pt]) {
            $this->make(Ledger::class, $cid, ['name' => $n, 'account_group_id' => $grp('Sundry Debtors'),
                'kind' => 'customer', 'party_type' => $pt, 'bin' => $bin, 'address' => $addr]);
        }
        foreach ([
            ['Bengal Packaging Ltd.', '003456789-0101', 'Tongi, Gazipur'],
            ['Meghna Raw Materials', '004567890-0101', 'Narayanganj'],
        ] as [$n, $bin, $addr]) {
            $this->make(Ledger::class, $cid, ['name' => $n, 'account_group_id' => $grp('Sundry Creditors'),
                'kind' => 'supplier', 'party_type' => 'registered', 'bin' => $bin, 'address' => $addr]);
        }

        $fg = $this->make(ItemGroup::class, $cid, ['name' => 'Finished Goods']);
        $rm = $this->make(ItemGroup::class, $cid, ['name' => 'Raw Materials']);
        $this->make(Item::class, $cid, ['code' => 'FG-001', 'name' => 'Plastic Chair', 'item_group_id' => $fg->id,
            'unit_id' => $unit('Pcs'), 'hs_code' => '9401.80.00', 'sale_price' => 850, 'vat_rate' => 15,
            'opening_qty' => 200, 'opening_rate' => 600]);
        $this->make(Item::class, $cid, ['code' => 'FG-002', 'name' => 'Plastic Table', 'item_group_id' => $fg->id,
            'unit_id' => $unit('Pcs'), 'hs_code' => '9403.70.00', 'sale_price' => 2200, 'vat_rate' => 15,
            'sd_rate' => 10, 'opening_qty' => 50, 'opening_rate' => 1500]);
        $this->make(Item::class, $cid, ['code' => 'RM-001', 'name' => 'PP Granules', 'item_group_id' => $rm->id,
            'unit_id' => $unit('Kg'), 'item_type' => 'raw', 'hs_code' => '3902.10.00', 'purchase_price' => 160,
            'vat_rate' => 15, 'opening_qty' => 1000, 'opening_rate' => 155]);

        return $c;
    }
}
