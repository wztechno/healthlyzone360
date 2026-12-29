<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Http\Controllers;

use Healthy360\Recipes\Services\RecipeUsualShares;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;

/** GET /api/v1/catalogue/recipes/usual-shares — what share of a batch each ingredient usually is. */
final class RecipeUsualShareIndexController
{
    public function __invoke(RecipeUsualShares $shares): JsonResponse
    {
        return ApiResponse::data($shares->all());
    }
}
