<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Tests\Fixtures\CatalogueWorld;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\OrganisationType;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;

/*
|--------------------------------------------------------------------------
| TVA switches on what a kitchen sells and what it buys (TVA slice 1)
|--------------------------------------------------------------------------
|
| Each sellable item and each ingredient switches TVA on or off for itself;
| the rate is the kitchen's. Both start off, so nothing a customer or a
| supplier has seen moves. A platform-library ingredient carries no switch:
| it would be every kitchen's default at once.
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

it('saves a kitchen ingredient\'s supplier TVA under its lock version', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->kitchen->organisation->getKey(),
        'default_unit_id' => CatalogueWorld::unit('kg'),
    ]);
    $this->actingAs($this->kitchen->user);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $this->patchJson($url, ['tva_applies' => true], CatalogueWorld::headers($this->kitchen) + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.tva_applies', true);

    $this->patchJson($url, ['tva_applies' => false], CatalogueWorld::headers($this->kitchen) + ['If-Match' => '"0"'])
        ->assertStatus(409);

    expect(Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('tva_applies'))->toBeTrue();
});

it('never lets a library edit set the switch, and a kitchen\'s copy starts off', function (): void {
    $library = Ingredient::factory()->create([
        'organisation_id' => null,
        'name_en' => 'Sumac',
        'default_unit_id' => CatalogueWorld::unit('kg'),
    ]);

    // The platform operator edits the shared row, switch included: the row is edited, the switch is not.
    $operator = CatalogueWorld::kitchen('operator@catalogue.test');
    $operator->organisation->forceFill([
        'organisation_type_id' => OrganisationType::query()->where('code', 'platform_operator')->sole()->getKey(),
    ])->save();
    $this->actingAs($operator->user);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$library->getKey(), ['name_en' => 'Sumac powder', 'tva_applies' => true], CatalogueWorld::headers($operator) + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.name_en', 'Sumac powder')
        ->assertJsonPath('data.ingredient.tva_applies', false);

    // A kitchen that takes its own copy starts with the switch off, to set for itself.
    $this->actingAs($this->kitchen->user);
    $copy = $this->postJson('/api/v1/catalogue/ingredients/'.$library->getKey().'/fork', [], CatalogueWorld::headers($this->kitchen))
        ->assertCreated()
        ->assertJsonPath('data.ingredient.tva_applies', false)
        ->json('data.ingredient');

    $this->patchJson('/api/v1/catalogue/ingredients/'.$copy['id'], ['tva_applies' => true], CatalogueWorld::headers($this->kitchen) + ['If-Match' => '"'.$copy['lock_version'].'"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.tva_applies', true);

    expect(Ingredient::withoutTenancy()->whereKey($library->getKey())->value('tva_applies'))->toBeFalse();
});
