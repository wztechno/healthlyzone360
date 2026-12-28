<?php

declare(strict_types=1);

use App\Models\User;
use Healthy360\AccessControl\Models\MembershipRole;
use Healthy360\AccessControl\Models\Permission;
use Healthy360\AccessControl\Models\Role;
use Healthy360\AccessControl\Models\RolePermission;
use Healthy360\Audit\Models\AuditLog;
use Healthy360\Catalogues\Models\RecordPhoto;
use Healthy360\Identity\Models\UserProfile;
use Healthy360\Ingredients\Contracts\IngredientUsageRegistry;
use Healthy360\Ingredients\Enums\IngredientStatus;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAlias;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Models\IngredientCategory;
use Healthy360\Ingredients\Nutrition\NutritionReferenceService;
use Healthy360\Organisations\Models\Organisation;
use Healthy360\Organisations\Models\OrganisationMembership;
use Healthy360\Organisations\Models\OrganisationType;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\SeedDatabaseOnce;
use Tests\Support\NutritionReferenceFixture;

/*
|--------------------------------------------------------------------------
| The ingredient catalogue over HTTP — the K1.1 gate
|--------------------------------------------------------------------------
|
| Two tenants and the platform library exist in every test. What has to hold:
| a kitchen sees its own rows and the platform's and nobody else's; it may
| write only its own; every write is optimistically locked; every mutation is
| audited; and the pagination survives being walked while rows exist beyond
| one page.
|
*/

/**
 * A kitchen organisation built on the seeded reference data.
 *
 * Not `Organisation::factory()` unadorned: that factory invents a country, a
 * currency and a language, and inventing an ISO code on top of the 249 the
 * seeder already wrote is a primary-key collision waiting to happen.
 */
function catalogueOrganisation(): Organisation
{
    return Organisation::factory()->create([
        'organisation_type_id' => OrganisationType::query()->where('code', 'kitchen')->sole()->getKey(),
        'country_code' => 'LB',
        'default_currency_code' => 'USD',
        'default_language_code' => 'en',
    ]);
}

/**
 * A tenant with a user who holds the catalogue permissions.
 */
function catalogueTenant(string $email): object
{
    $organisation = catalogueOrganisation();
    $user = User::factory()->create(['email' => $email]);

    $membership = OrganisationMembership::factory()->create([
        'organisation_id' => $organisation->getKey(),
        'user_id' => $user->getKey(),
    ]);

    $role = Role::factory()->create(['organisation_id' => $organisation->getKey()]);

    foreach (['catalogue.view_organisation', 'catalogue.manage_organisation'] as $code) {
        RolePermission::factory()->create([
            'organisation_id' => $organisation->getKey(),
            'role_id' => $role->getKey(),
            'permission_id' => Permission::query()->where('code', $code)->sole()->getKey(),
        ]);
    }

    MembershipRole::factory()->create([
        'organisation_id' => $organisation->getKey(),
        'membership_id' => $membership->getKey(),
        'role_id' => $role->getKey(),
    ]);

    return (object) compact('organisation', 'user');
}

/**
 * The platform operator: same catalogue permissions, an organisation whose
 * *type* is `platform_operator`.
 *
 * The type is what the write guard reads, not the permission — a tenant that
 * somehow held `catalogue.manage_organisation` on a bespoke role still is not
 * the platform, and must not be able to rewrite the library every kitchen
 * inherits.
 */
function platformCatalogueOperator(string $email): object
{
    $organisation = Organisation::factory()->create([
        'organisation_type_id' => OrganisationType::query()->where('code', 'platform_operator')->sole()->getKey(),
        'country_code' => 'LB',
        'default_currency_code' => 'USD',
        'default_language_code' => 'en',
    ]);

    $user = User::factory()->create(['email' => $email]);

    $membership = OrganisationMembership::factory()->create([
        'organisation_id' => $organisation->getKey(),
        'user_id' => $user->getKey(),
    ]);

    $role = Role::factory()->create(['organisation_id' => $organisation->getKey()]);

    foreach (['catalogue.view_organisation', 'catalogue.manage_organisation'] as $code) {
        RolePermission::factory()->create([
            'organisation_id' => $organisation->getKey(),
            'role_id' => $role->getKey(),
            'permission_id' => Permission::query()->where('code', $code)->sole()->getKey(),
        ]);
    }

    MembershipRole::factory()->create([
        'organisation_id' => $organisation->getKey(),
        'membership_id' => $membership->getKey(),
        'role_id' => $role->getKey(),
    ]);

    return (object) compact('organisation', 'user');
}

/**
 * @return array<string, string>
 */
function catalogueHeaders(object $tenant): array
{
    return firstPartyHeaders() + ['X-Organisation-Id' => (string) $tenant->organisation->getKey()];
}

function gramsId(): string
{
    return (string) MeasurementUnit::query()->where('code', 'g')->sole()->getKey();
}

pest()->use(SeedDatabaseOnce::class);

beforeEach(function (): void {
    $this->a = catalogueTenant('chef-a@kitchen.test');
    $this->b = catalogueTenant('chef-b@kitchen.test');
});

it('requires a reference on new food and refuses protected null fields', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $this->postJson('/api/v1/catalogue/ingredients', ['name_en' => 'No reference', 'default_unit_id' => gramsId()], $headers)
        ->assertStatus(422)->assertJsonPath('error.code', 'validation.failed');
    foreach (['nutrition_per_100g', 'nutrition_estimated', 'nutrition_note', 'nutrition_source'] as $field) {
        $this->postJson('/api/v1/catalogue/ingredients', ['name_en' => 'Null override', 'default_unit_id' => gramsId(), $field => null], $headers)
            ->assertStatus(422)->assertJsonPath('error.code', 'validation.failed');
    }
});

it('exempts packaging but requires nutrition when it becomes food', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $packagingId = IngredientCategory::withoutTenancy()->where('code', 'packaging-disposables')->sole()->getKey();
    $created = $this->postJson('/api/v1/catalogue/ingredients', ['name_en' => 'New food box', 'default_unit_id' => gramsId(), 'ingredient_category_id' => $packagingId], $headers)
        ->assertCreated()->assertJsonPath('data.ingredient.nutrition_per_100g', null);
    $url = '/api/v1/catalogue/ingredients/'.$created->json('data.ingredient.id');
    $this->patchJson($url, ['ingredient_category_id' => null], $headers + ['If-Match' => '"0"'])->assertStatus(422);
    $this->patchJson($url, ['ingredient_category_id' => null] + NutritionReferenceFixture::selection(), $headers + ['If-Match' => '"0"'])->assertOk();
});

it('numbers new packaging in the PKG- series and new food in the ING- series', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $root = IngredientCategory::withoutTenancy()->where('code', 'packaging-disposables')->sole()->getKey();
    $leaf = IngredientCategory::withoutTenancy()->where('code', 'like', 'packaging-disposables-%')->firstOrFail()->getKey();
    $next = fn (string $prefix): string => $this->getJson('/api/v1/catalogue/references/next?prefix='.$prefix, $headers)
        ->assertOk()->json('data.reference');

    // Filed at the root or at a leaf of the branch, packaging continues `PKG-` — and takes the
    // number the create form previewed.
    foreach ([$root, $leaf] as $category) {
        $preview = $next('PKG-');
        expect($preview)->toMatch('/^PKG-\d{3,}$/');

        $this->postJson('/api/v1/catalogue/ingredients', ['name_en' => 'Box '.$preview, 'default_unit_id' => gramsId(), 'ingredient_category_id' => $category], $headers)
            ->assertCreated()->assertJsonPath('data.ingredient.source_ref', $preview);
    }

    $preview = $next('ING-');
    expect($preview)->toMatch('/^ING-\d{3,}$/');
    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload(['name_en' => 'House sumac', 'default_unit_id' => gramsId()]), $headers)
        ->assertCreated()->assertJsonPath('data.ingredient.source_ref', $preview);
});

it('renumbers packaging a kitchen saved under ING- into its own PKG- series', function (): void {
    $packagingId = IngredientCategory::withoutTenancy()->where('code', 'packaging-disposables')->sole()->getKey();
    $row = fn (object $tenant, string $ref, ?string $category, string $at): Ingredient => Ingredient::factory()->create([
        'organisation_id' => $tenant->organisation->getKey(),
        'default_unit_id' => gramsId(),
        'ingredient_category_id' => $category,
        'source_ref' => $ref,
        'created_at' => $at,
    ]);
    $platformHighest = Ingredient::withoutTenancy()->whereNull('organisation_id')->where('source_ref', 'like', 'PKG-%')
        ->pluck('source_ref')->map(fn (string $ref): int => (int) substr($ref, 4))->max() ?? 0;
    $pkg = fn (int $n): string => 'PKG-'.str_pad((string) $n, 3, '0', STR_PAD_LEFT);

    $later = $row($this->a, 'ING-901', $packagingId, '2026-10-02 00:00:00');
    $earlier = $row($this->a, 'ING-900', $packagingId, '2026-10-01 00:00:00');
    $food = $row($this->a, 'ING-902', null, '2026-10-01 00:00:00');
    $alreadyRight = $row($this->a, $pkg($platformHighest + 1), $packagingId, '2026-09-01 00:00:00');
    $otherKitchen = $row($this->b, 'ING-903', $packagingId, '2026-10-01 00:00:00');

    $migration = require dirname(__DIR__).'/database/migrations/2026_10_19_000001_renumber_packaging_from_ing_to_pkg.php';
    $migration->up();
    $migration->up();

    $ref = fn (Ingredient $ingredient): ?string => Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('source_ref');

    // Oldest first, after the kitchen's own highest PKG-; each kitchen counts its own series.
    expect($ref($earlier))->toBe($pkg($platformHighest + 2))
        ->and($ref($later))->toBe($pkg($platformHighest + 3))
        ->and($ref($alreadyRight))->toBe($pkg($platformHighest + 1))
        ->and($ref($otherKitchen))->toBe($pkg($platformHighest + 1))
        ->and($ref($food))->toBe('ING-902');
});

it('stores packaging pack price, waste and capacity on create and edit', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $packagingId = IngredientCategory::withoutTenancy()->where('code', 'packaging-disposables')->sole()->getKey();
    $unit = fn (string $code): string => (string) MeasurementUnit::query()->where('code', $code)->sole()->getKey();

    $created = $this->postJson('/api/v1/catalogue/ingredients', [
        'name_en' => 'Kraft lid',
        'default_unit_id' => $unit('piece'),
        'purchase_unit_id' => $unit('kg'),
        'ingredient_category_id' => $packagingId,
        'purchase_price_amount' => 25.5,
        'purchase_price_currency' => 'USD',
        'waste_percent' => 3,
        'capacity_quantity' => 750,
        'capacity_unit_id' => $unit('g'),
    ], $headers)
        ->assertCreated()
        ->assertJsonPath('data.ingredient.purchase_price_amount', '25.500000')
        ->assertJsonPath('data.ingredient.purchase_price_currency', 'USD')
        ->assertJsonPath('data.ingredient.waste_percent', '3.00')
        ->assertJsonPath('data.ingredient.capacity_quantity', '750.0000')
        ->assertJsonPath('data.ingredient.capacity_unit_code', 'g');

    $url = '/api/v1/catalogue/ingredients/'.$created->json('data.ingredient.id');
    $this->patchJson($url, [
        'purchase_price_amount' => 30,
        'purchase_price_currency' => 'USD',
        'waste_percent' => 0,
        'capacity_quantity' => null,
        'capacity_unit_id' => null,
    ], $headers + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.purchase_price_amount', '30.000000')
        ->assertJsonPath('data.ingredient.waste_percent', '0.00')
        ->assertJsonPath('data.ingredient.capacity_quantity', null);

    // Half a pair, or a waste that is the whole pack, is a 422 rather than the database's 500.
    foreach ([
        ['purchase_price_amount' => 1],
        ['capacity_quantity' => 1],
        ['capacity_unit_id' => $unit('g')],
        ['waste_percent' => 100],
    ] as $invalid) {
        $this->patchJson($url, $invalid, $headers + ['If-Match' => '"1"'])
            ->assertStatus(422)->assertJsonPath('error.code', 'validation.failed');
    }
});

it('refuses a second food ingredient with a name the kitchen already sees, on create and on rename', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $own = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'name_en' => 'Twice sumac']);
    Ingredient::factory()->platform()->create(['name_en' => 'Twice library thyme']);
    $other = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'name_en' => 'Twice mahlab']);
    $packagingId = IngredientCategory::withoutTenancy()->where('code', 'packaging-disposables')->sole()->getKey();

    // Its own row and a shared-library row both count, whatever the letter case.
    foreach (['twice SUMAC', 'Twice library thyme'] as $name) {
        $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload(['name_en' => $name, 'default_unit_id' => gramsId()]), $headers)
            ->assertStatus(422)
            ->assertJsonPath('error.code', 'validation.failed')
            ->assertJsonStructure(['error' => ['details' => ['fields' => ['name_en']]]]);
    }
    expect(Ingredient::withoutTenancy()->where('organisation_id', $this->a->organisation->getKey())->where('name_en', 'ilike', 'twice%')->count())->toBe(2);

    // Packaging is not food: a box may share a food's name.
    $this->postJson('/api/v1/catalogue/ingredients', ['name_en' => 'Twice sumac', 'default_unit_id' => gramsId(), 'ingredient_category_id' => $packagingId], $headers)
        ->assertCreated();

    // A rename onto a taken name is refused; saving a row under its own name is not.
    $url = '/api/v1/catalogue/ingredients/'.$other->getKey();
    $this->patchJson($url, ['name_en' => 'Twice Sumac'], $headers + ['If-Match' => '"0"'])
        ->assertStatus(422)->assertJsonStructure(['error' => ['details' => ['fields' => ['name_en']]]]);
    $this->patchJson('/api/v1/catalogue/ingredients/'.$own->getKey(), ['name_en' => 'Twice sumac', 'name_ar' => 'سماق'], $headers + ['If-Match' => '"0"'])
        ->assertOk();
});

it('lets an edit leave the Arabic name blank, as create does', function (): void {
    $this->actingAs($this->a->user);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'name_ar' => 'ملح']);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), ['name_ar' => ''], catalogueHeaders($this->a) + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.name_ar', '');
});

it('rejects a USDA reference on a derived ingredient before fetching', function (): void {
    $this->actingAs($this->a->user);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'nutrition_derived_from_version_id' => (string) Str::uuid7()]);
    $selection = NutritionReferenceFixture::selection();
    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), $selection, catalogueHeaders($this->a) + ['If-Match' => '"0"'])->assertStatus(422);
    Http::assertNothingSent();
});

it('requires supplier evidence and detects mapping edits before confirmation', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId()]);
    $mapping = IngredientAllergen::factory()->create(['ingredient_id' => $ingredient->getKey(), 'organisation_id' => $this->a->organisation->getKey(), 'allergen_code' => 'milk', 'verification_status' => 'requires_supplier_confirmation', 'evidence' => 'Original supplier note']);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();
    $token = $this->getJson($url, $headers)->json('data.ingredient.allergen_review_token');
    $this->postJson($url.'/allergens/confirm', ['review_token' => $token, 'evidence' => 'Reviewed'], $headers)->assertStatus(422);
    $mapping->containment = 'may_contain';
    $mapping->save();
    $this->postJson($url.'/allergens/confirm', ['review_token' => $token, 'evidence' => 'Reviewed', 'supplier_evidence' => 'Supplier certificate'], $headers)->assertStatus(409);
    $token = $this->getJson($url, $headers)->json('data.ingredient.allergen_review_token');
    $this->postJson($url.'/allergens/confirm', ['review_token' => $token, 'evidence' => 'Reviewed', 'supplier_evidence' => 'Supplier certificate'], $headers)->assertOk();
    expect($mapping->refresh()->verification_status->value)->toBe('verified')
        ->and($mapping->evidence)->toBe('Original supplier note')
        ->and($mapping->reviewed_by)->toBe((string) $this->a->user->getKey());
});

it('cannot confirm another tenant or a platform baseline', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $foreign = Ingredient::factory()->create(['organisation_id' => $this->b->organisation->getKey(), 'default_unit_id' => gramsId()]);
    $this->postJson('/api/v1/catalogue/ingredients/'.$foreign->getKey().'/allergens/confirm', ['review_token' => str_repeat('a', 64), 'evidence' => 'Reviewed'], $headers)->assertNotFound();
    $platform = Ingredient::factory()->platform()->create(['default_unit_id' => gramsId()]);
    $mapping = IngredientAllergen::factory()->create(['ingredient_id' => $platform->getKey(), 'organisation_id' => null, 'allergen_code' => 'milk']);
    $url = '/api/v1/catalogue/ingredients/'.$platform->getKey();
    $token = $this->getJson($url, $headers)->json('data.ingredient.allergen_review_token');
    $this->postJson($url.'/allergens/confirm', ['review_token' => $token, 'evidence' => 'Reviewed'], $headers)->assertStatus(422);
    expect($mapping->refresh()->verification_status->value)->toBe('unverified');
});

it('rolls back nutrition and audit when dependent stale marking fails', function (): void {
    $this->actingAs($this->a->user);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'nutrition_per_100g' => null]);
    $registry = Mockery::mock(IngredientUsageRegistry::class);
    $registry->shouldReceive('markDependentDerivationsStale')->once()->andThrow(new RuntimeException('Simulated stale marking failure'));
    app()->instance(IngredientUsageRegistry::class, $registry);
    $before = AuditLog::query()->where('action', 'catalogue.ingredient_updated')->count();
    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), NutritionReferenceFixture::selection(), catalogueHeaders($this->a) + ['If-Match' => '"0"'])->assertStatus(500);
    expect($ingredient->refresh()->nutrition_source)->toBeNull()->and($ingredient->lock_version)->toBe(0)
        ->and(AuditLog::query()->where('action', 'catalogue.ingredient_updated')->count())->toBe($before);
});

it('rolls back reference facts and review state when audit recording fails', function (): void {
    $this->actingAs($this->a->user);
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(),
        'nutrition_per_100g' => null, 'allergen_review_required' => false,
    ]);
    AuditLog::creating(static function (AuditLog $entry): void {
        if ($entry->action === 'catalogue.ingredient_updated') {
            throw new RuntimeException('Simulated audit failure');
        }
    });
    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), NutritionReferenceFixture::selection(), catalogueHeaders($this->a) + ['If-Match' => '"0"'])->assertStatus(500);
    expect($ingredient->refresh()->nutrition_per_100g)->toBeNull()
        ->and($ingredient->nutrition_source)->toBeNull()
        ->and($ingredient->allergen_review_required)->toBeFalse()
        ->and($ingredient->lock_version)->toBe(0)
        ->and(AuditLog::query()->where('action', 'catalogue.ingredient_updated')->count())->toBe(0);
});

it('looks up USDA references before matching the ingredient route and leaves allergens unknown', function (): void {
    $this->actingAs($this->a->user);
    $selection = NutritionReferenceFixture::selection();
    $headers = catalogueHeaders($this->a);
    $this->getJson('/api/v1/catalogue/ingredients/nutrition-references?q=chicken', $headers)
        ->assertOk()->assertJsonPath('data.0.ref', 'usda:12345');
    $created = $this->postJson('/api/v1/catalogue/ingredients', $selection + ['name_en' => 'Cooked chicken', 'default_unit_id' => gramsId(), 'confirm_no_allergens' => true], $headers)
        ->assertCreated()->assertJsonPath('data.ingredient.nutrition_estimated', true)
        ->assertJsonPath('data.ingredient.allergen_review_required', false)
        ->assertJsonPath('data.ingredient.verification_status', 'verified');
    expect(IngredientAllergen::withoutTenancy()->where('ingredient_id', $created->json('data.ingredient.id'))->count())->toBe(0);
});

it('requires explicit empty-set confirmation and rejects stale review snapshots', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'verification_status' => 'unverified']);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();
    $token = $this->getJson($url, $headers)->assertOk()->json('data.ingredient.allergen_review_token');
    $body = ['review_token' => $token, 'evidence' => 'Reviewed supplier specification'];
    $this->postJson($url.'/allergens/confirm', $body, $headers)->assertStatus(422);
    $this->postJson($url.'/allergens/confirm', $body + ['confirm_no_allergens' => true], $headers)
        ->assertOk()->assertJsonPath('data.ingredient.verification_status', 'verified');
    $this->postJson($url.'/allergens/confirm', $body + ['confirm_no_allergens' => true], $headers)->assertStatus(409);
});

it('persists the allergen review reminder after reference replacement and preserves mappings', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'verification_status' => 'verified']);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();
    $selection = NutritionReferenceFixture::selection();
    $this->patchJson($url, $selection, $headers + ['If-Match' => '"0"'])->assertOk()
        ->assertJsonPath('data.ingredient.allergen_review_required', true)
        ->assertJsonPath('data.ingredient.verification_status', 'verified');
    $shown = $this->getJson($url, $headers)->assertOk()->assertJsonPath('data.ingredient.allergen_review_required', true);
    $this->postJson($url.'/allergens/confirm', ['review_token' => $shown->json('data.ingredient.allergen_review_token'), 'evidence' => 'Supplier label checked', 'confirm_no_allergens' => true], $headers)
        ->assertOk()->assertJsonPath('data.ingredient.allergen_review_required', false);
});

it('applies a reviewed batch once and safely skips unaccepted rows', function (): void {
    NutritionReferenceFixture::selection();
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'nutrition_per_100g' => null]);
    $path = sys_get_temp_dir().'/nutrition-review-'.Str::uuid7().'.json';
    try {
        $this->artisan('ingredients:match-nutrition', ['--org' => (string) $this->a->organisation->getKey(), '--write' => $path])->assertExitCode(0);
        $document = json_decode(file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);
        $document['rows'][0]['accept'] = 'usda:12345';
        $document['rows'][0]['preparation_confirmed'] = true;
        $document['rows'][] = ['organisation_id' => (string) $this->a->organisation->getKey(), 'ingredient_id' => (string) Str::uuid7(), 'accept' => null];
        file_put_contents($path, json_encode($document, JSON_THROW_ON_ERROR));
        $this->artisan('ingredients:match-nutrition', ['--org' => (string) $this->a->organisation->getKey(), '--apply' => $path])->assertExitCode(0);
        $version = $ingredient->refresh()->lock_version;
        $this->artisan('ingredients:match-nutrition', ['--org' => (string) $this->a->organisation->getKey(), '--apply' => $path])->assertExitCode(0);
        expect($ingredient->refresh()->lock_version)->toBe($version)->and($ingredient->nutrition_source['ref'])->toBe('usda:12345');
    } finally {
        @unlink($path);
    }
});

it('rejects foreign batch rows, stale exports and changed provider snapshots', function (): void {
    config(['services.usda_fdc.key' => 'test-key']);
    $first = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'nutrition_per_100g' => null]);
    $second = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId(), 'nutrition_per_100g' => null]);
    $food = NutritionReferenceFixture::food();
    $candidate = app(NutritionReferenceService::class)->map(['food' => $food, 'retrieved_at' => '2026-01-01T00:00:00Z'])->candidate;
    $food['description'] = 'Changed preparation';
    Http::fake(['api.nal.usda.gov/fdc/v1/food/*' => Http::response($food)]);
    $row = ['organisation_id' => (string) $this->a->organisation->getKey(), 'ingredient_id' => (string) $first->getKey(), 'lock_version' => 0, 'candidates' => [$candidate], 'accept' => 'usda:12345', 'preparation_confirmed' => true];
    $path = sys_get_temp_dir().'/nutrition-review-'.Str::uuid7().'.json';
    try {
        file_put_contents($path, json_encode(['version' => 1, 'organisation_id' => (string) $this->a->organisation->getKey(), 'rows' => [
            array_replace($row, ['organisation_id' => (string) $this->b->organisation->getKey()]),
            array_replace($row, ['lock_version' => 10]),
            array_replace($row, ['ingredient_id' => (string) $second->getKey()]),
        ]], JSON_THROW_ON_ERROR));
        $this->artisan('ingredients:match-nutrition', ['--org' => (string) $this->a->organisation->getKey(), '--apply' => $path])->assertExitCode(1);
        expect($first->refresh()->nutrition_source)->toBeNull()->and($second->refresh()->nutrition_source)->toBeNull();
        Http::assertSentCount(1);
    } finally {
        @unlink($path);
    }
});

it('stops batch provider requests on an outage and resumes the same review file', function (): void {
    config(['services.usda_fdc.key' => 'test-key']);
    $food = NutritionReferenceFixture::food();
    $candidate = app(NutritionReferenceService::class)->map(['food' => $food, 'retrieved_at' => 'now'])->candidate;
    $ingredients = collect([1, 2])->map(fn (int $index): Ingredient => Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(), 'name_en' => 'Batch ingredient '.$index,
        'default_unit_id' => gramsId(), 'nutrition_per_100g' => null,
    ]));
    $rows = $ingredients->map(fn (Ingredient $ingredient): array => [
        'organisation_id' => (string) $this->a->organisation->getKey(), 'ingredient_id' => (string) $ingredient->getKey(),
        'lock_version' => 0, 'candidates' => [$candidate], 'accept' => 'usda:12345', 'preparation_confirmed' => true,
    ])->all();
    $path = sys_get_temp_dir().'/nutrition-outage-'.Str::uuid7().'.json';
    try {
        file_put_contents($path, json_encode(['version' => 1, 'organisation_id' => (string) $this->a->organisation->getKey(), 'rows' => $rows], JSON_THROW_ON_ERROR));
        $unavailable = true;
        Http::fake(function () use (&$unavailable, $food) {
            return $unavailable ? Http::response([], 503) : Http::response($food);
        });
        $this->artisan('ingredients:match-nutrition', ['--org' => (string) $this->a->organisation->getKey(), '--apply' => $path])->assertExitCode(1);
        Http::assertSentCount(2);
        foreach ($ingredients as $ingredient) {
            expect($ingredient->refresh()->nutrition_source)->toBeNull();
        }
        $unavailable = false;
        $this->artisan('ingredients:match-nutrition', ['--org' => (string) $this->a->organisation->getKey(), '--apply' => $path])->assertExitCode(0);
        foreach ($ingredients as $ingredient) {
            expect($ingredient->refresh()->nutrition_source['ref'])->toBe('usda:12345');
        }
    } finally {
        @unlink($path);
    }
});

it('names the person who last changed an ingredient on its own read', function (): void {
    UserProfile::factory()->create([
        'user_id' => $this->a->user->getKey(),
        'given_name' => 'Rana',
        'family_name' => 'Haddad',
    ]);
    $this->actingAs($this->a->user);

    $id = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Bulgur',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))->assertCreated()->json('data.ingredient.id');

    $this->getJson('/api/v1/catalogue/ingredients/'.$id, catalogueHeaders($this->a))
        ->assertOk()
        ->assertJsonPath('data.ingredient.updated_by_name', 'Rana Haddad');
});

it('leaves a blank Arabic name blank rather than copying the English', function (): void {
    $this->actingAs($this->a->user);

    $id = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Red Lentils',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        ->json('data.ingredient.id');

    // A copied English name made the "Missing Arabic" check impossible to fire.
    expect(Ingredient::withoutTenancy()->whereKey($id)->value('name_ar'))->toBe('');
});

it('creates an ingredient as an active, unverified tenant row', function (): void {
    $this->actingAs($this->a->user);

    $response = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'House Za\'atar Blend',
        'name_ar' => 'خلطة الزعتر',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        ->assertJsonPath('data.ingredient.slug', 'house-zaatar-blend')
        ->assertJsonPath('data.ingredient.status', 'active')
        // Said to contain no allergens on the way in, which is what "verified" records.
        ->assertJsonPath('data.ingredient.verification_status', 'verified')
        ->assertJsonPath('data.ingredient.is_platform', false)
        ->assertJsonPath('data.ingredient.lock_version', 0)
        ->assertHeader('ETag', '"0"');

    $id = $response->json('data.ingredient.id');

    expect(Ingredient::withoutTenancy()->whereKey($id)->value('organisation_id'))
        ->toBe((string) $this->a->organisation->getKey());

    $audit = AuditLog::query()->where('action', 'catalogue.ingredient_created')->sole();

    expect($audit->subject_type)->toBe('ingredient')
        ->and($audit->subject_id)->toBe($id)
        ->and($audit->organisation_id)->toBe((string) $this->a->organisation->getKey());
});

it('serves the platform library and the tenants own rows, and nothing of another tenant', function (): void {
    $mine = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'name_en' => 'Mine']);
    $theirs = Ingredient::factory()->create(['organisation_id' => $this->b->organisation->getKey(), 'name_en' => 'Theirs']);
    $platform = Ingredient::withoutTenancy()->whereNull('organisation_id')->where('slug', 'chickpeas')->sole();

    $this->actingAs($this->a->user);

    $ids = collect($this->getJson('/api/v1/catalogue/ingredients?limit=100&query=chickpeas', catalogueHeaders($this->a))
        ->assertOk()
        ->json('data'))->pluck('id')->all();

    expect($ids)->toContain((string) $platform->getKey());

    $mineIds = collect($this->getJson('/api/v1/catalogue/ingredients?limit=100&query=Mine', catalogueHeaders($this->a))
        ->assertOk()
        ->json('data'))->pluck('id')->all();

    expect($mineIds)->toBe([(string) $mine->getKey()]);

    // Another tenant's row is not merely hidden from the list — it is
    // unreachable by identifier, and indistinguishable from one that never
    // existed.
    $this->getJson('/api/v1/catalogue/ingredients/'.$theirs->getKey(), catalogueHeaders($this->a))
        ->assertNotFound()
        ->assertJsonPath('error.code', 'resource.not_found');
});

it('refuses to write a platform row and says why', function (): void {
    $platform = Ingredient::withoutTenancy()->whereNull('organisation_id')->where('slug', 'chickpeas')->sole();

    $this->actingAs($this->a->user);

    // Readable...
    $this->getJson('/api/v1/catalogue/ingredients/'.$platform->getKey(), catalogueHeaders($this->a))
        ->assertOk()
        ->assertJsonPath('data.ingredient.is_platform', true);

    // ...and not writable, as a policy denial rather than a 404.
    $this->patchJson('/api/v1/catalogue/ingredients/'.$platform->getKey(), ['name_en' => 'Hijacked'],
        catalogueHeaders($this->a) + ['If-Match' => '"0"'])
        ->assertForbidden()
        ->assertJsonPath('error.code', 'authz.permission_denied')
        ->assertJsonPath('error.details.reason', 'policy_denied');

    $this->postJson('/api/v1/catalogue/ingredients/'.$platform->getKey().'/archive', [],
        catalogueHeaders($this->a) + ['If-Match' => '"0"'])
        ->assertForbidden()
        ->assertJsonPath('error.details.reason', 'policy_denied');

    expect(Ingredient::withoutTenancy()->whereKey($platform->getKey())->value('name_en'))->toBe('Chickpeas');
});

it('tells a kitchen a platform row is not editable by it', function (): void {
    $platform = Ingredient::withoutTenancy()->whereNull('organisation_id')->where('slug', 'chickpeas')->sole();

    $this->actingAs($this->a->user);

    // The pair a client gates on: which library the row is in, and whether
    // *this* caller may write it. They differ for exactly this row.
    $this->getJson('/api/v1/catalogue/ingredients/'.$platform->getKey(), catalogueHeaders($this->a))
        ->assertOk()
        ->assertJsonPath('data.ingredient.is_platform', true)
        ->assertJsonPath('data.ingredient.is_editable', false);
});

it('lets the platform operator write the library every kitchen reads', function (): void {
    $platform = Ingredient::withoutTenancy()->whereNull('organisation_id')->where('slug', 'chickpeas')->sole();
    $operator = platformCatalogueOperator('catalogue-ops@platform.test');

    $this->actingAs($operator->user);

    // Same row, different caller, opposite answer — which is the whole reason
    // `is_editable` exists beside `is_platform`.
    $this->getJson('/api/v1/catalogue/ingredients/'.$platform->getKey(), catalogueHeaders($operator))
        ->assertOk()
        ->assertJsonPath('data.ingredient.is_platform', true)
        ->assertJsonPath('data.ingredient.is_editable', true);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$platform->getKey(),
        ['b2b_price_amount' => '4.50', 'b2c_price_amount' => '6.00', 'price_currency_code' => 'USD'],
        catalogueHeaders($operator) + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.b2b_price_amount', '4.500000')
        ->assertJsonPath('data.ingredient.b2c_price_amount', '6.000000');

    $stored = Ingredient::withoutTenancy()->whereKey($platform->getKey())->sole();
    expect((string) $stored->b2b_price_amount)->toBe('4.500000')
        ->and((string) $stored->b2c_price_amount)->toBe('6.000000')
        ->and($stored->price_currency_code)->toBe('USD');
});

it('carries the allergen declaration on the list as well as the record', function (): void {
    $platform = Ingredient::withoutTenancy()->whereNull('organisation_id')->where('slug', 'chickpeas')->sole();

    IngredientAllergen::factory()->create([
        'ingredient_id' => $platform->getKey(),
        'organisation_id' => null,
        'allergen_code' => 'gluten',
        'containment' => 'may_contain',
    ]);

    $this->actingAs($this->a->user);

    // On the collection, because a list that had to fetch a sub-resource per
    // row could not afford to draw the column at all — and drew "none
    // declared" on every row instead, including the ones carrying gluten.
    $listed = collect($this->getJson('/api/v1/catalogue/ingredients?query=chickpeas', catalogueHeaders($this->a))
        ->assertOk()
        ->json('data'))
        ->firstWhere('id', (string) $platform->getKey());

    expect($listed)->not->toBeNull()
        ->and($listed['allergens'])->toHaveCount(1)
        ->and($listed['allergens'][0]['allergen_code'])->toBe('gluten')
        ->and($listed['allergens'][0]['containment'])->toBe('may_contain')
        ->and($listed['allergens'][0]['layer'])->toBe('platform_baseline');

    // And on the single resource, so one shape answers both.
    $this->getJson('/api/v1/catalogue/ingredients/'.$platform->getKey(), catalogueHeaders($this->a))
        ->assertOk()
        ->assertJsonPath('data.ingredient.allergens.0.allergen_code', 'gluten');
});

it('reports an empty allergen set as empty rather than as absent', function (): void {
    $this->actingAs($this->a->user);

    $created = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Rock salt',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))->assertCreated()->json('data.ingredient.id');

    // "Declares none" and "nobody loaded them" are different answers, and a
    // regulated field must not render the second as the first.
    $this->getJson('/api/v1/catalogue/ingredients/'.$created, catalogueHeaders($this->a))
        ->assertOk()
        ->assertJsonPath('data.ingredient.allergens', []);
});

it('demands a precondition, refuses a stale one and accepts the current one', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'name_en' => 'Tahini',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    // Absent: 428, with a new code of its own — the client has not lost a
    // race, it never entered one.
    $this->patchJson($url, ['name_en' => 'Tahini (light)'], $headers)
        ->assertStatus(428)
        ->assertJsonPath('error.code', 'request.precondition_required')
        ->assertJsonPath('error.details.required_headers', ['If-Match']);

    // The validator the GET hands out.
    $etag = $this->getJson($url, $headers)->assertOk()->assertHeader('ETag', '"0"')->headers->get('ETag');

    $this->patchJson($url, ['name_en' => 'Tahini (light)'], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.name_en', 'Tahini (light)')
        ->assertJsonPath('data.ingredient.lock_version', 1)
        ->assertHeader('ETag', '"1"');

    // Replaying the same validator is now stale, and the response says what
    // to reload against.
    $this->patchJson($url, ['name_en' => 'Tahini (dark)'], $headers + ['If-Match' => (string) $etag])
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'resource.conflict')
        ->assertJsonPath('error.details.current_lock_version', 1);

    expect(Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('name_en'))->toBe('Tahini (light)');
});

it('rejects a validator that is not an ETag this API issued', function (): void {
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey()]);

    $this->actingAs($this->a->user);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), ['name_en' => 'Nope'],
        catalogueHeaders($this->a) + ['If-Match' => '"not-a-version"'])
        ->assertStatus(400)
        ->assertJsonPath('error.code', 'request.invalid');
});

it('archives through its own action and records its own audit event', function (): void {
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey()]);

    $this->actingAs($this->a->user);

    $this->postJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey().'/archive', [],
        catalogueHeaders($this->a) + ['If-Match' => '"0"'])
        ->assertOk()
        ->assertJsonPath('data.ingredient.status', 'archived')
        ->assertHeader('ETag', '"1"');

    // Already archived is a conflict, not a silent success.
    $this->postJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey().'/archive', [],
        catalogueHeaders($this->a) + ['If-Match' => '"1"'])
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'resource.conflict');

    expect(AuditLog::query()->where('action', 'catalogue.ingredient_archived')->count())->toBe(1)
        ->and(Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->sole()->status)
        ->toBe(IngredientStatus::Archived);
});

it('hides archived rows from the default list and shows them when asked', function (): void {
    $archived = Ingredient::factory()->archived()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'name_en' => 'Discontinued Powder',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    expect(collect($this->getJson('/api/v1/catalogue/ingredients?limit=100&query=Discontinued', $headers)->json('data'))->pluck('id')->all())
        ->toBe([])
        ->and(collect($this->getJson('/api/v1/catalogue/ingredients?limit=100&query=Discontinued&status=archived', $headers)->json('data'))->pluck('id')->all())
        ->toBe([(string) $archived->getKey()]);

    $this->getJson('/api/v1/catalogue/ingredients?status=vanished', $headers)
        ->assertStatus(400)
        ->assertJsonPath('error.code', 'request.invalid');
});

it('walks a cursor-paginated catalogue with no gaps and no duplicates', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    // 30 tenant rows on top of the seeded platform library: more than the
    // default page and more than one page at the size used here.
    Ingredient::factory()->count(30)->create(['organisation_id' => $this->a->organisation->getKey()]);

    $expected = Ingredient::withoutTenancy()
        ->where('organisation_id', $this->a->organisation->getKey())
        ->orderBy('created_at')
        ->orderBy('id')
        ->pluck('id')
        ->all();

    $seen = [];
    $cursor = null;
    $pages = 0;

    do {
        $url = '/api/v1/catalogue/ingredients?limit=7&query='
            .urlencode('')
            .($cursor === null ? '' : '&cursor='.urlencode($cursor));

        // Restrict to this tenant's rows by filtering out the platform
        // library after the fact: the walk is what is under test, not the
        // filter.
        $response = $this->getJson($url, $headers)->assertOk();

        foreach ($response->json('data') as $item) {
            if ($item['is_platform'] === false) {
                $seen[] = $item['id'];
            }
        }

        $cursor = $response->json('meta.next_cursor');
        $pages++;

        expect($pages)->toBeLessThan(60, 'The cursor walk did not terminate.');
    } while ($response->json('meta.has_more') === true);

    expect($seen)->toBe($expected)
        ->and(count($seen))->toBe(count(array_unique($seen)));
});

it('refuses a cursor it did not issue', function (): void {
    $this->actingAs($this->a->user);

    $this->getJson('/api/v1/catalogue/ingredients?cursor=not-a-cursor', catalogueHeaders($this->a))
        ->assertStatus(400)
        ->assertJsonPath('error.code', 'request.invalid')
        ->assertJsonPath('error.details.parameter', 'cursor');
});

it('adds and removes aliases, and refuses a duplicate', function (): void {
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey()]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $base = '/api/v1/catalogue/ingredients/'.$ingredient->getKey().'/aliases';

    $aliasId = $this->postJson($base, ['alias' => '  Sesame   PASTE '], $headers)
        ->assertCreated()
        ->assertJsonPath('data.alias.alias_normalised', 'sesame paste')
        ->json('data.alias.id');

    // Same designation, different spacing and case: still a duplicate.
    $this->postJson($base, ['alias' => 'sesame paste'], $headers)
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'resource.conflict');

    $this->getJson($base, $headers)->assertOk()->assertJsonPath('meta.count', 1);

    $this->deleteJson($base.'/'.$aliasId, [], $headers)->assertNoContent();

    expect(IngredientAlias::query()->where('ingredient_id', $ingredient->getKey())->count())->toBe(0);
});

it('creates categories and refuses one that shadows a platform code', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    $this->postJson('/api/v1/catalogue/ingredient-categories', [
        'code' => 'house-blends',
        'name_en' => 'House blends',
    ], $headers)
        ->assertCreated()
        ->assertJsonPath('data.category.code', 'house-blends')
        ->assertJsonPath('data.category.is_platform', false);

    $this->postJson('/api/v1/catalogue/ingredient-categories', [
        'code' => 'herb-spice',
        'name_en' => 'My herbs',
    ], $headers)
        ->assertStatus(409)
        ->assertJsonPath('error.code', 'resource.conflict');

    $platform = IngredientCategory::withoutTenancy()->whereNull('organisation_id')->where('code', 'herb-spice')->sole();

    $this->patchJson('/api/v1/catalogue/ingredient-categories/'.$platform->getKey(), ['name_en' => 'Hijacked'], $headers)
        ->assertForbidden()
        ->assertJsonPath('error.details.reason', 'policy_denied');
});

it('denies a member without the catalogue permission', function (): void {
    $stranger = User::factory()->create();

    OrganisationMembership::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'user_id' => $stranger->getKey(),
    ]);

    $this->actingAs($stranger);

    $this->getJson('/api/v1/catalogue/ingredients', catalogueHeaders($this->a))
        ->assertForbidden()
        ->assertJsonPath('error.code', 'authz.permission_denied')
        ->assertJsonPath('error.details.reason', 'permission_not_granted');
});

it('never writes an audit metadata key the redactor would blank', function (): void {
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey()]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    $this->patchJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), ['name_en' => 'Renamed'],
        $headers + ['If-Match' => '"0"'])->assertOk();

    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload(['name_en' => 'Another', 'default_unit_id' => gramsId()]), $headers)
        ->assertCreated();

    $events = AuditLog::query()->where('action', 'like', 'catalogue.%')->get();

    expect($events)->not->toBeEmpty();

    foreach ($events as $event) {
        foreach (array_keys($event->metadata ?? []) as $key) {
            // The redactor matches `code` as a substring, so any key ending
            // in `_code` would be persisted as "[redacted]" (OQ-036).
            expect(str_ends_with((string) $key, '_code'))
                ->toBeFalse("Audit metadata key [{$key}] would be redacted by the substring match.");
        }

        expect($event->metadata)->not->toContain('[redacted]');
    }
});

/*
|--------------------------------------------------------------------------
| Numbered pages
|--------------------------------------------------------------------------
|
| The kitchen catalogue is the one family allowed offset pagination, for the
| reasons `docs/api/conventions.md` and `OffsetPage` both set out: it is edited
| by one kitchen occasionally rather than written continuously, and a cook
| hunting through nine hundred ingredients needs to jump rather than press Next
| thirty times.
|
| What these pin is that the two modes are genuinely independent — asking for a
| page must not disturb the keyset walk above, and a client that has never heard
| of `page` must see exactly what it saw before.
*/

it('serves numbered pages that partition the collection exactly once', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    Ingredient::factory()->count(30)->create(['organisation_id' => $this->a->organisation->getKey()]);

    $first = $this->getJson('/api/v1/catalogue/ingredients?page=1&per_page=10', $headers)->assertOk();

    $total = $first->json('meta.total_count');
    $totalPages = $first->json('meta.total_pages');

    expect($first->json('meta.page'))->toBe(1)
        ->and($first->json('meta.per_page'))->toBe(10)
        ->and($totalPages)->toBe((int) ceil($total / 10));

    // Every page collected, then compared with the collection walked in the
    // same order. Offset can skip and repeat — that is the whole reason it is
    // fenced to this family — so the assertion is that it did neither here.
    $seen = [];

    for ($page = 1; $page <= $totalPages; $page++) {
        $response = $this->getJson("/api/v1/catalogue/ingredients?page={$page}&per_page=10", $headers)->assertOk();

        foreach ($response->json('data') as $item) {
            $seen[] = $item['id'];
        }
    }

    expect(count($seen))->toBe($total)
        ->and(count(array_unique($seen)))->toBe($total);
});

it('leaves the cursor walk untouched when no page is asked for', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    Ingredient::factory()->count(5)->create(['organisation_id' => $this->a->organisation->getKey()]);

    $response = $this->getJson('/api/v1/catalogue/ingredients?limit=3', $headers)->assertOk();

    // The keyset meta, and none of the numbered-page meta: the `COUNT` that
    // `total_pages` needs is only paid for by a caller that asked for a page.
    expect($response->json('meta.has_more'))->toBeTrue()
        ->and($response->json('meta.next_cursor'))->not->toBeNull()
        ->and($response->json('meta'))->not->toHaveKey('total_pages')
        ->and($response->json('meta'))->not->toHaveKey('page');
});

it('refuses a page past the end, and a page size outside the range', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    $this->getJson('/api/v1/catalogue/ingredients?page=9999&per_page=10', $headers)
        ->assertStatus(400)
        ->assertJsonPath('error.code', 'request.invalid')
        ->assertJsonPath('error.details.parameter', 'page');

    $this->getJson('/api/v1/catalogue/ingredients?page=1&per_page=101', $headers)
        ->assertStatus(400)
        ->assertJsonPath('error.details.parameter', 'per_page');

    $this->getJson('/api/v1/catalogue/ingredients?page=0', $headers)
        ->assertStatus(400)
        ->assertJsonPath('error.details.parameter', 'page');
});

it('answers page 1 of an empty collection rather than refusing it', function (): void {
    $this->actingAs($this->a->user);

    // A filter nothing matches: "you have none yet" is a legitimate answer to a
    // legitimate request, not a 400.
    $response = $this->getJson(
        '/api/v1/catalogue/ingredients?page=1&query='.urlencode('zzz-no-such-ingredient'),
        catalogueHeaders($this->a),
    )->assertOk();

    expect($response->json('data'))->toBe([])
        ->and($response->json('meta.total_count'))->toBe(0)
        ->and($response->json('meta.total_pages'))->toBe(0);
});

/**
 * Prices and the sale flag.
 *
 * The B2B/B2C columns shipped with no coverage at all, which is how the
 * currency CHECK stayed a 500 waiting to happen rather than a 422. These
 * assert the contract the database actually enforces: an amount is never
 * stored without the currency it is quoted in, and the flag is a real column
 * rather than a value the presenter invents.
 */
it('round-trips the three prices and the sale flag on create', function (): void {
    $this->actingAs($this->a->user);

    $response = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Sesame Paste',
        'default_unit_id' => gramsId(),
        'unit_price_amount' => 3.5,
        'b2b_price_amount' => 4.2,
        'b2c_price_amount' => 6.9,
        'price_currency_code' => 'USD',
        'is_sellable' => true,
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        ->assertJsonPath('data.ingredient.unit_price_amount', '3.500000')
        ->assertJsonPath('data.ingredient.b2b_price_amount', '4.200000')
        ->assertJsonPath('data.ingredient.b2c_price_amount', '6.900000')
        ->assertJsonPath('data.ingredient.price_currency_code', 'USD')
        ->assertJsonPath('data.ingredient.is_sellable', true);

    $id = $response->json('data.ingredient.id');

    expect(Ingredient::withoutTenancy()->whereKey($id)->value('unit_price_amount'))->toBe('3.500000')
        ->and(Ingredient::withoutTenancy()->whereKey($id)->value('is_sellable'))->toBeTrue();
});

it('defaults an ingredient to not for sale', function (): void {
    $this->actingAs($this->a->user);

    // A raw material until somebody says otherwise: omitting the flag must not
    // put the row on sale.
    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Plain Flour',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        ->assertJsonPath('data.ingredient.is_sellable', false);
});

it('refuses a price with no currency rather than letting the database refuse it', function (): void {
    $this->actingAs($this->a->user);

    // Without `required_with` naming the new column, this would reach the CHECK
    // and come back as a 500.
    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Unpriced',
        'default_unit_id' => gramsId(),
        'unit_price_amount' => 3.5,
    ]), catalogueHeaders($this->a))
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');
});

it('updates the unit price and the sale flag behind the lock', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'name_en' => 'Olive Oil',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    $this->patchJson($url, [
        'unit_price_amount' => 12.75,
        'price_currency_code' => 'USD',
        'is_sellable' => true,
    ], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.unit_price_amount', '12.750000')
        ->assertJsonPath('data.ingredient.is_sellable', true)
        ->assertJsonPath('data.ingredient.lock_version', 1);

    expect(Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('unit_price_amount'))
        ->toBe('12.750000');
});

/**
 * Sub-category integrity.
 *
 * Both columns point at the same self-referencing table, so `Rule::exists` on
 * either proves only that the row is *a* category. Nothing stopped an
 * ingredient being filed under one branch with a leaf from another — and the
 * client reads the pair back together, so the mismatch would surface later as a
 * category that appeared to change on its own.
 */
it('accepts a sub-category that belongs to the category, and refuses one that does not', function (): void {
    $herbs = IngredientCategory::withoutTenancy()->whereNull('organisation_id')->where('code', 'herb-spice')->sole();
    $spice = IngredientCategory::withoutTenancy()->whereNull('organisation_id')->where('code', 'herb-spice-spice')->sole();
    $starch = IngredientCategory::withoutTenancy()->whereNull('organisation_id')->where('code', 'baking-starch-starch')->sole();

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'House sumac',
        'default_unit_id' => gramsId(),
        'ingredient_category_id' => $herbs->getKey(),
        'ingredient_subcategory_id' => $spice->getKey(),
    ]), $headers)
        ->assertCreated()
        ->assertJsonPath('data.ingredient.ingredient_subcategory_id', (string) $spice->getKey());

    // A leaf from another branch.
    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Mismatched',
        'default_unit_id' => gramsId(),
        'ingredient_category_id' => $herbs->getKey(),
        'ingredient_subcategory_id' => $starch->getKey(),
    ]), $headers)
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');

    // A leaf with no branch at all.
    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Orphaned',
        'default_unit_id' => gramsId(),
        'ingredient_subcategory_id' => $spice->getKey(),
    ]), $headers)
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');
});

it('checks a partial sub-category move against the stored category', function (): void {
    $herbs = IngredientCategory::withoutTenancy()->whereNull('organisation_id')->where('code', 'herb-spice')->sole();
    $starch = IngredientCategory::withoutTenancy()->whereNull('organisation_id')->where('code', 'baking-starch-starch')->sole();

    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'ingredient_category_id' => $herbs->getKey(),
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    // The PATCH names only the leaf, so the parent it must belong to is the one
    // already stored.
    $this->patchJson($url, [
        'ingredient_subcategory_id' => $starch->getKey(),
    ], $headers + ['If-Match' => (string) $etag])
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');
});

/*
|--------------------------------------------------------------------------
| `grams_per_unit` — the density a recipe roll-up weighs a line with
|--------------------------------------------------------------------------
|
| Mass of ONE default unit. 1080 g to the litre of soya sauce, so a line
| written in millilitres becomes a mass and the nutrition sum has a term for
| it. Null is the ordinary answer — nobody has weighed a litre of most things
| — and the roll-up names the line it could not convert rather than assuming a
| density.
|
| The interesting behaviour is the clear. The figure belongs to the unit it
| was measured against, so a default unit that moves and takes no new figure
| with it leaves a mass that is off by a factor and still looks like a number.
| These pin all three branches of that: moved alone, moved with a figure, and
| a PATCH that never mentions the unit at all.
|
*/

function litresId(): string
{
    return (string) MeasurementUnit::query()->where('code', 'l')->sole()->getKey();
}

it('round-trips the mass of one unit on create', function (): void {
    $this->actingAs($this->a->user);

    $response = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'House soya sauce',
        'default_unit_id' => litresId(),
        'grams_per_unit' => 1080,
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        // Four places, because that is what the column holds: a client that
        // parses a decimal string never has to guess how many it will get.
        ->assertJsonPath('data.ingredient.grams_per_unit', '1080.0000');

    expect(Ingredient::withoutTenancy()->whereKey($response->json('data.ingredient.id'))->value('grams_per_unit'))
        ->toBe('1080.0000');
});

it('updates and clears the mass of one unit behind the lock', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'name_en' => 'Cider Vinegar',
        'default_unit_id' => litresId(),
        'grams_per_unit' => '1080.0000',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    $this->patchJson($url, ['grams_per_unit' => 1010], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.grams_per_unit', '1010.0000');

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    // An explicit null is a real instruction — "nobody has weighed this" — and
    // has to survive the round trip as a null rather than as a zero.
    $this->patchJson($url, ['grams_per_unit' => null], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.grams_per_unit', null);

    expect(Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('grams_per_unit'))
        ->toBeNull();
});

it('clears the mass when the default unit moves without one, and says so in the audit', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'name_en' => 'Balsamic Vinegar',
        'default_unit_id' => litresId(),
        'grams_per_unit' => '1080.0000',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    $this->patchJson($url, ['default_unit_id' => gramsId()], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.grams_per_unit', null);

    expect(Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('grams_per_unit'))
        ->toBeNull();

    // The clear is a change to the row, so the trail has to name it: a column
    // that emptied itself with nothing in the audit to show for it is exactly
    // the sort of thing a food-safety review cannot reconstruct.
    $audit = AuditLog::query()->where('action', 'catalogue.ingredient_updated')->sole();

    expect($audit->metadata['changed_fields'])->toContain('grams_per_unit')
        ->and($audit->metadata['changed_fields'])->toContain('default_unit_id');
});

it('keeps a mass that moves together with the default unit', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'default_unit_id' => litresId(),
        'grams_per_unit' => '1080.0000',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    // The operator has already answered the question the clear exists to ask.
    $this->patchJson($url, [
        'default_unit_id' => gramsId(),
        'grams_per_unit' => 1.5,
    ], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.grams_per_unit', '1.5000');
});

it('leaves the mass alone on a PATCH that never mentions the unit', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'default_unit_id' => litresId(),
        'grams_per_unit' => '1080.0000',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    $this->patchJson($url, ['name_en' => 'Renamed'], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.grams_per_unit', '1080.0000');
});

it('refuses a mass the column cannot hold rather than letting the CHECK refuse it', function (): void {
    $this->actingAs($this->a->user);

    // Zero is a contradiction — something that weighs nothing has no density —
    // and `0.00001` is worse: it rounds to `0.0000` on the way into a
    // `decimal(12,4)` column under a `> 0` CHECK, which is a 500 dressed up as
    // a plausible payload. `min` sits at the column's own precision so both
    // come back as the 422 they are.
    foreach ([0, 0.00001] as $refused) {
        $response = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
            'name_en' => 'Weightless '.$refused,
            'default_unit_id' => litresId(),
            'grams_per_unit' => $refused,
        ]), catalogueHeaders($this->a))
            ->assertStatus(422)
            ->assertJsonPath('error.code', 'validation.failed');

        expect($response->json('error.details.fields'))->toHaveKey('grams_per_unit');
    }
});

/*
|--------------------------------------------------------------------------
| Nutrition writes — the trust boundary for the roll-up's sum
|--------------------------------------------------------------------------
|
| The roll-up adds per-100 g amounts across the ingredients of a recipe, and a
| sum is only a sum when every term is denominated the same way and counted
| once. Both of those are decided here, on the write, rather than by every
| reader afterwards: one entry per nutrient, and one unit per nutrient.
|
| Partial sets stay legal on purpose. An ingredient nobody has measured fat on
| is a real row; whether a set is complete enough to add up is the roll-up's
| question, not the validator's.
|
*/

/**
 * @return array<int, array<string, mixed>>
 */
function canonicalAmounts(): array
{
    return [
        ['nutrient_id' => 'energy', 'unit' => 'kcal', 'value' => 53],
        ['nutrient_id' => 'protein', 'unit' => 'g', 'value' => 1.2],
        ['nutrient_id' => 'carbohydrate', 'unit' => 'g', 'value' => 9.4],
        ['nutrient_id' => 'fat', 'unit' => 'g', 'value' => 0.9],
        ['nutrient_id' => 'fibre', 'unit' => 'g', 'value' => 2.1],
        ['nutrient_id' => 'sugars', 'unit' => 'g', 'value' => 3.3],
        ['nutrient_id' => 'sodium', 'unit' => 'mg', 'value' => 10600],
    ];
}

it('accepts the seven canonical amounts and reads them back', function (): void {
    $this->actingAs($this->a->user);

    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'House sumac',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        ->assertJsonPath('data.ingredient.nutrition_per_100g.basis', 'per_100g')
        ->assertJsonPath('data.ingredient.nutrition_per_100g.amounts.0.nutrient_id', 'energy')
        ->assertJsonPath('data.ingredient.nutrition_per_100g.amounts.0.unit', 'kcal')
        ->assertJsonPath('data.ingredient.nutrition_per_100g.amounts.6.nutrient_id', 'sodium')
        ->assertJsonPath('data.ingredient.nutrition_per_100g.amounts.6.value', 10600);
});

it('refuses a nutrient stated twice', function (): void {
    $this->actingAs($this->a->user);

    // Which of the two is the protein? There is no answer, so there is no
    // write — rather than one of them silently winning on read.
    $response = $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Double Counted',
        'default_unit_id' => gramsId(),
        'nutrition_per_100g' => ['basis' => 'per_100g', 'amounts' => [
            ['nutrient_id' => 'protein', 'unit' => 'g', 'value' => 1.2],
            ['nutrient_id' => 'protein', 'unit' => 'g', 'value' => 4.8],
        ]],
    ]), catalogueHeaders($this->a))
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');

    expect(array_keys($response->json('error.details.fields')))
        ->toContain('nutrition_per_100g');
});

it('refuses energy in kilojoules, and every other non-canonical pairing', function (): void {
    $this->actingAs($this->a->user);

    // Both units are in the schema enum, because the envelope is shared with a
    // catalogue item's own label. Neither is what an *ingredient* stores, and
    // a single kJ row among 306 kcal ones is a sum that is wrong by 4.184 with
    // nothing on the row to say so.
    $payloads = [
        ['nutrient_id' => 'energy', 'unit' => 'kJ', 'value' => 222],
        ['nutrient_id' => 'sodium', 'unit' => 'g', 'value' => 10.6],
    ];

    foreach ($payloads as $amount) {
        $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
            'name_en' => 'Mis-stated '.$amount['nutrient_id'],
            'default_unit_id' => gramsId(),
            'nutrition_per_100g' => ['basis' => 'per_100g', 'amounts' => [$amount]],
        ]), catalogueHeaders($this->a))
            ->assertStatus(422)
            ->assertJsonPath('error.code', 'validation.failed');
    }
});

/*
|--------------------------------------------------------------------------
| Nutrition provenance — how good the figures are, and whose they are
|--------------------------------------------------------------------------
|
| The reference library flags 56 of its 306 rows as representative of the
| category rather than measured of the thing, and tells a kitchen to replace
| one with a supplier's label before it reaches a printed panel. That is an
| instruction nothing could act on while the flag lived in a seed file, so it
| is on the row and on the wire.
|
| The rule the tests below pin is that the provenance belongs to the
| *figures*, not to the row: it arrives with them, a replacement that says
| nothing about it resets it, and on a row whose figures a recipe owns it is
| as unwritable as they are.
|
*/

it('refuses kitchen-written nutrition facts and provenance', function (): void {
    $this->actingAs($this->a->user);

    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Tempura mix',
        'default_unit_id' => gramsId(),
        'nutrition_per_100g' => ['basis' => 'per_100g', 'amounts' => canonicalAmounts()],
        'nutrition_estimated' => true,
        'nutrition_note' => 'Estimated generic dry tempura batter mix',
    ]), catalogueHeaders($this->a))
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');
});

it('records USDA references as estimates for all new food ingredients', function (): void {
    $this->actingAs($this->a->user);

    // A kitchen typing figures in is stating what *this* ingredient is. The
    // estimate flag exists for the other case, and that is a claim the writer
    // has to make — defaulting to `true` would mark every honest transcription
    // off a packet as a guess, and every screen would badge it.
    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Declared Sumac',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        ->assertJsonPath('data.ingredient.nutrition_estimated', true)
        ->assertJsonPath('data.ingredient.nutrition_source.ref', 'usda:12345');

    // And a row with no figures has nothing to be estimated *about*: `false`
    // would claim a declared figure where there is none.
    $this->postJson('/api/v1/catalogue/ingredients', NutritionReferenceFixture::foodPayload([
        'name_en' => 'Unmeasured Sumac',
        'default_unit_id' => gramsId(),
    ]), catalogueHeaders($this->a))
        ->assertCreated()
        ->assertJsonPath('data.ingredient.nutrition_estimated', true)
        ->assertJsonPath('data.ingredient.nutrition_source.ref', 'usda:12345');
});

it('replaces provenance when a PATCH selects a USDA reference', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'default_unit_id' => gramsId(),
        'nutrition_per_100g' => ['basis' => 'per_100g', 'amounts' => canonicalAmounts()],
        'nutrition_estimated' => true,
        'nutrition_note' => 'Estimated generic dry tempura batter mix',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    // Somebody has transcribed the supplier's own label over the family figure.
    // Leaving the flag standing would badge a declaration as an estimate, and
    // leaving the sentence would describe a number that is no longer there.
    $this->patchJson($url, NutritionReferenceFixture::selection(), $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.nutrition_estimated', true)
        ->assertJsonPath('data.ingredient.nutrition_source.ref', 'usda:12345');

    $stored = Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->sole();

    expect($stored->nutrition_estimated)->toBeTrue()
        ->and($stored->nutrition_source['ref'])->toBe('usda:12345');
});

it('leaves the provenance alone on a PATCH that never mentions the facts', function (): void {
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'default_unit_id' => gramsId(),
        'nutrition_per_100g' => ['basis' => 'per_100g', 'amounts' => canonicalAmounts()],
        'nutrition_estimated' => true,
        'nutrition_note' => 'Estimated generic dry tempura batter mix',
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

    // The reset is about a *replacement*. A rename is not one.
    $this->patchJson($url, ['name_en' => 'Renamed'], $headers + ['If-Match' => (string) $etag])
        ->assertOk()
        ->assertJsonPath('data.ingredient.nutrition_estimated', true)
        ->assertJsonPath('data.ingredient.nutrition_note', 'Estimated generic dry tempura batter mix');
});

it('refuses an estimate flag and a note on a row a published recipe derives', function (): void {
    // A sub-recipe's output. Its facts are whatever the formulation that makes
    // it works out to, so a claim *about* those facts is the recipe's to make
    // as well — and, like a typed figure, one typed here would survive only
    // until the next recompute dropped it.
    $ingredient = Ingredient::factory()->create([
        'organisation_id' => $this->a->organisation->getKey(),
        'default_unit_id' => gramsId(),
        'nutrition_per_100g' => ['basis' => 'per_100g', 'amounts' => canonicalAmounts()],
        'nutrition_derived_from_version_id' => (string) Str::uuid7(),
    ]);

    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey();

    foreach ([['nutrition_estimated' => true], ['nutrition_note' => 'Weighed here']] as $payload) {
        $etag = $this->getJson($url, $headers)->assertOk()->headers->get('ETag');

        $response = $this->patchJson($url, $payload, $headers + ['If-Match' => (string) $etag])
            ->assertStatus(422)
            ->assertJsonPath('error.code', 'validation.failed');

        expect(array_keys($response->json('error.details.fields')))->toContain(array_key_first($payload));
    }

    expect(Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('nutrition_estimated'))
        ->toBeNull();
});

/*
|--------------------------------------------------------------------------
| Sorting, which is the collection's and not the page's
|--------------------------------------------------------------------------
|
| A column header that reorders the eighteen rows on screen is not a sort of a
| seventeen-page catalogue, and reads as one: a reader pressing "Unit price" to
| find the dearest ingredient gets the dearest of *these eighteen*. So the
| order lives here, beside the `COUNT` and the filters, and what these pin is
| that it survives the page boundary.
*/

it('orders the whole collection rather than the page in hand', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    // The seeded platform library is in this list too, so every row these tests
    // create carries a token and every request searches for it. Narrowing by
    // `query` is what makes the expectation an exact array rather than a claim
    // about the first few of three hundred.
    $names = ['Qxsort Quinoa', 'Qxsort Almond', 'Qxsort Tahini', 'Qxsort Basil', 'Qxsort Lentil', 'Qxsort Fig'];

    // Created in an order that is not the sorted one, so a page that came back
    // sorted could not have got there by accident.
    foreach ($names as $name) {
        Ingredient::factory()->create([
            'organisation_id' => $this->a->organisation->getKey(),
            'name_en' => $name,
        ]);
    }

    $walked = [];

    for ($page = 1; $page <= 3; $page++) {
        $response = $this
            ->getJson(
                "/api/v1/catalogue/ingredients?query=Qxsort&page={$page}&per_page=2&sort=name_en&direction=asc",
                $headers,
            )
            ->assertOk();

        foreach ($response->json('data') as $item) {
            $walked[] = $item['name_en'];
        }
    }

    $sorted = $names;
    sort($sorted);

    expect($walked)->toBe($sorted);
});

it('reverses on request, and sorts the empties last either way', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    foreach ([['Qxprice Dear', '90.00'], ['Qxprice Cheap', '1.00'], ['Qxprice Unpriced', null]] as [$name, $price]) {
        Ingredient::factory()->create([
            'organisation_id' => $this->a->organisation->getKey(),
            'name_en' => $name,
            'unit_price_amount' => $price,
            // The table refuses an amount with no currency beside it.
            'price_currency_code' => $price === null ? null : 'USD',
        ]);
    }

    $order = function (string $direction) use ($headers): array {
        $response = $this
            ->getJson(
                "/api/v1/catalogue/ingredients?query=Qxprice&page=1&per_page=10&sort=unit_price&direction={$direction}",
                $headers,
            )
            ->assertOk();

        return array_column($response->json('data'), 'name_en');
    };

    // A row with no price is not the cheapest one — it is the one somebody has
    // to go and fill in, and it is last in both directions so that pressing the
    // column twice does not bury it under everything that *is* priced.
    expect($order('asc'))->toBe(['Qxprice Cheap', 'Qxprice Dear', 'Qxprice Unpriced'])
        ->and($order('desc'))->toBe(['Qxprice Dear', 'Qxprice Cheap', 'Qxprice Unpriced']);
});

it('orders by the code behind a foreign key, not by the key', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    // Ids are uuid7 and so ascend with creation; the codes descend against
    // them. A sort reading the key rather than the code would come back in the
    // order they were made.
    foreach ([['qxcat-zzz-last', 'Qxcat made first'], ['qxcat-aaa-first', 'Qxcat made second']] as [$code, $name]) {
        $category = IngredientCategory::factory()->create([
            'organisation_id' => null,
            'code' => $code,
        ]);

        Ingredient::factory()->create([
            'organisation_id' => $this->a->organisation->getKey(),
            'name_en' => $name,
            'ingredient_category_id' => $category->getKey(),
        ]);
    }

    $response = $this
        ->getJson(
            '/api/v1/catalogue/ingredients?query=Qxcat&page=1&per_page=10&sort=category&direction=asc',
            $headers,
        )
        ->assertOk();

    expect(array_column($response->json('data'), 'name_en'))
        ->toBe(['Qxcat made second', 'Qxcat made first']);
});

it('refuses a sort it does not offer, a direction it does not understand, and a sort without a page', function (): void {
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);

    $this->getJson('/api/v1/catalogue/ingredients?page=1&sort=notes', $headers)
        ->assertStatus(400)
        ->assertJsonPath('error.code', 'request.invalid')
        ->assertJsonPath('error.details.parameter', 'sort');

    $this->getJson('/api/v1/catalogue/ingredients?page=1&sort=name_en&direction=sideways', $headers)
        ->assertStatus(400)
        ->assertJsonPath('error.details.parameter', 'direction');

    // A keyset walk *is* its ordering — the cursor encodes a position in
    // `(created_at, id)` — so serving the unsorted list under a `sort` the
    // caller believes was applied is the one answer that must not happen.
    $this->getJson('/api/v1/catalogue/ingredients?limit=5&sort=name_en', $headers)
        ->assertStatus(400)
        ->assertJsonPath('error.details.parameter', 'sort');
});

/*
| A kitchen's own photo of an ingredient (BUG-14). The same endpoints serve
| recipes and catalogue items; the ingredient is the one with a platform row
| no kitchen may photograph, so it is the one tested here.
*/

it('saves, serves, replaces and removes an ingredient photo', function (): void {
    Storage::fake('local');
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId()]);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey().'/photo';

    $first = $this->post($url, ['photo' => photoPng('salt.png')], $headers)
        ->assertOk()
        ->json('data.photo');
    $stored = RecordPhoto::withoutTenancy()->sole();

    Storage::disk('local')->assertExists($stored->path);
    expect($first['url'])->toEndWith('/api/v1/media/photos/'.$first['id'])
        ->and($this->getJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), $headers)->json('data.ingredient.photo_url'))->toBe($first['url']);

    // Public: an `<img>` on the customer's shop carries no token.
    $this->app['auth']->forgetGuards();
    $this->get('/api/v1/media/photos/'.$first['id'])->assertOk()->assertHeader('Content-Type', 'image/png');

    $this->actingAs($this->a->user);
    $this->post($url, ['photo' => photoPng('salt.jpg')], $headers)->assertOk();
    Storage::disk('local')->assertMissing($stored->path);
    expect(RecordPhoto::withoutTenancy()->count())->toBe(1);

    $replaced = RecordPhoto::withoutTenancy()->sole();
    $this->deleteJson($url, [], $headers)->assertNoContent();
    Storage::disk('local')->assertMissing((string) $replaced->path);

    // What is left says "no picture", so the slug's stock picture stays off too.
    $left = RecordPhoto::withoutTenancy()->sole();
    expect($left->hasFile())->toBeFalse()
        ->and($this->getJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), $headers)->json('data.ingredient'))
        ->toMatchArray(['photo_url' => null, 'stock_photo_hidden' => true]);
});

/**
 * A real 1×1 PNG. `UploadedFile::fake()->image()` draws its file with GD, which the API container
 * does not have; the upload path itself never needs it — the type is sniffed by fileinfo and the
 * bytes are stored as sent.
 */
function photoPng(string $name = 'photo.png'): UploadedFile
{
    return UploadedFile::fake()->createWithContent(
        $name,
        (string) base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', true),
    );
}

it('takes a platform copy\'s inherited stock picture off, and puts it back with an upload', function (): void {
    Storage::fake('local');
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $peach = Ingredient::factory()->create(['organisation_id' => null, 'slug' => 'peach-'.Str::lower(Str::random(8)), 'name_en' => 'Peach', 'default_unit_id' => gramsId()]);

    // Opening a platform row to edit it takes the kitchen's copy, which keeps the parent's slug.
    $copyId = $this->postJson('/api/v1/catalogue/ingredients/'.$peach->getKey().'/fork', [], $headers)
        ->assertCreated()
        ->json('data.ingredient.id');
    $show = fn (): array => $this->getJson('/api/v1/catalogue/ingredients/'.$copyId, $headers)->json('data.ingredient');

    expect($show())->toMatchArray(['slug' => $peach->slug, 'photo_url' => null, 'stock_photo_hidden' => false]);

    // No upload to remove: the removal is what takes the stock picture off.
    $url = '/api/v1/catalogue/ingredients/'.$copyId.'/photo';
    $this->deleteJson($url, [], $headers)->assertNoContent();
    $none = RecordPhoto::withoutTenancy()->sole();

    expect($show())->toMatchArray(['photo_url' => null, 'stock_photo_hidden' => true]);
    // A "no picture" row has no bytes to serve.
    $this->get('/api/v1/media/photos/'.$none->getKey())->assertNotFound();

    $photo = $this->post($url, ['photo' => photoPng()], $headers)->assertOk()->json('data.photo');
    $this->get('/api/v1/media/photos/'.$photo['id'])->assertOk()->assertHeader('Content-Type', 'image/png');

    expect($show())->toMatchArray(['photo_url' => $photo['url'], 'stock_photo_hidden' => false])
        ->and(RecordPhoto::withoutTenancy()->count())->toBe(1);
});

it('replaces an uploaded photo with the new one, and serves only the new one', function (): void {
    Storage::fake('local');
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $ingredient = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId()]);
    $url = '/api/v1/catalogue/ingredients/'.$ingredient->getKey().'/photo';

    $first = $this->post($url, ['photo' => photoPng('first.png')], $headers)->assertOk()->json('data.photo');
    $second = $this->post($url, ['photo' => photoPng('second.png')], $headers)->assertOk()->json('data.photo');

    expect($second['url'])->not->toBe($first['url'])
        ->and($this->getJson('/api/v1/catalogue/ingredients/'.$ingredient->getKey(), $headers)->json('data.ingredient.photo_url'))->toBe($second['url']);
    $this->get('/api/v1/media/photos/'.$first['id'])->assertNotFound();
    $this->get('/api/v1/media/photos/'.$second['id'])->assertOk();
});

it('refuses a photo on another kitchen\'s ingredient, a platform one, or a file that is not an image', function (): void {
    Storage::fake('local');
    $this->actingAs($this->a->user);
    $headers = catalogueHeaders($this->a);
    $theirs = Ingredient::factory()->create(['organisation_id' => $this->b->organisation->getKey(), 'default_unit_id' => gramsId()]);
    $platform = Ingredient::factory()->create(['organisation_id' => null, 'default_unit_id' => gramsId()]);
    $mine = Ingredient::factory()->create(['organisation_id' => $this->a->organisation->getKey(), 'default_unit_id' => gramsId()]);

    foreach ([$theirs, $platform] as $ingredient) {
        $this->post('/api/v1/catalogue/ingredients/'.$ingredient->getKey().'/photo', ['photo' => photoPng('x.png')], $headers)
            ->assertNotFound();
    }

    $this->post('/api/v1/catalogue/ingredients/'.$mine->getKey().'/photo', ['photo' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf')], $headers + ['Accept' => 'application/json'])
        ->assertStatus(422)
        ->assertJsonPath('error.code', 'validation.failed');

    expect(RecordPhoto::withoutTenancy()->count())->toBe(0);
});
