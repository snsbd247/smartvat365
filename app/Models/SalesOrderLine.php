<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SalesOrderLine extends Model
{
    public $timestamps = false;
    protected $guarded = ['id'];
    protected $casts = ['qty' => 'decimal:3', 'rate' => 'decimal:2', 'sd_rate' => 'decimal:2', 'vat_rate' => 'decimal:2',
        'value' => 'decimal:2', 'sd_amount' => 'decimal:2', 'vat_amount' => 'decimal:2', 'amount' => 'decimal:2'];

    public function item(): BelongsTo { return $this->belongsTo(Item::class); }
}
