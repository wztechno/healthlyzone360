<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Http\Controllers;

use Healthy360\Recipes\Assistant\RecipeAssistant;
use Healthy360\Recipes\Contracts\RecipeUsageRegistry;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Laravel\Ai\Responses\StructuredAgentResponse;
use Throwable;

/**
 * POST /api/v1/catalogue/recipes/assist — the words the recipe form should suggest for a typed
 * English name.
 *
 * A POST because it spends a model call, not because it writes: nothing here touches a row. Always
 * 200; `available` is false when the assistant did not answer, and every answer it did give is
 * checked here, so an unknown category or an "Arabic" name in Latin letters never reaches the form.
 */
final class RecipeAssistController
{
    public function __invoke(Request $request): JsonResponse
    {
        /** @var array{name_en: string, ingredients?: list<string>} $validated */
        $validated = $request->validate([
            'name_en' => ['required', 'string', 'min:2', 'max:150'],
            'ingredients' => ['sometimes', 'list', 'max:60'],
            'ingredients.*' => ['string', 'max:150'],
        ]);

        $answer = null;

        try {
            $response = (new RecipeAssistant(array_values($validated['ingredients'] ?? [])))->prompt(trim($validated['name_en']));
            $answer = $response instanceof StructuredAgentResponse ? $response->toArray() : null;
        } catch (Throwable $error) {
            report($error);
        }

        $category = $answer['category'] ?? null;

        return ApiResponse::data([
            'available' => $answer !== null,
            'name_ar' => $this->arabic($answer['name_ar'] ?? null, 150),
            'category' => in_array($category, RecipeUsageRegistry::KINDS, true) ? $category : null,
            'description_en' => $this->text($answer['description_en'] ?? null, 500),
            'description_ar' => $this->arabic($answer['description_ar'] ?? null, 500),
        ]);
    }

    private function arabic(mixed $value, int $max): ?string
    {
        $value = $this->text($value, $max);

        return $value !== null && preg_match('/\p{Arabic}/u', $value) === 1 ? $value : null;
    }

    private function text(mixed $value, int $max): ?string
    {
        return is_string($value) && trim($value) !== '' ? Str::limit(trim($value), $max, '') : null;
    }
}
