<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Mushak-6.6 VAT deduction at source certificate. */
class VdsCertificate extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'serial', 'status', 'created_by', 'cancelled_by'];
    protected $casts = ['date' => 'date:Y-m-d', 'total_vds' => 'decimal:2'];

    public function party(): BelongsTo { return $this->belongsTo(Ledger::class, 'party_id'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
    public function lines(): HasMany { return $this->hasMany(VdsCertificateLine::class)->orderBy('sl'); }
}
