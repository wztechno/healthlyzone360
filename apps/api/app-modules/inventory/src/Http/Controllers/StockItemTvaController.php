<?php

declare(strict_types=1);

namespace Healthy360\Inventory\Http\Controllers;

use Healthy360\Inventory\Models\StockItem;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * PATCH /api/v1/catalogue/inventory/tva.
 *
 * Sets whether the supplier charges TVA on one ingredient, for this kitchen:
 * the default tick of its receipt lines. Written on the kitchen's own shelves
 * for the ingredient, so it works on a shared library ingredient exactly as on
 * the kitchen's own, and never reaches another kitchen. A receipt line can
 * still change the tick. Gated like the threshold, by `inventory.manage_organisation`.
 */
final class StockItemTvaController
{
    public function __invoke(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ingredient_id' => ['required', 'uuid'],
            'tva_applies' => ['required', 'boolean'],
        ]);

        $updated = StockItem::query()
            ->where('ingredient_id', $validated['ingredient_id'])
            ->whereNull('merged_into_stock_item_id')
            ->update(['tva_applies' => (bool) $validated['tva_applies']]);

        return ApiResponse::data([
            'ingredient_id' => $validated['ingredient_id'],
            'tva_applies' => (bool) $validated['tva_applies'],
            'stock_items' => $updated,
        ]);
    }
}
