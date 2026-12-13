<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A production / purchase lot of an item, with manufacture and expiry dates. */
class Batch extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = ['mfg_date' => 'date:Y-m-d', 'expiry_date' => 'date:Y-m-d'];

    public function item(): BelongsTo { return $this->belongsTo(Item::class); }

    /** Quantity of this batch in stock (non-cancelled vouchers), optionally leaving one voucher out. */
    public function stock(?int $exceptVoucher = null): float
    {
        return (float) VoucherLine::join('vouchers as v', 'v.id', '=', 'voucher_lines.voucher_id')
            ->where('v.status', '!=', 'cancelled')->where('voucher_lines.batch_id', $this->id)
            ->when($exceptVoucher, fn ($q) => $q->where('v.id', '!=', $exceptVoucher))->sum('voucher_lines.stock_qty');
    }
}
