<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Contracts;

use Healthy360\Ingredients\Models\Ingredient;

/**
 * Where a price a kitchen types for an ingredient is kept.
 *
 * Asked here and answered by Procurement, which owns what an ingredient costs, for the reason
 * {@see IngredientWeeklyPriceLookup} is: the ingredients module may not depend on it. The price is
 * the kitchen's own, so typing one on a shared-library row neither writes nor copies that row.
 */
interface TypedIngredientPrices
{
    /**
     * @param  numeric-string  $amount  major currency units, per one of the ingredient's stock unit, before TVA
     */
    public function record(string $organisationId, Ingredient $ingredient, string $amount, string $currencyCode): void;
}
