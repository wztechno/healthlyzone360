<?php

declare(strict_types=1);

namespace Healthy360\Production\Services;

use Carbon\CarbonImmutable;
use Healthy360\Inventory\Models\StockItem;
use Healthy360\Inventory\Models\StockLevel;
use Healthy360\Inventory\Models\StockReservation;
use Healthy360\Inventory\Services\MealExplosion;
use Healthy360\Inventory\Services\RequirementForecast;
use Healthy360\Inventory\Services\RequirementForecastResult;
use Healthy360\Inventory\Services\ReservationService;
use Healthy360\Inventory\Enums\ReservationStatus;
use Healthy360\Production\Enums\ProductionOrderStatus;
use Healthy360\Production\Models\ProductionOrder;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use RuntimeException;

/**
 * What one branch must have on its shelves to make the batches planned for a
 * window.
 *
 * The batch-side twin of {@see RequirementForecast}. That one adds up what
 * customers' orders need and never looks at a batch; a kitchen that plans
 * Thursday's sauces on Tuesday could see each batch short on its own page and
 * nowhere a list of what to buy for all of them. This is that list, and it
 * answers in the same row shape so one table can draw either.
 *
 * ## Which batches count
 *
 * A batch at this branch, **planned for a day in the window**, that has not
 * started: `draft` or `confirmed`. A batch with no planned day has no day to
 * fall in, so it is in no window (owner ruling, 2026-12-11). A batch in
 * production is not asked about again — its claim is already on the shelf and
 * stays in `reserved` below.
 *
 * ## A confirmed batch is not counted against its own claim
 *
 * Confirming reserves the batch's stock. Were that claim left in `reserved`,
 * the batch would be compared against a shelf it has already emptied for
 * itself and read as short of everything it holds — the mistake
 * {@see ProductionPlanningService::plan()} excludes for one batch, excluded
 * here for the whole set. `reserved` is therefore what *everything else*
 * claims.
 *
 * ## Holes
 *
 * A recipe line that cannot be turned into a shelf quantity contributes no
 * number and one hole on the batch's planned day, exactly as the order-side
 * forecast treats a meal it cannot explode.
 *
 * @phpstan-import-type RequirementRow from RequirementForecastResult
 */
final readonly class BatchRequirementForecast
{
    /** The scale requirements are computed and published at — the explosion's own. */
    private const int SCALE = 6;

    /** The scale every comparison runs at: what `stock_levels.quantity` stores. */
    private const int COMPARISON_SCALE = 4;

    public function __construct(
        private MealExplosion $explosion,
        private ReservationService $reservations,
    ) {}

    /**
     * @return array{result: RequirementForecastResult, batch_count: int}
     */
    public function forBranch(
        string $organisationId,
        string $branchId,
        CarbonImmutable $from,
        CarbonImmutable $to,
    ): array {
        $orders = ProductionOrder::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->where('branch_id', $branchId)
            ->whereIn('status', [ProductionOrderStatus::Draft->value, ProductionOrderStatus::Confirmed->value])
            ->whereNotNull('planned_for')
            ->whereBetween('planned_for', [$from->toDateString(), $to->toDateString()])
            ->orderBy('id')
            ->get(['id', 'recipe_version_id', 'batch_factor', 'planned_for', 'status']);

        if ($orders->isEmpty()) {
            return ['result' => new RequirementForecastResult, 'batch_count' => 0];
        }

        /** @var array<string, RecipeVersion> $versions */
        $versions = RecipeVersion::query()
            ->withoutGlobalScopes()
            ->where('organisation_id', $organisationId)
            ->whereKey($orders->pluck('recipe_version_id')->unique()->values()->all())
            ->get()
            ->keyBy(static fn (RecipeVersion $version): string => (string) $version->getKey())
            ->all();

        /** @var array<string, array{ingredient_id: string, quantity: numeric-string}> $required */
        $required = [];

        /** @var array<string, array<string, true>> $holes date → reason → present */
        $holes = [];

        /** @var list<string> $claiming the confirmed batches, whose own claims are set aside */
        $claiming = [];

        foreach ($orders as $order) {
            $date = $order->planned_for?->toDateString();
            $version = $versions[(string) $order->recipe_version_id] ?? null;

            if ($date === null || ! $version instanceof RecipeVersion) {
                continue;
            }

            if ($order->status === ProductionOrderStatus::Confirmed) {
                $claiming[] = (string) $order->getKey();
            }

            $explosion = $this->explosion->explodeBatch(
                $organisationId,
                $version,
                (string) $order->batch_factor,
                $branchId,
            );

            foreach ([...$explosion->ingredients, ...$explosion->packaging] as $row) {
                $stockItemId = (string) $row['stock_item_id'];

                $required[$stockItemId] ??= ['ingredient_id' => (string) $row['ingredient_id'], 'quantity' => '0'];
                $required[$stockItemId]['quantity'] = bcadd(
                    $required[$stockItemId]['quantity'],
                    $this->numeric((string) $row['quantity']),
                    self::SCALE,
                );
            }

            foreach ($explosion->failures as $failure) {
                $holes[$date][(string) $failure['reason_code']] = true;
            }
        }

        return [
            'result' => new RequirementForecastResult(
                $this->compareAgainstShelf($organisationId, $branchId, $required, $claiming),
                count($holes),
                $this->countReasons($holes),
            ),
            'batch_count' => $orders->count(),
        ];
    }

    /**
     * Each requirement beside the branch's shelf.
     *
     * A shelf with no level row reads as zero, and `available` may go negative
     * where more is claimed than is there — both for the reasons
     * {@see RequirementForecast} gives for the same choices.
     *
     * @param  array<string, array{ingredient_id: string, quantity: numeric-string}>  $required
     * @param  list<string>  $claiming
     * @return list<RequirementRow>
     */
    private function compareAgainstShelf(string $organisationId, string $branchId, array $required, array $claiming): array
    {
        if ($required === []) {
            return [];
        }

        $stockItemIds = array_values(array_map(strval(...), array_keys($required)));

        /** @var array<string, StockItem> $stockItems */
        $stockItems = StockItem::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->whereKey($stockItemIds)
            ->orderBy('code')
            ->get()
            ->keyBy(static fn (StockItem $item): string => (string) $item->getKey())
            ->all();

        /** @var array<string, StockLevel> $levels */
        $levels = StockLevel::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->where('branch_id', $branchId)
            ->whereIn('stock_item_id', $stockItemIds)
            ->get()
            ->keyBy(static fn (StockLevel $level): string => (string) $level->stock_item_id)
            ->all();

        $claimed = $this->reservations->openTotals($branchId, $stockItemIds);
        $own = $this->ownClaims($branchId, $stockItemIds, $claiming);

        $unitIds = array_values(array_filter(array_map(
            static fn (StockItem $item): ?string => $item->unit_id,
            $stockItems,
        )));

        /** @var array<string, MeasurementUnit> $units */
        $units = $unitIds === []
            ? []
            : MeasurementUnit::query()
                ->whereKey($unitIds)
                ->get()
                ->keyBy(static fn (MeasurementUnit $unit): string => (string) $unit->getKey())
                ->all();

        $rows = [];

        foreach ($stockItems as $stockItemId => $stockItem) {
            $stockItemId = (string) $stockItemId;
            $need = $required[$stockItemId]['quantity'];

            $level = $levels[$stockItemId] ?? null;
            $onHand = $level === null ? '0' : $this->numeric((string) $level->quantity);

            $reserved = bcsub($claimed[$stockItemId] ?? '0', $own[$stockItemId] ?? '0', self::COMPARISON_SCALE);
            $available = bcsub($onHand, $reserved, self::COMPARISON_SCALE);

            $short = bccomp($need, $available, self::COMPARISON_SCALE) > 0
                ? bcsub($need, $available, self::COMPARISON_SCALE)
                : bcadd('0', '0', self::COMPARISON_SCALE);

            $unitId = $stockItem->unit_id;

            $rows[] = [
                'ingredient_id' => $required[$stockItemId]['ingredient_id'],
                'stock_item_id' => $stockItemId,
                'code' => $stockItem->code,
                'name_en' => $stockItem->name_en,
                'unit_id' => $unitId,
                'unit_code' => $unitId === null ? null : ($units[$unitId] ?? null)?->code,
                'required' => bcadd($need, '0', self::SCALE),
                'on_hand' => bcadd($onHand, '0', self::COMPARISON_SCALE),
                'reserved' => $reserved,
                'available' => $available,
                'short' => $short,
                'suggested_buy' => $this->suggestedBuy($level?->par_level, $available, $need, $short),
            ];
        }

        return $rows;
    }

    /**
     * What the window's own confirmed batches have claimed, by stock item.
     *
     * @param  list<string>  $stockItemIds
     * @param  list<string>  $claiming
     * @return array<string, numeric-string>
     */
    private function ownClaims(string $branchId, array $stockItemIds, array $claiming): array
    {
        if ($claiming === []) {
            return [];
        }

        $rows = StockReservation::withoutTenancy()
            ->where('branch_id', $branchId)
            ->whereIn('stock_item_id', $stockItemIds)
            ->where('status', ReservationStatus::Open->value)
            ->where('holder_type', StockReservation::HOLDER_PRODUCTION_ORDER)
            ->whereIn('holder_id', $claiming)
            ->get(['stock_item_id', 'quantity']);

        $totals = [];

        foreach ($rows as $row) {
            $stockItemId = (string) $row->stock_item_id;
            $totals[$stockItemId] = bcadd(
                $totals[$stockItemId] ?? '0',
                $this->numeric((string) $row->quantity),
                self::SCALE,
            );
        }

        /** @var array<string, numeric-string> $totals */
        return $totals;
    }

    /**
     * Buy up to par where one is set, the bare shortfall where it is not — the
     * order-side forecast's rule, so the two tabs suggest alike.
     *
     * @param  numeric-string  $available
     * @param  numeric-string  $need
     * @param  numeric-string  $short
     * @return numeric-string
     */
    private function suggestedBuy(?string $parLevel, string $available, string $need, string $short): string
    {
        if ($parLevel === null) {
            return $short;
        }

        $upTo = bcadd(bcsub($this->numeric($parLevel), $available, self::COMPARISON_SCALE), $need, self::COMPARISON_SCALE);

        return bccomp($upTo, '0', self::COMPARISON_SCALE) > 0 ? $upTo : $short;
    }

    /**
     * Hole counts by reason, most days first and then alphabetically.
     *
     * @param  array<string, array<string, true>>  $holes
     * @return array<string, int>
     */
    private function countReasons(array $holes): array
    {
        $counts = [];

        foreach ($holes as $reasons) {
            foreach (array_keys($reasons) as $reason) {
                $counts[(string) $reason] = ($counts[(string) $reason] ?? 0) + 1;
            }
        }

        uksort($counts, static fn (string $left, string $right): int => [$counts[$right], $left] <=> [$counts[$left], $right]);

        return $counts;
    }

    /**
     * bcmath reads a non-numeric string as zero, which would make a requirement
     * free. Loud instead.
     *
     * @return numeric-string
     */
    private function numeric(string $value): string
    {
        if (! is_numeric($value)) {
            throw new RuntimeException("Batch requirement arithmetic received a non-numeric value [{$value}].");
        }

        return $value;
    }
}
