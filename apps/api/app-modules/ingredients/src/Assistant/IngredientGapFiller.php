<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Assistant;

use Healthy360\Allergens\Models\Allergen;
use Healthy360\Ingredients\Enums\AllergenMarketScope;
use Healthy360\Ingredients\Enums\AllergenVerificationStatus;
use Healthy360\Ingredients\Enums\IngredientStatus;
use Healthy360\Ingredients\Jobs\FillIngredientGaps;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientCategory;
use Healthy360\Ingredients\Nutrition\NutritionReferenceService;
use Healthy360\Ingredients\Services\AllergenMappingService;
use Healthy360\Ingredients\Services\IngredientCatalogueService;
use Healthy360\Ingredients\Services\IngredientDietService;
use Healthy360\Ingredients\Services\IngredientMutationLock;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Support\Api\Exceptions\StaleLockVersion;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Laravel\Ai\Responses\StructuredAgentResponse;

/**
 * Fills what a workbook import left blank, a group of ingredients at a time, matched by reference.
 *
 * Only blanks are filled; nothing a person typed is replaced. The Arabic name, category, mass of
 * one unit and diets are saved and named in `ai_fill`. Nutrition and allergens are **suggested**
 * — on `pending_nutrition` and `pending_allergens` — and land only through {@see confirm()}, so a
 * recipe cannot publish on an allergen answer nobody checked.
 */
final readonly class IngredientGapFiller
{
    /** Small enough that the model neither skips nor mixes rows, and that a failure costs one group. */
    public const int GROUP = 25;

    public function __construct(
        private IngredientAssistService $assistant,
        private IngredientCatalogueService $catalogue,
        private IngredientDietService $diets,
        private AllergenMappingService $mappings,
        private NutritionReferenceService $references,
        private TenantContext $context,
    ) {}

    /**
     * Queue the rows with a blank the assistant can answer, and say how many that was. Zero when
     * no assistant is configured: the rows stay incomplete for a person to finish.
     *
     * @param  list<string>  $ingredientIds
     */
    public function queue(array $ingredientIds): int
    {
        $organisationId = $this->context->organisationId();

        if ($organisationId === null || blank(config('ai.providers.openai.key'))) {
            return 0;
        }

        $ids = array_values($this->rows($ingredientIds)
            ->filter(fn (Ingredient $row): bool => $this->hasGap($row))
            ->map(static fn (Ingredient $row): string => (string) $row->getKey())->all());

        foreach (array_chunk($ids, self::GROUP) as $group) {
            $this->mark($group, 'queued');
            FillIngredientGaps::dispatch($organisationId, $group)->afterCommit();
        }

        return count($ids);
    }

    /**
     * Ask about one group and save the answers.
     *
     * @param  list<string>  $ingredientIds
     * @return array{queries: array<string, string>, unanswered: list<string>} the USDA search each row still needs, and the rows the model left out, both by ingredient id
     */
    public function fill(array $ingredientIds): array
    {
        $rows = $this->rows($ingredientIds)->load('defaultUnit')->keyBy('source_ref');

        if ($rows->isEmpty()) {
            return ['queries' => [], 'unanswered' => []];
        }

        // Something bought is never the kitchen's own preparation, whatever its name sounds like.
        $categories = array_values(array_filter($this->assistant->selectableCategories(), static fn (array $category): bool => ! in_array('preparation', [$category['code'], $category['parent']], true)));
        $allergens = Allergen::query()->where('is_active', true)->orderBy('code')->pluck('name_en', 'code')->all();

        $answers = $this->answers((new IngredientGapsAssistant(
            categories: array_map(static fn (array $category): string => sprintf('%s — %s — %s', $category['code'], $category['name'], $category['parent'] ?? 'top level'), $categories),
            allergenClasses: array_map(static fn (string $code, string $name): string => $code.' — '.$name, array_keys($allergens), $allergens),
            diets: $this->assistant->dietLines(),
        ))->prompt($rows->map(fn (Ingredient $row): string => implode(' | ', [$row->source_ref, $this->line($row->name_en), $row->defaultUnit->code ?? '']))->implode("\n")), 'ingredients');

        $queries = [];
        $unanswered = [];

        foreach ($rows as $reference => $row) {
            $id = (string) $row->getKey();
            $answer = $answers[$reference] ?? null;

            if ($answer === null) {
                $unanswered[] = $id;

                continue;
            }

            $row = $this->save($row, fn (Ingredient $fresh): array => $this->blanks($fresh, $answer, $categories, array_keys($allergens)));

            if ($row->pending_nutrition !== null) {
                $query = is_string($answer['usda_query'] ?? null) ? $this->line($answer['usda_query']) : '';
                $queries[$id] = mb_substr($query === '' ? $this->line($row->name_en) : $query, 0, 150);
            }
        }

        return ['queries' => $queries, 'unanswered' => $unanswered];
    }

    /**
     * Pick one USDA food per row out of what its search listed, and keep it as the suggestion.
     *
     * @param  array<string, list<array{id: string, label: string, brand: string|null, data_type: string}>>  $choices  by ingredient id
     */
    public function suggestNutrition(array $choices): void
    {
        $rows = $this->rows(array_keys($choices))->keyBy('source_ref');
        $asked = $rows->filter(static fn (Ingredient $row): bool => $choices[(string) $row->getKey()] !== []);
        $picks = [];

        if ($asked->isNotEmpty()) {
            $answers = $this->answers((new NutritionMatchAssistant)->prompt($asked->map(fn (Ingredient $row): string => implode("\n", [
                $row->source_ref.' | '.$this->line($row->name_en),
                ...array_map(fn (int $number, array $choice): string => sprintf('  %d — %s — %s — %s', $number, $this->line($choice['label']), $choice['brand'] ?? 'no brand', $choice['data_type']),
                    array_keys($choices[(string) $row->getKey()]), $choices[(string) $row->getKey()]),
            ]))->implode("\n")), 'matches');

            foreach ($asked as $reference => $row) {
                $number = $answers[$reference]['number'] ?? null;
                $choice = is_int($number) ? ($choices[(string) $row->getKey()][$number] ?? null) : null;

                if ($choice !== null) {
                    $picks[(string) $row->getKey()] = $choice['id'];
                }
            }
        }

        $suggestions = $picks === [] ? [] : $this->references->suggestions(array_values($picks));

        foreach ($rows as $row) {
            $suggestion = $suggestions[$picks[(string) $row->getKey()] ?? ''] ?? null;

            $this->save($row, static fn (Ingredient $fresh): array => $suggestion === null || $fresh->pending_nutrition === null
                ? []
                : ['pending_nutrition' => ['suggestion' => $suggestion]]);
        }
    }

    /**
     * A person's yes to what was suggested for one ingredient: whichever of the two halves has a
     * suggestion lands as confirmed, and the other stays owed.
     *
     * @throws ApiException
     */
    public function confirm(Ingredient $ingredient, int $expectedLockVersion): Ingredient
    {
        return DB::transaction(function () use ($ingredient, $expectedLockVersion): Ingredient {
            IngredientMutationLock::acquire((string) $ingredient->getKey());
            $ingredient->refresh();

            if ($ingredient->lock_version !== $expectedLockVersion) {
                throw new StaleLockVersion($ingredient->lock_version);
            }

            $nutrition = $ingredient->pending_nutrition['suggestion'] ?? null;
            $allergens = $ingredient->pending_allergens['suggestion'] ?? null;

            if (! is_array($nutrition) && ! is_array($allergens)) {
                throw new ApiException(ErrorCode::ValidationFailed, 'There is nothing suggested to confirm.');
            }

            if (is_array($nutrition)) {
                $ingredient = $this->catalogue->confirmSuggestedNutrition($ingredient, $expectedLockVersion);
            }

            if (! is_array($allergens)) {
                return $ingredient;
            }

            $evidence = mb_substr('Suggested by the assistant, confirmed by the kitchen. '.($allergens['reason'] ?? ''), 0, 2000);
            $this->mappings->replace($ingredient, AllergenMarketScope::All, array_map(static fn (array $entry): array => $entry + [
                'verification_status' => AllergenVerificationStatus::Verified->value,
                'evidence' => $evidence,
            ], $allergens['allergens']));
            $ingredient = $this->mappings->confirm($ingredient->refresh(), $this->mappings->reviewToken($ingredient), $evidence, null, $allergens['allergens'] === []);

            return $ingredient;
        });
    }

    /** @param list<string> $ingredientIds */
    public function mark(array $ingredientIds, string $status): void
    {
        foreach ($this->rows($ingredientIds) as $row) {
            Ingredient::withoutTenancy()->whereKey($row->getKey())->update(['ai_fill' => ['status' => $status, 'fields' => $row->ai_fill['fields'] ?? []]]);
        }
    }

    /**
     * The kitchen's own food rows among these, live ones only. Every read and write here goes
     * through it, so an id from another kitchen reaches nothing.
     *
     * @param  list<string>  $ingredientIds
     * @return Collection<int, Ingredient>
     */
    private function rows(array $ingredientIds): Collection
    {
        return Ingredient::withoutTenancy()
            ->where('organisation_id', $this->context->organisationId())
            ->whereIn('id', $ingredientIds)
            ->where('status', '!=', IngredientStatus::Archived->value)
            ->excludingPackaging()
            ->orderBy('source_ref')
            ->get();
    }

    private function hasGap(Ingredient $row): bool
    {
        return ($row->pending_nutrition !== null && ($row->pending_nutrition['suggestion'] ?? null) === null)
            || ($row->pending_allergens !== null && ($row->pending_allergens['suggestion'] ?? null) === null)
            || $row->name_ar === ''
            || $row->ingredient_category_id === null
            || $row->diets_assessed_at === null
            || ($row->grams_per_unit === null && isset(IngredientAssistService::GRAMS_PER_UNIT_BOUNDS[$row->defaultUnit->code ?? '']));
    }

    /**
     * The answer reduced to what this row still lacks, as attributes. Read against the row as it
     * is now, not as it was when the question was asked.
     *
     * @param  array<string, mixed>  $answer
     * @param  list<array{code: string, name: string, parent: string|null}>  $categories
     * @param  list<string>  $allergenCodes
     * @return array<string, mixed>
     */
    private function blanks(Ingredient $row, array $answer, array $categories, array $allergenCodes): array
    {
        $attributes = [];
        $fields = [];
        $nameAr = $this->assistant->arabic($answer['name_ar'] ?? null);

        if ($row->name_ar === '' && $nameAr !== null) {
            $attributes['name_ar'] = mb_substr($nameAr, 0, 255);
            $fields[] = 'name_ar';
        }

        if ($row->ingredient_category_id === null) {
            [$category, $subcategory] = $this->assistant->categoryPair($categories, $answer['category_code'] ?? null, $answer['subcategory_code'] ?? null);

            if ($category !== null) {
                $ids = IngredientCategory::query()->whereIn('code', array_filter([$category, $subcategory]))
                    ->orderByRaw('organisation_id nulls first')->pluck('id', 'code');
                $attributes['ingredient_category_id'] = $ids[$category] ?? null;
                $attributes['ingredient_subcategory_id'] = $subcategory === null ? null : ($ids[$subcategory] ?? null);
                $fields[] = 'category';
            }
        }

        $grams = $answer['grams_per_unit'] ?? null;
        $bounds = IngredientAssistService::GRAMS_PER_UNIT_BOUNDS[$row->defaultUnit->code ?? ''] ?? null;

        if ($row->grams_per_unit === null && $bounds !== null && (is_int($grams) || is_float($grams)) && $grams >= $bounds[0] && $grams <= $bounds[1]) {
            $attributes['grams_per_unit'] = (string) round((float) $grams, 1);
            $fields[] = 'grams_per_unit';
        }

        $suggested = $this->assistant->allergenCodes($answer['allergens'] ?? [], $allergenCodes);

        if ($row->pending_allergens !== null && ($row->pending_allergens['suggestion'] ?? null) === null) {
            $reason = $answer['allergens_reason'] ?? null;
            $attributes['pending_allergens'] = ['suggestion' => [
                'allergens' => array_map(static fn (array $entry): array => ['allergen_code' => $entry['code'], 'containment' => $entry['containment']], $suggested),
                'reason' => is_string($reason) && trim($reason) !== '' ? mb_substr(trim($reason), 0, 300) : null,
            ]];
        }

        if ($row->diets_assessed_at === null) {
            // What the kitchen declared rules a free-from diet out as surely as what the model read.
            $declared = array_map(static fn ($mapping): string => $mapping->allergen_code, $this->mappings->mappingsForMany([(string) $row->getKey()], $row->organisation_id)[(string) $row->getKey()] ?? []);
            $attributes['diet_classifications'] = $this->diets->withoutContradicted(
                $this->diets->clean($answer['diets'] ?? []),
                [...array_column($suggested, 'code'), ...$declared],
            );
            $fields[] = 'diets';
        }

        if ($fields !== []) {
            $attributes['ai_fill'] = ['status' => $row->ai_fill['status'] ?? 'queued', 'fields' => array_values(array_unique([...($row->ai_fill['fields'] ?? []), ...$fields]))];
        }

        return $attributes;
    }

    /**
     * Read the row again under its lock, work out what to write, and write it as one change.
     *
     * @param  callable(Ingredient): array<string, mixed>  $attributes
     */
    private function save(Ingredient $row, callable $attributes): Ingredient
    {
        return DB::transaction(function () use ($row, $attributes): Ingredient {
            IngredientMutationLock::acquire((string) $row->getKey());
            $row = $row->refresh()->load('defaultUnit');
            $changes = $attributes($row);

            if (array_key_exists('diet_classifications', $changes)) {
                $this->diets->replace($row, $changes['diet_classifications'], IngredientDietService::SOURCE_AI);
                unset($changes['diet_classifications']);
            }

            return $changes === [] ? $row : $this->catalogue->update($row, $changes, $row->lock_version);
        });
    }

    /**
     * The model's list keyed by reference. A reference answered twice keeps its first answer.
     *
     * @return array<string, array<string, mixed>>
     */
    private function answers(mixed $response, string $key): array
    {
        $answers = [];

        foreach ($response instanceof StructuredAgentResponse ? (array) ($response->toArray()[$key] ?? []) : [] as $answer) {
            if (is_array($answer) && is_string($answer['reference'] ?? null)) {
                $answers[trim($answer['reference'])] ??= $answer;
            }
        }

        return $answers;
    }

    /** One line of a list the model reads: a name cannot open a second one. */
    private function line(string $text): string
    {
        return trim((string) preg_replace('/[\s|]+/u', ' ', $text));
    }
}
