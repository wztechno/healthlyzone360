<?php

declare(strict_types=1);

use App\Models\User;
use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\AccessControl\Models\Permission;
use Healthy360\AccessControl\Models\Role;
use Healthy360\AccessControl\Models\RolePermission;
use Healthy360\AccessControl\Services\OrganisationRoles;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\Organisations\Models\Organisation;
use Healthy360\Organisations\Models\OrganisationType;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;

/*
|--------------------------------------------------------------------------
| delivery.take_unassigned_organisation reaches a database already deployed
|--------------------------------------------------------------------------
|
| The seeded world stands in for a deployed one: the permission row is deleted,
| which cascades its grants away, and the migration has to put them back on the
| roles whose job it is and on nobody else's.
|
*/

const TAKE_UNASSIGNED = 'delivery.take_unassigned_organisation';

function takeUnassignedMigration(): object
{
    return require dirname(__DIR__).'/database/migrations/2026_12_31_000001_grant_delivery_take_unassigned_organisation_permission.php';
}

/** @return list<string> the codes of this kitchen's roles that hold it */
function kitchenRolesTakingUnassigned(Organisation $kitchen): array
{
    /** @var list<string> */
    return Role::withoutTenancy()
        ->where('organisation_id', $kitchen->getKey())
        ->whereIn('id', RolePermission::withoutTenancy()
            ->whereIn('permission_id', Permission::query()->where('code', TAKE_UNASSIGNED)->select('id'))
            ->select('role_id'))
        ->orderBy('code')
        ->pluck('code')
        ->all();
}

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    $this->kitchen = Organisation::factory()->create([
        'organisation_type_id' => OrganisationType::query()->where('code', 'kitchen')->sole()->getKey(),
        'country_code' => 'LB',
        'default_currency_code' => 'USD',
        'default_language_code' => 'en',
    ]);
    app(OrganisationRoles::class)->provision((string) $this->kitchen->getKey());

    Permission::query()->where('code', TAKE_UNASSIGNED)->delete();
});

it('hands the code to the driver, the owner and the administrator, and to no other role', function (): void {
    expect(kitchenRolesTakingUnassigned($this->kitchen))->toBe([]);

    takeUnassignedMigration()->up();
    takeUnassignedMigration()->up();

    expect(kitchenRolesTakingUnassigned($this->kitchen))
        ->toBe(['kitchen_driver', 'organisation_admin', 'organisation_owner']);
});

it('leaves alone a driver role the kitchen made itself', function (): void {
    Role::withoutTenancy()
        ->where('organisation_id', $this->kitchen->getKey())
        ->where('code', 'kitchen_driver')
        ->update(['created_by' => User::factory()->create()->getKey()]);

    takeUnassignedMigration()->up();

    expect(kitchenRolesTakingUnassigned($this->kitchen))->toBe(['organisation_admin', 'organisation_owner']);
});

it('takes the code and its grants away again on the way down', function (): void {
    takeUnassignedMigration()->up();
    takeUnassignedMigration()->down();

    expect(Permission::query()->where('code', TAKE_UNASSIGNED)->exists())->toBeFalse()
        ->and(kitchenRolesTakingUnassigned($this->kitchen))->toBe([]);
});
