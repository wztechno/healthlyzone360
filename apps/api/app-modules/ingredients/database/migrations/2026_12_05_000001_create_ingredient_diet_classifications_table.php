<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Which diets an ingredient fits — vegan, halal friendly, gluten free — so a
 * recipe's diets can be worked out from its lines.
 *
 * One row per (ingredient, diet). A recipe fits a diet only when every one of
 * its ingredients does, so "nobody has said" must differ from "assessed, none
 * apply": `ingredients.diets_assessed_at` carries that. NULL means unassessed,
 * and an unassessed line withholds every diet from the recipe.
 *
 * `source` records who ticked the diet: the assistant (`ai`), a person
 * (`operator`), or a published recipe version writing onto the ingredient it
 * produces (`recipe_derived`).
 *
 * `organisation_id` mirrors the ingredient's own, NULL for a platform-library
 * row. The rows are only ever reached through their `ingredient_id`.
 *
 * **A diet tag is a preference filter, never an allergen statement.** Nothing
 * reads these rows to answer an allergen question.
 *
 * Isolation strategy: `join-rls-parent`.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ingredient_diet_classifications', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('organisation_id')->nullable()->constrained('organisations')->cascadeOnDelete();
            $table->foreignUuid('ingredient_id')->constrained('ingredients')->cascadeOnDelete();
            $table->foreignUuid('diet_classification_id')->constrained('diet_classifications')->restrictOnDelete();
            $table->string('source', 20);
            $table->timestamps();

            $table->unique(['ingredient_id', 'diet_classification_id'], 'ingredient_diet_classifications_unique');
        });

        DB::statement("ALTER TABLE ingredient_diet_classifications ADD CONSTRAINT ingredient_diet_classifications_source_check CHECK (source IN ('ai', 'operator', 'recipe_derived'))");

        Schema::table('ingredients', function (Blueprint $table): void {
            $table->timestampTz('diets_assessed_at')->nullable()
                ->comment('When the diets were last set; NULL = nobody has said, which is not "none apply"');
        });
    }

    public function down(): void
    {
        Schema::table('ingredients', function (Blueprint $table): void {
            $table->dropColumn('diets_assessed_at');
        });

        Schema::dropIfExists('ingredient_diet_classifications');
    }
};
