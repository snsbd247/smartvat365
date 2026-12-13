<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('companies', function (Blueprint $t) {
            $t->id();
            $t->string('name', 200);
            $t->string('name_bn', 200)->nullable();
            $t->string('bin', 20)->nullable();
            $t->string('tin', 20)->nullable();
            $t->string('address', 300)->nullable();
            $t->string('phone', 50)->nullable();
            $t->string('email', 150)->nullable();
            $t->string('ownership', 30)->default('private_ltd');
            $t->string('economic_activity', 100)->nullable();
            $t->string('authorized_person', 100)->nullable();
            $t->string('authorized_designation', 100)->nullable();
            $t->timestamps();
        });

        Schema::create('branches', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 150);
            $t->string('address', 300)->nullable();
            $t->string('bin', 20)->nullable();
            $t->boolean('is_head_office')->default(false);
            $t->timestamps();
        });

        Schema::create('financial_years', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->date('start_date');
            $t->date('end_date');
            $t->boolean('is_active')->default(true);
            $t->timestamps();
        });

        Schema::create('locations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $t->string('name', 150);
            $t->timestamps();
        });

        Schema::table('users', function (Blueprint $t) {
            $t->foreignId('company_id')->nullable()->after('id')->constrained()->nullOnDelete();
            $t->foreignId('branch_id')->nullable()->after('company_id')->constrained()->nullOnDelete();
            $t->string('username', 60)->nullable()->unique()->after('name');
            $t->string('designation', 100)->nullable();
            $t->string('role', 20)->default('operator'); // admin | manager | operator | viewer
            $t->boolean('is_active')->default(true);
        });

        Schema::create('account_groups', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 150);
            $t->foreignId('parent_id')->nullable()->constrained('account_groups')->restrictOnDelete();
            $t->string('nature', 20); // asset | liability | income | expense
            $t->boolean('is_default')->default(false);
            $t->timestamps();
            $t->unique(['company_id', 'name']);
        });

        Schema::create('ledgers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 200);
            $t->foreignId('account_group_id')->constrained()->restrictOnDelete();
            // general | customer | supplier | cash | bank | sales | purchase | vat
            $t->string('kind', 20)->default('general');
            // registered | enlisted | unregistered | export
            $t->string('party_type', 20)->nullable();
            $t->string('bin', 20)->nullable();
            $t->string('tin', 20)->nullable();
            $t->string('nid', 30)->nullable();
            $t->string('address', 300)->nullable();
            $t->string('city', 100)->nullable();
            $t->string('contact_person', 100)->nullable();
            $t->string('phone', 50)->nullable();
            $t->string('email', 150)->nullable();
            $t->decimal('credit_limit', 16, 2)->default(0);
            $t->decimal('opening_balance', 16, 2)->default(0);
            $t->boolean('opening_is_debit')->default(true);
            $t->string('system_key', 30)->nullable(); // vat_output | vat_input | sd_payable ...
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->unique(['company_id', 'name']);
            $t->index(['company_id', 'kind']);
        });

        Schema::create('units', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 50);
            $t->string('name_bn', 50)->nullable();
            $t->timestamps();
            $t->unique(['company_id', 'name']);
        });

        Schema::create('item_groups', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 150);
            $t->foreignId('parent_id')->nullable()->constrained('item_groups')->restrictOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'name']);
        });

        Schema::create('items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('code', 50);
            $t->string('name', 200);
            $t->string('description', 300)->nullable();
            $t->foreignId('item_group_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('item_type', 20)->default('finished'); // finished | trading | raw | service
            $t->string('hs_code', 20)->nullable();
            $t->foreignId('unit_id')->constrained()->restrictOnDelete();
            $t->decimal('sale_price', 16, 2)->default(0);
            $t->decimal('purchase_price', 16, 2)->default(0);
            $t->decimal('sd_rate', 6, 2)->default(0);
            $t->decimal('vat_rate', 6, 2)->default(15);
            $t->decimal('reorder_level', 16, 3)->default(0);
            $t->decimal('opening_qty', 16, 3)->default(0);
            $t->decimal('opening_rate', 16, 2)->default(0);
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->unique(['company_id', 'code']);
        });

        Schema::create('vouchers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->restrictOnDelete();
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->foreignId('financial_year_id')->constrained()->restrictOnDelete();
            $t->foreignId('location_id')->constrained()->restrictOnDelete();
            $t->string('vtype', 20); // SALES | PURCHASE | CREDIT_NOTE | DEBIT_NOTE
            $t->unsignedInteger('serial');
            $t->string('number', 40);
            $t->date('date');
            $t->time('issue_time')->nullable();
            $t->foreignId('party_id')->constrained('ledgers')->restrictOnDelete();
            $t->foreignId('account_ledger_id')->constrained('ledgers')->restrictOnDelete();
            $t->string('party_name', 200);
            $t->string('party_address', 300)->nullable();
            $t->string('party_bin', 20)->nullable();
            $t->string('party_nid', 30)->nullable();
            $t->foreignId('against_id')->nullable()->constrained('vouchers')->restrictOnDelete();
            $t->string('supplier_challan_no', 60)->nullable();
            $t->date('supplier_challan_date')->nullable();
            $t->string('vehicle_no', 40)->nullable();
            $t->date('delivery_date')->nullable();
            $t->string('destination', 200)->nullable();
            $t->string('reference', 100)->nullable();
            $t->string('reason', 200)->nullable();
            $t->text('narration')->nullable();
            $t->decimal('total_qty', 16, 3)->default(0);
            $t->decimal('total_value', 16, 2)->default(0);
            $t->decimal('total_sd', 16, 2)->default(0);
            $t->decimal('total_vat', 16, 2)->default(0);
            $t->decimal('total_rebate', 16, 2)->default(0);
            $t->decimal('total_amount', 16, 2)->default(0);
            $t->decimal('less_amount', 16, 2)->default(0);
            $t->decimal('add_amount', 16, 2)->default(0);
            $t->decimal('net_amount', 16, 2)->default(0);
            $t->string('status', 20)->default('draft'); // draft | approved | cancelled
            $t->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->timestamps();
            $t->unique(['company_id', 'financial_year_id', 'vtype', 'serial']);
            $t->index(['company_id', 'vtype', 'date']);
        });

        Schema::create('voucher_lines', function (Blueprint $t) {
            $t->id();
            $t->foreignId('voucher_id')->constrained()->cascadeOnDelete();
            $t->unsignedInteger('sl')->default(1);
            $t->foreignId('item_id')->constrained()->restrictOnDelete();
            $t->string('description', 300)->nullable();
            $t->decimal('qty', 16, 3);
            $t->decimal('rate', 16, 4);
            $t->decimal('amount', 16, 2)->default(0);
            $t->decimal('discount_amount', 16, 2)->default(0);
            $t->decimal('base_amount', 16, 2)->default(0);
            $t->decimal('sd_rate', 6, 2)->default(0);
            $t->decimal('sd_amount', 16, 2)->default(0);
            $t->decimal('vat_rate', 6, 2)->default(0);
            $t->decimal('vat_amount', 16, 2)->default(0);
            $t->boolean('rebatable')->default(true);
            $t->decimal('rebate_amount', 16, 2)->default(0);
            $t->decimal('net_amount', 16, 2)->default(0);
            $t->decimal('stock_qty', 16, 3)->default(0); // signed: + in, - out
            $t->timestamps();
            $t->index('item_id');
        });

        Schema::create('ledger_entries', function (Blueprint $t) {
            $t->id();
            $t->foreignId('voucher_id')->constrained()->cascadeOnDelete();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->date('date');
            $t->foreignId('ledger_id')->constrained()->restrictOnDelete();
            $t->decimal('debit', 16, 2)->default(0);
            $t->decimal('credit', 16, 2)->default(0);
            $t->timestamps();
            $t->index(['ledger_id', 'date']);
        });
    }

    public function down(): void
    {
        foreach (['ledger_entries', 'voucher_lines', 'vouchers', 'items', 'item_groups', 'units',
                  'ledgers', 'account_groups'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('users', function (Blueprint $t) {
            $t->dropConstrainedForeignId('company_id');
            $t->dropConstrainedForeignId('branch_id');
            $t->dropColumn(['username', 'designation', 'role', 'is_active']);
        });
        foreach (['locations', 'financial_years', 'branches', 'companies'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
