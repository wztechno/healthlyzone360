<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Cart\Services\CartService;
use Healthy360\Cart\Tests\Fixtures\CheckoutWorld;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Kitchens\Models\KitchenServiceSettings;
use Healthy360\Orders\Enums\PaymentMethod;
use Healthy360\Orders\Models\Order;
use Healthy360\Orders\Models\OrderLine;
use Healthy360\Orders\Presenters\OrderPresenter;
use Healthy360\Orders\Services\ComposedLine;
use Healthy360\Orders\Services\CounterSale;
use Healthy360\Orders\Services\CounterSaleDraft;
use Healthy360\Orders\Services\OrderPaymentReceipts;
use Healthy360\Orders\Services\OrderPlacementService;
use Healthy360\Orders\Services\SalesTva;
use Healthy360\Orders\Tests\Fixtures\DeskWorld;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\Tenancy\TenantContext;
use Healthy360\Tenancy\Tests\Fixtures\RuntimeRole;
use Illuminate\Testing\TestResponse;

/*
|--------------------------------------------------------------------------
| TVA on what a kitchen sells (TVA slice 2)
|--------------------------------------------------------------------------
|
| A sell price is typed before TVA. Each line carries its own TVA, rounded
| half-up, from the item's switch and the kitchen's one rate; the order adds
| them on top of the subtotal and the fee and keeps the rate it charged. With
| every switch off nothing moves.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    // The meal is 25.00 and the fee 5.00; a soup at 10.00 carries no TVA.
    $this->world = DeskWorld::build('tva-orders@kitchen.test');
    $this->soup = CheckoutWorld::publishedMeal($this->world->tenant, 'Lentil soup');
    PricingWorld::price($this->world->priceList, $this->soup, null, 1000);
    CheckoutWorld::offer($this->world->channel, $this->soup);
    CheckoutWorld::offer($this->world->desk, $this->soup);

    $this->organisationId = (string) $this->world->organisation->getKey();
});

function tvaOn(CatalogueItem $item): void
{
    CatalogueItem::withoutTenancy()->whereKey($item->getKey())->update(['tva_applies' => true]);
}

function tvaRate(string $organisationId, string $rate): void
{
    KitchenServiceSettings::withoutTenancy()->updateOrCreate(['organisation_id' => $organisationId], ['tva_rate_percent' => $rate]);
}

/**
 * One meal and one soup through the customer's own checkout.
 */
function tvaMixedOrder(object $world, CatalogueItem $soup): Order
{
    $carts = app(CartService::class);
    $cart = $carts->getOrCreate($world->customer->account, $world->channel);
    $carts->addItem($cart, (string) $world->meal->getKey(), quantity: 1);
    $carts->addItem($cart, (string) $soup->getKey(), quantity: 1);

    return app(OrderPlacementService::class)->place($cart->refresh(), $world->customer->address)->order->refresh();
}

function tvaLine(Order $order, CatalogueItem $item): OrderLine
{
    return OrderLine::query()->where('order_id', $order->getKey())->where('catalogue_item_id', $item->getKey())->sole();
}

it('charges TVA only on the lines whose item carries it, on top of the subtotal and the fee', function (): void {
    tvaOn($this->world->meal);

    $order = tvaMixedOrder($this->world, $this->soup);

    // 11% of 25.00 is 2.75; the soup and the fee carry none.
    expect(tvaLine($order, $this->world->meal)->tva_minor)->toBe(275)
        ->and(tvaLine($order, $this->soup)->tva_minor)->toBe(0)
        ->and($order->subtotal_minor)->toBe(3500)
        ->and($order->delivery_fee_minor)->toBe(500)
        ->and($order->tva_minor)->toBe(275)
        ->and($order->tva_rate_percent)->toBe('11.00')
        ->and($order->total_minor)->toBe(4275);
});

it('leaves every total as it was with every switch off', function (): void {
    $order = tvaMixedOrder($this->world, $this->soup);

    expect($order->subtotal_minor)->toBe(3500)
        ->and($order->tva_minor)->toBe(0)
        ->and($order->tva_rate_percent)->toBe('0.00')
        ->and($order->total_minor)->toBe(4000)
        ->and(OrderLine::query()->where('order_id', $order->getKey())->sum('tva_minor'))->toBe(0);
});

it('keeps the rate an order was charged at after the kitchen changes it', function (): void {
    tvaOn($this->world->meal);
    $before = tvaMixedOrder($this->world, $this->soup);

    tvaRate($this->organisationId, '5.00');
    $after = tvaMixedOrder($this->world, $this->soup);

    expect($before->refresh()->tva_rate_percent)->toBe('11.00')
        ->and($before->tva_minor)->toBe(275)
        // 5% of 25.00 is 1.25: the new rate reaches the next order only.
        ->and($after->tva_rate_percent)->toBe('5.00')
        ->and($after->tva_minor)->toBe(125)
        ->and($after->total_minor)->toBe(4125);
});

it('rounds each line half-up in integers', function (): void {
    tvaOn($this->world->meal);
    $item = (string) $this->world->meal->getKey();
    $tva = app(SalesTva::class);

    // 11% of 0.50 is 0.055 → 0.06; of 1.50, 0.165 → 0.17; of 0.01, 0.0011 → 0.
    $result = $tva->for($this->organisationId, [
        ['catalogue_item_id' => $item, 'line_total_minor' => 50],
        ['catalogue_item_id' => $item, 'line_total_minor' => 150],
        ['catalogue_item_id' => $item, 'line_total_minor' => 1],
        ['catalogue_item_id' => (string) $this->soup->getKey(), 'line_total_minor' => 999],
    ]);

    expect($result)->toBe(['lines' => [6, 17, 0, 0], 'tva_minor' => 23, 'rate_percent' => '11.00']);

    // A rate with a fraction: 12.5% of 0.04 is exactly 0.005 → 0.01.
    tvaRate($this->organisationId, '12.50');

    expect($tva->for($this->organisationId, [['catalogue_item_id' => $item, 'line_total_minor' => 4]])['lines'])->toBe([1]);
});

it('reads the seller\'s rate and switches from a customer\'s context', function (): void {
    tvaOn($this->world->meal);
    tvaRate($this->organisationId, '5.00');

    // Under the runtime role the policies decide: from the customer's session the
    // kitchen's settings and items are not readable unless the seller is declared.
    $result = RuntimeRole::run(function (): array {
        RuntimeRole::context((string) $this->world->customer->account->user_id);

        return app(SalesTva::class)->for($this->organisationId, [
            ['catalogue_item_id' => (string) $this->world->meal->getKey(), 'line_total_minor' => 2500],
        ]);
    });

    expect($result)->toBe(['lines' => [125], 'tva_minor' => 125, 'rate_percent' => '5.00']);
})->group('rls');

/**
 * @param  list<array{0: CatalogueItem, 1: int}>  $lines
 * @return list<array{catalogue_item_id: string, quantity: int}>
 */
function tvaDeskLines(array $lines): array
{
    return array_map(static fn (array $line): array => ['catalogue_item_id' => (string) $line[0]->getKey(), 'quantity' => $line[1]], $lines);
}

function tvaDeskDelivery(object $test, array $lines): Order
{
    $response = $test->postJson('/api/v1/catalogue/order-desk/orders', [
        'fulfilment_type' => 'delivery',
        'payment_method' => 'cash_on_delivery',
        'customer_account_id' => (string) $test->world->customer->account->getKey(),
        'customer_address_id' => (string) $test->world->customer->address->getKey(),
        'lines' => tvaDeskLines($lines),
    ], $test->headers + ['Idempotency-Key' => 'tva-'.bin2hex(random_bytes(6))])->assertCreated();

    return Order::query()->findOrFail($response->json('data.order.id'));
}

function tvaAmend(object $test, Order $order, array $lines): TestResponse
{
    return $test->patchJson(
        "/api/v1/catalogue/order-desk/orders/{$order->getKey()}",
        ['lines' => tvaDeskLines($lines)],
        $test->headers + ['If-Match' => '"'.$order->refresh()->lock_version.'"'],
    );
}

describe('at the desk', function (): void {
    beforeEach(function (): void {
        $this->agent = DeskWorld::agent($this->world, 'tva-agent@desk.test');
        $this->headers = DeskWorld::headers($this->world);
        $this->salad = CheckoutWorld::publishedMeal($this->world->tenant, 'Fattoush');
        PricingWorld::price($this->world->priceList, $this->salad, null, 1500);
        CheckoutWorld::offer($this->world->desk, $this->salad);
        tvaOn($this->world->meal);
        tvaOn($this->salad);
        $this->actingAs($this->agent);
    });

    it('recomputes TVA on kept, changed and added lines when an order is edited', function (): void {
        // 2 × 25.00 (TVA 5.50) + 1 × 10.00 + 5.00 fee.
        $order = tvaDeskDelivery($this, [[$this->world->meal, 2], [$this->soup, 1]]);
        $kept = tvaLine($order, $this->world->meal);

        expect($order->tva_minor)->toBe(550)->and($order->total_minor)->toBe(7050);

        // The meal is kept, the soup changes, the salad (TVA 1.65) is added.
        tvaAmend($this, $order, [[$this->world->meal, 2], [$this->soup, 2], [$this->salad, 1]])->assertOk();

        $order->refresh();

        expect(tvaLine($order, $this->world->meal)->getKey())->toBe($kept->getKey())
            ->and(tvaLine($order, $this->world->meal)->tva_minor)->toBe(550)
            ->and(tvaLine($order, $this->soup)->tva_minor)->toBe(0)
            ->and(tvaLine($order, $this->salad)->tva_minor)->toBe(165)
            ->and($order->subtotal_minor)->toBe(8500)
            ->and($order->tva_minor)->toBe(715)
            ->and($order->tva_rate_percent)->toBe('11.00')
            ->and($order->total_minor)->toBe(9715);
    });

    it('counts TVA in the total an edit may not take below what was paid', function (): void {
        // 50.00 + 5.50 TVA + 5.00 fee, all of it paid.
        $order = tvaDeskDelivery($this, [[$this->world->meal, 2]]);
        app(OrderPaymentReceipts::class)->write($order, PaymentMethod::CashOnDelivery, 6050, (string) $this->agent->getKey());

        // The same basket is still worth what was paid: without the TVA it would not be.
        tvaAmend($this, $order, [[$this->world->meal, 2]])->assertOk();

        $refused = tvaAmend($this, $order, [[$this->world->meal, 1]])->assertStatus(409);

        expect($refused->json('error.details.reasons'))->toBe([[
            'reason' => 'total_below_paid',
            'total_minor' => 3275,
            'paid_minor' => 6050,
            'currency_code' => 'USD',
        ]]);
    });

    it('charges TVA on a counter sale and takes it at the till', function (): void {
        app(TenantContext::class)->setOrganisation((string) $this->agent->getKey(), $this->organisationId);

        $sale = app(CounterSale::class)->complete(new CounterSaleDraft(
            organisationId: $this->organisationId,
            salesChannelId: (string) $this->world->desk->getKey(),
            branchId: (string) $this->world->branch->getKey(),
            currencyCode: 'USD',
            lines: [new ComposedLine(catalogueItemId: (string) $this->world->meal->getKey(), quantity: '2')],
            placedOnBehalfBy: (string) $this->agent->getKey(),
            paymentMethod: PaymentMethod::CashAtCounter,
        ));

        app(TenantContext::class)->clear();

        expect($sale->tva_minor)->toBe(550)
            ->and($sale->total_minor)->toBe(5550)
            ->and($sale->receivedMinor())->toBe(5550);
    });
});

it('zeroes TVA on the cook\'s view of a ticket', function (): void {
    $line = app(OrderPresenter::class)->forTheLine([
        'subtotal_minor' => 2500,
        'tva_minor' => 275,
        'total_minor' => 2775,
        'delivery' => [],
        'lines' => [['unit_price_minor' => 2500, 'line_total_minor' => 2500, 'tva_minor' => 275]],
    ]);

    expect($line['tva_minor'])->toBe(0)
        ->and($line['total_minor'])->toBe(0)
        ->and($line['lines'][0]['tva_minor'])->toBe(0);
});
