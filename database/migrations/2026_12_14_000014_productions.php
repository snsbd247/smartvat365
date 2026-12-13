<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Production: raw materials consumed and finished goods made at one location (usually per a Mushak-4.3 declaration)
        Schema::create('productions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');
            $t->foreignId('branch_id')->constrained();
            $t->foreignId('location_id')->constrained();
            $t->foreignId('io_declaration_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('item_id')->constrained()->restrictOnDelete();      // finished good made
            $t->decimal('qty', 16, 3);
            $t->string('batch', 60)->nullable();
            $t->decimal('material_cost', 16, 2)->default(0);
            $t->decimal('value_addition', 16, 2)->default(0);
            $t->decimal('total_cost', 16, 2)->default(0);
            $t->string('remarks', 255)->nullable();
            $t->string('status', 10)->default('draft');   // draft | approved | cancelled
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
        });
        Schema::create('production_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('production_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('sl');
            $t->foreignId('item_id')->constrained()->restrictOnDelete();      // raw material consumed
            $t->decimal('qty', 16, 4);
            $t->decimal('rate', 16, 2)->default(0);
            $t->decimal('amount', 16, 2)->default(0);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('production_lines');
        Schema::dropIfExists('productions');
    }
};
