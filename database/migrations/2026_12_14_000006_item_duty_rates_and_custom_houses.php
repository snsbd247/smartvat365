<?php

use App\Services\CompanySetup;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Default import duty rates per item (from the customs tariff for its HS code); SD and VAT already exist
        Schema::table('items', function (Blueprint $t) {
            foreach (['cd', 'rd', 'at', 'ait'] as $k) {
                $t->decimal("{$k}_rate", 6, 2)->default(0)->after('vat_rate');
            }
        });

        Schema::create('custom_houses', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->constrained()->cascadeOnDelete();
            $t->string('name', 150);
            $t->string('code', 20)->nullable();
            $t->string('address', 300)->nullable();
            $t->boolean('is_active')->default(true);
            $t->timestamps();
            $t->unique(['company_id', 'name']);
        });

        foreach (DB::table('companies')->pluck('id') as $cid) {
            foreach (CompanySetup::CUSTOM_HOUSES as $name) {
                DB::table('custom_houses')->insert(['company_id' => $cid, 'name' => $name, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('custom_houses');
        Schema::table('items', fn (Blueprint $t) => $t->dropColumn(['cd_rate', 'rd_rate', 'at_rate', 'ait_rate']));
    }
};
