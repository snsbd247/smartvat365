<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\IoDeclaration;
use App\Models\Item;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Mushak-4.3 input-output coefficient: draft → submitted (locked) → cancelled. */
class IoDeclarationController extends Controller
{
    private function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');

        return $id && FinancialYear::whereKey($id)->exists() ? $id
            : FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    public function index(Request $r)
    {
        $q = IoDeclaration::with('item:id,code,name,hs_code,unit_id', 'item.unit:id,name');
        if ($s = trim((string) $r->query('q'))) {
            $q->where(fn ($w) => $w->where('number', 'like', "%{$s}%")
                ->orWhereHas('item', fn ($i) => $i->where('name', 'like', "%{$s}%")->orWhere('code', 'like', "%{$s}%")));
        }
        if ($r->query('status')) $q->where('status', $r->query('status'));
        if ($r->query('item_id')) $q->where('item_id', $r->query('item_id'));

        return $q->orderByDesc('date')->orderByDesc('id')->limit(500)->get();
    }

    public function show(int $id)
    {
        return IoDeclaration::with(['item.unit', 'inputs.item:id,code,name,hs_code,unit_id', 'inputs.item.unit:id,name', 'creator:id,name,designation'])->findOrFail($id);
    }

    private function validated(Request $r): array
    {
        $cid = auth()->user()->company_id;
        $ex = Rule::exists('items', 'id')->where('company_id', $cid);
        $d = $r->validate([
            'date' => 'required|date',
            'effective_date' => 'required|date|after_or_equal:date',
            'item_id' => ['required', $ex],
            'output_qty' => 'required|numeric|gt:0',
            'sale_price' => 'required|numeric|min:0',
            'note' => 'nullable|string|max:500',
            'inputs' => 'required|array|min:1|max:100',
            'inputs.*.item_id' => ['required', $ex, 'distinct'],
            'inputs.*.qty' => 'required|numeric|gt:0',
            'inputs.*.wastage_pct' => 'nullable|numeric|min:0|max:100',
            'inputs.*.rate' => 'required|numeric|min:0',
            'value_additions' => 'nullable|array|max:30',
            'value_additions.*.head' => 'required|string|max:100',
            'value_additions.*.amount' => 'required|numeric|min:0',
        ], ['inputs.*.item_id.distinct' => 'Each raw material can be listed once.', 'effective_date.after_or_equal' => 'Effective date cannot be before the submission date.']);
        $item = Item::findOrFail($d['item_id']);
        if (! in_array($item->item_type, ['finished', 'service'])) {
            throw ValidationException::withMessages(['item_id' => 'Select a finished good or service.']);
        }
        foreach ($d['inputs'] as $i => $l) {
            if ((int) $l['item_id'] === (int) $d['item_id']) {
                throw ValidationException::withMessages(["inputs.$i.item_id" => 'The item cannot be its own input.']);
            }
        }

        return $d;
    }

    private function fill(Request $r, IoDeclaration $t, array $d): void
    {
        DB::transaction(function () use ($r, $t, $d) {
            $va = array_values(array_map(fn ($x) => ['head' => $x['head'], 'amount' => round((float) $x['amount'], 2)], $d['value_additions'] ?? []));
            $t->fill(collect($d)->only(['date', 'effective_date', 'item_id', 'output_qty', 'sale_price', 'note'])->all());
            $t->value_additions = $va;
            if (! $t->exists) {
                $fy = FinancialYear::findOrFail($this->yearId($r));
                $t->financial_year_id = $fy->id;
                $t->status = 'draft';
                $t->created_by = auth()->id();
                $last = IoDeclaration::where('financial_year_id', $fy->id)->lockForUpdate()->max('serial');
                $t->serial = ($last ?? 0) + 1;
                $t->number = sprintf('IO#%06d/%s', $t->serial, $fy->code);
            }
            $t->save();
            $t->inputs()->delete();
            $mat = 0;
            foreach (array_values($d['inputs']) as $i => $l) {
                $w = (float) ($l['wastage_pct'] ?? 0);
                $value = round((float) $l['qty'] * (1 + $w / 100) * (float) $l['rate'], 2);
                $t->inputs()->create(['sl' => $i + 1, 'item_id' => $l['item_id'], 'qty' => $l['qty'], 'wastage_pct' => $w, 'rate' => $l['rate'], 'value' => $value]);
                $mat += $value;
            }
            $t->material_cost = $mat;
            $t->value_addition = round(array_sum(array_column($va, 'amount')), 2);
            $t->save();
        });
    }

    public function store(Request $r)
    {
        $d = $this->validated($r);
        $t = new IoDeclaration();
        $this->fill($r, $t, $d);

        return response()->json($this->show($t->id), 201);
    }

    public function update(Request $r, int $id)
    {
        $t = IoDeclaration::findOrFail($id);
        abort_if($t->status !== 'draft', 422, 'Only a draft declaration can be edited.');
        $this->fill($r, $t, $this->validated($r));

        return $this->show($t->id);
    }

    /** Submit: price must cover cost (material + value additions); replaces nothing, older ones stay for history. */
    public function submit(int $id)
    {
        $t = IoDeclaration::findOrFail($id);
        abort_if($t->status !== 'draft', 422, 'Only a draft declaration can be submitted.');
        $cost = ((float) $t->material_cost + (float) $t->value_addition) / (float) $t->output_qty;
        if ((float) $t->sale_price + 0.005 < $cost) {
            abort(422, sprintf('Declared price %.2f is below the cost per unit %.2f (materials + value additions).', $t->sale_price, $cost));
        }
        $t->status = 'submitted';
        $t->save();

        return $this->show($t->id);
    }

    public function cancel(int $id)
    {
        $t = IoDeclaration::findOrFail($id);
        abort_if($t->status === 'cancelled', 422, 'Already cancelled.');
        $t->status = 'cancelled';
        $t->save();

        return $this->show($t->id);
    }

    /** Latest submitted declaration in force on a date for each item (for sales price checks). */
    public function current(Request $r)
    {
        $date = $r->query('date', now()->toDateString());

        return IoDeclaration::where('status', 'submitted')->where('effective_date', '<=', $date)
            ->orderBy('effective_date')->orderBy('id')->get(['id', 'number', 'item_id', 'sale_price', 'effective_date'])
            ->keyBy('item_id');
    }
}
