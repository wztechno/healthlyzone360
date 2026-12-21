<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Http\Requests;

use Healthy360\Catalogues\Enums\ProductionMode;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\Enum;

/**
 * Validation for editing a catalogue item.
 *
 * `slug` and `item_type` are deliberately **not** in these rules and are
 * refused by the service rather than stripped here. Silently dropping a field
 * a client believed it was writing is how a caller learns nothing; a 422 that
 * says "a slug is fixed when the item is created" teaches the rule once.
 *
 * `status` is absent for the §4.15 reason: publication and retirement are POST
 * sub-resource actions with their own permission and their own audit events,
 * never a status field on an update.
 */
class UpdateCatalogueItemRequest extends FormRequest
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
            'name_en' => ['sometimes', 'string', 'max:255'],
            'name_ar' => ['sometimes', 'nullable', 'string', 'max:255'],
            'description_en' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'description_ar' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'composition' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'kitchen_category' => ['sometimes', 'nullable', 'string', 'max:120'],
            'kitchen_subcategory' => ['sometimes', 'nullable', 'string', 'max:120'],
            'product_category_id' => ['sometimes', 'nullable', 'uuid'],
            'production_mode' => ['sometimes', 'nullable', new Enum(ProductionMode::class)],
            'recipe_id' => ['sometimes', 'nullable', 'uuid'],

            // Not `nullable`: the column is NOT NULL and defaults to one, so an
            // explicit null is a client saying something it cannot mean and is
            // told so. `min` is the column's own three-place precision, so a
            // value that would round to `0.000` is a named 422 here rather than
            // a 500 from the `portion_factor > 0` CHECK.
            'portion_factor' => ['sometimes', 'numeric', 'min:0.001', 'max:999.999'],
            /*
            | What a kitchen makes for itself and sells off the shelf (PROD1).
            |
            | The eligibility rule behind the flag — a production mode, and an
            | ingredient a published recipe version actually outputs — lives in
            | the service with every other cross-field refusal, so these three
            | are plain shape checks and nothing more.
            */
            'sells_from_finished_stock' => ['sometimes', 'boolean'],
            'net_content_quantity' => ['sometimes', 'nullable', 'numeric', 'min:0.0001'],
            'net_content_unit_id' => ['sometimes', 'nullable', 'uuid'],

            'ingredient_id' => ['sometimes', 'nullable', 'uuid'],
            'purchasing_unit_id' => ['sometimes', 'nullable', 'uuid'],
            'usage_unit_id' => ['sometimes', 'nullable', 'uuid'],
            'is_market_priced' => ['sometimes', 'boolean'],
            'is_assorted' => ['sometimes', 'boolean'],
            'tva_applies' => ['sometimes', 'boolean'],
            'image_placeholder_id' => ['sometimes', 'nullable', 'string', 'max:80'],
            ...StoreCatalogueItemRequest::mealTypeRules(),
        ];
    }

    /**
     * The validated body **plus** the two fields the rules refuse to describe,
     * so the service can reject them explicitly.
     *
     * Named `payload()` rather than overriding `attributes()`: that method
     * already means "human-readable field names for validation messages" on a
     * `FormRequest`, and repurposing it would break every message this class
     * produces.
     *
     * @return array<string, mixed>
     */
    public function payload(): array
    {
        /** @var array<string, mixed> $validated */
        $validated = $this->validated();

        foreach (['slug', 'item_type'] as $forbidden) {
            if ($this->has($forbidden)) {
                $validated[$forbidden] = $this->input($forbidden);
            }
        }

        return $validated;
    }
}
