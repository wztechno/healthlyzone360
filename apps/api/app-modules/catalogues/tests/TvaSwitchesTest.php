<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Tests\Fixtures\CatalogueWorld;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Inventory\Models\StockItem;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Illuminate\Support\Str;

/*
|--------------------------------------------------------------------------
| TVA switches on what a kitchen sells and what it buys (TVA slice 1)
|--------------------------------------------------------------------------
|
| Each sellable item switches TVA on or off for itself; the rate is the
| kitchen's. What a supplier charges is the kitchen's own setting on its
| shelf, so a shared library ingredient takes it without touching another
| kitchen. Everything starts off, so nothing anybody has seen moves.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    $this->kitchen = CatalogueWorld::kitchen('tva@catalogue.test');
});

it('starts an item with TVA off and takes the switch on create', function (): void {
    $this->actingAs($this->kitchen->user);

    $this->postJson('/api/v1/catalogue/items', [
        'item_type' => 'product',
        'name_en' => 'Olive oil 1L',
    ], CatalogueWorld::headers($this->kitchen))
        ->assertCreated()
        ->assertJsonPath('data.item.tva_applies', false);

    $this->postJson('/api/v1/catalogue/items', [
        'item_type' => 'meal',
        'name_en' => 'Chicken bowl',
        'tva_applies' => true,
    ], CatalogueWorld::headers($this->kitchen))
        ->assertCreated()
        ->assertJsonPath('data.item.tva_applies', true);
});

it('saves an item\'s TVA switch under its lock version', function (): void {
    $item = CatalogueWorld::publishableProduct($this->kitchen);
    $this->actingAs($this->kitchen->user);
    $url = '/api/v1/catalogue/items/'.$item->getKey();

    $this->patchJson($url, ['tva_applies' => true], CatalogueWorld::headers($this->kitchen) + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.item.tva_applies', true)
        ->assertJsonPath('data.item.lock_version', 1);

    // The version it was read at is gone: the second writer is told, and nothing moves.
    $this->patchJson($url, ['tva_applies' => false], CatalogueWorld::headers($this->kitchen) + ['If-Match' => '"0"'])
        ->assertStatus(409);

    expect(CatalogueItem::withoutTenancy()->whereKey($item->getKey())->value('tva_applies'))->toBeTrue();
});

it('sets the supplier TVA on a library ingredient for this kitchen alone', function (): void {
    $library = Ingredient::factory()->create([
        'organisation_id' => null,
        'name_en' => 'Sumac',
        'default_unit_id' => CatalogueWorld::unit('kg'),
    ]);
    $buyer = $this->kitchen;
    $other = CatalogueWorld::kitchen('other@catalogue.test');
    $shelf = fn (object $kitchen): StockItem => StockItem::withoutTenancy()->create([
        'organisation_id' => $kitchen->organisation->getKey(),
        'code' => 'SUMAC',
        'name_en' => 'Sumac',
        'unit_code' => 'kg',
        'ingredient_id' => $library->getKey(),
    ]);
    $mine = $shelf($buyer);
    $theirs = $shelf($other);
    $this->actingAs($buyer->user);

    $this->patchJson('/api/v1/catalogue/inventory/tva', ['ingredient_id' => $library->getKey(), 'tva_applies' => true], CatalogueWorld::headers($buyer))
        ->assertOk()
        ->assertJsonPath('data.tva_applies', true)
        ->assertJsonPath('data.stock_items', 1);

    // The receipt picker reads it back as the line's default tick.
    $this->getJson('/api/v1/catalogue/inventory/items', CatalogueWorld::headers($buyer))
        ->assertOk()
        ->assertJsonPath('data.stock_items.0.tva_applies', true);

    expect(StockItem::withoutTenancy()->whereKey($mine->getKey())->value('tva_applies'))->toBeTrue()
        ->and(StockItem::withoutTenancy()->whereKey($theirs->getKey())->value('tva_applies'))->toBeFalse();
});

it('keeps the supplier TVA setting to those who manage the stock', function (): void {
    $cataloguer = CatalogueWorld::kitchen('cataloguer@catalogue.test', ['catalogue.view_organisation', 'catalogue.manage_organisation']);
    $this->actingAs($cataloguer->user);

    $this->patchJson('/api/v1/catalogue/inventory/tva', ['ingredient_id' => (string) Str::uuid(), 'tva_applies' => true], CatalogueWorld::headers($cataloguer))
        ->assertForbidden();
});
