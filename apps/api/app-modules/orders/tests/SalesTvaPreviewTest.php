<?php

declare(strict_types=1);

use App\Models\User;
use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Cart\Models\Cart;
use Healthy360\Cart\Services\CartService;
use Healthy360\Cart\Tests\Fixtures\CheckoutWorld;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Kitchens\Models\KitchenServiceSettings;
use Healthy360\Orders\Models\Order;
use Healthy360\Orders\Services\CheckoutPreviewResult;
use Healthy360\Orders\Services\CheckoutPreviewService;
use Healthy360\Orders\Services\OrderPlacementService;
use Healthy360\Orders\Tests\Fixtures\DeskWorld;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\Tenancy\Tests\Fixtures\RuntimeRole;

/*
|--------------------------------------------------------------------------
| TVA in the previews (TVA slice 3)
|--------------------------------------------------------------------------
|
| The checkout preview and the desk quote run `SalesTva` over the same lines
| placement will, so the TVA and the total they show are the ones the order is
| then placed with. The rate is the seller's, whoever asks.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    // The meal is 25.00 and carries TVA; a soup at 10.00 does not; the fee is 5.00.
    $this->world = DeskWorld::build('tva-previews@kitchen.test');
    $this->soup = CheckoutWorld::publishedMeal($this->world->tenant, 'Lentil soup');
    PricingWorld::price($this->world->priceList, $this->soup, null, 1000);
    CheckoutWorld::offer($this->world->channel, $this->soup);
    CheckoutWorld::offer($this->world->desk, $this->soup);
    CatalogueItem::withoutTenancy()->whereKey($this->world->meal->getKey())->update(['tva_applies' => true]);
});

function tvaPreviewCart(object $world, CatalogueItem $soup): Cart
{
    $carts = app(CartService::class);
    $cart = $carts->getOrCreate($world->customer->account, $world->channel);
    $carts->addItem($cart, (string) $world->meal->getKey(), quantity: 2);
    $carts->addItem($cart, (string) $soup->getKey(), quantity: 1);

    return $cart->refresh();
}

it('previews the TVA and the total the checkout then places', function (): void {
    $this->actingAs(User::query()->whereKey($this->world->customer->account->user_id)->sole());
    $cart = tvaPreviewCart($this->world, $this->soup);

    $preview = $this->postJson('/api/v1/checkouts/preview', [
        'cart_id' => (string) $cart->getKey(),
        'customer_address_id' => (string) $this->world->customer->address->getKey(),
    ], firstPartyHeaders())->assertOk()->json('data.preview');

    $order = app(OrderPlacementService::class)->place($cart, $this->world->customer->address)->order->refresh();

    // 11% of 2 × 25.00 is 5.50; the soup and the fee carry none.
    expect($preview['subtotal_minor'])->toBe(6000)
        ->and($preview['tva_minor'])->toBe(550)
        ->and($preview['tva_rate_percent'])->toBe('11.00')
        ->and($preview['total_minor'])->toBe(7050)
        ->and($order->tva_minor)->toBe($preview['tva_minor'])
        ->and($order->tva_rate_percent)->toBe($preview['tva_rate_percent'])
        ->and($order->total_minor)->toBe($preview['total_minor']);
});

it('quotes at the desk the TVA and the total the desk then places', function (): void {
    $this->actingAs(DeskWorld::agent($this->world, 'tva-previews-agent@desk.test'));
    $headers = DeskWorld::headers($this->world);

    $body = [
        'fulfilment_type' => 'delivery',
        'customer_account_id' => (string) $this->world->customer->account->getKey(),
        'customer_address_id' => (string) $this->world->customer->address->getKey(),
        'lines' => [
            ['catalogue_item_id' => (string) $this->world->meal->getKey(), 'quantity' => 2],
            ['catalogue_item_id' => (string) $this->soup->getKey(), 'quantity' => 1],
        ],
    ];

    $quote = $this->postJson('/api/v1/catalogue/order-desk/quote', $body, $headers)->assertOk()->json('data.quote');

    $placed = $this->postJson(
        '/api/v1/catalogue/order-desk/orders',
        $body + ['payment_method' => 'cash_on_delivery'],
        $headers + ['Idempotency-Key' => 'tva-preview-desk'],
    )->assertCreated();

    $order = Order::query()->findOrFail($placed->json('data.order.id'));

    expect($quote['quotable'])->toBeTrue()
        ->and(array_column($quote['lines'], 'tva_minor'))->toBe([550, 0])
        ->and($quote['tva_minor'])->toBe(550)
        ->and($quote['tva_rate_percent'])->toBe('11.00')
        ->and($quote['total_minor'])->toBe(7050)
        ->and($order->tva_minor)->toBe($quote['tva_minor'])
        ->and($order->total_minor)->toBe($quote['total_minor'])
        // The presenters serve what was charged, with the rate to label it.
        ->and($placed->json('data.order.tva_minor'))->toBe(550)
        ->and($placed->json('data.order.tva_rate_percent'))->toBe('11.00');
});

it('quotes no TVA and the old totals with every switch off', function (): void {
    CatalogueItem::withoutTenancy()->whereKey($this->world->meal->getKey())->update(['tva_applies' => false]);
    $this->actingAs(User::query()->whereKey($this->world->customer->account->user_id)->sole());
    $cart = tvaPreviewCart($this->world, $this->soup);

    $this->postJson('/api/v1/checkouts/preview', [
        'cart_id' => (string) $cart->getKey(),
        'customer_address_id' => (string) $this->world->customer->address->getKey(),
    ], firstPartyHeaders())
        ->assertOk()
        ->assertJsonPath('data.preview.tva_minor', 0)
        ->assertJsonPath('data.preview.tva_rate_percent', '0.00')
        ->assertJsonPath('data.preview.total_minor', 6500);
});

it('reads the seller\'s rate when the customer\'s own session previews', function (): void {
    KitchenServiceSettings::withoutTenancy()->updateOrCreate(
        ['organisation_id' => (string) $this->world->organisation->getKey()],
        ['tva_rate_percent' => '5.00'],
    );
    $cart = tvaPreviewCart($this->world, $this->soup);

    /** @var CheckoutPreviewResult $preview */
    $preview = RuntimeRole::run(function () use ($cart): CheckoutPreviewResult {
        RuntimeRole::context((string) $this->world->customer->account->user_id);

        return app(CheckoutPreviewService::class)->preview($cart, $this->world->customer->address);
    });

    // 5% of 50.00: the kitchen's rate, not a default made up under the customer's tenant.
    expect($preview->tvaMinor)->toBe(250)
        ->and($preview->tvaRatePercent)->toBe('5.00')
        ->and($preview->totalMinor)->toBe(6750);
})->group('rls');
