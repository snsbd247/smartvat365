<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Mushak-6.4: challan for goods moved under contract manufacturing (no sale, no ledger posting)
        Schema::create('contract_challans', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->string('direction', 10);                       // send: inputs to the contract manufacturer | return: produced goods back to the owner
            $t->date('date');
            $t->string('issue_time', 10)->nullable();
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->foreignId('party_id')->constrained('ledgers')->restrictOnDelete();
            $t->string('party_name', 200);
            $t->string('party_address', 300)->nullable();
            $t->string('party_bin', 20)->nullable();
            $t->string('contract_no', 100)->nullable();
            $t->date('contract_date')->nullable();
            $t->string('vehicle_no', 100)->nullable();
            $t->string('note', 500)->nullable();
            $t->string('status', 12)->default('draft');        // draft | approved | cancelled
            $t->decimal('total_qty', 16, 3)->default(0);
            $t->decimal('total_value', 16, 2)->default(0);
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
        });

        Schema::create('contract_challan_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('contract_challan_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('sl');
            $t->foreignId('item_id')->constrained()->restrictOnDelete();
            $t->string('description', 300)->nullable();
            $t->decimal('qty', 16, 3);
            $t->decimal('rate', 16, 2)->default(0);
            $t->decimal('value', 16, 2)->default(0);
            $t->string('remarks', 200)->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_challan_lines');
        Schema::dropIfExists('contract_challans');
    }
};
