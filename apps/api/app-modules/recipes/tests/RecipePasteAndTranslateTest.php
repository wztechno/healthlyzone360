<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAlias;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Recipes\Assistant\RecipeStepTranslator;
use Healthy360\Recipes\Assistant\RecipeTextReader;
use Healthy360\Recipes\Tests\Fixtures\RecipeWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Illuminate\Testing\TestResponse;

function pasteRequest(object $kitchen, string $path, array $body): TestResponse
{
    return test()->actingAs($kitchen->user)
        ->postJson('/api/v1/catalogue/recipes/'.$path, $body, RecipeWorld::headers($kitchen));
}

/** @return array<string, mixed> */
function pastedLine(array $overrides = []): array
{
    return $overrides + ['source' => '600 g corn starch', 'quantity' => 600, 'unit' => 'g', 'name_en' => 'Corn starch', 'name_ar' => 'نشاء', 'ingredient' => null];
}

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
    $this->kitchen = RecipeWorld::kitchen('paste@recipes.test');
    // In name order, which is the order they are numbered in: 0 Cornstarch, 1 Milk.
    $this->starch = Ingredient::factory()->create(['organisation_id' => $this->kitchen->organisation->getKey(), 'name_en' => 'Cornstarch', 'name_ar' => 'نشاء الذرة']);
    $this->milk = Ingredient::factory()->create(['organisation_id' => $this->kitchen->organisation->getKey(), 'name_en' => 'Milk', 'name_ar' => 'حليب']);
});

it('reads a pasted recipe and matches it to the kitchen’s ingredients, writing nothing', function (): void {
    RecipeTextReader::fake([['lines' => [
        pastedLine(['ingredient' => 0]),
        pastedLine(['source' => '٨ ل حليب', 'quantity' => 8, 'unit' => 'l', 'name_en' => 'Milk', 'name_ar' => 'حليب', 'ingredient' => 1]),
        pastedLine(['source' => '2 g mastic', 'quantity' => 2, 'name_en' => 'Mastic', 'name_ar' => 'مستكة']),
    ]]])->preventStrayPrompts();
    $before = Ingredient::withoutTenancy()->count();

    pasteRequest($this->kitchen, 'read-text', ['text' => "- 600 g  corn starch\n٨ ل حليب\n2 g mastic"])
        ->assertOk()
        ->assertJsonPath('data.available', true)
        ->assertJsonPath('data.lines.0.ingredient_id', (string) $this->starch->getKey())
        ->assertJsonPath('data.lines.0.quantity', 600)
        ->assertJsonPath('data.lines.1.ingredient_id', (string) $this->milk->getKey())
        ->assertJsonPath('data.lines.1.unit', 'l')
        ->assertJsonPath('data.lines.2.ingredient_id', null)
        ->assertJsonPath('data.lines.2.name_ar', 'مستكة');

    expect(Ingredient::withoutTenancy()->count())->toBe($before);
});

it('drops what the text does not say and nulls what it cannot use', function (): void {
    RecipeTextReader::fake([['lines' => [
        pastedLine(['source' => '1 kg gold']),
        pastedLine(['quantity' => -1, 'unit' => 'handful', 'name_ar' => 'Starch', 'ingredient' => 99]),
    ]]]);

    pasteRequest($this->kitchen, 'read-text', ['text' => '600 g corn starch'])->assertOk()
        ->assertJsonCount(1, 'data.lines')
        ->assertJsonPath('data.lines.0.quantity', null)
        ->assertJsonPath('data.lines.0.unit', null)
        ->assertJsonPath('data.lines.0.name_ar', null)
        ->assertJsonPath('data.lines.0.ingredient_id', null);
});

it('matches an exact name or alias even when the assistant did not', function (): void {
    IngredientAlias::factory()->create(['ingredient_id' => $this->starch->getKey(), 'alias' => 'Corn  Starch']);
    RecipeTextReader::fake([['lines' => [pastedLine(['ingredient' => 1])]]]);

    pasteRequest($this->kitchen, 'read-text', ['text' => '600 g corn starch'])->assertOk()
        ->assertJsonPath('data.lines.0.ingredient_id', (string) $this->starch->getKey());
});

it('never offers another kitchen’s ingredient', function (): void {
    $other = RecipeWorld::kitchen('other@recipes.test');
    Ingredient::factory()->create(['organisation_id' => $other->organisation->getKey(), 'name_en' => 'Secret spice']);
    RecipeTextReader::fake(function (string $prompt, $attachments, $provider, $model) {
        return ['lines' => [pastedLine(['source' => '1 kg secret spice', 'name_en' => 'Secret spice', 'name_ar' => null, 'ingredient' => 2])]];
    });

    pasteRequest($this->kitchen, 'read-text', ['text' => '1 kg secret spice'])->assertOk()
        ->assertJsonPath('data.lines.0.ingredient_id', null);
});

it('says so when the assistant is down, which is not an empty recipe', function (): void {
    RecipeTextReader::fake(fn () => throw new RuntimeException('provider down'));
    RecipeStepTranslator::fake(fn () => throw new RuntimeException('provider down'));

    pasteRequest($this->kitchen, 'read-text', ['text' => '600 g corn starch'])->assertOk()
        ->assertJsonPath('data.available', false)->assertJsonPath('data.lines', []);
    pasteRequest($this->kitchen, 'translate-steps', ['steps' => [['to' => 'ar', 'text' => 'Stir.']]])->assertOk()
        ->assertJsonPath('data.available', false)->assertJsonPath('data.texts', [null]);
});

it('translates each step in the order sent and drops an answer in the wrong script', function (): void {
    RecipeStepTranslator::fake([['steps' => [
        ['number' => 1, 'text' => 'Stir until thick.'],
        ['number' => 0, 'text' => 'سخّن الحليب.'],
        ['number' => 2, 'text' => 'Take off the heat.'],
        ['number' => 9, 'text' => 'Extra'],
    ]]])->preventStrayPrompts();

    pasteRequest($this->kitchen, 'translate-steps', ['steps' => [
        ['to' => 'ar', 'text' => 'Heat the milk.'],
        ['to' => 'en', 'text' => 'حرّك حتى يكثف.'],
        ['to' => 'ar', 'text' => 'Take off the heat.'],
    ]])->assertOk()
        ->assertJsonPath('data.available', true)
        ->assertJsonPath('data.texts', ['سخّن الحليب.', 'Stir until thick.', null]);
});

it('refuses a caller who cannot write recipes, and an empty paste', function (): void {
    $viewer = RecipeWorld::kitchen('viewer@recipes.test', ['recipe.view_organisation']);

    pasteRequest($viewer, 'read-text', ['text' => '600 g corn starch'])->assertForbidden();
    pasteRequest($viewer, 'translate-steps', ['steps' => [['to' => 'ar', 'text' => 'Stir.']]])->assertForbidden();
    pasteRequest($this->kitchen, 'read-text', ['text' => ''])->assertUnprocessable();
    pasteRequest($this->kitchen, 'translate-steps', ['steps' => []])->assertUnprocessable();
});
