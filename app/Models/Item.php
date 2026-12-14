<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Item extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = [
        'sale_price' => 'decimal:2', 'purchase_price' => 'decimal:2', 'sd_rate' => 'decimal:2',
        'vat_rate' => 'decimal:2', 'cd_rate' => 'decimal:2', 'rd_rate' => 'decimal:2', 'at_rate' => 'decimal:2', 'ait_rate' => 'decimal:2', 'reorder_level' => 'decimal:3', 'opening_qty' => 'decimal:3',
        'opening_rate' => 'decimal:2', 'is_active' => 'boolean',
    ];

    public function unit(): BelongsTo { return $this->belongsTo(Unit::class); }
    public function group(): BelongsTo { return $this->belongsTo(ItemGroup::class, 'item_group_id'); }
    public function lines(): HasMany { return $this->hasMany(VoucherLine::class); }

    /** Current stock = opening + every non-cancelled movement (optionally up to a date / at a location). */
    public function stockBalance(?string $upto = null, ?int $locationId = null): float
    {
        $q = $this->lines()->join('vouchers', 'vouchers.id', '=', 'voucher_lines.voucher_id')
            ->where('vouchers.status', '!=', 'cancelled');
        if ($upto) $q->where('vouchers.date', '<=', $upto);
        if ($locationId) $q->where('vouchers.location_id', $locationId);

        // Mushak-4.4 disposals take stock out of their location on the disposal date
        $disposed = (float) Disposal::outLines()->where('disposal_lines.item_id', $this->id)
            ->when($upto, fn ($w) => $w->where('d.disposal_date', '<=', $upto))
            ->when($locationId, fn ($w) => $w->where('d.location_id', $locationId))->sum('disposal_lines.qty');

        // production: finished goods made (+) and raw materials consumed (-)
        $disposed -= Production::netQty($this->id, $upto, $locationId);
        // contract manufacturing (Mushak-6.4) challans that name a store: owner's inputs in, unused inputs / goods out
        $disposed -= ContractChallan::netQty($this->id, $upto, $locationId);

        if (! $locationId) {
            return (float) $this->opening_qty + (float) $q->sum('voucher_lines.stock_qty') - $disposed;
        }
        // at one location: its vouchers, transfers in/out, and the opening stock if it is the home location
        $tr = StockTransferLine::query()->join('stock_transfers as t', 't.id', '=', 'stock_transfer_lines.stock_transfer_id')
            ->where('stock_transfer_lines.item_id', $this->id)->where('t.status', 'approved')->when($upto, fn ($w) => $w->where('t.date', '<=', $upto))
            ->selectRaw('COALESCE(SUM(CASE WHEN t.to_location_id = ? THEN qty ELSE 0 END),0) - COALESCE(SUM(CASE WHEN t.from_location_id = ? THEN qty ELSE 0 END),0) AS net', [$locationId, $locationId])
            ->value('net');

        return ($locationId === Location::homeId() ? (float) $this->opening_qty : 0)
            + (float) $q->sum('voucher_lines.stock_qty') + (float) $tr - $disposed;
    }
}
