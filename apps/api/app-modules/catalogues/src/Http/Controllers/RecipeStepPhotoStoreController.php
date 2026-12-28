<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Http\Controllers;

use Healthy360\Catalogues\Enums\RecordPhotoSubject;
use Healthy360\Catalogues\Http\Requests\StoreRecordPhotoRequest;
use Healthy360\Catalogues\Services\RecordPhotoService;
use Healthy360\Support\Api\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;

/**
 * POST /api/v1/catalogue/recipe-step-photos — upload a cooking step's photo.
 *
 * It names no step and no recipe: a step has no lasting id and a new recipe has none at all. The
 * caller puts the returned `id` on the step as `photo_id` when it saves the method.
 */
final class RecipeStepPhotoStoreController
{
    public function __construct(private readonly RecordPhotoService $photos) {}

    public function __invoke(StoreRecordPhotoRequest $request): JsonResponse
    {
        $photo = $this->photos->store(RecordPhotoSubject::RecipeStep, Str::uuid7()->toString(), $request->photo());

        return ApiResponse::data(['photo' => ['id' => (string) $photo->getKey(), 'url' => $this->photos->link($photo)]]);
    }
}
