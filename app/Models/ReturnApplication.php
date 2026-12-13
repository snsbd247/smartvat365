<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/** Mushak-9.3 late submission application and Mushak-9.4 return correction application. */
class ReturnApplication extends Model
{
    use CompanyScoped;

    public const PREFIX = ['9.3' => 'LS', '9.4' => 'RC'];

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by'];
    protected $casts = [
        'date' => 'date:Y-m-d', 'proposed_date' => 'date:Y-m-d', 'approval_date' => 'date:Y-m-d', 'corrections' => 'array',
    ];
    protected $appends = ['due_date'];

    public function vatReturn(): BelongsTo { return $this->belongsTo(VatReturn::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }

    /** A monthly return is due by the 15th of the next month. */
    public static function dueDate(int $year, int $month): string
    {
        return Carbon::create($year, $month, 1)->addMonth()->day(15)->toDateString();
    }

    public function getDueDateAttribute(): string
    {
        return self::dueDate($this->period_year, $this->period_month);
    }
}
