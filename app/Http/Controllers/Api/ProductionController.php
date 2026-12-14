<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\IoDeclaration;
use App\Models\Item;
use App\Models\Production;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Production voucher: raw materials consumed and a finished good made at one location. Picking a submitted
 * Mushak-4.3 declaration fills the inputs (with wastage) and value addition for the quantity made.
 * draft → approved (stock moves) → cancelled. No ledger posting: stock value moves at cost.
 */
class ProductionController extends Controller
{
    private function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');

        return $id && FinancialYear::whereKey($id)->exists() ? $id
            : FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    public function index(Request $r)
    {
        $q = Production::with(['item:id,code,name,unit_id', 'item.unit:id,name', 'location:id,name', 'declaration:id,number', 'contractParty:id,name'])
            ->where('financial_year_id', $this->yearId($r));
        if ($s = $r->query('status')) $q->where('status', $s);
        if ($t = $r->query('q')) $q->where(fn ($w) => $w->where('number', 'like', "%$t%")->orWhere('batch', 'like', "%$t%"));

        return $q->orderByDesc('date')->orderByDesc('id')->get();
    }

    public function show(int $id)
    {
        return Production::with(['item.unit:id,name', 'lines.item.unit:id,name', 'branch', 'location:id,name', 'declaration:id,number,date,output_qty', 'creator:id,name', 'contractParty:id,name,bin'])
            ->findOrFail($id);
    }

    private function validated(Request $r): array
    {
        $cid = $r->user()->company_id;
        $ex = fn ($t) => Rule::exists($t, 'id')->where('company_id', $cid);
        $d = $r->validate([
            'date' => 'required|date',
            'branch_id' => ['required', $ex('branches')],
            'location_id' => ['required', $ex('locations')],
            'io_declaration_id' => ['nullable', Rule::exists('io_declarations', 'id')->where('company_id', $cid)->where('status', 'submitted')],
            'item_id' => ['required', Rule::exists('items', 'id')->where('company_id', $cid)->whereIn('item_type', ['finished'])],
            'qty' => 'required|numeric|gt:0',
            'batch' => 'nullable|string|max:60',
            'value_addition' => 'nullable|numeric|min:0',
            'remarks' => 'nullable|string|max:255',
            // contract manufacturing: the owner whose inputs are used (its goods, received under Mushak-6.4)
            'contract_party_id' => ['nullable', Rule::exists('ledgers', 'id')->where('company_id', $cid)->whereIn('kind', ['customer', 'supplier'])],
            'contract_no' => 'nullable|string|max:100',
            'lines' => 'required|array|min:1|max:100',
            'lines.*.item_id' => ['required', 'distinct', $ex('items')],
            'lines.*.qty' => 'required|numeric|gt:0',
            'lines.*.rate' => 'nullable|numeric|min:0',
        ], ['item_id.exists' => 'Select a finished good.', 'io_declaration_id.exists' => 'Select a submitted Mushak-4.3 declaration.',
            'lines.*.item_id.distinct' => 'An input appears twice.']);

        if (! empty($d['io_declaration_id'])) {
            $io = IoDeclaration::find($d['io_declaration_id']);
            if ((int) $io->item_id !== (int) $d['item_id']) throw ValidationException::withMessages(['io_declaration_id' => 'This declaration is for another item.']);
            if ($io->effective_date->toDateString() > $d['date']) throw ValidationException::withMessages(['io_declaration_id' => 'This declaration takes effect on '.$io->effective_date->format('d/m/Y').'.']);
        }
        foreach ($d['lines'] as $i => $l) {
            if ((int) $l['item_id'] === (int) $d['item_id']) throw ValidationException::withMessages(["lines.$i.item_id" => 'The finished good cannot be its own input.']);
            if (Item::find($l['item_id'])->item_type === 'service') throw ValidationException::withMessages(["lines.$i.item_id" => 'A service cannot be consumed from stock.']);
        }
        $fy = FinancialYear::findOrFail($this->yearId($r));
        if ($d['date'] < $fy->start_date->toDateString() || $d['date'] > $fy->end_date->toDateString()) {
            throw ValidationException::withMessages(['date' => "Date must be inside the selected fiscal year {$fy->code}."]);
        }
        $d['financial_year_id'] = $fy->id;

        return $d;
    }

    private function fill(Production $x, array $d): Production
    {
        return DB::transaction(function () use ($x, $d) {
            $x->fill(collect($d)->only(['date', 'branch_id', 'location_id', 'io_declaration_id', 'item_id', 'qty', 'batch', 'remarks'])->all());
            $x->contract_party_id = $d['contract_party_id'] ?? null;
            $x->contract_no = $x->contract_party_id ? (($d['contract_no'] ?? null) ?: null) : null;
            $x->value_addition = round((float) ($d['value_addition'] ?? 0), 2);
            if (! $x->exists) {
                $x->financial_year_id = $d['financial_year_id'];
                $last = Production::where('financial_year_id', $d['financial_year_id'])->lockForUpdate()->max('serial');
                $x->serial = ($last ?? 0) + 1;
                $x->number = sprintf('PR#%06d/%s', $x->serial, FinancialYear::find($d['financial_year_id'])->code);
                $x->status = 'draft';
                $x->created_by = auth()->id();
            }
            $x->save();
            $x->lines()->delete();
            $mat = 0;
            foreach (array_values($d['lines']) as $i => $l) {
                $amount = round((float) $l['qty'] * (float) ($l['rate'] ?? 0), 2);
                $mat += $amount;
                $x->lines()->create(['sl' => $i + 1, 'item_id' => $l['item_id'], 'qty' => $l['qty'], 'rate' => $l['rate'] ?? 0, 'amount' => $amount]);
            }
            $x->material_cost = round($mat, 2);
            $x->total_cost = round($mat + $x->value_addition, 2);
            $x->save();

            return $x;
        });
    }

    public function store(Request $r)
    {
        $x = $this->fill(new Production(), $this->validated($r));

        return response()->json($this->show($x->id), 201);
    }

    public function update(Request $r, int $id)
    {
        $x = Production::findOrFail($id);
        abort_if($x->status !== 'draft', 422, 'Only a draft can be edited.');
        $this->fill($x, $this->validated($r));

        return $this->show($id);
    }

    public function approve(int $id)
    {
        $x = Production::with('lines.item', 'location')->findOrFail($id);
        abort_if($x->status !== 'draft', 422, 'Only a draft can be approved.');
        foreach ($x->lines as $l) {
            $have = $l->item->stockBalance($x->date->toDateString(), $x->location_id);
            if ($have + 0.0005 < (float) $l->qty) {
                abort(422, sprintf('Not enough %s at %s on %s: %s available, %s needed.', $l->item->name, $x->location->name,
                    $x->date->format('d/m/Y'), rtrim(rtrim(number_format($have, 4, '.', ''), '0'), '.'), rtrim(rtrim(number_format((float) $l->qty, 4, '.', ''), '0'), '.')));
            }
        }
        $x->status = 'approved';
        $x->approved_by = auth()->id();
        $x->save();

        return $this->show($id);
    }

    /** Cancel: an approved production is blocked when the goods made have already left the location. */
    public function cancel(int $id)
    {
        $x = Production::with('item', 'location')->findOrFail($id);
        abort_if($x->status === 'cancelled', 422, 'Already cancelled.');
        if ($x->status === 'approved' && $x->item->stockBalance(null, $x->location_id) + 0.0005 < (float) $x->qty) {
            abort(422, "Cannot cancel: {$x->item->name} made here has already been sold or moved.");
        }
        $x->status = 'cancelled';
        $x->save();

        return $this->show($id);
    }

    /** Average cost of an item up to a date (opening + purchases), to price the inputs. */
    public function costs(Request $r)
    {
        $d = $r->validate(['date' => 'required|date', 'items' => 'required|array', 'items.*' => 'integer']);
        $out = [];
        foreach (Item::whereIn('id', $d['items'])->get() as $i) {
            $p = DB::table('voucher_lines as l')->join('vouchers as v', 'v.id', '=', 'l.voucher_id')
                ->where('v.company_id', $r->user()->company_id)->where('l.item_id', $i->id)->where('v.status', 'approved')
                ->whereIn('v.vtype', ['PURCHASE', 'IMPORT'])->where('v.date', '<=', $d['date'])
                ->selectRaw('COALESCE(SUM(l.stock_qty),0) q, COALESCE(SUM(l.base_amount + l.cd_amount + l.rd_amount),0) v')->first();
            $q = (float) $i->opening_qty + (float) $p->q;
            $out[$i->id] = round($q > 0 ? ((float) $i->opening_qty * (float) $i->opening_rate + (float) $p->v) / $q : (float) $i->purchase_price, 2);
        }

        return $out;
    }
}
