<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('price_levels', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 100);
            $t->string('description', 255)->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->unique(['company_id', 'name']);
        });
        // sales price of an item in a price level, from a date, for orders of at least `min_qty` (quantity slabs)
        Schema::create('sales_prices', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('price_level_id')->constrained()->cascadeOnDelete();
            $t->foreignId('item_id')->constrained()->cascadeOnDelete();
            $t->date('applicable_from');
            $t->decimal('min_qty', 16, 3)->default(0);
            $t->decimal('rate', 16, 2);
            $t->decimal('discount_pct', 6, 2)->default(0);
            $t->timestamps();
            $t->unique(['price_level_id', 'item_id', 'applicable_from', 'min_qty'], 'sales_price_slab_unique');
        });
        Schema::table('ledgers', fn (Blueprint $t) => $t->foreignId('price_level_id')->nullable()->after('kind')->constrained()->nullOnDelete());
        Schema::table('vouchers', fn (Blueprint $t) => $t->foreignId('price_level_id')->nullable()->after('sales_order_id')->constrained()->nullOnDelete());
    }

    public function down(): void
    {
        Schema::table('vouchers', fn (Blueprint $t) => $t->dropConstrainedForeignId('price_level_id'));
        Schema::table('ledgers', fn (Blueprint $t) => $t->dropConstrainedForeignId('price_level_id'));
        Schema::dropIfExists('sales_prices');
        Schema::dropIfExists('price_levels');
    }
};
