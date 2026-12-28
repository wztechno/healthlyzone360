<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Services;

use Healthy360\Catalogues\Contracts\ConfirmedPriceRegistry;
use Healthy360\Catalogues\Enums\CatalogueItemStatus;
use Healthy360\Catalogues\Enums\CatalogueItemType;
use Healthy360\Catalogues\Enums\VariantStatus;
use Healthy360\Catalogues\Enums\VariantType;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Models\CatalogueItemDietClassification;
use Healthy360\Catalogues\Models\CatalogueItemIngredient;
use Healthy360\Catalogues\Models\CatalogueItemVariant;
use Healthy360\Catalogues\Models\PlanVariantDuration;
use Healthy360\Catalogues\Models\SubscriptionPlanProfile;
use Healthy360\Recipes\Contracts\RecipeUsageRegistry;
use Healthy360\Recipes\Enums\RecipeVersionStatus;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\Recipes\Models\RecipeVersionOutput;
use Healthy360\ReferenceData\Models\DietClassification;

/**
 * Why a catalogue item is not ready to be published — as a list, computed, and
 * never stored.
 *
 * The gates were evaluated inside `PublishCatalogueItem` from K1.4 through
 * K1.6, which meant the only way to discover them was to attempt a publication
 * and read the refusal. A review queue cannot work that way: a screen showing
 * "four of these thirty listings are ready" cannot publish thirty listings to
 * find out. So K1.8 lifts the gates out — **the same gates**, in the same
 * order, not a second opinion about them. `PublishCatalogueItem` now asks this
 * service and throws from what it returns, and `GET …/readiness` asks this
 * service and serialises what it returns.
 *
 * Nothing about *what* blocks a publication changed here. The rules, in the
 * order they are reported:
 *
 * - **State.** Only a draft publishes. A quarantined item (`review_required`)
 *   is blocked structurally — that is what the state is for (§4.7) — and a
 *   published or retired one is not a candidate.
 * - **Both languages.** An item whose Arabic name is empty is untranslated, and
 *   an untranslated listing reaching an Arabic-speaking customer as English is
 *   the failure §4.18 exists to prevent.
 * - **Something to buy.** A product with no active variant is a name with no
 *   pack behind it, and a price has nothing to attach to. A meal, sauce,
 *   dressing or frozen meal answers {@see SellingReadiness} instead: a pack, a
 *   place it is offered on, and a price on every such place (S3).
 * - **An allergen basis.** A meal must either link a recipe with a published
 *   version, or list its own ingredients. Silence is not a statement of
 *   absence.
 * - **Quarantine propagates.** A linked recipe carrying a live
 *   `review_required` version blocks publication even if a good published
 *   version exists beside it. The answer to "may we sell the dish while
 *   somebody works out whether the burghul contains gluten" is no.
 * - **Plans only** (K1.6): terms, a matrix, a run, and a confirmed price on
 *   every active configuration.
 * - **A shelf to sell off** (PROD1): a **meal** opted into selling from finished
 *   stock must still name an ingredient a published recipe version outputs. The
 *   rule is enforced when the flag is set, but the world moves underneath it —
 *   the backing version can be superseded or withdrawn between the day somebody
 *   ticked the box and the day the listing goes on sale — and publishing is the
 *   last moment before a customer can order the thing. Resold goods are not
 *   asked: their shelf is derived from the item, not produced by a recipe.
 * - **A sale that lowers stock** (HA-45): {@see StockDeductionReadiness} — a
 *   cooked meal needs a published recipe with a piece count, and a finished-stock
 *   item on a weighed shelf needs to say how much one sale takes. Without them
 *   every sale goes through and nothing leaves the shelf.
 *
 * Each reason is `{code, detail, context}`: a stable machine key, a sentence a
 * human can act on, and whatever identifies the offending rows. The context is
 * a nested object rather than sibling keys so that adding a reason with new
 * structure never changes the shape of a reason.
 */
final readonly class CatalogueItemReadiness
{
    public function __construct(
        private DerivedAllergenService $allergens,
        private ConfirmedPriceRegistry $prices,
        private StockDeductionReadiness $stock,
        private CatalogueItemService $items,
        private SellingReadiness $selling,
    ) {}

    /**
     * Every reason this item cannot be published.
     *
     * Every check is evaluated even when an earlier one has already failed, for
     * the reason the whole apparatus exists: a plan missing its profile *and*
     * its prices should learn both facts in one attempt rather than two.
     *
     * `$applySellingRule` is off only for a seeder or a repair command that
     * publishes past a price it writes later, or never: the rule is the
     * owner's (S3), and every HTTP surface asks with it on.
     *
     * @return list<array{code: string, detail: string, context: array<string, mixed>}>
     */
    public function reasons(CatalogueItem $item, bool $applySellingRule = true): array
    {
        $reasons = [];

        if ($item->status === CatalogueItemStatus::ReviewRequired) {
            $reasons[] = [
                'code' => 'item_quarantined',
                'detail' => 'This listing is quarantined for review. A quarantine is an unresolved food-safety question about what it sells, and it blocks publication structurally until a human settles it.',
                'context' => ['review_reason' => $item->review_reason],
            ];
        } elseif ($item->status !== CatalogueItemStatus::Draft) {
            $reasons[] = [
                'code' => 'item_not_a_draft',
                'detail' => 'Only a draft listing can be published. A published listing is already on sale, and a retired one is withdrawn for good.',
                'context' => ['status' => $item->status->value],
            ];
        }

        $untranslated = [];

        if (trim($item->name_en) === '') {
            $untranslated[] = 'name_en';
        }

        // The English copied across is still untranslated, whatever the field holds.
        if (trim($item->name_ar) === '' || trim($item->name_ar) === trim($item->name_en)) {
            $untranslated[] = 'name_ar';
        }

        if ($untranslated !== []) {
            $reasons[] = [
                'code' => 'translation_incomplete',
                'detail' => 'Both languages are required before a listing goes on sale. An untranslated listing reaching an Arabic-speaking customer as English is exactly what the bilingual rule exists to prevent.',
                'context' => ['fields' => $untranslated],
            ];
        }

        // A cooked kind's packs are its only variants, so its `no_pack` is the
        // fact `no_active_variant` states, with a fix attached: with the selling
        // rule on it speaks for the four, and `no_active_variant` is reported
        // only where it would be alone — a product, or a run with the rule off.
        $packKinds = [CatalogueItemType::Product, CatalogueItemType::Sauce, CatalogueItemType::Dressing, CatalogueItemType::Dessert];

        if ($applySellingRule && in_array($item->item_type->value, RecipeUsageRegistry::KINDS, true)) {
            $reasons = [...$reasons, ...$this->selling->reasons($item)];
        } elseif (in_array($item->item_type, $packKinds, true) && ! $this->hasActiveVariant($item)) {
            $reasons[] = [
                'code' => 'no_active_variant',
                'detail' => 'A product with no active pack is a name with nothing behind it, and a price has nothing to attach to.',
                'context' => [],
            ];
        }

        $labelledKinds = [CatalogueItemType::Meal, CatalogueItemType::Sauce, CatalogueItemType::Dressing, CatalogueItemType::Dessert];

        if (in_array($item->item_type, $labelledKinds, true) && ! $this->hasAllergenBasis($item)) {
            $reasons[] = [
                'code' => 'no_allergen_basis',
                'detail' => 'A meal, sauce, dressing or dessert must link a recipe with a published version, list its own ingredients, or be exactly one ingredient. An item that can answer none of these cannot say what is in it, and silence is not a statement of absence.',
                'context' => [],
            ];
        }

        // The **flag**, not the derived behaviour. A product, sauce or dressing
        // sells from finished stock as a property of what it is, and its shelf
        // comes from stock derivation rather than from a recipe output — asking
        // those for a published version that produces them would block every
        // resold good in the catalogue. The opt-in meal is the only case where
        // the ingredient must be output-backed, which is exactly the condition
        // {@see CatalogueItemService::finishedStockDeclaration()} gates on.
        if ($item->item_type === CatalogueItemType::Meal
            && (bool) ($item->sells_from_finished_stock ?? false)
            && ! $this->hasProducedShelf($item)) {
            $reasons[] = [
                'code' => 'finished_stock_not_produced',
                'detail' => 'This listing sells from finished stock, so it must name an ingredient a published recipe version produces. Without one there is no shelf to deduct from, and every sale would be refused at the counter.',
                'context' => ['ingredient_id' => $item->ingredient_id],
            ];
        }

        $quarantined = $this->quarantinedVersionIds($item);

        if ($quarantined !== []) {
            $reasons[] = [
                'code' => 'linked_recipe_quarantined',
                'detail' => 'The linked recipe carries a version under review. A quarantine is an unresolved food-safety contradiction on that formulation, and it travels to everything selling it.',
                'context' => ['recipe_id' => $item->recipe_id, 'recipe_version_ids' => $quarantined],
            ];
        }

        foreach ($this->freeFromClashes($item) as $clash) {
            $reasons[] = [
                'code' => 'diet_tag_contradicts_allergens',
                'detail' => 'A free-from tag contradicts the allergen label. Remove the tag, or change what the label says, before this listing goes on sale.',
                'context' => $clash,
            ];
        }

        if ($item->item_type === CatalogueItemType::SubscriptionPlan) {
            $reasons = [...$reasons, ...$this->planReasons($item)];
        }

        return [...$reasons, ...$this->stock->reasons($item)];
    }

    /**
     * The item's stored free-from tags its current label, or a choice it offers, contradicts. The label is
     * read only when a free-from tag is there to contradict.
     *
     * @return list<array{tag: string, allergen_codes: list<string>}>
     */
    private function freeFromClashes(CatalogueItem $item): array
    {
        /** @var list<string> $tags */
        $tags = DietClassification::query()
            ->whereIn('code', array_keys(CatalogueItemService::FREE_FROM))
            ->whereIn('id', CatalogueItemDietClassification::withoutTenancy()
                ->where('catalogue_item_id', $item->getKey())
                ->select('diet_classification_id'))
            ->pluck('code')
            ->all();

        if ($tags === []) {
            return [];
        }

        return CatalogueItemService::freeFromClashes($tags, $this->items->labelAllergenCodes($item));
    }

    /**
     * The plan-only half of the gate (K1.6).
     *
     * @return list<array{code: string, detail: string, context: array<string, mixed>}>
     */
    private function planReasons(CatalogueItem $item): array
    {
        $reasons = [];

        $profile = SubscriptionPlanProfile::withoutTenancy()->whereKey($item->getKey())->first();

        if (! $profile instanceof SubscriptionPlanProfile) {
            $reasons[] = [
                'code' => 'plan_profile_missing',
                'detail' => 'Nobody has written this plan\'s terms: how it is sold, on what basis it is priced, or how late a subscriber may change a delivery. A listing that answers none of those is not a listing.',
                'context' => [],
            ];
        }

        /** @var array<string, string> $activeConfigurations identifier → code */
        $activeConfigurations = CatalogueItemVariant::withoutTenancy()
            ->where('catalogue_item_id', $item->getKey())
            ->where('variant_type', VariantType::PlanConfiguration->value)
            ->where('status', VariantStatus::Active->value)
            ->orderBy('code')
            ->pluck('code', 'id')
            ->all();

        if ($activeConfigurations === []) {
            // Nothing further can be evaluated honestly: durations and prices
            // are both questions *about* configurations, and reporting "no
            // durations" beside "no configurations" would be two ways of saying
            // the same missing thing.
            return [...$reasons, [
                'code' => 'no_active_plan_configuration',
                'detail' => 'A plan with no active configuration is a name with no matrix behind it — the plan-side twin of a product with no pack.',
                'context' => [],
            ]];
        }

        $variantIds = array_map(strval(...), array_keys($activeConfigurations));

        $hasDuration = PlanVariantDuration::withoutTenancy()
            ->whereIn('catalogue_item_variant_id', $variantIds)
            ->where('is_available', true)
            ->exists();

        if (! $hasDuration) {
            $reasons[] = [
                'code' => 'no_duration_assigned',
                'detail' => 'No configuration offers a duration a customer could buy. A plan is sold for a period, and the period is not implied.',
                'context' => [],
            ];
        }

        $priced = $this->prices->pricedVariantIds($item->organisation_id, $variantIds);
        $unpriced = array_values(array_diff($variantIds, $priced));

        if ($unpriced !== []) {
            $reasons[] = [
                'code' => 'plan_prices_incomplete',
                'detail' => 'Some active configurations carry no confirmed, standing price on an active tariff. A placeholder is a row that says "we have not priced this", and a plan page rendering one is the failure the placeholder design exists to prevent.',

                // The codes as well as the identifiers: a merchandiser reading
                // this refusal is looking at a matrix labelled by code, and a
                // list of UUIDs would send them back to the API to find out
                // which cells to price.
                'context' => [
                    'catalogue_item_variant_ids' => $unpriced,
                    'configurations' => array_map(
                        static fn (string $id): string => $activeConfigurations[$id],
                        $unpriced,
                    ),
                ],
            ];
        }

        return $reasons;
    }

    private function hasActiveVariant(CatalogueItem $item): bool
    {
        return CatalogueItemVariant::withoutTenancy()
            ->where('catalogue_item_id', $item->getKey())
            ->where('status', VariantStatus::Active->value)
            ->exists();
    }

    /**
     * An item may answer "what is in this" three ways: a published recipe
     * version whose frozen label it inherits, its own ingredient list, or —
     * for an item that *is* exactly one ingredient — the `ingredient_id` link
     * itself, whose declared allergens truthfully are the item's. That last
     * arm is the same semantics resale products and order consumption already
     * use; it is not a fabricated containment row. Any one is enough; none is
     * not.
     */
    private function hasAllergenBasis(CatalogueItem $item): bool
    {
        if ($item->ingredient_id !== null) {
            return true;
        }

        if ($this->allergens->publishedVersion($item) !== null) {
            return true;
        }

        return CatalogueItemIngredient::withoutTenancy()
            ->where('catalogue_item_id', $item->getKey())
            ->exists();
    }

    /**
     * Whether this item's ingredient is one a published recipe version outputs.
     *
     * The same question {@see CatalogueItemService} asks when the flag is set,
     * asked again at the door. It is deliberately a second evaluation rather
     * than a stored verdict: what makes it true is a recipe version's *status*,
     * and nothing notifies a catalogue listing when a version it never
     * referenced is withdrawn.
     */
    private function hasProducedShelf(CatalogueItem $item): bool
    {
        $ingredientId = $item->ingredient_id;

        if (! is_string($ingredientId) || $ingredientId === '') {
            return false;
        }

        return RecipeVersionOutput::withoutTenancy()
            ->join('recipe_versions', 'recipe_versions.id', '=', 'recipe_version_outputs.recipe_version_id')
            ->where('recipe_version_outputs.organisation_id', $item->organisation_id)
            ->where('recipe_version_outputs.ingredient_id', $ingredientId)
            ->where('recipe_versions.status', RecipeVersionStatus::Published->value)
            ->exists();
    }

    /**
     * Live quarantined versions of the linked recipe.
     *
     * Retired ones are excluded: a quarantine resolved by superseding the
     * version is resolved, and history must not block a publication forever.
     *
     * @return list<string>
     */
    private function quarantinedVersionIds(CatalogueItem $item): array
    {
        if ($item->recipe_id === null) {
            return [];
        }

        return array_values(RecipeVersion::withoutTenancy()
            ->where('recipe_id', $item->recipe_id)
            ->where('status', RecipeVersionStatus::ReviewRequired->value)
            ->orderBy('version_number')
            ->pluck('id')
            ->map(static fn (mixed $id): string => (string) $id)
            ->all());
    }
}
