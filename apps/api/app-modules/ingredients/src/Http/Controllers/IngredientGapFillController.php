<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Http\Controllers;

use Healthy360\Ingredients\Assistant\IngredientGapFiller;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;

/**
 * POST /api/v1/catalogue/ingredients/fill-gaps — ask the assistant again for the incomplete
 * ingredients it has no suggestion for. Rows still in the queue are left there, unless they have
 * sat for longer than any retry lasts.
 */
final class IngredientGapFillController
{
    public function __invoke(IngredientGapFiller $filler, TenantContext $context): JsonResponse
    {
        $ids = array_values(Ingredient::withoutTenancy()
            ->where('organisation_id', $context->organisationId())
            ->where(fn ($owed) => $owed->whereRaw("pending_nutrition->>'suggestion' is null and pending_nutrition is not null")
                ->orWhereRaw("pending_allergens->>'suggestion' is null and pending_allergens is not null"))
            ->where(fn ($idle) => $idle->whereNull('ai_fill')->orWhereRaw("ai_fill->>'status' <> 'queued'")->orWhere('updated_at', '<', now()->subHours(2)))
            ->orderBy('source_ref')
            ->pluck('id')->map(static fn (mixed $id): string => (string) $id)->all());

        return ApiResponse::data(['queued' => $filler->queue($ids)]);
    }
}
