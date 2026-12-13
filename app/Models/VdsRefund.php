<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Excess VDS given back. issued: we deducted too much from a supplier and repay it (Dr VDS Payable, Cr Supplier;
 * Mushak-9.1 note 32). received: a customer repays what it deducted too much from us (Dr Customer, Cr VDS Receivable; note 27).
 */
class VdsRefund extends Model
{
    use CompanyScoped;

    public const NOTE = ['issued' => 32, 'received' => 27];

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by', 'voucher_id'];
    protected $casts = ['date' => 'date:Y-m-d', 'amount' => 'decimal:2'];

    public function source(): BelongsTo { return $this->belongsTo(Voucher::class, 'source_voucher_id'); }
    public function voucher(): BelongsTo { return $this->belongsTo(Voucher::class); }
    public function party(): BelongsTo { return $this->belongsTo(Ledger::class, 'party_id'); }

    /** Already refunded against a VDS deduction voucher. */
    public static function refunded(int $sourceId, ?int $except = null): float
    {
        return round((float) static::where('source_voucher_id', $sourceId)->where('status', 'active')
            ->when($except, fn ($q) => $q->whereKeyNot($except))->sum('amount'), 2);
    }
}
