import { forgetColumnChoice } from '@healthy360/design-system';
import type {
    AllergenReferenceCandidate,
    IngredientAssistSuggestion,
    NutritionReferenceCandidate,
} from '@healthy360/api-client/contracts';
import { AllergenAnswerPanel } from './allergen-answer-panel.tsx';
import type { AllergenAnswer } from './allergen-answer.ts';
import { halfSavedNotes } from './half-saved-notes.ts';
import { IngredientAllergenEditor } from './ingredient-allergen-editor.tsx';
import { NutritionReferencePicker } from './nutrition-reference-picker.tsx';
import { apiFailure, conflictFailure, throwFailure } from '@healthy360/api-client/contracts';
import type {
    AdminEntityMeta,
    AllergenClass,
    BranchOperating,
    CursorPage,
    CostAmount,
    IngredientAdmin,
    IngredientAdminFilter,
    IngredientAllergenMapping,
    IngredientCategoryAdmin,
} from '@healthy360/api-client/contracts';
import {
    AllergenCode,
    IngredientId,
    KitchenBranchId,
    RecipeVersionId,
    RoleId,
    StockItemId,
} from '@healthy360/domain-types';
import type { NutritionFacts } from '@healthy360/nutrition';
import type { AccessState } from '@healthy360/permissions';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { readKeptWork } from '../../navigation/kept-work.ts';
import { clearAllSessionDrafts } from '../../navigation/session-draft.ts';
import { guardNavigation } from '../../navigation/use-unsaved-guard.ts';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Dimensions } from 'react-native';

import {
    KITCHEN_MANAGER_PERMISSIONS,
    MEMBER_PERMISSIONS,
    TEST_BRANCH_ID,
    TEST_ORGANISATION_ID,
    kitchenManagerSession,
    testActiveContext,
    testMeResponse,
    testMembership,
    testOrganisation,
    kitchenManagerSessionWithout,
} from '../../testing/session-fixtures.ts';
import { page } from '../../testing/stub-repositories.ts';
import type { RepositoryOverrides } from '../../testing/stub-repositories.ts';
import { withDeskWidth } from '../../testing/desk-width.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { displayName, isTranslationIncomplete, statusTone, unitDimension } from './format.ts';
import { ENTITY_FAMILIES, permittedFamilies } from './entity-registry.ts';
import { AllergenClassesScreen } from './screens/allergen-classes-screen.tsx';
import { canSaveFiles } from './save-download.ts';
import { IngredientEditScreen } from './screens/ingredient-edit-screen.tsx';
import { IngredientsScreen } from './screens/ingredients-screen.tsx';
import { KitchenHomeScreen } from './screens/kitchen-home-screen.tsx';

/**
 * The kitchen workspace, against a world this file declares.
 *
 * Nothing here stubs a hook: the screens still run through `Repositories`, the same interface
 * production speaks. What changed is where the data comes from — every record, every count and every
 * rejection below is authored in this file and handed to `renderStubScreen`, so a count assertion is
 * a statement about what the test wrote rather than about somebody else's fixture world.
 *
 * Four things this file exists to prove, in rough order of how badly it would matter if they were
 * wrong:
 *
 * 1. **The permission boundary is real on both sides.** The kitchen manager sees the workspace; an
 *    organisation owner with an organisation, a branch and no catalogue permission gets the forbidden
 *    page rather than an empty grid. A test that only checked the positive half would pass just as
 *    happily if the gate had been left off.
 * 2. **A write really writes, and carries the version it was based on.** Creating, renaming,
 *    archiving and re-mapping all go through the contract, and the assertions read the *call* —
 *    identifier, lock version, payload — rather than trusting the screen's own optimism.
 * 3. **The two safety mechanisms fire.** A stale `lockVersion` produces the conflict dialog rather
 *    than a silent overwrite, and weakening a platform baseline allergen determination is refused
 *    per row before anything is sent.
 * 4. **Both languages are editable in their own direction.** The bilingual field pins each input's
 *    `writingDirection` to the language it holds, in either interface direction — which is the
 *    whole reason it exists.
 */

jest.mock('expo-router', () => {
    const push = jest.fn();
    const replace = jest.fn();
    return {
        __esModule: true,
        useRouter: () => ({
            push,
            replace,
            setParams: jest.fn(),
            back: jest.fn(),
            canGoBack: () => false,
            dismissTo: jest.fn(),
            prefetch: jest.fn(),
        }),
        usePathname: () => '/kitchen',
        useLocalSearchParams: () => ({}),
        Redirect: () => null,
        Link: ({ children }: { children: ReactNode }) => children,
        Slot: () => null,
        Stack: () => null,
        __push: push,
        __replace: replace,
    };
});

// The photo slot's picker has no native module under Node; stubbed so a test can choose a file.
jest.mock('expo-document-picker', () => ({
    __esModule: true,
    getDocumentAsync: jest.fn(),
}));

// jest-expo runs as iOS, where nothing can be saved; the Export tests below say this build can.
jest.mock('./save-download.ts');

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as { __push: jest.Mock; __replace: jest.Mock };

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pickerMock = require('expo-document-picker') as { getDocumentAsync: jest.Mock };

beforeEach(() => {
    routerMock.__push.mockClear();
    routerMock.__replace.mockClear();
});

/**
 * Waits for an element, with headroom.
 *
 * Twenty-one suites saturate every core under `turbo run test`, and a screen that settles instantly
 * alone can cross React Native Testing Library's one-second default when they all run at once — the
 * same contention `jest.config.js` raises `testTimeout` for. Contention headroom only: a screen that
 * needs this long alone is a defect.
 */
const USDA_CANDIDATE: NutritionReferenceCandidate = {
    ref: 'usda:12345',
    provider: 'usda',
    label: 'Purchased cooked food',
    brand: null,
    data_type: 'SR Legacy',
    nutrition_per_100g: {
        basis: 'per_100g',
        amounts: [{ nutrient_id: 'energy', unit: 'kcal', value: 100 }],
    },
    suitable: true,
    reasons: [],
    missing_nutrients: [],
    unsupported_basis: false,
    source_hash: 'a'.repeat(64),
    retrieved_at: '2026-10-14T00:00:00Z',
};

async function selectUsdaReference() {
    await untilVisible('nutrition-reference-search');
    await fireEvent.changeText(screen.getByTestId('nutrition-reference-query-input'), 'chicken');
    await fireEvent.press(screen.getByTestId('nutrition-reference-search'));
    await untilVisible('nutrition-reference-select-usda:12345');
    await fireEvent.press(screen.getByTestId('nutrition-reference-select-usda:12345'));
    // Picked is applied: no tick to confirm it (New ingredient boards, 2026-12-06).
    await untilVisible('nutrition-reference-match');
}

/** Answers the allergens by hand with "no allergens" — the one answer every new form needs. */
async function answerNoAllergens() {
    await untilVisible('allergen-answer-by-hand');
    await fireEvent.press(screen.getByTestId('allergen-answer-by-hand'));
    await untilVisible('allergen-answer-none');
    await fireEvent.press(screen.getByTestId('allergen-answer-none-control'));
}

/** Picks the stock unit, which a new food ingredient starts without. */
async function chooseStockUnit(unit: string) {
    await fireEvent.press(screen.getByTestId('kitchen-ingredient-unit-trigger'));
    await untilVisible(`kitchen-ingredient-unit-option-${unit}`);
    await fireEvent.press(screen.getByTestId(`kitchen-ingredient-unit-option-${unit}`));
}

function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

/**
 * Waits for one section of the ingredient editor. The editor is one page with every section open,
 * so a field on any of them is there once the record has loaded.
 */
async function openIngredientStep(key: string) {
    await untilVisible(`kitchen-ingredient-${key}`);
}

/* ------------------------------------------------------------------------------------------------
 * The world this file authors
 *
 * Every builder is typed against its contract shape, so a contract that grows a required field
 * fails the typecheck here rather than producing a record the screen cannot render.
 * ---------------------------------------------------------------------------------------------- */

/** UUIDv7-shaped, because `IngredientEditScreen` parses the route parameter with `IngredientId`. */
function ingredientId(ordinal: number): IngredientId {
    // Padded, so the last group stays twelve hex digits. Interpolating the ordinal raw worked
    // until it reached 10, and a thirteen-digit group is not a UUID — which the screen answers
    // with its not-found state rather than with a parse error saying so.
    return IngredientId.unsafe(
        `01935f6d-0000-7000-8000-00000000${String(ordinal).padStart(4, '0')}`,
    );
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

function mapping(
    code: string,
    overrides: Partial<IngredientAllergenMapping> = {},
): IngredientAllergenMapping {
    return {
        allergenCode: AllergenCode.parse(code),
        containment: 'contains',
        marketScope: [],
        verification: 'supplier_declared',
        sourceNote: null,
        ...overrides,
    };
}

/**
 * A complete per-100 g set, in the canonical unit each nutrient is stored in.
 *
 * Seven amounts, because seven is the set the recipe roll-up can use — it adds one nutrient at a
 * time across every line, and a missing term is a label that understates itself rather than a
 * smaller answer. Saturated fat is deliberately absent: it is the eighth field on the form and the
 * one the source table has no column for, so a record without it is the ordinary case.
 */
function per100gFacts(overrides: Partial<NutritionFacts> = {}): NutritionFacts {
    return {
        basis: 'per_100g',
        kind: 'actual',
        serving: null,
        totalGrams: 100,
        amounts: [
            { nutrientId: 'energy', unit: 'kcal', value: 53, kind: 'actual', tolerance: null },
            { nutrientId: 'protein', unit: 'g', value: 1.2, kind: 'actual', tolerance: null },
            { nutrientId: 'carbohydrate', unit: 'g', value: 9.4, kind: 'actual', tolerance: null },
            { nutrientId: 'fat', unit: 'g', value: 0.9, kind: 'actual', tolerance: null },
            { nutrientId: 'fibre', unit: 'g', value: 2.1, kind: 'actual', tolerance: null },
            { nutrientId: 'sugars', unit: 'g', value: 3.3, kind: 'actual', tolerance: null },
            { nutrientId: 'sodium', unit: 'mg', value: 10600, kind: 'actual', tolerance: null },
        ],
        source: {
            kind: 'professional_entry',
            label: 'Authored by the test that renders it',
            version: 'ingredient-record',
            calculatedAt: '2026-08-01T09:00:00.000Z',
        },
        calculation: {
            method: 'as_recorded',
            basis: 'per_100g',
            calculatedAt: '2026-08-01T09:00:00.000Z',
            prototype: false,
            rounding: 'as_entered',
            notes: [],
        },
        ...overrides,
    };
}

/** A kitchen-owned row: the editor may rename, alias and archive it. */
function ingredient(ordinal: number, overrides: Partial<IngredientAdmin> = {}): IngredientAdmin {
    return {
        id: ingredientId(ordinal),
        meta: meta(),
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
        costPer100g: null,
        // Complete, as every saved food is: a record without these is asked for them (2026-12-28).
        per100g: per100gFacts(),
        nutritionDerivedFromVersionId: null,
        nutritionEstimated: null,
        nutritionNote: null,
        allergens: [],
        allergensAssessedClear: true,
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

/**
 * A shared-library row *as a kitchen sees it*: `organisationId === null` makes its allergen
 * determination a platform baseline (plan §4.6), and `isEditable: false` is what makes the editor
 * read-only.
 *
 * The two are separate on purpose. Read-only is not a property of the row — the platform operator
 * writes exactly these rows — so a fixture that wants a read-only editor has to say so rather than
 * leaving it to be inferred from a null owner, which is the inference that left the shared library
 * with no writer anywhere in the product.
 */
function platformIngredient(
    ordinal: number,
    overrides: Partial<IngredientAdmin> = {},
): IngredientAdmin {
    return ingredient(ordinal, {
        organisationId: null,
        isEditable: false,
        reference: null,
        ...overrides,
    });
}

const ALLERGEN_CLASS_CODES: readonly string[] = [
    'gluten',
    'crustaceans',
    'eggs',
    'fish',
    'peanuts',
    'soybeans',
    'milk',
    'tree_nuts',
    'celery',
    'mustard',
    'sesame',
    'sulphites',
    'lupin',
    'molluscs',
];

function allergenClass(code: string, overrides: Partial<AllergenClass> = {}): AllergenClass {
    return {
        code: AllergenCode.parse(code),
        name: { en: code.replace(/_/g, ' '), ar: `${code} بالعربية` },
        description: { en: `The ${code} class.`, ar: `فئة ${code}.` },
        markets: ['EU', 'GCC'],
        declarationThreshold: null,
        regulatoryReference: 'EU 1169/2011 Annex II',
        severeByDefault: false,
        isActive: true,
        ...overrides,
    };
}

/** The fourteen regulatory classes, with sulphites carrying the one stated threshold. */
const ALLERGEN_CLASSES: readonly AllergenClass[] = ALLERGEN_CLASS_CODES.map((code) =>
    code === 'sulphites'
        ? allergenClass(code, { declarationThreshold: { value: 10, unit: 'mg/kg' } })
        : code === 'peanuts'
          ? allergenClass(code, { severeByDefault: true })
          : allergenClass(code),
);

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
 * The ingredient listing, answering the filters the screens actually send.
 *
 * `statuses` and `query` are real server filters (`IngredientAdminFilter`), and three call sites
 * depend on them behaving: the hub's summary counts one status at a time, the list screen's search
 * box narrows by name, and the review queue asks for `review_required` alone. Reading a getter
 * rather than a captured array is what lets a test mutate the world mid-flight and assert the
 * refetch.
 */
function ingredientListing(
    read: () => readonly IngredientAdmin[],
): (filter?: IngredientAdminFilter) => Promise<CursorPage<IngredientAdmin>> {
    return async (filter) => {
        const statuses = filter?.statuses;
        const needle = filter?.query?.trim().toLocaleLowerCase() ?? '';

        return page(
            read().filter(
                (row) =>
                    (statuses === undefined || statuses.includes(row.meta.status)) &&
                    (needle === '' ||
                        row.name.en.toLocaleLowerCase().includes(needle) ||
                        row.name.ar.includes(needle) ||
                        (row.reference ?? '').toLocaleLowerCase().includes(needle)),
            ),
        );
    };
}

/**
 * Everything the hub reads.
 *
 * The kitchen manager holds every workspace permission, so the grid renders every family and each
 * card fetches its own summary. Declaring all of them is the point of the harness: a card whose
 * listing this file forgot would reject with `StubNotConfiguredError` naming it, rather than
 * quietly rendering "Count unavailable" over a hole in the test.
 */
function hubRepositories(ingredients: readonly IngredientAdmin[]): RepositoryOverrides {
    return {
        kitchenAdmin: {
            listIngredients: ingredientListing(() => ingredients),
            listRecipes: async () => page([]),
            listProducts: async () => page([]),
            listMeals: async () => page([]),
            listPlans: async () => page([]),
            listPriceLists: async () => page([]),
            listZones: async () => page([]),
            listAllergenClasses: async () => ALLERGEN_CLASSES,
            getBranchOperating: async () => branchOperating(),
        },
        kitchenOps: {
            countLowStockLevels: async () => 0,
            countUnresolvedConsumptionExceptions: async () => 0,
            listDuplicateStock: async () => [],
        },
    };
}

/** The two reads every editor render needs: the class vocabulary and the category derivation. */
/**
 * The category tree the editor's two Selects read.
 *
 * A real read now, not a derivation. The category field used to build its vocabulary from the codes
 * the listing happened to return; it reads `listIngredientCategories` instead, so a branch nothing
 * is filed under yet is still offerable and a leaf resolves to the catalogue's own name rather than
 * to `humaniseCode`. A test that only stubs the listing therefore opens the Select onto an empty
 * dialog, which is what this fixture exists to prevent.
 */
const CATEGORY_TREE: readonly IngredientCategoryAdmin[] = [
    {
        code: 'store-cupboard',
        name: { en: 'Store cupboard', ar: 'مؤونة' },
        parentCode: null,
        displayOrder: 1,
        isActive: true,
    },
    {
        code: 'store-cupboard-grains',
        name: { en: 'Grains', ar: 'حبوب' },
        parentCode: 'store-cupboard',
        displayOrder: 2,
        isActive: true,
    },
];

function editorReads(library: () => readonly IngredientAdmin[]) {
    return {
        listAllergenClasses: async () => ALLERGEN_CLASSES,
        listIngredients: ingredientListing(library),
        listIngredientCategories: async () => CATEGORY_TREE,
        // The create form states the handle the record is about to take. A saved row never asks,
        // so this answers only the `new` cases below.
        nextReference: async () => 'ING-307',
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
 * Pure helpers
 * ---------------------------------------------------------------------------------------------- */

describe('display helpers', () => {
    it('prefers the reader language and marks a fallback', () => {
        const both = { en: 'Chickpeas', ar: 'حمّص' };
        expect(displayName(both, 'en')).toEqual({ value: 'Chickpeas', isFallback: false });
        expect(displayName(both, 'ar')).toEqual({ value: 'حمّص', isFallback: false });

        const englishOnly = { en: 'Chickpeas', ar: '' };
        expect(displayName(englishOnly, 'ar')).toEqual({
            value: 'Chickpeas',
            isFallback: true,
        });
        expect(isTranslationIncomplete(englishOnly)).toBe(true);
        expect(isTranslationIncomplete(both)).toBe(false);
    });

    it('quarantine is a warning, never the same tone as a draft', () => {
        expect(statusTone('review_required')).toBe('warning');
        expect(statusTone('published')).toBe('success');
        expect(statusTone('draft')).toBe('neutral');
    });

    it('never puts a mass unit and a volume unit in the same dimension', () => {
        expect(unitDimension('g')).toBe('mass');
        expect(unitDimension('kg')).toBe('mass');
        expect(unitDimension('ml')).toBe('volume');
        expect(unitDimension('portion')).toBe('serving');
        expect(unitDimension('piece')).toBe('count');
    });
});

describe('entity registry', () => {
    it('offers nothing to a state with no catalogue permission', () => {
        const state: AccessState = {
            mode: 'all-dev',
            session: 'authenticated',
            emailVerified: true,
            hasActiveMembership: true,
            permissions: new Set<string>(['organisation.view_current']),
            entitlements: new Set<string>(),
        };
        expect(permittedFamilies(state)).toEqual([]);
    });

    it('assigns every family to a known ops group', () => {
        for (const family of ENTITY_FAMILIES) {
            // Restated rather than read from `ENTITY_GROUPS`, on purpose: a test that took the
            // tuple would pass whatever the tuple said, and the point here is that adding a group
            // is a decision somebody looked at.
            expect([
                'orderDesk',
                'workbench',
                'catalogue',
                'commercial',
                'operations',
                'buying',
                'foodSafety',
                'reports',
                // AA1. Added deliberately, which is what this restated list is for.
                'access',
            ]).toContain(family.group);
        }
    });
});

/* ------------------------------------------------------------------------------------------------
 * The hub
 * ---------------------------------------------------------------------------------------------- */

describe('the kitchen hub', () => {
    it('shows the families the kitchen manager may open, with counts read from the listing', async () => {
        // Four rows: two published, one draft, one quarantined. Every badge below is that
        // arithmetic and nothing else.
        const library = [
            ingredient(1, { meta: meta({ status: 'published' }) }),
            ingredient(2, { meta: meta({ status: 'published' }) }),
            ingredient(3),
            ingredient(4, { meta: meta({ status: 'review_required' }) }),
        ];

        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: hubRepositories(library),
        });

        await untilVisible('kitchen-home-screen');

        expect(screen.getByTestId('kitchen-family-ingredients')).toBeTruthy();
        // The fifth module of a section waits behind "+N more".
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-home-section-catalogue-more'));
        });
        expect(screen.getByTestId('kitchen-family-allergen-classes')).toBeTruthy();
        expect(screen.getByTestId('kitchen-home-section-catalogue')).toBeTruthy();
        expect(screen.getByTestId('kitchen-home-kpis')).toBeTruthy();

        await untilVisible('kitchen-family-ingredients-total');
        // The badge counts the library the repository actually answered with.
        expect(screen.getByTestId('kitchen-family-ingredients-total')).toHaveTextContent(
            new RegExp(String(library.length)),
        );
        // The draft is counted once, in the Drafts figure, rather than on a module card.
        await untilVisible('kitchen-kpi-drafts-value');
        expect(screen.getByTestId('kitchen-kpi-drafts-value')).toHaveTextContent('1');
    });

    it('lists what a kitchen cooks as one recipe book, and still counts its meals among the drafts', async () => {
        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: hubRepositories([]),
        });

        await untilVisible('kitchen-family-recipes');
        // One card for the book; the four pages that went into it are gone from the grid.
        for (const departed of ['meals', 'sauces', 'dressings', 'frozenMeals']) {
            expect(screen.queryByTestId(`kitchen-family-${departed}`)).toBeNull();
        }

        // The meal read is keyed on the catalogue code now, not on a family that left, so the
        // Drafts figure that sums it loads rather than waiting for ever.
        await untilVisible('kitchen-kpi-drafts-value');
        expect(screen.getByTestId('kitchen-kpi-drafts-value')).toHaveTextContent('0');
        // The overview carries no module descriptions and no "Open …" buttons any more.
        expect(screen.queryByTestId('kitchen-family-recipes-description')).toBeNull();
        expect(screen.getByTestId('kitchen-family-recipes-open')).toBeTruthy();
    });

    it('counts the recipe book’s published recipes as the ones on sale', async () => {
        const { repositories } = await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: hubRepositories([]),
        });

        // The book's "published" is what the menu shows, counted through the sellers' own status.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.listRecipes).toHaveBeenCalledWith(
                expect.objectContaining({ sellingStatus: 'published' }),
            );
        });
    });

    it('lists repeated stock names under needs attention, and counts them on the To do pill', async () => {
        const base = hubRepositories([]);
        const shelf = (id: string) => ({
            id,
            code: id.toUpperCase(),
            unitCode: 'kg',
            quantity: '0.0000',
            hasHistory: false,
        });
        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                ...base,
                kitchenOps: {
                    ...base.kitchenOps,
                    listDuplicateStock: async () => [
                        { name: 'Rice', reason: 'not_a_copy', shelves: [shelf('r1'), shelf('r2')] },
                        {
                            name: 'Oats',
                            reason: 'different_units',
                            shelves: [shelf('o1'), shelf('o2')],
                        },
                    ],
                },
            },
        });

        await untilVisible('kitchen-family-stock-duplicates-total');
        expect(screen.getByTestId('kitchen-family-stock-duplicates-total')).toHaveTextContent(
            /Stock rows sharing a name/,
        );
        expect(screen.getByTestId('kitchen-home-attention-stock-duplicates')).toHaveAccessibleName(
            /2 stock names repeated/,
        );
        // The Go to pill carries the same number.
        expect(screen.getByTestId('kitchen-family-stock-duplicates-open')).toHaveTextContent(/2/);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-home-attention-stock-duplicates'));
        });
        expect(routerMock.__push).toHaveBeenCalledWith('/kitchen/stock-duplicates');
    });

    it('never runs the duplicate scan for a reader who may not see stock', async () => {
        const { repositories } = await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession({
                activeContext: testActiveContext({
                    permissions: KITCHEN_MANAGER_PERMISSIONS.filter(
                        (permission) => !permission.startsWith('inventory.'),
                    ),
                }),
            }),
            repositories: hubRepositories([]),
        });

        await untilVisible('kitchen-home-screen');
        await untilVisible('kitchen-family-ingredients-total');
        expect(screen.queryByTestId('kitchen-home-attention-stock-duplicates')).toBeNull();
        expect(screen.queryByTestId('kitchen-family-stock-duplicates')).toBeNull();
        expect(repositories.kitchenOps.listDuplicateStock).not.toHaveBeenCalled();
    });

    it('drops the Setup pill once the kitchen is live', async () => {
        const base = hubRepositories([]);
        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                ...base,
                kitchenOps: {
                    ...base.kitchenOps,
                    getKitchenSetup: async () => ({ isLive: true, steps: [] }),
                },
            },
        });

        // Review is in the same To do card, so once it is drawn the card is.
        await untilVisible('kitchen-family-review');
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-family-setup')).toBeNull();
        });
    });

    it('keeps the Setup pill while the kitchen is not live', async () => {
        const base = hubRepositories([]);
        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                ...base,
                kitchenOps: {
                    ...base.kitchenOps,
                    getKitchenSetup: async () => ({ isLive: false, steps: [] }),
                },
            },
        });

        await untilVisible('kitchen-family-setup');
    });

    it('refuses a signed-in person whose role carries no catalogue permission', async () => {
        // No repository overrides at all: the gate refuses before the grid can ask for anything, so
        // a screen that fetched here would fail loudly with StubNotConfiguredError.
        await renderStubScreen(<KitchenHomeScreen />, { session: organisationMemberSession() });

        await untilVisible('kitchen-home-forbidden');
        expect(screen.queryByTestId('kitchen-home-grid')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The list
 * ---------------------------------------------------------------------------------------------- */

/**
 * Above `md` the Catalogue draws a record as tracks; below it the same record renders two-line and
 * the per-column cells do not exist at all (§4.1). The two are different trees with different
 * element counts — the branch is JavaScript, not a class variant — so a column assertion is only
 * meaningful once the window is wide enough to draw columns. React Native's Jest default window is
 * 750px, eighteen short of the 768 `md` asks for.
 *
 * `Dimensions.set` rather than a mocked `useBreakpoint`: the branch reads the real window, and a
 * test that stubbed the hook would prove the stub. The narrow default is captured up front and put
 * back afterwards — the archive test below is written against the *narrow* row deliberately,
 * because the overflow menu is the shape a phone gets.
 */
function atDeskWidth() {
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
}

describe('the ingredient list at desk width', () => {
    atDeskWidth();

    it('renders skeletons, then the authored rows with their allergens and status', async () => {
        const mapped = ingredient(1, {
            meta: meta({ status: 'published' }),
            allergens: [mapping('gluten')],
        });
        const unmapped = ingredient(2);

        // A visible latency, so the pending frame is deterministically observable rather than a
        // race against a stub that resolves on a microtask.
        await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            latencyMs: 40,
            repositories: {
                kitchenAdmin: { listIngredients: ingredientListing(() => [mapped, unmapped]) },
            },
        });

        await untilVisible('kitchen-ingredients-loading');
        // The Lens bar's figures are drawn while the list loads — label, and a placeholder holding
        // the number's line — so the table does not drop when they land.
        expect(screen.getByTestId('kitchen-ingredients-toolbar-figure-draft')).toHaveTextContent(
            /Draft/,
        );
        expect(screen.getByTestId('kitchen-ingredients-toolbar-figure-draft-loading')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-ingredients-toolbar-figure-draft-value')).toBeNull();

        await untilVisible('kitchen-ingredients-table');

        await waitFor(() => {
            expect(
                screen.queryByTestId('kitchen-ingredients-toolbar-figure-draft-loading'),
            ).toBeNull();
        });
        expect(
            screen.getByTestId('kitchen-ingredients-toolbar-figure-all-value'),
        ).toHaveTextContent('2');
        // One published, one draft — the mix and the figures agree.
        expect(
            screen.getByTestId('kitchen-ingredients-toolbar-figure-published-value'),
        ).toHaveTextContent('1');
        expect(screen.getByTestId('kitchen-ingredients-toolbar-result')).toHaveTextContent(
            '2 of 2',
        );
        // The rows arrive through their entrance; the row itself is the same element as ever.
        expect(
            screen.getByTestId(`kitchen-ingredients-table-row-${String(mapped.id)}-entrance`),
        ).toBeTruthy();
        expect(screen.getByTestId(`kitchen-ingredient-${String(mapped.id)}-name`)).toBeTruthy();
        // The 20px thumbnail sits in the title cell, addressed by the server's slug.
        expect(
            screen.getByTestId(`kitchen-ingredients-table-row-${String(mapped.id)}-image`, {
                includeHiddenElements: true,
            }),
        ).toBeTruthy();
        expect(
            screen.getByTestId(`kitchen-ingredient-${String(mapped.id)}-allergens`),
        ).toBeTruthy();
        // "Published", the word the short status vocabulary now uses. It used to read "Live" —
        // shorter, and the design's own wording — and was renamed by request so the chip says the
        // same thing the lifecycle does. The vocabulary is still shared, so a kitchen reads one
        // word down every one of its lists.
        expect(
            screen.getByTestId(`kitchen-ingredient-${String(mapped.id)}-status`),
        ).toHaveTextContent(/Published/);
        // An allergen set that is empty says so. On the one column read for safety, "this record
        // declares none" and "nothing has loaded" must not look alike.
        expect(
            screen.getByTestId(`kitchen-ingredient-${String(unmapped.id)}-allergens-none`),
        ).toBeTruthy();
    });
});

describe('the ingredient list', () => {
    beforeEach(() => {
        forgetColumnChoice('kitchen-ingredients');
    });

    it("draws each ingredient's diets as a column of its own", async () => {
        const fitted = ingredient(1, {
            dietClassifications: ['vegan', 'keto'],
            dietsAssessed: true,
        });
        const unset = ingredient(2);
        await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { listIngredients: ingredientListing(() => [fitted, unset]) },
            },
        });
        await untilVisible('kitchen-ingredients-table');

        expect(
            screen.getByTestId(`kitchen-ingredient-${String(fitted.id)}-diets`),
        ).toHaveTextContent(/Vegan.*Keto/);
        expect(
            screen.getByTestId(`kitchen-ingredient-${String(unset.id)}-diets-none`),
        ).toBeTruthy();
    });

    it('offers View and no Edit to a reader', async () => {
        const row = ingredient(1);
        await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSessionWithout('catalogue.manage_organisation'),
            repositories: {
                kitchenAdmin: { listIngredients: ingredientListing(() => [row]) },
            },
        });
        await untilVisible('kitchen-ingredients-table');

        expect(screen.getByTestId(`kitchen-ingredient-${String(row.id)}-view`)).toBeTruthy();
        expect(screen.queryByTestId(`kitchen-ingredient-${String(row.id)}-open`)).toBeNull();
    });

    it('lets the reader choose up to seven columns, keeping Item', async () => {
        const row = ingredient(1);
        await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { listIngredients: ingredientListing(() => [row]) },
            },
        });
        await untilVisible('kitchen-ingredients-table');
        const cell = (suffix: string) => `kitchen-ingredient-${String(row.id)}-${suffix}`;

        // The seven defaults: Allergens and Diets in, Unit one pick away.
        expect(screen.getByTestId(cell('allergens-none'))).toBeTruthy();
        expect(screen.getByTestId(cell('diets-none'))).toBeTruthy();
        expect(screen.queryByTestId(cell('unit'))).toBeNull();
        // The desk pill reads "7 of 7"; its full name is "Show columns · 7 of 7".
        expect(screen.getByTestId('kitchen-ingredients-columns-trigger')).toHaveTextContent(
            /7 of 7/,
        );
        expect(
            screen.getByTestId('kitchen-ingredients-columns-trigger').props.accessibilityLabel,
        ).toMatch(/Show columns · 7 of 7/);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-columns-trigger'));
        });
        await untilVisible('kitchen-ingredients-columns-unit');

        // Full: an unticked column cannot be added, and Item can never be dropped.
        expect(
            screen.getByTestId('kitchen-ingredients-columns-unit').props.accessibilityState,
        ).toEqual(expect.objectContaining({ disabled: true, checked: false }));
        expect(
            screen.getByTestId('kitchen-ingredients-columns-name').props.accessibilityState,
        ).toEqual(expect.objectContaining({ disabled: true, checked: true }));

        // Drop Allergens, which frees the slot Unit then takes.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-columns-allergens'));
        });
        expect(screen.queryByTestId(cell('allergens-none'))).toBeNull();
        expect(
            screen.getByTestId('kitchen-ingredients-columns-unit').props.accessibilityState,
        ).toEqual(expect.objectContaining({ disabled: false }));
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-columns-unit'));
        });
        expect(screen.getByTestId(cell('unit'))).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-columns-reset'));
        });
        expect(screen.getByTestId(cell('allergens-none'))).toBeTruthy();
        expect(screen.queryByTestId(cell('unit'))).toBeNull();

        // Clear all unticks everything but the locked title, and then has nothing left to do.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-columns-clear'));
        });
        expect(screen.queryByTestId(cell('allergens-none'))).toBeNull();
        expect(
            screen.getByTestId('kitchen-ingredients-columns-name').props.accessibilityState,
        ).toEqual(expect.objectContaining({ checked: true }));
        expect(
            screen.getByTestId('kitchen-ingredients-columns-trigger').props.accessibilityLabel,
        ).toMatch(/Show columns · 1 of 7/);
        expect(
            screen.getByTestId('kitchen-ingredients-columns-clear').props.accessibilityState,
        ).toEqual(expect.objectContaining({ disabled: true }));

        // The window stays open through every toggle and closes on Done.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-columns-done'));
        });
        expect(screen.queryByTestId('kitchen-ingredients-columns-unit')).toBeNull();
    });

    it('answers a search nothing matches with the filtered empty state', async () => {
        await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listIngredients: ingredientListing(() => [ingredient(1), ingredient(2)]),
                },
            },
        });
        await untilVisible('kitchen-ingredients-table');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredients-toolbar-search-input'),
                'nothing-like-this-exists',
            );
        });

        await untilVisible('kitchen-ingredients-empty');
        // The filtered branch is the one a person actually reaches, and it is the one that offers a
        // way back out of the filter.
        expect(screen.getByTestId('kitchen-ingredients-clear')).toBeTruthy();
    });

    it('narrows to the uncosted rows from the Unpriced figure, and lets go when pressed again', async () => {
        const priced = ingredient(1, { unitPrice: { amount: 3.9, currency: 'AED' } });
        const first = ingredient(2);
        const second = ingredient(3);
        await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listIngredients: ingredientListing(() => [priced, first, second]),
                },
            },
        });
        await untilVisible('kitchen-ingredients-table');
        // The list's own row: at this (phone) width there are no per-column cells to find.
        const row = (target: IngredientAdmin) =>
            `kitchen-ingredients-table-row-${String(target.id)}`;

        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-ingredients-toolbar-figure-uncosted-value'),
            ).toHaveTextContent('2');
        });
        expect(screen.getByTestId(row(priced))).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-toolbar-figure-uncosted'));
        });

        await waitFor(() => {
            expect(screen.queryByTestId(row(priced))).toBeNull();
        });
        expect(screen.getByTestId(row(first))).toBeTruthy();
        expect(screen.getByTestId(row(second))).toBeTruthy();
        expect(
            screen.getByTestId('kitchen-ingredients-toolbar-figure-uncosted').props
                .accessibilityState,
        ).toEqual(expect.objectContaining({ selected: true }));
        expect(screen.getByTestId('kitchen-ingredients-toolbar-token-uncosted')).toBeTruthy();
        expect(screen.getByTestId('kitchen-ingredients-toolbar-result')).toHaveTextContent(
            '2 of 2',
        );

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-toolbar-figure-uncosted'));
        });

        await waitFor(() => {
            expect(screen.getByTestId(row(priced))).toBeTruthy();
        });
        expect(screen.queryByTestId('kitchen-ingredients-toolbar-token-uncosted')).toBeNull();
    });

    it('renders the error state when the listing fails', async () => {
        await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listIngredients: async () =>
                        throwFailure(apiFailure('server', { message: 'Boom.' })),
                },
            },
        });

        await untilVisible('kitchen-ingredients-error');
    });

    it('archives a row behind a confirmation, carrying the version it was based on', async () => {
        const target = ingredient(2, { meta: meta({ status: 'published', lockVersion: 3 }) });
        let library: readonly IngredientAdmin[] = [ingredient(1), target];

        const { repositories } = await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listIngredients: ingredientListing(() => library),
                    archiveIngredient: async (id, request) => {
                        const archived: IngredientAdmin = {
                            ...target,
                            meta: meta({
                                status: 'retired',
                                lockVersion: request.lockVersion + 1,
                            }),
                        };
                        library = library.map((row) => (row.id === id ? archived : row));
                        return archived;
                    },
                },
            },
        });
        await untilVisible('kitchen-ingredients-table');

        // Archive is a row-menu item now, not a button on the row (handoff §4.1), so the menu is
        // opened first. The id it carries is unchanged: what moved is the control, not the target.
        await act(async () => {
            fireEvent.press(
                screen.getByTestId(
                    `kitchen-ingredients-table-row-${String(target.id)}-actions-trigger`,
                ),
            );
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId(`kitchen-ingredient-${String(target.id)}-archive`));
        });

        await untilVisible('kitchen-ingredients-archive-dialog');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredients-archive-confirm'));
        });

        // The write is the assertion: this row, at the version the list was showing.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.archiveIngredient).toHaveBeenCalledWith(target.id, {
                lockVersion: 3,
            });
        });

        // …and the list refreshes rather than keeping the row at its old status.
        await waitFor(() => {
            expect(
                screen.getByTestId(`kitchen-ingredient-${String(target.id)}-status`),
            ).toHaveTextContent(/Archived/);
        });
    });
});

describe('the ingredient list — import and export', () => {
    const TOOLBAR = 'kitchen-ingredients-toolbar';
    const canSave = jest.mocked(canSaveFiles);

    beforeEach(() => {
        canSave.mockReturnValue(true);
    });

    afterEach(() => {
        canSave.mockReset();
    });

    async function renderList() {
        const file = { blob: new Blob(['x']), filename: 'ingredients.xlsx' };
        const rendered = await renderStubScreen(<IngredientsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listIngredients: ingredientListing(() => [ingredient(1), ingredient(2)]),
                    listIngredientCategories: async () => CATEGORY_TREE,
                    exportIngredients: async () => file,
                },
            },
        });
        await untilVisible('kitchen-ingredients-table');
        return rendered;
    }

    async function openExport() {
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${TOOLBAR}-export`));
        });
        await untilVisible(`${TOOLBAR}-export-pdf`);
    }

    it('exports the workbook for the list as it is filtered', async () => {
        const { repositories } = await renderList();

        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${TOOLBAR}-search-input`), 'Ingredient 2');
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.listIngredients).toHaveBeenCalledWith(
                expect.objectContaining({ query: 'Ingredient 2' }),
            );
        });

        await openExport();
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${TOOLBAR}-export-excel`));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.exportIngredients).toHaveBeenCalledWith(
                expect.objectContaining({ query: 'Ingredient 2', referenceSeries: 'ING-' }),
            );
        });
    });

    it('opens the print view for the table once the whole set has landed', async () => {
        await renderList();
        await openExport();

        await waitFor(() => {
            expect(screen.getByTestId(`${TOOLBAR}-export-pdf`)).not.toBeDisabled();
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${TOOLBAR}-export-pdf`));
        });

        expect(routerMock.__push).toHaveBeenCalledWith('/kitchen/ingredients/print');
    });

    it('lays out the ingredient sheet, with the catalogue’s own category codes', async () => {
        await renderList();

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${TOOLBAR}-import`));
        });

        await untilVisible(`${TOOLBAR}-import-dialog`);
        expect(screen.getByText('Name (EN)')).toBeTruthy();
        // Both levels of the tree: the importer files a row under a leaf code as well.
        await waitFor(() => {
            expect(
                screen.getByText('Accepted: store-cupboard, store-cupboard-grains'),
            ).toBeTruthy();
        });
    });
});

/* ------------------------------------------------------------------------------------------------
 * The editor
 * ---------------------------------------------------------------------------------------------- */

describe('the ingredient editor', () => {
    it('writes each language in its own direction, whatever the interface does', async () => {
        await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => []) },
        });

        await untilVisible('kitchen-ingredient-name-en-input');

        const english = screen.getByTestId('kitchen-ingredient-name-en-input');
        const arabic = screen.getByTestId('kitchen-ingredient-name-ar-input');

        expect(english.props.style).toEqual(
            expect.objectContaining({ writingDirection: 'ltr', textAlign: 'auto' }),
        );
        expect(arabic.props.style).toEqual(
            expect.objectContaining({ writingDirection: 'rtl', textAlign: 'auto' }),
        );
    });

    it('creates a draft and moves to its own address', async () => {
        const created = ingredient(9, {
            name: { en: 'Toasted burghul', ar: '' },
            reference: null,
            meta: meta({ status: 'draft' }),
        });

        const { repositories } = await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [ingredient(1)]),
                    createIngredient: async () => created,
                    setIngredientAllergens: async () => created,
                    searchNutritionReferences: async () => [USDA_CANDIDATE],
                },
            },
        });

        await untilVisible('kitchen-ingredient-name-en-input');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-en-input'),
                'Toasted burghul',
            );
        });

        // The category is required, and the Select is the only way to answer it. Its vocabulary is
        // derived from the codes in use, so this option exists because the library above carries it.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-category-trigger'));
        });
        // The dialog opens at once; its options land when the library query resolves. Waiting on
        // the list alone raced the 25ms stub latency and lost under a loaded worker pool.
        await untilVisible('kitchen-ingredient-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-category-option-store-cupboard'),
            );
        });

        await chooseStockUnit('kg');
        await selectUsdaReference();
        await answerNoAllergens();

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-made-from-input'),
                'Green wheat',
            );
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                `/kitchen/ingredients/${String(created.id)}`,
            );
        });

        // Exactly this request and nothing else. `CreateIngredientRequest` carries no status field
        // at all, and the equality above is what proves the screen invents none: a catalogue that
        // published a row the moment it was typed would be the opposite of the publication safety
        // this phase exists to build.
        expect(repositories.kitchenAdmin.createIngredient).toHaveBeenCalledWith({
            name: { en: 'Toasted burghul', ar: '' },
            categoryCode: 'store-cupboard',
            composition: 'Green wheat',
            measurementUnit: 'kg',
            // Stated, and stated false. The Sale section's toggle is a field the form collects, so
            // omitting it would leave the server to pick — and "can this be sold on its own?"
            // defaulting to anything is the wrong shape of answer for a new record.
            isSellable: false,
            nutritionReference: { ref: 'usda:12345', sourceHash: 'a'.repeat(64), confirmed: true },
            allergens: [],
        });
    });

    it('takes barcodes on the new form and writes them with the first save', async () => {
        const created = ingredient(9, {
            name: { en: 'Toasted burghul', ar: '' },
            reference: null,
            meta: meta({ status: 'draft' }),
        });
        const linked: unknown[] = [];

        await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [ingredient(1)]),
                    createIngredient: async () => created,
                    setIngredientAllergens: async () => created,
                    searchNutritionReferences: async () => [USDA_CANDIDATE],
                },
                kitchenOps: {
                    addIngredientBarcode: async (id, request) => {
                        linked.push({ id, request });
                        return {
                            id: 'barcode-1',
                            ingredientId: id,
                            gtin: '04006381333931',
                            origin: request.origin,
                            packQuantity: null,
                            packUnitCode: null,
                            createdAt: null,
                        };
                    },
                },
            },
        });

        await untilVisible('kitchen-ingredient-name-en-input');
        // There from the start: no save is needed before a code can be typed.
        expect(screen.getByTestId('kitchen-ingredient-barcodes')).toBeTruthy();

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-en-input'),
                'Toasted burghul',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-category-trigger'));
        });
        await untilVisible('kitchen-ingredient-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-category-option-store-cupboard'),
            );
        });
        await chooseStockUnit('kg');
        await selectUsdaReference();
        await answerNoAllergens();

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-barcode-code-input'),
                '4006381333931',
            );
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-barcode-pack-input'), '5');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-barcode-add'));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-barcode-generate'));
        });

        // Listed on the form, and nothing written yet: there is no ingredient to point at.
        expect(screen.getByTestId('kitchen-ingredient-barcode-pending-0')).toHaveTextContent(
            /4006381333931/,
        );
        expect(screen.getByTestId('kitchen-ingredient-barcode-pending-1')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-ingredient-barcode-generate')).toBeNull();
        expect(linked).toEqual([]);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                `/kitchen/ingredients/${String(created.id)}`,
            );
        });
        expect(linked).toEqual([
            {
                id: created.id,
                request: {
                    origin: 'supplier',
                    code: '4006381333931',
                    symbology: null,
                    packQuantity: 5,
                    packUnitCode: created.measurementUnit,
                },
            },
            { id: created.id, request: { origin: 'system' } },
        ]);
    });

    it('saves no new food until the form is complete, and says what is missing', async () => {
        const { repositories } = await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => []) },
        });

        await untilVisible('kitchen-ingredient-name-en-input');
        // Nothing is flagged on a form nobody has tried to save: a new record opens blank.
        expect(screen.queryByTestId('kitchen-ingredient-issues-errors')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-name-en-error')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        // Pressable, and answered: the notice names each gap in plain words.
        await untilVisible('kitchen-ingredient-tray-blocked');
        expect(screen.getByTestId('kitchen-ingredient-tray-blocked-list')).toHaveTextContent(
            /Type the English name.*Choose a category.*Choose the stock unit/,
        );
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-tray-blocked-not-now'));
        });
        expect(screen.queryByTestId('kitchen-ingredient-tray-blocked')).toBeNull();
    });

    it('writes nothing when a platform-library record is opened, and copies it on the button', async () => {
        const record = platformIngredient(5, { meta: meta({ status: 'published' }) });
        const copy = ingredient(6, { name: record.name });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                        forkIngredient: async () => copy,
                    },
                },
            },
        );

        // Looking is not asking: the copy and its stock row used to appear here.
        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-fork');
            expect(repositories.kitchenAdmin.forkIngredient).not.toHaveBeenCalled();

            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-fork'));
            });
        });

        await waitFor(
            () => {
                expect(routerMock.__replace).toHaveBeenCalledWith(
                    `/kitchen/ingredients/${String(copy.id)}`,
                );
            },
            { timeout: 10_000 },
        );
        expect(repositories.kitchenAdmin.forkIngredient).toHaveBeenCalledTimes(1);
        expect(repositories.kitchenAdmin.forkIngredient).toHaveBeenCalledWith(record.id);
    });

    it('switches the supplier TVA on a platform-library record for this kitchen alone', async () => {
        const record = platformIngredient(5, { meta: meta({ status: 'published' }) });
        const shelf = {
            id: StockItemId.unsafe('01935f6d-0000-7000-8000-0000000000f5'),
            code: 'ING-005',
            nameEn: record.name.en,
            unitCode: 'kg',
            ingredientId: record.id,
            catalogueItemId: null,
            backing: 'ingredient' as const,
            isStocked: false,
            hasHistory: false,
            tvaApplies: false,
        };

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                    },
                    kitchenOps: {
                        listStockItems: async () => [shelf],
                        setSupplierTva: async () => undefined,
                    },
                },
            },
        );

        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-tva');
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-tva-control'));
            });
        });

        // Saved where it stands, on the kitchen's own shelf — the library row is never written.
        await waitFor(() => {
            expect(repositories.kitchenOps.setSupplierTva).toHaveBeenCalledWith(record.id, true);
        });
        expect(repositories.kitchenAdmin.updateIngredient).not.toHaveBeenCalled();
    });

    it('keeps a platform-library record read-only when the fork fails, and offers it again', async () => {
        const record = platformIngredient(5, {
            meta: meta({ status: 'published' }),
            allergens: [mapping('gluten')],
        });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                    forkIngredient: async () =>
                        throwFailure(apiFailure('server', { message: 'Boom.' })),
                },
            },
        });

        // Both said in the issue tray, docked beside the page at a desk's width.
        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-fork');
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-fork'));
            });
            await untilVisible('kitchen-ingredient-fork-error');
            expect(screen.getByTestId('kitchen-ingredient-platform-library')).toBeTruthy();
            // The retry is the card's own action.
            expect(screen.getByTestId('kitchen-ingredient-fork')).toBeTruthy();
        });
        expect(screen.queryByTestId('kitchen-ingredient-editor-screen-save')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-archive')).toBeNull();

        /*
         * Fork, and nothing else — now as the retry.
         *
         * Composition and allergens are read-only for every record (§6.2), so there is no writable
         * path on a platform row at all: copying it into this kitchen is the one thing that can
         * happen next, and the card's button is how it happens.
         */
        await openIngredientStep('allergens');
        // The determination is still *shown*, as a chip on the read-only panel — read-only is not
        // the same as hidden, and a kitchen deciding whether to fork needs to see what it is
        // forking.
        expect(screen.getByTestId('kitchen-ingredient-allergen-gluten')).toBeTruthy();
    });

    it('saves a rename and rebases onto the version the write produced', async () => {
        const id = ingredientId(3);
        let stored = ingredient(3, {
            name: { en: 'Rename me', ar: '' },
            meta: meta({ lockVersion: 4 }),
        });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [stored]),
                        getIngredient: async () => stored,
                        updateIngredient: async (_id, request) => {
                            // The server's rule, stated once: an accepted write answers with the
                            // record at its *next* version.
                            stored = {
                                ...stored,
                                ...(request.name === undefined ? {} : { name: request.name }),
                                meta: {
                                    ...stored.meta,
                                    lockVersion: request.lockVersion + 1,
                                },
                            };
                            return stored;
                        },
                    },
                },
            },
        );

        await untilVisible('kitchen-ingredient-name-ar-input');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-ar-input'),
                'اسم عربي جديد',
            );
        });
        expect(screen.getByTestId('kitchen-ingredient-editor-screen-dirty')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalledWith(
                id,
                expect.objectContaining({
                    lockVersion: 4,
                    name: { en: 'Rename me', ar: 'اسم عربي جديد' },
                }),
            );
        });

        // Saved is clean: the unsaved badge goes, so navigating away asks nothing.
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-ingredient-editor-screen-dirty')).toBeNull();
        });

        // …and the editor rebased: the *next* save carries the version the first write produced,
        // not the one it opened with.
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-ar-input'), 'اسم آخر');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenNthCalledWith(
                2,
                id,
                expect.objectContaining({ lockVersion: 5 }),
            );
        });
    });

    it('writes a picked photo after the save, against the record it saved (BUG-14)', async () => {
        const id = ingredientId(3);
        const stored = ingredient(3, { meta: meta({ lockVersion: 4 }) });

        // Jest has no `fetch` for a picked file's local URI; the photo save reads its bytes with it.
        const realFetch = global.fetch;
        global.fetch = jest.fn(async () => ({
            blob: async () => new Blob(['x'], { type: 'image/png' }),
        })) as unknown as typeof fetch;

        try {
            const { repositories } = await renderStubScreen(
                <IngredientEditScreen ingredient={String(id)} />,
                {
                    session: kitchenManagerSession(),
                    repositories: {
                        kitchenAdmin: {
                            ...editorReads(() => [stored]),
                            getIngredient: async () => stored,
                            updateIngredient: async () => stored,
                            setRecordPhoto: async () => 'https://media.test/photos/1',
                        },
                    },
                },
            );

            await untilVisible('kitchen-ingredient-image');

            pickerMock.getDocumentAsync.mockResolvedValue({
                canceled: false,
                assets: [{ uri: 'blob:picked-photo', name: 'photo.png', mimeType: 'image/png' }],
            });
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-image-pick'));
            });
            await untilVisible('kitchen-ingredient-image-preview');
            // A photo on its own is an unsaved change.
            expect(screen.getByTestId('kitchen-ingredient-editor-screen-dirty')).toBeTruthy();

            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
            });

            await waitFor(() => {
                expect(repositories.kitchenAdmin.setRecordPhoto).toHaveBeenCalledWith(
                    expect.objectContaining({ subject: 'ingredient', recordId: String(id) }),
                );
            });
            await waitFor(() => {
                expect(screen.queryByTestId('kitchen-ingredient-editor-screen-dirty')).toBeNull();
            });
        } finally {
            global.fetch = realFetch;
        }
    });

    it('shows the saved photo in the slot, and saves a replacement over it', async () => {
        const id = ingredientId(3);
        const stored = ingredient(3, { photoUrl: 'https://media.test/photos/old' });

        const realFetch = global.fetch;
        global.fetch = jest.fn(async () => ({
            blob: async () => new Blob(['x'], { type: 'image/png' }),
        })) as unknown as typeof fetch;

        try {
            const { repositories } = await renderStubScreen(
                <IngredientEditScreen ingredient={String(id)} />,
                {
                    session: kitchenManagerSession(),
                    repositories: {
                        kitchenAdmin: {
                            ...editorReads(() => [stored]),
                            getIngredient: async () => stored,
                            setRecordPhoto: async () => 'https://media.test/photos/new',
                            removeRecordPhoto: async () => undefined,
                        },
                    },
                },
            );

            await untilVisible('kitchen-ingredient-image-preview');
            expect(screen.getByTestId('kitchen-ingredient-image-preview').props.source).toEqual({
                uri: 'https://media.test/photos/old',
            });

            pickerMock.getDocumentAsync.mockResolvedValue({
                canceled: false,
                assets: [{ uri: 'blob:replacement', name: 'photo.png', mimeType: 'image/png' }],
            });
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-image-pick'));
            });
            await waitFor(() => {
                expect(screen.getByTestId('kitchen-ingredient-image-preview').props.source).toEqual(
                    { uri: 'blob:replacement' },
                );
            });

            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
            });

            await waitFor(() => {
                expect(repositories.kitchenAdmin.setRecordPhoto).toHaveBeenCalledWith(
                    expect.objectContaining({ subject: 'ingredient', recordId: String(id) }),
                );
            });
            expect(repositories.kitchenAdmin.removeRecordPhoto).not.toHaveBeenCalled();
        } finally {
            global.fetch = realFetch;
        }
    });

    it('shows the stock picture a copy inherited, and Clear takes it off (the Peach photo)', async () => {
        const id = ingredientId(3);
        // A kitchen's copy of the platform's Peach, renamed: it keeps the slug, and so the picture.
        const stored = ingredient(3, { name: { en: 'FaresR', ar: '' }, slug: 'peach' });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [stored]),
                        getIngredient: async () => stored,
                        updateIngredient: async () => stored,
                        setRecordPhoto: async () => 'https://media.test/photos/1',
                        removeRecordPhoto: async () => undefined,
                    },
                },
            },
        );

        // The slot shows what the list shows, rather than an empty frame beside a peach in the list.
        await untilVisible('kitchen-ingredient-image-stock');
        expect(screen.queryByTestId('kitchen-ingredient-image-preview')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-image-clear'));
        });
        expect(screen.queryByTestId('kitchen-ingredient-image-stock')).toBeNull();
        expect(screen.getByTestId('kitchen-ingredient-editor-screen-dirty')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        // There is no upload to remove; the removal is what takes the stock picture off.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.removeRecordPhoto).toHaveBeenCalledWith(
                'ingredient',
                String(id),
            );
        });
        expect(repositories.kitchenAdmin.setRecordPhoto).not.toHaveBeenCalled();
        // Only the photo changed, so the record itself is not rewritten.
        expect(repositories.kitchenAdmin.updateIngredient).not.toHaveBeenCalled();
    });

    it('leaves the slot empty once the kitchen has taken the stock picture off', async () => {
        const id = ingredientId(3);
        const stored = ingredient(3, { slug: 'peach', stockPhotoHidden: true });

        await renderStubScreen(<IngredientEditScreen ingredient={String(id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { ...editorReads(() => [stored]), getIngredient: async () => stored },
            },
        });

        await untilVisible('kitchen-ingredient-image');
        expect(screen.queryByTestId('kitchen-ingredient-image-stock')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-image-preview')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-image-clear')).toBeNull();
    });

    it('writes a photo picked on a new record against the record it created', async () => {
        const created = ingredient(9, {
            name: { en: 'Toasted burghul', ar: '' },
            reference: null,
            meta: meta({ status: 'draft' }),
        });

        const realFetch = global.fetch;
        global.fetch = jest.fn(async () => ({
            blob: async () => new Blob(['x'], { type: 'image/png' }),
        })) as unknown as typeof fetch;

        try {
            const { repositories } = await renderStubScreen(
                <IngredientEditScreen ingredient="new" />,
                {
                    session: kitchenManagerSession(),
                    repositories: {
                        kitchenAdmin: {
                            ...editorReads(() => [ingredient(1)]),
                            createIngredient: async () => created,
                            setIngredientAllergens: async () => created,
                            searchNutritionReferences: async () => [USDA_CANDIDATE],
                            setRecordPhoto: async () => 'https://media.test/photos/9',
                            removeRecordPhoto: async () => undefined,
                        },
                    },
                },
            );

            await untilVisible('kitchen-ingredient-name-en-input');
            // A new record has no slug yet, so no stock picture: the slot opens empty.
            expect(screen.queryByTestId('kitchen-ingredient-image-stock')).toBeNull();

            pickerMock.getDocumentAsync.mockResolvedValue({
                canceled: false,
                assets: [{ uri: 'blob:new-photo', name: 'photo.png', mimeType: 'image/png' }],
            });
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-image-pick'));
            });
            await untilVisible('kitchen-ingredient-image-preview');

            await act(async () => {
                fireEvent.changeText(
                    screen.getByTestId('kitchen-ingredient-name-en-input'),
                    'Toasted burghul',
                );
            });
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-category-trigger'));
            });
            await untilVisible('kitchen-ingredient-category-option-store-cupboard');
            await act(async () => {
                fireEvent.press(
                    screen.getByTestId('kitchen-ingredient-category-option-store-cupboard'),
                );
            });
            await chooseStockUnit('kg');
            await selectUsdaReference();
            await answerNoAllergens();

            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
            });

            await waitFor(() => {
                expect(repositories.kitchenAdmin.setRecordPhoto).toHaveBeenCalledWith(
                    expect.objectContaining({
                        subject: 'ingredient',
                        recordId: String(created.id),
                    }),
                );
            });
            expect(repositories.kitchenAdmin.removeRecordPhoto).not.toHaveBeenCalled();
            await waitFor(() => {
                expect(routerMock.__replace).toHaveBeenCalledWith(
                    `/kitchen/ingredients/${String(created.id)}`,
                );
            });
        } finally {
            global.fetch = realFetch;
        }
    });

    it('offers food in Kg, L and Pc, and keeps a unit saved before that', async () => {
        const stored = ingredient(3, { measurementUnit: 'g' });

        await renderStubScreen(<IngredientEditScreen ingredient={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { ...editorReads(() => [stored]), getIngredient: async () => stored },
            },
        });

        await untilVisible('kitchen-ingredient-unit-trigger');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-unit-trigger'));
        });
        await untilVisible('kitchen-ingredient-unit-option-kg');
        for (const unit of ['kg', 'l', 'piece']) {
            expect(screen.getByTestId(`kitchen-ingredient-unit-option-${unit}`)).toBeTruthy();
        }
        // The record's own grams stay on its list, so the field never blanks over them.
        expect(screen.getByTestId('kitchen-ingredient-unit-option-g')).toBeTruthy();
        for (const unit of ['ml', 'pack', 'cup']) {
            expect(screen.queryByTestId(`kitchen-ingredient-unit-option-${unit}`)).toBeNull();
        }
    });

    /** A row priced as the server serves it, and the calls its save makes. */
    const priceDesk = async (row: IngredientAdmin) => {
        let stored = row;
        const setIngredientPrice = jest.fn(async (_id: unknown, price: CostAmount) => {
            stored = {
                ...stored,
                unitPrice: price,
                unitPriceSource: {
                    kind: 'typed',
                    unitCode: 'kg',
                    perStockUnit: true,
                    effectiveFrom: '2026-10-12',
                },
            };
        });
        const updateIngredient = jest.fn(async () => stored);
        await renderStubScreen(<IngredientEditScreen ingredient={String(row.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [stored]),
                    getIngredient: async () => stored,
                    setIngredientPrice,
                    updateIngredient,
                },
            },
        });
        await untilVisible('kitchen-ingredient-unit-price-input');
        const field = () => screen.getByTestId('kitchen-ingredient-unit-price-input');
        const type = async (text: string) => {
            await act(async () => {
                fireEvent.changeText(field(), text);
            });
        };
        const save = async () => {
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
            });
        };
        return { setIngredientPrice, updateIngredient, field, type, save };
    };
    const BOUGHT = {
        kind: 'computed',
        unitCode: 'kg',
        perStockUnit: true,
        effectiveFrom: '2026-10-12',
    } as const;

    it('shows what a stock unit costs today, and saves a typed price without writing the record', async () => {
        const desk = await priceDesk(
            ingredient(3, {
                measurementUnit: 'kg',
                unitPrice: { amount: 2.3, currency: 'USD' },
                unitPriceSource: BOUGHT,
            }),
        );

        expect(desk.field().props.value).toBe('2.30');
        // The suffix is aria-hidden (the label carries the unit for assistive technology).
        expect(
            screen.getByTestId('kitchen-ingredient-unit-price-unit', {
                includeHiddenElements: true,
            }),
        ).toHaveTextContent('USD / Kg');
        expect(screen.getAllByText(/Weekly average of what you paid/)).not.toHaveLength(0);

        await desk.type('4.5');
        await desk.save();

        await waitFor(() => {
            expect(desk.setIngredientPrice).toHaveBeenCalledWith(ingredientId(3), {
                amount: 4.5,
                currency: 'USD',
            });
        });
        expect(desk.updateIngredient).not.toHaveBeenCalled();
        await waitFor(() => {
            expect(desk.field().props.value).toBe('4.50');
        });
        expect(screen.getAllByText(/Typed by hand/)).not.toHaveLength(0);
    });

    it('prices a shared library ingredient without a copy, and keeps the rest of it closed', async () => {
        const desk = await priceDesk(
            ingredient(3, {
                organisationId: null,
                isEditable: false,
                measurementUnit: 'kg',
                unitPrice: { amount: 2.3, currency: 'USD' },
                unitPriceSource: BOUGHT,
            }),
        );

        expect(screen.queryByTestId('kitchen-ingredient-editor-screen-save')).toBeNull();
        await desk.type('3');
        await desk.save();

        await waitFor(() => {
            expect(desk.setIngredientPrice).toHaveBeenCalledWith(ingredientId(3), {
                amount: 3,
                currency: 'USD',
            });
        });
        expect(desk.updateIngredient).not.toHaveBeenCalled();
    });

    it('never sends the price with the record, and refuses one that is not a number', async () => {
        const desk = await priceDesk(
            ingredient(3, {
                measurementUnit: 'kg',
                unitPrice: { amount: 2.3, currency: 'USD' },
                unitPriceSource: BOUGHT,
            }),
        );

        await desk.type('abc');
        await desk.save();
        expect(desk.setIngredientPrice).not.toHaveBeenCalled();

        await desk.type('');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-en-input'), 'Renamed');
        });
        await desk.save();
        await waitFor(() => {
            expect(desk.updateIngredient).toHaveBeenCalledTimes(1);
        });
        const [, request] = desk.updateIngredient.mock.calls[0] as unknown as [unknown, object];
        expect(request).not.toHaveProperty('unitPrice');
        // Emptied is not a price: the one it has comes back.
        expect(desk.setIngredientPrice).not.toHaveBeenCalled();
        await waitFor(() => {
            expect(desk.field().props.value).toBe('2.30');
        });
    });

    it('asks before discarding unsaved changes, and leaves when told to', async () => {
        const record = ingredient(3, { name: { en: 'Discard me', ar: 'اتركني' } });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                },
            },
        });

        await untilVisible('kitchen-ingredient-name-en-input');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-en-input'),
                'Half typed',
            );
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-back'));
        });

        await untilVisible('kitchen-ingredient-editor-screen-unsaved-dialog');
        expect(routerMock.__push).not.toHaveBeenCalled();
        expect(routerMock.__replace).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-unsaved-discard'));
        });

        // Back steps out of the editor; with no history under it, it lands on the list.
        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith('/kitchen/ingredients');
        });
    });

    /**
     * The three fields the form no longer collects, and the write that must not clear them.
     *
     * Kitchen reference, Other names and Notes left the form when the editor was cut down to the
     * design's four sections. They are still on the record and still writable through the contract
     * — this screen simply stopped being where they are edited. That makes the *shape of the
     * request* the thing worth pinning: `UpdateIngredientRequest` treats a field it does not receive
     * as untouched and an explicit `null` as a clear, so a form that posted the three blanks it no
     * longer collects would erase three columns on the first save of any record that had them.
     *
     * This replaces the alias-editing test, which covered a control the form no longer has. What it
     * was really protecting is here instead: the aliases survive the save.
     */
    it('never sends the fields it stopped collecting, so a save cannot clear them', async () => {
        const record = ingredient(3, {
            name: { en: 'Keep my extras', ar: 'احتفظ' },
            aliases: ['Chuck'],
            reference: 'IG-777',
        });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                        updateIngredient: async (_id, request) => ({
                            ...record,
                            meta: { ...record.meta, lockVersion: request.lockVersion + 1 },
                        }),
                    },
                },
            },
        );

        await untilVisible('kitchen-ingredient-name-ar-input');
        // The reference is still *read* — it opens the meta line, as the design draws it — which is
        // exactly the distinction the request has to preserve.
        expect(screen.queryByTestId('kitchen-ingredient-alias-input-input')).toBeNull();

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-ar-input'),
                'اسم جديد',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalled();
        });

        const [, request] = (repositories.kitchenAdmin.updateIngredient as jest.Mock).mock
            .calls[0] as [IngredientId, Record<string, unknown>];
        // Absent, not null. `null` is a clear on this contract and `undefined` is "untouched", and
        // the difference is three columns of somebody else's data.
        expect(request).not.toHaveProperty('aliases');
        expect(request).not.toHaveProperty('reference');
        expect(request).not.toHaveProperty('notes');
    });

    it('edits the composition, and an emptied box clears it', async () => {
        const record = ingredient(3, { composition: 'Garlic, oil' });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                        updateIngredient: async (_id, request) => ({
                            ...record,
                            meta: { ...record.meta, lockVersion: request.lockVersion + 1 },
                        }),
                    },
                },
            },
        );

        await untilVisible('kitchen-ingredient-made-from-input');
        expect(screen.getByTestId('kitchen-ingredient-made-from-input').props.value).toBe(
            'Garlic, oil',
        );

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-made-from-input'), '');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalled();
        });

        const [, request] = (repositories.kitchenAdmin.updateIngredient as jest.Mock).mock
            .calls[0] as [IngredientId, Record<string, unknown>];
        expect(request).toHaveProperty('composition', null);
    });

    /*
     * The mass of one stock unit, and the three things that are true about it.
     *
     * It is asked only where the answer is not already known — a kilogram weighs a kilogram, and a
     * field beside one would invite an operator to restate the unit table. It prefills from the
     * record like every other figure. And it does *not* survive a change of unit: this form sends
     * `gramsPerUnit` on every save, so a litre's mass left sitting in the box after a switch to
     * kilograms would be written onto the row as the mass of a kilogram — a number nothing
     * downstream can tell is wrong.
     */
    it('asks what one unit weighs only where the unit is not already a mass', async () => {
        const litres = ingredient(11, { measurementUnit: 'l', gramsPerUnit: 1080 });

        await renderStubScreen(<IngredientEditScreen ingredient={String(litres.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [litres]),
                    getIngredient: async () => litres,
                },
            },
        });

        await openIngredientStep('measurement');
        await untilVisible('kitchen-ingredient-grams-per-unit-input');
        expect(screen.getByTestId('kitchen-ingredient-grams-per-unit-input').props.value).toBe(
            '1080',
        );
    });

    it('does not ask what a kilogram weighs', async () => {
        const kilos = ingredient(12, { measurementUnit: 'kg' });

        await renderStubScreen(<IngredientEditScreen ingredient={String(kilos.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [kilos]),
                    getIngredient: async () => kilos,
                },
            },
        });

        await openIngredientStep('measurement');
        await untilVisible('kitchen-ingredient-unit-trigger');
        expect(screen.queryByTestId('kitchen-ingredient-grams-per-unit')).toBeNull();
        // Nor how many items a kilogram holds: that question is asked only of pieces.
        expect(screen.queryByTestId('kitchen-ingredient-items-per-unit')).toBeNull();
    });

    it('clears the mass when the stock unit moves, so a litre never weighs a kilogram', async () => {
        const litres = ingredient(13, { measurementUnit: 'l', gramsPerUnit: 1080 });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(litres.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [litres]),
                        getIngredient: async () => litres,
                        updateIngredient: async (_id, request) => ({
                            ...litres,
                            meta: { ...litres.meta, lockVersion: request.lockVersion + 1 },
                        }),
                    },
                },
            },
        );

        await openIngredientStep('measurement');
        await untilVisible('kitchen-ingredient-grams-per-unit-input');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-unit-trigger'));
        });
        await untilVisible('kitchen-ingredient-unit-option-kg');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-unit-option-kg'));
        });

        // The field goes with the figure: a mass unit is not asked what it weighs.
        expect(screen.queryByTestId('kitchen-ingredient-grams-per-unit')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalled();
        });

        const [, request] = (repositories.kitchenAdmin.updateIngredient as jest.Mock).mock
            .calls[0] as [IngredientId, Record<string, unknown>];
        // `null`, not absent: the row has a mass today and the save has to take it away.
        expect(request.gramsPerUnit).toBeNull();
        expect(request.measurementUnit).toBe('kg');
    });

    it('saves a recipe-derived ingredient without a mass the server would refuse (HA-38)', async () => {
        const derived = ingredient(14, {
            measurementUnit: 'l',
            gramsPerUnit: 1080,
            nutritionDerivedFromVersionId: RecipeVersionId.unsafe(
                '01935f6d-0000-7000-8000-00000000f014',
            ),
        });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(derived.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [derived]),
                        getIngredient: async () => derived,
                        updateIngredient: async (_id, request) => ({
                            ...derived,
                            meta: { ...derived.meta, lockVersion: request.lockVersion + 1 },
                        }),
                    },
                },
            },
        );

        await untilVisible('kitchen-ingredient-name-ar-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-ar-input'), 'صلصة');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalled();
        });
        const [, request] = (repositories.kitchenAdmin.updateIngredient as jest.Mock).mock
            .calls[0] as [IngredientId, Record<string, unknown>];
        expect(request).not.toHaveProperty('gramsPerUnit');
        expect(request.name).toEqual({ en: derived.name.en, ar: 'صلصة' });
    });
});

/* ------------------------------------------------------------------------------------------------
 * Nutrition per 100 g
 * ---------------------------------------------------------------------------------------------- */

/**
 * The figures come from the database, and the editor only reads them.
 *
 * They are **drawn from the record** — an em dash where it holds none, never a zero. There is **no
 * input** to type into, and the save **never sends `per100g`**, so a save can neither change the
 * figures nor clear them. The estimate flag and the note are a claim *about* the figures and stay
 * editable, sent on their own. And a record whose figures a published recipe **derives** gets
 * neither, because the server refuses both on a derivation.
 */
/**
 * A recipe's "No price yet" on a food ingredient. Food is priced off its receipts, never typed, so
 * the fix is posting one: the tray's card opens the receipt form on this ingredient, with the way
 * back to the recipe that asked.
 */
describe('a food ingredient with no price, sent from a recipe', () => {
    const RECIPE_RETURN = '/kitchen/recipes/01a08514-be2f-717f-96bd-8087ebf66134';

    it('opens the receipt form on the ingredient, returning to the recipe', async () => {
        const record = ingredient(92);
        await renderStubScreen(
            <IngredientEditScreen
                ingredient={String(record.id)}
                needs="price"
                returnTo={RECIPE_RETURN}
            />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                    },
                },
            },
        );

        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-record-delivery');
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-record-delivery'));
            });
        });
        await waitFor(() => {
            expect(routerMock.__push).toHaveBeenCalledWith(
                `/kitchen/procurement/new?ingredient=${String(record.id)}&returnTo=${encodeURIComponent(
                    encodeURIComponent(RECIPE_RETURN),
                )}`,
            );
        });
    });

    it('points at the price field for someone who may not post a receipt', async () => {
        const record = ingredient(93);
        await renderStubScreen(
            <IngredientEditScreen
                ingredient={String(record.id)}
                needs="price"
                returnTo={RECIPE_RETURN}
            />,
            {
                session: kitchenManagerSession({
                    activeContext: testActiveContext({
                        permissions: KITCHEN_MANAGER_PERMISSIONS.filter(
                            (permission) => permission !== 'inventory.manage_organisation',
                        ),
                    }),
                }),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                    },
                },
            },
        );

        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-fix-price');
            expect(screen.queryByTestId('kitchen-ingredient-record-delivery')).toBeNull();
        });
    });
});

describe('USDA lookup and allergen review', () => {
    it('searches only on submission and explains an empty response', async () => {
        const onChange = jest.fn();
        const { repositories } = await renderStubScreen(
            <NutritionReferencePicker name="salt" value={null} onChange={onChange} />,
            {
                repositories: { kitchenAdmin: { searchNutritionReferences: async () => [] } },
            },
        );
        expect(repositories.kitchenAdmin.searchNutritionReferences).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByTestId('nutrition-reference-search'));
        await untilVisible('nutrition-reference-empty');
        expect(repositories.kitchenAdmin.searchNutritionReferences).toHaveBeenCalledWith('salt');
        expect(onChange).not.toHaveBeenCalled();
    });

    it('shows unsuitable candidates without permitting selection', async () => {
        const onChange = jest.fn();
        await renderStubScreen(
            <NutritionReferencePicker name="sauce" value={null} onChange={onChange} />,
            {
                repositories: {
                    kitchenAdmin: {
                        searchNutritionReferences: async () => [
                            {
                                ...USDA_CANDIDATE,
                                suitable: false,
                                reasons: ['Missing fibre'],
                                missing_nutrients: ['fibre'],
                            },
                        ],
                    },
                },
            },
        );
        await fireEvent.press(screen.getByTestId('nutrition-reference-search'));
        await untilVisible('nutrition-reference-select-usda:12345');
        expect(screen.getByTestId('nutrition-reference-select-usda:12345')).toBeDisabled();
        await fireEvent.press(screen.getByTestId('nutrition-reference-select-usda:12345'));
        expect(onChange).not.toHaveBeenCalled();
        expect(screen.getByTestId('nutrition-reference-missing-usda:12345')).toBeTruthy();
        expect(screen.queryByTestId('nutrition-reference-basis-usda:12345')).toBeNull();
    });

    it('names a per-ml basis, and never draws an empty "Missing" tag', async () => {
        await renderStubScreen(
            <NutritionReferencePicker name="louisiana sauce" value={null} onChange={jest.fn()} />,
            {
                repositories: {
                    kitchenAdmin: {
                        searchNutritionReferences: async () => [
                            {
                                ...USDA_CANDIDATE,
                                ref: 'usda:1909200',
                                data_type: 'Branded',
                                suitable: false,
                                reasons: ['A confirmed gram basis is required.'],
                                missing_nutrients: [],
                                unsupported_basis: true,
                            },
                            USDA_CANDIDATE,
                        ],
                    },
                },
            },
        );
        await fireEvent.press(screen.getByTestId('nutrition-reference-search'));
        await untilVisible('nutrition-reference-basis-usda:1909200');
        expect(screen.queryByTestId('nutrition-reference-missing-usda:1909200')).toBeNull();
        expect(screen.getByTestId('nutrition-reference-select-usda:1909200')).toBeDisabled();
        expect(screen.getByTestId('nutrition-reference-select-usda:12345')).not.toBeDisabled();
    });

    it('confirms unchanged pending mappings using review evidence and the snapshot token', async () => {
        const record = ingredient(91, {
            allergens: [
                mapping('milk', { verification: 'requires_review', layer: 'organisation_overlay' }),
            ],
            allergenReviewToken: 'b'.repeat(64),
            allergenReviewRequired: true,
        });
        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                        confirmIngredientAllergens: async () => ({
                            ...record,
                            allergenReviewRequired: false,
                        }),
                    },
                },
            },
        );
        await untilVisible('allergen-review-evidence-input');
        expect(screen.getByTestId('allergen-review-confirm')).toBeDisabled();
        await fireEvent.changeText(
            screen.getByTestId('allergen-review-evidence-input'),
            'Supplier label checked',
        );
        await fireEvent.press(screen.getByTestId('allergen-review-confirm'));
        await waitFor(() =>
            expect(repositories.kitchenAdmin.confirmIngredientAllergens).toHaveBeenCalledWith(
                record.id,
                {
                    reviewToken: 'b'.repeat(64),
                    evidence: 'Supplier label checked',
                    confirmNoAllergens: false,
                },
            ),
        );
        expect(repositories.kitchenAdmin.setIngredientAllergens).not.toHaveBeenCalled();
    });
});

describe('nutrition per 100 g', () => {
    it('draws every figure the record carries, and offers nothing to type into', async () => {
        const record = ingredient(20, { per100g: per100gFacts(), nutritionEstimated: false });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                },
            },
        });

        await openIngredientStep('nutrition');
        await untilVisible('kitchen-ingredient-nutrition-grid-figure-energy-value');

        expect(
            screen.getByTestId('kitchen-ingredient-nutrition-grid-figure-energy-value'),
        ).toHaveTextContent(/^53/);
        // The eighth card is drawn whether or not the record has it, as an em dash — absent is
        // not zero.
        expect(
            screen.getByTestId('kitchen-ingredient-nutrition-grid-figure-saturated_fat-value'),
        ).toHaveTextContent('—');
        expect(screen.queryByTestId('kitchen-ingredient-nutrient-energy-input')).toBeNull();
    });

    it('sends the confirmed reference while keeping figures and provenance server-managed', async () => {
        const record = ingredient(21, { per100g: per100gFacts() });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                        searchNutritionReferences: async () => [USDA_CANDIDATE],
                        updateIngredient: async (_id, request) => ({
                            ...record,
                            meta: { ...record.meta, lockVersion: request.lockVersion + 1 },
                        }),
                    },
                },
            },
        );

        await openIngredientStep('nutrition');
        expect(screen.queryByTestId('kitchen-ingredient-nutrition-estimated-control')).toBeNull();
        await selectUsdaReference();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalled();
        });

        const [, request] = (repositories.kitchenAdmin.updateIngredient as jest.Mock).mock
            .calls[0] as [IngredientId, Record<string, unknown>];

        // Absent, not `null`: a missing field is untouched, and `null` would clear the figures.
        expect(request).not.toHaveProperty('per100g');
        expect(request).not.toHaveProperty('nutritionEstimated');
        expect(request).not.toHaveProperty('nutritionNote');
        expect(request.nutritionReference).toEqual({
            ref: 'usda:12345',
            sourceHash: 'a'.repeat(64),
            confirmed: true,
        });
    });

    it('draws the selected match’s figures before the save', async () => {
        const record = ingredient(22, { per100g: per100gFacts() });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                        searchNutritionReferences: async () => [USDA_CANDIDATE],
                    },
                },
            },
        );

        await openIngredientStep('nutrition');
        await untilVisible('kitchen-ingredient-nutrition-grid-figure-energy-value');
        expect(
            screen.getByTestId('kitchen-ingredient-nutrition-grid-figure-energy-value'),
        ).toHaveTextContent(/^53/);

        await selectUsdaReference();

        // The candidate's 100 kcal, and an em dash where it carries no figure — not the old 53.
        expect(
            screen.getByTestId('kitchen-ingredient-nutrition-grid-figure-energy-value'),
        ).toHaveTextContent(/^100/);
        expect(
            screen.getByTestId('kitchen-ingredient-nutrition-grid-figure-protein-value'),
        ).toHaveTextContent('—');
        expect(repositories.kitchenAdmin.updateIngredient).not.toHaveBeenCalled();
    });

    it('offers no inputs on a record whose figures a published recipe derives', async () => {
        const record = ingredient(23, {
            per100g: per100gFacts(),
            nutritionDerivedFromVersionId: RecipeVersionId.unsafe(
                '01935f6d-0000-7000-8000-0000000f0001',
            ),
        });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                        updateIngredient: async (_id, request) => ({
                            ...record,
                            meta: { ...record.meta, lockVersion: request.lockVersion + 1 },
                        }),
                    },
                },
            },
        );

        await openIngredientStep('nutrition');
        await untilVisible('kitchen-ingredient-nutrition-panel');

        // Not "the inputs are disabled" — they are not rendered, which is the difference between a
        // path that is closed and one that is merely guarded.
        expect(screen.queryByTestId('kitchen-ingredient-nutrient-energy')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-nutrition-estimated')).toBeNull();
        expect(screen.getByTestId('kitchen-ingredient-nutrition-derived')).toBeTruthy();

        // And the save says nothing about nutrition at all. `null` would be a clear, and a clear on
        // a derivation is a 422 that would take the rest of the save down with it.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalled();
        });

        const [, request] = (repositories.kitchenAdmin.updateIngredient as jest.Mock).mock
            .calls[0] as [IngredientId, Record<string, unknown>];

        expect(request).not.toHaveProperty('per100g');
        expect(request).not.toHaveProperty('nutritionEstimated');
        expect(request).not.toHaveProperty('nutritionNote');
    });
});

/* ------------------------------------------------------------------------------------------------
 * Allergen mapping
 * ---------------------------------------------------------------------------------------------- */

/**
 * The allergen determination.
 *
 * A row the caller cannot write (a shared-library row as a kitchen sees it) shows the determination
 * as chips and offers no control. A row it can write gets the editor: one choice per class, saved
 * as the whole set, and an empty set confirmed in so many words — the server records that as
 * "assessed, carries nothing", which is what lets a recipe using a new ingredient publish (report
 * blocker B1). The upgrade-only rule stays the server's to enforce.
 */
describe('composition and allergens', () => {
    it('shows a read-only determination as chips and offers no way to change one', async () => {
        const record = platformIngredient(6, {
            allergens: [
                mapping('gluten', { containment: 'contains' }),
                mapping('sesame', { containment: 'may_contain' }),
            ],
        });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                    },
                },
            },
        );

        await openIngredientStep('allergens');
        await untilVisible('kitchen-ingredient-composition');

        expect(screen.getByTestId('kitchen-ingredient-allergen-gluten')).toBeTruthy();
        expect(screen.getByTestId('kitchen-ingredient-allergen-sesame')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-ingredient-mapping-save')).toBeNull();
        expect(repositories.kitchenAdmin.setIngredientAllergens).not.toHaveBeenCalled();
    });

    it('lets a kitchen confirm its own new ingredient carries no allergens', async () => {
        const record = ingredient(9, { allergens: [], allergensAssessedClear: false });
        const writes: unknown[] = [];

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                    setIngredientAllergens: async (_id, request) => {
                        writes.push(request.mappings);
                        return { ...record, allergensAssessedClear: true };
                    },
                },
            },
        });

        // "Not recorded" is the issue tray's card, docked beside the page at a desk's width.
        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-mapping-unassessed');
        });
        // Nothing to save until it is answered.
        expect(screen.queryByTestId('kitchen-ingredient-mapping-save')).toBeNull();
        await answerNoAllergens();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-mapping-save'));
        });

        await waitFor(() => {
            expect(writes).toEqual([[]]);
        });
    });

    it('says plainly that a checked ingredient carries no allergens, with one way to confirm it', async () => {
        const record = ingredient(9, { allergens: [], allergensAssessedClear: true });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { ...editorReads(() => [record]), getIngredient: async () => record },
            },
        });

        await untilVisible('kitchen-ingredient-mapping-clear');
        expect(screen.getByTestId('kitchen-ingredient-allergens-none-badge')).toHaveTextContent(
            /No allergens/,
        );
        // No second, evidence-based "confirm none" beside the first.
        expect(screen.queryByTestId('ingredient-allergen-confirmation')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-mapping-unassessed')).toBeNull();
    });

    it('sends "no allergens" ticked on a new ingredient with the create itself', async () => {
        const created = ingredient(9, {
            name: { en: 'Toasted burghul', ar: '' },
            reference: null,
            meta: meta({ status: 'draft', lockVersion: 3 }),
        });
        const { repositories } = await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [ingredient(1)]),
                    createIngredient: async () => created,
                    searchNutritionReferences: async () => [USDA_CANDIDATE],
                },
            },
        });

        await untilVisible('kitchen-ingredient-name-en-input');
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-en-input'),
                'Toasted burghul',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-category-trigger'));
        });
        await untilVisible('kitchen-ingredient-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-category-option-store-cupboard'),
            );
        });
        await chooseStockUnit('kg');
        await selectUsdaReference();
        await answerNoAllergens();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.createIngredient).toHaveBeenCalledWith(
                expect.objectContaining({ allergens: [] }),
            );
        });
        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                `/kitchen/ingredients/${String(created.id)}`,
            );
        });
    });

    it('asks an older ingredient for what it lacks the next time it is saved', async () => {
        const record = ingredient(12, { per100g: null, allergensAssessedClear: false });
        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [record]),
                        getIngredient: async () => record,
                    },
                },
            },
        );

        await untilVisible('kitchen-ingredient-name-en-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-en-input'), 'Sumac');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });
        await untilVisible('kitchen-ingredient-tray-blocked');
        expect(repositories.kitchenAdmin.updateIngredient).not.toHaveBeenCalled();
    });

    it('takes the nutrition typed by hand, all eight figures, zero included', async () => {
        const created = ingredient(9, { name: { en: 'Mastic', ar: '' }, reference: null });
        const { repositories } = await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [ingredient(1)]),
                    createIngredient: async () => created,
                    searchNutritionReferences: async () => [],
                },
            },
        });

        await untilVisible('kitchen-ingredient-name-en-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-en-input'), 'Mastic');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-category-trigger'));
        });
        await untilVisible('kitchen-ingredient-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-category-option-store-cupboard'),
            );
        });
        await chooseStockUnit('kg');
        await answerNoAllergens();

        await act(async () => {
            fireEvent.press(screen.getByTestId('nutrition-reference-by-hand'));
        });
        const figures = {
            energy: '320',
            protein: '0.5',
            carbohydrate: '79',
            fat: '1',
            fibre: '0',
            sugars: '0',
            saturatedFat: '0',
        };
        for (const [key, value] of Object.entries(figures)) {
            await act(async () => {
                fireEvent.changeText(screen.getByTestId(`nutrition-typed-${key}-input`), value);
            });
        }

        // Sodium is still blank: a blank is not a zero.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });
        await untilVisible('kitchen-ingredient-tray-blocked');
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('nutrition-typed-sodium-input'), '5');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });
        await waitFor(() => {
            expect(repositories.kitchenAdmin.createIngredient).toHaveBeenCalledWith(
                expect.objectContaining({
                    allergens: [],
                    nutritionTyped: {
                        energy: 320,
                        protein: 0.5,
                        carbohydrate: 79,
                        fat: 1,
                        fibre: 0,
                        sugars: 0,
                        saturatedFat: 0,
                        sodium: 5,
                    },
                }),
            );
        });
    });

    it('stops the record Save from discarding unsaved allergen choices (HA-39)', async () => {
        const record = ingredient(10, { allergens: [], allergensAssessedClear: false });
        const updateIngredient = jest.fn(async () => record);

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                    updateIngredient,
                },
            },
        });

        await untilVisible('allergen-answer-by-hand');
        await act(async () => {
            fireEvent.press(screen.getByTestId('allergen-answer-by-hand'));
        });
        await untilVisible('kitchen-ingredient-mapping-milk-contains');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-mapping-milk-contains'));
        });

        // The page counts it as unsaved…
        await untilVisible('kitchen-ingredient-editor-screen-dirty');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        // …and the record Save, which would remount the allergen editor, does not run: it says why.
        await untilVisible('kitchen-ingredient-tray-blocked');
        expect(updateIngredient).not.toHaveBeenCalled();
    });

    it('records a ticked allergen box as "contains"', async () => {
        const record = ingredient(11, { allergens: [], allergensAssessedClear: false });
        const writes: unknown[] = [];

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                    setIngredientAllergens: async (_id, request) => {
                        writes.push(request.mappings.map((m) => [m.allergenCode, m.containment]));
                        return record;
                    },
                },
            },
        });

        await untilVisible('allergen-answer-by-hand');
        await act(async () => {
            fireEvent.press(screen.getByTestId('allergen-answer-by-hand'));
        });
        await untilVisible('kitchen-ingredient-mapping-milk-contains');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-mapping-milk-contains'));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-mapping-save'));
        });

        await waitFor(() => {
            expect(writes).toEqual([[['milk', 'contains']]]);
        });
    });

    it('opens a set a product lookup recorded as its rows, with nothing to save yet', async () => {
        const record = ingredient(12, {
            allergens: [mapping('milk', { lookupSource: { source_hash: 'abc', ref: 'off:1' } })],
        });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { ...editorReads(() => [record]), getIngredient: async () => record },
            },
        });

        await untilVisible('ingredient-allergen-recorded-milk');
        expect(screen.getByTestId('kitchen-ingredient-mapping-milk')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-ingredient-mapping-milk-changed')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-mapping-save')).toBeNull();
    });

    it('opens a set the master list brought in as its rows, with nothing to save yet', async () => {
        const record = ingredient(13, {
            allergens: [mapping('gluten', { source: 'master_list' })],
        });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { ...editorReads(() => [record]), getIngredient: async () => record },
            },
        });

        await untilVisible('ingredient-allergen-recorded-gluten');
        expect(screen.getByTestId('kitchen-ingredient-mapping-gluten')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-ingredient-mapping-save')).toBeNull();
    });

    it('renders the quarantine a write elsewhere put the record into', async () => {
        // The store quarantines an ingredient whose dropped allergen a *published* recipe derives
        // from it — the burghul/pita contradiction the master plan calls out. The determination is
        // no longer changed from this screen, so what the editor still owns is the *rendering*: a
        // record that comes back `review_required` says so, rather than looking publishable.
        const record = ingredient(7, {
            meta: meta({ status: 'review_required' }),
            allergens: [],
        });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                },
            },
        });

        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-quarantine');
        });
        expect(screen.getByTestId('kitchen-ingredient-editor-screen-status')).toHaveTextContent(
            /Awaiting review/,
        );
    });
});

/* ------------------------------------------------------------------------------------------------
 * Optimistic concurrency
 * ---------------------------------------------------------------------------------------------- */

describe('optimistic concurrency', () => {
    it('offers reload-or-keep when somebody else has moved the record on', async () => {
        const id = ingredientId(8);
        // The record as the server holds it. The test moves this on mid-flight, exactly as another
        // tab would, and the write rule below is the server's own: a stale `lockVersion` is refused.
        let stored = ingredient(8, {
            name: { en: 'Conflict me', ar: 'تعارض' },
            meta: meta({ lockVersion: 1 }),
        });

        const { repositories } = await renderStubScreen(
            <IngredientEditScreen ingredient={String(id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [stored]),
                        getIngredient: async () => stored,
                        updateIngredient: async (_id, request) => {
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
                                meta: {
                                    ...stored.meta,
                                    lockVersion: request.lockVersion + 1,
                                },
                            };
                            return stored;
                        },
                    },
                },
            },
        );

        await untilVisible('kitchen-ingredient-name-en-input');

        // Somebody else saves the same row. The editor is now holding a version the server has
        // already superseded — which is exactly the state `If-Match` exists to detect.
        stored = {
            ...stored,
            notes: 'Changed by the other tab.',
            meta: { ...stored.meta, lockVersion: 2 },
        };

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-en-input'),
                'My version',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await untilVisible('kitchen-ingredient-editor-screen-conflict-dialog');

        // The record was not overwritten: one attempt, refused, and the other tab's write stands.
        expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalledTimes(1);
        expect(stored.name.en).toBe('Conflict me');
        expect(stored.notes).toBe('Changed by the other tab.');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-conflict-reload'));
        });

        await waitFor(() => {
            expect(
                screen.queryByTestId('kitchen-ingredient-editor-screen-conflict-dialog-title'),
            ).toBeNull();
        });
        // Reloading takes the other version, local edits and all.
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-ingredient-name-en-input').props.value).toBe(
                'Conflict me',
            );
        });
    });
});

/* ------------------------------------------------------------------------------------------------
 * The allergen reference
 * ---------------------------------------------------------------------------------------------- */

describe('the allergen class reference', () => {
    // It is a Catalogue list now, so the per-column cells only exist above `md` — see `atDeskWidth`.
    atDeskWidth();

    it('lists the fourteen classes and offers no way to change one', async () => {
        await renderStubScreen(<AllergenClassesScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { listAllergenClasses: async () => ALLERGEN_CLASSES },
            },
        });

        await untilVisible('kitchen-allergen-classes-table');

        expect(ALLERGEN_CLASSES).toHaveLength(14);
        // The count is the Lens bar's All figure every other Catalogue page opens with — the same
        // number, where a reader now looks for it.
        expect(
            screen.getByTestId('kitchen-allergen-classes-toolbar-figure-all-value'),
        ).toHaveTextContent(/14/);
        // No governance banner: the team's no-helper-copy rule.
        expect(screen.queryByTestId('kitchen-allergen-classes-governance')).toBeNull();

        for (const entry of ALLERGEN_CLASSES) {
            expect(
                screen.getByTestId(`kitchen-allergen-class-${String(entry.code)}-name`),
            ).toBeTruthy();
        }

        // Sulphites carry a stated threshold; most classes carry none, and that is printed.
        const sulphites = ALLERGEN_CLASSES.find((entry) => entry.declarationThreshold !== null);
        expect(sulphites).toBeDefined();
        expect(
            screen.getByTestId(`kitchen-allergen-class-${String(sulphites?.code)}-threshold`),
        ).toHaveTextContent(new RegExp(String(sulphites?.declarationThreshold?.value)));

        // Nothing here writes, which is the claim this test has always been making and now has to
        // make against a row that *has* controls. View is the only one, and the header carries no
        // primary: an allergen code is a regulatory identity the platform owns, and
        // `listAllergenClasses` has no writer beside it.
        expect(screen.queryByTestId('kitchen-allergen-classes-toolbar-create')).toBeNull();
        expect(screen.queryByTestId('kitchen-allergen-classes-toolbar-import')).toBeNull();
        expect(screen.queryByTestId('kitchen-allergen-classes-toolbar-export')).toBeNull();

        const first = ALLERGEN_CLASSES[0];
        expect(first).toBeDefined();
        expect(
            screen.getByTestId(`kitchen-allergen-class-${String(first?.code)}-view`),
        ).toBeTruthy();
        expect(
            screen.queryByTestId(`kitchen-allergen-class-${String(first?.code)}-open`),
        ).toBeNull();
        expect(
            screen.queryByTestId(`kitchen-allergen-class-${String(first?.code)}-archive`),
        ).toBeNull();
    });

    it('narrows to one market from the Markets header, and counts what it narrowed to', async () => {
        // Lupin is the one class only the EU requires; molluscs are required by no market at all.
        const classes = ALLERGEN_CLASSES.map((entry) =>
            String(entry.code) === 'lupin'
                ? { ...entry, markets: ['EU'] }
                : String(entry.code) === 'molluscs'
                  ? { ...entry, markets: [] }
                  : entry,
        );
        await renderStubScreen(<AllergenClassesScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listAllergenClasses: async () => classes } },
        });
        await untilVisible('kitchen-allergen-classes-table');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-allergen-classes-column-markets-trigger'));
        });
        await untilVisible('kitchen-allergen-classes-column-markets-GCC');
        expect(screen.getByTestId('kitchen-allergen-classes-column-markets-EU')).toBeTruthy();
        // "No market requires it" is offered because a class really is in that position.
        expect(screen.getByTestId('kitchen-allergen-classes-column-markets-none')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-allergen-classes-column-markets-GCC'));
        });

        // Every class but the EU-only one and the unregulated one: twelve, and the result says so.
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-allergen-class-lupin-name')).toBeNull();
        });
        expect(screen.queryByTestId('kitchen-allergen-class-molluscs-name')).toBeNull();
        expect(screen.getByTestId('kitchen-allergen-class-gluten-name')).toBeTruthy();
        expect(screen.getByTestId('kitchen-allergen-classes-toolbar-result')).toHaveTextContent(
            '12 of 14',
        );

        // The desk menu closes on a pick: open it again unless it is still on screen.
        if (screen.queryByTestId('kitchen-allergen-classes-column-markets-none') === null) {
            await act(async () => {
                fireEvent.press(
                    screen.getByTestId('kitchen-allergen-classes-column-markets-trigger'),
                );
            });
        }
        await untilVisible('kitchen-allergen-classes-column-markets-none');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-allergen-classes-column-markets-none'));
        });

        await waitFor(() => {
            expect(screen.getByTestId('kitchen-allergen-class-molluscs-name')).toBeTruthy();
        });
        expect(screen.queryByTestId('kitchen-allergen-class-gluten-name')).toBeNull();
        expect(screen.getByTestId('kitchen-allergen-classes-toolbar-result')).toHaveTextContent(
            '1 of 14',
        );
    });
});

const ALLERGEN_CANDIDATE: AllergenReferenceCandidate = {
    ref: 'off:3017620422003',
    provider: 'open_food_facts',
    label: 'Hazelnut spread',
    brand: 'Example',
    source_url: 'https://world.openfoodfacts.org/product/3017620422003',
    attribution: 'Open Food Facts — ODbL',
    mappings: [{ allergen_code: 'milk', containment: 'contains', source_tag: 'en:milk' }],
    unmapped_terms: [],
    source_hash: 'c'.repeat(64),
    retrieved_at: '2026-10-15T00:00:00Z',
    importable: true,
    selection_token: 'signed-selection',
};

/** The allergen answer, held the way the form holds it. */
function AnswerHarness({
    initial = null,
    onChange,
}: {
    readonly initial?: AllergenAnswer | null;
    readonly onChange?: (next: AllergenAnswer | null) => void;
}) {
    const [value, setValue] = useState<AllergenAnswer | null>(initial);
    return (
        <AllergenAnswerPanel
            name="spread"
            classes={ALLERGEN_CLASSES}
            value={value}
            onChange={(next) => {
                setValue(next);
                onChange?.(next);
            }}
        />
    );
}

const LISTS_NOTHING: AllergenReferenceCandidate = {
    ...ALLERGEN_CANDIDATE,
    mappings: [],
    importable: false,
    selection_token: null,
};

describe('the allergen answer (Open Food Facts, or by hand)', () => {
    it('only searches when asked, and says when nothing was found', async () => {
        const onChange = jest.fn();
        const { repositories } = await renderStubScreen(<AnswerHarness onChange={onChange} />, {
            repositories: {
                kitchenAdmin: {
                    searchAllergenReferences: async () => ({ candidates: [], notices: [] }),
                },
            },
        });
        expect(repositories.kitchenAdmin.searchAllergenReferences).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByTestId('allergen-answer-search'));
        await untilVisible('allergen-answer-nothing');
        expect(repositories.kitchenAdmin.searchAllergenReferences).toHaveBeenCalledWith({
            query: 'spread',
        });
        // Nothing found is not "no allergens".
        expect(onChange).not.toHaveBeenCalled();
    });

    it('says the search is down, with a way to answer by hand', async () => {
        await renderStubScreen(<AnswerHarness />, {
            repositories: {
                kitchenAdmin: {
                    searchAllergenReferences: async () => ({
                        candidates: [],
                        notices: ['open_food_facts.throttled'],
                    }),
                },
            },
        });
        await fireEvent.press(screen.getByTestId('allergen-answer-search'));
        await untilVisible('allergen-answer-down');
        expect(screen.queryByTestId('allergen-answer-nothing')).toBeNull();
        await fireEvent.press(screen.getByTestId('allergen-answer-by-hand'));
        await untilVisible('allergen-answer-grid');
    });

    it('asks for an answer when every product lists nothing, and never offers one to pick', async () => {
        const onChange = jest.fn();
        await renderStubScreen(<AnswerHarness onChange={onChange} />, {
            repositories: {
                kitchenAdmin: {
                    searchAllergenReferences: async () => ({
                        candidates: [LISTS_NOTHING],
                        notices: [],
                    }),
                },
            },
        });
        await fireEvent.press(screen.getByTestId('allergen-answer-search'));
        await untilVisible('allergen-answer-none-listed');
        expect(onChange).not.toHaveBeenCalled();

        await fireEvent.press(screen.getByTestId('allergen-answer-see-products'));
        await untilVisible('allergen-reference-lists-none-off:3017620422003');
        expect(screen.queryByTestId('allergen-reference-select-off:3017620422003')).toBeNull();
    });

    it('takes "no allergens" ticked in the amber box as the answer', async () => {
        const onChange = jest.fn();
        await renderStubScreen(<AnswerHarness onChange={onChange} />, {
            repositories: {
                kitchenAdmin: {
                    searchAllergenReferences: async () => ({
                        candidates: [LISTS_NOTHING],
                        notices: [],
                    }),
                },
            },
        });
        await fireEvent.press(screen.getByTestId('allergen-answer-search'));
        await untilVisible('allergen-answer-none-listed-tick');
        await fireEvent.press(screen.getByTestId('allergen-answer-none-listed-tick-control'));
        expect(onChange).toHaveBeenLastCalledWith(
            expect.objectContaining({ kind: 'hand', none: true }),
        );
    });

    it('draws a picked product as a card, with what it contains and what it does not list', async () => {
        await renderStubScreen(<AnswerHarness />, {
            repositories: {
                kitchenAdmin: {
                    searchAllergenReferences: async () => ({
                        candidates: [ALLERGEN_CANDIDATE],
                        notices: [],
                    }),
                },
            },
        });
        await fireEvent.press(screen.getByTestId('allergen-answer-search'));
        await untilVisible('allergen-reference-select-off:3017620422003');
        await fireEvent.press(screen.getByTestId('allergen-reference-select-off:3017620422003'));

        await untilVisible('allergen-answer-product');
        expect(screen.getByTestId('allergen-answer-product-group-contains')).toHaveTextContent(
            /milk/i,
        );
        expect(
            screen.getByTestId('allergen-answer-product-group-not-listed-count'),
        ).toHaveTextContent(String(ALLERGEN_CLASSES.length - 1));
        expect(screen.getByTestId('allergen-answer-product-footnote')).toHaveTextContent(
            /Picked by you/,
        );

        // Change lists the products again, the one in use marked.
        await fireEvent.press(screen.getByTestId('allergen-answer-change'));
        await untilVisible('allergen-reference-in-use-off:3017620422003');
    });

    it('opens "Edit by hand" from the product, and marks a row the reader changed', async () => {
        const onChange = jest.fn();
        await renderStubScreen(
            <AnswerHarness
                initial={{ kind: 'product', candidate: ALLERGEN_CANDIDATE, how: 'matched' }}
                onChange={onChange}
            />,
        );
        await untilVisible('allergen-answer-edit');
        await fireEvent.press(screen.getByTestId('allergen-answer-edit'));

        await untilVisible('allergen-answer-grid');
        expect(
            screen.getByTestId('kitchen-ingredient-mapping-milk-contains').props.accessibilityState
                ?.checked,
        ).toBe(true);
        expect(screen.queryByTestId('kitchen-ingredient-mapping-milk-changed')).toBeNull();

        await fireEvent.press(screen.getByTestId('kitchen-ingredient-mapping-sesame-may_contain'));
        expect(screen.getByTestId('kitchen-ingredient-mapping-sesame-changed')).toBeTruthy();
        expect(onChange).toHaveBeenLastCalledWith(
            expect.objectContaining({ kind: 'hand', none: false }),
        );
    });

    it('saves a product on a saved record through its review token, with no second tick', async () => {
        const record = ingredient(90, {
            allergenReviewToken: 'b'.repeat(64),
            allergens: [],
            allergensAssessedClear: false,
        });
        const { repositories } = await renderStubScreen(
            <IngredientAllergenEditor ingredient={record} classes={ALLERGEN_CLASSES} />,
            {
                repositories: {
                    kitchenAdmin: {
                        searchAllergenReferences: async () => ({
                            candidates: [ALLERGEN_CANDIDATE],
                            notices: [],
                        }),
                        importIngredientAllergenReference: async () => record,
                    },
                },
            },
        );
        await untilVisible('allergen-reference-select-off:3017620422003');
        await fireEvent.press(screen.getByTestId('allergen-reference-select-off:3017620422003'));
        await untilVisible('kitchen-ingredient-mapping-save');
        await fireEvent.press(screen.getByTestId('kitchen-ingredient-mapping-save'));
        await waitFor(() =>
            expect(
                repositories.kitchenAdmin.importIngredientAllergenReference,
            ).toHaveBeenCalledWith(record.id, {
                selectionToken: 'signed-selection',
                reviewToken: 'b'.repeat(64),
                confirmed: true,
            }),
        );
        expect(repositories.kitchenAdmin.confirmIngredientAllergens).not.toHaveBeenCalled();
        expect(repositories.kitchenAdmin.setIngredientAllergens).not.toHaveBeenCalled();
    });

    it('does not search by itself on a record whose allergens are recorded', async () => {
        const record = ingredient(92, { allergens: [mapping('milk')] });
        const { repositories } = await renderStubScreen(
            <IngredientAllergenEditor ingredient={record} classes={ALLERGEN_CLASSES} />,
        );
        await untilVisible('ingredient-allergen-recorded-milk');
        expect(screen.getByTestId('allergen-answer-grid')).toBeTruthy();
        expect(repositories.kitchenAdmin.searchAllergenReferences).not.toHaveBeenCalled();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The ingredient assistant
 * ---------------------------------------------------------------------------------------------- */

describe('the ingredient assistant', () => {
    const OTHER_CANDIDATE: NutritionReferenceCandidate = {
        ...USDA_CANDIDATE,
        ref: 'usda:999',
        label: 'Bulgur, cooked',
        source_hash: 'b'.repeat(64),
    };

    function suggestion(
        overrides: Partial<IngredientAssistSuggestion> = {},
    ): IngredientAssistSuggestion {
        return {
            existingMatches: [],
            possibleDuplicates: [],
            nameAr: 'برغل',
            categoryCode: 'store-cupboard',
            subcategoryCode: 'store-cupboard-grains',
            nutrition: {
                candidates: [USDA_CANDIDATE],
                pick: 0,
                relation: 'same',
                reason: 'Plain.',
            },
            unit: null,
            gramsPerUnit: null,
            allergens: { candidates: [], notices: [], pick: null, codes: null, reason: null },
            diets: null,
            unavailable: [],
            ...overrides,
        };
    }

    const AI_DOWN = async (): Promise<IngredientAssistSuggestion> => {
        throw new Error('The assistant is not answering.');
    };

    async function openForm(
        assistIngredient: (name: string) => Promise<IngredientAssistSuggestion>,
        overrides: RepositoryOverrides['kitchenAdmin'] = {},
    ) {
        const rendered = await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => []),
                    assistIngredient,
                    searchNutritionReferences: async () => [USDA_CANDIDATE],
                    ...overrides,
                },
            },
        });
        await untilVisible('kitchen-ingredient-name-en-input');
        return rendered;
    }

    async function typeName(name: string) {
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-en-input'), name);
        });
    }

    /** The assistant's answer has landed: the bar offers to run it again. */
    function untilAnswered() {
        return untilVisible('kitchen-ingredient-assist-rerun');
    }

    it('starts a second after typing stops, once per name, and marks what it filled as AI', async () => {
        const { repositories } = await openForm(async () => suggestion({ unit: 'kg' }));

        await typeName('Burghul');
        // Not on the keystroke: it waits for the typing to stop.
        expect(repositories.kitchenAdmin.assistIngredient).not.toHaveBeenCalled();

        await untilVisible('kitchen-ingredient-name-ar-ai');
        expect(repositories.kitchenAdmin.assistIngredient).toHaveBeenCalledTimes(1);
        expect(repositories.kitchenAdmin.assistIngredient).toHaveBeenCalledWith('Burghul');
        expect(screen.getByTestId('kitchen-ingredient-name-ar-input').props.value).toBe('برغل');
        expect(screen.getByTestId('kitchen-ingredient-category-trigger')).toHaveTextContent(
            /Store cupboard/,
        );
        expect(screen.getByTestId('kitchen-ingredient-subcategory-trigger')).toHaveTextContent(
            /Grains/,
        );
        expect(screen.getByTestId('kitchen-ingredient-category-ai')).toBeTruthy();
        expect(screen.getByTestId('kitchen-ingredient-unit-trigger')).toHaveTextContent(
            /Kilograms/,
        );
        expect(screen.getByTestId('kitchen-ingredient-unit-ai')).toBeTruthy();

        // The same name again does not start it again.
        await typeName('Burghul');
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 1_200));
        });
        expect(repositories.kitchenAdmin.assistIngredient).toHaveBeenCalledTimes(1);

        // Editing the Arabic takes the AI mark away with it.
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-ar-input'),
                'برغل ناعم',
            );
        });
        expect(screen.queryByTestId('kitchen-ingredient-name-ar-ai')).toBeNull();
    });

    it('starts at once from "Fill with AI"', async () => {
        const { repositories } = await openForm(async () => suggestion());

        await typeName('Burghul');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-assist-fill'));
        });
        expect(repositories.kitchenAdmin.assistIngredient).toHaveBeenCalledWith('Burghul');
        await untilAnswered();
    });

    it('applies the best USDA and product matches by itself, with no tick and no AI mark', async () => {
        await openForm(async () =>
            suggestion({
                allergens: {
                    candidates: [ALLERGEN_CANDIDATE],
                    notices: [],
                    pick: 0,
                    codes: null,
                    reason: null,
                },
                diets: ['vegan'],
            }),
        );

        await typeName('Butter');
        await untilAnswered();

        expect(screen.getByTestId('nutrition-reference-match')).toHaveTextContent(
            /Matched from the name|matched from the name/,
        );
        expect(screen.getByTestId('allergen-answer-product-footnote')).toHaveTextContent(
            /Matched from the name/,
        );
        expect(screen.queryByTestId('nutrition-reference-confirm-control')).toBeNull();
        expect(screen.getByTestId('kitchen-ingredient-assist-chip-nutrition')).toBeTruthy();
        expect(screen.getByTestId('kitchen-ingredient-assist-chip-allergens')).toBeTruthy();
        // Diets are the reader's to ask for: nothing is ticked by the run.
        expect(
            screen.getByTestId('kitchen-ingredient-diet-vegan-control').props.accessibilityState
                ?.checked,
        ).toBe(false);
    });

    it('ticks the diets it read when asked on the new form', async () => {
        await openForm(async () => suggestion({ diets: ['vegetarian', 'vegan'] }));

        await typeName('Burghul');
        await untilAnswered();
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-diets-ask'));
        });

        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-ingredient-diet-vegan-control').props.accessibilityState
                    ?.checked,
            ).toBe(true);
        });
        expect(
            screen.getByTestId('kitchen-ingredient-diet-keto-control').props.accessibilityState
                ?.checked,
        ).toBe(false);
        expect(screen.queryByTestId('kitchen-ingredient-diets-ai')).toBeNull();
    });

    it('never overwrites Arabic the cook typed or a category they chose', async () => {
        await openForm(async () =>
            suggestion({ categoryCode: 'store-cupboard', subcategoryCode: null }),
        );

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-ar-input'), 'مكتوب');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-category-trigger'));
        });
        await untilVisible('kitchen-ingredient-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-category-option-store-cupboard'),
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-subcategory-trigger'));
        });
        await untilVisible('kitchen-ingredient-subcategory-option-store-cupboard-grains');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-subcategory-option-store-cupboard-grains'),
            );
        });

        await typeName('Burghul');
        await untilAnswered();

        expect(screen.getByTestId('kitchen-ingredient-name-ar-input').props.value).toBe('مكتوب');
        expect(screen.queryByTestId('kitchen-ingredient-name-ar-ai')).toBeNull();
        expect(screen.queryByTestId('kitchen-ingredient-category-ai')).toBeNull();
        expect(screen.getByTestId('kitchen-ingredient-subcategory-trigger')).toHaveTextContent(
            /Grains/,
        );
    });

    it('applies only the latest of overlapping runs for the same name', async () => {
        const pending: ((value: IngredientAssistSuggestion) => void)[] = [];
        await openForm(
            () =>
                new Promise<IngredientAssistSuggestion>((resolve) => {
                    pending.push(resolve);
                }),
        );

        // Burghul → Bulgur → Burghul: the first and third runs share a name, so comparing names
        // cannot tell the stale one from the fresh one.
        for (const [index, name] of ['Burghul', 'Bulgur', 'Burghul'].entries()) {
            await typeName(name);
            await waitFor(
                () => {
                    expect(pending).toHaveLength(index + 1);
                },
                { timeout: 5_000 },
            );
        }

        await act(async () => {
            pending[2]!(suggestion({ nameAr: 'الأحدث' }));
        });
        await act(async () => {
            pending[0]!(suggestion({ nameAr: 'الأقدم' }));
        });
        // Every run settles, so no request is left pending once the test ends.
        await act(async () => {
            pending[1]!(suggestion({ nameAr: 'الأوسط' }));
        });

        await untilVisible('kitchen-ingredient-name-ar-ai');
        expect(screen.getByTestId('kitchen-ingredient-name-ar-input').props.value).toBe('الأحدث');
    });

    it('keeps a nutrition match the cook picked', async () => {
        await openForm(async () =>
            suggestion({
                nutrition: {
                    candidates: [OTHER_CANDIDATE, USDA_CANDIDATE],
                    pick: 0,
                    relation: 'same',
                    reason: null,
                },
            }),
        );

        await selectUsdaReference();
        await typeName('Burghul');
        await untilAnswered();

        expect(screen.getByTestId('nutrition-reference-match')).toHaveTextContent(/picked by you/i);
        expect(screen.getByTestId('nutrition-reference-match')).not.toHaveTextContent(
            /Bulgur, cooked/,
        );
    });

    it('applies nothing, and lists the rows, when the match is a different food', async () => {
        await openForm(async () =>
            suggestion({
                nutrition: {
                    candidates: [OTHER_CANDIDATE, USDA_CANDIDATE],
                    pick: 0,
                    relation: 'different',
                    reason: 'That is bulgur, not rice.',
                },
            }),
        );

        await typeName('Rice');
        await untilAnswered();

        expect(screen.queryByTestId('nutrition-reference-match')).toBeNull();
        expect(screen.getByTestId('nutrition-reference-select-usda:12345')).toBeTruthy();
    });

    it('lets its own earlier answer follow a rename, while the cook’s stays put', async () => {
        await openForm(async (name) =>
            name === 'Cilantro'
                ? suggestion({ nameAr: 'كزبرة', subcategoryCode: null })
                : suggestion({ nameAr: 'حمص', subcategoryCode: 'store-cupboard-grains' }),
        );

        await typeName('Cilantro');
        await waitFor(
            () => {
                expect(screen.getByTestId('kitchen-ingredient-name-ar-input').props.value).toBe(
                    'كزبرة',
                );
            },
            { timeout: 5_000 },
        );

        await typeName('Chickpeas');
        await waitFor(
            () => {
                expect(screen.getByTestId('kitchen-ingredient-name-ar-input').props.value).toBe(
                    'حمص',
                );
            },
            { timeout: 5_000 },
        );
        expect(screen.getByTestId('kitchen-ingredient-subcategory-trigger')).toHaveTextContent(
            /Grains/,
        );

        // Once the cook edits it, it is theirs: the next answer leaves it alone.
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-ar-input'), 'حمّص');
        });
        await typeName('Cilantro');
        // The answer has landed when the still-AI-owned category pair follows it (no leaf).
        await waitFor(
            () => {
                expect(
                    screen.getByTestId('kitchen-ingredient-subcategory-trigger'),
                ).not.toHaveTextContent(/Grains/);
            },
            { timeout: 5_000 },
        );
        expect(screen.getByTestId('kitchen-ingredient-name-ar-input').props.value).toBe('حمّص');
    });

    it('fills the unit pair and the mass of one litre, and asks items per unit only of pieces', async () => {
        await openForm(async () => suggestion({ unit: 'l', gramsPerUnit: 915 }));

        await typeName('Olive oil');

        await untilVisible('kitchen-ingredient-unit-ai');
        expect(screen.getByTestId('kitchen-ingredient-purchase-unit-ai')).toBeTruthy();
        expect(screen.getByTestId('kitchen-ingredient-purchase-unit-trigger')).toHaveTextContent(
            /Litres/,
        );
        expect(screen.getByTestId('kitchen-ingredient-unit-trigger')).toHaveTextContent(/Litres/);
        expect(screen.getByTestId('kitchen-ingredient-grams-per-unit-input').props.value).toBe(
            '915',
        );
        expect(screen.queryByTestId('kitchen-ingredient-items-per-unit')).toBeNull();
    });

    it('copies the purchase unit into the stock unit, which stays editable', async () => {
        await openForm(async () => suggestion());

        const choosePurchase = async (unit: string) => {
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-ingredient-purchase-unit-trigger'));
            });
            await untilVisible(`kitchen-ingredient-purchase-unit-option-${unit}`);
            await act(async () => {
                fireEvent.press(
                    screen.getByTestId(`kitchen-ingredient-purchase-unit-option-${unit}`),
                );
            });
        };

        await choosePurchase('piece');
        expect(screen.getByTestId('kitchen-ingredient-unit-trigger')).toHaveTextContent(/Pieces/);
        expect(screen.getByTestId('kitchen-ingredient-items-per-unit')).toBeTruthy();

        await choosePurchase('kg');
        expect(screen.getByTestId('kitchen-ingredient-unit-trigger')).toHaveTextContent(
            /Kilograms/,
        );
        expect(screen.queryByTestId('kitchen-ingredient-items-per-unit')).toBeNull();

        // Still the cook's to change on its own.
        await chooseStockUnit('l');
        expect(screen.getByTestId('kitchen-ingredient-unit-trigger')).toHaveTextContent(/Litres/);
        expect(screen.getByTestId('kitchen-ingredient-purchase-unit-trigger')).toHaveTextContent(
            /Kilograms/,
        );
    });

    it('asks for an allergen answer when every product it found lists nothing', async () => {
        await openForm(async () =>
            suggestion({
                allergens: {
                    candidates: [LISTS_NOTHING],
                    notices: [],
                    pick: null,
                    codes: null,
                    reason: null,
                },
            }),
        );

        await typeName('Rice');
        await untilAnswered();

        expect(screen.getByTestId('kitchen-ingredient-assist-chip-allergens')).toBeTruthy();
        expect(screen.getByTestId('allergen-answer-none-listed')).toBeTruthy();
        expect(screen.queryByTestId('allergen-answer-product')).toBeNull();
    });

    it('creates with the matches it applied, sent as confirmed', async () => {
        const created = ingredient(9, {
            name: { en: 'Butter', ar: 'زبدة' },
            reference: null,
            meta: meta({ status: 'draft', lockVersion: 3 }),
        });
        const { repositories } = await openForm(
            async () =>
                suggestion({
                    nameAr: 'زبدة',
                    unit: 'kg',
                    allergens: {
                        candidates: [ALLERGEN_CANDIDATE],
                        notices: [],
                        pick: 0,
                        codes: null,
                        reason: null,
                    },
                }),
            { createIngredient: async () => created },
        );

        await typeName('Butter');
        await untilAnswered();
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.createIngredient).toHaveBeenCalledWith(
                expect.objectContaining({
                    allergenReference: { candidate: ALLERGEN_CANDIDATE, confirmed: true },
                    nutritionReference: {
                        ref: 'usda:12345',
                        sourceHash: 'a'.repeat(64),
                        confirmed: true,
                    },
                }),
            );
        });
    });

    it('runs both searches by itself when the assistant is not answering', async () => {
        const { repositories } = await openForm(AI_DOWN, {
            searchAllergenReferences: async () => ({
                candidates: [ALLERGEN_CANDIDATE],
                notices: [],
            }),
        });

        await typeName('Butter');
        await untilVisible('kitchen-ingredient-assist-retry');

        await untilVisible('nutrition-reference-select-usda:12345');
        await untilVisible('allergen-reference-select-off:3017620422003');
        expect(repositories.kitchenAdmin.searchNutritionReferences).toHaveBeenCalledWith('Butter');
        expect(repositories.kitchenAdmin.searchAllergenReferences).toHaveBeenCalledWith({
            query: 'Butter',
        });
        // With no assistant to judge them, nothing is applied: the reader picks.
        expect(screen.queryByTestId('nutrition-reference-match')).toBeNull();
        expect(screen.queryByTestId('allergen-answer-product')).toBeNull();
    });

    it('blocks a name already in the kitchen, and opens the one there', async () => {
        const existing = ingredient(4, { name: { en: 'Burghul', ar: 'برغل' } });
        const { repositories } = await openForm(
            async () =>
                suggestion({
                    existingMatches: [
                        { id: existing.id, name: existing.name, isPlatform: false, reason: null },
                    ],
                }),
            { getIngredient: async () => existing },
        );

        await typeName('Burghul');
        await untilVisible('kitchen-ingredient-assist-open');
        expect(screen.getAllByText(/is already in your ingredients/).length).toBeGreaterThan(0);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });
        await untilVisible('kitchen-ingredient-tray-blocked');
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-tray-blocked-not-now'));
        });

        // The typed name is unsaved work: leaving for the other record asks first.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-assist-open'));
        });
        await untilVisible('kitchen-ingredient-editor-screen-unsaved-dialog');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-unsaved-discard'));
        });
        await waitFor(() => {
            expect(routerMock.__push).toHaveBeenCalledWith(
                `/kitchen/ingredients/${String(existing.id)}`,
            );
        });
    });

    it('says a shared-library name in its own words', async () => {
        const existing = platformIngredient(4, { name: { en: 'Sumac', ar: 'سماق' } });
        await openForm(
            async () =>
                suggestion({
                    existingMatches: [
                        { id: existing.id, name: existing.name, isPlatform: true, reason: null },
                    ],
                }),
            { getIngredient: async () => existing },
        );

        await typeName('Sumac');
        await untilVisible('kitchen-ingredient-assist-open');
        expect(screen.getByTestId('kitchen-ingredient-assist')).toHaveTextContent(
            /already in the shared library/,
        );
    });

    it('asks for the stock unit and an allergen answer before the first save', async () => {
        const { repositories } = await openForm(AI_DOWN);

        await typeName('Toasted burghul');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-category-trigger'));
        });
        await untilVisible('kitchen-ingredient-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-category-option-store-cupboard'),
            );
        });
        await selectUsdaReference();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });
        await untilVisible('kitchen-ingredient-tray-blocked');
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();
        // Each gap says so beside its own field.
        expect(screen.getAllByText(/Choose the unit you count stock in\./).length).toBeGreaterThan(
            0,
        );
        await untilVisible('allergen-answer-error');
    });
});

describe('a create that half worked', () => {
    it('says on the saved page what was not saved, as a strip', async () => {
        const record = ingredient(44, { name: { en: 'Sumac', ar: 'سماق' } });
        halfSavedNotes.write(String(record.id), {
            name: 'Sumac',
            parts: ['barcode 5449000000996'],
            photo: false,
            barcodes: true,
        });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { ...editorReads(() => [record]), getIngredient: async () => record },
            },
        });

        await untilVisible('kitchen-ingredient-half-saved');
        expect(screen.getByTestId('kitchen-ingredient-half-saved')).toHaveTextContent(
            /barcode 5449000000996/,
        );
        // Read once: the note is gone from the store.
        expect(halfSavedNotes.read(String(record.id))).toBeNull();
    });
});

describe('a row added from the recipe editor', () => {
    it('says it is AI-filled and owed, and offers the stored pick without choosing it', async () => {
        const record = ingredient(31, {
            name: { en: 'Sumac', ar: 'سماق' },
            pendingNutrition: { suggestion: USDA_CANDIDATE },
        });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                },
            },
        });

        // Said in the issue tray, docked beside the page at a desk's width.
        await withDeskWidth(async () => {
            await untilVisible('kitchen-ingredient-pending-nutrition');
        });

        // Listed for the cook to select and confirm — no search needed, and nothing preselected,
        // so saving a price on this page is not held behind a confirmation nobody asked for.
        await openIngredientStep('nutrition');
        await untilVisible('nutrition-reference-select-usda:12345');
        expect(screen.queryByTestId('nutrition-reference-confirm-control')).toBeNull();
    });

    it('draws no notice on a row that owes nothing', async () => {
        const record = ingredient(32, { pendingNutrition: null });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...editorReads(() => [record]),
                    getIngredient: async () => record,
                },
            },
        });

        await untilVisible('kitchen-ingredient-name-en-input');
        expect(screen.queryByTestId('kitchen-ingredient-pending-nutrition')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Leaving the ingredient form with unsaved work
 * ---------------------------------------------------------------------------------------------- */

describe('leaving the ingredient form with unsaved work', () => {
    it('offers to keep a new ingredient for later, lists it, and puts it back on return', async () => {
        const first = await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => []) },
        });
        await untilVisible('kitchen-ingredient-name-en-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-en-input'), 'Sumac');
        });

        // The sidebar asks now, rather than leaving the work behind without a word.
        const navigate = jest.fn();
        await act(async () => {
            guardNavigation(navigate);
        });
        await untilVisible('kitchen-ingredient-editor-screen-unsaved-dialog');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-editor-screen-unsaved-keep-for-later'),
            );
        });
        expect(navigate).toHaveBeenCalledTimes(1);
        expect(readKeptWork()).toEqual([
            expect.objectContaining({
                kind: 'ingredient',
                subject: 'Sumac',
                href: '/kitchen/ingredients/new',
            }),
        ]);
        await act(async () => {
            first.view.unmount();
        });

        await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => []) },
        });
        await untilVisible('kitchen-ingredient-draft-restored-toast');
        expect(screen.getByTestId('kitchen-ingredient-name-en-input').props.value).toBe('Sumac');
        clearAllSessionDrafts();
    });

    it('keeps the work when Cancel is answered with Keep for later', async () => {
        const first = await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => []) },
        });
        await untilVisible('kitchen-ingredient-name-en-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-en-input'), 'Sumac');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-back'));
        });
        await untilVisible('kitchen-ingredient-editor-screen-unsaved-dialog');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-ingredient-editor-screen-unsaved-keep-for-later'),
            );
        });
        await act(async () => {
            first.view.unmount();
        });

        // Cancel's own leave used to clear the draft after it was kept: the card opened empty.
        await renderStubScreen(<IngredientEditScreen ingredient="new" />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: editorReads(() => []) },
        });
        await untilVisible('kitchen-ingredient-draft-restored-toast');
        expect(screen.getByTestId('kitchen-ingredient-name-en-input').props.value).toBe('Sumac');
        clearAllSessionDrafts();
    });

    it('keeps it when the reader leaves another way than Cancel, and puts it back on return', async () => {
        const record = ingredient(41, { name: { en: 'Sumac', ar: 'سماق' } });
        const reads = {
            kitchenAdmin: { ...editorReads(() => [record]), getIngredient: async () => record },
        };

        const first = await renderStubScreen(
            <IngredientEditScreen ingredient={String(record.id)} />,
            { session: kitchenManagerSession(), repositories: reads },
        );
        await untilVisible('kitchen-ingredient-name-en-input');
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-ingredient-name-en-input'),
                'Sumac, ground',
            );
        });
        // Gone by the sidebar, say: the page is simply replaced.
        await act(async () => {
            first.view.unmount();
        });

        await renderStubScreen(<IngredientEditScreen ingredient={String(record.id)} />, {
            session: kitchenManagerSession(),
            repositories: reads,
        });
        await untilVisible('kitchen-ingredient-draft-restored-toast');
        expect(screen.getByTestId('kitchen-ingredient-name-en-input').props.value).toBe(
            'Sumac, ground',
        );
    });
});

describe("the ingredient's diets", () => {
    async function openSaved(
        stored: IngredientAdmin,
        overrides: RepositoryOverrides['kitchenAdmin'] = {},
    ) {
        const rendered = await renderStubScreen(
            <IngredientEditScreen ingredient={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        ...editorReads(() => [stored]),
                        getIngredient: async () => stored,
                        updateIngredient: async () => stored,
                        ...overrides,
                    },
                },
            },
        );
        await untilVisible('kitchen-ingredient-diets-options');
        return rendered;
    }

    const checked = (diet: string): unknown =>
        screen.getByTestId(`kitchen-ingredient-diet-${diet}-control`).props.accessibilityState
            ?.checked;

    it('ticks the saved diets and sends the edited set on save', async () => {
        const stored = ingredient(3, {
            dietClassifications: ['vegetarian'],
            dietsAssessed: true,
            meta: meta({ lockVersion: 2 }),
        });
        const { repositories } = await openSaved(stored);

        expect(checked('vegetarian')).toBe(true);
        expect(checked('vegan')).toBe(false);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-diet-vegan-control'));
        });
        expect(screen.getByTestId('kitchen-ingredient-editor-screen-dirty')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({ dietClassifications: ['vegetarian', 'vegan'] }),
            );
        });
    });

    it('leaves the diets unsaid on a save that never touched them', async () => {
        const stored = ingredient(3, { name: { en: 'Unsaid', ar: '' } });
        const { repositories } = await openSaved(stored);

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-ingredient-name-ar-input'), 'x');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateIngredient).toHaveBeenCalled();
        });
        const request = (repositories.kitchenAdmin.updateIngredient as jest.Mock).mock
            .calls[0][1] as Record<string, unknown>;
        expect('dietClassifications' in request).toBe(false);
    });

    it('ticks what the assistant answers for a saved ingredient, with no AI mark', async () => {
        const stored = ingredient(3);
        const { repositories } = await openSaved(stored, {
            assistIngredientDiets: async () => ['vegetarian', 'keto'],
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ingredient-diets-ask'));
        });
        await waitFor(() => {
            expect(checked('keto')).toBe(true);
        });

        expect(repositories.kitchenAdmin.assistIngredientDiets).toHaveBeenCalledWith(stored.id);
        expect(checked('vegetarian')).toBe(true);
        expect(checked('vegan')).toBe(false);
        // Diets carry no AI mark (New ingredient boards, 2026-12-06).
        expect(screen.queryByTestId('kitchen-ingredient-diets-ai')).toBeNull();
    });
});
