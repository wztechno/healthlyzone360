import { forgetColumnChoice, rememberColumnChoice } from '@healthy360/design-system';
import {
    PACKAGING_CATEGORY_CODE,
    RECIPE_SELLER_KINDS,
    apiFailure,
    conflictFailure,
    throwFailure,
} from '@healthy360/api-client/contracts';
import type {
    AdminEntityMeta,
    CostAmount,
    CursorPage,
    IngredientAdmin,
    IngredientAdminFilter,
    IngredientAssistSuggestion,
    IngredientCategoryAdmin,
    ItemPacks,
    MealAdmin,
    NutritionReferenceCandidate,
    ProductAdmin,
    RecipeAdmin,
    RecipeAdminFilter,
    RecipeAdminSummary,
    AllergenClass,
    RecipeAllergenDeclaration,
    RecipeComputedCost,
    RecipeLine,
    RecipeRollupDraft,
    RecipeRollupPreview,
    RecipeSoldAs,
    RecipeVersionAdmin,
    RecipeVersionSummary,
    TechnicalSheetAdmin,
} from '@healthy360/api-client/contracts';
import {
    AllergenCode,
    IngredientId,
    KitchenId,
    MealId,
    PriceListId,
    ProductId,
    RecipeId,
    RoleId,
} from '@healthy360/domain-types';
import type { RecipeVersionId } from '@healthy360/domain-types';
import type { NutritionFacts } from '@healthy360/nutrition';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import type { ReactNode } from 'react';

import { recipeRollupHash } from '../../data/kitchen-admin-hooks.ts';
import {
    KITCHEN_MANAGER_PERMISSIONS,
    MEMBER_PERMISSIONS,
    TEST_ORGANISATION_ID,
    kitchenManagerSession,
    testActiveContext,
    testMeResponse,
    testMembership,
    testOrganisation,
    kitchenManagerSessionWithout,
} from '../../testing/session-fixtures.ts';
import { page } from '../../testing/stub-repositories.ts';
import { withDeskWidth } from '../../testing/desk-width.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { withReturnTo } from '../../navigation/return-to.ts';
import { recipePhotoId } from './catalogue/recipe-columns.tsx';
import {
    costPerServing,
    currencySymbol,
    moveInList,
    normaliseQuantity,
    parseQuantity,
    rollupWarningKey,
    unitsInDimension,
    withoutMinus,
} from './format.ts';
import { usePacksTab } from './packs-prices-section.tsx';
import { RecipeEditScreen } from './screens/recipe-edit-screen.tsx';
import { RecipesScreen } from './screens/recipes-screen.tsx';
import { TechnicalSheetPanel } from './technical-sheet-panel.tsx';
import { getRecordAction } from '../../testing/record-actions.ts';

/** What the recipe book calls a recipe nothing sells. */
const ONLY_IN_RECIPES = 'Only used in other recipes';

/**
 * The recipe half of the kitchen workspace, against a world this file declares.
 *
 * Nothing here stubs a hook: the screens still run through `Repositories`, the interface production
 * speaks. What changed with the mock world's removal is where the data comes from — every recipe,
 * every version, every line and every rejection below is authored here and handed to
 * `renderStubScreen`, so "three lines" is a statement about what this test wrote rather than about
 * somebody else's fixture.
 *
 * Five things this file exists to prove:
 *
 * 1. **A version is a real thing.** A published version is read-only, opening a draft from it asks
 *    for the successor (`createRecipeVersion`) rather than writing to the frozen one, and the
 *    editor rebases onto whatever came back.
 * 2. **The line editor keeps its promises.** Stable keys across a move, an undo that restores a row
 *    to *its own position*, a live-region announcement that names where the row landed, and no
 *    silent de-duplication of an ingredient that legitimately appears twice.
 * 3. **The roll-up preview never lies while it is thinking.** A structural edit refreshes at once, a
 *    quantity being typed waits, and in both cases the previous allergen list stays on screen —
 *    dimmed and `aria-busy` — rather than blanking to "no allergens".
 * 4. **Publication is a gate, not a button.** The happy path sends `publishRecipe` at the version it
 *    was looking at; a quarantined recipe cannot be published however hard the button is pressed;
 *    and ingredients carrying no allergen determination are named, with a route to fix each one.
 * 5. **The two safety mechanisms fire here too.** A stale lock version produces the conflict dialog,
 *    and leaving with unsaved lines asks first.
 */

/**
 * Route parameters are the one thing the list cannot reach through a repository, so the router is
 * mocked rather than rendered — the seam `../catalogue/catalogue.test.tsx` uses. `params` is
 * mutable so a test can put `?kind=` in front of the book exactly the way a shared link would, and
 * `setParams` is captured because the kind strip writes the URL rather than a copy of it. The mock
 * does not feed a write back into `params`, so a test asserts the write itself.
 */
const routerState: { params: Record<string, string> } = { params: {} };

jest.mock('expo-router', () => {
    const push = jest.fn();
    const replace = jest.fn();
    const setParams = jest.fn();
    // History, as the editor's Cancel reads it: there is a page to step back to.
    const back = jest.fn();
    const canGoBack = jest.fn(() => true);
    const dismissTo = jest.fn();
    return {
        __esModule: true,
        useRouter: () => ({
            push,
            replace,
            setParams,
            back,
            canGoBack,
            dismissTo,
            prefetch: jest.fn(),
        }),
        usePathname: () => '/kitchen/recipes',
        useLocalSearchParams: () => routerState.params,
        Redirect: () => null,
        Link: ({ children }: { children: ReactNode }) => children,
        Slot: () => null,
        Stack: () => null,
        __push: push,
        __replace: replace,
        __setParams: setParams,
        __back: back,
        __dismissTo: dismissTo,
    };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as {
    __push: jest.Mock;
    __replace: jest.Mock;
    __setParams: jest.Mock;
    __back: jest.Mock;
    __dismissTo: jest.Mock;
};

beforeEach(() => {
    routerState.params = {};
    routerMock.__push.mockClear();
    routerMock.__replace.mockClear();
    routerMock.__setParams.mockClear();
    routerMock.__back.mockClear();
    routerMock.__dismissTo.mockClear();
});

afterEach(() => {
    jest.useRealTimers();
});

/** Waits for an element, with the contention headroom the other kitchen suites document. */
function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

/* ------------------------------------------------------------------------------------------------
 * Driving the editor
 *
 * The recipe editor is five steps, not one long form, and its line table is driven by an inline
 * picker rather than an Add button. Both are recent and both changed how every test below reaches
 * a control, so the two moves live here rather than being spelled out fifteen times.
 * ---------------------------------------------------------------------------------------------- */

type EditorTab = 'description' | 'production' | 'packaging' | 'costing' | 'sheet';

/**
 * Jumps to a step from the progress row — the testIDs kept their `tab` names through the move from
 * tabs to steps. Only the active step's sections are mounted, so this is how a control is reached.
 */
async function openTab(tab: EditorTab) {
    await act(async () => {
        fireEvent.press(screen.getByTestId(`kitchen-recipe-tab-${tab}`));
    });
}

const LINE_PICKER = 'kitchen-recipe-lines-table-picker';

/**
 * The picker's trigger — the `Select searchable` field that opens the panel. It is what a test waits
 * on, and what its absence proves on a read-only version.
 */
const LINE_PICKER_TRIGGER = `${LINE_PICKER}-trigger`;

/** The row testIDs the line table draws, one per drawn line. */
const LINE_ROWS = /^kitchen-recipe-lines-table-row-.+-name$/;

/** Every option the panel is currently offering. The panel scrolls; it no longer truncates. */
const LINE_PICKER_OPTIONS = /^kitchen-recipe-lines-table-picker-option-/;

/** Opens a picker's panel, then picks one row from it. */
async function pickFrom(picker: string, ingredientId: string) {
    await act(async () => {
        fireEvent.press(screen.getByTestId(`${picker}-trigger`));
    });
    await untilVisible(`${picker}-option-${ingredientId}`);
    await act(async () => {
        fireEvent.press(screen.getByTestId(`${picker}-option-${ingredientId}`));
    });
}

/**
 * Adds a raw-material line by picking from the inline field.
 *
 * Opening the panel lists the whole catalogue, so nothing has to be typed. The pick appends a row at
 * quantity `1` in the ingredient's own unit.
 *
 * The caller must already be on the Production tab.
 */
async function addLine(ingredientId: string) {
    await pickFrom(LINE_PICKER, ingredientId);
}

/* ------------------------------------------------------------------------------------------------
 * The world this file authors
 *
 * Every builder is typed against its contract shape, so a contract that grows a required field fails
 * the typecheck here rather than producing a record the screen cannot render. The identifiers are
 * UUIDv7-shaped because both screens parse their route parameter with `RecipeId.safeParse`.
 * ---------------------------------------------------------------------------------------------- */

const TEST_KITCHEN_ID = KitchenId.unsafe('01935f6d-0000-7000-8000-00000000c001');

function recipeIdentifier(ordinal: number): RecipeId {
    return RecipeId.unsafe(`01935f6d-0000-7000-8000-0000000b000${String(ordinal)}`);
}

function ingredientIdentifier(ordinal: number): IngredientId {
    return IngredientId.unsafe(`01935f6d-0000-7000-8000-0000000a000${String(ordinal)}`);
}

function versionIdentifier(recipeOrdinal: number, versionNumber: number): RecipeVersionId {
    return `01935f6d-0000-7000-8000-0000000${String(recipeOrdinal)}e00${String(
        versionNumber,
    )}` as RecipeVersionId;
}

function meta(overrides: Partial<AdminEntityMeta> = {}): AdminEntityMeta {
    return {
        lockVersion: 1,
        status: 'draft',
        updatedAt: '2026-08-01T09:00:00.000Z',
        updatedByName: 'Rana Haddad',
        ...overrides,
    };
}

/** An ingredient the line editor can offer. `allergens: []` is the unmapped case, on purpose. */
function ingredient(ordinal: number, overrides: Partial<IngredientAdmin> = {}): IngredientAdmin {
    return {
        id: ingredientIdentifier(ordinal),
        meta: meta({ status: 'published' }),
        name: { en: `Ingredient ${String(ordinal)}`, ar: `مكوّن ${String(ordinal)}` },
        slug: `ingredient-${String(ordinal)}`,
        reference: `IG-00${String(ordinal)}`,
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
        costPer100g: { amount: 1.25, currency: 'AED' },
        per100g: null,
        nutritionDerivedFromVersionId: null,
        nutritionEstimated: null,
        nutritionNote: null,
        allergens: [],
        dietClassifications: [],
        dietsAssessed: false,
        aliases: [],
        organisationId: TEST_ORGANISATION_ID,
        forkedFromId: null,
        isEditable: true,
        notes: null,
        ...overrides,
    };
}

/** Carries a determination, so a swap against the unmapped one below is unambiguous. */
const MAPPED_INGREDIENT = ingredient(1, {
    name: { en: 'Burghul', ar: 'برغل' },
    allergens: [
        {
            allergenCode: AllergenCode.parse('gluten'),
            containment: 'contains',
            marketScope: [],
            verification: 'supplier_declared',
            sourceNote: 'Supplier specification 4.',
        },
    ],
});

/** No allergen determination at all — the state the publish dialog has to name rather than hide. */
const UNMAPPED_INGREDIENT = ingredient(2, { name: { en: 'Olive oil', ar: 'زيت زيتون' } });

const LIBRARY: readonly IngredientAdmin[] = [MAPPED_INGREDIENT, UNMAPPED_INGREDIENT];

function line(source: IngredientAdmin, overrides: Partial<RecipeLine> = {}): RecipeLine {
    return {
        ingredientId: source.id,
        ingredientName: source.name,
        quantity: 200,
        unit: 'g',
        sourceDesignation: null,
        isOptional: false,
        lineCost: { amount: 2.5, currency: 'AED' },
        ...overrides,
    };
}

/** The declaration the recipe's own lines prove: gluten, from the mapped ingredient. */
const GLUTEN_DECLARATION: RecipeAllergenDeclaration = {
    allergenCode: AllergenCode.parse('gluten'),
    containment: 'contains',
    origin: 'derived',
    sourceIngredientIds: [MAPPED_INGREDIENT.id],
};

interface VersionSeed {
    readonly recipeOrdinal: number;
    readonly versionNumber?: number;
    readonly overrides?: Partial<RecipeVersionAdmin>;
}

function recipeVersion({
    recipeOrdinal,
    versionNumber = 1,
    overrides = {},
}: VersionSeed): RecipeVersionAdmin {
    return {
        id: versionIdentifier(recipeOrdinal, versionNumber),
        recipeId: recipeIdentifier(recipeOrdinal),
        versionNumber,
        status: 'draft',
        yieldQuantity: 4,
        yieldUnit: 'portion',
        yieldPieces: null,
        wastePercent: 3,
        packagingWastePercent: 0,
        b2bPrice: null,
        b2cPrice: null,
        packaging: [],
        lines: [line(MAPPED_INGREDIENT), line(UNMAPPED_INGREDIENT, { quantity: 30 })],
        outputs: [],
        steps: [],
        allergens: [GLUTEN_DECLARATION],
        estimatedCost: { amount: 12, currency: 'AED' },
        derivationStale: false,
        publishedAt: null,
        reviewReason: null,
        previousLabel: null,
        lockVersion: 1,
        ...overrides,
    };
}

function versionSummary(
    version: RecipeVersionAdmin,
    overrides: Partial<RecipeVersionSummary> = {},
): RecipeVersionSummary {
    return {
        id: version.id,
        versionNumber: version.versionNumber,
        status: version.status,
        publishedAt: version.publishedAt,
        updatedAt: '2026-08-01T09:00:00.000Z',
        isCurrent: true,
        ...overrides,
    };
}

interface RecipeSeed {
    readonly ordinal: number;
    readonly name?: string;
    readonly currentVersion?: RecipeVersionAdmin;
    readonly overrides?: Partial<RecipeAdmin>;
}

function recipe({ ordinal, name, currentVersion, overrides = {} }: RecipeSeed): RecipeAdmin {
    const version = currentVersion ?? recipeVersion({ recipeOrdinal: ordinal });
    const label = name ?? `Recipe ${String(ordinal)}`;
    return {
        id: recipeIdentifier(ordinal),
        meta: meta(),
        name: { en: label, ar: `${label} بالعربية` },
        slug: label.toLocaleLowerCase().replace(/\s+/g, '-'),
        reference: null,
        kitchenId: TEST_KITCHEN_ID,
        sourceKind: null,
        recipeCategory: null,
        currentVersionNumber: version.versionNumber,
        versionCount: version.versionNumber,
        // Derived from the version rather than defaulted, so a fixture cannot claim a state its own
        // version contradicts — which is the whole point of the two fields.
        currentVersionStatus: version.status,
        allergenCodes: version.allergens.map((declared) => declared.allergenCode),
        lineCount: version.lines.length,
        // Nothing sells it, which is what the server says of such a recipe: a preparation. A test
        // about a sold recipe states its sellers; one about a reader who cannot see the catalogue
        // takes both keys away, as the server does.
        kinds: ['preparation'],
        soldAs: [],
        description: { en: 'A dish.', ar: 'طبق.' },
        shelfLifeDays: null,
        currentVersion: version,
        versions: [versionSummary(version)],
        ...overrides,
    };
}

function summaryOf(record: RecipeAdmin): RecipeAdminSummary {
    return {
        id: record.id,
        meta: record.meta,
        name: record.name,
        slug: record.slug,
        reference: record.reference,
        kitchenId: record.kitchenId,
        sourceKind: record.sourceKind,
        recipeCategory: record.recipeCategory,
        currentVersionNumber: record.currentVersionNumber,
        versionCount: record.versionCount,
        currentVersionStatus: record.currentVersionStatus,
        allergenCodes: record.allergenCodes,
        lineCount: record.lineCount,
        ...(record.soldAs === undefined ? {} : { soldAs: record.soldAs }),
        ...(record.kinds === undefined ? {} : { kinds: record.kinds }),
    };
}

/** The catalogue items the book's tests sell recipes as, UUIDv7-shaped like the rest of this world. */
const SAUCE_ID = ProductId.unsafe('01935f6d-0000-7000-8000-0000000d0001');
const SECOND_SAUCE_ID = ProductId.unsafe('01935f6d-0000-7000-8000-0000000d0002');
const MEAL_ID = MealId.unsafe('01935f6d-0000-7000-8000-0000000f0001');

/**
 * One catalogue item selling a recipe — by default a live sauce with its handle, one channel and a
 * 500 g tub.
 *
 * Its lock version is 7 and the meal's 5, while the recipe fixtures sit at 1 or 3: a withdrawal
 * that quoted the recipe's lock instead of the item's is then caught by value rather than by luck.
 */
function seller(overrides: Partial<RecipeSoldAs> = {}): RecipeSoldAs {
    return {
        id: String(SAUCE_ID),
        itemType: 'sauce',
        status: 'published',
        lockVersion: 7,
        reference: 'SAC-016',
        slug: 'garlic-mayo',
        name: { en: 'Garlic mayo', ar: 'مايونيز بالثوم' },
        imagePlaceholderId: 'product-garlic-mayo',
        kitchenCategory: 'Sauces',
        kitchenSubcategory: 'Cold sauce / dip',
        isMarketPriced: false,
        isAssorted: false,
        dataQualityFlags: [],
        portionFactor: 1,
        composition: null,
        channels: ['b2c'],
        packCount: 1,
        defaultPack: { label: { en: 'Tub', ar: 'علبة' }, netQuantity: 500, netUnit: 'g' },
        ...overrides,
    };
}

/** A live meal selling its recipe: sold by the portion, so no pack, and no handle of its own. */
function mealSeller(overrides: Partial<RecipeSoldAs> = {}): RecipeSoldAs {
    return seller({
        id: String(MEAL_ID),
        itemType: 'meal',
        lockVersion: 5,
        reference: null,
        slug: 'freekeh-bowl',
        name: { en: 'Freekeh bowl', ar: 'وعاء فريكة' },
        imagePlaceholderId: 'meal-freekeh-bowl',
        kitchenCategory: null,
        kitchenSubcategory: null,
        packCount: 0,
        defaultPack: null,
        ...overrides,
    });
}

/**
 * The recipe listing, narrowed the way the server narrows it.
 *
 * Every parameter the book sends is applied here rather than left to the screen, because that is
 * where it happens in production — `RecipeIndexController` returns a page that is already filtered.
 * A stub that ignored one would let a page-local implementation pass the suite, which is the one
 * outcome these tests exist to prevent.
 *
 * - `query` and `statuses` narrow by name and by the recipe's own state.
 * - `allergenCodes` matches the record's current version, as `recipe_version_allergens` does.
 * - `kind` matches any seller of the kind — so a recipe sold as two is listed under both — and
 *   `preparation` a recipe nothing sells, which is what `kinds` already says of it.
 * - `sellingStatus` matches a seller in that state; `category` the recipe's own filing word.
 *
 * Reading a getter rather than a captured array is what lets a test move the world on mid-flight
 * and assert the refetch.
 */
function recipeListing(
    read: () => readonly RecipeAdmin[],
): (filter?: RecipeAdminFilter) => Promise<CursorPage<RecipeAdminSummary>> {
    return async (filter) => {
        const statuses = filter?.statuses;
        const needle = filter?.query?.trim().toLocaleLowerCase() ?? '';
        const codes = filter?.allergenCodes;
        const kind = filter?.kind;
        const sellingStatus = filter?.sellingStatus;
        const category = filter?.category;

        return page(
            read()
                .filter(
                    (row) =>
                        (statuses === undefined || statuses.includes(row.meta.status)) &&
                        (codes === undefined ||
                            codes.length === 0 ||
                            row.currentVersion.allergens.some((declaration) =>
                                codes.includes(declaration.allergenCode),
                            )) &&
                        (kind === undefined || (row.kinds ?? []).includes(kind)) &&
                        (sellingStatus === undefined ||
                            (row.soldAs ?? []).some((sold) => sold.status === sellingStatus)) &&
                        (category === undefined || row.recipeCategory === category) &&
                        (needle === '' ||
                            row.name.en.toLocaleLowerCase().includes(needle) ||
                            row.name.ar.includes(needle) ||
                            row.slug.includes(needle)),
                )
                .map(summaryOf),
        );
    };
}

/** Two of the fourteen regulatory classes — enough to pick one and leave another unpicked. */
const RECIPE_ALLERGEN_CLASSES: readonly AllergenClass[] = [
    {
        code: AllergenCode.unsafe('sesame'),
        name: { en: 'Sesame', ar: 'سمسم' },
        description: { en: 'The sesame class.', ar: 'فئة السمسم.' },
        markets: ['EU', 'GCC'],
        declarationThreshold: null,
        regulatoryReference: 'EU 1169/2011 Annex II',
        severeByDefault: false,
        isActive: true,
    },
    {
        code: AllergenCode.unsafe('gluten'),
        name: { en: 'Gluten', ar: 'غلوتين' },
        description: { en: 'The gluten class.', ar: 'فئة الغلوتين.' },
        markets: ['EU', 'GCC'],
        declarationThreshold: null,
        regulatoryReference: 'EU 1169/2011 Annex II',
        severeByDefault: false,
        isActive: true,
    },
];

function ingredientListing(
    read: () => readonly IngredientAdmin[],
): (filter?: IngredientAdminFilter) => Promise<CursorPage<IngredientAdmin>> {
    return async () => page(read());
}

/**
 * The listing, answering the one filter the recipe editor actually branches on.
 *
 * {@link ingredientListing} above ignores its filter, which is honest enough for the food side —
 * every caller there wants the same two rows. The packaging side cannot share it. Packaging is the
 * same `ingredients` table read from the other end (`categoryCode: PACKAGING_CATEGORY_CODE`), so a
 * stub that ignored the parameter would put chickpeas in the packaging picker and let a screen that
 * asked the wrong question pass.
 */
function ingredientListingByCategory(
    food: readonly IngredientAdmin[],
    packagingRows: readonly IngredientAdmin[],
): (filter?: IngredientAdminFilter) => Promise<CursorPage<IngredientAdmin>> {
    return async (filter) =>
        page(filter?.categoryCode === PACKAGING_CATEGORY_CODE ? packagingRows : food);
}

/** Resolves one row by id, whichever family it is in — the editor's by-id reads go through here. */
function ingredientShow(
    rows: readonly IngredientAdmin[],
): (ingredientId: IngredientId) => Promise<IngredientAdmin> {
    return async (ingredientId) => {
        const found = rows.find((row) => row.id === ingredientId);
        if (found === undefined) throw new Error('No such ingredient.');
        return found;
    };
}

/**
 * A priced box, filed under the packaging branch.
 *
 * Packaging is an `IngredientAdmin` — the two families share one table and one row shape, and what
 * makes this row packaging is its category and nothing else. The three fields food leaves null are
 * the three that matter here: `purchasePrice` is what a **pack** costs, `itemsPerUnit` is how many
 * boxes are in it, and `capacity` is how much product one box holds. $12.50 a pack of fifty is
 * $0.25 a box.
 */
function packagingItem(ordinal: number, overrides: Partial<IngredientAdmin> = {}): IngredientAdmin {
    return ingredient(ordinal, {
        reference: `PKG-00${String(ordinal)}`,
        categoryCode: PACKAGING_CATEGORY_CODE,
        subcategoryCode: 'packaging-boxes',
        composition: 'Kraft paper',
        measurementUnit: 'piece',
        purchaseUnit: 'pack',
        itemsPerUnit: 50,
        gramsPerUnit: null,
        wastePercent: 2,
        purchasePrice: { amount: 12.5, currency: 'USD' },
        capacity: { quantity: 0.75, unit: 'kg' },
        // Food records its cost here; packaging records a purchase price instead.
        costPer100g: null,
        ...overrides,
    });
}

function facts(): NutritionFacts {
    return {
        basis: 'per_serving',
        kind: 'planned',
        serving: {
            label: '1 portion',
            quantity: 1,
            unit: 'portion',
            grams: 230,
            millilitres: null,
            householdMeasure: null,
        },
        totalGrams: 230,
        amounts: [
            { nutrientId: 'energy', unit: 'kcal', value: 410, kind: 'planned', tolerance: null },
            { nutrientId: 'protein', unit: 'g', value: 11, kind: 'planned', tolerance: null },
        ],
        source: {
            kind: 'synthetic_prototype',
            label: 'Authored by this test',
            version: '1',
            calculatedAt: '2026-08-01T09:00:00.000Z',
        },
        calculation: {
            method: 'test.authored',
            basis: 'per_serving',
            calculatedAt: '2026-08-01T09:00:00.000Z',
            prototype: true,
            rounding: 'none',
            notes: ['Every figure in this panel was authored by the test that renders it.'],
        },
    };
}

/** What the roll-up would declare for the authored lines: gluten, from the mapped ingredient. */
function rollupPreview(overrides: Partial<RecipeRollupPreview> = {}): RecipeRollupPreview {
    return {
        perRecipe: facts(),
        perServing: facts(),
        per100g: null,
        dietClassifications: [],
        ingredientsWithoutDiets: [],
        allergenSources: [
            {
                allergenCode: AllergenCode.parse('gluten'),
                containment: 'contains',
                ingredientIds: [MAPPED_INGREDIENT.id],
            },
        ],
        estimatedCost: { amount: 12, currency: 'AED' },
        // Null by default, which is what the server answers for a draft that states no yield to
        // divide by — the state most of these fixtures are in. A test that wants the cascade
        // overrides it.
        computedCost: null,
        warnings: [],
        ...overrides,
    };
}

const usd = (amount: number): CostAmount => ({ amount, currency: 'USD' });

/**
 * The server's cost block for the draft the editor actually sent.
 *
 * One figure per line it was sent, numbered from 1 in the order they arrived — what `prepareLines()`
 * does — so a test can assert the screen draws each figure beside the row it belongs to. The amounts
 * are authored rather than computed. The arithmetic is the server's and is pinned in Pest
 * (`RecipePackagingCostTest`); a copy of it here would be the thing this screen stopped doing.
 */
function computedFor(
    draft: RecipeRollupDraft,
    {
        uncosted = [],
        packageCost = usd(6.53),
    }: {
        /** Formulation line numbers the server could not price. */
        readonly uncosted?: readonly number[];
        /** What each filled package costs; `null` is a line the server could not answer for. */
        readonly packageCost?: CostAmount | null;
    } = {},
): RecipeComputedCost {
    const complete = uncosted.length === 0;
    const packaging = draft.packaging ?? [];

    return {
        currency: 'USD',
        production: {
            total: usd(8),
            costPerYieldUnit: usd(2),
            costPerYieldUnitWithWaste: usd(2.06),
            costPerPiece: null,
            costPerPieceWithWaste: null,
            wastePercent: 3,
            uncostedLineNumbers: uncosted,
            isComplete: complete,
            lines: draft.lines.map((line, index) => {
                const priced = !uncosted.includes(index + 1);
                return {
                    lineNumber: index + 1,
                    ingredientId: line.ingredientId,
                    unitCost: priced ? usd(0.02) : null,
                    lineCost: priced ? usd(4) : null,
                };
            }),
        },
        packaging: {
            total: usd(0.5),
            costPerYieldUnit: usd(0.125),
            costPerYieldUnitWithWaste: usd(0.125),
            wastePercent: 0,
            uncostedLineNumbers: [],
            isComplete: true,
            lines: packaging.map((line, index) => ({
                lineNumber: index + 1,
                ingredientId: line.ingredientId,
                unitCost: usd(0.25),
                lineCost: usd(0.25 * (line.quantity ?? 0)),
            })),
        },
        // Withheld while a formulation line is unpriced, as the server withholds it.
        totalCostPerYieldUnit: complete ? usd(2.185) : null,
        packages: packaging.map((line, index) => ({
            lineNumber: index + 1,
            ingredientId: line.ingredientId,
            cost: complete ? packageCost : null,
        })),
        /*
         * One entry per pack sent, under its key: $0.95 of contents and $0.35 of packaging. A pack
         * with no container is withheld as `packaging_unknown`, contents still stated — S5.
         */
        packs: (draft.packs ?? []).map((pack) => {
            const known = pack.components.some((component) => component.isContainer);
            return {
                key: pack.key,
                contents: complete ? usd(0.95) : null,
                packaging: complete && known ? usd(0.35) : null,
                cost: complete && known ? usd(1.3) : null,
                withheldReason: !complete
                    ? ('production_incomplete' as const)
                    : known
                      ? null
                      : ('packaging_unknown' as const),
            };
        }),
    };
}

/** The two reads every recipe editor render needs beyond the record itself. */
function editorReads(record: () => RecipeAdmin) {
    return {
        getRecipe: async () => record(),
        listIngredients: ingredientListing(() => LIBRARY),
        previewRecipeRollup: async () => rollupPreview(),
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

/**
 * A kitchen manager with every `catalogue.*` code taken away and the recipe ones kept.
 *
 * The server leaves `soldAs` and `kinds` off every row for this reader and refuses `kind` and
 * `selling_status` with a 403, so the book has to leave its seller half out and never send either.
 */
function recipeOnlySession() {
    return kitchenManagerSession({
        activeContext: testActiveContext({
            permissions: KITCHEN_MANAGER_PERMISSIONS.filter(
                (code) => !code.startsWith('catalogue.'),
            ),
        }),
    });
}

/** A kitchen manager who may not publish in the catalogue — the guard on withdrawing an item. */
function noCataloguePublishSession() {
    return kitchenManagerSession({
        activeContext: testActiveContext({
            permissions: KITCHEN_MANAGER_PERMISSIONS.filter(
                (code) => code !== 'catalogue.publish_organisation',
            ),
        }),
    });
}

/** The prefix every cell and action of one row hangs off. */
function recipeRow(record: RecipeAdmin): string {
    return `kitchen-recipe-${String(record.id)}`;
}

/** Every request the listing was sent, beside the listing itself. */
function recordedListing(read: () => readonly RecipeAdmin[]) {
    const filters: RecipeAdminFilter[] = [];
    const listing = recipeListing(read);
    return {
        filters,
        listRecipes: async (filter?: RecipeAdminFilter) => {
            if (filter !== undefined) filters.push(filter);
            return listing(filter);
        },
    };
}

/* ------------------------------------------------------------------------------------------------
 * Pure helpers
 * ---------------------------------------------------------------------------------------------- */

describe('recipe display helpers', () => {
    it('shows the seller’s photo, else the recipe’s own dish', () => {
        const sold = (imagePlaceholderId: string) =>
            recipe({
                ordinal: 1,
                name: 'Classic sauce',
                overrides: { soldAs: [seller({ imagePlaceholderId })] },
            });

        // A seller with a photo keeps it; a seller nothing photographed falls back to the dish.
        expect(recipePhotoId(sold('product-chicken-crispy'))).toBe('product-chicken-crispy');
        expect(recipePhotoId(sold('product-no-such-photo'))).toBe('recipe-classic-sauce');
        expect(recipePhotoId(recipe({ ordinal: 2, name: 'Tabbouleh' }))).toBe('recipe-tabbouleh');
    });

    it('moves a row without losing one, and refuses an impossible move', () => {
        const rows = ['a', 'b', 'c'];
        expect(moveInList(rows, 2, 0)).toEqual(['c', 'a', 'b']);
        expect(moveInList(rows, 0, 2)).toEqual(['b', 'c', 'a']);
        // Out of range and no-ops return the same array, so a caller can compare by identity.
        expect(moveInList(rows, 0, 0)).toBe(rows);
        expect(moveInList(rows, -1, 1)).toBe(rows);
        expect(moveInList(rows, 0, 9)).toBe(rows);
    });

    it('reads a quantity in Latin digits and refuses anything that is not one yet', () => {
        expect(parseQuantity('250')).toBe(250);
        expect(parseQuantity(' 1.5 ')).toBe(1.5);
        expect(parseQuantity('')).toBeNull();
        expect(parseQuantity('-3')).toBeNull();
        expect(parseQuantity('12a')).toBeNull();
        expect(parseQuantity('١٢')).toBeNull();
    });

    it('never takes a minus into a waste or stock figure, and strips nothing else', () => {
        expect(withoutMinus('-5')).toBe('5');
        expect(withoutMinus('−2.5')).toBe('2.5');
        expect(withoutMinus('1-0')).toBe('10');
        expect(withoutMinus('12a')).toBe('12a');
        expect(withoutMinus('')).toBe('');
    });

    it('offers only units in the ingredient’s own dimension', () => {
        expect(unitsInDimension('kg')).toEqual(['g', 'kg']);
        expect(unitsInDimension('ml')).toContain('l');
        expect(unitsInDimension('ml')).not.toContain('g');
    });

    it('never divides a cost by a yield of nothing', () => {
        expect(costPerServing({ amount: 12, currency: 'USD' }, 4)).toEqual({
            amount: 3,
            currency: 'USD',
        });
        expect(costPerServing({ amount: 12, currency: 'USD' }, 0)).toBeNull();
        expect(costPerServing(null, 4)).toBeNull();
    });

    it('converts within a dimension and refuses across one', () => {
        expect(normaliseQuantity(300, 'g', 'kg')).toBe(0.3);
        expect(normaliseQuantity(1.5, 'kg', 'g')).toBe(1500);
        // Identity first, so a unit with no factor still converts to itself.
        expect(normaliseQuantity(5, 'piece', 'piece')).toBe(5);
        // Not a fallback of any kind: a count is not a mass, and a number here would be a guess.
        expect(normaliseQuantity(5, 'piece', 'kg')).toBeNull();
        // In the volume dimension but outside the factor table — see the `ponytail:` note.
        expect(normaliseQuantity(2, 'cup', 'ml')).toBeNull();
    });

    it('reads a currency’s mark off Intl rather than a hand-kept table', () => {
        expect(currencySymbol('en-US', 'USD')).toBe('$');
    });

    it('fingerprints a draft by its line order, so a reorder is acknowledged', () => {
        const lines = [
            { ingredientId: MAPPED_INGREDIENT.id, quantity: 100, unit: 'g' as const },
            { ingredientId: UNMAPPED_INGREDIENT.id, quantity: 50, unit: 'g' as const },
        ];
        const draft: RecipeRollupDraft = { recipeId: null, servings: 2, lines };
        const reordered: RecipeRollupDraft = { ...draft, lines: [...lines].reverse() };

        expect(recipeRollupHash(draft)).toBe(recipeRollupHash({ ...draft, lines: [...lines] }));
        expect(recipeRollupHash(draft)).not.toBe(recipeRollupHash(reordered));
        expect(recipeRollupHash(draft)).not.toBe(recipeRollupHash({ ...draft, servings: 3 }));

        // The yield is an input to the figures rather than decoration: the piece count decides
        // whether there is a per-serving figure at all, and the mass decides what per-100 g divides
        // by. A hash that ignored either would leave the panel showing the previous batch's numbers.
        expect(recipeRollupHash(draft)).not.toBe(
            recipeRollupHash({ ...draft, yieldPieceCount: 4 }),
        );
        expect(recipeRollupHash({ ...draft, yieldPieceCount: 4 })).not.toBe(
            recipeRollupHash({ ...draft, yieldPieceCount: 6 }),
        );
        expect(recipeRollupHash(draft)).not.toBe(
            recipeRollupHash({ ...draft, yieldQuantity: 1.7, yieldUnit: 'kg' }),
        );

        // The packaging half is priced from the draft too, so a box picked or a waste rate changed
        // on the Packaging tab is a different question — not the previous answer, served again.
        const boxed: RecipeRollupDraft = {
            ...draft,
            packaging: [{ ingredientId: MAPPED_INGREDIENT.id, basis: 'per_batch', quantity: 2 }],
        };
        expect(recipeRollupHash(draft)).not.toBe(recipeRollupHash(boxed));
        expect(recipeRollupHash(boxed)).not.toBe(
            recipeRollupHash({
                ...boxed,
                packaging: [
                    { ingredientId: MAPPED_INGREDIENT.id, basis: 'per_batch', quantity: 3 },
                ],
            }),
        );
        expect(recipeRollupHash(boxed)).not.toBe(
            recipeRollupHash({ ...boxed, packagingWastePercent: 5 }),
        );

        // Each pack is costed under its key, so a fill changed on Packs & prices is a new question.
        const packed: RecipeRollupDraft = {
            ...draft,
            packs: [
                {
                    key: 'new-1',
                    fillQuantity: 0.5,
                    fillUnit: 'kg',
                    components: [
                        { ingredientId: MAPPED_INGREDIENT.id, quantity: 1, isContainer: true },
                    ],
                },
            ],
        };
        expect(recipeRollupHash(draft)).not.toBe(recipeRollupHash(packed));
        expect(recipeRollupHash(packed)).not.toBe(
            recipeRollupHash({
                ...packed,
                packs: [{ ...packed.packs![0]!, fillQuantity: 0.46 }],
            }),
        );
    });

    it('translates the warning codes it has copy for and falls back on the ones it does not', () => {
        // A code the interface knows is rendered in the reader's language; one it does not falls
        // back to the sentence the server wrote. Neither is ever dropped — a roll-up that quietly
        // omitted a line is the failure mode the whole warning shape exists to prevent.
        expect(rollupWarningKey('rollup.unknown_ingredient')).toBe(
            'kitchen:rollup.warningUnknownIngredient',
        );
        expect(rollupWarningKey('rollup.unconvertible_unit')).toBe(
            'kitchen:rollup.warningUnconvertibleUnit',
        );
        expect(rollupWarningKey('rollup.missing_cost')).toBe('kitchen:rollup.warningMissingCost');
        expect(rollupWarningKey('rollup.missing_facts')).toBe('kitchen:rollup.warningMissingFacts');
        expect(rollupWarningKey('rollup.missing_nutrition')).toBe(
            'kitchen:rollup.warningMissingNutrition',
        );
        expect(rollupWarningKey('rollup.something_new')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The list
 * ---------------------------------------------------------------------------------------------- */

describe('the recipe list', () => {
    beforeEach(() => {
        // The column choice outlives a render in the module's store; each test starts from the
        // book's defaults. The old table's key too, which one test below writes on purpose.
        forgetColumnChoice('kitchen-recipes.v2');
        forgetColumnChoice('kitchen-recipes');
    });

    it('offers a cook View and no Edit', async () => {
        const own = recipe({ ordinal: 1, name: 'Tabbouleh' });
        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSessionWithout('recipe.manage_organisation'),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [own]),
                    getRecipe: async () => own,
                },
            },
        });
        await untilVisible('kitchen-recipes-table');

        expect(screen.getByTestId(`kitchen-recipe-${String(own.id)}-view`)).toBeTruthy();
        expect(screen.queryByTestId(`kitchen-recipe-${String(own.id)}-open`)).toBeNull();
    });

    it('names the kitchen a recipe belongs to, off the session, instead of printing its id', async () => {
        // `kitchenId` is the owning organisation's id, and the signed-in person is a member of it —
        // so the column reads the membership's name. A kitchen outside the memberships keeps the id.
        // Kitchen is a column the reader chooses — every recipe on the book is the kitchen in
        // context — so this reader has chosen it.
        rememberColumnChoice('kitchen-recipes.v2', ['reference', 'name', 'kitchen', 'status']);
        const own = recipe({
            ordinal: 1,
            name: 'Tabbouleh',
            overrides: { kitchenId: KitchenId.unsafe(TEST_ORGANISATION_ID) },
        });
        const foreign = recipe({ ordinal: 2, name: 'Fattoush' });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [own, foreign]),
                    getRecipe: async (id) => (id === own.id ? own : foreign),
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        expect(screen.getByTestId(`kitchen-recipe-${String(own.id)}-kitchen`)).toHaveTextContent(
            'Test Kitchen',
        );
        expect(
            screen.getByTestId(`kitchen-recipe-${String(foreign.id)}-kitchen`),
        ).toHaveTextContent(String(TEST_KITCHEN_ID));
    });

    it('renders skeletons, then the authored rows with their version and derived label', async () => {
        const published = recipe({
            ordinal: 1,
            name: 'Tabbouleh',
            currentVersion: recipeVersion({
                recipeOrdinal: 1,
                versionNumber: 2,
                overrides: { status: 'published', publishedAt: '2026-08-02T09:00:00.000Z' },
            }),
            overrides: { meta: meta({ status: 'published', lockVersion: 3 }) },
        });

        // A visible latency, so the pending frame is deterministically observable rather than a
        // race against a stub that resolves on a microtask.
        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            latencyMs: 40,
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [published]),
                    getRecipe: async () => published,
                },
            },
        });

        await untilVisible('kitchen-recipes-loading');
        await untilVisible('kitchen-recipes-table');

        const row = `kitchen-recipes-table-row-${String(published.id)}`;
        const base = `kitchen-recipe-${String(published.id)}`;

        // Below `md` the Catalogue draws a record two-line rather than as tracks (§4.1), and this
        // renderer's window is 750px — so what is asserted here is the narrow shape: the title and
        // the meta run.
        expect(screen.getByTestId(`${row}-title`)).toHaveTextContent('Tabbouleh');
        // `-reference`, not `-slug`: the identifier cell carries the record's `RC-` handle now.
        expect(screen.getByTestId(`${base}-reference`)).toBeTruthy();
        // Kind is one of the six the book draws by default, and a recipe nothing sells is
        // only used in other recipes. Kitchen is not among them: it is a column the reader chooses.
        expect(screen.getByTestId(`${base}-kind`)).toHaveTextContent(ONLY_IN_RECIPES);
        expect(screen.queryByTestId(`${base}-kitchen`)).toBeNull();
        // The version pair used to be the row's headline metric — which version is current, out of
        // how many. Both tracks were dropped by request; the version panel and the editor answer it
        // now, and the list has no metric column at all.
        expect(screen.queryByTestId(`${base}-version`)).toBeNull();

        // The derived label is *not* on the summary: it is read per row and rendered when it
        // arrives rather than guessed. While it is in flight the cell holds a skeleton, never the
        // dash — the dash is what "this version declares none" looks like, which is a different
        // answer. That frame is not asserted here because it is a race: `untilVisible` above
        // already flushes the row's own detail read on its way to finding the table.
        await untilVisible(`${base}-allergens`);
        expect(screen.queryByTestId(`${base}-allergens-none`)).toBeNull();
    });

    it('answers a search nothing matches with the filtered empty state', async () => {
        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [
                        recipe({ ordinal: 1, name: 'Tabbouleh' }),
                        recipe({ ordinal: 2, name: 'Fattoush' }),
                    ]),
                    getRecipe: async () => recipe({ ordinal: 1, name: 'Tabbouleh' }),
                },
            },
        });
        await untilVisible('kitchen-recipes-table');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-recipes-toolbar-search-input'),
                'nothing-like-this-exists',
            );
        });

        await untilVisible('kitchen-recipes-empty');
        expect(screen.getByTestId('kitchen-recipes-clear')).toBeTruthy();
    });

    it('switches the same rows between the table and cards, and back', async () => {
        const tabbouleh = recipe({ ordinal: 1, name: 'Tabbouleh' });
        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [
                        tabbouleh,
                        recipe({ ordinal: 2, name: 'Fattoush' }),
                    ]),
                    getRecipe: async () => tabbouleh,
                },
            },
        });
        await untilVisible('kitchen-recipes-table');
        expect(screen.queryByTestId('kitchen-recipes-cards')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-layout-cards'));
        });

        await untilVisible('kitchen-recipes-cards');
        expect(screen.queryByTestId('kitchen-recipes-table')).toBeNull();
        const card = `kitchen-recipe-${String(tabbouleh.id)}-card`;
        expect(screen.getByTestId(`${card}-title`)).toHaveTextContent('Tabbouleh');
        // The picture opens the recipe without a tab stop, so it is hidden from the accessibility
        // tree — the title is the announced link — and has to be asked for as such.
        expect(screen.getByTestId(`${card}-image`, { includeHiddenElements: true })).toBeTruthy();
        expect(screen.getByTestId(`${card}-version`)).toHaveTextContent(
            `Version ${String(tabbouleh.currentVersionNumber)}`,
        );
        // The kind rides on the photograph beside the handle, so it is hidden with it.
        expect(
            screen.getByTestId(`${card}-kind`, { includeHiddenElements: true }),
        ).toHaveTextContent(ONLY_IN_RECIPES);
        // One card per row of the same page — a second drawing, not a second query.
        expect(screen.getAllByTestId(/^kitchen-recipe-.+-card$/)).toHaveLength(2);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-layout-table'));
        });
        await untilVisible('kitchen-recipes-table');
        expect(screen.queryByTestId('kitchen-recipes-cards')).toBeNull();
    });

    it('renders the error state when the listing fails', async () => {
        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: async () =>
                        throwFailure(apiFailure('server', { message: 'Boom.' })),
                },
            },
        });

        await untilVisible('kitchen-recipes-error');
    });

    it('refuses a role with no recipe permission', async () => {
        // No repository overrides at all: the gate refuses before the table can ask for anything, so
        // a screen that fetched here would fail loudly with StubNotConfiguredError.
        await renderStubScreen(<RecipesScreen />, { session: organisationMemberSession() });

        await untilVisible('kitchen-recipes-forbidden');
        expect(screen.queryByTestId('kitchen-recipes-table')).toBeNull();
    });

    it('reads the tab from ?kind=, asks the server for it, and writes a press back to the URL', async () => {
        // A shared link, or one of the old `/kitchen/sauces` redirects landing here.
        routerState.params = { kind: 'sauce' };
        const listing = recordedListing(() => [recipe({ ordinal: 1, name: 'Tabbouleh' })]);

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: listing.listRecipes } },
        });

        await untilVisible('kitchen-recipes-kind-trigger');
        expect(screen.getByTestId('kitchen-recipes-kind-trigger')).toHaveTextContent(/Sauce/);
        // The page asked for sauces — not only the picker's counts, which ask for one row each.
        await waitFor(() => {
            expect(
                listing.filters.some((sent) => sent.kind === 'sauce' && sent.perPage !== 1),
            ).toBe(true);
        });

        // The URL is the kind's only copy, so a pick writes the URL and nothing else.
        // The URL is mocked, so a pick does not re-render the page: the menu may still be open.
        const pick = async (kind: string) => {
            if (screen.queryByTestId(`kitchen-recipes-kind-${kind}`) === null) {
                await act(async () => {
                    fireEvent.press(screen.getByTestId('kitchen-recipes-kind-trigger'));
                });
            }
            await untilVisible(`kitchen-recipes-kind-${kind}`);
            await act(async () => {
                fireEvent.press(screen.getByTestId(`kitchen-recipes-kind-${kind}`));
            });
        };
        await pick('meal');
        expect(routerMock.__setParams).toHaveBeenLastCalledWith({ kind: 'meal' });

        // All is the absence of a kind, written as an empty parameter rather than a stale one.
        await pick('all');
        expect(routerMock.__setParams).toHaveBeenLastCalledWith({ kind: '' });
    });

    it('counts each kind with the server’s own total for it, and All as their sum', async () => {
        const library = [
            recipe({
                ordinal: 1,
                name: 'Garlic mayo',
                overrides: { kinds: ['sauce'], soldAs: [seller()] },
            }),
            recipe({
                ordinal: 2,
                name: 'Tahini sauce',
                overrides: {
                    kinds: ['sauce'],
                    soldAs: [
                        seller({
                            id: String(SECOND_SAUCE_ID),
                            reference: 'SAC-017',
                            slug: 'tahini-sauce',
                        }),
                    ],
                },
            }),
            recipe({
                ordinal: 3,
                name: 'Freekeh bowl',
                overrides: { kinds: ['meal'], soldAs: [mealSeller()] },
            }),
            recipe({ ordinal: 4, name: 'Cordon bleu marination' }),
        ];
        const listing = recordedListing(() => library);

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: listing.listRecipes } },
        });

        // The counts ride on the Kind picker's options.
        await untilVisible('kitchen-recipes-kind-trigger');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-kind-trigger'));
        });
        const count = (kind: string) => screen.getByTestId(`kitchen-recipes-kind-${kind}`);
        await waitFor(() => {
            expect(count('sauce')).toHaveTextContent(/· 2$/);
        });
        expect(count('meal')).toHaveTextContent(/· 1$/);
        expect(count('dressing')).toHaveTextContent(/· 0$/);
        expect(count('frozen_meal')).toHaveTextContent(/· 0$/);
        expect(count('preparation')).toHaveTextContent(/· 1$/);
        expect(count('all')).toHaveTextContent(/· 4$/);
        // One row per kind: the count is the pager's own `totalCount`, so nothing walks pages.
        expect(listing.filters).toContainEqual({ kind: 'dressing', page: 1, perPage: 1 });
    });

    it('counts what is on sale, and narrows the book to it through the request', async () => {
        const listing = recordedListing(() => [
            recipe({
                ordinal: 1,
                name: 'Garlic mayo',
                overrides: { kinds: ['sauce'], soldAs: [seller()] },
            }),
            recipe({
                ordinal: 2,
                name: 'Freekeh bowl',
                overrides: { kinds: ['meal'], soldAs: [mealSeller({ status: 'draft' })] },
            }),
            recipe({ ordinal: 3, name: 'Cordon bleu marination' }),
        ]);

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: listing.listRecipes } },
        });

        // The figure is drawn while the page loads, with a placeholder where its number goes; the
        // number is what says the listing has landed.
        await untilVisible('kitchen-recipes-toolbar-figure-onSale-value');
        // The sauce's item is live; the meal's is a draft, and the marination sells nothing.
        expect(screen.getByTestId('kitchen-recipes-toolbar-figure-onSale-value')).toHaveTextContent(
            '1',
        );
        expect(screen.getByTestId('kitchen-recipes-toolbar-figure-review')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-toolbar-figure-onSale'));
        });

        await waitFor(() => {
            expect(screen.getByTestId('kitchen-recipes-toolbar-result')).toHaveTextContent(
                '1 of 1',
            );
        });
        expect(listing.filters.some((sent) => sent.sellingStatus === 'published')).toBe(true);
        // The filter shows as a token, and the token lets go of it.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-toolbar-token-onSale-remove'));
        });
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-recipes-toolbar-result')).toHaveTextContent(
                '3 of 3',
            );
        });
    });

    it('narrows to a status from its figure without zeroing the other figures', async () => {
        const listing = recordedListing(() => [
            recipe({ ordinal: 1, name: 'Tabbouleh', overrides: { meta: meta() } }),
            recipe({
                ordinal: 2,
                name: 'Fattoush',
                overrides: { meta: meta({ status: 'published' }) },
            }),
            recipe({
                ordinal: 3,
                name: 'Hummus',
                overrides: { meta: meta({ status: 'published' }) },
            }),
        ]);

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: listing.listRecipes } },
        });

        await untilVisible('kitchen-recipes-toolbar-figure-draft-value');
        expect(screen.getByTestId('kitchen-recipes-toolbar-figure-draft-value')).toHaveTextContent(
            '1',
        );
        expect(
            screen.getByTestId('kitchen-recipes-toolbar-figure-published-value'),
        ).toHaveTextContent('2');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-toolbar-figure-draft'));
        });

        await waitFor(() => {
            expect(screen.getByTestId('kitchen-recipes-toolbar-result')).toHaveTextContent(
                '1 of 1',
            );
        });
        expect(listing.filters.some((sent) => sent.statuses?.includes('draft') === true)).toBe(
            true,
        );
        // Published still counts the scope, not the narrowed list.
        expect(
            screen.getByTestId('kitchen-recipes-toolbar-figure-published-value'),
        ).toHaveTextContent('2');
        expect(screen.getByTestId('kitchen-recipes-toolbar-token-status-draft')).toBeTruthy();

        // Clear lets go of the status; the kind, a scope, would stay.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-toolbar-clear'));
        });
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-recipes-toolbar-token-status-draft')).toBeNull();
        });
        expect(screen.queryByTestId('kitchen-recipes-toolbar-clear')).toBeNull();
    });

    it('adds No pack on a packaged tab, keeping Awaiting review like every catalogue page', async () => {
        routerState.params = { kind: 'sauce' };
        const listing = recordedListing(() => [
            recipe({
                ordinal: 1,
                name: 'Garlic mayo',
                overrides: { kinds: ['sauce'], soldAs: [seller()] },
            }),
            recipe({
                ordinal: 2,
                name: 'Tahini sauce',
                overrides: {
                    kinds: ['sauce'],
                    soldAs: [
                        seller({
                            id: String(SECOND_SAUCE_ID),
                            reference: 'SAC-017',
                            slug: 'tahini-sauce',
                            packCount: 0,
                            defaultPack: null,
                        }),
                    ],
                },
            }),
        ]);

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: listing.listRecipes } },
        });

        // A sauce with no pack has nothing a price list can point at — the figure the sauces page
        // showed in this slot. Read-only, because the contract has no parameter for it.
        await untilVisible('kitchen-recipes-toolbar-figure-noPack-value');
        expect(screen.getByTestId('kitchen-recipes-toolbar-figure-noPack-value')).toHaveTextContent(
            '1',
        );
        expect(screen.getByTestId('kitchen-recipes-toolbar-figure-review')).toBeTruthy();
    });

    it.each(RECIPE_SELLER_KINDS)(
        'starts a new %s from the New menu on the All tab',
        async (kind) => {
            await renderStubScreen(<RecipesScreen />, {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        listRecipes: recipeListing(() => [recipe({ ordinal: 1 })]),
                    },
                },
            });

            await untilVisible('kitchen-recipes-toolbar-create');
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-recipes-toolbar-create'));
            });
            await untilVisible(`kitchen-recipes-toolbar-create-${kind}`);
            await act(async () => {
                fireEvent.press(screen.getByTestId(`kitchen-recipes-toolbar-create-${kind}`));
            });

            // Every kind is created on the recipe's own address; the editor reads the kind.
            expect(routerMock.__push).toHaveBeenCalledWith(`/kitchen/recipes/new?kind=${kind}`);
        },
    );

    it('creates the tab’s own kind in one press on a kind tab, with no menu', async () => {
        routerState.params = { kind: 'sauce' };

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [
                        recipe({
                            ordinal: 1,
                            name: 'Garlic mayo',
                            overrides: { kinds: ['sauce'], soldAs: [seller()] },
                        }),
                    ]),
                },
            },
        });

        await untilVisible('kitchen-recipes-toolbar-create');
        expect(screen.getByTestId('kitchen-recipes-toolbar-create')).toHaveTextContent(/New sauce/);
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-toolbar-create'));
        });

        expect(routerMock.__push).toHaveBeenCalledWith('/kitchen/recipes/new?kind=sauce');
        expect(screen.queryByTestId('kitchen-recipes-toolbar-create-sauce')).toBeNull();
    });

    it('leaves the seller half out for a reader who cannot see the catalogue', async () => {
        // A link still names a tab. For this reader it is ignored rather than turned into a 403.
        routerState.params = { kind: 'sauce' };
        // And the server leaves `soldAs` and `kinds` off every row this reader is sent.
        const listing = recordedListing(() => [
            recipe({
                ordinal: 1,
                name: 'Tabbouleh',
                overrides: { kinds: undefined, soldAs: undefined },
            }),
        ]);

        await renderStubScreen(<RecipesScreen />, {
            session: recipeOnlySession(),
            repositories: { kitchenAdmin: { listRecipes: listing.listRecipes } },
        });

        await untilVisible('kitchen-recipes-table');
        expect(screen.queryByTestId('kitchen-recipes-kind-trigger')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipes-toolbar-figure-onSale')).toBeNull();
        expect(screen.getByTestId('kitchen-recipes-toolbar-figure-review')).toBeTruthy();

        // Not hidden but absent: the picker does not offer the seller tracks at all.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-columns-trigger'));
        });
        await untilVisible('kitchen-recipes-columns-category');
        for (const key of ['kind', 'onSale', 'channels', 'packs', 'flags']) {
            expect(screen.queryByTestId(`kitchen-recipes-columns-${key}`)).toBeNull();
        }

        expect(listing.filters.length).toBeGreaterThan(0);
        expect(
            listing.filters.some(
                (sent) => sent.kind !== undefined || sent.sellingStatus !== undefined,
            ),
        ).toBe(false);
    });
});

/* ------------------------------------------------------------------------------------------------
 * The list at desk width
 * ---------------------------------------------------------------------------------------------- */

describe('the recipe list — technical sheets', () => {
    const TOOLBAR = 'kitchen-recipes-toolbar';

    async function pressSheets(book: readonly RecipeAdmin[]) {
        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: recipeListing(() => book) } },
        });
        await untilVisible('kitchen-recipes-table');

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${TOOLBAR}-export`));
        });
        await untilVisible(`${TOOLBAR}-export-pdf-sheets`);
        // Disabled until the whole filtered set — every page, not this one — has landed.
        await waitFor(() => {
            expect(screen.getByTestId(`${TOOLBAR}-export-pdf-sheets`)).not.toBeDisabled();
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${TOOLBAR}-export-pdf-sheets`));
        });
    }

    it('opens one sheet per recipe the list holds, in the order it shows them', async () => {
        // Authored out of order; the book sorts by reference, digits as numbers.
        await pressSheets([3, 1, 2].map((ordinal) => recipe({ ordinal })));

        const ids = [1, 2, 3].map((ordinal) => String(recipeIdentifier(ordinal)));
        expect(routerMock.__push).toHaveBeenCalledWith(
            `/kitchen/recipes/sheets?recipes=${ids.join(',')}`,
        );
    });

    it('refuses a batch over the server’s cap with a toast, and navigates nowhere', async () => {
        await pressSheets(Array.from({ length: 21 }, (_, index) => recipe({ ordinal: index + 1 })));

        await untilVisible('kitchen-recipes-sheets-too-many-toast');
        expect(screen.getByTestId('kitchen-recipes-sheets-too-many-toast')).toHaveTextContent(
            /up to 20 recipes at a time; this list has 21/,
        );
        expect(routerMock.__push).not.toHaveBeenCalled();
    });
});

/**
 * `/kitchen/recipes` is a desk surface, and above `md` the Catalogue draws a record as tracks
 * rather than as the two-line row the rest of this file renders (§4.1). The two are different
 * trees with different element counts — the branch is JavaScript, not a class variant — so the wide
 * shape has to actually be rendered to be asserted, and this is the one block that widens the
 * window to do it.
 *
 * `Dimensions.set` rather than a mocked `useBreakpoint`: the branch reads the real window, and a
 * test that stubbed the hook would prove the stub. The narrow default is captured up front and put
 * back afterwards, so every other block keeps the phone shape it was written against.
 */
describe('the recipe list at desk width', () => {
    const NARROW_WINDOW = Dimensions.get('window');
    const NARROW_SCREEN = Dimensions.get('screen');

    beforeAll(() => {
        Dimensions.set({
            window: { ...NARROW_WINDOW, width: 1440, height: 900 },
            screen: { ...NARROW_SCREEN, width: 1440, height: 900 },
        });
    });

    afterAll(() => {
        Dimensions.set({ window: NARROW_WINDOW, screen: NARROW_SCREEN });
    });

    beforeEach(() => {
        forgetColumnChoice('kitchen-recipes.v2');
        forgetColumnChoice('kitchen-recipes');
    });

    it('draws the two tracks the narrow row has no room for', async () => {
        // Category is a tick away rather than a default, so this reader has ticked it — in place
        // of Allergens, whose header the two tests below press.
        rememberColumnChoice('kitchen-recipes.v2', [
            'reference',
            'name',
            'kind',
            'category',
            'onSale',
            'status',
        ]);
        const published = recipe({
            ordinal: 1,
            name: 'Tabbouleh',
            currentVersion: recipeVersion({
                recipeOrdinal: 1,
                versionNumber: 2,
                overrides: { status: 'published', publishedAt: '2026-08-02T09:00:00.000Z' },
            }),
            overrides: { meta: meta({ status: 'published', lockVersion: 3 }) },
        });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [published]),
                    getRecipe: async () => published,
                    listAllergenClasses: async () => RECIPE_ALLERGEN_CLASSES,
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        const base = `kitchen-recipe-${String(published.id)}`;

        // The record's own status. The *version's* was a second track beside it, on the argument
        // that the two answer different questions — whether the recipe is on the menu, and whether
        // the thing a kitchen would cook from it is frozen. Both version tracks were dropped by
        // request; the version panel and the editor still answer the second question.
        expect(screen.getByTestId(`${base}-status`)).toHaveTextContent(/Published/);

        // The identifier column carries the record's `RC-` handle, not its slug: a slug follows the
        // name, so it moves when the name is edited and sorts alphabetically rather than by age.
        expect(screen.getByTestId(`${base}-reference`)).toBeTruthy();

        // Sorting and filtering live on the column headers (§4.3), so every track that can do
        // either draws a trigger rather than a plain label.
        expect(screen.getByTestId('kitchen-recipes-column-name-trigger')).toBeTruthy();
        // Category and On sale do not sort, but each filters against the server — the recipe's
        // own filing word, and the state of whatever sells it — so each is a trigger.
        expect(screen.getByTestId('kitchen-recipes-column-category-trigger')).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipes-column-onSale-trigger')).toBeTruthy();
        // Kind does neither. The strip above the cards is the kind control, and a header filter
        // here would be reset by hiding the column — which must never move the reader's tab. So
        // the track is drawn under a plain label.
        expect(screen.getByTestId(`${base}-kind`)).toHaveTextContent(ONLY_IN_RECIPES);
        expect(screen.queryByTestId('kitchen-recipes-column-kind-trigger')).toBeNull();
        // Kitchen still sorts, but it is not among the book's defaults, nor this reader's choice.
        expect(screen.queryByTestId('kitchen-recipes-column-kitchen-trigger')).toBeNull();
        // Gone from the row entirely, along with Updated.
        expect(screen.queryByTestId('kitchen-recipes-column-version-trigger')).toBeNull();
        expect(screen.queryByTestId(`${base}-version-status`)).toBeNull();
        expect(screen.queryByTestId(`${base}-updated`)).toBeNull();
    });

    it('narrows the whole book by an allergen class, through the request', async () => {
        /*
         * The point of the test is the *request*, not the rows.
         *
         * A page-local implementation would show the same two rows on screen and be wrong about
         * every page after this one, so what is asserted is that the screen asked the server to
         * narrow — `allergenCodes` on the filter — rather than that it managed to hide a row it
         * had already been given.
         */
        const sesame = recipe({
            ordinal: 1,
            name: 'Tahini dressing',
            currentVersion: recipeVersion({
                recipeOrdinal: 1,
                overrides: {
                    allergens: [
                        {
                            allergenCode: AllergenCode.parse('sesame'),
                            containment: 'contains',
                            origin: 'derived',
                            sourceIngredientIds: [MAPPED_INGREDIENT.id],
                        },
                    ],
                },
            }),
        });
        const gluten = recipe({ ordinal: 2, name: 'Tabbouleh' });
        const library = [sesame, gluten];

        const filters: RecipeAdminFilter[] = [];
        const listing = recipeListing(() => library);

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: async (filter?: RecipeAdminFilter) => {
                        if (filter !== undefined) filters.push(filter);
                        return listing(filter);
                    },
                    getRecipe: async (recipeId) => {
                        const found = library.find((row) => row.id === recipeId);
                        if (found === undefined) throw new Error('No such recipe.');
                        return found;
                    },
                    listAllergenClasses: async () => RECIPE_ALLERGEN_CLASSES,
                },
            },
        });

        await untilVisible(`kitchen-recipe-${String(gluten.id)}-name`);
        // The wide table draws the title cell through the column's `render`, so the row's 20px
        // thumbnail is here, addressed by the recipe's own slug. (The narrow list draws the title
        // from the column's plain `value` and carries no thumbnail — table-only, as for meals.)
        expect(
            screen.getByTestId(`kitchen-recipes-table-row-${String(gluten.id)}-image`, {
                includeHiddenElements: true,
            }),
        ).toBeTruthy();

        await untilVisible('kitchen-recipes-column-allergens-trigger');
        fireEvent.press(screen.getByTestId('kitchen-recipes-column-allergens-trigger'));
        await untilVisible('kitchen-recipes-column-allergens-sesame');
        fireEvent.press(screen.getByTestId('kitchen-recipes-column-allergens-sesame'));

        await waitFor(() => {
            expect(screen.queryByTestId(`kitchen-recipe-${String(gluten.id)}-name`)).toBeNull();
        });
        await untilVisible(`kitchen-recipe-${String(sesame.id)}-name`);

        // The request carried it, which is what makes the count and the pager honest. `some`
        // rather than the last entry: the previous, unfiltered query key is still live and the
        // client is free to refetch it, so what matters is that a narrowed request was made at
        // all — not that it happened to be the most recent one.
        expect(
            filters.some((sent) =>
                (sent.allergenCodes ?? []).includes(AllergenCode.parse('sesame')),
            ),
        ).toBe(true);
    });

    it('turns the column\u2019s arrow over while a class is applied, and clears from the menu', async () => {
        const library = [recipe({ ordinal: 1, name: 'Tabbouleh' })];

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => library),
                    getRecipe: async () => library[0] as RecipeAdmin,
                    listAllergenClasses: async () => RECIPE_ALLERGEN_CLASSES,
                },
            },
        });

        await untilVisible('kitchen-recipes-column-allergens-trigger');

        // The arrow is `aria-hidden` — the mark is for readers, and the menu's own tick is what a
        // screen reader is given instead — so it is reached with `includeHiddenElements`, the same
        // way the packaging suite reaches its own.
        const hidden = { includeHiddenElements: true } as const;
        const glyph = (testID: string) => screen.getByTestId(testID, hidden).props.children;

        // Allergens filters but does not sort, so its arrow is never the black one a sorted column
        // earns: `-affordance`, never `-sorted`, and pointing up until something is applied.
        expect(screen.queryByTestId('kitchen-recipes-column-allergens-sorted', hidden)).toBeNull();
        expect(glyph('kitchen-recipes-column-allergens-affordance')).toBe('\u2304');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-column-allergens-trigger'));
        });
        await untilVisible('kitchen-recipes-column-allergens-gluten');
        // A Clear on an unfiltered column is an item that does nothing, so it is not offered yet.
        expect(screen.queryByTestId('kitchen-recipes-column-allergens-clear')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-column-allergens-gluten'));
        });

        // The arrow turns over. A shape, not a shade — a filtered column a reader cannot see is a
        // filter they cannot clear.
        await waitFor(() => {
            expect(glyph('kitchen-recipes-column-allergens-affordance')).not.toBe('\u2304');
        });

        // And the way out is inside the menu the mark points at.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-column-allergens-trigger'));
        });
        await untilVisible('kitchen-recipes-column-allergens-clear');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-column-allergens-clear'));
        });

        await waitFor(() => {
            expect(glyph('kitchen-recipes-column-allergens-affordance')).toBe('\u2304');
        });
    });

    it('draws only the fragment of an imported row’s locator', async () => {
        // Rows that predate the `RC-` series carry their import locator instead — the file the
        // sheet arrived in, then the sheet within it. Every row from one run shares the file half,
        // so drawn whole the column is a stack of identical prefixes with the half that tells two
        // recipes apart pushed off the end of an 84px track.
        const imported = recipe({
            ordinal: 1,
            name: 'BBQ sauce dip',
            overrides: { reference: 'v6-recipes.json#bbq-sauce-dip' },
        });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [imported]),
                    getRecipe: async () => imported,
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        const cell = screen.getByTestId(`kitchen-recipe-${String(imported.id)}-reference`);

        expect(cell).toHaveTextContent('bbq-sauce-dip');
        expect(cell).not.toHaveTextContent('v6-recipes.json');
    });

    it('leaves a handle with no fragment alone', async () => {
        const numbered = recipe({ ordinal: 2, overrides: { reference: 'RC-0007' } });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [numbered]),
                    getRecipe: async () => numbered,
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        expect(
            screen.getByTestId(`kitchen-recipe-${String(numbered.id)}-reference`),
        ).toHaveTextContent('RC-0007');
    });

    it('offers New draft only against a version that cannot be edited in place', async () => {
        const frozen = recipe({
            ordinal: 1,
            name: 'Tabbouleh',
            currentVersion: recipeVersion({
                recipeOrdinal: 1,
                versionNumber: 2,
                overrides: { status: 'published', publishedAt: '2026-08-02T09:00:00.000Z' },
            }),
            overrides: { meta: meta({ status: 'published', lockVersion: 3 }) },
        });
        const open = recipe({ ordinal: 2, name: 'Fattoush' });
        const library = [frozen, open];

        const { repositories } = await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => library),
                    getRecipe: async (recipeId) => {
                        const found = library.find((row) => row.id === recipeId);
                        if (found === undefined) throw new Error('No such recipe.');
                        return found;
                    },
                    createRecipeVersion: async () =>
                        recipe({
                            ordinal: 1,
                            name: 'Tabbouleh',
                            currentVersion: recipeVersion({ recipeOrdinal: 1, versionNumber: 3 }),
                        }),
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        const frozenRow = `kitchen-recipe-${String(frozen.id)}`;
        const openRow = `kitchen-recipe-${String(open.id)}`;

        // Three actions on every row, and the fourth only where it would do something: a published
        // version is immutable, so the only way to change it is to open its successor; a draft that
        // is already open would only get a second draft beside it.
        await untilVisible(`${frozenRow}-new-draft`);
        expect(screen.getByTestId(`${frozenRow}-view`)).toBeTruthy();
        expect(screen.getByTestId(`${frozenRow}-open`)).toBeTruthy();
        expect(screen.getByTestId(`${frozenRow}-archive`)).toBeTruthy();

        expect(screen.getByTestId(`${openRow}-view`)).toBeTruthy();
        expect(screen.getByTestId(`${openRow}-open`)).toBeTruthy();
        expect(screen.getByTestId(`${openRow}-archive`)).toBeTruthy();
        expect(screen.queryByTestId(`${openRow}-new-draft`)).toBeNull();

        // Pressed, it copies the published version the row shows, names the draft it opened and
        // takes the reader to it.
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${frozenRow}-new-draft`));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.createRecipeVersion).toHaveBeenCalledWith(
                frozen.id,
                2,
            );
        });
        await untilVisible('kitchen-recipes-draft-opened-toast');
        expect(screen.getByTestId('kitchen-recipes-draft-opened-toast')).toHaveTextContent(
            /Draft version 3 is open\./,
        );
        expect(routerMock.__push).toHaveBeenCalledWith(`/kitchen/recipes/${String(frozen.id)}`);
    });

    it('opens the read-only View panel from the row, carrying the derived label', async () => {
        const published = recipe({
            ordinal: 1,
            name: 'Tabbouleh',
            currentVersion: recipeVersion({
                recipeOrdinal: 1,
                versionNumber: 2,
                overrides: { status: 'published', publishedAt: '2026-08-02T09:00:00.000Z' },
            }),
            overrides: { meta: meta({ status: 'published', lockVersion: 3 }) },
        });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [published]),
                    getRecipe: async () => published,
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        await act(async () => {
            fireEvent.press(screen.getByTestId(`kitchen-recipe-${String(published.id)}-view`));
        });

        await untilVisible('kitchen-recipes-view');
        // The handle the list reads it by — here the slug, for a row that predates the `RC-`
        // series — and the facts no track holds: the version count in words, and who last
        // touched it, which the record sheet's head says under "Last changed".
        expect(screen.getByTestId('kitchen-recipes-view-reference')).toHaveTextContent(
            published.slug,
        );
        expect(screen.getByTestId('kitchen-recipes-view-field-versionCount')).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipes-view-field-updatedBy-value')).toHaveTextContent(
            /Rana Haddad/,
        );
    });

    it('keeps the View page as an address, and sends Edit with the way back to it', async () => {
        const kept = recipe({ ordinal: 1, name: 'Tabbouleh' });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [kept]),
                    getRecipe: async () => kept,
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        await act(async () => {
            fireEvent.press(screen.getByTestId(`kitchen-recipe-${String(kept.id)}-view`));
        });
        await untilVisible('kitchen-recipes-view');
        expect(routerMock.__setParams).toHaveBeenLastCalledWith({ view: String(kept.id) });

        const action = await getRecordAction('kitchen-recipes-view', 'kitchen-recipes-view-edit');
        await act(async () => {
            fireEvent.press(action);
        });
        // The editor's Cancel, Save and trail come back to this record's page, not the bare list.
        expect(routerMock.__push).toHaveBeenCalledWith(
            withReturnTo(
                `/kitchen/recipes/${String(kept.id)}`,
                `/kitchen/recipes?view=${String(kept.id)}`,
            ),
        );
    });

    it('opens the record the address names', async () => {
        const kept = recipe({ ordinal: 1, name: 'Tabbouleh' });

        await renderStubScreen(<RecipesScreen view={String(kept.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [kept]),
                    getRecipe: async () => kept,
                },
            },
        });

        await untilVisible('kitchen-recipes-view');
        // A pop-up over the list: the list stays mounted behind it.
        expect(screen.getByTestId('kitchen-recipes-table')).toBeTruthy();
    });

    it('shows the label a meal seller carries in the shop, read off the meal itself', async () => {
        const sold = recipe({
            ordinal: 1,
            name: 'Freekeh bowl',
            overrides: { kinds: ['meal'], soldAs: [mealSeller()] },
        });
        const getMeal = jest.fn(
            async () =>
                ({ id: MEAL_ID, allergens: [AllergenCode.unsafe('milk')] }) as unknown as MealAdmin,
        );

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [sold]),
                    getRecipe: async () => sold,
                    getMeal,
                },
            },
        });

        await untilVisible('kitchen-recipes-table');
        await act(async () => {
            fireEvent.press(screen.getByTestId(`kitchen-recipe-${String(sold.id)}-view`));
        });

        // The frozen label is the item's, so it is read from the item — once, when the panel opens.
        await untilVisible('kitchen-recipes-view-frozen-allergen-milk');
        expect(getMeal).toHaveBeenCalledWith(MEAL_ID);
    });

    it('starts every reader from the book’s six, whatever the old table remembered', async () => {
        // The five the recipe table drew before the book, remembered under its old key. A stored
        // choice replaces the defaults, so honouring it would hide Kind from every old reader.
        rememberColumnChoice('kitchen-recipes', [
            'reference',
            'name',
            'kitchen',
            'allergens',
            'status',
        ]);
        const row = recipe({ ordinal: 1, name: 'Tabbouleh' });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: recipeListing(() => [row]) } },
        });

        await untilVisible('kitchen-recipes-table');
        expect(screen.getByTestId(`${recipeRow(row)}-kind`)).toBeTruthy();
        expect(screen.getByTestId(`${recipeRow(row)}-on-sale-none`)).toBeTruthy();
        expect(screen.queryByTestId(`${recipeRow(row)}-kitchen`)).toBeNull();
    });

    it('honours a choice made on the book itself', async () => {
        rememberColumnChoice('kitchen-recipes.v2', [
            'reference',
            'name',
            'kitchen',
            'allergens',
            'status',
        ]);
        const row = recipe({ ordinal: 1, name: 'Tabbouleh' });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: recipeListing(() => [row]) } },
        });

        await untilVisible('kitchen-recipes-table');
        expect(screen.getByTestId(`${recipeRow(row)}-kitchen`)).toBeTruthy();
        expect(screen.queryByTestId(`${recipeRow(row)}-kind`)).toBeNull();
    });

    it('reads a sold recipe by its seller, and marks a placeholder not formulated', async () => {
        rememberColumnChoice('kitchen-recipes.v2', [
            'reference',
            'name',
            'kind',
            'category',
            'onSale',
            'status',
        ]);
        const sauce = recipe({
            ordinal: 1,
            name: 'Garlic mayo',
            overrides: {
                reference: 'RC-0031',
                recipeCategory: 'cold_sauce_dip',
                kinds: ['sauce'],
                soldAs: [seller()],
            },
        });
        // What the backfill writes for an item with no recipe: a draft with no lines at all.
        const placeholder = recipe({
            ordinal: 2,
            name: 'Cordon bleu marination',
            currentVersion: recipeVersion({
                recipeOrdinal: 2,
                overrides: { lines: [], allergens: [] },
            }),
            overrides: { reference: 'RC-0007' },
        });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { listRecipes: recipeListing(() => [sauce, placeholder]) },
            },
        });

        const sold = recipeRow(sauce);
        const stub = recipeRow(placeholder);
        await untilVisible(`${sold}-reference`);

        // The number a cook quotes off the sauces sheet, not the recipe's own `RC-0031`.
        expect(screen.getByTestId(`${sold}-reference`)).toHaveTextContent('SAC-016');
        expect(screen.getByTestId(`${sold}-kind`)).toHaveTextContent('Sauce');
        // The recipe's filing word, in the words the sauces sheet uses for it.
        expect(screen.getByTestId(`${sold}-category`)).toHaveTextContent('Cold sauce / dip');
        expect(screen.getByTestId(`${sold}-on-sale`)).toHaveTextContent(/Published/);
        expect(screen.queryByTestId(`${sold}-not-formulated`)).toBeNull();

        expect(screen.getByTestId(`${stub}-reference`)).toHaveTextContent('RC-0007');
        expect(screen.getByTestId(`${stub}-kind`)).toHaveTextContent(ONLY_IN_RECIPES);
        expect(screen.getByTestId(`${stub}-on-sale-none`)).toBeTruthy();
        // A glyph with the words as its name, drawn on hover — not a badge that would run over
        // the Kind column beside it.
        expect(screen.getByTestId(`${stub}-not-formulated`)).toHaveAccessibleName(/Not formulated/);
    });

    it('marks a row whose sale lowers no stock (HA-44/45), and lists no items without a recipe', async () => {
        rememberColumnChoice('kitchen-recipes.v2', ['reference', 'name', 'kind', 'status']);
        const sauce = recipe({
            ordinal: 1,
            name: 'Garlic mayo',
            overrides: {
                kinds: ['sauce'],
                soldAs: [seller({ stockBlockers: ['stock_no_amount_per_sale'] })],
            },
        });
        const tiramisu: MealAdmin = {
            id: MEAL_ID,
            meta: {
                status: 'published',
                lockVersion: 1,
                updatedAt: '2026-08-01T09:00:00.000Z',
                updatedByName: 'Seed',
            },
            name: { en: 'Tiramisu', ar: 'تيراميسو' },
            description: { en: '', ar: '' },
            kitchenCategory: null,
            kitchenSubcategory: null,
            composition: null,
            kitchenId: TEST_KITCHEN_ID,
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
            imagePlaceholderId: 'meal-tiramisu',
            stockBlockers: ['stock_no_recipe'],
            marginPercent: null,
        };
        const asked: { withoutRecipe?: boolean | undefined }[] = [];

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [sauce]),
                    listMeals: async (filter) => {
                        asked.push({ withoutRecipe: filter?.withoutRecipe });
                        return page(filter?.withoutRecipe === true ? [tiramisu] : []);
                    },
                    listProducts: async () => page([]),
                },
            },
        });

        const row = recipeRow(sauce);
        await untilVisible(`${row}-name`);

        expect(screen.getByTestId(`${row}-stock-blocked`)).toHaveAccessibleName(
            /doesn't lower stock: no pack weight or amount per sale/,
        );

        // The book no longer lists the items on the menu with no recipe (no "To fix" here since
        // 2026-11-14), so it never asks for them.
        await withDeskWidth(async () => {
            expect(screen.queryByTestId('kitchen-recipes-unformulated')).toBeNull();
        });
        expect(asked).not.toContainEqual({ withoutRecipe: true });
    });

    it('narrows the book by its own filing word, through the request', async () => {
        rememberColumnChoice('kitchen-recipes.v2', [
            'reference',
            'name',
            'category',
            'allergens',
            'onSale',
            'status',
        ]);
        const dip = recipe({
            ordinal: 1,
            name: 'Garlic mayo',
            overrides: { recipeCategory: 'cold_sauce_dip' },
        });
        const pot = recipe({
            ordinal: 2,
            name: 'Tomato sauce',
            overrides: { recipeCategory: 'cooking_sauce' },
        });
        const listing = recordedListing(() => [dip, pot]);

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: listing.listRecipes } },
        });

        await untilVisible('kitchen-recipes-column-category-trigger');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-column-category-trigger'));
        });
        await untilVisible('kitchen-recipes-column-category-cold_sauce_dip');
        expect(
            screen.getByTestId('kitchen-recipes-column-category-cold_sauce_dip'),
        ).toHaveTextContent(/Cold sauce \/ dip/);
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-column-category-cold_sauce_dip'));
        });

        // The narrowed page is a new query, so the rows leave before the answer arrives: wait for
        // the row that should come back, and only then assert the one that should not.
        await untilVisible(`${recipeRow(dip)}-name`);
        await waitFor(() => {
            expect(screen.queryByTestId(`${recipeRow(pot)}-name`)).toBeNull();
        });
        expect(listing.filters.some((sent) => sent.category === 'cold_sauce_dip')).toBe(true);
    });

    it('offers Withdraw only while exactly one live item sells the recipe', async () => {
        const live = recipe({
            ordinal: 1,
            name: 'Garlic mayo',
            overrides: { kinds: ['sauce'], soldAs: [seller()] },
        });
        // Quarantined is still on sale as far as a shopper is concerned, so it can be withdrawn.
        const quarantined = recipe({
            ordinal: 2,
            name: 'Tahini sauce',
            overrides: {
                kinds: ['sauce'],
                soldAs: [
                    seller({
                        id: String(SECOND_SAUCE_ID),
                        reference: 'SAC-017',
                        slug: 'tahini-sauce',
                        status: 'review_required',
                    }),
                ],
            },
        });
        const draft = recipe({
            ordinal: 3,
            name: 'Freekeh bowl',
            overrides: { kinds: ['meal'], soldAs: [mealSeller({ status: 'draft' })] },
        });
        const unsold = recipe({ ordinal: 4, name: 'Cordon bleu marination' });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [live, quarantined, draft, unsold]),
                },
            },
        });

        await untilVisible(`${recipeRow(live)}-withdraw`);
        expect(screen.getByTestId(`${recipeRow(quarantined)}-withdraw`)).toBeTruthy();
        // A draft has nothing to withdraw from, and a preparation sells nothing.
        expect(screen.queryByTestId(`${recipeRow(draft)}-withdraw`)).toBeNull();
        expect(screen.queryByTestId(`${recipeRow(unsold)}-withdraw`)).toBeNull();
        // Archive is still the recipe's own, beside it.
        expect(screen.getByTestId(`${recipeRow(live)}-archive`)).toBeTruthy();
    });

    it('offers no Withdraw to a reader who may not publish in the catalogue', async () => {
        const live = recipe({
            ordinal: 1,
            name: 'Garlic mayo',
            overrides: { kinds: ['sauce'], soldAs: [seller()] },
        });

        await renderStubScreen(<RecipesScreen />, {
            session: noCataloguePublishSession(),
            repositories: { kitchenAdmin: { listRecipes: recipeListing(() => [live]) } },
        });

        await untilVisible(`${recipeRow(live)}-view`);
        expect(screen.queryByTestId(`${recipeRow(live)}-withdraw`)).toBeNull();
    });

    it('reads a recipe sold as two kinds as both, and leaves which to withdraw to its editor', async () => {
        // In slug order, as the server lists them: the bowl, then the sauce.
        const mixed = recipe({
            ordinal: 1,
            name: 'Garlic mayo',
            overrides: { kinds: ['meal', 'sauce'], soldAs: [mealSeller(), seller()] },
        });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listRecipes: recipeListing(() => [mixed]) } },
        });

        await untilVisible(`${recipeRow(mixed)}-kind`);
        expect(screen.getByTestId(`${recipeRow(mixed)}-kind`)).toHaveTextContent('Meal · Sauce');
        expect(screen.getByTestId(`${recipeRow(mixed)}-view`)).toBeTruthy();
        expect(screen.queryByTestId(`${recipeRow(mixed)}-withdraw`)).toBeNull();
    });

    it('withdraws the item at its own lock version, never the recipe’s', async () => {
        const bowl = recipe({
            ordinal: 1,
            name: 'Freekeh bowl',
            overrides: {
                meta: meta({ status: 'published', lockVersion: 3 }),
                kinds: ['meal'],
                soldAs: [mealSeller()],
            },
        });
        const mayo = recipe({
            ordinal: 2,
            name: 'Garlic mayo',
            overrides: {
                meta: meta({ status: 'published', lockVersion: 3 }),
                kinds: ['sauce'],
                soldAs: [seller()],
            },
        });

        const { repositories } = await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [bowl, mayo]),
                    // What each write answers with is filed under its id and never read by the
                    // book, which refetches its page — so the stubs answer with the id and the
                    // record's meta (its lock version follows into the channel-price cache).
                    retireMeal: async (mealId) => ({ id: mealId, meta: meta() }) as MealAdmin,
                    archiveProduct: async (productId) =>
                        ({ id: productId, meta: meta() }) as ProductAdmin,
                },
            },
        });

        // A meal is retired…
        await untilVisible(`${recipeRow(bowl)}-withdraw`);
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${recipeRow(bowl)}-withdraw`));
        });
        await untilVisible('kitchen-recipes-withdraw-dialog');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-withdraw-confirm'));
        });
        await untilVisible('kitchen-recipes-withdrawn-toast');
        expect(repositories.kitchenAdmin.retireMeal).toHaveBeenCalledWith(MEAL_ID, {
            lockVersion: 5,
        });
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-recipes-withdraw-dialog')).toBeNull();
        });

        // …and a sauce archived, which for a catalogue item is the same state.
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${recipeRow(mayo)}-withdraw`));
        });
        await untilVisible('kitchen-recipes-withdraw-dialog');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipes-withdraw-confirm'));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.archiveProduct).toHaveBeenCalledWith(SAUCE_ID, {
                lockVersion: 7,
            });
        });
        // Each item once, at its own lock — the recipes' 3 was never quoted.
        expect(repositories.kitchenAdmin.retireMeal).toHaveBeenCalledTimes(1);
        expect(repositories.kitchenAdmin.archiveProduct).toHaveBeenCalledTimes(1);
    });

    it('opens a sold recipe’s View panel with what sells it', async () => {
        const bowl = recipe({
            ordinal: 1,
            name: 'Freekeh bowl',
            overrides: {
                reference: 'RC-0012',
                kinds: ['meal'],
                soldAs: [mealSeller({ portionFactor: 1.5, channels: ['b2c', 'marketplace'] })],
            },
        });

        await renderStubScreen(<RecipesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listRecipes: recipeListing(() => [bowl]),
                    getRecipe: async () => bowl,
                },
            },
        });

        await untilVisible(`${recipeRow(bowl)}-view`);
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${recipeRow(bowl)}-view`));
        });
        await untilVisible('kitchen-recipes-view');

        const field = (key: string) =>
            screen.getByTestId(`kitchen-recipes-view-field-${key}-value`);
        expect(screen.getByTestId('kitchen-recipes-view-kind')).toHaveTextContent(/Meal/);
        // A meal carries no handle of its own, so the book reads it by its recipe's — which the
        // Handle field states whatever sells the recipe.
        expect(screen.getByTestId('kitchen-recipes-view-reference')).toHaveTextContent('RC-0012');
        expect(field('handle')).toHaveTextContent('RC-0012');
        expect(field('onSale')).toHaveTextContent('Published');
        expect(field('visible')).toHaveTextContent('Visible to customers');
        expect(field('portion')).toHaveTextContent('1.5');
        // The channels as badges in their own card, beside the recipe's allergen chips.
        expect(screen.getByTestId('kitchen-recipes-view-section-channels')).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipes-view-channel-marketplace')).toBeTruthy();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Creating
 * ---------------------------------------------------------------------------------------------- */

describe('creating a recipe', () => {
    it('creates it as a draft at version one, and lands on its own address', async () => {
        const created = recipe({
            ordinal: 9,
            name: 'Smoked labneh with zaatar',
            currentVersion: recipeVersion({
                recipeOrdinal: 9,
                overrides: { lines: [], allergens: [] },
            }),
        });

        const { repositories } = await renderStubScreen(<RecipeEditScreen recipe="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listIngredients: ingredientListing(() => LIBRARY),
                    // The create form draws the handle the record is about to take. Stubbed
                    // because it is a real read the screen makes; unstubbed it would reject and
                    // the box would simply stay empty, which is the behaviour on a failed read.
                    nextReference: async () => 'RC-0010',
                    createRecipe: async () => created,
                },
            },
        });

        await untilVisible('kitchen-recipe-name-en-input');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-recipe-name-en-input'),
                'Smoked labneh with zaatar',
            );
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                `/kitchen/recipes/${String(created.id)}`,
            );
        });

        // Exactly this request and nothing else. `CreateRecipeRequest` carries no status and no
        // version field at all, and the equality is what proves the screen invents neither: a
        // catalogue that published a row the moment it was typed would be the opposite of the
        // publication safety this phase exists to build. The version-one claim is the contract's —
        // there is nothing for a caller to ask for.
        expect(repositories.kitchenAdmin.createRecipe).toHaveBeenCalledWith({
            name: { en: 'Smoked labneh with zaatar', ar: '' },
            description: { en: '', ar: '' },
            yieldQuantity: 1,
            // Kilograms, not portions. The Yield section fixes the unit — there is no control that
            // changes it — so a draft that started in `portion` would open in a unit the form has
            // no way to correct. `EMPTY_DETAILS` records the decision.
            yieldUnit: 'kg',
            wastePercent: 0,
            // No packaging waste: the per-batch packaging table and its rate are gone from the
            // editor, so the column keeps its own default.
        });
        expect(created.currentVersion.versionNumber).toBe(1);
        expect(created.meta.status).toBe('draft');
    });

    it('makes one recipe however often Save is pressed while the host is still linking it', async () => {
        const created = recipe({
            ordinal: 10,
            name: 'Lentil soup',
            currentVersion: recipeVersion({
                recipeOrdinal: 10,
                overrides: { lines: [], allergens: [] },
            }),
        });
        // A host that is still creating the meal listing: it has been told, and has not navigated.
        const onCreated = jest.fn();

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen
                recipe="new"
                kind="sauce"
                filing={{ initial: 'sauce', fixed: false, canSell: true, onSale: false }}
                onCreated={onCreated}
            />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        listIngredients: ingredientListing(() => LIBRARY),
                        nextReference: async () => 'RC-0011',
                        createRecipe: async () => created,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-name-en-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-name-en-input'), 'Lentil soup');
        });
        await openTab('sheet');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.createRecipe).toHaveBeenCalledTimes(1);
        });
        await waitFor(() => {
            expect(onCreated).toHaveBeenCalledTimes(1);
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });

        expect(repositories.kitchenAdmin.createRecipe).toHaveBeenCalledTimes(1);
        expect(onCreated).toHaveBeenCalledTimes(1);
    });

    it.each([['sauce', undefined]] as const)(
        'creating a %s asks for no ingredient of its own: %s',
        async (kind, producesIngredient) => {
            const created = recipe({
                ordinal: 9,
                name: 'Basil pesto',
                currentVersion: recipeVersion({
                    recipeOrdinal: 9,
                    overrides: { lines: [], allergens: [] },
                }),
            });

            const { repositories } = await renderStubScreen(
                <RecipeEditScreen recipe="new" kind={kind} />,
                {
                    session: kitchenManagerSession(),
                    repositories: {
                        kitchenAdmin: {
                            listIngredients: ingredientListing(() => LIBRARY),
                            nextReference: async () => 'RC-0012',
                            createRecipe: async () => created,
                        },
                    },
                },
            );

            await untilVisible('kitchen-recipe-name-en-input');
            await act(async () => {
                fireEvent.changeText(
                    screen.getByTestId('kitchen-recipe-name-en-input'),
                    'Basil pesto',
                );
            });
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
            });

            await waitFor(() => {
                expect(repositories.kitchenAdmin.createRecipe).toHaveBeenCalledTimes(1);
            });
            // A sauce's twin comes with its listing, so it is not asked for here.
            const [request] = (repositories.kitchenAdmin.createRecipe as jest.Mock).mock
                .calls[0] as [{ readonly producesIngredient?: boolean }];
            expect(request.producesIngredient).toBe(producesIngredient);
        },
    );
});

/* ------------------------------------------------------------------------------------------------
 * Versions
 * ---------------------------------------------------------------------------------------------- */

describe('versions', () => {
    it('opens a published version editable, and its first change opens a draft that copies its lines', async () => {
        const publishedVersion = recipeVersion({
            recipeOrdinal: 3,
            overrides: { status: 'published', publishedAt: '2026-08-02T09:00:00.000Z' },
        });
        let stored = recipe({
            ordinal: 3,
            name: 'Freekeh bowl',
            currentVersion: publishedVersion,
            overrides: { meta: meta({ status: 'published', lockVersion: 4 }) },
        });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        // `POST …/versions`, as the server answers it: a new draft row beside the
                        // published one, carrying a *copy* of its lines. The recipe row itself is not
                        // written, so its lock version stays where it was.
                        createRecipeVersion: async () => {
                            const successor = recipeVersion({
                                recipeOrdinal: 3,
                                versionNumber: publishedVersion.versionNumber + 1,
                                overrides: { lines: publishedVersion.lines },
                            });
                            stored = {
                                ...stored,
                                meta: meta({ status: 'draft', lockVersion: 4 }),
                                currentVersionNumber: successor.versionNumber,
                                versionCount: successor.versionNumber,
                                currentVersionStatus: successor.status,
                                currentVersion: successor,
                                versions: [
                                    versionSummary(successor),
                                    versionSummary(publishedVersion, { isCurrent: false }),
                                ],
                            };
                            return stored;
                        },
                    },
                },
            },
        );

        // Open to edit (board v2): no lock, no New draft, and nothing to publish yet.
        await untilVisible('kitchen-recipe-name-en-input');
        expect(screen.queryByTestId('kitchen-recipe-read-only')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-new-draft')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-publish')).toBeNull();

        // The first change opens the successor draft, copied from the version on screen. Nothing
        // is written to the frozen one: the server refuses that write.
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-recipe-name-en-input'),
                'Freekeh bowls',
            );
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.createRecipeVersion).toHaveBeenCalledWith(
                stored.id,
                publishedVersion.versionNumber,
            );
        });
        expect(repositories.kitchenAdmin.updateRecipe).not.toHaveBeenCalled();

        // It names the draft it opened, not the version it was opened from…
        await untilVisible('kitchen-recipe-draft-opened-toast');
        expect(screen.getByTestId('kitchen-recipe-draft-opened-toast')).toHaveTextContent(
            new RegExp(`Draft version ${String(publishedVersion.versionNumber + 1)} is open\\.`),
        );

        // …the editor rebases onto it, and the change carries on into the draft.
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-recipe-editor-screen-status')).toHaveTextContent(
                /Draft/,
            );
        });
        expect(screen.getByTestId('kitchen-recipe-name-en-input').props.value).toBe(
            'Freekeh bowls',
        );
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        // A copy, not a blank: the whole point of opening a draft *from* a version. The rows the
        // table draws are the copied line set, not a fresh one.
        expect(stored.currentVersion.versionNumber).toBe(publishedVersion.versionNumber + 1);
        expect(stored.currentVersion.lines).toHaveLength(publishedVersion.lines.length);
        await waitFor(() => {
            expect(screen.getAllByTestId(LINE_ROWS)).toHaveLength(publishedVersion.lines.length);
        });
    });

    it('says plainly that an older version’s contents cannot be read', async () => {
        const older = recipeVersion({
            recipeOrdinal: 4,
            overrides: { status: 'published', publishedAt: '2026-08-02T09:00:00.000Z' },
        });
        const current = recipeVersion({ recipeOrdinal: 4, versionNumber: 2 });
        const stored = recipe({
            ordinal: 4,
            name: 'Muhammara',
            currentVersion: current,
            overrides: {
                versions: [versionSummary(current), versionSummary(older, { isCurrent: false })],
            },
        });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        // The versions are behind the status chip beside the title.
        await untilVisible('kitchen-recipe-version-menu-trigger');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-version-menu-trigger'));
        });
        await untilVisible('kitchen-recipe-version-list');

        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`kitchen-recipe-version-${String(older.id)}-select`),
            );
        });

        // `RecipeAdmin` carries only the *current* version in full, so there is nothing honest to
        // render for an older one. Saying so beats an empty ingredient list with a heading on it.
        await untilVisible('kitchen-recipe-version-unavailable');
        expect(screen.getByTestId('kitchen-recipe-read-only')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-version-back-to-current'));
        });
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-recipe-version-unavailable')).toBeNull();
        });
    });
});

/* ------------------------------------------------------------------------------------------------
 * The line editor
 * ---------------------------------------------------------------------------------------------- */

/**
 * The line editor.
 *
 * Rewritten against `RecipeLineTable`, which replaced the row-editor list. Three of the controls
 * these tests used to drive are gone by design and their coverage goes with them: **move up/down**,
 * **undo a removal** and the **position announcer**. The design draws the table as a sheet — a
 * picker, rows, a totals line — and the kitchen's own sheets carry no line order that means
 * anything, so a reorder was a control protecting an order nobody reads. What is left is what the
 * table can actually do, and it is all still asserted: add, remove, edit a quantity, and save the
 * set wholesale in the order the table is showing.
 *
 * The **per-row unit control** went the same way. A line has to be convertible to the ingredient's
 * own dimension or the roll-up cannot resolve it, so the unit follows the ingredient rather than
 * being chosen; `RecipeLineTable`'s docblock is where that is argued.
 */
describe('the line editor', () => {
    it('adds a line from the picker, removes one, and saves the set the table is showing', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });
        const seededCount = stored.currentVersion.lines.length;

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        setRecipeLines: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        // Two lines, because this test authored two.
        expect(seededCount).toBe(2);
        expect(screen.getAllByTestId(LINE_ROWS)).toHaveLength(seededCount);

        // ── add ──────────────────────────────────────────────────────────────────────────────
        await addLine(String(UNMAPPED_INGREDIENT.id));

        const added = 'kitchen-recipe-lines-table-row-row-1';
        await untilVisible(added);
        expect(screen.getAllByTestId(LINE_ROWS)).toHaveLength(seededCount + 1);

        // A picked line starts at quantity 1 in the ingredient's own unit; this one is corrected.
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-qty`), '.5');
        });
        // Begun at the point, it is written with its zero once the box is left.
        await act(async () => {
            fireEvent(screen.getByTestId(`${added}-qty`), 'blur');
        });
        expect(screen.getByTestId(`${added}-qty`).props.value).toBe('0.5');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-qty`), '120');
        });

        // ── remove ───────────────────────────────────────────────────────────────────────────
        // The first seeded row goes, so the saved set proves the table sends what it draws rather
        // than what it was loaded with.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-lines-table-row-line-0-remove'));
        });
        expect(screen.queryByTestId('kitchen-recipe-lines-table-row-line-0')).toBeNull();
        expect(screen.getAllByTestId(LINE_ROWS)).toHaveLength(seededCount);

        // ── save ─────────────────────────────────────────────────────────────────────────────
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });

        // Wholesale, in the order the table is showing, at the version the editor opened with: the
        // surviving seeded line first, then the one that was added.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.setRecipeLines).toHaveBeenCalledWith(stored.id, {
                lockVersion: stored.meta.lockVersion,
                lines: [
                    {
                        ingredientId: UNMAPPED_INGREDIENT.id,
                        quantity: 30,
                        unit: 'g',
                        isOptional: false,
                    },
                    {
                        ingredientId: UNMAPPED_INGREDIENT.id,
                        quantity: 120,
                        unit: 'g',
                        isOptional: false,
                    },
                ],
            });
        });
    });

    it('offers every match the search returned, not the first eight of it', async () => {
        /*
         * The panel used to be a fixed 226px box over a `.slice(0, 8)`, so a search matching nine
         * rows silently dropped the ninth — with nothing on screen to say a row had been withheld.
         * It scrolls now, and the count is the server's answer rather than a constant.
         */
        const many: readonly IngredientAdmin[] = Array.from({ length: 12 }, (_, index) =>
            ingredient(1, {
                id: IngredientId.unsafe(
                    `01935f6d-0000-7000-8000-0000000a0${String(index + 10).padStart(3, '0')}`,
                ),
                name: {
                    en: `Library row ${String(index + 1)}`,
                    ar: `صنف ${String(index + 1)}`,
                },
            }),
        );
        const stored = recipe({
            ordinal: 4,
            name: 'Empty sheet',
            currentVersion: recipeVersion({
                recipeOrdinal: 4,
                overrides: { lines: [], allergens: [] },
            }),
        });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListingByCategory(many, []),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        await act(async () => {
            fireEvent.press(screen.getByTestId(LINE_PICKER_TRIGGER));
        });
        await untilVisible(`${LINE_PICKER}-option-${String(many[0]?.id)}`);

        expect(screen.getAllByTestId(LINE_PICKER_OPTIONS)).toHaveLength(12);
    });

    it('keeps two lines that name the same ingredient', async () => {
        const stored = recipe({
            ordinal: 6,
            name: 'Zaatar oil',
            currentVersion: recipeVersion({
                recipeOrdinal: 6,
                overrides: { lines: [line(MAPPED_INGREDIENT)] },
            }),
        });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        setRecipeLines: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        for (const key of ['row-1', 'row-2']) {
            await addLine(String(MAPPED_INGREDIENT.id));
            const row = `kitchen-recipe-lines-table-row-${key}`;
            await untilVisible(row);
            await act(async () => {
                fireEvent.changeText(screen.getByTestId(`${row}-qty`), '10');
            });
        }

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });

        // The original plus the two just added: nothing was merged, and picking the same row twice
        // is not treated as a mistake. A sheet that lists olive oil twice — once for the pan and
        // once to finish — is describing two things.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.setRecipeLines).toHaveBeenCalled();
        });
        const [, request] = (repositories.kitchenAdmin.setRecipeLines as jest.Mock).mock
            .calls[0] as [RecipeId, { lines: readonly { ingredientId: IngredientId }[] }];
        expect(
            request.lines.filter((entry) => entry.ingredientId === MAPPED_INGREDIENT.id),
        ).toHaveLength(3);
    });
});

/* ------------------------------------------------------------------------------------------------
 * Preparations as lines
 * ---------------------------------------------------------------------------------------------- */

describe('preparations as lines', () => {
    /** The recipe that makes the pesto — not yet published, so a line is costed from its typed price. */
    const PESTO_RECIPE_ID = recipeIdentifier(8);
    const PESTO = ingredient(7, {
        name: { en: 'Pesto', ar: 'بيستو' },
        categoryCode: 'preparation',
        measurementUnit: 'kg',
        // Assessed, so the only thing the row says is about where its cost came from.
        allergensAssessedClear: true,
        producedByRecipe: {
            id: PESTO_RECIPE_ID,
            name: { en: 'Pesto', ar: 'بيستو' },
            isPublished: false,
        },
    });
    const WITH_PESTO: readonly IngredientAdmin[] = [...LIBRARY, PESTO];
    const RECIPE_HREF = new RegExp(`^/kitchen/recipes/${String(PESTO_RECIPE_ID)}\\?returnTo=`);

    function pestoPasta(lines: readonly RecipeLine[]) {
        return recipe({
            ordinal: 4,
            name: 'Pesto pasta',
            currentVersion: recipeVersion({
                recipeOrdinal: 4,
                overrides: { yieldUnit: 'kg', lines, allergens: [] },
            }),
        });
    }

    it('lists raw materials and preparations apart, and a picked preparation leads to its recipe', async () => {
        const stored = pestoPasta([]);

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListing(() => WITH_PESTO),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        await act(async () => {
            fireEvent.press(screen.getByTestId(LINE_PICKER_TRIGGER));
        });
        await untilVisible(`${LINE_PICKER}-option-${String(PESTO.id)}`);

        // Two headed groups, what is bought first, and every option still offered.
        expect(screen.getByTestId(`${LINE_PICKER}-section-0`)).toHaveTextContent('Raw materials');
        expect(screen.getByTestId(`${LINE_PICKER}-section-1`)).toHaveTextContent('Your recipes');
        expect(
            screen.getAllByTestId(LINE_PICKER_OPTIONS).map((option) => option.props.testID),
        ).toEqual([
            `${LINE_PICKER}-option-${String(MAPPED_INGREDIENT.id)}`,
            `${LINE_PICKER}-option-${String(UNMAPPED_INGREDIENT.id)}`,
            `${LINE_PICKER}-option-${String(PESTO.id)}`,
        ]);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${LINE_PICKER}-option-${String(PESTO.id)}`));
        });

        const row = 'kitchen-recipe-lines-table-row-row-1';
        await untilVisible(`${row}-preparation`);
        expect(screen.getByTestId(`${row}-preparation`)).toHaveTextContent('Recipe');
        // A raw material carries no chip.
        expect(
            screen.queryByTestId('kitchen-recipe-lines-table-row-line-0-preparation'),
        ).toBeNull();

        // Its name opens the recipe that makes it, not the ingredient form.
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${row}-open`));
        });
        expect(routerMock.__push).toHaveBeenLastCalledWith(expect.stringMatching(RECIPE_HREF));
    });

    it('says when a preparation is costed from its typed price, and its Fix opens the recipe', async () => {
        const stored = pestoPasta([line(PESTO, { quantity: 0.2, unit: 'kg' })]);

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListing(() => WITH_PESTO),
                    // S6: the recipe is unpublished, so the server fell back to the typed price.
                    previewRecipeRollup: async (draft) => {
                        const cost = computedFor(draft);
                        return rollupPreview({
                            allergenSources: [],
                            computedCost: {
                                ...cost,
                                production: {
                                    ...cost.production,
                                    lines: cost.production.lines.map((entry) => ({
                                        ...entry,
                                        costSource: 'ingredient_fallback' as const,
                                    })),
                                },
                            },
                        });
                    },
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');

        const row = 'kitchen-recipe-lines-table-row-line-0';
        await waitFor(() => {
            // After the line's warning glyph.
            expect(screen.getByTestId(`${row}-issue`)).toHaveTextContent(
                /Costed from its typed price, not its recipe · Fix$/,
            );
        });
        expect(screen.getByTestId(`${row}-preparation`)).toBeTruthy();
        // The price is still the server's.
        expect(screen.getByTestId(`${row}-total`)).toHaveTextContent(/^\$4\.00$/);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${row}-issue`));
        });
        expect(routerMock.__push).toHaveBeenLastCalledWith(expect.stringMatching(RECIPE_HREF));
    });

    it('sends an uncosted preparation’s Fix to its recipe, not to the ingredient form', async () => {
        const stored = pestoPasta([line(PESTO, { quantity: 0.2, unit: 'kg' })]);

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListing(() => WITH_PESTO),
                    previewRecipeRollup: async (draft) =>
                        rollupPreview({
                            allergenSources: [],
                            computedCost: computedFor(draft, { uncosted: [1] }),
                        }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');

        const row = 'kitchen-recipe-lines-table-row-line-0';
        await untilVisible(`${row}-issue`);
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${row}-issue`));
        });
        expect(routerMock.__push).toHaveBeenLastCalledWith(expect.stringMatching(RECIPE_HREF));
    });

    it('draws no source and no chip on an ordinary raw-material line', async () => {
        const stored = pestoPasta([line(MAPPED_INGREDIENT)]);

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListing(() => WITH_PESTO),
                    previewRecipeRollup: async (draft) => {
                        const cost = computedFor(draft);
                        return rollupPreview({
                            allergenSources: [],
                            computedCost: {
                                ...cost,
                                production: {
                                    ...cost.production,
                                    lines: cost.production.lines.map((entry) => ({
                                        ...entry,
                                        costSource: 'ingredient_fallback' as const,
                                    })),
                                },
                            },
                        });
                    },
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');

        const row = 'kitchen-recipe-lines-table-row-line-0';
        await waitFor(() => {
            expect(screen.getByTestId(`${row}-total`)).toHaveTextContent(/^\$4\.00$/);
        });
        expect(screen.queryByTestId(`${row}-preparation`)).toBeNull();
        expect(screen.queryByTestId(`${row}-issue`)).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The tab row as a sequence
 * ---------------------------------------------------------------------------------------------- */

describe('the steps', () => {
    it('numbers the tabs and pills the one a problem lives on', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await untilVisible('kitchen-recipe-tabs');
        // No footer to walk: the numbered row is both the map and the way through it.
        expect(screen.queryByTestId('kitchen-recipe-tab-steps')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-tab-issues')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-steps-nav')).toBeNull();

        // A shelf life that does not parse is flagged as it is typed, under the field, and the tab
        // it is on says so — spoken as well as drawn, because a pill a screen reader cannot hear is
        // not a signal. Nothing lists it a second time under the header. The shelf life sits with
        // the yield on Production now that Packs & prices replaced the Packaging tab.
        await openTab('production');
        await untilVisible('kitchen-recipe-expiry-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-expiry-input'), 'abc');
        });
        await waitFor(
            () => {
                expect(
                    screen.getByTestId('kitchen-recipe-tab-production').props.accessibilityLabel,
                ).toMatch(/1 to fix/);
            },
            { timeout: 10_000 },
        );
        expect(screen.getByTestId('kitchen-recipe-expiry-error')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-recipe-issues')).toBeNull();

        // Save, from anywhere, says what stops it; its Show me takes the reader back to it.
        await openTab('sheet');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });
        await untilVisible('kitchen-recipe-tray-blocked');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-tray-blocked-show-me'));
        });
        await untilVisible('kitchen-recipe-expiry-input');
        expect(screen.getByTestId('kitchen-recipe-expiry-error')).toBeTruthy();
    });

    it('asks no price on Costing — the Selling tab is where a recipe is priced', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await untilVisible('kitchen-recipe-tabs');
        await openTab('costing');
        await untilVisible('kitchen-recipe-cost-cascade');
        expect(screen.queryByTestId('kitchen-recipe-coefficients')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-b2b-price-input')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-b2c-price-input')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-margin-input')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-issues-margin')).toBeNull();
    });

    it('keeps the yield, the waste and the shelf life together, and draws no packaging tab for a recipe nothing sells', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible('kitchen-recipe-yield-quantity');
        // Yield & waste: the production loss and the shelf life sit beside the yield, above the
        // lines. The packaging waste went with the per-batch packaging table.
        expect(screen.getByTestId('kitchen-recipe-yield-pieces')).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipe-waste')).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipe-expiry')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-recipe-packaging-waste')).toBeNull();

        // Packs & prices is drawn only for a recipe something sells; this one is the screen alone.
        expect(screen.queryByTestId('kitchen-recipe-tab-packaging')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-packaging-coefficients')).toBeNull();
    });

    it('checks the draft beside its sections before anything is saved', async () => {
        await withDeskWidth(async () => {
            await renderStubScreen(<RecipeEditScreen recipe="new" />, {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        listIngredients: ingredientListing(() => LIBRARY),
                        nextReference: async () => 'RC-0010',
                    },
                },
            });

            await untilVisible('kitchen-recipe-name-en-input');
            // The handle the save is about to take, beside the title.
            await untilVisible('kitchen-recipe-editor-screen-reference');
            expect(screen.getByTestId('kitchen-recipe-editor-screen-reference')).toHaveTextContent(
                'RC-0010',
            );
            await act(async () => {
                fireEvent.changeText(screen.getByTestId('kitchen-recipe-name-en-input'), 'Hummus');
            });

            /*
             * Read off the draft: an English-only name, no lines, and the default one-kilogram yield.
             * What fails is said quietly beside the section it is in — heads-up, since nobody has
             * tried to publish a recipe that does not exist yet — and counted in the header's checks.
             */
            await untilVisible('kitchen-recipe-check-languages');
            expect(screen.getByTestId('kitchen-recipe-check-languages')).toHaveTextContent(
                /Add the item name in both English and Arabic/,
            );
            expect(screen.getByTestId('kitchen-recipe-checks')).toHaveTextContent(/checks/);
            await openTab('production');
            await untilVisible('kitchen-recipe-check-costed');
            expect(screen.getByTestId('kitchen-recipe-check-costed')).toHaveTextContent(
                /Add at least one raw material on the Production step/,
            );

            await openTab('sheet');
            expect(
                screen.getByTestId('kitchen-recipe-sheet-summary-designation-value'),
            ).toHaveTextContent('Hummus');

            // Nothing to publish before the first save makes a version: Save draft is the commit.
            expect(screen.queryByTestId('kitchen-recipe-publish')).toBeNull();
            expect(screen.getByTestId('kitchen-recipe-editor-screen-save')).toBeTruthy();
        });
    });

    it('writes unsaved edits before it opens the publish dialog', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        updateRecipe: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-name-en-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-name-en-input'), 'Mujadara');
        });

        await openTab('sheet');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-publish'));
        });

        await untilVisible('kitchen-recipe-publish-dialog');
        expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenCalledWith(
            stored.id,
            expect.objectContaining({ name: { en: 'Mujadara', ar: stored.name.ar } }),
        );
    });
});

/* ------------------------------------------------------------------------------------------------
 * Packs & prices, and what each pack costs
 * ---------------------------------------------------------------------------------------------- */

/**
 * The editor as a cooked-item host draws it: the recipe, and the sold item's Packs & prices handed
 * over through `usePacksTab` — the same hook `cooked-item-edit-screen.tsx` calls.
 */
function SoldRecipe({
    recipe: recipeId,
    item,
}: {
    readonly recipe: string;
    readonly item: ProductId;
}) {
    const packs = usePacksTab(item, String(item));
    return <RecipeEditScreen recipe={recipeId} packs={packs} />;
}

const SOLD_ITEM = ProductId.unsafe('0198c5f2-7d3a-7b1e-9c4d-2f6a8b0e1c77');
const SOLD_PACK = 'pack-0001';

/** The sold item's packs: one Bottle 750 pack at $4.50 on the Marketplace, sold there. */
function soldPacks(box: IngredientAdmin): ItemPacks {
    return {
        lockVersion: 4,
        places: {
            home: {
                salesChannelId: 'web-shop',
                priceListId: PriceListId.unsafe('retail-usd'),
                currency: 'USD',
                offered: true,
            },
            business: null,
            counter: null,
        },
        packs: [
            {
                id: SOLD_PACK,
                code: 'PK-750',
                name: { en: 'Bottle 750', ar: 'زجاجة' },
                isDefault: true,
                fill: { quantity: 0.75, unit: 'kg' },
                components: [{ ingredientId: box.id, quantity: 1, isContainer: true }],
                prices: {
                    home: { amountMinor: 450, inherited: false },
                    business: null,
                    counter: null,
                },
                margins: { home: null, business: null, counter: null },
                sellsIn: ['home'],
            },
        ],
    };
}

describe('the packs & prices tab', () => {
    /** A yield in kilograms, so a pack's fill in kilograms divides it. */
    function packagedRecipe(ordinal: number, overrides: Partial<RecipeVersionAdmin> = {}) {
        return recipe({
            ordinal,
            name: 'Garlic mayo',
            currentVersion: recipeVersion({
                recipeOrdinal: ordinal,
                overrides: { yieldUnit: 'kg', ...overrides },
            }),
            overrides: { kinds: ['sauce'], soldAs: [seller()] },
        });
    }

    it('is drawn only for a sold recipe, keeps its key, and takes the new name', async () => {
        const box = packagingItem(3, { name: { en: 'Bottle 750', ar: 'زجاجة' } });
        const stored = packagedRecipe(8);

        await renderStubScreen(<SoldRecipe recipe={String(stored.id)} item={SOLD_ITEM} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListingByCategory(LIBRARY, [box]),
                    getItemPacks: async () => soldPacks(box),
                },
            },
        });

        await untilVisible('kitchen-recipe-tab-packaging');
        expect(screen.getByTestId('kitchen-recipe-tab-packaging')).toHaveTextContent(
            /Packs & prices/,
        );
        // The per-batch packaging table and its waste field are gone with the old tab.
        await openTab('packaging');
        await untilVisible(`kitchen-packs-${SOLD_PACK}-fill-input`);
        expect(screen.queryByTestId('kitchen-recipe-packaging-table')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-packaging-waste')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-packaging-coefficients')).toBeNull();
    });

    it('costs the packs with the draft and never sends or rewrites the stored packaging lines', async () => {
        const box = packagingItem(3, { name: { en: 'Bottle 750', ar: 'زجاجة' } });
        // A version that still carries a stored per-batch line: left exactly as it is.
        const stored = packagedRecipe(9, {
            packaging: [
                {
                    ingredientId: box.id,
                    basis: 'per_batch',
                    quantity: 2,
                    unit: 'piece',
                    comment: null,
                },
            ],
        });

        const { repositories } = await renderStubScreen(
            <SoldRecipe recipe={String(stored.id)} item={SOLD_ITEM} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        listIngredients: ingredientListingByCategory(LIBRARY, [box]),
                        getItemPacks: async () => soldPacks(box),
                        previewRecipeRollup: async (draft) =>
                            rollupPreview({ computedCost: computedFor(draft) }),
                        updateRecipe: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await waitFor(() => {
            expect(repositories.kitchenAdmin.previewRecipeRollup).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    packs: [
                        expect.objectContaining({
                            key: SOLD_PACK,
                            fillQuantity: 0.75,
                            fillUnit: 'kg',
                            components: [{ ingredientId: box.id, quantity: 1, isContainer: true }],
                        }),
                    ],
                }),
            );
        });
        const calls = (repositories.kitchenAdmin.previewRecipeRollup as jest.Mock).mock.calls;
        const sent = calls[calls.length - 1]?.[0] as RecipeRollupDraft;
        expect(sent.packaging).toBeUndefined();
        expect(sent.packagingWastePercent).toBeUndefined();

        // The tab's tile reads the server's figure for its own key.
        await openTab('packaging');
        await waitFor(() => {
            expect(screen.getByTestId(`kitchen-packs-${SOLD_PACK}-cost`)).toHaveTextContent(
                /\$1\.30/,
            );
        });

        // A recipe save writes the recipe and nothing of the stored packaging.
        await openTab('description');
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-recipe-name-en-input'),
                'Garlic aioli',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenCalled();
        });
        expect(repositories.kitchenAdmin.setRecipePackaging).not.toHaveBeenCalled();
        expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenCalledWith(
            stored.id,
            expect.not.objectContaining({ packagingWastePercent: expect.anything() }),
        );
    });

    it('counts a sold recipe’s publish blockers on the tab and takes Fix to the field', async () => {
        const box = packagingItem(3, { name: { en: 'Bottle 750', ar: 'زجاجة' } });
        // One digit: `recipeIdentifier` pads to a fixed width, and 10 is not a UUID.
        const stored = packagedRecipe(7);
        const unpriced: ItemPacks = {
            ...soldPacks(box),
            packs: soldPacks(box).packs.map((pack) => ({
                ...pack,
                prices: { home: null, business: null, counter: null },
            })),
        };

        await withDeskWidth(async () => {
            await renderStubScreen(<SoldRecipe recipe={String(stored.id)} item={SOLD_ITEM} />, {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        listIngredients: ingredientListingByCategory(LIBRARY, [box]),
                        getItemPacks: async () => unpriced,
                    },
                },
            });

            // Marketplace is ticked and no pack carries a price for it: the server's
            // `place_unpriced`, said before Publish is pressed.
            await untilVisible('kitchen-recipe-issues-publish-packs-place_unpriced-home');
            expect(
                screen.getByTestId('kitchen-recipe-issues-publish-packs-place_unpriced-home'),
            ).toHaveTextContent(/Price a pack for Marketplace/);
            expect(
                screen.getByTestId('kitchen-recipe-tab-packaging').props.accessibilityLabel,
            ).toMatch(/1/);

            // Publish over it explains instead of opening the dialog.
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-recipe-publish'));
            });
            expect(screen.queryByTestId('kitchen-recipe-publish-dialog-confirm')).toBeNull();
            expect(screen.queryByTestId('kitchen-recipe-publish-confirm')).toBeNull();
        });
    });
});

/* ------------------------------------------------------------------------------------------------
 * Costing
 * ---------------------------------------------------------------------------------------------- */

describe('costing', () => {
    it('draws the server’s figures, says what they come from, and names what it could not cost', async () => {
        const stored = recipe({
            ordinal: 2,
            name: 'Tahini sauce',
            currentVersion: recipeVersion({
                recipeOrdinal: 2,
                overrides: { yieldUnit: 'kg', allergens: [] },
            }),
        });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    // Line 2 — the olive oil — is one the server could not price.
                    previewRecipeRollup: async (draft) =>
                        rollupPreview({
                            allergenSources: [],
                            computedCost: computedFor(draft, { uncosted: [2] }),
                        }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');

        // Each row wears the figure the server stated for its line, the unpriced one a dash, and the
        // total row the server's sum rather than one added up here.
        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-recipe-lines-table-row-line-0-total'),
            ).toHaveTextContent(/^\$4\.00$/);
        });
        expect(screen.getByTestId('kitchen-recipe-lines-table-row-line-1-total')).toHaveTextContent(
            '—',
        );
        expect(screen.getByTestId('kitchen-recipe-lines-table-totals-cost')).toHaveTextContent(
            /\$8\.00$/,
        );

        await openTab('costing');
        await untilVisible('kitchen-recipe-cost-cards');
        expect(screen.getByTestId('kitchen-recipe-cost-cards-production')).toHaveTextContent(
            /\$2\.06(?!\d)/,
        );

        // The figure is short of a price, and says so where it stands.
        expect(screen.getByTestId('kitchen-recipe-cost-unpriced')).toHaveTextContent(
            /No price, counted as 0: Olive oil/,
        );

        // The Packaging and Total cards went with the per-batch packaging table. The line the cost
        // is short of is named beside Raw materials, and is nothing Publish waits for.
        expect(screen.queryByTestId('kitchen-recipe-cost-cards-total')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-cost-cards-packaging')).toBeNull();
        await withDeskWidth(async () => {
            await openTab('production');
            await untilVisible('kitchen-recipe-issues-uncosted');
            expect(screen.getByTestId('kitchen-recipe-issues-uncosted')).toHaveTextContent(
                /No price, counted as 0: Olive oil/,
            );
            expect(screen.queryByTestId('kitchen-recipe-issues-publish-costs')).toBeNull();
        });
    });

    it('names an unpriced line on a published version too, rather than reading "All set"', async () => {
        const stored = recipe({
            ordinal: 2,
            name: 'Tahini sauce',
            currentVersion: recipeVersion({
                recipeOrdinal: 2,
                overrides: {
                    yieldUnit: 'kg',
                    allergens: [],
                    status: 'published',
                    publishedAt: '2026-08-02T09:00:00.000Z',
                },
            }),
            overrides: { meta: meta({ status: 'published', lockVersion: 3 }) },
        });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    previewRecipeRollup: async (draft) =>
                        rollupPreview({
                            allergenSources: [],
                            computedCost: computedFor(draft, { uncosted: [2] }),
                        }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await withDeskWidth(async () => {
            // Beside Raw materials, where the line is — and the header does not say all is well.
            await openTab('production');
            await untilVisible('kitchen-recipe-issues-uncosted');
            expect(screen.getByTestId('kitchen-recipe-issues-uncosted')).toHaveTextContent(
                /No price, counted as 0: Olive oil/,
            );
            expect(screen.getByTestId('kitchen-recipe-checks')).not.toHaveTextContent(
                /All checks pass/,
            );
        });
    });

    it('says costs are hidden to a member who may not see them, rather than drawing dashes', async () => {
        const stored = recipe({ ordinal: 2, name: 'Tahini sauce' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession({
                activeContext: testActiveContext({
                    permissions: KITCHEN_MANAGER_PERMISSIONS.filter(
                        (code) => code !== 'recipe.view_costs_organisation',
                    ),
                }),
            }),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('costing');

        await untilVisible('kitchen-recipe-costs-hidden');
        expect(screen.queryByTestId('kitchen-recipe-cost-cards')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-pack-costs')).toBeNull();
    });

    it('draws one row per pack: its cost, and each price with the margin it leaves', async () => {
        /*
         * The server costs the pack at $1.30 (`computedFor`); the Marketplace charges $4.50, so the
         * margin is (4.50 − 1.30) ÷ 4.50 = 71 %. Business is not sold and has no column of its own
         * figure — a dash. There is no Counter column: it charges the Marketplace's price.
         */
        const box = packagingItem(3, { name: { en: 'Bottle 750', ar: 'زجاجة' } });
        const stored = recipe({
            ordinal: 2,
            name: 'Bottled tahini',
            currentVersion: recipeVersion({ recipeOrdinal: 2, overrides: { yieldUnit: 'kg' } }),
            overrides: { kinds: ['sauce'], soldAs: [seller()] },
        });

        await renderStubScreen(<SoldRecipe recipe={String(stored.id)} item={SOLD_ITEM} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListingByCategory(LIBRARY, [box]),
                    getItemPacks: async () => soldPacks(box),
                    previewRecipeRollup: async (draft) =>
                        rollupPreview({ computedCost: computedFor(draft) }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('costing');
        const table = 'kitchen-recipe-pack-costs-table';
        await waitFor(() => {
            expect(screen.getByTestId(`${table}-${SOLD_PACK}-home-cost`)).toHaveTextContent(
                '$1.30',
            );
        });
        // One row for the one price it has; no Business row, because it is not sold there.
        const row = `${table}-${SOLD_PACK}-home`;
        expect(screen.getByTestId(`${row}-pack`)).toHaveTextContent(/Bottle 750/);
        expect(screen.getByTestId(`${row}-sells-in`)).toHaveTextContent('Marketplace');
        expect(screen.getByTestId(`${row}-price`)).toHaveTextContent('$4.50');
        expect(screen.getByTestId(`${row}-margin`)).toHaveTextContent('71%');
        expect(screen.queryByTestId(`${table}-${SOLD_PACK}-business-price`)).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Shelf life
 * ---------------------------------------------------------------------------------------------- */

/**
 * How many days a batch keeps, which a completed batch adds to its production date.
 *
 * The recipe's rather than the version's, so it saves with everything else on a draft — and on a
 * published recipe it is the one field that can be written, and a save there must send it alone:
 * the version half of `updateRecipe` is refused as immutable.
 */
describe('the shelf life', () => {
    it('reads it off the recipe and saves it with the details, a blank clearing it', async () => {
        const stored = recipe({
            ordinal: 2,
            name: 'Bottled tahini',
            overrides: { shelfLifeDays: 5 },
        });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        updateRecipe: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible('kitchen-recipe-expiry-input');
        expect(screen.getByTestId('kitchen-recipe-expiry-input').props.value).toBe('5');

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-expiry-input'), '7');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({ shelfLifeDays: 7 }),
            );
        });
        // The first save settles before the next edit: until it does, Save is busy, and settling
        // afterwards would mark the second edit clean.
        await untilVisible('kitchen-recipe-saved-toast');

        // An emptied box is "nobody has said", sent as a clear rather than left out.
        await openTab('production');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-expiry-input'), '');
        });
        await openTab('sheet');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenLastCalledWith(
                stored.id,
                expect.objectContaining({ shelfLifeDays: null }),
            );
        });
    });

    it('writes it alone on a published recipe, without opening a draft', async () => {
        const publishedVersion = recipeVersion({
            recipeOrdinal: 3,
            overrides: { status: 'published', publishedAt: '2026-08-02T09:00:00.000Z' },
        });
        const stored = recipe({
            ordinal: 3,
            name: 'Freekeh bowl',
            currentVersion: publishedVersion,
            overrides: { meta: meta({ status: 'published', lockVersion: 4 }) },
        });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        updateRecipe: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        const save = () => screen.getByTestId('kitchen-recipe-editor-screen-save');
        // Nothing to write yet. Save is in the header.
        expect(save().props.accessibilityState.disabled).toBe(true);

        // On Production, beside the yield: a published version opens editable (board v2), and the
        // recipe's own shelf life is one more field there.
        await openTab('production');
        await untilVisible('kitchen-recipe-yield-quantity-input');
        expect(screen.getByTestId('kitchen-recipe-yield-quantity-input').props.editable).toBe(true);
        // The waste is worked out from what goes in and what comes out, never typed.
        expect(screen.getByTestId('kitchen-recipe-waste-input').props.editable).toBe(false);

        await untilVisible('kitchen-recipe-expiry-input');
        expect(screen.getByTestId('kitchen-recipe-expiry-input').props.editable).toBe(true);

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-expiry-input'), '7');
        });
        await openTab('sheet');
        expect(save().props.accessibilityState.disabled).toBe(false);

        await act(async () => {
            fireEvent.press(save());
        });

        // The recipe's field and its lock version, and nothing that would reach the version — the
        // shelf life is the recipe's, so changing it alone opens no draft.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenCalledWith(stored.id, {
                lockVersion: 4,
                shelfLifeDays: 7,
            });
        });
        expect(repositories.kitchenAdmin.createRecipeVersion).not.toHaveBeenCalled();
    });

    it('flags a value that is not a whole number of days the recipe can hold', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        updateRecipe: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible('kitchen-recipe-expiry-input');

        for (const typed of ['3.5', '4000']) {
            await act(async () => {
                fireEvent.changeText(screen.getByTestId('kitchen-recipe-expiry-input'), typed);
            });
            await untilVisible('kitchen-recipe-expiry-error');
            expect(screen.getByTestId('kitchen-recipe-expiry-error')).toHaveTextContent(
                'Enter a whole number of days between 0 and 3650.',
            );
        }

        await openTab('sheet');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });
        expect(repositories.kitchenAdmin.updateRecipe).not.toHaveBeenCalled();

        await openTab('production');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-expiry-input'), '30');
        });
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-recipe-expiry-error')).toBeNull();
        });
    });
});

/* ------------------------------------------------------------------------------------------------
 * Production: what goes in, what comes out, and the method
 * ---------------------------------------------------------------------------------------------- */

describe('the production tab', () => {
    const produced = (ordinal: number, overrides: Partial<RecipeVersionAdmin> = {}) =>
        recipe({
            ordinal,
            name: 'Muhallabia',
            currentVersion: recipeVersion({
                recipeOrdinal: ordinal,
                overrides: {
                    yieldUnit: 'kg',
                    yieldQuantity: 9.4,
                    wastePercent: 0,
                    lines: [line(MAPPED_INGREDIENT, { quantity: 9.97, unit: 'kg' })],
                    ...overrides,
                },
            }),
        });

    async function open(stored: RecipeAdmin, extra: object = {}) {
        const rendered = await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    listIngredients: ingredientListing(() => LIBRARY),
                    ...extra,
                },
            },
        });
        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible('kitchen-recipe-yield-quantity-input');
        return rendered;
    }

    it('works the waste out from what goes in and what comes out', async () => {
        await open(produced(1));

        expect(screen.getByTestId('kitchen-recipe-goes-in-input').props.value).toBe('9.97');
        expect(screen.getByTestId('kitchen-recipe-waste-input').props.value).toBe('5.72');
        expect(screen.getByTestId('kitchen-recipe-yield-bar')).toHaveTextContent(
            /9\.40 kg comes out.*0\.57 kg lost/,
        );
        // Nothing stored on top of it, so no second waste field.
        expect(screen.queryByTestId('kitchen-recipe-waste-extra-input')).toBeNull();

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-yield-quantity-input'), '9.97');
        });
        expect(screen.getByTestId('kitchen-recipe-waste-input').props.value).toBe('0.00');
    });

    it('keeps an older recipe’s stored waste on screen, where it can be set to nothing', async () => {
        await open(produced(2, { wastePercent: 3 }));

        const extra = screen.getByTestId('kitchen-recipe-waste-extra-input');
        expect(extra.props.value).toBe('3');
        expect(extra.props.editable).toBe(true);
    });

    it('names an ingredient with no weight rather than guess the waste', async () => {
        await open(
            produced(3, {
                lines: [
                    line(MAPPED_INGREDIENT, { quantity: 9, unit: 'kg' }),
                    line(UNMAPPED_INGREDIENT, { quantity: 3, unit: 'piece' }),
                ],
            }),
        );

        expect(screen.getByTestId('kitchen-recipe-waste-input').props.value).toBe('');
        expect(screen.getByText(/no weight for Olive oil/)).toBeTruthy();
        expect(screen.queryByTestId('kitchen-recipe-yield-bar')).toBeNull();
    });

    it('marks a unit price that went up since last week', async () => {
        await open(produced(4), {
            previewRecipeRollup: async (draft: RecipeRollupDraft) => {
                const cost = computedFor(draft);
                return rollupPreview({
                    computedCost: {
                        ...cost,
                        production: {
                            ...cost.production,
                            lines: cost.production.lines.map((entry) => ({
                                ...entry,
                                unitCost: usd(24),
                                previousUnitCost: usd(21.43),
                            })),
                        },
                    },
                });
            },
        });

        await untilVisible('kitchen-recipe-lines-table-row-line-0-price-rise');
        expect(
            screen.getByTestId('kitchen-recipe-lines-table-row-line-0-price-rise'),
        ).toHaveTextContent(/12%/);
        expect(screen.getByLabelText(/12%\. Was \$21\.43 last week/)).toBeTruthy();
    });

    it('saves the method in the order it stands in, and drops a row left empty', async () => {
        const stored = produced(5, {
            steps: [
                { index: 0, instruction: { en: 'Boil', ar: '' }, minutes: 10 },
                {
                    index: 1,
                    instruction: { en: 'Pour', ar: 'اسكب' },
                    minutes: null,
                    photoId: 'photo-1',
                    photoUrl: 'https://example.test/pour.jpg',
                },
            ],
        });
        const { repositories } = await open(stored, { setRecipeSteps: async () => stored });
        const list = 'kitchen-recipe-steps-list';

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${list}-step-1-up`));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${list}-add`));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.setRecipeSteps).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({
                    steps: [
                        {
                            instruction: { en: 'Pour', ar: 'اسكب' },
                            minutes: null,
                            photoId: 'photo-1',
                        },
                        { instruction: { en: 'Boil', ar: '' }, minutes: 10, photoId: null },
                    ],
                }),
            );
        });
        // Only the method was touched, so only the method was sent.
        expect(repositories.kitchenAdmin.setRecipeLines).not.toHaveBeenCalled();
    });

    it('stops the save on a step with a time and no words', async () => {
        const { repositories } = await open(produced(6));
        const list = 'kitchen-recipe-steps-list';

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${list}-add`));
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${list}-row-1-minutes-input`), '5');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });

        expect(screen.getByText('Write what to do in this step')).toBeTruthy();
        expect(repositories.kitchenAdmin.setRecipeSteps).not.toHaveBeenCalled();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Outputs and steps
 * ---------------------------------------------------------------------------------------------- */

/**
 * What used to be the outputs editor and the method editor.
 *
 * Both are gone from the screen, at the kitchen's request, and the editor's module note argues each:
 * a formulation is its lines, and the ordered step list was a second place to say what the lines
 * already say; outputs make a version's product stockable as an ingredient, which is a real and
 * rare capability the design draws no editor for.
 *
 * The two tests that stood here drove controls that no longer exist. What replaces them is the
 * claim their removal actually rests on, and the one that would be expensive to get wrong: a save
 * writes **only the sections this screen edits**. `setRecipeSteps` and `setRecipeOutputs` are still
 * on the contract and still wholesale: outputs have no editor here, and the method's own editor sends it only when the
 * method was touched. A save that sent either regardless would rewrite what nobody changed.
 */
describe('the sections this screen no longer edits', () => {
    it('never writes outputs, nor steps nobody touched, so a save cannot clear them', async () => {
        const stored = recipe({ ordinal: 7, name: 'Pesto base' });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        setRecipeLines: async () => stored,
                        updateRecipe: async () => stored,
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        // Edit both sections the screen *does* own, so the save has real work to do and the
        // absence below is a decision rather than a no-op.
        await addLine(String(UNMAPPED_INGREDIENT.id));
        await openTab('description');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-name-en-input'), 'Pesto');
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.setRecipeLines).toHaveBeenCalled();
        });
        expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenCalled();

        // Not called at all — not called with the existing set, not called with an empty one. A
        // section this screen does not edit is never in the set a save writes.
        expect(repositories.kitchenAdmin.setRecipeSteps).not.toHaveBeenCalled();
        expect(repositories.kitchenAdmin.setRecipeOutputs).not.toHaveBeenCalled();
    });

    it('draws no outputs section', async () => {
        const stored = recipe({ ordinal: 8, name: 'Baba ghanoush' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');

        // Every tab, because "it is on another tab" is the one way this assertion could be wrong.
        // A recipe nothing sells has no Packs & prices tab to open.
        for (const tab of ['description', 'production', 'costing', 'sheet'] as const) {
            await openTab(tab);
            expect(screen.queryByTestId('kitchen-recipe-outputs')).toBeNull();
        }
    });
});

/* ------------------------------------------------------------------------------------------------
 * The roll-up preview
 * ---------------------------------------------------------------------------------------------- */

/**
 * The roll-up preview, which now surfaces on the Technical sheet tab.
 *
 * The dedicated panel these tests drove is gone: Composition renders through the shared
 * `DerivedPanel` and the allergen classes render as `Tag`s beside it. The debounce policy did not
 * change and is still the thing worth pinning — a quantity is a stream of intermediate values and
 * waits; a structural change is a completed decision and does not.
 *
 * Two assertions did not survive, and neither was about the policy. The panel no longer *dims*
 * while a request is in flight and no longer sets `aria-busy` — `DerivedPanel` takes figures and
 * nothing else — and an allergen chip no longer expands to a source list, because the chip's own
 * label names the line that put it there. `useRecipeRollupQuery`'s docblock still describes the
 * dimming, which is now a promise about a panel that does not exist; the half that matters is kept
 * below, and it is the half a kitchen would notice: the allergen list never flickers to empty.
 */
describe('the roll-up preview', () => {
    it('waits out a quantity being typed and refreshes at once when the structure changes', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                latencyMs: 1,
                repositories: { kitchenAdmin: editorReads(() => stored) },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        const preview = repositories.kitchenAdmin.previewRecipeRollup as jest.Mock;
        await waitFor(() => {
            expect(preview.mock.calls.length).toBeGreaterThan(0);
        });
        const before = preview.mock.calls.length;

        jest.useFakeTimers();

        // A quantity is a stream of intermediate values; nothing is requested for any of them.
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-recipe-lines-table-row-line-1-qty'),
                '333',
            );
        });
        expect(preview.mock.calls.length).toBe(before);

        await act(async () => {
            jest.advanceTimersByTime(500);
        });
        expect(preview.mock.calls.length).toBe(before + 1);

        /*
         * Removing a line is a completed decision and is not made to wait.
         *
         * The structural half used to be a per-row unit change, which the table no longer offers —
         * the unit follows the ingredient. A removal exercises the same branch for the same reason:
         * `useDebouncedRollupDraft` keys its structure on the ingredient ids and their units, so a
         * set that loses a member is a new structure and is applied during render rather than on a
         * timer. Two seeded lines, so one survives and the draft stays runnable.
         */
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-lines-table-row-line-0-remove'));
        });
        expect(preview.mock.calls.length).toBe(before + 2);

        jest.useRealTimers();
    });

    it('shows the diets every ingredient shares on the Technical sheet', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            latencyMs: 1,
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    previewRecipeRollup: async () =>
                        rollupPreview({ dietClassifications: ['vegetarian', 'vegan'] }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('sheet');
        await untilVisible('kitchen-recipe-sheet-diet-chips');

        expect(screen.getByTestId('kitchen-recipe-sheet-diet-vegan')).toHaveTextContent('Vegan');
        expect(screen.getByTestId('kitchen-recipe-sheet-diet-vegetarian')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-recipe-sheet-diets-missing')).toBeNull();
    });

    it('withholds the diets and counts the ingredients nobody has assessed', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            latencyMs: 1,
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    previewRecipeRollup: async () =>
                        rollupPreview({ ingredientsWithoutDiets: [MAPPED_INGREDIENT.id] }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('sheet');
        await untilVisible('kitchen-recipe-sheet-diets-missing');

        expect(screen.getByTestId('kitchen-recipe-sheet-diets-missing')).toHaveTextContent(
            /1 ingredient has no diets set/,
        );
        expect(screen.queryByTestId('kitchen-recipe-sheet-diet-chips')).toBeNull();
    });

    it('keeps the previous allergen list on screen while the next one is fetched', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });
        // A closure the override reads, so the *next* answer can be held open mid-test — the
        // replacement for wrapping the fixture repository's method.
        let hold = false;

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            latencyMs: 1,
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    previewRecipeRollup: async () =>
                        hold
                            ? new Promise<RecipeRollupPreview>(() => {
                                  /* never settles: the panel has to cope */
                              })
                            : rollupPreview(),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('sheet');
        await untilVisible('kitchen-recipe-allergen-chips');
        expect(screen.getByTestId('kitchen-recipe-allergen-gluten')).toBeTruthy();

        // Hold the *next* answer open, then make a structural edit so one is requested at once.
        hold = true;
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-lines-table-row-line-0-remove'));
        });

        await openTab('sheet');

        /*
         * Still there, and still the previous answer.
         *
         * `keepPreviousData` is what does it, and this is the one thing on the screen that must
         * never flicker to empty: "no allergens" and "not known yet" are the two states a kitchen
         * most needs told apart, and a panel that blanked between requests would show the first
         * while meaning the second.
         */
        expect(screen.getByTestId('kitchen-recipe-allergen-gluten')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-recipe-allergens-none')).toBeNull();
    });

    it('names the line that put an allergen on the sheet, on the chip itself', async () => {
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('sheet');
        await untilVisible('kitchen-recipe-allergen-chips');

        /*
         * Named on the chip, not behind a press.
         *
         * The old panel hid the sources under an expander. A derived label is only trustworthy if a
         * reader can see what derived it, and one press away is far enough that most never look —
         * so the ingredient's name is in the label and the expander is gone.
         */
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-recipe-allergen-gluten')).toHaveTextContent(
                new RegExp(MAPPED_INGREDIENT.name.en),
            );
        });
    });

    it('names the ingredient behind a withheld figure, and flags its row', async () => {
        /*
         * The whole reason the server sends `ingredientIds` beside the code.
         *
         * A panel of dashes under "Nutrition" with "some ingredients carry no reference facts"
         * beside it sends somebody down a list of nine rows. Naming the one at fault — and marking
         * the row it sits on — makes the gap something a kitchen fixes this afternoon.
         */
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    previewRecipeRollup: async () =>
                        rollupPreview({
                            perRecipe: null,
                            perServing: null,
                            per100g: null,
                            warnings: [
                                {
                                    code: 'rollup.missing_nutrition',
                                    message: 'Server sentence nobody should be reading here.',
                                    ingredientIds: [UNMAPPED_INGREDIENT.id],
                                },
                            ],
                        }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('sheet');
        await untilVisible('kitchen-recipe-composition-warnings');

        // Translated from the code, with the ingredient's own name interpolated — not the
        // server's English fallback, which is only for a code this screen has no copy for.
        const notice = screen.getByTestId(
            'kitchen-recipe-composition-warnings-warning-rollup.missing_nutrition',
        );
        expect(notice).toHaveTextContent(new RegExp(UNMAPPED_INGREDIENT.name.en));
        expect(notice).not.toHaveTextContent(/Server sentence/);

        // And the row itself. The glyph is decorative — the sentence above is what a screen reader
        // hears — so reaching it takes `includeHiddenElements`.
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        expect(
            screen.getByTestId('kitchen-recipe-lines-table-row-line-1-flag', {
                includeHiddenElements: true,
            }),
        ).toBeTruthy();
        expect(
            screen.queryByTestId('kitchen-recipe-lines-table-row-line-0-flag', {
                includeHiddenElements: true,
            }),
        ).toBeNull();
    });

    it('sends no yield at all once the yield field is cleared, and no servings without a piece count', async () => {
        /*
         * The editor's own `servings` variable defaults a blank yield to `1`, because six other
         * figures on this screen divide by it. The roll-up cannot afford that default: a `1` sent
         * as the yield mass makes per-100 g divide by one gram, and a `1` sent as the portion count
         * labels a twelve-portion batch as a single serving. So a cleared field sends *absent*.
         */
        const stored = recipe({ ordinal: 5, name: 'Mujaddara' });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                latencyMs: 1,
                repositories: { kitchenAdmin: editorReads(() => stored) },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);

        const preview = repositories.kitchenAdmin.previewRecipeRollup as jest.Mock;
        await waitFor(() => {
            expect(preview.mock.calls.length).toBeGreaterThan(0);
        });

        // The seeded version yields 4 and states no piece count, so even before the edit the
        // portion count is `null` rather than a fabricated 1.
        const seeded = preview.mock.calls.at(-1)?.[0] as RecipeRollupDraft;
        expect(seeded.yieldQuantity).toBe(4);
        expect(seeded.servings).toBeNull();

        jest.useFakeTimers();
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-yield-quantity'), '');
        });
        await act(async () => {
            jest.advanceTimersByTime(500);
        });
        jest.useRealTimers();

        const cleared = preview.mock.calls.at(-1)?.[0] as RecipeRollupDraft;
        expect('yieldQuantity' in cleared).toBe(false);
        expect('yieldUnit' in cleared).toBe(false);
        expect('yieldPieceCount' in cleared).toBe(false);
        expect(cleared.servings).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Publication
 * ---------------------------------------------------------------------------------------------- */

describe('publishing', () => {
    it('publishes the version it was looking at, and offers nothing to publish before that', async () => {
        const draftVersion = recipeVersion({
            recipeOrdinal: 3,
            overrides: { lines: [line(MAPPED_INGREDIENT)] },
        });
        let stored = recipe({
            ordinal: 3,
            name: 'Smoked labneh',
            currentVersion: draftVersion,
            overrides: { meta: meta({ lockVersion: 2 }) },
        });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        publishRecipe: async (_id, request) => {
                            const publishedVersion: RecipeVersionAdmin = {
                                ...draftVersion,
                                status: 'published',
                                publishedAt: '2026-08-03T09:00:00.000Z',
                            };
                            stored = {
                                ...stored,
                                meta: meta({
                                    status: 'published',
                                    lockVersion: request.lockVersion + 1,
                                }),
                                currentVersion: publishedVersion,
                                versions: [versionSummary(publishedVersion)],
                            };
                            return stored;
                        },
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await untilVisible('kitchen-recipe-publish');
        // Not published yet, and the editor says so rather than implying it.
        expect(screen.getByTestId('kitchen-recipe-editor-screen-status')).toHaveTextContent(
            /Draft/,
        );
        expect(screen.queryByTestId('kitchen-recipe-read-only')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-publish'));
        });

        await untilVisible('kitchen-recipe-publish-dialog');
        // The dialog states the consequence and the label that is about to become public.
        expect(screen.getByTestId('kitchen-recipe-publish-consequence')).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipe-publish-allergens')).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipe-publish-allergen-gluten')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-publish-confirm'));
        });

        // Published at the version the editor was holding — not at whatever the cache last saw.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.publishRecipe).toHaveBeenCalledWith(stored.id, {
                lockVersion: 2,
            });
        });

        // …and the editor rebases onto the answer: published, nothing left to publish, and still
        // open to edit — the next change opens the next draft (board v2).
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-recipe-publish')).toBeNull();
        });
        expect(screen.queryByTestId('kitchen-recipe-read-only')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-new-draft')).toBeNull();
        await waitFor(() => {
            // The editor's header badge takes the Catalogue's short status vocabulary, the same
            // one its lists use — which now reads "Published" on both.
            expect(screen.getByTestId('kitchen-recipe-editor-screen-status')).toHaveTextContent(
                /Published/,
            );
        });
    });

    it('names the ingredients that carry no allergen determination', async () => {
        const stored = recipe({
            ordinal: 4,
            name: 'Dressed leaves',
            currentVersion: recipeVersion({
                recipeOrdinal: 4,
                overrides: { lines: [line(UNMAPPED_INGREDIENT)], allergens: [] },
            }),
        });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    previewRecipeRollup: async () => rollupPreview({ allergenSources: [] }),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('sheet');
        await untilVisible('kitchen-recipe-publish');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-publish'));
        });

        await untilVisible('kitchen-recipe-publish-allergen-unmapped');
        // Each offending ingredient is named and is a route to the record that fixes it.
        const link = screen.getByTestId(
            `kitchen-recipe-publish-unmapped-${String(UNMAPPED_INGREDIENT.id)}`,
        );
        await act(async () => {
            fireEvent.press(link);
        });
        // Opened on its allergens, with the way back to this recipe's tab.
        await waitFor(() => {
            expect(routerMock.__push).toHaveBeenCalledWith(
                expect.stringMatching(
                    new RegExp(
                        `^/kitchen/ingredients/${String(UNMAPPED_INGREDIENT.id)}\\?needs=allergens&returnTo=.+`,
                    ),
                ),
            );
        });
    });

    it('refuses a quarantined recipe, however hard the button is pressed', async () => {
        // The burghul/pita contradiction, as the server hands it over: dropping a determination a
        // published version derived from an ingredient quarantines the recipe. Reaching that state
        // is a server decision, so the honest thing to declare is the state itself.
        const stored = recipe({
            ordinal: 5,
            name: 'Contested tabbouleh',
            currentVersion: recipeVersion({
                recipeOrdinal: 5,
                overrides: { status: 'review_required' },
            }),
            overrides: { meta: meta({ status: 'review_required', lockVersion: 6 }) },
        });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: { kitchenAdmin: editorReads(() => stored) },
            },
        );

        // Said in the issue tray, docked beside the page at a desk's width.
        await withDeskWidth(async () => {
            await untilVisible('kitchen-recipe-quarantine');
        });
        // "Review" on the short vocabulary; the tray's card is what says the rest.
        expect(screen.getByTestId('kitchen-recipe-editor-screen-status')).toHaveTextContent(
            /Review/,
        );

        await openTab('sheet');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-publish'));
        });
        await untilVisible('kitchen-recipe-publish-quarantine');
        expect(
            screen.getByTestId('kitchen-recipe-publish-confirm').props.accessibilityState.disabled,
        ).toBe(true);

        // Pressing it anyway sends nothing: the refusal is in front of the request, not behind it.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-publish-confirm'));
        });
        expect(repositories.kitchenAdmin.publishRecipe).not.toHaveBeenCalled();
    });

    /** A quarantined recipe whose label gained gluten and lost sesame since it was published. */
    function quarantinedRecipe(overrides: Partial<RecipeVersionAdmin> = {}): RecipeAdmin {
        return recipe({
            ordinal: 5,
            name: 'Contested tabbouleh',
            currentVersion: recipeVersion({
                recipeOrdinal: 5,
                overrides: {
                    status: 'review_required',
                    reviewReason: 'Gluten was added; sesame was removed.',
                    previousLabel: { sesame: 'contains' },
                    lockVersion: 4,
                    ...overrides,
                },
            }),
            overrides: { meta: meta({ status: 'review_required', lockVersion: 6 }) },
        });
    }

    async function openRelease() {
        await withDeskWidth(async () => {
            await untilVisible('kitchen-recipe-release-open');
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-recipe-release-open'));
            });
        });
        await untilVisible('kitchen-recipe-release-dialog');
    }

    it('releases a quarantine only once the manager has ticked that the labels were compared', async () => {
        const stored = quarantinedRecipe();
        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        releaseRecipeVersion: async () => stored,
                    },
                },
            },
        );

        await openRelease();
        // Both labels, each claim in words as well as tone.
        expect(screen.getByTestId('kitchen-recipe-release-old-sesame')).toHaveTextContent(
            /sesame · Contains/,
        );
        expect(screen.getByTestId('kitchen-recipe-release-new-gluten')).toHaveTextContent(
            /gluten · Contains/,
        );

        const confirm = () => screen.getByTestId('kitchen-recipe-release-confirm');
        expect(confirm().props.accessibilityState.disabled).toBe(true);
        await act(async () => {
            fireEvent.press(confirm());
        });
        expect(repositories.kitchenAdmin.releaseRecipeVersion).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-check-control'));
        });
        expect(confirm().props.accessibilityState.disabled).toBe(false);
        await act(async () => {
            fireEvent.press(confirm());
        });
        // The version's own lock, not the recipe's.
        expect(repositories.kitchenAdmin.releaseRecipeVersion).toHaveBeenCalledWith(
            stored.id,
            stored.currentVersion.id,
            4,
        );
    });

    it('offers no release, and no publish, to a chef who may edit the recipe but not publish it', async () => {
        const stored = quarantinedRecipe();
        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession({
                activeContext: testActiveContext({
                    permissions: KITCHEN_MANAGER_PERMISSIONS.filter(
                        (code) => code !== 'recipe.publish_organisation',
                    ),
                }),
            }),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await withDeskWidth(async () => {
            await untilVisible('kitchen-recipe-quarantine');
        });
        expect(screen.queryByTestId('kitchen-recipe-release-open')).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-publish')).toBeNull();
    });

    it('holds Release while the new label is still being recomputed', async () => {
        const stored = quarantinedRecipe({ derivationStale: true });
        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        releaseRecipeVersion: async () => stored,
                    },
                },
            },
        );

        await openRelease();
        expect(screen.getByTestId('kitchen-recipe-release-recomputing')).toBeTruthy();
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-check-control'));
        });
        expect(
            screen.getByTestId('kitchen-recipe-release-confirm').props.accessibilityState.disabled,
        ).toBe(true);
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-confirm'));
        });
        expect(repositories.kitchenAdmin.releaseRecipeVersion).not.toHaveBeenCalled();
    });

    it('says a release refused over a label still being recomputed in the tray', async () => {
        // A quarantine older than the stored label: the reason stands in for the old label.
        const stored = quarantinedRecipe({ previousLabel: null });
        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => stored),
                    releaseRecipeVersion: async () =>
                        throwFailure(
                            conflictFailure({ reason: 'derivation_stale', currentLockVersion: 5 }),
                        ),
                },
            },
        });

        await openRelease();
        expect(screen.getByTestId('kitchen-recipe-release-reason')).toHaveTextContent(
            /Gluten was added; sesame was removed\./,
        );
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-check-control'));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-confirm'));
        });

        await withDeskWidth(async () => {
            await untilVisible('kitchen-recipe-release-error');
        });
        expect(screen.getByTestId('kitchen-recipe-release-error')).toHaveTextContent(
            /label is being worked out again/,
        );
        // Not a lost race: the reload-or-keep question is not asked.
        expect(screen.queryByTestId('kitchen-recipe-editor-screen-conflict-dialog')).toBeNull();
    });

    it('refetches the version after a 409 and makes the manager compare the fresh labels again', async () => {
        let stored = quarantinedRecipe();
        let calls = 0;
        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        releaseRecipeVersion: async () => {
                            calls += 1;
                            if (calls > 1) return stored;
                            // A recompute landed while the dialog was open: the label moved, and so
                            // did the version's lock.
                            stored = quarantinedRecipe({
                                lockVersion: 6,
                                allergens: [
                                    GLUTEN_DECLARATION,
                                    {
                                        allergenCode: AllergenCode.parse('sesame'),
                                        containment: 'may_contain',
                                        origin: 'derived',
                                        sourceIngredientIds: [],
                                    },
                                ],
                            });
                            return throwFailure(conflictFailure({ currentLockVersion: 6 }));
                        },
                    },
                },
            },
        );

        await openRelease();
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-check-control'));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-confirm'));
        });
        await withDeskWidth(async () => {
            await untilVisible('kitchen-recipe-release-error');
        });
        expect(screen.getByTestId('kitchen-recipe-release-error')).toHaveTextContent(
            /changed since you opened it/,
        );
        expect(screen.queryByTestId('kitchen-recipe-editor-screen-conflict-dialog')).toBeNull();

        // Opened again: the refetched label, and the tick asked for afresh.
        await openRelease();
        await untilVisible('kitchen-recipe-release-new-sesame');
        expect(screen.getByTestId('kitchen-recipe-release-new-sesame')).toHaveTextContent(
            /sesame · May contain/,
        );
        expect(
            screen.getByTestId('kitchen-recipe-release-confirm').props.accessibilityState.disabled,
        ).toBe(true);
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-check-control'));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-release-confirm'));
        });
        // Never the stale lock: the second attempt carries the refetched one.
        expect(repositories.kitchenAdmin.releaseRecipeVersion).toHaveBeenLastCalledWith(
            stored.id,
            stored.currentVersion.id,
            6,
        );
    });
});

/* ------------------------------------------------------------------------------------------------
 * Concurrency and the unsaved guard
 * ---------------------------------------------------------------------------------------------- */

describe('safety', () => {
    it('offers reload-or-keep when somebody else has moved the recipe on', async () => {
        let stored = recipe({ ordinal: 6, name: 'Conflict me' });

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => stored),
                        // The server's rule: a stale `lockVersion` is refused, and the refusal says
                        // which version it actually holds.
                        updateRecipe: async (_id, request) => {
                            if (request.lockVersion !== stored.meta.lockVersion) {
                                throwFailure(
                                    conflictFailure({
                                        currentLockVersion: stored.meta.lockVersion,
                                    }),
                                );
                            }
                            stored = {
                                ...stored,
                                ...(request.name === undefined ? {} : { name: request.name }),
                                meta: meta({ lockVersion: request.lockVersion + 1 }),
                            };
                            return stored;
                        },
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-name-en-input');

        // Somebody else saves the same recipe. The editor is now holding a superseded version —
        // exactly the state `If-Match` exists to detect.
        stored = {
            ...stored,
            description: { en: 'Changed by the other tab.', ar: 'غُيّر من التبويب الآخر.' },
            meta: meta({ lockVersion: 2 }),
        };

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-recipe-name-en-input'), 'My version');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-save'));
        });

        await untilVisible('kitchen-recipe-editor-screen-conflict-dialog');

        // One attempt, refused, and the other tab's write stands.
        expect(repositories.kitchenAdmin.updateRecipe).toHaveBeenCalledTimes(1);
        expect(stored.name.en).toBe('Conflict me');
        expect(stored.description.en).toBe('Changed by the other tab.');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-recipe-editor-screen-conflict-reload'));
        });
        await openTab('description');
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-recipe-name-en-input').props.value).toBe(
                'Conflict me',
            );
        });
    });

    it('offers no Discard beside Save: Cancel is how unsaved work is dropped', async () => {
        const stored = recipe({ ordinal: 7, name: 'Discard me' });

        await renderStubScreen(<RecipeEditScreen recipe={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => stored) },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        // An unsaved line: the edit a Discard used to sit beside Save for.
        await addLine(String(UNMAPPED_INGREDIENT.id));

        expect(screen.getByTestId('kitchen-recipe-editor-screen-save')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-recipe-editor-screen-discard')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The technical sheet's cost block
 * ---------------------------------------------------------------------------------------------- */

describe('the technical sheet', () => {
    /**
     * A sheet with no snapshots at all — the state every hand-created recipe is in.
     *
     * `as_recorded` is written by the v6 importer and nothing else; `recalculated` is written at
     * publication. A recipe somebody typed in and has not published yet has neither, which is why
     * the panel reading `asRecorded` alone showed an empty cost block for all of them.
     */
    function liveOnlySheet(version: RecipeVersionAdmin): TechnicalSheetAdmin {
        const money = (amount: number): CostAmount => ({ amount, currency: 'USD' });

        return {
            versionId: version.id,
            currency: 'USD',
            currencyConflict: false,
            lines: [],
            uncostedLineNumbers: [],
            asRecorded: null,
            recalculated: null,
            computed: {
                currency: 'USD',
                production: {
                    total: money(12),
                    costPerYieldUnit: money(6),
                    costPerYieldUnitWithWaste: money(6.18),
                    costPerPiece: money(3),
                    costPerPieceWithWaste: money(3.09),
                    wastePercent: 3,
                    uncostedLineNumbers: [],
                    isComplete: true,
                    lines: [],
                },
                packaging: {
                    total: money(2),
                    costPerYieldUnit: money(1),
                    costPerYieldUnitWithWaste: money(1.02),
                    wastePercent: 2,
                    uncostedLineNumbers: [],
                    isComplete: true,
                    lines: [],
                },
                totalCostPerYieldUnit: money(7.2),
                packages: [],
            },

            /*
             * The weekly block, empty. This fixture is about the *live* block being
             * read when no snapshot exists, so the estimating figures are deliberately
             * absent rather than invented — a stub that quietly priced everything would
             * make the assertions below pass for the wrong reason.
             */
            weekly: {
                currency: null,
                production: {
                    total: null,
                    costPerYieldUnit: null,
                    costPerYieldUnitWithWaste: null,
                    costPerPiece: null,
                    costPerPieceWithWaste: null,
                    wastePercent: 3,
                    uncostedLineNumbers: [],
                    isComplete: false,
                    lines: [],
                },
                packaging: {
                    total: null,
                    costPerYieldUnit: null,
                    costPerYieldUnitWithWaste: null,
                    wastePercent: 2,
                    uncostedLineNumbers: [],
                    isComplete: false,
                    lines: [],
                },
                totalCostPerYieldUnit: null,
                packages: [],
                weeklyPricePublicationId: null,
                hasCarriedForwardPrices: false,
                ingredientsNeedingInitialPrice: [],
                lineSources: [],
            },
        };
    }

    it('costs a recipe nobody has published, from the live block rather than a snapshot', async () => {
        const version = recipeVersion({ recipeOrdinal: 1 });
        const record = recipe({ ordinal: 1, name: 'Hand-typed dressing', currentVersion: version });

        await renderStubScreen(
            <TechnicalSheetPanel
                testID="kitchen-recipe-technical-sheet"
                recipe={record}
                version={version}
                sheet={liveOnlySheet(version)}
                isLoading={false}
            />,
            { session: kitchenManagerSession() },
        );

        // The regression: this block did not render at all for a recipe with no
        // snapshots, which is every recipe the v6 import did not create.
        await untilVisible('kitchen-recipe-technical-sheet-cost');
        expect(screen.queryByTestId('kitchen-recipe-technical-sheet-cost-absent')).toBeNull();
    });

    it('draws the packaging half and the all-in total, which no snapshot carries', async () => {
        const version = recipeVersion({ recipeOrdinal: 1 });
        const record = recipe({ ordinal: 1, name: 'Bottled sauce', currentVersion: version });

        await renderStubScreen(
            <TechnicalSheetPanel
                testID="kitchen-recipe-technical-sheet"
                recipe={record}
                version={version}
                sheet={liveOnlySheet(version)}
                isLoading={false}
            />,
            { session: kitchenManagerSession() },
        );

        // What the source workbook runs as a second table down the same page:
        // packaging at its own waste rate, then the two halves together. A
        // snapshot carries neither, so both are live-block only.
        await untilVisible('kitchen-recipe-technical-sheet-packaging-per-unit');
        expect(
            screen.getByTestId('kitchen-recipe-technical-sheet-packaging-per-unit-waste'),
        ).toBeTruthy();
        expect(screen.getByTestId('kitchen-recipe-technical-sheet-cost-all-in')).toBeTruthy();
    });

    it('falls back to the published snapshot when there is no live block to read', async () => {
        const version = recipeVersion({ recipeOrdinal: 1 });
        const record = recipe({ ordinal: 1, name: 'Imported sauce', currentVersion: version });

        // A formulation carrying two currencies is the one case the live
        // computation refuses outright. The frozen figures still stand.
        const sheet: TechnicalSheetAdmin = {
            ...liveOnlySheet(version),
            computed: null,
            recalculated: {
                totalInputCost: { amount: 9, currency: 'USD' },
                costPerYieldUnit: { amount: 4.5, currency: 'USD' },
                costPerYieldUnitWithWaste: { amount: 4.64, currency: 'USD' },
                costPerPiece: null,
                costPerPieceWithWaste: null,
                wastePercent: 3,
                basisMismatch: false,
                calculatedAt: '2026-08-01T09:00:00.000Z',
            },
        };

        await renderStubScreen(
            <TechnicalSheetPanel
                testID="kitchen-recipe-technical-sheet"
                recipe={record}
                version={version}
                sheet={sheet}
                isLoading={false}
            />,
            { session: kitchenManagerSession() },
        );

        await untilVisible('kitchen-recipe-technical-sheet-cost');
        // No live block, so no packaging rows to draw — not a dash, absent.
        expect(
            screen.queryByTestId('kitchen-recipe-technical-sheet-packaging-per-unit'),
        ).toBeNull();
        expect(screen.queryByTestId('kitchen-recipe-technical-sheet-cost-all-in')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Adding an ingredient from the line picker
 *
 * A typed name the library does not have gets an Add in the picker's panel. The assistant runs first;
 * an exact match is offered instead of created, possible duplicates are shown before anything is
 * written, and otherwise a window opens with what it found, for the cook to complete: nothing is
 * created without its nutrition and an allergen answer.
 * ---------------------------------------------------------------------------------------------- */

describe('adding an ingredient from the line picker', () => {
    const QUICK_ADD = 'kitchen-recipe-lines-table-quick-add';
    const ROW_NAMES = /^kitchen-recipe-lines-table-row-.+-name$/;

    const SUMAC_MATCH: NutritionReferenceCandidate = {
        ref: 'usda:777',
        provider: 'usda',
        label: 'Spices, sumac, ground',
        brand: null,
        data_type: 'SR Legacy',
        nutrition_per_100g: {
            basis: 'per_100g',
            amounts: [{ nutrient_id: 'energy', unit: 'kcal', value: 239 }],
        },
        suitable: true,
        reasons: [],
        missing_nutrients: [],
        unsupported_basis: false,
        source_hash: 'b'.repeat(64),
        retrieved_at: '2026-10-22T00:00:00Z',
    };

    function assistAnswer(
        overrides: Partial<IngredientAssistSuggestion> = {},
    ): IngredientAssistSuggestion {
        return {
            existingMatches: [],
            possibleDuplicates: [],
            nameAr: 'سماق',
            categoryCode: 'spices',
            subcategoryCode: 'spices-ground',
            nutrition: {
                candidates: [SUMAC_MATCH],
                pick: 0,
                relation: 'same',
                reason: 'Ground sumac.',
            },
            unit: null,
            gramsPerUnit: null,
            allergens: { candidates: [], notices: [], pick: null, codes: null, reason: null },
            diets: null,
            unavailable: [],
            ...overrides,
        };
    }

    /** The listing with the picker's search honoured: Add appears only when it finds nothing. */
    function searchableListing(
        rows: readonly IngredientAdmin[],
    ): (filter?: IngredientAdminFilter) => Promise<CursorPage<IngredientAdmin>> {
        return async (filter) => {
            const term = filter?.query?.toLowerCase();
            return page(
                term === undefined
                    ? rows
                    : rows.filter((row) => row.name.en.toLowerCase().includes(term)),
            );
        };
    }

    async function typeInPicker(text: string) {
        await act(async () => {
            fireEvent.press(screen.getByTestId(LINE_PICKER_TRIGGER));
        });
        await untilVisible(`${LINE_PICKER}-search-input`);
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${LINE_PICKER}-search-input`), text);
        });
    }

    async function pressQuickAdd() {
        await untilVisible(QUICK_ADD);
        await act(async () => {
            fireEvent.press(screen.getByTestId(QUICK_ADD));
        });
    }

    /** What the window's own lists read. */
    const WINDOW_READS = {
        listAllergenClasses: async () => RECIPE_ALLERGEN_CLASSES,
        listIngredientCategories: async (): Promise<readonly IngredientCategoryAdmin[]> => [
            {
                code: 'store-cupboard',
                name: { en: 'Store cupboard', ar: 'المؤونة' },
                parentCode: null,
                displayOrder: 1,
                isActive: true,
            },
        ],
    };

    /** Answers the window's allergens by hand with "none", as only the cook can. */
    async function answerNone() {
        await untilVisible('allergen-answer-by-hand');
        await act(async () => {
            fireEvent.press(screen.getByTestId('allergen-answer-by-hand'));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('allergen-answer-none-control'));
        });
    }

    async function pressCreate() {
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${QUICK_ADD}-create`));
        });
    }

    async function pick(field: string, option: string) {
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${QUICK_ADD}-${field}-trigger`));
        });
        await untilVisible(`${QUICK_ADD}-${field}-option-${option}`);
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${QUICK_ADD}-${field}-option-${option}`));
        });
    }

    function stored(ordinal: number, lines: readonly RecipeLine[] = []) {
        return recipe({
            ordinal,
            name: 'Fattoush',
            currentVersion: recipeVersion({ recipeOrdinal: ordinal, overrides: { lines } }),
        });
    }

    it('opens what AI found in a window, asks for the allergens, and puts the new row on the line', async () => {
        const sumac = ingredient(7, {
            name: { en: 'Sumac', ar: 'سماق' },
            categoryCode: 'spices',
        });

        const { repositories } = await renderStubScreen(<RecipeEditScreen recipe="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listIngredients: searchableListing(LIBRARY),
                    ...WINDOW_READS,
                    nextReference: async () => 'RC-0010',
                    assistIngredient: async () => assistAnswer({ unit: 'kg' }),
                    createIngredient: async () => sumac,
                    getIngredient: ingredientShow([...LIBRARY, sumac]),
                },
            },
        });

        await untilVisible('kitchen-recipe-name-en-input');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        await typeInPicker('Sumac');
        await pressQuickAdd();

        await untilVisible(`${QUICK_ADD}-dialog`);
        expect(repositories.kitchenAdmin.assistIngredient).toHaveBeenCalledWith('Sumac');
        expect(screen.getByTestId(`${QUICK_ADD}-name-ar-ai`)).toBeTruthy();

        // The assistant found no product, so the allergens wait for the cook.
        await pressCreate();
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();
        await untilVisible('allergen-answer-error');

        await answerNone();
        await pressCreate();
        await untilVisible('kitchen-recipe-quick-add-toast');
        expect(repositories.kitchenAdmin.createIngredient).toHaveBeenCalledWith({
            name: { en: 'Sumac', ar: 'سماق' },
            categoryCode: 'spices',
            subcategoryCode: 'spices-ground',
            measurementUnit: 'kg',
            purchaseUnit: 'kg',
            nutritionReference: { ref: 'usda:777', sourceHash: 'b'.repeat(64), confirmed: true },
            allergens: [],
        });
        await waitFor(() => {
            expect(screen.getAllByTestId(ROW_NAMES)[0]).toHaveTextContent('Sumac');
        });
        expect(screen.queryByTestId(`${QUICK_ADD}-dialog`)).toBeNull();
    });

    it('offers the existing row for an exact match and never creates a second', async () => {
        const pita = ingredient(8, { name: { en: 'Pita', ar: 'خبز عربي' } });
        const record = stored(1);

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => record),
                        listIngredients: searchableListing(LIBRARY),
                        ...WINDOW_READS,
                        assistIngredient: async () =>
                            assistAnswer({
                                existingMatches: [
                                    {
                                        id: pita.id,
                                        name: pita.name,
                                        isPlatform: true,
                                        reason: null,
                                    },
                                ],
                            }),
                        createIngredient: async () => pita,
                        getIngredient: ingredientShow([...LIBRARY, pita]),
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        await typeInPicker('Pita');
        await pressQuickAdd();

        await untilVisible(`${QUICK_ADD}-existing`);
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${QUICK_ADD}-use-${String(pita.id)}`));
        });

        await waitFor(() => {
            expect(screen.getAllByTestId(ROW_NAMES)[0]).toHaveTextContent('Pita');
        });
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();
        expect(screen.queryByTestId('kitchen-recipe-quick-add-toast')).toBeNull();
    });

    it('shows possible duplicates before the window, and never applies a pick the assistant calls a different food', async () => {
        const zaytoun = ingredient(9, { name: { en: 'Zaytoun', ar: 'زيتون' } });
        const record = stored(2);

        const { repositories } = await renderStubScreen(
            <RecipeEditScreen recipe={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => record),
                        listIngredients: searchableListing(LIBRARY),
                        ...WINDOW_READS,
                        assistIngredient: async () =>
                            assistAnswer({
                                nameAr: 'زيتون',
                                possibleDuplicates: [
                                    {
                                        id: UNMAPPED_INGREDIENT.id,
                                        name: UNMAPPED_INGREDIENT.name,
                                        isPlatform: false,
                                        reason: 'Both are olive products.',
                                    },
                                ],
                                nutrition: {
                                    candidates: [SUMAC_MATCH],
                                    pick: 0,
                                    relation: 'different',
                                    reason: null,
                                },
                            }),
                        createIngredient: async () => zaytoun,
                        getIngredient: ingredientShow([...LIBRARY, zaytoun]),
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        await typeInPicker('Zaytoun');
        await pressQuickAdd();

        await untilVisible(`${QUICK_ADD}-duplicates`);
        expect(screen.getByTestId(`${QUICK_ADD}-duplicates`)).toHaveTextContent(
            /Both are olive products/,
        );
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${QUICK_ADD}-anyway`));
        });

        await untilVisible(`${QUICK_ADD}-dialog`);
        expect(screen.queryByTestId('nutrition-reference-match')).toBeNull();
        await pressCreate();
        expect(screen.getByTestId('nutrition-reference-error-line')).toBeTruthy();
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();
    });

    const assistantDown: readonly (readonly [string, () => Promise<IngredientAssistSuggestion>])[] =
        [
            [
                'reports itself unavailable',
                async () =>
                    assistAnswer({
                        nameAr: null,
                        categoryCode: null,
                        subcategoryCode: null,
                        nutrition: null,
                        unavailable: ['assistant', 'nutrition'],
                    }),
            ],
            ['does not answer at all', async () => throwFailure(apiFailure('server'))],
        ];

    it.each(assistantDown)(
        'still opens the window, for the cook to fill by hand, when the assistant %s',
        async (_label, assistIngredient) => {
            const bare = ingredient(6, {
                name: { en: 'Mahlab', ar: '' },
            });
            const record = stored(3);

            const { repositories } = await renderStubScreen(
                <RecipeEditScreen recipe={String(record.id)} />,
                {
                    session: kitchenManagerSession(),
                    repositories: {
                        kitchenAdmin: {
                            ...editorReads(() => record),
                            listIngredients: searchableListing(LIBRARY),
                            ...WINDOW_READS,
                            assistIngredient,
                            createIngredient: async () => bare,
                            getIngredient: ingredientShow([...LIBRARY, bare]),
                        },
                    },
                },
            );

            await untilVisible('kitchen-recipe-editor-screen-header');
            await openTab('production');
            await untilVisible(LINE_PICKER_TRIGGER);
            await typeInPicker('Mahlab');
            await pressQuickAdd();

            await untilVisible(`${QUICK_ADD}-assistant-down`);
            await pick('category', 'store-cupboard');
            await pick('unit', 'kg');
            await act(async () => {
                fireEvent.press(screen.getByTestId('nutrition-reference-by-hand'));
            });
            for (const key of [
                'energy',
                'protein',
                'carbohydrate',
                'fat',
                'fibre',
                'sugars',
                'saturatedFat',
                'sodium',
            ]) {
                await act(async () => {
                    fireEvent.changeText(screen.getByTestId(`nutrition-typed-${key}-input`), '0');
                });
            }
            await answerNone();
            await pressCreate();

            await untilVisible('kitchen-recipe-quick-add-toast');
            expect(repositories.kitchenAdmin.createIngredient).toHaveBeenCalledWith(
                expect.objectContaining({
                    name: { en: 'Mahlab', ar: '' },
                    categoryCode: 'store-cupboard',
                    nutritionTyped: expect.objectContaining({ energy: 0, sodium: 0 }),
                    allergens: [],
                }),
            );
        },
    );

    it('keeps the window open and adds no line when the server refuses the name', async () => {
        const record = stored(4);

        await renderStubScreen(<RecipeEditScreen recipe={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => record),
                    listIngredients: searchableListing(LIBRARY),
                    ...WINDOW_READS,
                    assistIngredient: async () => assistAnswer({ unit: 'kg' }),
                    createIngredient: async () => throwFailure(conflictFailure()),
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        await typeInPicker('Sumac');
        await pressQuickAdd();

        await untilVisible(`${QUICK_ADD}-dialog`);
        await answerNone();
        await pressCreate();
        await untilVisible(`${QUICK_ADD}-error`);
        expect(screen.queryAllByTestId(ROW_NAMES)).toHaveLength(0);
        expect(screen.queryByTestId('kitchen-recipe-quick-add-toast')).toBeNull();
    });

    it('offers no Add while the search finds something', async () => {
        const record = stored(5);

        await renderStubScreen(<RecipeEditScreen recipe={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => record),
                    listIngredients: searchableListing(LIBRARY),
                    ...WINDOW_READS,
                },
            },
        });

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('production');
        await untilVisible(LINE_PICKER_TRIGGER);
        await typeInPicker('Burghul');

        await untilVisible(`${LINE_PICKER}-option-${String(MAPPED_INGREDIENT.id)}`);
        expect(screen.queryByTestId(QUICK_ADD)).toBeNull();
    });

    it('names a line ingredient that still owes its nutrition reference when Publish is pressed', async () => {
        const owed = ingredient(4, {
            name: { en: 'Sumac', ar: 'سماق' },
            pendingNutrition: { suggestion: null },
        });
        const record = stored(6, [line(owed)]);

        const { repositories, queryClient } = await renderStubScreen(
            <RecipeEditScreen recipe={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => record),
                        getIngredient: ingredientShow([...LIBRARY, owed]),
                    },
                },
            },
        );

        await untilVisible('kitchen-recipe-editor-screen-header');
        await openTab('sheet');
        await untilVisible('kitchen-recipe-publish');
        // What the line owes is read off its ingredient, which loads after the version: until
        // Sumac's read has landed there is nothing to name, so the press waits for it.
        await waitFor(
            () => {
                expect(repositories.kitchenAdmin.getIngredient).toHaveBeenCalledWith(owed.id);
                expect(queryClient.isFetching()).toBe(0);
            },
            { timeout: 10000 },
        );
        // Owed by the draft on screen: Publish stays off, and what it owes is named beside Raw
        // materials, where the line is (board v2).
        await waitFor(
            () => {
                expect(
                    screen.getByTestId('kitchen-recipe-publish').props.accessibilityState.disabled,
                ).toBe(true);
            },
            { timeout: 10000 },
        );
        await openTab('production');
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-recipe-lines-fixes')).toHaveTextContent(
                /Sumac needs its nutrition confirmed/,
            );
        });
        fireEvent.press(screen.getByTestId('kitchen-recipe-publish'));
        expect(screen.queryByTestId('kitchen-recipe-publish-dialog')).toBeNull();
    });
});
