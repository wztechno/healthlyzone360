<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Recipes\Models\RecipeVersionStep;
use Healthy360\Recipes\Tests\Fixtures\RecipeWorld;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| A cooking step's photo, and a new recipe's waste
|--------------------------------------------------------------------------
|
| The steps of a version are deleted and written again on every save, so a photo
| cannot belong to a step row: it is uploaded on its own and the step names it.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
    Storage::fake('local');

    $this->kitchen = RecipeWorld::kitchen('steps@recipes.test');
    $this->headers = RecipeWorld::headers($this->kitchen);
    $this->actingAs($this->kitchen->user);

    $this->recipeId = $this->postJson('/api/v1/catalogue/recipes', ['name_en' => 'Muhallabia'], $this->headers)
        ->assertCreated()
        ->json('data.recipe.id');
    $this->base = "/api/v1/catalogue/recipes/{$this->recipeId}/versions/1";
});

/** A real 1×1 PNG — the API container has no GD, so `fake()->image()` cannot draw one. */
function stepPhotoPng(): UploadedFile
{
    return UploadedFile::fake()->createWithContent(
        'step.png',
        (string) base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', true),
    );
}

it('keeps a step’s photo through a second save and into the next version', function (): void {
    $photo = $this->post('/api/v1/catalogue/recipe-step-photos', ['photo' => stepPhotoPng()], $this->headers)
        ->assertOk()
        ->json('data.photo');

    $steps = [
        ['instruction_en' => 'Dissolve the cornstarch', 'minutes' => 5, 'photo_id' => $photo['id']],
        ['instruction_en' => 'Heat the milk'],
    ];

    $this->putJson($this->base.'/steps', ['steps' => $steps], $this->headers + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.steps.0.photo_id', $photo['id'])
        ->assertJsonPath('data.steps.0.photo_url', $photo['url'])
        ->assertJsonPath('data.steps.1.photo_id', null)
        ->assertJsonPath('data.steps.1.photo_url', null);

    // Replaced wholesale: the rows are new, the picture is the same one.
    $this->putJson($this->base.'/steps', ['steps' => array_reverse($steps)], $this->headers + ['If-Match' => '"1"'])
        ->assertOk()
        ->assertJsonPath('data.steps.1.photo_url', $photo['url']);

    $this->get($photo['url'])->assertOk();
    expect(RecipeVersionStep::withoutTenancy()->whereNotNull('photo_id')->count())->toBe(1);
});

it('refuses a photo that is not this kitchen’s own step photo', function (): void {
    $recipePhoto = $this->post("/api/v1/catalogue/recipes/{$this->recipeId}/photo", ['photo' => stepPhotoPng()], $this->headers)
        ->assertOk()
        ->json('data.photo.id');

    $other = RecipeWorld::kitchen('other-steps@recipes.test');
    $this->actingAs($other->user);
    $foreign = $this->post('/api/v1/catalogue/recipe-step-photos', ['photo' => stepPhotoPng()], RecipeWorld::headers($other))
        ->assertOk()
        ->json('data.photo.id');
    $this->actingAs($this->kitchen->user);

    foreach ([$recipePhoto, $foreign] as $photoId) {
        $this->putJson(
            $this->base.'/steps',
            ['steps' => [['instruction_en' => 'Stir', 'photo_id' => $photoId]]],
            $this->headers + ['If-Match' => '"0"'],
        )->assertStatus(422);
    }
});

it('starts a new recipe with no percentage on top of what its yield already says was lost', function (): void {
    $this->getJson($this->base, $this->headers)
        ->assertOk()
        ->assertJsonPath('data.version.waste_coefficient_percent', '0.00');
});
