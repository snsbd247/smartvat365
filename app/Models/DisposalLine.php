<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DisposalLine extends Model
{
    public $timestamps = false;
    protected $guarded = ['id'];
    protected $casts = ['qty' => 'decimal:3', 'rate' => 'decimal:2', 'value' => 'decimal:2', 'vat_rate' => 'decimal:2', 'vat_amount' => 'decimal:2', 'recovery_amount' => 'decimal:2'];

    public function item(): BelongsTo { return $this->belongsTo(Item::class); }
}
