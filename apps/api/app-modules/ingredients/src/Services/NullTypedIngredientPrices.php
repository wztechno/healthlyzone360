<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Services;

use Healthy360\Ingredients\Contracts\TypedIngredientPrices;
use Healthy360\Ingredients\Models\Ingredient;

/**
 * The answer before Procurement is present: the row keeps its own list price and nothing costs with it.
 */
final class NullTypedIngredientPrices implements TypedIngredientPrices
{
    public function record(string $organisationId, Ingredient $ingredient, string $amount, string $currencyCode): void {}
}
