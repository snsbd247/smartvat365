<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mushak-6.5: goods moved from one location / branch to another (no sale, no ledger posting)
        Schema::create('stock_transfers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');
            $t->string('issue_time', 10)->nullable();
            $t->foreignId('from_location_id')->constrained('locations')->restrictOnDelete();
            $t->foreignId('to_location_id')->constrained('locations')->restrictOnDelete();
            $t->string('vehicle_no', 100)->nullable();
            $t->string('note', 500)->nullable();
            $t->string('status', 12)->default('draft');      // draft | approved | cancelled
            $t->decimal('total_qty', 16, 3)->default(0);
            $t->decimal('total_value', 16, 2)->default(0);
            $t->decimal('total_tax', 16, 2)->default(0);
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
            $t->index(['company_id', 'date']);
        });

        Schema::create('stock_transfer_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('stock_transfer_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('sl');
            $t->foreignId('item_id')->constrained()->restrictOnDelete();
            $t->string('description', 300)->nullable();
            $t->decimal('qty', 16, 3);
            $t->decimal('rate', 16, 2)->default(0);
            $t->decimal('value', 16, 2)->default(0);
            $t->decimal('sd_rate', 6, 2)->default(0);
            $t->decimal('vat_rate', 6, 2)->default(0);
            $t->decimal('tax_amount', 16, 2)->default(0);
            $t->string('remarks', 200)->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_transfer_lines');
        Schema::dropIfExists('stock_transfers');
    }
};
