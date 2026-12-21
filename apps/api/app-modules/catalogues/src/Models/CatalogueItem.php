<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Models;

use App\Models\User;
use Carbon\CarbonImmutable;
use Healthy360\Catalogues\Database\Factories\CatalogueItemFactory;
use Healthy360\Catalogues\Enums\CatalogueItemStatus;
use Healthy360\Catalogues\Enums\CatalogueItemType;
use Healthy360\Catalogues\Enums\ProductionMode;
use Healthy360\Catalogues\Services\DishOptions;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\Support\Attributes\Classified;
use Healthy360\Support\Enums\DataClassification;
use Healthy360\Support\Models\BaseModel;
use Healthy360\Tenancy\Concerns\BelongsToOrganisation;
use Healthy360\Tenancy\Contracts\OrganisationScoped;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * A sellable thing: a retail product, a meal, or a subscription plan.
 *
 * Classified `Public`, which is the point of the whole table. A catalogue
 * item's name, description, ingredient list and allergen set are *meant* to
 * reach a diner — that is what publishing one does. What is confidential
 * about a catalogue is the price, and no price column exists here: money
 * lives in K1.5's `price_lists`. The frontend contract's confidential
 * `marginPercent` has no server-side home at all, by construction.
 *
 * `slug` is immutable after creation (master plan v2 §4): a rename changes
 * the names and nothing else, because a slug is what a link, a marketplace
 * listing and a partner's integration hold.
 *
 * @property string $id
 * @property string $organisation_id
 * @property string $catalogue_id
 * @property CatalogueItemType $item_type
 * @property string $slug
 * @property string $name_en
 * @property string $name_ar
 * @property string|null $description_en
 * @property string|null $description_ar
 * @property string|null $product_category_id
 * @property string|null $composition
 * @property string|null $kitchen_category
 * @property string|null $kitchen_subcategory
 * @property ProductionMode|null $production_mode
 * @property string|null $recipe_id
 * @property numeric-string $portion_factor
 * @property bool $sells_from_finished_stock made in advance: a sale draws finished stock rather than exploding the recipe
 * @property numeric-string|null $net_content_quantity how much of the produced ingredient one sold unit is
 * @property string|null $net_content_unit_id
 * @property string|null $ingredient_id
 * @property string|null $purchasing_unit_id
 * @property string|null $usage_unit_id
 * @property bool $is_market_priced
 * @property bool $is_assorted
 * @property bool $tva_applies a sale adds the kitchen's TVA rate on top of the pre-TVA price
 * @property list<string> $meal_types breakfast, lunch, dinner, snack — when in the day it is eaten
 * @property CatalogueItemStatus $status
 * @property string|null $review_reason
 * @property string|null $image_placeholder_id
 * @property CarbonImmutable|null $allergens_assessed_at when a member of staff stated it contains none of the allergens
 * @property string|null $allergens_assessed_by
 * @property array<string, mixed>|null $nutrition_facts
 * @property list<string>|null $data_quality_flags
 * @property string|null $source_system
 * @property string|null $source_ref
 * @property CarbonImmutable|null $seeded_at
 * @property string|null $created_by
 * @property string|null $updated_by
 * @property int $lock_version
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 */
#[Classified(DataClassification::Public, 'slug', 'name_en', 'name_ar', 'description_en', 'description_ar')]
#[Classified(DataClassification::Public, 'nutrition_facts')]
#[Classified(DataClassification::Internal, 'review_reason', 'data_quality_flags', 'source_system', 'source_ref')]
#[Classified(DataClassification::Internal, 'allergens_assessed_at', 'allergens_assessed_by')]
class CatalogueItem extends BaseModel implements OrganisationScoped
{
    use BelongsToOrganisation;

    /** @use HasFactory<CatalogueItemFactory> */
    use HasFactory;

    /**
     * The database's own default, said again where an in-memory model can hear
     * it.
     *
     * `catalogue_items.portion_factor` is NOT NULL `DEFAULT 1`, so a row
     * inserted without it sells one yield piece per portion — but the *model*
     * that inserted it would not know that until it was reloaded, and a caller
     * holding a just-created item (a factory, an importer, the create endpoint's
     * own response) would read null. The inventory module's meal explosion
     * multiplies by this on every deduction and refuses a non-numeric value
     * loudly rather than deducting nothing, which is exactly how that gap
     * surfaces. Same reasoning as `Order::$attributes`.
     *
     * Mass assignment is otherwise unrestricted — `BaseModel` guards nothing,
     * because every write flows through a module service.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'portion_factor' => '1',
        // The column's `[]` default, for the same reason.
        'meal_types' => '[]',
        // The column's `false` default, for the same reason.
        'tva_applies' => false,
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'item_type' => CatalogueItemType::class,
            'production_mode' => ProductionMode::class,
            'status' => CatalogueItemStatus::class,
            'is_market_priced' => 'boolean',
            'is_assorted' => 'boolean',
            'tva_applies' => 'boolean',
            'sells_from_finished_stock' => 'boolean',
            'net_content_quantity' => 'decimal:4',
            'portion_factor' => 'decimal:3',
            'nutrition_facts' => 'array',
            'data_quality_flags' => 'array',
            'meal_types' => 'array',
            'seeded_at' => 'immutable_datetime',
            'allergens_assessed_at' => 'immutable_datetime',
            'lock_version' => 'integer',
        ];
    }

    /**
     * Whether selling one of these draws **finished stock** rather than exploding
     * the recipe behind it.
     *
     * The one question the consumption path branches on, and it is a behaviour
     * rather than a type. Two kinds of sale exist: a meal cooked when ordered
     * takes its raw materials at that moment, and a thing cooked earlier took
     * them then — so drawing its own shelf is the only way not to take them
     * twice.
     *
     * Products, sauces, dressings and frozen meals are always the second kind,
     * which is what they were before this predicate existed and is why they are
     * listed rather than made to carry a flag. Anything else opts in, which is
     * how a prepared salad made in advance is expressible without becoming its
     * own item type — and why every meal already in the catalogue keeps
     * exploding, because the column defaults false.
     *
     * A subscription plan is neither: its zero-food day line consumes nothing,
     * and the real meal and product lines generated beside it do the consuming.
     */
    public function sellsFromFinishedStock(): bool
    {
        // The type→behaviour half lives on the enum, so the write validator and
        // this row-level reader cannot drift apart about what a dressing does.
        //
        // The flag is coalesced rather than read straight: the column is NOT NULL
        // with a default, but a model hydrated from a partial select — or built
        // by a factory that has not round-tripped that default — carries no
        // attribute at all, and a sale is not the place to discover it.
        return $this->item_type->sellsFromFinishedStock((bool) ($this->sells_from_finished_stock ?? false));
    }

    /**
     * Food somebody has actually assessed for allergens, or anything that is not
     * food.
     *
     * **The one definition**, in SQL, because the marketplace filters a whole
     * listing on it and a per-row check there would undo the query fix that page
     * needed. Anything asking about one row asks here too, with `whereKey()`.
     *
     * Assessed means any one of:
     *
     * 1. A published recipe version with at least one ingredient line. Through
     *    `recipe_has_published_lines()`, because the marketplace and the corporate
     *    catalogue cannot see `recipe_versions` under row-level security: the
     *    migration that adds it says why.
     * 2. At least one allergen recorded through the item's listed ingredients,
     *    from either layer of `AllergenRollupService::effectiveFor()`. A list of
     *    ingredients carrying none proves nothing: it may be that nobody mapped them.
     * 3. An ingredient link, on an item that is exactly one ingredient.
     * 4. A member of staff stating it contains none of the allergens.
     *
     * Applies to meals, products, sauces, dressings and frozen meals. A
     * subscription plan is not food: its meals are, and they answer for themselves.
     *
     * **And** every sauce or side choice the dish links has a basis of its own: a
     * published version with a line, through the same function. A linked recipe
     * still in draft would put an unknown on the plate, so the dish waits for it.
     * An unlinked choice does not count here because it is not offered at all
     * ({@see DishOptions}).
     *
     * @param  Builder<self>  $query
     */
    public function scopeAllergensAssessed(Builder $query): void
    {
        // One group, so a caller's `orWhere` after the scope cannot split the two halves.
        $query->where(function (Builder $whole): void {
            $whole->whereNotExists(fn ($choices) => $choices->from('catalogue_item_options')
                ->whereColumn('catalogue_item_options.catalogue_item_id', 'catalogue_items.id')
                ->whereNotNull('catalogue_item_options.recipe_id')
                ->whereRaw('NOT recipe_has_published_lines(catalogue_item_options.recipe_id, catalogue_items.organisation_id)'));

            $whole->where(function (Builder $assessed): void {
                $assessed->where('catalogue_items.item_type', CatalogueItemType::SubscriptionPlan->value)
                    ->orWhereNotNull('catalogue_items.allergens_assessed_at')
                    ->orWhereNotNull('catalogue_items.ingredient_id')
                    ->orWhereRaw('recipe_has_published_lines(catalogue_items.recipe_id, catalogue_items.organisation_id)')
                    ->orWhereExists(fn ($recorded) => $recorded->from('catalogue_item_ingredients')
                        ->join('ingredient_allergens', 'ingredient_allergens.ingredient_id', '=', 'catalogue_item_ingredients.ingredient_id')
                        ->whereColumn('catalogue_item_ingredients.catalogue_item_id', 'catalogue_items.id')
                        ->where(fn ($layer) => $layer->whereNull('ingredient_allergens.organisation_id')
                            ->orWhereColumn('ingredient_allergens.organisation_id', 'catalogue_items.organisation_id')));
            });
        });
    }

    /**
     * @return BelongsTo<Catalogue, $this>
     */
    public function catalogue(): BelongsTo
    {
        return $this->belongsTo(Catalogue::class);
    }

    /**
     * @return BelongsTo<ProductCategory, $this>
     */
    public function category(): BelongsTo
    {
        return $this->belongsTo(ProductCategory::class, 'product_category_id');
    }

    /**
     * @return BelongsTo<Recipe, $this>
     */
    public function recipe(): BelongsTo
    {
        return $this->belongsTo(Recipe::class);
    }

    /**
     * @return BelongsTo<Ingredient, $this>
     */
    public function ingredient(): BelongsTo
    {
        return $this->belongsTo(Ingredient::class);
    }

    /**
     * @return BelongsTo<MeasurementUnit, $this>
     */
    public function purchasingUnit(): BelongsTo
    {
        return $this->belongsTo(MeasurementUnit::class, 'purchasing_unit_id');
    }

    /**
     * @return BelongsTo<MeasurementUnit, $this>
     */
    public function usageUnit(): BelongsTo
    {
        return $this->belongsTo(MeasurementUnit::class, 'usage_unit_id');
    }

    /**
     * @return HasMany<CatalogueItemVariant, $this>
     */
    public function variants(): HasMany
    {
        return $this->hasMany(CatalogueItemVariant::class);
    }

    /**
     * The commercial terms, present only on a subscription plan.
     *
     * @return HasOne<SubscriptionPlanProfile, $this>
     */
    public function planProfile(): HasOne
    {
        return $this->hasOne(SubscriptionPlanProfile::class, 'catalogue_item_id');
    }

    /**
     * The cells of the availability matrix, present only on a subscription
     * plan. A cell is a variant; this is the commercial half of it.
     *
     * @return HasMany<PlanVariantProfile, $this>
     */
    public function planVariantProfiles(): HasMany
    {
        return $this->hasMany(PlanVariantProfile::class, 'catalogue_item_id');
    }

    /**
     * @return HasMany<CatalogueItemIngredient, $this>
     */
    public function ingredients(): HasMany
    {
        return $this->hasMany(CatalogueItemIngredient::class);
    }

    /**
     * @return HasMany<CatalogueItemDietClassification, $this>
     */
    public function dietClassifications(): HasMany
    {
        return $this->hasMany(CatalogueItemDietClassification::class);
    }

    /**
     * @return HasMany<ChannelCatalogueItem, $this>
     */
    public function channelAssignments(): HasMany
    {
        return $this->hasMany(ChannelCatalogueItem::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    public function isEditable(): bool
    {
        return $this->status->isEditable();
    }
}
