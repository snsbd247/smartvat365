<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Ledger extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'system_key'];
    protected $casts = [
        'opening_balance' => 'decimal:2', 'credit_limit' => 'decimal:2',
        'opening_is_debit' => 'boolean', 'is_active' => 'boolean',
    ];

    public function group(): BelongsTo { return $this->belongsTo(AccountGroup::class, 'account_group_id'); }
    public function entries(): HasMany { return $this->hasMany(LedgerEntry::class); }

    /** Debit positive, credit negative. */
    public function openingSigned(): float
    {
        return (float) $this->opening_balance * ($this->opening_is_debit ? 1 : -1);
    }

    public static function system(string $key): self
    {
        return static::where('system_key', $key)->firstOrFail();
    }
}
