<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Mushak-6.5 transfer challan: stock moved between locations / branches of the same company. */
class StockTransfer extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by', 'approved_by'];
    protected $casts = ['date' => 'date:Y-m-d', 'total_qty' => 'decimal:3', 'total_value' => 'decimal:2', 'total_tax' => 'decimal:2'];

    public function lines(): HasMany { return $this->hasMany(StockTransferLine::class)->orderBy('sl'); }
    public function fromLocation(): BelongsTo { return $this->belongsTo(Location::class, 'from_location_id'); }
    public function toLocation(): BelongsTo { return $this->belongsTo(Location::class, 'to_location_id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }

    /**
     * Net transferred qty per item for one location (+ received, - sent), approved transfers only.
     * Returns [item_id => qty]; optionally only before / up to a date or between two dates.
     */
    public static function netByItem(int $locationId, ?string $from = null, ?string $to = null, bool $before = false): array
    {
        $q = StockTransferLine::query()->join('stock_transfers as t', 't.id', '=', 'stock_transfer_lines.stock_transfer_id')
            ->where('t.company_id', auth()->user()->company_id)->where('t.status', 'approved')
            ->where(fn ($w) => $w->where('t.from_location_id', $locationId)->orWhere('t.to_location_id', $locationId));
        if ($before && $from) $q->where('t.date', '<', $from);
        elseif ($from) $q->where('t.date', '>=', $from);
        if ($to) $q->where('t.date', '<=', $to);

        return $q->groupBy('stock_transfer_lines.item_id')
            ->selectRaw('stock_transfer_lines.item_id,
                SUM(CASE WHEN t.to_location_id = ? THEN qty ELSE 0 END) AS q_in,
                SUM(CASE WHEN t.from_location_id = ? THEN qty ELSE 0 END) AS q_out', [$locationId, $locationId])
            ->get()->mapWithKeys(fn ($r) => [$r->item_id => ['in' => (float) $r->q_in, 'out' => (float) $r->q_out]])->all();
    }
}
