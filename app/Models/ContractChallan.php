<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Mushak-6.4 contract manufacturing challan. */
class ContractChallan extends Model
{
    use CompanyScoped;

    public const DIRECTIONS = [
        'send' => 'Inputs sent to contract manufacturer',
        'return' => 'Produced goods returned to owner',
    ];

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by'];
    protected $casts = ['date' => 'date:Y-m-d', 'contract_date' => 'date:Y-m-d', 'total_qty' => 'decimal:3', 'total_value' => 'decimal:2'];

    public function lines(): HasMany { return $this->hasMany(ContractChallanLine::class)->orderBy('sl'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
