<?php

namespace App\Console\Commands;

use App\Http\Controllers\Api\AccountVoucherController;
use App\Http\Controllers\Api\ContractChallanController;
use App\Http\Controllers\Api\DisposalController;
use App\Http\Controllers\Api\FixedAssetController;
use App\Http\Controllers\Api\IoDeclarationController;
use App\Http\Controllers\Api\MasterController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\ProductionController;
use App\Http\Controllers\Api\ReturnApplicationController;
use App\Http\Controllers\Api\SalesOrderController;
use App\Http\Controllers\Api\SalesPriceController;
use App\Http\Controllers\Api\StockTransferController;
use App\Http\Controllers\Api\TreasuryChallanController;
use App\Http\Controllers\Api\VatReturnController;
use App\Http\Controllers\Api\VdsController;
use App\Http\Controllers\Api\VdsRefundController;
use App\Http\Controllers\Api\VoucherController;
use App\Models\AccountGroup;
use App\Models\Branch;
use App\Models\Company;
use App\Models\FinancialYear;
use App\Models\Item;
use App\Models\ItemGroup;
use App\Models\Ledger;
use App\Models\Location;
use App\Models\Unit;
use App\Models\User;
use App\Models\Voucher;
use App\Services\Mushak91;
use Illuminate\Console\Command;
use Illuminate\Contracts\Support\Arrayable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Demo transactions in every module for one company: purchases (local, import), Mushak-4.3, production, sales
 * (invoices, orders, POS, export), credit / debit notes, receipts, payments, journal, contra, VDS certificates
 * and refund, treasury challans, stock transfer, disposals (4.4 / 4.5 / 4.6), contract manufacturing (6.4),
 * price levels, cost centres, batches, fixed assets and depreciation, and Mushak-9.1 / 9.3 / 9.4.
 * Every entry goes through the same controllers as the screens (validation, numbering, stock, posting).
 * All or nothing: one database transaction; --dry-run rolls it back after checking.
 */
class DemoData extends Command
{
    protected $signature = 'smartvat:demo-data {--company= : company id (default: the only / first company)} {--dry-run : check everything, then roll back} {--force : add even if the company already has vouchers}';
    protected $description = 'Add demo transactions to every module of a company';

    private User $user;
    private $session;
    private array $id = [];
    private int $n = 0;

    public function handle(): int
    {
        $company = $this->option('company') ? Company::findOrFail($this->option('company')) : Company::orderBy('id')->firstOrFail();
        $user = User::where('company_id', $company->id)->where('role', 'admin')->where('is_active', true)->orderBy('id')->first();
        if (! $user) {
            $this->error('The company has no active admin user.');

            return self::FAILURE;
        }
        $this->user = $user;
        Auth::setUser($user);
        $this->session = app('session')->driver('array');
        $this->session->start();

        if (Voucher::exists() && ! $this->option('force')) {
            $this->error("{$company->name} already has vouchers; use --force to add the demo data anyway.");

            return self::FAILURE;
        }
        $fy = FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->firstOrFail();
        $this->session->put('year_id', $fy->id);
        $start = $fy->start_date->copy();
        if ($start->copy()->addMonths(5)->day(10)->isFuture()) {
            $this->error('The demo needs five months and ten days of the fiscal year behind it (it starts '.$start->format('d/m/Y').').');

            return self::FAILURE;
        }
        $this->info("Company: {$company->name} · fiscal year from {$start->format('d/m/Y')} · user {$user->username}");

        DB::beginTransaction();
        try {
            $this->masters($company);
            $this->transactions($start);
            $this->returns($start);
        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error($e->getMessage());
            $this->line(collect(explode("\n", $e->getTraceAsString()))->take(6)->implode("\n"));

            return self::FAILURE;
        }
        if ($this->option('dry-run')) {
            DB::rollBack();
            $this->info("Dry run: {$this->n} entries checked, nothing saved.");
        } else {
            DB::commit();
            $this->info("Done: {$this->n} demo entries saved.");
        }

        return self::SUCCESS;
    }

    /** Calls an API action as the admin user, the same way the screen does; returns the JSON as an array. */
    private function api(string $controller, string $method, array $data = [], array $args = []): array
    {
        $r = Request::create('/api/demo', 'POST', $data);
        $r->setLaravelSession($this->session);
        $r->setUserResolver(fn () => $this->user);
        app()->instance('request', $r);
        try {
            $res = app()->call([app($controller), $method], ['r' => $r, 'request' => $r] + $args);
        } catch (ValidationException $e) {
            throw new \RuntimeException(class_basename($controller)."@{$method}: ".json_encode($e->errors()));
        } catch (HttpException $e) {
            throw new \RuntimeException(class_basename($controller)."@{$method}: ".$e->getMessage());
        }
        $out = $res instanceof JsonResponse ? $res->getData(true) : ($res instanceof Model || $res instanceof Arrayable ? $res->toArray() : (array) $res);
        if ($res instanceof JsonResponse && $res->getStatusCode() >= 400) {
            throw new \RuntimeException(class_basename($controller)."@{$method}: ".($out['message'] ?? json_encode($out)));
        }
        $this->n++;

        return $out;
    }

    private function voucher(string $slug, array $body, bool $approve = true): array
    {
        $v = $this->api(VoucherController::class, 'store', $body, ['slug' => $slug]);
        if ($approve) $this->api(VoucherController::class, 'approve', [], ['slug' => $slug, 'id' => $v['id']]);
        $this->line(sprintf('  %-12s %s', $slug, $v['number']));

        return $v;
    }

    private function make(string $class, array $attrs, array $find): Model
    {
        $m = $class::where($find)->first();
        if ($m) return $m;
        $m = new $class($attrs + $find);
        $m->company_id = $this->user->company_id;
        $m->save();

        return $m;
    }

    private function masters(Company $c): void
    {
        $this->info('Masters');
        $grp = fn ($n) => AccountGroup::where('name', $n)->value('id');
        $unit = fn ($n) => Unit::where('name', $n)->value('id');
        $this->id['branch'] = Branch::orderBy('id')->value('id');
        $this->id['store'] = Location::homeId();
        $this->id['factory'] = $this->make(Location::class, [], ['name' => 'Factory Store', 'branch_id' => $this->id['branch']])->id;
        $this->id['cgs'] = $this->make(Location::class, [], ['name' => 'Customer Goods Store', 'branch_id' => $this->id['branch']])->id;

        $fg = $this->make(ItemGroup::class, [], ['name' => 'Finished Goods'])->id;
        $rm = $this->make(ItemGroup::class, [], ['name' => 'Raw Materials'])->id;
        $sv = $this->make(ItemGroup::class, [], ['name' => 'Services'])->id;
        $item = fn ($code, $a) => $this->make(Item::class, $a + ['is_active' => true], ['code' => $code])->id;
        $this->id['chair'] = $item('FG-001', ['name' => 'Plastic Chair', 'item_group_id' => $fg, 'unit_id' => $unit('Pcs'), 'hs_code' => '9401.80.00', 'sale_price' => 850, 'vat_rate' => 15, 'opening_qty' => 200, 'opening_rate' => 600]);
        $this->id['table'] = $item('FG-002', ['name' => 'Plastic Table', 'item_group_id' => $fg, 'unit_id' => $unit('Pcs'), 'hs_code' => '9403.70.00', 'sale_price' => 2200, 'vat_rate' => 15, 'sd_rate' => 10, 'opening_qty' => 50, 'opening_rate' => 1500]);
        $this->id['stool'] = $item('FG-003', ['name' => 'Plastic Stool', 'item_group_id' => $fg, 'unit_id' => $unit('Pcs'), 'hs_code' => '9401.80.00', 'sale_price' => 450, 'vat_rate' => 15]);
        $this->id['pp'] = $item('RM-001', ['name' => 'PP Granules', 'item_group_id' => $rm, 'unit_id' => $unit('Kg'), 'item_type' => 'raw', 'hs_code' => '3902.10.00', 'purchase_price' => 160, 'vat_rate' => 15, 'opening_qty' => 1000, 'opening_rate' => 155]);
        $this->id['colour'] = $item('RM-002', ['name' => 'Colour Master Batch', 'item_group_id' => $rm, 'unit_id' => $unit('Kg'), 'item_type' => 'raw', 'hs_code' => '3206.49.00', 'purchase_price' => 450, 'vat_rate' => 15]);
        $this->id['service'] = $item('SV-001', ['name' => 'Moulding Service', 'item_group_id' => $sv, 'unit_id' => $unit('Service') ?? $unit('Pcs'), 'item_type' => 'service', 'hs_code' => '9988.00.00', 'sale_price' => 5000, 'vat_rate' => 15]);

        $party = fn ($name, $kind, $a) => $this->make(Ledger::class, $a + ['account_group_id' => $grp($kind === 'customer' ? 'Sundry Debtors' : 'Sundry Creditors'), 'kind' => $kind, 'party_type' => 'registered', 'is_active' => true], ['name' => $name])->id;
        $this->id['rahman'] = $party('Rahman Traders', 'customer', ['bin' => '001234567-0201', 'address' => 'Motijheel, Dhaka']);
        $this->id['ctg'] = $party('Chittagong Supply House', 'customer', ['bin' => '002345678-0301', 'address' => 'Agrabad, Chattogram']);
        $this->id['owner'] = $party('Northern Homeware Ltd.', 'customer', ['bin' => '005678901-0101', 'address' => 'Savar, Dhaka', 'contact_person' => 'Purchase Manager']);
        $this->id['foreign_cust'] = $party('Gulf Home Trading LLC', 'customer', ['party_type' => 'export', 'address' => 'Dubai, UAE']);
        $this->id['bengal'] = $party('Bengal Packaging Ltd.', 'supplier', ['bin' => '003456789-0101', 'address' => 'Tongi, Gazipur']);
        $this->id['meghna'] = $party('Meghna Raw Materials', 'supplier', ['bin' => '004567890-0101', 'address' => 'Narayanganj']);
        $this->id['foreign_sup'] = $party('Eastern Polymers Co. Ltd.', 'supplier', ['party_type' => 'export', 'address' => 'Shanghai, China']);

        $ledger = fn ($name, $group, $kind = 'general') => $this->make(Ledger::class, ['account_group_id' => $grp($group), 'kind' => $kind, 'is_active' => true], ['name' => $name])->id;
        $this->id['bank'] = $ledger('Sonali Bank Ltd. - CD Account', 'Bank Accounts', 'bank');
        $this->id['rent'] = $ledger('Office Rent', 'Indirect Expenses');
        $this->id['salary'] = $ledger('Salaries and Wages', 'Indirect Expenses');
        $this->id['cash'] = Ledger::where('kind', 'cash')->orderBy('id')->value('id');
        $this->id['local_sales'] = Ledger::where('kind', 'sales')->where('name', 'Local Sales')->value('id') ?? Ledger::where('kind', 'sales')->value('id');
        $this->id['export_sales'] = Ledger::where('kind', 'sales')->where('name', 'Export Sales')->value('id') ?? $this->id['local_sales'];
        $this->id['local_purchase'] = Ledger::where('kind', 'purchase')->where('name', 'Local Purchase')->value('id') ?? Ledger::where('kind', 'purchase')->value('id');
        $this->id['import_purchase'] = Ledger::where('kind', 'purchase')->where('name', 'Import Purchase')->value('id') ?? $this->id['local_purchase'];

        $this->id['cc_factory'] = $this->make(\App\Models\CostCentre::class, ['category' => 'Production', 'is_active' => true], ['name' => 'Factory'])->id;
        $this->id['cc_office'] = $this->make(\App\Models\CostCentre::class, ['category' => 'Administration', 'is_active' => true], ['name' => 'Head Office'])->id;
        $this->id['dealer'] = $this->make(\App\Models\PriceLevel::class, ['description' => 'Dealers buying 10 or more', 'is_active' => true], ['name' => 'Dealer'])->id;
        $this->n += 20;
    }

    private function d(Carbon $start, int $month, int $day): string
    {
        return $start->copy()->addMonths($month)->day($day)->toDateString();
    }

    private function sale(string $date, int $party, array $lines, array $extra = []): array
    {
        return $this->voucher('sales', $extra + ['date' => $date, 'branch_id' => $this->id['branch'], 'location_id' => $this->id['store'], 'party_id' => $party,
            'account_ledger_id' => $this->id['local_sales'], 'supply_type' => 'local', 'issue_time' => '11:30',
            'lines' => array_map(fn ($l) => $l + ['sd_rate' => 0, 'vat_rate' => 15], $lines)]);
    }

    private function purchase(string $date, int $party, string $challan, array $lines, array $extra = []): array
    {
        return $this->voucher('purchase', $extra + ['date' => $date, 'branch_id' => $this->id['branch'], 'location_id' => $this->id['store'], 'party_id' => $party,
            'account_ledger_id' => $this->id['local_purchase'], 'supply_type' => 'local', 'supplier_challan_no' => $challan, 'supplier_challan_date' => $date,
            'lines' => array_map(fn ($l) => $l + ['sd_rate' => 0, 'vat_rate' => 15, 'rebatable' => true], $lines)]);
    }

    private function transactions(Carbon $s): void
    {
        $id = $this->id;
        $br = $id['branch'];

        $this->info('Purchases');
        $p1 = $this->purchase($this->d($s, 0, 3), $id['meghna'], 'MRM/0712', [['item_id' => $id['pp'], 'qty' => 2000, 'rate' => 160]]);
        $this->purchase($this->d($s, 0, 5), $id['bengal'], 'BPL-2241', [['item_id' => $id['colour'], 'qty' => 100, 'rate' => 450, 'batch_no' => 'CMB-2607',
            'mfg_date' => $this->d($s, 0, 1), 'expiry_date' => $this->d($s, 12, 1)]]);
        $imp = $this->voucher('import', ['date' => $this->d($s, 0, 8), 'branch_id' => $br, 'location_id' => $id['store'], 'party_id' => $id['foreign_sup'],
            'account_ledger_id' => $id['import_purchase'], 'supplier_challan_no' => 'C-48215', 'supplier_challan_date' => $this->d($s, 0, 7),
            'meta' => ['lc_no' => 'LC-0726-118', 'lc_date' => $this->d($s, -1, 10), 'release_order_no' => 'RO-5521', 'release_order_date' => $this->d($s, 0, 8),
                'import_from' => 'China', 'custom_house' => 'Custom House Chattogram', 'cpc' => '4000'],
            'lines' => [['item_id' => $id['pp'], 'qty' => 5000, 'rate' => 140, 'cd_rate' => 5, 'rd_rate' => 0, 'sd_rate' => 0, 'vat_rate' => 15, 'at_rate' => 5, 'ait_rate' => 5, 'rebatable' => true]]]);
        $p2 = $this->purchase($this->d($s, 2, 4), $id['meghna'], 'MRM/0925', [['item_id' => $id['pp'], 'qty' => 1500, 'rate' => 158]]);

        $this->info('Mushak-4.3 input-output co-efficient');
        $io = fn ($item, $price, $inputs, $va) => $this->api(IoDeclarationController::class, 'store', ['date' => $this->d($s, 0, 9), 'effective_date' => $this->d($s, 0, 10),
            'item_id' => $item, 'output_qty' => 1, 'sale_price' => $price, 'inputs' => $inputs, 'value_additions' => $va]);
        $ioChair = $io($id['chair'], 850, [['item_id' => $id['pp'], 'qty' => 2.5, 'wastage_pct' => 2, 'rate' => 160], ['item_id' => $id['colour'], 'qty' => 0.05, 'wastage_pct' => 0, 'rate' => 450]],
            [['head' => 'Labour', 'amount' => 60], ['head' => 'Electricity', 'amount' => 35], ['head' => 'Factory overhead', 'amount' => 40], ['head' => 'Profit', 'amount' => 284]]);
        $this->api(IoDeclarationController::class, 'submit', [], ['id' => $ioChair['id']]);
        $ioStool = $io($id['stool'], 450, [['item_id' => $id['pp'], 'qty' => 1.2, 'wastage_pct' => 2, 'rate' => 160]],
            [['head' => 'Labour', 'amount' => 40], ['head' => 'Electricity', 'amount' => 20], ['head' => 'Profit', 'amount' => 190]]);
        $this->api(IoDeclarationController::class, 'submit', [], ['id' => $ioStool['id']]);

        $this->info('Production');
        $prod = function ($date, $item, $q, $lines, $extra = []) use ($br, $id) {
            $p = $this->api(ProductionController::class, 'store', $extra + ['date' => $date, 'branch_id' => $br, 'location_id' => $id['store'], 'item_id' => $item, 'qty' => $q,
                'value_addition' => round($q * 135, 2), 'lines' => $lines]);
            $this->api(ProductionController::class, 'approve', [], ['id' => $p['id']]);
            $this->line("  production   {$p['number']}");

            return $p;
        };
        $prod($this->d($s, 0, 12), $id['chair'], 400, [['item_id' => $id['pp'], 'qty' => 1020, 'rate' => 150], ['item_id' => $id['colour'], 'qty' => 20, 'rate' => 450]], ['io_declaration_id' => $ioChair['id'], 'batch' => 'CH-0712']);
        $prod($this->d($s, 2, 6), $id['chair'], 300, [['item_id' => $id['pp'], 'qty' => 765, 'rate' => 152], ['item_id' => $id['colour'], 'qty' => 15, 'rate' => 450]], ['io_declaration_id' => $ioChair['id'], 'batch' => 'CH-0906']);
        $prod($this->d($s, 1, 3), $id['stool'], 200, [['item_id' => $id['pp'], 'qty' => 245, 'rate' => 150]], ['io_declaration_id' => $ioStool['id']]);

        $this->info('Sales price list and sales orders');
        $this->api(SalesPriceController::class, 'store', ['price_level_id' => $id['dealer'], 'item_id' => $id['chair'], 'applicable_from' => $s->toDateString(), 'min_qty' => 10, 'rate' => 820, 'discount_pct' => 0]);
        $this->api(SalesPriceController::class, 'store', ['price_level_id' => $id['dealer'], 'item_id' => $id['table'], 'applicable_from' => $s->toDateString(), 'min_qty' => 5, 'rate' => 2100, 'discount_pct' => 0]);
        $so = $this->api(SalesOrderController::class, 'store', ['date' => $this->d($s, 1, 1), 'branch_id' => $br, 'party_id' => $id['rahman'], 'reference' => 'RT-PO-0801',
            'delivery_date' => $this->d($s, 1, 10), 'destination' => 'Rahman Traders, Motijheel', 'lines' => [['item_id' => $id['table'], 'qty' => 20, 'rate' => 2100], ['item_id' => $id['chair'], 'qty' => 100, 'rate' => 820]]]);
        $this->api(SalesOrderController::class, 'approve', [], ['id' => $so['id']]);
        $so2 = $this->api(SalesOrderController::class, 'store', ['date' => $this->d($s, 5, 2), 'branch_id' => $br, 'party_id' => $id['ctg'], 'reference' => 'CSH-112',
            'delivery_date' => $this->d($s, 5, 20), 'lines' => [['item_id' => $id['stool'], 'qty' => 60, 'rate' => 450]]]);
        $this->api(SalesOrderController::class, 'approve', [], ['id' => $so2['id']]);

        $this->info('Sales (Mushak-6.3)');
        $veh = ['vehicle_no' => 'DHAKA METRO-TA 11-2345'];
        $s1 = $this->sale($this->d($s, 0, 20), $id['rahman'], [['item_id' => $id['chair'], 'qty' => 120, 'rate' => 850], ['item_id' => $id['table'], 'qty' => 10, 'rate' => 2200, 'sd_rate' => 10]],
            $veh + ['delivery_date' => $this->d($s, 0, 20), 'destination' => 'Motijheel, Dhaka', 'cost_centre_id' => $id['cc_factory']]);
        $s2 = $this->sale($this->d($s, 0, 26), $id['ctg'], [['item_id' => $id['chair'], 'qty' => 80, 'rate' => 850]], $veh + ['destination' => 'Agrabad, Chattogram']);
        $s3 = $this->sale($this->d($s, 1, 10), $id['rahman'], [['item_id' => $id['table'], 'qty' => 20, 'rate' => 2100, 'sd_rate' => 10], ['item_id' => $id['chair'], 'qty' => 100, 'rate' => 820]],
            $veh + ['sales_order_id' => $so['id'], 'price_level_id' => $id['dealer'], 'reference' => 'RT-PO-0801']);
        $this->sale($this->d($s, 1, 18), $id['ctg'], [['item_id' => $id['stool'], 'qty' => 60, 'rate' => 450]], $veh);
        $this->sale($this->d($s, 2, 15), $id['rahman'], [['item_id' => $id['chair'], 'qty' => 150, 'rate' => 850], ['item_id' => $id['service'], 'qty' => 1, 'rate' => 15000]], $veh);
        $this->voucher('sales', ['date' => $this->d($s, 2, 22), 'branch_id' => $br, 'location_id' => $id['store'], 'party_id' => $id['foreign_cust'],
            'account_ledger_id' => $id['export_sales'], 'supply_type' => 'export', 'reference' => 'EXP-0922', 'destination' => 'Jebel Ali, Dubai',
            'lines' => [['item_id' => $id['chair'], 'qty' => 100, 'rate' => 800, 'sd_rate' => 0, 'vat_rate' => 0]]]);
        $s7 = $this->sale($this->d($s, 3, 8), $id['ctg'], [['item_id' => $id['chair'], 'qty' => 90, 'rate' => 850], ['item_id' => $id['table'], 'qty' => 5, 'rate' => 2200, 'sd_rate' => 10]], $veh);
        $this->sale($this->d($s, 4, 12), $id['rahman'], [['item_id' => $id['stool'], 'qty' => 40, 'rate' => 450], ['item_id' => $id['chair'], 'qty' => 50, 'rate' => 850]], $veh);
        $this->sale($this->d($s, 5, 5), $id['ctg'], [['item_id' => $id['chair'], 'qty' => 30, 'rate' => 850]], $veh);

        $this->info('Credit note (6.7) and debit note (6.8)');
        $this->voucher('credit-note', ['date' => $this->d($s, 1, 4), 'branch_id' => $br, 'location_id' => $id['store'], 'party_id' => $id['rahman'], 'account_ledger_id' => $id['local_sales'],
            'against_id' => $s1['id'], 'reason' => 'Damaged in transit', 'lines' => [['item_id' => $id['chair'], 'qty' => 5, 'rate' => 850, 'sd_rate' => 0, 'vat_rate' => 15]]]);
        $this->voucher('debit-note', ['date' => $this->d($s, 0, 15), 'branch_id' => $br, 'location_id' => $id['store'], 'party_id' => $id['meghna'], 'account_ledger_id' => $id['local_purchase'],
            'against_id' => $p1['id'], 'reason' => 'Quality rejected', 'lines' => [['item_id' => $id['pp'], 'qty' => 50, 'rate' => 160, 'sd_rate' => 0, 'vat_rate' => 15, 'rebatable' => true]]]);

        $this->info('Receipts, payments, journal, contra');
        $vdsRec = Ledger::system('vds_receivable')->id;
        $vdsPay = Ledger::system('vds_payable')->id;
        $s1Net = (float) Voucher::find($s1['id'])->net_amount;
        $s1Vat = (float) Voucher::find($s1['id'])->total_vat;
        $rc = $this->voucher('receipt', ['date' => $this->d($s, 1, 6), 'branch_id' => $br, 'narration' => 'Collection from Rahman Traders against '.$s1['number'], 'lines' => [
            ['ledger_id' => $id['bank'], 'debit' => round($s1Net - 4250 - round($s1Vat * 0.2, 2), 2), 'credit' => 0],
            ['ledger_id' => $vdsRec, 'debit' => round($s1Vat * 0.2, 2), 'credit' => 0, 'note' => 'VDS deducted by the customer'],
            ['ledger_id' => $id['rahman'], 'debit' => 0, 'credit' => round($s1Net - 4250, 2), 'against_id' => $s1['id']],
        ]]);
        $this->voucher('receipt', ['date' => $this->d($s, 1, 20), 'branch_id' => $br, 'narration' => 'Cash received', 'lines' => [
            ['ledger_id' => $id['cash'], 'debit' => 50000, 'credit' => 0],
            ['ledger_id' => $id['ctg'], 'debit' => 0, 'credit' => 50000, 'against_id' => $s2['id']],
        ]]);
        $p1Net = (float) Voucher::find($p1['id'])->net_amount;
        $p1Vds = round((float) Voucher::find($p1['id'])->total_vat * 0.1, 2);
        $pay = $this->voucher('payment', ['date' => $this->d($s, 1, 8), 'branch_id' => $br, 'narration' => 'Bill payment to Meghna Raw Materials', 'lines' => [
            ['ledger_id' => $id['meghna'], 'debit' => 200000, 'credit' => 0, 'against_id' => $p1['id']],
            ['ledger_id' => $vdsPay, 'debit' => 0, 'credit' => $p1Vds, 'note' => 'VDS deducted at source'],
            ['ledger_id' => $id['bank'], 'debit' => 0, 'credit' => round(200000 - $p1Vds, 2)],
        ]]);
        $this->voucher('payment', ['date' => $this->d($s, 2, 1), 'branch_id' => $br, 'narration' => 'Salaries for the month', 'lines' => [
            ['ledger_id' => $id['salary'], 'debit' => 180000, 'credit' => 0, 'cost_centre_id' => $id['cc_factory']],
            ['ledger_id' => $id['bank'], 'debit' => 0, 'credit' => 180000],
        ]]);
        $this->voucher('journal', ['date' => $this->d($s, 1, 30), 'branch_id' => $br, 'narration' => 'Office rent payable for the month', 'lines' => [
            ['ledger_id' => $id['rent'], 'debit' => 30000, 'credit' => 0, 'cost_centre_id' => $id['cc_office']],
            ['ledger_id' => $id['rent'], 'debit' => 20000, 'credit' => 0, 'cost_centre_id' => $id['cc_factory']],
            ['ledger_id' => $id['bengal'], 'debit' => 0, 'credit' => 50000],
        ]]);
        $this->voucher('contra', ['date' => $this->d($s, 1, 21), 'branch_id' => $br, 'narration' => 'Cash deposited to bank', 'lines' => [
            ['ledger_id' => $id['bank'], 'debit' => 40000, 'credit' => 0],
            ['ledger_id' => $id['cash'], 'debit' => 0, 'credit' => 40000],
        ]]);

        $this->info('VDS (Mushak-6.6), treasury challan, VDS refund');
        $this->api(VdsController::class, 'storeCertificate', ['direction' => 'received', 'date' => $this->d($s, 1, 12), 'branch_id' => $br, 'party_id' => $id['rahman'],
            'number' => 'RT/VDS/0812', 'voucher_ids' => [$rc['id']]]);
        $tr = $this->api(TreasuryChallanController::class, 'storeChallan', ['purpose' => 'vds', 'date' => $this->d($s, 1, 14), 'period_year' => $s->copy()->addMonths(1)->year,
            'period_month' => $s->copy()->addMonths(1)->month, 'branch_id' => $br, 'account_code' => '1/1133/0010/0311', 'amount' => $p1Vds, 'debit_ledger_id' => $vdsPay,
            'bank_ledger_id' => $id['bank'], 'bank_name' => 'Sonali Bank Ltd.', 'bank_branch' => 'Motijheel Corporate', 'district' => 'Dhaka', 'challan_no' => 'TR-VDS-0814',
            'depositor' => $this->user->name, 'voucher_ids' => [$pay['id']]]);
        $this->api(TreasuryChallanController::class, 'approveChallan', [], ['id' => $tr['id']]);
        // the certificate is issued once the deducted VDS is deposited
        $this->api(VdsController::class, 'storeCertificate', ['direction' => 'issued', 'date' => $this->d($s, 1, 15), 'branch_id' => $br, 'party_id' => $id['meghna'], 'voucher_ids' => [$pay['id']]]);
        $this->api(VdsRefundController::class, 'store', ['date' => $this->d($s, 3, 3), 'direction' => 'issued', 'source_voucher_id' => $pay['id'],
            'amount' => round($p1Vds / 4, 2), 'reason' => 'VDS deducted on the returned (debit note) quantity']);

        $this->info('Stock transfer (6.5) and disposals (4.4 / 4.5 / 4.6)');
        $st = $this->api(StockTransferController::class, 'store', ['date' => $this->d($s, 2, 5), 'from_location_id' => $id['store'], 'to_location_id' => $id['factory'],
            'vehicle_no' => 'DHAKA METRO-NA 15-7788', 'lines' => [['item_id' => $id['pp'], 'qty' => 500, 'rate' => 150], ['item_id' => $id['chair'], 'qty' => 40, 'rate' => 600]]]);
        $this->api(StockTransferController::class, 'approve', [], ['id' => $st['id']]);
        $base = ['branch_id' => $br, 'location_id' => $id['store']];
        $d44 = $this->api(DisposalController::class, 'store', $base + ['form' => '4.4', 'date' => $this->d($s, 2, 10), 'against_id' => $p2['id'], 'reason' => 'Moisture damaged, not usable',
            'method' => 'Sold as scrap', 'lines' => [['item_id' => $id['pp'], 'qty' => 25, 'rate' => 158]]]);
        $this->api(DisposalController::class, 'apply', [], ['id' => $d44['id']]);
        $this->api(DisposalController::class, 'dispose', ['approval_no' => 'DIV-VAT/4.4/112', 'approval_date' => $this->d($s, 2, 18), 'disposal_date' => $this->d($s, 2, 20)], ['id' => $d44['id']]);
        $d45 = $this->api(DisposalController::class, 'store', $base + ['form' => '4.5', 'source' => 'stock', 'date' => $this->d($s, 3, 15), 'reason' => 'Broken in the warehouse',
            'lines' => [['item_id' => $id['table'], 'qty' => 2, 'rate' => 1500]]]);
        $this->api(DisposalController::class, 'apply', [], ['id' => $d45['id']]);
        $this->api(DisposalController::class, 'store', $base + ['form' => '4.6', 'date' => $this->d($s, 3, 12), 'against_id' => $s7['id'], 'reason' => 'Process wastage in the sale',
            'lines' => [['item_id' => $id['chair'], 'qty' => 2, 'rate' => 850]]]);

        $this->info('Contract manufacturing (6.4) for an owner');
        $cm = ['branch_id' => $br, 'location_id' => $id['cgs'], 'party_id' => $id['owner'], 'contract_no' => 'NHL-CM-01', 'contract_date' => $this->d($s, 3, 1)];
        $in = $this->api(ContractChallanController::class, 'store', $cm + ['direction' => 'receive', 'date' => $this->d($s, 3, 2), 'party_challan_no' => 'NHL/6.4/0315',
            'party_challan_date' => $this->d($s, 3, 2), 'vehicle_no' => 'DHAKA METRO-TA 18-0101', 'lines' => [['item_id' => $id['pp'], 'qty' => 1000, 'rate' => 150]]]);
        $this->api(ContractChallanController::class, 'approve', [], ['id' => $in['id']]);
        $prod($this->d($s, 3, 6), $id['stool'], 600, [['item_id' => $id['pp'], 'qty' => 735, 'rate' => 0]],
            ['location_id' => $id['cgs'], 'contract_party_id' => $id['owner'], 'contract_no' => 'NHL-CM-01', 'io_declaration_id' => $ioStool['id']]);
        $this->sale($this->d($s, 3, 10), $id['owner'], [['item_id' => $id['stool'], 'qty' => 600, 'rate' => 180, 'description' => 'Moulded from owner\'s raw materials']],
            ['location_id' => $id['cgs'], 'reference' => 'NHL-CM-01', 'vehicle_no' => 'DHAKA METRO-TA 18-0101']);
        $left = collect(ContractChallanController::materialBalance($id['owner'], 'NHL-CM-01'))->where('balance', '>', 0);
        $back = $this->api(ContractChallanController::class, 'store', $cm + ['direction' => 'return_inputs', 'date' => $this->d($s, 3, 14), 'issue_time' => '15:00',
            'note' => 'Unused raw materials returned on completion of the contract',
            'lines' => $left->map(fn ($r) => ['item_id' => $r['item_id'], 'qty' => $r['balance'], 'rate' => $r['rate']])->values()->all()]);
        $this->api(ContractChallanController::class, 'approve', [], ['id' => $back['id']]);
        $this->line("  6.4          {$in['number']} received, {$back['number']} unused inputs returned");

        $this->info('POS');
        foreach ([[4, 20, 3], [4, 21, 2], [5, 3, 4]] as [$m, $day, $q]) {
            $this->api(PosController::class, 'sell', ['date' => $this->d($s, $m, $day), 'branch_id' => $br, 'location_id' => $id['store'], 'payment_mode' => 'cash',
                'pay_ledger_id' => $id['cash'], 'tendered' => $q * 1000, 'lines' => [['item_id' => $id['chair'], 'qty' => $q, 'rate' => 850, 'sd_rate' => 0, 'vat_rate' => 15]]]);
        }

        $this->info('Fixed assets and depreciation');
        $this->api(FixedAssetController::class, 'store', ['code' => 'FA-001', 'name' => 'Injection Moulding Machine', 'category' => 'Plant & Machinery', 'branch_id' => $br,
            'purchase_date' => $s->toDateString(), 'cost' => 2500000, 'salvage_value' => 250000, 'method' => 'straight_line', 'rate_pct' => 10]);
        $this->api(FixedAssetController::class, 'store', ['code' => 'FA-002', 'name' => 'Delivery Van', 'category' => 'Vehicles', 'branch_id' => $br,
            'purchase_date' => $s->toDateString(), 'cost' => 1800000, 'method' => 'reducing_balance', 'rate_pct' => 20]);
        $this->api(FixedAssetController::class, 'store', ['code' => 'FA-003', 'name' => 'Office Computers', 'category' => 'Office Equipment', 'branch_id' => $br,
            'purchase_date' => $this->d($s, 1, 1), 'cost' => 350000, 'method' => 'straight_line', 'rate_pct' => 25]);
        $this->api(FixedAssetController::class, 'post', ['period_from' => $s->toDateString(), 'period_to' => $s->copy()->addMonths(3)->subDay()->toDateString()]);
    }

    /** Mushak-9.1 for the first three months (VAT deposited by treasury challan, then submitted), a draft for the fourth, 9.4 and 9.3. */
    private function returns(Carbon $s): void
    {
        $this->info('VAT returns (Mushak-9.1, 9.3, 9.4)');
        for ($m = 0; $m < 4; $m++) {
            $p = $s->copy()->addMonths($m);
            [$notes] = Mushak91::compute($p->year, $p->month, [], [], false);
            $vat = round((float) ($notes['50']['amount'] ?? 0), 2);
            if ($m < 3 && $vat > 0) {
                $tr = $this->api(TreasuryChallanController::class, 'storeChallan', ['purpose' => 'vat', 'date' => $p->copy()->addMonth()->day(14)->toDateString(),
                    'period_year' => $p->year, 'period_month' => $p->month, 'branch_id' => $this->id['branch'], 'account_code' => '1/1133/0010/0311', 'amount' => $vat,
                    'debit_ledger_id' => Ledger::system('vat_output')->id, 'bank_ledger_id' => $this->id['bank'], 'bank_name' => 'Sonali Bank Ltd.',
                    'bank_branch' => 'Motijheel Corporate', 'district' => 'Dhaka', 'challan_no' => 'TR-VAT-'.$p->format('my'), 'depositor' => $this->user->name]);
                $this->api(TreasuryChallanController::class, 'approveChallan', [], ['id' => $tr['id']]);
            }
            $v = $this->api(VatReturnController::class, 'prepare', ['period_year' => $p->year, 'period_month' => $p->month]);
            $vid = $v['id'] ?? $v['return']['id'];
            $this->api(VatReturnController::class, 'update', ['return_type' => 'A', 'any_activity' => true, 'trader_option' => false, 'refund_requested' => false, 'submission_date' => $p->copy()->addMonth()->day(14)->toDateString(),
                'declaration' => ['name' => 'Md. Karim', 'designation' => 'Manager (VAT)', 'mobile' => '01700000000', 'email' => 'vat@example.com']], ['id' => $vid]);
            if ($m < 3) $this->api(VatReturnController::class, 'submit', [], ['id' => $vid]);
            $this->line('  9.1          '.$p->format('F Y').($m < 3 ? ' submitted' : ' draft').", VAT payable {$vat}");
        }

        $p = $s->copy()->addMonths(1);
        $c = $this->api(ReturnApplicationController::class, 'store', ['form' => '9.4', 'period_year' => $p->year, 'period_month' => $p->month, 'date' => $this->d($s, 4, 20),
            'reason' => 'A supplier\'s tax invoice was received late, so its input tax was left out of the return.',
            'corrections' => [['nature' => 'Input tax on local purchase', 'note' => '16', 'existing' => '0.00', 'corrected' => '2,370.00', 'reason' => 'Late invoice from the supplier']]]);
        $this->api(ReturnApplicationController::class, 'submit', [], ['id' => $c['id']]);
        $last = $s->copy()->addMonths(4);
        $due = $last->copy()->addMonth()->day(15);
        $l = $this->api(ReturnApplicationController::class, 'store', ['form' => '9.3', 'period_year' => $last->year, 'period_month' => $last->month,
            'date' => $this->d($s, 5, 10), 'proposed_date' => max($due->copy()->addDays(10), now())->toDateString(),
            'reason' => 'The accounts officer is on medical leave; the return will be filed on his return.']);
        $this->line("  9.4 / 9.3    {$c['number']} / {$l['number']}");
    }
}
