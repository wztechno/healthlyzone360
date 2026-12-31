<?php

declare(strict_types=1);

use App\Models\User;
use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\AccessControl\Models\MembershipRole;
use Healthy360\AccessControl\Models\Permission;
use Healthy360\AccessControl\Models\Role;
use Healthy360\AccessControl\Models\RolePermission;
use Healthy360\Audit\Models\AuditLog;
use Healthy360\Cart\Services\CartService;
use Healthy360\Cart\Tests\Fixtures\CheckoutWorld;
use Healthy360\Delivery\Models\DeliveryJob;
use Healthy360\Identity\Models\ContactPoint;
use Healthy360\Orders\Enums\OrderStatus;
use Healthy360\Orders\Models\Order;
use Healthy360\Orders\Models\OrderPaymentReceipt;
use Healthy360\Orders\Services\OrderPlacementService;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\OrganisationMembership;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;

/*
|--------------------------------------------------------------------------
| The two lists over one table, and why their rows differ
|--------------------------------------------------------------------------
|
| `/delivery/jobs` is the dispatcher's board — every driver's runs, every state,
| which is why it carries `driver_user_id`. `/driver/jobs` is one courier's own
| sheet, narrowed by ownership, which is why it does not: the field would say the
| same thing on every row.
|
| The driver's row got wide in C3 and this is the file that says how wide. Until
| then it served four identifiers and two status strings, which was honest while
| nothing created delivery jobs and no driver client existed to read them; a
| courier holding `{id, order_id, status}` cannot deliver anything. The
| assertions below are about the *snapshot* — the fields come off `orders` as it
| stood at placement, never off the customer's address book, because a customer
| editing their address at eight o'clock has not changed where tonight's food is
| going.
|
*/

beforeEach(function (): void {
    $this->seed([
        ReferenceDataSeeder::class,
        OrganisationTypeSeeder::class,
        AccessControlSeeder::class,
    ]);
    $this->world = CheckoutWorld::build('delivery-jobs@kitchen.test');
    $this->actingAs($this->world->tenant->user);
    $this->headers = PricingWorld::headers($this->world->tenant);
});

/**
 * @param  array<string, mixed>  $attributes
 */
function smokeJob(object $test, Order $order, array $attributes = []): DeliveryJob
{
    return DeliveryJob::withoutTenancy()->create([
        'organisation_id' => $test->world->organisation->getKey(),
        'order_id' => $order->getKey(),
        'branch_id' => $test->world->branch->getKey(),
        'status' => 'pending',
        'tracking_status' => 'awaiting_assignment',
        'lock_version' => 0,
        ...$attributes,
    ]);
}

it('lists delivery jobs for the kitchen', function (): void {
    $cart = app(CartService::class)->getOrCreate($this->world->customer->account, $this->world->channel);
    app(CartService::class)->addItem($cart, (string) $this->world->meal->getKey());
    $order = app(OrderPlacementService::class)->place($cart->refresh(), $this->world->customer->address)->order;

    smokeJob($this, $order);

    $this->getJson('/api/v1/delivery/jobs', $this->headers)->assertOk()
        ->assertJsonCount(1, 'data.delivery_jobs');
});

it('gives a driver the order number, the moment and the whole address snapshot', function (): void {
    $phone = ContactPoint::factory()->phone()
        ->forCustomerAccount((string) $this->world->customer->account->getKey())
        ->create(['is_primary' => true]);

    $order = Order::factory()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
        'order_number' => 'ORD-DRIVER-01',
        'delivery_line_one' => 'Rue Gouraud 12',
        'delivery_building' => 'Beit Aoun',
        'delivery_floor' => '4',
        'delivery_apartment' => '2',
        'delivery_directions' => 'Ring the bell twice',
        'delivery_area_name_en' => 'Achrafieh',
        'delivery_area_name_ar' => 'الأشرفية',
        'delivery_window_code' => 'evening',
        'requested_delivery_date' => '2026-05-10',
        'delivery_contact_point_id' => $phone->getKey(),
    ]);

    smokeJob($this, $order, [
        'driver_user_id' => $this->world->tenant->user->getKey(),
        'status' => 'assigned',
        'assigned_at' => now(),
    ]);

    $row = $this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()->json('data.jobs.0');

    expect($row['order_number'])->toBe('ORD-DRIVER-01')
        ->and($row['assigned_at'])->toBeString()
        // The half of the snapshot a courier navigates by: the street gets them
        // to the building, and these get them to the door.
        ->and($row['delivery'])->toBe([
            'line_one' => 'Rue Gouraud 12',
            'building' => 'Beit Aoun',
            'floor' => '4',
            'apartment' => '2',
            'directions' => 'Ring the bell twice',
            'area_name_en' => 'Achrafieh',
            'area_name_ar' => 'الأشرفية',
            'window_code' => 'evening',
            'requested_date' => '2026-05-10',
            // Who to ask for at the door.
            'customer_name' => $this->world->customer->account->display_name,
            // The number the *order* was given, resolved from the contact point
            // the snapshot names.
            'phone' => $phone->value_normalised,
        ])
        // Still absent, and still on purpose: it would be the caller's own id on
        // every row, and the dispatch board is where whose job it is matters.
        ->and($row)->not->toHaveKey('driver_user_id');
});

it('falls back to the customer\'s own phone when the order named no contact', function (): void {
    // Every order placed before the snapshot was widened is this row, and so is
    // every desk order and any address that never carried a contact point. A
    // driver who cannot find the door still needs somebody to ring — the same
    // number the order desk shows, in its ordering, live rows only.
    $accountId = (string) $this->world->customer->account->getKey();

    // Oldest would win a tie, so a retired oldest row proves it is skipped.
    ContactPoint::factory()->phone()->forCustomerAccount($accountId)
        ->create(['created_at' => now()->subDays(2), 'retired_at' => now()]);
    $live = ContactPoint::factory()->phone()->forCustomerAccount($accountId)
        ->create(['created_at' => now()->subDay()]);

    $order = Order::factory()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
        'delivery_contact_point_id' => null,
    ]);

    smokeJob($this, $order, ['driver_user_id' => $this->world->tenant->user->getKey()]);

    $row = $this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()->json('data.jobs.0');

    expect($row['delivery']['phone'])->toBe($live->value_normalised)
        ->and($row['delivery']['customer_name'])->toBe($this->world->customer->account->display_name)
        // An unassigned run has no moment, and the field says so rather than
        // being absent.
        ->and($row['assigned_at'])->toBeNull();
});

it('passes over an order contact that is retired or not a phone', function (string $kind): void {
    // The desk retires a number when it is corrected, and an address could name
    // an email. Either way the driver gets the live phone, not a dead one.
    $accountId = (string) $this->world->customer->account->getKey();

    $named = $kind === 'retired'
        ? ContactPoint::factory()->phone()->forCustomerAccount($accountId)->create(['retired_at' => now()])
        : ContactPoint::factory()->forCustomerAccount($accountId)->create();
    $live = ContactPoint::factory()->phone()->forCustomerAccount($accountId)->create(['is_primary' => true]);

    $order = Order::factory()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $accountId,
        'sales_channel_id' => $this->world->channel->getKey(),
        'delivery_contact_point_id' => $named->getKey(),
    ]);

    smokeJob($this, $order, ['driver_user_id' => $this->world->tenant->user->getKey()]);

    $row = $this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()->json('data.jobs.0');

    expect($row['delivery']['phone'])->toBe($live->value_normalised);
})->with(['retired', 'email']);

it('keeps finished runs off the driver\'s sheet', function (): void {
    // A driver's list is what is left to do. The dispatch board is where a
    // completed run stays visible.
    $order = Order::factory()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
    ]);

    smokeJob($this, $order, [
        'driver_user_id' => $this->world->tenant->user->getKey(),
        'status' => 'delivered',
        'tracking_status' => 'delivered',
        'delivered_at' => now(),
    ]);

    $this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()->assertJsonCount(0, 'data.jobs');
});

it('offers the unassigned pending runs as available, and nothing else', function (): void {
    $order = fn (bool $ready = true): Order => Order::factory()->confirmed()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
        'ready_at' => $ready ? now() : null,
    ]);

    $open = smokeJob($this, $order());
    // Accepted but not cooked yet — a scheduled order days ahead (HA-28). Not offered.
    smokeJob($this, $order(ready: false));
    // Somebody already has this one, and this one is over.
    smokeJob($this, $order(), ['driver_user_id' => $this->world->tenant->user->getKey(), 'status' => 'assigned']);
    smokeJob($this, $order(), ['status' => 'cancelled']);

    $response = $this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk();

    expect(array_column($response->json('data.available'), 'id'))->toBe([(string) $open->getKey()])
        ->and($response->json('data.jobs'))->toHaveCount(1);
});

it('lets one driver claim an open run, and tells the second one it is gone', function (): void {
    $order = Order::factory()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
    ]);
    $job = smokeJob($this, $order);

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/claim", [], $this->headers)
        ->assertOk()
        ->assertJsonPath('data.job.status', 'assigned');

    $job->refresh();

    expect($job->driver_user_id)->toBe((string) $this->world->tenant->user->getKey())
        ->and($job->assigned_at)->not->toBeNull()
        ->and(AuditLog::query()->where('action', 'delivery.job_claimed')->count())->toBe(1);

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/claim", [], $this->headers)
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'resource.conflict');

    $this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()
        ->assertJsonCount(0, 'data.available')
        ->assertJsonCount(1, 'data.jobs');
});

/**
 * A colleague at this kitchen holding the named codes, bound to its branch when asked.
 *
 * @param  list<string>  $permissions
 */
function smokeColleague(object $test, array $permissions, bool $branchBound = false): User
{
    $user = User::factory()->create();
    $organisationId = $test->world->organisation->getKey();
    $role = Role::factory()->create(['organisation_id' => $organisationId]);

    foreach ($permissions as $code) {
        RolePermission::factory()->create([
            'organisation_id' => $organisationId,
            'role_id' => $role->getKey(),
            'permission_id' => Permission::query()->where('code', $code)->sole()->getKey(),
        ]);
    }

    MembershipRole::factory()->create([
        'organisation_id' => $organisationId,
        'membership_id' => OrganisationMembership::factory()->create([
            'organisation_id' => $organisationId,
            'user_id' => $user->getKey(),
            'branch_id' => $branchBound ? $test->world->branch->getKey() : null,
        ])->getKey(),
        'role_id' => $role->getKey(),
    ]);

    return $user;
}

function smokeReadyOrder(object $test): Order
{
    return Order::factory()->confirmed()->create([
        'organisation_id' => $test->world->organisation->getKey(),
        'customer_account_id' => $test->world->customer->account->getKey(),
        'sales_channel_id' => $test->world->channel->getKey(),
        'ready_at' => now(),
    ]);
}

it('shows a colleague without the code their own runs, never the pool, and refuses a claim', function (): void {
    $open = smokeJob($this, smokeReadyOrder($this));
    $chef = smokeColleague($this, ['recipe.view_organisation']);
    $mine = smokeJob($this, smokeReadyOrder($this), ['driver_user_id' => $chef->getKey(), 'status' => 'assigned']);

    $this->actingAs($chef);

    $response = $this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()
        ->assertJsonPath('data.available', []);
    expect(array_column($response->json('data.jobs'), 'id'))->toBe([(string) $mine->getKey()]);

    $this->postJson("/api/v1/driver/jobs/{$open->getKey()}/claim", [], $this->headers)->assertForbidden();
    expect($open->refresh()->driver_user_id)->toBeNull();

    // Handed a run by the desk, they finish it like anybody else.
    $this->postJson("/api/v1/driver/jobs/{$mine->getKey()}/pick-up", [], $this->headers)->assertOk();
});

it('lets a driver bound to one branch see the pool and take from it', function (): void {
    $open = smokeJob($this, smokeReadyOrder($this));
    $this->actingAs(smokeColleague($this, ['delivery.take_unassigned_organisation'], branchBound: true));

    // With no branch header: the membership's own branch is what resolves it.
    $headers = ['X-Organisation-Id' => (string) $this->world->organisation->getKey()];

    $this->getJson('/api/v1/driver/jobs', $headers)->assertOk()->assertJsonCount(1, 'data.available');
    $this->postJson("/api/v1/driver/jobs/{$open->getKey()}/claim", [], $headers)->assertOk();
});

it('counts the caller\'s live runs, and says nothing else about them', function (): void {
    $chef = smokeColleague($this, []);
    $job = smokeJob($this, smokeReadyOrder($this), ['driver_user_id' => $chef->getKey(), 'status' => 'assigned']);
    smokeJob($this, smokeReadyOrder($this), ['driver_user_id' => $chef->getKey(), 'status' => 'delivered']);
    // Another driver's, and nobody's.
    smokeJob($this, smokeReadyOrder($this), ['driver_user_id' => $this->world->tenant->user->getKey(), 'status' => 'assigned']);
    smokeJob($this, smokeReadyOrder($this));

    $this->actingAs($chef);
    expect($this->getJson('/api/v1/driver/jobs/count', $this->headers)->assertOk()->json('data'))->toBe(['assigned' => 1]);

    $job->update(['status' => 'delivered']);
    expect($this->getJson('/api/v1/driver/jobs/count', $this->headers)->json('data'))->toBe(['assigned' => 0]);
});

it('never counts a run held at another kitchen', function (): void {
    $chef = smokeColleague($this, []);
    $elsewhere = PricingWorld::kitchen('elsewhere@kitchen.test');
    OrganisationMembership::factory()->create(['organisation_id' => $elsewhere->organisation->getKey(), 'user_id' => $chef->getKey()]);
    smokeJob($this, smokeReadyOrder($this), ['driver_user_id' => $chef->getKey(), 'status' => 'assigned']);

    $this->actingAs($chef);
    $this->getJson('/api/v1/driver/jobs/count', ['X-Organisation-Id' => (string) $elsewhere->organisation->getKey()])
        ->assertOk()->assertJsonPath('data.assigned', 0);
});

it('closes the order when the driver hands it over, with the cash against the driver (BUG-10)', function (): void {
    $driverId = (string) $this->world->tenant->user->getKey();
    $order = Order::factory()->confirmed()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
    ]);
    $job = smokeJob($this, $order, ['status' => 'assigned', 'tracking_status' => 'en_route', 'driver_user_id' => $driverId]);

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/deliver", ['collected_minor' => $order->total_minor], $this->headers)
        ->assertOk()
        ->assertJsonPath('data.job.status', 'delivered');

    $order->refresh();
    $receipt = OrderPaymentReceipt::query()->where('order_id', $order->getKey())->sole();

    expect($order->status)->toBe(OrderStatus::Fulfilled)
        ->and($order->fulfilled_at)->not->toBeNull()
        ->and($receipt->amount_minor)->toBe($order->total_minor)
        ->and($receipt->confirmed_by)->toBe($driverId)
        ->and(AuditLog::query()->where('action', 'order.fulfilled')->where('actor_user_id', $driverId)->count())->toBe(1);
});

it('leaves a cancelled order cancelled when its run is still marked delivered', function (): void {
    $driverId = (string) $this->world->tenant->user->getKey();
    $order = Order::factory()->cancelled()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
    ]);
    $job = smokeJob($this, $order, ['status' => 'assigned', 'tracking_status' => 'en_route', 'driver_user_id' => $driverId]);

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/deliver", ['collected_minor' => $order->total_minor], $this->headers)->assertOk();

    expect($order->refresh()->status)->toBe(OrderStatus::Cancelled)
        ->and(OrderPaymentReceipt::query()->where('order_id', $order->getKey())->count())->toBe(0)
        ->and($job->refresh()->status)->toBe('delivered');
});

it('lets the driver say they have the food, once, without closing the order (HA-19)', function (): void {
    $driverId = (string) $this->world->tenant->user->getKey();
    $order = Order::factory()->confirmed()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
        'ready_at' => now(),
    ]);
    $job = smokeJob($this, $order, ['status' => 'assigned', 'driver_user_id' => $driverId, 'assigned_at' => now()]);

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/pick-up", [], $this->headers)
        ->assertOk()
        ->assertJsonPath('data.job.status', 'in_transit');

    $job->refresh();

    expect($job->tracking_status)->toBe('en_route')
        ->and($job->picked_up_at)->not->toBeNull()
        ->and($order->refresh()->status)->toBe(OrderStatus::Confirmed)
        ->and(AuditLog::query()->where('action', 'delivery.job_picked_up')->where('actor_user_id', $driverId)->count())->toBe(1);

    // Still on the driver's sheet, now saying when it left.
    expect($this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()->json('data.jobs.0.picked_up_at'))->toBeString();

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/pick-up", [], $this->headers)
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'resource.conflict');
});

it('will not let anybody pick up a run that is not theirs', function (): void {
    $order = Order::factory()->confirmed()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
        'ready_at' => now(),
    ]);
    $job = smokeJob($this, $order);

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/pick-up", [], $this->headers)
        ->assertNotFound();

    expect($job->refresh()->status)->toBe('pending')
        ->and($job->picked_up_at)->toBeNull();
});

it('tells the customer and the kitchen each step of the drive (HA-19)', function (): void {
    $driverId = (string) $this->world->tenant->user->getKey();
    $order = Order::factory()->confirmed()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
        'ready_at' => now(),
    ]);
    $job = smokeJob($this, $order, ['status' => 'assigned', 'driver_user_id' => $driverId, 'assigned_at' => now()]);
    $shopper = User::query()->whereKey($this->world->customer->account->user_id)->sole();
    $orderPath = '/api/v1/me/orders/'.$order->getKey();

    // The kitchen's own read of the order, which this world's role is not granted by default.
    RolePermission::factory()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'role_id' => $this->world->tenant->role->getKey(),
        'permission_id' => Permission::query()->where('code', 'order.view_organisation')->sole()->getKey(),
    ]);

    $kitchenRun = $this->getJson('/api/v1/catalogue/orders/'.$order->getKey(), $this->headers)->assertOk()->json('data.order.delivery_run');
    expect($kitchenRun['status'])->toBe('assigned')
        ->and($kitchenRun['assigned_at'])->toBeString()
        ->and($kitchenRun['picked_up_at'])->toBeNull();

    $this->actingAs($shopper);
    $mine = $this->getJson($orderPath, firstPartyHeaders())->assertOk()->json('data.order');
    expect($mine['out_for_delivery_at'])->toBeNull()
        ->and($mine['delivered_at'])->toBeNull()
        // Who drove it is an employee's name; the customer gets times only.
        ->and($mine)->not->toHaveKey('delivery_run');

    $this->actingAs($this->world->tenant->user);
    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/pick-up", [], $this->headers)->assertOk();

    $this->actingAs($shopper);
    $mine = $this->getJson($orderPath, firstPartyHeaders())->assertOk()->json('data.order');
    // On its way and still not delivered: the order stays open until the door.
    expect($mine['status'])->toBe('confirmed')
        ->and($mine['out_for_delivery_at'])->toBeString()
        ->and($mine['delivered_at'])->toBeNull();

    $this->actingAs($this->world->tenant->user);
    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/deliver", ['collected_minor' => $order->total_minor], $this->headers)->assertOk();

    $this->actingAs($shopper);
    $mine = $this->getJson($orderPath, firstPartyHeaders())->assertOk()->json('data.order');
    expect($mine['status'])->toBe('fulfilled')
        ->and($mine['delivered_at'])->toBeString();
    // The list says the same as the page.
    expect($this->getJson('/api/v1/me/orders', firstPartyHeaders())->assertOk()->json('data.0.delivered_at'))->toBeString();

    $this->actingAs($this->world->tenant->user);
    $kitchenRun = $this->getJson('/api/v1/catalogue/orders/'.$order->getKey(), $this->headers)->assertOk()->json('data.order.delivery_run');
    expect($kitchenRun['status'])->toBe('delivered')
        ->and($kitchenRun['picked_up_at'])->toBeString()
        ->and($kitchenRun['delivered_at'])->toBeString();
});

it('will not let a driver pick up food the kitchen has not marked ready (HA-28)', function (): void {
    $driverId = (string) $this->world->tenant->user->getKey();
    $order = Order::factory()->confirmed()->create([
        'organisation_id' => $this->world->organisation->getKey(),
        'customer_account_id' => $this->world->customer->account->getKey(),
        'sales_channel_id' => $this->world->channel->getKey(),
    ]);
    // Given to the driver ahead of time — a dispatcher can do that for a scheduled order.
    $job = smokeJob($this, $order, ['status' => 'assigned', 'driver_user_id' => $driverId, 'assigned_at' => now()]);

    // The run is on their sheet, and says it is not ready yet.
    expect($this->getJson('/api/v1/driver/jobs', $this->headers)->assertOk()->json('data.jobs.0.ready_at'))->toBeNull();

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/pick-up", [], $this->headers)
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'resource.conflict');

    expect($job->refresh()->status)->toBe('assigned')
        ->and($job->picked_up_at)->toBeNull();

    $order->forceFill(['ready_at' => now()])->save();

    $this->postJson("/api/v1/driver/jobs/{$job->getKey()}/pick-up", [], $this->headers)->assertOk();
});
