<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\Item;
use App\Models\Location;
use App\Models\StockTransfer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Mushak-6.5 transfer challan: moves stock between locations; no ledger posting and no VAT. */
class StockTransferController extends Controller
{
    private function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');

        return $id && FinancialYear::whereKey($id)->exists() ? $id
            : FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    public function index(Request $r)
    {
        $q = StockTransfer::with(['fromLocation:id,name,branch_id', 'fromLocation.branch:id,name', 'toLocation:id,name,branch_id', 'toLocation.branch:id,name'])
            ->where('financial_year_id', $this->yearId($r));
        if ($s = trim((string) $r->query('q'))) $q->where(fn ($w) => $w->where('number', 'like', "%{$s}%")->orWhere('vehicle_no', 'like', "%{$s}%"));
        if ($r->query('from')) $q->where('date', '>=', $r->query('from'));
        if ($r->query('to')) $q->where('date', '<=', $r->query('to'));
        if ($r->query('status')) $q->where('status', $r->query('status'));

        return $q->orderByDesc('date')->orderByDesc('serial')->limit(500)->get();
    }

    public function show(int $id)
    {
        return StockTransfer::with(['lines.item:id,code,name,hs_code,unit_id', 'lines.item.unit:id,name',
            'fromLocation.branch', 'toLocation.branch', 'creator:id,name,designation'])->findOrFail($id);
    }

    private function validated(Request $r): array
    {
        $cid = auth()->user()->company_id;
        $ex = fn ($t) => Rule::exists($t, 'id')->where('company_id', $cid);
        $d = $r->validate([
            'date' => 'required|date',
            'issue_time' => 'nullable|string|max:10',
            'from_location_id' => ['required', $ex('locations')],
            'to_location_id' => ['required', $ex('locations'), 'different:from_location_id'],
            'vehicle_no' => 'nullable|string|max:100',
            'note' => 'nullable|string|max:500',
            'lines' => 'required|array|min:1|max:200',
            'lines.*.item_id' => ['required', $ex('items')],
            'lines.*.description' => 'nullable|string|max:300',
            'lines.*.qty' => 'required|numeric|gt:0',
            'lines.*.rate' => 'nullable|numeric|min:0',
            'lines.*.remarks' => 'nullable|string|max:200',
        ], ['to_location_id.different' => 'Transfer to must be a different location.']);
        $fy = FinancialYear::findOrFail($this->yearId($r));
        if ($d['date'] < $fy->start_date->toDateString() || $d['date'] > $fy->end_date->toDateString()) {
            throw ValidationException::withMessages(['date' => "Date must be inside the selected fiscal year {$fy->code}."]);
        }
        $d['financial_year_id'] = $fy->id;
        $items = Item::whereIn('id', array_column($d['lines'], 'item_id'))->get()->keyBy('id');
        foreach ($d['lines'] as $i => $l) {
            if ($items[$l['item_id']]->item_type === 'service') {
                throw ValidationException::withMessages(["lines.$i.item_id" => 'A service cannot be transferred.']);
            }
        }

        return [$d, $items];
    }

    private function fill(StockTransfer $t, array $d, $items): void
    {
        DB::transaction(function () use ($t, $d, $items) {
            $t->fill(collect($d)->only(['date', 'issue_time', 'from_location_id', 'to_location_id', 'vehicle_no', 'note', 'financial_year_id'])->all());
            if (! $t->exists) {
                $t->status = 'draft';
                $t->created_by = auth()->id();
                $last = StockTransfer::where('financial_year_id', $d['financial_year_id'])->lockForUpdate()->max('serial');
                $t->serial = ($last ?? 0) + 1;
                $t->number = sprintf('TC#%06d/%s', $t->serial, FinancialYear::find($d['financial_year_id'])->code);
            }
            $t->save();
            $t->lines()->delete();
            $tq = $tv = $tt = 0;
            foreach (array_values($d['lines']) as $i => $l) {
                $it = $items[$l['item_id']];
                $qty = round((float) $l['qty'], 3);
                $rate = round((float) ($l['rate'] ?? 0), 2);
                $value = round($qty * $rate, 2);
                // tax that would apply on this value (shown on Mushak-6.5 for information only)
                $sd = round($value * (float) $it->sd_rate / 100, 2);
                $tax = $sd + round(($value + $sd) * (float) $it->vat_rate / 100, 2);
                $t->lines()->create(['sl' => $i + 1, 'item_id' => $it->id, 'description' => $l['description'] ?? null, 'qty' => $qty,
                    'rate' => $rate, 'value' => $value, 'sd_rate' => $it->sd_rate, 'vat_rate' => $it->vat_rate,
                    'tax_amount' => $tax, 'remarks' => $l['remarks'] ?? null]);
                $tq += $qty; $tv += $value; $tt += $tax;
            }
            $t->update(['total_qty' => $tq, 'total_value' => $tv, 'total_tax' => $tt]);
        });
    }

    public function store(Request $r)
    {
        [$d, $items] = $this->validated($r);
        $t = new StockTransfer();
        $this->fill($t, $d, $items);

        return response()->json($this->show($t->id), 201);
    }

    public function update(Request $r, int $id)
    {
        $t = StockTransfer::findOrFail($id);
        abort_if($t->status !== 'draft', 422, 'Only a draft transfer can be edited.');
        [$d, $items] = $this->validated($r);
        $this->fill($t, $d, $items);

        return $this->show($t->id);
    }

    /** Approve: the sending location must hold the stock on the transfer date. */
    public function approve(int $id)
    {
        $t = StockTransfer::with('lines.item')->findOrFail($id);
        abort_if($t->status !== 'draft', 422, 'Only a draft transfer can be approved.');
        $need = [];
        foreach ($t->lines as $l) $need[$l->item_id] = ($need[$l->item_id] ?? 0) + (float) $l->qty;
        foreach ($need as $itemId => $qty) {
            $item = $t->lines->firstWhere('item_id', $itemId)->item;
            $have = $item->stockBalance($t->date->toDateString(), $t->from_location_id);
            if ($have + 0.0005 < $qty) {
                abort(422, sprintf('Not enough %s at %s on %s: %s available, %s to transfer.',
                    $item->name, $t->fromLocation->name, $t->date->format('d/m/Y'), rtrim(rtrim(number_format($have, 3, '.', ''), '0'), '.'), rtrim(rtrim(number_format($qty, 3, '.', ''), '0'), '.')));
            }
        }
        $t->status = 'approved';
        $t->approved_by = auth()->id();
        $t->save();

        return $this->show($t->id);
    }

    /** Cancel: blocked when the receiving location has already used the goods. */
    public function cancel(int $id)
    {
        $t = StockTransfer::with('lines.item')->findOrFail($id);
        abort_if($t->status === 'cancelled', 422, 'Already cancelled.');
        if ($t->status === 'approved') {
            foreach ($t->lines->groupBy('item_id') as $lines) {
                $item = $lines->first()->item;
                if ($item->stockBalance(null, $t->to_location_id) + 0.0005 < $lines->sum('qty')) {
                    abort(422, "Cannot cancel: {$item->name} received at {$t->toLocation->name} has already been used.");
                }
            }
        }
        $t->status = 'cancelled';
        $t->save();

        return $this->show($t->id);
    }

    /** Stock of each item at a location on a date (for the form). */
    public function stockAt(Request $r)
    {
        $d = $r->validate(['location_id' => 'required|integer', 'date' => 'nullable|date', 'item_id' => 'required|integer']);
        $item = Item::findOrFail($d['item_id']);
        Location::findOrFail($d['location_id']);

        return ['stock' => $item->stockBalance($d['date'] ?? null, (int) $d['location_id'])];
    }
}
