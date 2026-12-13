<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductionLine extends Model
{
    public $timestamps = false;
    protected $guarded = ['id'];
    protected $casts = ['qty' => 'decimal:4', 'rate' => 'decimal:2', 'amount' => 'decimal:2'];

    public function item(): BelongsTo { return $this->belongsTo(Item::class); }
}
