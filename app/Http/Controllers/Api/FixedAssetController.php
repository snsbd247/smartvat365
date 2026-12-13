<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DepreciationRun;
use App\Models\FinancialYear;
use App\Models\FixedAsset;
use App\Models\Ledger;
use App\Models\Voucher;
use App\Services\AccountVoucherService;
use App\Services\VoucherService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Fixed asset register and depreciation runs. A run charges every asset for a period and posts one journal:
 * Dr Depreciation, Cr Accumulated Depreciation. The asset's cost itself is booked by the user's purchase / payment.
 */
class FixedAssetController extends Controller
{
    /** Register as on a date: cost, depreciation to date, written-down value. */
    public function index(Request $r)
    {
        $asOn = $r->validate(['as_on' => 'nullable|date'])['as_on'] ?? now()->toDateString();

        return FixedAsset::with('ledger:id,name', 'branch:id,name')->orderBy('code')->get()->map(fn ($a) => $a->toArray() + [
            'depreciation' => $dep = $a->depreciationTo($asOn), 'wdv' => round((float) $a->cost - $dep, 2),
        ]);
    }

    private function validated(Request $r, ?int $id = null): array
    {
        $cid = $r->user()->company_id;

        return $r->validate([
            'code' => ['required', 'string', 'max:40', Rule::unique('fixed_assets', 'code')->where('company_id', $cid)->ignore($id)],
            'name' => 'required|string|max:200',
            'category' => 'nullable|string|max:100',
            'branch_id' => ['nullable', Rule::exists('branches', 'id')->where('company_id', $cid)],
            'asset_ledger_id' => ['nullable', Rule::exists('ledgers', 'id')->where('company_id', $cid)],
            'purchase_date' => 'required|date',
            'cost' => 'required|numeric|gt:0',
            'salvage_value' => 'nullable|numeric|min:0|lt:cost',
            'method' => 'required|in:straight_line,reducing_balance',
            'rate_pct' => 'required|numeric|gt:0|max:100',
            'opening_depreciation' => 'nullable|numeric|min:0|lt:cost',
            'disposal_date' => 'nullable|date|after_or_equal:purchase_date',
            'remarks' => 'nullable|string|max:255',
        ]);
    }

    public function store(Request $r)
    {
        $a = new FixedAsset($this->validated($r));
        $a->save();

        return response()->json($a, 201);
    }

    public function update(Request $r, int $id)
    {
        $a = FixedAsset::findOrFail($id);
        $d = $this->validated($r, $id);
        $used = \App\Models\DepreciationLine::where('fixed_asset_id', $id)->whereHas('run', fn ($q) => $q->where('status', 'posted'))->exists();
        if ($used) {
            $norm = fn ($k, $x) => $k === 'purchase_date' ? substr((string) $x, 0, 10) : ($k === 'method' ? (string) $x : round((float) $x, 2));
            foreach (['cost', 'purchase_date', 'method', 'rate_pct', 'salvage_value', 'opening_depreciation'] as $k) {
                $old = $k === 'purchase_date' ? $a->purchase_date->toDateString() : $a->$k;
                if ($norm($k, $d[$k] ?? 0) !== $norm($k, $old ?? 0)) {
                    throw ValidationException::withMessages([$k => 'Depreciation is posted for this asset; cancel those runs before changing its cost, date, method or rate.']);
                }
            }
        }
        $a->fill($d)->save();

        return $a;
    }

    public function destroy(int $id)
    {
        $a = FixedAsset::findOrFail($id);
        abort_if(\App\Models\DepreciationLine::where('fixed_asset_id', $id)->exists(), 422, 'Depreciation was run for this asset; set a disposal date instead of deleting it.');
        $a->delete();

        return response()->noContent();
    }

    /** What a run for the period would charge, asset by asset. */
    private function compute(string $from, string $to): array
    {
        $rows = [];
        foreach (FixedAsset::orderBy('code')->get() as $a) {
            $c = $a->chargeFor($from, $to, $a->depreciationTo(\Illuminate\Support\Carbon::parse($from)->subDay()->toDateString()));
            if ($c['amount'] > 0) $rows[] = ['fixed_asset_id' => $a->id, 'code' => $a->code, 'name' => $a->name, 'opening_wdv' => $c['wdv'], 'days' => $c['days'], 'amount' => $c['amount']];
        }

        return $rows;
    }

    private function period(Request $r): array
    {
        $d = $r->validate(['period_from' => 'required|date', 'period_to' => 'required|date|after_or_equal:period_from']);
        $overlap = DepreciationRun::where('status', 'posted')->where('period_from', '<=', $d['period_to'])->where('period_to', '>=', $d['period_from'])->first();
        if ($overlap) {
            throw ValidationException::withMessages(['period_from' => "Depreciation for this period is already posted in {$overlap->number} ({$overlap->period_from->format('d/m/Y')} - {$overlap->period_to->format('d/m/Y')})."]);
        }

        return [$d['period_from'], $d['period_to']];
    }

    public function preview(Request $r)
    {
        [$from, $to] = $this->period($r);
        $rows = $this->compute($from, $to);

        return ['rows' => $rows, 'total' => round(array_sum(array_column($rows, 'amount')), 2)];
    }

    public function runs()
    {
        return DepreciationRun::with('voucher:id,number')->orderByDesc('period_to')->orderByDesc('id')->get();
    }

    public function showRun(int $id)
    {
        return DepreciationRun::with('lines.asset:id,code,name,category', 'voucher:id,number,status')->findOrFail($id);
    }

    public function post(Request $r)
    {
        [$from, $to] = $this->period($r);
        $date = $to;
        if (\App\Models\VatReturn::isLocked($date)) throw ValidationException::withMessages(['period_to' => 'The VAT return for that month is submitted, so the month is locked.']);
        $fy = FinancialYear::where('start_date', '<=', $date)->where('end_date', '>=', $date)->first();
        if (! $fy) throw ValidationException::withMessages(['period_to' => 'No fiscal year covers the end of this period.']);
        $rows = $this->compute($from, $to);
        abort_if(! $rows, 422, 'Nothing to depreciate in this period.');
        $total = round(array_sum(array_column($rows, 'amount')), 2);

        $run = DB::transaction(function () use ($r, $from, $to, $date, $fy, $rows, $total) {
            $branch = \App\Models\Branch::orderByDesc('is_head_office')->orderBy('id')->value('id');
            $v = AccountVoucherService::save(null, Voucher::JOURNAL, [
                'date' => $date, 'branch_id' => $branch, 'financial_year_id' => $fy->id,
                'narration' => 'Depreciation of fixed assets for '.date('d/m/Y', strtotime($from)).' - '.date('d/m/Y', strtotime($to)),
            ], [
                ['ledger_id' => Ledger::system('depreciation')->id, 'debit' => $total, 'credit' => 0],
                ['ledger_id' => Ledger::system('accum_depreciation')->id, 'debit' => 0, 'credit' => $total],
            ], $r->user()->id);
            $v->status = 'approved';
            $v->approved_by = $r->user()->id;
            $v->save();

            $run = new DepreciationRun(['date' => $date, 'period_from' => $from, 'period_to' => $to, 'total' => $total, 'voucher_id' => $v->id]);
            $run->financial_year_id = $fy->id;
            $last = DepreciationRun::where('financial_year_id', $fy->id)->lockForUpdate()->max('serial');
            $run->serial = ($last ?? 0) + 1;
            $run->number = sprintf('DP#%06d/%s', $run->serial, $fy->code);
            $run->status = 'posted';
            $run->created_by = $r->user()->id;
            $run->save();
            foreach ($rows as $x) $run->lines()->create(collect($x)->only(['fixed_asset_id', 'opening_wdv', 'days', 'amount'])->all());

            return $run;
        });

        return response()->json($this->showRun($run->id), 201);
    }

    /** Cancel a run (and its journal). Only the latest posted run, so later charges stay correct. */
    public function cancelRun(int $id)
    {
        $run = DepreciationRun::with('voucher')->findOrFail($id);
        abort_if($run->status !== 'posted', 422, 'Already cancelled.');
        $later = DepreciationRun::where('status', 'posted')->where('period_from', '>', $run->period_to)->exists();
        abort_if($later, 422, 'Cancel the later depreciation runs first.');
        abort_if(\App\Models\VatReturn::isLocked($run->date->toDateString()), 422, 'The VAT return for that month is submitted, so the month is locked.');
        DB::transaction(function () use ($run) {
            if ($run->voucher) {
                $run->voucher->status = 'cancelled';
                $run->voucher->save();
                VoucherService::post($run->voucher);
            }
            $run->status = 'cancelled';
            $run->save();
        });

        return $this->showRun($id);
    }
}
