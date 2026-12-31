<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Catalogues\Database\Factories\SalesChannelFactory;
use Healthy360\Catalogues\Models\Catalogue;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Customers\Database\Factories\CustomerAccountFactory;
use Healthy360\Inventory\Models\OrderConsumptionException;
use Healthy360\Inventory\Models\OrderLineEstimatedCost;
use Healthy360\Inventory\Models\StockItem;
use Healthy360\Inventory\Models\StockMovement;
use Healthy360\Orders\Enums\OrderStatus;
use Healthy360\Orders\Models\Order;
use Healthy360\Orders\Models\OrderLine;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\OrganisationBranch;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\Procurement\Models\GoodsReceipt;
use Healthy360\Procurement\Models\GoodsReceiptLine;
use Healthy360\Procurement\Services\MonthlyCostReportService;
use Healthy360\Production\Enums\ProductionOrderStatus;
use Healthy360\Production\Models\ProductionOrder;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/*
|--------------------------------------------------------------------------
| MonthlyCostReportService — the report aggregation math (INV1.4)
|--------------------------------------------------------------------------
|
| The report reconciles three ledgers into a per-(month, currency) margin, and
| every one of its rules is a way to get a real number wrong: summing a cancelled
| order's COGS, summing two currencies, mis-scaling minor against major units, or
| presenting an understated month as complete. These tests pin exactly those.
|
| SUP6 moved the purchasing side onto the shared `ProcurementSpendQuery` (§3.7)
| so the report and the weekly/monthly summary cannot disagree. Every figure here
| is unchanged by that, which is the point of the tests above staying as they
| were; the three tests at the foot of this file pin what it *did* change — the
| bucket is now the receipt's branch-local business date, and a month whose
| deliveries are not fully priced says so.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    $this->tenant = PricingWorld::kitchen('report@kitchen.test');
    $this->organisation = $this->tenant->organisation;
    $this->orgId = (string) $this->organisation->getKey();

    $this->branch = OrganisationBranch::factory()->create([
        'organisation_id' => $this->orgId,
        'country_code' => $this->organisation->country_code,
    ]);
    $this->branchId = (string) $this->branch->getKey();

    app(TenantContext::class)->setOrganisation((string) $this->tenant->user->getKey(), $this->orgId);

    $this->stockItem = StockItem::query()->create([
        'organisation_id' => $this->orgId,
        'code' => 'sku-report',
        'name_en' => 'Report ingredient',
        'unit_code' => 'kg',
    ]);
    $this->stockItemId = (string) $this->stockItem->getKey();

    $catalogue = Catalogue::factory()->create(['organisation_id' => $this->orgId]);
    $this->meal = CatalogueItem::factory()->meal()->create([
        'catalogue_id' => $catalogue->getKey(),
        'organisation_id' => $this->orgId,
    ]);
    $this->product = CatalogueItem::factory()->create([
        'catalogue_id' => $catalogue->getKey(),
        'organisation_id' => $this->orgId,
    ]);

    $this->service = app(MonthlyCostReportService::class);
});

afterEach(function (): void {
    app(TenantContext::class)->clear();
});

/** An order for this kitchen with the given status, total, currency and confirm date. */
function reportOrder(object $test, OrderStatus $status, int $totalMinor, ?string $confirmedAt, string $currency = 'USD'): Order
{
    $customer = CustomerAccountFactory::new()->create();
    $channel = SalesChannelFactory::new()->create(['organisation_id' => $test->orgId]);

    return Order::factory()->create([
        'organisation_id' => $test->orgId,
        'customer_account_id' => $customer->getKey(),
        'sales_channel_id' => $channel->getKey(),
        'branch_id' => $test->branchId,
        'status' => $status,
        'currency_code' => $currency,
        'subtotal_minor' => $totalMinor,
        'delivery_fee_minor' => 0,
        'total_minor' => $totalMinor,
        'confirmed_at' => $confirmedAt,
        'cancelled_at' => $status === OrderStatus::Cancelled ? now() : null,
    ]);
}

function reportLine(Order $order, CatalogueItem $item, int $lineTotalMinor): void
{
    OrderLine::factory()->create([
        'order_id' => $order->getKey(),
        'catalogue_item_id' => $item->getKey(),
        'quantity' => '1.0000',
        'unit_price_minor' => $lineTotalMinor,
        'line_total_minor' => $lineTotalMinor,
    ]);
}

/**
 * A consume movement valued at COGS, referencing an order, stamped in a given
 * month. `soldItemType` attributes it to a line of business for the COGS split
 * (INV1.5); left null it stands for a consume predating that attribution.
 */
function reportConsume(object $test, Order $order, ?string $cost, string $createdAt, ?string $currency = 'USD', ?string $soldItemType = null): void
{
    StockMovement::withoutTimestamps(fn () => StockMovement::query()->create([
        'organisation_id' => $test->orgId,
        'branch_id' => $test->branchId,
        'stock_item_id' => $test->stockItemId,
        'quantity_delta' => '-1.0000',
        'reason' => 'consume',
        'reference_type' => 'order',
        'reference_id' => (string) $order->getKey(),
        'sold_item_type' => $soldItemType,
        'unit_cost_amount' => $cost,
        'cost_amount' => $cost,
        'cost_currency_code' => $cost === null ? null : $currency,
        'created_at' => $createdAt,
        'updated_at' => $createdAt,
    ]));
}

/** A waste movement, optionally valued, stamped in a given month. */
function reportWaste(object $test, string $quantity, ?string $cost, string $createdAt, string $currency = 'USD'): void
{
    StockMovement::withoutTimestamps(fn () => StockMovement::query()->create([
        'organisation_id' => $test->orgId,
        'branch_id' => $test->branchId,
        'stock_item_id' => $test->stockItemId,
        'quantity_delta' => '-'.$quantity,
        'reason' => 'waste',
        'reference_type' => null,
        'reference_id' => null,
        'unit_cost_amount' => $cost,
        'cost_amount' => $cost,
        'cost_currency_code' => $cost === null ? null : $currency,
        'created_at' => $createdAt,
        'updated_at' => $createdAt,
    ]));
}

/**
 * A priced goods-receipt line, received in a given month.
 *
 * `received_on` is the branch-local business date SUP5 added and SUP6 groups
 * spend by; `received_at` stays the instant. The two are kept consistent here —
 * the day of the instant — exactly as `GoodsReceiptService` keeps them, so this
 * fixture cannot express a receipt the real posting path could not produce.
 *
 * `costedAt` is what tells the report whether a month's spend is finished. It
 * defaults to the receipt instant, which is what the posting path stamps for a
 * priced line; pass `null` for a line whose invoice has not arrived, and no
 * `lineTotal` with it — money and settlement arrive together.
 */
function reportReceiptLine(
    object $test,
    ?string $lineTotal,
    ?string $currency,
    string $receivedAt,
    ?string $receivedOn = null,
    ?string $costedAt = null,
    bool $valuationPendingFx = false,
    ?string $taxAmount = null,
): void {
    $receipt = GoodsReceipt::query()->create([
        'organisation_id' => $test->orgId,
        'branch_id' => $test->branchId,
        'received_at' => $receivedAt,
        'received_on' => $receivedOn ?? substr($receivedAt, 0, 10),
        'cost_status' => $lineTotal === null ? 'unpriced' : 'complete',
        'tax_amount' => $taxAmount,
    ]);

    GoodsReceiptLine::query()->create([
        'goods_receipt_id' => $receipt->getKey(),
        'stock_item_id' => $test->stockItemId,
        'quantity' => '1.0000',
        'line_total_amount' => $lineTotal,
        'cost_currency_code' => $currency,
        'costed_at' => $lineTotal === null || $valuationPendingFx ? $costedAt : ($costedAt ?? $receivedAt),
        'valuation_pending_fx' => $valuationPendingFx,
    ]);
}

function reportException(object $test, Order $order, string $reason = 'no_recipe_version'): void
{
    OrderConsumptionException::query()->create([
        'organisation_id' => $test->orgId,
        'order_id' => (string) $order->getKey(),
        'reason_code' => $reason,
    ]);
}

/**
 * @param  list<array<string, mixed>>  $rows
 * @return array<string, mixed>|null
 */
function rowFor(array $rows, string $month, string $currency): ?array
{
    foreach ($rows as $row) {
        if ($row['month'] === $month && $row['currency_code'] === $currency) {
            return $row;
        }
    }

    return null;
}

it('rolls spend, COGS, revenue, waste and margin per month and currency', function (): void {
    // July: one receipt, one confirmed order and its consume — a clean month.
    reportReceiptLine($this, '80.000000', 'USD', '2026-07-03 09:00:00');
    $july = reportOrder($this, OrderStatus::Confirmed, 20000, '2026-07-15 12:00:00');
    reportLine($july, $this->meal, 20000);
    reportConsume($this, $july, '30.000000', '2026-07-15 12:05:00');

    $rows = $this->service->forOrganisation($this->orgId);

    $row = rowFor($rows, '2026-07', 'USD');
    expect($row)->not->toBeNull();
    expect($row['spend_amount'])->toBe('80.000000')
        ->and($row['cogs_amount'])->toBe('30.000000')
        // 20000 minor ÷ 10^2 → 200 major.
        ->and($row['revenue_amount'])->toBe('200.000000')
        // revenue − COGS.
        ->and($row['gross_margin_amount'])->toBe('170.000000')
        ->and($row['gross_margin_percent'])->toBe('85.00')
        ->and($row['has_data_quality_flag'])->toBeFalse()
        ->and($row['exception_count'])->toBe(0);
});

it('excludes a cancelled order from COGS and from revenue', function (): void {
    // Two live orders and one cancelled, all confirmed in August. The cancelled
    // order's consume still sits in the append-only ledger with its cost, and its
    // total is a real number on the orders table — both must be left out.
    $live1 = reportOrder($this, OrderStatus::Confirmed, 30000, '2026-08-10 12:00:00');
    $live2 = reportOrder($this, OrderStatus::Fulfilled, 10000, '2026-08-11 12:00:00');
    $cancelled = reportOrder($this, OrderStatus::Cancelled, 99999, '2026-08-10 12:00:00');

    reportConsume($this, $live1, '40.000000', '2026-08-12 12:00:00');
    reportConsume($this, $live2, '20.000000', '2026-08-12 12:00:00');
    reportConsume($this, $cancelled, '999.000000', '2026-08-12 12:00:00');

    $rows = $this->service->forOrganisation($this->orgId);
    $row = rowFor($rows, '2026-08', 'USD');

    expect($row)->not->toBeNull();
    // 40 + 20, never 40 + 20 + 999.
    expect($row['cogs_amount'])->toBe('60.000000')
        // (30000 + 10000) ÷ 100, never the cancelled 99999.
        ->and($row['revenue_amount'])->toBe('400.000000')
        ->and($row['gross_margin_amount'])->toBe('340.000000');
});

it('counts food as revenue and leaves the delivery fee out', function (): void {
    $order = reportOrder($this, OrderStatus::Fulfilled, 2000, '2026-08-10 10:00:00');
    $order->forceFill(['subtotal_minor' => 1500, 'delivery_fee_minor' => 500])->save();

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD');

    expect($row['revenue_amount'])->toBe('15.000000');
});

/** A completed entry on the refund ledger. */
function reportRefund(object $test, Order $order, int $amountMinor, string $decidedAt, string $kind = 'refund'): void
{
    DB::table('order_refunds')->insert([
        'id' => (string) Str::uuid7(),
        'organisation_id' => $test->orgId,
        'order_id' => $order->getKey(),
        'kind' => $kind,
        'status' => 'completed',
        'method' => 'cash_at_counter',
        'amount_minor' => $amountMinor,
        'currency_code' => $order->currency_code,
        'reason' => 'Wrong dish',
        'requested_by' => $test->tenant->user->getKey(),
        'requested_at' => $decidedAt,
        'decided_by' => $test->tenant->user->getKey(),
        'decided_at' => $decidedAt,
        'created_at' => $decidedAt,
        'updated_at' => $decidedAt,
    ]);
}

it('takes a refund off revenue and margin in the month the money went back', function (): void {
    $order = reportOrder($this, OrderStatus::Fulfilled, 2000, '2026-08-30 10:00:00');
    reportConsume($this, $order, '5.000000', '2026-08-30 10:00:00');
    reportRefund($this, $order, 500, '2026-09-02 10:00:00');

    $rows = $this->service->forOrganisation($this->orgId);

    expect(rowFor($rows, '2026-08', 'USD')['revenue_amount'])->toBe('20.000000')
        ->and(rowFor($rows, '2026-09', 'USD')['revenue_amount'])->toBe('-5.000000')
        ->and(rowFor($rows, '2026-09', 'USD')['refunds_amount'])->toBe('5.000000');
});

it('counts refunds only up to the food, across months', function (): void {
    $order = reportOrder($this, OrderStatus::Fulfilled, 2000, '2026-08-10 10:00:00');
    $order->forceFill(['subtotal_minor' => 1500, 'delivery_fee_minor' => 500])->save();
    reportRefund($this, $order, 1000, '2026-08-20 10:00:00');
    reportRefund($this, $order, 1000, '2026-09-02 10:00:00');

    $rows = $this->service->forOrganisation($this->orgId, '2026-09', '2026-09');

    expect(rowFor($rows, '2026-09', 'USD')['refunds_amount'])->toBe('5.000000');
});

it('reports a prepaid courier fee as its own operating line, never in COGS or the margin', function (): void {
    $order = reportOrder($this, OrderStatus::Fulfilled, 2000, '2026-08-10 10:00:00');
    reportConsume($this, $order, '5.000000', '2026-08-10 10:00:00');

    // A courier batch whose runs were prepaid: no cash came back, the kitchen paid the fee.
    DB::table('cash_settlements')->insert([
        'id' => (string) Str::uuid7(),
        'organisation_id' => $this->orgId,
        'kind' => 'courier',
        'courier_name' => 'Toters',
        'currency_code' => 'USD',
        'expected_minor' => 0,
        'fee_minor' => 0,
        'expense_minor' => 300,
        'handed_in_minor' => 0,
        'short_minor' => 0,
        'recorded_by' => $this->tenant->user->getKey(),
        'recorded_at' => '2026-08-12 10:00:00',
        'created_at' => '2026-08-12 10:00:00',
        'updated_at' => '2026-08-12 10:00:00',
    ]);

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD');

    expect($row['courier_expense_amount'])->toBe('3.000000')
        ->and($row['cogs_amount'])->toBe('5.000000')
        // 20.00 revenue less 5.00 COGS: the 3.00 is not taken off the gross margin.
        ->and($row['gross_margin_amount'])->toBe('15.000000');
});

it('leaves receipt corrections and refunds on cancelled orders out of revenue', function (): void {
    $sold = reportOrder($this, OrderStatus::Fulfilled, 2000, '2026-08-10 10:00:00');
    reportRefund($this, $sold, 500, '2026-08-11 10:00:00', 'receipt_correction');
    $cancelled = reportOrder($this, OrderStatus::Cancelled, 900, '2026-08-10 10:00:00');
    reportRefund($this, $cancelled, 900, '2026-08-11 10:00:00');

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD');

    expect($row['revenue_amount'])->toBe('20.000000')
        ->and($row['refunds_amount'])->toBe('0.000000');
});

it('withholds the margin when a sold line has no cost, and says so', function (): void {
    $order = reportOrder($this, OrderStatus::Fulfilled, 2000, '2026-08-10 10:00:00');
    reportLine($order, $this->meal, 2000);

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD');

    expect($row['is_margin_withheld'])->toBeTrue()
        ->and($row['gross_margin_amount'])->toBeNull()
        ->and($row['gross_margin_percent'])->toBeNull()
        ->and($row['uncosted_line_count'])->toBe(1)
        ->and($row['revenue_amount'])->toBe('20.000000');
});

it('withholds the margin of a month with an unresolved exception', function (): void {
    $order = reportOrder($this, OrderStatus::Fulfilled, 2000, '2026-08-10 10:00:00');
    reportException($this, $order);

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD');

    expect($row['is_margin_withheld'])->toBeTrue()
        ->and($row['gross_margin_amount'])->toBeNull();
});

it('publishes a margin short of a price, and says it reads high', function (): void {
    $order = reportOrder($this, OrderStatus::Fulfilled, 10_000, '2026-08-10 10:00:00');
    reportLine($order, $this->meal, 10_000);
    // The rice had a cost; the salt left the shelf with none, and counts as zero.
    reportConsume($this, $order, '30.000000', '2026-08-10 10:05:00');
    reportConsume($this, $order, null, '2026-08-10 10:05:00', null);
    reportException($this, $order, 'no_ingredient_cost');
    OrderLineEstimatedCost::query()->create([
        'organisation_id' => $this->orgId,
        'order_id' => (string) $order->getKey(),
        'order_line_id' => (string) $order->lines()->sole()->getKey(),
        'estimated_cost_amount' => '25.000000',
        'currency_code' => 'USD',
        'has_missing_prices' => true,
    ]);

    expect(rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD'))
        ->toMatchArray([
            'is_margin_withheld' => false,
            'is_margin_missing_prices' => true,
            'gross_margin_amount' => '70.000000',
            'exception_count' => 1,
            'estimated_margin_amount' => '75.000000',
            'is_estimate_complete' => false,
            'unestimated_line_count' => 1,
        ]);
});

it('never sums figures across currencies', function (): void {
    // Two receipts in the same month, one USD and one EUR. They must land on two
    // separate rows — there is no exchange rate to add them with.
    reportReceiptLine($this, '150.000000', 'USD', '2026-08-05 09:00:00');
    reportReceiptLine($this, '200.000000', 'EUR', '2026-08-06 09:00:00');

    $rows = $this->service->forOrganisation($this->orgId);

    $usd = rowFor($rows, '2026-08', 'USD');
    $eur = rowFor($rows, '2026-08', 'EUR');

    expect($usd)->not->toBeNull()
        ->and($eur)->not->toBeNull();
    expect($usd['spend_amount'])->toBe('150.000000')
        ->and($eur['spend_amount'])->toBe('200.000000');
});

it('splits COGS into meal, product and other from the consume movements', function (): void {
    // One confirmed August order whose consumes attribute per line of business:
    // a meal's exploded recipe cost, a product's own moving-average cost, and one
    // legacy consume with no attribution that must fall into `other` so the three
    // still reconcile to the month's total COGS.
    $order = reportOrder($this, OrderStatus::Confirmed, 50000, '2026-08-10 12:00:00');
    reportConsume($this, $order, '40.000000', '2026-08-10 12:05:00', soldItemType: 'meal');
    reportConsume($this, $order, '15.000000', '2026-08-10 12:05:00', soldItemType: 'product');
    reportConsume($this, $order, '5.000000', '2026-08-10 12:05:00', soldItemType: null);

    $rows = $this->service->forOrganisation($this->orgId);
    $row = rowFor($rows, '2026-08', 'USD');

    expect($row)->not->toBeNull();
    expect($row['meal_cogs_amount'])->toBe('40.000000')
        ->and($row['product_cogs_amount'])->toBe('15.000000')
        ->and($row['other_cogs_amount'])->toBe('5.000000')
        // The three buckets reconcile to the unsplit total.
        ->and($row['cogs_amount'])->toBe('60.000000');
});

it('excludes a cancelled order from the COGS split, as from the total', function (): void {
    $live = reportOrder($this, OrderStatus::Confirmed, 30000, '2026-08-10 12:00:00');
    $cancelled = reportOrder($this, OrderStatus::Cancelled, 99999, '2026-08-10 12:00:00');

    reportConsume($this, $live, '20.000000', '2026-08-10 12:05:00', soldItemType: 'meal');
    reportConsume($this, $cancelled, '999.000000', '2026-08-10 12:05:00', soldItemType: 'meal');

    $rows = $this->service->forOrganisation($this->orgId);
    $row = rowFor($rows, '2026-08', 'USD');

    expect($row)->not->toBeNull();
    // Only the live order's meal COGS, never the cancelled 999.
    expect($row['meal_cogs_amount'])->toBe('20.000000')
        ->and($row['cogs_amount'])->toBe('20.000000');
});

it('costs a line an edit removed from a live order once, not twice', function (): void {
    // A confirmed order edited from three meals to two: the old line's consume
    // was reversed and the new line consumed again. The ledger now holds both
    // consumes; only the one standing may be costed.
    $order = reportOrder($this, OrderStatus::Confirmed, 40000, '2026-08-10 12:00:00');
    $oldLineId = (string) Str::uuid7();
    $newLineId = (string) Str::uuid7();

    $movement = fn (string $reason, string $referenceType, string $lineId, string $delta, ?string $cost): StockMovement => StockMovement::query()->create([
        'organisation_id' => $this->orgId,
        'branch_id' => $this->branchId,
        'stock_item_id' => $this->stockItemId,
        'quantity_delta' => $delta,
        'reason' => $reason,
        'reference_type' => $referenceType,
        'reference_id' => (string) $order->getKey(),
        'order_line_id' => $lineId,
        'sold_item_type' => $reason === 'consume' ? 'meal' : null,
        'unit_cost_amount' => $cost,
        'cost_amount' => $cost,
        'cost_currency_code' => $cost === null ? null : 'USD',
    ]);

    $movement('consume', 'order', $oldLineId, '-3.0000', '30.000000');
    $movement('adjust', 'order_reversal', $oldLineId, '3.0000', null);
    $movement('consume', 'order', $newLineId, '-2.0000', '20.000000');

    $row = rowFor($this->service->forOrganisation($this->orgId), now()->format('Y-m'), 'USD');

    expect($row)->not->toBeNull()
        ->and($row['cogs_amount'])->toBe('20.000000')
        ->and($row['meal_cogs_amount'])->toBe('20.000000');
});

it('splits revenue into meal and product from the order lines', function (): void {
    $order = reportOrder($this, OrderStatus::Confirmed, 40000, '2026-08-10 12:00:00');
    reportLine($order, $this->meal, 30000);
    reportLine($order, $this->product, 10000);

    $rows = $this->service->forOrganisation($this->orgId);
    $row = rowFor($rows, '2026-08', 'USD');

    expect($row)->not->toBeNull();
    expect($row['meal_revenue_amount'])->toBe('300.000000')
        ->and($row['product_revenue_amount'])->toBe('100.000000')
        ->and($row['other_revenue_amount'])->toBe('0.000000');
});

it('flags a month whose COGS is understated by unresolved exceptions, and not a clean month', function (): void {
    // August has an exception on a live order (understated) and one on a cancelled
    // order (irrelevant — that COGS is out anyway). July is clean.
    $august = reportOrder($this, OrderStatus::Confirmed, 30000, '2026-08-10 12:00:00');
    $cancelled = reportOrder($this, OrderStatus::Cancelled, 5000, '2026-08-10 12:00:00');
    $july = reportOrder($this, OrderStatus::Confirmed, 20000, '2026-07-10 12:00:00');

    reportException($this, $august);
    reportException($this, $cancelled);

    $rows = $this->service->forOrganisation($this->orgId);

    $augustRow = rowFor($rows, '2026-08', 'USD');
    $julyRow = rowFor($rows, '2026-07', 'USD');

    expect($augustRow['has_data_quality_flag'])->toBeTrue()
        // Only the live order's exception counts; the cancelled one does not.
        ->and($augustRow['exception_count'])->toBe(1)
        ->and($julyRow['has_data_quality_flag'])->toBeFalse()
        ->and($julyRow['exception_count'])->toBe(0);
});

it('reports waste value when priced and the wasted quantity as the note otherwise', function (): void {
    reportWaste($this, '3.000000', '5.000000', '2026-08-04 09:00:00');
    reportWaste($this, '2.000000', null, '2026-08-05 09:00:00');

    $rows = $this->service->forOrganisation($this->orgId);
    $row = rowFor($rows, '2026-08', 'USD');

    expect($row)->not->toBeNull();
    // Only the priced waste contributes value; both contribute quantity. Waste
    // value is money (six places); the quantity note is a stock figure (four).
    expect($row['waste_amount'])->toBe('5.000000')
        ->and($row['waste_quantity'])->toBe('5.0000');
});

it('bounds the report to an inclusive month range', function (): void {
    reportReceiptLine($this, '10.000000', 'USD', '2026-06-15 09:00:00');
    reportReceiptLine($this, '20.000000', 'USD', '2026-07-15 09:00:00');
    reportReceiptLine($this, '30.000000', 'USD', '2026-08-15 09:00:00');

    $rows = $this->service->forOrganisation($this->orgId, '2026-07', '2026-07');

    expect($rows)->toHaveCount(1);
    expect($rows[0]['month'])->toBe('2026-07')
        ->and($rows[0]['spend_amount'])->toBe('20.000000');
});

/* ── what the shared aggregation changed (SUP6) ──────────────────────────── */

it('files spend under the receipt business date rather than the instant', function (): void {
    // A delivery whose branch-local day is the last of July and whose UTC
    // instant has already tipped into August — the exact case SUP5 added
    // `received_on` for, and the one place this refactor moves a figure.
    reportReceiptLine($this, '40.000000', 'USD', '2026-08-01 02:00:00', receivedOn: '2026-07-31');

    $rows = $this->service->forOrganisation($this->orgId);

    expect(rowFor($rows, '2026-08', 'USD'))->toBeNull();
    expect(rowFor($rows, '2026-07', 'USD')['spend_amount'])->toBe('40.000000');
});

it('flags a month whose spend is understated by a delivery nobody has priced yet', function (): void {
    reportReceiptLine($this, '80.000000', 'USD', '2026-07-03 09:00:00');
    // The goods are on the shelf and the invoice is in the post (§3.6).
    reportReceiptLine($this, null, null, '2026-07-04 09:00:00');
    reportReceiptLine($this, '20.000000', 'USD', '2026-06-03 09:00:00');

    $rows = $this->service->forOrganisation($this->orgId);
    $july = rowFor($rows, '2026-07', 'USD');
    $june = rowFor($rows, '2026-06', 'USD');

    expect($july['spend_amount'])->toBe('80.000000')
        ->and($july['is_spend_complete'])->toBeFalse()
        ->and($july['unpriced_line_count'])->toBe(1)
        ->and($july['valuation_pending_line_count'])->toBe(0)
        // A different figure fails for a different reason: the COGS flag is
        // untouched by an unpriced receipt, and merging the two would leave a
        // reader unable to tell which number to distrust.
        ->and($july['has_data_quality_flag'])->toBeFalse()
        ->and($june['is_spend_complete'])->toBeTrue()
        ->and($june['unpriced_line_count'])->toBe(0);
});

it('counts a price waiting on an exchange rate as spend, and still calls the month incomplete', function (): void {
    // The supplier's price is recorded exactly as written; what is outstanding
    // is the kitchen's valuation of it, and no rate is ever invented (§3.6).
    reportReceiptLine($this, '60.000000', 'EUR', '2026-08-03 09:00:00', valuationPendingFx: true);

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'EUR');

    expect($row['spend_amount'])->toBe('60.000000')
        ->and($row['is_spend_complete'])->toBeFalse()
        ->and($row['unpriced_line_count'])->toBe(0)
        ->and($row['valuation_pending_line_count'])->toBe(1);
});

/*
|--------------------------------------------------------------------------
| Production and the estimated margin (PROD1)
|--------------------------------------------------------------------------
|
| Three figures that must never be added to anything, and a fourth that must be
| withheld rather than published short.
|
*/

/** A production movement of one reason, valued, stamped in a given month. */
function reportProductionMovement(object $test, string $reason, string $quantity, string $cost, string $createdAt): void
{
    StockMovement::withoutTimestamps(fn () => StockMovement::query()->create([
        'organisation_id' => $test->orgId,
        'branch_id' => $test->branchId,
        'stock_item_id' => $test->stockItemId,
        'quantity_delta' => $reason === 'yield' ? $quantity : '-'.$quantity,
        'reason' => $reason,
        'reference_type' => 'production_order',
        'reference_id' => (string) Str::uuid(),
        'unit_cost_amount' => $cost,
        'cost_amount' => $cost,
        'cost_currency_code' => 'USD',
        'created_at' => $createdAt,
        'updated_at' => $createdAt,
    ]));
}

it('keeps what a batch ate out of cost of goods sold', function (): void {
    $order = reportOrder($this, OrderStatus::Confirmed, 10_000, '2026-03-04 10:00:00');
    reportConsume($this, $order, '30.000000', '2026-03-04 10:05:00');

    // A batch ate twenty dollars of flour in the same month. The flour has not
    // been sold — it is dressing on a shelf — so charging it to COGS would make
    // the month look like it sold food it still has.
    reportProductionMovement($this, 'consume', '10.0000', '20.000000', '2026-03-06 09:00:00');

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-03', 'USD');

    expect($row['cogs_amount'])->toBe('30.000000')
        ->and($row['production_consumption_amount'])->toBe('20.000000');
});

it('reports production waste as a subset of the waste row rather than an addition', function (): void {
    reportWaste($this, '2.0000', '5.000000', '2026-03-10 09:00:00');
    reportProductionMovement($this, 'waste', '1.0000', '3.000000', '2026-03-11 09:00:00');

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-03', 'USD');

    // Eight is the total and three is the part of it production caused. A reader
    // adding them would count the batch's loss twice.
    expect($row['waste_amount'])->toBe('8.000000')
        ->and($row['production_waste_amount'])->toBe('3.000000');
});

it('states finished-goods yield value without putting it in revenue or in cost', function (): void {
    $order = reportOrder($this, OrderStatus::Confirmed, 10_000, '2026-03-04 10:00:00');
    reportConsume($this, $order, '30.000000', '2026-03-04 10:05:00');
    reportProductionMovement($this, 'yield', '20.0000', '18.000000', '2026-03-06 09:00:00');

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-03', 'USD');

    // An inventory transformation: the same money, now in finished goods rather
    // than raw materials. It appears on neither side of the margin.
    expect($row['production_yield_value_amount'])->toBe('18.000000')
        ->and($row['revenue_amount'])->toBe('100.000000')
        ->and($row['cogs_amount'])->toBe('30.000000')
        ->and($row['gross_margin_amount'])->toBe('70.000000');
});

it('reports an estimated margin beside the actual one, over the same sales', function (): void {
    $order = reportOrder($this, OrderStatus::Confirmed, 10_000, '2026-03-04 10:00:00');
    reportLine($order, $this->meal, 10_000);
    reportConsume($this, $order, '30.000000', '2026-03-04 10:05:00');

    OrderLineEstimatedCost::query()->create([
        'organisation_id' => $this->orgId,
        'order_id' => (string) $order->getKey(),
        'order_line_id' => (string) $order->lines()->sole()->getKey(),
        'estimated_cost_amount' => '25.000000',
        'currency_code' => 'USD',
    ]);

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-03', 'USD');

    // Expected 25, cost 30: the kitchen priced this dish against a number five
    // dollars too low, and the gap between the two margins is the thing worth
    // knowing.
    expect($row['estimated_cogs_amount'])->toBe('25.000000')
        ->and($row['estimated_margin_amount'])->toBe('75.000000')
        ->and($row['gross_margin_amount'])->toBe('70.000000')
        ->and($row['is_estimate_complete'])->toBeTrue()
        ->and($row['unestimated_line_count'])->toBe(0);
});

it('withholds the estimated margin when a line of the month has no estimate', function (): void {
    $order = reportOrder($this, OrderStatus::Confirmed, 10_000, '2026-03-04 10:00:00');
    reportLine($order, $this->meal, 6_000);
    reportLine($order, $this->product, 4_000);
    reportConsume($this, $order, '30.000000', '2026-03-04 10:05:00');

    // Only one of the two lines could be estimated.
    OrderLineEstimatedCost::query()->create([
        'organisation_id' => $this->orgId,
        'order_id' => (string) $order->getKey(),
        'order_line_id' => (string) $order->lines()->first()->getKey(),
        'estimated_cost_amount' => '15.000000',
        'currency_code' => 'USD',
    ]);

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-03', 'USD');

    // Fifteen over a two-line month reads exactly like a complete figure and is
    // too small, so it is withheld — and the count says how much is missing
    // rather than leaving the null bare.
    expect($row['estimated_cogs_amount'])->toBeNull()
        ->and($row['estimated_margin_amount'])->toBeNull()
        ->and($row['estimated_margin_percent'])->toBeNull()
        ->and($row['is_estimate_complete'])->toBeFalse()
        ->and($row['unestimated_line_count'])->toBe(1);
});

it('flags a month whose batch nobody could value, on its own third flag', function (): void {
    $order = reportOrder($this, OrderStatus::Confirmed, 10_000, '2026-03-04 10:00:00');
    reportConsume($this, $order, '30.000000', '2026-03-04 10:05:00');

    ProductionOrder::withoutTimestamps(fn () => ProductionOrder::query()->create([
        'organisation_id' => $this->orgId,
        'branch_id' => $this->branchId,
        'recipe_version_id' => reportRecipeVersion($this),
        'status' => ProductionOrderStatus::Completed,
        'actual_cost_status' => ProductionOrder::COST_PARTIAL,
        'completed_at' => '2026-03-12 14:00:00',
    ]));

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-03', 'USD');

    // Three flags, three different things to be wrong about. This month's
    // purchases are fine and its sales are fine; what it cost to *make* is not.
    expect($row['is_production_valuation_complete'])->toBeFalse()
        ->and($row['unvalued_batch_count'])->toBe(1)
        ->and($row['is_spend_complete'])->toBeTrue()
        ->and($row['has_data_quality_flag'])->toBeFalse();
});

/** A published recipe version this kitchen can hang a batch off. */
function reportRecipeVersion(object $test): string
{
    $recipe = Recipe::factory()->create(['organisation_id' => $test->orgId]);

    return (string) RecipeVersion::factory()->published()->create([
        'recipe_id' => $recipe->getKey(),
        'organisation_id' => $test->orgId,
    ])->getKey();
}

/*
|--------------------------------------------------------------------------
| TVA owed (TVA slice 5)
|--------------------------------------------------------------------------
|
| Sales TVA rides the revenue's own orders and month; purchase TVA rides the
| spend's own receipts and month; the net is the one minus the other, before
| refunds. All three in major units, whatever the currency's minor units.
|
*/

/** A sold order carrying TVA on top of its food, so `total = subtotal + tva`. */
function reportTvaOrder(object $test, OrderStatus $status, int $subtotalMinor, int $tvaMinor, ?string $confirmedAt, string $currency): void
{
    reportOrder($test, $status, $subtotalMinor, $confirmedAt, $currency)
        ->forceFill(['tva_minor' => $tvaMinor, 'total_minor' => $subtotalMinor + $tvaMinor])
        ->save();
}

it('reports sales, purchase and net TVA in major units, per currency', function (): void {
    // USD: two sold orders, and a cancelled and a placed one left out as revenue leaves them out.
    reportTvaOrder($this, OrderStatus::Confirmed, 10_000, 1_100, '2026-08-10 10:00:00', 'USD');
    reportTvaOrder($this, OrderStatus::Fulfilled, 5_000, 550, '2026-08-11 10:00:00', 'USD');
    reportTvaOrder($this, OrderStatus::Cancelled, 9_000, 990, '2026-08-10 10:00:00', 'USD');
    reportTvaOrder($this, OrderStatus::Placed, 7_000, 770, '2026-08-10 10:00:00', 'USD');
    reportReceiptLine($this, '100.000000', 'USD', '2026-08-05 09:00:00', taxAmount: '11.000000');

    // LBP: 9,000,000.00 sold with 990,000.00 TVA, bought 4,500,000 with 495,000 TVA.
    reportTvaOrder($this, OrderStatus::Fulfilled, 900_000_000, 99_000_000, '2026-08-12 10:00:00', 'LBP');
    reportReceiptLine($this, '4500000.000000', 'LBP', '2026-08-06 09:00:00', taxAmount: '495000.000000');

    // KWD has three minor units: 1,100 fils is 1.100 dinars, not 11.00.
    reportTvaOrder($this, OrderStatus::Confirmed, 10_000, 1_100, '2026-08-12 10:00:00', 'KWD');

    $rows = $this->service->forOrganisation($this->orgId);
    $usd = rowFor($rows, '2026-08', 'USD');
    $lbp = rowFor($rows, '2026-08', 'LBP');
    $kwd = rowFor($rows, '2026-08', 'KWD');

    // (1,100 + 550) ÷ 100, never the cancelled 990 or the placed 770.
    expect($usd['sales_tva_amount'])->toBe('16.500000')
        ->and($usd['purchase_tva_amount'])->toBe('11.000000')
        ->and($usd['net_tva_amount'])->toBe('5.500000')
        // The TVA stays out of revenue: the food alone.
        ->and($usd['revenue_amount'])->toBe('150.000000')
        ->and($lbp['sales_tva_amount'])->toBe('990000.000000')
        ->and($lbp['purchase_tva_amount'])->toBe('495000.000000')
        ->and($lbp['net_tva_amount'])->toBe('495000.000000')
        ->and($kwd['sales_tva_amount'])->toBe('1.100000')
        ->and($kwd['net_tva_amount'])->toBe('1.100000');
});

it('reports a negative net when the month bought more TVA than it sold', function (): void {
    reportTvaOrder($this, OrderStatus::Fulfilled, 1_000, 110, '2026-08-10 10:00:00', 'USD');
    reportReceiptLine($this, '50.000000', 'USD', '2026-08-05 09:00:00', taxAmount: '5.500000');

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD');

    expect($row['net_tva_amount'])->toBe('-4.400000');
});

it('reports zero TVA when nothing sold or bought carried any', function (): void {
    reportOrder($this, OrderStatus::Fulfilled, 2_000, '2026-08-10 10:00:00');
    reportReceiptLine($this, '80.000000', 'USD', '2026-08-03 09:00:00');

    $row = rowFor($this->service->forOrganisation($this->orgId), '2026-08', 'USD');

    expect($row['sales_tva_amount'])->toBe('0.000000')
        ->and($row['purchase_tva_amount'])->toBe('0.000000')
        ->and($row['net_tva_amount'])->toBe('0.000000');
});
