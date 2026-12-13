<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

class FixedAsset extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = [
        'purchase_date' => 'date:Y-m-d', 'disposal_date' => 'date:Y-m-d', 'cost' => 'decimal:2', 'salvage_value' => 'decimal:2',
        'rate_pct' => 'decimal:2', 'opening_depreciation' => 'decimal:2',
    ];

    public function ledger(): BelongsTo { return $this->belongsTo(Ledger::class, 'asset_ledger_id'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }

    /** Depreciation charged up to a date (opening + posted runs ending on or before it). */
    public function depreciationTo(?string $date = null): float
    {
        $posted = DepreciationLine::join('depreciation_runs as r', 'r.id', '=', 'depreciation_lines.depreciation_run_id')
            ->where('r.status', 'posted')->where('depreciation_lines.fixed_asset_id', $this->id)
            ->when($date, fn ($q) => $q->where('r.period_to', '<=', $date))->sum('depreciation_lines.amount');

        return round((float) $this->opening_depreciation + (float) $posted, 2);
    }

    /**
     * Depreciation for a period: days in use inside it / 365 x the yearly charge. Straight line on (cost - salvage),
     * reducing balance on the written-down value at the start; never below the salvage value.
     */
    public function chargeFor(string $from, string $to, float $charged): array
    {
        $start = max($from, $this->purchase_date->toDateString());
        $end = $this->disposal_date ? min($to, $this->disposal_date->toDateString()) : $to;
        $wdv = round((float) $this->cost - $charged, 2);
        if ($end < $start) return ['days' => 0, 'amount' => 0.0, 'wdv' => $wdv];
        $days = Carbon::parse($start)->diffInDays(Carbon::parse($end)) + 1;
        $base = $this->method === 'reducing_balance' ? $wdv : (float) $this->cost - (float) $this->salvage_value;
        $amount = round($base * (float) $this->rate_pct / 100 * $days / 365, 2);
        $room = max(0, $wdv - (float) $this->salvage_value);

        return ['days' => (int) $days, 'amount' => min($amount, round($room, 2)), 'wdv' => $wdv];
    }
}
