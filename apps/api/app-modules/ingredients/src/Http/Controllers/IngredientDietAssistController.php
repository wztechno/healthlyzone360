<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Http\Controllers;

use Healthy360\Ingredients\Assistant\IngredientAssistService;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Services\AllergenMappingService;
use Healthy360\Ingredients\Services\CatalogueLocator;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * Ask the assistant which diets a saved ingredient fits.
 *
 * A suggestion only: nothing is written. The form ticks the answer and the
 * cook saves it with the ingredient.
 */
final class IngredientDietAssistController
{
    public function __construct(
        private readonly CatalogueLocator $locator,
        private readonly AllergenMappingService $mappings,
        private readonly IngredientAssistService $assistant,
    ) {}

    public function __invoke(string $ingredient): JsonResponse
    {
        $record = $this->locator->ingredient($ingredient);

        $allergenCodes = $this->mappings->mappingsFor($record, $this->mappings->callerLayer())
            ->map(fn (IngredientAllergen $mapping): string => $mapping->allergen_code)
            ->unique()
            ->values()
            ->all();

        return ApiResponse::data($this->assistant->assistDiets($record->name_en, $allergenCodes));
    }
}
