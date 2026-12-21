<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TVA per supplier receipt line (owner decision, 2026-12-21).
 *
 * - `goods_receipt_lines.tva_applies` is the line's tick, stored on every line,
 *   priced or not, so a receipt priced a week later keeps what was ticked.
 * - `goods_receipt_lines.tva_amount` is that line's TVA in the receipt currency's
 *   major units, 0 until the line is priced.
 * - `goods_receipts.tva_rate_percent` is the kitchen's rate when the receipt was
 *   posted, so late pricing never reads today's rate. It is null on every receipt
 *   posted before TVA, which is how the amount owed keeps their old lines-only figure
 *   (owner, 2026-12-21).
 *
 * Every existing row gets false / 0 / null and keeps its typed `tax_amount`.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('goods_receipt_lines', function (Blueprint $table): void {
            $table->boolean('tva_applies')->default(false)->comment('the supplier charged TVA on this line');
            $table->decimal('tva_amount', 18, 6)->default(0)->comment('this line\'s TVA, major units of the receipt currency');
        });

        Schema::table('goods_receipts', function (Blueprint $table): void {
            $table->decimal('tva_rate_percent', 5, 2)->nullable()->comment('the kitchen\'s TVA rate when the receipt was posted; null before TVA');
        });
    }

    public function down(): void
    {
        Schema::table('goods_receipts', function (Blueprint $table): void {
            $table->dropColumn('tva_rate_percent');
        });

        Schema::table('goods_receipt_lines', function (Blueprint $table): void {
            $table->dropColumn(['tva_applies', 'tva_amount']);
        });
    }
};
