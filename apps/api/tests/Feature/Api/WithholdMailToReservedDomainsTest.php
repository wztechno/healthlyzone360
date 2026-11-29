<?php

declare(strict_types=1);

use Illuminate\Mail\Message;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Mail;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\Address;

/**
 * `outbound` stands in for Brevo. The guard asks one thing of a mailer — does
 * its transport deliver? — and a test cannot reach Brevo, so this registers a
 * transport that is neither `log` nor `array` and still only records.
 */
beforeEach(function (): void {
    Mail::extend('outbound', fn (): TransportInterface => new ArrayTransport);
    config(['mail.mailers.outbound' => ['transport' => 'outbound']]);
});

/**
 * @param  list<string>  $to
 * @return list<string> the addresses the transport was actually handed
 */
function addressesReachedThrough(string $mailer, array $to): array
{
    Mail::mailer($mailer)->raw('Body', fn (Message $message) => $message->to($to)->subject('Subject'));

    /** @var ArrayTransport $transport */
    $transport = Mail::mailer($mailer)->getSymfonyTransport();

    return $transport->messages()
        ->flatMap(fn (SentMessage $sent): array => array_map(
            fn (Address $address): string => $address->getAddress(),
            $sent->getEnvelope()->getRecipients(),
        ))
        ->values()
        ->all();
}

it('withholds mail to a seeded or demo address', function (string $address): void {
    expect(addressesReachedThrough('outbound', [$address]))->toBe([]);
})->with([
    'seeded kitchen login' => 'owner@healthzone360.test',
    'seeded corporate login' => 'buyer@corp.healthzone360.test',
    'factory address' => 'someone@example.com',
    'factory address on a subdomain' => 'someone@mail.example.org',
    'documentation domain' => 'ahmad.khalil@verdant-kitchen.example',
    'anonymised account' => 'closed-01j@closed.invalid',
    'mixed case' => 'Owner@HealthZone360.TEST',
]);

it('delivers to a real address', function (string $address): void {
    expect(addressesReachedThrough('outbound', [$address]))->toBe([$address]);
})->with([
    'someone@healthy360.com',
    'a domain that merely starts with a reserved word' => 'someone@test.com',
    'a domain that merely ends with one' => 'someone@contest.io',
]);

it('drops only the reserved recipients of a shared message', function (): void {
    expect(addressesReachedThrough('outbound', ['owner@healthzone360.test', 'someone@healthy360.com']))
        ->toBe(['someone@healthy360.com']);
});

it('leaves a mailer that delivers nothing alone, so a seeded login still reads its code from the log', function (): void {
    expect(addressesReachedThrough('array', ['owner@healthzone360.test']))->toBe(['owner@healthzone360.test']);
});
