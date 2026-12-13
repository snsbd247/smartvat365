<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;

class Unit extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
}
