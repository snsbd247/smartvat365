<?php

use App\Services\CompanySetup;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** System ledger for duties lost on imported goods returned to the supplier (import debit note). */
return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('companies')->pluck('id') as $cid) {
            foreach (CompanySetup::LEDGERS as [$name, $group, $kind, $key]) {
                if (! $key || DB::table('ledgers')->where('company_id', $cid)->where('system_key', $key)->exists()) continue;
                $gid = DB::table('account_groups')->where('company_id', $cid)->where('name', $group)->value('id');
                $exists = DB::table('ledgers')->where('company_id', $cid)->where('name', $name)->exists();
                DB::table('ledgers')->insert([
                    'company_id' => $cid, 'account_group_id' => $gid, 'kind' => $kind, 'system_key' => $key,
                    'name' => $exists ? "$name (System)" : $name, 'is_active' => true,
                    'opening_balance' => 0, 'opening_is_debit' => true, 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
        }
    }

    public function down(): void
    {
        DB::table('ledgers')->where('system_key', 'import_duty_loss')->whereNotExists(
            fn ($q) => $q->select(DB::raw(1))->from('ledger_entries')->whereColumn('ledger_entries.ledger_id', 'ledgers.id'))->delete();
    }
};
