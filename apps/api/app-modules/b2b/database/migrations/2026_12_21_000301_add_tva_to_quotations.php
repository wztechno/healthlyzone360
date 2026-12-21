<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TVA frozen when a kitchen quotes (2026-12-21): each line keeps the TVA it was
 * quoted with and the quotation keeps the rate, so the order an acceptance places
 * charges what the buyer agreed, whatever the kitchen's rate or switches are by then.
 *
 * Every existing quotation gets 0 and a rate of 0, so no quoted total moves.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE quotation_lines ADD COLUMN tva_minor bigint NOT NULL DEFAULT 0');
        DB::statement('ALTER TABLE quotations ADD COLUMN tva_rate_percent decimal(5,2) NOT NULL DEFAULT 0');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE quotations DROP COLUMN tva_rate_percent');
        DB::statement('ALTER TABLE quotation_lines DROP COLUMN tva_minor');
    }
};
