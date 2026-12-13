<?php

use App\Services\CompanySetup;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Payment / Receipt / Journal / Contra have no party, store or item lines
        Schema::table('vouchers', function (Blueprint $t) {
            $t->unsignedBigInteger('location_id')->nullable()->change();
            $t->unsignedBigInteger('party_id')->nullable()->change();
            $t->unsignedBigInteger('account_ledger_id')->nullable()->change();
            $t->string('party_name', 200)->nullable()->change();
            $t->foreignId('duty_ledger_id')->nullable()->after('account_ledger_id')->constrained('ledgers')->restrictOnDelete();
            $t->json('meta')->nullable()->after('narration');   // import: LC/BE/release order...; payment: cheque, VDS certificate...
            foreach (['cd', 'rd', 'ait', 'at'] as $k) {
                $t->decimal("total_{$k}", 16, 2)->default(0)->after('total_rebate');
            }
        });

        // Import duties per line
        Schema::table('voucher_lines', function (Blueprint $t) {
            foreach (['cd', 'rd', 'ait', 'at'] as $k) {
                $t->decimal("{$k}_rate", 6, 2)->default(0)->after('base_amount');
                $t->decimal("{$k}_amount", 16, 2)->default(0)->after("{$k}_rate");
            }
        });

        Schema::create('account_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('voucher_id')->constrained()->cascadeOnDelete();
            $t->unsignedInteger('sl')->default(1);
            $t->foreignId('ledger_id')->constrained()->restrictOnDelete();
            $t->decimal('debit', 16, 2)->default(0);
            $t->decimal('credit', 16, 2)->default(0);
            $t->foreignId('against_id')->nullable()->constrained('vouchers')->nullOnDelete(); // bill reference
            $t->string('note', 300)->nullable();
            $t->timestamps();
            $t->index('ledger_id');
        });

        // The new system ledgers for companies that already exist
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
        Schema::dropIfExists('account_lines');
        Schema::table('voucher_lines', function (Blueprint $t) {
            foreach (['cd', 'rd', 'ait', 'at'] as $k) $t->dropColumn(["{$k}_rate", "{$k}_amount"]);
        });
        Schema::table('vouchers', function (Blueprint $t) {
            $t->dropConstrainedForeignId('duty_ledger_id');
            $t->dropColumn(['meta', 'total_cd', 'total_rd', 'total_ait', 'total_at']);
        });
    }
};
