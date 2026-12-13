<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // T.R. Form No. 6 - treasury challan. Its money movement is a payment voucher (Dr liability, Cr bank).
        Schema::create('treasury_challans', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->restrictOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->foreignId('voucher_id')->constrained()->restrictOnDelete();   // the payment voucher
            $t->unsignedInteger('serial');
            $t->string('number', 40);                       // our own reference, TR#000001/26-27
            // vat | sd | vds | excise | dev_surcharge | ict_surcharge | health_surcharge | env_surcharge | other
            $t->string('purpose', 20);
            $t->unsignedSmallInteger('period_year');        // tax period the deposit is for
            $t->unsignedTinyInteger('period_month');
            $t->date('date');                               // deposit date
            $t->string('challan_no', 60)->nullable();       // treasury challan / token no from the bank
            $t->string('account_code', 40);                 // economic code, e.g. 1/1133/....
            $t->decimal('amount', 16, 2);
            $t->foreignId('debit_ledger_id')->constrained('ledgers')->restrictOnDelete();
            $t->foreignId('bank_ledger_id')->constrained('ledgers')->restrictOnDelete();
            $t->string('bank_name', 120)->nullable();
            $t->string('bank_branch', 120)->nullable();
            $t->string('district', 80)->nullable();
            $t->string('depositor', 150)->nullable();
            $t->string('depositor_address', 300)->nullable();
            $t->string('cheque_no', 40)->nullable();
            $t->date('cheque_date')->nullable();
            $t->string('description', 300)->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'serial']);
            $t->index(['company_id', 'period_year', 'period_month']);
        });

        // VDS deductions (payment vouchers) deposited by one challan
        Schema::create('treasury_challan_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('treasury_challan_id')->constrained()->cascadeOnDelete();
            $t->foreignId('voucher_id')->constrained()->restrictOnDelete();
            $t->decimal('amount', 16, 2);
            $t->index('voucher_id');
        });

        // Mushak-6.6. issued: we deducted VAT from a supplier; received: a customer deducted from us.
        Schema::create('vds_certificates', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->restrictOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->string('direction', 10);                    // issued | received
            $t->unsignedInteger('serial')->default(0);      // issued only
            $t->string('number', 60);                       // our serial (issued) or the customer's certificate no (received)
            $t->date('date');
            $t->foreignId('party_id')->constrained('ledgers')->restrictOnDelete();
            $t->decimal('total_vds', 16, 2)->default(0);
            $t->string('status', 12)->default('active');    // active | cancelled
            $t->string('note', 500)->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('cancelled_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->index(['company_id', 'direction', 'date']);
        });

        Schema::create('vds_certificate_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('vds_certificate_id')->constrained()->cascadeOnDelete();
            $t->unsignedInteger('sl')->default(1);
            $t->foreignId('voucher_id')->constrained()->restrictOnDelete();   // payment / receipt voucher with the VDS line
            $t->foreignId('bill_id')->nullable()->constrained('vouchers')->nullOnDelete();
            $t->string('bill_no', 60)->nullable();
            $t->date('bill_date')->nullable();
            $t->decimal('bill_value', 16, 2)->default(0);   // value of supply excluding VAT
            $t->decimal('bill_vat', 16, 2)->default(0);
            $t->decimal('vds_amount', 16, 2);
            $t->index('voucher_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vds_certificate_lines');
        Schema::dropIfExists('vds_certificates');
        Schema::dropIfExists('treasury_challan_items');
        Schema::dropIfExists('treasury_challans');
    }
};
