<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The counter has a price of its own, so it has a margin of its own.
 *
 * The price lives where every price is: a row on the order desk's own list. These columns are the
 * counter's half of `2026_12_28_000103`, under the same rule, and `dish_margins` may now hold a
 * `counter` row. No row changes: every counter charges the Marketplace price until somebody
 * states another.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('catalogue_item_pack_variants', function (Blueprint $table): void {
            $table->decimal('counter_margin_percent', 5, 2)->nullable();
            $table->integer('counter_margin_amount_minor')->nullable();
        });

        DB::statement('ALTER TABLE catalogue_item_pack_variants ADD CONSTRAINT pack_variants_counter_margin_check CHECK ((counter_margin_percent IS NULL AND counter_margin_amount_minor IS NULL) OR (counter_margin_percent > 0 AND counter_margin_percent < 100 AND (counter_margin_amount_minor IS NULL OR counter_margin_amount_minor > 0)))');

        $this->allowPlaces("'home', 'business', 'counter'");
    }

    public function down(): void
    {
        // A read model, rebuilt nightly.
        DB::table('dish_margins')->where('channel', 'counter')->delete();
        $this->allowPlaces("'home', 'business'");

        DB::statement('ALTER TABLE catalogue_item_pack_variants DROP CONSTRAINT pack_variants_counter_margin_check');

        Schema::table('catalogue_item_pack_variants', function (Blueprint $table): void {
            $table->dropColumn(['counter_margin_percent', 'counter_margin_amount_minor']);
        });
    }

    private function allowPlaces(string $places): void
    {
        DB::statement('ALTER TABLE dish_margins DROP CONSTRAINT dish_margins_channel_check');
        DB::statement("ALTER TABLE dish_margins ADD CONSTRAINT dish_margins_channel_check CHECK (channel IN ({$places}))");
    }
};
