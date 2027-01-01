<?php

declare(strict_types=1);

use App\Models\User;
use Healthy360\Audit\Models\AuditLog;
use Healthy360\Catalogues\Models\SalesChannel;
use Healthy360\Organisations\Enums\OrganisationStatus;
use Healthy360\Organisations\Models\Organisation;
use Tests\SeedDatabaseOnce;

/*
|--------------------------------------------------------------------------
| Hiding a live kitchen from the marketplace, and renaming one
|--------------------------------------------------------------------------
*/

pest()->use(SeedDatabaseOnce::class);

beforeEach(function (): void {
    $this->kitchen = Organisation::query()->where('slug', 'verdant-kitchen')->sole();
    $this->headers = firstPartyHeaders() + [
        'X-Organisation-Id' => (string) Organisation::query()->where('slug', 'healthy360-operations')->sole()->getKey(),
    ];

    $this->press = fn (string $verb, ?int $version = null, array $body = []) => $this->postJson(
        "/api/v1/platform/organisations/kitchens/verdant-kitchen/{$verb}",
        $body,
        $this->headers + ['If-Match' => '"'.($version ?? $this->kitchen->refresh()->lock_version).'"'],
    );

    $this->actingAs(User::query()->where('email', 'ops@healthy360.test')->sole());
});

it('hides a kitchen and shows it again, leaving it active and audited', function (): void {
    $hidden = ($this->press)('hide')->assertOk()->assertJsonPath('data.kitchen.status', 'active');

    expect($hidden->json('data.kitchen.marketplace_hidden_at'))->not->toBeNull();
    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertNotFound();

    ($this->press)('unhide')->assertOk()->assertJsonPath('data.kitchen.marketplace_hidden_at', null);
    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertOk();

    expect(AuditLog::query()->whereIn('action', ['platform.kitchen_hidden', 'platform.kitchen_unhidden'])->count())->toBe(2);
});

it('refuses a repeat, a stale version and a suspended kitchen', function (): void {
    ($this->press)('unhide')->assertConflict();
    ($this->press)('hide', 9999)->assertConflict();

    ($this->press)('hide')->assertOk();
    ($this->press)('hide')->assertConflict();
    ($this->press)('unhide')->assertOk();

    $this->kitchen->forceFill(['status' => OrganisationStatus::Suspended])->save();
    ($this->press)('hide')->assertConflict();
});

it('renames a kitchen and its own channels, and keeps its slug', function (): void {
    $channels = SalesChannel::withoutTenancy()->where('organisation_id', $this->kitchen->getKey())->orderBy('id')->get();
    $channels[0]->forceFill(['name_en' => 'Verdant Kitchen web shop'])->save();
    $channels[1]->forceFill(['name_en' => 'Corner counter'])->save();

    ($this->press)('rename', body: ['name' => '  Green Fork  '])->assertOk()
        ->assertJsonPath('data.kitchen.name', 'Green Fork')
        ->assertJsonPath('data.kitchen.slug', 'verdant-kitchen');

    $this->getJson('/api/v1/marketplace/kitchens/verdant-kitchen')->assertOk()->assertJsonPath('data.name', 'Green Fork');

    expect($channels[0]->refresh()->name_en)->toBe('Green Fork web shop')
        ->and($channels[1]->refresh()->name_en)->toBe('Corner counter')
        ->and(AuditLog::query()->where('action', 'platform.kitchen_renamed')->sole()->metadata)
        ->toMatchArray(['from_name' => 'Verdant Kitchen', 'to_name' => 'Green Fork']);
});

it('refuses a blank name, a stale version and a closed kitchen', function (): void {
    ($this->press)('rename', body: ['name' => '   '])->assertUnprocessable();
    ($this->press)('rename', 9999, ['name' => 'Green Fork'])->assertConflict();

    $this->kitchen->forceFill(['status' => OrganisationStatus::Closed])->save();
    ($this->press)('rename', body: ['name' => 'Green Fork'])->assertConflict();
});
