<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Location extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];

    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }

    /** The company's first location holds the items' opening stock. */
    public static function homeId(): ?int
    {
        return static::orderBy('id')->value('id');
    }
}
