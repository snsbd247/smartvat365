<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/** Production voucher: an approved one takes raw materials out of and puts the finished good into its location. */
class Production extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by', 'approved_by'];
    protected $casts = [
        'date' => 'date:Y-m-d', 'qty' => 'decimal:3', 'material_cost' => 'decimal:2', 'value_addition' => 'decimal:2', 'total_cost' => 'decimal:2',
    ];

    public function item(): BelongsTo { return $this->belongsTo(Item::class); }
    public function lines(): HasMany { return $this->hasMany(ProductionLine::class)->orderBy('sl'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function location(): BelongsTo { return $this->belongsTo(Location::class); }
    public function declaration(): BelongsTo { return $this->belongsTo(IoDeclaration::class, 'io_declaration_id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
    /** Owner of the inputs when produced under contract manufacturing. */
    public function contractParty(): BelongsTo { return $this->belongsTo(Ledger::class, 'contract_party_id'); }

    /**
     * Stock movements of approved productions as one query (pm.*): id, number, date, location_id, item_id,
     * qty (+ made / - consumed) and value (cost of what was made; 0 for consumption).
     */
    public static function movements()
    {
        $cid = auth()->user()->company_id;
        $made = DB::table('productions')->where('company_id', $cid)->where('status', 'approved')
            ->select('id', 'number', 'date', 'location_id', 'item_id', DB::raw('qty'), DB::raw('total_cost as value'));
        $used = DB::table('production_lines as l')->join('productions as p', 'p.id', '=', 'l.production_id')
            ->where('p.company_id', $cid)->where('p.status', 'approved')
            ->select('p.id', 'p.number', 'p.date', 'p.location_id', 'l.item_id', DB::raw('-l.qty as qty'), DB::raw('0 as value'));

        return DB::query()->fromSub($made->unionAll($used), 'pm');
    }

    /** Net quantity per item made / consumed at a location (or everywhere) up to a date. */
    public static function netQty(int $itemId, ?string $upto = null, ?int $locationId = null): float
    {
        return (float) self::movements()->where('pm.item_id', $itemId)
            ->when($upto, fn ($q) => $q->where('pm.date', '<=', $upto))
            ->when($locationId, fn ($q) => $q->where('pm.location_id', $locationId))->sum('pm.qty');
    }
}
