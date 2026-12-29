<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Http\Controllers;

use Healthy360\Recipes\Assistant\RecipeStepTranslator;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Laravel\Ai\Responses\StructuredAgentResponse;
use Throwable;

/**
 * POST /api/v1/catalogue/recipes/translate-steps — cooking steps in their missing language.
 *
 * Writes nothing. Always 200; the answer has one entry per step sent, in the same order, null where
 * the assistant gave nothing usable — "Arabic" with no Arabic letter in it is nothing usable.
 */
final class RecipeStepTranslateController
{
    public function __invoke(Request $request): JsonResponse
    {
        /** @var array{steps: list<array{to: string, text: string}>} $validated */
        $validated = $request->validate([
            'steps' => ['required', 'list', 'max:100'],
            'steps.*.to' => ['required', 'string', 'in:en,ar'],
            'steps.*.text' => ['required', 'string', 'max:4000'],
        ]);
        $steps = $validated['steps'];
        $answer = null;

        try {
            $response = (new RecipeStepTranslator)->prompt(json_encode(array_map(
                fn (int $number, array $step): array => ['number' => $number, 'to' => $step['to'], 'text' => $step['text']],
                array_keys($steps), $steps,
            ), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
            $answer = $response instanceof StructuredAgentResponse ? $response->toArray() : null;
        } catch (Throwable $error) {
            report($error);
        }

        $texts = [];

        foreach (is_iterable($answer['steps'] ?? null) ? $answer['steps'] : [] as $entry) {
            if (is_array($entry) && is_int($entry['number'] ?? null)) {
                $texts[$entry['number']] = $entry['text'] ?? null;
            }
        }

        return ApiResponse::data([
            'available' => $answer !== null,
            'texts' => array_map(
                fn (int $number, array $step): ?string => $this->usable($texts[$number] ?? null, $step['to']),
                array_keys($steps), $steps,
            ),
        ]);
    }

    private function usable(mixed $value, string $language): ?string
    {
        $script = $language === 'ar' ? '/\p{Arabic}/u' : '/\p{Latin}/u';

        return is_string($value) && preg_match($script, $value) === 1 ? Str::limit(trim($value), 4000, '') : null;
    }
}
