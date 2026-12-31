<?php

declare(strict_types=1);

namespace Healthy360\Procurement\Services;

use Carbon\CarbonImmutable;
use Healthy360\Inventory\Contracts\ProductionValuationLedger;
use Healthy360\Inventory\Models\OrderConsumptionException;
use Healthy360\Inventory\Models\OrderLineEstimatedCost;
use Healthy360\Inventory\Models\StockMovement;
use Healthy360\Inventory\Services\ConsumptionValuation;
use Healthy360\Orders\Models\Order;
use Healthy360\Orders\Models\OrderLine;
use Healthy360\ReferenceData\Models\Currency;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * The monthly cost report (INV1.4): a manager's read of one kitchen's economics,
 * month by month — what was spent buying stock, what the food sold cost (COGS),
 * what it sold for (revenue), and the margin between the last two.
 *
 * Nothing here is stored. There is no period-close table: the report is computed
 * live over the same indexed rows the rest of the feature already writes — goods
 * receipt lines (INV1.1), consume/waste movements (INV1.2), and the orders book
 * (C1) — so it can never disagree with the ledgers it reconciles.
 *
 * ## The three amounts and where each is read
 *
 * - **Spend** = Σ `goods_receipt_lines.line_total_amount`, bucketed by the month
 *   of the receipt's `received_on` and grouped by `cost_currency_code`. Major-unit
 *   decimals, the browsable detail behind which is the purchases ledger. Read
 *   through {@see ProcurementSpendQuery} rather than computed here — see below.
 * - **COGS** = Σ `stock_movements.cost_amount` for `reason = consume` /
 *   `reference_type = order`, bucketed by the movement's `created_at` and grouped
 *   by `cost_currency_code`. Major-unit decimals. A cancelled order's consume is
 *   **excluded** — see below.
 * - **Revenue** = Σ `orders.subtotal_minor` for orders in `confirmed`/`fulfilled`,
 *   bucketed by `confirmed_at` and grouped by `currency_code`. The food alone:
 *   a delivery fee pays for a driver, and against food cost it would read as
 *   margin. Integer *minor* units, converted to major for display (see the
 *   unit-scale note). Published **net of refunds**: see below.
 * - **Refunds** = Σ `order_refunds.amount_minor` for completed entries of kind
 *   `refund`, bucketed by the month the money went back. See below.
 * - **Courier expenses** = Σ `cash_settlements.expense_minor`, the couriers'
 *   fees on prepaid runs that the kitchen paid, bucketed by the hand-in's
 *   `recorded_at` and grouped by `currency_code`. Minor units, converted to
 *   major. An operating line: it is **not** part of COGS, and the gross margin
 *   does not deduct it.
 * - **TVA owed** = sales TVA (Σ `orders.tva_minor`, the revenue's own orders and
 *   month, converted to major) minus purchase TVA (the receipts' `tax_amount`,
 *   read with the spend on `received_on`). Gross of refunds: a refund names no
 *   TVA share, so the net is labelled "before refunds" rather than guessed.
 * - **Waste value** = Σ `stock_movements.cost_amount` for `reason = waste` when a
 *   cost is present; the total wasted *quantity* is reported alongside as the
 *   honest note for the (current) common case where waste carries no cost.
 *
 * ## Cancelled orders are excluded, not netted
 *
 * A cancelled order's original consume movement stays in the append-only ledger;
 * its reversal is an `adjust` / `order_reversal` movement that carries **no cost**
 * (INV1.2), so a numeric net-out is impossible — there is no cost figure to
 * subtract. This report therefore excludes a consume whose order is `cancelled`,
 * joining each consume movement to its order by `reference_id` and dropping the
 * cancelled ones. That is coherent with the revenue side, which counts only
 * `confirmed`/`fulfilled` orders: the same order set drives both figures, so the
 * margin is the margin on food actually sold.
 *
 * ## Refunds come off revenue in the month the money went back
 *
 * `revenue_amount` is net of them, so the margin is too, and `refunds_amount` says
 * how much came off. The month a refund lands in is the month it completed rather
 * than the month of the sale, so a month somebody has already read does not move
 * under them; a refund the following month reads as that month's cost of the
 * mistake. A `receipt_correction` is left out: it says a payment was written down
 * by mistake, and the food was still sold. So is a refund on a cancelled order,
 * whose revenue was never counted.
 *
 * Revenue here is the food alone and a refund can include the delivery fee, so each
 * order's refunds count up to its subtotal and no further. The line-of-business
 * split stays gross, because a refund names no line.
 *
 * ## Month anchors coincide where it matters
 *
 * COGS is bucketed by the consume movement's `created_at` and revenue by the
 * order's `confirmed_at`. The consume movement is written *during* the confirm
 * transaction, so the two timestamps fall in the same month — a sale and the
 * COGS it incurred land in one bucket, which is what makes the monthly margin
 * mean something.
 *
 * ## Unit scale: minor vs major
 *
 * Revenue is `bigint` minor units (a customer receipt figure); spend, COGS and
 * waste are `decimal(18,6)` major units (a valuation figure). They are never
 * summed at different scales: revenue is converted to major by dividing by
 * `10 ^ currency.minor_units` before it sits beside COGS, and the margin is a
 * major-unit subtraction. bcmath throughout — a float would drift a real
 * month's money.
 *
 * ## Never across currencies
 *
 * Every figure is grouped by its currency and a report row is one
 * `(month, currency)` pair. There is no exchange rate in this system (§4.4), so
 * a total across two currencies would be a number nobody could reconcile — the
 * report keeps them on separate rows instead.
 *
 * ## One spend aggregation, shared with the weekly/monthly summary (SUP6)
 *
 * §3.7: "Extract/reuse the procurement spend aggregation so the monthly report
 * and new weekly/monthly purchase summary cannot disagree." The purchasing side
 * of this report is therefore a **month-grouped read of
 * {@see ProcurementSpendQuery}** rather than a query of its own. The predicate is
 * unchanged — a line total and a currency both present — so no figure moves,
 * with one deliberate exception: the bucket is now the receipt's branch-local
 * `received_on` rather than its UTC `received_at`. That is the column SUP5 added
 * for exactly this purpose, and it is the correct one: a van unloaded at 21:30 in
 * Dubai on the last of the month is that month's spend, and the UTC instant would
 * file it in the next one. The two agree for every receipt whose branch runs on
 * UTC and differ only at a month boundary, always in favour of the business date.
 *
 * ## A margin is withheld, never published short
 *
 * A margin over the costed half of a month reads exactly like a complete one and
 * is too high. So `gross_margin_amount` and `gross_margin_percent` are null, and
 * `is_margin_withheld` true, whenever the month's cost is known to be incomplete:
 * a consumption exception, or a sold line that drew no stock (a dish on sale
 * with an empty recipe draws nothing and lands here). The counts on the row are
 * the staff explanation. A missing *estimate* does not withhold it: that only says
 * what was expected, and the line may still carry a real cost.
 *
 * A missing **price** is the exception (owner ruling, 31 Dec 2026): the stock is
 * known to have been used, so it counts as zero, the margin is published, and
 * `is_margin_missing_prices` says it reads high.
 *
 * ## Data quality
 *
 * Two different figures can be understated, so there are two different flags and
 * they are deliberately not merged.
 *
 * When a confirmed order could not fully value its consumption — a missing
 * moving-average cost, an unconvertible unit — INV1.2 recorded an
 * {@see OrderConsumptionException} rather than guessing. A month with unresolved
 * exceptions has an **understated COGS**, so the row is flagged rather than
 * presented as authoritative. The flag counts exceptions on non-cancelled orders,
 * anchored on the order's `confirmed_at` month to match the COGS it undermines.
 *
 * Separately, §3.6 requires that "reports flag the affected week/month until
 * every receipt is complete". A month holding a delivery whose invoice has not
 * arrived has an **understated spend**, which is a different number failing for a
 * different reason, so it carries its own `is_spend_complete` with the two counts
 * behind it. Folding either into the other would leave a reader unable to tell
 * which figure to distrust.
 *
 * Both are month facts rather than currency facts — an unpriced line has no
 * currency at all — so, exactly like `waste_quantity`, they repeat across a
 * month's currency rows. One consequence is worth stating plainly: a month whose
 * *only* activity is unpriced receipts produces no row here at all, because no
 * currency key exists for it, and there is nothing to flag. The weekly/monthly
 * spend summary is where such a period appears — as a period with an empty
 * `totals_by_currency` and `is_complete: false`.
 */
final readonly class MonthlyCostReportService
{
    private const int SCALE = 6;

    private const int PERCENT_SCALE = 2;

    public function __construct(
        private ProcurementSpendQuery $spend,
        /*
         * Asked through Inventory's port rather than read off
         * `production_orders` (PROD1). Production depends on Procurement for the
         * finished-goods blend, so a direct reference here would close a cycle —
         * and a raw `DB::table('production_orders')` would dodge the module
         * registry rather than satisfy it, leaving the coupling just as real and
         * no longer visible.
         */
        private ProductionValuationLedger $production,
    ) {}

    /**
     * Compute the report rows for one organisation, optionally bounded to a month
     * range. `from`/`to` are inclusive `YYYY-MM` bounds on each figure's own
     * anchor month.
     *
     * @return list<array{
     *     month: string,
     *     currency_code: string,
     *     spend_amount: numeric-string,
     *     cogs_amount: numeric-string,
     *     waste_amount: numeric-string|null,
     *     waste_quantity: numeric-string|null,
     *     revenue_amount: numeric-string,
     *     refunds_amount: numeric-string,
     *     courier_expense_amount: numeric-string,
     *     sales_tva_amount: numeric-string,
     *     purchase_tva_amount: numeric-string,
     *     net_tva_amount: numeric-string,
     *     gross_margin_amount: numeric-string|null,
     *     gross_margin_percent: numeric-string|null,
     *     is_margin_withheld: bool,
     *     is_margin_missing_prices: bool,
     *     meal_revenue_amount: numeric-string,
     *     product_revenue_amount: numeric-string,
     *     other_revenue_amount: numeric-string,
     *     meal_cogs_amount: numeric-string,
     *     product_cogs_amount: numeric-string,
     *     other_cogs_amount: numeric-string,
     *     production_consumption_amount: numeric-string,
     *     production_waste_amount: numeric-string,
     *     production_yield_value_amount: numeric-string,
     *     estimated_cogs_amount: numeric-string|null,
     *     estimated_margin_amount: numeric-string|null,
     *     estimated_margin_percent: numeric-string|null,
     *     unestimated_line_count: int,
     *     is_estimate_complete: bool,
     *     uncosted_line_count: int,
     *     has_data_quality_flag: bool,
     *     exception_count: int,
     *     is_spend_complete: bool,
     *     unpriced_line_count: int,
     *     valuation_pending_line_count: int,
     *     is_production_valuation_complete: bool,
     *     unvalued_batch_count: int
     * }>
     */
    public function forOrganisation(string $organisationId, ?string $from = null, ?string $to = null): array
    {
        $minorUnits = $this->minorUnitsByCurrency();

        $spendPeriods = $this->spendPeriods($organisationId, $from, $to);
        $spend = $this->spendByMonthCurrency($spendPeriods);
        $spendQuality = $this->spendQualityByMonth($spendPeriods);
        $cogs = $this->cogsByMonthCurrency($organisationId, $from, $to);
        $cogsSplit = $this->cogsSplitByMonthCurrency($organisationId, $from, $to);
        $waste = $this->wasteByMonthCurrency($organisationId, $from, $to);
        $wasteQuantity = $this->wasteQuantityByMonth($organisationId, $from, $to);
        $revenue = $this->revenueByMonthCurrency($organisationId, $from, $to);
        $salesTva = $this->revenueByMonthCurrency($organisationId, $from, $to, 'orders.tva_minor');
        $purchaseTva = $this->spendByMonthCurrency($spendPeriods, 'tax_total');
        $refunds = $this->refundsByMonthCurrency($organisationId, $from, $to);
        $courierExpense = $this->courierExpenseByMonthCurrency($organisationId, $from, $to);
        $revenueSplit = $this->revenueSplitByMonthCurrency($organisationId, $from, $to);
        $exceptions = $this->exceptionCountByMonth($organisationId, $from, $to);
        $productionConsumption = $this->productionMovementByMonthCurrency($organisationId, 'consume', $from, $to);
        $productionWaste = $this->productionMovementByMonthCurrency($organisationId, 'waste', $from, $to);
        $productionYield = $this->productionMovementByMonthCurrency($organisationId, 'yield', $from, $to);
        $estimates = $this->estimatedCogsByMonthCurrency($organisationId, $from, $to);
        $unestimated = $this->unestimatedLineCountByMonth($organisationId, $from, $to);
        $uncosted = $this->uncostedLineCountByMonth($organisationId, $from, $to);
        $undrawn = $this->uncostedLineCountByMonth($organisationId, $from, $to, drewNothing: true);
        $unpricedExceptions = $this->exceptionCountByMonth($organisationId, $from, $to, [ConsumptionValuation::NO_COST]);
        $partialEstimates = $this->partialEstimateCountByMonth($organisationId, $from, $to);
        $unvaluedBatches = $this->production->unvaluedBatchCountByMonth($organisationId, $from, $to);

        // Union every (month, currency) key any source produced — a month may
        // have spend without a sale, or a sale without a receipt that month.
        $keys = [];
        foreach ([$spend, $cogs, $waste, $revenue, $salesTva, $purchaseTva, $refunds, $courierExpense, $productionConsumption, $productionWaste, $productionYield, $estimates] as $source) {
            foreach ($source as $month => $byCurrency) {
                foreach (array_keys($byCurrency) as $currency) {
                    $keys[$month.'|'.$currency] = ['month' => $month, 'currency' => $currency];
                }
            }
        }

        $rows = [];

        foreach ($keys as ['month' => $month, 'currency' => $currency]) {
            $spendAmount = $spend[$month][$currency] ?? '0';
            $cogsAmount = $cogs[$month][$currency] ?? '0';
            $wasteAmount = $waste[$month][$currency] ?? null;

            $refundsMinor = $refunds[$month][$currency] ?? '0';
            $revenueMinor = bcsub($revenue[$month][$currency] ?? '0', $refundsMinor, 0);
            $revenueAmount = $this->minorToMajor($revenueMinor, $currency, $minorUnits);

            // TVA owed, before refunds: what the month's sales collected less what
            // its deliveries paid, both already in major units here.
            $salesTvaAmount = $this->minorToMajor($salesTva[$month][$currency] ?? '0', $currency, $minorUnits);
            $purchaseTvaAmount = $purchaseTva[$month][$currency] ?? '0';

            $split = $revenueSplit[$month][$currency] ?? [];
            $mealRevenue = $this->minorToMajor($split['meal'] ?? '0', $currency, $minorUnits);
            $productRevenue = $this->minorToMajor($split['product'] ?? '0', $currency, $minorUnits);
            $otherRevenue = $this->minorToMajor($split['other'] ?? '0', $currency, $minorUnits);

            // COGS split by line of business, from the consume movements' own
            // `sold_item_type` (INV1.5) — already major-unit decimals, so no
            // minor-to-major scaling. The three buckets sum to `cogs_amount`; a
            // pre-INV1.5 movement with no attribution falls into `other`.
            $cogsBuckets = $cogsSplit[$month][$currency] ?? [];
            $mealCogs = $cogsBuckets['meal'] ?? '0';
            $productCogs = $cogsBuckets['product'] ?? '0';
            $otherCogs = $cogsBuckets['other'] ?? '0';

            $exceptionCount = $exceptions[$month] ?? 0;
            $unestimatedCount = $unestimated[$month] ?? 0;
            $uncostedCount = $uncosted[$month] ?? 0;
            $unvaluedBatches_ = $unvaluedBatches[$month] ?? 0;

            $partialEstimateCount = $partialEstimates[$month] ?? 0;

            $marginWithheld = $exceptionCount > ($unpricedExceptions[$month] ?? 0) || ($undrawn[$month] ?? 0) > 0;
            $marginMissingPrices = ! $marginWithheld && ($exceptionCount > 0 || $uncostedCount > 0 || $unvaluedBatches_ > 0);

            $margin = $marginWithheld ? null : bcsub($revenueAmount, $cogsAmount, self::SCALE);
            $marginPercent = $margin !== null && bccomp($revenueAmount, '0', self::SCALE) > 0
                ? bcmul(bcdiv($margin, $revenueAmount, self::SCALE + self::PERCENT_SCALE), '100', self::PERCENT_SCALE)
                : null;

            $quality = $spendQuality[$month] ?? [
                'unpriced_line_count' => 0,
                'valuation_pending_line_count' => 0,
            ];

            /*
             * Production, as three separately named figures (PROD1).
             *
             * `production_consumption_amount` is **not** part of `cogs_amount`:
             * COGS joins to an order, and a batch has none. Flour that became
             * dressing has not been sold yet, and counting it as cost of goods
             * would charge a month for food still on the shelf.
             *
             * `production_waste_amount` **is** part of `waste_amount`, and is
             * published as an "of which" breakdown rather than an addition —
             * the waste row already sums every waste movement, and a reader who
             * added the two would count the loss twice.
             *
             * `production_yield_value_amount` is **neither revenue nor expense**.
             * It is an inventory transformation: money that was in raw materials
             * is now in finished goods, and the same figure appears on both sides
             * of the shelf. It is stated so a reader can see the batch happened,
             * and named so nobody adds it to anything.
             */
            $productionConsumed = $productionConsumption[$month][$currency] ?? '0';
            $productionWasted = $productionWaste[$month][$currency] ?? '0';
            $productionYielded = $productionYield[$month][$currency] ?? '0';

            /*
             * Estimated against actual, over the same sold quantities.
             *
             * The estimate is withheld whenever any line of the month could not
             * be estimated, because a margin over the priced half reads exactly
             * like a complete one and is too high. `unestimated_line_count` says
             * how much is missing rather than leaving the null unexplained. A line
             * estimated with an unpriced ingredient at zero is counted there too, but
             * its figure stands.
             */
            $estimatedCogs = $unestimatedCount === 0 ? ($estimates[$month][$currency] ?? null) : null;
            $estimateComplete = $estimatedCogs !== null && $partialEstimateCount === 0;

            $estimatedMargin = $estimatedCogs !== null
                ? bcsub($revenueAmount, $estimatedCogs, self::SCALE)
                : null;

            $estimatedMarginPercent = $estimatedMargin !== null && bccomp($revenueAmount, '0', self::SCALE) > 0
                ? bcmul(bcdiv($estimatedMargin, $revenueAmount, self::SCALE + self::PERCENT_SCALE), '100', self::PERCENT_SCALE)
                : null;

            $rows[] = [
                'month' => $month,
                'currency_code' => $currency,
                'spend_amount' => $spendAmount,
                'cogs_amount' => $cogsAmount,
                'waste_amount' => $wasteAmount,
                'waste_quantity' => $wasteQuantity[$month] ?? null,
                'revenue_amount' => $revenueAmount,
                'refunds_amount' => $this->minorToMajor($refundsMinor, $currency, $minorUnits),
                // An operating cost beside the margin, never inside COGS or it.
                'courier_expense_amount' => $this->minorToMajor($courierExpense[$month][$currency] ?? '0', $currency, $minorUnits),
                'sales_tva_amount' => $salesTvaAmount,
                'purchase_tva_amount' => $purchaseTvaAmount,
                'net_tva_amount' => bcsub($salesTvaAmount, $purchaseTvaAmount, self::SCALE),
                'gross_margin_amount' => $margin,
                'gross_margin_percent' => $marginPercent,
                'is_margin_withheld' => $marginWithheld,
                'is_margin_missing_prices' => $marginMissingPrices,
                'meal_revenue_amount' => $mealRevenue,
                'product_revenue_amount' => $productRevenue,
                'other_revenue_amount' => $otherRevenue,
                'meal_cogs_amount' => $mealCogs,
                'product_cogs_amount' => $productCogs,
                'other_cogs_amount' => $otherCogs,
                'production_consumption_amount' => $productionConsumed,
                'production_waste_amount' => $productionWasted,
                'production_yield_value_amount' => $productionYielded,
                'estimated_cogs_amount' => $estimatedCogs,
                'estimated_margin_amount' => $estimatedMargin,
                'estimated_margin_percent' => $estimatedMarginPercent,
                'unestimated_line_count' => $unestimatedCount + $partialEstimateCount,
                'is_estimate_complete' => $estimateComplete,
                'uncosted_line_count' => $uncostedCount,
                'has_data_quality_flag' => $exceptionCount > 0,
                'exception_count' => $exceptionCount,
                // The spend side's own completeness (§3.6), kept apart from the
                // COGS flag above because they undermine two different figures.
                'is_spend_complete' => $quality['unpriced_line_count'] === 0
                    && $quality['valuation_pending_line_count'] === 0,
                'unpriced_line_count' => $quality['unpriced_line_count'],
                'valuation_pending_line_count' => $quality['valuation_pending_line_count'],
                /*
                 * A **third** completeness flag, deliberately not folded into the
                 * other two. `is_spend_complete` undermines what a month cost to
                 * buy; the exception count undermines what it cost to sell; this
                 * undermines what it cost to *make*. A batch that finished
                 * `partial` or `unvalued` put stock on a shelf whose value nobody
                 * could compute, so the finished-goods figures and every sale
                 * drawn from that shelf are understated. One flag covering all
                 * three would tell a reader something is wrong and not what.
                 */
                'is_production_valuation_complete' => $unvaluedBatches_ === 0,
                'unvalued_batch_count' => $unvaluedBatches_,
            ];
        }

        // Newest month first, then currency, so a manager reads the latest month
        // at the top and a mixed-currency month is stably ordered.
        usort($rows, static function (array $left, array $right): int {
            return $left['month'] === $right['month']
                ? strcmp($left['currency_code'], $right['currency_code'])
                : strcmp($right['month'], $left['month']);
        });

        return $rows;
    }

    /**
     * The shared spend aggregation, month-grouped and bounded to this report's
     * `YYYY-MM` range (§3.7).
     *
     * The month bounds become inclusive **date** bounds on `received_on`, which
     * is what the shared query groups by. No cap is applied: a kitchen's trading
     * history is the natural bound on this report, and the 24-month cap belongs
     * to the summary endpoint, where a client picks a window.
     *
     * @return list<array<string, mixed>>
     */
    private function spendPeriods(string $organisationId, ?string $from, ?string $to): array
    {
        return $this->spend->forOrganisation(
            $organisationId,
            ProcurementSpendQuery::MONTH,
            $from === null ? null : $from.'-01',
            $to === null ? null : CarbonImmutable::parse($to.'-01', 'UTC')->endOfMonth()->toDateString(),
        );
    }

    /**
     * Spend by month and currency, folded out of the shared aggregation into the
     * same `month => currency => total` shape the rest of this report unions over.
     *
     * `$field` picks the money column: `item_subtotal` is the spend, `tax_total`
     * the purchase TVA — the receipts' header TVA, on the same `received_on`
     * month as the spend, so both come from one read.
     *
     * @param  list<array<string, mixed>>  $periods
     * @param  'item_subtotal'|'tax_total'  $field
     * @return array<string, array<string, numeric-string>>
     */
    private function spendByMonthCurrency(array $periods, string $field = 'item_subtotal'): array
    {
        $out = [];

        foreach ($periods as $period) {
            /** @var list<array<string, mixed>> $totals */
            $totals = $period['totals_by_currency'];

            foreach ($totals as $row) {
                $out[(string) $period['period']][(string) $row['currency_code']] =
                    $this->numeric((string) $row[$field]);
            }
        }

        return $out;
    }

    /**
     * How much of each month's spend is still outstanding (§3.6).
     *
     * A month fact rather than a currency fact, because an unpriced line has no
     * currency to belong to — the same reason the summary endpoint puts these
     * counts on the period envelope rather than inside a money row.
     *
     * @param  list<array<string, mixed>>  $periods
     * @return array<string, array{unpriced_line_count: int, valuation_pending_line_count: int}>
     */
    private function spendQualityByMonth(array $periods): array
    {
        $out = [];

        foreach ($periods as $period) {
            $out[(string) $period['period']] = [
                'unpriced_line_count' => (int) $period['unpriced_line_count'],
                'valuation_pending_line_count' => (int) $period['valuation_pending_line_count'],
            ];
        }

        return $out;
    }

    /**
     * COGS by month and currency: Σ consume-movement cost, cancelled orders
     * excluded by a join to the order.
     *
     * @return array<string, array<string, numeric-string>>
     */
    private function cogsByMonthCurrency(string $organisationId, ?string $from, ?string $to): array
    {
        $query = StockMovement::query()
            ->where('stock_movements.organisation_id', $organisationId)
            ->where('stock_movements.reason', 'consume')
            ->where('stock_movements.reference_type', 'order')
            ->whereNotNull('stock_movements.cost_amount')
            ->whereNotNull('stock_movements.cost_currency_code')
            // The consume references its order; a cancelled order's consume is
            // dropped so COGS reflects food actually sold. The reversal carries
            // no cost, so this exclusion — not a numeric net-out — is the join.
            ->join('orders', 'orders.id', '=', DB::raw('stock_movements.reference_id::uuid'))
            ->where('orders.organisation_id', $organisationId)
            ->where('orders.status', '!=', 'cancelled')
            ->whereNotExists(fn (QueryBuilder $reversal): QueryBuilder => $this->reversalOf($reversal))
            ->selectRaw("to_char(stock_movements.created_at, 'YYYY-MM') as month")
            ->selectRaw('stock_movements.cost_currency_code as currency')
            ->selectRaw('SUM(stock_movements.cost_amount) as total')
            ->groupBy('month', 'currency');

        $this->boundMonths($query, "to_char(stock_movements.created_at, 'YYYY-MM')", $from, $to);

        return $this->pivot($query->get());
    }

    /**
     * The reversal of one consume, matched on the order, the line and the stock
     * item. A line an edit removed from a live order keeps its consume on the
     * append-only ledger beside the reversal that released it; without this
     * the report would cost food that was never sold. Cancelled orders are
     * already dropped by the join, and their pre-INV1.5 reversals carry no line.
     */
    private function reversalOf(QueryBuilder $reversal): QueryBuilder
    {
        return $reversal->selectRaw('1')
            ->from('stock_movements as reversal')
            ->where('reversal.reference_type', 'order_reversal')
            ->whereColumn('reversal.reference_id', 'stock_movements.reference_id')
            ->whereColumn('reversal.order_line_id', 'stock_movements.order_line_id')
            ->whereColumn('reversal.stock_item_id', 'stock_movements.stock_item_id');
    }

    /**
     * COGS split by line of business (meal / product / other) per month and
     * currency (INV1.5): Σ consume-movement cost grouped by the movement's own
     * `sold_item_type`, cancelled orders excluded by the same join to the order.
     *
     * This is the split INV1.4 could not do. A consume movement now records which
     * order line — and which kind of thing — it served (`sold_item_type`,
     * denormalised at consume time), so COGS attributes to a line of business
     * exactly, with no join to `catalogue_items` and no guess at shared
     * ingredients: a product line's COGS is its own moving-average cost, a meal
     * line's is its exploded recipe cost, and the two never blur. A consume
     * predating INV1.5 (or otherwise unattributed) buckets to `other`, so the
     * three always reconcile to `cogsByMonthCurrency`'s total. Major units, bcmath.
     *
     * @return array<string, array<string, array{meal?: numeric-string, product?: numeric-string, other?: numeric-string}>>
     */
    private function cogsSplitByMonthCurrency(string $organisationId, ?string $from, ?string $to): array
    {
        $query = StockMovement::query()
            ->where('stock_movements.organisation_id', $organisationId)
            ->where('stock_movements.reason', 'consume')
            ->where('stock_movements.reference_type', 'order')
            ->whereNotNull('stock_movements.cost_amount')
            ->whereNotNull('stock_movements.cost_currency_code')
            ->join('orders', 'orders.id', '=', DB::raw('stock_movements.reference_id::uuid'))
            ->where('orders.organisation_id', $organisationId)
            ->where('orders.status', '!=', 'cancelled')
            ->whereNotExists(fn (QueryBuilder $reversal): QueryBuilder => $this->reversalOf($reversal))
            ->selectRaw("to_char(stock_movements.created_at, 'YYYY-MM') as month")
            ->selectRaw('stock_movements.cost_currency_code as currency')
            ->selectRaw('stock_movements.sold_item_type as sold_item_type')
            ->selectRaw('SUM(stock_movements.cost_amount) as total')
            ->groupBy('month', 'currency', 'sold_item_type');

        $this->boundMonths($query, "to_char(stock_movements.created_at, 'YYYY-MM')", $from, $to);

        $out = [];
        foreach ($query->get() as $row) {
            $month = (string) $row->getAttribute('month');
            $currency = (string) $row->getAttribute('currency');
            $bucket = match ((string) $row->getAttribute('sold_item_type')) {
                'meal' => 'meal',
                'product' => 'product',
                default => 'other',
            };
            $out[$month][$currency][$bucket] = bcadd(
                $out[$month][$currency][$bucket] ?? '0',
                $this->numeric((string) $row->getAttribute('total')),
                self::SCALE,
            );
        }

        return $out;
    }

    /**
     * Waste value by month and currency: Σ waste-movement cost, where one is
     * present, plus what was cooked for orders cancelled as `wasted`. Those are
     * dropped from COGS with every other cancelled order, and their deduction
     * stands, so without this the cost would be counted nowhere. Waste that
     * carries no cost contributes nothing here and is surfaced through
     * {@see wasteQuantityByMonth()} instead.
     *
     * @return array<string, array<string, numeric-string>>
     */
    private function wasteByMonthCurrency(string $organisationId, ?string $from, ?string $to): array
    {
        $query = StockMovement::query()
            ->where('stock_movements.organisation_id', $organisationId)
            ->where('stock_movements.reason', 'waste')
            ->whereNotNull('stock_movements.cost_amount')
            ->whereNotNull('stock_movements.cost_currency_code')
            ->selectRaw("to_char(stock_movements.created_at, 'YYYY-MM') as month")
            ->selectRaw('stock_movements.cost_currency_code as currency')
            ->selectRaw('SUM(stock_movements.cost_amount) as total')
            ->groupBy('month', 'currency');

        $this->boundMonths($query, "to_char(stock_movements.created_at, 'YYYY-MM')", $from, $to);

        $waste = $this->pivot($query->get());

        $cancelled = StockMovement::query()
            ->where('stock_movements.organisation_id', $organisationId)
            ->where('stock_movements.reason', 'consume')
            ->where('stock_movements.reference_type', 'order')
            ->whereNotNull('stock_movements.cost_amount')
            ->whereNotNull('stock_movements.cost_currency_code')
            ->join('orders', 'orders.id', '=', DB::raw('stock_movements.reference_id::uuid'))
            ->where('orders.organisation_id', $organisationId)
            ->where('orders.cancellation_disposition', 'wasted')
            ->whereNotExists(fn (QueryBuilder $reversal): QueryBuilder => $this->reversalOf($reversal))
            ->selectRaw("to_char(stock_movements.created_at, 'YYYY-MM') as month")
            ->selectRaw('stock_movements.cost_currency_code as currency')
            ->selectRaw('SUM(stock_movements.cost_amount) as total')
            ->groupBy('month', 'currency');

        $this->boundMonths($cancelled, "to_char(stock_movements.created_at, 'YYYY-MM')", $from, $to);

        foreach ($this->pivot($cancelled->get()) as $month => $amounts) {
            foreach ($amounts as $currency => $amount) {
                $waste[$month][$currency] = bcadd($waste[$month][$currency] ?? '0', $amount, self::SCALE);
            }
        }

        return $waste;
    }

    /**
     * Total wasted quantity per month — the honest note when waste carries no
     * cost, so a month's waste is never silently reported as zero value. The
     * stored delta is negative; the magnitude is what a manager reads.
     *
     * @return array<string, numeric-string>
     */
    private function wasteQuantityByMonth(string $organisationId, ?string $from, ?string $to): array
    {
        $query = StockMovement::query()
            ->where('stock_movements.organisation_id', $organisationId)
            ->where('stock_movements.reason', 'waste')
            ->selectRaw("to_char(stock_movements.created_at, 'YYYY-MM') as month")
            ->selectRaw('SUM(ABS(stock_movements.quantity_delta)) as total')
            ->groupBy('month');

        $this->boundMonths($query, "to_char(stock_movements.created_at, 'YYYY-MM')", $from, $to);

        $out = [];
        foreach ($query->get() as $row) {
            $out[(string) $row->getAttribute('month')] = $this->numeric((string) $row->getAttribute('total'));
        }

        return $out;
    }

    /**
     * One reason of production movement, by month and currency (PROD1).
     *
     * Three calls, three named figures, and the separation is the point:
     * `consume` is what a batch ate, `waste` is what it dropped or rejected, and
     * `yield` is what it put on the shelf. Summing them would be summing three
     * different kinds of fact.
     *
     * `reference_type = 'production_order'` is the whole filter. COGS joins to an
     * order and a batch has none, so nothing here is already inside `cogs_amount`
     * — while everything the `waste` call returns *is* already inside
     * `waste_amount`, which is exactly why it is published as a breakdown.
     *
     * A movement with no cost contributes nothing rather than zero: an unvalued
     * batch is reported by `is_production_valuation_complete`, not by quietly
     * lowering a total.
     *
     * @return array<string, array<string, numeric-string>>
     */
    private function productionMovementByMonthCurrency(string $organisationId, string $reason, ?string $from, ?string $to): array
    {
        $query = StockMovement::query()
            ->where('stock_movements.organisation_id', $organisationId)
            ->where('stock_movements.reason', $reason)
            ->where('stock_movements.reference_type', 'production_order')
            ->whereNotNull('stock_movements.cost_amount')
            ->whereNotNull('stock_movements.cost_currency_code')
            ->selectRaw("to_char(stock_movements.created_at, 'YYYY-MM') as month")
            ->selectRaw('stock_movements.cost_currency_code as currency')
            ->selectRaw('SUM(ABS(stock_movements.cost_amount)) as total')
            ->groupBy('month', 'currency');

        $this->boundMonths($query, "to_char(stock_movements.created_at, 'YYYY-MM')", $from, $to);

        return $this->pivot($query->get());
    }

    /**
     * What a month's sales were **expected** to cost, by currency (PROD1).
     *
     * Read off `order_line_estimated_costs`, which froze each line's figure at the
     * moment the order was confirmed. Not recomputed here, and that is the whole
     * design: recomputing would let a recipe edited in October move September's
     * estimated margin, silently.
     *
     * Anchored on the **order's** `confirmed_at`, the same anchor revenue uses, so
     * the two sides of the estimated margin are over the same sales. Cancelled
     * orders are excluded for the reason COGS excludes them: the food was not sold.
     *
     * @return array<string, array<string, numeric-string>>
     */
    private function estimatedCogsByMonthCurrency(string $organisationId, ?string $from, ?string $to): array
    {
        $query = OrderLineEstimatedCost::query()
            ->where('order_line_estimated_costs.organisation_id', $organisationId)
            ->join('orders', 'orders.id', '=', 'order_line_estimated_costs.order_id')
            ->whereIn('orders.status', ['confirmed', 'fulfilled'])
            ->whereNotNull('orders.confirmed_at')
            ->selectRaw("to_char(orders.confirmed_at, 'YYYY-MM') as month")
            ->selectRaw('order_line_estimated_costs.currency_code as currency')
            ->selectRaw('SUM(order_line_estimated_costs.estimated_cost_amount) as total')
            ->groupBy('month', 'currency');

        $this->boundMonths($query, "to_char(orders.confirmed_at, 'YYYY-MM')", $from, $to);

        return $this->pivot($query->get());
    }

    /**
     * Sold lines whose estimate counts an unpriced ingredient as zero, by month.
     *
     * @return array<string, int>
     */
    private function partialEstimateCountByMonth(string $organisationId, ?string $from, ?string $to): array
    {
        $query = OrderLineEstimatedCost::query()
            ->where('order_line_estimated_costs.organisation_id', $organisationId)
            ->where('order_line_estimated_costs.has_missing_prices', true)
            ->join('orders', 'orders.id', '=', 'order_line_estimated_costs.order_id')
            ->whereIn('orders.status', ['confirmed', 'fulfilled'])
            ->whereNotNull('orders.confirmed_at')
            ->selectRaw("to_char(orders.confirmed_at, 'YYYY-MM') as month")
            ->selectRaw('COUNT(*) as total')
            ->groupBy('month');

        $this->boundMonths($query, "to_char(orders.confirmed_at, 'YYYY-MM')", $from, $to);

        $out = [];

        foreach ($query->get() as $row) {
            $out[(string) $row->getAttribute('month')] = (int) $row->getAttribute('total');
        }

        return $out;
    }

    /**
     * Sold lines with **no** estimate, by month.
     *
     * The absence is the signal. A line that could not be estimated at all writes no
     * row, so counting the gap is how the report knows its
     * estimated margin covers less than the month — and why the margin is withheld
     * rather than published short.
     *
     * The plan-day line is excluded: it consumes nothing by design, so it can have
     * no estimate and its absence is not a gap.
     *
     * @return array<string, int>
     */
    private function unestimatedLineCountByMonth(string $organisationId, ?string $from, ?string $to): array
    {
        $query = OrderLine::query()
            ->join('orders', 'orders.id', '=', 'order_lines.order_id')
            ->join('catalogue_items', 'catalogue_items.id', '=', 'order_lines.catalogue_item_id')
            ->where('orders.organisation_id', $organisationId)
            ->whereIn('orders.status', ['confirmed', 'fulfilled'])
            ->whereNotNull('orders.confirmed_at')
            ->where('catalogue_items.item_type', '!=', 'subscription_plan')
            ->whereNotExists(function ($sub): void {
                $sub->select(DB::raw(1))
                    ->from('order_line_estimated_costs')
                    ->whereColumn('order_line_estimated_costs.order_line_id', 'order_lines.id');
            })
            ->selectRaw("to_char(orders.confirmed_at, 'YYYY-MM') as month")
            ->selectRaw('COUNT(*) as total')
            ->groupBy('month');

        $this->boundMonths($query, "to_char(orders.confirmed_at, 'YYYY-MM')", $from, $to);

        $out = [];

        foreach ($query->get() as $row) {
            $out[(string) $row->getAttribute('month')] = (int) $row->getAttribute('total');
        }

        return $out;
    }

    /**
     * Sold lines with **no cost at all**, by month: the line drew no costed stock.
     *
     * A dish on sale with an empty recipe lands here, and its revenue would
     * otherwise read as pure margin. A movement written before lines were
     * attributed carries no `order_line_id`, so it answers for its whole order
     * rather than leaving an old month looking uncosted. The plan-day line is
     * excluded: it consumes nothing by design.
     *
     * `$drewNothing` counts only the lines that took no stock at all, leaving out the ones
     * whose stock was used and simply has no price.
     *
     * @return array<string, int>
     */
    private function uncostedLineCountByMonth(string $organisationId, ?string $from, ?string $to, bool $drewNothing = false): array
    {
        $query = OrderLine::query()
            ->join('orders', 'orders.id', '=', 'order_lines.order_id')
            ->join('catalogue_items', 'catalogue_items.id', '=', 'order_lines.catalogue_item_id')
            ->where('orders.organisation_id', $organisationId)
            ->whereIn('orders.status', ['confirmed', 'fulfilled'])
            ->whereNotNull('orders.confirmed_at')
            ->where('catalogue_items.item_type', '!=', 'subscription_plan')
            ->whereNotExists(function (QueryBuilder $movement) use ($drewNothing): void {
                $movement->selectRaw('1')
                    ->from('stock_movements')
                    ->where('stock_movements.reason', 'consume')
                    ->where('stock_movements.reference_type', 'order')
                    ->whereRaw('stock_movements.reference_id::text = orders.id::text')
                    ->when(! $drewNothing, static fn (QueryBuilder $costed) => $costed->whereNotNull('stock_movements.cost_amount'))
                    ->where(function (QueryBuilder $attributed): void {
                        $attributed->whereColumn('stock_movements.order_line_id', 'order_lines.id')
                            ->orWhereNull('stock_movements.order_line_id');
                    });
            })
            ->selectRaw("to_char(orders.confirmed_at, 'YYYY-MM') as month")
            ->selectRaw('COUNT(*) as total')
            ->groupBy('month');

        $this->boundMonths($query, "to_char(orders.confirmed_at, 'YYYY-MM')", $from, $to);

        $out = [];

        foreach ($query->get() as $row) {
            $out[(string) $row->getAttribute('month')] = (int) $row->getAttribute('total');
        }

        return $out;
    }

    /**
     * Revenue by month and currency: Σ order subtotals (minor units) for
     * confirmed/fulfilled orders, anchored on `confirmed_at`. Delivery fees stay
     * out, as the class docblock says.
     *
     * `$column` = `orders.tva_minor` reads the sales TVA over exactly the same
     * orders and month, so the TVA collected is the TVA on the counted revenue.
     *
     * @param  'orders.subtotal_minor'|'orders.tva_minor'  $column
     * @return array<string, array<string, numeric-string>>
     */
    private function revenueByMonthCurrency(string $organisationId, ?string $from, ?string $to, string $column = 'orders.subtotal_minor'): array
    {
        $query = Order::query()
            ->where('orders.organisation_id', $organisationId)
            ->whereIn('orders.status', ['confirmed', 'fulfilled'])
            ->whereNotNull('orders.confirmed_at')
            ->selectRaw("to_char(orders.confirmed_at, 'YYYY-MM') as month")
            ->selectRaw('orders.currency_code as currency')
            ->selectRaw("SUM({$column}) as total")
            ->groupBy('month', 'currency');

        $this->boundMonths($query, "to_char(orders.confirmed_at, 'YYYY-MM')", $from, $to);

        return $this->pivot($query->get());
    }

    /**
     * What went back to customers, by the month it completed, in minor units.
     *
     * The window function runs over the order's whole refund history before the
     * month bound applies, so a refund in the bounded range still sees what earlier
     * refunds already took off the subtotal. The class docblock has the reasons for
     * every predicate.
     *
     * @return array<string, array<string, numeric-string>>
     */
    private function refundsByMonthCurrency(string $organisationId, ?string $from, ?string $to): array
    {
        $earlier = 'sum(order_refunds.amount_minor) over (partition by order_refunds.order_id order by order_refunds.decided_at, order_refunds.id rows between unbounded preceding and 1 preceding)';

        $entries = DB::table('order_refunds')
            ->join('orders', 'orders.id', '=', 'order_refunds.order_id')
            ->where('order_refunds.organisation_id', $organisationId)
            ->where('order_refunds.kind', 'refund')
            ->where('order_refunds.status', 'completed')
            ->whereIn('orders.status', ['confirmed', 'fulfilled'])
            ->whereNotNull('orders.confirmed_at')
            ->selectRaw("to_char(order_refunds.decided_at, 'YYYY-MM') as month")
            ->selectRaw('order_refunds.currency_code as currency')
            ->selectRaw("least(order_refunds.amount_minor, greatest(0, orders.subtotal_minor - coalesce({$earlier}, 0))) as counted");

        $query = DB::query()->fromSub($entries, 'entries')
            ->selectRaw('month, currency, sum(counted) as total')
            ->groupBy('month', 'currency');

        if ($from !== null) {
            $query->where('month', '>=', $from);
        }

        if ($to !== null) {
            $query->where('month', '<=', $to);
        }

        $out = [];

        foreach ($query->get() as $row) {
            $out[(string) $row->month][(string) $row->currency] = $this->numeric((string) $row->total);
        }

        return $out;
    }

    /**
     * Couriers' fees on prepaid runs, by the month the hand-in was recorded, in
     * minor units. See the class docblock: an operating cost, outside COGS.
     *
     * @return array<string, array<string, numeric-string>>
     */
    private function courierExpenseByMonthCurrency(string $organisationId, ?string $from, ?string $to): array
    {
        $month = "to_char(cash_settlements.recorded_at, 'YYYY-MM')";

        $query = DB::table('cash_settlements')
            ->where('cash_settlements.organisation_id', $organisationId)
            ->where('cash_settlements.expense_minor', '>', 0)
            ->selectRaw($month.' as month')
            ->selectRaw('cash_settlements.currency_code as currency')
            ->selectRaw('sum(cash_settlements.expense_minor) as total')
            ->groupByRaw($month)
            ->groupBy('cash_settlements.currency_code');

        if ($from !== null) {
            $query->whereRaw($month.' >= ?', [$from]);
        }

        if ($to !== null) {
            $query->whereRaw($month.' <= ?', [$to]);
        }

        $out = [];

        foreach ($query->get() as $row) {
            $out[(string) $row->month][(string) $row->currency] = $this->numeric((string) $row->total);
        }

        return $out;
    }

    /**
     * Revenue split by line of business (meal / product / other) per month and
     * currency, summed from the order lines of confirmed/fulfilled orders.
     *
     * The split is drawn from `order_lines` × `catalogue_items.item_type`, the
     * one place the meal-versus-product distinction is recorded: a consume
     * movement records the order, not the line's item type, so COGS cannot be
     * attributed to a line of business without guessing at shared ingredients —
     * which this report refuses to do. `other` collects subscription-plan lines
     * (the zero-food plan-day line and anything not a meal or product), so the
     * three always reconcile to the order-line subtotal. Minor units.
     *
     * @return array<string, array<string, array{meal?: numeric-string, product?: numeric-string, other?: numeric-string}>>
     */
    private function revenueSplitByMonthCurrency(string $organisationId, ?string $from, ?string $to): array
    {
        $query = OrderLine::query()
            ->join('orders', 'orders.id', '=', 'order_lines.order_id')
            ->join('catalogue_items', 'catalogue_items.id', '=', 'order_lines.catalogue_item_id')
            ->where('orders.organisation_id', $organisationId)
            ->whereIn('orders.status', ['confirmed', 'fulfilled'])
            ->whereNotNull('orders.confirmed_at')
            ->selectRaw("to_char(orders.confirmed_at, 'YYYY-MM') as month")
            ->selectRaw('orders.currency_code as currency')
            ->selectRaw('catalogue_items.item_type as item_type')
            ->selectRaw('SUM(order_lines.line_total_minor) as total')
            ->groupBy('month', 'currency', 'item_type');

        $this->boundMonths($query, "to_char(orders.confirmed_at, 'YYYY-MM')", $from, $to);

        $out = [];
        foreach ($query->get() as $row) {
            $month = (string) $row->getAttribute('month');
            $currency = (string) $row->getAttribute('currency');
            $bucket = match ((string) $row->getAttribute('item_type')) {
                'meal' => 'meal',
                'product' => 'product',
                default => 'other',
            };
            $out[$month][$currency][$bucket] = bcadd(
                $out[$month][$currency][$bucket] ?? '0',
                $this->numeric((string) $row->getAttribute('total')),
                0,
            );
        }

        return $out;
    }

    /**
     * Unresolved consumption exceptions per month, on non-cancelled orders,
     * anchored on the order's `confirmed_at` month so the flag lands on the same
     * month whose COGS it understates.
     *
     * @param  list<string>|null  $reasons  only exceptions raised for one of these
     * @return array<string, int>
     */
    private function exceptionCountByMonth(string $organisationId, ?string $from, ?string $to, ?array $reasons = null): array
    {
        $query = OrderConsumptionException::query()
            ->where('order_consumption_exceptions.organisation_id', $organisationId)
            ->join('orders', 'orders.id', '=', DB::raw('order_consumption_exceptions.order_id::uuid'))
            ->where('orders.organisation_id', $organisationId)
            ->where('orders.status', '!=', 'cancelled')
            ->whereNotNull('orders.confirmed_at')
            ->when($reasons !== null, static fn (Builder $only): Builder => $only->whereIn('order_consumption_exceptions.reason_code', $reasons ?? []))
            ->selectRaw("to_char(orders.confirmed_at, 'YYYY-MM') as month")
            ->selectRaw('COUNT(*) as total')
            ->groupBy('month');

        $this->boundMonths($query, "to_char(orders.confirmed_at, 'YYYY-MM')", $from, $to);

        $out = [];
        foreach ($query->get() as $row) {
            $out[(string) $row->getAttribute('month')] = (int) $row->getAttribute('total');
        }

        return $out;
    }

    /**
     * Apply the inclusive `YYYY-MM` range on a timestamp column, in SQL, so the
     * bound is pushed to the database rather than filtered after the fact. The
     * month expression is a raw expression and the bound a placeholder, so the
     * value is parameterised rather than interpolated.
     *
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $query
     * @param  literal-string  $monthExpression  the `to_char(column, 'YYYY-MM')` bucket expression
     */
    private function boundMonths(Builder $query, string $monthExpression, ?string $from, ?string $to): void
    {
        if ($from !== null) {
            $query->where(DB::raw($monthExpression), '>=', $from);
        }

        if ($to !== null) {
            $query->where(DB::raw($monthExpression), '<=', $to);
        }
    }

    /**
     * Fold a `{month, currency, total}` result set into `month => currency => total`.
     *
     * @param  iterable<Model>  $rows
     * @return array<string, array<string, numeric-string>>
     */
    private function pivot(iterable $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            $month = (string) $row->getAttribute('month');
            $currency = (string) $row->getAttribute('currency');
            $out[$month][$currency] = $this->numeric((string) $row->getAttribute('total'));
        }

        return $out;
    }

    /**
     * Narrow a database-read amount to a numeric string before any bcmath, turning
     * a malformed value into a loud failure rather than a silently free figure.
     *
     * @return numeric-string
     */
    private function numeric(string $value): string
    {
        if (! is_numeric($value)) {
            throw new RuntimeException("Monthly cost report aggregation received a non-numeric value [{$value}].");
        }

        return $value;
    }

    /**
     * Convert an integer minor-unit amount to a major-unit decimal string using
     * the currency's own minor-unit exponent. Unknown currencies fall back to two
     * places — the ISO default — rather than dividing by one and reporting cents
     * as dollars.
     *
     * @param  numeric-string  $minor
     * @param  array<string, int>  $minorUnits
     * @return numeric-string
     */
    private function minorToMajor(string $minor, string $currency, array $minorUnits): string
    {
        $exponent = $minorUnits[$currency] ?? 2;
        $divisor = bcpow('10', (string) $exponent, 0);

        return bcdiv($minor, $divisor, self::SCALE);
    }

    /**
     * @return array<string, int>
     */
    private function minorUnitsByCurrency(): array
    {
        $out = [];
        foreach (Currency::query()->get(['code', 'minor_units']) as $currency) {
            $out[(string) $currency->code] = (int) $currency->minor_units;
        }

        return $out;
    }
}
