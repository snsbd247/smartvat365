<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vds_refunds', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('financial_year_id')->constrained();
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');
            $t->string('direction', 10);                       // issued | received
            $t->foreignId('source_voucher_id')->constrained('vouchers')->restrictOnDelete();   // the VDS deduction
            $t->foreignId('party_id')->constrained('ledgers')->restrictOnDelete();
            $t->decimal('amount', 16, 2);
            $t->string('reason', 300);
            $t->foreignId('voucher_id')->nullable()->constrained()->nullOnDelete();           // the journal posted
            $t->string('status', 10)->default('active');       // active | cancelled
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
            $t->index(['company_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vds_refunds');
    }
};
