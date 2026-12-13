<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Models;

use Carbon\CarbonImmutable;
use Healthy360\ReferenceData\Models\DietClassification;
use Healthy360\Support\Models\BaseModel;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One diet an ingredient fits.
 *
 * Not tenant-scoped on its own: a row is only ever reached through its
 * ingredient, which is. `organisation_id` mirrors the ingredient's.
 *
 * @property string $id
 * @property string|null $organisation_id null = platform library
 * @property string $ingredient_id
 * @property string $diet_classification_id
 * @property string $source ai | operator | recipe_derived
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 */
class IngredientDietClassification extends BaseModel
{
    /**
     * @return BelongsTo<Ingredient, $this>
     */
    public function ingredient(): BelongsTo
    {
        return $this->belongsTo(Ingredient::class);
    }

    /**
     * @return BelongsTo<DietClassification, $this>
     */
    public function classification(): BelongsTo
    {
        return $this->belongsTo(DietClassification::class, 'diet_classification_id');
    }
}
