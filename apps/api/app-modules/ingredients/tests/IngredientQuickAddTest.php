<?php

declare(strict_types=1);

use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAlias;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Models\IngredientCategory;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\SeedDatabaseOnce;
use Tests\Support\NutritionReferenceFixture;

/*
|--------------------------------------------------------------------------
| What a new food ingredient must arrive with
|--------------------------------------------------------------------------
|
| Its nutrition — a confirmed USDA food, or eight typed figures where 0 is an
| answer — and an allergen answer, where "none" is one that has to be said.
| The form, the recipe editor's quick add and the Excel import all create
| through this one rule. Packaging has neither.
|
| Needs `CatalogueApiTest.php` loaded for `catalogueTenant()`: run both paths
| with `--filter=IngredientQuickAddTest`.
|
*/

pest()->use(SeedDatabaseOnce::class);

const TYPED_NUTRITION = ['energy' => 320, 'protein' => 0.5, 'carbohydrate' => 79, 'fat' => 1, 'fibre' => 0, 'sugars' => 0, 'saturated_fat' => 0, 'sodium' => 5];

beforeEach(function (): void {
    Cache::flush();
    Http::preventStrayRequests();
    $this->selection = NutritionReferenceFixture::selection();
    $this->a = catalogueTenant('quick-a@kitchen.test');
    $this->actingAs($this->a->user);
});

/** @param array<string, mixed> $extra */
function quickAdd(object $tenant, string $name, array $extra = []): TestResponse
{
    return test()->postJson('/api/v1/catalogue/ingredients', ['name_en' => $name, 'default_unit_id' => gramsId()] + $extra, catalogueHeaders($tenant));
}

it('creates a row from typed figures and declared allergens, as a declaration with no source', function (): void {
    $created = quickAdd($this->a, 'Quickadd mastic', [
        'nutrition_typed' => TYPED_NUTRITION,
        'allergens' => [['allergen_code' => 'milk', 'containment' => 'contains'], ['allergen_code' => 'sesame', 'containment' => 'may_contain']],
    ])->assertCreated()
        ->assertJsonPath('data.ingredient.nutrition_estimated', false)
        ->assertJsonPath('data.ingredient.nutrition_source', null)
        ->assertJsonPath('data.ingredient.pending_nutrition', null)
        ->assertJsonCount(8, 'data.ingredient.nutrition_per_100g.amounts');

    $rows = IngredientAllergen::withoutTenancy()->where('ingredient_id', $created->json('data.ingredient.id'))->orderBy('allergen_code')->get();

    expect($rows->pluck('allergen_code')->all())->toBe(['milk', 'sesame'])
        ->and($rows->pluck('verification_status')->map->value->unique()->all())->toBe(['verified']);
});

it('records "none" as an answer', function (): void {
    quickAdd($this->a, 'Quickadd sumac', $this->selection + ['confirm_no_allergens' => true])
        ->assertCreated()
        ->assertJsonPath('data.ingredient.nutrition_source.ref', 'usda:12345')
        ->assertJsonPath('data.ingredient.verification_status', 'verified');
});

it('refuses a food row without its nutrition or without an allergen answer, and creates nothing', function (array $payload): void {
    quickAdd($this->a, 'Quickadd gap', $payload)->assertStatus(422)->assertJsonPath('error.code', 'validation.failed');

    expect(Ingredient::withoutTenancy()->where('name_en', 'Quickadd gap')->exists())->toBeFalse();
})->with([
    'no nutrition' => [['confirm_no_allergens' => true]],
    'the old pending way in' => [['nutrition_pending' => true, 'confirm_no_allergens' => true]],
    'one figure blank' => [['nutrition_typed' => ['fat' => null] + TYPED_NUTRITION, 'confirm_no_allergens' => true]],
    'one figure missing' => [['nutrition_typed' => array_diff_key(TYPED_NUTRITION, ['sodium' => 0]), 'confirm_no_allergens' => true]],
    'more fat than food' => [['nutrition_typed' => ['fat' => 101] + TYPED_NUTRITION, 'confirm_no_allergens' => true]],
    'no allergen answer' => [['nutrition_typed' => TYPED_NUTRITION]],
    'an empty allergen list' => [['nutrition_typed' => TYPED_NUTRITION, 'allergens' => []]],
    'none said as false' => [['nutrition_typed' => TYPED_NUTRITION, 'confirm_no_allergens' => false]],
    'an unknown class' => [['nutrition_typed' => TYPED_NUTRITION, 'allergens' => [['allergen_code' => 'glitter', 'containment' => 'contains']]]],
    'both answers at once' => [['nutrition_typed' => TYPED_NUTRITION, 'confirm_no_allergens' => true, 'allergens' => [['allergen_code' => 'milk', 'containment' => 'contains']]]],
]);

it('asks packaging for neither, and takes neither', function (): void {
    $packaging = ['ingredient_category_id' => IngredientCategory::withoutTenancy()->where('code', 'packaging-disposables')->sole()->getKey()];

    quickAdd($this->a, 'Quickadd box', $packaging)->assertCreated();
    quickAdd($this->a, 'Quickadd lid', $packaging + ['nutrition_typed' => TYPED_NUTRITION])->assertStatus(422);
    quickAdd($this->a, 'Quickadd cup', $packaging + ['confirm_no_allergens' => true])->assertStatus(422);
});

it('refuses a name the kitchen already sees — English, Arabic or alias — and creates nothing', function (): void {
    Ingredient::factory()->create(['organisation_id' => $this->a->organisation->id, 'name_en' => 'Quickadd zaatar']);
    Ingredient::factory()->platform()->create(['name_en' => 'Quickadd thyme mix', 'name_ar' => 'quickadd zahtar']);
    $aliased = Ingredient::factory()->platform()->create(['name_en' => 'Quickadd hyssop']);
    IngredientAlias::factory()->create(['ingredient_id' => $aliased->id, 'alias' => 'Quickadd wild thyme']);

    foreach (['Quickadd ZAATAR', 'quickadd zahtar', 'Quickadd wild thyme'] as $name) {
        quickAdd($this->a, $name, ['nutrition_typed' => TYPED_NUTRITION, 'confirm_no_allergens' => true])
            ->assertStatus(422)
            ->assertJsonStructure(['error' => ['details' => ['fields' => ['name_en']]]]);
    }

    expect(Ingredient::withoutTenancy()->where('organisation_id', $this->a->organisation->id)->where('name_en', 'ilike', 'quickadd%')->count())->toBe(1);
});

it('completes a row added before the rule, from typed figures', function (): void {
    $old = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->id, 'name_en' => 'Quickadd urfa', 'pending_nutrition' => ['suggestion' => null]]);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$old->id, ['nutrition_typed' => TYPED_NUTRITION], catalogueHeaders($this->a) + ['If-Match' => '"'.$old->lock_version.'"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.pending_nutrition', null)
        ->assertJsonPath('data.ingredient.nutrition_per_100g.amounts.0.value', 320);
});
