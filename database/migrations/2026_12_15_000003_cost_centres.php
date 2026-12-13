<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cost_centres', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 150);
            $t->string('category', 100)->nullable();    // e.g. Department, Project, Branch
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->unique(['company_id', 'name']);
        });
        Schema::table('vouchers', fn (Blueprint $t) => $t->foreignId('cost_centre_id')->nullable()->after('price_level_id')->constrained()->nullOnDelete());
        Schema::table('account_lines', fn (Blueprint $t) => $t->foreignId('cost_centre_id')->nullable()->after('ledger_id')->constrained()->nullOnDelete());
        Schema::table('ledger_entries', function (Blueprint $t) {
            $t->foreignId('cost_centre_id')->nullable()->after('ledger_id')->constrained()->nullOnDelete();
            $t->index(['company_id', 'cost_centre_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::table('ledger_entries', function (Blueprint $t) {
            $t->dropIndex(['company_id', 'cost_centre_id', 'date']);
            $t->dropConstrainedForeignId('cost_centre_id');
        });
        Schema::table('account_lines', fn (Blueprint $t) => $t->dropConstrainedForeignId('cost_centre_id'));
        Schema::table('vouchers', fn (Blueprint $t) => $t->dropConstrainedForeignId('cost_centre_id'));
        Schema::dropIfExists('cost_centres');
    }
};
