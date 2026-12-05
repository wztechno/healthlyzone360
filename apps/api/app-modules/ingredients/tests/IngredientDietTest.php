<?php

declare(strict_types=1);

use Healthy360\Ingredients\Assistant\IngredientAssistant;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Services\IngredientDietService;
use Tests\SeedDatabaseOnce;
use Tests\Support\NutritionReferenceFixture;

pest()->use(SeedDatabaseOnce::class);

beforeEach(function (): void {
    $this->a = catalogueTenant('diets-a@kitchen.test');
    $this->actingAs($this->a->user);
    $this->headers = catalogueHeaders($this->a);
});

function dietIngredient(object $tenant, string $name): Ingredient
{
    return Ingredient::factory()->create([
        'organisation_id' => $tenant->organisation->getKey(),
        'default_unit_id' => gramsId(),
        'name_en' => $name,
    ]);
}

it('saves the diets a new ingredient is created with and returns them', function (): void {
    $created = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Diet lentils',
        'default_unit_id' => gramsId(),
        'diet_classifications' => ['vegan', 'vegetarian', 'gluten_free'],
    ]), $this->headers)->assertCreated();

    $created->assertJsonPath('data.ingredient.diets_assessed', true);
    expect($created->json('data.ingredient.diet_classifications'))->toEqualCanonicalizing(['vegan', 'vegetarian', 'gluten_free']);

    $this->getJson('/api/v1/catalogue/ingredients/'.$created->json('data.ingredient.id'), $this->headers)
        ->assertOk()
        ->assertJsonPath('data.ingredient.diets_assessed', true)
        ->assertJsonCount(3, 'data.ingredient.diet_classifications');
});

it('leaves an ingredient unassessed until somebody sends its diets', function (): void {
    $ingredient = dietIngredient($this->a, 'Diet unassessed');
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $this->getJson($url, $this->headers)->assertOk()
        ->assertJsonPath('data.ingredient.diets_assessed', false)
        ->assertJsonPath('data.ingredient.diet_classifications', []);

    // An empty list is an answer: assessed, and none apply.
    $this->patchJson($url, ['diet_classifications' => []], $this->headers + ['If-Match' => '"0"'])->assertOk()
        ->assertJsonPath('data.ingredient.diets_assessed', true)
        ->assertJsonPath('data.ingredient.diet_classifications', [])
        ->assertJsonPath('data.ingredient.lock_version', 1);
});

it('replaces the diets on an edit', function (): void {
    $ingredient = dietIngredient($this->a, 'Diet replace');
    app(IngredientDietService::class)->replace($ingredient, ['vegan', 'vegetarian'], IngredientDietService::SOURCE_AI);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), ['diet_classifications' => ['vegetarian', 'keto']], $this->headers + ['If-Match' => '"0"'])
        ->assertOk();

    expect(app(IngredientDietService::class)->codesFor($ingredient))->toEqualCanonicalizing(['vegetarian', 'keto']);
});

it('refuses a diet an ingredient cannot carry', function (string $code): void {
    $ingredient = dietIngredient($this->a, 'Diet refused '.$code);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), ['diet_classifications' => [$code]], $this->headers + ['If-Match' => '"0"'])
        ->assertStatus(422)->assertJsonPath('error.code', 'validation.failed');
})->with(['high_protein', 'omnivore', 'not_a_diet']);

it('filters the list by a diet and returns each row\'s diets', function (): void {
    $vegan = dietIngredient($this->a, 'Diet list vegan');
    $meat = dietIngredient($this->a, 'Diet list meat');
    app(IngredientDietService::class)->replace($vegan, ['vegan'], IngredientDietService::SOURCE_OPERATOR);
    app(IngredientDietService::class)->replace($meat, ['keto'], IngredientDietService::SOURCE_OPERATOR);

    $rows = collect($this->getJson('/api/v1/catalogue/ingredients?diet=vegan&page=1', $this->headers)->assertOk()->json('data'));

    expect($rows->pluck('id')->all())->toContain((string) $vegan->getKey())
        ->not->toContain((string) $meat->getKey())
        ->and($rows->firstWhere('id', (string) $vegan->getKey())['diet_classifications'])->toBe(['vegan']);
});

it('suggests diets for a saved ingredient without writing them', function (): void {
    $ingredient = dietIngredient($this->a, 'Diet butter');
    IngredientAllergen::factory()->create([
        'ingredient_id' => $ingredient->getKey(),
        'organisation_id' => $this->a->organisation->getKey(),
        'allergen_code' => 'milk',
    ]);

    IngredientAssistant::fake([[
        'diets' => ['vegetarian', 'dairy_free', 'keto', 'high_protein', 'made_up'],
        'diets_reason' => 'Butter is dairy.',
    ]])->preventStrayPrompts();

    // Off-list codes are dropped, and dairy_free cannot stand beside a milk allergen.
    $this->postJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey().'/assist-diets', [], $this->headers)
        ->assertOk()
        ->assertJsonPath('data.diets', ['vegetarian', 'keto'])
        ->assertJsonPath('data.reason', 'Butter is dairy.');

    expect($ingredient->refresh()->diets_assessed_at)->toBeNull();
});

it('fills unassessed ingredients from the command and skips assessed ones', function (): void {
    $empty = dietIngredient($this->a, 'Diet command empty');
    $done = dietIngredient($this->a, 'Diet command done');
    app(IngredientDietService::class)->replace($done, ['keto'], IngredientDietService::SOURCE_OPERATOR);

    IngredientAssistant::fake(fn (): array => ['diets' => ['vegan', 'vegetarian'], 'diets_reason' => null]);

    $this->artisan('ingredients:fill-diets', ['--org' => (string) $this->a->organisation->getKey()])->assertSuccessful();

    expect(app(IngredientDietService::class)->codesFor($empty))->toEqualCanonicalizing(['vegan', 'vegetarian'])
        ->and($empty->refresh()->diets_assessed_at)->not->toBeNull()
        ->and(app(IngredientDietService::class)->codesFor($done))->toBe(['keto']);
});
