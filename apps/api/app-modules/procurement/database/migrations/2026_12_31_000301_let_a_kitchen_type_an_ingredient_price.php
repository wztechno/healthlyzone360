<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * A price somebody typed stands as a weekly price (owner ruling, 31 Dec 2026).
 *
 * Stock a kitchen held before it opened the application has no receipt to take a price from. The
 * price typed for it is one row in the same append-only table, under a publication of its own, so
 * every reader of a weekly price reads it with no second path. `kind` is what keeps the weekly run
 * from taking that publication for the week it has still to publish, and the uniqueness of a week's
 * publication applies to the weekly run alone: two prices typed in one second are two facts.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('weekly_price_publications', function (Blueprint $table): void {
            $table->string('kind', 8)->default('weekly')->comment('weekly | typed: the Monday run, or one price typed by hand');
            $table->dropUnique('weekly_price_publications_week_unique');
        });

        DB::statement("ALTER TABLE weekly_price_publications ADD CONSTRAINT weekly_price_publications_kind_check CHECK (kind IN ('weekly', 'typed'))");
        DB::statement("CREATE UNIQUE INDEX weekly_price_publications_week_unique ON weekly_price_publications (organisation_id, purchase_week_start_date, published_at) WHERE kind = 'weekly'");

        DB::statement('ALTER TABLE ingredient_weekly_prices DROP CONSTRAINT ingredient_weekly_prices_source_check');
        DB::statement("ALTER TABLE ingredient_weekly_prices ADD CONSTRAINT ingredient_weekly_prices_source_check CHECK (source IN ('computed', 'carried_forward', 'unpriced', 'typed'))");
    }

    public function down(): void
    {
        DB::statement("DELETE FROM weekly_price_publications WHERE kind = 'typed'");

        DB::statement('ALTER TABLE ingredient_weekly_prices DROP CONSTRAINT ingredient_weekly_prices_source_check');
        DB::statement("ALTER TABLE ingredient_weekly_prices ADD CONSTRAINT ingredient_weekly_prices_source_check CHECK (source IN ('computed', 'carried_forward', 'unpriced'))");

        DB::statement('DROP INDEX weekly_price_publications_week_unique');
        DB::statement('ALTER TABLE weekly_price_publications DROP CONSTRAINT weekly_price_publications_kind_check');

        Schema::table('weekly_price_publications', function (Blueprint $table): void {
            $table->dropColumn('kind');
            $table->unique(['organisation_id', 'purchase_week_start_date', 'published_at'], 'weekly_price_publications_week_unique');
        });
    }
};
