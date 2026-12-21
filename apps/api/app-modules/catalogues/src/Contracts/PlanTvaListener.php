<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Contracts;

use Healthy360\Catalogues\Models\CatalogueItem;

/**
 * Told when a weekly plan's TVA switch has just changed.
 *
 * **A port, for the reason {@see SellingPlaceRegistry} is one.** The edge runs
 * Subscriptions → Catalogues, and only subscriptions knows who is subscribed. The
 * owner's ruling (2026-12-21) is that every running subscription follows the switch
 * from its next generated day and each subscriber is told; this is how the catalogue
 * says so. `NullPlanTvaListener` is the answer when no subscriptions module is bound.
 */
interface PlanTvaListener
{
    public function planTvaChanged(CatalogueItem $plan): void;
}
