<?php

declare(strict_types=1);

namespace App\Listeners;

use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\Mime\Address;

/**
 * Keeps mail for seeded and demo accounts away from the delivery provider.
 *
 * Every seeded login, every factory-built address and every anonymised account
 * lives on a domain RFC 2606 / RFC 6761 reserve so that it can never resolve —
 * `healthzone360.test`, `example.com`, `closed.invalid`. Handing those to Brevo
 * costs a send from the daily quota and comes back as a bounce, and a sender
 * whose mail mostly bounces is a sender the provider restricts.
 *
 * This is the one place that decides, because `MessageSending` is the one event
 * every message passes — mailables, queued mailables and notifications alike —
 * so no call site has to remember to ask.
 *
 * A mailer that delivers nothing (`log`, `array`) is left alone: a developer
 * signing in as a seeded account still reads the passcode out of the mail log.
 */
final class WithholdMailToReservedDomains
{
    /** @var list<string> */
    private const array TRANSPORTS_THAT_DELIVER_NOTHING = ['log', 'array'];

    private const string RESERVED_DOMAIN = '/(^|\.)(test|example|invalid|localhost|example\.(com|net|org))$/';

    /**
     * `false` cancels the send; `null` lets it, and any later listener, proceed.
     */
    public function handle(MessageSending $event): ?bool
    {
        $mailer = (string) ($event->data['mailer'] ?? config('mail.default'));

        if (in_array(config("mail.mailers.{$mailer}.transport"), self::TRANSPORTS_THAT_DELIVER_NOTHING, true)) {
            return null;
        }

        $message = $event->message;
        $to = array_values(array_filter($message->getTo(), $this->isDeliverable(...)));
        $cc = array_values(array_filter($message->getCc(), $this->isDeliverable(...)));
        $bcc = array_values(array_filter($message->getBcc(), $this->isDeliverable(...)));

        $withheld = count($message->getTo()) + count($message->getCc()) + count($message->getBcc())
            - count($to) - count($cc) - count($bcc);

        if ($withheld === 0) {
            return null;
        }

        Log::info('Mail withheld from a reserved domain: a seeded or demo address cannot receive it.', [
            'mailer' => $mailer,
            'withheld' => $withheld,
            'cancelled' => $to === [],
        ]);

        // Nobody real is the primary recipient, so there is nothing left to send.
        if ($to === []) {
            return false;
        }

        $message->to(...$to)->cc(...$cc)->bcc(...$bcc);

        return null;
    }

    private function isDeliverable(Address $address): bool
    {
        return preg_match(self::RESERVED_DOMAIN, Str::lower(Str::afterLast($address->getAddress(), '@'))) !== 1;
    }
}
