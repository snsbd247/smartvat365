<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** T.R. Form No. 6. Status comes from its payment voucher (draft / approved / cancelled). */
class TreasuryChallan extends Model
{
    use CompanyScoped;

    /** purpose => [label, Mushak-9.1 note (part 9) or null, default liability ledger system_key] */
    public const PURPOSES = [
        'vat' => ['VAT', 58, 'vat_output'],
        'sd' => ['Supplementary Duty (SD)', 59, 'sd_payable'],
        'vds' => ['VAT Deducted at Source (VDS)', null, 'vds_payable'],
        'excise' => ['Excise Duty', 60, null],
        'dev_surcharge' => ['Development Surcharge', 61, null],
        'ict_surcharge' => ['ICT Development Surcharge', 62, null],
        'health_surcharge' => ['Health Care Surcharge', 63, null],
        'env_surcharge' => ['Environmental Protection Surcharge', 64, null],
        'other' => ['Interest / Fine on VAT', 58, null],
    ];

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'voucher_id', 'created_by'];
    protected $casts = ['date' => 'date:Y-m-d', 'cheque_date' => 'date:Y-m-d', 'amount' => 'decimal:2'];
    protected $appends = ['status'];

    public function voucher(): BelongsTo { return $this->belongsTo(Voucher::class); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function debitLedger(): BelongsTo { return $this->belongsTo(Ledger::class, 'debit_ledger_id'); }
    public function bankLedger(): BelongsTo { return $this->belongsTo(Ledger::class, 'bank_ledger_id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
    public function items(): HasMany { return $this->hasMany(TreasuryChallanItem::class); }

    public function getStatusAttribute(): ?string
    {
        return $this->voucher?->status;
    }

    public function scopeActive($q)
    {
        return $q->whereHas('voucher', fn ($v) => $v->where('status', '!=', 'cancelled'));
    }
}
