<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * A pack's price can follow its cost: the kitchen states the margin it keeps, and the price is
 * worked out (recipe editor, "Fixed price / % margin").
 *
 * The price itself stays where every price is — the pack's row on the place's public tariff. These
 * columns hold the rule, and the amount the rule last produced. While the standing price is that
 * amount the rule is in force; a price typed anywhere else differs from it, and is then a fixed
 * price nobody's rule may overwrite. A margin with no amount is waiting for its first cost. No
 * margin is a fixed price, which is every price before this.
 */
return new class extends Migration
{
    private const array PLACES = ['home', 'business'];

    public function up(): void
    {
        Schema::table('catalogue_item_pack_variants', function (Blueprint $table): void {
            foreach (self::PLACES as $place) {
                $table->decimal("{$place}_margin_percent", 5, 2)->nullable();
                $table->integer("{$place}_margin_amount_minor")->nullable();
            }
        });

        foreach (self::PLACES as $place) {
            DB::statement("ALTER TABLE catalogue_item_pack_variants ADD CONSTRAINT pack_variants_{$place}_margin_check CHECK (({$place}_margin_percent IS NULL AND {$place}_margin_amount_minor IS NULL) OR ({$place}_margin_percent > 0 AND {$place}_margin_percent < 100 AND ({$place}_margin_amount_minor IS NULL OR {$place}_margin_amount_minor > 0)))");
        }
    }

    public function down(): void
    {
        foreach (self::PLACES as $place) {
            DB::statement("ALTER TABLE catalogue_item_pack_variants DROP CONSTRAINT pack_variants_{$place}_margin_check");
        }

        Schema::table('catalogue_item_pack_variants', function (Blueprint $table): void {
            $table->dropColumn(['home_margin_percent', 'home_margin_amount_minor', 'business_margin_percent', 'business_margin_amount_minor']);
        });
    }
};
