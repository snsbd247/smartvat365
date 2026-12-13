<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mushak-9.3 (late submission of a return) and Mushak-9.4 (correction of a submitted return)
        Schema::create('return_applications', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained();
            $t->string('form', 5);                       // 9.3 | 9.4
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->unsignedSmallInteger('period_year');
            $t->unsignedTinyInteger('period_month');
            $t->foreignId('vat_return_id')->nullable()->constrained('vat_returns')->nullOnDelete();   // 9.4: the submitted return being corrected
            $t->date('date');                            // application date
            $t->date('proposed_date')->nullable();       // 9.3: date the return will be submitted
            $t->text('reason');
            $t->json('corrections')->nullable();         // 9.4: [{nature, note, existing, corrected, reason}]
            $t->string('status', 10)->default('draft');  // draft | submitted | approved | rejected | cancelled
            $t->string('approval_no', 60)->nullable();
            $t->date('approval_date')->nullable();
            $t->string('remarks', 255)->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'form', 'serial'], 'return_app_serial_unique');
            $t->index(['company_id', 'period_year', 'period_month'], 'return_app_period_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('return_applications');
    }
};
