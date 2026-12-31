import { IngredientId } from '@healthy360/domain-types';
import type { AllergenCode, IngredientDiet } from '@healthy360/domain-types';

import type {
    AllergenClass,
    ApiFailure,
    IngredientAdmin,
    IngredientAdminFilter,
    IngredientCategoryAdmin,
    PublishableStatus,
} from '@healthy360/api-client/contracts';
import {
    PACKAGING_CATEGORY_CODE,
    PRODUCT_FAMILY_CATEGORY_CODES,
} from '@healthy360/api-client/contracts';
import type { IngredientReferenceSeries } from '@healthy360/api-client/contracts';
import { useLocale } from '@healthy360/i18n';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';

import { toFailure } from '../../../data/hooks.ts';
import { safeReturnTo, withQuery, withReturnTo } from '../../../navigation/return-to.ts';
import {
    KITCHEN_PAGE_SIZE,
    pagesInResult,
    topLevelCategories,
    useAllergenClassesQuery,
    useArchiveIngredientMutation,
    useIngredientCategoriesQuery,
    useIngredientPageQuery,
    useIngredientWholeSetQuery,
    useIngredientQuery,
} from '../../../data/kitchen-admin-hooks.ts';
import { displayName } from '../format.ts';
import { inStatuses, statusTally, withoutStatuses } from './use-catalogue-filters.ts';
import { useDestructiveRow } from './use-destructive-row.ts';
import {
    useListMemory,
    useRememberedCatalogueFilters,
    useRememberedFilter,
    useRememberedOpened,
    useRememberedPage,
    useRestoredPageFallback,
} from '../list-memory.ts';
import { RECORD_NOT_FOUND, useViewedRecord } from '../use-viewed-record.ts';

/** The ingredient `?view=` names, read on its own when the loaded page does not hold it. */
function useIngredientById(id: string | null) {
    const parsed = IngredientId.safeParse(id);
    const record = useIngredientQuery(parsed);
    return parsed === null ? RECORD_NOT_FOUND : record;
}

/**
 * Everything `/kitchen/ingredients` knows that is not a pixel — handoff §4.6.
 *
 * The split is the point: the list's *behaviour* survives the redesign untouched while its
 * presentation is rewritten from §4.1. So what moved here moved verbatim — the filter shape the
 * query key is built from, the client-side sort with its nulls-last rule, the page reset, the
 * archive sequence and the lock version it carries. Nothing was improved on the way across. A
 * redesign that also quietly changed which version a write is based on is a redesign nobody can
 * review.
 *
 * ## Sorting is the server's, and so it orders the catalogue rather than the page
 *
 * It was client-side while `IngredientAdminFilter` published no sort parameter, and the cost was
 * exactly what that implies: pressing "Name" on page 3 reordered the eighteen rows in front of the
 * reader and left the other three hundred where they were. A header that reorders a page is not a
 * sort of the list, and reads as one — a reader pressing "Unit price" to find the dearest
 * ingredient got the dearest of *these eighteen*.
 *
 * The filter now carries `sort`, `sortDirection` and `sortLanguage`, so the order is decided
 * beside the `COUNT` and the other filters. Two consequences follow. The sort is part of the
 * query key, so changing it is a request rather than a re-render; and it is part of the filter
 * object `useListPage` resets on, so changing it lands on page one — which is right, since every
 * row has just moved and page 3 of the old order names nothing.
 *
 * The language goes with it because the list draws the reader's own name and sorts on what it
 * draws: a catalogue ordered by `name_en` under an Arabic interface is in no order the reader can
 * see.
 *
 * ## The counts are over the loaded page, deliberately
 *
 * How many rows are shown of how many, how many are still draft, how many cannot publish for want
 * of an Arabic name — all three are counted over the page in hand, which is the only set this
 * screen actually has. A total the server has never sent would be a number invented to look
 * informative.
 *
 * There is no `density` here any more. The toolbar's S/M/L set is gone — the list is fixed at the
 * ladder's smallest step — so the state that existed only to join a control to a list had nothing
 * left to join.
 */

/**
 * The columns a header menu can order by — every one the design draws except Allergens.
 *
 * Allergens is left out on purpose: the cell is a *set* rendered as a comma run, and ordering a set
 * alphabetically by its first member sorts "Egg, Mustard" above "Milk" and below "Celery" for
 * reasons no reader can see. Its header still filters through the toolbar's search.
 */
export type IngredientSortKey =
    'reference' | 'name' | 'category' | 'unit' | 'unitPrice' | 'status' | 'updatedAt';
export type IngredientSortDirection = 'asc' | 'desc';

/**
 * The series this list shows, named so the type survives the filter object.
 *
 * Inline, TypeScript widens `'ING-'` to `string` inside an object literal and the filter refuses
 * it — which is the contract doing its job: the field admits the two series the ingredient table is
 * numbered in, and nothing else.
 */
const INGREDIENT_SERIES: IngredientReferenceSeries = 'ING-';

/** One frozen empty page, so "no rows yet" keeps the same identity across renders. */
const NO_ROWS: readonly IngredientAdmin[] = [];

/**
 * Which name column the `name` sort orders by, from the resolved locale.
 *
 * Arabic is the only script with a column of its own; everything else reads the English name, so
 * everything else sorts by it. Matched on the language subtag rather than the whole tag, because
 * the locale that arrives here is `ar-LB` as often as `ar`.
 */
function sortLanguageFor(locale: string): 'en' | 'ar' {
    return locale.toLowerCase().split('-')[0] === 'ar' ? 'ar' : 'en';
}

/** A row an import brought in without its nutrition or its allergens, and nobody has settled yet. */
export function isIncompleteIngredient(row: IngredientAdmin): boolean {
    return row.pendingNutrition != null || row.pendingAllergens != null;
}

export interface IngredientListState {
    /** The current page, in the order the request asked for. Empty while pending, never undefined. */
    readonly rows: readonly IngredientAdmin[];
    readonly isPending: boolean;
    readonly isFetching: boolean;
    readonly failure: ApiFailure | null;
    readonly refetch: () => void;

    readonly query: string;
    readonly setQuery: (query: string) => void;
    /** `''` when nothing is being searched for. The value the filter is built from. */
    readonly trimmed: string;
    readonly statuses: readonly PublishableStatus[];
    readonly setStatuses: (statuses: readonly PublishableStatus[]) => void;
    readonly category: string | null;
    readonly setCategory: (category: string | null) => void;
    /**
     * The allergen class the list is narrowed to, or `null`.
     *
     * One class, not a set. The column asks "show me the rows declaring this", and the endpoint
     * answers exactly that — a union of classes would have to be filtered on the loaded page, which
     * on a list seventeen pages deep narrows the page while the count goes on describing the whole
     * collection. Both containments match, because the column prints both.
     */
    readonly allergen: AllergenCode | null;
    readonly setAllergen: (allergen: AllergenCode | null) => void;
    /** The diet the list is narrowed to, or `null`. Filtered by the server, like the allergen. */
    readonly diet: IngredientDiet | null;
    readonly setDiet: (diet: IngredientDiet | null) => void;
    /** Every class the platform declares — the column filter's value list. */
    readonly allergenClasses: readonly AllergenClass[];
    /**
     * Only the rows with no unit price. Applied here rather than by the request —
     * `IngredientAdminFilter` has no parameter for it — so while it is on the rows, the count and
     * the pages come from the whole-set read, in its order rather than the list's sort.
     */
    readonly uncosted: boolean;
    readonly setUncosted: (uncosted: boolean) => void;
    /** Only the rows still owing nutrition or allergens. Filtered by the server. */
    readonly incomplete: boolean;
    readonly setIncomplete: (incomplete: boolean) => void;
    readonly incompleteCount: number;
    /** True when no filter of any kind is in force — the empty state branches on it. */
    readonly isUnfiltered: boolean;
    readonly clearFilters: () => void;
    /**
     * The top level of the tree only. The column filter sends `categoryCode` as the request's
     * `category`, which the server resolves against `ingredient_category_id` — a leaf code there
     * would match nothing, because a sub-categorised row keeps its leaf in a *second* column.
     * Filtering by leaf is a separate request parameter and a separate control.
     *
     * `packaging-disposables` is filtered out below. It *is* a branch of this tree — packaging and
     * food share the table — but offering it here would offer a choice that returns nothing, since
     * the list excludes that branch unconditionally. A filter option that can only ever produce an
     * empty page is worse than no option.
     *
     * `PRODUCT_FAMILY_CATEGORY_CODES` goes for the same reason and by a different route: Sauce,
     * Dressings, Beverage and Bread hold only the `SAC-`/`DRS-`/`PRD-`/`RSL-` rows the v6 import
     * writes beside its sellable lines, and this list keeps the `ING-` series alone. Same empty
     * page, same conclusion.
     */
    readonly categories: readonly IngredientCategoryAdmin[];
    /**
     * The whole tree, both levels — what a name lookup needs. The filter above wants the top level
     * only; a row's *leaf* still has to resolve to a name, and its code is not in that list.
     */
    readonly categoryTree: readonly IngredientCategoryAdmin[];

    readonly sortKey: IngredientSortKey;
    readonly sortDirection: IngredientSortDirection;
    readonly setSort: (key: IngredientSortKey, direction: IngredientSortDirection) => void;

    readonly page: number;
    readonly setPage: (page: number) => void;
    readonly totalPages: number;
    /** The server's count for the whole filtered set, or `null` before the first answer. */
    readonly total: number | null;
    readonly shown: number;
    /** The whole-set read behind the other cards has not landed yet. */
    readonly countsPending: boolean;
    /** The filter every read of this list is built from — what Export sends, so the file is the list. */
    readonly filter: IngredientAdminFilter;
    /**
     * Every row the filters match, every page of it — empty while `countsPending`. In the server's
     * whole-set order, **not** the list's sort: that read drops the sort from its key, so a caller
     * printing it orders it itself.
     */
    readonly everyRow: readonly IngredientAdmin[];
    /** Every row in scope — the filters bar the status — so the status figures do not zero each other. */
    readonly scopeCount: number;
    readonly statusCounts: Readonly<Record<PublishableStatus, number>>;
    readonly draftCount: number;
    readonly missingArabicCount: number;
    /** Rows with no unit price on file, so no cost per kilo can resolve downstream. */
    readonly uncostedCount: number;

    readonly openEditor: (ingredientId: string) => void;
    readonly createNew: () => void;
    /** The row the reader opened last — marked when they come back to the list. */
    readonly lastOpenedId: string | null;

    /**
     * The record the read-only View panel is showing, or `null`.
     *
     * The record itself rather than its id: the list already has every field the panel draws, so
     * re-fetching one row it is holding would put a spinner in front of an answer it already has.
     */
    readonly viewing: IngredientAdmin | null;
    readonly openView: (row: IngredientAdmin) => void;
    readonly closeView: () => void;

    readonly archiving: IngredientAdmin | null;
    readonly askToArchive: (row: IngredientAdmin) => void;
    readonly cancelArchive: () => void;
    /** Runs the archive at the version the list was showing. `onArchived` carries the row's name. */
    readonly confirmArchive: (onArchived: (name: string) => void) => void;
    readonly isArchivePending: boolean;
    readonly archiveFailure: ApiFailure | null;
}

/** `view` is the route's `?view=` — the record whose page is open (`use-viewed-record.ts`). */
export function useIngredientList(view?: string): IngredientListState {
    const router = useRouter();
    const rawReturn = useLocalSearchParams().returnTo;
    const listReturn = safeReturnTo(Array.isArray(rawReturn) ? rawReturn[0] : rawReturn);
    const { locale } = useLocale();
    // Search, filters, sort, page and the row last opened survive leaving the list for a record.
    const memory = useListMemory('kitchen.ingredients');

    const {
        query,
        setQuery,
        trimmed,
        statuses,
        setStatuses,
        isUnfiltered: searchAndStatusUnset,
        clear: clearSearchAndStatus,
    } = useRememberedCatalogueFilters(memory);
    const [category, setCategory] = useRememberedFilter<string | null>(memory, 'category', null);
    const [allergen, setAllergen] = useRememberedFilter<AllergenCode | null>(
        memory,
        'allergen',
        null,
    );
    const [diet, setDiet] = useRememberedFilter<IngredientDiet | null>(memory, 'diet', null);
    // Reference ascending, which is the order the codes were issued in and so the order a
    // kitchen already knows the library by. Sorting by name instead put the list in an order
    // that changes with the language.
    const [sortKey, setSortKey] = useRememberedFilter<IngredientSortKey>(
        memory,
        'sortKey',
        'reference',
    );
    const [sortDirection, setSortDirection] = useRememberedFilter<IngredientSortDirection>(
        memory,
        'sortDirection',
        'asc',
    );
    const [incomplete, setIncomplete] = useRememberedFilter<boolean>(memory, 'incomplete', false);
    const [uncosted, setUncostedFilter] = useRememberedFilter<boolean>(memory, 'uncosted', false);
    const [lastOpenedId, rememberOpened] = useRememberedOpened(memory);

    const filter = useMemo(
        () => ({
            /*
             * Food only, always.
             *
             * Packaging shares this table — it is filed under `packaging-disposables` — so the
             * ingredient list has to say what it means rather than take whatever the endpoint
             * returns. Without this the catalogue grows thirty-three rows of bin liners and
             * cutlery, which is exactly the complaint that once got the family moved to a table
             * of its own.
             *
             * Unconditional, and *not* dropped when the reader picks a category: the two
             * constraints are `AND`ed server-side, so a food category narrows within food and a
             * packaging one — which this list's own filter never offers — would correctly return
             * nothing. The repository refuses an exclusion whose code it cannot resolve, so this
             * cannot quietly stop applying.
             */
            excludeCategoryCode: PACKAGING_CATEGORY_CODE,
            /*
             * And everything that is not in the ingredient library's own series.
             *
             * The import writes an ingredient beside every sellable row it brings in — 43 `SAC-`
             * sauces, 19 `DRS-` dressings, 69 `PRD-`/`RSL-` product and resale lines — so a
             * formulation can name one. They belong to the pages that sell them. What is left is
             * the raw-material library, which is what this list is.
             *
             * A whitelist rather than exclusions, because the exclusions kept losing: filing cannot
             * separate the resale twins from real food, and deleting them cannot either — the next
             * import writes them back. A row either carries `ING-` or it does not, and `create` and
             * `fork` both assign one, so nothing a kitchen makes falls out of its own list.
             */
            referenceSeries: INGREDIENT_SERIES,
            ...(trimmed === '' ? {} : { query: trimmed }),
            ...(statuses.length === 0 ? {} : { statuses }),
            ...(category === null ? {} : { categoryCode: category }),
            ...(allergen === null ? {} : { allergenCodes: [allergen] }),
            ...(diet === null ? {} : { diet }),
            ...(incomplete ? { incomplete } : {}),
            sort: sortKey,
            sortDirection,
            sortLanguage: sortLanguageFor(locale),
        }),
        [trimmed, statuses, category, allergen, diet, incomplete, sortKey, sortDirection, locale],
    );

    const [page, setPage] = useRememberedPage(memory, filter);
    const ingredients = useIngredientPageQuery(filter, page);
    useRestoredPageFallback(memory, page, ingredients.isError, () => {
        setPage(1);
    });
    // Without the status, so the figures count every state in scope; `everyRow` re-applies it.
    const wholeSet = useIngredientWholeSetQuery(withoutStatuses(filter));
    const categories = useIngredientCategoriesQuery();
    const allergenClasses = useAllergenClassesQuery();
    const archive = useDestructiveRow(useArchiveIngredientMutation(), (row: IngredientAdmin) => ({
        ingredientId: row.id,
        request: { lockVersion: row.meta.lockVersion },
    }));

    // The figures count every page the filters match, not the eighteen rows on this one.
    const scopeRows = wholeSet.data ?? NO_ROWS;
    const everyRow = useMemo(() => inStatuses(scopeRows, statuses), [scopeRows, statuses]);
    const uncostedRows = useMemo(
        () => everyRow.filter((row) => row.unitPrice === null),
        [everyRow],
    );

    // Uncosted is narrowed here, so its pages are cut from the whole set rather than requested.
    const uncostedPage = useMemo(
        () => uncostedRows.slice((page - 1) * KITCHEN_PAGE_SIZE, page * KITCHEN_PAGE_SIZE),
        [uncostedRows, page],
    );
    const rows = uncosted
        ? wholeSet.data === undefined
            ? undefined
            : uncostedPage
        : ingredients.data?.items;
    const total = uncosted
        ? wholeSet.data === undefined
            ? null
            : uncostedRows.length
        : (ingredients.data?.totalCount ?? null);
    const totalPages = uncosted
        ? Math.ceil(uncostedRows.length / KITCHEN_PAGE_SIZE)
        : (pagesInResult(ingredients.data) ?? 0);
    const source = uncosted ? wholeSet : ingredients;

    /*
     * The page as the server ordered it. Frozen empty while there is none, so "no rows yet" keeps
     * one identity across renders — `?? []` would be a fresh array each time, and so a fresh
     * identity for the three counts below and for everything downstream memoising on `rows`.
     */
    const pageRows = rows ?? NO_ROWS;
    const viewed = useViewedRecord(
        view,
        pageRows,
        (row) => String(row.id),
        source.isSuccess && !source.isFetching,
        { useLookup: useIngredientById },
    );

    const statusCounts = useMemo(() => statusTally(scopeRows), [scopeRows]);
    const draftCount = statusCounts.draft;
    const missingArabicCount = everyRow.filter(
        (row) => displayName(row.name, locale).isFallback,
    ).length;
    const uncostedCount = uncostedRows.length;
    const incompleteCount = everyRow.filter(isIncompleteIngredient).length;

    return {
        rows: pageRows,
        isPending: source.isPending,
        isFetching: source.isFetching,
        failure: toFailure(source.error),
        refetch: () => {
            void source.refetch();
        },

        query,
        setQuery,
        trimmed,
        statuses,
        setStatuses,
        category,
        setCategory,
        allergen,
        setAllergen,
        diet,
        setDiet,
        allergenClasses: allergenClasses.data ?? [],
        uncosted,
        setUncosted: (next) => {
            setUncostedFilter(next);
            // Not part of the request's filter, so the remembered page does not reset on its own.
            setPage(1);
        },
        incomplete,
        setIncomplete,
        incompleteCount,
        isUnfiltered:
            searchAndStatusUnset &&
            category === null &&
            allergen === null &&
            diet === null &&
            !incomplete &&
            !uncosted,
        clearFilters: () => {
            clearSearchAndStatus();
            setCategory(null);
            setAllergen(null);
            setDiet(null);
            setIncomplete(false);
            setUncostedFilter(false);
        },
        categories: topLevelCategories(categories.data).filter(
            (entry) =>
                entry.code !== PACKAGING_CATEGORY_CODE &&
                !PRODUCT_FAMILY_CATEGORY_CODES.includes(entry.code),
        ),
        categoryTree: categories.data ?? [],

        sortKey,
        sortDirection,
        setSort: (key, direction) => {
            setSortKey(key);
            setSortDirection(direction);
        },

        page,
        setPage,
        totalPages,
        total,
        countsPending: wholeSet.isPending,
        filter,
        everyRow: uncosted ? uncostedRows : everyRow,
        // Rows up to the end of this page: 18 of 306 on the first, 36 on the second.
        shown: Math.min(page * KITCHEN_PAGE_SIZE, total ?? pageRows.length),
        scopeCount: scopeRows.length,
        statusCounts,
        draftCount,
        missingArabicCount,
        uncostedCount,

        openEditor: (ingredientId) => {
            rememberOpened(ingredientId);
            // From the record's page, the editor's Cancel, Save and trail come back to it.
            router.push(
                withReturnTo(
                    `/kitchen/ingredients/${ingredientId}`,
                    viewed.viewingId === ingredientId
                        ? // The list's own way back rides along — to Requirements, say.
                          withReturnTo(
                              withQuery('/kitchen/ingredients', { view: ingredientId }),
                              listReturn,
                          )
                        : null,
                ) as never,
            );
        },
        createNew: () => {
            router.push('/kitchen/ingredients/new' as never);
        },
        lastOpenedId,

        viewing: viewed.viewing,
        openView: (row) => {
            rememberOpened(String(row.id));
            viewed.setViewing(row);
        },
        closeView: () => {
            viewed.setViewing(null);
        },

        archiving: archive.target,
        askToArchive: archive.ask,
        cancelArchive: archive.cancel,
        confirmArchive: archive.confirm,
        isArchivePending: archive.isPending,
        archiveFailure: archive.failure,
    };
}
