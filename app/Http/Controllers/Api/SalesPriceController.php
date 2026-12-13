<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SalesPrice;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Sales price list per price level (date-wise, with quantity slabs). */
class SalesPriceController extends Controller
{
    public function index(Request $r)
    {
        $r->validate(['price_level_id' => 'required|integer']);

        return SalesPrice::with('item:id,code,name,unit_id', 'item.unit:id,name')->where('price_level_id', $r->query('price_level_id'))
            ->when($r->query('item_id'), fn ($q, $v) => $q->where('item_id', $v))
            ->orderBy('item_id')->orderByDesc('applicable_from')->orderBy('min_qty')->get();
    }

    public function inForce(Request $r)
    {
        $d = $r->validate(['price_level_id' => 'required|integer', 'date' => 'required|date']);

        return (object) SalesPrice::inForce((int) $d['price_level_id'], $d['date']);
    }

    private function validated(Request $r, ?int $id = null): array
    {
        $cid = $r->user()->company_id;
        $d = $r->validate([
            'price_level_id' => ['required', Rule::exists('price_levels', 'id')->where('company_id', $cid)],
            'item_id' => ['required', Rule::exists('items', 'id')->where('company_id', $cid)],
            'applicable_from' => 'required|date',
            'min_qty' => 'nullable|numeric|min:0',
            'rate' => 'required|numeric|min:0',
            'discount_pct' => 'nullable|numeric|between:0,100',
        ]);
        $d['min_qty'] = (float) ($d['min_qty'] ?? 0);
        $d['discount_pct'] = (float) ($d['discount_pct'] ?? 0);
        $dup = SalesPrice::where('price_level_id', $d['price_level_id'])->where('item_id', $d['item_id'])
            ->whereDate('applicable_from', $d['applicable_from'])->where('min_qty', $d['min_qty'])->when($id, fn ($q) => $q->whereKeyNot($id))->exists();
        abort_if($dup, 422, 'This item already has a price for that date and minimum quantity in this level.');

        return $d;
    }

    public function store(Request $r)
    {
        $p = new SalesPrice($this->validated($r));
        $p->save();

        return response()->json($p->load('item:id,code,name'), 201);
    }

    public function update(Request $r, int $id)
    {
        $p = SalesPrice::findOrFail($id);
        $p->fill($this->validated($r, $id))->save();

        return $p->load('item:id,code,name');
    }

    public function destroy(int $id)
    {
        SalesPrice::findOrFail($id)->delete();

        return response()->noContent();
    }
}
