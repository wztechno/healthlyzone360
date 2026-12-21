<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The kitchen's own "supplier charges TVA" setting, on its own shelf (owner, 2026-12-21).
 *
 * Every kitchen has a stock item per ingredient it can receive — shared library
 * ones included — so the setting lives here rather than on the ingredient: a
 * library ingredient is every kitchen's, and one kitchen's TVA must not become
 * another's. A receipt line's TVA tick starts from it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_items', function (Blueprint $table): void {
            $table->boolean('tva_applies')->default(false)->comment('the supplier charges TVA: a receipt line\'s default tick');
        });
    }

    public function down(): void
    {
        Schema::table('stock_items', function (Blueprint $table): void {
            $table->dropColumn('tva_applies');
        });
    }
};
