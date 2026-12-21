import type {
    AdminEntityMeta,
    StockItem,
    StockLevel,
    IngredientAdmin,
    RecipeAdmin,
    RecipeAdminSummary,
    RecipeLine,
    RecipePackagingLine,
    RecipeVersionAdmin,
} from '@healthy360/api-client/contracts';
import { IngredientId, KitchenId, RecipeId } from '@healthy360/domain-types';
import type { RecipeVersionId } from '@healthy360/domain-types';
import { ApiError, validationFailure } from '@healthy360/api-client';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import {
    TEST_BRANCH_ID,
    TEST_ORGANISATION_ID,
    kitchenManagerSession,
    testActiveContext,
} from '../../testing/session-fixtures.ts';
import { page } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import {
    batchFactor,
    displayQuantity,
    scaleLine,
    scalePackaging,
    sumDayPlan,
    withWaste,
} from './batch-scaling.ts';
import { todayIso } from '../commerce/dates.ts';
import { RECIPE_VIEW_PERMISSION } from './entity-registry.ts';
import { BatchPlannerScreen } from './screens/batch-planner-screen.tsx';

/*
 * The planner is a desk surface and its sheets are catalogue lists: at desk width a row draws every
 * column. Jest's default window is phone-sized, where a list collapses to two-line rows, so this
 * suite renders at the width the screen is built for — as the other Operations suites do.
 */
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
    __esModule: true,
    default: () => ({ width: 1280, height: 900, scale: 1, fontScale: 1 }),
}));

/**
 * The batch planner: one recipe, one target, and the two things the page must not get wrong.
 *
 * 1. **A name comes from the catalogue.** `RecipeLine.ingredientName` is the sheet's own
 *    designation and is usually empty, so a page that trusted it would draw a blank first column.
 *    The fixture below sets it to `''` deliberately — the assertion is that the row still names the
 *    ingredient, which can only have come from the ingredient record.
 * 2. **Packaging rounds up and ingredients do not.** 0.4 of an egg is an instruction; 0.4 of a box
 *    is not something anybody can take off a shelf. Both appear in one run below, because the
 *    difference is invisible in either case alone.
 * 3. **A rounded figure shows what it was rounded from.** 7.5 trays reads 8, with "from 7.5" beside
 *    it, so the cook can see the rounding rather than trust it.
 */

const mockPush = jest.fn();
const mockReplace = jest.fn();
/** What the page was opened with; a day-plan test sets it before rendering. */
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
    __esModule: true,
    useRouter: () => ({
        push: mockPush,
        replace: mockReplace,
        back: jest.fn(),
        setParams: jest.fn(),
    }),
    usePathname: () => '/kitchen/batch',
    useLocalSearchParams: () => mockParams,
    Redirect: () => null,
    Link: ({ children }: { children: ReactNode }) => children,
}));

/* ------------------------------------------------------------------------------------------------
 * The arithmetic
 * ---------------------------------------------------------------------------------------------- */

describe('batch scaling', () => {
    it('divides the target by what the version makes', () => {
        expect(batchFactor({ yieldQuantity: 4, yieldPieces: null }, 'yield', 10)).toBe(2.5);
    });

    it('divides by the piece count in pieces mode', () => {
        expect(batchFactor({ yieldQuantity: 4, yieldPieces: 16 }, 'pieces', 40)).toBe(2.5);
    });

    it('has no answer in pieces mode for a recipe that does not count in pieces', () => {
        expect(batchFactor({ yieldQuantity: 4, yieldPieces: null }, 'pieces', 40)).toBeNull();
    });

    it('has no answer without a usable target or a usable yield', () => {
        expect(batchFactor({ yieldQuantity: 4, yieldPieces: null }, 'yield', 0)).toBeNull();
        expect(batchFactor({ yieldQuantity: 4, yieldPieces: null }, 'yield', null)).toBeNull();
        expect(
            batchFactor({ yieldQuantity: 4, yieldPieces: null }, 'yield', Number.NaN),
        ).toBeNull();
        expect(batchFactor({ yieldQuantity: 0, yieldPieces: null }, 'yield', 10)).toBeNull();
    });

    it('scales an ingredient line exactly, fraction and all', () => {
        expect(scaleLine(0.2, 2.5)).toBe(0.5);
        // Countable and still fractional: the recipe's proportions are the point.
        expect(scaleLine(1, 0.4)).toBe(0.4);
    });

    it('puts the waste rate on top of the batch factor, as a production batch does', () => {
        expect(withWaste(2.5, 3)).toBeCloseTo(2.575, 10);
        expect(withWaste(2.5, 0)).toBe(2.5);
        // On before packaging rounds up, never after: 9.9 boxes with 2 % is 10.098, so eleven.
        expect(scalePackaging(9.9, withWaste(1, 2), 'piece')).toBe(11);
    });

    it('rounds packaging up on anything counted, and leaves the divisible alone', () => {
        expect(scalePackaging(6, 2.5, 'piece')).toBe(15);
        expect(scalePackaging(1, 0.4, 'pack')).toBe(1);
        expect(scalePackaging(1.7, 1.5, 'l')).toBe(2.55);
        // 3 × (2.1 ÷ 0.7) is 9.000000000000002 in floating point; that is nine boxes, not ten.
        expect(scalePackaging(3, 2.1 / 0.7, 'piece')).toBe(9);
    });

    it('reads a fraction of a kilogram in grams, and leaves everything else in its own unit', () => {
        expect(displayQuantity(0.526, 'kg')).toEqual({ quantity: 526, unit: 'g' });
        expect(displayQuantity(0.25, 'l')).toEqual({ quantity: 250, unit: 'ml' });
        // At a kilogram and above the figure is already the one a scale shows.
        expect(displayQuantity(3.505, 'kg')).toEqual({ quantity: 3.505, unit: 'kg' });
        expect(displayQuantity(1, 'kg')).toEqual({ quantity: 1, unit: 'kg' });
        // Counts and empty lines have nothing smaller to be read in.
        expect(displayQuantity(0.5, 'piece')).toEqual({ quantity: 0.5, unit: 'piece' });
        expect(displayQuantity(0, 'kg')).toEqual({ quantity: 0, unit: 'kg' });
    });
});

describe('a day plan, added up', () => {
    const flour = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a00f1');
    const box = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a00f2');
    const line = (ingredientId: IngredientId, quantity: number, unit: RecipeLine['unit']) =>
        ({ ingredientId, quantity, unit }) as RecipeLine;
    const pack = (ingredientId: IngredientId, quantity: number) =>
        ({ ingredientId, quantity, unit: 'piece' }) as RecipePackagingLine;

    it('sums the same ingredient across recipes and keeps what each one asked for', () => {
        const totals = sumDayPlan([
            {
                key: 'a',
                version: {
                    lines: [line(flour, 2, 'kg')],
                    packaging: [],
                    wastePercent: 0,
                    packagingWastePercent: 0,
                },
                factor: 2,
            },
            {
                key: 'b',
                version: {
                    lines: [line(flour, 1, 'kg')],
                    packaging: [],
                    wastePercent: 10,
                    packagingWastePercent: 0,
                },
                factor: 3,
            },
        ]);

        expect(totals).toHaveLength(1);
        // 2 × 2, and 1 × 3 with b's own 10 % waste — each recipe at its own rate.
        expect(totals[0]?.total).toBeCloseTo(7.3, 10);
        expect(totals[0]?.uses.map((use) => use.key)).toEqual(['a', 'b']);
        expect(totals[0]?.uses[1]?.quantity).toBeCloseTo(3.3, 10);
    });

    it('never adds two units together, and skips a row with no target', () => {
        const totals = sumDayPlan([
            {
                key: 'a',
                version: {
                    lines: [line(flour, 2, 'kg'), line(flour, 500, 'g')],
                    packaging: [],
                    wastePercent: 0,
                    packagingWastePercent: 0,
                },
                factor: 1,
            },
            {
                key: 'b',
                version: {
                    lines: [line(flour, 9, 'kg')],
                    packaging: [],
                    wastePercent: 0,
                    packagingWastePercent: 0,
                },
                factor: null,
            },
        ]);

        expect(totals.map((row) => [row.unit, row.total])).toEqual([
            ['kg', 2],
            ['g', 500],
        ]);
    });

    it('rounds packaging up per recipe before adding, and lists the most shared first', () => {
        const totals = sumDayPlan([
            {
                key: 'a',
                version: {
                    lines: [line(flour, 1, 'kg')],
                    packaging: [pack(box, 1)],
                    wastePercent: 0,
                    packagingWastePercent: 0,
                },
                factor: 1.5,
            },
            {
                key: 'b',
                version: {
                    lines: [],
                    packaging: [pack(box, 1)],
                    wastePercent: 0,
                    packagingWastePercent: 0,
                },
                factor: 1.5,
            },
        ]);

        // Two boxes each — 1.5 is not a box — so four, not three. Shared by both, so it leads.
        expect(totals[0]?.ingredientId).toBe(box);
        expect(totals[0]?.total).toBe(4);
        expect(totals[1]?.ingredientId).toBe(flour);
    });
});

/* ------------------------------------------------------------------------------------------------
 * The world this file authors
 * ---------------------------------------------------------------------------------------------- */

const RECIPE_ID = RecipeId.unsafe('01935f6d-0000-7000-8000-0000000b0001');
const VERSION_ID = '01935f6d-0000-7000-8000-0000000e0001' as RecipeVersionId;
const KITCHEN_ID = KitchenId.unsafe('01935f6d-0000-7000-8000-00000000c001');
const BURGHUL_ID = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a0001');
const TRAY_ID = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a0002');

function meta(overrides: Partial<AdminEntityMeta> = {}): AdminEntityMeta {
    return {
        lockVersion: 1,
        status: 'published',
        updatedAt: '2026-08-01T09:00:00.000Z',
        updatedByName: 'Rana Haddad',
        ...overrides,
    };
}

function ingredient(id: IngredientId, name: string): IngredientAdmin {
    return {
        id,
        meta: meta(),
        name: { en: name, ar: `${name} بالعربية` },
        slug: `ingredient-${name.toLowerCase().replace(/ /g, '-')}`,
        reference: null,
        subcategoryCode: null,
        categoryCode: 'store-cupboard',
        measurementUnit: 'g',
        purchaseUnit: null,
        composition: null,
        itemsPerUnit: null,
        gramsPerUnit: null,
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
        organisationId: TEST_ORGANISATION_ID,
        forkedFromId: null,
        isEditable: true,
        notes: null,
    };
}

const BURGHUL = ingredient(BURGHUL_ID, 'Burghul');
const TRAY = ingredient(TRAY_ID, 'Gastronorm tray');
const LIBRARY: Readonly<Record<string, IngredientAdmin>> = {
    [String(BURGHUL_ID)]: BURGHUL,
    [String(TRAY_ID)]: TRAY,
};

/** The line as the mapper really delivers it: a blank name, because the sheet named nothing. */
const LINE: RecipeLine = {
    ingredientId: BURGHUL_ID,
    ingredientName: { en: '', ar: '' },
    quantity: 0.2,
    unit: 'kg',
    sourceDesignation: null,
    isOptional: false,
    lineCost: null,
};

const PACKAGING: RecipePackagingLine = {
    ingredientId: TRAY_ID,
    basis: 'fills_yield',
    quantity: 3,
    unit: 'piece',
    comment: null,
};

function version(overrides: Partial<RecipeVersionAdmin> = {}): RecipeVersionAdmin {
    return {
        id: VERSION_ID,
        recipeId: RECIPE_ID,
        versionNumber: 1,
        status: 'published',
        yieldQuantity: 4,
        yieldUnit: 'kg',
        yieldPieces: null,
        wastePercent: 3,
        packagingWastePercent: 0,
        b2bPrice: null,
        b2cPrice: null,
        lines: [LINE],
        packaging: [PACKAGING],
        outputs: [],
        steps: [],
        allergens: [],
        estimatedCost: null,
        derivationStale: false,
        publishedAt: '2026-08-01T09:00:00.000Z',
        reviewReason: null,
        previousLabel: null,
        lockVersion: 1,
        ...overrides,
    };
}

function recipe(overrides: Partial<RecipeAdmin> = {}): RecipeAdmin {
    const current = overrides.currentVersion ?? version();
    return {
        id: RECIPE_ID,
        meta: meta(),
        name: { en: 'Tabbouleh base', ar: 'أساس التبولة' },
        slug: 'tabbouleh-base',
        reference: 'RC-0001',
        kitchenId: KITCHEN_ID,
        sourceKind: null,
        recipeCategory: null,
        currentVersionNumber: current.versionNumber,
        versionCount: 1,
        currentVersionStatus: current.status,
        allergenCodes: current.allergens.map((declared) => declared.allergenCode),
        lineCount: current.lines.length,
        description: { en: 'A base.', ar: 'أساس.' },
        shelfLifeDays: null,
        currentVersion: current,
        versions: [
            {
                id: current.id,
                versionNumber: current.versionNumber,
                status: current.status,
                publishedAt: current.publishedAt,
                updatedAt: '2026-08-01T09:00:00.000Z',
                isCurrent: true,
            },
        ],
        ...overrides,
    };
}

function summaryOf(record: RecipeAdmin): RecipeAdminSummary {
    const {
        description: _description,
        currentVersion: _currentVersion,
        versions: _versions,
        ...summary
    } = record;
    return summary;
}

const BURGHUL_SHELF: StockItem = {
    id: 'stock-item-burghul' as StockItem['id'],
    code: 'ING-001',
    nameEn: 'Burghul',
    unitCode: 'kg',
    ingredientId: BURGHUL_ID,
    catalogueItemId: null,
    backing: 'ingredient',
    isStocked: true,
    hasHistory: true,
    tvaApplies: false,
};

const BURGHUL_LEVEL: StockLevel = {
    id: 'stock-level-burghul',
    branchId: TEST_BRANCH_ID,
    stockItemId: BURGHUL_SHELF.id,
    quantity: '0.200',
    reorderThreshold: null,
    parLevel: null,
    isLow: false,
    itemCode: 'ING-001',
    itemNameEn: 'Burghul',
    ingredientId: BURGHUL_ID,
};

function batchRepositories(record: RecipeAdmin = recipe()) {
    return {
        kitchenOps: {
            listStockItems: async () => [BURGHUL_SHELF],
            listStockLevels: async () => [BURGHUL_LEVEL],
        },
        kitchenAdmin: {
            listRecipes: async () => page([summaryOf(record)]),
            getRecipe: async () => record,
            getIngredient: async (ingredientId: IngredientId) => {
                const found = LIBRARY[String(ingredientId)];
                if (found === undefined) throw new Error(`No ingredient ${String(ingredientId)}.`);
                return found;
            },
        },
    };
}

function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

/** Chooses the fixture recipe from the plan's list. */
async function pickRecipe() {
    await untilVisible(`kitchen-batch-recipe-${String(RECIPE_ID)}`);
    await act(async () => {
        fireEvent.press(screen.getByTestId(`kitchen-batch-recipe-${String(RECIPE_ID)}`));
    });
}

/** Types the target once the recipe's version is read. */
async function typeTarget(value: string) {
    await untilVisible('kitchen-batch-planner-target-needed');
    await act(async () => {
        fireEvent.changeText(screen.getByTestId('kitchen-batch-target-input'), value);
    });
}

/* ------------------------------------------------------------------------------------------------
 * The screen
 * ---------------------------------------------------------------------------------------------- */

describe('the batch planner', () => {
    it('scales the chosen recipe, names its ingredients from the catalogue and ceils its packaging', async () => {
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: batchRepositories(),
        });

        await untilVisible('kitchen-batch-planner-screen');
        // Nothing is scaled before a recipe is picked.
        await untilVisible('kitchen-batch-planner-pick-recipe');
        expect(screen.queryByTestId('kitchen-batch-ingredients')).toBeNull();

        await pickRecipe();

        // The chosen recipe says what one batch makes before anything is scaled.
        await waitFor(
            () => {
                expect(
                    screen.getByTestId(`kitchen-batch-recipe-${String(RECIPE_ID)}`),
                ).toHaveTextContent(/4 Kg a batch/);
            },
            { timeout: 10_000 },
        );

        // A recipe with no target is still not a batch.
        await untilVisible('kitchen-batch-planner-target-needed');

        await typeTarget('10');

        await untilVisible('kitchen-batch-ingredients');

        // 10 kg of a 4 kg recipe is two and a half batches, which a kitchen runs as three.
        expect(screen.getByTestId('kitchen-batch-facts-batches-value')).toHaveTextContent('3');
        // The exact factor rides on the Batches chip, since every quantity is scaled by it.
        expect(screen.getByTestId('kitchen-batch-facts-batches-note')).toHaveTextContent('×2.5');
        expect(screen.getByTestId('kitchen-batch-summary-name')).toHaveTextContent(
            'Tabbouleh base',
        );

        // The name can only have come from the ingredient record: the line carries none.
        await waitFor(
            () => {
                expect(
                    screen.getByTestId(`kitchen-batch-row-${String(BURGHUL_ID)}-name`),
                ).toHaveTextContent('Burghul');
            },
            { timeout: 10_000 },
        );
        // 0.2 kg × 2.5, plus the version's 3 % production waste — what a production batch for the
        // same 10 kg reserves — stated in kilograms, the one unit the row has.
        expect(
            screen.getByTestId(`kitchen-batch-row-${String(BURGHUL_ID)}-quantity`),
        ).toHaveTextContent('0.515');
        // The kilogram lines summed, waste and all, and the waste rate said beside it.
        expect(screen.getByTestId('kitchen-batch-facts-weight-value')).toHaveTextContent(
            '0.515 Kg',
        );
        expect(screen.getByTestId('kitchen-batch-facts-weight-info-trigger')).toHaveProp(
            'accessibilityHint',
            '+3 % waste',
        );

        // The planner is a sheet, not a stock check: no shelf column is drawn.
        expect(screen.queryByTestId(`kitchen-batch-row-${String(BURGHUL_ID)}-on-hand`)).toBeNull();

        // 3 trays × 2.5 is 7.5, and half a tray is not a thing anybody can take off a shelf. The
        // production rate never reaches packaging, which has its own — 0 here, so nothing is said.
        expect(
            screen.getByTestId(`kitchen-batch-row-${String(TRAY_ID)}-quantity`),
        ).toHaveTextContent('8');
        expect(screen.getByTestId(`kitchen-batch-row-${String(TRAY_ID)}-exact`)).toHaveTextContent(
            /from 7.5/,
        );
        expect(screen.getByTestId(`kitchen-batch-row-${String(TRAY_ID)}-name`)).toHaveTextContent(
            'Gastronorm tray',
        );
        expect(screen.queryByTestId('kitchen-batch-packaging-waste')).toBeNull();
    });

    it('offers a recipe that sits past the first page of the book', async () => {
        // The defect: the picker held one 100-row page, so recipe 101 onwards could not be found.
        const first = recipe({
            id: RecipeId.unsafe('01935f6d-0000-7000-8000-0000000b0002'),
            name: { en: 'First page recipe', ar: '' },
        });
        const repositories = batchRepositories();

        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                ...repositories,
                kitchenAdmin: {
                    ...repositories.kitchenAdmin,
                    listRecipes: async (filter) =>
                        filter?.cursor === undefined
                            ? page([summaryOf(first)], { nextCursor: 'page-2' })
                            : page([summaryOf(recipe())]),
                },
            },
        });

        await untilVisible(`kitchen-batch-recipe-${String(RECIPE_ID)}`);
        expect(screen.getByTestId(`kitchen-batch-recipe-${String(first.id)}`)).toBeTruthy();
    });

    it('adds the packaging rate to packaging before it rounds up, and says so', async () => {
        const record = recipe({ currentVersion: version({ packagingWastePercent: 10 }) });
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: batchRepositories(record),
        });

        await pickRecipe();
        await typeTarget('10');
        await untilVisible('kitchen-batch-packaging');

        // 3 trays × 2.5 × 1.10 is 8.25, so nine — where the bare 7.5 would have asked for eight.
        expect(
            screen.getByTestId(`kitchen-batch-row-${String(TRAY_ID)}-quantity`),
        ).toHaveTextContent('9');
        expect(screen.getByTestId(`kitchen-batch-row-${String(TRAY_ID)}-exact`)).toHaveTextContent(
            /from 8.25/,
        );
        expect(screen.getByTestId('kitchen-batch-packaging-waste')).toHaveTextContent(
            '+10 % waste',
        );
        // The ingredients keep their own rate, untouched by the packaging one.
        expect(
            screen.getByTestId(`kitchen-batch-row-${String(BURGHUL_ID)}-quantity`),
        ).toHaveTextContent('0.515');
    });

    it('sorts the scaled sheet from its headers and filters it by unit', async () => {
        // Tray first in the version's own order, in grams, so a sort by name has something to move.
        const trayLine: RecipeLine = { ...LINE, ingredientId: TRAY_ID, quantity: 150, unit: 'g' };
        const record = recipe({
            currentVersion: version({ lines: [trayLine, LINE], packaging: [] }),
        });
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: batchRepositories(record),
        });

        await pickRecipe();
        await typeTarget('10');
        await untilVisible('kitchen-batch-ingredients-column-name-trigger');

        const burghulRow = `kitchen-batch-ingredients-row-${String(BURGHUL_ID)}`;
        const trayRow = `kitchen-batch-ingredients-row-${String(TRAY_ID)}`;
        const rowOrder = () =>
            screen
                .getAllByTestId(/^kitchen-batch-ingredients-row-[0-9a-f-]+$/)
                .map((row) => String(row.props.testID));

        expect(rowOrder()).toEqual([trayRow, burghulRow]);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-ingredients-column-name-trigger'));
        });
        await waitFor(
            () => {
                expect(rowOrder()).toEqual([burghulRow, trayRow]);
            },
            { timeout: 10_000 },
        );

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-ingredients-column-name-trigger'));
        });
        await waitFor(() => {
            expect(rowOrder()).toEqual([trayRow, burghulRow]);
        });

        // Unit filters rather than sorts: its menu offers the units on the sheet.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-ingredients-column-unit-trigger'));
        });
        await untilVisible('kitchen-batch-ingredients-column-unit-kg');
        expect(screen.getByTestId('kitchen-batch-ingredients-column-unit-g')).toBeTruthy();
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-ingredients-column-unit-kg'));
        });
        await waitFor(() => {
            expect(rowOrder()).toEqual([burghulRow]);
        });
    });

    it('plans whole batches from the chips and restates the target when the basis switches', async () => {
        const record = recipe({ currentVersion: version({ yieldPieces: 20 }) });
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: batchRepositories(record),
        });

        await pickRecipe();
        await untilVisible('kitchen-batch-quick-2');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-quick-2'));
        });
        await untilVisible('kitchen-batch-summary');
        // Two batches of a 4 kg recipe: the target reads 8 and the chip is the plan.
        expect(screen.getByTestId('kitchen-batch-target-input')).toHaveProp('value', '8');
        expect(screen.getByTestId('kitchen-batch-facts-batches-value')).toHaveTextContent('2');
        expect(screen.getByTestId('kitchen-batch-quick-2')).toHaveProp('aria-pressed', true);

        // The same plan by portions: 2 batches of 20 is 40, not 8 portions.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-mode-pieces'));
        });
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-batch-target-input')).toHaveProp('value', '40');
        });
        expect(screen.getByTestId('kitchen-batch-facts-portions-value')).toHaveTextContent('40');

        // The stepper moves by ten portions.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-more'));
        });
        expect(screen.getByTestId('kitchen-batch-target-input')).toHaveProp('value', '50');
    });

    it('lists the lines to issue without a tick column', async () => {
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: batchRepositories(),
        });

        await pickRecipe();
        await typeTarget('10');
        await untilVisible(`kitchen-batch-row-${String(BURGHUL_ID)}-quantity`);

        // The user took the ticks out (2026-11-18): the sheet is read, not checked off.
        expect(screen.queryByTestId(`kitchen-batch-row-${String(BURGHUL_ID)}-issued`)).toBeNull();
        expect(screen.getByTestId('kitchen-batch-line-count')).toHaveTextContent('1 line');
    });

    it('hands New batch the planned yield in the output’s unit', async () => {
        mockPush.mockClear();
        const record = recipe({
            currentVersion: version({
                outputs: [
                    {
                        ingredientId: TRAY_ID,
                        ingredientName: { en: 'Tabbouleh base', ar: '' },
                        quantity: 5,
                        unit: 'l',
                        isPrimary: true,
                    },
                ],
            }),
        });
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: batchRepositories(record),
        });

        await pickRecipe();
        await typeTarget('10');
        await untilVisible('kitchen-batch-start');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-start'));
        });

        const query = new URLSearchParams(String(mockPush.mock.calls[0]?.[0]).split('?')[1]);
        // 10 kg of a 4 kg recipe is ×2.5, and the recipe's output is 5 L a run: 12.5 L, typed in.
        expect(query.get('yield')).toBe('12.5');
        expect(query.get('runs')).toBeNull();
    });

    it('starts a batch at the exact factor when the output is not known, and keeps the plan', async () => {
        mockPush.mockClear();
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: batchRepositories(),
        });

        await pickRecipe();
        await typeTarget('10');
        await untilVisible('kitchen-batch-start');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-start'));
        });

        expect(mockPush).toHaveBeenCalledTimes(1);
        const href = String(mockPush.mock.calls[0]?.[0]);
        const [path, search] = href.split('?');
        expect(path).toBe('/kitchen/production-desk/new');
        const query = new URLSearchParams(search);
        expect(query.get('recipe')).toBe(String(RECIPE_ID));
        // 10 kg of a 4 kg recipe is ×2.5 — not rounded up to three, so the batch reserves the sheet.
        expect(query.get('runs')).toBe('2.5');
        // `returnTo` is encoded twice on purpose (`withQuery`), so it is decoded once more here.
        const back = new URLSearchParams(
            decodeURIComponent(String(query.get('returnTo'))).split('?')[1],
        );
        expect(back.get('recipe')).toBe(String(RECIPE_ID));
        expect(back.get('target')).toBe('10');
        expect(back.get('basis')).toBe('yield');
    });

    it('refuses a reader who may see recipes but not the catalogue behind their names', async () => {
        const harness = await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession({
                activeContext: testActiveContext({ permissions: [RECIPE_VIEW_PERMISSION] }),
            }),
            repositories: batchRepositories(),
        });

        await untilVisible('kitchen-batch-planner-forbidden');

        expect(screen.queryByTestId('kitchen-batch-planner-screen')).toBeNull();
        // The gate refuses before anything is asked — a page of em dashes where the names go would
        // be the alternative, and `catalogue.view_organisation` is exactly the code that prevents it.
        expect(harness.repositories.kitchenAdmin.getIngredient).not.toHaveBeenCalled();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The day plan
 * ---------------------------------------------------------------------------------------------- */

describe('the day plan', () => {
    /** A recipe a batch can be made of: published, and it says what it makes. */
    const makeable = () =>
        recipe({
            currentVersion: version({
                outputs: [
                    {
                        ingredientId: BURGHUL_ID,
                        ingredientName: { en: 'Tabbouleh base', ar: '' },
                        quantity: 4,
                        unit: 'kg',
                        isPrimary: true,
                    },
                ],
            }),
        });

    function dayRepositories(createProductionOrders: jest.Mock = jest.fn(async () => [])) {
        const repositories = batchRepositories(makeable());
        return {
            ...repositories,
            kitchenOps: { ...repositories.kitchenOps, createProductionOrders },
        };
    }

    beforeEach(() => {
        mockReplace.mockClear();
    });

    afterEach(() => {
        mockParams = {};
    });

    it('opens empty from the switch, with nothing to start', async () => {
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: dayRepositories(),
        });

        await untilVisible('kitchen-batch-mode-switch-day');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-mode-switch-day'));
        });

        await untilVisible('kitchen-batch-day-empty');
        expect(screen.queryByTestId('kitchen-batch-plan')).toBeNull();
        expect(screen.getByTestId('kitchen-batch-day-start')).toBeDisabled();
    });

    it('adds up what the plan takes and starts a draft per row for the chosen day', async () => {
        mockParams = { mode: 'day', rows: `${String(RECIPE_ID)}:yield:10` };
        const createProductionOrders = jest.fn(async () => [{}, {}]);
        const harness = await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: dayRepositories(createProductionOrders),
        });

        await untilVisible('kitchen-batch-day-totals');

        // The single planner's own figures: ×2.5, so three batches, 0.515 kg with waste, 8 trays.
        expect(
            screen.getByTestId(`kitchen-batch-day-row-${String(RECIPE_ID)}-batches`),
        ).toHaveTextContent('3');
        expect(
            screen.getByTestId(`kitchen-batch-day-total-${String(BURGHUL_ID)}-kg-total`),
        ).toHaveTextContent('0.515');
        expect(
            screen.getByTestId(`kitchen-batch-day-total-${String(TRAY_ID)}-piece-total`),
        ).toHaveTextContent('8');
        await waitFor(() => {
            expect(
                screen.getByTestId(`kitchen-batch-day-total-${String(BURGHUL_ID)}-kg-uses`),
            ).toHaveTextContent(/Tabbouleh base 0.515/);
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-day-start'));
        });

        await waitFor(() => {
            expect(harness.repositories.kitchenOps.createProductionOrders).toHaveBeenCalledWith({
                branchId: TEST_BRANCH_ID,
                plannedFor: todayIso(),
                // The exact factor the sheet was scaled by, not the three whole batches.
                items: [{ recipeVersionId: VERSION_ID, batchFactor: 2.5 }],
            });
        });
        await waitFor(() => {
            expect(mockReplace).toHaveBeenCalledWith('/kitchen/production-desk');
        });
    });

    it('asks for a target before it starts anything', async () => {
        mockParams = { mode: 'day', rows: `${String(RECIPE_ID)}:yield:` };
        const harness = await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: dayRepositories(),
        });

        await untilVisible(`kitchen-batch-day-row-${String(RECIPE_ID)}-name`);
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-day-start'));
        });

        await untilVisible(`kitchen-batch-day-row-${String(RECIPE_ID)}-error`);
        expect(harness.repositories.kitchenOps.createProductionOrders).not.toHaveBeenCalled();
    });

    it('puts what the server refused on the row it refused', async () => {
        mockParams = { mode: 'day', rows: `${String(RECIPE_ID)}:yield:10` };
        const createProductionOrders = jest.fn(async () => {
            throw new ApiError(
                validationFailure({
                    'items.0.recipe_version_id': ['This recipe version does not exist.'],
                }),
            );
        });
        await renderStubScreen(<BatchPlannerScreen />, {
            session: kitchenManagerSession(),
            repositories: dayRepositories(createProductionOrders),
        });

        await untilVisible('kitchen-batch-day-totals');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-batch-day-start'));
        });

        await waitFor(() => {
            expect(
                screen.getByTestId(`kitchen-batch-day-row-${String(RECIPE_ID)}-error`),
            ).toHaveTextContent('This recipe version does not exist.');
        });
        expect(mockReplace).not.toHaveBeenCalled();
    });
});
