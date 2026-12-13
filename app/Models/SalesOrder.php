<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Customer order; invoiced (fully or in parts) by Sales Invoices that carry its id. */
class SalesOrder extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by'];
    protected $casts = [
        'date' => 'date:Y-m-d', 'delivery_date' => 'date:Y-m-d', 'total_qty' => 'decimal:3', 'total_value' => 'decimal:2',
        'total_sd' => 'decimal:2', 'total_vat' => 'decimal:2', 'net_amount' => 'decimal:2',
    ];

    public function lines(): HasMany { return $this->hasMany(SalesOrderLine::class)->orderBy('sl'); }
    public function invoices(): HasMany { return $this->hasMany(Voucher::class); }
    public function party(): BelongsTo { return $this->belongsTo(Ledger::class, 'party_id'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }

    /** Quantity already invoiced per item (non-cancelled invoices), optionally leaving one invoice out. */
    public function invoicedByItem(?int $exceptVoucherId = null): array
    {
        return VoucherLine::query()->join('vouchers as v', 'v.id', '=', 'voucher_lines.voucher_id')
            ->where('v.sales_order_id', $this->id)->where('v.status', '!=', 'cancelled')
            ->when($exceptVoucherId, fn ($q) => $q->where('v.id', '!=', $exceptVoucherId))
            ->groupBy('voucher_lines.item_id')->selectRaw('voucher_lines.item_id, SUM(voucher_lines.qty) q')
            ->pluck('q', 'item_id')->map(fn ($x) => (float) $x)->all();
    }
}
