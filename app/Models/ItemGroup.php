<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ItemGroup extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];

    public function parent(): BelongsTo { return $this->belongsTo(self::class, 'parent_id'); }
}
