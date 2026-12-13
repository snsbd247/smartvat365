<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // every change made through the API (create, edit, approve, cancel, delete, login): who, when, what
        Schema::create('audit_logs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('company_id')->nullable()->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('user_name', 150)->nullable();
            $t->string('action', 30);                  // create | update | delete | approve | cancel | ... | login | login failed
            $t->string('entity', 60)->nullable();      // e.g. vouchers/sales, masters/items, productions
            $t->unsignedBigInteger('record_id')->nullable();
            $t->string('record_no', 60)->nullable();   // document number when the answer carried one
            $t->string('method', 8);
            $t->string('path', 255);
            $t->unsignedSmallInteger('status');
            $t->string('ip', 45)->nullable();
            $t->text('payload')->nullable();           // request data without passwords, cut to 4,000 characters
            $t->timestamp('created_at')->useCurrent();
            $t->index(['company_id', 'created_at']);
            $t->index(['company_id', 'entity', 'record_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
    }
};
