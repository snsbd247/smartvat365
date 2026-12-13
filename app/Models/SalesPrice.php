<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Price-level sales price of an item from a date, with quantity slabs (`min_qty`). */
class SalesPrice extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = ['applicable_from' => 'date:Y-m-d', 'min_qty' => 'decimal:3', 'rate' => 'decimal:2', 'discount_pct' => 'decimal:2'];

    public function item(): BelongsTo { return $this->belongsTo(Item::class); }

    /**
     * Prices in force on a date for a level: item_id => slabs [{min_qty, rate, discount_pct}] (largest min_qty first).
     * For each item and slab the row with the latest applicable_from not after the date wins.
     */
    public static function inForce(int $levelId, string $date): array
    {
        $rows = self::where('price_level_id', $levelId)->where('applicable_from', '<=', $date)
            ->orderBy('applicable_from')->get(['item_id', 'min_qty', 'rate', 'discount_pct', 'applicable_from']);
        $out = [];
        foreach ($rows as $r) {
            $out[$r->item_id][(string) (float) $r->min_qty] = ['min_qty' => (float) $r->min_qty, 'rate' => (float) $r->rate, 'discount_pct' => (float) $r->discount_pct, 'from' => $r->applicable_from->toDateString()];
        }
        foreach ($out as &$slabs) {
            $slabs = array_values($slabs);
            usort($slabs, fn ($a, $b) => $b['min_qty'] <=> $a['min_qty']);
        }

        return $out;
    }
}
