<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Services;

use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Services\IngredientDietService;

/**
 * A recipe's diets, worked out from its ingredients. Computes; never writes.
 *
 * A recipe fits a diet only when **every** ingredient in it does. An ingredient
 * nobody has assessed withholds every diet — "not said" is not "fits" — and is
 * named so the cook knows which one to fill in. A free-from diet the recipe's
 * own allergen label contradicts is dropped, whatever the ingredients say.
 */
final readonly class DietRollupService
{
    public function __construct(
        private IngredientDietService $diets,
    ) {}

    /**
     * @param  list<Ingredient>  $ingredients  the recipe's line ingredients, repeats allowed
     * @param  list<string>  $allergenCodes  every allergen class on the recipe's rolled-up label
     * @return array{diet_classifications: list<string>, ingredients_without_diets: list<string>}
     */
    public function rollUp(array $ingredients, array $allergenCodes): array
    {
        /** @var array<string, Ingredient> $unique */
        $unique = [];

        foreach ($ingredients as $ingredient) {
            $unique[(string) $ingredient->getKey()] = $ingredient;
        }

        if ($unique === []) {
            return ['diet_classifications' => [], 'ingredients_without_diets' => []];
        }

        $unassessed = array_values(array_map(
            fn (Ingredient $ingredient): string => (string) $ingredient->getKey(),
            array_filter($unique, fn (Ingredient $ingredient): bool => $ingredient->diets_assessed_at === null),
        ));

        if ($unassessed !== []) {
            return ['diet_classifications' => [], 'ingredients_without_diets' => $unassessed];
        }

        $byIngredient = $this->diets->codesForMany(array_keys($unique));
        $shared = IngredientDietService::CODES;

        foreach (array_keys($unique) as $id) {
            $shared = array_values(array_intersect($shared, $byIngredient[$id] ?? []));
        }

        return [
            'diet_classifications' => $this->diets->withoutContradicted($shared, $allergenCodes),
            'ingredients_without_diets' => [],
        ];
    }
}
