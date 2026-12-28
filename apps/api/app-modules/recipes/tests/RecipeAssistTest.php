<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Recipes\Assistant\RecipeAssistant;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Recipes\Tests\Fixtures\RecipeWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Illuminate\Testing\TestResponse;

/** @return array<string, mixed> */
function recipeAssistAnswer(array $overrides = []): array
{
    return $overrides + [
        'name_ar' => 'مهلبية بماء الزهر',
        'category' => 'dessert',
        'description_en' => 'Milk pudding scented with orange blossom.',
        'description_ar' => 'حلوى الحليب بماء الزهر.',
    ];
}

function recipeAssist(object $kitchen, array $body = ['name_en' => 'Muhallabia']): TestResponse
{
    return test()->actingAs($kitchen->user)
        ->postJson('/api/v1/catalogue/recipes/assist', $body, RecipeWorld::headers($kitchen));
}

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
    $this->kitchen = RecipeWorld::kitchen('assist@recipes.test');
});

it('suggests the words of a recipe from its name and ingredients, and writes nothing', function (): void {
    RecipeAssistant::fake([recipeAssistAnswer()])->preventStrayPrompts();
    $before = Recipe::withoutTenancy()->count();

    recipeAssist($this->kitchen, ['name_en' => 'Muhallabia', 'ingredients' => ['Fresh milk', 'Cornstarch']])
        ->assertOk()
        ->assertExactJsonStructure(['data' => ['available', 'name_ar', 'category', 'description_en', 'description_ar'], 'meta'])
        ->assertJsonPath('data.available', true)
        ->assertJsonPath('data.name_ar', 'مهلبية بماء الزهر')
        ->assertJsonPath('data.category', 'dessert')
        ->assertJsonPath('data.description_en', 'Milk pudding scented with orange blossom.');

    expect(Recipe::withoutTenancy()->count())->toBe($before);
});

it('drops a category that does not exist and Arabic that is not Arabic', function (): void {
    RecipeAssistant::fake([recipeAssistAnswer(['category' => 'preparation', 'name_ar' => 'Muhallabia', 'description_ar' => ' '])]);

    recipeAssist($this->kitchen)->assertOk()
        ->assertJsonPath('data.category', null)
        ->assertJsonPath('data.name_ar', null)
        ->assertJsonPath('data.description_ar', null);
});

it('answers quietly when the assistant is down', function (): void {
    RecipeAssistant::fake(fn () => throw new RuntimeException('provider down'));

    recipeAssist($this->kitchen)->assertOk()
        ->assertJsonPath('data.available', false)
        ->assertJsonPath('data.name_ar', null);
});

it('refuses a caller who cannot write recipes', function (): void {
    RecipeAssistant::fake([recipeAssistAnswer()]);

    recipeAssist(RecipeWorld::kitchen('viewer@recipes.test', ['recipe.view_organisation']))->assertForbidden();
});
