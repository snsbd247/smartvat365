<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AccountGroup;
use App\Models\Branch;
use App\Models\CustomHouse;
use App\Models\Item;
use App\Models\ItemGroup;
use App\Models\Ledger;
use App\Models\Location;
use App\Models\Unit;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** One controller for every simple master table (customers, items, units ...). */
class MasterController extends Controller
{
    private function config(string $res): array
    {
        $cid = auth()->user()->company_id;
        $unique = fn ($table, $col = 'name') => Rule::unique($table, $col)->where('company_id', $cid);
        $exists = fn ($table) => Rule::exists($table, 'id')->where('company_id', $cid);
        $party = [
            'name' => ['required', 'string', 'max:200', $unique('ledgers')],
            'account_group_id' => ['required', $exists('account_groups')],
            'party_type' => 'nullable|in:registered,enlisted,unregistered,export',
            'bin' => 'nullable|string|max:20', 'tin' => 'nullable|string|max:20', 'nid' => 'nullable|string|max:30',
            'address' => 'nullable|string|max:300', 'city' => 'nullable|string|max:100',
            'contact_person' => 'nullable|string|max:100', 'phone' => 'nullable|string|max:50',
            'email' => 'nullable|email|max:150', 'credit_limit' => 'nullable|numeric|min:0',
            'opening_balance' => 'nullable|numeric|min:0', 'opening_is_debit' => 'boolean', 'is_active' => 'boolean',
            'price_level_id' => ['nullable', $exists('price_levels')],
        ];

        return match ($res) {
            'customers' => ['model' => Ledger::class, 'fixed' => ['kind' => 'customer'], 'search' => ['name', 'bin', 'phone'], 'with' => ['group:id,name'], 'rules' => $party],
            'suppliers' => ['model' => Ledger::class, 'fixed' => ['kind' => 'supplier'], 'search' => ['name', 'bin', 'phone'], 'with' => ['group:id,name'], 'rules' => $party],
            'ledgers' => ['model' => Ledger::class, 'fixed' => [], 'search' => ['name'], 'with' => ['group:id,name'],
                'rules' => $party + ['kind' => 'required|in:general,customer,supplier,cash,bank,sales,purchase,vat']],
            'account-groups' => ['model' => AccountGroup::class, 'fixed' => [], 'search' => ['name'], 'with' => ['parent:id,name'], 'rules' => [
                'name' => ['required', 'string', 'max:150', $unique('account_groups')],
                'parent_id' => ['nullable', $exists('account_groups')],
                'nature' => 'required|in:asset,liability,income,expense',
            ]],
            'items' => ['model' => Item::class, 'fixed' => [], 'search' => ['name', 'code', 'hs_code'], 'with' => ['unit:id,name', 'group:id,name'], 'rules' => [
                'code' => ['required', 'string', 'max:50', $unique('items', 'code')],
                'name' => 'required|string|max:200', 'description' => 'nullable|string|max:300',
                'item_group_id' => ['nullable', $exists('item_groups')],
                'item_type' => 'required|in:finished,trading,raw,service',
                'hs_code' => 'nullable|string|max:20', 'unit_id' => ['required', $exists('units')],
                'sale_price' => 'nullable|numeric|min:0', 'purchase_price' => 'nullable|numeric|min:0',
                'sd_rate' => 'nullable|numeric|min:0|max:500', 'vat_rate' => 'nullable|numeric|min:0|max:100',
                'cd_rate' => 'nullable|numeric|min:0|max:1000', 'rd_rate' => 'nullable|numeric|min:0|max:1000',
                'at_rate' => 'nullable|numeric|min:0|max:100', 'ait_rate' => 'nullable|numeric|min:0|max:100',
                'vat_type' => 'required|in:standard,exempt,zero,mrp,specific,trade',
                'reorder_level' => 'nullable|numeric|min:0', 'opening_qty' => 'nullable|numeric',
                'opening_rate' => 'nullable|numeric|min:0', 'is_active' => 'boolean', 'maintain_batch' => 'boolean',
            ]],
            'item-groups' => ['model' => ItemGroup::class, 'fixed' => [], 'search' => ['name'], 'with' => ['parent:id,name'], 'rules' => [
                'name' => ['required', 'string', 'max:150', $unique('item_groups')],
                'parent_id' => ['nullable', $exists('item_groups')],
            ]],
            'units' => ['model' => Unit::class, 'fixed' => [], 'search' => ['name'], 'with' => [], 'rules' => [
                'name' => ['required', 'string', 'max:50', $unique('units')], 'name_bn' => 'nullable|string|max:50',
            ]],
            'branches' => ['model' => Branch::class, 'fixed' => [], 'search' => ['name'], 'with' => [], 'rules' => [
                'name' => 'required|string|max:150', 'address' => 'nullable|string|max:300',
                'bin' => 'nullable|string|max:20', 'is_head_office' => 'boolean',
            ]],
            'batches' => ['model' => \App\Models\Batch::class, 'fixed' => [], 'search' => ['batch_no'], 'with' => ['item:id,code,name'], 'rules' => [
                'item_id' => ['required', $exists('items')],
                'batch_no' => ['required', 'string', 'max:60', Rule::unique('batches', 'batch_no')->where('company_id', $cid)->where('item_id', request('item_id'))->ignore(request()->route('id'))],
                'mfg_date' => 'nullable|date', 'expiry_date' => 'nullable|date|after_or_equal:mfg_date',
                'status' => 'required|in:active,suspended,complete', 'remarks' => 'nullable|string|max:255',
            ]],
            'cost-centres' => ['model' => \App\Models\CostCentre::class, 'fixed' => [], 'search' => ['name', 'category'], 'with' => [], 'rules' => [
                'name' => ['required', 'string', 'max:150', $unique('cost_centres')], 'category' => 'nullable|string|max:100', 'is_active' => 'boolean',
            ]],
            'price-levels' => ['model' => \App\Models\PriceLevel::class, 'fixed' => [], 'search' => ['name'], 'with' => [], 'rules' => [
                'name' => ['required', 'string', 'max:100', $unique('price_levels')], 'description' => 'nullable|string|max:255', 'is_active' => 'boolean',
            ]],
            'custom-houses' => ['model' => CustomHouse::class, 'fixed' => [], 'search' => ['name', 'code'], 'with' => [], 'rules' => [
                'name' => ['required', 'string', 'max:150', $unique('custom_houses')],
                'code' => 'nullable|string|max:20', 'address' => 'nullable|string|max:300', 'is_active' => 'boolean',
            ]],
            'locations' => ['model' => Location::class, 'fixed' => [], 'search' => ['name'], 'with' => ['branch:id,name'], 'rules' => [
                'name' => 'required|string|max:150', 'branch_id' => ['required', $exists('branches')],
            ]],
            default => abort(404),
        };
    }

    public function index(Request $r, string $res)
    {
        $cfg = $this->config($res);
        $q = $cfg['model']::query()->where($cfg['fixed'])->with($cfg['with']);
        if ($s = trim((string) $r->query('q'))) {
            $q->where(function ($w) use ($cfg, $s) {
                foreach ($cfg['search'] as $col) {
                    $w->orWhere($col, 'like', "%{$s}%");
                }
            });
        }

        return $q->orderBy($cfg['search'][0] === 'name' ? 'name' : $cfg['search'][0])->limit(1000)->get();
    }

    public function show(string $res, int $id)
    {
        $cfg = $this->config($res);

        return $cfg['model']::where($cfg['fixed'])->findOrFail($id);
    }

    public function store(Request $r, string $res)
    {
        $cfg = $this->config($res);
        $data = $r->validate($cfg['rules']);
        $m = new $cfg['model'](array_merge($data, $cfg['fixed']));
        $m->save();

        return response()->json($m, 201);
    }

    public function update(Request $r, string $res, int $id)
    {
        $cfg = $this->config($res);
        $m = $cfg['model']::where($cfg['fixed'])->findOrFail($id);
        $rules = $cfg['rules'];
        foreach ($rules as $field => $rule) {   // unique rules must ignore this row
            if (is_array($rule)) {
                $rules[$field] = array_map(fn ($x) => $x instanceof \Illuminate\Validation\Rules\Unique ? $x->ignore($id) : $x, $rule);
            }
        }
        $m->update($r->validate($rules));

        return $m;
    }

    public function destroy(string $res, int $id)
    {
        $cfg = $this->config($res);
        $m = $cfg['model']::where($cfg['fixed'])->findOrFail($id);
        if ($m instanceof AccountGroup && $m->is_default) {
            return response()->json(['message' => 'Default groups cannot be deleted.'], 422);
        }
        if ($m instanceof Ledger && $m->system_key) {
            return response()->json(['message' => 'System ledgers cannot be deleted.'], 422);
        }
        try {
            $m->delete();
        } catch (QueryException) {
            return response()->json(['message' => 'This record is used elsewhere and cannot be deleted. Mark it inactive instead.'], 422);
        }

        return response()->json(['ok' => true]);
    }

    /** Small lists for every dropdown in the app, in one call. */
    public function lookups()
    {
        $ledgers = Ledger::where('is_active', true)->orderBy('name')
            ->get(['id', 'name', 'kind', 'bin', 'nid', 'address', 'city', 'party_type', 'system_key', 'price_level_id']);

        return [
            'account_groups' => AccountGroup::orderBy('name')->get(['id', 'name', 'nature']),
            'customer_group_id' => AccountGroup::where('name', 'Sundry Debtors')->value('id'),
            'supplier_group_id' => AccountGroup::where('name', 'Sundry Creditors')->value('id'),
            'units' => Unit::orderBy('name')->get(['id', 'name']),
            'item_groups' => ItemGroup::orderBy('name')->get(['id', 'name']),
            'items' => Item::where('is_active', true)->with('unit:id,name')->orderBy('name')
                ->get(['id', 'code', 'name', 'description', 'hs_code', 'unit_id', 'item_type', 'sale_price', 'purchase_price', 'sd_rate', 'vat_rate', 'cd_rate', 'rd_rate', 'at_rate', 'ait_rate', 'maintain_batch']),
            'batches' => \App\Models\Batch::where('status', '!=', 'complete')->orderBy('expiry_date')->get(['id', 'item_id', 'batch_no', 'mfg_date', 'expiry_date', 'status']),
            'customers' => $ledgers->where('kind', 'customer')->values(),
            'suppliers' => $ledgers->where('kind', 'supplier')->values(),
            'sales_ledgers' => $ledgers->where('kind', 'sales')->values(),
            'purchase_ledgers' => $ledgers->where('kind', 'purchase')->values(),
            'ledgers' => $ledgers->map->only('id', 'name', 'kind', 'system_key')->values(),
            'branches' => Branch::orderBy('name')->get(['id', 'name']),
            'cost_centres' => \App\Models\CostCentre::where('is_active', true)->orderBy('name')->get(['id', 'name', 'category']),
            'price_levels' => \App\Models\PriceLevel::where('is_active', true)->orderBy('name')->get(['id', 'name']),
            'custom_houses' => CustomHouse::where('is_active', true)->orderBy('name')->get(['id', 'name', 'code']),
            'locations' => Location::orderBy('name')->get(['id', 'name', 'branch_id']),
        ];
    }

    public function itemStock(int $id)
    {
        $item = Item::findOrFail($id);

        return ['stock' => $item->stockBalance()];
    }
}
