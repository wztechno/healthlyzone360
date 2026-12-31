<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\AccessControl\Services\PermissionRegistry;
use Healthy360\Kitchens\Tests\Fixtures\KitchenWorld;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;

/*
|--------------------------------------------------------------------------
| A page in a role's menu is a page the server answers
|--------------------------------------------------------------------------
|
| The kitchen's menu is decided in the app and its reads are decided here, and the
| two drifted: ten pages sat in menus whose reads refused. One file now states who
| gets which page. `role-pages.test.ts` holds the app's own rules to it; this
| sends the reads. Real requests rather than a comparison of route middleware,
| because some permissions are asked inside controllers and services.
|
*/

/**
 * @return array{roles: array<string, array{permissions: list<string>, pages: array<string, string>}>, reads: array<string, list<string>>, editOnly: list<string>}
 */
function rolePages(): array
{
    static $matrix = null;

    /** @var array{roles: array<string, array{permissions: list<string>, pages: array<string, string>}>, reads: array<string, list<string>>, editOnly: list<string>} */
    return $matrix ??= json_decode(
        (string) file_get_contents(dirname(__DIR__, 5).'/packages/permissions/src/testing/kitchen-role-pages.json'),
        true,
        flags: JSON_THROW_ON_ERROR,
    );
}

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);
});

it('states the permissions each role really has', function (string $role): void {
    expect(PermissionRegistry::templateRoles()[$role]['permissions'])
        ->toEqualCanonicalizing(rolePages()['roles'][$role]['permissions']);
})->with(fn (): array => array_keys(rolePages()['roles']));

it('answers every read of the pages a role is shown, and refuses the ones it is not', function (string $role): void {
    ['roles' => $roles, 'reads' => $reads, 'editOnly' => $editOnly] = rolePages();
    $kitchen = KitchenWorld::kitchen("{$role}@kitchen.test", $roles[$role]['permissions']);
    $this->actingAs($kitchen->user);

    $headers = [
        'X-Organisation-Id' => (string) $kitchen->organisation->getKey(),
        'X-Branch-Id' => (string) $kitchen->branch->getKey(),
    ];
    $statuses = [];
    $wrong = [];

    foreach ($reads as $page => $paths) {
        $answers = [];

        foreach ($paths as $path) {
            $uri = '/api/v1'.strtr($path, [
                '{organisation}' => $headers['X-Organisation-Id'],
                '{branch}' => $headers['X-Branch-Id'],
                '{today}' => now()->toDateString(),
            ]);
            $answers[$path] = $statuses[$uri] ??= $this->getJson($uri, $headers)->getStatusCode();
        }

        if (array_key_exists($page, $roles[$role]['pages'])) {
            // 200 and not merely "not 403": a page whose read is a 404 or a 422 is broken too.
            $failed = array_filter($answers, static fn (int $status): bool => $status !== 200);

            if ($failed !== []) {
                $wrong["{$page} is shown, and fails"] = $failed;
            }
        } elseif (! in_array($page, $editOnly, true) && ! in_array(403, $answers, true)) {
            $wrong["{$page} is hidden, and nothing refuses it"] = $answers;
        }
    }

    expect($wrong)->toBe([]);
})->with(fn (): array => array_keys(rolePages()['roles']));
