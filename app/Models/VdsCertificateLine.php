<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VdsCertificateLine extends Model
{
    public $timestamps = false;
    protected $guarded = ['id'];
    protected $casts = ['bill_date' => 'date:Y-m-d', 'bill_value' => 'decimal:2', 'bill_vat' => 'decimal:2', 'vds_amount' => 'decimal:2'];

    public function certificate(): BelongsTo { return $this->belongsTo(VdsCertificate::class, 'vds_certificate_id'); }
    public function voucher(): BelongsTo { return $this->belongsTo(Voucher::class); }
    public function bill(): BelongsTo { return $this->belongsTo(Voucher::class, 'bill_id'); }
}
