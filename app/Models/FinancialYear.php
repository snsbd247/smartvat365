<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;

class FinancialYear extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id'];
    protected $casts = ['start_date' => 'date', 'end_date' => 'date', 'is_active' => 'boolean'];
    protected $appends = ['code', 'label'];

    /** e.g. "26-27" for July 2026 - June 2027 */
    public function getCodeAttribute(): string
    {
        return $this->start_date->format('y').'-'.$this->end_date->format('y');
    }

    public function getLabelAttribute(): string
    {
        return $this->start_date->format('d/m/Y').' - '.$this->end_date->format('d/m/Y');
    }
}
