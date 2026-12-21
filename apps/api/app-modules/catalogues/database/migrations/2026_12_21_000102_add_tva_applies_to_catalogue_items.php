<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Whether a sale of this item charges the kitchen's TVA on top of its price. Off for
 * every existing item, so no price a customer has seen moves.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('catalogue_items', function (Blueprint $table): void {
            $table->boolean('tva_applies')->default(false)->comment('a sale adds the kitchen TVA rate on top of the pre-TVA price');
        });
    }

    public function down(): void
    {
        Schema::table('catalogue_items', function (Blueprint $table): void {
            $table->dropColumn('tva_applies');
        });
    }
};
