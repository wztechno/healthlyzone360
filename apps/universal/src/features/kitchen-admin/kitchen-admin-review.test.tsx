import { apiFailure, throwFailure } from '@healthy360/api-client/contracts';
import type {
    AdminEntityMeta,
    AllergenClass,
    BranchOperating,
    IngredientAdmin,
    MealAdmin,
    PriceListAdmin,
    ProductAdmin,
    RecipeAdminFilter,
    RecipeAdminSummary,
} from '@healthy360/api-client/contracts';
import {
    AllergenCode,
    IngredientId,
    KitchenBranchId,
    MealId,
    PriceListId,
    ProductId,
    RecipeId,
    RoleId,
} from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import {
    MEMBER_PERMISSIONS,
    TEST_BRANCH_ID,
    kitchenManagerSession,
    testActiveContext,
    testMeResponse,
    testMembership,
    testOrganisation,
    FINANCE_MANAGER_PERMISSIONS,
} from '../../testing/session-fixtures.ts';
import { page } from '../../testing/stub-repositories.ts';
import type { RepositoryOverrides } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { ENTITY_FAMILIES } from './entity-registry.ts';
import {
    REVIEWABLE_FAMILY_KEYS,
    buildReviewQueue,
    editorHref,
    ingredientReviewItems,
    isBlocked,
    isBlockingReason,
    priceListReviewItems,
    productReviewItems,
    recipeReviewItems,
    reviewRowTestId,
} from './review-queue.ts';
import type { ReviewSources } from './review-queue.ts';
import { KitchenHomeScreen } from './screens/kitchen-home-screen.tsx';
import { withReturnTo } from '../../navigation/return-to.ts';
import { ReviewScreen } from './screens/review-screen.tsx';
import { Dimensions } from 'react-native';
import { getRecordAction } from '../../testing/record-actions.ts';

/**
 * These screens draw their tables through `DataTable`, which only lays out columns at `md` and
 * above; React Native's Jest window is 750px. Desk width for the whole file, restored afterwards.
 */
const narrowWindow = Dimensions.get('window');
const narrowScreen = Dimensions.get('screen');
beforeAll(() => {
    Dimensions.set({
        window: { ...narrowWindow, width: 1440, height: 900 },
        screen: { ...narrowScreen, width: 1440, height: 900 },
    });
});
afterAll(() => {
    Dimensions.set({ window: narrowWindow, screen: narrowScreen });
});
/**
 * The publication review queue (K1.8), against a world this file declares.
 *
 * Nothing here stubs a hook: the screens run through `Repositories`, and every record the queue is
 * built from is authored below. That matters more on this screen than on most — the queue's whole
 * job is to *count* and *classify*, so a fixture world would have made every count assertion a
 * statement about somebody else's seed rather than about the code under test.
 *
 * Five things this file exists to prove, in rough order of how badly it would matter if they were
 * wrong:
 *
 * 1. **A quarantined record is visible without anybody having to go looking for it.** The whole
 *    slice exists because a food-safety quarantine that only shows up if you happen to open the
 *    right family is a quarantine that gets published around. A `review_required` ingredient has to
 *    appear on this screen from a cold start, with the reason stated.
 * 2. **The queue aggregates rather than picking a family.** Six families answer at once, and a row
 *    that carries two reasons carries both rather than the first one found. The recipe half is the
 *    sharp case: `statuses` and `staleOnly` are separate server filters with no union, so the same
 *    recipe can arrive twice and must be rendered once.
 * 3. **The deep link points at the right editor and the right record.** A queue whose links were
 *    built by string concatenation somewhere would be one refactor away from sending a person to
 *    `/kitchen/products/<a-recipe-id>`, and this is the only screen where every link crosses
 *    families. A meal is the sharp case: it is a recipe in the book, so its link is its recipe's.
 * 4. **All-clear is honest.** It names what was checked, because a green state whose scope is
 *    unstated is indistinguishable from a query that quietly returned nothing.
 * 5. **The permission boundary holds**, and the hub card and the screen agree — they read one cache
 *    entry precisely so they cannot disagree.
 */

jest.mock('expo-router', () => {
    const push = jest.fn();
    const replace = jest.fn();
    const setParams = jest.fn();
    return {
        __esModule: true,
        useRouter: () => ({ push, replace, setParams, back: jest.fn() }),
        usePathname: () => '/kitchen/review',
        useLocalSearchParams: () => ({}),
        Redirect: () => null,
        Link: ({ children }: { children: ReactNode }) => children,
        Slot: () => null,
        Stack: () => null,
        __push: push,
        __replace: replace,
        __setParams: setParams,
    };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as {
    __push: jest.Mock;
    __replace: jest.Mock;
    __setParams: jest.Mock;
};

beforeEach(() => {
    routerMock.__push.mockClear();
    routerMock.__replace.mockClear();
});

/** Waits for an element, with the same contention headroom the other kitchen suites document. */
function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 20_000 },
    );
}

/* ------------------------------------------------------------------------------------------------
 * Pure builders
 * ---------------------------------------------------------------------------------------------- */

function meta(overrides: Partial<AdminEntityMeta> = {}): AdminEntityMeta {
    return {
        lockVersion: 1,
        status: 'draft',
        updatedAt: '2026-08-01T09:00:00.000Z',
        updatedByName: 'Rana Haddad',
        ...overrides,
    };
}

function ingredient(overrides: Partial<IngredientAdmin> = {}): IngredientAdmin {
    return {
        id: IngredientId.unsafe('01935f6d-0000-7000-8000-00000000a001'),
        meta: meta(),
        name: { en: 'Burghul', ar: 'برغل' },
        slug: 'burghul',
        reference: null,
        subcategoryCode: null,
        categoryCode: 'store-cupboard',
        measurementUnit: 'g',
        purchaseUnit: null,
        composition: null,
        itemsPerUnit: null,
        gramsPerUnit: null,
        // Packaging's three, null on food — which every fixture in this file is.
        purchasePrice: null,
        wastePercent: null,
        capacity: null,
        b2bPrice: null,
        b2cPrice: null,
        unitPrice: null,
        isSellable: false,
        costPer100g: null,
        per100g: null,
        nutritionDerivedFromVersionId: null,
        nutritionEstimated: null,
        nutritionNote: null,
        allergens: [],
        dietClassifications: [],
        dietsAssessed: false,
        aliases: [],
        organisationId: null,
        // A platform row the caller may write: this suite is about the quarantine banner, not about
        // who owns the library, and a read-only fixture would disable the form it asserts on.
        forkedFromId: null,
        isEditable: true,
        notes: null,
        ...overrides,
    };
}

function recipe(overrides: Partial<RecipeAdminSummary> = {}): RecipeAdminSummary {
    return {
        id: RecipeId.unsafe('01935f6d-0000-7000-8000-00000000b001'),
        meta: meta({ status: 'published' }),
        name: { en: 'Lamb and burghul', ar: 'لحم وبرغل' },
        slug: 'lamb-and-burghul',
        reference: null,
        sourceKind: null,
        recipeCategory: null,
        kitchenId: '01935f6d-0000-7000-8000-00000000f000' as RecipeAdminSummary['kitchenId'],
        currentVersionNumber: 1,
        versionCount: 1,
        lineCount: 1,
        // The default mirrors `meta.status` above. A quarantined fixture overrides both, which is
        // now the honest shape: the queue reads the identity's status and it is derived from this.
        currentVersionStatus: 'published',
        allergenCodes: [],
        ...overrides,
    };
}

function meal(overrides: Partial<MealAdmin> = {}): MealAdmin {
    return {
        id: MealId.unsafe('01935f6d-0000-7000-8000-00000000c001'),
        meta: meta(),
        name: { en: 'Herb garden bowl', ar: 'وعاء الأعشاب' },
        description: { en: '', ar: '' },
        kitchenCategory: null,
        kitchenSubcategory: null,
        composition: null,
        kitchenId: '01935f6d-0000-7000-8000-00000000f000' as MealAdmin['kitchenId'],
        recipeId: null,
        recipeVersionId: null,
        productionMode: null,
        ingredientId: null,
        sellsFromFinishedStock: false,
        netContentQuantity: null,
        netContentUnitId: null,
        portionFactor: 1,
        mealTypes: [],
        dietClassifications: [],
        allergens: [],
        channelAvailability: [],
        availability: [],
        imagePlaceholderId: 'meal-1',
        marginPercent: null,
        ...overrides,
    };
}

function emptySources(): ReviewSources {
    return {
        ingredients: [],
        quarantinedRecipes: [],
        staleRecipes: [],
        products: [],
        meals: [],
        plans: [],
        priceLists: [],
    };
}

describe('the review model', () => {
    it('leaves out records on a page the reader cannot open, and does not count them', () => {
        const sources: ReviewSources = {
            ...emptySources(),
            ingredients: [ingredient({ meta: meta({ status: 'review_required' }) })],
        };

        expect(buildReviewQueue(sources).total).toBe(1);
        expect(
            buildReviewQueue(sources, (href) => !href.startsWith('/kitchen/ingredients')),
        ).toEqual({ sections: [], total: 0, blocked: 0 });
    });

    it('reports a quarantine as the blocking reason it is', () => {
        const [item] = ingredientReviewItems([
            ingredient({ meta: meta({ status: 'review_required' }) }),
        ]);

        expect(item?.reasons).toEqual([{ code: 'quarantined', count: null }]);
        expect(isBlocked(item!)).toBe(true);
        expect(isBlockingReason('quarantined')).toBe(true);
    });

    /**
     * A record that is merely unfinished is *not* blocked, and the distinction is the plan's rather
     * than a presentation choice: publication is refused structurally from a quarantine (§4.7), and
     * an unverified mapping is real work that nothing refuses.
     */
    it('separates work still to do from publication being refused', () => {
        const [item] = ingredientReviewItems([
            ingredient({
                allergens: [
                    {
                        allergenCode: AllergenCode.parse('gluten'),
                        containment: 'contains',
                        marketScope: [],
                        verification: 'unverified',
                        sourceNote: null,
                    },
                ],
            }),
        ]);

        expect(item?.reasons).toEqual([
            { code: 'draft', count: null },
            { code: 'unverifiedAllergens', count: 1 },
        ]);
        expect(isBlocked(item!)).toBe(false);
    });

    it('opens each ingredient row where it is fixed, and leaves a sold item’s own row out', () => {
        const quarantined = meta({ status: 'review_required' });
        const [library] = ingredientReviewItems([
            ingredient({ reference: 'ING-0042', meta: quarantined }),
        ]);
        expect(library?.href).toMatch(/^\/kitchen\/ingredients\//);

        const [box] = ingredientReviewItems([
            ingredient({ reference: 'PKG-0007', meta: quarantined }),
        ]);
        expect(box?.href).toMatch(/^\/kitchen\/packaging\//);

        // The row the import writes beside a sauce is not a raw material: the sauce is reviewed
        // as itself, under Recipes, where it is made.
        expect(
            ingredientReviewItems([ingredient({ reference: 'SAC-0012', meta: quarantined })]),
        ).toEqual([]);
    });

    it('says nothing about a record with nothing wrong with it', () => {
        expect(
            ingredientReviewItems([ingredient({ meta: meta({ status: 'published' }) })]),
        ).toEqual([]);
    });

    it('marks a name with one language still empty, because that alone blocks publication', () => {
        const [item] = ingredientReviewItems([ingredient({ name: { en: 'Burghul', ar: '  ' } })]);
        expect(item?.reasons).toEqual([
            { code: 'draft', count: null },
            { code: 'missingTranslation', count: null },
        ]);
    });

    /**
     * The sharp case. `RecipeAdminFilter` publishes `statuses` and `staleOnly` separately with no
     * union, so a quarantined *and* stale recipe arrives from both listings — and must be one row
     * carrying two reasons rather than two rows carrying one each.
     */
    it('merges a recipe that arrives from both listings into one row with both reasons', () => {
        const quarantined = recipe({ meta: meta({ status: 'review_required' }) });
        const items = recipeReviewItems([quarantined], [quarantined]);

        expect(items).toHaveLength(1);
        expect(items[0]?.reasons.map((reason) => reason.code)).toEqual([
            'quarantined',
            'derivationStale',
        ]);
    });

    it('counts the price entries that break the amount rule rather than only naming the list', () => {
        const list: PriceListAdmin = {
            id: PriceListId.unsafe('01935f6d-0000-7000-8000-00000000c201'),
            meta: meta({ status: 'draft' }),
            name: { en: 'Retail packs', ar: 'عبوات التجزئة' },
            currency: 'USD',
            kitchenId: '01935f6d-0000-7000-8000-00000000f000' as PriceListAdmin['kitchenId'],
            channels: ['b2c'],
            entries: [
                // Legal: a confirmed price carries an amount.
                {
                    item: { kind: 'meal', mealId: MealId.unsafe('m1') },
                    priceStatus: 'confirmed',
                    amountMinor: 2500,
                    effectiveFrom: '2026-08-01',
                    effectiveUntil: null,
                    note: null,
                },
                // Illegal both ways round — the `CHECK` the migration enforces, on screen.
                {
                    item: { kind: 'meal', mealId: MealId.unsafe('m2') },
                    priceStatus: 'confirmed',
                    amountMinor: null,
                    effectiveFrom: '2026-08-01',
                    effectiveUntil: null,
                    note: null,
                },
                {
                    item: { kind: 'meal', mealId: MealId.unsafe('m3') },
                    priceStatus: 'placeholder',
                    amountMinor: 900,
                    effectiveFrom: '2026-08-01',
                    effectiveUntil: null,
                    note: null,
                },
            ],
        };

        const [item] = priceListReviewItems([list]);
        expect(item?.reasons).toEqual([
            { code: 'draft', count: null },
            { code: 'inconsistentPrices', count: 2 },
        ]);
        expect(isBlocked(item!)).toBe(true);
    });

    it('surfaces unresolved import findings on a product', () => {
        const product: ProductAdmin = {
            id: ProductId.unsafe('01935f6d-0000-7000-8000-00000000c101'),
            meta: meta({ status: 'draft' }),
            name: { en: 'Mixed mezze tray', ar: 'صينية مزّة' },
            description: { en: 'Assorted', ar: 'متنوّعة' },
            categoryId: null,
            categoryCode: 'prepared-food',
            itemType: 'product',
            reference: null,
            kitchenCategory: null,
            kitchenSubcategory: null,
            composition: null,
            kitchenId: '01935f6d-0000-7000-8000-00000000f000' as ProductAdmin['kitchenId'],
            isMarketPriced: false,
            isAssorted: true,
            netContentQuantity: null,
            netContentUnitId: null,
            packVariants: [],
            channelAvailability: [],
            recipeId: null,
            dietClassifications: [],
            dataQualityFlags: ['dual_pack_single_price', 'assorted_members_expanded'],
            imagePlaceholderId: 'product-mixed-mezze-tray',
        };

        expect(productReviewItems([product])[0]?.reasons).toEqual([
            { code: 'draft', count: null },
            { code: 'dataQuality', count: 2 },
        ]);
    });

    /**
     * Ordering is a decision, not an accident: a record nobody can publish outranks one that merely
     * needs finishing, and among equals the one that has been sitting longest is the one to look at.
     */
    it('orders blocked rows first, then oldest change first', () => {
        const queue = buildReviewQueue({
            ...emptySources(),
            ingredients: [
                ingredient({
                    id: IngredientId.unsafe('01935f6d-0000-7000-8000-00000000a002'),
                    name: { en: 'Recent unfinished', ar: '' },
                    meta: meta({ updatedAt: '2026-08-02T09:00:00.000Z' }),
                }),
                ingredient({
                    id: IngredientId.unsafe('01935f6d-0000-7000-8000-00000000a003'),
                    name: { en: 'Older unfinished', ar: '' },
                    meta: meta({ updatedAt: '2026-07-01T09:00:00.000Z' }),
                }),
                ingredient({
                    id: IngredientId.unsafe('01935f6d-0000-7000-8000-00000000a004'),
                    name: { en: 'Blocked', ar: 'محجوز' },
                    meta: meta({
                        status: 'review_required',
                        updatedAt: '2026-08-02T10:00:00.000Z',
                    }),
                }),
            ],
        });

        expect(queue.sections[0]?.items.map((item) => item.name.en)).toEqual([
            'Blocked',
            'Older unfinished',
            'Recent unfinished',
        ]);
        expect(queue.total).toBe(3);
        expect(queue.blocked).toBe(1);
    });

    it('drops a family with nothing to report rather than rendering an empty heading', () => {
        const queue = buildReviewQueue({
            ...emptySources(),
            meals: [meal({ meta: meta({ status: 'review_required' }) })],
        });

        // A meal is filed under the recipe book, so Recipes is the one heading with a row in it.
        expect(queue.sections.map((section) => section.familyKey)).toEqual(['recipes']);
    });

    /**
     * A meal is a recipe in the book: its row is keyed and addressed by its recipe, so a meal and its
     * own recipe arriving together are one row carrying both sets of reasons. A meal with no recipe
     * keeps its own id, and its link is the item address that offers to start one.
     */
    it('files a meal under its recipe, one row with the recipe’s, or at its item address without one', () => {
        const linked = recipe({ meta: meta({ status: 'draft' }), currentVersionStatus: 'draft' });
        const unlinkedId = '01935f6d-0000-7000-8000-00000000c003';

        const queue = buildReviewQueue({
            ...emptySources(),
            quarantinedRecipes: [linked],
            meals: [
                meal({
                    id: MealId.unsafe('01935f6d-0000-7000-8000-00000000c002'),
                    recipeId: linked.id,
                    meta: meta({ status: 'review_required' }),
                    name: { en: 'Lamb bowl', ar: '' },
                }),
                meal({ id: MealId.unsafe(unlinkedId) }),
            ],
        });

        expect(queue.sections.map((section) => section.familyKey)).toEqual(['recipes']);
        const items = queue.sections[0]?.items ?? [];
        expect(items).toHaveLength(2);

        // The recipe's row, at the recipe's address, with the meal's reasons after its own — once each.
        const merged = items.find((item) => item.id === String(linked.id));
        expect(merged?.name).toEqual(linked.name);
        expect(merged?.href).toBe(`/kitchen/recipes/${String(linked.id)}`);
        expect(merged?.reasons.map((reason) => reason.code)).toEqual([
            'draft',
            'quarantined',
            'missingTranslation',
        ]);
        expect(isBlocked(merged!)).toBe(true);

        const unlinked = items.find((item) => item.id === unlinkedId);
        expect(unlinked?.href).toBe(`/kitchen/recipes/item/${unlinkedId}?kind=meal`);
        expect(unlinked?.reasons).toEqual([{ code: 'draft', count: null }]);
    });

    it('is empty, and reports zero, when nothing needs review', () => {
        expect(buildReviewQueue(emptySources())).toEqual({ sections: [], total: 0, blocked: 0 });
    });

    /**
     * Deep links come from the registry rather than from a second table of paths, which is what
     * keeps `/kitchen/products/<a-recipe-id>` from ever being constructible.
     */
    it('builds every deep link from the entity registry', () => {
        for (const familyKey of REVIEWABLE_FAMILY_KEYS) {
            const family = ENTITY_FAMILIES.find((candidate) => candidate.key === familyKey);
            expect(family).toBeDefined();
            expect(editorHref(familyKey, 'abc')).toBe(`${family?.href ?? ''}/abc`);
        }
        expect(editorHref('no-such-family', 'abc')).toBeNull();
    });

    it('carries the record identifier into the link, not the family name', () => {
        const [item] = ingredientReviewItems([
            ingredient({
                id: IngredientId.unsafe('01935f6d-0000-7000-8000-00000000a0ff'),
                meta: meta({ status: 'review_required' }),
            }),
        ]);
        expect(item?.href).toBe('/kitchen/ingredients/01935f6d-0000-7000-8000-00000000a0ff');
    });

    it('has a registry entry for every family it can report on', () => {
        const keys = new Set(ENTITY_FAMILIES.map((family) => family.key));
        for (const familyKey of REVIEWABLE_FAMILY_KEYS) expect(keys.has(familyKey)).toBe(true);
        // …and the queue itself is one, so the hub can offer it like any other card.
        expect(keys.has('review')).toBe(true);
    });
});

/* ------------------------------------------------------------------------------------------------
 * The world the screens read
 * ---------------------------------------------------------------------------------------------- */

/**
 * The one record this slice exists to surface: quarantined, and last touched by the import rather
 * than by a person — which is what the row's provenance line has to say.
 */
const QUARANTINED_INGREDIENT = ingredient({
    id: IngredientId.unsafe('01935f6d-0000-7000-8000-00000000a0c1'),
    name: { en: 'Burghul', ar: 'برغل' },
    meta: meta({ status: 'review_required', updatedByName: null }),
});

/**
 * What a test authors into the six families. Anything omitted is a family with nothing to report.
 *
 * Plans have no member here because no case in this file turns on one — the plan listing always
 * answers empty, which is a family with nothing to report and is stated as such below.
 */
interface AuthoredWorld {
    readonly ingredients?: readonly IngredientAdmin[];
    readonly quarantinedRecipes?: readonly RecipeAdminSummary[];
    readonly staleRecipes?: readonly RecipeAdminSummary[];
    readonly products?: readonly ProductAdmin[];
    readonly meals?: readonly MealAdmin[];
    readonly priceLists?: readonly PriceListAdmin[];
}

/**
 * The seven listings `useReviewQueueQuery` folds into one request.
 *
 * `listRecipes` is the one that has to read its filter: the hook asks it twice — once for
 * `statuses: ['review_required']` and once for `staleOnly` — and answering both with the same rows
 * would manufacture the very double-counting the merge in `review-queue.ts` exists to prevent.
 */
function reviewListings(world: AuthoredWorld) {
    return {
        listIngredients: async () => page(world.ingredients ?? []),
        listRecipes: async (filter?: RecipeAdminFilter) =>
            page(
                filter?.staleOnly === true
                    ? (world.staleRecipes ?? [])
                    : (world.quarantinedRecipes ?? []),
            ),
        listProducts: async () => page(world.products ?? []),
        listMeals: async () => page(world.meals ?? []),
        listPlans: async () => page([]),
        listPriceLists: async () => page(world.priceLists ?? []),
    };
}

function reviewRepositories(world: AuthoredWorld = {}): RepositoryOverrides {
    return { kitchenAdmin: reviewListings(world) };
}

const ALLERGEN_CLASSES: readonly AllergenClass[] = ['gluten', 'milk', 'peanuts'].map((code) => ({
    code: AllergenCode.parse(code),
    name: { en: code, ar: `${code} بالعربية` },
    description: { en: `The ${code} class.`, ar: `فئة ${code}.` },
    markets: ['EU'],
    declarationThreshold: null,
    regulatoryReference: 'EU 1169/2011 Annex II',
    severeByDefault: false,
    isActive: true,
}));

function branchOperating(): BranchOperating {
    return {
        branchId: KitchenBranchId.unsafe(String(TEST_BRANCH_ID)),
        meta: {
            lockVersion: 1,
            updatedAt: '2026-08-01T09:00:00.000Z',
            updatedByName: 'Rana Haddad',
        },
        timeZone: 'Asia/Dubai',
        days: [1, 2, 3, 4, 5, 6, 7].map((weekday) =>
            weekday <= 5
                ? { weekday, opensAt: '08:00', closesAt: '20:00', orderCutOffAt: '16:00' }
                : { weekday, opensAt: null, closesAt: null, orderCutOffAt: null },
        ),
    };
}

/**
 * The hub reads the same review query the screen does *plus* one summary per family, because the
 * kitchen manager holds every workspace permission and so sees every card. Declaring all of them is
 * the point: a listing this file forgot would reject with `StubNotConfiguredError` naming it rather
 * than quietly rendering "Count unavailable" over the hole.
 */
function hubRepositories(world: AuthoredWorld = {}): RepositoryOverrides {
    const ingredients = world.ingredients ?? [];

    return {
        kitchenAdmin: {
            ...reviewListings(world),
            // The hub's ingredient card counts one status at a time, so this listing — unlike the
            // review query's — has to honour the filter it is sent.
            listIngredients: async (filter) => {
                const statuses = filter?.statuses;
                return page(
                    statuses === undefined
                        ? ingredients
                        : ingredients.filter((row) => statuses.includes(row.meta.status)),
                );
            },
            listZones: async () => page([]),
            listAllergenClasses: async () => ALLERGEN_CLASSES,
            getBranchOperating: async () => branchOperating(),
        },
        kitchenOps: {
            countLowStockLevels: async () => 0,
            countUnresolvedConsumptionExceptions: async () => 0,
        },
    };
}

/**
 * Somebody who belongs to an organisation and may do nothing in it — the registry's `member` role.
 *
 * This was `organisationOwnerSession`, built from a nine-code `ORGANISATION_OWNER_PERMISSIONS` that
 * happened to lack every catalogue code. An owner holds all forty-three, so the fixture was wrong
 * and the refusal it proved was an accident of the wrongness. `member` is the role that genuinely
 * cannot open a kitchen screen, which is what these tests were always reaching for.
 */
function organisationMemberSession() {
    return testMeResponse({
        memberships: [
            testMembership({
                organisation: testOrganisation({
                    name: 'Cedar Clinic',
                    slug: 'cedar-clinic',
                    type: 'clinic',
                }),
                roles: [
                    {
                        id: RoleId.unsafe('test-0000-role-0002'),
                        key: 'member',
                        name: 'Member',
                    },
                ],
            }),
        ],
        activeContext: testActiveContext({ permissions: MEMBER_PERMISSIONS }),
    });
}

/* ------------------------------------------------------------------------------------------------
 * The screen
 * ---------------------------------------------------------------------------------------------- */

describe('the review queue screen', () => {
    it('shows a quarantined record from a cold start, with the reason stated', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        await untilVisible('kitchen-review-screen');
        await untilVisible('kitchen-review-table-list');

        const row = reviewRowTestId('ingredients', String(QUARANTINED_INGREDIENT.id));
        await untilVisible(row);

        expect(screen.getByTestId(`${row}-reason-quarantined`)).toBeTruthy();
        expect(screen.getByTestId(`${row}-status`)).toHaveTextContent(/Awaiting review/);
        expect(screen.getByTestId(`${row}-name`)).toHaveTextContent(QUARANTINED_INGREDIENT.name.en);
        // Provenance: nobody is named, so the line gives the time alone — never whoever last
        // signed in, and no longer "the import", which every hand-made row used to claim too.
        expect(screen.getByTestId(`${row}-updated`)).toHaveTextContent(/Last changed/);
        expect(screen.getByTestId(`${row}-updated`)).not.toHaveTextContent(/import/);
    });

    it('leads with a summary that counts what is blocked separately from what is unfinished', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        // The figures, not the bar: the bar is drawn while the queue is still in flight.
        await untilVisible('kitchen-review-toolbar-figure-all-value');
        // Counted figures, not a sentence: one record shown, and that one is refused publication.
        expect(screen.getByTestId('kitchen-review-toolbar-figure-all-value')).toHaveTextContent(
            '1',
        );
        expect(screen.getByTestId('kitchen-review-toolbar-figure-blocked-value')).toHaveTextContent(
            '1',
        );
        expect(
            screen.getByTestId('kitchen-review-toolbar-figure-unblocked-value'),
        ).toHaveTextContent('0');
    });

    it('opens a read-only window from the row, whose one action is the record’s own editor', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        const row = reviewRowTestId('ingredients', String(QUARANTINED_INGREDIENT.id));
        await untilVisible(`${row}-view`);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${row}-view`));
        });

        await untilVisible('kitchen-review-window');
        // The view is an address, so an editor opened from it can come back to it.
        expect(routerMock.__setParams).toHaveBeenCalledWith({
            view: String(QUARANTINED_INGREDIENT.id),
        });
        expect(screen.getByTestId('kitchen-review-window-title')).toHaveTextContent(
            QUARANTINED_INGREDIENT.name.en,
        );
        expect(screen.getByTestId('kitchen-review-window-note')).toHaveTextContent(
            /Nothing is resolved from this window/,
        );

        const action = await getRecordAction(
            'kitchen-review-window',
            'kitchen-review-window-primary',
        );
        await act(async () => {
            fireEvent.press(action);
        });

        // The editor, carrying the way back to this record's page in the queue.
        expect(routerMock.__push).toHaveBeenCalledWith(
            withReturnTo(
                `/kitchen/ingredients/${String(QUARANTINED_INGREDIENT.id)}`,
                `/kitchen/review?view=${String(QUARANTINED_INGREDIENT.id)}`,
            ),
        );
    });

    it('narrows to blocked records without calling a filtered queue all clear', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        await untilVisible('kitchen-review-toolbar-figure-unblocked');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-review-toolbar-figure-unblocked'));
        });

        await untilVisible('kitchen-review-filtered-empty');
        expect(screen.queryByTestId('kitchen-review-clear')).toBeNull();
        expect(screen.getByTestId('kitchen-review-toolbar-result')).toHaveTextContent('0 of 1');
    });

    it('narrows to a last-changed window by the Period shortcut, and All restores it', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        await untilVisible('kitchen-review-filter-period-trigger');
        // The table's Show columns rides at the bar's end, as on Stock gaps.
        expect(screen.getByTestId('kitchen-review-table-list-columns-trigger')).toBeTruthy();
        expect(screen.getByTestId('kitchen-review-filter-from')).toBeTruthy();
        expect(screen.getByTestId('kitchen-review-filter-to')).toBeTruthy();

        // The record last changed months ago: Today leaves nothing, and says so without the all-clear.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-review-filter-period-trigger'));
            fireEvent.press(await screen.findByTestId('kitchen-review-filter-period-today'));
        });
        await untilVisible('kitchen-review-filtered-empty');
        expect(screen.queryByTestId('kitchen-review-clear')).toBeNull();
        expect(screen.getByTestId('kitchen-review-toolbar-figure-all-value')).toHaveTextContent(
            '0',
        );

        // The desk menu closes on a pick; a press that finds it still open shuts it, so press again.
        const trigger = 'kitchen-review-filter-period-trigger';
        await act(async () => {
            fireEvent.press(screen.getByTestId(trigger));
        });
        if (screen.queryByTestId('kitchen-review-filter-period-all') === null) {
            await act(async () => {
                fireEvent.press(screen.getByTestId(trigger));
            });
        }
        await act(async () => {
            fireEvent.press(await screen.findByTestId('kitchen-review-filter-period-all'));
        });
        await untilVisible('kitchen-review-table-list');
        expect(screen.getByTestId('kitchen-review-toolbar-result')).toHaveTextContent('1 of 1');
    });

    it('opens on the figures — no page title, scope footnotes or truncation banner', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        await untilVisible('kitchen-review-toolbar-figure-all-value');
        expect(screen.queryByTestId('kitchen-review-title')).toBeNull();
        expect(screen.queryByTestId('kitchen-review-scope')).toBeNull();
        expect(screen.queryByTestId('kitchen-review-not-checked')).toBeNull();
        expect(screen.queryByTestId('kitchen-review-truncated')).toBeNull();
    });

    it('gives Finance the record to read and no Edit, on the row or in the record', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession({
                activeContext: testActiveContext({ permissions: FINANCE_MANAGER_PERMISSIONS }),
            }),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });
        const row = reviewRowTestId('ingredients', String(QUARANTINED_INGREDIENT.id));
        await untilVisible(`${row}-view`);
        expect(screen.queryByTestId(`${row}-open`)).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${row}-view`));
        });
        await untilVisible('kitchen-review-window');
        expect(screen.queryByTestId('kitchen-review-window-actions')).toBeNull();
    });

    it('opens the record’s own editor at the record’s own address', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        const row = reviewRowTestId('ingredients', String(QUARANTINED_INGREDIENT.id));
        await untilVisible(`${row}-open`);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${row}-open`));
        });

        // Edit pressed on the table comes back to the table, not to a record page never opened.
        expect(routerMock.__push).toHaveBeenCalledWith(
            withReturnTo(
                `/kitchen/ingredients/${String(QUARANTINED_INGREDIENT.id)}`,
                '/kitchen/review',
            ),
        );
    });

    it('closes the record page from its own Back button', async () => {
        await renderStubScreen(<ReviewScreen view={String(QUARANTINED_INGREDIENT.id)} />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        await untilVisible('kitchen-review-window-close');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-review-window-close'));
        });

        await untilVisible('kitchen-review-screen');
        expect(screen.queryByTestId('kitchen-review-window')).toBeNull();
        expect(routerMock.__setParams).toHaveBeenCalledWith({ view: undefined });
    });

    /**
     * Aggregation across families, authored rather than assumed: two quarantined ingredients and a
     * quarantined recipe, all in the one table and told apart by the ID column.
     */
    it('puts every family in one table and tells them apart by the ID column', async () => {
        const second = ingredient({
            id: IngredientId.unsafe('01935f6d-0000-7000-8000-00000000a0c2'),
            reference: 'ING-0042',
            name: { en: 'Pita', ar: 'خبز' },
            meta: meta({ status: 'review_required' }),
        });
        const quarantinedRecipe = recipe({
            // An imported recipe's reference names its source file; only what follows `#` is shown.
            reference: 'v6-recipes.json#bbq-sauce-dip',
            meta: meta({ status: 'review_required' }),
        });

        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({
                ingredients: [QUARANTINED_INGREDIENT, second],
                quarantinedRecipes: [quarantinedRecipe],
            }),
        });

        await untilVisible('kitchen-review-table-list');

        const secondRow = reviewRowTestId('ingredients', String(second.id));
        const recipeRow = reviewRowTestId('recipes', String(quarantinedRecipe.id));
        await untilVisible(secondRow);
        await untilVisible(recipeRow);

        // One table: no per-family headings.
        expect(screen.queryByTestId('kitchen-review-section-ingredients')).toBeNull();
        expect(screen.queryByTestId('kitchen-review-section-recipes')).toBeNull();

        // The ID column is the record's own reference — and the family's name where it has none.
        expect(screen.getByTestId(`${secondRow}-reference`)).toHaveTextContent('ING-0042');
        expect(screen.getByTestId(`${recipeRow}-reference`)).toHaveTextContent(/^bbq-sauce-dip$/);
        expect(
            screen.getByTestId(
                `${reviewRowTestId('ingredients', String(QUARANTINED_INGREDIENT.id))}-reference`,
            ),
        ).toHaveTextContent('Ingredients');
    });

    it('pages the table at 18 rows and turns to the rest', async () => {
        const many = Array.from({ length: 19 }, (_, index) =>
            ingredient({
                id: IngredientId.unsafe(
                    `01935f6d-0000-7000-8000-0000000b${String(index).padStart(4, '0')}`,
                ),
                name: { en: `Queued ${String(index + 1)}`, ar: `صف ${String(index + 1)}` },
                meta: meta({ status: 'review_required' }),
            }),
        );

        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories({ ingredients: many }),
        });

        await untilVisible('kitchen-review-table-pagination');

        const shownFirst = many.filter((row) =>
            screen.queryByTestId(reviewRowTestId('ingredients', String(row.id))),
        );
        expect(shownFirst).toHaveLength(18);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-review-table-pagination-pages-next'));
        });

        // The one row the first page could not hold, and none of the eighteen before it.
        const shownSecond = many.filter((row) =>
            screen.queryByTestId(reviewRowTestId('ingredients', String(row.id))),
        );
        expect(shownSecond).toHaveLength(1);
    });

    it('celebrates an all-clear queue only alongside what it measured', async () => {
        // Nothing authored anywhere: every family answers with an empty page, which is the only
        // honest way to reach this state.
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: reviewRepositories(),
        });

        await untilVisible('kitchen-review-clear');
        expect(screen.getByTestId('kitchen-review-clear')).toHaveTextContent(
            /Nothing is waiting for review/,
        );
        expect(screen.queryByTestId('kitchen-review-table-list')).toBeNull();
    });

    it('renders skeletons before the answer', async () => {
        // A visible latency, so the pending frame is deterministically observable rather than a
        // race against a stub that resolves on a microtask. It is 250ms rather than a few frames
        // because the wait competes with every other worker for the machine: at 40ms a busy run
        // resolved the query before this assertion looked, and the file failed only in the full
        // suite. The test still finishes in well under a second.
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            latencyMs: 250,
            repositories: reviewRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        await untilVisible('kitchen-review-loading');
        await untilVisible('kitchen-review-screen');
        await untilVisible('kitchen-review-table-list');
    });

    it('offers a retry rather than a dead end when the queue cannot be read', async () => {
        await renderStubScreen(<ReviewScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...reviewListings({}),
                    // One of the seven fails, and the folded query fails with it — which is the
                    // behaviour under test: a queue that could not read a family must not render
                    // the all-clear state over the gap.
                    listIngredients: async () =>
                        throwFailure(apiFailure('server', { message: 'The catalogue is down.' })),
                },
            },
        });

        await untilVisible('kitchen-review-error');
        expect(screen.queryByTestId('kitchen-review-table-list')).toBeNull();
        expect(screen.queryByTestId('kitchen-review-clear')).toBeNull();
    });

    it('refuses a signed-in person whose role carries no catalogue permission', async () => {
        // No repository overrides at all: the gate refuses before the queue can ask for anything.
        await renderStubScreen(<ReviewScreen />, { session: organisationMemberSession() });

        await untilVisible('kitchen-review-forbidden');
        expect(screen.queryByTestId('kitchen-review-screen')).toBeNull();
        expect(screen.queryByTestId('kitchen-review-table-list')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The hub card
 * ---------------------------------------------------------------------------------------------- */

describe('the hub’s needs-review card', () => {
    it('counts the same queue the screen renders, and links to it', async () => {
        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: hubRepositories({ ingredients: [QUARANTINED_INGREDIENT] }),
        });

        await untilVisible('kitchen-family-review');
        await untilVisible('kitchen-family-review-total');

        // One quarantine is authored, and a quarantine is blocking, so both badges are present and
        // both say one. The line names the queue; its count is the pill, and the row's spoken label.
        expect(screen.getByTestId('kitchen-family-review-total')).toHaveTextContent(
            /Records to review/,
        );
        expect(screen.getByTestId('kitchen-home-attention-review')).toHaveAccessibleName(
            /1 needs? review/i,
        );
        // A regex, because `Badge` renders its icon glyph inside the same text content.
        expect(screen.getByTestId('kitchen-family-review-blocked')).toHaveTextContent(/1 blocked/);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-family-review-open'));
        });
        expect(routerMock.__push).toHaveBeenCalledWith('/kitchen/review');
    });

    it('says all clear rather than “0 blocked” when there is nothing to do', async () => {
        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: hubRepositories(),
        });

        await waitFor(
            () => {
                expect(screen.getByTestId('kitchen-family-review-total')).toHaveTextContent(
                    /All clear/,
                );
            },
            { timeout: 15_000 },
        );
        // A permanent "0 blocked" badge would be furniture, so there is not one.
        expect(screen.queryByTestId('kitchen-family-review-blocked')).toBeNull();
    });
});
