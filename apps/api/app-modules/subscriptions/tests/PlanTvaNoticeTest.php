<?php

declare(strict_types=1);

use Healthy360\AccessControl\Database\Seeders\AccessControlSeeder;
use Healthy360\Catalogues\Tests\Fixtures\CatalogueWorld;
use Healthy360\Kitchens\Services\KitchenServiceSettingsLookup;
use Healthy360\Orders\OrderDesk\Services\DeskCustomerDirectory;
use Healthy360\Organisations\Database\Seeders\OrganisationTypeSeeder;
use Healthy360\ReferenceData\Database\Seeders\ReferenceDataSeeder;
use Healthy360\Subscriptions\Enums\SubscriptionStatus;
use Healthy360\Subscriptions\Jobs\SendSubscriptionTvaNotice;
use Healthy360\Subscriptions\Models\Subscription;
use Healthy360\Subscriptions\Services\SubscriptionService;
use Healthy360\Subscriptions\Tests\Fixtures\SubscriptionWorld;
use Healthy360\Support\Alerts\TwilioSms;
use Healthy360\Support\Mail\NoticeMessage;
use Healthy360\Tenancy\Database\DatabaseTenantContext;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;

/*
|--------------------------------------------------------------------------
| A plan's TVA switch reaches its running subscribers (TVA slice 1)
|--------------------------------------------------------------------------
|
| The owner's ruling (2026-12-21): every running subscription follows the
| switch from its next generated day, and each subscriber is told. Running
| means active or paused; a cancelled or completed one is charged nothing
| more, so it is told nothing.
|
*/

beforeEach(function (): void {
    $this->seed([ReferenceDataSeeder::class, OrganisationTypeSeeder::class, AccessControlSeeder::class]);

    $this->world = SubscriptionWorld::build('tva-plan@kitchen.test', perDayMinor: 2000);
    $this->subscription = app(SubscriptionService::class)->create(SubscriptionWorld::request($this->world));
});

/** Another subscription to the same plan, in the given state. */
function planTvaSubscriber(Subscription $from, SubscriptionStatus $status): Subscription
{
    $copy = $from->replicate();
    $copy->status = $status;
    // The terminal states carry their stamp, as the CHECK asks.
    $copy->cancelled_at = $status === SubscriptionStatus::Cancelled ? now() : null;
    $copy->completed_at = $status === SubscriptionStatus::Completed ? now() : null;
    $copy->save();

    return $copy;
}

function flipPlanTva(object $test, object $world, bool $on, int $lockVersion): void
{
    $test->actingAs($world->tenant->user);

    $test->patchJson(
        '/api/v1/catalogue/items/'.$world->plan->getKey(),
        ['tva_applies' => $on],
        CatalogueWorld::headers($world->tenant) + ['If-Match' => '"'.$lockVersion.'"'],
    )->assertOk();
}

it('queues one notice for each running subscription and none for an ended one', function (): void {
    $paused = planTvaSubscriber($this->subscription, SubscriptionStatus::Paused);
    planTvaSubscriber($this->subscription, SubscriptionStatus::Cancelled);
    planTvaSubscriber($this->subscription, SubscriptionStatus::Completed);
    Queue::fake();

    flipPlanTva($this, $this->world, true, $this->world->plan->fresh()->lock_version);

    Queue::assertPushed(SendSubscriptionTvaNotice::class, 2);
    Queue::assertPushed(SendSubscriptionTvaNotice::class, fn (SendSubscriptionTvaNotice $job): bool => $job->subscriptionId === (string) $this->subscription->getKey() && $job->tvaApplies);
    Queue::assertPushed(SendSubscriptionTvaNotice::class, fn (SendSubscriptionTvaNotice $job): bool => $job->subscriptionId === (string) $paused->getKey());
});

it('tells nobody when the switch did not move, or on an edit of something else', function (): void {
    Queue::fake();
    $version = $this->world->plan->fresh()->lock_version;

    flipPlanTva($this, $this->world, false, $version);

    $this->patchJson(
        '/api/v1/catalogue/items/'.$this->world->plan->getKey(),
        ['name_en' => 'Balanced, renamed'],
        CatalogueWorld::headers($this->world->tenant) + ['If-Match' => '"'.($version + 1).'"'],
    )->assertOk();

    Queue::assertNothingPushed();
});

it('mails the plan, the kitchen\'s rate and the new day total with TVA', function (): void {
    Mail::fake();
    app(KitchenServiceSettingsLookup::class)->for((string) $this->world->organisation->getKey());

    (new SendSubscriptionTvaNotice((string) $this->subscription->getKey(), true))->handle(
        app(DatabaseTenantContext::class),
        app(DeskCustomerDirectory::class),
        app(TwilioSms::class),
        app(KitchenServiceSettingsLookup::class),
    );

    // 20.00 a day, plus 11%: 2.20, rounded half-up on the minor unit as a generated day is.
    Mail::assertSent(NoticeMessage::class, static fn (NoticeMessage $mail): bool => $mail->kind === 'subscription_tva'
        && str_contains($mail->heading, 'Balanced 2 meals a day')
        && str_contains(implode(' ', $mail->lines), '11%')
        && str_contains(implode(' ', $mail->lines), '22.20 USD'));
});
