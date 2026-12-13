<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Mushak-4.4 unused raw materials, 4.5 finished goods damage and 4.6 wastage settlement.
 * 4.4 / 4.5 take stock out of the location when recorded as disposed; 4.6 is a register only
 * (the wastage leaves stock through its sales invoice).
 */
class Disposal extends Model
{
    use CompanyScoped;

    /** form => [number prefix, allowed sources, moves stock] */
    public const FORMS = [
        '4.4' => ['UR', ['purchase'], true],
        '4.5' => ['FD', ['sales', 'transfer', 'stock'], true],
        '4.6' => ['WS', ['sales'], false],
    ];

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by'];
    protected $casts = [
        'date' => 'date:Y-m-d', 'approval_date' => 'date:Y-m-d', 'disposal_date' => 'date:Y-m-d',
        'total_qty' => 'decimal:3', 'total_value' => 'decimal:2', 'total_vat' => 'decimal:2', 'total_recovery' => 'decimal:2',
    ];

    public function lines(): HasMany { return $this->hasMany(DisposalLine::class)->orderBy('sl'); }
    public function against(): BelongsTo { return $this->belongsTo(Voucher::class, 'against_id'); }
    public function transfer(): BelongsTo { return $this->belongsTo(StockTransfer::class, 'transfer_id'); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function location(): BelongsTo { return $this->belongsTo(Location::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }

    /** Disposed lines of this company (stock out), joined with their disposal header as d. */
    public static function outLines()
    {
        return DisposalLine::query()->join('disposals as d', 'd.id', '=', 'disposal_lines.disposal_id')
            ->where('d.company_id', auth()->user()->company_id)->where('d.status', 'disposed')
            ->whereIn('d.form', array_keys(array_filter(self::FORMS, fn ($f) => $f[2])));
    }
}
