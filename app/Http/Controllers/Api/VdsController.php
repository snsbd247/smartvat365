<?php

namespace App\Http\Controllers\Api;

use App\Models\FinancialYear;
use App\Models\Ledger;
use App\Models\VdsCertificate;
use App\Services\VdsService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** VDS register and Mushak-6.6 certificates (issued to suppliers / received from customers). */
class VdsController extends VoucherController
{
    public function vdsRegister(Request $r)
    {
        $f = $r->validate([
            'direction' => 'required|in:issued,received', 'from' => 'nullable|date', 'to' => 'nullable|date',
            'party_id' => 'nullable|integer', 'pending' => 'nullable|in:deposit,certificate',
        ]);
        $rows = VdsService::register($f['direction'], $f);
        if (($f['pending'] ?? null) === 'deposit') $rows = $rows->whereNull('deposit')->values();
        if (($f['pending'] ?? null) === 'certificate') $rows = $rows->whereNull('certificate')->values();

        return $rows;
    }

    public function certificates(Request $r)
    {
        $d = $r->validate(['direction' => 'required|in:issued,received']);
        $q = VdsCertificate::with('party:id,name,bin')->withCount('lines')->where('direction', $d['direction'])
            ->where('financial_year_id', $this->yearId($r));
        if ($r->filled('from')) $q->where('date', '>=', $r->query('from'));
        if ($r->filled('to')) $q->where('date', '<=', $r->query('to'));
        if ($s = trim((string) $r->query('q'))) {
            $q->where(fn ($w) => $w->where('number', 'like', "%$s%")->orWhereHas('party', fn ($p) => $p->where('name', 'like', "%$s%")));
        }

        return $q->orderByDesc('date')->orderByDesc('id')->limit(500)->get();
    }

    public function certificate(int $id)
    {
        $c = VdsCertificate::with(['party', 'branch', 'company', 'creator:id,name', 'lines.voucher:id,number,date'])->findOrFail($id);
        // deposit (TR-6) of each deduction, printed on the certificate
        $reg = $c->direction === 'issued'
            ? VdsService::register('issued', ['ids' => $c->lines->pluck('voucher_id')->all()])->keyBy('voucher_id') : collect();
        $out = $c->toArray();
        foreach ($out['lines'] as &$l) {
            $l['deposit'] = $reg[$l['voucher_id']]['deposit'] ?? null;
        }

        return $out;
    }

    public function storeCertificate(Request $r)
    {
        $cid = $r->user()->company_id;
        $fy = FinancialYear::findOrFail($this->yearId($r));
        $d = $r->validate([
            'direction' => 'required|in:issued,received',
            'date' => ['required', 'date', 'after_or_equal:'.$fy->start_date->toDateString(), 'before_or_equal:'.$fy->end_date->toDateString()],
            'branch_id' => ['required', Rule::exists('branches', 'id')->where('company_id', $cid)],
            'party_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)],
            'number' => 'required_if:direction,received|nullable|string|max:60',
            'note' => 'nullable|string|max:500',
            'voucher_ids' => 'required|array|min:1|max:300', 'voucher_ids.*' => 'integer',
        ]);
        $party = Ledger::find($d['party_id']);
        $want = $d['direction'] === 'issued' ? 'supplier' : 'customer';
        if ($party->kind !== $want) {
            throw ValidationException::withMessages(['party_id' => "Choose a $want."]);
        }
        if ($d['direction'] === 'received' && VdsCertificate::where('direction', 'received')->where('party_id', $party->id)
            ->where('number', $d['number'])->where('status', 'active')->exists()) {
            throw ValidationException::withMessages(['number' => 'This certificate from the customer is already recorded.']);
        }

        $rows = VdsService::register($d['direction'], ['ids' => $d['voucher_ids']])->keyBy('voucher_id');
        $lines = [];
        foreach (array_values(array_unique($d['voucher_ids'])) as $i => $vid) {
            $row = $rows[$vid] ?? null;
            if (! $row) throw ValidationException::withMessages(['voucher_ids' => 'A selected voucher has no VDS line.']);
            if ((int) $row['party_id'] !== $party->id) throw ValidationException::withMessages(['voucher_ids' => "{$row['number']} is not for {$party->name}."]);
            if ($row['status'] !== 'approved') throw ValidationException::withMessages(['voucher_ids' => "{$row['number']} is not approved yet."]);
            if ($row['certificate']) throw ValidationException::withMessages(['voucher_ids' => "{$row['number']} is already on certificate {$row['certificate']['number']}."]);
            if ($d['direction'] === 'issued' && ! $row['deposit']) {
                throw ValidationException::withMessages(['voucher_ids' => "Deposit the VDS of {$row['number']} to the treasury (TR-6) before issuing the certificate."]);
            }
            $lines[] = ['sl' => $i + 1, 'voucher_id' => $vid, 'bill_id' => $row['bill_id'], 'bill_no' => $row['bill_no'],
                'bill_date' => $row['bill_date'], 'bill_value' => $row['bill_value'] ?? 0, 'bill_vat' => $row['bill_vat'] ?? 0, 'vds_amount' => $row['vds']];
        }

        $c = DB::transaction(function () use ($r, $d, $fy, $lines) {
            $c = new VdsCertificate(collect($d)->except('voucher_ids')->all());
            $c->financial_year_id = $fy->id;
            if ($d['direction'] === 'issued') {
                $last = VdsCertificate::where('direction', 'issued')->where('financial_year_id', $fy->id)->lockForUpdate()->max('serial');
                $c->serial = ($last ?? 0) + 1;
                $c->number = sprintf('VDS#%06d/%s', $c->serial, $fy->code);
            }
            $c->total_vds = round(array_sum(array_column($lines, 'vds_amount')), 2);
            $c->created_by = $r->user()->id;
            $c->save();
            $c->lines()->createMany($lines);

            return $c;
        });

        return response()->json($this->certificate($c->id), 201);
    }

    public function cancelCertificate(Request $r, int $id)
    {
        $c = VdsCertificate::findOrFail($id);
        $c->status = 'cancelled';
        $c->cancelled_by = $r->user()->id;
        $c->save();

        return $this->certificate($id);
    }
}
