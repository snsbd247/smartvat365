<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;

/** Department / project / activity that income and expenses are booked to. */
class CostCentre extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = ['is_active' => 'boolean'];
}
