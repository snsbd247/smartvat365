<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // How an item is treated in the return (Mushak 9.1 notes 3-8 / 10-18)
        Schema::table('items', function (Blueprint $t) {
            $t->string('vat_type', 12)->default('standard')->after('vat_rate'); // standard|exempt|zero|mrp|specific|trade
        });
        // local | export | deemed_export (sales side) ; local | import (purchase side)
        Schema::table('vouchers', function (Blueprint $t) {
            $t->string('supply_type', 15)->default('local')->after('vtype');
        });

        Schema::create('vat_returns', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('period_year');
            $t->unsignedTinyInteger('period_month');
            $t->unsignedTinyInteger('revision')->default(0);   // 0 = original, 1.. = amended
            $t->char('return_type', 1)->default('A');            // A original §64, B amended §66, C full/additional/alternative §67
            $t->boolean('trader_option')->default(false);        // 2a
            $t->boolean('any_activity')->default(true);          // 3
            $t->date('submission_date')->nullable();             // 4
            $t->boolean('refund_requested')->default(false);
            $t->string('status', 10)->default('draft');          // draft | submitted
            $t->json('manual')->nullable();                      // user-entered notes
            $t->json('challans')->nullable();                    // notes 58-64 sub-form
            $t->json('declaration')->nullable();                 // part 11
            $t->json('notes')->nullable();                       // full computed snapshot (frozen on submit)
            $t->decimal('vat_payable', 16, 2)->default(0);       // note 50
            $t->decimal('sd_payable', 16, 2)->default(0);        // note 51
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('submitted_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('submitted_at')->nullable();
            $t->timestamps();
            $t->unique(['company_id', 'period_year', 'period_month', 'revision']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vat_returns');
        Schema::table('vouchers', fn (Blueprint $t) => $t->dropColumn('supply_type'));
        Schema::table('items', fn (Blueprint $t) => $t->dropColumn('vat_type'));
    }
};
