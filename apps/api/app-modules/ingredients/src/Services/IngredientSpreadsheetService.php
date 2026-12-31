<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Services;

use BackedEnum;
use Healthy360\Allergens\Models\Allergen;
use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Ingredients\Assistant\IngredientAssistService;
use Healthy360\Ingredients\Assistant\IngredientGapFiller;
use Healthy360\Ingredients\Contracts\TypedIngredientPrices;
use Healthy360\Ingredients\Enums\AllergenContainment;
use Healthy360\Ingredients\Enums\AllergenMarketScope;
use Healthy360\Ingredients\Enums\AllergenVerificationStatus;
use Healthy360\Ingredients\Enums\IngredientVerificationStatus;
use Healthy360\Ingredients\Http\Requests\StoreIngredientRequest;
use Healthy360\Ingredients\Http\Requests\UpdateIngredientRequest;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAlias;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Models\IngredientCategory;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Support\Spreadsheet\ImportResult;
use Healthy360\Support\Spreadsheet\SpreadsheetReader;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * The ingredient catalogue as a workbook: the export a kitchen edits, and the import that reads
 * the edit back.
 *
 * **An import converges; it never duplicates.** A row with a Reference updates that ingredient
 * and nothing else — the server assigns references, so an unknown one is refused rather than
 * created. A row without one matches by name the way the quick add's duplicate guard does, and
 * only creates when nothing matches.
 *
 * **Only what the sheet says moves.** A column absent from the header row is never touched, and
 * a blank cell leaves the stored value standing. A row whose values already match is counted
 * unchanged and written not at all — no lock bump, no audit — so a re-upload of an untouched
 * export is a no-op rather than three hundred audit rows saying so.
 *
 * **A new food row may arrive with gaps** (2026-12-31). Without its nutrition or its allergens it
 * lands *incomplete*: usable on a draft recipe, and holding back that recipe's publication until a
 * person settles both. {@see IngredientGapFiller} is asked to suggest them once the sheet is in.
 *
 * **A shared-library row is copied, not refused**: the first change a sheet makes to one lands on
 * the kitchen's own copy of it.
 *
 * Every row goes through the same service and the same validation rules the form uses, each in
 * its own transaction: one bad row is reported and the rest still land.
 */
final readonly class IngredientSpreadsheetService
{
    public const int MAX_ROWS = 2000;

    /** Editable columns, key => header text, in sheet order. */
    public const array COLUMNS = [
        'reference' => 'Reference',
        'name_en' => 'Name (EN)',
        'name_ar' => 'Name (AR)',
        'category' => 'Category',
        'unit' => 'Unit',
        'purchase_unit' => 'Purchase unit',
        'items_per_unit' => 'Items per unit',
        'grams_per_unit' => 'Grams per unit',
        'yield_factor' => 'Yield factor',
        'unit_price' => 'Unit price',
        'b2b_price' => 'B2B price',
        'b2c_price' => 'B2C price',
        'price_currency' => 'Price currency',
        'purchase_price' => 'Purchase price',
        'purchase_currency' => 'Purchase currency',
        'waste_percent' => 'Waste %',
        'capacity' => 'Capacity',
        'capacity_unit' => 'Capacity unit',
        'availability' => 'Availability',
        'sellable' => 'Sellable',
        'composition' => 'Composition',
        'notes' => 'Notes',
        'energy' => 'Energy (kcal/100 g)',
        'protein' => 'Protein (g/100 g)',
        'carbohydrate' => 'Carbohydrate (g/100 g)',
        'fat' => 'Fat (g/100 g)',
        'fibre' => 'Fibre (g/100 g)',
        'sugars' => 'Sugars (g/100 g)',
        'saturated_fat' => 'Saturates (g/100 g)',
        'sodium' => 'Sodium (mg/100 g)',
        'allergens' => 'Allergens',
        'diets' => 'Diets',
    ];

    /** Written by the export, recognised (so never listed as ignored) and never read by the import. */
    public const array READ_ONLY_COLUMNS = [
        'status' => 'Status',
        'verification' => 'Verification',
        'updated_at' => 'Updated at',
    ];

    public const array HEADERS = [
        'Reference', 'Name (EN)', 'Name (AR)', 'Category', 'Unit', 'Purchase unit', 'Items per unit',
        'Grams per unit', 'Yield factor', 'Unit price', 'B2B price', 'B2C price', 'Price currency',
        'Purchase price', 'Purchase currency', 'Waste %', 'Capacity', 'Capacity unit', 'Availability',
        'Sellable', 'Composition', 'Notes', 'Energy (kcal/100 g)', 'Protein (g/100 g)', 'Carbohydrate (g/100 g)',
        'Fat (g/100 g)', 'Fibre (g/100 g)', 'Sugars (g/100 g)', 'Saturates (g/100 g)', 'Sodium (mg/100 g)', 'Allergens',
        'Diets',
    ];

    public const array READ_ONLY_HEADERS = ['Status', 'Verification', 'Updated at'];

    /** The template's one illustrative row; the reader flags it by its first cell and the import skips it. */
    public const array EXAMPLE = [
        'EXAMPLE', 'Chickpeas, dried', 'حمص مجفف', 'legume', 'kg', 'bag', '25', null, '1', '2.5', null, null, 'USD',
        null, null, null, null, null, 'core', 'no', null, 'Leave the Reference blank to add a new ingredient.',
        '364', '19.3', '60.7', '6', '17.4', '10.7', '0.6', '24', 'none',
        'vegetarian, vegan, pescatarian, halal_friendly, gluten_free, dairy_free, nut_free',
    ];

    /** Column key => the request attribute it writes. `category` and the three unit columns are resolved from codes first. */
    private const array ATTRIBUTES = [
        'name_en' => 'name_en',
        'name_ar' => 'name_ar',
        'category' => 'ingredient_category_id',
        'unit' => 'default_unit_id',
        'purchase_unit' => 'purchase_unit_id',
        'items_per_unit' => 'items_per_unit',
        'grams_per_unit' => 'grams_per_unit',
        'yield_factor' => 'yield_factor',
        'unit_price' => 'unit_price_amount',
        'b2b_price' => 'b2b_price_amount',
        'b2c_price' => 'b2c_price_amount',
        'price_currency' => 'price_currency_code',
        'purchase_price' => 'purchase_price_amount',
        'purchase_currency' => 'purchase_price_currency',
        'waste_percent' => 'waste_percent',
        'capacity' => 'capacity_quantity',
        'capacity_unit' => 'capacity_unit_id',
        'availability' => 'availability_tier',
        'sellable' => 'is_sellable',
        'composition' => 'composition',
        'notes' => 'notes',
    ];

    /** The eight per-100 g figures, one column each; together they are `nutrition_typed`. */
    private const array NUTRITION_COLUMNS = ['energy', 'protein', 'carbohydrate', 'fat', 'fibre', 'sugars', 'saturated_fat', 'sodium'];

    private const array UNIT_COLUMNS = ['unit', 'purchase_unit', 'capacity_unit'];

    private const array CURRENCY_COLUMNS = ['price_currency', 'purchase_currency'];

    private const array DECIMAL_ATTRIBUTES = [
        'items_per_unit', 'grams_per_unit', 'yield_factor', 'unit_price_amount', 'b2b_price_amount',
        'b2c_price_amount', 'purchase_price_amount', 'waste_percent', 'capacity_quantity',
    ];

    /**
     * Halves the form requests require together. On an update a blank cell leaves its half
     * stored, so validation reads the stored half rather than refusing a pair that is whole.
     *
     * @var array<string, list<string>> attribute => the attributes that need it
     */
    private const array PARTNERS = [
        'price_currency_code' => ['unit_price_amount', 'b2b_price_amount', 'b2c_price_amount'],
        'purchase_price_currency' => ['purchase_price_amount'],
        'capacity_unit_id' => ['capacity_quantity'],
        'capacity_quantity' => ['capacity_unit_id'],
    ];

    public function __construct(
        private SpreadsheetReader $reader,
        private IngredientCatalogueService $catalogue,
        private IngredientAssistService $assistant,
        private PackagingBranch $packaging,
        private AllergenMappingService $allergens,
        private AuditRecorder $audit,
        private TenantContext $context,
        private IngredientDietService $diets,
        private IngredientGapFiller $gaps,
        private CurrentIngredientPrices $prices,
        private TypedIngredientPrices $typedPrices,
    ) {}

    /**
     * @throws ValidationException when the file itself is unreadable
     */
    public function import(string $path): ImportResult
    {
        $sheet = $this->reader->read($path, self::COLUMNS + self::READ_ONLY_COLUMNS, ['reference', 'name_en'], self::MAX_ROWS);
        $result = new ImportResult;
        $result->ignoredColumns($sheet['ignored_columns']);
        $codes = $this->codes();
        $gaps = [];

        foreach ($sheet['rows'] as $row) {
            $reference = $row['values']['reference'] ?? null;

            if ($row['example']) {
                $result->skipped($row['row'], null, 'Example row');

                continue;
            }

            try {
                ['outcome' => $outcome, 'ingredient' => $ingredient, 'notes' => $notes] = DB::transaction(fn (): array => $this->importRow($row['values'], $codes));
            } catch (ApiException $e) {
                $result->failed($row['row'], $reference, $this->apiMessage($e));

                continue;
            } catch (ValidationException $e) {
                $result->failed($row['row'], $reference, implode(' ', Arr::flatten($e->errors())));

                continue;
            } catch (Throwable $e) {
                report($e);
                $result->failed($row['row'], $reference, 'The row could not be imported.');

                continue;
            }

            match ($outcome) {
                'created' => $result->created($row['row'], $ingredient->source_ref, $notes),
                'updated' => $result->updated($row['row'], $ingredient->source_ref, $notes),
                'unchanged' => $result->unchanged(),
            };

            if ($outcome === 'created') {
                $gaps[] = (string) $ingredient->getKey();

                if ($ingredient->pending_nutrition !== null || $ingredient->pending_allergens !== null) {
                    $result->incomplete();
                }
            }
        }

        $result->aiQueued($this->gaps->queue($gaps));

        $this->audit->record(
            'catalogue.ingredients_imported',
            actorUserId: $this->context->userId(),
            subjectType: 'organisation',
            subjectId: $this->context->organisationId(),
            metadata: [
                'row_count' => count($sheet['rows']),
                'created' => $result->count('created'),
                'updated' => $result->count('updated'),
                'unchanged' => $result->count('unchanged'),
                'skipped' => $result->count('skipped'),
                'failed' => $result->count('failed'),
            ],
        );

        return $result;
    }

    /**
     * The template's rows: the example and nothing else.
     *
     * @return list<list<string|null>>
     */
    public function templateRows(): array
    {
        return [self::EXAMPLE];
    }

    /**
     * One sheet row per ingredient, in {@see HEADERS} order then {@see READ_ONLY_HEADERS}.
     *
     * @param  Collection<int, Ingredient>  $ingredients
     * @return iterable<list<string|int|float|null>>
     */
    public function exportRows(Collection $ingredients): iterable
    {
        $ingredients->loadMissing(['category', 'subcategory', 'defaultUnit', 'purchaseUnit', 'capacityUnit']);
        $mappings = $this->allergens->mappingsForMany(
            array_values($ingredients->map(fn (Ingredient $ingredient): string => (string) $ingredient->getKey())->all()),
            $this->allergens->callerLayer(),
        );
        $diets = $this->diets->codesForMany(
            array_values($ingredients->map(fn (Ingredient $ingredient): string => (string) $ingredient->getKey())->all()),
        );

        $packagingIds = $this->packaging->categoryIds();
        $prices = $this->prices->for($ingredients);

        foreach ($ingredients as $ingredient) {
            // One currency column serves the three prices, so a cost held in another is left out.
            $price = $prices[(string) $ingredient->getKey()] ?? null;
            $price = $price !== null && ($ingredient->price_currency_code ?? $price['currency_code']) === $price['currency_code'] ? $price : null;

            yield [
                $ingredient->source_ref,
                $ingredient->name_en,
                $ingredient->name_ar,
                $ingredient->subcategory->code ?? $ingredient->category?->code,
                $ingredient->defaultUnit?->code,
                $ingredient->purchaseUnit?->code,
                $this->number($ingredient->items_per_unit),
                $this->number($ingredient->grams_per_unit),
                $this->number($ingredient->yield_factor),
                $this->number($price['amount'] ?? null),
                $this->number($ingredient->b2b_price_amount),
                $this->number($ingredient->b2c_price_amount),
                $ingredient->price_currency_code ?? $price['currency_code'] ?? null,
                $this->number($ingredient->purchase_price_amount),
                $ingredient->purchase_price_currency,
                $this->number($ingredient->waste_percent),
                $this->number($ingredient->capacity_quantity),
                $ingredient->capacityUnit?->code,
                $ingredient->availability_tier?->value,
                $ingredient->is_sellable ? 'yes' : 'no',
                $ingredient->composition,
                $ingredient->notes,
                ...array_map(fn (string $nutrient): ?float => $this->storedNutrition($ingredient)[$nutrient] ?? null, self::NUTRITION_COLUMNS),
                $this->allergenSummary($mappings[(string) $ingredient->getKey()] ?? [])
                    ?? ($ingredient->verification_status === IngredientVerificationStatus::Verified && ! in_array($ingredient->ingredient_category_id, $packagingIds, true) ? 'none' : null),
                $ingredient->diets_assessed_at === null ? null : (implode(', ', $diets[(string) $ingredient->getKey()] ?? []) ?: 'none'),
                $ingredient->status->value,
                $ingredient->verification_status->value,
                $ingredient->updated_at?->toIso8601String(),
            ];
        }
    }

    /**
     * @param  array<string, string|null>  $values
     * @param  array{units: array<string, string>, categories: array<string, IngredientCategory>}  $codes
     * @return array{outcome: 'created'|'updated'|'unchanged', ingredient: Ingredient, notes: list<array{code: string, detail: string|null}>}
     *
     * @throws ApiException
     * @throws ValidationException
     */
    private function importRow(array $values, array $codes): array
    {
        $reference = $values['reference'] ?? null;
        $attributes = $this->attributes($values, $codes);
        $isPackaging = in_array($attributes['ingredient_category_id'] ?? null, $this->packaging->categoryIds(), true);
        $existing = $this->match($reference, $values['name_en'] ?? null, $isPackaging);

        if ($existing === null) {
            return $this->createRow($attributes, $values, $isPackaging);
        }

        // Without a Reference the name is the key the row was found by (exactly, or as an alias),
        // never a field: writing it back would rename the record to its alias.
        if ($reference === null) {
            unset($attributes['name_en']);
        }

        $isPackaging = in_array($existing->ingredient_category_id, $this->packaging->categoryIds(), true);
        $nutrition = $this->changedNutrition($existing, $values);
        $diets = $isPackaging ? [] : $this->changedDiets($existing, $values['diets'] ?? null);
        $allergens = $isPackaging ? null : $this->changedAllergens($existing, $values['allergens'] ?? null);

        // A price with no currency beside it is in the one the ingredient already costs in.
        if (isset($attributes['unit_price_amount']) && ! isset($attributes['price_currency_code']) && $existing->price_currency_code === null) {
            $attributes['price_currency_code'] = $this->prices->for([$existing])[(string) $existing->getKey()]['currency_code'] ?? null;
        }

        Validator::make($this->withStoredPartners($attributes, $existing) + $nutrition, (new UpdateIngredientRequest)->rules(), [], $this->labels())->validate();

        // The unit price is the kitchen's own figure and lives beside its deliveries, so it is
        // compared with what the ingredient costs today and never copies a library row.
        $price = $this->changedPrice($existing, $attributes);
        unset($attributes['unit_price_amount']);

        if ($existing->price_currency_code === null && ! isset($attributes['b2b_price_amount']) && ! isset($attributes['b2c_price_amount'])) {
            unset($attributes['price_currency_code']);
        }

        $rowChanged = $this->diff($existing, $attributes) + $nutrition + $diets !== [] || $allergens !== null;

        if (! $rowChanged && $price === null) {
            return ['outcome' => 'unchanged', 'ingredient' => $existing, 'notes' => []];
        }

        $notes = [];

        // A shared-library row is nobody's to write: the change lands on the kitchen's own copy.
        if ($rowChanged && ! $this->catalogue->isWritable($existing)) {
            $libraryReference = $existing->source_ref;
            $existing = $this->catalogue->fork($existing);
            $notes[] = $this->note('copied_from_library', $libraryReference);
        }

        $diff = $this->diff($existing, $attributes) + $nutrition + $diets;

        if (isset($diff['nutrition_partial'])) {
            $diff['nutrition_per_100g'] = $this->mergedNutrition($existing, $diff['nutrition_partial']);
            // Some figures more, the rest still owed: `update()` would otherwise read them as the whole answer.
            $diff['pending_nutrition'] = $existing->pending_nutrition;
            unset($diff['nutrition_partial']);
        }

        if ($diff !== []) {
            $before = $this->diets->codesFor($existing);
            $existing = $this->catalogue->updatePublic($existing, $diff, $existing->lock_version);

            if ($diets !== []) {
                $notes[] = $this->note('diets_changed', $this->change(implode(', ', $before), implode(', ', $this->diets->codesFor($existing))));
            }
        }

        if ($allergens !== null) {
            $notes = [...$notes, ...$this->writeAllergens($existing, $allergens)];
            $existing->refresh();
        }

        if ($price !== null) {
            $this->typedPrices->record((string) $this->context->organisationId(), $existing, $price['amount'], $price['currency']);
            $notes[] = $this->note('price_changed', $price['detail']);
        }

        return ['outcome' => 'updated', 'ingredient' => $existing, 'notes' => $notes];
    }

    /**
     * A new row. Food may arrive without its nutrition, its allergens or both: it lands owing
     * them, and the notes say what is missing.
     *
     * @param  array<string, mixed>  $attributes
     * @param  array<string, string|null>  $values
     * @return array{outcome: 'created', ingredient: Ingredient, notes: list<array{code: string, detail: string|null}>}
     *
     * @throws ApiException
     * @throws ValidationException
     */
    private function createRow(array $attributes, array $values, bool $isPackaging): array
    {
        $rules = (new StoreIngredientRequest)->rules();
        Validator::make($attributes, $rules, [], $this->labels())->validate();

        $partial = [];

        if (! $isPackaging) {
            $figures = $this->nutritionFigures($values);
            $attributes += count($figures) === count(self::NUTRITION_COLUMNS) ? ['nutrition_typed' => $figures] : [];
            $partial = isset($attributes['nutrition_typed']) ? [] : $figures;
            $attributes += $this->allergenCell($values['allergens'] ?? null);

            if (($values['diets'] ?? null) !== null) {
                $attributes['diet_classifications'] = $this->diets->withoutContradicted($this->dietCell($values['diets']), array_column($attributes['allergens'] ?? [], 'allergen_code'));
            }

            Validator::make($attributes, $rules, [], $this->labels())->validate();
        }

        if ($partial !== []) {
            $attributes['nutrition_per_100g'] = $this->envelope($partial);
        }

        /** @var array{name_en: string, default_unit_id: string} $attributes */
        $ingredient = $this->catalogue->createPublic($attributes, allowGaps: true)->load('defaultUnit');
        $missing = array_map(static fn (string $nutrient): string => self::COLUMNS[$nutrient], array_diff(self::NUTRITION_COLUMNS, array_keys($partial)));

        $notes = array_values(array_filter([
            $ingredient->pending_nutrition === null ? null : $this->note('missing_nutrition', $partial === [] ? null : implode(', ', $missing)),
            $ingredient->pending_allergens === null ? null : $this->note('missing_allergens'),
            $ingredient->ingredient_category_id === null ? $this->note('missing_category') : null,
            $ingredient->name_ar === '' ? $this->note('missing_name_ar') : null,
            $ingredient->unit_price_amount === null && $ingredient->purchase_price_amount === null ? $this->note('missing_price') : null,
            ! $isPackaging && $ingredient->grams_per_unit === null && $ingredient->defaultUnit?->dimension !== 'mass' ? $this->note('missing_grams_per_unit') : null,
            $isPackaging && array_filter(array_intersect_key($values, array_flip([...self::NUTRITION_COLUMNS, 'allergens', 'diets'])), static fn (?string $cell): bool => $cell !== null) !== []
                ? $this->note('food_columns_ignored') : null,
        ]));

        return ['outcome' => 'created', 'ingredient' => $ingredient, 'notes' => $notes];
    }

    /** @return array{code: string, detail: string|null} */
    private function note(string $code, ?string $detail = null): array
    {
        return ['code' => $code, 'detail' => $detail];
    }

    /** `milk → milk, nuts`, with a dash for an empty side. */
    private function change(?string $before, ?string $after): string
    {
        return (blank($before) ? '–' : $before).' → '.(blank($after) ? '–' : $after);
    }

    /**
     * The unit price a row states when it is not what the ingredient costs today.
     *
     * @param  array<string, mixed>  $attributes
     * @return array{amount: numeric-string, currency: string, detail: string|null}|null
     */
    private function changedPrice(Ingredient $ingredient, array $attributes): ?array
    {
        $amount = $attributes['unit_price_amount'] ?? null;
        $current = $this->prices->for([$ingredient])[(string) $ingredient->getKey()] ?? null;
        $currency = $attributes['price_currency_code'] ?? $ingredient->price_currency_code ?? $current['currency_code'] ?? null;

        if (! is_string($amount) || ! is_numeric($amount) || ! is_string($currency)
            || ($current !== null && $current['currency_code'] === $currency && $this->sameDecimal($amount, $current['amount']))) {
            return null;
        }

        return [
            'amount' => $amount,
            'currency' => $currency,
            'detail' => $this->prices->visible() ? $this->change($current === null ? null : (string) $this->number($current['amount']), (string) $this->number($amount)) : null,
        ];
    }

    /**
     * The figures a row states, each checked. A figure that is not a number is a typo and refuses
     * the row; a blank one is only missing.
     *
     * @param  array<string, string|null>  $values
     * @return array<string, string>
     *
     * @throws ValidationException
     */
    private function nutritionFigures(array $values): array
    {
        $figures = array_map($this->plainDecimal(...), array_filter(array_intersect_key($values, array_flip(self::NUTRITION_COLUMNS)), static fn (?string $value): bool => $value !== null));
        $rules = StoreIngredientRequest::typedNutritionRules();

        Validator::make(
            ['nutrition_typed' => $figures],
            array_intersect_key($rules, array_flip(array_map(static fn (string $nutrient): string => 'nutrition_typed.'.$nutrient, array_keys($figures)))),
            [],
            $this->labels(),
        )->validate();

        return $figures;
    }

    /**
     * @param  array<string, float|string>  $figures
     * @return array{basis: string, amounts: list<array{nutrient_id: string, value: float, unit: string}>}
     */
    private function envelope(array $figures): array
    {
        $whole = StoreIngredientRequest::typedNutrition($figures + array_fill_keys(self::NUTRITION_COLUMNS, 0));

        return ['basis' => $whole['basis'], 'amounts' => array_values(array_filter($whole['amounts'], static fn (array $amount): bool => array_key_exists($amount['nutrient_id'], $figures)))];
    }

    /**
     * @param  array<string, string>  $figures
     * @return array{basis: string, amounts: list<array{nutrient_id: string, value: float, unit: string}>}
     */
    private function mergedNutrition(Ingredient $ingredient, array $figures): array
    {
        return $this->envelope($figures + $this->storedNutrition($ingredient));
    }

    /**
     * What an existing row's figures change to, or nothing: blank cells and figures already stored
     * leave the row, and its source, as they are.
     *
     * A row that still owes nutrition is completed bit by bit: the figures sent join the ones it
     * has, and all eight settle the debt. Any other row's set is replaced whole.
     *
     * @param  array<string, string|null>  $values
     * @return array{nutrition_typed?: array<string, string|float>, nutrition_partial?: array<string, string>}
     *
     * @throws ValidationException
     */
    private function changedNutrition(Ingredient $ingredient, array $values): array
    {
        $stored = $this->storedNutrition($ingredient);
        $figures = $this->nutritionFigures($values);
        $changed = array_filter($figures, static fn (string $value, string $nutrient): bool => ! isset($stored[$nutrient]) || abs((float) $value - $stored[$nutrient]) > 0.000001, ARRAY_FILTER_USE_BOTH);

        if ($changed === []) {
            return [];
        }

        if ($ingredient->pending_nutrition !== null) {
            $merged = $figures + $stored;

            return count($merged) === count(self::NUTRITION_COLUMNS) ? ['nutrition_typed' => $merged] : ['nutrition_partial' => $figures];
        }

        $blank = array_diff(self::NUTRITION_COLUMNS, array_keys($figures));

        if ($blank !== []) {
            throw ValidationException::withMessages(['nutrition_typed' => 'Nutrition is missing: '.implode(', ', array_map(static fn (string $nutrient): string => self::COLUMNS[$nutrient], $blank)).'. Write 0 where there is none.']);
        }

        return ['nutrition_typed' => $figures];
    }

    /**
     * @return array{diet_classifications?: list<string>}
     *
     * @throws ValidationException
     */
    private function changedDiets(Ingredient $ingredient, ?string $cell): array
    {
        if ($cell === null) {
            return [];
        }

        $diets = $this->dietCell($cell);

        return $ingredient->diets_assessed_at !== null && $diets === $this->diets->codesFor($ingredient) ? [] : ['diet_classifications' => $diets];
    }

    /**
     * The allergen answer an existing row's cell gives, or null when it says what is stored.
     *
     * @return list<array{allergen_code: string, containment: string}>|null
     *
     * @throws ValidationException
     */
    private function changedAllergens(Ingredient $ingredient, ?string $cell): ?array
    {
        if ($cell === null) {
            return null;
        }

        $answer = $this->allergenCell($cell)['allergens'] ?? [];
        $stored = $this->storedAllergens($ingredient);

        if ($answer === [] && $stored === []) {
            return $ingredient->verification_status === IngredientVerificationStatus::Verified ? null : [];
        }

        $sent = array_column($answer, 'containment', 'allergen_code');
        ksort($sent);

        return $sent === $stored ? null : $answer;
    }

    /** @return array<string, string> allergen code => the stronger containment stored, by code */
    private function storedAllergens(Ingredient $ingredient, bool $baselineOnly = false): array
    {
        $stored = [];

        foreach ($this->allergens->mappingsForMany([(string) $ingredient->getKey()], $this->allergens->callerLayer())[(string) $ingredient->getKey()] ?? [] as $mapping) {
            if ($baselineOnly && $mapping->organisation_id !== null) {
                continue;
            }

            if (($stored[$mapping->allergen_code] ?? null) !== AllergenContainment::Contains->value) {
                $stored[$mapping->allergen_code] = $mapping->containment->value;
            }
        }

        ksort($stored);

        return $stored;
    }

    /**
     * Replace an existing row's allergens with what the sheet says, and say what moved.
     *
     * An allergen the shared library declares cannot be taken off or weakened by a kitchen; the
     * rest of the answer still lands, and the note says which stayed.
     *
     * @param  list<array{allergen_code: string, containment: string}>  $answer
     * @return list<array{code: string, detail: string|null}>
     *
     * @throws ApiException
     */
    private function writeAllergens(Ingredient $ingredient, array $answer): array
    {
        $before = $this->allergenText($this->storedAllergens($ingredient));
        $sent = array_column($answer, 'containment', 'allergen_code');
        $kept = $this->allergens->callerLayer() === null ? [] : array_filter(
            $this->storedAllergens($ingredient, baselineOnly: true),
            static fn (string $containment, string $code): bool => AllergenContainment::from($containment)->strength() > (isset($sent[$code]) ? AllergenContainment::from($sent[$code])->strength() : -1),
            ARRAY_FILTER_USE_BOTH,
        );
        $sent = $kept + $sent;

        $this->allergens->replace($ingredient, AllergenMarketScope::All, array_map(static fn (string $code, string $containment): array => [
            'allergen_code' => $code,
            'containment' => $containment,
            'verification_status' => AllergenVerificationStatus::Verified->value,
        ], array_keys($sent), $sent));

        $notes = [];
        $after = $this->allergenText($this->storedAllergens($ingredient));

        if ($after !== $before || $kept === []) {
            $notes[] = $this->note('allergens_changed', $this->change($before, $after));
        }

        if ($kept !== []) {
            $notes[] = $this->note('allergens_kept', $this->allergenText($kept));
        }

        return $notes;
    }

    /** @param array<string, string> $allergens */
    private function allergenText(array $allergens): ?string
    {
        ksort($allergens);

        return $allergens === [] ? null : implode(', ', array_map(
            static fn (string $code, string $containment): string => $containment === AllergenContainment::Contains->value ? $code : $code.' (may contain)',
            array_keys($allergens),
            $allergens,
        ));
    }

    /** @return array<string, float> */
    private function storedNutrition(Ingredient $ingredient): array
    {
        return array_map(floatval(...), array_column($ingredient->nutrition_per_100g['amounts'] ?? [], 'value', 'nutrient_id'));
    }

    /**
     * `milk, sesame (may contain)` or `none`, as the export writes it, as an allergen answer.
     *
     * @return array{allergens?: list<array{allergen_code: string, containment: string}>, confirm_no_allergens?: true} nothing for a blank cell
     *
     * @throws ValidationException
     */
    private function allergenCell(?string $value): array
    {
        if ($value === null) {
            return [];
        }

        if (mb_strtolower($value) === 'none') {
            return ['confirm_no_allergens' => true];
        }

        $answer = [];

        foreach (explode(',', $value) as $part) {
            $code = mb_strtolower(trim($part));
            $may = str_ends_with($code, '(may contain)');
            $code = $may ? trim(substr($code, 0, -strlen('(may contain)'))) : $code;

            if (! Allergen::query()->whereKey($code)->exists()) {
                throw ValidationException::withMessages(['allergens' => "Allergens: '{$code}' is not a known allergen code."]);
            }

            $answer[] = ['allergen_code' => $code, 'containment' => ($may ? AllergenContainment::MayContain : AllergenContainment::Contains)->value];
        }

        return ['allergens' => $answer];
    }

    /**
     * `vegan, gluten_free` or `none`, in the vocabulary's own order.
     *
     * @return list<string>
     *
     * @throws ValidationException
     */
    private function dietCell(string $value): array
    {
        if (mb_strtolower($value) === 'none') {
            return [];
        }

        $sent = array_map(static fn (string $part): string => (string) preg_replace('/[\s-]+/', '_', mb_strtolower(trim($part))), explode(',', $value));
        $unknown = array_diff($sent, IngredientDietService::CODES);

        if ($unknown !== []) {
            throw ValidationException::withMessages(['diets' => "Diets: '".reset($unknown)."' is not a known diet. Use ".implode(', ', IngredientDietService::CODES).', or none.']);
        }

        return $this->diets->clean($sent);
    }

    /**
     * The sheet's non-blank cells as request attributes, codes resolved to ids.
     *
     * @param  array<string, string|null>  $values
     * @param  array{units: array<string, string>, categories: array<string, IngredientCategory>}  $codes
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    private function attributes(array $values, array $codes): array
    {
        $attributes = [];

        foreach (self::ATTRIBUTES as $key => $attribute) {
            $value = $values[$key] ?? null;

            if ($value === null) {
                continue;
            }

            $header = self::COLUMNS[$key];

            if (in_array($key, self::UNIT_COLUMNS, true)) {
                $attributes[$attribute] = $codes['units'][mb_strtolower($value)]
                    ?? throw ValidationException::withMessages([$key => "{$header}: '{$value}' is not a known unit code."]);
            } elseif ($key === 'category') {
                $category = $codes['categories'][mb_strtolower($value)]
                    ?? throw ValidationException::withMessages([$key => "{$header}: '{$value}' is not a known category code."]);
                // A child code files under its parent; a root code files at the root, with no sub-category.
                $attributes['ingredient_category_id'] = $category->parent_id ?? (string) $category->getKey();
                $attributes['ingredient_subcategory_id'] = $category->parent_id === null ? null : (string) $category->getKey();
            } elseif (in_array($key, self::CURRENCY_COLUMNS, true)) {
                $attributes[$attribute] = mb_strtoupper($value);
            } elseif ($key === 'sellable') {
                $attributes[$attribute] = match (mb_strtolower($value)) {
                    'yes', 'true', '1' => true,
                    'no', 'false', '0' => false,
                    default => throw ValidationException::withMessages([$key => "{$header}: '{$value}' must be yes or no."]),
                };
            } elseif ($key === 'availability') {
                $attributes[$attribute] = mb_strtolower($value);
            } elseif (in_array($attribute, self::DECIMAL_ATTRIBUTES, true)) {
                $attributes[$attribute] = $this->plainDecimal($value);
            } else {
                $attributes[$attribute] = $value;
            }
        }

        return $attributes;
    }

    /**
     * The ingredient this row is about, or `null` to create one.
     *
     * @throws ApiException
     */
    private function match(?string $reference, ?string $nameEn, bool $isPackaging): ?Ingredient
    {
        if ($reference !== null) {
            $rows = Ingredient::query()->where('source_ref', $reference)->get();

            if ($rows->isEmpty()) {
                throw new ApiException(ErrorCode::ValidationFailed, "No ingredient has reference {$reference}.");
            }

            if ($rows->count() > 1) {
                throw new ApiException(ErrorCode::ValidationFailed, "{$rows->count()} ingredients have reference {$reference}.");
            }

            $row = $rows->firstOrFail();

            // The kitchen edits its fork, never the library row the fork stands in for.
            return $this->catalogue->existingFork($row) ?? $row;
        }

        if ($nameEn === null) {
            return null;
        }

        $candidates = $isPackaging
            ? Ingredient::query()->onlyPackaging()->whereRaw('lower(name_en) = ?', [IngredientAlias::normalise($nameEn)])->get()
            : $this->assistant->existingMatches($nameEn);
        $own = $candidates->filter(fn (Ingredient $row): bool => $row->organisation_id !== null);
        $layer = $own->isNotEmpty() ? $own : $candidates;

        if ($layer->count() > 1) {
            throw new ApiException(ErrorCode::ValidationFailed, "{$layer->count()} ingredients are named {$nameEn}; add the Reference.");
        }

        $match = $layer->first();

        // `existingMatches()` selects four columns; the diff needs the whole row.
        return $match === null ? null : Ingredient::query()->whereKey($match->getKey())->firstOrFail();
    }

    /**
     * The sent attributes whose value differs from the stored one.
     *
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    private function diff(Ingredient $ingredient, array $attributes): array
    {
        $diff = [];

        foreach ($attributes as $attribute => $value) {
            $stored = $ingredient->getAttribute($attribute);

            if ($stored instanceof BackedEnum) {
                $stored = $stored->value;
            }

            $same = match (true) {
                in_array($attribute, self::DECIMAL_ATTRIBUTES, true) => $this->sameDecimal((string) $value, $stored === null ? null : (string) $stored),
                $attribute === 'is_sellable' => (bool) $stored === $value,
                default => trim((string) $stored) === trim((string) $value),
            };

            if (! $same) {
                $diff[$attribute] = $value;
            }
        }

        return $diff;
    }

    /** Equal at the columns' six decimal places; a stored null equals nothing sent. */
    private function sameDecimal(string $sent, ?string $stored): bool
    {
        return $stored !== null && is_numeric($sent) && is_numeric($stored) && bccomp($sent, $stored, 6) === 0;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    private function withStoredPartners(array $attributes, Ingredient $ingredient): array
    {
        foreach (self::PARTNERS as $partner => $needers) {
            if (! array_key_exists($partner, $attributes) && array_intersect($needers, array_keys($attributes)) !== []) {
                $attributes[$partner] = $ingredient->getAttribute($partner);
            }
        }

        return $attributes;
    }

    /**
     * Units and categories by code, loaded once per import. A kitchen's own category shadows a
     * library one with the same code.
     *
     * @return array{units: array<string, string>, categories: array<string, IngredientCategory>}
     */
    private function codes(): array
    {
        $units = [];

        foreach (MeasurementUnit::query()->get(['id', 'code']) as $unit) {
            $units[mb_strtolower($unit->code)] = (string) $unit->getKey();
        }

        $categories = [];

        foreach (IngredientCategory::query()->orderByRaw('organisation_id nulls first')->get(['id', 'organisation_id', 'code', 'parent_id']) as $category) {
            $categories[mb_strtolower($category->code)] = $category;
        }

        return ['units' => $units, 'categories' => $categories];
    }

    /** @return array<string, string> attribute => the header a person reads */
    private function labels(): array
    {
        $labels = ['ingredient_subcategory_id' => self::COLUMNS['category']];

        foreach (self::ATTRIBUTES as $key => $attribute) {
            $labels[$attribute] = self::COLUMNS[$key];
        }

        foreach (self::NUTRITION_COLUMNS as $nutrient) {
            $labels['nutrition_typed.'.$nutrient] = self::COLUMNS[$nutrient];
        }

        return $labels;
    }

    /** An ApiException's own field messages where it carries them, rather than the generic code text. */
    private function apiMessage(ApiException $e): string
    {
        $fields = $e->details['fields'] ?? null;

        return is_array($fields) && $fields !== [] ? implode(' ', Arr::flatten($fields)) : $e->getMessage();
    }

    /**
     * `1.0E-6`, as a float cell reads back, written out — bcmath refuses exponents.
     */
    private function plainDecimal(string $value): string
    {
        if (! is_numeric($value) || stripos($value, 'e') === false) {
            return $value;
        }

        return rtrim(rtrim(number_format((float) $value, 10, '.', ''), '0'), '.');
    }

    /**
     * A stored decimal as a number cell when a float holds it exactly, else as its text.
     */
    private function number(?string $value): string|float|null
    {
        if ($value === null) {
            return null;
        }

        $trimmed = str_contains($value, '.') ? rtrim(rtrim($value, '0'), '.') : $value;

        return (string) (float) $trimmed === $trimmed ? (float) $trimmed : $trimmed;
    }

    /**
     * `milk, sesame (may contain)` — each class once, `contains` winning over `may contain`.
     *
     * @param  list<IngredientAllergen>  $mappings
     */
    private function allergenSummary(array $mappings): ?string
    {
        $classes = [];

        foreach ($mappings as $mapping) {
            $contains = $mapping->containment === AllergenContainment::Contains;
            $classes[$mapping->allergen_code] = ($classes[$mapping->allergen_code] ?? false) || $contains;
        }

        if ($classes === []) {
            return null;
        }

        ksort($classes);

        return implode(', ', array_map(
            static fn (string $code, bool $contains): string => $contains ? $code : $code.' (may contain)',
            array_keys($classes),
            $classes,
        ));
    }
}
