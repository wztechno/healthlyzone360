<?php

declare(strict_types=1);

namespace Healthy360\PlatformAdministration\Http\Controllers;

use Healthy360\PlatformAdministration\Http\Concerns\ReadsPrecondition;
use Healthy360\PlatformAdministration\Http\Concerns\ResolvesAuthenticatedUser;
use Healthy360\PlatformAdministration\Http\Requests\RenameKitchenOrganisationRequest;
use Healthy360\PlatformAdministration\Presenters\PlatformKitchenPresenter;
use Healthy360\PlatformAdministration\Services\KitchenLifecycle;
use Healthy360\PlatformAdministration\Services\KitchenOrganisationLocator;
use Healthy360\PlatformAdministration\Services\KitchenOverviewQuery;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Support\Api\Exceptions\ApiException;
use Illuminate\Http\JsonResponse;

/**
 * POST /api/v1/platform/organisations/kitchens/{organisation}/rename.
 *
 * The kitchen's name, never its slug; see `KitchenLifecycle::rename()`.
 */
final class PlatformKitchenRenameController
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
    public function __invoke(RenameKitchenOrganisationRequest $request, string $organisation): JsonResponse
    {
        $kitchen = $this->lifecycle->rename(
            $this->locator->kitchen($organisation),
            $this->currentUser($request),
            $request->name(),
            $this->requiredLockVersion($request),
        );

        return ApiResponse::data([
            'kitchen' => $this->presenter->summary($kitchen, $this->overview->forOne($kitchen)),
        ])->withHeaders(['ETag' => '"'.$kitchen->lock_version.'"']);
    }
}
