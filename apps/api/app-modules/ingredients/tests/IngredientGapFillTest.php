<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Ingredients\Assistant\IngredientGapsAssistant;
use Healthy360\Ingredients\Assistant\NutritionMatchAssistant;
use Healthy360\Ingredients\Jobs\FillIngredientGaps;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Models\IngredientCategory;
use Healthy360\Ingredients\Models\IngredientDietClassification;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Recipes\Tests\Fixtures\RecipeWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Laravel\Ai\Prompts\AgentPrompt;
use Tests\Support\NutritionReferenceFixture;

/*
|--------------------------------------------------------------------------
| The blanks of an import, filled in groups and matched by reference
|--------------------------------------------------------------------------
|
| What has to hold: only blanks are filled; an answer reaches the row it names
| and no other; and nutrition and allergens stay suggestions — nothing a recipe
| could publish on — until a person confirms them.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
    Cache::flush();
    Http::preventStrayRequests();
    config(['ai.providers.openai.key' => 'test-key', 'services.usda_fdc.key' => 'test-key']);

    foreach (['milk', 'gluten'] as $code) {
        RecipeWorld::allergen($code);
    }

    $dairy = IngredientCategory::factory()->platform()->create(['code' => 'gap-dairy']);
    IngredientCategory::factory()->platform()->create(['code' => 'gap-dairy-milk', 'parent_id' => $dairy->id]);

    $this->a = RecipeWorld::kitchen('gap-a@kitchen.test', ['catalogue.view_organisation', 'catalogue.manage_organisation']);
    $this->headers = RecipeWorld::headers($this->a) + ['Accept' => 'application/json'];
    $this->actingAs($this->a->user);
});

/** @return array<string, mixed> */
function gapAnswer(string $reference, array $overrides = []): array
{
    return $overrides + [
        'reference' => $reference, 'name_ar' => 'حليب', 'category_code' => 'gap-dairy', 'subcategory_code' => 'gap-dairy-milk',
        'grams_per_unit' => 1030, 'usda_query' => 'milk, whole', 'allergens' => [['code' => 'milk', 'containment' => 'contains']],
        'allergens_reason' => 'It is milk.', 'diets' => ['vegetarian', 'dairy_free', 'gluten_free'],
    ];
}

/** USDA's listing and its full records, both answering one usable food and one that lacks its sugars. */
function fakeGapUsda(): void
{
    $listed = static function (array $food): array {
        $food['foodNutrients'] = array_map(static fn (array $entry): array => ['nutrientNumber' => $entry['nutrient']['number'], 'unitName' => strtoupper($entry['nutrient']['unitName']), 'value' => $entry['amount']], $food['foodNutrients']);

        return $food;
    };
    $short = NutritionReferenceFixture::food(1);
    unset($short['foodNutrients'][5]);
    Http::fake([
        'api.nal.usda.gov/fdc/v1/foods/search' => Http::response(['foods' => [$listed($short), $listed(NutritionReferenceFixture::food())]]),
        'api.nal.usda.gov/fdc/v1/foods' => Http::response([NutritionReferenceFixture::food()]),
        'api.nal.usda.gov/fdc/v1/food/*' => Http::response(NutritionReferenceFixture::food()),
    ]);
}

/** @param list<list<string|int|float|null>> $rows */
function gapImport(array $rows): array
{
    return test()->post('/api/v1/catalogue/ingredients/imports', ['file' => xlsxUpload($rows)], test()->headers)->assertOk()->json('data');
}

function gapRow(string $name): Ingredient
{
    return Ingredient::withoutTenancy()->where('name_en', $name)->sole();
}

it('fills the blanks of an import by reference, suggests nutrition and allergens, and lands them on a yes', function (): void {
    fakeGapUsda();
    // Answered out of order, with one reference nobody asked about.
    IngredientGapsAssistant::fake([['ingredients' => [
        gapAnswer('ING-002', ['name_ar' => 'طحين', 'category_code' => null, 'subcategory_code' => null, 'grams_per_unit' => 5, 'allergens' => [['code' => 'gluten', 'containment' => 'contains'], ['code' => 'made_up', 'containment' => 'contains']], 'diets' => ['vegan', 'gluten_free']]),
        gapAnswer('ING-999'),
        gapAnswer('ING-001'),
        gapAnswer('ING-001', ['name_ar' => 'ثانٍ']),
    ]]])->preventStrayPrompts();
    NutritionMatchAssistant::fake([['matches' => [['reference' => 'ING-001', 'number' => 0], ['reference' => 'ING-002', 'number' => 7]]]])->preventStrayPrompts();

    $data = gapImport([
        ['Name (EN)', 'Name (AR)', 'Unit', 'Fat (g/100 g)'],
        ['Gap milk', null, 'l', 3.5],
        ['Gap flour', 'دقيق', 'kg', null],
    ]);

    expect($data['ai_queued'])->toBe(2)->and($data['incomplete'])->toBe(2);
    IngredientGapsAssistant::assertPrompted(fn (AgentPrompt $prompt): bool => $prompt->prompt === "ING-001 | Gap milk | l\nING-002 | Gap flour | kg");

    $milk = gapRow('Gap milk');
    $flour = gapRow('Gap flour');

    expect($milk->name_ar)->toBe('حليب')
        ->and(IngredientCategory::withoutTenancy()->whereKey($milk->ingredient_category_id)->value('code'))->toBe('gap-dairy')
        ->and(IngredientCategory::withoutTenancy()->whereKey($milk->ingredient_subcategory_id)->value('code'))->toBe('gap-dairy-milk')
        ->and($milk->grams_per_unit)->toBe('1030.0000')
        ->and($milk->ai_fill)->toEqual(['status' => 'done', 'fields' => ['name_ar', 'category', 'grams_per_unit', 'diets']])
        ->and($milk->pending_nutrition['suggestion']['ref'])->toBe('usda:12345')
        ->and($milk->pending_allergens['suggestion'])->toEqual(['allergens' => [['allergen_code' => 'milk', 'containment' => 'contains']], 'reason' => 'It is milk.'])
        ->and($milk->nutrition_per_100g['amounts'])->toHaveCount(1)
        // A typed name stays; an off-list number, code and mass are dropped.
        ->and($flour->name_ar)->toBe('دقيق')
        ->and($flour->grams_per_unit)->toBeNull()
        ->and($flour->pending_nutrition)->toBe(['suggestion' => null])
        ->and($flour->pending_allergens['suggestion']['allergens'])->toEqual([['allergen_code' => 'gluten', 'containment' => 'contains']])
        // A suggestion is not an answer: nothing is mapped and nothing is verified.
        ->and(IngredientAllergen::withoutTenancy()->count())->toBe(0)
        ->and($milk->verification_status->value)->toBe('unverified')
        ->and(IngredientDietClassification::query()->where('ingredient_id', $milk->id)->pluck('source')->unique()->all())->toBe(['ai']);

    // The free-from diet its own allergen contradicts was dropped.
    $this->get('/api/v1/catalogue/ingredients/'.$milk->id, $this->headers)->assertJsonPath('data.ingredient.diet_classifications', ['vegetarian', 'gluten_free']);

    $confirm = fn (int $version): string => $this->postJson('/api/v1/catalogue/ingredients/confirm-suggestions', ['ingredients' => [['id' => $milk->id, 'lock_version' => $version]]], $this->headers)
        ->assertOk()->json('data.results.0.outcome');

    expect($confirm($milk->lock_version - 1))->toBe('changed')
        ->and($confirm($milk->lock_version))->toBe('confirmed');

    $milk->refresh();
    $figures = array_column($milk->nutrition_per_100g['amounts'], 'value', 'nutrient_id');

    expect($milk->pending_nutrition)->toBeNull()
        ->and($milk->pending_allergens)->toBeNull()
        ->and($milk->allergen_review_required)->toBeFalse()
        ->and($milk->allergens_reviewed_by)->toBe($this->a->user->id)
        ->and($milk->nutrition_estimated)->toBeTrue()
        // The kitchen's own figure over USDA's 2 g; the rest is USDA's.
        ->and($figures['fat'])->toEqual(3.5)
        ->and($figures['protein'])->toEqual(10)
        ->and(IngredientAllergen::withoutTenancy()->where('ingredient_id', $milk->id)->sole()->verification_status->value)->toBe('verified')
        ->and($confirm($milk->lock_version))->toBe('failed');
});

it('asks once more for a row the model left out, then leaves it to a person', function (): void {
    fakeGapUsda();
    IngredientGapsAssistant::fake([['ingredients' => []], ['ingredients' => []]])->preventStrayPrompts();

    gapImport([['Name (EN)', 'Unit'], ['Gap silent', 'kg']]);

    expect(gapRow('Gap silent')->ai_fill)->toEqual(['status' => 'failed', 'fields' => []])
        ->and(gapRow('Gap silent')->pending_allergens)->toBe(['suggestion' => null]);

    // And again when asked to.
    IngredientGapsAssistant::fake([['ingredients' => [gapAnswer('ING-001', ['allergens' => []])]]]);
    NutritionMatchAssistant::fake([['matches' => [['reference' => 'ING-001', 'number' => 0]]]]);
    $this->postJson('/api/v1/catalogue/ingredients/fill-gaps', [], $this->headers)->assertOk()->assertJsonPath('data.queued', 1);

    $row = gapRow('Gap silent');
    expect($row->ai_fill['status'])->toBe('done')->and($row->pending_allergens['suggestion']['allergens'])->toBe([]);

    // "None" confirmed is an answer of its own.
    $this->postJson('/api/v1/catalogue/ingredients/confirm-suggestions', ['ingredients' => [['id' => $row->id, 'lock_version' => $row->lock_version]]], $this->headers)
        ->assertJsonPath('data.results.0.outcome', 'confirmed');
    expect($row->refresh()->verification_status->value)->toBe('verified');
});

it('sends a large import in groups of twenty-five', function (): void {
    Queue::fake();
    $data = gapImport([['Name (EN)', 'Unit'], ...array_map(fn (int $n): array => ["Gap row {$n}", 'kg'], range(1, 60))]);

    expect($data['ai_queued'])->toBe(60);
    Queue::assertPushed(FillIngredientGaps::class, 3);
});

it('keeps an edit made while the assistant was thinking, and the mark off what a person changed', function (): void {
    fakeGapUsda();
    IngredientGapsAssistant::fake(function (): array {
        Ingredient::withoutTenancy()->where('name_en', 'Gap edited')->update(['name_ar' => 'اسمي']);

        return ['ingredients' => [gapAnswer('ING-001')]];
    });
    NutritionMatchAssistant::fake([['matches' => []]]);
    gapImport([['Name (EN)', 'Unit'], ['Gap edited', 'l']]);
    $row = gapRow('Gap edited');

    expect($row->name_ar)->toBe('اسمي')->and($row->ai_fill['fields'])->toBe(['category', 'grams_per_unit', 'diets']);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$row->id, ['grams_per_unit' => 1025], $this->headers + ['If-Match' => '"'.$row->lock_version.'"'])->assertOk()
        ->assertJsonPath('data.ingredient.ai_fill.fields', ['category', 'diets']);
});

it('leaves another kitchen\'s rows alone', function (): void {
    $other = RecipeWorld::kitchen('gap-b@kitchen.test', ['catalogue.view_organisation', 'catalogue.manage_organisation']);
    $theirs = Ingredient::factory()->create(['organisation_id' => $other->organisation->getKey(), 'pending_allergens' => ['suggestion' => ['allergens' => [], 'reason' => null]]]);

    $this->postJson('/api/v1/catalogue/ingredients/confirm-suggestions', ['ingredients' => [['id' => $theirs->id, 'lock_version' => 0]]], $this->headers)
        ->assertOk()->assertJsonPath('data.results.0.outcome', 'failed');
    expect($theirs->refresh()->pending_allergens)->not->toBeNull();
});
