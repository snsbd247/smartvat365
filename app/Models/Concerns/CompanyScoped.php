<?php

namespace App\Models\Concerns;

use App\Models\Company;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Every query is limited to the logged-in user's company,
 * and new rows get that company_id automatically.
 */
trait CompanyScoped
{
    protected static function bootCompanyScoped(): void
    {
        static::addGlobalScope('company', function (Builder $q) {
            if ($cid = auth()->user()?->company_id) {
                $q->where($q->getModel()->getTable().'.company_id', $cid);
            }
        });
        static::creating(function ($model) {
            if (! $model->company_id && ($cid = auth()->user()?->company_id)) {
                $model->company_id = $cid;
            }
        });
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }
}
