<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Services;

use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientDietClassification;
use Healthy360\ReferenceData\Models\DietClassification;
use Illuminate\Support\Facades\DB;

/**
 * The diets an ingredient fits, read and written in one place.
 *
 * Only the diets a single ingredient can answer are stored: an ingredient is
 * vegan or it is not, whereas "high protein" or "Mediterranean" describes a
 * whole dish. A recipe fits one of these diets when every line does.
 */
final readonly class IngredientDietService
{
    /** The diets an ingredient may carry, in the vocabulary's display order; the rest describe a dish. */
    public const array CODES = [
        'vegetarian', 'vegan', 'pescatarian', 'keto', 'halal_friendly', 'gluten_free', 'dairy_free', 'nut_free',
    ];

    /** Who ticked a diet. */
    public const string SOURCE_AI = 'ai';

    public const string SOURCE_OPERATOR = 'operator';

    public const string SOURCE_RECIPE = 'recipe_derived';

    /**
     * The allergen classes each free-from diet rules out — the same pairs a
     * listing's free-from tags are checked against.
     */
    public const array FREE_FROM = [
        'gluten_free' => ['gluten'],
        'dairy_free' => ['milk'],
        'nut_free' => ['tree_nut', 'peanut'],
    ];

    /**
     * Known, allowed codes only, once each, in the vocabulary's own order.
     *
     * @return list<string>
     */
    public function clean(mixed $codes): array
    {
        $given = [];

        foreach (is_iterable($codes) ? $codes : [] as $code) {
            if (is_string($code)) {
                $given[$code] = true;
            }
        }

        return array_values(array_filter(self::CODES, fn (string $code): bool => isset($given[$code])));
    }

    /**
     * Drop every free-from diet the given allergen classes contradict.
     *
     * @param  list<string>  $codes
     * @param  list<string>  $allergenCodes
     * @return list<string>
     */
    public function withoutContradicted(array $codes, array $allergenCodes): array
    {
        return array_values(array_filter(
            $codes,
            fn (string $code): bool => array_intersect(self::FREE_FROM[$code] ?? [], $allergenCodes) === [],
        ));
    }

    /**
     * @return list<string>
     */
    public function codesFor(Ingredient $ingredient): array
    {
        return $this->codesForMany([(string) $ingredient->getKey()])[(string) $ingredient->getKey()] ?? [];
    }

    /**
     * Diet codes per ingredient. An ingredient with none is absent from the map.
     *
     * @param  list<string>  $ingredientIds
     * @return array<string, list<string>>
     */
    public function codesForMany(array $ingredientIds): array
    {
        if ($ingredientIds === []) {
            return [];
        }

        $rows = DB::table('ingredient_diet_classifications')
            ->join('diet_classifications', 'diet_classifications.id', '=', 'ingredient_diet_classifications.diet_classification_id')
            ->whereIn('ingredient_diet_classifications.ingredient_id', $ingredientIds)
            ->orderBy('diet_classifications.display_order')
            ->get(['ingredient_diet_classifications.ingredient_id', 'diet_classifications.code']);

        $map = [];

        foreach ($rows as $row) {
            $map[(string) $row->ingredient_id][] = (string) $row->code;
        }

        return $map;
    }

    /**
     * Make the ingredient's diets exactly `$codes` and mark it assessed.
     *
     * A diet that was already there keeps the source it was written with; an
     * empty list is a statement — "assessed, none apply" — not a reset.
     *
     * @param  list<string>  $codes
     */
    public function replace(Ingredient $ingredient, array $codes, string $source, bool $touch = true): void
    {
        $codes = $this->clean($codes);
        $ids = DietClassification::query()->whereIn('code', $codes)->pluck('id', 'code');

        DB::transaction(function () use ($ingredient, $codes, $ids, $source, $touch): void {
            $existing = IngredientDietClassification::query()
                ->where('ingredient_id', $ingredient->getKey())
                ->get()
                ->keyBy('diet_classification_id');

            $wanted = [];

            foreach ($codes as $code) {
                $id = $ids[$code] ?? null;

                if ($id === null) {
                    continue;
                }

                $wanted[(string) $id] = true;

                if ($existing->has($id)) {
                    continue;
                }

                $row = new IngredientDietClassification;
                $row->organisation_id = $ingredient->organisation_id;
                $row->ingredient_id = $ingredient->getKey();
                $row->diet_classification_id = $id;
                $row->source = $source;
                $row->save();
            }

            foreach ($existing as $id => $row) {
                if (! isset($wanted[(string) $id])) {
                    $row->delete();
                }
            }

            if ($touch) {
                Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->update(['diets_assessed_at' => now()]);
                $ingredient->diets_assessed_at = now()->toImmutable();
                $ingredient->syncOriginalAttribute('diets_assessed_at');
            }
        });
    }
}
