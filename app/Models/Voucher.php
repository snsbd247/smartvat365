<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Voucher extends Model
{
    use CompanyScoped;

    protected $appends = ['verify_code'];

    /** Secret code printed in the Mushak-6.3 QR: the public verification link needs it, so invoices cannot be guessed by number. */
    public static function verifyCodeFor(int $id): string
    {
        return substr(hash_hmac('sha256', 'mushak63:'.$id, (string) config('app.key')), 0, 20);
    }

    public function getVerifyCodeAttribute(): ?string
    {
        return $this->vtype === self::SALES && $this->id ? self::verifyCodeFor($this->id) : null;
    }

    public const SALES = 'SALES';
    public const PURCHASE = 'PURCHASE';
    public const CREDIT_NOTE = 'CREDIT_NOTE';
    public const DEBIT_NOTE = 'DEBIT_NOTE';
    public const IMPORT = 'IMPORT';
    public const PAYMENT = 'PAYMENT';
    public const RECEIPT = 'RECEIPT';
    public const JOURNAL = 'JOURNAL';
    public const CONTRA = 'CONTRA';

    public const TYPES = [
        self::SALES => ['prefix' => 'SI', 'stock' => -1, 'party' => 'customer', 'account' => 'sales', 'title' => 'Sales Invoice (Mushak-6.3)'],
        self::PURCHASE => ['prefix' => 'PL', 'stock' => 1, 'party' => 'supplier', 'account' => 'purchase', 'title' => 'Local Purchase'],
        self::CREDIT_NOTE => ['prefix' => 'CN', 'stock' => 1, 'party' => 'customer', 'account' => 'sales', 'title' => 'Credit Note (Mushak-6.7)', 'against' => self::SALES],
        self::DEBIT_NOTE => ['prefix' => 'DN', 'stock' => -1, 'party' => 'supplier', 'account' => 'purchase', 'title' => 'Debit Note (Mushak-6.8)', 'against' => [self::PURCHASE, self::IMPORT]],
        self::IMPORT => ['prefix' => 'IP', 'stock' => 1, 'party' => 'supplier', 'account' => 'purchase', 'title' => 'Import Purchase', 'import' => true],
        // accounting vouchers (no items): lines are in account_lines
        self::PAYMENT => ['prefix' => 'PV', 'accounts' => true, 'title' => 'Payment Voucher'],
        self::RECEIPT => ['prefix' => 'RV', 'accounts' => true, 'title' => 'Receipt Voucher'],
        self::JOURNAL => ['prefix' => 'JV', 'accounts' => true, 'title' => 'Journal Voucher'],
        self::CONTRA => ['prefix' => 'CV', 'accounts' => true, 'title' => 'Contra Voucher'],
    ];

    /** Vouchers that carry a bill amount owed by / to a party. */
    public const BILLS = [self::SALES, self::PURCHASE, self::IMPORT, self::CREDIT_NOTE, self::DEBIT_NOTE];

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by', 'approved_by'];
    protected $casts = [
        'is_pos' => 'boolean', 'tendered' => 'decimal:2', 'date' => 'date:Y-m-d', 'delivery_date' => 'date:Y-m-d', 'supplier_challan_date' => 'date:Y-m-d',
        'total_qty' => 'decimal:3', 'total_value' => 'decimal:2', 'total_sd' => 'decimal:2',
        'total_vat' => 'decimal:2', 'total_rebate' => 'decimal:2', 'total_amount' => 'decimal:2',
        'total_cd' => 'decimal:2', 'total_rd' => 'decimal:2', 'total_ait' => 'decimal:2', 'total_at' => 'decimal:2',
        'meta' => 'array',
        'less_amount' => 'decimal:2', 'add_amount' => 'decimal:2', 'net_amount' => 'decimal:2',
    ];

    public function lines(): HasMany { return $this->hasMany(VoucherLine::class)->orderBy('sl'); }
    public function accountLines(): HasMany { return $this->hasMany(AccountLine::class)->orderBy('sl'); }
    public function dutyLedger(): BelongsTo { return $this->belongsTo(Ledger::class, 'duty_ledger_id'); }
    public function entries(): HasMany { return $this->hasMany(LedgerEntry::class); }
    public function party(): BelongsTo { return $this->belongsTo(Ledger::class, 'party_id'); }
    public function accountLedger(): BelongsTo { return $this->belongsTo(Ledger::class, 'account_ledger_id'); }
    public function against(): BelongsTo { return $this->belongsTo(self::class, 'against_id'); }
    public function returns(): HasMany { return $this->hasMany(self::class, 'against_id'); }
    public function costCentre(): \Illuminate\Database\Eloquent\Relations\BelongsTo { return $this->belongsTo(CostCentre::class); }
    public function salesOrder(): BelongsTo { return $this->belongsTo(SalesOrder::class); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }
    public function location(): BelongsTo { return $this->belongsTo(Location::class); }
    public function financialYear(): BelongsTo { return $this->belongsTo(FinancialYear::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
    public function approver(): BelongsTo { return $this->belongsTo(User::class, 'approved_by'); }

    public function isPurchaseSide(): bool
    {
        return in_array($this->vtype, [self::PURCHASE, self::DEBIT_NOTE, self::IMPORT], true);
    }
}
