<?php

declare(strict_types=1);

use Carbon\CarbonImmutable;
use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Ingredients\Contracts\IngredientWeeklyPriceLookup;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Inventory\Models\IngredientStockCost;
use Healthy360\Inventory\Models\StockItem;
use Healthy360\Inventory\Services\InventoryService;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\OrganisationBranch;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\Procurement\Models\WeeklyPricePublication;
use Healthy360\Procurement\Services\GoodsReceiptService;
use Healthy360\Procurement\Services\InventoryValuationService;
use Healthy360\Procurement\Services\TypedPriceService;
use Healthy360\Procurement\Services\WeeklyPricePublisher;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Testing\Fluent\AssertableJson;

/*
|--------------------------------------------------------------------------
| A price typed by hand (owner ruling, 31 Dec 2026)
|--------------------------------------------------------------------------
|
| Stock held before the first delivery has no receipt to take a price from. The typed price stands
| as the weekly price at once, values the shelf, belongs to the kitchen that typed it, and gives
| way to what is really paid.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    $this->tenant = PricingWorld::kitchen('typed@kitchen.test', ['catalogue.view_organisation', 'catalogue.manage_organisation', 'inventory.view_costs_organisation']);
    $this->organisationId = (string) $this->tenant->organisation->getKey();
    $this->branch = OrganisationBranch::factory()->create([
        'organisation_id' => $this->organisationId,
        'country_code' => $this->tenant->organisation->country_code,
        'timezone' => 'Asia/Beirut',
    ]);

    app(TenantContext::class)->setOrganisation((string) $this->tenant->user->getKey(), $this->organisationId);

    $this->kg = MeasurementUnit::query()->where('code', 'kg')->sole();
    $this->g = MeasurementUnit::query()->where('code', 'g')->sole();

    // A Wednesday, so the week has a Monday behind it and one ahead.
    $this->travelTo(CarbonImmutable::parse('2026-09-09 10:00:00', 'Asia/Beirut'));
});

afterEach(function (): void {
    app(TenantContext::class)->clear();
});

/** @return array{0: Ingredient, 1: StockItem} */
function typedPriceIngredient(?string $organisationId): array
{
    $ingredient = Ingredient::factory()->create(['organisation_id' => $organisationId, 'default_unit_id' => (string) test()->kg->getKey()]);

    return [$ingredient, StockItem::withoutTenancy()->firstOrCreate(
        ['organisation_id' => test()->organisationId, 'ingredient_id' => (string) $ingredient->getKey()],
        ['code' => 'T-'.substr((string) $ingredient->getKey(), -8), 'name_en' => 'Typed', 'unit_code' => 'kg', 'unit_id' => (string) test()->kg->getKey()],
    )];
}

function typedPriceDelivery(StockItem $item, string $quantity, string $price): void
{
    app(GoodsReceiptService::class)->post(test()->organisationId, (string) test()->branch->getKey(), null, null, null, [[
        'stock_item_id' => (string) $item->getKey(), 'quantity' => $quantity, 'unit_id' => (string) test()->kg->getKey(),
        'unit_price_amount' => $price, 'cost_currency_code' => 'USD',
    ]], CarbonImmutable::now('Asia/Beirut')->toDateString(), null, null, []);
}

function typedPriceStanding(Ingredient $ingredient): ?string
{
    $price = app(IngredientWeeklyPriceLookup::class)->currentFor(test()->organisationId, [(string) $ingredient->getKey()])[(string) $ingredient->getKey()] ?? null;

    return $price === null ? null : $price->source.' '.$price->amount;
}

function typedPriceCost(Ingredient $ingredient): ?IngredientStockCost
{
    return IngredientStockCost::withoutTenancy()->where('organisation_id', test()->organisationId)->where('ingredient_id', $ingredient->getKey())->first();
}

it('stands as the weekly price at once and values stock counted in with no receipt', function (): void {
    [$rice, $shelf] = typedPriceIngredient($this->organisationId);
    app(InventoryService::class)->recordCount($this->organisationId, (string) $this->branch->getKey(), (string) $shelf->getKey(), '10');
    expect(app(InventoryValuationService::class)->unvaluedItemCount($this->organisationId))->toBe(1);

    app(TypedPriceService::class)->record($this->organisationId, $rice, '4', 'USD');

    expect(typedPriceStanding($rice))->toBe('typed 4.000000')
        ->and((string) typedPriceCost($rice)?->quantity_on_hand)->toBe('10.000000')
        ->and(app(InventoryValuationService::class)->byCurrency($this->organisationId)[0]['value_amount'])->toBe('40.000000')
        ->and(app(InventoryValuationService::class)->unvaluedItemCount($this->organisationId))->toBe(0);

    // Counted out at the typed price, as any other stock.
    $movement = app(InventoryService::class)->recordWaste($this->organisationId, (string) $this->branch->getKey(), (string) $shelf->getKey(), '2', null, 'expired');
    expect((string) $movement->cost_amount)->toBe('8.000000');
});

it('gives way to the price paid, at once and then as the weekly average, and blends the shelf', function (): void {
    [$rice, $shelf] = typedPriceIngredient($this->organisationId);
    app(InventoryService::class)->recordCount($this->organisationId, (string) $this->branch->getKey(), (string) $shelf->getKey(), '10');
    app(TypedPriceService::class)->record($this->organisationId, $rice, '4', 'USD');

    $this->travel(1)->hours();
    typedPriceDelivery($shelf, '10', '6');
    typedPriceDelivery($shelf, '10', '8');

    expect(typedPriceStanding($rice))->toBe('latest_purchase 8.000000')
        ->and((string) typedPriceCost($rice)?->moving_average_cost_amount)->toBe('6.000000');

    $this->travelTo(CarbonImmutable::parse('2026-09-14 02:00:00', 'Asia/Beirut'));
    app(WeeklyPricePublisher::class)->publishDueWeeks($this->organisationId);
    expect(typedPriceStanding($rice))->toBe('computed 7.000000');

    // Typed again, and the newest answer wins again.
    app(TypedPriceService::class)->record($this->organisationId, $rice, '5', 'USD');
    expect(typedPriceStanding($rice))->toBe('typed 5.000000');
});

it('does not take the place of the week still to be published', function (): void {
    [$rice, $shelf] = typedPriceIngredient($this->organisationId);
    $this->travelTo(CarbonImmutable::parse('2026-09-03 10:00:00', 'Asia/Beirut'));
    typedPriceDelivery($shelf, '10', '6');

    $this->travelTo(CarbonImmutable::parse('2026-09-09 10:00:00', 'Asia/Beirut'));
    app(TypedPriceService::class)->record($this->organisationId, $rice, '4', 'USD');
    app(TypedPriceService::class)->record($this->organisationId, $rice, '4.5', 'USD');
    app(WeeklyPricePublisher::class)->publishDueWeeks($this->organisationId);

    expect(WeeklyPricePublication::withoutTenancy()->where('kind', 'weekly')->count())->toBe(1)
        // Last week's average, published after it, does not outrank what was typed this week.
        ->and(typedPriceStanding($rice))->toBe('typed 4.500000');
});

it('keeps what a pinned estimate stood on when a price is typed later', function (): void {
    [$rice] = typedPriceIngredient($this->organisationId);
    [$salt] = typedPriceIngredient($this->organisationId);
    app(TypedPriceService::class)->record($this->organisationId, $salt, '1', 'USD');
    app(TypedPriceService::class)->record($this->organisationId, $rice, '4', 'USD');
    $pin = (string) WeeklyPricePublication::withoutTenancy()->orderByRaw(WeeklyPricePublication::NEWEST_FIRST)->firstOrFail()->getKey();

    $this->travel(1)->hours();
    app(TypedPriceService::class)->record($this->organisationId, $rice, '9', 'USD');

    $pinned = app(IngredientWeeklyPriceLookup::class)->atPublication($this->organisationId, $pin, [(string) $rice->getKey(), (string) $salt->getKey()]);
    expect($pinned[(string) $rice->getKey()]->amount)->toBe('4.000000')
        ->and($pinned[(string) $salt->getKey()]->amount)->toBe('1.000000');
});

it('prices a shared-library ingredient for this kitchen alone, without copying it', function (): void {
    [$oil] = typedPriceIngredient(null);
    $other = PricingWorld::kitchen('typed-other@kitchen.test');

    $this->actingAs($this->tenant->user)
        ->putJson("/api/v1/catalogue/ingredients/{$oil->getKey()}/price", ['amount' => 3.5, 'currency_code' => 'USD'], PricingWorld::headers($this->tenant))
        ->assertOk()
        ->assertJson(fn (AssertableJson $json) => $json
            ->where('data.current_price.amount', '3.500000')
            ->where('data.current_price.unit_code', 'kg')
            ->where('data.current_price.source', 'typed')
            ->etc());

    expect(Ingredient::withoutTenancy()->where('forked_from_ingredient_id', $oil->getKey())->exists())->toBeFalse()
        ->and($oil->refresh()->unit_price_amount)->toBeNull()
        ->and(app(IngredientWeeklyPriceLookup::class)->currentFor((string) $other->organisation->getKey(), [(string) $oil->getKey()]))->toBe([]);
});

it('refuses a price in another currency than the shelf is valued in, and one that is not a price', function (): void {
    [$rice] = typedPriceIngredient($this->organisationId);
    app(TypedPriceService::class)->record($this->organisationId, $rice, '4', 'USD');
    $this->actingAs($this->tenant->user);
    $url = "/api/v1/catalogue/ingredients/{$rice->getKey()}/price";

    $this->putJson($url, ['amount' => 4, 'currency_code' => 'EUR'], PricingWorld::headers($this->tenant))->assertUnprocessable();
    $this->putJson($url, ['amount' => -1, 'currency_code' => 'USD'], PricingWorld::headers($this->tenant))->assertUnprocessable();
    $this->putJson($url, ['currency_code' => 'USD'], PricingWorld::headers($this->tenant))->assertUnprocessable();

    expect(typedPriceStanding($rice))->toBe('typed 4.000000');
});

it('sorts the ingredient list by what each costs today, the unpriced last', function (): void {
    [$dear] = typedPriceIngredient($this->organisationId);
    [$none] = typedPriceIngredient($this->organisationId);
    [$cheap] = typedPriceIngredient($this->organisationId);
    app(TypedPriceService::class)->record($this->organisationId, $dear, '9', 'USD');
    app(TypedPriceService::class)->record($this->organisationId, $cheap, '1', 'USD');

    $ids = $this->actingAs($this->tenant->user)
        ->getJson('/api/v1/catalogue/ingredients?page=1&sort=unit_price&direction=desc', PricingWorld::headers($this->tenant))
        ->assertOk()->json('data.*.id');

    expect($ids)->toBe([(string) $dear->getKey(), (string) $cheap->getKey(), (string) $none->getKey()]);
});
