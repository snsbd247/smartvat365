<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Sales Order: customer's order before invoicing (no stock, no ledger)
        Schema::create('sales_orders', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->foreignId('party_id')->constrained('ledgers')->restrictOnDelete();
            $t->string('party_name', 200);
            $t->string('party_address', 300)->nullable();
            $t->string('party_bin', 20)->nullable();
            $t->string('reference', 100)->nullable();        // customer's PO / work order no
            $t->date('delivery_date')->nullable();
            $t->string('destination', 200)->nullable();
            $t->string('narration', 1000)->nullable();
            $t->string('status', 12)->default('draft');     // draft | approved | closed | cancelled
            $t->decimal('total_qty', 16, 3)->default(0);
            $t->decimal('total_value', 16, 2)->default(0);
            $t->decimal('total_sd', 16, 2)->default(0);
            $t->decimal('total_vat', 16, 2)->default(0);
            $t->decimal('net_amount', 16, 2)->default(0);
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
        });

        Schema::create('sales_order_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('sales_order_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('sl');
            $t->foreignId('item_id')->constrained()->restrictOnDelete();
            $t->string('description', 300)->nullable();
            $t->decimal('qty', 16, 3);
            $t->decimal('rate', 16, 2);
            $t->decimal('sd_rate', 6, 2)->default(0);
            $t->decimal('vat_rate', 6, 2)->default(0);
            $t->decimal('value', 16, 2)->default(0);
            $t->decimal('sd_amount', 16, 2)->default(0);
            $t->decimal('vat_amount', 16, 2)->default(0);
            $t->decimal('amount', 16, 2)->default(0);
        });

        Schema::table('vouchers', function (Blueprint $t) {
            $t->foreignId('sales_order_id')->nullable()->after('against_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('vouchers', fn (Blueprint $t) => $t->dropConstrainedForeignId('sales_order_id'));
        Schema::dropIfExists('sales_order_lines');
        Schema::dropIfExists('sales_orders');
    }
};
