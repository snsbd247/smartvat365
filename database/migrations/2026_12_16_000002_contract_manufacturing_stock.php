<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // a contract challan with a store moves stock there on approval (none for older challans: location stays null)
        Schema::table('contract_challans', function (Blueprint $t) {
            // receive_back / return_inputs do not fit the old 10 characters
            $t->string('direction', 20)->change();
            $t->foreignId('location_id')->nullable()->after('branch_id')->constrained()->restrictOnDelete();
        });
        // production done for an owner under contract manufacturing: its inputs are that owner's goods
        Schema::table('productions', function (Blueprint $t) {
            $t->foreignId('contract_party_id')->nullable()->after('io_declaration_id')->constrained('ledgers')->restrictOnDelete();
            $t->string('contract_no', 100)->nullable()->after('contract_party_id');
        });
    }

    public function down(): void
    {
        Schema::table('productions', function (Blueprint $t) {
            $t->dropConstrainedForeignId('contract_party_id');
            $t->dropColumn('contract_no');
        });
        Schema::table('contract_challans', fn (Blueprint $t) => $t->dropConstrainedForeignId('location_id'));
    }
};
