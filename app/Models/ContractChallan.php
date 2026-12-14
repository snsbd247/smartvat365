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
        'return_inputs' => 'Unused inputs returned to owner',
    ];

    /** Stock effect of an approved challan that names a store (location): + in, - out. */
    public const STOCK_SIGN = ['send' => -1, 'receive_back' => 1, 'receive' => 1, 'return' => -1, 'return_inputs' => -1];

    /** Challans we receive: the other party issued the Mushak-6.4, we record its number. */
    public const RECEIVED = ['receive', 'receive_back'];

    /** We own the goods (the other party manufactures for us) for these directions; otherwise we are the manufacturer. */
    public const AS_OWNER = ['send', 'receive_back'];

    /** Directions that move inputs (raw materials); the rest move produced goods. */
    public const INPUTS = ['send', 'receive', 'return_inputs'];

    public function isReceived(): bool
    {
        return in_array($this->direction, self::RECEIVED, true);
    }

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by'];
    protected $casts = ['date' => 'date:Y-m-d', 'contract_date' => 'date:Y-m-d', 'party_challan_date' => 'date:Y-m-d', 'total_qty' => 'decimal:3', 'total_value' => 'decimal:2'];

    /**
     * Stock movements of approved challans that name a store, as one query (cm.*): id, number, date, location_id,
     * item_id, qty (+ in / - out) and value. Goods of the owner held by the contract manufacturer move like any stock.
     */
    public static function stockMovements()
    {
        $case = 'CASE c.direction '.collect(self::STOCK_SIGN)->map(fn ($s, $d) => "WHEN '{$d}' THEN {$s}")->implode(' ').' ELSE 0 END';

        return \Illuminate\Support\Facades\DB::query()->fromSub(
            \Illuminate\Support\Facades\DB::table('contract_challan_lines as l')->join('contract_challans as c', 'c.id', '=', 'l.contract_challan_id')
                ->where('c.company_id', auth()->user()->company_id)->where('c.status', 'approved')->whereNotNull('c.location_id')
                ->select('c.id', 'c.number', 'c.date', 'c.location_id', 'c.direction', 'c.party_name', 'c.party_bin', 'l.item_id',
                    \Illuminate\Support\Facades\DB::raw("({$case}) * l.qty as qty"), 'l.value'),
            'cm');
    }

    /** Net quantity per item moved in / out by contract challans at a location (or everywhere) up to a date. */
    public static function netQty(int $itemId, ?string $upto = null, ?int $locationId = null): float
    {
        return (float) self::stockMovements()->where('cm.item_id', $itemId)
            ->when($upto, fn ($q) => $q->where('cm.date', '<=', $upto))
            ->when($locationId, fn ($q) => $q->where('cm.location_id', $locationId))->sum('cm.qty');
    }

    public function location(): BelongsTo { return $this->belongsTo(Location::class); }
    public function lines(): HasMany { return $this->hasMany(ContractChallanLine::class)->orderBy('sl'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
