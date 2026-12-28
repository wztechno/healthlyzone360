<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Services;

use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Catalogues\Contracts\PlanTvaListener;
use Healthy360\Catalogues\Enums\CatalogueItemStatus;
use Healthy360\Catalogues\Enums\CatalogueItemType;
use Healthy360\Catalogues\Enums\CatalogueStatus;
use Healthy360\Catalogues\Enums\ProductionMode;
use Healthy360\Catalogues\Http\Requests\StoreCatalogueItemRequest;
use Healthy360\Catalogues\Models\Catalogue;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Models\CatalogueItemDietClassification;
use Healthy360\Catalogues\Models\CatalogueItemIngredient;
use Healthy360\Catalogues\Models\ProductCategory;
use Healthy360\Ingredients\Enums\IngredientStatus;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientCategory;
use Healthy360\Ingredients\Services\IngredientCatalogueService;
use Healthy360\Inventory\Services\OrderConsumptionService;
use Healthy360\Inventory\Services\StockItemDerivationService;
use Healthy360\Recipes\Enums\RecipeVersionStatus;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Recipes\Models\RecipeVersionOutput;
use Healthy360\Recipes\Services\RecipeTwinOutputs;
use Healthy360\ReferenceData\Models\DietClassification;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Support\Api\Exceptions\StaleLockVersion;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Every write to a catalogue item — the identity a kitchen sells.
 *
 * Three rules run through it.
 *
 * 1. **The slug is immutable** (master plan v2 §4). It is derived once, from
 *    the English name or an explicit value, and after that a rename changes
 *    `name_en`/`name_ar` and nothing else. A slug is what a link, a
 *    marketplace listing and a partner's integration hold; a system that lets
 *    it move quietly breaks other people's bookmarks on a typo fix. A request
 *    that carries `slug` on update is refused rather than ignored, because a
 *    client that sent it believed it was writing something.
 * 2. **`name_ar` may be empty, and empty is a state.** Unlike a recipe — where
 *    the Arabic name falls back to the English one so drafting stays
 *    frictionless — a catalogue item is customer-facing, so an untranslated
 *    name has to be visible *as* untranslated rather than silently English.
 *    The empty string is the "not yet translated" state, and the publish gate
 *    refuses it. That is exactly what the admin contract means by "both
 *    languages required, because the readiness evaluator refuses to publish a
 *    row whose translations are incomplete".
 * 3. **Sellable items retire; they never archive.** There is no `archive()`
 *    here and no `deleted` state anywhere: an order or a price snapshot may
 *    point at an item forever. Withdrawal is `PublishCatalogueItem::retire()`,
 *    with its own route, its own permission and its own audit action.
 *
 * There is deliberately **no price, cost or margin anywhere in this class**.
 * Money is K1.5's `price_lists`; the admin contract's confidential
 * `marginPercent` is a presentation figure computed from a price and a cost,
 * and has no server-side home in this slice.
 */
final readonly class CatalogueItemService
{
    /**
     * The series each sellable kind is numbered in, and what the v6 sheets already wrote.
     *
     * These handles are the kitchen's own — `SAC-001`, `DRS-019` — and the import put the same one
     * on the item *and* on the ingredient twin it writes beside it, so a sauce is quotable whether
     * a cook is looking at what is sold or at what a recipe consumes. A row created here joins the
     * series rather than arriving without a handle.
     *
     * Products and meals are absent on purpose. The sheets number them `RSL-`/`PRD-`, but not all
     * of them — a fifth of the products carry a source path instead of a handle — so a generated
     * `RSL-056` would sit in a column where the existing values do not agree on what a reference
     * is. That is a decision about those two families, and it is not this change's to make.
     */
    private const array REFERENCE_SERIES = [
        'sauce' => 'SAC-',
        'dressing' => 'DRS-',
        'dessert' => 'DST-',
    ];

    /** The kinds that get an ingredient twin: the shelf a batch lands on and what other recipes name. */
    private const array TWINNED = [CatalogueItemType::Sauce, CatalogueItemType::Dressing, CatalogueItemType::Dessert];

    /**
     * The free-from tags and the allergen classes that contradict each one.
     *
     * Any containment contradicts: `may_contain` as much as `contains`, because a
     * customer filtering for "nut free" is avoiding the risk, not the recipe line.
     * The marketplace reads this map too (`MarketplaceMeals`), and the kitchen
     * editor's warning keeps a copy (`kitchen-admin/meal-listing.tsx`).
     *
     * @var array<string, list<string>>
     */
    public const array FREE_FROM = [
        'gluten_free' => ['gluten'],
        'dairy_free' => ['milk'],
        'nut_free' => ['tree_nut', 'peanut'],
    ];

    public function __construct(
        private TenantContext $context,
        private AuditRecorder $audit,
        private IngredientCatalogueService $ingredients,
        private DerivedAllergenService $allergens,
        private DishOptions $options,
        private PlanTvaListener $planTva,
    ) {}

    /**
     * Each free-from tag among `$tagCodes` that the label's `$allergenCodes` contradict,
     * with the classes that do.
     *
     * @param  list<string>  $tagCodes
     * @param  list<string>  $allergenCodes
     * @return list<array{tag: string, allergen_codes: list<string>}>
     */
    public static function freeFromClashes(array $tagCodes, array $allergenCodes): array
    {
        $clashes = [];

        foreach ($tagCodes as $tag) {
            $codes = array_values(array_intersect(self::FREE_FROM[$tag] ?? [], $allergenCodes));

            if ($codes !== []) {
                $clashes[] = ['tag' => $tag, 'allergen_codes' => $codes];
            }
        }

        return $clashes;
    }

    /**
     * The allergen classes a free-from tag must not contradict: the item's current
     * label — the same derivation the marketplace shows
     * (`MarketplaceMeals::allergenCodesOf()`), both containments — and the published
     * label of every choice it offers, as the marketplace's free-from filter reads them.
     *
     * @return list<string>
     */
    public function labelAllergenCodes(CatalogueItem $item): array
    {
        $choices = array_map(static fn (array $option): array => $option['allergens'] ?? [], $this->options->forItem((string) $item->getKey()));

        return array_values(array_unique(array_map(
            static fn (array $row): string => $row['allergen_code'],
            [...$this->allergens->forItem($item)['allergens'], ...array_merge([], ...$choices)],
        )));
    }

    /**
     * @param  array{
     *     item_type: string,
     *     name_en: string,
     *     name_ar?: string|null,
     *     slug?: string|null,
     *     catalogue_id?: string|null,
     *     description_en?: string|null,
     *     description_ar?: string|null,
     *     composition?: string|null,
     *     kitchen_category?: string|null,
     *     kitchen_subcategory?: string|null,
     *     product_category_id?: string|null,
     *     production_mode?: string|null,
     *     recipe_id?: string|null,
     *     portion_factor?: float|string|null,
     *     ingredient_id?: string|null,
     *     purchasing_unit_id?: string|null,
     *     usage_unit_id?: string|null,
     *     is_market_priced?: bool|null,
     *     is_assorted?: bool|null,
     *     meal_types?: list<string>,
     *     image_placeholder_id?: string|null
     * }  $attributes
     *
     * @throws ApiException
     */
    public function create(array $attributes): CatalogueItem
    {
        $organisationId = $this->requireOrganisation();
        $nameEn = trim($attributes['name_en']);

        $type = CatalogueItemType::tryFrom($attributes['item_type']);

        if ($type === null) {
            throw $this->invalid('item_type', 'An item is a product, a meal or a subscription plan.');
        }

        $catalogue = $this->resolveCatalogue($attributes['catalogue_id'] ?? null, $organisationId);
        $links = $this->validatedLinks($attributes, $organisationId);

        return DB::transaction(function () use ($attributes, $organisationId, $nameEn, $type, $catalogue, $links): CatalogueItem {
            $item = new CatalogueItem;
            $item->organisation_id = $organisationId;
            $item->catalogue_id = (string) $catalogue->getKey();
            $item->item_type = $type;
            $item->slug = $this->uniqueSlug($attributes['slug'] ?? $nameEn, $organisationId);
            $item->name_en = $nameEn;

            // Empty, not the English name: an untranslated customer-facing
            // name must be visible as untranslated, and the publish gate is
            // what makes that consequential.
            $item->name_ar = $this->trimmedOrNull($attributes['name_ar'] ?? null) ?? '';
            $item->description_en = $this->trimmedOrNull($attributes['description_en'] ?? null);
            $item->composition = $this->trimmedOrNull($attributes['composition'] ?? null);
            $item->kitchen_category = $this->trimmedOrNull($attributes['kitchen_category'] ?? null);
            $item->kitchen_subcategory = $this->trimmedOrNull($attributes['kitchen_subcategory'] ?? null);
            $item->description_ar = $this->trimmedOrNull($attributes['description_ar'] ?? null);
            $item->product_category_id = $links['product_category_id'];
            $item->production_mode = $links['production_mode'];
            $item->recipe_id = $links['recipe_id'];
            $item->ingredient_id = $links['ingredient_id'];
            $item->purchasing_unit_id = $links['purchasing_unit_id'];
            $item->usage_unit_id = $links['usage_unit_id'];
            $item->is_market_priced = (bool) ($attributes['is_market_priced'] ?? false);
            $item->is_assorted = (bool) ($attributes['is_assorted'] ?? false);
            $item->tva_applies = (bool) ($attributes['tva_applies'] ?? false);
            $item->meal_types = $this->mealTypes($attributes['meal_types'] ?? []);
            // One sold unit is one yield piece unless the kitchen says
            // otherwise.
            $item->portion_factor = $this->portionFactor($attributes['portion_factor'] ?? '1');

            $finished = $this->finishedStockDeclaration($type, $links, $attributes, $organisationId);
            $item->sells_from_finished_stock = $finished['sells_from_finished_stock'];
            $item->net_content_quantity = $finished['net_content_quantity'];
            $item->net_content_unit_id = $finished['net_content_unit_id'];
            $item->status = CatalogueItemStatus::Draft;
            $item->image_placeholder_id = $this->trimmedOrNull($attributes['image_placeholder_id'] ?? null);
            $item->lock_version = 0;
            // The kitchen's own handle, where its kind has a series. `source_system` stays null, so
            // nothing here is mistaken for an imported row: the import matches on the pair.
            $prefix = self::REFERENCE_SERIES[$type->value] ?? null;
            if ($prefix !== null) {
                $item->source_ref = $this->nextReferenceFor($organisationId, $prefix);
            }
            if ($item->ingredient_id === null && in_array($type, self::TWINNED, true)) {
                // A recipe used inside others before it was sold already has a twin, and other
                // recipes' lines name it: the item takes that one rather than making a second.
                $item->ingredient_id = $this->ownTwinOf($item->recipe_id) ?? (string) $this->twinOf($item)->getKey();
            }
            $item->created_by = $this->context->userId();
            $item->updated_by = $this->context->userId();
            $item->save();

            $this->followRecipeYield($item);

            $this->audit->record(
                'catalogue.item_created',
                actorUserId: $this->context->userId(),
                subjectType: 'catalogue_item',
                subjectId: (string) $item->getKey(),
                metadata: [
                    'slug' => $item->slug,
                    'item_type' => $type->value,
                    'status' => $item->status->value,
                ],
            );

            return $item;
        });
    }

    private function ownTwinOf(?string $recipeId): ?string
    {
        $twinId = $recipeId === null ? null : Recipe::withoutTenancy()->whereKey($recipeId)->value('twin_ingredient_id');

        return is_string($twinId) ? $twinId : null;
    }

    /**
     * The ingredient a cooked item is used as inside other recipes — its twin.
     *
     * A sauce is sold *and* spooned into meals, and a meal's lines name ingredients, not catalogue
     * items. Every sauce and dressing the v6 import wrote has one, carrying the item's own handle so
     * a cook can quote it from either side. One created here gets the same, or it could be sold but
     * never cooked with, and a batch of it would have no shelf to land on — derivation gives the
     * twin its shelf the moment it exists.
     *
     * Created once, with the item. Renaming or retiring the item does not reach it: from then on it
     * is the kitchen's ingredient, used by recipes the item knows nothing about.
     *
     * No allergen mapping is copied onto it. Unassessed is the honest state of a row nobody has
     * looked at, and the publish gate refuses any recipe built on it until someone does; a copy of the
     * sauce's allergens taken today would go stale with the next edit to its recipe, silently.
     *
     * @throws ApiException
     */
    private function twinOf(CatalogueItem $item): Ingredient
    {
        $category = IngredientCategory::withoutTenancy()
            ->whereNull('organisation_id')
            ->where('code', match ($item->item_type) {
                CatalogueItemType::Sauce => 'sauce',
                CatalogueItemType::Dessert => RecipeTwinOutputs::PREPARATION_CATEGORY,
                default => 'dressings',
            })
            ->value('id');

        // Kilograms whatever the item is sold in: every sauce and dressing is weighed, and a twin
        // that followed the item's usage unit would hand a meal's line a bottle to convert.
        $unitId = MeasurementUnit::query()->where('code', 'kg')->value('id');

        if (! is_string($unitId)) {
            throw new RuntimeException('The kilogram measurement unit is not seeded; seed reference data first.');
        }

        return $this->ingredients->create([
            'name_en' => $item->name_en,
            'name_ar' => $item->name_ar,
            'slug' => $item->slug,
            'ingredient_category_id' => is_string($category) ? $category : null,
            'default_unit_id' => $unitId,
            'composition' => $item->composition,
            'source_ref' => $item->source_ref,
        ]);
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ApiException
     */
    public function update(CatalogueItem $item, array $attributes, int $expectedLockVersion): CatalogueItem
    {
        $this->assertEditable($item);

        if (array_key_exists('slug', $attributes)) {
            throw $this->invalid('slug', 'A slug is fixed when the item is created. Rename the item instead.');
        }

        if (array_key_exists('item_type', $attributes)) {
            throw $this->invalid('item_type', 'An item cannot change what kind of thing it is. Create the new one and retire this.');
        }

        $organisationId = $this->requireOrganisation();
        $links = $this->validatedLinks($attributes, $organisationId);

        $changes = [];

        foreach (['name_en', 'name_ar', 'description_en', 'description_ar', 'composition', 'kitchen_category', 'kitchen_subcategory', 'image_placeholder_id'] as $field) {
            if (! array_key_exists($field, $attributes)) {
                continue;
            }

            $value = $attributes[$field];

            if (is_string($value)) {
                $value = trim($value);
            }

            // `name_ar` keeps the empty string it was given: unlike a
            // description, "" is the meaningful "not yet translated" state
            // that the publish gate reads. A null is the same state — the
            // framework turns a blank field into one before it arrives — and
            // the column is NOT NULL, so it becomes "" here as it does on
            // create rather than a 500 from the constraint. `name_en` keeps
            // its "" too, for the refusal below to see.
            if ($field === 'name_ar') {
                $value ??= '';
            } elseif ($value === '' && $field !== 'name_en') {
                $value = null;
            }

            $changes[$field] = $value;
        }

        foreach (['is_market_priced', 'is_assorted', 'tva_applies'] as $field) {
            if (array_key_exists($field, $attributes)) {
                $changes[$field] = (bool) $attributes[$field];
            }
        }

        // Encoded here: the compare-and-swap is a query-builder update, which
        // does not apply the model's array cast.
        if (array_key_exists('meal_types', $attributes)) {
            $changes['meal_types'] = json_encode($this->mealTypes($attributes['meal_types']), JSON_THROW_ON_ERROR);
        }

        // `array_key_exists` rather than `??`, and no null coalesce: the column
        // is NOT NULL, an explicit null is refused by the request rules, and
        // "absent" has to keep the stored factor rather than reset it to one.
        if (array_key_exists('portion_factor', $attributes)) {
            $changes['portion_factor'] = $this->portionFactor($attributes['portion_factor']);
        }

        foreach (['product_category_id', 'production_mode', 'recipe_id', 'ingredient_id', 'purchasing_unit_id', 'usage_unit_id'] as $field) {
            if (array_key_exists($field, $attributes)) {
                $changes[$field] = $field === 'production_mode' ? $links[$field]?->value : $links[$field];
            }
        }

        // Re-checked on every edit rather than only on create: the flag can be set
        // on an item that qualified and then have the production mode or the
        // ingredient link changed underneath it. Validating the *resulting* state
        // keeps the rule true rather than merely once-true.
        if (array_intersect_key($attributes, array_flip(['sells_from_finished_stock', 'net_content_quantity', 'net_content_unit_id', 'production_mode', 'ingredient_id'])) !== []) {
            $finished = $this->finishedStockDeclaration($item->item_type, $links, $attributes, (string) $item->organisation_id, $item);

            $changes['sells_from_finished_stock'] = $finished['sells_from_finished_stock'];
            $changes['net_content_quantity'] = $finished['net_content_quantity'];
            $changes['net_content_unit_id'] = $finished['net_content_unit_id'];
        }

        if ($changes === []) {
            return $item;
        }

        if (($changes['name_en'] ?? null) === '') {
            throw $this->invalid('name_en', 'An item must have a name.');
        }

        $changes['updated_by'] = $this->context->userId();
        $tvaWas = (bool) $item->tva_applies;

        $this->compareAndSwap($item, $changes, $expectedLockVersion);

        // A plan's running subscriptions follow its switch, and each subscriber is told.
        if ($item->item_type === CatalogueItemType::SubscriptionPlan && (bool) $item->tva_applies !== $tvaWas) {
            $this->planTva->planTvaChanged($item);
        }

        $this->audit->record(
            'catalogue.item_updated',
            actorUserId: $this->context->userId(),
            subjectType: 'catalogue_item',
            subjectId: (string) $item->getKey(),
            metadata: [
                'changed_fields' => array_values(array_diff(array_keys($changes), ['updated_by'])),
                'lock_version' => $item->lock_version,
            ],
        );

        if (array_key_exists('recipe_id', $changes) || array_key_exists('ingredient_id', $changes)) {
            $this->followRecipeYield($item);
        }

        return $item;
    }

    /**
     * A sauce or dressing linked to a recipe is what that recipe makes: each draft of it states its
     * yield as an output of the item's twin, so a yield saved before the item existed — the
     * new-sauce flow creates the recipe first — is stated now (plan slice F).
     *
     * `RecipeTwinOutputs` is resolved here rather than injected: it asks `RecipeUsageRegistry`,
     * whose catalogue answer reaches pricing's `ItemPacksService` through `SellingReadiness`, and
     * `ItemPacksService` holds this class. A constructor edge would close that loop.
     */
    private function followRecipeYield(CatalogueItem $item): void
    {
        if ($item->recipe_id === null || $item->ingredient_id === null
            || ! in_array($item->item_type, self::TWINNED, true)) {
            return;
        }

        $recipe = Recipe::withoutTenancy()->whereKey($item->recipe_id)->first();

        if ($recipe instanceof Recipe) {
            app(RecipeTwinOutputs::class)->followYieldOf($recipe);
        }
    }

    /**
     * Replace the public ingredient list.
     *
     * A PUT because the body is the complete list, for the reason the recipe
     * line editor gives: a PATCH surface makes "I removed the sesame" and "I
     * forgot to send the sesame" the same request, and on something a diner
     * reads to decide whether they can eat it, that difference is the whole
     * point.
     *
     * The array order **is** `display_order`: the sequence ingredients are
     * named in is a labelling convention (descending by weight, in most
     * regimes), not a detail to re-sort alphabetically on the way in.
     *
     * @param  list<array{ingredient_id: string, is_representative?: bool}>  $ingredients
     *
     * @throws ApiException
     */
    public function setIngredients(CatalogueItem $item, array $ingredients, int $expectedLockVersion): CatalogueItem
    {
        $this->assertEditable($item);

        $prepared = [];
        $seen = [];

        foreach ($ingredients as $index => $row) {
            $ingredient = $this->usableIngredient((string) $row['ingredient_id'], "ingredients.{$index}.ingredient_id");
            $ingredientId = (string) $ingredient->getKey();

            if (in_array($ingredientId, $seen, true)) {
                throw $this->invalid("ingredients.{$index}.ingredient_id", 'An ingredient may be listed once per item.');
            }

            $seen[] = $ingredientId;

            $prepared[] = [
                'ingredient_id' => $ingredientId,
                'is_representative' => (bool) ($row['is_representative'] ?? false),
                'display_order' => $index + 1,
            ];
        }

        DB::transaction(function () use ($item, $prepared, $expectedLockVersion): void {
            $this->compareAndSwap($item, ['updated_by' => $this->context->userId()], $expectedLockVersion);

            CatalogueItemIngredient::withoutTenancy()->where('catalogue_item_id', $item->getKey())->delete();

            foreach ($prepared as $attributes) {
                $row = new CatalogueItemIngredient;
                $row->organisation_id = $item->organisation_id;
                $row->catalogue_item_id = (string) $item->getKey();
                $row->ingredient_id = $attributes['ingredient_id'];
                $row->is_representative = $attributes['is_representative'];
                $row->display_order = $attributes['display_order'];
                $row->created_by = $this->context->userId();
                $row->save();
            }
        });

        $this->audit->record(
            'catalogue.item_updated',
            actorUserId: $this->context->userId(),
            subjectType: 'catalogue_item',
            subjectId: (string) $item->getKey(),
            metadata: [
                'changed_fields' => ['ingredients'],
                'ingredient_count' => count($prepared),
                'lock_version' => $item->lock_version,
            ],
        );

        return $item;
    }

    /**
     * Replace the diet tags, addressed by their platform codes.
     *
     * Codes rather than identifiers because that is what the admin contract
     * carries (`dietClassifications: DietClassification[]`, a closed union of
     * codes) and what a human reads. The vocabulary is platform reference
     * data, so a code that does not resolve is a validation failure and never
     * an invitation to create one.
     *
     * @param  list<string>  $codes
     *
     * @throws ApiException
     */
    public function setDietClassifications(CatalogueItem $item, array $codes, int $expectedLockVersion): CatalogueItem
    {
        $this->assertEditable($item);

        /** @var list<string> $wanted */
        $wanted = array_values(array_unique(array_map(static fn (string $value): string => trim($value), $codes)));

        $resolved = DietClassification::query()
            ->whereIn('code', $wanted)
            ->where('is_active', true)
            ->pluck('id', 'code');

        $unknown = array_values(array_diff($wanted, $resolved->keys()->all()));

        if ($unknown !== []) {
            throw new ApiException(
                ErrorCode::ValidationFailed,
                'These are not active diet classifications the platform recognises.',
                ['fields' => ['diet_classifications' => ['These are not active diet classifications the platform recognises.']], 'unknown' => $unknown],
            );
        }

        // A free-from tag the label contradicts is refused, not stored: the
        // marketplace would hide it anyway, and a kitchen should learn why now.
        $clashes = self::freeFromClashes($wanted, $this->labelAllergenCodes($item));

        if ($clashes !== []) {
            $message = 'A free-from tag cannot contradict the allergen label.';

            throw new ApiException(
                ErrorCode::ValidationFailed,
                $message,
                ['fields' => ['diet_classifications' => [$message]], 'reason' => 'diet_tag_contradicts_allergens', 'clashes' => $clashes],
            );
        }

        DB::transaction(function () use ($item, $wanted, $resolved, $expectedLockVersion): void {
            $this->compareAndSwap($item, ['updated_by' => $this->context->userId()], $expectedLockVersion);

            CatalogueItemDietClassification::withoutTenancy()->where('catalogue_item_id', $item->getKey())->delete();

            foreach ($wanted as $code) {
                $row = new CatalogueItemDietClassification;
                $row->organisation_id = $item->organisation_id;
                $row->catalogue_item_id = (string) $item->getKey();
                $row->diet_classification_id = (string) $resolved[$code];
                $row->save();
            }
        });

        $this->audit->record(
            'catalogue.item_updated',
            actorUserId: $this->context->userId(),
            subjectType: 'catalogue_item',
            subjectId: (string) $item->getKey(),
            metadata: [
                'changed_fields' => ['diet_classifications'],
                'diet_classifications' => $wanted,
                'lock_version' => $item->lock_version,
            ],
        );

        return $item;
    }

    /**
     * A retired item is frozen. Everything else — including a published one —
     * stays editable, which is the deliberate difference from a recipe
     * version: a version is a frozen formulation whose label a customer has
     * already been shown, so a change is a new version; an item is a listing,
     * and fixing a typo in a live description must not require withdrawing it
     * from sale.
     *
     * @throws ApiException
     */
    public function assertEditable(CatalogueItem $item): void
    {
        if (! $item->isEditable()) {
            throw new ApiException(
                ErrorCode::ResourceConflict,
                'A retired catalogue item cannot be changed. Create a replacement instead.',
                ['status' => $item->status->value, 'current_lock_version' => $item->lock_version],
            );
        }
    }

    /**
     * The validated meal-type codes in the platform's own order, each once.
     *
     * @return list<string>
     */
    private function mealTypes(mixed $codes): array
    {
        $given = is_array($codes) ? array_map(strval(...), $codes) : [];

        return array_values(array_intersect(StoreCatalogueItemRequest::MEAL_TYPES, $given));
    }

    /**
     * The conditional update that makes `If-Match` mean something: a single
     * `UPDATE … WHERE lock_version = ?`, never a read followed by a write.
     *
     * @param  array<string, mixed>  $changes
     *
     * @throws StaleLockVersion
     */
    public function compareAndSwap(CatalogueItem $item, array $changes, int $expectedLockVersion): void
    {
        $affected = CatalogueItem::withoutTenancy()
            ->whereKey($item->getKey())
            ->where('lock_version', $expectedLockVersion)
            ->update($changes + [
                'lock_version' => $expectedLockVersion + 1,
                'updated_at' => now(),
            ]);

        if ($affected === 0) {
            $current = CatalogueItem::withoutTenancy()->whereKey($item->getKey())->value('lock_version');

            throw new StaleLockVersion(is_numeric($current) ? (int) $current : $expectedLockVersion);
        }

        $item->refresh();
    }

    /**
     * The catalogue an item belongs to.
     *
     * A caller may name one; most will not, because a kitchen with a single
     * range should not have to know the concept exists to add a product to it.
     * The organisation's `default` catalogue is created on demand — active,
     * organisation-wide, no branch — so "add an item" is one call rather than
     * two and the container is still a real row that a second range can sit
     * beside later.
     *
     * @throws ApiException
     */
    private function resolveCatalogue(?string $catalogueId, string $organisationId): Catalogue
    {
        if ($catalogueId !== null && trim($catalogueId) !== '') {
            $catalogue = Catalogue::query()->whereKey(trim($catalogueId))->first();

            if (! $catalogue instanceof Catalogue) {
                throw $this->invalid('catalogue_id', 'This catalogue does not exist, or is not one you can use.');
            }

            if ($catalogue->status === CatalogueStatus::Archived) {
                throw $this->invalid('catalogue_id', 'This catalogue is archived and cannot take new items.');
            }

            return $catalogue;
        }

        $existing = Catalogue::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->where('code', 'default')
            ->first();

        if ($existing instanceof Catalogue) {
            return $existing;
        }

        $catalogue = new Catalogue;
        $catalogue->organisation_id = $organisationId;
        $catalogue->code = 'default';
        $catalogue->name_en = 'Default catalogue';
        $catalogue->name_ar = 'الكتالوج الافتراضي';
        $catalogue->status = CatalogueStatus::Active;
        $catalogue->lock_version = 0;
        $catalogue->created_by = $this->context->userId();
        $catalogue->updated_by = $this->context->userId();
        $catalogue->save();

        return $catalogue;
    }

    /**
     * Resolve and validate every foreign key a submission may carry.
     *
     * Collected in one place so the create and update paths cannot disagree
     * about what a valid link is — the failure mode where an item can be
     * *edited* into a state it could never have been *created* in. Every
     * value is validated whether or not the caller sent it; which of them are
     * then *applied* is the caller's business, and the update path applies
     * only the keys the request actually carried.
     *
     * @param  array<string, mixed>  $attributes
     * @return array{product_category_id: string|null, production_mode: ProductionMode|null, recipe_id: string|null, ingredient_id: string|null, purchasing_unit_id: string|null, usage_unit_id: string|null}
     *
     * @throws ApiException
     */
    private function validatedLinks(array $attributes, string $organisationId): array
    {
        $categoryId = $this->trimmedOrNull($this->asString($attributes['product_category_id'] ?? null));

        if ($categoryId !== null && ! ProductCategory::query()->whereKey($categoryId)->where('is_active', true)->exists()) {
            throw $this->invalid('product_category_id', 'This product category does not exist, or is not one you can use.');
        }

        $mode = null;

        if (($raw = $this->trimmedOrNull($this->asString($attributes['production_mode'] ?? null))) !== null) {
            $mode = ProductionMode::tryFrom($raw);

            if ($mode === null) {
                throw $this->invalid('production_mode', 'An item is produced, supplied, or both.');
            }
        }

        $recipeId = $this->trimmedOrNull($this->asString($attributes['recipe_id'] ?? null));

        if ($recipeId !== null && ! Recipe::query()->whereKey($recipeId)->where('organisation_id', $organisationId)->exists()) {
            throw $this->invalid('recipe_id', 'This recipe does not exist, or is not one you can use.');
        }

        $ingredientId = $this->trimmedOrNull($this->asString($attributes['ingredient_id'] ?? null));

        if ($ingredientId !== null) {
            $this->usableIngredient($ingredientId, 'ingredient_id');
        }

        $units = [];

        foreach (['purchasing_unit_id', 'usage_unit_id'] as $field) {
            $unitId = $this->trimmedOrNull($this->asString($attributes[$field] ?? null));

            if ($unitId !== null && ! MeasurementUnit::query()->whereKey($unitId)->exists()) {
                throw $this->invalid($field, 'This measurement unit does not exist.');
            }

            $units[$field] = $unitId;
        }

        return [
            'product_category_id' => $categoryId,
            'production_mode' => $mode,
            'recipe_id' => $recipeId,
            'ingredient_id' => $ingredientId,
            'purchasing_unit_id' => $units['purchasing_unit_id'],
            'usage_unit_id' => $units['usage_unit_id'],
        ];
    }

    /**
     * @throws ApiException
     */
    private function usableIngredient(string $id, string $field): Ingredient
    {
        /*
         * Food only.
         *
         * Packaging shares this table — a recipe has to be able to cost the box its meal
         * ships in — but a catalogue item's ingredient list names a raw material. Without the scope a
         * bin liner is a legal answer here, and the roll-up would then be asked to derive
         * nutrition and allergens from it.
         */
        $ingredient = Ingredient::query()->excludingPackaging()->whereKey($id)->first();

        if (! $ingredient instanceof Ingredient) {
            throw $this->invalid($field, 'This ingredient does not exist, or is not one you can use.');
        }

        if ($ingredient->status === IngredientStatus::Archived) {
            throw $this->invalid($field, 'This ingredient is archived and cannot be added to a catalogue item.');
        }

        // Inactive is the operator's "do not use this" switch: the row stays
        // visible (greyed) in the kitchen tables, but nothing new may be
        // built on it until somebody flips it back.
        if ($ingredient->status === IngredientStatus::Inactive) {
            throw $this->invalid($field, 'This ingredient is inactive and cannot be added to a catalogue item until it is reactivated.');
        }

        return $ingredient;
    }

    /**
     * @throws ApiException
     */
    /**
     * The next number in one series, for this kitchen.
     *
     * Scanned over the items rather than over a counter column, and over *this* table rather than
     * the recipes': `SAC-043` and `DRS-019` are here, written by the import, and a series that
     * counted somewhere else would hand out `SAC-001` again to a kitchen that already has one.
     *
     * Public because a create form draws the handle before it saves, and the only way the number it
     * shows can be the one the record takes is for the same scan to answer both. A preview, not a
     * reservation — two forms open at once are both told 044, and the second save lands at 045.
     */
    public function nextReferenceFor(string $organisationId, string $prefix): string
    {
        $highest = 0;

        $existing = CatalogueItem::withoutTenancy()
            ->where('organisation_id', $organisationId)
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
        $base = Str::limit(Str::slug($source), 130, '');

        if ($base === '') {
            $base = 'item';
        }

        $slug = $base;
        $suffix = 2;

        while (CatalogueItem::withoutTenancy()->where('organisation_id', $organisationId)->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$suffix;
            $suffix++;
        }

        return $slug;
    }

    private function asString(mixed $value): ?string
    {
        return is_string($value) ? $value : null;
    }

    /**
     * The sold portion, narrowed to a decimal string the stock arithmetic can
     * multiply by.
     *
     * A string rather than the float that arrived: the column stores three
     * places and a float would reach the database having already lost some of
     * them. Refused rather than defaulted to `1` when it is not a number at
     * all — the request rules already return a named 422 for that, so anything
     * reaching here is a caller inside the server, and a portion factor that
     * quietly became "one whole piece" would over-deduct stock and over-state
     * a label on every sale. Zero and negatives are left to the column's own
     * CHECK; the request rules stop them a layer earlier, at the column's
     * precision.
     *
     * @return numeric-string
     *
     * @throws ApiException
     */
    private function portionFactor(mixed $value): string
    {
        $string = is_scalar($value) ? (string) $value : '';

        if (! is_numeric($string)) {
            throw $this->invalid('portion_factor', 'A portion factor is a number of recipe yield pieces.');
        }

        return $string;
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
     * @param  array<string, mixed>  $extra
     */
    private function invalid(string $field, string $message, array $extra = []): ApiException
    {
        return new ApiException(
            ErrorCode::ValidationFailed,
            $message,
            ['fields' => [$field => [$message]]] + $extra,
        );
    }

    /**
     * The finished-stock declaration on an item, validated (PROD1).
     *
     * Two fields and one rule between them.
     *
     * **The flag is refused unless the item is one the kitchen makes.** A meal
     * flagged as selling from finished stock but produced by nobody would deduct
     * from a shelf that does not exist, and the sale would fail at the counter
     * rather than in the editor. So it requires a `production` or `both` mode and
     * an `ingredient_id` that some published recipe version actually outputs.
     *
     * The types that always sell from finished stock — a product, a sauce, a
     * dressing, a frozen meal — are not asked to set it. Their behaviour predates
     * this column and is a property of what they are.
     *
     * **Net content is all-or-nothing, and required where the shelf is weighed.**
     * A quantity with no unit is not a quantity; the database CHECK says the same
     * thing from its side. And an item that sells from finished stock off a shelf
     * counted in kilograms or litres *must* say what one sold unit is, because
     * {@see OrderConsumptionService} refuses such
     * a sale with `no_net_content` rather than guessing — so the write refuses
     * exactly what the sale would, days earlier and in front of the person who
     * can fix it. A shelf counted in pieces needs none: `portion_factor` already
     * means something there.
     *
     * @param  array<string, mixed>  $links
     * @param  array<string, mixed>  $attributes
     * @return array{sells_from_finished_stock: bool, net_content_quantity: numeric-string|null, net_content_unit_id: string|null}
     *
     * @throws ApiException
     */
    private function finishedStockDeclaration(
        CatalogueItemType $type,
        array $links,
        array $attributes,
        string $organisationId,
        ?CatalogueItem $existing = null,
    ): array {
        $flag = array_key_exists('sells_from_finished_stock', $attributes)
            ? (bool) $attributes['sells_from_finished_stock']
            : ($existing->sells_from_finished_stock ?? false);

        $ingredientId = array_key_exists('ingredient_id', $links)
            ? $links['ingredient_id']
            : $existing?->ingredient_id;

        $mode = array_key_exists('production_mode', $links)
            ? $links['production_mode']
            : $existing?->production_mode;

        if ($flag && $type === CatalogueItemType::Meal) {
            if (! in_array($mode, [ProductionMode::Production, ProductionMode::Both], true)) {
                throw $this->invalid(
                    'sells_from_finished_stock',
                    'Only a meal this kitchen produces can sell from finished stock. Set its production mode first.',
                );
            }

            if (! is_string($ingredientId) || ! $this->isProducedIngredient($organisationId, $ingredientId)) {
                throw $this->invalid(
                    'sells_from_finished_stock',
                    'A meal that sells from finished stock must name an ingredient a published recipe produces, so there is a shelf to deduct from.',
                );
            }
        }

        $quantity = array_key_exists('net_content_quantity', $attributes)
            ? $attributes['net_content_quantity']
            : $existing?->net_content_quantity;

        $unitId = array_key_exists('net_content_unit_id', $attributes)
            ? $attributes['net_content_unit_id']
            : $existing?->net_content_unit_id;

        if ($quantity === null || $quantity === '' || $unitId === null || $unitId === '') {
            $this->requireNetContentOnAWeighedShelf($type, $flag, $ingredientId);

            return [
                'sells_from_finished_stock' => $flag,
                'net_content_quantity' => null,
                'net_content_unit_id' => null,
            ];
        }

        if (! is_numeric($quantity) || bccomp((string) $quantity, '0', 4) !== 1) {
            throw $this->invalid('net_content_quantity', 'The net content of one sold unit must be a positive quantity.');
        }

        // Checked here rather than with an `exists` rule, for the reason stated on
        // every other identifier in this service: a bare rule would happily accept
        // an identifier this organisation cannot use. Units are reference data and
        // therefore shared, so the check is plain existence — but it belongs in the
        // same layer as its siblings, and without it a mistyped uuid is a 500 off
        // the foreign key rather than a 422 naming the field.
        if (! MeasurementUnit::query()->whereKey($unitId)->exists()) {
            throw $this->invalid('net_content_unit_id', 'This measurement unit does not exist.');
        }

        return [
            'sells_from_finished_stock' => $flag,
            'net_content_quantity' => (string) $quantity,
            'net_content_unit_id' => (string) $unitId,
        ];
    }

    /**
     * Refuse a finished-stock item that says nothing about how much one sold unit
     * is, when its shelf is counted by weight or volume (PROD1).
     *
     * The shelf's unit is read off the ingredient's `default_unit_id`, which is
     * what {@see StockItemDerivationService}
     * gives the derived stock item. Reading the stock item itself would be the
     * literal answer and would make Catalogues depend on Inventory for a guard;
     * the ingredient is the same fact one step earlier, and the sale remains the
     * authority if the two are ever moved apart by hand.
     *
     * Silent where the dimension is unknown — no ingredient, no default unit, a
     * unit that has since gone. A write is not the place to refuse on a fact
     * nobody can state, and the sale still records `no_net_content` if it comes
     * to that.
     *
     * @throws ApiException
     */
    private function requireNetContentOnAWeighedShelf(
        CatalogueItemType $type,
        bool $flag,
        mixed $ingredientId,
    ): void {
        if (! $type->sellsFromFinishedStock($flag) || ! is_string($ingredientId)) {
            return;
        }

        $unit = MeasurementUnit::query()
            ->whereKey(
                Ingredient::withoutTenancy()->whereKey($ingredientId)->value('default_unit_id')
            )
            ->first(['code', 'dimension']);

        // The sale's own test, from the other side: `count`, `package` and
        // `serving` fall back to `portion_factor`; everything else refuses.
        if ($unit === null || $unit->dimension === 'count' || $unit->dimension === 'package' || $unit->dimension === 'serving') {
            return;
        }

        throw $this->invalid(
            'net_content_quantity',
            "This item sells from finished stock off a shelf counted in {$unit->code}, so it must say how much one sold unit is. Without it every sale is refused rather than guessed at.",
        );
    }

    /**
     * Whether some published recipe version of this organisation outputs the
     * named ingredient.
     *
     * Read through the outputs table rather than through
     * `ingredients.nutrition_derived_from_version_id`: that column records which
     * version *claimed the facts*, and a version can legitimately produce
     * something whose nutrition was entered by hand. Production is the question
     * here, so the outputs are what answers it.
     */
    private function isProducedIngredient(string $organisationId, string $ingredientId): bool
    {
        return RecipeVersionOutput::withoutTenancy()
            ->join('recipe_versions', 'recipe_versions.id', '=', 'recipe_version_outputs.recipe_version_id')
            ->where('recipe_version_outputs.organisation_id', $organisationId)
            ->where('recipe_version_outputs.ingredient_id', $ingredientId)
            ->where('recipe_versions.status', RecipeVersionStatus::Published->value)
            ->exists();
    }
}
