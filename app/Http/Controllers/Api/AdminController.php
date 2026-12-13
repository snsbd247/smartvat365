<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminController extends Controller
{
    public function company(Request $r)
    {
        return $r->user()->company;
    }

    public function updateCompany(Request $r)
    {
        $c = $r->user()->company;
        $c->update($r->validate([
            'name' => 'required|string|max:200', 'name_bn' => 'nullable|string|max:200',
            'bin' => 'nullable|string|max:20', 'tin' => 'nullable|string|max:20',
            'address' => 'nullable|string|max:300', 'phone' => 'nullable|string|max:50',
            'email' => 'nullable|email|max:150',
            'ownership' => 'required|in:proprietorship,partnership,private_ltd,public_ltd,other',
            'economic_activity' => 'nullable|string|max:100', 'authorized_person' => 'nullable|string|max:100',
            'authorized_designation' => 'nullable|string|max:100',
        ]));

        return $c;
    }

    public function years()
    {
        return FinancialYear::orderByDesc('start_date')->get();
    }

    public function storeYear(Request $r)
    {
        $data = $r->validate(['start_date' => 'required|date', 'end_date' => 'required|date|after:start_date']);
        $fy = new FinancialYear($data + ['is_active' => true]);
        $fy->save();

        return response()->json($fy, 201);
    }

    public function users()
    {
        return User::where('company_id', auth()->user()->company_id)->with('branch:id,name')->orderBy('name')
            ->get(['id', 'name', 'username', 'email', 'designation', 'role', 'is_active', 'branch_id']);
    }

    private function userRules(Request $r, ?User $u): array
    {
        $cid = $r->user()->company_id;

        return [
            'name' => 'required|string|max:100',
            'username' => ['required', 'alpha_dash', 'max:60', Rule::unique('users')->ignore($u?->id)],
            'email' => ['required', 'email', 'max:150', Rule::unique('users')->ignore($u?->id)],
            'designation' => 'nullable|string|max:100',
            'role' => 'required|in:'.implode(',', User::ROLES),
            'branch_id' => ['nullable', Rule::exists('branches', 'id')->where('company_id', $cid)],
            'is_active' => 'boolean',
            'password' => [$u ? 'nullable' : 'required', 'string', 'min:8'],
        ];
    }

    public function storeUser(Request $r)
    {
        $data = $r->validate($this->userRules($r, null));
        $u = User::create($data + ['company_id' => $r->user()->company_id]);

        return response()->json($u, 201);
    }

    public function updateUser(Request $r, int $id)
    {
        $u = User::where('company_id', $r->user()->company_id)->findOrFail($id);
        $data = $r->validate($this->userRules($r, $u));
        if (empty($data['password'])) {
            unset($data['password']);
        }
        if ($u->id === $r->user()->id && ($data['role'] !== 'admin' || ! ($data['is_active'] ?? true))) {
            return response()->json(['message' => 'You cannot remove your own admin access.'], 422);
        }
        $u->update($data);

        return $u;
    }

    /** Audit log of this company, newest first, 100 a page. */
    public function auditLog(Request $r)
    {
        $d = $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date', 'user_id' => 'nullable|integer', 'action' => 'nullable|string|max:30', 'q' => 'nullable|string|max:100']);
        $q = \Illuminate\Support\Facades\DB::table('audit_logs')->where('company_id', $r->user()->company_id)
            ->when($d['from'] ?? null, fn ($w, $v) => $w->where('created_at', '>=', $v.' 00:00:00'))
            ->when($d['to'] ?? null, fn ($w, $v) => $w->where('created_at', '<=', $v.' 23:59:59'))
            ->when($d['user_id'] ?? null, fn ($w, $v) => $w->where('user_id', $v))
            ->when($d['action'] ?? null, fn ($w, $v) => $w->where('action', $v))
            ->when($d['q'] ?? null, fn ($w, $v) => $w->where(fn ($x) => $x->where('entity', 'like', "%$v%")->orWhere('record_no', 'like', "%$v%")->orWhere('payload', 'like', "%$v%")))
            ->orderByDesc('id');

        return $q->paginate(100);
    }

    /**
     * Download a full database backup (.sql.gz). Only on an installation with one company, so no other
     * company's data can leave with it; otherwise the server administrator uses `php artisan smartvat:backup`.
     */
    public function backup()
    {
        if (\App\Models\Company::count() > 1) {
            return response()->json(['message' => 'This installation holds more than one company. Ask the server administrator to run: php artisan smartvat:backup'], 422);
        }
        $path = tempnam(sys_get_temp_dir(), 'svb');
        \App\Services\Backup::write($path);

        return response()->download($path, \App\Services\Backup::fileName(), ['Content-Type' => 'application/gzip'])->deleteFileAfterSend();
    }
}
