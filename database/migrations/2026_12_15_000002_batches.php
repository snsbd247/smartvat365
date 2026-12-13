<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('batches', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->foreignId('item_id')->constrained()->cascadeOnDelete();
            $t->string('batch_no', 60);
            $t->date('mfg_date')->nullable();
            $t->date('expiry_date')->nullable();
            $t->string('status', 10)->default('active');   // active | suspended | complete
            $t->string('remarks', 255)->nullable();
            $t->timestamps();
            $t->unique(['company_id', 'item_id', 'batch_no']);
        });
        Schema::table('items', fn (Blueprint $t) => $t->boolean('maintain_batch')->default(false)->after('item_type'));
        Schema::table('voucher_lines', fn (Blueprint $t) => $t->foreignId('batch_id')->nullable()->after('item_id')->constrained()->nullOnDelete());
    }

    public function down(): void
    {
        Schema::table('voucher_lines', fn (Blueprint $t) => $t->dropConstrainedForeignId('batch_id'));
        Schema::table('items', fn (Blueprint $t) => $t->dropColumn('maintain_batch'));
        Schema::dropIfExists('batches');
    }
};
