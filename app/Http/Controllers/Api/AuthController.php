<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\FinancialYear;
use App\Models\Location;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $r)
    {
        $data = $r->validate(['login' => 'required|string', 'password' => 'required|string']);
        $field = str_contains($data['login'], '@') ? 'email' : 'username';
        if (! Auth::attempt([$field => $data['login'], 'password' => $data['password'], 'is_active' => true], $r->boolean('remember'))) {
            throw ValidationException::withMessages(['login' => 'Wrong username or password.']);
        }
        $r->session()->regenerate();

        return $this->me($r);
    }

    public function logout(Request $r)
    {
        Auth::guard('web')->logout();
        $r->session()->invalidate();
        $r->session()->regenerateToken();

        return response()->json(['ok' => true]);
    }

    public function me(Request $r)
    {
        $u = $r->user()->load('company');
        $years = FinancialYear::orderByDesc('start_date')->get();
        $yearId = (int) $r->session()->get('year_id') ?: optional($years->firstWhere('is_active', true) ?? $years->first())->id;

        return response()->json([
            'user' => $u->only('id', 'name', 'username', 'email', 'role', 'designation', 'branch_id'),
            'company' => $u->company,
            'years' => $years,
            'year_id' => $yearId,
            'branches' => Branch::orderBy('name')->get(['id', 'name']),
            'locations' => Location::orderBy('name')->get(['id', 'name', 'branch_id']),
        ]);
    }

    public function setYear(Request $r)
    {
        $fy = FinancialYear::findOrFail($r->input('year_id'));
        $r->session()->put('year_id', $fy->id);

        return response()->json(['year_id' => $fy->id]);
    }

    public function changePassword(Request $r)
    {
        $data = $r->validate(['current_password' => 'required|current_password', 'password' => 'required|min:8|confirmed']);
        $r->user()->update(['password' => $data['password']]);

        return response()->json(['ok' => true]);
    }
}
