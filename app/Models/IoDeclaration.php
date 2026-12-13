<?php

namespace App\Models;

use App\Models\Concerns\CompanyScoped;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Mushak-4.3 input-output coefficient declaration of a produced item. */
class IoDeclaration extends Model
{
    use CompanyScoped;

    protected $guarded = ['id', 'company_id', 'serial', 'number', 'status', 'created_by'];
    protected $casts = [
        'date' => 'date:Y-m-d', 'effective_date' => 'date:Y-m-d', 'output_qty' => 'decimal:3', 'sale_price' => 'decimal:2',
        'value_additions' => 'array', 'material_cost' => 'decimal:2', 'value_addition' => 'decimal:2',
    ];

    public function item(): BelongsTo { return $this->belongsTo(Item::class); }
    public function inputs(): HasMany { return $this->hasMany(IoDeclarationInput::class)->orderBy('sl'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
