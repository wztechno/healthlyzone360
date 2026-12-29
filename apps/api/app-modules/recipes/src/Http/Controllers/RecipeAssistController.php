<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Http\Controllers;

use Healthy360\Recipes\Assistant\RecipeAssistant;
use Healthy360\Recipes\Contracts\RecipeUsageRegistry;
use Healthy360\Recipes\Enums\RecipeStatus;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Database\Eloquent\Builder;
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
 * `existing_matches` is found without the assistant, so it holds when that is down.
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
        $category = in_array($category, RecipeUsageRegistry::KINDS, true) ? $category : null;
        $subcategory = $answer['subcategory'] ?? null;

        return ApiResponse::data([
            'available' => $answer !== null,
            'existing_matches' => $this->existingMatches($validated['name_en']),
            'name_ar' => $this->arabic($answer['name_ar'] ?? null, 150),
            'category' => $category,
            'subcategory' => in_array($subcategory, RecipeAssistant::SUBCATEGORIES[$category ?? ''] ?? [], true) ? $subcategory : null,
            'description_en' => $this->text($answer['description_en'] ?? null, 500),
            'description_ar' => $this->arabic($answer['description_ar'] ?? null, 500),
        ]);
    }

    /**
     * The kitchen's own recipes already carrying this name, whatever its capitals and spacing.
     *
     * @return list<array{id: string, name: array{en: string, ar: string}}>
     */
    private function existingMatches(string $name): array
    {
        $normalised = mb_strtolower(Str::squish($name));

        return array_values(Recipe::query()
            ->where('status', RecipeStatus::Active->value)
            ->where(fn (Builder $query) => $query
                ->whereRaw('lower(name_en) = ?', [$normalised])
                ->orWhereRaw('lower(name_ar) = ?', [$normalised]))
            ->orderBy('name_en')
            ->get(['id', 'name_en', 'name_ar'])
            ->map(fn (Recipe $recipe): array => [
                'id' => (string) $recipe->id,
                'name' => ['en' => (string) $recipe->name_en, 'ar' => (string) $recipe->name_ar],
            ])->all());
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
