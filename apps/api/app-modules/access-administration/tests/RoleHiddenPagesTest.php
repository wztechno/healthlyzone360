<?php

declare(strict_types=1);

use Healthy360\AccessAdministration\Tests\Fixtures\AccessWorld;
use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\AccessControl\Models\Role;
use Healthy360\AccessControl\Services\OrganisationRoles;
use Healthy360\Audit\Models\AuditLog;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Illuminate\Support\Facades\Schema;

/*
|--------------------------------------------------------------------------
| The kitchen pages a role hides
|--------------------------------------------------------------------------
|
| Hiding a page is a choice about a screen. What is pinned here is that it is
| stored, that nothing is hidden until somebody hides it, and that it never
| changes what a role may do: the server goes on answering for the data, because
| other pages read it.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
    $this->tenant = AccessWorld::kitchen('admin@verdant.test');
    $this->actingAs($this->tenant->user);
    $this->headers = AccessWorld::headers($this->tenant);
    $this->roles = "/api/v1/organisations/{$this->tenant->organisation->getKey()}/roles";
});

/**
 * @param  array<string, mixed>  $extra
 * @return array<string, mixed>
 */
function roleBody(array $extra = []): array
{
    return ['name_en' => 'Line cook', 'name_ar' => 'طاهٍ', 'permissions' => ['inventory.view_organisation'], ...$extra];
}

it('hides nothing on any role that existed before, a kitchen\'s copies included', function (): void {
    app(OrganisationRoles::class)->provision((string) $this->tenant->organisation->getKey());

    expect(Role::withoutTenancy()->get()->every(fn (Role $role): bool => $role->hidden_pages === []))->toBeTrue();

    $this->getJson("{$this->roles}/{$this->tenant->role->getKey()}", $this->headers)
        ->assertOk()->assertJsonPath('data.role.hidden_pages', []);
});

it('stores what a role hides, replaces it, and leaves its permissions alone', function (): void {
    $created = $this->postJson($this->roles, roleBody(['code' => 'line_cook', 'hidden_pages' => ['suppliers', 'procurement']]), $this->headers)
        ->assertCreated()
        ->assertJsonPath('data.role.hidden_pages', ['procurement', 'suppliers'])
        ->assertJsonPath('data.role.permissions', ['inventory.view_organisation']);
    $url = "{$this->roles}/{$created->json('data.role.id')}";

    $this->patchJson($url, roleBody(['hidden_pages' => ['suppliers']]), $this->headers + AccessWorld::ifMatch(0))
        ->assertOk()
        ->assertJsonPath('data.role.hidden_pages', ['suppliers'])
        ->assertJsonPath('data.role.permissions', ['inventory.view_organisation']);
    $this->getJson($url, $this->headers)->assertJsonPath('data.role.hidden_pages', ['suppliers']);

    // A client from before the field says nothing about it, and must not show a page again.
    $this->patchJson($url, roleBody(), $this->headers + AccessWorld::ifMatch(1))
        ->assertOk()->assertJsonPath('data.role.hidden_pages', ['suppliers']);

    $this->patchJson($url, roleBody(['hidden_pages' => []]), $this->headers + AccessWorld::ifMatch(2))
        ->assertOk()->assertJsonPath('data.role.hidden_pages', []);

    expect(AuditLog::query()->where('action', 'role.updated')->oldest('id')->first()?->metadata['hidden_pages'])->toBe(['suppliers']);
});

it('refuses to hide the roles page, and a key that is no page key', function (mixed $pages): void {
    $this->postJson($this->roles, roleBody(['code' => 'line_cook', 'hidden_pages' => $pages]), $this->headers)
        ->assertUnprocessable()
        ->assertJsonPath('error.code', 'validation.failed');
})->with([
    'the roles page' => [['roles']],
    'an address' => [['/kitchen/stock']],
    'twice the same' => [['stock', 'stock']],
    'not a list' => ['stock'],
]);

it('keeps the write to whoever may manage roles', function (): void {
    $viewer = AccessWorld::colleague($this->tenant, 'viewer@verdant.test', AccessWorld::VIEWER_PERMISSIONS);
    $role = AccessWorld::role($this->tenant->organisation, 'line_cook', []);

    $this->actingAs($viewer->user)
        ->patchJson("{$this->roles}/{$role->getKey()}", roleBody(['hidden_pages' => ['stock']]), $this->headers + AccessWorld::ifMatch(0))
        ->assertForbidden();

    expect($role->fresh()?->hidden_pages)->toBe([]);
});

it('tells the session nothing until a role hides a page', function (): void {
    $this->getJson('/api/v1/me', $this->headers)->assertOk()->assertJsonPath('data.active_context.role_pages', []);
});

it('tells the session each role\'s own grants and hidden pages, and takes no permission away', function (): void {
    $cook = AccessWorld::colleague($this->tenant, 'cook@verdant.test', ['inventory.view_organisation', 'recipe.view_organisation'], 'cook');
    $driver = AccessWorld::role($this->tenant->organisation, 'driver', ['delivery.take_unassigned_organisation']);
    AccessWorld::assign((object) ['organisation' => $this->tenant->organisation, 'membership' => $cook->membership], $driver);

    $this->patchJson("{$this->roles}/{$cook->role->getKey()}", roleBody([
        'permissions' => ['inventory.view_organisation', 'recipe.view_organisation'],
        'hidden_pages' => ['suppliers'],
    ]), $this->headers + AccessWorld::ifMatch(0))->assertOk();

    $context = $this->actingAs($cook->user)->getJson('/api/v1/me', $this->headers)->assertOk()->json('data.active_context');

    expect($context['role_pages'])->toEqualCanonicalizing([
        ['permissions' => ['inventory.view_organisation', 'recipe.view_organisation'], 'hidden_pages' => ['suppliers']],
        ['permissions' => ['delivery.take_unassigned_organisation'], 'hidden_pages' => []],
    ])->and($context['permissions'])->toEqualCanonicalizing([
        'inventory.view_organisation', 'recipe.view_organisation', 'delivery.take_unassigned_organisation',
    ]);

    // The page is hidden; its data is not.
    $this->getJson('/api/v1/catalogue/procurement/suppliers', $this->headers)->assertOk();
});

it('leaves out a role that has ended', function (): void {
    $this->tenant->role->update(['hidden_pages' => ['team']]);
    $ended = AccessWorld::assign($this->tenant, AccessWorld::role($this->tenant->organisation, 'summer', ['inventory.view_organisation']));
    $ended->forceFill(['expires_at' => now()->subDay()])->save();

    expect($this->getJson('/api/v1/me', $this->headers)->json('data.active_context.role_pages'))->toHaveCount(1);
});

it('goes and comes back with its migration, and takes only the choices with it', function (): void {
    $migration = require base_path('app-modules/access-control/database/migrations/2026_12_31_000201_add_hidden_pages_to_roles_table.php');
    $this->tenant->role->update(['hidden_pages' => ['team']]);

    $migration->down();
    expect(Schema::hasColumn('roles', 'hidden_pages'))->toBeFalse();

    $migration->up();
    expect($this->tenant->role->fresh()?->hidden_pages)->toBe([])
        ->and(Role::withoutTenancy()->whereKey($this->tenant->role->getKey())->sole()->code)->toBe('administrator');
});
