<?php

declare(strict_types=1);

namespace Healthy360\PlatformAdministration\Http\Controllers;

use Healthy360\PlatformAdministration\Http\Concerns\ReadsPrecondition;
use Healthy360\PlatformAdministration\Http\Concerns\ResolvesAuthenticatedUser;
use Healthy360\PlatformAdministration\Presenters\PlatformKitchenPresenter;
use Healthy360\PlatformAdministration\Services\KitchenLifecycle;
use Healthy360\PlatformAdministration\Services\KitchenOrganisationLocator;
use Healthy360\PlatformAdministration\Services\KitchenOverviewQuery;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Support\Api\Exceptions\ApiException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * POST /api/v1/platform/organisations/kitchens/{organisation}/hide.
 *
 * Takes a live kitchen off the marketplace without suspending it; see
 * `KitchenLifecycle::hide()`.
 */
final class PlatformKitchenHideController
{
    use ReadsPrecondition;
    use ResolvesAuthenticatedUser;

    public function __construct(
        private readonly KitchenOrganisationLocator $locator,
        private readonly KitchenLifecycle $lifecycle,
        private readonly KitchenOverviewQuery $overview,
        private readonly PlatformKitchenPresenter $presenter,
    ) {}

    /**
     * @throws ApiException
     */
    public function __invoke(Request $request, string $organisation): JsonResponse
    {
        $kitchen = $this->lifecycle->hide(
            $this->locator->kitchen($organisation),
            $this->currentUser($request),
            $this->requiredLockVersion($request),
        );

        return ApiResponse::data([
            'kitchen' => $this->presenter->summary($kitchen, $this->overview->forOne($kitchen)),
        ])->withHeaders(['ETag' => '"'.$kitchen->lock_version.'"']);
    }
}
