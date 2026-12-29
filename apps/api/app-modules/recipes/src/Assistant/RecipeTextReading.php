<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Assistant;

use Healthy360\Ingredients\Assistant\IngredientAssistService;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAlias;
use Illuminate\Support\Str;
use Laravel\Ai\Responses\StructuredAgentResponse;
use Throwable;

/**
 * A pasted recipe as lines the cook can check. Nothing here writes to a row.
 *
 * Every part of the model's answer is checked: a line whose words are not in the text is dropped, an
 * ingredient number has to be one it was given, and a unit or a quantity that is not usable becomes
 * null, which the form shows as "Check the quantity" rather than as a guess. A name that is word for
 * word one of the kitchen's own — or one of its aliases — is matched here whatever the model said.
 */
final readonly class RecipeTextReading
{
    private const int MAX_LINES = 100;

    public function __construct(private IngredientAssistService $catalogue) {}

    /**
     * Null when the assistant did not answer.
     *
     * @return list<array{source: string, name_en: string|null, name_ar: string|null, quantity: float|null, unit: string|null, ingredient_id: string|null}>|null
     */
    public function read(string $text): ?array
    {
        $ingredients = $this->catalogue->visible()->orderBy('name_en')->get(['id', 'name_en', 'name_ar'])->values();

        try {
            $response = (new RecipeTextReader(array_values($ingredients->map(
                fn (Ingredient $row, int $number): string => sprintf('%d — %s — %s', $number, $row->name_en, $row->name_ar),
            )->all())))->prompt($text);
        } catch (Throwable $error) {
            report($error);

            return null;
        }

        if (! $response instanceof StructuredAgentResponse) {
            return null;
        }

        $answer = $response->toArray();
        $haystack = $this->squash($text);
        $byName = $this->byName($ingredients->all());
        $lines = [];

        foreach (is_iterable($answer['lines'] ?? null) ? $answer['lines'] : [] as $entry) {
            $source = is_array($entry) ? $this->text($entry['source'] ?? null) : null;

            // Words the text does not have were not read from it.
            if ($source === null || ! str_contains($haystack, $this->squash($source))) {
                continue;
            }

            $nameEn = $this->text($entry['name_en'] ?? null);
            $nameAr = $this->text($entry['name_ar'] ?? null);
            $number = $entry['ingredient'] ?? null;
            $quantity = $entry['quantity'] ?? null;
            $picked = is_int($number) ? $ingredients->get($number) : null;

            $lines[] = [
                'source' => $source,
                'name_en' => $nameEn,
                'name_ar' => $nameAr !== null && preg_match('/\p{Arabic}/u', $nameAr) === 1 ? $nameAr : null,
                'quantity' => is_numeric($quantity) && $quantity > 0 && $quantity < 1_000_000 ? (float) $quantity : null,
                'unit' => in_array($entry['unit'] ?? null, RecipeTextReader::UNITS, true) ? $entry['unit'] : null,
                'ingredient_id' => $this->named($byName, $nameEn, $nameAr) ?? ($picked === null ? null : (string) $picked->id),
            ];

            if (count($lines) === self::MAX_LINES) {
                break;
            }
        }

        return $lines;
    }

    /**
     * The kitchen's ingredients by every name they go by. A name two of them share finds neither.
     *
     * @param  array<int, Ingredient>  $ingredients
     * @return array<string, string|false>
     */
    private function byName(array $ingredients): array
    {
        $byName = [];
        $add = function (?string $name, string $id) use (&$byName): void {
            if ($name === null || trim($name) === '') {
                return;
            }
            $key = IngredientAlias::normalise($name);
            $byName[$key] = ($byName[$key] ?? $id) === $id ? $id : false;
        };

        foreach ($ingredients as $row) {
            $add($row->name_en, (string) $row->id);
            $add($row->name_ar, (string) $row->id);
        }

        $aliases = IngredientAlias::query()
            ->whereIn('ingredient_id', array_map(fn (Ingredient $row): string => (string) $row->id, $ingredients))
            ->get(['ingredient_id', 'alias']);

        foreach ($aliases as $alias) {
            $add($alias->alias, (string) $alias->ingredient_id);
        }

        return $byName;
    }

    /** @param  array<string, string|false>  $byName */
    private function named(array $byName, ?string ...$names): ?string
    {
        foreach ($names as $name) {
            $found = $name === null ? null : ($byName[IngredientAlias::normalise($name)] ?? null);

            if (is_string($found)) {
                return $found;
            }
        }

        return null;
    }

    private function squash(string $value): string
    {
        return mb_strtolower((string) preg_replace('/\s+/u', '', $value));
    }

    private function text(mixed $value): ?string
    {
        return is_string($value) && trim($value) !== '' ? Str::limit(trim($value), 150, '') : null;
    }
}
