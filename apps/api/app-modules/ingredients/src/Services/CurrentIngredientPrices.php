<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Services;

use Healthy360\Ingredients\Contracts\IngredientWeeklyPriceLookup;
use Healthy360\Ingredients\Contracts\WeeklyIngredientPrice;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\ReferenceData\Exceptions\UnitConversionUnsupported;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\ReferenceData\Services\UnitConversionService;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\Gate;

/**
 * What each ingredient costs this kitchen today, per its own stock unit: the figure recipes cost
 * with, as the ingredient pages and the workbook show it.
 *
 * Empty for a caller who may not see costs, which is not the same as an ingredient with no price.
 */
final readonly class CurrentIngredientPrices
{
    public function __construct(
        private IngredientWeeklyPriceLookup $prices,
        private UnitConversionService $conversion,
        private TenantContext $context,
    ) {}

    public function visible(): bool
    {
        return $this->context->organisationId() !== null && Gate::allows('inventory.view_costs_organisation');
    }

    /**
     * @param  iterable<Ingredient>  $ingredients
     * @return array<string, array{amount: numeric-string, currency_code: string, unit_code: string|null, source: string, effective_from: string}> by ingredient id; an ingredient with no price is absent
     */
    public function for(iterable $ingredients): array
    {
        $organisationId = $this->context->organisationId();
        $byId = [];

        foreach ($ingredients as $ingredient) {
            $byId[(string) $ingredient->getKey()] = $ingredient;
        }

        if ($byId === [] || $organisationId === null || ! $this->visible()) {
            return [];
        }

        $prices = $this->prices->currentFor($organisationId, array_map(strval(...), array_keys($byId)));
        $units = $prices === [] ? [] : MeasurementUnit::query()->get()->keyBy(static fn (MeasurementUnit $unit): string => (string) $unit->getKey())->all();

        return array_map(fn (WeeklyIngredientPrice $price): array => $this->present($price, $byId[$price->ingredientId], $units), $prices);
    }

    /**
     * @param  array<string, MeasurementUnit>  $units
     * @return array{amount: numeric-string, currency_code: string, unit_code: string|null, source: string, effective_from: string}
     */
    private function present(WeeklyIngredientPrice $price, Ingredient $ingredient, array $units): array
    {
        $quoted = $units[$price->unitId] ?? null;
        $stock = $units[(string) $ingredient->default_unit_id] ?? null;
        $amount = $price->amount;
        $unit = $quoted;

        if ($quoted instanceof MeasurementUnit && $stock instanceof MeasurementUnit) {
            try {
                $amount = $this->conversion->convertPrice($amount, $quoted, $stock, $ingredient->grams_per_unit === null ? null : (string) $ingredient->grams_per_unit, $stock);
                $unit = $stock;
            } catch (UnitConversionUnsupported) {
                // Shown per the unit it was bought in, which is then the only true way to say it.
            }
        }

        return [
            'amount' => $amount,
            'currency_code' => $price->currencyCode,
            'unit_code' => $unit?->code,
            'source' => $price->source,
            'effective_from' => $price->effectiveFrom,
        ];
    }
}
