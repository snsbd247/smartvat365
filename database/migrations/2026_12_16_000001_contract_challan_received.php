<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mushak-6.4 challans received from the other side of a contract (owner's inputs, or produced goods coming back)
        Schema::table('contract_challans', function (Blueprint $t) {
            $t->string('party_challan_no', 60)->nullable()->after('party_bin');
            $t->date('party_challan_date')->nullable()->after('party_challan_no');
            $t->index(['company_id', 'party_id', 'contract_no']);
        });
    }

    public function down(): void
    {
        Schema::table('contract_challans', function (Blueprint $t) {
            $t->dropIndex(['company_id', 'party_id', 'contract_no']);
            $t->dropColumn(['party_challan_no', 'party_challan_date']);
        });
    }
};
