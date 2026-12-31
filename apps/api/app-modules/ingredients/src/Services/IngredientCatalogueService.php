<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Services;

use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Ingredients\Allergens\AllergenReferenceService;
use Healthy360\Ingredients\Assistant\IngredientAssistService;
use Healthy360\Ingredients\Contracts\IngredientUsageRegistry;
use Healthy360\Ingredients\Contracts\TypedIngredientPrices;
use Healthy360\Ingredients\Enums\AllergenMarketScope;
use Healthy360\Ingredients\Enums\AllergenVerificationStatus;
use Healthy360\Ingredients\Enums\AvailabilityTier;
use Healthy360\Ingredients\Enums\IngredientStatus;
use Healthy360\Ingredients\Enums\IngredientVerificationStatus;
use Healthy360\Ingredients\Exceptions\PlatformRowImmutable;
use Healthy360\Ingredients\Http\Requests\StoreIngredientRequest;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAlias;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Models\IngredientCategory;
use Healthy360\Ingredients\Nutrition\NutritionReferenceService;
use Healthy360\Ingredients\Nutrition\ReferenceUnsuitable;
use Healthy360\ReferenceData\Exceptions\UnitConversionUnsupported;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\ReferenceData\Services\UnitConversionService;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Support\Api\Exceptions\StaleLockVersion;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Every write to the ingredient catalogue goes through here.
 *
 * Four responsibilities the controllers deliberately do not carry:
 *
 * 1. **The platform/tenant boundary.** A tenant may read the platform library
 *    and may not write it. Enforced once, here, rather than remembered in six
 *    controllers.
 * 2. **Optimistic concurrency.** The compare-and-swap is a single conditional
 *    `UPDATE … WHERE lock_version = ?`, not a read-then-write: a read
 *    followed by a write leaves a window in which the row changes, which is
 *    precisely the race `If-Match` exists to close. Zero affected rows means
 *    somebody else won, and the caller is told what they lost to.
 * 3. **The audit trail.** A catalogue mutation that is not audited did not
 *    happen as far as a food-safety review is concerned, so recording is part
 *    of the write, not an optional decoration on the call site.
 * 4. **Reaching the labels derived from the row.** An ingredient's per-100 g
 *    facts and its density are inputs to every recipe nutrition snapshot
 *    computed from them, so an edit to either marks those snapshots stale and
 *    queues their recompute — see {@see invalidateNutritionDerivations()}. A
 *    controller cannot carry this, because whether it is needed depends on
 *    which fields the write actually changed.
 */
final readonly class IngredientCatalogueService
{
    /** The ingredient library's own series. */
    public const string REFERENCE_PREFIX = 'ING-';

    /**
     * The packaging series, in the same column — the import numbered the thirty-one packaging rows
     * `PKG-001..031`. Packaging and food share this table and this endpoint, so the series is read
     * off the taxonomy: a row filed under {@see PackagingBranch} continues `PKG-`, anything else
     * continues `ING-`. See {@see referencePrefixFor()}.
     */
    public const string PACKAGING_REFERENCE_PREFIX = 'PKG-';

    /** What the assistant may fill on an imported row: attribute => its name in `ai_fill.fields`. */
    private const array AI_FILLED_COLUMNS = [
        'name_ar' => 'name_ar', 'ingredient_category_id' => 'category', 'grams_per_unit' => 'grams_per_unit', 'diet_classifications' => 'diets',
    ];

    public function __construct(
        private TenantContext $context,
        private AuditRecorder $audit,
        private IngredientUsageRegistry $usage,
        private PlatformLibraryAccess $platform,
        private IngredientDerivationInvalidator $invalidator,
        private NutritionReferenceService $references,
        private PackagingBranch $packaging,
        private AllergenReferenceService $allergenReferences,
        private AllergenMappingService $allergenMappings,
        private IngredientAssistService $assistant,
        private IngredientDietService $diets,
        private TypedIngredientPrices $prices,
        private UnitConversionService $conversion,
    ) {}

    /**
     * @param  array{
     *     name_en: string,
     *     name_ar?: string|null,
     *     slug?: string|null,
     *     ingredient_category_id?: string|null,
     *     ingredient_subcategory_id?: string|null,
     *     default_unit_id: string,
     *     purchase_unit_id?: string|null,
     *     composition?: string|null,
     *     items_per_unit?: float|string|null,
     *     grams_per_unit?: float|string|null,
     *     nutrition_per_100g?: array<string, mixed>|null,
     *     nutrition_estimated?: bool|null,
     *     nutrition_note?: string|null,
     *     b2b_price_amount?: float|string|null,
     *     b2c_price_amount?: float|string|null,
     *     unit_price_amount?: float|string|null,
     *     price_currency_code?: string|null,
     *     purchase_price_amount?: float|string|null,
     *     purchase_price_currency?: string|null,
     *     waste_percent?: float|string|null,
     *     capacity_quantity?: float|string|null,
     *     capacity_unit_id?: string|null,
     *     is_sellable?: bool,
     *     yield_factor?: float|string|null,
     *     availability_tier?: string|null,
     *     notes?: string|null,
     *     diet_classifications?: list<string>,
     *     source_ref?: string|null,
     *     nutrition_reference?: string,
     *     nutrition_reference_hash?: string,
     *     nutrition_reference_confirmed?: bool,
     *     allergen_reference_token?: string,
     *     allergen_reference_confirmed?: bool,
     *     nutrition_typed?: array<string, float|int|string>,
     *     allergens?: list<array{allergen_code: string, containment: string}>,
     *     confirm_no_allergens?: bool
     * }  $attributes
     *
     * A food row is never created without its nutrition and an allergen answer (2026-12-28):
     * the recipes built on it would otherwise carry the gap. Packaging has neither.
     *
     * `$allowGaps` is the workbook import's exception (2026-12-31): the row lands owing whichever
     * half it lacks, marked `pending_nutrition` / `pending_allergens`, and no recipe using it can
     * publish until a person settles both.
     */
    public function createPublic(array $attributes, bool $allowGaps = false): Ingredient
    {
        $organisationId = $this->requireOrganisation();
        $isPackaging = in_array($attributes['ingredient_category_id'] ?? null, $this->packaging->categoryIds(), true);
        $owesNutrition = $allowGaps && ! $isPackaging && ! isset($attributes['nutrition_typed']) && ! isset($attributes['nutrition_reference']);
        $owesAllergens = $allowGaps && ! $isPackaging && ! $this->answersAllergens($attributes);
        if ($owesNutrition) {
            $attributes['pending_nutrition'] = ['suggestion' => null];
        } else {
            $this->assertReferenceGate($attributes, null);
        }
        if ($owesAllergens) {
            $attributes['pending_allergens'] = ['suggestion' => null];
        } else {
            $this->assertAllergenAnswer($attributes, $isPackaging);
        }
        $facts = $this->resolveReferenceAttributes($attributes);
        $allergenReference = isset($attributes['allergen_reference_token']) ? $this->allergenReferences->resolve($attributes['allergen_reference_token']) : null;

        return DB::transaction(function () use ($facts, $attributes, $allergenReference, $isPackaging, $owesAllergens, $organisationId): Ingredient {
            if (! $isPackaging) {
                $this->assertNameIsFree($attributes['name_en'], $organisationId);
            }
            $ingredient = $this->create($facts + $attributes);
            if ($allergenReference !== null) {
                $ingredient = $this->allergenMappings->importReference($ingredient, $this->allergenMappings->reviewToken($ingredient), $allergenReference);
            } elseif (! $isPackaging && ! $owesAllergens) {
                // Said by the person creating it, so it stands as checked; an empty set is "none".
                $this->allergenMappings->replace($ingredient, AllergenMarketScope::All, array_map(static fn (array $entry): array => [
                    'allergen_code' => $entry['allergen_code'],
                    'containment' => $entry['containment'],
                    'verification_status' => AllergenVerificationStatus::Verified->value,
                ], $attributes['allergens'] ?? []));
                $ingredient->refresh();
            }

            return $ingredient;
        });
    }

    /** @param array<string, mixed> $attributes */
    public function updatePublic(Ingredient $ingredient, array $attributes, int $expectedLockVersion, bool $fresh = false): Ingredient
    {
        $this->assertWritable($ingredient);
        if (array_key_exists('nutrition_reference', $attributes) || isset($attributes['nutrition_typed'])) {
            $this->assertNutritionNotDerived($ingredient, ['nutrition_per_100g' => []]);
        }
        $this->assertReferenceGate($attributes, $ingredient);
        $attributes = $this->resolveReferenceAttributes($attributes, $fresh) + $attributes;

        return DB::transaction(function () use ($ingredient, $attributes, $expectedLockVersion): Ingredient {
            IngredientMutationLock::acquire((string) $ingredient->getKey());
            $ingredient->refresh();
            if ($ingredient->lock_version !== $expectedLockVersion) {
                throw new StaleLockVersion($ingredient->lock_version);
            }
            $this->assertWritable($ingredient);
            $this->assertNutritionNotDerived($ingredient, $attributes);
            $this->assertReferenceGate($attributes, $ingredient, resolved: true);
            // A rename onto a name the kitchen already sees is refused; an unchanged name is not rechecked.
            if (
                is_string($attributes['name_en'] ?? null)
                && IngredientAlias::normalise($attributes['name_en']) !== IngredientAlias::normalise((string) $ingredient->name_en)
                && ! in_array($ingredient->ingredient_category_id, $this->packaging->categoryIds(), true)
            ) {
                $this->assertNameIsFree($attributes['name_en'], (string) ($ingredient->organisation_id ?? 'platform'), $ingredient);
            }

            return $this->update($ingredient, $attributes, $expectedLockVersion);
        });
    }

    /** @param array<string, mixed> $attributes */
    private function assertReferenceGate(array $attributes, ?Ingredient $ingredient, bool $resolved = false): void
    {
        $category = $attributes['ingredient_category_id'] ?? $ingredient?->ingredient_category_id;
        if (array_key_exists('ingredient_category_id', $attributes)) {
            $category = $attributes['ingredient_category_id'];
        }
        $isPackaging = in_array($category, $this->packaging->categoryIds(), true);
        $hasReference = array_key_exists($resolved ? 'nutrition_source' : 'nutrition_reference', $attributes)
            || isset($attributes['nutrition_typed']);
        if ($isPackaging && ($hasReference || array_key_exists('allergen_reference_token', $attributes))) {
            throw new ReferenceUnsuitable(['Packaging cannot carry a food nutrition reference.']);
        }
        $wasPackaging = $ingredient !== null && in_array($ingredient->ingredient_category_id, $this->packaging->categoryIds(), true);
        if (! $isPackaging && ($ingredient === null || $wasPackaging) && ! $hasReference) {
            throw new ReferenceUnsuitable(['Select a suitable nutrition reference for this food ingredient, or type its figures.']);
        }
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ValidationException
     */
    private function assertAllergenAnswer(array $attributes, bool $isPackaging): void
    {
        if ($isPackaging === $this->answersAllergens($attributes)) {
            throw ValidationException::withMessages(['allergens' => [
                $isPackaging ? 'Packaging carries no allergens.' : 'Say which allergens this ingredient contains, or that it contains none.',
            ]]);
        }
    }

    /** @param array<string, mixed> $attributes */
    private function answersAllergens(array $attributes): bool
    {
        return isset($attributes['allergen_reference_token'])
            || ($attributes['allergens'] ?? []) !== []
            || filter_var($attributes['confirm_no_allergens'] ?? false, FILTER_VALIDATE_BOOLEAN);
    }

    /**
     * Take the nutrition the assistant suggested, on a person's word that it is the right food.
     *
     * The reference is fetched again, so what lands is USDA's record and not a stored copy of it.
     * A figure the kitchen typed itself wins over the reference's.
     *
     * @throws ApiException
     */
    public function confirmSuggestedNutrition(Ingredient $ingredient, int $expectedLockVersion): Ingredient
    {
        $suggestion = $ingredient->pending_nutrition['suggestion'] ?? null;

        if (! is_array($suggestion)) {
            throw new ReferenceUnsuitable(['There is no suggested nutrition to confirm.']);
        }

        $facts = $this->resolveReferenceAttributes([
            'nutrition_reference' => $suggestion['ref'] ?? '',
            'nutrition_reference_hash' => $suggestion['source_hash'] ?? '',
            'nutrition_reference_confirmed' => true,
        ]);
        $typed = array_column($ingredient->nutrition_per_100g['amounts'] ?? [], null, 'nutrient_id');

        if ($typed !== [] && isset($facts['nutrition_per_100g'], $facts['nutrition_note'])) {
            $facts['nutrition_per_100g']['amounts'] = array_values($typed + array_column($facts['nutrition_per_100g']['amounts'], null, 'nutrient_id'));
            $facts['nutrition_note'] = mb_substr($facts['nutrition_note'].'. Typed by the kitchen: '.implode(', ', array_keys($typed)).'.', 0, 300);
        }

        // Its first reference, not a changed one: what the kitchen said about allergens still stands.
        return $this->update($ingredient, $facts + ['allergen_review_required' => $ingredient->allergen_review_required], $expectedLockVersion);
    }

    /**
     * Two food ingredients never share a name. A name the kitchen already sees — its own row or a
     * shared-library row it has not copied, by English name, Arabic name or alias — is refused on
     * the name field, on create and on rename. Serialised per
     * name, so two creates racing cannot both pass.
     *
     * @throws ValidationException
     */
    private function assertNameIsFree(string $nameEn, string $scope, ?Ingredient $except = null): void
    {
        DB::select('select pg_advisory_xact_lock(hashtextextended(?, 0))', ['ingredient-quick-add:'.$scope.':'.IngredientAlias::normalise($nameEn)]);
        $existing = $this->assistant->existingMatches($nameEn)
            ->reject(fn (Ingredient $row): bool => $except !== null && $row->is($except))
            ->first();

        if ($existing instanceof Ingredient) {
            throw ValidationException::withMessages(['name_en' => [
                $existing->organisation_id === null
                    ? 'This name is already in the shared library. Open it and use it in your kitchen.'
                    : 'An ingredient with this name already exists. Open it, or change the name.',
            ]]);
        }
    }

    /** @param array<string, mixed> $attributes
     * @return array{nutrition_per_100g?: array<string, mixed>, nutrition_estimated?: bool, nutrition_note?: string, nutrition_source?: array<string, mixed>}
     */
    private function resolveReferenceAttributes(array $attributes, bool $fresh = false): array
    {
        if (isset($attributes['nutrition_typed'])) {
            // A declaration, not an estimate, and no source to cite.
            return ['nutrition_per_100g' => StoreIngredientRequest::typedNutrition($attributes['nutrition_typed'])];
        }
        if (! array_key_exists('nutrition_reference', $attributes)) {
            return [];
        }
        $reference = $this->references->resolve(
            (string) $attributes['nutrition_reference'], (string) ($attributes['nutrition_reference_hash'] ?? ''),
            filter_var($attributes['nutrition_reference_confirmed'] ?? false, FILTER_VALIDATE_BOOLEAN), $fresh,
        );

        return [
            'nutrition_per_100g' => $reference->candidate['nutrition_per_100g'],
            'nutrition_estimated' => true,
            'nutrition_note' => mb_substr('Estimated from USDA FoodData Central '.substr((string) $reference->candidate['ref'], 5).' — '.$reference->candidate['label'], 0, 300),
            'nutrition_source' => $reference->provenance($this->context->userId()),
        ];
    }

    /**
     * Create a tenant ingredient. New rows start `active` and `unverified`:
     * something a kitchen just typed in is real enough to use and has not
     * been checked by anyone.
     *
     * @param  array{
     *     name_en: string,
     *     name_ar?: string|null,
     *     slug?: string|null,
     *     ingredient_category_id?: string|null,
     *     ingredient_subcategory_id?: string|null,
     *     default_unit_id: string,
     *     purchase_unit_id?: string|null,
     *     composition?: string|null,
     *     items_per_unit?: float|string|null,
     *     grams_per_unit?: float|string|null,
     *     nutrition_per_100g?: array<string, mixed>|null,
     *     nutrition_estimated?: bool|null,
     *     nutrition_note?: string|null,
     *     b2b_price_amount?: float|string|null,
     *     b2c_price_amount?: float|string|null,
     *     unit_price_amount?: float|string|null,
     *     price_currency_code?: string|null,
     *     purchase_price_amount?: float|string|null,
     *     purchase_price_currency?: string|null,
     *     waste_percent?: float|string|null,
     *     capacity_quantity?: float|string|null,
     *     capacity_unit_id?: string|null,
     *     is_sellable?: bool,
     *     yield_factor?: float|string|null,
     *     availability_tier?: string|null,
     *     notes?: string|null,
     *     diet_classifications?: list<string>,
     *     source_ref?: string|null
     * }  $attributes
     *
     * `source_ref` is for a server-side caller only — a sauce's twin carries the sauce's own
     * `SAC-` handle rather than the next `ING-` one. `StoreIngredientRequest` validates a fixed set
     * of keys that does not include it, so a client cannot choose a handle.
     *
     * @throws ApiException
     */
    public function create(array $attributes): Ingredient
    {
        $organisationId = $this->requireOrganisation();
        $nameEn = trim($attributes['name_en']);

        $ingredient = new Ingredient;
        $ingredient->organisation_id = $organisationId;
        $ingredient->slug = $this->uniqueSlug($attributes['slug'] ?? $nameEn, $organisationId);
        $ingredient->name_en = $nameEn;
        $ingredient->name_ar = $this->trimmedOrNull($attributes['name_ar'] ?? null) ?? '';
        $this->assertSubcategoryBelongsToCategory(
            $attributes['ingredient_category_id'] ?? null,
            $attributes['ingredient_subcategory_id'] ?? null,
        );

        $ingredient->ingredient_category_id = $attributes['ingredient_category_id'] ?? null;
        $ingredient->ingredient_subcategory_id = $attributes['ingredient_subcategory_id'] ?? null;
        $ingredient->default_unit_id = $attributes['default_unit_id'];
        $ingredient->purchase_unit_id = $attributes['purchase_unit_id'] ?? null;
        $ingredient->composition = $this->trimmedOrNull($attributes['composition'] ?? null);
        $ingredient->items_per_unit = $this->decimalOrNull($attributes['items_per_unit'] ?? null);
        $ingredient->grams_per_unit = $this->decimalOrNull($attributes['grams_per_unit'] ?? null);
        $ingredient->nutrition_per_100g = $attributes['nutrition_per_100g'] ?? null;
        $ingredient->nutrition_source = $attributes['nutrition_source'] ?? null;
        $ingredient->pending_nutrition = $attributes['pending_nutrition'] ?? null;
        $ingredient->pending_allergens = $attributes['pending_allergens'] ?? null;
        /*
         * A typed figure is a declaration unless the writer says otherwise.
         *
         * Somebody entering a per-100 g set is stating what *this* ingredient
         * is — off a packet, off a supplier's sheet, off a lab report. The
         * estimate flag exists for the other case, where the number is true of
         * the category rather than of the thing, and that is a claim the writer
         * has to make: defaulting to `true` would mark every honest transcription
         * as a guess, and every screen would badge it.
         *
         * Facts with no flag beside them are therefore `false`, and facts that
         * are absent altogether leave both columns NULL — `false` says "a
         * declared figure" and there is no figure to declare.
         */
        $ingredient->nutrition_estimated = array_key_exists('nutrition_estimated', $attributes)
            ? ($attributes['nutrition_estimated'] === null ? null : (bool) $attributes['nutrition_estimated'])
            : ($ingredient->nutrition_per_100g === null ? null : false);
        $ingredient->nutrition_note = $this->trimmedOrNull($attributes['nutrition_note'] ?? null);
        $ingredient->b2b_price_amount = $this->decimalOrNull($attributes['b2b_price_amount'] ?? null);
        $ingredient->b2c_price_amount = $this->decimalOrNull($attributes['b2c_price_amount'] ?? null);
        $ingredient->unit_price_amount = $this->decimalOrNull($attributes['unit_price_amount'] ?? null);
        $ingredient->price_currency_code = $this->trimmedOrNull($attributes['price_currency_code'] ?? null);
        $ingredient->purchase_price_amount = $this->decimalOrNull($attributes['purchase_price_amount'] ?? null);
        $ingredient->purchase_price_currency = $this->trimmedOrNull($attributes['purchase_price_currency'] ?? null);
        $ingredient->waste_percent = $this->decimalOrNull($attributes['waste_percent'] ?? null);
        $ingredient->capacity_quantity = $this->decimalOrNull($attributes['capacity_quantity'] ?? null);
        $ingredient->capacity_unit_id = $attributes['capacity_unit_id'] ?? null;
        // The column defaults to false, so an omitted flag creates a raw
        // material rather than something already on sale.
        $ingredient->is_sellable = (bool) ($attributes['is_sellable'] ?? false);
        $ingredient->yield_factor = $this->decimalOrNull($attributes['yield_factor'] ?? null) ?? '1';
        $ingredient->availability_tier = AvailabilityTier::tryFrom((string) ($attributes['availability_tier'] ?? ''));

        // Written rather than left to the column defaults: a new row is usable
        // immediately (a kitchen that cannot use what it just typed keeps a
        // spreadsheet instead) and unchecked by anyone, and the response has
        // to be able to say both without a round trip to the database.
        $ingredient->status = IngredientStatus::Active;
        $ingredient->allergen_review_required = false;
        $ingredient->verification_status = IngredientVerificationStatus::Unverified;
        $ingredient->lock_version = 0;
        $ingredient->notes = $this->trimmedOrNull($attributes['notes'] ?? null);
        $ingredient->created_by = $this->context->userId();
        $ingredient->updated_by = $this->context->userId();
        // The kitchen's own handle. `source_ref` is where the v6 import wrote `ING-001..306`, and a
        // row typed in by hand joins the same sequence at 307 rather than arriving without one —
        // which is what a column of references a cook reads down is for. `source_system` stays null,
        // so nothing here can be mistaken for an imported row: the import matches on the pair.
        $ingredient->source_ref = $this->trimmedOrNull($attributes['source_ref'] ?? null)
            ?? $this->nextReferenceFor($organisationId, $this->referencePrefixFor($ingredient->ingredient_category_id));
        $ingredient->save();

        // Sent at all — even empty — means somebody answered; absent leaves the row unassessed.
        if (array_key_exists('diet_classifications', $attributes)) {
            $this->diets->replace($ingredient, $attributes['diet_classifications'], IngredientDietService::SOURCE_OPERATOR);
        }

        $this->audit->record(
            'catalogue.ingredient_created',
            actorUserId: $this->context->userId(),
            subjectType: 'ingredient',
            subjectId: (string) $ingredient->getKey(),
            metadata: ['slug' => $ingredient->slug, 'status' => $ingredient->status->value],
        );

        $this->recordTypedPrice($ingredient, $ingredient->unit_price_amount !== null, $ingredient->purchase_price_amount !== null);

        return $ingredient;
    }

    /**
     * Hand a price typed on the row to where costs are read from, per one stock unit.
     *
     * The unit price is that already. A purchase price is per pack, so packaging divides it by the
     * pieces in the pack — the rule its recipe lines use — and food tells it in the stock unit when
     * the two units convert. One that cannot be told is left on the row, where recipes still fall
     * back to it.
     *
     * Only what changed is handed over: a form that saves the pack price it was served would
     * otherwise put it back in front of what the last delivery really cost.
     */
    private function recordTypedPrice(Ingredient $ingredient, bool $unitPriceChanged, bool $packPriceChanged): void
    {
        if ($ingredient->organisation_id === null) {
            return;
        }

        if ($unitPriceChanged && $ingredient->unit_price_amount !== null && $ingredient->price_currency_code !== null) {
            $this->prices->record($ingredient->organisation_id, $ingredient, (string) $ingredient->unit_price_amount, $ingredient->price_currency_code);

            return;
        }

        $perStockUnit = $packPriceChanged && $ingredient->purchase_price_currency !== null ? $this->packPricePerStockUnit($ingredient) : null;

        if ($perStockUnit === null || $ingredient->purchase_price_currency === null) {
            return;
        }

        try {
            $this->prices->record($ingredient->organisation_id, $ingredient, $perStockUnit, $ingredient->purchase_price_currency);
        } catch (ApiException) {
            // A shelf already valued in another currency. The pack price stays on the row, as typed.
        }
    }

    /** @return numeric-string|null */
    private function packPricePerStockUnit(Ingredient $ingredient): ?string
    {
        $price = $ingredient->purchase_price_amount;

        if ($price === null) {
            return null;
        }

        if (in_array($ingredient->ingredient_category_id, $this->packaging->categoryIds(), true)) {
            $pieces = $ingredient->items_per_unit;

            return $pieces !== null && bccomp((string) $pieces, '0', 4) === 1 ? bcdiv((string) $price, (string) $pieces, 6) : (string) $price;
        }

        $stockUnit = $ingredient->defaultUnit()->first();
        $packUnit = $ingredient->purchase_unit_id === null ? $stockUnit : $ingredient->purchaseUnit()->first();

        if (! $stockUnit instanceof MeasurementUnit || ! $packUnit instanceof MeasurementUnit) {
            return null;
        }

        try {
            return $this->conversion->convertPrice((string) $price, $packUnit, $stockUnit, $ingredient->grams_per_unit === null ? null : (string) $ingredient->grams_per_unit, $stockUnit);
        } catch (UnitConversionUnsupported) {
            return null;
        }
    }

    /**
     * Make a platform-library row this kitchen's own, so it can be edited.
     *
     * Copy-on-write, which is the model the schema was built for:
     * `forked_from_ingredient_id`, the `(organisation_id, slug)` unique index
     * that lets a fork keep its parent's slug, and `preferTenantRow()` in
     * {@see resolveDesignation()} all pre-date this method and only make sense
     * with it. The alternative — a per-field override table read as an overlay
     * — would keep one identity and keep tracking platform corrections, at the
     * cost of a merge layer in every read path. Not what this schema wants.
     *
     * **The allergen baseline is copied, not inherited.** A fork is a new
     * `ingredient_id`, and `AllergenMappingService::mappingsFor()` filters on
     * that column alone, so a fork with nothing copied would start with *no*
     * mappings — "Tahini" would silently lose its Sesame baseline the moment a
     * kitchen forked it to change a price. Both layers come across: the
     * platform baseline stays `organisation_id NULL`, which keeps it
     * unweakenable under `assertUpgradeOnly()`, and any overlay this kitchen
     * had already put on the library row comes with it. The cost of copying
     * rather than inheriting is that a later platform correction to the
     * baseline does not reach the fork; the cost of the alternative was a read
     * path change in four places, and this is the safer default of the two.
     *
     * **Existing recipes keep pointing at the library row.** The fork applies
     * to new use. Repointing published recipe versions and their cost
     * snapshots is a bulk write against a food-safety record and needs its own
     * decision, not a side effect of pressing an edit button.
     *
     * Idempotent: a kitchen that already forked this row gets the fork it
     * already has, rather than a second copy competing with the first in every
     * search. `source_system` is dropped — it says "this row came from the v6
     * workbook", which stops being true the moment a kitchen owns a copy — and
     * `source_ref` is replaced rather than cleared: the fork takes the next
     * `ING-` (or, for packaging, `PKG-`) handle, because a copy with no handle is invisible to a list that
     * shows the series, and a fork exists to be edited.
     *
     * @throws ApiException
     */
    public function fork(Ingredient $source): Ingredient
    {
        $organisationId = $this->requireOrganisation();

        if (! $source->isPlatformRow()) {
            throw new ApiException(
                ErrorCode::RequestInvalid,
                'Only a platform-library ingredient can be forked; this row already belongs to a kitchen.',
            );
        }

        $existing = $this->existingFork($source);

        if ($existing instanceof Ingredient) {
            return $existing;
        }

        $fork = DB::transaction(function () use ($source, $organisationId): Ingredient {
            $fork = new Ingredient;
            $fork->organisation_id = $organisationId;
            $fork->forked_from_ingredient_id = $source->getKey();
            // The parent's slug, kept: the unique index is
            // `(organisation_id, slug)`, so there is no collision, and a fork
            // whose slug drifted to `olive-oil-2` would be harder to recognise
            // in every place a slug is read by a human.
            $fork->slug = $this->uniqueSlug($source->slug, $organisationId);
            $fork->name_en = $source->name_en;
            $fork->name_ar = $source->name_ar;
            $fork->ingredient_category_id = $source->ingredient_category_id;
            $fork->ingredient_subcategory_id = $source->ingredient_subcategory_id;
            $fork->default_unit_id = $source->default_unit_id;
            $fork->purchase_unit_id = $source->purchase_unit_id;
            $fork->composition = $source->composition;
            $fork->items_per_unit = $source->items_per_unit;
            // Carried with `default_unit_id` above, and only meaningful beside
            // it: the mass is the mass of one of *that* unit.
            $fork->grams_per_unit = $source->grams_per_unit;
            $fork->nutrition_per_100g = $source->nutrition_per_100g;
            $fork->nutrition_source = $source->nutrition_source;
            $fork->allergen_review_required = $source->allergen_review_required;
            // Copied with the figures they describe. A fork of a row whose
            // 350 kcal is a family figure for dry batter mixes is still a
            // family figure; dropping the flag would silently promote the copy
            // to a declaration nobody made.
            $fork->nutrition_estimated = $source->nutrition_estimated;
            $fork->nutrition_note = $source->nutrition_note;
            $fork->b2b_price_amount = $source->b2b_price_amount;
            $fork->b2c_price_amount = $source->b2c_price_amount;
            $fork->unit_price_amount = $source->unit_price_amount;
            $fork->price_currency_code = $source->price_currency_code;
            $fork->is_sellable = $source->is_sellable;
            // Packaging's own figures: without them a copied box loses its pack price and its size.
            $fork->purchase_price_amount = $source->purchase_price_amount;
            $fork->purchase_price_currency = $source->purchase_price_currency;
            $fork->waste_percent = $source->waste_percent;
            $fork->capacity_quantity = $source->capacity_quantity;
            $fork->capacity_unit_id = $source->capacity_unit_id;
            $fork->yield_factor = $source->yield_factor;
            $fork->availability_tier = $source->availability_tier;
            $fork->notes = $source->notes;

            // Active because the library row was usable and the copy has to be
            // too; unverified because nobody has checked *this* kitchen's copy,
            // whatever the platform had decided about the original.
            $fork->status = IngredientStatus::Active;
            $fork->verification_status = IngredientVerificationStatus::Unverified;
            $fork->source_system = null;
            // The kitchen's own handle, not the platform's provenance. `source_ref` on a library
            // row says "this came from the v6 workbook", which stops being true the moment a
            // kitchen owns a copy — but leaving it empty is what made a fork invisible to a list
            // that shows the `ING-` series, and a fork exists precisely to be edited. So the copy
            // joins the sequence at the next number, the same way a typed-in row does.
            $fork->source_ref = $this->nextReferenceFor($organisationId, $this->referencePrefixFor($fork->ingredient_category_id));
            $fork->lock_version = 0;
            $fork->created_by = $this->context->userId();
            $fork->updated_by = $this->context->userId();
            $fork->save();

            $this->copyAliases($source, $fork);
            $this->copyAllergenMappings($source, $fork);

            if ($source->diets_assessed_at !== null) {
                $this->diets->replace($fork, $this->diets->codesFor($source), IngredientDietService::SOURCE_OPERATOR);
            }

            return $fork;
        });

        $this->audit->record(
            'catalogue.ingredient_forked',
            actorUserId: $this->context->userId(),
            subjectType: 'ingredient',
            subjectId: (string) $fork->getKey(),
            metadata: [
                'forked_from_ingredient_id' => (string) $source->getKey(),
                'slug' => $fork->slug,
            ],
        );

        return $fork;
    }

    /**
     * This kitchen's existing fork of a library row, or `null`.
     *
     * Public because the fork endpoint has to distinguish "created" from
     * "you already had one" *before* calling {@see fork()}, and asking after
     * the fact cannot tell the two apart — `fork()` returns the same row
     * either way, which is exactly what makes it safe to retry.
     */
    public function existingFork(Ingredient $source): ?Ingredient
    {
        $organisationId = $this->context->organisationId();

        if ($organisationId === null || ! $source->isPlatformRow()) {
            return null;
        }

        return Ingredient::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->where('forked_from_ingredient_id', $source->getKey())
            ->first();
    }

    /**
     * The parent's alternative designations, carried over.
     *
     * Without them a fork stops answering to the supplier wording its parent
     * answered to, and `resolveDesignation()` — which consults aliases before
     * names — would keep resolving that wording to the library row the kitchen
     * has just replaced.
     */
    private function copyAliases(Ingredient $source, Ingredient $fork): void
    {
        foreach (IngredientAlias::query()->where('ingredient_id', $source->getKey())->get() as $alias) {
            $copy = new IngredientAlias;
            $copy->ingredient_id = $fork->getKey();
            $copy->alias = $alias->alias;
            $copy->alias_normalised = $alias->alias_normalised;
            $copy->locale = $alias->locale;
            $copy->source_system = $alias->source_system;
            $copy->source_ref = $alias->source_ref;
            $copy->save();
        }
    }

    /**
     * Both allergen layers, carried over with their layer intact.
     *
     * The layer is the point. A baseline row has to arrive on the fork as a
     * baseline row — `organisation_id NULL` — because that is what
     * `assertUpgradeOnly()` reads to refuse a downgrade. Land it as an overlay
     * instead and the copy still *declares* the allergen but no longer protects
     * it: the kitchen could quietly weaken "contains milk" to "may contain" on
     * its own copy, which is the exact edit the two-layer model exists to stop.
     *
     * Hence {@see BelongsToOrganisation::asPlatformRow()} around the baseline
     * half. Without it the trait's create hook fills the caller's organisation
     * into any NULL `organisation_id`, and every baseline mapping would be
     * demoted on the way in — silently, because the mapping list would look
     * complete either way.
     *
     * The NULL rows are private in practice despite the column saying
     * "platform": they are only reachable through the fork's own
     * `ingredient_id`, which is a tenant row no other kitchen can see.
     */
    private function copyAllergenMappings(Ingredient $source, Ingredient $fork): void
    {
        $organisationId = $this->context->organisationId();

        $mappings = IngredientAllergen::withoutTenancy()
            ->where('ingredient_id', $source->getKey())
            ->where(function ($query) use ($organisationId): void {
                $query->whereNull('organisation_id');

                if ($organisationId !== null) {
                    $query->orWhere('organisation_id', $organisationId);
                }
            })
            ->get();

        foreach ($mappings as $mapping) {
            $write = function () use ($mapping, $fork): void {
                $copy = new IngredientAllergen;
                $copy->ingredient_id = $fork->getKey();
                $copy->allergen_code = $mapping->allergen_code;
                $copy->organisation_id = $mapping->organisation_id;
                $copy->containment = $mapping->containment;
                $copy->market_scope = $mapping->market_scope;
                $copy->source = $mapping->source;
                $copy->verification_status = $mapping->verification_status;
                $copy->evidence = $mapping->evidence;
                $copy->lookup_source = $mapping->lookup_source;
                $copy->created_by = $this->context->userId();
                $copy->save();
            };

            if ($mapping->isPlatformBaseline()) {
                IngredientAllergen::asPlatformRow($write);

                continue;
            }

            $write();
        }
    }

    /**
     * Update a tenant ingredient, guarded by `lock_version`.
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws ApiException
     */
    public function update(Ingredient $ingredient, array $attributes, int $expectedLockVersion): Ingredient
    {
        $this->assertWritable($ingredient);
        $this->assertNutritionNotDerived($ingredient, $attributes);

        // A PATCH may move either half of the pair on its own, so the check has
        // to be against the *effective* pair — what is being sent, falling back
        // to what is already stored — rather than against the payload alone.
        $this->assertSubcategoryBelongsToCategory(
            array_key_exists('ingredient_category_id', $attributes)
                ? $attributes['ingredient_category_id']
                : $ingredient->ingredient_category_id,
            array_key_exists('ingredient_subcategory_id', $attributes)
                ? $attributes['ingredient_subcategory_id']
                : $ingredient->ingredient_subcategory_id,
        );

        $changes = [];

        foreach (['name_en', 'name_ar', 'ingredient_category_id', 'ingredient_subcategory_id', 'default_unit_id', 'purchase_unit_id', 'composition', 'items_per_unit', 'grams_per_unit', 'nutrition_per_100g', 'nutrition_source', 'nutrition_estimated', 'nutrition_note', 'b2b_price_amount', 'b2c_price_amount', 'unit_price_amount', 'price_currency_code', 'purchase_price_amount', 'purchase_price_currency', 'waste_percent', 'capacity_quantity', 'capacity_unit_id', 'is_sellable', 'yield_factor', 'availability_tier', 'notes', 'pending_nutrition', 'pending_allergens', 'ai_fill', 'allergen_review_required'] as $field) {
            if (! array_key_exists($field, $attributes)) {
                continue;
            }

            $value = $attributes[$field];

            if (is_string($value)) {
                $value = trim($value);
            }

            if (in_array($field, ['notes', 'composition', 'nutrition_note'], true) && $value === '') {
                $value = null;
            }

            // The column is not nullable; a blank Arabic name is stored as `create()` stores it.
            if ($field === 'name_ar' && $value === null) {
                $value = '';
            }

            $changes[$field] = $value;
        }

        /*
         * The provenance moves with the figures, on the same rule `create()`
         * states: a typed set is a declaration unless the writer says otherwise.
         *
         * So a PATCH that replaces `nutrition_per_100g` and says nothing about
         * the two columns beside it resets them rather than leaving them
         * standing. Leaving them is the worse answer twice over: an "estimated"
         * badge would survive onto a supplier's label somebody just transcribed,
         * and the sentence under it — "Estimated generic dry tempura batter mix"
         * — would go on describing a figure that is no longer there.
         *
         * A PATCH that *clears* the facts clears both to NULL instead of to
         * `false`: `false` claims a declared figure, and there is none.
         *
         * A PATCH that sends a flag or a note **without** the facts is left
         * alone by this block — that is somebody correcting the provenance of
         * figures that are already right, which is a real edit and not a
         * replacement.
         */
        if (array_key_exists('nutrition_per_100g', $changes)) {
            if (! array_key_exists('nutrition_source', $changes)) {
                $changes['nutrition_source'] = null;
            }
            $oldSource = $ingredient->nutrition_source;
            $newSource = $changes['nutrition_source'];
            if (! array_key_exists('allergen_review_required', $changes) && is_array($newSource) && (! is_array($oldSource) || ($oldSource['ref'] ?? null) !== ($newSource['ref'] ?? null) || ($oldSource['source_hash'] ?? null) !== ($newSource['source_hash'] ?? null))) {
                $changes['allergen_review_required'] = true;
            }
            $declared = $changes['nutrition_per_100g'] === null ? null : false;

            if (! array_key_exists('nutrition_estimated', $changes)) {
                $changes['nutrition_estimated'] = $declared;
            }

            if (! array_key_exists('nutrition_note', $changes)) {
                $changes['nutrition_note'] = null;
            }
        }

        // A quick-added row stops owing its reference once a confirmed one lands, or once it is
        // re-filed as packaging, which never carries one.
        if ($ingredient->pending_nutrition !== null && ! isset($changes['pending_nutrition']) && (
            is_array($changes['nutrition_per_100g'] ?? null)
            || in_array($changes['ingredient_category_id'] ?? null, $this->packaging->categoryIds(), true)
        )) {
            $changes['pending_nutrition'] = null;
        }

        if ($ingredient->pending_allergens !== null && in_array($changes['ingredient_category_id'] ?? null, $this->packaging->categoryIds(), true)) {
            $changes['pending_allergens'] = null;
        }

        // A field a person edits stops being the assistant's.
        if ($ingredient->ai_fill !== null && ! array_key_exists('ai_fill', $changes)) {
            $edited = array_keys(array_intersect_key(self::AI_FILLED_COLUMNS, $changes + $attributes));
            $changes['ai_fill'] = ['fields' => array_values(array_diff($ingredient->ai_fill['fields'], array_map(static fn (string $column): string => self::AI_FILLED_COLUMNS[$column], $edited)))] + $ingredient->ai_fill;

            if ($changes['ai_fill']['fields'] === $ingredient->ai_fill['fields']) {
                unset($changes['ai_fill']);
            }
        }

        /*
         * A stored mass belongs to the unit it was measured against.
         *
         * `grams_per_unit` says what *one default unit* weighs — 1080 g for a
         * litre of soya sauce. Move the default unit to millilitres and that
         * figure is off by a thousand, but it is still a plausible number, so
         * nothing downstream can tell it has gone wrong: the roll-up would
         * quietly multiply a recipe line by a mass that no longer applies.
         *
         * So a unit change with no mass beside it clears the mass. An absent
         * density is a named warning the kitchen can act on; a wrong one is a
         * nutrition panel nobody knows to doubt. A PATCH that sends both moves
         * them together and is left alone — that is an operator who has already
         * answered the question.
         */
        if (
            array_key_exists('default_unit_id', $changes)
            && $changes['default_unit_id'] !== $ingredient->default_unit_id
            && ! array_key_exists('grams_per_unit', $changes)
            && $ingredient->grams_per_unit !== null
        ) {
            $changes['grams_per_unit'] = null;
        }

        // The diets live beside the row; the stamp is what makes the edit a change of the row itself.
        $diets = array_key_exists('diet_classifications', $attributes) ? $this->diets->clean($attributes['diet_classifications']) : null;

        if ($diets !== null && ($ingredient->diets_assessed_at === null || $diets !== $this->diets->codesFor($ingredient))) {
            $changes['diets_assessed_at'] = now();
        } else {
            $diets = null;
        }

        if ($changes === []) {
            return $ingredient;
        }

        $changes['updated_by'] = $this->context->userId();

        $typedBefore = [$ingredient->unit_price_amount, $ingredient->purchase_price_amount];

        $this->compareAndSwap($ingredient, $changes, $expectedLockVersion);
        $this->recordTypedPrice($ingredient, $ingredient->unit_price_amount !== $typedBefore[0], $ingredient->purchase_price_amount !== $typedBefore[1]);

        if ($diets !== null) {
            $this->diets->replace($ingredient, $diets, IngredientDietService::SOURCE_OPERATOR, touch: false);
        }

        [$stale, $organisations] = $this->invalidateNutritionDerivations($ingredient, $changes);

        $this->audit->record(
            'catalogue.ingredient_updated',
            actorUserId: $this->context->userId(),
            subjectType: 'ingredient',
            subjectId: (string) $ingredient->getKey(),
            metadata: [
                'changed_fields' => array_values(array_diff(array_keys($changes), ['updated_by'])),
                'lock_version' => $ingredient->lock_version,

                // Counts, mirroring `AllergenMappingService`: how many labels
                // this edit reached and how wide the blast radius was, never
                // which versions or whose. A platform correction that reached
                // eleven kitchens is a fact the operator must be able to see
                // afterwards; *which* eleven is not theirs to read out of an
                // audit row. Both are zero on the ordinary edit, which is the
                // useful signal — this row changed nothing downstream.
                'stale_recipe_versions' => count($stale),
                'affected_organisations' => $organisations,
            ],
        );

        return $ingredient;
    }

    /**
     * Refuse to edit facts a recipe owns.
     *
     * An ingredient a published version *outputs* — a pesto mix, a taouk
     * preparation — has its per-100 g figures derived from the formulation that
     * makes it, and `nutrition_derived_from_version_id` records which. Two
     * things go wrong if a PATCH is allowed through on such a row, and only the
     * first is obvious: the typed figure survives until the next recompute and
     * then silently disappears, so the edit *looks* accepted and is not. The
     * worse one is what it means while it stands — a number on the ingredient
     * disagreeing with the recipe that defines the thing, with nothing on
     * either screen to say which is the real one.
     *
     * `grams_per_unit` is refused beside the facts because it is the other half
     * of the same arithmetic: a parent line stated in litres is weighed through
     * it, so moving it moves every derived amount downstream just as surely.
     *
     * `nutrition_estimated` and `nutrition_note` are refused for the other
     * reason: they are not arithmetic at all, they are a *claim about* the
     * figures, and the figures are the recipe's. Marking a derivation estimated
     * says something about a formulation that this row is in no position to say
     * — and, like the facts themselves, the next recompute would drop it.
     *
     * The fix for a wrong figure here is the formulation. Retiring the version
     * releases the row — see `RecipeOutputNutritionWriter::clear()` — and it
     * becomes an ordinary editable ingredient again.
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws ApiException
     */
    private function assertNutritionNotDerived(Ingredient $ingredient, array $attributes): void
    {
        if ($ingredient->nutrition_derived_from_version_id === null) {
            return;
        }

        $derived = array_intersect(
            ['nutrition_per_100g', 'grams_per_unit', 'nutrition_estimated', 'nutrition_note'],
            array_keys($attributes),
        );

        if ($derived === []) {
            return;
        }

        throw new ApiException(ErrorCode::ValidationFailed, details: ['fields' => [
            'nutrition_per_100g' => ['These facts are derived from a published recipe version; change the recipe instead.'],
        ]]);
    }

    /**
     * Mark every derived label downstream of a nutrition-bearing change stale.
     *
     * **Three fields, and only three.** A recipe's nutrition is derived from an
     * ingredient's per-100 g facts and from the mass of one line of it, so the
     * inputs are:
     *
     * - `nutrition_per_100g` — the facts themselves. Obvious.
     * - `grams_per_unit` — what one default unit weighs. A line stated in
     *   litres is weighed *through* this figure, so moving it moves every
     *   derived amount by the same ratio, and clearing it withholds the label
     *   entirely. Note this catches the clear the guard above performs as well
     *   as one an operator sent, because the guard writes into `$changes`.
     * - `default_unit_id` — the unit the density is measured *against*. On its
     *   own it changes no number, but it changes what the number beside it
     *   means, and the two cases it produces both matter: the guard cleared the
     *   density (labels must be withheld) or the operator sent a replacement
     *   (labels must be recomputed against it).
     *
     * Nothing else on the row reaches a label. A name, a category, a price, a
     * yield factor, an availability tier — none of them is an input to the
     * arithmetic, and invalidating on a rename would queue a recompute of every
     * version using an ingredient every time somebody fixed its spelling. That
     * includes `nutrition_estimated` and `nutrition_note`, which arrive in
     * `$changes` beside the facts and are deliberately not on this list: they
     * say how good a figure is, not what it is, and a recompute over a reworded
     * caveat would produce byte-identical snapshots. The
     * allergen mappings are the other half of this and are not on this table:
     * `AllergenMappingService` invalidates its own writes.
     *
     * The layer is the row's own owner rather than the caller's. A platform row
     * has no organisation, and its facts changing reaches *every* tenant whose
     * recipes cite it — which is why NULL is passed straight through to the
     * fan-out. A tenant row is only ever in that tenant's recipes. This differs
     * from `AllergenMappingService`, which passes `callerLayer()`, and the
     * difference is real: an allergen write may be a tenant's own overlay on a
     * platform row and reach only that tenant, whereas there is no overlay on a
     * number — a platform ingredient's facts are one value that everyone reads.
     *
     * @param  array<string, mixed>  $changes
     * @return array{0: list<string>, 1: int}
     */
    private function invalidateNutritionDerivations(Ingredient $ingredient, array $changes): array
    {
        $inputs = ['nutrition_per_100g', 'grams_per_unit', 'default_unit_id'];

        if (array_intersect($inputs, array_keys($changes)) === []) {
            return [[], 0];
        }

        return $this->invalidator->invalidate($ingredient, $ingredient->organisation_id);
    }

    /**
     * Archive an ingredient — a lifecycle action, never a `PATCH status`
     * (master plan v2 §4.15): it has its own route, its own audit action and
     * (later) its own permission.
     *
     * **Refused while a live recipe version still names it** (K1.2) **or a
     * live catalogue item lists it** (K1.4). An archived ingredient a
     * published formulation depends on would leave that recipe pointing at
     * history, and one a published dish names on its ingredient list would
     * leave a customer reading a label whose source is gone. The list endpoint
     * hides archived rows precisely so nobody builds either out of one.
     * Retired versions and retired items are not blockers: history is allowed
     * to reference an archived ingredient, and treating it as one would mean a
     * kitchen could never retire an ingredient it had ever used.
     *
     * The question is asked through `IngredientUsageRegistry` rather than by
     * querying recipe or catalogue tables here: the dependency edges run
     * Recipes → Ingredients and Catalogues → Ingredients, and this module must
     * not learn that either of them exists.
     *
     * @throws ApiException
     */
    public function archive(Ingredient $ingredient, int $expectedLockVersion): Ingredient
    {
        $this->assertWritable($ingredient);

        if ($ingredient->status === IngredientStatus::Archived) {
            throw new ApiException(
                ErrorCode::ResourceConflict,
                'This ingredient is already archived.',
                ['current_lock_version' => $ingredient->lock_version, 'status' => $ingredient->status->value],
            );
        }

        $references = $this->usage->activeReferences($ingredient);

        if ($references['recipe_version_ids'] !== [] || $references['catalogue_item_ids'] !== []) {
            throw new ApiException(
                ErrorCode::CatalogueInUse,
                'This ingredient is still used by a recipe version or a catalogue item that has not been retired.',
                $references,
            );
        }

        $this->compareAndSwap($ingredient, [
            'status' => IngredientStatus::Archived->value,
            'updated_by' => $this->context->userId(),
        ], $expectedLockVersion);

        $this->audit->record(
            'catalogue.ingredient_archived',
            actorUserId: $this->context->userId(),
            subjectType: 'ingredient',
            subjectId: (string) $ingredient->getKey(),
            metadata: ['slug' => $ingredient->slug, 'lock_version' => $ingredient->lock_version],
        );

        return $ingredient;
    }

    /**
     * @throws ApiException
     */
    public function addAlias(Ingredient $ingredient, string $alias, ?string $locale = null): IngredientAlias
    {
        $this->assertWritable($ingredient);

        $normalised = IngredientAlias::normalise($alias);

        if ($normalised === '') {
            throw new ApiException(ErrorCode::ValidationFailed, details: ['fields' => ['alias' => ['The alias field is required.']]]);
        }

        $existing = IngredientAlias::query()
            ->where('ingredient_id', $ingredient->getKey())
            ->where('alias_normalised', $normalised)
            ->first();

        if ($existing instanceof IngredientAlias) {
            throw new ApiException(
                ErrorCode::ResourceConflict,
                'This ingredient already answers to that name.',
                ['alias' => $existing->alias],
            );
        }

        $record = new IngredientAlias;
        $record->ingredient_id = (string) $ingredient->getKey();
        $record->alias = $alias;
        $record->locale = $locale;
        $record->save();

        $this->audit->record(
            'catalogue.ingredient_updated',
            actorUserId: $this->context->userId(),
            subjectType: 'ingredient',
            subjectId: (string) $ingredient->getKey(),
            metadata: ['changed_fields' => ['aliases'], 'alias_added' => $record->alias],
        );

        return $record;
    }

    /**
     * @throws ApiException
     */
    public function removeAlias(Ingredient $ingredient, IngredientAlias $alias): void
    {
        $this->assertWritable($ingredient);

        $removed = $alias->alias;
        $alias->delete();

        $this->audit->record(
            'catalogue.ingredient_updated',
            actorUserId: $this->context->userId(),
            subjectType: 'ingredient',
            subjectId: (string) $ingredient->getKey(),
            metadata: ['changed_fields' => ['aliases'], 'alias_removed' => $removed],
        );
    }

    /**
     * Resolve a free-text designation — a supplier's wording, a line on a
     * technical sheet, a search box — to an ingredient.
     *
     * Aliases are consulted before names, because an alias is an explicit
     * human decision that "this text means this ingredient" and a name match
     * is only a coincidence of spelling. Within each step the tenant's own
     * rows win over the platform library: a kitchen that has forked "Olive
     * oil" means its own.
     *
     * Nothing here guesses. There is no fuzzy match, no stemming and no
     * "closest" result, because an over-eager resolver silently attaches the
     * wrong allergen profile to a dish (risk R4). An unresolved designation
     * is a report line for a human, not a best effort.
     */
    public function resolveDesignation(string $designation, ?string $organisationId): ?Ingredient
    {
        return $this->preferTenantRow($this->resolveDesignationCandidates($designation, $organisationId), $organisationId);
    }

    /**
     * Every ingredient a designation could mean — the two passes of {@see resolveDesignation()},
     * alias then exact name, across both layers (the tenant's own rows and the platform library),
     * without choosing between them.
     *
     * For a caller that must refuse an ambiguous answer rather than take the tenant's row: a
     * spreadsheet line saying "Tomato" when the kitchen holds its own Tomato *and* reads the
     * platform's is two candidates, and only the person who wrote the sheet knows which one.
     *
     * The alias matches when there are any, otherwise the name matches — an alias is an explicit
     * decision and a name only a coincidence of spelling, so a name never widens an alias answer.
     *
     * @return list<Ingredient>
     */
    public function resolveDesignationCandidates(string $designation, ?string $organisationId): array
    {
        $normalised = IngredientAlias::normalise($designation);

        if ($normalised === '') {
            return [];
        }

        /*
         * Food only, on both passes below.
         *
         * This resolves a *raw material* by the name a technical sheet wrote down, and packaging
         * shares the table. "Bag" and "Cup" are both plausible sheet designations and both are
         * packaging rows; resolving one here would put a bin liner on a recipe line, which is the
         * one place the two families must never be interchangeable.
         */
        $aliasMatches = Ingredient::withoutTenancy()
            ->excludingPackaging()
            ->whereIn('id', IngredientAlias::query()->where('alias_normalised', $normalised)->select('ingredient_id'))
            ->where(function ($query) use ($organisationId): void {
                $query->whereNull('organisation_id');

                if ($organisationId !== null) {
                    $query->orWhere('organisation_id', $organisationId);
                }
            })
            ->get();

        if ($aliasMatches->isNotEmpty()) {
            return array_values($aliasMatches->all());
        }

        $nameMatches = Ingredient::withoutTenancy()
            ->excludingPackaging()
            ->where(function ($query) use ($normalised): void {
                $query->whereRaw('lower(name_en) = ?', [$normalised])
                    ->orWhereRaw('lower(name_ar) = ?', [$normalised]);
            })
            ->where(function ($query) use ($organisationId): void {
                $query->whereNull('organisation_id');

                if ($organisationId !== null) {
                    $query->orWhere('organisation_id', $organisationId);
                }
            })
            ->get();

        return array_values($nameMatches->all());
    }

    /**
     * A tenant may write only its own rows. Platform rows belong to the
     * platform operator, which may write them; a kitchen reads them, and the
     * fork endpoint (a later slice) is how it makes one its own.
     *
     * @throws PlatformRowImmutable
     */
    public function assertWritable(Ingredient|IngredientCategory $record): void
    {
        if (! $this->isWritable($record)) {
            throw new PlatformRowImmutable;
        }
    }

    /**
     * The same rule as a predicate, so a client can be told which rows it may
     * edit instead of discovering it from a 403 — the claim `is_platform` has
     * always made on the wire and could not keep, because whether a platform
     * row is editable depends on who is asking.
     */
    public function isWritable(Ingredient|IngredientCategory $record): bool
    {
        return $record->organisation_id !== null || $this->platform->mayWritePlatformRows();
    }

    /**
     * The conditional update that makes `If-Match` mean something.
     *
     * @param  array<string, mixed>  $changes
     *
     * @throws StaleLockVersion
     */
    private function compareAndSwap(Ingredient $ingredient, array $changes, int $expectedLockVersion): void
    {
        $affected = DB::transaction(function () use ($ingredient, $changes, $expectedLockVersion): int {
            return Ingredient::withoutTenancy()
                ->whereKey($ingredient->getKey())
                ->where('lock_version', $expectedLockVersion)
                ->update($changes + [
                    'lock_version' => $expectedLockVersion + 1,
                    'updated_at' => now(),
                ]);
        });

        if ($affected === 0) {
            $current = Ingredient::withoutTenancy()->whereKey($ingredient->getKey())->value('lock_version');

            throw new StaleLockVersion(is_numeric($current) ? (int) $current : $expectedLockVersion);
        }

        $ingredient->refresh();
    }

    /**
     * @param  array<int, Ingredient>  $candidates
     */
    private function preferTenantRow(array $candidates, ?string $organisationId): ?Ingredient
    {
        if ($candidates === []) {
            return null;
        }

        foreach ($candidates as $candidate) {
            if ($organisationId !== null && $candidate->organisation_id === $organisationId) {
                return $candidate;
            }
        }

        foreach ($candidates as $candidate) {
            if ($candidate->organisation_id === null) {
                return $candidate;
            }
        }

        return $candidates[0];
    }

    /**
     * The next number in one series, for this kitchen.
     *
     * The recipe library's `nextReferenceFor` in every respect — same scan, same reason it is a
     * scan rather than a counter column: an imported row that already carries `ING-306` is
     * respected, and the next one lands at 307 instead of at whatever a separate counter happened
     * to hold. Public because the create form asks for it before it saves, and the only way the
     * number it draws can be the real one is for the same scan to answer both questions.
     *
     * A preview, not a reservation. Two people starting an ingredient at the same moment both see
     * 307 and the second saves at 308 — which is the honest behaviour here, and better than a
     * counter that hands out reservations nobody may use and leaves permanent holes in a sequence
     * somebody reads down a column.
     *
     * Zero-padded to three, matching the `ING-001` the import wrote. A library past 999 simply gets
     * a four-digit reference; nothing breaks, the number just grows.
     */
    public function nextReferenceFor(string $organisationId, string $prefix): string
    {
        $highest = 0;

        $existing = Ingredient::withoutTenancy()
            ->where(function ($query) use ($organisationId): void {
                // Platform rows carry no organisation and are what `ING-001..306` are: the series a
                // kitchen's own first ingredient continues rather than restarts.
                $query->where('organisation_id', $organisationId)->orWhereNull('organisation_id');
            })
            ->whereNotNull('source_ref')
            ->pluck('source_ref');

        foreach ($existing as $reference) {
            if (preg_match('/^'.preg_quote($prefix, '/').'(\d+)$/', (string) $reference, $matches) !== 1) {
                continue;
            }

            $highest = max($highest, (int) $matches[1]);
        }

        return $prefix.str_pad((string) ($highest + 1), 3, '0', STR_PAD_LEFT);
    }

    /**
     * The series a new row joins: `PKG-` for one filed under the packaging branch, at its root or
     * a leaf, and `ING-` for everything else — food, and a row with no category at all.
     */
    private function referencePrefixFor(?string $categoryId): string
    {
        return $categoryId !== null && in_array($categoryId, $this->packaging->categoryIds(), true)
            ? self::PACKAGING_REFERENCE_PREFIX
            : self::REFERENCE_PREFIX;
    }

    /**
     * @throws ApiException
     */
    private function requireOrganisation(): string
    {
        $organisationId = $this->context->organisationId();

        if ($organisationId === null) {
            throw new ApiException(ErrorCode::ContextOrganisationRequired);
        }

        return $organisationId;
    }

    private function uniqueSlug(string $source, string $organisationId): string
    {
        $base = Str::limit(Str::slug($source), 110, '');

        if ($base === '') {
            $base = 'ingredient';
        }

        $slug = $base;
        $suffix = 2;

        while (Ingredient::withoutTenancy()->where('organisation_id', $organisationId)->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$suffix;
            $suffix++;
        }

        return $slug;
    }

    /**
     * A validated `numeric` field as the decimal string its column stores.
     *
     * The `(string)` cast alone is not enough for the decimal columns: they are
     * declared `numeric-string`, and validation — not this method — is what
     * guarantees the value is numeric. The check restates that guarantee where
     * the write happens, so a rule someone loosens later fails here rather than
     * reaching bcmath as a string it cannot divide.
     *
     * @return numeric-string|null
     */
    private function decimalOrNull(float|int|string|null $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $string = (string) $value;

        return is_numeric($string) ? $string : null;
    }

    private function trimmedOrNull(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }

    /**
     * A sub-category has to be a child *of the category it is filed under*.
     *
     * `ingredient_categories` is one self-referencing table, so both columns
     * point at the same place and `Rule::exists` on either of them proves only
     * that the row is *a* category. Nothing stopped a caller filing an
     * ingredient under `herb-spice` with a sub-category belonging to `dairy`,
     * or under a top-level category used as if it were a leaf — and the client
     * reads the pair back as one code, so the mismatch would surface much later
     * as a category that silently changed.
     *
     * It lives in the service rather than in the form requests because the
     * PATCH path needs the *persisted* parent to decide, and the route hands
     * the controller an id rather than a bound model — a form request would
     * have to repeat the locator lookup, and with it the tenancy rules.
     *
     * Raised as `validation.failed` with a field entry, matching how
     * {@see addAlias()} reports an empty alias: this is a bad request, not a
     * conflict.
     *
     * @throws ApiException
     */
    private function assertSubcategoryBelongsToCategory(?string $categoryId, ?string $subcategoryId): void
    {
        if ($subcategoryId === null) {
            return;
        }

        if ($categoryId === null) {
            throw new ApiException(ErrorCode::ValidationFailed, details: ['fields' => [
                'ingredient_subcategory_id' => ['A sub-category cannot be set without its category.'],
            ]]);
        }

        $belongs = IngredientCategory::query()
            ->whereKey($subcategoryId)
            ->where('parent_id', $categoryId)
            ->exists();

        if (! $belongs) {
            throw new ApiException(ErrorCode::ValidationFailed, details: ['fields' => [
                'ingredient_subcategory_id' => ['The selected sub-category does not belong to the selected category.'],
            ]]);
        }
    }
}
