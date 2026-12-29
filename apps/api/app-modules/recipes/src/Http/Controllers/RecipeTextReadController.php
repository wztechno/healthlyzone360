<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Http\Controllers;

use Healthy360\Recipes\Assistant\RecipeTextReading;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * POST /api/v1/catalogue/recipes/read-text — the ingredient lines in a pasted recipe.
 *
 * Writes nothing, and keeps nothing of what was pasted. Always 200; `available` is false when the
 * assistant did not answer, which is not the same as a text with no ingredients in it.
 */
final class RecipeTextReadController
{
    public function __invoke(Request $request, RecipeTextReading $reading): JsonResponse
    {
        /** @var array{text: string} $validated */
        $validated = $request->validate(['text' => ['required', 'string', 'max:8000']]);
        $lines = $reading->read($validated['text']);

        return ApiResponse::data(['available' => $lines !== null, 'lines' => $lines ?? []]);
    }
}
