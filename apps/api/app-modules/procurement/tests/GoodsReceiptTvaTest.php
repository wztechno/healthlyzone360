<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Inventory\Models\IngredientStockCost;
use Healthy360\Inventory\Models\StockItem;
use Healthy360\Kitchens\Services\KitchenServiceSettingsLookup;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\OrganisationBranch;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\Procurement\Models\GoodsReceipt;
use Healthy360\Procurement\Models\GoodsReceiptLine;
use Healthy360\Procurement\Models\Supplier;
use Healthy360\Procurement\Presenters\GoodsReceiptPresenter;
use Healthy360\Procurement\Services\GoodsReceiptService;
use Healthy360\Procurement\Services\Payables;
use Healthy360\Procurement\Services\ReceiptPriceCompletionService;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Tenancy\TenantContext;

/*
|--------------------------------------------------------------------------
| TVA per supplier receipt line (owner decision, 2026-12-21)
|--------------------------------------------------------------------------
|
| A line's tick starts from its ingredient's switch and may be overridden; the
| header TVA is computed from the ticked priced lines at the kitchen's rate,
| which the receipt keeps for late pricing. TVA is reclaimed, so no cost moves.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    $this->tenant = PricingWorld::kitchen('tva-receipts@kitchen.test', PricingWorld::FULL_PERMISSIONS);
    $this->orgId = (string) $this->tenant->organisation->getKey();
    $this->headers = PricingWorld::headers($this->tenant);
    $this->actingAs($this->tenant->user);

    app(TenantContext::class)->setOrganisation((string) $this->tenant->user->getKey(), $this->orgId);

    $this->branch = OrganisationBranch::factory()->create([
        'organisation_id' => $this->orgId,
        'country_code' => $this->tenant->organisation->country_code,
    ]);
    $this->kg = MeasurementUnit::query()->where('code', 'kg')->sole();
    $this->supplier = Supplier::query()->create([
        'organisation_id' => $this->orgId,
        'code' => 'SUP-1',
        'name_en' => 'Beqaa Fresh',
        'currency_code' => 'USD',
    ]);

    // Butter: the supplier charges TVA. Rice: it does not. Bags: no ingredient at all.
    $this->butter = tvaShelf($this, 'BTR', true);
    $this->rice = tvaShelf($this, 'RCE', false);
    $this->bags = StockItem::query()->create([
        'organisation_id' => $this->orgId,
        'code' => 'BAG',
        'name_en' => 'Bags',
        'unit_code' => 'kg',
        'unit_id' => (string) $this->kg->getKey(),
    ]);
});

afterEach(function (): void {
    app(TenantContext::class)->clear();
});

function tvaShelf(object $test, string $code, bool $tva): StockItem
{
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $test->orgId,
        'default_unit_id' => (string) $test->kg->getKey(),
        'tva_applies' => $tva,
    ]);

    return StockItem::query()->create([
        'organisation_id' => $test->orgId,
        'code' => $code,
        'name_en' => $code,
        'unit_code' => 'kg',
        'unit_id' => (string) $test->kg->getKey(),
        'ingredient_id' => (string) $ingredient->getKey(),
    ]);
}

/**
 * @return array<string, mixed>
 */
function receiptTvaLine(object $test, StockItem $item, string $quantity, ?string $price, ?bool $tva = null): array
{
    return ['stock_item_id' => (string) $item->getKey(), 'quantity' => $quantity, 'unit_id' => (string) $test->kg->getKey()]
        + ($price === null ? [] : ['unit_price_amount' => $price, 'cost_currency_code' => 'USD'])
        + ($tva === null ? [] : ['tva' => $tva]);
}

/**
 * @param  list<array<string, mixed>>  $lines
 * @param  array<string, string>  $charges
 */
function tvaReceipt(object $test, array $lines, array $charges = []): GoodsReceipt
{
    return app(GoodsReceiptService::class)->post(
        $test->orgId,
        (string) $test->branch->getKey(),
        (string) $test->supplier->getKey(),
        null,
        null,
        $lines,
        charges: $charges,
    );
}

/**
 * The receipt's line for each shelf, in the order the shelves are named.
 *
 * @return list<GoodsReceiptLine>
 */
function receiptTvaLines(GoodsReceipt $receipt, StockItem ...$items): array
{
    $lines = $receipt->lines()->get()->keyBy('stock_item_id');

    return array_map(static fn (StockItem $item): GoodsReceiptLine => $lines[(string) $item->getKey()], $items);
}

function kitchenTvaRate(object $test, string $rate): void
{
    $settings = app(KitchenServiceSettingsLookup::class)->for($test->orgId);
    $settings->tva_rate_percent = $rate;
    $settings->save();
}

it('ticks a line from its ingredient through the stock item, and keeps an explicit false', function (): void {
    // The receipt screen's default comes from the same place.
    app(TenantContext::class)->clear();
    $listed = collect($this->getJson('/api/v1/catalogue/inventory/items', $this->headers)->assertOk()->json('data.stock_items'))
        ->pluck('tva_applies', 'code');
    app(TenantContext::class)->setOrganisation((string) $this->tenant->user->getKey(), $this->orgId);

    expect($listed['BTR'])->toBeTrue()
        ->and($listed['RCE'])->toBeFalse()
        ->and($listed['BAG'])->toBeFalse();

    $defaulted = tvaReceipt($this, [
        receiptTvaLine($this, $this->butter, '10', '2.00'),
        receiptTvaLine($this, $this->rice, '10', '2.00'),
        receiptTvaLine($this, $this->bags, '10', '2.00'),
    ]);

    expect(array_map(static fn (GoodsReceiptLine $line): bool => $line->tva_applies, receiptTvaLines($defaulted, $this->butter, $this->rice, $this->bags)))->toBe([true, false, false])
        ->and(array_map(static fn (GoodsReceiptLine $line): string => (string) $line->tva_amount, receiptTvaLines($defaulted, $this->butter, $this->rice, $this->bags)))->toBe(['2.200000', '0.000000', '0.000000'])
        ->and((string) $defaulted->tax_amount)->toBe('2.200000')
        ->and((string) $defaulted->tva_rate_percent)->toBe('11.00');

    // Over the API, as the screens send it: `false` on a TVA ingredient is a line bought without TVA.
    app(TenantContext::class)->clear();
    $id = $this->postJson('/api/v1/catalogue/procurement/goods-receipts', [
        'branch_id' => (string) $this->branch->getKey(),
        'supplier_id' => (string) $this->supplier->getKey(),
        'tax_amount' => '99.00',
        'lines' => [receiptTvaLine($this, $this->butter, '10', '2.00', false), receiptTvaLine($this, $this->rice, '10', '2.00', true)],
    ], $this->headers)->assertCreated()->json('data.goods_receipt.id');
    app(TenantContext::class)->setOrganisation((string) $this->tenant->user->getKey(), $this->orgId);

    $overridden = GoodsReceipt::query()->findOrFail($id);

    expect(array_map(static fn (GoodsReceiptLine $line): bool => $line->tva_applies, receiptTvaLines($overridden, $this->butter, $this->rice)))->toBe([false, true])
        // A typed tax is no longer read: the header is the lines' TVA.
        ->and((string) $overridden->tax_amount)->toBe('2.200000');
});

it('takes the discount off the base before the TVA, shared by line totals', function (): void {
    // 10 + 30 = 40 less 4 → each line keeps 90 %: 9 and 27, so TVA 0.99 and 2.97.
    $receipt = tvaReceipt($this, [
        receiptTvaLine($this, $this->butter, '5', '2.00'),
        receiptTvaLine($this, $this->rice, '10', '3.00', true),
    ], ['discount_amount' => '4.00']);

    expect(array_map(static fn (GoodsReceiptLine $line): string => (string) $line->tva_amount, receiptTvaLines($receipt, $this->butter, $this->rice)))->toBe(['0.990000', '2.970000'])
        ->and((string) $receipt->tax_amount)->toBe('3.960000');
});

it('accepts an invoice total within a minor unit per TVA line, and names the TVA when it refuses', function (): void {
    $line = receiptTvaLine($this, $this->butter, '10', '2.00');

    // 20 + 2.20 TVA = 22.20; the supplier's 22.21 is a rounding, 22.22 is not.
    tvaReceipt($this, [$line], ['invoice_total_amount' => '22.21']);

    try {
        tvaReceipt($this, [$line], ['invoice_total_amount' => '22.22']);
        $this->fail('The invoice total was accepted.');
    } catch (ApiException $refusal) {
        expect($refusal->details['tva_amount'])->toBe('2.200000')
            ->and($refusal->details['expected_total_amount'])->toBe('22.200000')
            ->and($refusal->details['difference_amount'])->toBe('0.020000');
    }

    // With no TVA line the invoice must match exactly, as before.
    expect(fn () => tvaReceipt($this, [receiptTvaLine($this, $this->rice, '10', '2.00')], ['invoice_total_amount' => '20.01']))
        ->toThrow(ApiException::class, 'The invoice total does not match');
});

it('keeps the ticks of an unpriced receipt and prices it later at the stored tick and rate', function (): void {
    $receipt = tvaReceipt($this, [receiptTvaLine($this, $this->butter, '10', null), receiptTvaLine($this, $this->rice, '5', null)]);
    [$butterLine, $riceLine] = receiptTvaLines($receipt, $this->butter, $this->rice);

    expect($receipt->tax_amount)->toBeNull()
        ->and($butterLine->tva_applies)->toBeTrue()
        ->and($riceLine->tva_applies)->toBeFalse()
        ->and((string) $receipt->fresh()?->tva_rate_percent)->toBe('11.00');

    // A week later the kitchen's rate and the butter's switch have both changed.
    kitchenTvaRate($this, '5.00');
    Ingredient::query()->whereKey(StockItem::query()->findOrFail($this->butter->getKey())->ingredient_id)->update(['tva_applies' => false]);

    app(ReceiptPriceCompletionService::class)->complete($receipt->fresh() ?? $receipt, [
        ['goods_receipt_line_id' => (string) $butterLine->getKey(), 'unit_price_amount' => '2.00', 'cost_currency_code' => 'USD'],
    ]);

    expect((string) $butterLine->fresh()?->tva_amount)->toBe('2.200000')
        ->and((string) $receipt->fresh()?->tax_amount)->toBe('2.200000');

    app(ReceiptPriceCompletionService::class)->complete($receipt->fresh() ?? $receipt, [
        ['goods_receipt_line_id' => (string) $riceLine->getKey(), 'unit_price_amount' => '4.00', 'cost_currency_code' => 'USD'],
    ]);

    expect((string) $riceLine->fresh()?->tva_amount)->toBe('0.000000')
        ->and((string) $receipt->fresh()?->tax_amount)->toBe('2.200000');
});

it('keeps the moving average on the price before TVA', function (): void {
    tvaReceipt($this, [receiptTvaLine($this, $this->butter, '10', '2.00')]);

    expect((string) IngredientStockCost::withoutTenancy()->sole()->moving_average_cost_amount)->toBe('2.000000');
});

it('owes the charges when no invoice total was typed, and today\'s figure with TVA off', function (): void {
    $plain = tvaReceipt($this, [receiptTvaLine($this, $this->rice, '10', '2.00')]);
    $taxed = tvaReceipt($this, [receiptTvaLine($this, $this->butter, '10', '2.00')], [
        'discount_amount' => '1.00',
        'delivery_amount' => '3.00',
    ]);

    $owed = collect(app(Payables::class)->list($this->orgId)['unpaid'])->pluck('amount', 'id');

    // 20 − 1 + 2.09 TVA + 3 delivery.
    expect($owed[(string) $plain->getKey()])->toBe('20.000000')
        ->and($plain->tax_amount)->toBeNull()
        ->and($owed[(string) $taxed->getKey()])->toBe('24.090000');
});

it('keeps a receipt posted before TVA at the goods alone', function (): void {
    $old = tvaReceipt($this, [receiptTvaLine($this, $this->rice, '10', '2.00')], [
        'discount_amount' => '1.00',
        'delivery_amount' => '3.00',
    ]);
    // What the migration leaves on every receipt that existed before it.
    GoodsReceipt::withoutTenancy()->whereKey($old->getKey())->update(['tva_rate_percent' => null]);

    $owed = collect(app(Payables::class)->list($this->orgId)['unpaid'])->pluck('amount', 'id');

    expect($owed[(string) $old->getKey()])->toBe('20.000000');
});

it('shows the tick and hides the TVA amounts without the cost permission', function (): void {
    $receipt = tvaReceipt($this, [receiptTvaLine($this, $this->butter, '10', '2.00')]);
    $receipt = GoodsReceipt::query()->with(['lines', 'supplier'])->findOrFail($receipt->getKey());
    $presenter = app(GoodsReceiptPresenter::class);

    $shown = $presenter->receipt($receipt, showCosts: true);
    $hidden = $presenter->receipt($receipt, showCosts: false);

    expect($shown['tax_amount'])->toBe('2.200000')
        ->and($shown['tva_rate_percent'])->toBe('11.00')
        ->and($shown['lines'][0]['tva_amount'])->toBe('2.200000')
        ->and($shown['lines'][0]['tva_applies'])->toBeTrue()
        ->and($hidden['tax_amount'])->toBeNull()
        ->and($hidden['tva_rate_percent'])->toBeNull()
        ->and($hidden['lines'][0]['tva_amount'])->toBeNull()
        ->and($hidden['lines'][0]['tva_applies'])->toBeTrue();
});
