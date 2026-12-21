<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Whether the supplier charges TVA on this ingredient: the default tick on a receipt
 * line, which the receipt may override. Off for every existing row, and only a
 * kitchen's own row carries it; a platform-library row stays false.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ingredients', function (Blueprint $table): void {
            $table->boolean('tva_applies')->default(false)->comment('the supplier charges TVA; the receipt line default');
        });
    }

    public function down(): void
    {
        Schema::table('ingredients', function (Blueprint $table): void {
            $table->dropColumn('tva_applies');
        });
    }
};
