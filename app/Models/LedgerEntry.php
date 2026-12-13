<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LedgerEntry extends Model
{
    use CompanyScoped;

    protected $guarded = ['id'];
    protected $casts = ['date' => 'date:Y-m-d', 'debit' => 'decimal:2', 'credit' => 'decimal:2'];

    public function ledger(): BelongsTo { return $this->belongsTo(Ledger::class); }
    public function voucher(): BelongsTo { return $this->belongsTo(Voucher::class); }
}
