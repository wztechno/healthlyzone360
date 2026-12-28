<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Http\Requests;

use Closure;
use Healthy360\Ingredients\Enums\AllergenContainment;
use Healthy360\Ingredients\Enums\AvailabilityTier;
use Healthy360\Ingredients\Services\IngredientCatalogueService;
use Healthy360\Ingredients\Services\IngredientDietService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;
use Illuminate\Validation\Validator;

/**
 * Validation for creating a tenant ingredient.
 *
 * Derived values are never client-supplied: `status`, `verification_status`,
 * `lock_version`, `organisation_id`, `source_system`/`source_ref` and
 * `seeded_at` are all absent from these rules on purpose. A client that could
 * post `verification_status: verified` could mark its own data reviewed.
 */
class StoreIngredientRequest extends FormRequest
{
    /**
     * The one unit each nutrient is stored in.
     *
     * The roll-up sums per-100 g amounts across the ingredients of a recipe, and
     * a sum is only a sum when every term is denominated the same way. Rather
     * than convert on read — which means every reader carrying a kJ→kcal factor
     * and one of them eventually not — the write refuses anything but the
     * canonical unit, so the column holds one denomination per nutrient and the
     * question never reaches the reader.
     *
     * `kJ` stays in the schema enum because the envelope shape is shared with
     * `catalogue_items.nutrition_facts`, where a kitchen-recorded label may
     * legitimately quote it. Nothing on an *ingredient* does.
     */
    private const CANONICAL_NUTRIENT_UNITS = [
        'energy' => 'kcal',
        'protein' => 'g',
        'carbohydrate' => 'g',
        'fat' => 'g',
        'fibre' => 'g',
        'sugars' => 'g',
        'saturated_fat' => 'g',
        'sodium' => 'mg',
    ];

    /**
     * The per-100 g nutrition facts payload — the same envelope
     * `catalogue_items.nutrition_facts` uses, restricted to the eight core
     * nutrient ids.
     *
     * Shallow on purpose in one direction and strict in another. A **partial**
     * set stays legal: an ingredient nobody has measured fat on is a real row,
     * and the roll-up — not the validator — is what decides whether a set is
     * complete enough to sum. What is refused is anything that would make two
     * legal-looking rows unsummable: a nutrient stated twice (which term is the
     * total?) and a nutrient stated in a unit no other row uses.
     *
     * @return array<string, mixed>
     */
    public static function nutritionRules(): array
    {
        return [
            'nutrition_per_100g' => ['sometimes', 'nullable', 'array'],
            'nutrition_per_100g.basis' => ['required_with:nutrition_per_100g', 'in:per_100g'],
            'nutrition_per_100g.amounts' => ['required_with:nutrition_per_100g', 'array', 'max:20'],
            // The amount as a whole, because the pairing rule needs both halves:
            // a closure on `*.unit` alone cannot see the `nutrient_id` beside it.
            'nutrition_per_100g.amounts.*' => ['array', self::canonicalUnitRule()],
            'nutrition_per_100g.amounts.*.nutrient_id' => ['required', 'distinct', 'in:energy,protein,carbohydrate,fat,fibre,sugars,saturated_fat,sodium'],
            'nutrition_per_100g.amounts.*.unit' => ['required', 'in:kcal,kJ,g,mg'],
            'nutrition_per_100g.amounts.*.value' => ['required', 'numeric', 'min:0'],
            /*
             * How good the figures above are, and what the source said about
             * them. Three states rather than two: `null` is "nobody has said",
             * which is not the same claim as `false` — see the column's own
             * migration. A write that states the facts and says nothing about
             * their provenance is recorded as a declaration by
             * `IngredientCatalogueService`, which is where that rule belongs:
             * it is about the pair, and a validator sees one field at a time.
             */
            'nutrition_estimated' => ['sometimes', 'nullable', 'boolean'],
            'nutrition_note' => ['sometimes', 'nullable', 'string', 'max:300'],
        ];
    }

    /**
     * The eight per-100 g figures typed by hand — off a packet or a supplier's sheet — in place of
     * a USDA reference. All eight or none: a zero is an answer, a blank is not.
     *
     * @return array<string, mixed>
     */
    public static function typedNutritionRules(): array
    {
        $rules = ['nutrition_typed' => ['sometimes', 'array:'.implode(',', array_keys(self::CANONICAL_NUTRIENT_UNITS)), 'prohibits:nutrition_reference']];

        foreach (array_keys(self::CANONICAL_NUTRIENT_UNITS) as $nutrient) {
            // Nothing weighs more than itself; energy and sodium are not in grams.
            $rules['nutrition_typed.'.$nutrient] = ['required_with:nutrition_typed', 'numeric', 'min:0', 'max:'.(['energy' => 1000, 'sodium' => 100000][$nutrient] ?? 100)];
        }

        return $rules;
    }

    /**
     * The typed figures as the stored per-100 g envelope.
     *
     * @param  array<string, float|int|string>  $typed
     * @return array{basis: string, amounts: list<array{nutrient_id: string, value: float, unit: string}>}
     */
    public static function typedNutrition(array $typed): array
    {
        $amounts = [];

        foreach (self::CANONICAL_NUTRIENT_UNITS as $nutrient => $unit) {
            $amounts[] = ['nutrient_id' => $nutrient, 'value' => (float) $typed[$nutrient], 'unit' => $unit];
        }

        return ['basis' => 'per_100g', 'amounts' => $amounts];
    }

    /**
     * The allergen answer a new food row must arrive with, one of three: a confirmed Open Food
     * Facts product, the classes declared by hand, or "it contains none" said outright.
     * {@see IngredientCatalogueService::createPublic()} refuses a food row with none of them.
     *
     * @return array<string, mixed>
     */
    public static function allergenAnswerRules(): array
    {
        return [
            'allergens' => ['sometimes', 'array', 'min:1', 'max:50', 'prohibits:confirm_no_allergens,allergen_reference_token'],
            'allergens.*.allergen_code' => ['required', 'string', 'max:20', 'distinct', Rule::exists('allergens', 'code')],
            'allergens.*.containment' => ['required', new Enum(AllergenContainment::class)],
            'confirm_no_allergens' => ['sometimes', 'accepted', 'prohibits:allergen_reference_token'],
        ];
    }

    /** @return array<string, mixed> */
    public static function referenceRules(): array
    {
        $absent = function (string $attribute, mixed $value, Closure $fail): void {
            $fail('Nutrition facts and provenance are managed by the server.');
        };

        return [
            'nutrition_per_100g' => ['sometimes', $absent],
            'nutrition_estimated' => ['sometimes', $absent],
            'nutrition_note' => ['sometimes', $absent],
            'nutrition_source' => ['sometimes', $absent],
            'nutrition_reference' => ['required_with:nutrition_reference_hash,nutrition_reference_confirmed', 'string', 'regex:/^usda:[0-9]+$/D', 'max:40'],
            'nutrition_reference_hash' => ['required_with:nutrition_reference', 'string', 'regex:/^[a-f0-9]{64}$/D'],
            'nutrition_reference_confirmed' => ['required_with:nutrition_reference', 'boolean', function (string $attribute, mixed $value, Closure $fail): void {
                if ($value !== true && $value !== 1 && $value !== '1') {
                    $fail('Confirm the purchased preparation state before saving.');
                }
            }],
            ...self::typedNutritionRules(),
        ];
    }

    /** Reject even null-valued attempts to write protected fields. */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            foreach (['nutrition_per_100g', 'nutrition_estimated', 'nutrition_note', 'nutrition_source'] as $field) {
                if (array_key_exists($field, $this->all()) && ! $validator->errors()->has($field)) {
                    $validator->errors()->add($field, 'Nutrition facts and provenance are managed by the server.');
                }
            }
        });
    }

    /**
     * Asserts one amount states its nutrient in {@see CANONICAL_NUTRIENT_UNITS}.
     *
     * Says nothing about a malformed amount: an unknown id or a missing unit is
     * already the business of the two per-key rules beside it, and a second
     * complaint about the same cell is noise, not information.
     */
    private static function canonicalUnitRule(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            if (! is_array($value)) {
                return;
            }

            $nutrientId = $value['nutrient_id'] ?? null;
            $unit = $value['unit'] ?? null;

            if (! is_string($nutrientId) || ! is_string($unit)) {
                return;
            }

            $canonical = self::CANONICAL_NUTRIENT_UNITS[$nutrientId] ?? null;

            if ($canonical === null || $unit === $canonical) {
                return;
            }

            $fail(sprintf('The %s amount must be stated in %s.', $nutrientId, $canonical));
        };
    }

    /**
     * The three prices and the currency they are quoted in.
     *
     * `price_currency_code` is `required_with` **every** amount rather than
     * merely optional, because the database CHECK refuses an amount with no
     * currency — a caller that omitted it would otherwise learn about the
     * rule as a 500 instead of a 422. The list must name all three: when
     * `unit_price_amount` was added, leaving it off here would have reopened
     * exactly that hole for the new column.
     *
     * One currency covers all three: an article quoted in two currencies is a
     * price list, not a column.
     *
     * @return array<string, mixed>
     */
    public static function priceRules(): array
    {
        return [
            'b2b_price_amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999999999.999999'],
            'b2c_price_amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999999999.999999'],
            'unit_price_amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999999999.999999'],
            'price_currency_code' => ['required_with:b2b_price_amount,b2c_price_amount,unit_price_amount', 'nullable', 'string', 'size:3', Rule::exists('currencies', 'code')],
        ];
    }

    /**
     * Packaging's pack price, waste and capacity (HA-30).
     *
     * Each pair is required together because the database CHECKs refuse half of one: a price
     * with no currency, a capacity with no unit. Saying so here makes it a 422, not a 500.
     * Waste stops short of 100, as `recipe_versions.packaging_waste_percent` does.
     *
     * @return array<string, mixed>
     */
    public static function packagingRules(): array
    {
        return [
            'purchase_price_amount' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999999999.999999'],
            'purchase_price_currency' => ['required_with:purchase_price_amount', 'nullable', 'string', 'size:3', Rule::exists('currencies', 'code')],
            'waste_percent' => ['sometimes', 'nullable', 'numeric', 'min:0', 'lt:100'],
            // No `sometimes`: it would skip the absent half, and `required_with` is what catches it.
            'capacity_quantity' => ['required_with:capacity_unit_id', 'nullable', 'numeric', 'min:0.0001', 'max:99999999.9999'],
            'capacity_unit_id' => ['required_with:capacity_quantity', 'nullable', 'uuid', Rule::exists('measurement_units', 'id')],
        ];
    }

    /**
     * The diets the ingredient fits. Sent — even empty — it is an answer; absent, nobody has said.
     *
     * @return array<string, list<mixed>>
     */
    public static function dietRules(): array
    {
        return [
            'diet_classifications' => ['sometimes', 'array', 'max:'.count(IngredientDietService::CODES)],
            'diet_classifications.*' => ['string', 'distinct', Rule::in(IngredientDietService::CODES)],
        ];
    }

    /**
     * Authorisation is the route's `permission` middleware and the service's
     * platform-row rule; a form request that also guessed would give two
     * answers to one question.
     */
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
            'name_en' => ['required', 'string', 'max:255'],
            'name_ar' => ['nullable', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:110', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'ingredient_category_id' => ['nullable', 'uuid', Rule::exists('ingredient_categories', 'id')],
            'ingredient_subcategory_id' => ['nullable', 'uuid', Rule::exists('ingredient_categories', 'id')],
            'default_unit_id' => ['required', 'uuid', Rule::exists('measurement_units', 'id')],
            'purchase_unit_id' => ['nullable', 'uuid', Rule::exists('measurement_units', 'id')],
            'composition' => ['nullable', 'string', 'max:2000'],
            'items_per_unit' => ['nullable', 'numeric', 'gt:0', 'max:99999999.99'],
            // `min` at the column's own precision rather than `gt:0`: the column
            // is `decimal(12,4)` under a `> 0` CHECK, so `0.00001` would round
            // to `0.0000` on the way in and trip the constraint as a 500. The
            // smallest value the column can actually hold is the smallest value
            // the validator accepts.
            'grams_per_unit' => ['nullable', 'numeric', 'min:0.0001', 'max:99999999.9999'],
            'yield_factor' => ['nullable', 'numeric', 'gt:0', 'max:99.9999'],
            'availability_tier' => ['nullable', new Enum(AvailabilityTier::class)],
            // Not nullable: the column is `default(false)`, so "absent" means
            // false rather than unknown, and an explicit null would be a third
            // state the schema cannot hold.
            'is_sellable' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
            ...self::priceRules(),
            ...self::packagingRules(),
            ...self::referenceRules(),
            ...self::dietRules(),
            ...self::allergenAnswerRules(),
            'allergen_reference_token' => ['required_with:allergen_reference_confirmed', 'string', 'max:30000'],
            'allergen_reference_confirmed' => ['required_with:allergen_reference_token', 'boolean', function (string $attribute, mixed $value, Closure $fail): void {
                if ($value !== true && $value !== 1 && $value !== '1') {
                    $fail('Confirm that the selected product matches the purchased ingredient.');
                }
            }],
        ];
    }
}
