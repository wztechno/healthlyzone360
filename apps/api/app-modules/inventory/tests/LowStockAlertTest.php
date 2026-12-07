<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Inventory\Models\StockItem;
use Healthy360\Inventory\Models\StockLevel;
use Healthy360\Inventory\Services\InventoryService;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\OrganisationBranch;
use Healthy360\Pricing\Tests\Fixtures\PricingWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\Support\Alerts\StaffAlertType;
use Healthy360\Support\Models\StaffNotification;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Mail;

/*
| The fall is the logic worth pinning: the movement that takes a shelf to its
| threshold alerts, one that leaves an already-low shelf lower does not, and a
| restocked shelf alerts again the next time it drops.
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
    Mail::fake();
    $this->withoutDefer();

    $this->tenant = PricingWorld::kitchen('low-stock@kitchen.test', ['order.supervise_organisation']);
    $this->orgId = (string) $this->tenant->organisation->getKey();
    $this->branchId = (string) OrganisationBranch::factory()->create([
        'organisation_id' => $this->orgId,
        'country_code' => $this->tenant->organisation->country_code,
    ])->getKey();

    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->orgId]);
    $this->itemId = (string) StockItem::withoutTenancy()->firstOrCreate(
        ['organisation_id' => $this->orgId, 'ingredient_id' => (string) $ingredient->getKey()],
        ['name_en' => 'Olive oil', 'code' => 'olive-oil'],
    )->getKey();

    app(TenantContext::class)->setOrganisation((string) $this->tenant->user->getKey(), $this->orgId);
    $this->stock = app(InventoryService::class);
    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'adjust', '10');
});

function lowStockAlerts(): Collection
{
    return StaffNotification::withoutTenancy()->where('type', StaffAlertType::StockLow->value)->get();
}

function lowStockThreshold(?string $threshold): void
{
    test()->stock->setThreshold(test()->orgId, test()->branchId, test()->itemId, $threshold, false, null, null);
}

it('alerts the managers when a movement takes a shelf to its threshold', function (): void {
    lowStockThreshold('4');

    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'waste', '-5');
    expect(lowStockAlerts())->toHaveCount(0);

    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'waste', '-1');

    $rows = lowStockAlerts();
    $levelId = (string) StockLevel::query()->where('stock_item_id', $this->itemId)->value('id');

    expect($rows)->toHaveCount(1)
        ->and($rows->first()->subject_id)->toBe($levelId)
        ->and($rows->first()->subject_type)->toBe('stock_level')
        ->and($rows->first()->data['order_number'])->toBe((string) StockItem::withoutTenancy()->whereKey($this->itemId)->value('name_en'))
        ->and(StaffAlertType::StockLow->page($levelId))->toBe('/kitchen/stock');
});

it('stays quiet while an already low shelf goes lower', function (): void {
    lowStockThreshold('4');
    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'waste', '-7');

    StaffNotification::withoutTenancy()->update(['read_at' => now()]);
    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'waste', '-1');

    expect(lowStockAlerts())->toHaveCount(1)
        ->and(lowStockAlerts()->first()->read_at)->not->toBeNull();
});

it('alerts again when a restocked shelf drops back', function (): void {
    lowStockThreshold('4');
    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'waste', '-7');
    StaffNotification::withoutTenancy()->update(['read_at' => now()]);

    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'adjust', '10');
    expect(lowStockAlerts()->first()->read_at)->not->toBeNull();

    $this->stock->recordCount($this->orgId, $this->branchId, $this->itemId, '2');

    expect(lowStockAlerts())->toHaveCount(1)
        ->and(lowStockAlerts()->first()->read_at)->toBeNull();
});

it('never alerts about a shelf with no threshold', function (): void {
    $this->stock->recordMovement($this->orgId, $this->branchId, $this->itemId, 'waste', '-10');

    expect(lowStockAlerts())->toHaveCount(0);
});
