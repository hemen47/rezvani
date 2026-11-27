<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('zones', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('floor_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type', 32);
            $table->string('status', 32);
            $table->string('shape', 16);
            $table->string('color', 9);
            $table->double('x');
            $table->double('y');
            $table->jsonb('points');
            $table->integer('sort_order')->default(0);
            $table->boolean('locked')->default(false);
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['floor_id', 'sort_order']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('zones');
    }
};
