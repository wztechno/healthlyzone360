<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The day a batch is meant to be made.
 *
 * **Not `production_date`.** That one is the day the batch *was* made, written
 * at completion and printed on the label. This is the intention: a kitchen
 * planning Thursday's runs on Tuesday says so here, and nothing reads it as a
 * fact about food on a shelf.
 *
 * Nullable, and every existing row stays null: a batch opened without a day
 * was not planned for one, and inventing "the day it was created" would put a
 * date on the desk nobody chose.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('production_orders', function (Blueprint $table): void {
            $table->date('planned_for')->nullable()->after('batch_factor')
                ->comment('The branch-local day the batch is meant to be made; an intention, never the production date');
        });
    }

    public function down(): void
    {
        Schema::table('production_orders', function (Blueprint $table): void {
            $table->dropColumn('planned_for');
        });
    }
};
