<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mushak-4.3: input-output coefficient (price declaration) of a produced item
        Schema::create('io_declarations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');                                 // submission date
            $t->date('effective_date');                       // first supply date under this declaration
            $t->foreignId('item_id')->constrained()->restrictOnDelete();
            $t->decimal('output_qty', 16, 3)->default(1);     // quantity the inputs below produce
            $t->decimal('sale_price', 16, 2)->default(0);     // proposed price per unit, excl. SD and VAT
            $t->json('value_additions')->nullable();          // [{head, amount}] per output_qty
            $t->decimal('material_cost', 16, 2)->default(0);
            $t->decimal('value_addition', 16, 2)->default(0);
            $t->string('status', 12)->default('draft');       // draft | submitted | cancelled
            $t->string('note', 500)->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
        });

        Schema::create('io_declaration_inputs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('io_declaration_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('sl');
            $t->foreignId('item_id')->constrained()->restrictOnDelete();
            $t->decimal('qty', 16, 4);                         // net quantity used
            $t->decimal('wastage_pct', 6, 2)->default(0);
            $t->decimal('rate', 16, 2)->default(0);            // purchase price per unit
            $t->decimal('value', 16, 2)->default(0);           // qty x (1 + wastage) x rate
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('io_declaration_inputs');
        Schema::dropIfExists('io_declarations');
    }
};
