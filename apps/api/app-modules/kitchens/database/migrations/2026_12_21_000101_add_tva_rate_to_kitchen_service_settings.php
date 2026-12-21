<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The kitchen's TVA rate, one per kitchen (owner decision, 2026-12-21). Lebanon charges
 * 11%, so every existing kitchen starts there; whether anything carries TVA is each
 * item's and each ingredient's own switch, so the rate alone changes no figure.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('kitchen_service_settings', function (Blueprint $table): void {
            $table->decimal('tva_rate_percent', 5, 2)->default(11.00)->comment('the TVA rate charged and reclaimed, in percent');
        });

        DB::statement('ALTER TABLE kitchen_service_settings ADD CONSTRAINT kitchen_service_settings_tva_rate_percent_check CHECK (tva_rate_percent >= 0 AND tva_rate_percent <= 100)');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE kitchen_service_settings DROP CONSTRAINT IF EXISTS kitchen_service_settings_tva_rate_percent_check');

        Schema::table('kitchen_service_settings', function (Blueprint $table): void {
            $table->dropColumn('tva_rate_percent');
        });
    }
};
