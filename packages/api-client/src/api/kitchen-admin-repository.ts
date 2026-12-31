import type {
    AllergenCode,
    IngredientId,
    KitchenBranchId,
    DeliveryZoneId,
    MealId,
    PriceListId,
    ProductId,
    RecipeId,
    SubscriptionPlanId,
    DietClassification,
    RecipeVersionId,
} from '@healthy360/domain-types';
import { DeliveryWindowId, SALES_CHANNELS, isDietClassification } from '@healthy360/domain-types';

import type {
    BranchOperating,
    DeliveryWindow,
    DeliveryZoneAdmin,
    DeliveryZoneAdminFilter,
    DownloadedFile,
    IngredientAdmin,
    IngredientAdminFilter,
    IngredientAdminSort,
    IngredientCategoryAdmin,
    ItemChannelPrices,
    ItemPacks,
    KitchenAdminRepository,
    MealAdmin,
    MealAdminFilter,
    PlanAdmin,
    PlanAdminFilter,
    PriceListAdmin,
    PriceListAdminFilter,
    PriceListFigures,
    PriceListPage,
    ProductAdmin,
    ProductAdminFilter,
    PublishableStatus,
    RecipeAdmin,
    RecipeAdminFilter,
    ReferenceSeries,
    RecipeAdminSummary,
    RecipeSheetBundle,
    TechnicalSheetAdmin,
    TransferResource,
} from '../contracts/kitchen-admin.ts';
import { ApiError, apiFailure, throwFailure } from '../contracts/failure.ts';
import type { CursorPage } from '../contracts/pagination.ts';
import type {
    AdminCatalogueItem,
    AdminCatalogueItemIndexRow,
    AdminCatalogueItemVariant,
    AdminChannelAssignment,
    AdminDeliveryArea,
    AdminIngredient,
    AdminPriceList,
    AdminPriceListIndexRow,
    BranchOperatingEnvelope,
    AdminPriceListEntry,
    AdminRecipe,
    AdminRecipeVersion,
    AdminSalesChannel,
    DeliveryWindow as WireDeliveryWindow,
    DeliveryZone,
    DerivedAllergen,
    EnergyBand,
    IngredientCategory as WireIngredientCategory,
    MealCombinationOption,
    NumberedPaginationMeta,
    PaginatedOrNumberedMeta,
    PlanDurationAssignment,
    PlanDurationOption,
    PlanProfile,
    PlanVariantCell,
    PriceListChannelAssignment,
    RecipeOutput as WireRecipeOutput,
    RecipeStep as WireRecipeStep,
    RecipeVersionAllergen,
    BranchOperatingDay as WireBranchOperatingDay,
    TechnicalSheet as WireTechnicalSheet,
} from '../generated/types.ts';
import {
    apiStatusForPublishableFilter,
    buildCategoryLookup,
    mapIngredientCategoryAdmin,
    type WireRecipePackagingLine,
    buildSalesChannelLookup,
    mapBranchOperating,
    mapChannelAssignments,
    mapDerivedAllergenCodes,
    mapDeliveryWindow,
    mapDeliveryZoneAdmin,
    mapIngredientAdmin,
    mapMealAdminFromItem,
    mapPlanAdminFromItem,
    mapPlanCombination,
    mapPlanVariantsFromCells,
    mapPriceListAdmin,
    mapPriceListEntry,
    mapProductAdminFromItem,
    mapProductPackVariants,
    mapRecipeAdmin,
    mapTechnicalSheetAdmin,
    mapRecipeAdminSummary,
    mapRecipeVersionAdmin,
    mapServiceAreaFromDeliveryArea,
    pickCurrentRecipeVersion,
    planDurationsFromAssignments,
    priceListChannelsFromAssignments,
    mapItemChannelPrices,
    mapItemPacks,
    salesChannelIdFor,
    type CategoryLookup,
    type SalesChannelLookup,
    type WireItemChannelPrices,
    type WireItemPacks,
    type WireRecipeLine,
} from './kitchen-admin-mappers.ts';
import type { Transport } from './transport.ts';

type CursorQueryFilter = {
    readonly limit?: number | undefined;
    readonly cursor?: string | undefined;
    readonly query?: string | undefined;
    readonly page?: number | undefined;
    readonly perPage?: number | undefined;
};

function pickCursorFilter(filter?: CursorQueryFilter): CursorQueryFilter | undefined {
    if (filter === undefined) return undefined;

    const picked: {
        limit?: number;
        cursor?: string;
        query?: string;
        page?: number;
        perPage?: number;
    } = {};
    if (filter.limit !== undefined) picked.limit = filter.limit;
    if (filter.cursor !== undefined) picked.cursor = filter.cursor;
    if (filter.query !== undefined) picked.query = filter.query;
    if (filter.page !== undefined) picked.page = filter.page;
    if (filter.perPage !== undefined) picked.perPage = filter.perPage;

    if (Object.keys(picked).length === 0) return undefined;
    return picked;
}

/** The index's `status` for each list status; `null` where a price list has no such state. */
const PRICE_LIST_WIRE_STATUS: Readonly<Record<PublishableStatus, string | null>> = {
    draft: 'draft',
    review_required: null,
    published: 'active',
    retired: 'archived',
};

/**
 * The price-list index's Lens figures from its `meta`, or `undefined` when it sent none. The
 * index's statuses are its own three; `review_required` has no counterpart there and is zero.
 */
function priceListFigures(meta: unknown): PriceListFigures | undefined {
    const wire = meta as {
        readonly status_counts?: {
            readonly draft: number;
            readonly active: number;
            readonly archived: number;
        };
        readonly unpriced_count?: number;
        readonly agreement_count?: number;
    };
    if (wire.status_counts === undefined) return undefined;
    return {
        statusCounts: {
            draft: wire.status_counts.draft,
            review_required: 0,
            published: wire.status_counts.active,
            retired: wire.status_counts.archived,
        },
        unpricedCount: wire.unpriced_count ?? 0,
        agreementCount: wire.agreement_count ?? 0,
    };
}

/**
 * Whether the envelope describes a numbered page rather than a step of a keyset walk.
 *
 * Read off the response instead of off the request, because the response is what actually has to be
 * mapped: an endpoint that ignored a `page` it does not support would otherwise be read as numbered
 * and answer `hasMore: false` on a list with more to come.
 */
function isNumbered(meta: PaginatedOrNumberedMeta): meta is NumberedPaginationMeta {
    return 'total_pages' in meta;
}

function mapAdminCursorPage<TWire, TDomain>(
    data: readonly TWire[],
    meta: PaginatedOrNumberedMeta,
    map: (wire: TWire) => TDomain | null,
): CursorPage<TDomain> {
    const items: TDomain[] = [];
    for (const wire of data) {
        const mapped = map(wire);
        if (mapped !== null) items.push(mapped);
    }

    if (isNumbered(meta)) {
        return {
            items,
            // A numbered page has no cursor to hand out. Handing one out anyway would invite a
            // caller to mix the two and land somewhere neither describes.
            nextCursor: null,
            hasMore: meta.page < meta.total_pages,
            totalCount: meta.total_count,
        };
    }

    return {
        items,
        nextCursor: meta.next_cursor,
        hasMore: meta.has_more,
        // The keyset path answers `has_more` by reading one row beyond the page rather than by
        // counting, so there is no total to report and `null` is the truthful answer.
        totalCount: null,
    };
}

type CatalogueItemShowPayload = {
    readonly item: AdminCatalogueItem;
    readonly variants: AdminCatalogueItemVariant[];
    readonly diet_classifications: string[];
    readonly channels: AdminChannelAssignment[];
    readonly availability_days?: ReadonlyArray<{
        readonly date: string;
        readonly is_available: boolean;
        readonly remaining_portions: number | null;
        readonly order_cut_off_at: string | null;
    }>;
};

/**
 * Kitchen catalogue reads served by the API today.
 *
 * Writes still reject with `prototype.not_implemented` until their slices land.
 * Catalogue reads and a first wave of writes are overridden in `repositories.ts`.
 */
export type ApiKitchenAdminReads = Pick<
    KitchenAdminRepository,
    | 'nextReference'
    | 'listIngredients'
    | 'getIngredient'
    | 'listIngredientCategories'
    | 'listRecipes'
    | 'getRecipe'
    | 'getRecipeTechnicalSheet'
    | 'listProducts'
    | 'getProduct'
    | 'listSellableChannels'
    | 'getItemChannelPrices'
    | 'getItemPacks'
    | 'listMeals'
    | 'getMeal'
    | 'listPlans'
    | 'getPlan'
    | 'listPriceLists'
    | 'getPriceList'
    | 'listZones'
    | 'getZone'
    | 'getZoneWindows'
    | 'listDeliveryWindows'
    | 'getBranchOperating'
    | 'exportIngredients'
    | 'exportRecipes'
    | 'exportStock'
    | 'downloadImportTemplate'
    | 'listRecipeTechnicalSheets'
>;

/** A price list's entries per page — the endpoint's `CursorPage::MAX_LIMIT`, so a list is few reads. */
const PRICE_LIST_ENTRY_PAGE = 100;

function cursorQuery(
    filter?: CursorQueryFilter,
    extra?: Record<string, string | undefined>,
): string {
    const search = new URLSearchParams();

    if (filter?.limit !== undefined) search.set('limit', String(filter.limit));
    if (filter?.cursor !== undefined) search.set('cursor', filter.cursor);
    // Only the kitchen catalogue accepts these; every other endpoint answers 400. Which is which is
    // settled by `docs/api/conventions.md`, and by only these seven filters carrying the fields.
    if (filter?.page !== undefined) search.set('page', String(filter.page));
    if (filter?.perPage !== undefined) search.set('per_page', String(filter.perPage));
    if (filter?.query !== undefined && filter.query.trim() !== '') {
        search.set('query', filter.query.trim());
    }

    if (extra !== undefined) {
        for (const [key, value] of Object.entries(extra)) {
            if (value !== undefined && value !== '') search.set(key, value);
        }
    }

    const rendered = search.toString();
    return rendered === '' ? '' : `?${rendered}`;
}

/**
 * The one allergen class an endpoint can take, out of a filter that is typed to carry several.
 *
 * `/catalogue/recipes` and `/catalogue/items` both accept a single `allergen`, because a single
 * class is the question a list column asks — its menu is single-select and clearing is how you
 * ask a different one. The plural field on the filter is there because the ingredient twin
 * genuinely takes a union, and one shape across the three filters is worth more than a field
 * that changes arity per entity.
 *
 * A caller passing several gets the first rather than a page-local pass over the union. The
 * ingredient repository does keep that pass, and can: it is answering a picker that loads one page
 * and means it. These two answer paged browse lists, where narrowing the loaded page leaves the
 * count and every page after it describing the unfiltered set — the failure this whole filter was
 * added to avoid, so it is not one to reintroduce as a fallback.
 */
function soleAllergen(codes?: readonly AllergenCode[] | undefined): string | undefined {
    return codes === undefined || codes.length === 0 ? undefined : codes[0];
}

/** The recipe list's own filters, beside the cursor ones — shared by the list and its export. */
function recipeListParams(
    filter: RecipeAdminFilter | undefined,
): Record<string, string | undefined> {
    /*
     * The status filter, sent as the caller asked for it.
     *
     * This used to translate into the recipe identity's own vocabulary — `published` became
     * `active`, `retired` became `archived` — and **silently dropped `draft` and
     * `review_required`**, because the identity has no such states. Picking either in the
     * list's Status column therefore sent no filter at all and the page answered with
     * everything, which read as a filter that did not work.
     *
     * The endpoint now accepts all six and narrows the version ones against the *current*
     * version, which is the one the row displays. Still one value: the column's menu is
     * single-select, and a union is not a query this endpoint expresses.
     */
    const status =
        filter?.statuses !== undefined && filter.statuses.length === 1
            ? filter.statuses[0]
            : undefined;

    return {
        status,
        stale_only: filter?.staleOnly === true ? '1' : undefined,
        allergen: soleAllergen(filter?.allergenCodes),
        // The recipe book's own axes. `kind` and `selling_status` are refused for a caller who
        // cannot see the catalogue, so the list hook only sets them when the reader holds that
        // permission.
        kind: filter?.kind,
        selling_status: filter?.sellingStatus,
        category: filter?.category,
    };
}

/**
 * A sort key's wire spelling.
 *
 * The map is stated rather than derived from the key's own text because two of the seven are not
 * named after the column they sort by: `unitPrice` is `unit_price_amount` on the row, and `name`
 * is whichever of the two name columns the interface is reading. A `camelCase` → `snake_case`
 * transform would be right five times out of seven, which is the worst kind of right.
 */
function ingredientSortParameter(
    sort: IngredientAdminSort,
    language: 'en' | 'ar' | undefined,
): string {
    if (sort === 'name') return language === 'ar' ? 'name_ar' : 'name_en';
    if (sort === 'unitPrice') return 'unit_price';
    if (sort === 'updatedAt') return 'updated_at';
    return sort;
}

/**
 * The query `listIngredients` sends, and so the one `exportIngredients` sends — kept in one place so
 * the workbook can never describe a different set from the list it was exported from.
 *
 * `null` when the filter names a category the lookup cannot resolve: the caller answers nothing,
 * never the widened list (see the comment inside).
 */
function ingredientListSearch(
    filter: IngredientAdminFilter | undefined,
    lookup: CategoryLookup,
): URLSearchParams | null {
    const search = new URLSearchParams();

    if (filter?.limit !== undefined) search.set('limit', String(filter.limit));
    if (filter?.cursor !== undefined) search.set('cursor', filter.cursor);
    if (filter?.page !== undefined) search.set('page', String(filter.page));
    if (filter?.perPage !== undefined) search.set('per_page', String(filter.perPage));
    if (filter?.query !== undefined && filter.query.trim() !== '') {
        search.set('query', filter.query.trim());
    }

    const statuses = filter?.statuses;
    if (statuses !== undefined && statuses.length === 1) {
        const apiStatus = apiStatusForPublishableFilter(statuses[0]!);
        if (apiStatus !== null) search.set('status', apiStatus);
    }

    if (filter?.categoryCode !== undefined) {
        const categoryId = lookup.codeToId.get(filter.categoryCode);

        /*
         * An unresolvable category returns nothing rather than everything.
         *
         * This used to drop the filter, and the packaging page is what that cost: it asked
         * for one branch, the branch was removed from the taxonomy, the code stopped
         * resolving, and the request degraded to the unfiltered list — so a page meant to
         * show thirty-one boxes showed three hundred ingredients and looked like it had
         * worked. Widening a request nobody widened is the worse of the two failures,
         * because an empty page is obviously wrong and a full one is not.
         */
        if (categoryId === undefined) return null;

        search.set('category', categoryId);
    }

    /*
     * An unresolvable *exclusion* is refused, not dropped.
     *
     * The mirror of the rule above, and the half that was still open. This used to skip
     * the constraint when the code did not resolve, on the argument that an exclusion
     * which cannot be translated must not become a narrower request by accident — and the
     * honest failure was said to be the unfiltered list.
     *
     * That argument does not survive packaging moving back into this table. The unfiltered
     * list is now food *and* thirty-three boxes, so a dropped exclusion is not the caller
     * getting "what they would have got before the filter existed" — it is the ingredient
     * picker quietly offering bin liners, which is the same failure the inclusive branch
     * above documents, pointed the other way. Neither list may widen by accident.
     *
     * It throws rather than returning empty because the two cases differ: an unresolvable
     * *inclusion* has an honest empty answer, while an unresolvable exclusion has no honest
     * answer at all — every row is a candidate and none can be ruled out.
     */
    if (filter?.excludeCategoryCode !== undefined) {
        const excludedId = lookup.codeToId.get(filter.excludeCategoryCode);

        if (excludedId === undefined) {
            throwFailure(
                apiFailure('server', {
                    message: `The category "${filter.excludeCategoryCode}" could not be resolved, so it cannot be excluded. Refusing rather than returning a list that would include it.`,
                }),
            );
        }

        search.set('exclude_category', excludedId);
    }

    if (filter?.referenceSeries !== undefined) {
        search.set('reference_series', filter.referenceSeries);
    }

    /*
     * One code goes to the server; more than one stays client-side.
     *
     * `allergen` narrows the whole collection, which is what a paged browse list needs — a
     * filter applied to the loaded page narrows that page while the count and every page
     * after it go on describing the unfiltered set. The endpoint takes a single class
     * because that is the question a list column asks; a caller passing several is asking
     * for a union the endpoint cannot express, so `listIngredients` keeps a page-local pass
     * and the page-local caveat that comes with it.
     */
    const serverAllergen = serverAllergenOf(filter);

    if (serverAllergen !== undefined) {
        search.set('allergen', serverAllergen);
    }

    if (filter?.diet !== undefined) {
        search.set('diet', filter.diet);
    }

    if (filter?.incomplete === true) search.set('incomplete', '1');

    /*
     * The order, for every page rather than the one in hand.
     *
     * `name` is the only key whose wire spelling is a decision: the list draws the
     * reader's own language and sorts on what it draws, so the column it names depends on
     * the interface, not on the row. The endpoint takes `name_en` / `name_ar` and does not
     * guess — see `IngredientAdminFilter.sortLanguage`.
     */
    if (filter?.sort !== undefined) {
        search.set('sort', ingredientSortParameter(filter.sort, filter.sortLanguage));
        search.set('direction', filter.sortDirection ?? 'asc');
    }

    return search;
}

/** The single allergen `ingredientListSearch` hands the server; a union stays client-side. */
function serverAllergenOf(filter: IngredientAdminFilter | undefined): AllergenCode | undefined {
    return filter?.allergenCodes !== undefined && filter.allergenCodes.length === 1
        ? filter.allergenCodes[0]
        : undefined;
}

/** Where each resource's empty workbook — headers and one example row — is served. */
const IMPORT_TEMPLATE_PATHS: Readonly<Record<TransferResource, string>> = {
    ingredients: '/catalogue/ingredients/import-template',
    recipes: '/catalogue/recipes/import-template',
    stock: '/catalogue/inventory/counts/import-template',
};

/** The paging keys a list sends and its export must not: the workbook is the whole filtered set. */
const PAGING_KEYS = ['limit', 'cursor', 'page', 'per_page'] as const;

/** One recipe's current version as the version read answers it, and the batch carries it. */
type WireRecipeVersionDetail = {
    readonly version: AdminRecipeVersion;
    readonly lines: WireRecipeLine[];
    readonly packaging: WireRecipePackagingLine[];
    readonly outputs: WireRecipeOutput[];
    readonly steps: WireRecipeStep[];
    readonly allergens: RecipeVersionAllergen[];
};

/**
 * One entry of `/catalogue/recipes/technical-sheets`: what `getRecipe`'s two reads and
 * `getRecipeTechnicalSheet` answer, together. `sheet` is `null` for a member who may not see cost.
 */
type WireRecipeSheetEntry = {
    readonly recipe: AdminRecipe;
    readonly versions: AdminRecipeVersion[];
    readonly current: WireRecipeVersionDetail;
    readonly sheet: WireTechnicalSheet | null;
};

/**
 * One request for many concurrent callers. The lookups below cached their *answer*, so every
 * caller that arrived before the first answer fired its own request — a page of price lists read
 * the sales channels four to eight times. The promise is shared until it settles; a rejection is
 * not kept, so the next caller asks again.
 */
function sharedInFlight<T>(load: () => Promise<T>): () => Promise<T> {
    let pending: Promise<T> | null = null;
    return () => {
        pending ??= load().finally(() => {
            pending = null;
        });
        return pending;
    };
}

export function createApiKitchenAdminReads(transport: Transport): ApiKitchenAdminReads {
    let unitCodeLookup: ReadonlyMap<string, string> | null = null;

    const loadUnitCodeLookup = sharedInFlight(fetchUnitCodeLookup);
    async function fetchUnitCodeLookup(): Promise<ReadonlyMap<string, string>> {
        if (unitCodeLookup !== null) return unitCodeLookup;

        try {
            const reference = await transport.requestEnvelope<{
                measurement_units: Array<{ id: string; code: string }>;
            }>({ method: 'GET', path: '/catalogue/procurement/reference' });

            unitCodeLookup = new Map(
                reference.data.measurement_units.map((row) => [row.id, row.code]),
            );
        } catch {
            // A member who cannot read the procurement reference still gets
            // recipes; the units fall back to the mapper's honest default.
            unitCodeLookup = new Map();
        }

        return unitCodeLookup;
    }

    let categoryLookup: CategoryLookup | null = null;
    // The rows the lookup was built from, kept rather than discarded: `listIngredientCategories`
    // answers from the same fetch the id↔code translation already needs, so a screen that shows the
    // tree and a write that resolves a code do not make two requests for one response.
    let categoryRows: readonly WireIngredientCategory[] | null = null;
    let salesChannelLookup: SalesChannelLookup | null = null;

    const loadCategories = sharedInFlight(fetchCategories);
    async function fetchCategories(): Promise<readonly WireIngredientCategory[]> {
        if (categoryRows !== null) return categoryRows;

        const categories = await transport.request<WireIngredientCategory[]>({
            method: 'GET',
            path: '/catalogue/ingredient-categories',
        });

        categoryRows = categories;
        categoryLookup = buildCategoryLookup(categories);
        return categories;
    }

    async function loadCategoryLookup(): Promise<CategoryLookup> {
        if (categoryLookup !== null) return categoryLookup;

        await loadCategories();
        return categoryLookup ?? buildCategoryLookup([]);
    }

    const loadSalesChannelLookup = sharedInFlight(fetchSalesChannelLookup);
    async function fetchSalesChannelLookup(): Promise<SalesChannelLookup> {
        if (salesChannelLookup !== null) return salesChannelLookup;

        const channels = await transport.request<AdminSalesChannel[]>({
            method: 'GET',
            path: '/catalogue/sales-channels',
        });

        salesChannelLookup = buildSalesChannelLookup(channels);
        return salesChannelLookup;
    }

    async function fetchCatalogueItemShow(itemId: string): Promise<CatalogueItemShowPayload> {
        const envelope = await transport.requestEnvelope<CatalogueItemShowPayload>({
            method: 'GET',
            path: `/catalogue/items/${encodeURIComponent(itemId)}`,
        });
        return envelope.data;
    }

    async function listCatalogueItems(
        itemType: AdminCatalogueItem['item_type'],
        filter?: CursorQueryFilter,
        status?: string | undefined,
        categoryId?: string | undefined,
        allergen?: string | undefined,
        withoutRecipe?: boolean | undefined,
        withVariants?: boolean | undefined,
    ): Promise<CursorPage<AdminCatalogueItemIndexRow>> {
        const envelope = await transport.requestEnvelope<AdminCatalogueItemIndexRow[]>({
            method: 'GET',
            /*
             * `product_category_id` was never sent, which is why the products list's category
             * filter narrowed the page in hand and left the count describing the whole collection.
             * The endpoint has taken it all along; only the client had not asked.
             */
            path: `/catalogue/items${cursorQuery(pickCursorFilter(filter), {
                item_type: itemType,
                status,
                product_category_id: categoryId,
                allergen,
                has_recipe: withoutRecipe === true ? 'false' : undefined,
                // Without this every row of a list read "On no channel", published or not.
                // `variants` adds each row's live packs, in one batched read for the page.
                include: withVariants === true ? 'channels,variants' : 'channels',
            })}`,
        });

        const meta = envelope.meta as PaginatedOrNumberedMeta;
        return mapAdminCursorPage(envelope.data, meta, (wire) => wire);
    }

    /*
     * A plan's own configurations and their duration assignments, each degrading to an empty list.
     *
     * The assignments rather than the kitchen's whole duration vocabulary: reading the vocabulary
     * made each plan show every length any plan had ever used, so replacing 20 days with 28 read
     * back as both; and it carried no discount, so a stated one read back as "not set".
     */
    async function readPlanMatrix(planId: string): Promise<{
        readonly cells: PlanVariantCell[];
        readonly assignments: PlanDurationAssignment[];
    }> {
        const id = encodeURIComponent(planId);
        const [cells, assignments] = await Promise.all([
            transport
                .requestEnvelope<{ item: AdminCatalogueItem; cells: PlanVariantCell[] }>({
                    method: 'GET',
                    path: `/catalogue/plans/${id}/variants`,
                })
                .then((envelope) => envelope.data.cells)
                .catch((): PlanVariantCell[] => []),
            transport
                .requestEnvelope<{ assignments: PlanDurationAssignment[] }>({
                    method: 'GET',
                    path: `/catalogue/plans/${id}/variant-durations`,
                })
                .then((envelope) => envelope.data.assignments)
                .catch((): PlanDurationAssignment[] => []),
        ]);
        return { cells, assignments };
    }

    /*
     * The kitchen's plan vocabulary — durations, meal combinations, energy bands — shared by every
     * plan. Each read degrades to an empty list, so an unreachable endpoint leaves the plan
     * renderable with the parts that did load.
     */
    async function readPlanVocabulary(): Promise<{
        readonly durations: PlanDurationOption[];
        readonly combinations: MealCombinationOption[];
        readonly bands: Map<string, EnergyBand>;
    }> {
        const [durations, combinations, bands] = await Promise.all([
            transport
                .request<PlanDurationOption[]>({
                    method: 'GET',
                    path: '/catalogue/plan-vocabulary/durations',
                })
                .catch((): PlanDurationOption[] => []),
            transport
                .request<MealCombinationOption[]>({
                    method: 'GET',
                    path: '/catalogue/plan-vocabulary/combinations',
                })
                .catch((): MealCombinationOption[] => []),
            transport
                .request<EnergyBand[]>({
                    method: 'GET',
                    path: '/catalogue/plan-vocabulary/energy-bands',
                })
                .catch((): EnergyBand[] => []),
        ]);
        return { durations, combinations, bands: new Map(bands.map((band) => [band.id, band])) };
    }

    const reads: ApiKitchenAdminReads = {
        async nextReference(prefix: ReferenceSeries): Promise<string> {
            const envelope = await transport.requestEnvelope<{ readonly reference: string }>({
                method: 'GET',
                path: `/catalogue/references/next?prefix=${encodeURIComponent(prefix)}`,
            });

            return envelope.data.reference;
        },

        async listIngredientCategories(): Promise<readonly IngredientCategoryAdmin[]> {
            const rows = await loadCategories();
            const idToCode = new Map(rows.map((row) => [row.id, row.code]));

            // Sorted here rather than at each call site: three consumers need the same order and
            // the endpoint's own is not guaranteed. `display_order` is the catalogue's stated
            // intent; the code breaks ties so the list is at least stable when it is unset.
            return rows
                .map((row) => mapIngredientCategoryAdmin(row, idToCode))
                .sort(
                    (left, right) =>
                        left.displayOrder - right.displayOrder ||
                        left.code.localeCompare(right.code),
                );
        },

        async listIngredients(
            filter?: IngredientAdminFilter,
        ): Promise<CursorPage<IngredientAdmin>> {
            const lookup = await loadCategoryLookup();
            categoryLookup = lookup;

            const search = ingredientListSearch(filter, lookup);
            if (search === null) {
                return { items: [], nextCursor: null, hasMore: false, totalCount: 0 };
            }
            const serverAllergen = serverAllergenOf(filter);

            const rendered = search.toString();
            const path =
                rendered === '' ? '/catalogue/ingredients' : `/catalogue/ingredients?${rendered}`;

            const envelope = await transport.requestEnvelope<AdminIngredient[]>({
                method: 'GET',
                path,
            });

            const meta = envelope.meta as PaginatedOrNumberedMeta;
            const page = mapAdminCursorPage(envelope.data, meta, (wire) =>
                mapIngredientAdmin(wire, lookup),
            );

            const needsClientStatusFilter =
                filter?.statuses !== undefined &&
                (filter.statuses.length > 1 ||
                    filter.statuses.some(
                        (status) => apiStatusForPublishableFilter(status) === null,
                    ));

            if (!needsClientStatusFilter && filter?.ownedOnly !== true) {
                // The single-code case was answered by the server above; only a union is left.
                const allergenFilter =
                    serverAllergen === undefined &&
                    filter?.allergenCodes !== undefined &&
                    filter.allergenCodes.length > 0;
                if (!allergenFilter) return page;
            }

            const items = page.items.filter((row) => {
                if (filter?.statuses !== undefined && filter.statuses.length > 0) {
                    if (!filter.statuses.includes(row.meta.status)) return false;
                }
                if (filter?.ownedOnly === true && row.organisationId === null) return false;
                if (
                    serverAllergen === undefined &&
                    filter?.allergenCodes !== undefined &&
                    filter.allergenCodes.length > 0
                ) {
                    const codes = filter.allergenCodes;
                    if (!row.allergens.some((mapping) => codes.includes(mapping.allergenCode))) {
                        return false;
                    }
                }
                return true;
            });

            return { ...page, items };
        },

        async getIngredient(ingredientId: IngredientId): Promise<IngredientAdmin> {
            const lookup = await loadCategoryLookup();

            const envelope = await transport.requestEnvelope<{
                ingredient: AdminIngredient;
                aliases: Array<{ alias: string }>;
            }>({
                method: 'GET',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}`,
            });

            // The allergen mappings ride on the resource now, so the second request this used to
            // make is gone. `/catalogue/ingredients/{id}/allergens` remains the mapping editor's
            // own resource and is what the PUT writes against; it is simply not needed to render a
            // record whose declaration arrived with it.
            const aliases = envelope.data.aliases.map((row) => row.alias);

            return mapIngredientAdmin(envelope.data.ingredient, lookup, { aliases });
        },

        async listRecipes(filter?: RecipeAdminFilter): Promise<CursorPage<RecipeAdminSummary>> {
            const envelope = await transport.requestEnvelope<AdminRecipe[]>({
                method: 'GET',
                path: `/catalogue/recipes${cursorQuery(pickCursorFilter(filter), recipeListParams(filter))}`,
            });

            const meta = envelope.meta as PaginatedOrNumberedMeta;
            return mapAdminCursorPage(envelope.data, meta, (wire) => mapRecipeAdminSummary(wire));
        },

        async getRecipeTechnicalSheet(
            recipeId: RecipeId,
            versionId: RecipeVersionId,
        ): Promise<TechnicalSheetAdmin | null> {
            try {
                const sheet = await transport.request<WireTechnicalSheet>({
                    method: 'GET',
                    path: `/catalogue/recipes/${encodeURIComponent(String(recipeId))}/versions/${encodeURIComponent(String(versionId))}/technical-sheet`,
                });

                return mapTechnicalSheetAdmin(sheet);
            } catch (caught) {
                // The sheet is the confidential half of a recipe. A member
                // without recipe.view_costs_organisation still gets the
                // formulation screen — just without the money on it.
                if (caught instanceof ApiError && caught.code === 'authz.permission_denied') {
                    return null;
                }

                throw caught;
            }
        },

        async getRecipe(recipeId: RecipeId): Promise<RecipeAdmin> {
            const showEnvelope = await transport.requestEnvelope<{
                recipe: AdminRecipe;
                versions: AdminRecipeVersion[];
            }>({
                method: 'GET',
                path: `/catalogue/recipes/${encodeURIComponent(String(recipeId))}`,
            });

            const recipeWire = showEnvelope.data.recipe;
            const versionsWire = showEnvelope.data.versions;
            const currentWire = pickCurrentRecipeVersion(versionsWire);

            if (currentWire === null) {
                const emptyVersion = mapRecipeVersionAdmin(
                    {
                        id: recipeWire.id,
                        recipe_id: recipeWire.id,
                        version_number: 1,
                        status: 'draft',
                        completeness: 'indicative',
                        waste_coefficient_percent: '3.00',
                        packaging_waste_percent: '0.00',
                        derivation_state: 'current',
                        lock_version: 1,
                    },
                    { lines: [], packaging: [], outputs: [], steps: [], allergens: [] },
                );

                return mapRecipeAdmin(recipeWire, versionsWire, emptyVersion);
            }

            const versionEnvelope = await transport.requestEnvelope<{
                version: AdminRecipeVersion;
                lines: WireRecipeLine[];
                packaging: WireRecipePackagingLine[];
                outputs: WireRecipeOutput[];
                steps: WireRecipeStep[];
                allergens: RecipeVersionAllergen[];
            }>({
                method: 'GET',
                path: `/catalogue/recipes/${encodeURIComponent(String(recipeId))}/versions/${encodeURIComponent(String(currentWire.version_number))}`,
            });

            const unitsById = await loadUnitCodeLookup();
            const currentVersion = mapRecipeVersionAdmin(
                versionEnvelope.data.version,
                {
                    lines: versionEnvelope.data.lines,
                    packaging: versionEnvelope.data.packaging,
                    outputs: versionEnvelope.data.outputs,
                    steps: versionEnvelope.data.steps,
                    allergens: versionEnvelope.data.allergens,
                },
                unitsById,
            );

            return mapRecipeAdmin(recipeWire, versionsWire, currentVersion);
        },

        /*
         * The export asks for exactly what the list asks for, minus the paging. Three of the list's
         * filters are client-side passes — several statuses, several allergens, `ownedOnly` — and
         * cannot reach the server; the list hook only ever sends one status and one allergen, so
         * the workbook matches what the list shows.
         */
        async exportIngredients(filter?: IngredientAdminFilter): Promise<DownloadedFile> {
            const lookup = await loadCategoryLookup();
            const search = ingredientListSearch(filter, lookup);
            if (search === null) {
                // The list answers an empty page here; a file of nothing is not worth a download.
                throwFailure(
                    apiFailure('resource.not_found', {
                        message: `The category "${filter?.categoryCode ?? ''}" could not be resolved, so there is nothing to export.`,
                    }),
                );
            }
            for (const key of PAGING_KEYS) search.delete(key);

            const rendered = search.toString();
            return transport.requestFile({
                method: 'GET',
                path: `/catalogue/ingredients/export${rendered === '' ? '' : `?${rendered}`}`,
            });
        },

        async exportRecipes(filter?: RecipeAdminFilter): Promise<DownloadedFile> {
            return transport.requestFile({
                method: 'GET',
                path: `/catalogue/recipes/export${cursorQuery(
                    pickCursorFilter({ query: filter?.query }),
                    recipeListParams(filter),
                )}`,
            });
        },

        async exportStock(): Promise<DownloadedFile> {
            return transport.requestFile({
                method: 'GET',
                path: '/catalogue/inventory/levels/export',
            });
        },

        async downloadImportTemplate(resource: TransferResource): Promise<DownloadedFile> {
            return transport.requestFile({ method: 'GET', path: IMPORT_TEMPLATE_PATHS[resource] });
        },

        async listRecipeTechnicalSheets(
            recipeIds: readonly RecipeId[],
        ): Promise<readonly RecipeSheetBundle[]> {
            if (recipeIds.length === 0) return [];

            const ids = recipeIds.map((id) => `ids[]=${encodeURIComponent(String(id))}`).join('&');
            const [envelope, unitsById] = await Promise.all([
                transport.requestEnvelope<{ sheets: WireRecipeSheetEntry[] }>({
                    method: 'GET',
                    path: `/catalogue/recipes/technical-sheets?${ids}`,
                }),
                loadUnitCodeLookup(),
            ]);

            return envelope.data.sheets.map((entry) => {
                const current = mapRecipeVersionAdmin(
                    entry.current.version,
                    {
                        lines: entry.current.lines,
                        packaging: entry.current.packaging,
                        outputs: entry.current.outputs,
                        steps: entry.current.steps,
                        allergens: entry.current.allergens,
                    },
                    unitsById,
                );

                return {
                    recipe: mapRecipeAdmin(entry.recipe, entry.versions, current),
                    sheet: entry.sheet === null ? null : mapTechnicalSheetAdmin(entry.sheet),
                };
            });
        },

        async listProducts(filter?: ProductAdminFilter): Promise<CursorPage<ProductAdmin>> {
            const status =
                filter?.statuses !== undefined && filter.statuses.length === 1
                    ? filter.statuses[0]
                    : undefined;

            const [page, lookup, unitsById] = await Promise.all([
                listCatalogueItems(
                    filter?.itemType ?? 'product',
                    pickCursorFilter(filter),
                    status,
                    filter?.categoryId,
                    undefined,
                    filter?.withoutRecipe,
                    true,
                ),
                loadSalesChannelLookup(),
                loadUnitCodeLookup(),
            ]);
            return {
                ...page,
                items: page.items.map((wire) =>
                    mapProductAdminFromItem(wire, {
                        // The pack column used to read "no packs" on every row: the list never
                        // asked for them. Mapped as the product's own read maps them.
                        packVariants: mapProductPackVariants(wire.variants ?? [], unitsById),
                        channelAvailability: mapChannelAssignments(wire.channels ?? [], lookup),
                    }),
                ),
            };
        },

        async getProduct(productId: ProductId): Promise<ProductAdmin> {
            const [lookup, show, unitsById] = await Promise.all([
                loadSalesChannelLookup(),
                fetchCatalogueItemShow(String(productId)),
                loadUnitCodeLookup(),
            ]);

            return mapProductAdminFromItem(show.item, {
                packVariants: mapProductPackVariants(show.variants, unitsById),
                channelAvailability: mapChannelAssignments(show.channels, lookup),
                dietClassifications: show.diet_classifications.filter(
                    (code): code is DietClassification => isDietClassification(code),
                ),
            });
        },

        async listSellableChannels() {
            const lookup = await loadSalesChannelLookup();
            const rows = [...lookup.idToChannel.values()];
            return SALES_CHANNELS.filter((channel) => salesChannelIdFor(channel, rows) !== null);
        },

        async getItemChannelPrices(itemId: ProductId | MealId): Promise<ItemChannelPrices> {
            const data = await transport.request<WireItemChannelPrices>({
                method: 'GET',
                path: `/catalogue/items/${encodeURIComponent(String(itemId))}/channel-prices`,
            });
            return mapItemChannelPrices(data);
        },

        async getItemPacks(itemId: ProductId | MealId): Promise<ItemPacks> {
            const data = await transport.request<WireItemPacks>({
                method: 'GET',
                path: `/catalogue/items/${encodeURIComponent(String(itemId))}/packs`,
            });
            return mapItemPacks(data);
        },

        async listMeals(filter?: MealAdminFilter): Promise<CursorPage<MealAdmin>> {
            const status =
                filter?.statuses !== undefined && filter.statuses.length === 1
                    ? filter.statuses[0]
                    : undefined;

            const [page, lookup] = await Promise.all([
                listCatalogueItems(
                    'meal',
                    pickCursorFilter(filter),
                    status,
                    filter?.categoryId,
                    soleAllergen(filter?.allergenCodes),
                    filter?.withoutRecipe,
                ),
                loadSalesChannelLookup(),
            ]);
            return {
                ...page,
                items: page.items.map((wire) =>
                    mapMealAdminFromItem(wire, {
                        channelAvailability: mapChannelAssignments(wire.channels ?? [], lookup),
                    }),
                ),
            };
        },

        async getMeal(mealId: MealId): Promise<MealAdmin> {
            const lookup = await loadSalesChannelLookup();
            const show = await fetchCatalogueItemShow(String(mealId));

            /*
             * `data` is `{ allergens: [...] }` here, not the bare list the ingredient twin
             * answers with: this endpoint states the *basis* of the derivation in `meta`, so
             * its rows live under a key (`ShowCatalogueItemAllergensResponses`). Reading the
             * envelope as an array made every meal read throw `allergens.map is not a
             * function` — including the one `createMeal` returns through, which is how a save
             * that the server had already accepted looked like a save nobody pressed.
             */
            const allergenWire = await transport.request<{
                readonly allergens: readonly DerivedAllergen[];
            }>({
                method: 'GET',
                path: `/catalogue/items/${encodeURIComponent(String(mealId))}/allergens`,
            });

            return mapMealAdminFromItem(
                // `availability_days` is spread in only when the show payload carried it:
                // under `exactOptionalPropertyTypes` an explicit `undefined` is not the same
                // as an absent key, and the mapper's optional field means "absent", not "unknown".
                show.availability_days === undefined
                    ? show.item
                    : { ...show.item, availability_days: show.availability_days },
                {
                    channelAvailability: mapChannelAssignments(show.channels, lookup),
                    dietClassifications: show.diet_classifications.filter(
                        (code): code is DietClassification => isDietClassification(code),
                    ),
                    allergens: mapDerivedAllergenCodes(allergenWire.allergens),
                },
            );
        },

        async listPlans(filter?: PlanAdminFilter): Promise<CursorPage<PlanAdmin>> {
            const status =
                filter?.statuses !== undefined && filter.statuses.length === 1
                    ? filter.statuses[0]
                    : undefined;

            const page = await listCatalogueItems(
                'subscription_plan',
                pickCursorFilter(filter),
                status,
            );

            if (filter?.withMatrix !== true) {
                return {
                    ...page,
                    items: page.items.map((wire) => mapPlanAdminFromItem(wire)),
                };
            }

            // The vocabulary is the kitchen's, shared by every plan: read it once for the page.
            const vocabulary = await readPlanVocabulary();
            const items = await Promise.all(
                page.items.map(async (wire) => {
                    const matrix = await readPlanMatrix(wire.id);
                    return mapPlanAdminFromItem(wire, {
                        variants: mapPlanVariantsFromCells(matrix.cells, vocabulary.bands),
                        durations: planDurationsFromAssignments(
                            matrix.assignments,
                            vocabulary.durations,
                        ),
                        combinations: vocabulary.combinations.map(mapPlanCombination),
                    });
                }),
            );
            return { ...page, items };
        },

        async getPlan(planId: SubscriptionPlanId): Promise<PlanAdmin> {
            const id = String(planId);

            const profileEnvelope = await transport.requestEnvelope<{
                item: AdminCatalogueItem;
                profile: PlanProfile | null;
                /*
                 * The plan's diet codes, beside the item rather than inside the profile. Optional
                 * here because the generated types do not carry it yet: a server that has not
                 * started sending it reads as a plan with none, not as a broken read.
                 */
                diet_classifications?: string[];
            }>({
                method: 'GET',
                path: `/catalogue/plans/${encodeURIComponent(id)}/profile`,
            });

            const matrix = await readPlanMatrix(id);
            const vocabulary = await readPlanVocabulary();

            return mapPlanAdminFromItem(profileEnvelope.data.item, {
                profile: profileEnvelope.data.profile,
                variants: mapPlanVariantsFromCells(matrix.cells, vocabulary.bands),
                durations: planDurationsFromAssignments(matrix.assignments, vocabulary.durations),
                combinations: vocabulary.combinations.map(mapPlanCombination),
                // The same guard the meal read applies: a code this build does not know is dropped
                // rather than carried into a chip row that cannot draw it.
                dietClassifications: (profileEnvelope.data.diet_classifications ?? []).filter(
                    (code): code is DietClassification => isDietClassification(code),
                ),
            });
        },

        async listPriceLists(filter?: PriceListAdminFilter): Promise<PriceListPage> {
            const whole = filter?.withoutEntries !== true;
            // One status narrows on the server. A price list is never awaiting review, so that
            // one is asked without a status — the figures still come back — and answers no rows.
            const sole = filter?.statuses?.length === 1 ? filter.statuses[0] : undefined;
            const status = sole === undefined ? undefined : PRICE_LIST_WIRE_STATUS[sole];

            /*
             * Whole records, entries and channels included — the contract every caller reads this
             * with. The plan editor's publish gate counts a plan's confirmed prices from it, and the
             * price-list screen its entry counts. The index serves both with
             * `include=entries,channels`, so a page of lists is one request: it used to be a full
             * read per list, two or three requests each, which on its own spent most of the API's
             * per-minute allowance on the price-list and wholesale screens.
             */
            const [envelope, lookup] = await Promise.all([
                transport.requestEnvelope<AdminPriceListIndexRow[]>({
                    method: 'GET',
                    path: `/catalogue/price-lists${cursorQuery(pickCursorFilter(filter), {
                        ...(whole ? { include: 'entries,channels' } : {}),
                        ...(status === null || status === undefined ? {} : { status }),
                    })}`,
                }),
                whole ? loadSalesChannelLookup() : Promise.resolve(null),
            ]);

            const meta = envelope.meta as PaginatedOrNumberedMeta;
            const figures = priceListFigures(envelope.meta);
            const page = mapAdminCursorPage(envelope.data, meta, (wire) =>
                lookup === null
                    ? mapPriceListAdmin(wire)
                    : mapPriceListAdmin(wire, {
                          channels: priceListChannelsFromAssignments(wire.channels ?? [], lookup),
                          entries: (wire.entries ?? []).map((entry) =>
                              mapPriceListEntry(
                                  entry,
                                  entry.catalogue_item_type ?? 'product',
                                  entry.catalogue_item_id,
                                  entry.catalogue_item_variant_code ?? null,
                              ),
                          ),
                      }),
            );
            const narrowed =
                status === null
                    ? { items: [], nextCursor: null, hasMore: false, totalCount: 0 }
                    : page;
            return figures === undefined ? narrowed : { ...narrowed, figures };
        },

        async getPriceList(priceListId: PriceListId): Promise<PriceListAdmin> {
            const id = String(priceListId);

            /*
             * **Every** page of entries. The endpoint is cursor-paged at 25 by default, and the
             * editor saves with `PUT …/entries`, which replaces the whole set — so a list read one
             * page short was a list whose save deleted every price past the 25th.
             */
            const readEntries = (cursor: string | undefined) =>
                transport.requestEnvelope<AdminPriceListEntry[]>({
                    method: 'GET',
                    path: `/catalogue/price-lists/${encodeURIComponent(id)}/entries${cursorQuery({
                        limit: PRICE_LIST_ENTRY_PAGE,
                        cursor,
                    })}`,
                });
            const nextCursor = (meta: unknown): string | undefined => {
                const paging = meta as { has_more?: boolean; next_cursor?: string | null };
                return paging.has_more === true && typeof paging.next_cursor === 'string'
                    ? paging.next_cursor
                    : undefined;
            };

            // The channel vocabulary, the list and its first page of entries depend on nothing
            // of each other, so they are one round rather than three in a row.
            const [lookup, showEnvelope, firstPage] = await Promise.all([
                loadSalesChannelLookup(),
                transport.requestEnvelope<{
                    price_list: AdminPriceList;
                    channels: PriceListChannelAssignment[];
                }>({
                    method: 'GET',
                    path: `/catalogue/price-lists/${encodeURIComponent(id)}`,
                }),
                readEntries(undefined),
            ]);

            const entriesWire: AdminPriceListEntry[] = [...firstPage.data];
            let cursor = nextCursor(firstPage.meta);
            while (cursor !== undefined) {
                const page = await readEntries(cursor);
                entriesWire.push(...page.data);
                cursor = nextCursor(page.meta);
            }

            /*
             * Each row says what it prices — the article's type and the variant's code — so the
             * mapping needs nothing else. It used to read every article behind the list one
             * request at a time, and the editor showed a skeleton until the last one answered: a
             * minute and more on a list of thirty.
             */
            const entries = entriesWire.map((entry) =>
                mapPriceListEntry(
                    entry,
                    entry.catalogue_item_type ?? 'product',
                    entry.catalogue_item_id,
                    entry.catalogue_item_variant_code ?? null,
                ),
            );

            const channels = priceListChannelsFromAssignments(showEnvelope.data.channels, lookup);

            return mapPriceListAdmin(showEnvelope.data.price_list, {
                channels,
                entries,
            });
        },

        async listZones(filter?: DeliveryZoneAdminFilter): Promise<CursorPage<DeliveryZoneAdmin>> {
            const envelope = await transport.requestEnvelope<DeliveryZone[]>({
                method: 'GET',
                path: `/catalogue/delivery-zones${cursorQuery(pickCursorFilter(filter))}`,
            });

            const meta = envelope.meta as PaginatedOrNumberedMeta;
            return mapAdminCursorPage(envelope.data, meta, (wire) => mapDeliveryZoneAdmin(wire));
        },

        async getZone(zoneId: DeliveryZoneId): Promise<DeliveryZoneAdmin> {
            const id = String(zoneId);

            const showEnvelope = await transport.requestEnvelope<{
                delivery_zone: DeliveryZone;
            }>({
                method: 'GET',
                path: `/catalogue/delivery-zones/${encodeURIComponent(id)}`,
            });

            const areasWire = await transport.request<AdminDeliveryArea[]>({
                method: 'GET',
                path: `/catalogue/delivery-zones/${encodeURIComponent(id)}/areas`,
            });

            return mapDeliveryZoneAdmin(showEnvelope.data.delivery_zone, {
                areas: areasWire.map(mapServiceAreaFromDeliveryArea),
            });
        },

        async getZoneWindows(zoneId: DeliveryZoneId): Promise<readonly DeliveryWindowId[]> {
            const envelope = await transport.requestEnvelope<{
                readonly delivery_window_ids: readonly string[];
            }>({
                method: 'GET',
                path: `/catalogue/delivery-zones/${encodeURIComponent(String(zoneId))}/windows`,
            });
            return envelope.data.delivery_window_ids.map((id) => DeliveryWindowId.unsafe(id));
        },

        async listDeliveryWindows(): Promise<readonly DeliveryWindow[]> {
            const windows = await transport.request<WireDeliveryWindow[]>({
                method: 'GET',
                path: '/catalogue/delivery-windows',
            });
            return windows.map(mapDeliveryWindow);
        },

        async getBranchOperating(branchId: KitchenBranchId): Promise<BranchOperating> {
            const envelope = await transport.requestEnvelope<WireBranchOperatingDay[]>({
                method: 'GET',
                path: '/kitchen/branch-operating',
            });
            const meta = envelope.meta as BranchOperatingEnvelope['meta'];

            return mapBranchOperating(branchId, envelope.data, meta.timezone);
        },
    };

    return reads;
}
