<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fixed_assets', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('code', 40);
            $t->string('name', 200);
            $t->string('category', 100)->nullable();          // e.g. Plant & Machinery, Vehicle, Furniture
            $t->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('asset_ledger_id')->nullable()->constrained('ledgers')->nullOnDelete();
            $t->date('purchase_date');                       // depreciation starts on this date
            $t->decimal('cost', 16, 2);
            $t->decimal('salvage_value', 16, 2)->default(0);
            $t->string('method', 20)->default('straight_line');   // straight_line | reducing_balance
            $t->decimal('rate_pct', 6, 2);                   // yearly rate
            $t->decimal('opening_depreciation', 16, 2)->default(0);   // depreciation charged before this software
            $t->date('disposal_date')->nullable();           // no depreciation after this date
            $t->string('remarks', 255)->nullable();
            $t->timestamps();
            $t->unique(['company_id', 'code']);
        });
        Schema::create('depreciation_runs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');
            $t->date('period_from');
            $t->date('period_to');
            $t->decimal('total', 16, 2)->default(0);
            $t->foreignId('voucher_id')->nullable()->constrained()->nullOnDelete();   // the journal it posted
            $t->string('status', 10)->default('posted');   // posted | cancelled
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
        });
        Schema::create('depreciation_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('depreciation_run_id')->constrained()->cascadeOnDelete();
            $t->foreignId('fixed_asset_id')->constrained()->cascadeOnDelete();
            $t->decimal('opening_wdv', 16, 2);
            $t->unsignedSmallInteger('days');
            $t->decimal('amount', 16, 2);
        });

        // system ledgers for existing companies
        foreach (DB::table('companies')->pluck('id') as $cid) {
            foreach ([['Accumulated Depreciation', 'Fixed Assets', 'accum_depreciation'], ['Depreciation', 'Indirect Expenses', 'depreciation']] as [$name, $group, $key]) {
                if (DB::table('ledgers')->where('company_id', $cid)->where('system_key', $key)->exists()) continue;
                $gid = DB::table('account_groups')->where('company_id', $cid)->where('name', $group)->value('id');
                if (! $gid) continue;
                $exists = DB::table('ledgers')->where('company_id', $cid)->where('name', $name)->exists();
                DB::table('ledgers')->insert(['company_id' => $cid, 'name' => $exists ? "$name (system)" : $name, 'account_group_id' => $gid,
                    'kind' => 'general', 'system_key' => $key, 'created_at' => now(), 'updated_at' => now()]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('depreciation_lines');
        Schema::dropIfExists('depreciation_runs');
        Schema::dropIfExists('fixed_assets');
        DB::table('ledgers')->whereIn('system_key', ['accum_depreciation', 'depreciation'])->delete();
    }
};
