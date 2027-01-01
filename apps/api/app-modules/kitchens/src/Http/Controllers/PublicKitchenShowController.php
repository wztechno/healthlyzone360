<?php

declare(strict_types=1);

namespace Healthy360\Kitchens\Http\Controllers;

use Carbon\CarbonInterface;
use Healthy360\Kitchens\Models\KitchenServiceSettings;
use Healthy360\Kitchens\Presenters\MarketplaceLocale;
use Healthy360\Kitchens\Services\MarketplaceKitchens;
use Healthy360\Kitchens\Services\MarketplaceProjector;
use Healthy360\Organisations\Models\Organisation;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Tenancy\Database\DatabaseTenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * GET /api/v1/marketplace/kitchens/{kitchen} — anonymous.
 *
 * One kitchen, with its branches, their delivery zones and their operating
 * weeks.
 *
 * A kitchen that is suspended, has no active branch, or is not a kitchen at all
 * answers `404 resource.not_found` — the same answer an identifier that never
 * existed gets. The alternative, a `403` or a "temporarily unavailable" body,
 * would tell an anonymous caller which organisations exist and what the
 * platform has done to them, which is nobody's business but the tenant's.
 *
 * A kitchen the platform has hidden from the marketplace answers by identifier
 * only, never by slug, and says so in `marketplace_hidden`: a business buyer and
 * an existing subscriber still read its name and delivery windows here, and the
 * storefront draws the flag as not found.
 *
 * `paused_until` is the kitchen's own timed pause, for the storefront's banner.
 * It is the only setting that leaves here, and it is on this read rather than the
 * list. The settings row sits behind the kitchen's row policy, so it is read in
 * that kitchen's context, and read rather than created: a `GET` writes nothing.
 */
final class PublicKitchenShowController
{
    public function __construct(
        private readonly MarketplaceKitchens $kitchens,
        private readonly MarketplaceProjector $projector,
        private readonly DatabaseTenantContext $tenantContext,
    ) {}

    /**
     * @throws ApiException
     */
    public function __invoke(Request $request, string $kitchen): JsonResponse
    {
        $locale = MarketplaceLocale::from($request->header('Accept-Language'));

        // Either the identifier or the slug: a client that walked the list holds
        // one, and a human reading a link holds the other. The same convention
        // the kitchen-admin surfaces already use for `{item}` and `{channel}`.
        $byIdentifier = preg_match('/^[0-9a-f-]{36}$/i', $kitchen) === 1;

        $found = $this->kitchens->visible(includeHidden: $byIdentifier)
            ->where(fn ($query) => $query->where('slug', $kitchen)->when(
                $byIdentifier,
                fn ($scoped) => $scoped->orWhere('id', $kitchen),
            ))
            ->first();

        if (! $found instanceof Organisation) {
            throw new ApiException(ErrorCode::ResourceNotFound, 'No kitchen with that identifier is open on the marketplace.');
        }

        return ApiResponse::data(
            [
                ...$this->projector->kitchen($found, $locale),
                'paused_until' => $this->pausedUntil($found),
                'marketplace_hidden' => $found->marketplace_hidden_at !== null,
            ],
            ['locale' => $locale],
        );
    }

    private function pausedUntil(Organisation $kitchen): ?string
    {
        $organisationId = (string) $kitchen->getKey();

        $until = $this->tenantContext->during(null, $organisationId, null, static fn (): ?CarbonInterface => KitchenServiceSettings::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->first()?->paused_until);

        return $until?->isFuture() === true ? $until->toIso8601String() : null;
    }
}
