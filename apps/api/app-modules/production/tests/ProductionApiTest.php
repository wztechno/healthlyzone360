<?php

declare(strict_types=1);

use Carbon\CarbonImmutable;
use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Identity\Models\UserProfile;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Inventory\Models\IngredientStockCost;
use Healthy360\Inventory\Models\StockItem;
use Healthy360\Inventory\Services\InventoryService;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\OrganisationBranch;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\Production\Models\ProductionOrder;
use Healthy360\Production\Services\ProductionOrderNumbers;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\Recipes\Models\RecipeVersionLine;
use Healthy360\Recipes\Models\RecipeVersionOutput;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\Tenancy\TenantContext;

/*
|--------------------------------------------------------------------------
| The production endpoints
|--------------------------------------------------------------------------
|
| `ProductionOrderTest` proves the lifecycle. What is proved here is what lives
| on the routes and nowhere else: the permission split, the cost redaction that
| happens **inside** the payload rather than at the door, the cross-organisation
| 404, and the `If-Match` every write insists on.
|
*/

const PRODUCTION_VIEW = 'production.view_organisation';
const PRODUCTION_MANAGE = 'production.manage_organisation';
const PRODUCTION_COSTS = 'production.view_costs_organisation';

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    $this->kg = MeasurementUnit::query()->where('code', 'kg')->sole();
    $this->litre = MeasurementUnit::query()->where('code', 'l')->sole();

    $this->world = function (string $email, array $permissions): object {
        $tenant = PricingWorld::kitchen($email, $permissions);

        $branch = OrganisationBranch::factory()->create([
            'organisation_id' => $tenant->organisation->getKey(),
            'country_code' => $tenant->organisation->country_code,
        ]);

        app(TenantContext::class)->setOrganisation(
            (string) $tenant->user->getKey(),
            (string) $tenant->organisation->getKey(),
        );

        $flour = apiIngredientShelf($this, $tenant, $branch, $this->kg, '100');
        $dressing = apiIngredientShelf($this, $tenant, $branch, $this->litre, '0');

        $recipe = Recipe::factory()->create(['organisation_id' => $tenant->organisation->getKey()]);

        $version = RecipeVersion::factory()->published()->create([
            'recipe_id' => $recipe->getKey(),
            'organisation_id' => $tenant->organisation->getKey(),
            'yield_quantity' => '20',
            'yield_unit_id' => (string) $this->litre->getKey(),
            'yield_piece_count' => 1,
            'waste_coefficient_percent' => '0.00',
        ]);

        RecipeVersionLine::factory()->create([
            'recipe_version_id' => $version->getKey(),
            'organisation_id' => $tenant->organisation->getKey(),
            'line_number' => 1,
            'ingredient_id' => $flour->ingredient_id,
            'quantity' => '5',
            'unit_id' => (string) $this->kg->getKey(),
        ]);

        RecipeVersionOutput::factory()->create([
            'recipe_version_id' => $version->getKey(),
            'organisation_id' => $tenant->organisation->getKey(),
            'ingredient_id' => $dressing->ingredient_id,
            'output_quantity' => '20',
            'unit_id' => (string) $this->litre->getKey(),
            'is_primary' => true,
        ]);

        app(TenantContext::class)->clear();

        return (object) [
            'tenant' => $tenant,
            'branch' => $branch,
            'version' => $version,
            'flour' => $flour,
            'dressing' => $dressing,
            'headers' => PricingWorld::headers($tenant),
        ];
    };
});

afterEach(function (): void {
    app(TenantContext::class)->clear();
});

/** An ingredient, its derived shelf, a typed purchase price and an opening quantity. */
function apiIngredientShelf(object $test, object $tenant, OrganisationBranch $branch, MeasurementUnit $unit, string $onShelf): StockItem
{
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $tenant->organisation->getKey(),
        'default_unit_id' => (string) $unit->getKey(),
        'purchase_price_amount' => '2.000000',
        'purchase_price_currency' => 'USD',
        'purchase_unit_id' => (string) $unit->getKey(),
    ]);

    // The shelf the observer already derived — never a second one, or the
    // explosion picks between them by code.
    $item = StockItem::withoutTenancy()
        ->where('organisation_id', $tenant->organisation->getKey())
        ->where('ingredient_id', $ingredient->getKey())
        ->sole();

    // A moving average as well as a typed price. They answer different questions
    // and a batch needs both: the typed price is what the **estimate** stands on
    // at confirm, and the moving average is what the **actual** valuation reads
    // at completion. A shelf with only the first completes `unvalued`.
    IngredientStockCost::query()->create([
        'organisation_id' => $tenant->organisation->getKey(),
        'ingredient_id' => (string) $ingredient->getKey(),
        'unit_id' => (string) $unit->getKey(),
        'quantity_on_hand' => $onShelf,
        'moving_average_cost_amount' => '2.000000',
        'last_purchase_cost_amount' => '2.000000',
        'currency_code' => 'USD',
    ]);

    if (bccomp($onShelf, '0', 6) > 0) {
        app(InventoryService::class)->recordMovement(
            (string) $tenant->organisation->getKey(),
            (string) $branch->getKey(),
            (string) $item->getKey(),
            'receipt',
            $onShelf,
        );
    }

    return $item;
}

/**
 * A batch taken from draft to completed over the wire; its `production_order`.
 *
 * @param  array<string, mixed>  $report
 * @return array<string, mixed>
 */
function apiFinishedBatch(object $test, object $world, array $report = []): array
{
    // The world's recipe has no shelf life, so a batch with food on a shelf needs a use-by.
    $report = $report === [] ? ['produced_quantity' => 38, 'expiry_date' => CarbonImmutable::now()->addDays(5)->toDateString()] : $report;

    $orderId = $test->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'planned_yield' => 40,
    ], $world->headers)->assertCreated()->json('data.production_order.id');

    $confirmed = $test->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/confirm',
        [],
        $world->headers + ['If-Match' => '"0"'],
    )->assertOk();

    $started = $test->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/start',
        [],
        $world->headers + ['If-Match' => '"'.$confirmed->json('data.production_order.lock_version').'"'],
    )->assertOk();

    return $test->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/complete',
        $report,
        $world->headers + ['If-Match' => '"'.$started->json('data.production_order.lock_version').'"'],
    )->assertOk()->json('data.production_order');
}

it('serves the desk queue to a holder of the view code, with costs when they hold that too', function (): void {
    $world = ($this->world)('desk@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE, PRODUCTION_COSTS]);
    $this->actingAs($world->tenant->user);

    $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'planned_yield' => 40,
    ], $world->headers)->assertCreated();

    $this->getJson('/api/v1/catalogue/production/orders', $world->headers)
        ->assertOk()
        ->assertJsonPath('data.production_orders.0.status', 'draft')
        ->assertJsonPath('data.production_orders.0.batch_factor', '2.000000')
        ->assertJsonPath('meta.costs_visible', true)
        ->assertJsonPath('meta.has_more', false)
        // Present and null: the draft has not been costed yet, which is a
        // different answer from "you may not see this".
        ->assertJsonPath('data.production_orders.0.estimated_cost_amount', null);
});

it('redacts the money inside the payload rather than refusing the whole desk', function (): void {
    // A chef runs the line and does not see what the line cost. A 403 here would
    // blank a screen they are entitled to read every quantity on.
    $world = ($this->world)('chef@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $created = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 2,
    ], $world->headers)->assertCreated();

    $orderId = $created->json('data.production_order.id');

    $response = $this->getJson('/api/v1/catalogue/production/orders/'.$orderId, $world->headers)
        ->assertOk()
        ->assertJsonPath('meta.costs_visible', false)
        ->assertJsonMissingPath('data.production_order.estimated_cost_amount');

    // The plan is served, and served without its money — quantities are not the
    // confidential half.
    expect($response->json('data.plan.ingredients.0.required'))->toBe('10.000000')
        ->and($response->json('data.plan.ingredients.0.estimated_unit_cost_amount'))->toBeNull()
        ->and($response->json('data.plan.estimated_cost_amount'))->toBeNull();
});

it('carries the batch’s core temperatures on its page, newest first, named and labelled', function (): void {
    // Detail only: the desk list stays one query per page, not one per row.
    $world = ($this->world)('probe@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE, 'order.prepare_organisation']);
    UserProfile::factory()->create(['user_id' => $world->tenant->user->getKey(), 'given_name' => 'Sara', 'family_name' => 'Khoury']);
    $this->actingAs($world->tenant->user);

    $orderId = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 1,
    ], $world->headers)->assertCreated()->json('data.production_order.id');

    $this->getJson('/api/v1/catalogue/production/orders/'.$orderId, $world->headers)
        ->assertOk()
        ->assertJsonPath('data.cooking_temperatures', []);

    $headers = $world->headers + ['X-Branch-Id' => (string) $world->branch->getKey()];

    $this->travelTo(CarbonImmutable::now()->subMinutes(5));
    $this->postJson('/api/v1/catalogue/quality-control/cooking-temperatures', [
        'production_order_id' => $orderId,
        'celsius' => 68,
    ], $headers)->assertCreated();
    $this->travelBack();

    $this->postJson('/api/v1/catalogue/quality-control/cooking-temperatures', [
        'production_order_id' => $orderId,
        'celsius' => 76,
        'note' => 'Thickest piece',
    ], $headers)->assertCreated();

    $this->getJson('/api/v1/catalogue/production/orders/'.$orderId, $world->headers)
        ->assertOk()
        ->assertJsonCount(2, 'data.cooking_temperatures')
        ->assertJsonPath('data.cooking_temperatures.0.celsius', '76.0')
        ->assertJsonPath('data.cooking_temperatures.0.note', 'Thickest piece')
        ->assertJsonPath('data.cooking_temperatures.0.recorded_by_name', 'Sara Khoury')
        ->assertJsonPath('data.cooking_temperatures.0.production_order_id', $orderId)
        ->assertJsonPath('data.cooking_temperatures.1.celsius', '68.0');

    $this->getJson('/api/v1/catalogue/production/orders', $world->headers)
        ->assertOk()
        ->assertJsonMissingPath('data.production_orders.0.cooking_temperatures');
});

it('refuses the desk entirely to somebody with neither production code', function (): void {
    $world = ($this->world)('nobody@kitchen.test', ['catalogue.view_organisation']);
    $this->actingAs($world->tenant->user);

    $this->getJson('/api/v1/catalogue/production/orders', $world->headers)
        ->assertStatus(403)
        ->assertJsonPath('error.code', 'authz.permission_denied');
});

it('refuses a write to a holder of the view code alone', function (): void {
    $world = ($this->world)('reader@kitchen.test', [PRODUCTION_VIEW]);
    $this->actingAs($world->tenant->user);

    $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 1,
    ], $world->headers)->assertStatus(403);
});

it('answers another kitchen’s batch with a 404 rather than a 403', function (): void {
    // Telling somebody that a production order exists and is not theirs is
    // itself a disclosure — it confirms a competitor runs batches.
    $mine = ($this->world)('mine@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $theirs = ($this->world)('theirs@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);

    $this->actingAs($theirs->tenant->user);

    $created = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $theirs->branch->getKey(),
        'recipe_version_id' => (string) $theirs->version->getKey(),
        'batch_factor' => 1,
    ], $theirs->headers)->assertCreated();

    $this->actingAs($mine->tenant->user);

    $this->getJson('/api/v1/catalogue/production/orders/'.$created->json('data.production_order.id'), $mine->headers)
        ->assertStatus(404)
        ->assertJsonPath('error.code', 'resource.not_found');
});

it('insists on an If-Match on every batch edge', function (): void {
    $world = ($this->world)('locked@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $created = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 2,
    ], $world->headers)->assertCreated();

    $orderId = $created->json('data.production_order.id');

    // A 428 rather than a 400: the client has to read the resource first, and
    // the status says exactly that.
    $this->postJson('/api/v1/catalogue/production/orders/'.$orderId.'/confirm', [], $world->headers)
        ->assertStatus(428)
        ->assertJsonPath('error.code', 'request.precondition_required');

    // A stale validator loses the race and is told the current version.
    $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/confirm',
        [],
        $world->headers + ['If-Match' => '"99"'],
    )->assertStatus(409)->assertJsonPath('error.code', 'resource.conflict');

    $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/confirm',
        [],
        $world->headers + ['If-Match' => '"0"'],
    )->assertOk()->assertJsonPath('data.production_order.status', 'confirmed');
});

it('walks a batch from draft to completed over the wire', function (): void {
    $world = ($this->world)('walk@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE, PRODUCTION_COSTS]);
    $this->actingAs($world->tenant->user);

    $orderId = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'planned_yield' => 40,
    ], $world->headers)->assertCreated()->json('data.production_order.id');

    $confirmed = $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/confirm',
        [],
        $world->headers + ['If-Match' => '"0"'],
    )->assertOk();

    expect($confirmed->json('data.production_order.reference'))->toStartWith('PB-')
        ->and($confirmed->json('data.lines.0.reserved_quantity'))->toBe('10.0000')
        // Ten kilos of flour at the typed two dollars.
        ->and($confirmed->json('data.production_order.estimated_cost_amount'))->toBe('20.000000');

    $started = $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/start',
        [],
        $world->headers + ['If-Match' => '"'.$confirmed->json('data.production_order.lock_version').'"'],
    )->assertOk();

    // Relative to today: a fixed date would start failing the day it passed,
    // because a use-by before the production date is now refused.
    $expiry = CarbonImmutable::now()->addDays(25);

    $completed = $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/complete',
        ['produced_quantity' => 38, 'rejected_quantity' => 1, 'expiry_date' => $expiry->toDateString()],
        $world->headers + ['If-Match' => '"'.$started->json('data.production_order.lock_version').'"'],
    )->assertOk();

    expect($completed->json('data.production_order.status'))->toBe('completed')
        // 38 made, one rejected, 37 on the shelf. The usable figure is computed
        // so a client never has to know which of the two is the shelf number.
        ->and($completed->json('data.production_order.usable_yield_quantity'))->toBe('37.0000')
        ->and($completed->json('data.production_order.yield_variance_quantity'))->toBe('-2.0000')
        ->and($completed->json('data.production_order.actual_cost_status'))->toBe('complete')
        ->and($completed->json('data.production_order.expiry_date'))->toBe($expiry->toDateString());

    // The label's facts. The branch is on UTC, so its day is the server's.
    $lot = $completed->json('data.production_order.lot_number');

    expect($lot)->toStartWith(CarbonImmutable::now()->format('ymd'))
        ->and(ProductionOrderNumbers::lookupKey($lot))->toBe($lot)
        ->and($completed->json('data.production_order.barcode'))
        ->toBe('(11)'.CarbonImmutable::now()->format('ymd').'(17)'.$expiry->format('ymd').'(10)'.$lot)
        ->and($completed->json('data.production_order.branch_name'))->toBe($world->branch->name)
        ->and($completed->json('data.production_order.production_item_name_ar'))
        ->toBe(Ingredient::withoutTenancy()->whereKey($world->dressing->ingredient_id)->value('name_ar'))
        // The world's recipe has no shelf life, which is why the date above was
        // the cook's to type.
        ->and($completed->json('data.production_order.recipe_shelf_life_days'))->toBeNull();

    // The lot is given at start and kept; with no use-by yet there is no
    // barcode, because the label carries one.
    expect($started->json('data.production_order.lot_number'))->toBe($lot)
        ->and($started->json('data.production_order.barcode'))->toBeNull();
});

it('finds a finished batch by its scanned label, its typed lot or its work-order reference', function (): void {
    $world = ($this->world)('scan@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $batch = apiFinishedBatch($this, $world);
    $lot = (string) $batch['lot_number'];

    foreach ([
        // What a keyboard-wedge scanner types: the symbology prefix, no brackets.
        ']C1'.str_replace(['(', ')'], '', (string) $batch['barcode']),
        // The line printed under the bars.
        (string) $batch['barcode'],
        // The lot as a person reads it off the label.
        substr($lot, 0, 6).'-'.substr($lot, 6, 3).'-'.substr($lot, 9),
        strtolower((string) $batch['reference']),
    ] as $code) {
        // Found although it is completed: a scan skips the open-state default,
        // because a label only exists on a batch that finished.
        $this->getJson('/api/v1/catalogue/production/orders?code='.rawurlencode($code), $world->headers)
            ->assertOk()
            ->assertJsonCount(1, 'data.production_orders')
            ->assertJsonPath('data.production_orders.0.id', $batch['id']);
    }
});

it('answers a code that names no batch here with an empty list, not an error', function (): void {
    $mine = ($this->world)('here@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $theirs = ($this->world)('there@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);

    $this->actingAs($theirs->tenant->user);
    $theirBatch = apiFinishedBatch($this, $theirs);

    $this->actingAs($mine->tenant->user);

    // A batch of my own, so an empty answer is the filter and not an empty
    // table. A draft, because a finished one today would mint the same first
    // lot of the day as theirs — lots are per organisation.
    $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $mine->branch->getKey(),
        'recipe_version_id' => (string) $mine->version->getKey(),
        'planned_yield' => 40,
    ], $mine->headers)->assertCreated();

    foreach (['a smudged label', '2609250074', (string) $theirBatch['lot_number']] as $code) {
        $this->getJson('/api/v1/catalogue/production/orders?code='.rawurlencode($code), $mine->headers)
            ->assertOk()
            ->assertJsonCount(0, 'data.production_orders');
    }
});

it('refuses a hand-typed use-by date on a recipe that sets its own', function (): void {
    $world = ($this->world)('shelf@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    Recipe::withoutTenancy()->whereKey($world->version->recipe_id)->update(['shelf_life_days' => 5]);

    $orderId = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'planned_yield' => 40,
    ], $world->headers)->assertCreated()->json('data.production_order.id');

    // Carried on the draft already, so the completion form can show the date it
    // is about to compute.
    $this->getJson('/api/v1/catalogue/production/orders/'.$orderId, $world->headers)
        ->assertOk()
        ->assertJsonPath('data.production_order.recipe_shelf_life_days', 5);

    $confirmed = $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/confirm',
        [],
        $world->headers + ['If-Match' => '"0"'],
    )->assertOk();

    $started = $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/start',
        [],
        $world->headers + ['If-Match' => '"'.$confirmed->json('data.production_order.lock_version').'"'],
    )->assertOk();

    $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/complete',
        ['produced_quantity' => 38, 'expiry_date' => CarbonImmutable::now()->addDays(3)->toDateString()],
        $world->headers + ['If-Match' => '"'.$started->json('data.production_order.lock_version').'"'],
    )
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed')
        ->assertJsonPath('error.details.parameter', 'expiry_date');
});

it('serves the batch technical sheet off the confirm-time snapshot', function (): void {
    $world = ($this->world)('sheet@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE, PRODUCTION_COSTS]);
    $this->actingAs($world->tenant->user);

    $orderId = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'planned_yield' => 40,
    ], $world->headers)->assertCreated()->json('data.production_order.id');

    // A draft has no snapshot yet, and says so with empty lines rather than a
    // 404: the batch exists, and saying so is more useful than pretending it
    // does not.
    $this->getJson('/api/v1/catalogue/production/orders/'.$orderId.'/technical-sheet', $world->headers)
        ->assertOk()
        ->assertJsonPath('data.technical_sheet.lines', [])
        ->assertJsonPath('data.technical_sheet.yield.planned_quantity', '40.0000');

    $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/confirm',
        [],
        $world->headers + ['If-Match' => '"0"'],
    )->assertOk();

    $this->getJson('/api/v1/catalogue/production/orders/'.$orderId.'/technical-sheet', $world->headers)
        ->assertOk()
        ->assertJsonPath('data.technical_sheet.lines.0.required_quantity', '10.0000')
        ->assertJsonPath('data.technical_sheet.lines.0.cost_source', 'fallback')
        ->assertJsonPath('data.technical_sheet.basis.recipe_version_id', (string) $world->version->getKey())
        ->assertJsonPath('meta.costs_visible', true);
});

it('replays a confirm delivered twice under one idempotency key', function (): void {
    $world = ($this->world)('replay@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $orderId = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 1,
    ], $world->headers)->assertCreated()->json('data.production_order.id');

    $headers = $world->headers + ['If-Match' => '"0"', 'Idempotency-Key' => 'confirm-once'];

    $first = $this->postJson('/api/v1/catalogue/production/orders/'.$orderId.'/confirm', [], $headers)->assertOk();

    // The second delivery replays the first envelope rather than running the
    // command again — and without the key it would have been a `409` on the now
    // stale `If-Match`, which is a *different* guard catching a *different*
    // failure.
    $second = $this->postJson('/api/v1/catalogue/production/orders/'.$orderId.'/confirm', [], $headers)->assertOk();

    expect($second->json('data.production_order.reference'))
        ->toBe($first->json('data.production_order.reference'))
        ->and($second->headers->get('Idempotency-Replayed'))->toBe('true');
});

it('names abandon when a cancellation is asked for on a batch that took stock', function (): void {
    $world = ($this->world)('stop@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $orderId = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 1,
    ], $world->headers)->assertCreated()->json('data.production_order.id');

    $confirmed = $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/confirm',
        [],
        $world->headers + ['If-Match' => '"0"'],
    )->assertOk();

    $started = $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/start',
        [],
        $world->headers + ['If-Match' => '"'.$confirmed->json('data.production_order.lock_version').'"'],
    )->assertOk();

    // Something has moved: one kilo of flour is gone, recorded against this
    // batch.
    app(TenantContext::class)->setOrganisation(
        (string) $world->tenant->user->getKey(),
        (string) $world->tenant->organisation->getKey(),
    );

    app(InventoryService::class)->recordMovement(
        (string) $world->tenant->organisation->getKey(),
        (string) $world->branch->getKey(),
        (string) $world->flour->getKey(),
        'consume',
        '-1',
        ProductionOrder::MOVEMENT_REFERENCE,
        $orderId,
    );

    app(TenantContext::class)->clear();

    $this->postJson(
        '/api/v1/catalogue/production/orders/'.$orderId.'/cancel',
        [],
        $world->headers + ['If-Match' => '"'.$started->json('data.production_order.lock_version').'"'],
    )
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'production.consumption_recorded')
        ->assertJsonPath('error.details.use_instead', 'abandon');
});

/*
|--------------------------------------------------------------------------
| The planned day, and a day's batches in one call
|--------------------------------------------------------------------------
*/

/** How many batches the world's organisation has, whatever their state. */
function apiBatchCount(object $world): int
{
    return ProductionOrder::withoutTenancy()
        ->where('organisation_id', $world->tenant->organisation->getKey())
        ->count();
}

it('keeps the day a batch is planned for, and leaves the production date alone', function (): void {
    $world = ($this->world)('planned@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $day = CarbonImmutable::now()->addDays(3)->toDateString();

    $orderId = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 1,
        'planned_for' => $day,
    ], $world->headers)
        ->assertCreated()
        ->assertJsonPath('data.production_order.planned_for', $day)
        ->assertJsonPath('data.production_order.production_date', null)
        ->json('data.production_order.id');

    $this->getJson('/api/v1/catalogue/production/orders/'.$orderId, $world->headers)
        ->assertOk()
        ->assertJsonPath('data.production_order.planned_for', $day);

    // No day is a batch nobody planned for one, not a batch planned for today.
    $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 1,
    ], $world->headers)->assertCreated()->assertJsonPath('data.production_order.planned_for', null);

    $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'batch_factor' => 1,
        'planned_for' => CarbonImmutable::now()->subDays(10)->toDateString(),
    ], $world->headers)->assertStatus(422);
});

it('refuses a batch at another kitchen’s branch', function (): void {
    $mine = ($this->world)('mine-branch@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $theirs = ($this->world)('theirs-branch@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);

    $this->actingAs($mine->tenant->user);

    $response = $this->postJson('/api/v1/catalogue/production/orders', [
        'branch_id' => (string) $theirs->branch->getKey(),
        'recipe_version_id' => (string) $mine->version->getKey(),
        'batch_factor' => 1,
    ], $mine->headers)->assertStatus(422);

    expect(array_keys($response->json('error.details.fields')))->toContain('branch_id')
        ->and(apiBatchCount($mine))->toBe(0);
});

it('opens a day’s batches as drafts in one call, in the order they were sent', function (): void {
    $world = ($this->world)('day@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $day = CarbonImmutable::now()->addDay()->toDateString();

    $this->postJson('/api/v1/catalogue/production/orders/bulk', [
        'branch_id' => (string) $world->branch->getKey(),
        'planned_for' => $day,
        'items' => [
            ['recipe_version_id' => (string) $world->version->getKey(), 'planned_yield' => 40],
            ['recipe_version_id' => (string) $world->version->getKey(), 'batch_factor' => 3],
        ],
    ], $world->headers)
        ->assertCreated()
        ->assertJsonPath('meta.count', 2)
        ->assertJsonPath('data.production_orders.0.status', 'draft')
        ->assertJsonPath('data.production_orders.0.batch_factor', '2.000000')
        ->assertJsonPath('data.production_orders.0.planned_for', $day)
        ->assertJsonPath('data.production_orders.1.batch_factor', '3.000000')
        ->assertJsonPath('data.production_orders.1.planned_for', $day)
        // A draft is not a work order yet, and it has claimed nothing.
        ->assertJsonPath('data.production_orders.1.reference', null);

    expect(apiBatchCount($world))->toBe(2);

    $this->getJson('/api/v1/catalogue/production/orders', $world->headers)
        ->assertOk()
        ->assertJsonCount(2, 'data.production_orders');
});

it('names the row that says nothing about how much to make', function (): void {
    $world = ($this->world)('row@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $response = $this->postJson('/api/v1/catalogue/production/orders/bulk', [
        'branch_id' => (string) $world->branch->getKey(),
        'items' => [
            ['recipe_version_id' => (string) $world->version->getKey(), 'batch_factor' => 1],
            ['recipe_version_id' => (string) $world->version->getKey()],
        ],
    ], $world->headers)
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');

    expect(array_keys($response->json('error.details.fields')))->toBe(['items.1.planned_yield'])
        ->and(apiBatchCount($world))->toBe(0);
});

it('creates nothing when one row cannot be made', function (): void {
    // All or none: four of five batches arriving is the outcome this exists to prevent.
    $world = ($this->world)('rollback@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $theirs = ($this->world)('rollback-theirs@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);

    // A second version of the same recipe that says nothing about what it makes.
    $silent = RecipeVersion::factory()->create([
        'recipe_id' => $world->version->recipe_id,
        'organisation_id' => $world->tenant->organisation->getKey(),
        'version_number' => 2,
    ]);

    $this->actingAs($world->tenant->user);

    foreach ([(string) $silent->getKey(), (string) $theirs->version->getKey()] as $unusable) {
        $response = $this->postJson('/api/v1/catalogue/production/orders/bulk', [
            'branch_id' => (string) $world->branch->getKey(),
            'items' => [
                ['recipe_version_id' => (string) $world->version->getKey(), 'batch_factor' => 1],
                ['recipe_version_id' => (string) $world->version->getKey(), 'batch_factor' => 2],
                ['recipe_version_id' => $unusable, 'batch_factor' => 1],
            ],
        ], $world->headers)->assertStatus(422);

        expect(array_keys($response->json('error.details.fields')))->toBe(['items.2.recipe_version_id'])
            ->and(apiBatchCount($world))->toBe(0);
    }
});

it('refuses a day plan at another kitchen’s branch, and one from somebody who only reads the desk', function (): void {
    $mine = ($this->world)('bulk-mine@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $theirs = ($this->world)('bulk-theirs@kitchen.test', [PRODUCTION_VIEW]);

    $items = [['recipe_version_id' => (string) $mine->version->getKey(), 'batch_factor' => 1]];

    $this->actingAs($mine->tenant->user);

    $response = $this->postJson('/api/v1/catalogue/production/orders/bulk', [
        'branch_id' => (string) $theirs->branch->getKey(),
        'items' => $items,
    ], $mine->headers)->assertStatus(422);

    expect(array_keys($response->json('error.details.fields')))->toBe(['branch_id'])
        ->and(apiBatchCount($mine))->toBe(0);

    $this->actingAs($theirs->tenant->user);

    $this->postJson('/api/v1/catalogue/production/orders/bulk', [
        'branch_id' => (string) $theirs->branch->getKey(),
        'items' => [['recipe_version_id' => (string) $theirs->version->getKey(), 'batch_factor' => 1]],
    ], $theirs->headers)->assertStatus(403);
});

it('opens the day once when the same request is delivered twice', function (): void {
    $world = ($this->world)('twice@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $body = [
        'branch_id' => (string) $world->branch->getKey(),
        'items' => [
            ['recipe_version_id' => (string) $world->version->getKey(), 'batch_factor' => 1],
            ['recipe_version_id' => (string) $world->version->getKey(), 'batch_factor' => 2],
        ],
    ];
    $headers = $world->headers + ['Idempotency-Key' => 'day-plan-once'];

    $first = $this->postJson('/api/v1/catalogue/production/orders/bulk', $body, $headers)->assertCreated();
    $second = $this->postJson('/api/v1/catalogue/production/orders/bulk', $body, $headers)->assertCreated();

    expect($second->json('data.production_orders.0.id'))->toBe($first->json('data.production_orders.0.id'))
        ->and(apiBatchCount($world))->toBe(2);
});

/*
|--------------------------------------------------------------------------
| What the planned batches need
|--------------------------------------------------------------------------
*/

/** A draft batch of the world's recipe; its id. The recipe takes 5 kg of flour to make 20 l. */
function apiPlannedBatch(object $test, object $world, int $yield, ?string $day): string
{
    return (string) $test->postJson('/api/v1/catalogue/production/orders', array_filter([
        'branch_id' => (string) $world->branch->getKey(),
        'recipe_version_id' => (string) $world->version->getKey(),
        'planned_yield' => $yield,
        'planned_for' => $day,
    ], static fn (mixed $value): bool => $value !== null), $world->headers)
        ->assertCreated()
        ->json('data.production_order.id');
}

function apiRequirementsUrl(object $world, string $from, string $to): string
{
    return '/api/v1/catalogue/production/requirements?'.http_build_query([
        'from' => $from,
        'to' => $to,
        'branch_id' => (string) $world->branch->getKey(),
    ]);
}

it('adds up what the batches planned for the window need, and no other batch', function (): void {
    $world = ($this->world)('needs@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $today = CarbonImmutable::now();
    $tomorrow = $today->addDay()->toDateString();

    apiPlannedBatch($this, $world, 40, $tomorrow);
    apiPlannedBatch($this, $world, 20, $tomorrow);
    // Outside the window, and with no day at all: neither is in it.
    apiPlannedBatch($this, $world, 400, $today->addDays(10)->toDateString());
    apiPlannedBatch($this, $world, 400, null);

    $this->getJson(apiRequirementsUrl($world, $today->toDateString(), $today->addDays(2)->toDateString()), $world->headers)
        ->assertOk()
        ->assertJsonPath('meta.batch_count', 2)
        ->assertJsonCount(1, 'data.requirements')
        ->assertJsonPath('data.requirements.0.stock_item_id', (string) $world->flour->getKey())
        // 10 kg for the 40 l batch and 5 kg for the 20 l one.
        ->assertJsonPath('data.requirements.0.required', '15.000000')
        ->assertJsonPath('data.requirements.0.on_hand', '100.0000')
        ->assertJsonPath('data.requirements.0.short', '0.0000')
        ->assertJsonPath('data.not_computable.days', 0);
});

it('says how short the shelf is for the window’s batches', function (): void {
    $world = ($this->world)('short@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $day = CarbonImmutable::now()->addDay()->toDateString();

    // 500 l is 25 batches: 125 kg of flour against a shelf of 100.
    apiPlannedBatch($this, $world, 500, $day);

    $this->getJson(apiRequirementsUrl($world, $day, $day), $world->headers)
        ->assertOk()
        ->assertJsonPath('data.requirements.0.required', '125.000000')
        ->assertJsonPath('data.requirements.0.available', '100.0000')
        ->assertJsonPath('data.requirements.0.short', '25.0000')
        ->assertJsonPath('data.requirements.0.suggested_buy', '25.0000');
});

it('does not measure a confirmed batch against its own claim, and does against another’s', function (): void {
    $world = ($this->world)('claim@kitchen.test', [PRODUCTION_VIEW, PRODUCTION_MANAGE]);
    $this->actingAs($world->tenant->user);

    $day = CarbonImmutable::now()->addDay()->toDateString();

    $inWindow = apiPlannedBatch($this, $world, 40, $day);
    $elsewhere = apiPlannedBatch($this, $world, 80, null);

    foreach ([$inWindow, $elsewhere] as $orderId) {
        $this->postJson('/api/v1/catalogue/production/orders/'.$orderId.'/confirm', [], $world->headers + ['If-Match' => '"0"'])
            ->assertOk();
    }

    $this->getJson(apiRequirementsUrl($world, $day, $day), $world->headers)
        ->assertOk()
        ->assertJsonPath('meta.batch_count', 1)
        ->assertJsonPath('data.requirements.0.required', '10.000000')
        // The undated batch's 20 kg is somebody else's; this batch's own 10 kg is not.
        ->assertJsonPath('data.requirements.0.reserved', '20.0000')
        ->assertJsonPath('data.requirements.0.available', '80.0000')
        ->assertJsonPath('data.requirements.0.short', '0.0000');
});

it('answers an empty window with no rows, and refuses a long one, a foreign branch and a stranger', function (): void {
    $world = ($this->world)('bounds@kitchen.test', [PRODUCTION_VIEW]);
    $other = ($this->world)('bounds-other@kitchen.test', [PRODUCTION_VIEW]);
    $this->actingAs($world->tenant->user);

    $today = CarbonImmutable::now();

    $this->getJson(apiRequirementsUrl($world, $today->toDateString(), $today->toDateString()), $world->headers)
        ->assertOk()
        ->assertJsonPath('meta.batch_count', 0)
        ->assertJsonCount(0, 'data.requirements');

    $long = $this->getJson(apiRequirementsUrl($world, $today->toDateString(), $today->addDays(31)->toDateString()), $world->headers)
        ->assertStatus(422);
    expect(array_keys($long->json('error.details.fields')))->toBe(['to']);

    $foreign = $this->getJson(apiRequirementsUrl($other, $today->toDateString(), $today->toDateString()), $world->headers)
        ->assertStatus(422);
    expect(array_keys($foreign->json('error.details.fields')))->toBe(['branch_id']);

    $stranger = ($this->world)('bounds-none@kitchen.test', []);
    $this->actingAs($stranger->tenant->user);

    $this->getJson(apiRequirementsUrl($stranger, $today->toDateString(), $today->toDateString()), $stranger->headers)
        ->assertForbidden();
});
