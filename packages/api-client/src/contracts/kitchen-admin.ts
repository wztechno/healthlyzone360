import type {
    AllergenCode,
    CurrencyCode,
    DeliveryWindowId,
    DeliveryZoneId,
    DietClassification,
    IngredientDiet,
    IngredientId,
    IsoDateTime,
    KitchenBranchId,
    KitchenId,
    MealId,
    MealType,
    OrganisationId,
    PlanVariantId,
    PriceListId,
    ProductId,
    RecipeId,
    RecipeVersionId,
    SalesChannel,
    ServiceAreaId,
    SubscriptionPlanId,
} from '@healthy360/domain-types';
import type { MeasureUnit, NutritionFacts, Serving } from '@healthy360/nutrition';

import type { PackSize } from './marketplace.ts';
import type { CursorPage, CursorPageRequest, OffsetPageRequest } from './pagination.ts';
import type {
    CreatePriceListRequest,
    CreateSalesChannelRequest,
    ItemChannelOffering,
    PriceListChannels,
    SalesChannelRecord,
    SetPriceListChannelsRequest,
} from './kitchen-wholesale.ts';

/**
 * The kitchen-management contract (phase K1).
 *
 * **Proposed, not implemented.** The endpoints behind it are the catalogue-management families of
 * the master plan's appendix C §D; `api/prototype-repositories.ts` names each one it *would* have
 * called. A screen depends on this interface, gets the mutable mock world today and the API
 * repository per slice, and does not change.
 *
 * ## What makes this contract different from every other one in this folder
 *
 * 1. **It is the confidential side of the catalogue.** Purchase costs, technical-sheet cost lines
 *    and margins exist here and *only* here. `./marketplace.ts` and `./business.ts` have no field
 *    for any of them, and that absence — not a filter, not a permission check in a screen — is what
 *    makes a leak a compile error rather than a review finding (plan §4.8).
 * 2. **Every entity carries both languages.** A consumer shape carries a single, server-localised
 *    `name`; an admin shape carries {@link LocalisedText}, because the person editing it is
 *    responsible for both and a form that hides one of them cannot be used to fix it (plan §4.18).
 * 3. **Every write is lock-versioned.** Reads hand back {@link AdminEntityMeta}; writes hand the
 *    version back with the change, and the server rejects a stale one with `resource.conflict`
 *    carrying `currentLockVersion` (plan §4.13). On the wire this is `ETag` / `If-Match`; in the
 *    contract it is one required number, so a caller cannot forget it.
 * 4. **Lifecycle actions are their own methods.** `publishMeal`, `retirePlan`, `archiveZone` —
 *    never a status field on an update request (plan §4.15). Each is a distinct permission and a
 *    distinct audit action on the server, and a contract that let a status be `PATCH`ed would make
 *    that impossible to enforce.
 */

/* ------------------------------------------------------------------------------------------------
 * Shared vocabulary
 * ---------------------------------------------------------------------------------------------- */

/**
 * The publication lifecycle of anything a consumer can eventually see (plan §4.7).
 *
 * `review_required` is a **quarantine**, not a queue position. It is what a critical allergen
 * conflict sets — the master plan's worked example is the source data's burghul and pita rows,
 * tagged "no allergens" by a sheet whose own key says otherwise — and publication is refused from
 * it structurally. A person clears the conflict; nobody overrides the state.
 *
 * `retired` is terminal for consumer visibility: a retired row keeps its history and disappears
 * from every consumer read. There is no `deleted`; the catalogue never loses a row that an order
 * or a cost snapshot might point at.
 */
export const PUBLISHABLE_STATUSES = ['draft', 'review_required', 'published', 'retired'] as const;
export type PublishableStatus = (typeof PUBLISHABLE_STATUSES)[number];

/** Statuses a consumer surface may read. Everything else is invisible outside the kitchen. */
export const CONSUMER_VISIBLE_STATUSES: readonly PublishableStatus[] = ['published'];

export function isConsumerVisible(status: PublishableStatus): boolean {
    return CONSUMER_VISIBLE_STATUSES.includes(status);
}

/**
 * A bilingual field.
 *
 * Both languages are required rather than `string | null`, because the readiness evaluator refuses
 * to publish a row whose translations are incomplete (plan §4.7) and a shape that made `ar`
 * optional would let a form save something that can never be published without saying so.
 */
export interface LocalisedText {
    readonly en: string;
    readonly ar: string;
}

/** The bookkeeping every lock-versioned management record carries. */
export interface AdminRecordMeta {
    /** Increments on every accepted write. The `If-Match` value for the next one. */
    readonly lockVersion: number;
    readonly updatedAt: IsoDateTime;
    /** Display name of whoever last wrote it; `null` for a row a seeder or an import created. */
    readonly updatedByName: string | null;
}

/** {@link AdminRecordMeta} plus the publication state, for records a consumer can eventually see. */
export interface AdminEntityMeta extends AdminRecordMeta {
    readonly status: PublishableStatus;
}

/**
 * The minimum a write needs: the version it was based on.
 *
 * Present on every mutating request rather than passed as a header parameter, so that adding a
 * mutation to this contract without a version is a compile error instead of a runtime `428`.
 */
export interface LockedRequest {
    readonly lockVersion: number;
}

/**
 * A calculated cost, in **major** currency units (plan §4.4).
 *
 * Deliberately not `Money`. `Money` is an integer count of minor units and is the type every
 * *price* uses; a cost is a `decimal(18,6)` that comes from dividing a purchase price by a yield,
 * and rounding it into fils at every step would make a technical sheet disagree with itself.
 * Keeping the two types apart is what lets an architecture test forbid summing one into the other.
 */
export interface CostAmount {
    /** Major units, e.g. `3.9` is three dirhams ninety fils. Never minor units. */
    readonly amount: number;
    readonly currency: CurrencyCode;
}

/** Decimal places a cost is stored and compared at. */
export const COST_DECIMAL_PLACES = 6;

/**
 * Which sellable thing a price, an availability rule or a catalogue assignment points at.
 *
 * A discriminated union rather than a `kind` plus a bare string identifier: products, meals and
 * plans have separate brands precisely so they cannot be transposed, and flattening them into one
 * `itemId: string` would throw that away at the one place it matters most — pricing.
 */
export type CatalogueItemRef =
    | { readonly kind: 'product'; readonly productId: ProductId; readonly packCode: string | null }
    | { readonly kind: 'meal'; readonly mealId: MealId }
    | {
          readonly kind: 'plan';
          readonly planId: SubscriptionPlanId;
          /** `null` prices the plan itself; a variant identifier prices one configuration of it. */
          readonly variantId: PlanVariantId | null;
      };

/** Per-channel switch for anything sold through more than one route to market. */
export interface ChannelAvailability {
    readonly channel: SalesChannel;
    readonly isAvailable: boolean;
    /** `YYYY-MM-DD`, or `null` for "as soon as it is published" / "indefinitely". */
    readonly availableFrom: string | null;
    readonly availableUntil: string | null;
}

/* ------------------------------------------------------------------------------------------------
 * Platform reference data — read-only in a kitchen workspace
 * ---------------------------------------------------------------------------------------------- */

/**
 * One of the canonical allergen classes.
 *
 * **Codes are immutable regulatory identities** (plan §4.6). The platform owns the display names,
 * the market applicability, the thresholds and the deactivation switch; a kitchen owns only its own
 * *mappings* from ingredients onto these codes. Nothing in this contract can rename a code, delete
 * one, or invent a fifteenth — which is why this family is a single read method with no writer.
 */
export interface AllergenClass {
    readonly code: AllergenCode;
    readonly name: LocalisedText;
    readonly description: LocalisedText;
    /**
     * Market codes whose labelling regime requires this class to be declared, e.g. `EU`, `US`,
     * `GCC`. A class that a market does not regulate is still listed — with that market absent —
     * rather than hidden, because "not required here" is a fact a kitchen needs to see.
     */
    readonly markets: readonly string[];
    /**
     * The declaration threshold a regime states, when it states one — sulphites are declarable at
     * 10 mg/kg, most classes at any detectable amount. `null` means "any amount".
     */
    readonly declarationThreshold: { readonly value: number; readonly unit: string } | null;
    /** The regulation the class comes from, as the platform records it. Never inferred. */
    readonly regulatoryReference: string;
    /** True for the classes where a trace exposure can be dangerous. Drives the strongest warning. */
    readonly severeByDefault: boolean;
    /** Withdrawn classes are deactivated, never deleted; historic labels still resolve. */
    readonly isActive: boolean;
}

/**
 * One row of the delivery-area gazetteer.
 *
 * Platform reference data (K1.7): a zone selects areas from it, and a customer address later
 * *points at* one rather than carrying free text that a string match has to guess about.
 */
export interface ServiceArea {
    readonly id: ServiceAreaId;
    readonly name: LocalisedText;
    readonly countryCode: string;
    /** Governorate, emirate or city the area sits in; `null` at the top of the hierarchy. */
    readonly parentName: LocalisedText | null;
    readonly isActive: boolean;
}

export interface ServiceAreaFilter extends CursorPageRequest {
    readonly query?: string | undefined;
    readonly countryCode?: string | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * Ingredients and allergen mappings
 * ---------------------------------------------------------------------------------------------- */

/**
 * Whether an allergen is *in* the ingredient or *may be* in it.
 *
 * Two values and no third. "Free from" is the absence of a mapping, and adding it as a value would
 * create two ways to say the same thing — one of which a filter would eventually forget to check.
 */
export const ALLERGEN_CONTAINMENTS = ['contains', 'may_contain'] as const;
export type AllergenContainment = (typeof ALLERGEN_CONTAINMENTS)[number];

/** How well established a mapping is. Ordered weakest to strongest. */
export const ALLERGEN_VERIFICATIONS = [
    'unverified',
    'requires_review',
    'requires_supplier_confirmation',
    'supplier_declared',
    'laboratory_tested',
    'operator_confirmed',
] as const;
export type AllergenVerification = (typeof ALLERGEN_VERIFICATIONS)[number];

export interface IngredientAllergenMapping {
    readonly layer?: 'platform_baseline' | 'organisation_overlay';
    readonly allergenCode: AllergenCode;
    readonly containment: AllergenContainment;
    /**
     * Markets the mapping applies in. Empty means every market — the common case. A non-empty list
     * is how "coconut counts as a tree nut in the United States and nowhere else" is expressible
     * without a second allergen code.
     */
    readonly marketScope: readonly string[];
    readonly verification: AllergenVerification;
    /** Where the determination came from — a supplier specification, a test report, a person. */
    readonly sourceNote: string | null;
    readonly lookupSource?: Readonly<Record<string, unknown>> | null;
    /** How it was found: typed by the kitchen, or brought in by the master list or a lookup. */
    readonly source?:
        | 'master_list'
        | 'technical_sheet'
        | 'supplier_declaration'
        | 'kitchen_declared'
        | 'inferred'
        /** Carried from a published sub-recipe onto the ingredient it produces. */
        | 'recipe_derived';
}

export interface AllergenReferenceCandidate {
    readonly ref: string;
    readonly provider: 'open_food_facts';
    readonly label: string;
    readonly brand: string | null;
    readonly source_url: string;
    readonly attribution: string;
    readonly mappings: readonly {
        readonly allergen_code: string;
        readonly containment: AllergenContainment;
        readonly source_tag: string;
    }[];
    readonly unmapped_terms: readonly string[];
    readonly source_hash: string;
    readonly retrieved_at: string;
    readonly importable: boolean;
    readonly selection_token: string | null;
}

export interface AllergenReferenceSelection {
    readonly candidate: AllergenReferenceCandidate;
    readonly confirmed: boolean;
}

export interface AllergenReferenceSearchRequest {
    readonly query: string;
    readonly barcode?: string | undefined;
}

export interface AllergenReferenceSearchResult {
    readonly candidates: readonly AllergenReferenceCandidate[];
    readonly notices: readonly string[];
}

export interface ImportIngredientAllergenReferenceRequest {
    readonly selectionToken: string;
    readonly reviewToken: string;
    readonly confirmed: true;
}

export interface NutritionReferenceSelection {
    readonly ref: string;
    readonly sourceHash: string;
    readonly confirmed: boolean;
}

export interface NutritionReferenceCandidate {
    readonly ref: string;
    readonly provider: 'usda';
    readonly label: string;
    readonly brand: string | null;
    readonly data_type: string;
    readonly nutrition_per_100g: {
        readonly basis: 'per_100g';
        readonly amounts: readonly {
            readonly nutrient_id: string;
            readonly value: number;
            readonly unit: string;
        }[];
    };
    readonly suitable: boolean;
    readonly reasons: readonly string[];
    readonly missing_nutrients: readonly string[];
    /** A branded food not recorded per gram — per ml, or no serving unit — so no per-100 g figure. */
    readonly unsupported_basis: boolean;
    readonly source_hash: string;
    readonly retrieved_at: string;
}

/** An ingredient the assistant points at: an exact match, or a possible duplicate with a reason. */
export interface IngredientAssistReference {
    readonly id: IngredientId;
    readonly name: LocalisedText;
    readonly isPlatform: boolean;
    readonly reason: string | null;
}

/**
 * What the new-ingredient form is told about a typed English name (`POST
 * /catalogue/ingredients/assist`). Existing matches are found without AI; everything else is a
 * model suggestion the server has already checked against the kitchen's own lists. `unavailable`
 * names the parts that failed — the rest still arrive.
 */
export interface IngredientAssistSuggestion {
    readonly existingMatches: readonly IngredientAssistReference[];
    readonly possibleDuplicates: readonly IngredientAssistReference[];
    readonly nameAr: string | null;
    readonly categoryCode: string | null;
    readonly subcategoryCode: string | null;
    /** `null` only when the USDA lookup failed. */
    readonly nutrition: {
        readonly candidates: readonly NutritionReferenceCandidate[];
        readonly pick: number | null;
        readonly relation: 'same' | 'more_specific' | 'different' | null;
        readonly reason: string | null;
    } | null;
    /** How the kitchen buys and stocks it — a model estimate. */
    readonly unit: 'kg' | 'l' | 'piece' | null;
    /** The mass of one litre or one piece in grams, a bounded model estimate; null for kg. */
    readonly gramsPerUnit: number | null;
    readonly allergens: {
        /** The Open Food Facts search the allergen picker runs. */
        readonly candidates: readonly AllergenReferenceCandidate[];
        readonly notices: readonly string[];
        /** The importable product that is plainly this ingredient, if one is. */
        readonly pick: number | null;
        /** The model's own read for when no product fits; `null` when it did not answer. */
        readonly codes:
            | readonly {
                  readonly allergenCode: AllergenCode;
                  readonly containment: AllergenContainment;
              }[]
            | null;
        readonly reason: string | null;
    };
    /** The diets the model read for the ingredient; `null` when it did not answer. */
    readonly diets: readonly IngredientDiet[] | null;
    readonly unavailable: readonly ('assistant' | 'nutrition' | 'allergens')[];
}

export interface ConfirmIngredientAllergensRequest {
    readonly reviewToken: string;
    readonly evidence: string;
    readonly supplierEvidence?: string | undefined;
    readonly confirmNoAllergens: boolean;
}

/**
 * An ingredient as its kitchen sees it.
 *
 * `costPer100g` is **confidential** and has no counterpart in `./foods.ts`: the consumer `Food`
 * shape carries facts and allergens and no purchase price at all.
 */
/**
 * One node of the ingredient category tree.
 *
 * `ingredient_categories` is a single self-referencing table, so a parent and a leaf are the same
 * shape and `parentCode` is the only thing that separates them: `null` is a top-level category,
 * anything else is a sub-category of that code.
 *
 * This is the declared vocabulary, not an observed one. The distinction matters: the pickers used
 * to derive both lists from a page of ingredients — the codes actually in use — which meant a
 * sub-category nobody had filed anything under yet did not exist as far as the editor was
 * concerned, and one that only appeared on page four of the library did not exist either. Reading
 * the tree means every leaf is offerable the moment it is created, whether or not anything sits
 * under it.
 */
export interface IngredientCategoryAdmin {
    readonly code: string;
    readonly name: LocalisedText;
    /** `null` for a top-level category; otherwise the code of the parent it hangs from. */
    readonly parentCode: string | null;
    /** The order the catalogue wants them listed in. Ties fall back to the label. */
    readonly displayOrder: number;
    /** A retired branch stays on the wire so existing rows still resolve a name for it. */
    readonly isActive: boolean;
}

/** Which record a kitchen's photo belongs to (BUG-14). Products and meals are both catalogue items. */
export type RecordPhotoSubject = 'ingredient' | 'recipe' | 'catalogue_item';

/** A photo to save on a record: the image's bytes and the name it was picked under. */
export interface SetRecordPhotoRequest {
    readonly subject: RecordPhotoSubject;
    readonly recordId: string;
    readonly photo: Blob;
    readonly fileName: string;
}

/* ── spreadsheet transfer (Import / Export) ─────────────────────────────────────────────────── */

/** The three Catalogue lists that move records in and out as an Excel workbook. */
export type TransferResource = 'ingredients' | 'recipes' | 'stock';

/**
 * A file the API answered with bytes rather than an envelope. `filename` is what the server put in
 * `Content-Disposition`, or `null` when the browser could not read that header (CORS) — the caller
 * then falls back to a name of its own.
 */
export interface DownloadedFile {
    readonly blob: Blob;
    readonly filename: string | null;
}

/**
 * A workbook to upload. On the web this is the picked or dropped `File`; on native it is the
 * `{uri, name, type}` triple React Native's `FormData` accepts in a file's place.
 */
export interface ImportUpload {
    readonly file: Blob | { readonly uri: string; readonly name: string; readonly type: string };
    readonly fileName: string;
}

export type ImportRowOutcomeKind = 'created' | 'updated' | 'skipped' | 'failed';

/** One sheet row the import has something to say about. `row` is the sheet's own row number. */
export interface ImportRowOutcome {
    readonly row: number;
    readonly outcome: ImportRowOutcomeKind;
    readonly reference: string | null;
    readonly message: string | null;
    /** What to know about a row that did land. Only the ingredient import has any. */
    readonly notes?: readonly ImportRowNote[] | undefined;
}

export const IMPORT_NOTE_CODES = [
    'missing_nutrition',
    'missing_allergens',
    'missing_category',
    'missing_name_ar',
    'missing_price',
    'missing_grams_per_unit',
    'food_columns_ignored',
    'copied_from_library',
    'allergens_changed',
    'allergens_kept',
    'diets_changed',
    'price_changed',
] as const;
export type ImportNoteCode = (typeof IMPORT_NOTE_CODES)[number];

/** `detail` is what the code cannot say: the blank figures, `milk → milk, sesame`. */
export interface ImportRowNote {
    readonly code: ImportNoteCode;
    readonly detail: string | null;
}

/**
 * What an import did. `unchanged` rows are counted but never listed — a re-imported export is
 * mostly those, and a list of three hundred "nothing to do" lines tells nobody anything.
 */
export interface ImportReport {
    readonly created: number;
    readonly updated: number;
    readonly unchanged: number;
    readonly skipped: number;
    readonly failed: number;
    /** Ingredients created still owing nutrition or allergens. */
    readonly incomplete?: number | undefined;
    /** Ingredients the assistant is completing in the background. */
    readonly aiQueued?: number | undefined;
    /** Sheet headers the import did not recognise and left alone, verbatim. */
    readonly ignoredColumns: readonly string[];
    readonly rows: readonly ImportRowOutcome[];
}

export interface IngredientSuggestionRef {
    readonly id: IngredientId;
    readonly lockVersion: number;
}

export interface IngredientSuggestionResult {
    readonly id: IngredientId;
    readonly outcome: 'confirmed' | 'changed' | 'failed';
    readonly message: string | null;
}

/** One recipe with its current version and, when this member may see money, its costed sheet. */
export interface RecipeSheetBundle {
    readonly recipe: RecipeAdmin;
    readonly sheet: TechnicalSheetAdmin | null;
}

export interface IngredientPriceSource {
    /** `typed` by hand, `latest_purchase` from the last delivery, else a weekly average. */
    readonly kind: 'typed' | 'latest_purchase' | 'computed' | 'carried_forward';
    /** What the price is per. */
    readonly unitCode: string | null;
    /** `false` when it was bought in a unit the stock unit does not convert to. */
    readonly perStockUnit: boolean;
    readonly effectiveFrom: string;
}

export interface IngredientAdmin {
    readonly nutritionSource?: Readonly<Record<string, unknown>> | null;
    /**
     * Set while a row added from the recipe editor still owes a confirmed nutrition reference —
     * a recipe built on it cannot publish. `suggestion` is the assistant's USDA pick, checked by
     * the server, for the cook to confirm; `null` when there was none.
     */
    readonly pendingNutrition?: {
        readonly suggestion: NutritionReferenceCandidate | null;
    } | null;
    /**
     * Set while an imported row owes an allergen answer. The suggestion is the assistant's read; it
     * counts for nothing until confirmed, and an empty `allergens` suggests that it carries none.
     */
    readonly pendingAllergens?: {
        readonly suggestion: {
            readonly allergens: readonly {
                readonly allergenCode: AllergenCode;
                readonly containment: AllergenContainment;
            }[];
            readonly reason: string | null;
        } | null;
    } | null;
    /** The assistant's run over an imported row, and the fields it filled that nobody has edited. */
    readonly aiFill?: {
        readonly status: 'queued' | 'done' | 'failed';
        readonly fields: readonly ('name_ar' | 'category' | 'grams_per_unit' | 'diets')[];
    } | null;
    readonly allergenReviewRequired?: boolean;
    readonly allergenReviewToken?: string | null;
    readonly id: IngredientId;
    /**
     * The kitchen's own photo of this record (BUG-14), served same-origin from
     * `/api/v1/media/photos/{id}`; `null` (or absent) shows the stock picture.
     */
    readonly photoUrl?: string | null | undefined;
    /**
     * The kitchen took this record's picture off: it shows no stock picture either, even when its
     * slug names one. Absent reads as `false`.
     */
    readonly stockPhotoHidden?: boolean | undefined;
    readonly meta: AdminEntityMeta;
    readonly name: LocalisedText;
    /**
     * The stable handle the ingredient's photograph is filed under, as
     * `ingredients/<slug>.thumb.webp`.
     *
     * Carried rather than derived from {@link name} because the slug is the server's — a
     * client that slugified `Mustard, wholegrain (a l'ancienne)` for itself would address a
     * file that does not exist, and the miss would show as a placeholder rather than an
     * error. It is already on the wire and required by the schema, so this costs nothing.
     */
    readonly slug: string;
    /** The kitchen's own reference, e.g. `IG-014`. `null` for a platform-library row. */
    readonly reference: string | null;
    readonly categoryCode: string;
    /**
     * The leaf the ingredient is filed under, `null` when it is filed at the top level.
     *
     * Separate from {@link categoryCode} rather than folded into it. `ingredient_categories` is one
     * self-referencing table, and the two ids used to be collapsed into a single code with the
     * child preferred — which read back fine and then wrote the *child's* id into the parent column
     * on the next save, because the write layer only ever sent one of the two. Two fields in, two
     * ids out, and the pair stays the pair.
     */
    readonly subcategoryCode: string | null;
    /** The unit the kitchen issues it in. */
    readonly measurementUnit: MeasureUnit;
    /** The pack the kitchen buys it in, when recorded. */
    readonly purchaseUnit: MeasureUnit | null;
    /** Coarse "Made From" transcription from the source workbook, kitchen-facing. */
    readonly composition: string | null;
    /** Pieces per purchase pack, when the source knows it. */
    readonly itemsPerUnit: number | null;
    /**
     * What one {@link measurementUnit} weighs, in grams — 1080 for a litre of soya sauce. The
     * density a recipe roll-up needs to turn a volume or a piece into a mass.
     *
     * Recorded only against a non-mass unit. A kilogram already weighs what it weighs, and storing
     * 1000 beside it would be a second answer to a question the unit table settles.
     *
     * Same refusal as {@link capacity}: a missing figure is `null` rather than an assumed density,
     * because a plausible wrong number is worse than a named gap. The roll-up withholds the whole
     * envelope and says which line it could not weigh.
     *
     * Cleared by the server when {@link measurementUnit} changes without a new mass beside it.
     */
    readonly gramsPerUnit: number | null;
    /**
     * CONFIDENTIAL — what the kitchen pays for one **purchase pack**, not one issued unit.
     *
     * Per {@link purchaseUnit}: a sleeve at $6.50, never a bag at $0.065. Deliberately a different
     * field from {@link unitPrice} beside it, which is per *stock unit* — the two are denominated
     * differently and confusing them scales a cost by {@link itemsPerUnit}, silently. A recipe
     * consuming a single bag divides this by that.
     *
     * Carried by packaging in practice, and `null` on food, which records its cost through
     * {@link costPer100g} instead.
     */
    readonly purchasePrice: CostAmount | null;
    /**
     * Proportion discarded, as a percentage. `null` and `0` are different answers — "nobody has
     * measured this" against "measured, and there is none".
     *
     * Packaging's figure. Food states its loss as a yield on the recipe line instead.
     */
    readonly wastePercent: number | null;
    /**
     * How much product one item holds, in the *recipe's* own unit rather than the container's
     * nominal volume — a 300 cc bottle carries `0.3` kg of sauce.
     *
     * Same-unit arithmetic on purpose: a nominal volume would need a density to become a mass, and
     * a missing density is the kind of gap that silently produces a plausible wrong number. `null`
     * on food, and on the packaging that holds nothing measurable — a label, a cap.
     */
    readonly capacity: { readonly quantity: number; readonly unit: MeasureUnit } | null;
    /** CONFIDENTIAL — purchase cost of 100 g, major units. `null` when no cost is recorded. */
    readonly costPer100g: CostAmount | null;
    /**
     * Trade list price on the article, `null` when none is recorded.
     *
     * A list price, not a cost and not a tariff: what this ingredient is
     * offered at, rather than what a kitchen paid (`costPer100g`, which moves
     * with every receipt) or what a channel charges on a date (a price list).
     * On a platform-library row it is one price for every kitchen.
     */
    readonly b2bPrice: CostAmount | null;
    /** Consumer list price on the article; the counterpart to `b2bPrice`. */
    readonly b2cPrice: CostAmount | null;
    /**
     * What one stock unit costs this kitchen today, typed or bought: the figure recipes cost with,
     * and the denominator the editor's margin readout divides `b2bPrice` by. `null` when nobody has
     * priced it, and for a caller who may not see costs.
     */
    readonly unitPrice: CostAmount | null;
    /** Where {@link unitPrice} comes from; absent or `null` when there is none. */
    readonly unitPriceSource?: IngredientPriceSource | null | undefined;
    /**
     * Offered for sale as-is, outside recipes.
     *
     * Not the same question as `availabilityTier` on the wire, which is about how hard the thing is
     * to source. An ingredient is a raw material until somebody says otherwise, so this is false
     * rather than null when nothing has been decided.
     */
    readonly isSellable: boolean;
    /** Per-100 g reference facts, when the ingredient has any. Never fabricated to fill the field. */
    readonly per100g: NutritionFacts | null;
    /**
     * The published recipe version {@link per100g} was derived from, or `null` when the facts were
     * entered rather than derived.
     *
     * Set on an ingredient some version *produces* — a pesto mix a pesto mayonnaise is built on.
     * There is no reference figure for such a thing; its nutrition is whatever the formulation that
     * makes it works out to, per 100 g of finished mass, recomputed at every publication.
     *
     * While it is set, {@link per100g} and {@link gramsPerUnit} are read-only and the server
     * refuses a write to either. Render the panel accordingly: a control that always 422s is worse
     * than no control. Retiring the version clears both the facts and this link.
     */
    readonly nutritionDerivedFromVersionId: RecipeVersionId | null;
    /**
     * How good {@link per100g} is. Three states, and the `null` is a third answer rather than a
     * missing `false`.
     *
     * - `true` — a representative figure. True of the *category* rather than measured of this
     *   ingredient: recipe-, brand-, salt- or preparation-dependent. The platform library flags 56
     *   of its 306 rows this way, and the instruction that comes with them is to replace one with
     *   a supplier's label before it reaches a printed panel. Badge it; do not hide it.
     * - `false` — a declared figure. Somebody stated it about this ingredient.
     * - `null` — nobody has said.
     *
     * A save that sends {@link per100g} without this flag is recorded as `false`: a typed figure is
     * a declaration unless the writer says otherwise.
     */
    readonly nutritionEstimated: boolean | null;
    /**
     * One sentence about the figures — their basis, a caveat, the brand they were read off.
     *
     * Not {@link notes}, which is the kitchen's free text about the *ingredient*. This one is about
     * the *numbers*, which is why replacing them clears it: a note left standing over a
     * replacement describes a figure that is no longer there.
     */
    readonly nutritionNote: string | null;
    readonly allergens: readonly IngredientAllergenMapping[];
    /**
     * Someone assessed this ingredient and found it carries no allergen — the state an empty
     * {@link IngredientAllergenMapping} set cannot express on its own. Absent on payloads that do
     * not say, which reads as "not assessed".
     */
    readonly allergensAssessedClear?: boolean;
    /** The diets this ingredient fits; a recipe fits a diet only when every ingredient does. */
    readonly dietClassifications: readonly DietClassification[];
    /** False while nobody has said; such an ingredient withholds every diet from its recipes. */
    readonly dietsAssessed: boolean;
    /** Alternative designations seen on delivery notes and technical sheets. */
    readonly aliases: readonly string[];
    /** `null` for the shared platform library; set once a kitchen forks the row. */
    readonly organisationId: OrganisationId | null;
    /**
     * Whether this caller may write this row — the flag a screen gates its edit controls on.
     *
     * Not derivable from {@link organisationId}. A null organisation means "platform library",
     * which a kitchen reads and the platform operator writes, so the same row is editable or not
     * depending on who asked. Screens that inferred read-only from `organisationId === null` left
     * the shared library with no writer anywhere in the product.
     */
    readonly isEditable: boolean;
    /**
     * The library row this one was forked from, or `null` for a row that is
     * nobody's copy — every platform row, and anything a kitchen typed itself.
     *
     * On the wire so the editor can say *why* a row it can edit looks identical
     * to one in the shared library, and so a kitchen can find its way back to
     * the original it diverged from.
     */
    readonly forkedFromId: IngredientId | null;
    readonly notes: string | null;
    /**
     * The recipe that makes this ingredient — a preparation's twin — or `null` for something
     * bought in. On list rows only; absent on a single read. `isPublished` false means a line using
     * it is still costed from its typed price.
     */
    readonly producedByRecipe?: ProducedByRecipe | null | undefined;
}

export interface ProducedByRecipe {
    readonly id: RecipeId;
    readonly name: LocalisedText;
    readonly isPublished: boolean;
}

/* ------------------------------------------------------------------------------------------------
 * Packaging
 *
 * Packaging has no types of its own. It is an {@link IngredientAdmin} filed under
 * {@link PACKAGING_CATEGORY_CODE}, and the three fields it needs that food does not —
 * `purchasePrice`, `wastePercent`, `capacity` — sit on that interface, null on food.
 *
 * It had its own table, its own status enum and its own eight repository methods for one
 * slice. What that bought was a guarantee no query could return a bin liner by accident; what
 * it cost was two of everything, and a `PackagingStatus` that turned out to be the ingredient
 * vocabulary spelled again. The guarantee is now the pair below: one list asks for the branch,
 * the other excludes it, and neither is expressible without naming it.
 * ---------------------------------------------------------------------------------------------- */

/**
 * The taxonomy branch that holds bags, boxes, lids, cutlery and labels.
 *
 * Packaging lives in `ingredients` because a recipe has to be able to cost the
 * box its meal ships in, and a cost line needs a record to point at. It is not
 * a *raw material* though, so every surface that means "food" excludes this
 * branch and the one surface that means "packaging" asks for it by name. One
 * constant rather than the string in six places, because the day it is
 * mistyped in one of them the ingredient list silently grows 31 rows of
 * cutlery and nothing fails.
 */
export const PACKAGING_CATEGORY_CODE = 'packaging-disposables';

/**
 * Branches of the ingredient taxonomy that hold no raw materials — only finished goods.
 *
 * The v6 import writes an ingredient beside every sellable row it brings in, because a sauce is
 * both sold and consumed and a formulation has to be able to name it: 43 `SAC-` sauces, 19 `DRS-`
 * dressings, and the `PRD-`/`RSL-` product and resale lines. Those rows are filed under Sauce,
 * Dressings, Beverage and Bread, and **nothing numbered `ING-` is**.
 *
 * The ingredient list keeps only the `ING-` series (`IngredientIndexController::applySeries`), so
 * these four can never return a row there. They are not junk data and they are not deletable — the
 * sauces and dressings screens are built on the rows filed under them — they simply do not belong
 * in a picker whose subject is raw materials.
 *
 * Two surfaces read this, and they have to agree: the list's category filter hides them because a
 * choice that can only ever produce an empty page is worse than no choice, and the ingredient
 * editor hides them so a new raw material cannot be filed somewhere the list that created it would
 * never show it. The second is what keeps the first true.
 *
 * Not applied to the recipe line picker, which serves a cook writing a burger who has every reason
 * to reach for Garlic Mayo Sauce.
 */
export const PRODUCT_FAMILY_CATEGORY_CODES: readonly string[] = [
    'sauce',
    'dressings',
    'beverage',
    'bread',
];

export interface IngredientAdminFilter extends CursorPageRequest, OffsetPageRequest {
    readonly query?: string | undefined;
    readonly statuses?: readonly PublishableStatus[] | undefined;
    readonly categoryCode?: string | undefined;
    /**
     * Drops a whole branch, subcategories included. The mirror of
     * {@link categoryCode}, and the two are usually used as a pair by two
     * screens reading the same collection from opposite ends — the ingredient
     * list excluding {@link PACKAGING_CATEGORY_CODE}, the packaging list
     * asking for it.
     */
    readonly excludeCategoryCode?: string | undefined;
    /**
     * Keeps only the rows numbered in one series. The ingredient list asks for `ING-`.
     *
     * A whitelist, because everything else in that table earned its place there another way: the
     * import writes a `SAC-`/`DRS-`/`RSL-` ingredient beside every sellable row so a formulation
     * can name it, and packaging carries `PKG-`. None are raw materials. Filing cannot separate
     * them — the resale twins sit in the same categories as real food — and deleting them cannot
     * either, because the next import writes them back. The series survives both.
     *
     * The browse list passes it; the recipe line picker does not, because a burger has every reason
     * to name Garlic Mayo Sauce as a line.
     */
    readonly referenceSeries?: IngredientReferenceSeries | undefined;
    readonly allergenCodes?: readonly AllergenCode[] | undefined;
    /** Keep only the ingredients that fit this diet. */
    readonly diet?: IngredientDiet | undefined;
    /** Keep only the ingredients still owing nutrition or allergens. */
    readonly incomplete?: true | undefined;
    /** Only rows this organisation owns; omit for the library plus the kitchen's own forks. */
    readonly ownedOnly?: boolean | undefined;
    /**
     * How the collection is ordered, across every page of it.
     *
     * Numbered pages only — a keyset walk *is* its ordering, so the endpoint refuses the pair
     * rather than serving an unsorted list under a `sort` the caller believes was applied.
     *
     * Absent means the collection's own `(created_at, id)`, which is what every caller got before
     * this field existed.
     */
    readonly sort?: IngredientAdminSort | undefined;
    readonly sortDirection?: 'asc' | 'desc' | undefined;
    /**
     * Which name the `name` sort orders by. Defaults to English.
     *
     * The list renders the reader's own language and has to sort on what it renders: a catalogue
     * ordered by `name_en` under an Arabic interface is in no order the reader can see. Ignored by
     * every other sort.
     */
    readonly sortLanguage?: 'en' | 'ar' | undefined;
}

/**
 * What the ingredient list may be ordered by — the seven tracks its header sorts.
 *
 * `allergens` is not among them, for the reason the list states: the cell is a *set* drawn as a
 * comma run, and ordering a set by its first member sorts "Egg, Mustard" above "Milk" for reasons
 * no reader can see.
 *
 * `category` and `unit` order by the *code* the row draws, not by the foreign key behind it.
 */
export type IngredientAdminSort =
    'reference' | 'name' | 'category' | 'unit' | 'unitPrice' | 'status' | 'updatedAt';

/**
 * The two series the ingredient table is numbered in.
 *
 * Narrower than {@link ReferenceSeries}: `RC-`, `SAC-` and `DRS-` are recipe and catalogue handles,
 * and asking this list for one would be asking for rows it is written to leave out.
 */
export type IngredientReferenceSeries = 'ING-' | 'PKG-';

/** The eight per-100 g figures typed by hand: kcal, grams, and milligrams of sodium. 0 is an answer. */
export interface TypedNutrition {
    readonly energy: number;
    readonly protein: number;
    readonly carbohydrate: number;
    readonly fat: number;
    readonly fibre: number;
    readonly sugars: number;
    readonly saturatedFat: number;
    readonly sodium: number;
}

export interface CreateIngredientRequest {
    readonly allergenReference?: AllergenReferenceSelection | undefined;
    readonly nutritionReference?: NutritionReferenceSelection | undefined;
    /** The figures typed by hand, in place of {@link nutritionReference}. Food needs one of the two. */
    readonly nutritionTyped?: TypedNutrition | undefined;
    /**
     * The allergens answered by hand, in place of {@link allergenReference}: `[]` says "none".
     * Food needs one of the two; packaging takes neither.
     */
    readonly allergens?:
        | readonly {
              readonly allergenCode: string;
              readonly containment: AllergenContainment;
          }[]
        | undefined;
    readonly name: LocalisedText;
    readonly categoryCode: string;
    /** Must be a child of `categoryCode`; the server refuses a leaf from another branch. */
    readonly subcategoryCode?: string | undefined;
    readonly measurementUnit: MeasureUnit;
    readonly purchaseUnit?: MeasureUnit | undefined;
    readonly composition?: string | undefined;
    readonly itemsPerUnit?: number | undefined;
    /** Mass of one `measurementUnit` in grams; omit on a mass unit, which needs none. */
    readonly gramsPerUnit?: number | undefined;
    readonly b2bPrice?: CostAmount | undefined;
    readonly b2cPrice?: CostAmount | undefined;
    readonly unitPrice?: CostAmount | undefined;
    /** Packaging's pack price, per purchase pack — see {@link IngredientAdmin.purchasePrice}. */
    readonly purchasePrice?: CostAmount | undefined;
    readonly wastePercent?: number | undefined;
    readonly capacity?: { readonly quantity: number; readonly unit: MeasureUnit } | undefined;
    readonly isSellable?: boolean | undefined;
    readonly reference?: string | undefined;
    readonly costPer100g?: CostAmount | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    readonly aliases?: readonly string[] | undefined;
    readonly notes?: string | undefined;
}

export interface UpdateIngredientRequest extends LockedRequest {
    readonly nutritionReference?: NutritionReferenceSelection | undefined;
    readonly nutritionTyped?: TypedNutrition | undefined;
    readonly name?: LocalisedText | undefined;
    readonly categoryCode?: string | undefined;
    /** `null` files the ingredient at the top level. Must be a child of the effective category. */
    readonly subcategoryCode?: string | null | undefined;
    readonly measurementUnit?: MeasureUnit | undefined;
    readonly purchaseUnit?: MeasureUnit | null | undefined;
    readonly composition?: string | null | undefined;
    readonly itemsPerUnit?: number | null | undefined;
    /**
     * `null` clears the mass. The server clears it anyway when `measurementUnit` moves and no new
     * figure comes with it — a mass measured against a unit that no longer applies.
     */
    readonly gramsPerUnit?: number | null | undefined;
    /** `null` clears the price. Both prices share one currency. */
    readonly b2bPrice?: CostAmount | null | undefined;
    /** `null` clears the price. Both prices share one currency. */
    readonly b2cPrice?: CostAmount | null | undefined;
    /** `null` clears it. Shares the same currency as the two list prices. */
    readonly unitPrice?: CostAmount | null | undefined;
    /** `null` clears these three. Packaging's — see {@link IngredientAdmin.purchasePrice}. */
    readonly purchasePrice?: CostAmount | null | undefined;
    readonly wastePercent?: number | null | undefined;
    readonly capacity?:
        { readonly quantity: number; readonly unit: MeasureUnit } | null | undefined;
    /** No null state: the column defaults to false, so omit the field to leave it alone. */
    readonly isSellable?: boolean | undefined;
    readonly reference?: string | null | undefined;
    readonly costPer100g?: CostAmount | null | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    readonly aliases?: readonly string[] | undefined;
    readonly notes?: string | null | undefined;
}

/**
 * The whole mapping set, replaced at once.
 *
 * Wholesale rather than per-mapping add/remove because an allergen determination is judged as a
 * set: "contains milk, may contain nuts, verified by the supplier on this date" is one decision,
 * and applying half of it would leave a label that nobody meant to publish.
 */
export interface SetIngredientAllergensRequest extends LockedRequest {
    readonly mappings: readonly IngredientAllergenMapping[];
}

/* ------------------------------------------------------------------------------------------------
 * Recipes, versions, lines and outputs
 * ---------------------------------------------------------------------------------------------- */

/** One raw-material line of a recipe version. `lineCost` is confidential. */
/**
 * How a packaging line works out how many it needs.
 *
 * The three are genuinely different arithmetic, not three labels for one sum, which is why the
 * server returns the stored rows rather than echoing the request: two of them compute their own
 * quantity, so what comes back is not what went in.
 *
 * - `fills_yield` — the batch is divided into these. One 0.3 kg bottle for a 1.7 kg yield is six
 *   bottles, and the count moves when the yield does.
 * - `per_container` — one per container already counted by another line. A lid for each bottle.
 * - `per_batch` — a flat count however big the batch is. One label on the tray.
 */
export const PACKAGING_BASES = ['fills_yield', 'per_container', 'per_batch'] as const;
export type PackagingBasis = (typeof PACKAGING_BASES)[number];

/** One packaging line on a recipe version. */
export interface RecipePackagingLine {
    readonly ingredientId: IngredientId;
    readonly basis: PackagingBasis;
    /**
     * The count. Server-computed for `fills_yield` and `per_container`, which is why this is read
     * back rather than trusted from the draft.
     */
    readonly quantity: number;
    readonly unit: MeasureUnit;
    readonly comment: string | null;
}

/** One packaging line as a write states it. `quantity` is ignored for the computed bases. */
export interface RecipePackagingLineInput {
    readonly ingredientId: IngredientId;
    readonly basis: PackagingBasis;
    readonly quantity?: number | undefined;
    readonly comment?: string | undefined;
}

/**
 * Replaces the whole packaging set on a version.
 *
 * Wholesale like {@link SetRecipeLinesRequest}, and for the same reason: the set is the unit of
 * change, so "I removed the sleeve" and "I forgot to send the sleeve" have to stay different
 * requests. `lockVersion` is the *version's*, not a line's.
 */
export interface SetRecipePackagingRequest extends LockedRequest {
    readonly packaging: readonly RecipePackagingLineInput[];
}

export interface RecipeLine {
    readonly ingredientId: IngredientId;
    readonly ingredientName: LocalisedText;
    readonly quantity: number;
    readonly unit: MeasureUnit;
    /**
     * The designation as written on the kitchen's own sheet, kept verbatim beside the resolved
     * ingredient. An import that silently normalised "Chuck" to "Beef, chuck" would destroy the
     * only evidence of what the sheet actually said.
     */
    readonly sourceDesignation: string | null;
    readonly isOptional: boolean;
    /** CONFIDENTIAL — the cost of this quantity at the ingredient's recorded cost. */
    readonly lineCost: CostAmount | null;
}

/**
 * What a version *produces* (plan §4.2).
 *
 * This replaces the earlier `ingredients.produced_by_recipe_id` design outright. An intermediate —
 * a pesto mix, a demi-glace — is simply an ingredient that appears in some version's outputs; an
 * ingredient with no output row anywhere is bought rather than made, and needs no stub recipe
 * invented for it. One output per version may be primary.
 */
export interface RecipeOutput {
    readonly ingredientId: IngredientId;
    readonly ingredientName: LocalisedText;
    readonly quantity: number;
    readonly unit: MeasureUnit;
    readonly isPrimary: boolean;
}

export interface RecipeStepAdmin {
    /** 1-based, and contiguous: the editor renumbers rather than leaving gaps. */
    readonly index: number;
    readonly instruction: LocalisedText;
    readonly minutes: number | null;
    /** The step's own photo, and where to read it. Both null when it has none. */
    readonly photoId?: string | null | undefined;
    readonly photoUrl?: string | null | undefined;
}

/** Where a version's allergen label came from. */
export const ALLERGEN_DECLARATION_ORIGINS = ['declared', 'derived'] as const;
export type AllergenDeclarationOrigin = (typeof ALLERGEN_DECLARATION_ORIGINS)[number];

export interface RecipeAllergenDeclaration {
    readonly allergenCode: AllergenCode;
    readonly containment: AllergenContainment;
    readonly origin: AllergenDeclarationOrigin;
    /** The lines that put it there. Empty for a `declared` entry a person added by hand. */
    readonly sourceIngredientIds: readonly IngredientId[];
}

export interface RecipeVersionSummary {
    readonly id: RecipeVersionId;
    readonly versionNumber: number;
    readonly status: PublishableStatus;
    readonly publishedAt: IsoDateTime | null;
    readonly updatedAt: IsoDateTime;
    readonly isCurrent: boolean;
}

/**
 * One version of a recipe, with everything a technical sheet shows.
 *
 * **A published version is immutable.** Editing a published recipe does not change it: the server
 * opens a new `draft` version from it and the edit lands there (plan §4.7). That is why every
 * line/step/output setter here returns the whole {@link RecipeAdmin} — the caller's idea of which
 * version it was editing may have just been superseded, and hiding that would produce an editor
 * silently writing into a version nobody is looking at.
 */
export interface RecipeVersionAdmin {
    readonly id: RecipeVersionId;
    readonly recipeId: RecipeId;
    readonly versionNumber: number;
    readonly status: PublishableStatus;
    /** How much the version makes, in `yieldUnit`. */
    readonly yieldQuantity: number;
    readonly yieldUnit: MeasureUnit;
    /** Pieces produced, when the yield is countable as well as weighable. */
    readonly yieldPieces: number | null;
    /** Process loss, whole percent. The source sheets state 3 %. */
    readonly wastePercent: number;
    /**
     * Packaging loss — split film, mis-fed labels — applied to the packaging half of the cost alone,
     * and to what a sale deducts from the packaging shelves. A separate figure from `wastePercent`
     * because the source sheets state separate rates, and one field for both would make correcting
     * either silently rewrite the other.
     */
    readonly packagingWastePercent: number;
    /**
     * Trade list price for one unit of `yieldUnit`, `null` when none is recorded.
     *
     * A list price, not a cost: what this version is offered at to a kitchen or corporate buyer,
     * rather than what its inputs cost to make (`estimatedCost`, which moves with every receipt
     * behind it) or what a channel charges on a date (a price list). It is the numerator of the
     * gross margin the editor reads back, and `estimatedCost` per yield unit is the denominator.
     *
     * On the version rather than the recipe: publishing freezes a version, and a price on the
     * recipe would let a later reprice silently restate what a published version was sold for.
     * Opening the next draft carries both figures forward.
     */
    readonly b2bPrice: CostAmount | null;
    /** Consumer list price for one unit of `yieldUnit`; the counterpart to `b2bPrice`. */
    readonly b2cPrice: CostAmount | null;
    readonly lines: readonly RecipeLine[];
    readonly packaging: readonly RecipePackagingLine[];
    readonly outputs: readonly RecipeOutput[];
    readonly steps: readonly RecipeStepAdmin[];
    readonly allergens: readonly RecipeAllergenDeclaration[];
    /** CONFIDENTIAL — the summed line costs. `null` while any line has no recorded cost. */
    readonly estimatedCost: CostAmount | null;
    /** True when a line or an ingredient changed after the figures were last derived. */
    readonly derivationStale: boolean;
    readonly publishedAt: IsoDateTime | null;
    /** Why the version is quarantined (`review_required`); `null` outside review. */
    readonly reviewReason: string | null;
    /**
     * The label a quarantined version was published with, keyed by allergen code — what a release
     * replaces with `allergens`. `{}` when that label carried nothing; `null` outside review and on
     * a quarantine older than the field, which recorded only its `reviewReason`.
     */
    readonly previousLabel: Readonly<Record<string, AllergenContainment>> | null;
    /** The version's own lock, which a release sends; the recipe's is `meta.lockVersion`. */
    readonly lockVersion: number;
}

/**
 * What a recipe is, to the person reading the recipe book: the kind of thing it is sold as.
 *
 * Derived on the server from the catalogue items whose `recipe_id` names the recipe — never
 * stored, so it cannot drift from the items. A recipe nothing sells is the kind somebody filed it
 * under ({@link RecipeAdminSummary.filedKind}). `preparation` is only the wire's word: on a row, a
 * recipe nothing sells and nobody filed; as a filter, every recipe nothing sells. It is never
 * offered as a category.
 */
export const RECIPE_KINDS = [
    'meal',
    'sauce',
    'dressing',
    'frozen_meal',
    'dessert',
    'preparation',
] as const;
export type RecipeKind = (typeof RECIPE_KINDS)[number];

/** The categories a recipe can be filed under and sold as. */
export const RECIPE_SELLER_KINDS = ['meal', 'sauce', 'dressing', 'frozen_meal', 'dessert'] as const;

/** The cooked catalogue kinds — every {@link RecipeKind} but `preparation`, which sells nothing. */
export type RecipeSellerKind = Exclude<RecipeKind, 'preparation'>;

/** The packaged kinds the product endpoints list: they share packs, pricing and publication. */
export type ProductItemType = 'product' | 'sauce' | 'dressing' | 'frozen_meal' | 'dessert';

export interface RecipeAssistRequest {
    readonly nameEn: string;
    /** English names of what is already on the recipe, so the description names only those. */
    readonly ingredients: readonly string[];
}

/** What the assistant wrote for a recipe; `null` where it was unsure. Never a price. */
export interface RecipeAssistSuggestion {
    /** False when the assistant did not answer; `existingMatches` still holds. */
    readonly available: boolean;
    /** The kitchen's own recipes already carrying the name. */
    readonly existingMatches: readonly { readonly id: RecipeId; readonly name: LocalisedText }[];
    readonly nameAr: string | null;
    readonly category: RecipeSellerKind | null;
    /** The `recipeCategory` value beneath a sauce or a dressing. */
    readonly subcategory: string | null;
    readonly descriptionEn: string | null;
    readonly descriptionAr: string | null;
}

/** A line read out of a pasted recipe, for the cook to check. `null` where the text did not say. */
export interface RecipeTextLine {
    /** The words of the text it was read from. */
    readonly source: string;
    readonly name: { readonly en: string | null; readonly ar: string | null };
    readonly quantity: number | null;
    readonly unit: MeasureUnit | null;
    /** The kitchen's own ingredient, when it has one by that name. */
    readonly ingredientId: IngredientId | null;
}

/** A cooking step's text and the language it is missing. */
export interface RecipeStepToTranslate {
    readonly to: 'en' | 'ar';
    readonly text: string;
}

/** What share of a batch's weight an ingredient is in the kitchen's published recipes (0–1). */
export interface RecipeUsualShare {
    readonly ingredientId: IngredientId;
    readonly recipes: number;
    readonly low: number;
    readonly typical: number;
    readonly high: number;
}

export function isRecipeKind(value: unknown): value is RecipeKind {
    return typeof value === 'string' && (RECIPE_KINDS as readonly string[]).includes(value);
}

/** The pack a packaged seller is sold in by default — enough to say "500 g tub" on a row. */
/**
 * Why selling a catalogue item cannot lower stock (HA-45) — the server's `stock_blockers`.
 *
 * - `stock_no_recipe`, `stock_recipe_not_published`, `stock_no_pieces_produced`: a meal cooked
 *   when ordered takes its recipe's ingredients, so it needs a published recipe that says how many
 *   pieces a batch makes.
 * - `stock_no_shelf`, `stock_no_amount_per_sale`: an item sold from finished stock needs a produced
 *   item to draw, and — on a shelf counted by weight — a pack weight or net content per sale.
 *
 * The publish gate refuses on the same codes; a listing already on sale carries them so its row can
 * say what to fix. Absent means the read predates the field, and is treated as none.
 */
export const STOCK_BLOCKERS = [
    'stock_no_recipe',
    'stock_recipe_not_published',
    'stock_no_pieces_produced',
    'stock_no_shelf',
    'stock_no_amount_per_sale',
] as const;
export type StockBlocker = (typeof STOCK_BLOCKERS)[number];

export interface RecipeSoldAsPack {
    readonly label: LocalisedText;
    readonly netQuantity: number;
    readonly netUnit: MeasureUnit;
}

/**
 * One catalogue item that sells a recipe, as the recipe book lists it.
 *
 * Everything the departing meal, sauce, dressing and frozen-meal lists drew from the item is
 * here, so the merged row and its View panel lose nothing: the handle and photo, the publication
 * state with the lock version a withdrawal must quote, the kitchen's filing pair, the flags, the
 * portion and composition, the channels it is available on, and its default pack. The item's
 * *listing* — packs, service days, publication — is still edited on the recipe's Selling tab.
 */
export interface RecipeSoldAs {
    /** The catalogue item's id — a `MealId` for a meal, a `ProductId` for the packaged kinds. */
    readonly id: string;
    readonly itemType: RecipeSellerKind;
    readonly status: PublishableStatus;
    /** The item's own lock version — what `retireMeal` / `archiveProduct` must send. */
    readonly lockVersion: number;
    /** The kitchen's handle — `SAC-016`, `DRS-003` — or `null` before one was assigned. */
    readonly reference: string | null;
    readonly slug: string;
    readonly name: LocalisedText;
    readonly imagePlaceholderId: string;
    readonly kitchenCategory: string | null;
    readonly kitchenSubcategory: string | null;
    readonly isMarketPriced: boolean;
    readonly isAssorted: boolean;
    readonly dataQualityFlags: readonly string[];
    /** The portion sold, relative to one recipe serving. */
    readonly portionFactor: number;
    readonly composition: string | null;
    /** The channels the item is available on right now. */
    readonly channels: readonly SalesChannel[];
    readonly packCount: number;
    readonly defaultPack: RecipeSoldAsPack | null;
    /** Why selling it cannot lower stock (HA-45); empty when a sale can. */
    readonly stockBlockers?: readonly StockBlocker[] | undefined;
    /** `false` is not assessed for allergens, which puts it off sale. */
    readonly allergensAssessed?: boolean | undefined;
    /** A dish on sale with no published recipe. A warning: it stays on sale. */
    readonly onSaleWithoutRecipe?: boolean | undefined;
}

export interface RecipeAdminSummary {
    readonly id: RecipeId;
    /**
     * The kitchen's own photo of this record (BUG-14), served same-origin from
     * `/api/v1/media/photos/{id}`; `null` (or absent) shows the stock picture.
     */
    readonly photoUrl?: string | null | undefined;
    readonly meta: AdminEntityMeta;
    readonly name: LocalisedText;
    readonly slug: string;
    /**
     * The kitchen's own sequential handle — `RC-0001`, the recipe counterpart of an ingredient's
     * `ING-002`. Assigned on create and stable for the life of the record. `null` only on rows that
     * predate the series.
     */
    readonly reference: string | null;
    readonly kitchenId: KitchenId;
    /** The source sheet's own Kind wording ("Production", "Preparation"), verbatim. */
    readonly sourceKind: string | null;
    /**
     * How the kitchen files this formulation within its family — `cooking_sauce`, `marinade_prep`.
     *
     * Free text with a length bound and no enumeration, and deliberately so: the column carries no
     * CHECK constraint because a kitchen's own filing words are not a vocabulary a schema gets to
     * fix. The sauce and dressing routes offer the four the v6 sheets use; anything already in the
     * column survives being read and written back.
     */
    readonly recipeCategory: string | null;
    readonly currentVersionNumber: number;
    readonly versionCount: number;
    /**
     * The **current version's** state — the only field here that can say `review_required`.
     *
     * `meta.status` is derived from this. Both are on the shape because they answer different
     * questions: `meta.status` is "what lifecycle state is this record in", which every publishable
     * family has, and this is "which of a recipe's several versions did that come from".
     *
     * A recipe row itself only ever carries `active | archived`. Everything a kitchen thinks of as
     * a recipe's state belongs to a version, so a list built from the identity alone could not
     * render a quarantine at all: a recipe whose live version was under review read as `published`,
     * the review queue never listed one, and the Review stat card was permanently zero.
     */
    readonly currentVersionStatus: PublishableStatus;
    /**
     * The allergen classes that version declares.
     *
     * On the summary because the list's Allergens column is read forty times a day and used to
     * cost one `getRecipe` per visible row to fill — twenty-five extra requests a page for two
     * cells. Empty is a real answer and means the version declares none; it does not mean the
     * label is unknown.
     */
    readonly allergenCodes: readonly AllergenCode[];
    /**
     * How many raw-material lines the current version has. `0` is a real state: a placeholder
     * the book lists as "Not formulated" until somebody writes the formulation.
     */
    readonly lineCount: number;
    /**
     * The catalogue items this recipe is sold as, in slug order — empty for a preparation.
     *
     * Absent, not empty, when the caller cannot see the catalogue: the server leaves the key out
     * for a role without `catalogue.view_organisation`, and a client draws the row without its
     * Kind and On-sale columns rather than claiming the recipe sells nothing.
     */
    readonly soldAs?: readonly RecipeSoldAs[] | undefined;
    /**
     * The distinct kinds of those items, in the same order; when nothing sells the recipe, what it
     * is filed under, or `['preparation']` when nobody has said. A recipe sold as a meal and as a sauce lists both, and the `kind` filter matches
     * it under either — what the row prints is what the filter matches. Absent with `soldAs`.
     */
    readonly kinds?: readonly RecipeKind[] | undefined;
    /** What it is filed under while nothing sells it. `null` when nobody has said. */
    readonly filedKind?: RecipeSellerKind | null | undefined;
}

export interface RecipeAdmin extends RecipeAdminSummary {
    readonly description: LocalisedText;
    /**
     * How many days a batch of this recipe keeps; a batch's use-by date is its production date plus
     * this, computed when the batch is completed. `0` is "use the day it is made"; `null` is nobody
     * has said, and the cook enters the date by hand.
     *
     * The recipe's and not the version's — it is how the kitchen keeps the food, not what the food
     * is — so it is writable while the current version is published, and a correction never puts
     * the formulation back through review.
     */
    readonly shelfLifeDays: number | null;
    readonly currentVersion: RecipeVersionAdmin;
    /** Newest first. Summaries only — a version's lines are fetched by opening it. */
    readonly versions: readonly RecipeVersionSummary[];
}

export interface RecipeAdminFilter extends CursorPageRequest, OffsetPageRequest {
    readonly query?: string | undefined;
    readonly statuses?: readonly PublishableStatus[] | undefined;
    /**
     * Narrows to the rows whose allergen label carries one of these classes.
     *
     * The endpoint takes a single class, because that is the question a list column asks — its
     * menu is single-select. A caller passing several is asking for a union no endpoint here
     * expresses, and gets the first one rather than a silently page-local pass: a filter that
     * narrowed the loaded page would leave the count and every page after it describing the
     * unfiltered set.
     */
    readonly allergenCodes?: readonly AllergenCode[] | undefined;
    /** Only recipes whose current version needs re-derivation. */
    readonly staleOnly?: boolean | undefined;
    /**
     * Recipes sold as this kind — any seller of the kind matches, so a recipe sold as a meal and
     * as a sauce is listed under both. `preparation` narrows to recipes nothing sells. Refused
     * (403) for a caller without `catalogue.view_organisation`; a client never sends it for one.
     */
    readonly kind?: RecipeKind | undefined;
    /** Recipes with a seller in this publication state. Same permission rule as `kind`. */
    readonly sellingStatus?: PublishableStatus | undefined;
    /** The kitchen's own filing word on the recipe — `cooking_sauce`, `marination`. */
    readonly category?: string | undefined;
}

/**
 * CONFIDENTIAL — one costed line of the technical sheet, in the same order as
 * {@link RecipeVersionAdmin.lines}; a client renders designation, quantity and
 * unit from the version line and the money from here.
 */
export interface TechnicalSheetLineAdmin {
    readonly lineNumber: number;
    readonly ingredientId: IngredientId;
    /** CONFIDENTIAL — the sheet's U.P. column: cost of one usage unit. */
    readonly unitCost: CostAmount | null;
    /** CONFIDENTIAL — the sheet's T column, verbatim even where its arithmetic is wrong. */
    readonly lineCost: CostAmount | null;
    readonly comment: string | null;
}

/** CONFIDENTIAL — one basis of the sheet's cost block. */
export interface RecipeCostFigures {
    readonly totalInputCost: CostAmount;
    /** Total ÷ yield quantity, when the version states one. */
    readonly costPerYieldUnit: CostAmount | null;
    readonly costPerYieldUnitWithWaste: CostAmount | null;
    /** Total ÷ piece count, when the version counts pieces. */
    readonly costPerPiece: CostAmount | null;
    readonly costPerPieceWithWaste: CostAmount | null;
    readonly wastePercent: number;
    /** The sheet's own label claims a basis the yield cannot support. */
    readonly basisMismatch: boolean;
    readonly calculatedAt: IsoDateTime;
}

/** CONFIDENTIAL — one half of a live cost computation. */
export interface RecipeCostHalf {
    readonly total: CostAmount | null;
    readonly costPerYieldUnit: CostAmount | null;
    readonly costPerYieldUnitWithWaste: CostAmount | null;
    readonly wastePercent: number;
    /** Lines that contributed nothing, in line order. Non-empty means the half is incomplete. */
    readonly uncostedLineNumbers: readonly number[];
    readonly isComplete: boolean;
    /**
     * Each line's unit cost and line cost, in line order.
     *
     * What a line table draws beside its rows, priced on the same basis as the totals, so a row
     * and the total under it cannot disagree about what an ingredient costs.
     */
    readonly lines: readonly RecipeLineCost[];
}

/** CONFIDENTIAL: one line's figures, keyed by the line number the server assigned. */
export interface RecipeLineCost {
    readonly lineNumber: number;
    /**
     * What the line names, beside its number. A table matching these to rows somebody is still
     * editing needs both: after a row is removed, line 2 is a different ingredient until the next
     * answer lands, and a figure drawn beside the wrong row is worse than a dash.
     */
    readonly ingredientId: IngredientId;
    /** Null is an unpriced line. Never a zero: a zero is a measurement. */
    readonly unitCost: CostAmount | null;
    readonly lineCost: CostAmount | null;
    /**
     * What one unit cost the week before, on a draft preview: weekly average prices, so it is only
     * there for a line costed from one. `null` when there is no earlier week.
     */
    readonly previousUnitCost?: CostAmount | null | undefined;
    /**
     * Where a production line's cost came from on a draft preview; `null` on an uncosted line, on a
     * saved sheet and on packaging lines. `ingredient_fallback` on a preparation means its recipe
     * could not cost it, so its typed price was used.
     */
    readonly costSource?: RecipeLineCostSource | null | undefined;
    /** The recipe a `component_recipe` cost came from; `null` otherwise. */
    readonly sourceRecipe?: RecipeLineSourceRecipe | null | undefined;
}

export type RecipeLineCostSource =
    'weekly' | 'latest_purchase' | 'component_recipe' | 'ingredient_fallback' | 'quoted';

export interface RecipeLineSourceRecipe {
    readonly id: RecipeId;
    readonly name: LocalisedText;
}

/**
 * CONFIDENTIAL — this system's arithmetic over a version's lines as they stand.
 *
 * Two halves that are summed but never blended: the formulation's currency wins where they
 * disagree, and packaging reports itself uncosted rather than being converted, because there is no
 * exchange rate anywhere in this system.
 *
 * Packaging carries no per-piece figure, deliberately — it is divided by the recipe's own yield
 * rather than by its container count, so a "cost per piece of packaging" would be a number with no
 * question behind it.
 */
export interface RecipeComputedCost {
    readonly currency: CurrencyCode | null;
    readonly production: RecipeCostHalf & {
        readonly costPerPiece: CostAmount | null;
        readonly costPerPieceWithWaste: CostAmount | null;
    };
    readonly packaging: RecipeCostHalf;
    /** Production-with-waste plus packaging-with-waste; null unless both halves are complete. */
    readonly totalCostPerYieldUnit: CostAmount | null;
    /**
     * What one filled package costs, one entry per packaging line.
     *
     * The figure an operator sets a retail price against. Every line is here, including a cap that
     * holds nothing: its `cost` is null rather than the entry being dropped, so a screen can say
     * which item it could not cost instead of showing one package where two were drawn.
     */
    readonly packages: readonly RecipePackageCost[];
    /**
     * What each sold pack costs, one entry per pack the draft sent, keyed as it was sent. Absent or
     * empty on a saved sheet, which knows nothing of packs.
     */
    readonly packs?: readonly RecipePackCost[] | undefined;
}

/** CONFIDENTIAL — one packaging line's cost per filled package. */
export interface RecipePackageCost {
    readonly lineNumber: number;
    readonly ingredientId: IngredientId;
    /** Null for an item with no capacity, a capacity the yield unit cannot express, or an incomplete formulation. */
    readonly cost: CostAmount | null;
}

/** Where one formulation line's weekly estimate came from. */
export type WeeklyCostSource =
    | 'weekly'
    /** The newest priced receipt, until the ingredient's first weekly price is published. */
    | 'latest_purchase'
    | 'component_recipe'
    | 'ingredient_fallback'
    | 'none';

/**
 * CONFIDENTIAL — the provenance of one line's weekly estimate.
 *
 * The four sources are not interchangeable and a reader has to be able to tell them apart.
 * `component_recipe` is the one that matters most: the line names something the kitchen makes, so
 * the figure is that recipe's own cost per unit of what it produces — which is what stops a
 * dressing's olive oil being counted inside the dressing and again inside the salad.
 *
 * `none` means the line is uncosted and the total is withheld. It is never a zero: a free
 * ingredient and an unpriced one must not cost a recipe the same thing.
 */
export interface WeeklyCostLineSource {
    readonly lineNumber: number;
    readonly ingredientId: IngredientId;
    readonly source: WeeklyCostSource;
    readonly unitCost: CostAmount | null;
    /** The Monday this price took effect, `YYYY-MM-DD`; null on a typed or missing price. */
    readonly effectiveFrom: string | null;
    readonly sourceRecipeVersionId: RecipeVersionId | null;
    /** Whether the figure is an older week's, carried because this one could not be averaged. */
    readonly carriedForward: boolean;
}

/**
 * CONFIDENTIAL — what the version costs at the published weekly average of what was really paid.
 *
 * Beside {@link RecipeComputedCost}, never instead of it. One answers "what did we say this cost
 * when we costed it" and this answers "what does it cost at what we are actually paying now"; a
 * screen showing only one of the two has quietly told the reader that it is the cost.
 */
export interface RecipeWeeklyCost extends RecipeComputedCost {
    /** The publication these figures were read from; null means the standing prices. */
    readonly weeklyPricePublicationId: string | null;
    readonly hasCarriedForwardPrices: boolean;
    /** Ingredients with no published price behind them — the initial-price-entry list. */
    readonly ingredientsNeedingInitialPrice: readonly IngredientId[];
    /** Every line, including the ones that could not be costed. */
    readonly lineSources: readonly WeeklyCostLineSource[];
}

/**
 * CONFIDENTIAL — the technical sheet of one recipe version: the costed lines
 * and the latest snapshot per basis. `null` from the repository means the
 * caller lacks `recipe.view_costs_organisation`; a sheet with no costed lines
 * still arrives, with empty money.
 */
export interface TechnicalSheetAdmin {
    readonly versionId: RecipeVersionId;
    readonly currency: CurrencyCode | null;
    readonly currencyConflict: boolean;
    readonly lines: readonly TechnicalSheetLineAdmin[];
    readonly uncostedLineNumbers: readonly number[];
    /** The sheet's own figures, verbatim (`as_recorded`). */
    readonly asRecorded: RecipeCostFigures | null;
    /** This system's arithmetic over the same lines, as at the last snapshot (`recalculated`). */
    readonly recalculated: RecipeCostFigures | null;
    /**
     * The same arithmetic over the lines **as they stand now**, and the figure a sheet should lead
     * with.
     *
     * Both fields above are snapshots, and a snapshot is only written at publication or on an
     * explicit request. A version that has never been published has neither, and `as_recorded` is
     * written by the v6 importer alone — so a recipe a kitchen typed in by hand had no cost block at
     * all while the panel read `asRecorded` and nothing else.
     *
     * Null only on a formulation carrying more than one currency, which is the one case the live
     * computation refuses outright rather than blending at a rate this system does not have.
     */
    readonly computed: RecipeComputedCost | null;
    /**
     * The same formulation at this week's **published** prices — what the kitchen is actually
     * paying, rather than what the lines were frozen at.
     *
     * Always present, even when nothing could be costed: `lineSources` names the lines that have no
     * price, and `ingredientsNeedingInitialPrice` is what an "enter a price for these" prompt reads.
     */
    readonly weekly: RecipeWeeklyCost;
}

/**
 * The reference series a record is numbered in.
 *
 * `ING-` is the ingredient library's and `PKG-` the packaging filed in the same table. The others
 * are the recipe table's: the library, sauces, dressings and frozen meals are all recipes, read off
 * different sheets and quoted by different handles, so they number separately. A client names the
 * series; the number in it is always the server's.
 */
export type ReferenceSeries = 'ING-' | 'PKG-' | 'RC-' | 'SAC-' | 'DRS-' | 'DST-' | 'FRZ-';

/*
 * Where each series is counted, which is the table its existing handles are in: `ING-` among the
 * ingredients, `RC-` among the recipes, `SAC-` and `DRS-` among the catalogue items — the import
 * wrote forty-three sauces and nineteen dressings there, and on the ingredient twin it writes
 * beside each one. A series counted anywhere else would offer a handle a kitchen already has.
 */

export interface CreateRecipeRequest {
    readonly name: LocalisedText;
    readonly description: LocalisedText;
    /** See {@link RecipeAdminSummary.recipeCategory}. Omitted leaves it unfiled. */
    readonly recipeCategory?: string | undefined;
    readonly yieldQuantity: number;
    readonly yieldUnit: MeasureUnit;
    readonly yieldPieces?: number | undefined;
    readonly wastePercent?: number | undefined;
    /** Omitted leaves the column's own default, `0`. */
    readonly packagingWastePercent?: number | undefined;
    /** Trade list price per yield unit. Omitted leaves it unpriced. */
    readonly b2bPrice?: CostAmount | undefined;
    readonly b2cPrice?: CostAmount | undefined;
    /** See {@link RecipeAdmin.shelfLifeDays}. Omitted leaves it unset. */
    readonly shelfLifeDays?: number | undefined;
    /**
     * It is only used in other recipes: the server makes the recipe's own ingredient twin so they
     * can name it on a line. Leave it off for a sold recipe, whose listing brings the twin.
     */
    readonly producesIngredient?: boolean | undefined;
    /** See {@link RecipeAdminSummary.filedKind}. */
    readonly filedKind?: RecipeSellerKind | undefined;
}

export interface UpdateRecipeRequest extends LockedRequest {
    readonly name?: LocalisedText | undefined;
    readonly description?: LocalisedText | undefined;
    /** See {@link RecipeAdminSummary.recipeCategory}. `null` clears it. */
    readonly recipeCategory?: string | null | undefined;
    readonly yieldQuantity?: number | undefined;
    readonly yieldUnit?: MeasureUnit | undefined;
    readonly yieldPieces?: number | null | undefined;
    readonly wastePercent?: number | undefined;
    readonly packagingWastePercent?: number | undefined;
    /**
     * Trade list price per yield unit. `null` **clears** it, `undefined` leaves it alone — the same
     * three-way distinction the ingredient editor's prices draw, and the reason an emptied price box
     * removes a price rather than being read as "no opinion".
     */
    readonly b2bPrice?: CostAmount | null | undefined;
    readonly b2cPrice?: CostAmount | null | undefined;
    /**
     * See {@link RecipeAdmin.shelfLifeDays}. `null` clears it, `undefined` leaves it alone. Written on
     * the recipe, never the version, so a request carrying only this and the lock version is legal
     * against a published recipe.
     */
    readonly shelfLifeDays?: number | null | undefined;
    /** `true` gives a recipe with no ingredient twin its own. Never takes one away. */
    readonly producesIngredient?: boolean | undefined;
    readonly filedKind?: RecipeSellerKind | null | undefined;
}

/** A line as a caller writes it. Costs and names are derived server-side, never client-supplied. */
export interface RecipeLineInput {
    readonly ingredientId: IngredientId;
    readonly quantity: number;
    readonly unit: MeasureUnit;
    readonly sourceDesignation?: string | undefined;
    readonly isOptional?: boolean | undefined;
}

export interface SetRecipeLinesRequest extends LockedRequest {
    readonly lines: readonly RecipeLineInput[];
}

export interface RecipeStepInput {
    readonly instruction: LocalisedText;
    readonly minutes?: number | null | undefined;
    /** The id {@link KitchenAdminRepository.uploadRecipeStepPhoto} answered with. */
    readonly photoId?: string | null | undefined;
}

/** A step's photo, uploaded before the step that names it is saved. */
export interface RecipeStepPhoto {
    readonly id: string;
    readonly url: string;
}

export interface SetRecipeStepsRequest extends LockedRequest {
    /** Order in the array *is* the step order; the server assigns `index`. */
    readonly steps: readonly RecipeStepInput[];
}

export interface RecipeOutputInput {
    readonly ingredientId: IngredientId;
    readonly quantity: number;
    readonly unit: MeasureUnit;
    readonly isPrimary?: boolean | undefined;
}

export interface SetRecipeOutputsRequest extends LockedRequest {
    /** At most one may be primary; the server rejects a second with `validation.failed`. */
    readonly outputs: readonly RecipeOutputInput[];
}

/* ── the roll-up preview ─────────────────────────────────────────────────────────────────────── */

/**
 * The lines a caller wants figures for, before any of them is saved.
 *
 * A **query over a proposal**: it stores nothing, changes nothing, and can be called on every
 * keystroke of a line editor (debounced). `recipeId` is `null` while a brand-new recipe is being
 * composed, which is exactly when the preview is most useful.
 */
export interface RecipeRollupDraft {
    readonly recipeId: RecipeId | null;
    /** How many sold units the batch makes. `null` when the draft has not said — never defaulted to 1. */
    readonly servings: number | null;
    readonly serving?: Serving | undefined;
    readonly wastePercent?: number | undefined;
    readonly lines: readonly RecipeLineInput[];
    /** What the batch makes. Becomes the `per100g` basis when `yieldUnit` is a mass. */
    readonly yieldQuantity?: number | undefined;
    /** The unit `yieldQuantity` is stated in. Sent only alongside it. */
    readonly yieldUnit?: MeasureUnit | undefined;
    /** How many pieces the yield divides into — the cost block's divisor. */
    readonly yieldPieceCount?: number | undefined;
    /**
     * The consumables one batch eats, priced the same way a saved version's are.
     *
     * The endpoint has always accepted these; the client simply never sent them, so the preview's
     * cost block described a batch with no packaging in it while the editor's own Packaging tab sat
     * one click away with three rows on it.
     *
     * `fills_yield` and `per_container` quantities are computed server-side from the yield and the
     * item's capacity, exactly as a save computes them — which is why a draft may state a basis
     * without stating a number.
     */
    readonly packaging?: readonly RecipePackagingLineInput[] | undefined;
    /** Applied to the packaging half alone. The production coefficient is `wastePercent`. */
    readonly packagingWastePercent?: number | undefined;
    /** The packs the recipe is sold in, as the editor holds them — costed into `packs`. */
    readonly packs?: readonly RecipeRollupPack[] | undefined;
}

/** One allergen the draft would declare, and the lines that put it there. */
export interface AllergenSource {
    readonly allergenCode: AllergenCode;
    readonly containment: AllergenContainment;
    /** Every line responsible, so the editor can point at them rather than just naming the code. */
    readonly ingredientIds: readonly IngredientId[];
}

/** Something the roll-up could not do honestly. Never a silent zero. */
export interface RollupWarning {
    /** Stable code the UI translates, e.g. `rollup.missing_facts`. */
    readonly code: string;
    /** Server-authored sentence, used when the UI has no copy for the code yet. */
    readonly message: string;
    readonly ingredientIds: readonly IngredientId[];
}

export interface RecipeRollupPreview {
    /**
     * `null` when the server withheld the figures — one line it could not weigh, or one ingredient
     * with no usable reference facts. `warnings` names them. Never a partial total.
     */
    readonly perRecipe: NutritionFacts | null;
    /** `null` for `perRecipe`'s reasons, and when the draft never said how many servings it makes. */
    readonly perServing: NutritionFacts | null;
    /** `null` when the total mass is unknown, so a per-100 g comparison would be a guess. */
    readonly per100g: NutritionFacts | null;
    readonly allergenSources: readonly AllergenSource[];
    /** The diets every ingredient of the draft shares. */
    readonly dietClassifications: readonly IngredientDiet[];
    /** The draft's ingredients nobody has assessed for diets; each withholds every diet. */
    readonly ingredientsWithoutDiets: readonly IngredientId[];
    /** CONFIDENTIAL — summed line costs. `null` when any line has no recorded cost. */
    readonly estimatedCost: CostAmount | null;
    /**
     * CONFIDENTIAL — the full cost cascade over this draft, in the technical sheet's exact shape.
     *
     * The same service computes both, so a figure here and the same figure on a saved version's
     * sheet agree by construction rather than by two implementations being kept in step. That is
     * the point: the editor used to run its own cascade in JavaScript floats, priced from the
     * ingredient's *list* price where the server prices from the purchase price, and the two
     * quietly disagreed.
     *
     * `null` when the draft states no yield to divide by, or when the caller lacks
     * `recipe.view_costs_organisation`.
     */
    readonly computedCost: RecipeComputedCost | null;
    readonly warnings: readonly RollupWarning[];
}

/* ------------------------------------------------------------------------------------------------
 * Products
 * ---------------------------------------------------------------------------------------------- */

/** A pack a product is sold in. `code` is stable within the product and is what a price points at. */
export interface ProductPackVariant {
    readonly code: string;
    readonly label: LocalisedText;
    readonly netQuantity: number;
    readonly netUnit: MeasureUnit;
    /** Units inside the pack — a tray of twelve is `12`, a single bottle is `1`. */
    readonly unitsPerPack: number;
}

export interface ProductAdmin {
    readonly id: ProductId;
    /**
     * The kitchen's own photo of this record (BUG-14), served same-origin from
     * `/api/v1/media/photos/{id}`; `null` (or absent) shows the stock picture.
     */
    readonly photoUrl?: string | null | undefined;
    /** The photo of the recipe it is made from — what a menu tile shows when `photoUrl` is null. */
    readonly recipePhotoUrl?: string | null | undefined;
    readonly meta: AdminEntityMeta;
    /**
     * Which packaged kind this row is. Sauces and dressings share the product
     * shape wholesale — same packs, same pricing, same publication — and the
     * kitchen screens list each kind on its own page via
     * {@link ProductAdminFilter.itemType}.
     */
    readonly itemType: ProductItemType;
    /**
     * The kitchen's own handle — `SAC-001`, `DRS-019`, `RSL-055`.
     *
     * The v6 sheets number every row they publish, and the number is how a kitchen quotes one on a
     * phone. It comes from `source_ref`, the same column the ingredient library's `ING-002` lives
     * in; `null` on a row that predates the series or was typed in before one was assigned.
     */
    readonly reference: string | null;
    readonly name: LocalisedText;
    readonly description: LocalisedText;
    /**
     * The category's id, which is what `/catalogue/items` filters by.
     *
     * Carried beside the code rather than instead of it: the code is what a reader sees and what
     * the row groups by, the id is what the request needs, and a screen holding only one of the two
     * has to guess at the other. `null` on a row the catalogue never filed.
     */
    readonly categoryId: string | null;
    readonly categoryCode: string;
    /** The kitchen's own nested filing pair, transcribed from its sheets. */
    readonly kitchenCategory: string | null;
    readonly kitchenSubcategory: string | null;
    /** Coarse "Made From" transcription, kitchen-facing. */
    readonly composition: string | null;
    readonly kitchenId: KitchenId;
    /** True for goods priced at the day's market rate; such a product carries no confirmed price. */
    readonly isMarketPriced: boolean;
    /** True for a row that stands for a mixed selection rather than one article. */
    readonly isAssorted: boolean;
    /** A sale adds the kitchen's TVA rate on top of the pre-TVA price. Absent reads as off. */
    readonly tvaApplies?: boolean | undefined;
    readonly packVariants: readonly ProductPackVariant[];
    /**
     * How much of the produced ingredient one sold unit is (PROD1).
     *
     * There is no `sellsFromFinishedStock` beside it: a product, sauce, dressing
     * or frozen meal sells from finished stock as a property of what it is, so a
     * flag here would be a control that changes nothing. The net content is a
     * different matter — a frozen meal sold by weight off a shelf counted in
     * kilograms needs it, or every sale refuses with `no_net_content`.
     */
    readonly netContentQuantity: string | null;
    readonly netContentUnitId: string | null;
    readonly channelAvailability: readonly ChannelAvailability[];
    /** The recipe it is produced from, when it is produced rather than bought in. */
    readonly recipeId: RecipeId | null;
    readonly dietClassifications: readonly DietClassification[];
    /** Import findings the operator has not resolved, e.g. `dual_pack_single_price`. */
    readonly dataQualityFlags: readonly string[];
    /** Why selling it cannot lower stock (HA-45); empty when a sale can. */
    readonly stockBlockers?: readonly StockBlocker[] | undefined;
    /** `false` is not assessed for allergens, which puts it off sale. */
    readonly allergensAssessed?: boolean | undefined;
    /** A dish on sale with no published recipe. A warning: it stays on sale. */
    readonly onSaleWithoutRecipe?: boolean | undefined;
    /**
     * The photograph id, resolved by `EntityImage` — the stored one when a kitchen set it,
     * otherwise `<item_type>-<slug>`, the same id the storefront derives. Most products have no
     * photograph and draw the generated pattern; the imported dishes, which are product rows,
     * resolve to their own under `meals/`.
     */
    readonly imagePlaceholderId: string;
}

export interface ProductAdminFilter extends CursorPageRequest, OffsetPageRequest {
    readonly query?: string | undefined;
    readonly statuses?: readonly PublishableStatus[] | undefined;
    readonly categoryCode?: string | undefined;
    /**
     * The category the endpoint narrows by, as its id.
     *
     * `product_category_id` is what `/catalogue/items` takes, and it is an id rather than a code -
     * so a screen that knows only the code cannot ask the server, which is why this list filtered
     * the loaded page for a long time and reported a count for the whole collection while doing it.
     * The id travels on the row (`ProductAdmin.categoryId`), so the picker builds its values and
     * their ids from the same read.
     */
    readonly categoryId?: string | undefined;
    readonly channels?: readonly SalesChannel[] | undefined;
    /** Which packaged kind to list. Defaults to `product`. */
    readonly itemType?: ProductItemType | undefined;
    /**
     * `true` lists only the items no recipe sells (HA-44) — the imported listings the recipe book
     * has no row for, so they can be found and given a formulation.
     */
    readonly withoutRecipe?: boolean | undefined;
}

export interface CreateProductRequest {
    /** Defaults to `product`; the sauces and dressings screens pass their own. */
    readonly itemType?: ProductItemType | undefined;
    readonly name: LocalisedText;
    readonly description: LocalisedText;
    readonly categoryCode: string;
    /**
     * The category's id, which is what the server files an item under (HA-31). The code alone
     * named nothing the write could send, so a picked category was dropped. `null` is
     * "uncategorized".
     */
    readonly categoryId?: string | null | undefined;
    readonly recipeId?: RecipeId | undefined;
    readonly isMarketPriced?: boolean | undefined;
    readonly isAssorted?: boolean | undefined;
    /** Charge the kitchen's TVA on top of the price. Omit to leave it alone. */
    readonly tvaApplies?: boolean | undefined;
    readonly netContentQuantity?: number | null | undefined;
    readonly netContentUnitId?: string | null | undefined;
    readonly packVariants?: readonly ProductPackVariant[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
}

export interface UpdateProductRequest extends LockedRequest {
    readonly name?: LocalisedText | undefined;
    readonly description?: LocalisedText | undefined;
    readonly categoryCode?: string | undefined;
    /** As on {@link CreateProductRequest.categoryId}; omit to leave the category alone. */
    readonly categoryId?: string | null | undefined;
    readonly recipeId?: RecipeId | null | undefined;
    readonly isMarketPriced?: boolean | undefined;
    readonly isAssorted?: boolean | undefined;
    /** Charge the kitchen's TVA on top of the price. Omit to leave it alone. */
    readonly tvaApplies?: boolean | undefined;
    readonly netContentQuantity?: number | null | undefined;
    readonly netContentUnitId?: string | null | undefined;
    readonly packVariants?: readonly ProductPackVariant[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
}

export interface SetChannelAvailabilityRequest extends LockedRequest {
    readonly availability: readonly ChannelAvailability[];
}

/* ------------------------------------------------------------------------------------------------
 * B2B / B2C weight and price
 * ---------------------------------------------------------------------------------------------- */

/** The two channels an article is priced on, as the v6 sheet states them. */
export type TradeChannel = 'b2b' | 'b2c';

/**
 * One channel's side of an article's offer: the pack it sells (its `b2b` or `b2c` pack variant) and
 * that pack's standing price on the list the channel quotes from. `amountMinor` is `null` while the
 * pack is not priced.
 */
export interface ItemChannelOffer {
    readonly salesChannelId: string;
    readonly priceListId: PriceListId;
    readonly currency: CurrencyCode;
    readonly pack: PackSize | null;
    readonly amountMinor: number | null;
}

/**
 * An article's B2B and B2C weight and price. A channel is `null` when the kitchen has no such
 * channel with an active price list, so there is nowhere to write the price.
 */
export interface ItemChannelPrices {
    readonly lockVersion: number;
    readonly b2b: ItemChannelOffer | null;
    readonly b2c: ItemChannelOffer | null;
}

export interface SetItemChannelOffer {
    readonly quantity: number;
    readonly unit: MeasureUnit;
    /** `null` keeps the pack and withdraws its price. */
    readonly amountMinor: number | null;
}

/**
 * Only the channels being changed. Absent is untouched; `null` stops selling on that channel (its
 * price closes, the pack keeps its weight). `lockVersion` is the **item's**.
 */
export interface SetItemChannelPricesRequest extends LockedRequest {
    readonly b2b?: SetItemChannelOffer | null | undefined;
    readonly b2c?: SetItemChannelOffer | null | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * Packs & prices — a cooked item's packs, what each is made of, and where it sells
 * ---------------------------------------------------------------------------------------------- */

/** The places a pack sells. Each has a price of its own. */
export type PackPlace = 'home' | 'business' | 'counter';

/** A place that carries a price — the web shop (`home`) or the B2B channel (`business`). */
export interface ItemPackPlace {
    readonly salesChannelId: string;
    readonly priceListId: PriceListId;
    readonly currency: CurrencyCode;
    /** Whether the item is offered there today. */
    readonly offered: boolean;
}

/**
 * The order desk. Its prices are kept on a list of its own; `followsHome` says it also reads the
 * Marketplace's, so a pack with no counter price charges the Marketplace's there.
 */
export interface ItemPackCounter {
    readonly salesChannelId: string;
    readonly offered: boolean;
    readonly followsHome: boolean;
    /** What the desk charges in; `null` while it has nothing to read a price from. */
    readonly currency: CurrencyCode | null;
    /** The first list the desk reads. */
    readonly priceListName: string | null;
}

export interface ItemPackPrice {
    readonly amountMinor: number;
    /** The item's pack-less price, standing in until the pack is saved with its own. */
    readonly inherited: boolean;
}

/** One packaging item a pack is made of. At most one per pack is the container. */
export interface ItemPackComponent {
    readonly ingredientId: IngredientId;
    readonly quantity: number;
    readonly isContainer: boolean;
}

export interface ItemPack {
    /** The pack's variant id. */
    readonly id: string;
    readonly code: string;
    readonly name: LocalisedText | null;
    readonly isDefault: boolean;
    /** What one pack holds. */
    readonly fill: { readonly quantity: number; readonly unit: MeasureUnit };
    /** Empty for a pack nobody has given a container yet. */
    readonly components: readonly ItemPackComponent[];
    readonly prices: {
        readonly home: ItemPackPrice | null;
        readonly business: ItemPackPrice | null;
        /** `inherited`: no counter price yet, so the desk charges the Marketplace's. */
        readonly counter: ItemPackPrice | null;
    };
    /**
     * The margin each price is worked out from, in percent; `null` is a fixed price. The server
     * writes the price again whenever the cost moves. Beside a `null` price it waits for a cost.
     */
    readonly margins: {
        readonly home: number | null;
        readonly business: number | null;
        readonly counter: number | null;
    };
    /** Where this pack is offered today. */
    readonly sellsIn: readonly PackPlace[];
}

/** An item's packs. A place is `null` when the kitchen has nowhere to sell there. */
export interface ItemPacks {
    /** The **item's** lock version. */
    readonly lockVersion: number;
    readonly places: {
        readonly home: ItemPackPlace | null;
        readonly business: ItemPackPlace | null;
        readonly counter: ItemPackCounter | null;
    };
    /** Every active pack, default first. */
    readonly packs: readonly ItemPack[];
}

export interface SetItemPack {
    /** An existing pack, or absent to create one. */
    readonly id?: string | undefined;
    readonly fill: { readonly quantity: number; readonly unit: MeasureUnit };
    readonly components: readonly ItemPackComponent[];
    /** Minor units; `null` is not sold there. */
    readonly prices: {
        readonly home: number | null;
        readonly business: number | null;
        readonly counter: number | null;
    };
    /** Percent; `null` or absent is a fixed price. */
    readonly margins?:
        | {
              readonly home: number | null;
              readonly business: number | null;
              readonly counter: number | null;
          }
        | undefined;
    /** Absent sells in every ticked place. */
    readonly sellsIn?: readonly PackPlace[] | undefined;
}

/** The complete set: an active pack left out is archived. `lockVersion` is the item's. */
export interface SetItemPacksRequest extends LockedRequest {
    readonly places: {
        readonly home: boolean;
        readonly business: boolean;
        readonly counter: boolean;
    };
    readonly packs: readonly SetItemPack[];
}

/** A pack as the editor holds it, sent with the roll-up draft to be costed under `key`. */
export interface RecipeRollupPack {
    readonly key: string;
    readonly fillQuantity: number;
    readonly fillUnit: MeasureUnit;
    readonly components: readonly ItemPackComponent[];
}

export type PackCostWithheldReason =
    | 'production_incomplete'
    | 'no_yield'
    | 'no_piece_count'
    | 'unit_unsupported'
    | 'packaging_unknown'
    | 'packaging_unpriced';

/** CONFIDENTIAL — what one sold pack costs, or the reason it cannot be said. */
export interface RecipePackCost {
    readonly key: string;
    readonly contents: CostAmount | null;
    readonly packaging: CostAmount | null;
    readonly cost: CostAmount | null;
    readonly withheldReason: PackCostWithheldReason | null;
    /** Something in it has no price and counts as zero, so the pack really costs more. */
    readonly hasMissingPrices?: boolean | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * Price lists
 * ---------------------------------------------------------------------------------------------- */

/**
 * Why a price is what it is.
 *
 * `placeholder` exists because the source material has plans with no numbers at all, and the
 * programme's rule is that a fabricated price never reaches a public surface (plan §2.4). A
 * placeholder entry carries `amountMinor: null` and is excluded from every consumer projection.
 * `market_priced` is the same absence for a different reason: the price is the day's market rate.
 */
export const PRICE_STATUSES = ['confirmed', 'placeholder', 'market_priced'] as const;
export type PriceStatus = (typeof PRICE_STATUSES)[number];

export interface PriceListEntry {
    readonly item: CatalogueItemRef;
    readonly priceStatus: PriceStatus;
    /**
     * Minor units of the list's currency — prices stay integers (plan §4.4). `null` unless the
     * status is `confirmed`; see {@link isPriceEntryConsistent}.
     */
    readonly amountMinor: number | null;
    /** `YYYY-MM-DD`. Effective-dated: a new entry supersedes rather than overwrites. */
    readonly effectiveFrom: string;
    readonly effectiveUntil: string | null;
    readonly note: string | null;
}

/**
 * The `CHECK` the migration enforces, expressed once so the mock, the editor and the future mapper
 * cannot disagree about it: **a confirmed price has an amount, and nothing else does.**
 */
export function isPriceEntryConsistent(entry: PriceListEntry): boolean {
    return entry.priceStatus === 'confirmed'
        ? entry.amountMinor !== null
        : entry.amountMinor === null;
}

export interface PriceListAdmin {
    readonly id: PriceListId;
    readonly meta: AdminEntityMeta;
    readonly name: LocalisedText;
    /** One currency per list; no entry may quote another (plan §4.4). */
    readonly currency: CurrencyCode;
    readonly kitchenId: KitchenId;
    /** Channels the list applies to. A B2B list never reaches a consumer surface. */
    readonly channels: readonly SalesChannel[];
    readonly entries: readonly PriceListEntry[];
}

export interface PriceListAdminFilter extends CursorPageRequest, OffsetPageRequest {
    readonly query?: string | undefined;
    readonly statuses?: readonly PublishableStatus[] | undefined;
    readonly channels?: readonly SalesChannel[] | undefined;
    readonly currency?: CurrencyCode | undefined;
    /**
     * The index alone: `entries` come back empty, and `channels` as the list's scope implies,
     * instead of one full read per list.
     * For a caller that needs only the lists — the review badge, which every kitchen page draws.
     */
    readonly withoutEntries?: boolean | undefined;
}

/** The price-list screen's Lens figures, counted by the index rather than over every list. */
export interface PriceListFigures {
    /** Per status over the search, the status filter aside. Archived lists count as `retired`. */
    readonly statusCounts: Readonly<Record<PublishableStatus, number>>;
    /** Lists in the filtered set with no confirmed price. */
    readonly unpricedCount: number;
    /** Lists in the filtered set on a contract-private channel. */
    readonly agreementCount: number;
}

export interface PriceListPage extends CursorPage<PriceListAdmin> {
    /** Sent by the index with every page; absent from a stub that does not count. */
    readonly figures?: PriceListFigures | undefined;
}

export interface SetPriceListEntriesRequest extends LockedRequest {
    readonly entries: readonly PriceListEntry[];
}

/* ------------------------------------------------------------------------------------------------
 * Meals
 * ---------------------------------------------------------------------------------------------- */

export interface MealAvailabilityDay {
    /** `YYYY-MM-DD`. */
    readonly date: string;
    readonly isAvailable: boolean;
    /** Remaining portions, when the kitchen tracks them. `null` when it does not. */
    readonly remaining: number | null;
    /** `HH:mm`, branch-local. `null` inherits the branch's cut-off for that weekday. */
    readonly orderCutOffAt: string | null;
}

/**
 * Where a sellable comes from: this kitchen's own production, a supplier, or both.
 *
 * It is the first of the two preconditions on selling from finished stock — a
 * kitchen cannot deduct a shelf of something it does not make — which is why the
 * meal editor can set it at all. Before PROD1 it reached no screen in the
 * application and could only be set through the API.
 */
export const PRODUCTION_MODES = ['production', 'supplier', 'both'] as const;
export type ProductionMode = (typeof PRODUCTION_MODES)[number];

export interface MealAdmin {
    readonly id: MealId;
    /** A sale adds the kitchen's TVA rate on top of the pre-TVA price. Absent reads as off. */
    readonly tvaApplies?: boolean | undefined;
    /**
     * The kitchen's own photo of this record (BUG-14), served same-origin from
     * `/api/v1/media/photos/{id}`; `null` (or absent) shows the stock picture.
     */
    readonly photoUrl?: string | null | undefined;
    /** The photo of the recipe it is made from — what a menu tile shows when `photoUrl` is null. */
    readonly recipePhotoUrl?: string | null | undefined;
    readonly meta: AdminEntityMeta;
    readonly name: LocalisedText;
    readonly description: LocalisedText;
    /** The kitchen's own nested filing pair, transcribed from its sheets. */
    readonly kitchenCategory: string | null;
    readonly kitchenSubcategory: string | null;
    /** Coarse "Made From" transcription, kitchen-facing. */
    readonly composition: string | null;
    readonly kitchenId: KitchenId;
    /** The recipe *version* the meal's figures were computed from. Both `null` for a bought-in meal. */
    readonly recipeId: RecipeId | null;
    readonly recipeVersionId: RecipeVersionId | null;
    /** The portion sold, relative to one recipe serving. */
    readonly portionFactor: number;
    /**
     * What this kitchen does about the meal, and what a sale of it deducts (PROD1).
     *
     * `productionMode` and `ingredientId` are the two preconditions behind
     * `sellsFromFinishedStock`: the server refuses the flag unless the kitchen
     * *produces* the meal and the ingredient it names is one a published recipe
     * version outputs. They are carried here so the editor can say which one is
     * missing instead of discovering it from a refusal.
     */
    readonly productionMode: ProductionMode | null;
    readonly ingredientId: string | null;
    /**
     * Made in advance: a sale draws the finished shelf rather than exploding the
     * recipe. The **stored** flag, not the derived behaviour — a frozen meal
     * sells that way by type and still reads false here, and writing the type's
     * own behaviour back as an explicit choice is exactly the confusion the
     * distinction exists to prevent.
     */
    readonly sellsFromFinishedStock: boolean;
    /**
     * How much of the produced ingredient one sold unit is — a 350 g pack off a
     * shelf counted in kilograms. A fixed-scale decimal string, so four places
     * survive the round trip.
     *
     * Required in practice wherever the shelf is weighed: a mass or volume shelf
     * with no net content refuses every sale with `no_net_content` rather than
     * guessing. A shelf counted in pieces needs none.
     */
    readonly netContentQuantity: string | null;
    readonly netContentUnitId: string | null;
    readonly mealTypes: readonly MealType[];
    readonly dietClassifications: readonly DietClassification[];
    /** Frozen at publication from the recipe version's declaration; never edited here directly. */
    readonly allergens: readonly AllergenCode[];
    readonly channelAvailability: readonly ChannelAvailability[];
    readonly availability: readonly MealAvailabilityDay[];
    readonly imagePlaceholderId: string;
    /** Why selling it cannot lower stock (HA-45); empty when a sale can. */
    readonly stockBlockers?: readonly StockBlocker[] | undefined;
    /** `false` is not assessed for allergens, which puts it off sale. */
    readonly allergensAssessed?: boolean | undefined;
    /** A dish on sale with no published recipe. A warning: it stays on sale. */
    readonly onSaleWithoutRecipe?: boolean | undefined;
    /**
     * CONFIDENTIAL — gross margin against the recipe's cost per serving at the current confirmed
     * price, whole percent. `null` when either side of that sum is missing, which is honest: a
     * margin over a placeholder price is a fiction.
     */
    readonly marginPercent: number | null;
}

export interface MealAdminFilter extends CursorPageRequest, OffsetPageRequest {
    readonly query?: string | undefined;
    readonly statuses?: readonly PublishableStatus[] | undefined;
    readonly kitchenId?: KitchenId | undefined;
    readonly mealTypes?: readonly MealType[] | undefined;
    /**
     * Narrows to the rows whose allergen label carries one of these classes.
     *
     * The endpoint takes a single class, because that is the question a list column asks — its
     * menu is single-select. A caller passing several is asking for a union no endpoint here
     * expresses, and gets the first one rather than a silently page-local pass: a filter that
     * narrowed the loaded page would leave the count and every page after it describing the
     * unfiltered set.
     */
    readonly allergenCodes?: readonly AllergenCode[] | undefined;
    /** See `ProductAdminFilter.categoryId` — meals are catalogue items and take the same param. */
    readonly categoryId?: string | undefined;
    /**
     * `true` lists only the items no recipe sells (HA-44) — the imported listings the recipe book
     * has no row for, so they can be found and given a formulation.
     */
    readonly withoutRecipe?: boolean | undefined;
}

export interface CreateMealRequest {
    readonly name: LocalisedText;
    readonly description: LocalisedText;
    readonly recipeId?: RecipeId | undefined;
    readonly portionFactor?: number | undefined;
    readonly productionMode?: ProductionMode | null | undefined;
    readonly ingredientId?: string | null | undefined;
    readonly sellsFromFinishedStock?: boolean | undefined;
    readonly netContentQuantity?: number | null | undefined;
    readonly netContentUnitId?: string | null | undefined;
    readonly mealTypes?: readonly MealType[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
}

export interface UpdateMealRequest extends LockedRequest {
    readonly name?: LocalisedText | undefined;
    readonly description?: LocalisedText | undefined;
    readonly recipeId?: RecipeId | null | undefined;
    readonly portionFactor?: number | undefined;
    readonly productionMode?: ProductionMode | null | undefined;
    readonly ingredientId?: string | null | undefined;
    readonly sellsFromFinishedStock?: boolean | undefined;
    readonly netContentQuantity?: number | null | undefined;
    readonly netContentUnitId?: string | null | undefined;
    readonly mealTypes?: readonly MealType[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    /** Charge the kitchen's TVA on top of the price. Omit to leave it alone. */
    readonly tvaApplies?: boolean | undefined;
}

export interface SetMealAvailabilityRequest extends LockedRequest {
    readonly days: readonly MealAvailabilityDay[];
}

/* ------------------------------------------------------------------------------------------------
 * Subscription plans
 * ---------------------------------------------------------------------------------------------- */

/**
 * How long a plan runs (plan §4.3).
 *
 * Replaces the consumer contract's `1w | 2w | 4w | 12w` union, which cannot represent the source
 * material's 5-, 20-, 40- and 60-day commitments, and replaces the earlier zero-day sentinel for a
 * single delivery. `one_off` carries no day count; `fixed_days` carries a positive one. The
 * database `CHECK` says exactly that, and so does {@link isPlanDurationConsistent}.
 */
export const PLAN_DURATION_KINDS = ['one_off', 'fixed_days'] as const;
export type PlanDurationKind = (typeof PLAN_DURATION_KINDS)[number];

export interface PlanDurationAdmin {
    readonly kind: PlanDurationKind;
    /** Whole days for `fixed_days`; `null` for `one_off`. */
    readonly days: number | null;
    /** Whole percent off, or `null` when no discount has been decided yet. Never `0` as a stand-in. */
    readonly discountPercent: number | null;
}

export function isPlanDurationConsistent(duration: PlanDurationAdmin): boolean {
    return duration.kind === 'one_off'
        ? duration.days === null
        : duration.days !== null && duration.days > 0;
}

export interface PlanVariantAdmin {
    readonly id: PlanVariantId;
    readonly name: LocalisedText;
    /** Advertised energy band, kcal per day. */
    readonly energyBand: { readonly min: number; readonly max: number };
    readonly mealsPerDay: number;
    readonly snacksPerDay: number;
    readonly isActive: boolean;
}

/**
 * A meal-combination option — the source material's "Standard / Premium × meals per day" matrix.
 *
 * Keyed by a kitchen-set `code` rather than an identifier: combinations are a small, hand-authored
 * matrix that is replaced wholesale, and an identifier per cell would be bookkeeping nobody reads.
 */
export interface PlanCombination {
    readonly code: string;
    readonly label: LocalisedText;
    readonly mealsPerDay: number;
    readonly snacksPerDay: number;
    readonly isAvailable: boolean;
}

export interface PlanAdmin {
    readonly id: SubscriptionPlanId;
    readonly meta: AdminEntityMeta;
    readonly name: LocalisedText;
    readonly summary: LocalisedText;
    readonly description: LocalisedText;
    readonly kitchenId: KitchenId;
    readonly categorySlugs: readonly string[];
    readonly dietClassifications: readonly DietClassification[];
    readonly variants: readonly PlanVariantAdmin[];
    readonly durations: readonly PlanDurationAdmin[];
    readonly combinations: readonly PlanCombination[];
    /** Hours before a delivery that a skip or a pause is still accepted. The source rule is 24. */
    readonly changeCutOffHours: number;
    /** Weekdays (1 Monday … 7 Sunday) the plan can be delivered on. */
    readonly deliveryWeekdays: readonly number[];
    /** A sale adds the kitchen's TVA rate on top of the pre-TVA price. Absent reads as off. */
    readonly tvaApplies?: boolean | undefined;
}

export interface PlanAdminFilter extends CursorPageRequest, OffsetPageRequest {
    readonly query?: string | undefined;
    readonly statuses?: readonly PublishableStatus[] | undefined;
    readonly kitchenId?: KitchenId | undefined;
    /**
     * Read each row's configurations and durations as well. The catalogue index carries neither,
     * so without it every row's `variants`, `durations` and `combinations` are empty — fine for a
     * count, wrong for a list that shows them.
     */
    readonly withMatrix?: boolean | undefined;
}

export interface CreatePlanRequest {
    readonly name: LocalisedText;
    readonly summary: LocalisedText;
    readonly description: LocalisedText;
    readonly categorySlugs?: readonly string[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    readonly changeCutOffHours?: number | undefined;
    readonly deliveryWeekdays?: readonly number[] | undefined;
    /** Charge the kitchen's TVA on top of the day price. */
    readonly tvaApplies?: boolean | undefined;
}

export interface UpdatePlanRequest extends LockedRequest {
    /** Charge the kitchen's TVA on top of the day price. Running subscriptions follow, and each subscriber is told. */
    readonly tvaApplies?: boolean | undefined;
    readonly name?: LocalisedText | undefined;
    readonly summary?: LocalisedText | undefined;
    readonly description?: LocalisedText | undefined;
    readonly categorySlugs?: readonly string[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    readonly changeCutOffHours?: number | undefined;
    readonly deliveryWeekdays?: readonly number[] | undefined;
}

/** A variant as a caller writes it. `id` is `null` for one being added. */
export interface PlanVariantInput {
    readonly id: PlanVariantId | null;
    readonly name: LocalisedText;
    readonly energyBand: { readonly min: number; readonly max: number };
    readonly mealsPerDay: number;
    readonly snacksPerDay: number;
    readonly isActive?: boolean | undefined;
}

export interface SetPlanVariantsRequest extends LockedRequest {
    readonly variants: readonly PlanVariantInput[];
}

export interface SetPlanDurationsRequest extends LockedRequest {
    readonly durations: readonly PlanDurationAdmin[];
}

export interface SetPlanCombinationsRequest extends LockedRequest {
    readonly combinations: readonly PlanCombination[];
}

/* ------------------------------------------------------------------------------------------------
 * Delivery zones, windows and branch operating data
 * ---------------------------------------------------------------------------------------------- */

export interface DeliveryWindow {
    readonly id: DeliveryWindowId;
    /** Fixed at creation (≤ 30 characters); what a slot is chosen and refused by on the wire. */
    readonly code: string;
    readonly label: LocalisedText;
    /**
     * ISO weekdays the window runs on, 1 Monday … 7 Sunday.
     *
     * A list rather than one row per day: "Morning, 08:00–11:00, Monday to Friday" is one rule a
     * person maintains, and splitting it into five rows makes an inconsistent Wednesday possible.
     */
    readonly weekdays: readonly number[];
    /** `HH:mm`, branch-local. */
    readonly startsAt: string;
    readonly endsAt: string;
    /** Deliveries the window can take, when the kitchen caps it. `null` for uncapped. */
    readonly capacity: number | null;
    readonly isActive: boolean;
    /**
     * When the window was archived, or `null`. An archived window is inactive, in no zone, cannot be
     * changed, and is left off the kitchen's list; it is still served so past orders can name it.
     */
    readonly archivedAt: string | null;
    /** The zones that offer this window. A window in no zone is offered nowhere. */
    readonly zoneIds: readonly DeliveryZoneId[];
}

export interface DeliveryZoneAdmin {
    readonly id: DeliveryZoneId;
    readonly meta: AdminEntityMeta;
    readonly name: LocalisedText;
    readonly kitchenId: KitchenId;
    /** Branches that serve the zone. */
    readonly branchIds: readonly KitchenBranchId[];
    /** Gazetteer rows the zone covers — resolved, so a screen need not fetch them separately. */
    readonly areas: readonly ServiceArea[];
    /** Set on the list, which carries the counts and leaves `areas` empty. */
    readonly areaCount?: number | undefined;
    readonly inactiveAreaCount?: number | undefined;
    readonly deliveryFeeMinor: number | null;
    readonly minimumOrderMinor: number | null;
    readonly currency: CurrencyCode;
    readonly estimatedMinutes: number | null;
    /**
     * The kitchen windows this zone offers, in window display order (inactive ones included). The
     * windows themselves are kitchen-wide records — `listDeliveryWindows` — and a zone only chooses
     * among them.
     */
    readonly windowIds: readonly DeliveryWindowId[];
}

export interface DeliveryZoneAdminFilter extends CursorPageRequest, OffsetPageRequest {
    readonly query?: string | undefined;
    readonly statuses?: readonly PublishableStatus[] | undefined;
    readonly branchId?: KitchenBranchId | undefined;
}

export interface CreateDeliveryZoneRequest {
    readonly name: LocalisedText;
    readonly currency: CurrencyCode;
    readonly branchIds?: readonly KitchenBranchId[] | undefined;
    readonly deliveryFeeMinor?: number | null | undefined;
    readonly minimumOrderMinor?: number | null | undefined;
    readonly estimatedMinutes?: number | null | undefined;
}

export interface UpdateDeliveryZoneRequest extends LockedRequest {
    readonly name?: LocalisedText | undefined;
    readonly branchIds?: readonly KitchenBranchId[] | undefined;
    readonly deliveryFeeMinor?: number | null | undefined;
    readonly minimumOrderMinor?: number | null | undefined;
    readonly estimatedMinutes?: number | null | undefined;
}

export interface SetZoneAreasRequest extends LockedRequest {
    readonly serviceAreaIds: readonly ServiceAreaId[];
}

/** A new kitchen window. The server-side code is derived from the English name. */
export interface CreateDeliveryWindowRequest {
    readonly label: LocalisedText;
    readonly weekdays: readonly number[];
    readonly startsAt: string;
    readonly endsAt: string;
    readonly isActive?: boolean | undefined;
}

/** A window's editable fields. No lock version: window rows carry none. Code is immutable. */
export type UpdateDeliveryWindowRequest = Partial<CreateDeliveryWindowRequest>;

/** The whole set of windows a zone offers. Empty is a zone that offers no slot. */
export interface SetZoneWindowsRequest extends LockedRequest {
    readonly windowIds: readonly DeliveryWindowId[];
}

/**
 * One weekday of a branch's trading pattern (K1.7 — the gap the architectural review exposed).
 *
 * **All three `null` means closed.** A closed day is a row, not an absent one: a week with four
 * rows leaves "is Friday closed, or has nobody filled it in?" unanswerable, and an order cut-off
 * is exactly the kind of rule that must not be inferred from silence.
 */
export interface BranchOperatingDay {
    /** ISO weekday, 1 Monday … 7 Sunday. Exactly seven rows, always. */
    readonly weekday: number;
    /** `HH:mm`, branch-local. */
    readonly opensAt: string | null;
    readonly closesAt: string | null;
    /** Last time a same-day order is accepted. */
    readonly orderCutOffAt: string | null;
}

/**
 * A branch's operating data.
 *
 * Carries {@link AdminRecordMeta} rather than {@link AdminEntityMeta}: opening hours are an
 * operational setting, not a publishable record, and giving them a `draft` state would invent a
 * lifecycle the branch does not have.
 */
export interface BranchOperating {
    readonly branchId: KitchenBranchId;
    readonly meta: AdminRecordMeta;
    /** IANA zone the times are read in, e.g. `Asia/Beirut`. */
    readonly timeZone: string;
    readonly days: readonly BranchOperatingDay[];
}

export interface SetBranchOperatingRequest extends LockedRequest {
    readonly timeZone?: string | undefined;
    /** All seven weekdays, or the server rejects with `validation.failed`. */
    readonly days: readonly BranchOperatingDay[];
}

/* ------------------------------------------------------------------------------------------------
 * The repository
 * ---------------------------------------------------------------------------------------------- */

/**
 * Everything the kitchen workspace can read and write.
 *
 * Organisation- and branch-scoped by the middleware chain: every method here is reached with an
 * organisation context, and a row belonging to another kitchen answers `resource.not_found` rather
 * than `authz.permission_denied` — a tenant must not be able to probe for the existence of another
 * tenant's rows.
 */
export interface KitchenAdminRepository {
    searchAllergenReferences(
        request: AllergenReferenceSearchRequest,
    ): Promise<AllergenReferenceSearchResult>;
    importIngredientAllergenReference(
        ingredientId: IngredientId,
        request: ImportIngredientAllergenReferenceRequest,
    ): Promise<IngredientAdmin>;
    searchNutritionReferences(query: string): Promise<readonly NutritionReferenceCandidate[]>;
    assistIngredient(nameEn: string): Promise<IngredientAssistSuggestion>;
    /** The words of a recipe from its English name, and the recipes already named so. Writes nothing. */
    assistRecipe(request: RecipeAssistRequest): Promise<RecipeAssistSuggestion>;
    /** The ingredient lines in a pasted recipe. Writes nothing; `null` when it did not answer. */
    readRecipeText(text: string): Promise<readonly RecipeTextLine[] | null>;
    /**
     * Each step in the language it is missing, in the order sent; `null` for one it could not
     * write, and for the whole when it did not answer. Writes nothing.
     */
    translateRecipeSteps(
        steps: readonly RecipeStepToTranslate[],
    ): Promise<readonly (string | null)[] | null>;
    /** What share of a batch each ingredient usually is, over the published recipes. */
    listRecipeUsualShares(): Promise<readonly RecipeUsualShare[]>;
    /** The assistant's diets for a saved ingredient. Writes nothing; `null` when it did not answer. */
    assistIngredientDiets(ingredientId: IngredientId): Promise<readonly IngredientDiet[] | null>;
    confirmIngredientAllergens(
        ingredientId: IngredientId,
        request: ConfirmIngredientAllergensRequest,
    ): Promise<IngredientAdmin>;
    /* ── platform reference (read-only) ─────────────────────────────────────────────────────── */

    /**
     * The canonical allergen classes. Small, stable and regulatory, so it is not paginated and has
     * no writer: a kitchen maps onto these codes and never edits them (plan §4.6).
     */
    listAllergenClasses(): Promise<readonly AllergenClass[]>;

    /** The delivery-area gazetteer a zone selects from. Read-only for the same reason. */
    listServiceAreas(filter?: ServiceAreaFilter): Promise<CursorPage<ServiceArea>>;

    /* ── references ─────────────────────────────────────────────────────────────────────────── */

    /**
     * The handle the next record of a kind will take — `ING-307`, `SAC-0016`.
     *
     * A create form draws its reference before there is a record to read one from, and this is the
     * same scan the create itself performs, so the two agree. **A preview, never a reservation**:
     * two people opening a form at the same moment are both told `ING-307`, the first to save takes
     * it, and the second saves at 308. Nothing may treat this as the record's reference — that is
     * whatever the create answers with.
     */
    nextReference(prefix: ReferenceSeries): Promise<string>;

    /* ── record photos (BUG-14) ─────────────────────────────────────────────────────────────── */

    /** Save a record's photo, replacing any earlier one. Answers the photo's new link. */
    setRecordPhoto(request: SetRecordPhotoRequest): Promise<string>;

    /** Remove a record's photo, so it shows its stock picture again. */
    removeRecordPhoto(subject: RecordPhotoSubject, recordId: string): Promise<void>;

    /* ── spreadsheet transfer (Import / Export) ─────────────────────────────────────────────── */

    /**
     * Upload a workbook and apply it: matched rows update, unmatched rows are created (stock: counts
     * are recorded against the active branch). Answers the full report; a refused *file* is an
     * `ApiError` (`validation.failed` on `file`), a refused *row* is a line in the report.
     */
    importRecords(resource: TransferResource, upload: ImportUpload): Promise<ImportReport>;
    /**
     * Take the assistant's suggested nutrition and allergens as the kitchen's own answer, up to
     * fifty ingredients at once. Each is settled on its own; one edited since it was read comes
     * back `changed` and is left alone.
     */
    confirmIngredientSuggestions(
        rows: readonly IngredientSuggestionRef[],
    ): Promise<readonly IngredientSuggestionResult[]>;
    /**
     * Type what one stock unit costs, before TVA. The kitchen's own figure: it works on a shared
     * library ingredient without copying it. The next priced delivery replaces it.
     */
    setIngredientPrice(ingredientId: IngredientId, price: CostAmount): Promise<void>;
    /** Ask the assistant again for the incomplete ingredients without a suggestion. Answers how many. */
    fillIngredientGaps(): Promise<number>;
    /** The ingredient list as a workbook, honouring the same filter `listIngredients` takes. */
    exportIngredients(filter?: IngredientAdminFilter): Promise<DownloadedFile>;
    /** The recipe list as a workbook — one row per ingredient line — honouring `listRecipes`' filter. */
    exportRecipes(filter?: RecipeAdminFilter): Promise<DownloadedFile>;
    /** The active branch's stock book as a count sheet (`X-Branch-Id` picks the branch). */
    exportStock(): Promise<DownloadedFile>;
    /** An empty workbook with the headers the import expects and one example row. */
    downloadImportTemplate(resource: TransferResource): Promise<DownloadedFile>;
    /**
     * CONFIDENTIAL — up to twenty recipes with their current version and costed sheet, in one
     * read, for printing. `sheet` is `null` for a member without `recipe.view_costs_organisation`.
     */
    listRecipeTechnicalSheets(
        recipeIds: readonly RecipeId[],
    ): Promise<readonly RecipeSheetBundle[]>;

    /* ── ingredients ────────────────────────────────────────────────────────────────────────── */

    /**
     * The whole category tree, both levels, in one unpaginated answer.
     *
     * Unpaginated for the same reason as {@link listAllergenClasses}: it is a small controlled
     * vocabulary that two pickers and a filter all need in full before they can offer a single
     * choice, and a cursor over it would only mean the third page of leaves is missing from the
     * menu. Retired branches are included — see {@link IngredientCategoryAdmin.isActive}.
     */
    listIngredientCategories(): Promise<readonly IngredientCategoryAdmin[]>;

    listIngredients(filter?: IngredientAdminFilter): Promise<CursorPage<IngredientAdmin>>;
    getIngredient(ingredientId: IngredientId): Promise<IngredientAdmin>;
    createIngredient(request: CreateIngredientRequest): Promise<IngredientAdmin>;
    updateIngredient(
        ingredientId: IngredientId,
        request: UpdateIngredientRequest,
    ): Promise<IngredientAdmin>;
    /** Retires the row. Nothing is deleted: recipes and cost snapshots still point at it. */
    archiveIngredient(ingredientId: IngredientId, request: LockedRequest): Promise<IngredientAdmin>;
    /**
     * Copies a platform-library row into this kitchen so it can be edited, and
     * answers with the copy.
     *
     * The library is shared and read-only to a kitchen; this is how a kitchen
     * makes one row its own. The copy carries the parent's fields, its aliases
     * and **both allergen layers** — a fork is a new id, and allergen mappings
     * are keyed on that id, so a copy that skipped them would silently drop a
     * declared allergen.
     *
     * Safe to call twice: a kitchen that already forked the row gets the fork
     * it already has, not a second one. Recipes already built on the library
     * row keep pointing at the library row; the fork applies to new use.
     *
     * Takes no lock version — nothing is being changed, so there is nothing to
     * be stale against.
     */
    forkIngredient(ingredientId: IngredientId): Promise<IngredientAdmin>;
    setIngredientAllergens(
        ingredientId: IngredientId,
        request: SetIngredientAllergensRequest,
    ): Promise<IngredientAdmin>;

    /* ── recipes ────────────────────────────────────────────────────────────────────────────── */

    listRecipes(filter?: RecipeAdminFilter): Promise<CursorPage<RecipeAdminSummary>>;
    getRecipe(recipeId: RecipeId): Promise<RecipeAdmin>;
    /**
     * CONFIDENTIAL — the costed technical sheet of one version, or `null` when
     * this member lacks `recipe.view_costs_organisation`. The panel renders
     * the sheet without money in that case rather than failing the screen.
     */
    getRecipeTechnicalSheet(
        recipeId: RecipeId,
        versionId: RecipeVersionId,
    ): Promise<TechnicalSheetAdmin | null>;
    createRecipe(request: CreateRecipeRequest): Promise<RecipeAdmin>;
    /**
     * Opens the next draft version as a copy of version `copyFromVersion` (a version *number*) and
     * answers with the recipe, whose current version is now that draft. This is the only way a
     * published version changes.
     *
     * Takes no lock version — nothing existing is written, so there is nothing to be stale against.
     */
    createRecipeVersion(recipeId: RecipeId, copyFromVersion: number): Promise<RecipeAdmin>;
    /**
     * The record's fields and the current version's yield, waste and prices. A published version
     * refuses the version half (`catalogue.version_immutable`): open a draft with
     * {@link createRecipeVersion} first.
     */
    updateRecipe(recipeId: RecipeId, request: UpdateRecipeRequest): Promise<RecipeAdmin>;
    setRecipeLines(recipeId: RecipeId, request: SetRecipeLinesRequest): Promise<RecipeAdmin>;
    setRecipeSteps(recipeId: RecipeId, request: SetRecipeStepsRequest): Promise<RecipeAdmin>;
    /** Uploads a cooking step's photo. It belongs to no step until one is saved naming its id. */
    uploadRecipeStepPhoto(photo: Blob, fileName: string): Promise<RecipeStepPhoto>;
    /**
     * Replaces the packaging set. The costed view of it is the technical sheet, behind the costs
     * permission; this returns the stored rows with their computed quantities.
     */
    setRecipePackaging(
        recipeId: RecipeId,
        versionId: RecipeVersionId,
        request: SetRecipePackagingRequest,
    ): Promise<RecipeAdmin>;
    setRecipeOutputs(recipeId: RecipeId, request: SetRecipeOutputsRequest): Promise<RecipeAdmin>;
    /** A query over an unsaved draft. Stores nothing; safe to call while a person is typing. */
    previewRecipeRollup(draft: RecipeRollupDraft): Promise<RecipeRollupPreview>;
    /** Refused from `review_required` — a quarantined recipe cannot be published (plan §4.7). */
    publishRecipe(recipeId: RecipeId, request: LockedRequest): Promise<RecipeAdmin>;
    retireRecipe(recipeId: RecipeId, request: LockedRequest): Promise<RecipeAdmin>;
    /**
     * Release a quarantined version once a manager has compared its old and new allergen labels:
     * the new label goes live on the same version and its listings go back on sale. Refused with
     * `details.reason = derivation_stale` while an ingredient change is still being recomputed.
     * `lockVersion` is the **version's**.
     */
    releaseRecipeVersion(
        recipeId: RecipeId,
        versionId: RecipeVersionId,
        lockVersion: number,
    ): Promise<RecipeAdmin>;

    /* ── products ───────────────────────────────────────────────────────────────────────────── */

    listProducts(filter?: ProductAdminFilter): Promise<CursorPage<ProductAdmin>>;
    getProduct(productId: ProductId): Promise<ProductAdmin>;
    /**
     * The routes to market this organisation can sell on — the `SalesChannel`s that name one of
     * its own channel rows. A tick on any other was thrown away on save (HA-33), so the editor
     * offers only these.
     */
    listSellableChannels(): Promise<readonly SalesChannel[]>;
    createProduct(request: CreateProductRequest): Promise<ProductAdmin>;
    updateProduct(productId: ProductId, request: UpdateProductRequest): Promise<ProductAdmin>;
    /**
     * Publish a product, sauce or dressing — the same one action every sellable kind takes.
     *
     * `POST /catalogue/items/{item}/publish` has always been generic over `item_type`; only the
     * meal path had a client method, so the kitchen could publish a dish and not the jar beside it.
     * The gate behind it is `catalogue.publish_organisation` and the readiness evaluator, both of
     * which already knew about every kind.
     */
    publishProduct(productId: ProductId, request: LockedRequest): Promise<ProductAdmin>;
    archiveProduct(productId: ProductId, request: LockedRequest): Promise<ProductAdmin>;
    setProductChannelAvailability(
        productId: ProductId,
        request: SetChannelAvailabilityRequest,
    ): Promise<ProductAdmin>;
    /** The B2B and B2C weight and price of any sold article — a product, a sauce or a meal. */
    getItemChannelPrices(itemId: ProductId | MealId): Promise<ItemChannelPrices>;
    setItemChannelPrices(
        itemId: ProductId | MealId,
        request: SetItemChannelPricesRequest,
    ): Promise<ItemChannelPrices>;
    /** A cooked item's packs, their packaging, prices and places — `GET …/items/{item}/packs`. */
    getItemPacks(itemId: ProductId | MealId): Promise<ItemPacks>;
    /** Writes the whole set in one statement against the item's lock version. */
    setItemPacks(itemId: ProductId | MealId, request: SetItemPacksRequest): Promise<ItemPacks>;

    /* ── price lists ────────────────────────────────────────────────────────────────────────── */

    listPriceLists(filter?: PriceListAdminFilter): Promise<PriceListPage>;
    getPriceList(priceListId: PriceListId): Promise<PriceListAdmin>;
    setPriceListEntries(
        priceListId: PriceListId,
        request: SetPriceListEntriesRequest,
    ): Promise<PriceListAdmin>;
    /** Refused while any entry breaks {@link isPriceEntryConsistent}. */
    publishPriceList(priceListId: PriceListId, request: LockedRequest): Promise<PriceListAdmin>;

    /* ── wholesale setup (`./kitchen-wholesale.ts`) ─────────────────────────────────────────── */

    /** The organisation's own channel rows, read fresh — a create must show up at once. */
    listSalesChannels(): Promise<readonly SalesChannelRecord[]>;
    /** Needs `catalogue.manage_organisation`. */
    createSalesChannel(request: CreateSalesChannelRequest): Promise<SalesChannelRecord>;
    /** A new draft list with no entries and no channels. Needs `price_list.manage_organisation`. */
    createPriceList(request: CreatePriceListRequest): Promise<PriceListAdmin>;
    getPriceListChannels(priceListId: PriceListId): Promise<PriceListChannels>;
    /** Every list's scope and channels in one read — the price-list index with its channels. */
    listPriceListChannels(): Promise<readonly PriceListChannels[]>;
    /** Replaces the list's channel assignments; the list's lock version guards it. */
    setPriceListChannels(
        priceListId: PriceListId,
        request: SetPriceListChannelsRequest,
    ): Promise<PriceListChannels>;
    getItemChannelOffering(itemId: string): Promise<ItemChannelOffering>;
    /** The named items' channels, a hundred to a request — the items index with its channels. */
    listItemChannelOfferings(itemIds: readonly string[]): Promise<readonly ItemChannelOffering[]>;
    /**
     * Offers the item on one more channel, keeping every assignment it already has. The item's
     * channel write replaces the whole set, so this reads it first; already offered is a no-op.
     */
    offerItemOnChannel(itemId: string, salesChannelId: string): Promise<ItemChannelOffering>;

    /* ── meals ──────────────────────────────────────────────────────────────────────────────── */

    listMeals(filter?: MealAdminFilter): Promise<CursorPage<MealAdmin>>;
    getMeal(mealId: MealId): Promise<MealAdmin>;
    createMeal(request: CreateMealRequest): Promise<MealAdmin>;
    updateMeal(mealId: MealId, request: UpdateMealRequest): Promise<MealAdmin>;
    /** Makes the meal visible to consumers. Refused from `review_required`. */
    publishMeal(mealId: MealId, request: LockedRequest): Promise<MealAdmin>;
    retireMeal(mealId: MealId, request: LockedRequest): Promise<MealAdmin>;
    /** Staff state the item contains none of the allergens. Refused once anything else vouches for it. */
    markAllergensAssessed(itemId: ProductId | MealId): Promise<void>;
    setMealAvailability(mealId: MealId, request: SetMealAvailabilityRequest): Promise<MealAdmin>;

    /* ── subscription plans ─────────────────────────────────────────────────────────────────── */

    listPlans(filter?: PlanAdminFilter): Promise<CursorPage<PlanAdmin>>;
    getPlan(planId: SubscriptionPlanId): Promise<PlanAdmin>;
    createPlan(request: CreatePlanRequest): Promise<PlanAdmin>;
    updatePlan(planId: SubscriptionPlanId, request: UpdatePlanRequest): Promise<PlanAdmin>;
    /** Refused while any price the plan needs is a placeholder (plan §3 #15). */
    publishPlan(planId: SubscriptionPlanId, request: LockedRequest): Promise<PlanAdmin>;
    retirePlan(planId: SubscriptionPlanId, request: LockedRequest): Promise<PlanAdmin>;
    setPlanVariants(
        planId: SubscriptionPlanId,
        request: SetPlanVariantsRequest,
    ): Promise<PlanAdmin>;
    setPlanDurations(
        planId: SubscriptionPlanId,
        request: SetPlanDurationsRequest,
    ): Promise<PlanAdmin>;
    setPlanCombinations(
        planId: SubscriptionPlanId,
        request: SetPlanCombinationsRequest,
    ): Promise<PlanAdmin>;

    /* ── delivery zones and windows ─────────────────────────────────────────────────────────── */

    listZones(filter?: DeliveryZoneAdminFilter): Promise<CursorPage<DeliveryZoneAdmin>>;
    getZone(zoneId: DeliveryZoneId): Promise<DeliveryZoneAdmin>;
    createZone(request: CreateDeliveryZoneRequest): Promise<DeliveryZoneAdmin>;
    updateZone(
        zoneId: DeliveryZoneId,
        request: UpdateDeliveryZoneRequest,
    ): Promise<DeliveryZoneAdmin>;
    archiveZone(zoneId: DeliveryZoneId, request: LockedRequest): Promise<DeliveryZoneAdmin>;
    setZoneAreas(zoneId: DeliveryZoneId, request: SetZoneAreasRequest): Promise<DeliveryZoneAdmin>;
    /** Which windows the zone offers, versioned against the zone (wholesale replace). */
    getZoneWindows(zoneId: DeliveryZoneId): Promise<readonly DeliveryWindowId[]>;
    setZoneWindows(
        zoneId: DeliveryZoneId,
        request: SetZoneWindowsRequest,
    ): Promise<DeliveryZoneAdmin>;
    /** The kitchen's windows, org-wide, inactive ones included, in display order. */
    listDeliveryWindows(): Promise<readonly DeliveryWindow[]>;
    /** Created in no zone — a zone opts in through `setZoneWindows`. */
    createDeliveryWindow(request: CreateDeliveryWindowRequest): Promise<DeliveryWindow>;
    /** There is no delete: withdraw a window with `isActive: false`, or archive it. */
    updateDeliveryWindow(
        windowId: DeliveryWindowId,
        request: UpdateDeliveryWindowRequest,
    ): Promise<DeliveryWindow>;
    /** Switch the window off, release it from every zone and take it off the list. Terminal. */
    archiveDeliveryWindow(windowId: DeliveryWindowId): Promise<DeliveryWindow>;

    /* ── branch operating data ──────────────────────────────────────────────────────────────── */

    getBranchOperating(branchId: KitchenBranchId): Promise<BranchOperating>;
    setBranchOperating(
        branchId: KitchenBranchId,
        request: SetBranchOperatingRequest,
    ): Promise<BranchOperating>;
}
