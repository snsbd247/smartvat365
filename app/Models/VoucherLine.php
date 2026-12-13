<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VoucherLine extends Model
{
    protected $guarded = ['id'];
    protected $casts = [
        'qty' => 'decimal:3', 'rate' => 'decimal:4', 'amount' => 'decimal:2', 'discount_amount' => 'decimal:2',
        'base_amount' => 'decimal:2', 'sd_rate' => 'decimal:2', 'sd_amount' => 'decimal:2',
        'vat_rate' => 'decimal:2', 'vat_amount' => 'decimal:2', 'rebatable' => 'boolean',
        'rebate_amount' => 'decimal:2', 'net_amount' => 'decimal:2', 'stock_qty' => 'decimal:3',
    ];

    public function voucher(): BelongsTo { return $this->belongsTo(Voucher::class); }
    public function item(): BelongsTo { return $this->belongsTo(Item::class); }
    public function batch(): BelongsTo { return $this->belongsTo(Batch::class); }
}
