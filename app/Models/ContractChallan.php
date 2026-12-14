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

    /** Issued by us (printed as Mushak-6.4) or received from the other side of the contract (their challan recorded). */
    public const DIRECTIONS = [
        'send' => 'Inputs sent to contract manufacturer',
        'receive_back' => 'Produced goods received back from contract manufacturer',
        'receive' => 'Inputs received from owner of the goods',
        'return' => 'Produced goods returned to owner',
    ];

    /** Challans we receive: the other party issued the Mushak-6.4, we record its number. */
    public const RECEIVED = ['receive', 'receive_back'];

    /** We own the goods (the other party manufactures for us) for these directions; otherwise we are the manufacturer. */
    public const AS_OWNER = ['send', 'receive_back'];

    /** Directions that move inputs (raw materials); the rest move produced goods. */
    public const INPUTS = ['send', 'receive'];

    public function isReceived(): bool
    {
        return in_array($this->direction, self::RECEIVED, true);
    }

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by'];
    protected $casts = ['date' => 'date:Y-m-d', 'contract_date' => 'date:Y-m-d', 'party_challan_date' => 'date:Y-m-d', 'total_qty' => 'decimal:3', 'total_value' => 'decimal:2'];

    public function lines(): HasMany { return $this->hasMany(ContractChallanLine::class)->orderBy('sl'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
