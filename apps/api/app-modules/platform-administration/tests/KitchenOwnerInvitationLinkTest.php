<?php

declare(strict_types=1);

use Healthy360\PlatformAdministration\Services\KitchenOwners;

/*
| The owner email's button opens Create an account and returns to the invitation.
| The app reads `returnTo` through two decodes (URL parsing, then expo-router's own),
| so two decodes here must give back the invitation path exactly.
*/

it('opens registration carrying the invitation as the return', function (): void {
    config(['app.frontend_url' => 'https://app.example.test/']);

    $url = KitchenOwners::acceptUrl('tok_En-1');

    expect($url)->toStartWith('https://app.example.test/register?returnTo=');

    parse_str((string) parse_url($url, PHP_URL_QUERY), $query);

    expect(rawurldecode($query['returnTo']))->toBe('/invitations/tok_En-1');
});
