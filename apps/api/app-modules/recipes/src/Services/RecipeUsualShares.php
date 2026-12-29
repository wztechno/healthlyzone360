<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Services;

use Healthy360\Recipes\Enums\RecipeVersionStatus;
use Healthy360\Recipes\Models\RecipeVersionLine;

/**
 * How much of a batch each ingredient usually is, over the kitchen's published recipes.
 *
 * What the recipe form measures a typed quantity against, so 60 kg of cornstarch where 0.60 was
 * meant is asked about. A share of the batch's weight rather than a quantity, because a 5 kg batch
 * and a 50 kg one use the same recipe. Published recipes only: a draft may hold the very slip this
 * is looking for.
 *
 * A line is weighed as the form weighs it: a mass converts, anything else goes through the
 * ingredient's grams per unit, and a litre with no such figure is a kilo. A line nothing can weigh
 * is left out of its batch.
 */
final class RecipeUsualShares
{
    /** One recipe is not a habit. */
    private const int MIN_RECIPES = 2;

    /** @return list<array{ingredient_id: string, recipes: int, low: float, typical: float, high: float}> */
    public function all(): array
    {
        $rows = RecipeVersionLine::query()
            ->join('recipe_versions as version', 'version.id', '=', 'recipe_version_lines.recipe_version_id')
            ->join('ingredients as ingredient', 'ingredient.id', '=', 'recipe_version_lines.ingredient_id')
            ->join('measurement_units as unit', 'unit.id', '=', 'recipe_version_lines.unit_id')
            ->leftJoin('measurement_units as stock_unit', 'stock_unit.id', '=', 'ingredient.default_unit_id')
            ->where('version.status', RecipeVersionStatus::Published->value)
            ->groupBy('version.recipe_id', 'recipe_version_lines.ingredient_id')
            ->selectRaw(<<<'SQL'
                version.recipe_id, recipe_version_lines.ingredient_id,
                sum(recipe_version_lines.quantity * case
                    when unit.dimension = 'mass' then unit.base_ratio
                    when ingredient.grams_per_unit is not null
                        and (unit.id = stock_unit.id or (unit.dimension = 'volume' and stock_unit.dimension = 'volume'))
                        then ingredient.grams_per_unit * unit.base_ratio / stock_unit.base_ratio
                    when unit.dimension = 'volume' then unit.base_ratio
                end) as grams
                SQL)
            ->toBase()
            ->get();

        $batches = $rows->groupBy('recipe_id')->map(fn ($lines): float => (float) $lines->sum('grams'));
        $usual = [];

        foreach ($rows->whereNotNull('grams')->groupBy('ingredient_id') as $ingredientId => $lines) {
            $shares = $lines
                ->filter(fn (object $line): bool => $line->grams > 0)
                ->map(fn (object $line): float => $line->grams / $batches[$line->recipe_id])
                ->sort()
                ->values();

            if ($shares->count() < self::MIN_RECIPES) {
                continue;
            }

            $usual[] = [
                'ingredient_id' => (string) $ingredientId,
                'recipes' => $shares->count(),
                'low' => round((float) $shares->min(), 6),
                'typical' => round((float) $shares->median(), 6),
                'high' => round((float) $shares->max(), 6),
            ];
        }

        return $usual;
    }
}
