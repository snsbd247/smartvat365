<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\Item;
use App\Models\SalesOrder;
use App\Models\Voucher;
use App\Services\VoucherService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class VoucherController extends Controller
{
    /** URL slug -> voucher type */
    public const SLUGS = [
        'sales' => Voucher::SALES,
        'purchase' => Voucher::PURCHASE,
        'credit-note' => Voucher::CREDIT_NOTE,
        'debit-note' => Voucher::DEBIT_NOTE,
        'import' => Voucher::IMPORT,
    ];

    protected function type(string $slug): string
    {
        return (self::SLUGS + AccountVoucherController::SLUGS)[$slug] ?? abort(404);
    }

    /** Payment / Receipt / Journal / Contra are handled by AccountVoucherController. */
    private function accounts(string $slug): ?AccountVoucherController
    {
        return static::class === self::class && isset(AccountVoucherController::SLUGS[$slug]) ? app(AccountVoucherController::class) : null;
    }

    protected function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');
        if ($id && FinancialYear::whereKey($id)->exists()) {
            return $id;
        }

        return FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    public function index(Request $r, string $slug)
    {
        $q = Voucher::where('vtype', $this->type($slug))
            ->where('financial_year_id', $this->yearId($r))
            ->with('branch:id,name');
        if ($r->filled('from')) $q->where('date', '>=', $r->query('from'));
        if ($r->filled('to')) $q->where('date', '<=', $r->query('to'));
        if ($r->filled('status')) $q->where('status', $r->query('status'));
        if ($s = trim((string) $r->query('q'))) {
            $q->where(fn ($w) => $w->where('number', 'like', "%$s%")->orWhere('party_name', 'like', "%$s%")
                ->orWhere('party_bin', 'like', "%$s%"));
        }

        return $q->orderByDesc('date')->orderByDesc('serial')->limit(500)->get();
    }

    public function show(string $slug, int $id)
    {
        if ($a = $this->accounts($slug)) return $a->show($slug, $id);
        return Voucher::where('vtype', $this->type($slug))
            ->with(['lines.item.unit', 'lines.batch:id,batch_no,mfg_date,expiry_date', 'party', 'accountLedger:id,name', 'dutyLedger:id,name', 'branch', 'location:id,name',
                'against:id,vtype,number,date,supplier_challan_no,supplier_challan_date', 'salesOrder:id,number,date,reference', 'costCentre:id,name', 'creator:id,name', 'approver:id,name', 'company', 'financialYear'])
            ->findOrFail($id);
    }

    protected function validated(Request $r, string $vtype, int $yearId): array
    {
        $cid = $r->user()->company_id;
        $ex = fn ($t) => Rule::exists($t, 'id')->where('company_id', $cid);
        $cfg = Voucher::TYPES[$vtype];
        $fy = FinancialYear::findOrFail($yearId);

        $data = $r->validate([
            'date' => ['required', 'date', 'after_or_equal:'.$fy->start_date->toDateString(), 'before_or_equal:'.$fy->end_date->toDateString()],
            'issue_time' => 'nullable|date_format:H:i,H:i:s',
            'branch_id' => ['required', $ex('branches')],
            'location_id' => ['required', $ex('locations')],
            'party_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)->where('kind', $cfg['party'])],
            'account_ledger_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)->where('kind', $cfg['account'])],
            'sales_order_id' => ['nullable', Rule::exists('sales_orders', 'id')->where('company_id', $cid)],
            'price_level_id' => ['nullable', Rule::exists('price_levels', 'id')->where('company_id', $cid)],
            'cost_centre_id' => ['nullable', Rule::exists('cost_centres', 'id')->where('company_id', $cid)],
            'against_id' => [isset($cfg['against']) ? 'required' : 'nullable',
                Rule::exists('vouchers', 'id')->where('company_id', $cid)->whereIn('vtype', (array) ($cfg['against'] ?? ['-']))],
            'party_name' => 'nullable|string|max:200', 'party_address' => 'nullable|string|max:300',
            'party_bin' => 'nullable|string|max:20', 'party_nid' => 'nullable|string|max:30',
            'supplier_challan_no' => 'nullable|string|max:60', 'supplier_challan_date' => 'nullable|date',
            'vehicle_no' => 'nullable|string|max:40', 'delivery_date' => 'nullable|date',
            'destination' => 'nullable|string|max:200', 'reference' => 'nullable|string|max:100',
            'reason' => 'nullable|string|max:200', 'narration' => 'nullable|string|max:2000',
            'supply_type' => 'nullable|in:'.($cfg['account'] === 'sales' ? 'local,export,deemed_export' : 'local,import'),
            'duty_ledger_id' => ['nullable', $ex('ledgers')],
            'meta' => 'nullable|array',
            'meta.lc_no' => 'nullable|string|max:60', 'meta.lc_date' => 'nullable|date',
            'meta.release_order_no' => 'nullable|string|max:60', 'meta.release_order_date' => 'nullable|date',
            'meta.import_from' => 'nullable|string|max:100', 'meta.custom_house' => 'nullable|string|max:100',
            'meta.cpc' => 'nullable|string|max:20',
            'lines.*.cd_rate' => 'nullable|numeric|min:0|max:1000', 'lines.*.rd_rate' => 'nullable|numeric|min:0|max:1000',
            'lines.*.ait_rate' => 'nullable|numeric|min:0|max:100', 'lines.*.at_rate' => 'nullable|numeric|min:0|max:100',
            'less_amount' => 'nullable|numeric|min:0', 'add_amount' => 'nullable|numeric|min:0',
            'lines' => 'required|array|min:1',
            'lines.*.item_id' => ['required', $ex('items')],
            'lines.*.description' => 'nullable|string|max:300',
            'lines.*.qty' => 'required|numeric|gt:0',
            'lines.*.rate' => 'required|numeric|min:0',
            'lines.*.discount_amount' => 'nullable|numeric|min:0',
            'lines.*.batch_no' => 'nullable|string|max:60',
            'lines.*.mfg_date' => 'nullable|date',
            'lines.*.expiry_date' => 'nullable|date',
            'lines.*.sd_rate' => 'nullable|numeric|min:0',
            'lines.*.vat_rate' => 'nullable|numeric|min:0',
            'lines.*.rebatable' => 'nullable|boolean',
        ], [], ['party_id' => $cfg['party'], 'account_ledger_id' => $cfg['account'].' ledger']);

        $data['financial_year_id'] = $yearId;
        if ($vtype !== Voucher::SALES) {
            unset($data['sales_order_id'], $data['price_level_id']);
        }
        $data['supply_type'] = ! empty($cfg['import']) ? 'import' : ($data['supply_type'] ?? 'local');
        if (empty($cfg['import'])) {
            unset($data['duty_ledger_id'], $data['meta']);
        } else {
            $data['meta'] = array_filter($data['meta'] ?? [], fn ($x) => $x !== null && $x !== '');
            if (! $data['supplier_challan_no']) {
                throw ValidationException::withMessages(['supplier_challan_no' => 'Bill of Entry number is required for an import.']);
            }
        }
        $this->ensureOpen($data['date']);

        // A credit/debit note cannot return more than the original invoice, counting earlier notes
        if (isset($cfg['against'])) {
            $orig = Voucher::with('lines')->find($data['against_id']);
            if ($orig->status === 'cancelled') {
                throw ValidationException::withMessages(['against_id' => 'The original invoice is cancelled.']);
            }
            if ((int) $orig->party_id !== (int) $data['party_id']) {
                throw ValidationException::withMessages(['party_id' => 'Party must be the same as on the original invoice.']);
            }
            if ($vtype === Voucher::DEBIT_NOTE) {
                // returning imported goods: same assessable value basis and duty rates as the Bill of Entry
                $isImport = $orig->vtype === Voucher::IMPORT;
                $data['supply_type'] = $isImport ? 'import' : 'local';
                if ($isImport) {
                    foreach ($data['lines'] as &$l) {
                        $o = $orig->lines->firstWhere('item_id', $l['item_id']);
                        if ($o) {
                            foreach (['cd_rate', 'rd_rate', 'sd_rate', 'vat_rate', 'at_rate', 'ait_rate'] as $k) $l[$k] = (float) $o->$k;
                            $l['rebatable'] = (bool) $o->rebatable;
                        }
                    }
                    unset($l);
                }
            }
            $already = \App\Models\VoucherLine::query()
                ->join('vouchers', 'vouchers.id', '=', 'voucher_lines.voucher_id')
                ->where('vouchers.against_id', $orig->id)->where('vouchers.status', '!=', 'cancelled')
                ->when($r->route('id'), fn ($q, $id) => $q->where('vouchers.id', '!=', $id))
                ->groupBy('voucher_lines.item_id')->selectRaw('voucher_lines.item_id, SUM(qty) q')->pluck('q', 'item_id');
            $want = [];
            foreach ($data['lines'] as $l) {
                $want[$l['item_id']] = ($want[$l['item_id']] ?? 0) + $l['qty'];
            }
            foreach ($want as $itemId => $q) {
                $sold = (float) $orig->lines->where('item_id', $itemId)->sum('qty');
                $left = $sold - (float) ($already[$itemId] ?? 0);
                if ($q > $left + 0.0005) {
                    $name = Item::find($itemId)->name;
                    throw ValidationException::withMessages(['lines' => $sold == 0
                        ? "{$name} is not on invoice {$orig->number}."
                        : "{$name}: only {$left} can still be returned against {$orig->number}."]);
                }
            }
        }

        $this->resolveBatches($data, $cfg, $r->route('id') ? (int) $r->route('id') : null);

        // Stock check for outgoing goods (sales, debit note)
        if ($cfg['stock'] < 0) {
            $need = [];
            foreach ($data['lines'] as $l) {
                $need[$l['item_id']] = ($need[$l['item_id']] ?? 0) + $l['qty'];
            }
            $editingId = $r->route('id');
            foreach ($need as $itemId => $qty) {
                $item = Item::find($itemId);
                if ($item->item_type === 'service') continue;
                $have = $item->stockBalance();
                if ($editingId) {  // add back what this voucher already took
                    $have -= (float) \App\Models\VoucherLine::where('voucher_id', $editingId)->where('item_id', $itemId)->sum('stock_qty');
                }
                if ($qty > $have + 0.0005 && ! $r->boolean('allow_negative')) {
                    throw ValidationException::withMessages(['lines' => "Not enough stock for {$item->name}: available {$have}, needed {$qty}."]);
                }
            }
        }

        return $data;
    }

    /**
     * Batches: required on items that maintain batches. Goods coming in (purchase, import, sales return) may name a
     * new batch, which is created with its dates; goods going out must use an existing, not suspended, not expired
     * batch with enough quantity in it.
     */
    private function resolveBatches(array &$data, array $cfg, ?int $voucherId): void
    {
        $date = $data['date'];
        $need = [];
        foreach ($data['lines'] as $i => &$l) {
            $item = Item::find($l['item_id']);
            $no = trim((string) ($l['batch_no'] ?? ''));
            $l['batch_id'] = null;
            if ($item->item_type === 'service') continue;
            if ($no === '') {
                if ($item->maintain_batch) throw ValidationException::withMessages(["lines.$i.batch_no" => "{$item->name} keeps batches: enter the batch no."]);
                continue;
            }
            $b = \App\Models\Batch::where('item_id', $item->id)->where('batch_no', $no)->first();
            if ($cfg['stock'] > 0) {
                if (! $b) {
                    $b = new \App\Models\Batch(['item_id' => $item->id, 'batch_no' => $no, 'mfg_date' => $l['mfg_date'] ?? null, 'expiry_date' => $l['expiry_date'] ?? null]);
                    $b->save();
                } elseif (empty($b->expiry_date) && ! empty($l['expiry_date'])) {
                    $b->fill(['expiry_date' => $l['expiry_date'], 'mfg_date' => $b->mfg_date ?? ($l['mfg_date'] ?? null)])->save();
                }
            } else {
                if (! $b) throw ValidationException::withMessages(["lines.$i.batch_no" => "Batch {$no} of {$item->name} does not exist."]);
                if ($b->status === 'suspended') throw ValidationException::withMessages(["lines.$i.batch_no" => "Batch {$no} is suspended."]);
                if ($b->expiry_date && $b->expiry_date->toDateString() < $date) {
                    throw ValidationException::withMessages(["lines.$i.batch_no" => "Batch {$no} expired on ".$b->expiry_date->format('d/m/Y').'.']);
                }
                $need[$b->id] = ($need[$b->id] ?? 0) + (float) $l['qty'];
            }
            $l['batch_id'] = $b->id;
        }
        unset($l);
        foreach ($need as $bid => $q) {
            $b = \App\Models\Batch::with('item:id,name')->find($bid);
            $have = $b->stock($voucherId);
            if ($q > $have + 0.0005) {
                throw ValidationException::withMessages(['lines' => sprintf('Batch %s of %s holds only %s.', $b->batch_no, $b->item->name, rtrim(rtrim(number_format($have, 3, '.', ''), '0'), '.'))]);
            }
        }
    }

    /** No changes inside a month whose VAT return (Mushak-9.1) is submitted. */
    protected function ensureOpen($date): void
    {
        if (\App\Models\VatReturn::isLocked((string) $date)) {
            throw ValidationException::withMessages(['date' => 'The VAT return for this month is submitted, so the month is locked. Prepare an amended return to unlock it.']);
        }
    }

    /** An invoice made from a sales order: same customer, approved order, items on it, not over the pending qty. */
    protected function checkOrder(array &$data, ?int $voucherId = null): void
    {
        if (! array_key_exists('sales_order_id', $data)) return;
        if (empty($data['sales_order_id'])) { $data['sales_order_id'] = null; return; }
        $o = SalesOrder::with('lines.item:id,name')->findOrFail($data['sales_order_id']);
        $keep = $voucherId && (int) Voucher::whereKey($voucherId)->value('sales_order_id') === (int) $o->id;
        if ($o->status !== 'approved' && ! ($keep && $o->status === 'closed')) {
            throw ValidationException::withMessages(['sales_order_id' => "Sales order {$o->number} is {$o->status}; only an approved order can be invoiced."]);
        }
        if ((int) $o->party_id !== (int) $data['party_id']) {
            throw ValidationException::withMessages(['party_id' => "Customer must be the same as on sales order {$o->number}."]);
        }
        $done = $o->invoicedByItem($voucherId);
        $ordered = $o->lines->groupBy('item_id')->map(fn ($g) => $g->sum('qty'));
        $want = [];
        foreach ($data['lines'] as $i => $l) {
            if (! isset($ordered[$l['item_id']])) {
                throw ValidationException::withMessages(["lines.$i.item_id" => "This item is not on sales order {$o->number}."]);
            }
            $want[$l['item_id']] = ($want[$l['item_id']] ?? 0) + (float) $l['qty'];
        }
        foreach ($want as $itemId => $q) {
            $left = (float) $ordered[$itemId] - ($done[$itemId] ?? 0);
            if ($q > $left + 0.0005) {
                $name = $o->lines->firstWhere('item_id', $itemId)->item->name;
                throw ValidationException::withMessages(['lines' => sprintf('%s: only %s is still pending on %s.', $name, rtrim(rtrim(number_format($left, 3, '.', ''), '0'), '.'), $o->number)]);
            }
        }
    }

    public function store(Request $r, string $slug)
    {
        if ($a = $this->accounts($slug)) return $a->store($r, $slug);
        $vtype = $this->type($slug);
        $data = $this->validated($r, $vtype, $this->yearId($r));
        $this->checkOrder($data);
        $lines = $data['lines'];
        unset($data['lines']);
        $v = VoucherService::save(null, $vtype, $data, $lines, $r->user()->id);

        return response()->json($v, 201);
    }

    public function update(Request $r, string $slug, int $id)
    {
        if ($a = $this->accounts($slug)) return $a->update($r, $slug, $id);
        $vtype = $this->type($slug);
        $v = Voucher::where('vtype', $vtype)->findOrFail($id);
        if ($v->status !== 'draft') {
            return response()->json(['message' => 'Only draft vouchers can be edited.'], 422);
        }
        $this->ensureOpen($v->date->toDateString());
        $data = $this->validated($r, $vtype, $v->financial_year_id);
        $this->checkOrder($data, $v->id);
        $lines = $data['lines'];
        unset($data['lines'], $data['financial_year_id']);

        return VoucherService::save($v, $vtype, $data, $lines, $r->user()->id);
    }

    public function approve(Request $r, string $slug, int $id)
    {
        $v = Voucher::where('vtype', $this->type($slug))->findOrFail($id);
        if ($v->status !== 'draft') {
            return response()->json(['message' => 'Only draft vouchers can be approved.'], 422);
        }
        $this->ensureOpen($v->date->toDateString());
        $v->status = 'approved';
        $v->approved_by = $r->user()->id;
        $v->save();

        return $v;
    }

    public function cancel(Request $r, string $slug, int $id)
    {
        $v = Voucher::where('vtype', $this->type($slug))->findOrFail($id);
        if ($v->status === 'cancelled') {
            return $v;
        }
        $this->ensureOpen($v->date->toDateString());
        $paidAgainst = \App\Models\AccountLine::where('against_id', $v->id)
            ->whereHas('voucher', fn ($q) => $q->where('status', '!=', 'cancelled'))->exists();
        if ($paidAgainst) {
            return response()->json(['message' => 'Cancel the payments/receipts made against this bill first.'], 422);
        }
        if (\App\Models\VdsRefund::where('voucher_id', $v->id)->where('status', 'active')->exists()) {
            return response()->json(['message' => 'This journal belongs to a VDS refund. Cancel the refund from VDS Refunds.'], 422);
        }
        if (\App\Models\VdsRefund::where('source_voucher_id', $v->id)->where('status', 'active')->exists()) {
            return response()->json(['message' => 'A VDS refund is recorded against this voucher. Cancel the refund first.'], 422);
        }
        if (\App\Models\DepreciationRun::where('voucher_id', $v->id)->where('status', 'posted')->exists()) {
            return response()->json(['message' => 'This journal belongs to a depreciation run. Cancel the run from Fixed Assets.'], 422);
        }
        if (\App\Models\TreasuryChallan::where('voucher_id', $v->id)->exists()) {
            return response()->json(['message' => 'This voucher belongs to a treasury challan (TR-6). Cancel it from the Treasury Challan screen.'], 422);
        }
        if (\App\Models\TreasuryChallanItem::where('voucher_id', $v->id)->whereHas('challan', fn ($q) => $q->active())->exists()) {
            return response()->json(['message' => 'The VDS of this voucher is deposited by a treasury challan (TR-6). Cancel that challan first.'], 422);
        }
        if (\App\Models\VdsCertificateLine::where('voucher_id', $v->id)->whereHas('certificate', fn ($q) => $q->where('status', 'active'))->exists()) {
            return response()->json(['message' => 'This voucher is on a VDS certificate (Mushak-6.6). Cancel the certificate first.'], 422);
        }
        if ($v->returns()->where('status', '!=', 'cancelled')->exists()) {
            return response()->json(['message' => 'Cancel the credit/debit notes against this invoice first.'], 422);
        }
        $v->status = 'cancelled';
        $v->save();
        // a cancelled voucher has no stock or accounting effect
        $v->lines()->update(['stock_qty' => 0]);
        VoucherService::post($v);

        return $v;
    }
}
