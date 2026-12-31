<?php

declare(strict_types=1);

use App\Models\User;
use Carbon\CarbonImmutable;
use Healthy360\Catalogues\Enums\CatalogueItemStatus;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Models\CatalogueItemAvailabilityDay;
use Healthy360\Kitchens\Models\BranchClosure;
use Healthy360\Kitchens\Models\BranchOpeningHour;
use Healthy360\Kitchens\Models\KitchenServiceSettings;
use Healthy360\Organisations\Enums\OrganisationStatus;
use Healthy360\Organisations\Models\Organisation;
use Healthy360\Organisations\Models\OrganisationBranch;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\SeedDatabaseOnce;

/*
|--------------------------------------------------------------------------
| The public marketplace, end to end
|--------------------------------------------------------------------------
|
| One smoke test per endpoint family: it answers an anonymous caller, in the
| envelope, with the shape the consumer contract expects. The demonstration
| kitchen's three published meals are the world — seeded through the readiness
| evaluator, so a meal that reaches these assertions is a meal the publication
| gate agreed to.
|
| Deeper behaviour (filters, cursors, calendars) is covered by the phase's
| deferred-test list rather than here; what this file proves is that the whole
| stack — query, projector, presenter, envelope — is wired.
|
*/

pest()->use(SeedDatabaseOnce::class);

it('lists the demonstration kitchen to an anonymous caller', function (): void {
    $response = $this->getJson('/api/v1/marketplace/kitchens')->assertOk();

    $kitchens = collect($response->json('data'));
    $verdant = $kitchens->firstWhere('slug', 'verdant-kitchen');

    expect($verdant)->not->toBeNull()
        ->and($verdant['name'])->toBe('Verdant Kitchen')
        ->and($verdant['country_code'])->toBe('AE')
        ->and($verdant['image_placeholder_id'])->toBe('kitchen-verdant-kitchen')

        // Derived from the kitchen's own active channels: a consumer web shop
        // and a wholesale desk, and nothing else claimed.
        ->and($verdant['channels']['b2c'])->toBeTrue()
        ->and($verdant['channels']['b2b'])->toBeTrue()
        ->and($verdant['channels']['marketplace'])->toBeFalse()
        ->and($verdant['branches'])->toHaveCount(1)
        ->and($verdant['delivery_windows'])->not->toBeEmpty();

    $morning = collect($verdant['delivery_windows'])->firstWhere('code', 'morning');

    expect($morning)->not->toBeNull()
        ->and($morning['starts_at'])->toBe('09:00')
        ->and($morning['ends_at'])->toBe('12:00');

    $branch = $verdant['branches'][0];

    expect($branch['time_zone'])->toBe('Asia/Dubai')
        ->and($branch['opening_hours'])->toHaveCount(7)
        ->and($branch['delivery_zones'])->not->toBeEmpty()
        ->and($response->json('meta'))->toHaveKeys(['correlation_id', 'count', 'next_cursor', 'has_more', 'locale']);
});

it('reads one kitchen by slug', function (): void {
    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')
        ->assertOk()
        ->assertJsonPath('data.slug', 'verdant-kitchen')
        ->assertJsonPath('meta.locale', 'en');
});

it('tells the storefront when a timed pause ends, and nothing once it has', function (): void {
    $kitchenId = Organisation::query()->where('slug', 'verdant-kitchen')->value('id');
    $settings = KitchenServiceSettings::withoutTenancy()->firstOrCreate(['organisation_id' => $kitchenId]);

    $settings->update(['paused_until' => now()->addHour()]);
    expect($this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertOk()->json('data.paused_until'))->not->toBeNull();

    $settings->update(['paused_until' => now()->subMinute()]);
    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertOk()->assertJsonPath('data.paused_until', null);
});

it('lists published products beside meals and filters by item type', function (): void {
    $all = collect($this->getJson('/api/v1/marketplace/meals')->assertOk()->json('data'));

    expect($all->pluck('slug')->all())->toContain('grilled-chicken-freekeh', 'mezze-plate', 'red-lentil-soup')
        ->and($all->count())->toBeGreaterThan(3);

    $products = collect($this->getJson('/api/v1/marketplace/meals?item_types=product')->assertOk()->json('data'));

    expect($products)->not->toBeEmpty()
        ->and($products->every(static fn (array $row): bool => $row['item_type'] === 'product'))->toBeTrue()
        ->and($products->pluck('slug')->all())->not->toContain('mezze-plate');

    $mealsOnly = collect($this->getJson('/api/v1/marketplace/meals?item_types=meal')->assertOk()->json('data'));

    expect($mealsOnly->every(static fn (array $row): bool => $row['item_type'] === 'meal'))->toBeTrue()
        ->and($mealsOnly->pluck('slug')->all())->toContain('mezze-plate')
        ->and($mealsOnly->where('item_type', 'product'))->toBeEmpty();

    $sample = $products->first();
    expect($sample['price'])->toHaveKeys(['amount', 'currency'])
        ->and($sample['price']['amount'])->toBeGreaterThan(0);

    $this->getJson('/api/v1/marketplace/meals/'.$sample['slug'])
        ->assertOk()
        ->assertJsonPath('data.item_type', 'product');

    $this->getJson('/api/v1/marketplace/meals?item_types=plan')
        ->assertStatus(400)
        ->assertJsonPath('error.code', 'request.invalid');
});

it('accepts every listing item type in one filter', function (): void {
    // The menu and discover grids ask for all of them at once; the cap once lagged the list by one.
    $this->getJson('/api/v1/marketplace/meals?item_types=meal,product,sauce,dressing,frozen_meal')
        ->assertOk();
});

it('lists a frozen meal on the menu and filters by it', function (): void {
    $listed = collect($this->getJson('/api/v1/marketplace/meals?item_types=product')->assertOk()->json('data'))->first();

    // Same packs, same price path: only the type says it now comes out of the freezer.
    CatalogueItem::withoutTenancy()->whereKey($listed['id'])->update(['item_type' => 'frozen_meal']);

    $frozen = collect($this->getJson('/api/v1/marketplace/meals?item_types=frozen_meal')->assertOk()->json('data'));

    expect($frozen->pluck('id')->all())->toBe([$listed['id']])
        ->and($frozen->first()['item_type'])->toBe('frozen_meal')
        ->and($frozen->first()['image_placeholder_id'])->toBe('frozen_meal-'.$listed['slug']);
});

it('surfaces seeded Verdant products on the wholesale B2B catalogue at B2B amounts', function (): void {
    $buyer = User::query()->where('email', 'buyer@acme-wellness.test')->sole();
    $org = Organisation::query()->where('slug', 'acme-wellness')->sole();

    $response = $this->actingAs($buyer)
        ->getJson('/api/v1/b2b/catalogue/items', firstPartyHeaders() + [
            'X-Organisation-Id' => (string) $org->getKey(),
        ])
        ->assertOk();

    $items = collect($response->json('data.items'));
    $products = $items->where('item_type', 'product');

    expect($products->count())->toBeGreaterThan(0);

    // Turkey Bacon: B2B $23 / B2C $5.50 on dual packs — public list must show
    // the retail 200 g amount, not vanish because the kilo pack is is_default.
    // A bought-in row: what the kitchen makes stays an unassessed draft.
    $public = collect($this->getJson('/api/v1/marketplace/meals?item_types=product')->assertOk()->json('data'))
        ->firstWhere('name', 'Turkey Bacon');

    expect($public)->not->toBeNull()
        ->and($public['price']['amount'])->toBe(550);

    $wholesale = $products->firstWhere('name', 'Turkey Bacon');
    expect($wholesale)->not->toBeNull()
        ->and($wholesale['price']['amount_minor'])->toBe(2300);
});

it('lists the published menu with prices, derived allergens and preview nutrition', function (): void {
    $response = $this->getJson('/api/v1/marketplace/meals?item_types=meal&limit=50')->assertOk();

    $meals = collect($response->json('data'));
    $slugs = $meals->pluck('slug')->all();

    expect($slugs)->toContain('grilled-chicken-freekeh', 'mezze-plate', 'red-lentil-soup')

        // The demonstration kitchen's own fourteen. The other twenty-six
        // photographed preview meals belong to the five preview kitchens, which
        // `DatabaseSeeder` keeps out of PHPUnit — `MarketplacePreviewWorldTest`
        // seeds them and pins the forty-meal customer catalogue there.
        ->and($meals)->toHaveCount(14)

        // The control: a draft meal with only a placeholder price, seeded to
        // prove the two exclusions rather than only to be excluded.
        ->and($slugs)->not->toContain('chicken-freekeh-bowl');

    $freekeh = $meals->firstWhere('slug', 'grilled-chicken-freekeh');
    $energy = collect($freekeh['nutrition']['amounts'])->firstWhere('nutrient_id', 'energy');
    $serving = $freekeh['serving'];

    expect($freekeh['price'])->toBe(['amount' => 4200, 'currency' => 'USD'])
        ->and($freekeh['kitchen_name'])->toBe('Verdant Kitchen')
        ->and($freekeh['allergens'])->toBe(['gluten'])
        ->and($freekeh['diet_classifications'])->toBe(['high_protein'])

        // Fourteen days of calendar, derived from the branch's operating week.
        ->and($freekeh['availability'])->toHaveCount(14)
        ->and($freekeh['nutrition']['basis'])->toBe('per_serving')
        ->and($freekeh['nutrition']['source']['kind'])->toBe('synthetic_prototype');

    expect($energy)
        ->toBeArray()
        ->and($energy['nutrient_id'])->toBe('energy')
        ->and($energy['unit'])->toBe('kcal')
        ->and($energy['value'])->toBe(500)
        ->and($energy['kind'])->toBe('planned')
        ->and($energy['tolerance'])->toBeNull();

    expect($serving)
        ->toBeArray()
        ->and($serving['label'])->toBe('1 bowl')
        ->and($serving['quantity'])->toBe(1)
        ->and($serving['unit'])->toBe('portion')
        ->and($serving['grams'])->toBe(340)
        ->and($serving['millilitres'])->toBeNull()
        ->and($serving['household_measure'])->toBeNull();
});

it('prices a listing page in a batch and agrees, meal by meal, with the one-meal read', function (): void {
    DB::flushQueryLog();
    DB::enableQueryLog();

    $listed = collect($this->getJson('/api/v1/marketplace/meals?limit=100')->assertOk()->json('data'));

    $log = collect(DB::getQueryLog())->pluck('query');
    DB::disableQueryLog();

    // The batch reads each list's rows once per channel and round, never once
    // per meal (2026-11-07: twenty meals cost 387 queries, ~1.5 s on dev).
    $priceRowReads = $log->filter(static fn (string $sql): bool => str_contains($sql, 'from "price_list_items"'))->count();
    $tenantSwitches = $log->filter(static fn (string $sql): bool => str_contains($sql, "set_config('app.user_id'"))->count();

    expect($listed->count())->toBeGreaterThan(3)
        ->and($priceRowReads)->toBeLessThan($listed->count())
        ->and($tenantSwitches)->toBeLessThanOrEqual(2 * $listed->count() + 4);

    // The detail read still prices one meal on its own, so it is the oracle
    // the batch must match: price, pack and diet tags, for every meal listed.
    foreach ($listed as $meal) {
        $one = $this->getJson('/api/v1/marketplace/meals/'.$meal['slug'])->assertOk()->json('data');

        expect([$meal['price'], $meal['pack'], $meal['diet_classifications']])
            ->toBe([$one['price'], $one['pack'], $one['diet_classifications']], $meal['slug']);
    }
});

it('reads one meal and localises its name', function (): void {
    $english = $this->getJson('/api/v1/marketplace/meals/mezze-plate')->assertOk();
    $arabic = $this->getJson('/api/v1/marketplace/meals/mezze-plate', ['Accept-Language' => 'ar-AE,ar;q=0.9'])->assertOk();

    expect($english->json('data.name'))->toBe('Mezze plate')
        ->and($arabic->json('data.name'))->toBe('صحن مقبلات')
        ->and($arabic->json('meta.locale'))->toBe('ar')
        ->and($english->json('data.allergens'))->toBe(['sesame']);
});

it('lists published subscription plans from the demonstration kitchen', function (): void {
    $this->getJson('/api/v1/marketplace/meal-plans')
        ->assertOk()
        ->assertJsonPath('meta.has_more', false);

    $slugs = collect($this->getJson('/api/v1/marketplace/meal-plans')->json('data'))->pluck('slug')->all();

    expect($slugs)->toContain('balanced-week')
        ->and($slugs)->not->toContain('balanced-plan');
});

it('names the filters the platform stores nothing for rather than ignoring them', function (): void {
    $this->getJson('/api/v1/marketplace/meals?energy_max=500&cuisines=levantine')
        ->assertOk()
        ->assertJsonPath('meta.unsupported_filters', ['cuisines', 'energy_max']);
});

it('fetches named meals in one request, leaving out an id that is not on sale', function (): void {
    $listed = collect($this->getJson('/api/v1/marketplace/meals?limit=50')->assertOk()->json('data'));
    $wanted = $listed->take(2)->pluck('id');
    $absent = '0198c5f2-7d3a-7b1e-9c4d-2f6a8b0e1c99';

    $ids = collect($this->getJson('/api/v1/marketplace/meals?ids='.$wanted->push($absent)->implode(',').'&limit=3')
        ->assertOk()
        ->json('data'))->pluck('id');

    expect($ids->sort()->values()->all())->toBe($listed->take(2)->pluck('id')->sort()->values()->all());

    $this->getJson('/api/v1/marketplace/meals?ids=mezze-plate')
        ->assertStatus(400)
        ->assertJsonPath('error.details.parameter', 'ids');
});

it('answers 404 for a kitchen the platform has suspended', function (): void {
    Organisation::query()->where('slug', 'verdant-kitchen')->update(['status' => OrganisationStatus::Suspended->value]);

    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertNotFound()
        ->assertJsonPath('error.code', 'resource.not_found');

    // And its meals go with it: a suspended tenant is absent, not greyed out.
    $this->getJson('/api/v1/marketplace/meals')->assertOk()->assertJsonPath('data', []);
});

it('hides a kitchen that has not gone live, and lists it once it has', function (): void {
    $kitchenId = Organisation::query()->where('slug', 'verdant-kitchen')->value('id');
    $settings = KitchenServiceSettings::withoutTenancy()->firstOrCreate(['organisation_id' => $kitchenId]);

    $settings->update(['not_open_yet' => true]);

    // Absent everywhere a customer looks, and a direct link is the not-found path.
    expect(collect($this->getJson('/api/v1/marketplace/kitchens')->assertOk()->json('data'))->pluck('slug')->all())->not->toContain('verdant-kitchen')
        ->and(collect($this->getJson('/api/v1/marketplace/kitchens?query=Verdant')->assertOk()->json('data')))->toBeEmpty();
    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertNotFound()
        ->assertJsonPath('error.code', 'resource.not_found');
    $this->getJson('/api/v1/marketplace/meals')->assertOk()->assertJsonPath('data', []);
    $this->getJson('/api/v1/marketplace/meals/mezze-plate')->assertNotFound();

    // The setup gate opens it.
    $settings->update(['not_open_yet' => false]);

    expect(collect($this->getJson('/api/v1/marketplace/kitchens')->assertOk()->json('data'))->pluck('slug')->all())->toContain('verdant-kitchen');
    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertOk();
    $this->getJson('/api/v1/marketplace/meals/mezze-plate')->assertOk();
});

it('hides a kitchen the platform took off the marketplace, except from a read by its identifier', function (): void {
    $kitchen = Organisation::query()->where('slug', 'verdant-kitchen')->sole();
    $kitchen->forceFill(['marketplace_hidden_at' => now()])->save();

    expect(collect($this->getJson('/api/v1/marketplace/kitchens')->assertOk()->json('data'))->pluck('slug')->all())->not->toContain('verdant-kitchen');
    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertNotFound();
    $this->getJson('/api/v1/marketplace/meals')->assertOk()->assertJsonPath('data', []);
    $this->getJson('/api/v1/marketplace/meals/mezze-plate')->assertNotFound();
    $this->getJson('/api/v1/marketplace/meal-plans')->assertOk()->assertJsonPath('data', []);

    // A business buyer still reads its delivery windows, and a storefront is told.
    $this->getJson('/api/v1/marketplace/kitchens/'.$kitchen->getKey())->assertOk()
        ->assertJsonPath('data.marketplace_hidden', true);

    $kitchen->forceFill(['marketplace_hidden_at' => null])->save();

    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertOk()
        ->assertJsonPath('data.marketplace_hidden', false);
});

it('withdraws a retired meal from the marketplace', function (): void {
    CatalogueItem::withoutTenancy()
        ->where('slug', 'mezze-plate')
        ->update(['status' => CatalogueItemStatus::Retired->value]);

    $this->getJson('/api/v1/marketplace/meals/mezze-plate')->assertNotFound();

    $slugs = collect($this->getJson('/api/v1/marketplace/meals')->assertOk()->json('data'))->pluck('slug')->all();

    expect($slugs)->not->toContain('mezze-plate');
});

/**
 * A test's requests share one router, which caches each route's controller —
 * and with it the projector's kitchen context and meal days. Production builds
 * both per request; flush them so each read here is one too.
 */
$freshControllers = function (): void {
    foreach (Route::getRoutes()->getRoutes() as $route) {
        $route->flushController();
    }
};

/**
 * The freekeh's published fourteen days, read fresh on every call.
 *
 * @return list<array{date: string, available: bool, remaining: int|null, order_cut_off_at: string|null}>
 */
$freekehCalendar = function () use ($freshControllers): array {
    $freshControllers();

    return collect(test()->getJson('/api/v1/marketplace/meals?item_types=meal&limit=50')->assertOk()->json('data'))
        ->firstWhere('slug', 'grilled-chicken-freekeh')['availability'];
};

it('shows a closed day as unavailable, the day placement refuses', function () use ($freekehCalendar): void {
    $kitchenId = (string) Organisation::query()->where('slug', 'verdant-kitchen')->value('id');
    $branchId = (string) OrganisationBranch::withoutTenancy()->where('organisation_id', $kitchenId)->value('id');
    $date = collect($freekehCalendar())->skip(1)->firstWhere('available', true)['date'];

    BranchClosure::withoutTenancy()->create([
        'organisation_id' => $kitchenId,
        'branch_id' => $branchId,
        'closed_from' => $date,
        'closed_to' => $date,
    ]);

    expect(collect($freekehCalendar())->firstWhere('date', $date))->toMatchArray(['available' => false, 'order_cut_off_at' => null]);
});

it('keeps a day available when one branch is closed and another is open', function () use ($freekehCalendar): void {
    $kitchenId = (string) Organisation::query()->where('slug', 'verdant-kitchen')->value('id');
    $branchId = (string) OrganisationBranch::withoutTenancy()->where('organisation_id', $kitchenId)->value('id');
    $date = collect($freekehCalendar())->skip(1)->firstWhere('available', true)['date'];

    $second = OrganisationBranch::withoutTenancy()->create([
        'organisation_id' => $kitchenId,
        'name' => 'Second kitchen',
        'country_code' => 'AE',
        'city' => 'Dubai',
        'timezone' => 'Asia/Dubai',
        'status' => 'active',
        'lock_version' => 0,
    ]);

    foreach (range(1, 7) as $weekday) {
        BranchOpeningHour::withoutTenancy()->create([
            'organisation_id' => $kitchenId,
            'branch_id' => $second->getKey(),
            'weekday' => $weekday,
            'opens_at' => '09:00:00',
            'closes_at' => '21:00:00',
        ]);
    }

    BranchClosure::withoutTenancy()->create([
        'organisation_id' => $kitchenId,
        'branch_id' => $branchId,
        'closed_from' => $date,
        'closed_to' => $date,
    ]);

    expect(collect($freekehCalendar())->firstWhere('date', $date)['available'])->toBeTrue();
});

/**
 * Give the freekeh its own row on a day the kitchen is open, the row placement
 * refuses on, and return that date.
 *
 * @param  array{is_available: bool, remaining_portions: int|null, order_cut_off_at?: string}  $row
 */
$freekehDay = function (array $row, ?string $date = null) use ($freekehCalendar): string {
    $meal = CatalogueItem::withoutTenancy()->where('slug', 'grilled-chicken-freekeh')->firstOrFail();
    $date ??= collect($freekehCalendar())->skip(1)->firstWhere('available', true)['date'];

    CatalogueItemAvailabilityDay::withoutTenancy()->create($row + [
        'organisation_id' => $meal->organisation_id,
        'catalogue_item_id' => $meal->getKey(),
        'date' => $date,
    ]);

    return $date;
};

it('shows a sold-out day as sold out, the day placement refuses', function () use ($freekehCalendar, $freekehDay): void {
    $date = $freekehDay(['is_available' => true, 'remaining_portions' => 0]);

    expect(collect($freekehCalendar())->firstWhere('date', $date))
        ->toMatchArray(['available' => false, 'remaining' => 0, 'order_cut_off_at' => null]);
});

it('shows the meal day off as unavailable while the kitchen is open', function () use ($freekehCalendar, $freekehDay): void {
    $date = $freekehDay(['is_available' => false, 'remaining_portions' => null]);

    expect(collect($freekehCalendar())->firstWhere('date', $date))
        ->toMatchArray(['available' => false, 'remaining' => null]);
});

it('publishes the portions left on a counted day that is still open', function () use ($freekehCalendar, $freekehDay): void {
    $date = $freekehDay(['is_available' => true, 'remaining_portions' => 5]);

    expect(collect($freekehCalendar())->firstWhere('date', $date))
        ->toMatchArray(['available' => true, 'remaining' => 5]);
});

it('reads the per-meal days table once whether the page has one meal or a page of them', function () use ($freshControllers): void {
    $ids = collect($this->getJson('/api/v1/marketplace/meals?limit=50')->assertOk()->json('data'))->pluck('id')->take(20);

    $reads = function (string $ids) use ($freshControllers): int {
        $freshControllers();
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson('/api/v1/marketplace/meals?ids='.$ids)->assertOk();
        DB::disableQueryLog();

        return collect(DB::getQueryLog())->filter(fn (array $query): bool => str_contains($query['query'], 'catalogue_item_availability_days'))->count();
    };

    expect($ids->count())->toBeGreaterThan(1)
        ->and($reads($ids->first()))->toBe(1)
        ->and($reads($ids->implode(',')))->toBe(1);
});

/**
 * Pin the clock at noon on the freekeh's next open day, on its kitchen's wall,
 * and return that day and the wall's timezone: it is now today, with the
 * kitchen's 18:00 cut-off ahead.
 *
 * @return array{0: string, 1: string}
 */
$noonOnAnOpenDay = function () use ($freekehCalendar): array {
    $meal = CatalogueItem::withoutTenancy()->where('slug', 'grilled-chicken-freekeh')->firstOrFail();
    $timezone = (string) OrganisationBranch::withoutTenancy()->where('organisation_id', $meal->organisation_id)
        ->where('status', 'active')->orderBy('created_at')->orderBy('id')->value('timezone');
    $date = collect($freekehCalendar())->skip(1)->firstWhere('available', true)['date'];

    test()->travelTo(CarbonImmutable::parse($date.' 12:00:00', $timezone));

    expect($freekehCalendar()[0])->toMatchArray(['date' => $date, 'available' => true]);

    return [$date, $timezone];
};

it('shows today as unavailable once the meal own cut-off has passed, as placement refuses', function () use ($freekehCalendar, $freekehDay, $noonOnAnOpenDay): void {
    [$today] = $noonOnAnOpenDay();
    $freekehDay(['is_available' => true, 'remaining_portions' => null, 'order_cut_off_at' => '11:59:00'], $today);

    expect($freekehCalendar()[0])->toMatchArray(['date' => $today, 'available' => false, 'order_cut_off_at' => null]);
});

it('keeps today available at the very second of the meal own cut-off, as placement does', function () use ($freekehCalendar, $freekehDay, $noonOnAnOpenDay): void {
    [$today] = $noonOnAnOpenDay();
    $freekehDay(['is_available' => true, 'remaining_portions' => null, 'order_cut_off_at' => '12:00:00'], $today);

    expect($freekehCalendar()[0])->toMatchArray(['date' => $today, 'available' => true]);
});

it('publishes the meal own cut-off when it comes before the kitchen one', function () use ($freekehCalendar, $freekehDay, $noonOnAnOpenDay): void {
    [$today, $timezone] = $noonOnAnOpenDay();
    $freekehDay(['is_available' => true, 'remaining_portions' => null, 'order_cut_off_at' => '15:00:00'], $today);

    $day = $freekehCalendar()[0];

    expect($day['available'])->toBeTrue()
        ->and(CarbonImmutable::parse($day['order_cut_off_at'])->equalTo(CarbonImmutable::parse($today.' 15:00:00', $timezone)))->toBeTrue();
});
