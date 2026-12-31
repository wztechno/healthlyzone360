<?php

declare(strict_types=1);

namespace Healthy360\Procurement\Services;

use Carbon\CarbonImmutable;
use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Ingredients\Contracts\TypedIngredientPrices;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Inventory\Services\MealExplosion;
use Healthy360\Organisations\Services\OrganisationTimezone;
use Healthy360\Procurement\Enums\WeeklyPriceSource;
use Healthy360\Procurement\Models\IngredientWeeklyPrice;
use Healthy360\Procurement\Models\WeeklyPricePublication;
use Healthy360\ReferenceData\Exceptions\UnitConversionUnsupported;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\ReferenceData\Services\UnitConversionService;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/**
 * A price typed by hand, for stock with no receipt behind it.
 *
 * It does two things, because two things ask what an ingredient costs:
 *
 * 1. **It stands as the weekly price** from this week on, so recipes, margins and batch estimates
 *    read it exactly where they read a purchased average, and Monday's run carries it forward.
 *    A delivery priced later takes over ({@see WeeklyPriceLookup}).
 * 2. **It values what is on the shelf** ({@see IngredientCostService::restate()}), so stock counted
 *    in before the first delivery has a cost when it is sold, and the next delivery blends with it.
 *
 * Both are written against the ingredient the **shelf** holds: a kitchen's copy of a library row
 * shares its original's shelf, and a price kept on the copy would go on standing in front of what
 * the next delivery really cost.
 */
final readonly class TypedPriceService implements TypedIngredientPrices
{
    public function __construct(
        private IngredientCostService $costs,
        private MealExplosion $shelves,
        private UnitConversionService $conversion,
        private OrganisationTimezone $timezones,
        private TenantContext $context,
        private AuditRecorder $audit,
    ) {}

    public function record(string $organisationId, Ingredient $ingredient, string $amount, string $currencyCode): void
    {
        $held = $this->heldBy($organisationId, $ingredient);

        /** @var MeasurementUnit $typedUnit */
        $typedUnit = $ingredient->defaultUnit()->firstOrFail();
        /** @var MeasurementUnit $heldUnit */
        $heldUnit = $held->defaultUnit()->firstOrFail();

        try {
            $perHeldUnit = $this->conversion->convertPrice($amount, $typedUnit, $heldUnit, $ingredient->grams_per_unit === null ? null : (string) $ingredient->grams_per_unit, $typedUnit);
        } catch (UnitConversionUnsupported) {
            // Kept in the unit it was typed in. The shelf counts in one it cannot be told in, so
            // its value is left alone rather than set to a guess.
            $perHeldUnit = null;
        }

        DB::transaction(function () use ($organisationId, $ingredient, $held, $heldUnit, $typedUnit, $amount, $perHeldUnit, $currencyCode): void {
            if ($perHeldUnit !== null) {
                $this->costs->restate($organisationId, $held, $heldUnit, $perHeldUnit, $currencyCode);
            }

            $timezone = $this->timezones->forOrganisationId($organisationId);
            $effectiveFrom = CarbonImmutable::now($timezone)->startOfWeek(CarbonImmutable::MONDAY)->startOfDay();
            $weekStart = $effectiveFrom->subWeek();
            $weekEnd = $effectiveFrom->subDay();

            $publication = new WeeklyPricePublication;
            $publication->organisation_id = $organisationId;
            $publication->kind = WeeklyPricePublication::KIND_TYPED;
            $publication->purchase_week_start_date = $weekStart;
            $publication->purchase_week_end_date = $weekEnd;
            $publication->effective_from_date = $effectiveFrom;
            $publication->timezone = $timezone;
            $publication->published_at = CarbonImmutable::now();
            $publication->ingredient_count = 1;
            $publication->save();

            $price = new IngredientWeeklyPrice;
            $price->organisation_id = $organisationId;
            $price->weekly_price_publication_id = (string) $publication->getKey();
            $price->ingredient_id = (string) $held->getKey();
            $price->purchase_week_start_date = $weekStart;
            $price->purchase_week_end_date = $weekEnd;
            $price->effective_from_date = $effectiveFrom;
            $price->unit_id = (string) ($perHeldUnit === null ? $typedUnit : $heldUnit)->getKey();
            $price->average_unit_amount = $perHeldUnit ?? $amount;
            $price->currency_code = $currencyCode;
            $price->source = WeeklyPriceSource::Typed;
            $price->save();

            // No amount: an audit trail that carried it would be a copy of the cost surface that
            // `inventory.view_costs_organisation` does not reach. The price row itself is the record.
            $this->audit->record(
                'procurement.ingredient_price_typed',
                actorUserId: $this->context->userId(),
                subjectType: 'ingredient',
                subjectId: (string) $ingredient->getKey(),
                metadata: ['weekly_price_publication_id' => (string) $publication->getKey()],
            );
        });
    }

    private function heldBy(string $organisationId, Ingredient $ingredient): Ingredient
    {
        $heldId = $this->shelves->resolveStockItem($organisationId, (string) $ingredient->getKey(), null)?->ingredient_id;

        return $heldId === null || $heldId === (string) $ingredient->getKey()
            ? $ingredient
            : Ingredient::withoutTenancy()->whereKey($heldId)->first() ?? $ingredient;
    }
}
