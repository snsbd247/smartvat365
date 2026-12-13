<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AccountGroup extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'is_default'];
    protected $casts = ['is_default' => 'boolean'];

    public function parent(): BelongsTo { return $this->belongsTo(self::class, 'parent_id'); }
}
