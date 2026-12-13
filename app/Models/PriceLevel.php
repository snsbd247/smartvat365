<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;

class PriceLevel extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = ['is_active' => 'boolean'];
}
