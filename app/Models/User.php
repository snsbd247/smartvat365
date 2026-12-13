<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /** Roles, highest first. admin: everything; manager: + approve; operator: create/edit; viewer: read-only */
    public const ROLES = ['admin', 'manager', 'operator', 'viewer'];

    protected $fillable = [
        'name', 'username', 'email', 'password', 'company_id', 'branch_id', 'designation', 'role', 'is_active',
    ];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    public function company(): BelongsTo { return $this->belongsTo(Company::class); }
    public function branch(): BelongsTo { return $this->belongsTo(Branch::class); }

    /** True when the user's role is at least $role. */
    public function hasRole(string $role): bool
    {
        return array_search($this->role, self::ROLES, true) <= array_search($role, self::ROLES, true);
    }
}
