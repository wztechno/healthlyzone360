<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Http\Controllers;

use Healthy360\Ingredients\Contracts\TypedIngredientPrices;
use Healthy360\Ingredients\Services\CatalogueLocator;
use Healthy360\Ingredients\Services\CurrentIngredientPrices;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * PUT /api/v1/catalogue/ingredients/{ingredient}/price — what one stock unit costs this kitchen,
 * typed by hand.
 *
 * For stock held before the first delivery, or a price the kitchen knows better than its receipts.
 * It belongs to the kitchen, so a shared-library ingredient takes one without being copied, and it
 * needs no `If-Match`: nothing on the ingredient row changes. Zero is a real answer (tap water);
 * an ingredient nobody has priced is simply absent.
 */
final class IngredientPriceController
{
    public function __invoke(
        Request $request,
        string $ingredient,
        CatalogueLocator $locator,
        TypedIngredientPrices $typed,
        CurrentIngredientPrices $prices,
        TenantContext $context,
    ): JsonResponse {
        $record = $locator->ingredient($ingredient);

        $validated = $request->validate([
            'amount' => ['required', 'decimal:0,6', 'min:0', 'max:999999999999.999999'],
            'currency_code' => ['required', 'string', 'size:3', Rule::exists('currencies', 'code')],
        ]);

        /** @var numeric-string $amount */
        $amount = (string) $validated['amount'];
        $typed->record((string) $context->organisationId(), $record, $amount, (string) $validated['currency_code']);

        return ApiResponse::data([
            'ingredient_id' => (string) $record->getKey(),
            'current_price' => $prices->for([$record])[(string) $record->getKey()] ?? null,
        ]);
    }
}
