<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Http\Controllers;

use Healthy360\Ingredients\Assistant\IngredientGapFiller;
use Healthy360\Ingredients\Services\CatalogueLocator;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Support\Api\Exceptions\StaleLockVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;

/**
 * POST /api/v1/catalogue/ingredients/confirm-suggestions — take the assistant's nutrition and
 * allergens on one or several incomplete ingredients.
 *
 * Each row is its own transaction and names the `lock_version` it was read at, so a suggestion
 * that changed since the person looked is reported `changed` and not taken.
 */
final class IngredientSuggestionConfirmController
{
    public function __invoke(Request $request, IngredientGapFiller $filler, CatalogueLocator $locator): JsonResponse
    {
        /** @var array{ingredients: list<array{id: string, lock_version: int}>} $validated */
        $validated = $request->validate([
            'ingredients' => ['required', 'array', 'min:1', 'max:50'],
            'ingredients.*.id' => ['required', 'uuid', 'distinct'],
            'ingredients.*.lock_version' => ['required', 'integer', 'min:0'],
        ]);
        $results = [];

        foreach ($validated['ingredients'] as $entry) {
            $outcome = 'confirmed';
            $message = null;

            try {
                $filler->confirm($locator->ingredient($entry['id']), $entry['lock_version']);
            } catch (StaleLockVersion) {
                $outcome = 'changed';
            } catch (ApiException $error) {
                $outcome = 'failed';
                $message = implode(' ', Arr::flatten((array) ($error->details['fields'] ?? []))) ?: $error->getMessage();
            }

            $results[] = ['id' => $entry['id'], 'outcome' => $outcome, 'message' => $message];
        }

        return ApiResponse::data(['results' => $results]);
    }
}
