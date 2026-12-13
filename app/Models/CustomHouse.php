<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;

/** Customs station where a Bill of Entry is assessed. */
class CustomHouse extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = ['is_active' => 'boolean'];
}
