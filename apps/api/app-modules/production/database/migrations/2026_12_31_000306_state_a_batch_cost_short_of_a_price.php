<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * An input nobody has priced counts as zero in a batch's unit cost (owner ruling, 31 Dec 2026),
 * with the `partial` status beside the figure to say it is short.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE production_orders DROP CONSTRAINT production_orders_unit_cost_check');
        DB::statement("ALTER TABLE production_orders ADD CONSTRAINT production_orders_unit_cost_check CHECK (actual_unit_cost_amount IS NULL OR actual_cost_status IN ('complete', 'partial'))");
    }

    public function down(): void
    {
        DB::statement("UPDATE production_orders SET actual_unit_cost_amount = NULL WHERE actual_cost_status = 'partial'");
        DB::statement('ALTER TABLE production_orders DROP CONSTRAINT production_orders_unit_cost_check');
        DB::statement("ALTER TABLE production_orders ADD CONSTRAINT production_orders_unit_cost_check CHECK (actual_unit_cost_amount IS NULL OR actual_cost_status = 'complete')");
    }
};
