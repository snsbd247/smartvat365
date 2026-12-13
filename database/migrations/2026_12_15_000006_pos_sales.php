<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vouchers', function (Blueprint $t) {
            $t->boolean('is_pos')->default(false)->after('vtype');
            $t->string('sdc_invoice_no', 60)->nullable()->after('is_pos');     // number printed by the EFD / SDC device
            $t->decimal('tendered', 16, 2)->nullable()->after('sdc_invoice_no');
            $t->string('payment_mode', 10)->nullable()->after('tendered');     // cash | bank | credit
        });
        foreach (DB::table('companies')->pluck('id') as $cid) {
            if (DB::table('ledgers')->where('company_id', $cid)->where('system_key', 'walk_in_customer')->exists()) continue;
            $same = DB::table('ledgers')->where('company_id', $cid)->where('name', 'Walk-in Customer')->first();
            if ($same && $same->kind === 'customer' && ! $same->system_key) {   // the user already has one: adopt it
                DB::table('ledgers')->where('id', $same->id)->update(['system_key' => 'walk_in_customer']);
                continue;
            }
            $gid = DB::table('account_groups')->where('company_id', $cid)->where('name', 'Sundry Debtors')->value('id');
            if (! $gid) continue;
            DB::table('ledgers')->insert(['company_id' => $cid, 'name' => $same ? 'Walk-in Customer (POS)' : 'Walk-in Customer', 'account_group_id' => $gid, 'kind' => 'customer',
                'system_key' => 'walk_in_customer', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    public function down(): void
    {
        DB::table('ledgers')->where('system_key', 'walk_in_customer')->delete();
        Schema::table('vouchers', fn (Blueprint $t) => $t->dropColumn(['is_pos', 'sdc_invoice_no', 'tendered', 'payment_mode']));
    }
};
