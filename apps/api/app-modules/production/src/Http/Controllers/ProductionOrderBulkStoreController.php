<?php

declare(strict_types=1);

namespace Healthy360\Production\Http\Controllers;

use Healthy360\Production\Exceptions\ProductionPlanRefused;
use Healthy360\Production\Models\ProductionOrder;
use Healthy360\Production\Presenters\ProductionOrderPresenter;
use Healthy360\Production\Services\ProductionOrderService;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * POST /api/v1/catalogue/production/orders/bulk — a day's draft batches in one
 * call.
 *
 * The Day plan's commit. A person lined up several recipes with a target each
 * and pressed one button, and this opens a draft for every row — **all of them
 * or none**. Four of five batches arriving with no way to tell which one is
 * missing is the outcome the single transaction exists to make impossible
 * (the `PurchaseOrderStoreController` argument, one module over).
 *
 * ## Drafts, so nothing is claimed
 *
 * Each row goes through {@see ProductionOrderService::draft()}, the same door
 * the single create uses. No stock is reserved here and none could be: confirm
 * is still one batch at a time, on the desk.
 *
 * ## A refused row is a 422 on that row
 *
 * Every problem is keyed `items.N.field`, so the surface can put the message
 * on the line that earned it. That includes a recipe version this organisation
 * cannot see — a 404 on the single create, where there is one thing to not
 * find, and a row error here, where "one of these five does not exist" has to
 * say which — and a version that states no output or several.
 *
 * ## One branch, one day
 *
 * `branch_id` and `planned_for` sit beside the rows rather than on them: a day
 * plan is for one kitchen on one day, and a payload that could say otherwise
 * would be two plans.
 *
 * Requires `production.manage_organisation`. `Idempotency-Key` is honoured: a
 * double-pressed button must not open the day twice.
 */
final class ProductionOrderBulkStoreController
{
    use ResolvesProductionOrder;

    /** Batches in one plan. */
    private const int MAX_ITEMS = 20;

    public function __construct(
        private readonly ProductionOrderService $orders,
        private readonly ProductionOrderPresenter $presenter,
    ) {}

    /**
     * @throws ValidationException
     */
    public function __invoke(Request $request, TenantContext $context): JsonResponse
    {
        $organisationId = (string) $context->organisationId();

        $validated = $request->validate([
            'branch_id' => [
                'required',
                'uuid',
                Rule::exists('organisation_branches', 'id')->where('organisation_id', $organisationId),
            ],
            'planned_for' => ProductionOrderStoreController::PLANNED_FOR_RULES,
            'items' => ['required', 'array', 'min:1', 'max:'.self::MAX_ITEMS],
            'items.*.recipe_version_id' => ['required', 'uuid'],
            'items.*.planned_yield' => ['nullable', 'numeric', 'gt:0', 'required_without:items.*.batch_factor'],
            'items.*.batch_factor' => ['nullable', 'numeric', 'gt:0'],
            'items.*.notes' => ['nullable', 'string', 'max:2000'],
        ]);

        /** @var list<array{recipe_version_id: string, planned_yield?: mixed, batch_factor?: mixed, notes?: string|null}> $items */
        $items = array_values($validated['items']);

        $versions = RecipeVersion::query()
            ->withoutGlobalScopes()
            ->where('organisation_id', $organisationId)
            ->whereKey(array_map(static fn (array $item): string => (string) $item['recipe_version_id'], $items))
            ->get()
            ->keyBy(static fn (RecipeVersion $version): string => (string) $version->getKey());

        /** @var list<ProductionOrder> $created */
        $created = DB::transaction(function () use ($items, $versions, $organisationId, $validated, $context): array {
            $created = [];

            foreach ($items as $index => $item) {
                $version = $versions->get((string) $item['recipe_version_id']);

                if (! $version instanceof RecipeVersion) {
                    throw ValidationException::withMessages([
                        "items.{$index}.recipe_version_id" => ['This recipe version does not exist.'],
                    ]);
                }

                try {
                    $created[] = $this->orders->draft(
                        $organisationId,
                        (string) $validated['branch_id'],
                        $version,
                        isset($item['planned_yield']) ? (string) $item['planned_yield'] : null,
                        isset($item['batch_factor']) ? (string) $item['batch_factor'] : null,
                        $context->userId(),
                        $item['notes'] ?? null,
                        $validated['planned_for'] ?? null,
                    );
                } catch (ProductionPlanRefused $refused) {
                    // The recipe is what is wrong, so the recipe's field carries it.
                    throw ValidationException::withMessages([
                        "items.{$index}.recipe_version_id" => [$refused->getMessage()],
                    ]);
                }
            }

            return $created;
        });

        $withCosts = $this->withCosts();

        return ApiResponse::data(
            [
                // In request order: the person confirmed a list and the answer lines up with it.
                'production_orders' => array_map(function (ProductionOrder $order) use ($withCosts): array {
                    $order->loadMissing(ProductionOrderPresenter::RELATIONS);

                    return $this->presenter->summary($order, $withCosts);
                }, $created),
            ],
            ['count' => count($created)],
            status: 201,
        );
    }
}
