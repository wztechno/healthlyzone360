<?php

declare(strict_types=1);

namespace Healthy360\Subscriptions\Jobs;

use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Customers\Models\CustomerAccount;
use Healthy360\Kitchens\Services\KitchenServiceSettingsLookup;
use Healthy360\Orders\OrderDesk\Services\DeskCustomerDirectory;
use Healthy360\Subscriptions\Models\Subscription;
use Healthy360\Support\Alerts\TwilioSms;
use Healthy360\Support\Mail\NoticeMessage;
use Healthy360\Tenancy\Database\DatabaseTenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Tells one subscriber their plan now charges TVA, or no longer does: an email, and a
 * text when Twilio is configured. The pattern, and every reason behind it, is
 * `SendCustomerOrderNotice`'s — ids only on the queue, the kitchen's context set
 * first, `sendNow()`, and no retry.
 *
 * The figures are read when it runs, in the kitchen's context: the plan's name, the
 * kitchen's rate, and the day price the subscriber was sold at with the TVA on top,
 * rounded half-up as a generated day's order is. Days already generated keep their
 * price, and the notice says so.
 */
final class SendSubscriptionTvaNotice implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public function __construct(public string $subscriptionId, public bool $tvaApplies) {}

    public function handle(DatabaseTenantContext $tenantContext, DeskCustomerDirectory $directory, TwilioSms $sms, KitchenServiceSettingsLookup $settings): void
    {
        $subscription = Subscription::query()->whereKey($this->subscriptionId)->first();

        if (! $subscription instanceof Subscription || ! $subscription->status->isLive()) {
            return;
        }

        [$account, $plan, $rate] = $tenantContext->during(null, $subscription->organisation_id, null, fn (): array => [
            CustomerAccount::query()->whereKey($subscription->customer_account_id)->first(),
            CatalogueItem::withoutTenancy()->whereKey($subscription->catalogue_item_id)->first(),
            (string) $settings->for($subscription->organisation_id)->tva_rate_percent,
        ]);

        if (! $account instanceof CustomerAccount || ! $plan instanceof CatalogueItem) {
            return;
        }

        $contacts = collect($directory->contactPointsFor([$account])[(string) $account->getKey()] ?? []);
        $email = $contacts->firstWhere('channel', 'email');
        $phone = $contacts->firstWhere('channel', 'phone');
        $locale = $this->locale($account, $subscription);

        $dayMinor = $subscription->effective_day_price_minor;
        $basisPoints = (int) round((float) $rate * 100);
        $totalMinor = $this->tvaApplies ? $dayMinor + intdiv($dayMinor * $basisPoints + 5000, 10000) : $dayMinor;

        $key = 'notices.subscription.'.($this->tvaApplies ? 'tva_on' : 'tva_off');
        $details = [
            'plan' => $locale === 'ar' && $plan->name_ar !== '' ? $plan->name_ar : $plan->name_en,
            'kitchen' => (string) DB::table('organisations')->where('id', $subscription->organisation_id)->value('name'),
            'rate' => rtrim(rtrim($rate, '0'), '.'),
            'total' => $this->money($totalMinor, $subscription->currency_code),
        ];
        $heading = (string) __("{$key}.heading", $details, $locale);

        if ($email !== null) {
            try {
                Mail::to($email['value'])->sendNow(new NoticeMessage(
                    'subscription_tva',
                    $heading,
                    [(string) __("{$key}.body", $details, $locale), (string) __('notices.subscription.generated_days', [], $locale)],
                    $account->user_id === null ? null : (string) __('notices.subscription.action', [], $locale),
                    $account->user_id === null ? null : rtrim((string) config('app.frontend_url'), '/').'/customer/subscriptions/'.$subscription->getKey(),
                    $locale,
                ));
            } catch (Throwable $e) {
                report($e);
            }
        }

        if ($phone !== null) {
            $sms->send($phone['value'], $heading);
        }
    }

    /** The account's own choice, then the person's, then the kitchen's. */
    private function locale(CustomerAccount $account, Subscription $subscription): string
    {
        $preferred = $account->preferred_language_code
            ?? ($account->user_id === null ? null : DB::table('user_profiles')->where('user_id', $account->user_id)->value('preferred_language_code'))
            ?? DB::table('organisations')->where('id', $subscription->organisation_id)->value('default_language_code');

        return $preferred === 'ar' ? 'ar' : 'en';
    }

    /** Minor units in the currency's own places: LBP has none, USD two. */
    private function money(int $minor, string $currency): string
    {
        $places = (int) (DB::table('currencies')->where('code', $currency)->value('minor_units') ?? 2);

        return number_format($minor / 10 ** $places, $places).' '.$currency;
    }
}
