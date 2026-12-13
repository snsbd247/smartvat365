<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VatReturn extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'status', 'created_by', 'submitted_by', 'submitted_at'];
    protected $casts = [
        'trader_option' => 'boolean', 'any_activity' => 'boolean', 'refund_requested' => 'boolean',
        'submission_date' => 'date:Y-m-d', 'submitted_at' => 'datetime',
        'manual' => 'array', 'challans' => 'array', 'declaration' => 'array', 'notes' => 'array',
        'vat_payable' => 'decimal:2', 'sd_payable' => 'decimal:2',
    ];

    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
    public function submitter(): BelongsTo { return $this->belongsTo(User::class, 'submitted_by'); }

    /** Latest revision of a month, or null. */
    public static function latestFor(int $year, int $month): ?self
    {
        return self::where('period_year', $year)->where('period_month', $month)->orderByDesc('revision')->first();
    }

    /** A month is locked while its latest return is submitted (open an amended return to unlock). */
    public static function isLocked(string $date): bool
    {
        $d = \Illuminate\Support\Carbon::parse($date);

        return self::latestFor($d->year, $d->month)?->status === 'submitted';
    }
}
