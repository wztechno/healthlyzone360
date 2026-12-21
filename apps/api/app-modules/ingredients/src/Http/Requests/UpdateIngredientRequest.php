<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Http\Requests;

use Healthy360\Ingredients\Enums\AvailabilityTier;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;

/**
 * Validation for a partial ingredient update.
 *
 * `slug` is not editable: it is the stable handle a re-import and an operator
 * edit both key on, and renaming it would make the next import create a
 * duplicate instead of converging. `status` is not editable either — status
 * changes are lifecycle actions with their own routes and audit actions
 * (master plan v2 §4.15).
 */
class UpdateIngredientRequest extends StoreIngredientRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name_en' => ['sometimes', 'required', 'string', 'max:255'],
            // Optional, as it is on create: a blank Arabic name is stored as an
            // empty string there, so an edit that leaves it blank must not be
            // the first place it is refused (BUG-06).
            'name_ar' => ['sometimes', 'nullable', 'string', 'max:255'],
            'ingredient_category_id' => ['sometimes', 'nullable', 'uuid', Rule::exists('ingredient_categories', 'id')],
            'ingredient_subcategory_id' => ['sometimes', 'nullable', 'uuid', Rule::exists('ingredient_categories', 'id')],
            'default_unit_id' => ['sometimes', 'required', 'uuid', Rule::exists('measurement_units', 'id')],
            'purchase_unit_id' => ['sometimes', 'nullable', 'uuid', Rule::exists('measurement_units', 'id')],
            'composition' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'items_per_unit' => ['sometimes', 'nullable', 'numeric', 'gt:0', 'max:99999999.99'],
            // `min` at the column's own precision, not `gt:0`: `decimal(12,4)`
            // under a `> 0` CHECK would round `0.00001` to `0.0000` and answer
            // a 500 where a 422 belongs.
            'grams_per_unit' => ['sometimes', 'nullable', 'numeric', 'min:0.0001', 'max:99999999.9999'],
            'yield_factor' => ['sometimes', 'required', 'numeric', 'gt:0', 'max:99.9999'],
            'availability_tier' => ['sometimes', 'nullable', new Enum(AvailabilityTier::class)],
            // `required` rather than `nullable`, mirroring `yield_factor`: the
            // column has no null state, so a PATCH either says which of the two
            // values it wants or does not mention the field at all.
            'is_sellable' => ['sometimes', 'required', 'boolean'],
            'tva_applies' => ['sometimes', 'required', 'boolean'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
            ...StoreIngredientRequest::priceRules(),
            ...StoreIngredientRequest::packagingRules(),
            ...StoreIngredientRequest::referenceRules(),
            ...StoreIngredientRequest::dietRules(),
        ];
    }
}
