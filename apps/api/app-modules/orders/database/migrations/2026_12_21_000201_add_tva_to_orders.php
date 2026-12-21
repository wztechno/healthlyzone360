<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TVA on what a kitchen sells (owner decision, 2026-12-21). A sell price is typed
 * before TVA, so the order's total now adds each line's TVA on top of the subtotal
 * and the fee, and the rate it was charged at is kept beside it.
 *
 * Every existing order gets 0 and a rate of 0, so no total moves.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE orders
            ADD COLUMN tva_minor bigint NOT NULL DEFAULT 0,
            ADD COLUMN tva_rate_percent decimal(5,2) NOT NULL DEFAULT 0,
            DROP CONSTRAINT orders_amounts_check,
            DROP CONSTRAINT orders_total_check,
            ADD CONSTRAINT orders_amounts_check CHECK (subtotal_minor >= 0 AND (delivery_fee_minor IS NULL OR delivery_fee_minor >= 0) AND tva_minor >= 0),
            ADD CONSTRAINT orders_total_check CHECK (total_minor = subtotal_minor + COALESCE(delivery_fee_minor, 0) + tva_minor)');

        DB::statement('ALTER TABLE order_lines ADD COLUMN tva_minor bigint NOT NULL DEFAULT 0');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE order_lines DROP COLUMN tva_minor');

        DB::statement('ALTER TABLE orders
            DROP CONSTRAINT orders_amounts_check,
            DROP CONSTRAINT orders_total_check,
            DROP COLUMN tva_minor,
            DROP COLUMN tva_rate_percent,
            ADD CONSTRAINT orders_amounts_check CHECK (subtotal_minor >= 0 AND (delivery_fee_minor IS NULL OR delivery_fee_minor >= 0)),
            ADD CONSTRAINT orders_total_check CHECK (total_minor = subtotal_minor + COALESCE(delivery_fee_minor, 0))');
    }
};
