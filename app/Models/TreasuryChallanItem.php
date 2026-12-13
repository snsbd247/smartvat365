<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TreasuryChallanItem extends Model
{
    public $timestamps = false;
    protected $guarded = ['id'];
    protected $casts = ['amount' => 'decimal:2'];

    public function challan(): BelongsTo { return $this->belongsTo(TreasuryChallan::class, 'treasury_challan_id'); }
    public function voucher(): BelongsTo { return $this->belongsTo(Voucher::class); }
}
