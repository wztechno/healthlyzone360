<?php

declare(strict_types=1);

use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Procurement\Services\TypedPriceService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Query\Builder;

/**
 * Unit prices a kitchen typed before anything read them (the new-ingredient window and the import)
 * now cost its recipes and value its shelf. An ingredient that has already been bought at a price,
 * or priced for a week, keeps what it has: that figure is newer than the typed one.
 */
return new class extends Migration
{
    public function up(): void
    {
        $typed = app(TypedPriceService::class);

        Ingredient::withoutTenancy()
            ->whereNotNull('organisation_id')
            ->whereNotNull('unit_price_amount')
            ->whereNotExists(fn (Builder $cost) => $cost->from('ingredient_stock_costs')
                ->whereColumn('ingredient_stock_costs.organisation_id', 'ingredients.organisation_id')
                ->where(fn (Builder $pair) => $pair
                    ->whereColumn('ingredient_stock_costs.ingredient_id', 'ingredients.id')
                    ->orWhereColumn('ingredient_stock_costs.ingredient_id', 'ingredients.forked_from_ingredient_id')))
            ->whereNotExists(fn (Builder $price) => $price->from('ingredient_weekly_prices')
                ->whereColumn('ingredient_weekly_prices.organisation_id', 'ingredients.organisation_id')
                ->where(fn (Builder $pair) => $pair
                    ->whereColumn('ingredient_weekly_prices.ingredient_id', 'ingredients.id')
                    ->orWhereColumn('ingredient_weekly_prices.ingredient_id', 'ingredients.forked_from_ingredient_id')))
            ->eachById(function (Ingredient $ingredient) use ($typed): void {
                if ($ingredient->unit_price_amount === null) {
                    return;
                }

                $typed->record((string) $ingredient->organisation_id, $ingredient, $ingredient->unit_price_amount, (string) $ingredient->price_currency_code);
            });
    }

    public function down(): void {}
};
