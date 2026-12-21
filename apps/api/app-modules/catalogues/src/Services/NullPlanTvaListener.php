<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Services;

use Healthy360\Catalogues\Contracts\PlanTvaListener;
use Healthy360\Catalogues\Models\CatalogueItem;

/**
 * Nobody to tell when no subscriptions module is installed.
 */
final class NullPlanTvaListener implements PlanTvaListener
{
    public function planTvaChanged(CatalogueItem $plan): void {}
}
