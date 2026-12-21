<?php

declare(strict_types=1);

namespace Healthy360\Subscriptions\Services;

use Healthy360\Catalogues\Contracts\PlanTvaListener;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Subscriptions\Enums\SubscriptionStatus;
use Healthy360\Subscriptions\Jobs\SendSubscriptionTvaNotice;
use Healthy360\Subscriptions\Models\Subscription;

/**
 * The catalogue's `PlanTvaListener`: one notice for each running subscription to the
 * plan, active or paused. An ended one is charged nothing more, so it is told nothing.
 *
 * Queued after the commit, so a rolled-back save tells nobody.
 */
final class PlanTvaNotices implements PlanTvaListener
{
    public function planTvaChanged(CatalogueItem $plan): void
    {
        Subscription::query()
            ->where('organisation_id', $plan->organisation_id)
            ->where('catalogue_item_id', $plan->getKey())
            ->whereIn('status', [SubscriptionStatus::Active->value, SubscriptionStatus::Paused->value])
            ->pluck('id')
            ->each(fn (string $id) => SendSubscriptionTvaNotice::dispatch($id, (bool) $plan->tva_applies)->afterCommit());
    }
}
