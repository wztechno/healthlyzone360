<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\Recipes\Models\RecipeVersionLine;
use Healthy360\Recipes\Tests\Fixtures\RecipeWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;

/** @param  list<array{0: Ingredient, 1: string, 2: string}>  $lines  ingredient, quantity, unit code */
function sharedBatch(object $kitchen, array $lines, string $status = 'published'): void
{
    $organisation = ['organisation_id' => $kitchen->organisation->getKey()];
    $version = RecipeVersion::factory()->create($organisation + [
        'recipe_id' => Recipe::factory()->create($organisation)->getKey(), 'status' => $status,
    ]);

    foreach ($lines as $index => [$ingredient, $quantity, $unit]) {
        RecipeVersionLine::factory()->create($organisation + [
            'recipe_version_id' => $version->getKey(), 'ingredient_id' => $ingredient->getKey(),
            'line_number' => $index + 1, 'quantity' => $quantity, 'unit_id' => RecipeWorld::unit($unit),
        ]);
    }
}

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
    $this->kitchen = RecipeWorld::kitchen('usual@recipes.test');
    $make = fn (object $kitchen, string $name, string $unit, ?string $grams = null): Ingredient => RecipeWorld::nourish(
        Ingredient::factory()->create(['organisation_id' => $kitchen->organisation->getKey(), 'name_en' => $name]), null, $unit, $grams,
    );
    $this->starch = $make($this->kitchen, 'Cornstarch', 'kg');
    $this->milk = $make($this->kitchen, 'Milk', 'l');
    $this->egg = $make($this->kitchen, 'Egg', 'piece', '50');
    $this->make = $make;
});

it('says what share of a published batch an ingredient is, weighed the way the form weighs it', function (): void {
    // 100 g in 1 kg, 1 kg in 4 kg, and 200 g in 1 kg (four eggs at 50 g).
    sharedBatch($this->kitchen, [[$this->starch, '100', 'g'], [$this->milk, '0.9', 'l']]);
    sharedBatch($this->kitchen, [[$this->starch, '1', 'kg'], [$this->milk, '3000', 'ml']]);
    sharedBatch($this->kitchen, [[$this->starch, '0.2', 'kg'], [$this->milk, '0.6', 'l'], [$this->egg, '4', 'piece']]);
    sharedBatch($this->kitchen, [[$this->starch, '90', 'kg'], [$this->milk, '1', 'l']], 'draft');

    $rows = $this->actingAs($this->kitchen->user)
        ->getJson('/api/v1/catalogue/recipes/usual-shares', RecipeWorld::headers($this->kitchen))
        ->assertOk()->collect('data')->keyBy('ingredient_id');

    // One recipe is not a habit, so the egg is not there.
    expect($rows)->toHaveCount(2)
        ->and($rows[(string) $this->starch->getKey()])->toMatchArray(['recipes' => 3, 'low' => 0.1, 'typical' => 0.2, 'high' => 0.25]);
});

it('never counts another kitchen’s recipes', function (): void {
    $other = RecipeWorld::kitchen('elsewhere@recipes.test');
    $starch = ($this->make)($other, 'Cornstarch', 'kg');
    sharedBatch($other, [[$starch, '1', 'kg']]);
    sharedBatch($other, [[$starch, '2', 'kg']]);

    $this->actingAs($this->kitchen->user)
        ->getJson('/api/v1/catalogue/recipes/usual-shares', RecipeWorld::headers($this->kitchen))
        ->assertOk()->assertJsonPath('data', []);
});
