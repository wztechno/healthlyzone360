<?php

declare(strict_types=1);

namespace Healthy360\Production\Http\Controllers;

use Carbon\CarbonImmutable;
use Healthy360\Production\Services\BatchRequirementForecast;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * GET /api/v1/catalogue/production/requirements — what one branch needs on its
 * shelves to make the batches planned for a window.
 *
 * The Requirements page's Batches tab. The order-desk list beside it
 * (`/catalogue/order-desk/requirements`) adds up customers' orders and never
 * sees a batch; this adds up batches and never sees an order. The two answer
 * in one row shape so one table draws both, and they are **not** summed here:
 * a batch often makes the very food an order then sells, and adding the two
 * would buy for it twice.
 *
 * Which batches count, and why a confirmed one is not measured against its
 * own claim, is argued on {@see BatchRequirementForecast}.
 *
 * `branch_id` is required for the order-desk list's reason — there is no
 * organisation-wide shelf — and here it narrows the demand too, because a
 * batch, unlike an order, always belongs to one branch.
 *
 * Requires `production.view_organisation`. There is no money in the response.
 */
final class ProductionRequirementsController
{
    /** A calendar month always fits; the order-desk list's bound. */
    private const int MAX_WINDOW_DAYS = 31;

    public function __construct(private readonly BatchRequirementForecast $forecast) {}

    /**
     * @throws ValidationException
     */
    public function __invoke(Request $request, TenantContext $context): JsonResponse
    {
        $organisationId = (string) $context->organisationId();

        $validated = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'branch_id' => [
                'required',
                'uuid',
                Rule::exists('organisation_branches', 'id')->where('organisation_id', $organisationId),
            ],
        ]);

        $from = CarbonImmutable::createFromFormat('Y-m-d', (string) $validated['from'])->startOfDay();
        $to = CarbonImmutable::createFromFormat('Y-m-d', (string) $validated['to'])->startOfDay();

        if ($to->greaterThan($from->addDays(self::MAX_WINDOW_DAYS - 1))) {
            throw ValidationException::withMessages([
                'to' => 'A requirement window may not exceed '.self::MAX_WINDOW_DAYS.' days.',
            ]);
        }

        $forecast = $this->forecast->forBranch($organisationId, (string) $validated['branch_id'], $from, $to);
        $result = $forecast['result'];

        return ApiResponse::data([
            'requirements' => $result->requirements,
            'not_computable' => [
                'days' => $result->notComputableDays,
                'reasons' => (object) $result->reasons,
            ],
        ], [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'branch_id' => (string) $validated['branch_id'],
            'max_window_days' => self::MAX_WINDOW_DAYS,
            // How many batches the rows were added up from, so an empty list can
            // say whether nothing is planned or everything planned is covered.
            'batch_count' => $forecast['batch_count'],
        ]);
    }
}
