<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** An ingredient with no price counts as zero (owner ruling, 31 Dec 2026); this says one did. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_line_estimated_costs', function (Blueprint $table): void {
            $table->boolean('has_missing_prices')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('order_line_estimated_costs', function (Blueprint $table): void {
            $table->dropColumn('has_missing_prices');
        });
    }
};
