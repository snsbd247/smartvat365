<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mushak-4.4: unused / unusable purchased inputs, applied for and then disposed (stock written off)
        Schema::create('disposals', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');                                   // application date
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->foreignId('location_id')->constrained()->restrictOnDelete();
            $t->foreignId('against_id')->nullable()->constrained('vouchers')->nullOnDelete();   // purchase / import of the goods
            $t->string('reason', 500);
            $t->string('method', 200)->nullable();              // how it will be disposed (destroy, sell as scrap ...)
            $t->string('status', 12)->default('draft');         // draft | applied | disposed | cancelled
            $t->string('approval_no', 100)->nullable();         // VAT office approval
            $t->date('approval_date')->nullable();
            $t->date('disposal_date')->nullable();              // stock leaves on this date
            $t->decimal('total_qty', 16, 3)->default(0);
            $t->decimal('total_value', 16, 2)->default(0);
            $t->decimal('total_vat', 16, 2)->default(0);
            $t->decimal('total_recovery', 16, 2)->default(0);
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
        });

        Schema::create('disposal_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('disposal_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('sl');
            $t->foreignId('item_id')->constrained()->restrictOnDelete();
            $t->string('description', 300)->nullable();
            $t->string('batch', 60)->nullable();
            $t->decimal('qty', 16, 3);
            $t->decimal('rate', 16, 2)->default(0);
            $t->decimal('value', 16, 2)->default(0);
            $t->decimal('vat_rate', 6, 2)->default(0);
            $t->decimal('vat_amount', 16, 2)->default(0);       // input VAT on these goods
            $t->decimal('recovery_amount', 16, 2)->default(0);  // recommended / expected scrap value
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('disposal_lines');
        Schema::dropIfExists('disposals');
    }
};
