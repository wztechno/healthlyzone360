<?php

declare(strict_types=1);

namespace Healthy360\Delivery\Http\Controllers;

use Healthy360\Delivery\Models\DeliveryJob;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * GET /api/v1/driver/jobs/count — how many live runs the caller holds.
 *
 * What the workspace page asks to decide whether a colleague who is not a driver
 * has a delivery to do. A number and nothing else: the run sheet beside it carries
 * customers' names, doors and allergens, and nobody should load those to draw a tile.
 */
final class DriverJobCountController
{
    public function __invoke(): JsonResponse
    {
        return ApiResponse::data([
            'assigned' => DeliveryJob::query()
                ->where('driver_user_id', (string) auth()->id())
                ->whereNotIn('status', DriverJobIndexController::CLOSED_STATUSES)
                ->count(),
        ]);
    }
}
