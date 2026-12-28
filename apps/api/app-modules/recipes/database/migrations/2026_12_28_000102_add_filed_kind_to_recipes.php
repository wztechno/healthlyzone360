<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * What a recipe nothing sells is filed under: a pudding base is a dessert, a marinade is a sauce.
 *
 * A sold recipe's kind is still derived from the items selling it, so this is read only while there
 * are none. Null on every existing recipe: nobody has said, and guessing would misfile it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('recipes', function (Blueprint $table): void {
            $table->string('filed_kind', 20)->nullable()
                ->comment('meal | sauce | dressing | frozen_meal | dessert; the kind of a recipe nothing sells, null when nobody has said');
        });

        DB::statement("ALTER TABLE recipes ADD CONSTRAINT recipes_filed_kind_check CHECK (filed_kind IS NULL OR filed_kind IN ('meal', 'sauce', 'dressing', 'frozen_meal', 'dessert'))");
    }

    public function down(): void
    {
        Schema::table('recipes', function (Blueprint $table): void {
            $table->dropColumn('filed_kind');
        });
    }
};
