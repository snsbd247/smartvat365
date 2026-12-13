<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // the disposals table now holds Mushak-4.4 (unused inputs), 4.5 (finished goods damage) and 4.6 (wastage settlement)
        Schema::table('disposals', function (Blueprint $t) {
            $t->string('form', 5)->default('4.4')->after('number');
            $t->string('source', 10)->default('purchase')->after('form');   // purchase | sales | transfer | stock
            $t->foreignId('transfer_id')->nullable()->after('against_id')->constrained('stock_transfers')->nullOnDelete();
            $t->index(['company_id', 'form']);
        });
        Schema::table('disposals', function (Blueprint $t) {
            $t->dropUnique(['company_id', 'financial_year_id', 'serial']);
            $t->unique(['company_id', 'financial_year_id', 'form', 'serial']);
        });
    }

    public function down(): void
    {
        Schema::table('disposals', function (Blueprint $t) {
            $t->dropUnique(['company_id', 'financial_year_id', 'form', 'serial']);
            $t->unique(['company_id', 'financial_year_id', 'serial']);
            $t->dropConstrainedForeignId('transfer_id');
            $t->dropIndex(['company_id', 'form']);
            $t->dropColumn(['form', 'source']);
        });
    }
};
