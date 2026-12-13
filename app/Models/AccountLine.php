<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AccountLine extends Model
{
    protected $guarded = ['id'];
    protected $casts = ['debit' => 'decimal:2', 'credit' => 'decimal:2'];

    public function voucher(): BelongsTo { return $this->belongsTo(Voucher::class); }
    public function ledger(): BelongsTo { return $this->belongsTo(Ledger::class); }
    public function against(): BelongsTo { return $this->belongsTo(Voucher::class, 'against_id'); }
}
