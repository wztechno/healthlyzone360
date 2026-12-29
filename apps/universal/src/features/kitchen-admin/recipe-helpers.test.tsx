import type {
    AdminEntityMeta,
    IngredientAdmin,
    IngredientAssistSuggestion,
    IngredientCategoryAdmin,
    RecipeAdmin,
    RecipeLine,
    RecipeRollupPreview,
    RecipeStepAdmin,
    RecipeTextLine,
    RecipeVersionAdmin,
} from '@healthy360/api-client/contracts';
import { IngredientId, KitchenId, RecipeId } from '@healthy360/domain-types';
import type { RecipeVersionId } from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { TEST_ORGANISATION_ID, kitchenManagerSession } from '../../testing/session-fixtures.ts';
import { page } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { RecipeEditScreen } from './screens/recipe-edit-screen.tsx';

/**
 * The recipe editor's helpers on the screen: paste a recipe, translate the steps, and a quantity
 * that looks wrong. The assistant is always a stub; what each one works out is tested beside it
 * (`paste-recipe.test.ts`, `usual-quantity.test.ts`).
 */

jest.mock('expo-router', () => {
    const push = jest.fn();
    const replace = jest.fn();
    const back = jest.fn();
    const dismissTo = jest.fn();
    const canGoBack = jest.fn(() => true);
    return {
        __esModule: true,
        useSegments: () => [],
        useGlobalSearchParams: () => ({}),
        useNavigation: () => ({}),
        useRouter: () => ({
            push,
            replace,
            back,
            canGoBack,
            dismissTo,
            setParams: jest.fn(),
            prefetch: jest.fn(),
        }),
        usePathname: () => '/kitchen/recipes',
        useLocalSearchParams: () => ({}),
        Redirect: () => null,
        Link: ({ children }: { children: ReactNode }) => children,
        Slot: () => null,
        Stack: () => null,
    };
});

function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

async function press(testID: string) {
    await act(async () => {
        fireEvent.press(screen.getByTestId(testID));
    });
}

async function type(testID: string, text: string) {
    await act(async () => {
        fireEvent.changeText(screen.getByTestId(testID), text);
    });
}

const KITCHEN_ID = KitchenId.unsafe('01935f6d-0000-7000-8000-00000000c001');
const RECIPE_ID = RecipeId.unsafe('01935f6d-0000-7000-8000-0000000b0007');
const VERSION_ID = '01935f6d-0000-7000-8000-0000000e0007' as RecipeVersionId;

function meta(overrides: Partial<AdminEntityMeta> = {}): AdminEntityMeta {
    return {
        lockVersion: 1,
        status: 'draft',
        updatedAt: '2026-08-01T09:00:00.000Z',
        updatedByName: 'Rana Haddad',
        ...overrides,
    };
}

function ingredient(ordinal: number, name: string): IngredientAdmin {
    return {
        id: IngredientId.unsafe(`01935f6d-0000-7000-8000-0000000a000${String(ordinal)}`),
        meta: meta({ status: 'published' }),
        name: { en: name, ar: `${name} بالعربية` },
        slug: name.toLocaleLowerCase(),
        reference: `IG-00${String(ordinal)}`,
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
        // Assessed, so the publish dialog has nothing to say about it.
        allergensAssessedClear: true,
        dietClassifications: [],
        dietsAssessed: false,
        aliases: [],
        organisationId: TEST_ORGANISATION_ID,
        forkedFromId: null,
        isEditable: true,
        notes: null,
    };
}

const MILK = ingredient(1, 'Milk');
const STARCH = ingredient(2, 'Cornstarch');
const MASTIC = ingredient(3, 'Mastic');
const LIBRARY: readonly IngredientAdmin[] = [MILK, STARCH];

function line(source: IngredientAdmin, quantity: number): RecipeLine {
    return {
        ingredientId: source.id,
        ingredientName: source.name,
        quantity,
        unit: 'g',
        sourceDesignation: null,
        isOptional: false,
        lineCost: null,
    };
}

function version(overrides: Partial<RecipeVersionAdmin> = {}): RecipeVersionAdmin {
    return {
        id: VERSION_ID,
        recipeId: RECIPE_ID,
        versionNumber: 1,
        status: 'draft',
        yieldQuantity: 9,
        yieldUnit: 'kg',
        yieldPieces: null,
        wastePercent: 0,
        packagingWastePercent: 0,
        b2bPrice: null,
        b2cPrice: null,
        packaging: [],
        lines: [line(MILK, 9000), line(STARCH, 600)],
        outputs: [],
        steps: [],
        allergens: [],
        estimatedCost: null,
        derivationStale: false,
        publishedAt: null,
        reviewReason: null,
        previousLabel: null,
        lockVersion: 1,
        ...overrides,
    };
}

function recipe(current: RecipeVersionAdmin = version(), status = current.status): RecipeAdmin {
    return {
        id: RECIPE_ID,
        meta: meta({ status, lockVersion: 2 }),
        name: { en: 'Milk pudding', ar: 'مهلبية' },
        slug: 'milk-pudding',
        reference: 'RC-0007',
        kitchenId: KITCHEN_ID,
        sourceKind: null,
        recipeCategory: null,
        currentVersionNumber: current.versionNumber,
        versionCount: current.versionNumber,
        currentVersionStatus: current.status,
        allergenCodes: [],
        lineCount: current.lines.length,
        kinds: ['preparation'],
        soldAs: [],
        description: { en: '', ar: '' },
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
    };
}

const NO_PREVIEW: RecipeRollupPreview = {
    perRecipe: null,
    perServing: null,
    per100g: null,
    dietClassifications: [],
    ingredientsWithoutDiets: [],
    allergenSources: [],
    estimatedCost: null,
    computedCost: null,
    warnings: [],
};

function reads(record: () => RecipeAdmin) {
    return {
        getRecipe: async () => record(),
        listIngredients: async () => page(LIBRARY),
        getIngredient: async (id: IngredientId) => {
            const found = [...LIBRARY, MASTIC].find((entry) => entry.id === id);
            if (found === undefined) throw new Error('No such ingredient.');
            return found;
        },
        previewRecipeRollup: async () => NO_PREVIEW,
    };
}

const TABLE = 'kitchen-recipe-lines-table';
const PASTE = 'kitchen-recipe-paste';

/** The quantities on the recipe, in order. */
function quantities(): unknown[] {
    return screen
        .getAllByTestId(new RegExp(`^${TABLE}-row-.*-qty$`))
        .map((input) => input.props.value);
}

async function openEditor(
    writes: Record<string, unknown> = {},
    record: () => RecipeAdmin = () => recipe(),
) {
    const result = await renderStubScreen(
        <RecipeEditScreen recipe={String(RECIPE_ID)} initialTab="production" />,
        {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    ...reads(record),
                    listRecipeUsualShares: async () => [],
                    ...writes,
                },
            },
        },
    );
    await untilVisible('kitchen-recipe-paste-open');
    return result;
}

/* ── paste a recipe ─────────────────────────────────────────────────────────────────────────── */

const read = (
    source: string,
    en: string,
    quantity: number | null,
    unit: RecipeTextLine['unit'],
    ingredientId: IngredientId | null,
    ar: string | null = null,
): RecipeTextLine => ({ source, name: { en, ar }, quantity, unit, ingredientId });

const TEXT = '800 g cornstarch\n5 g mastic';
const LINES = [
    read('800 g cornstarch', 'Cornstarch', 800, 'g', STARCH.id),
    read('5 g mastic', 'Mastic', 5, 'g', null, 'مستكة'),
];

async function paste(text = TEXT) {
    await press('kitchen-recipe-paste-open');
    await untilVisible(`${PASTE}-text-input`);
    await type(`${PASTE}-text-input`, text);
    await waitFor(() => {
        expect(
            screen.getByTestId(`${PASTE}-read`).props.accessibilityState?.disabled ?? false,
        ).toBe(false);
    });
    await press(`${PASTE}-read`);
}

const row = (index: number) => `${PASTE}-row-${String(index)}`;

describe('paste a recipe', () => {
    it('adds nothing until Add lines, and replaces the quantity of an ingredient already there', async () => {
        const { repositories } = await openEditor({ readRecipeText: async () => LINES });
        await paste();
        await untilVisible(`${row(0)}-name`);

        expect(repositories.kitchenAdmin.readRecipeText).toHaveBeenCalledWith(TEXT);
        expect(screen.getByTestId(`${row(0)}-note`)).toHaveTextContent('Replaces 600.00 G');
        expect(screen.getByTestId(`${row(1)}-note`)).toHaveTextContent('Not in your ingredients');
        // What would overwrite a line waits for the cook's own tick.
        expect(screen.getByTestId(`${PASTE}-add`)).toHaveTextContent('Add lines · 0');
        await press(`${row(0)}-tick-control`);
        expect(screen.getByTestId(`${PASTE}-add`)).toHaveTextContent('Add lines · 1');

        await press(`${PASTE}-add`);
        await waitFor(() => {
            expect(screen.queryByTestId(`${PASTE}-text-input`)).toBeNull();
        });
        expect(quantities()).toEqual(['9000', '800']);
    });

    it('leaves the recipe as it was on Cancel, and keeps the text', async () => {
        await openEditor({ readRecipeText: async () => LINES });
        await paste();
        await untilVisible(`${row(0)}-name`);
        await press(`${PASTE}-cancel`);
        expect(quantities()).toEqual(['9000', '600']);

        await press('kitchen-recipe-paste-open');
        await untilVisible(`${PASTE}-text-input`);
        expect(screen.getByTestId(`${PASTE}-text-input`).props.value).toBe(TEXT);
    });

    it('takes an ingredient chosen from the list for one it does not know', async () => {
        await openEditor({
            readRecipeText: async () => [read('2 kg full cream', 'Full cream', 2, 'kg', null)],
        });
        await paste('2 kg full cream');
        await untilVisible(`${row(0)}-ingredient-trigger`);
        expect(screen.getByTestId(`${PASTE}-add`)).toHaveTextContent('Add lines · 0');

        await press(`${row(0)}-ingredient-trigger`);
        await untilVisible(`${row(0)}-ingredient-option-${String(MILK.id)}`);
        await press(`${row(0)}-ingredient-option-${String(MILK.id)}`);
        expect(screen.getByTestId(`${row(0)}-name`)).toHaveTextContent('Milk');
        expect(screen.getByTestId(`${row(0)}-quantity-input`).props.value).toBe('2000.00');
        expect(screen.getByTestId(`${row(0)}-note`)).toHaveTextContent('Replaces 9,000.00 G');
    });

    it('creates an ingredient it does not know, and comes back with the row ticked', async () => {
        const answer: IngredientAssistSuggestion = {
            existingMatches: [],
            possibleDuplicates: [],
            nameAr: 'مصطكى',
            categoryCode: 'store-cupboard',
            subcategoryCode: null,
            nutrition: {
                candidates: [
                    {
                        ref: 'usda:777',
                        provider: 'usda',
                        label: 'Mastic gum',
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
                    },
                ],
                pick: 0,
                relation: 'same',
                reason: 'Mastic gum.',
            },
            unit: 'kg',
            gramsPerUnit: null,
            allergens: { candidates: [], notices: [], pick: null, codes: null, reason: null },
            diets: null,
            unavailable: [],
        };
        const categories: readonly IngredientCategoryAdmin[] = [
            {
                code: 'store-cupboard',
                name: { en: 'Store cupboard', ar: 'المؤونة' },
                parentCode: null,
                displayOrder: 1,
                isActive: true,
            },
        ];
        const priced = {
            ...MILK,
            unitPrice: { amount: 0.001, currency: 'USD' as const },
        } as IngredientAdmin;
        const { repositories } = await openEditor({
            readRecipeText: async () => LINES,
            listIngredients: async () => page([priced, STARCH]),
            listAllergenClasses: async () => [],
            listIngredientCategories: async () => categories,
            assistIngredient: async () => answer,
            createIngredient: async () => MASTIC,
        });
        await paste();
        await untilVisible(`${row(1)}-ingredient-trigger`);
        await press(`${row(1)}-ingredient-trigger`);
        await untilVisible(`${row(1)}-ingredient-option-create`);
        expect(screen.getByTestId(`${row(1)}-ingredient-option-create`)).toHaveTextContent(
            /Create “Mastic”/,
        );
        await press(`${row(1)}-ingredient-option-create`);

        // The paste steps aside for the window every new ingredient is made in.
        await untilVisible(`${PASTE}-new-dialog`);
        expect(screen.queryByTestId(`${PASTE}-text-input`)).toBeNull();
        expect(screen.getByTestId(`${PASTE}-new-name-ar-input`).props.value).toBe('مستكة');
        expect(screen.getByTestId(`${PASTE}-new-create`)).toHaveTextContent('Create and tick');
        await type(`${PASTE}-new-price-input`, '0.4');

        // Nothing is saved without an allergen answer.
        await press(`${PASTE}-new-create`);
        expect(repositories.kitchenAdmin.createIngredient).not.toHaveBeenCalled();
        await untilVisible('allergen-answer-by-hand');
        await press('allergen-answer-by-hand');
        await press('allergen-answer-none-control');
        await press(`${PASTE}-new-create`);

        await untilVisible(`${row(1)}-name`);
        expect(repositories.kitchenAdmin.createIngredient).toHaveBeenCalledWith(
            expect.objectContaining({
                name: { en: 'Mastic', ar: 'مستكة' },
                unitPrice: { amount: 0.4, currency: 'USD' },
                allergens: [],
            }),
        );
        expect(screen.getByTestId(`${PASTE}-add`)).toHaveTextContent('Add lines · 1');
        await press(`${PASTE}-add`);
        await waitFor(() => {
            expect(quantities()).toEqual(['9000', '600', '5']);
        });
    });

    it.each([
        ['has no key', async () => null],
        ['fails', async () => Promise.reject(new Error('down'))],
    ])('says so when the assistant %s, and keeps the text', async (_label, readRecipeText) => {
        await openEditor({ readRecipeText });
        await paste();
        await waitFor(() => {
            expect(screen.getByTestId(`${PASTE}-status`)).toHaveTextContent(
                /AI is not answering right now/,
            );
        });
        expect(screen.getByTestId(`${PASTE}-text-input`).props.value).toBe(TEXT);
        expect(screen.getByTestId(`${PASTE}-add`)).toHaveTextContent('Add lines · 0');
    });

    it('says when it is reading, and when there is nothing in the text', async () => {
        let answer: (lines: readonly RecipeTextLine[]) => void = () => undefined;
        const { repositories } = await openEditor({
            readRecipeText: () =>
                new Promise((resolve) => {
                    answer = resolve;
                }),
        });
        await paste('Hello');
        await waitFor(() => {
            expect(screen.getByTestId(`${PASTE}-status`)).toHaveTextContent(/Reading/);
            // The bar can show a moment before the request itself has started.
            expect(repositories.kitchenAdmin.readRecipeText).toHaveBeenCalled();
        });
        await act(async () => {
            answer([]);
        });
        await untilVisible(`${PASTE}-none`);
    });
});

/* ── translate missing text ─────────────────────────────────────────────────────────────────── */

const step = (en: string, ar: string): RecipeStepAdmin => ({
    index: 1,
    instruction: { en, ar },
    minutes: null,
});
const withSteps =
    (...steps: RecipeStepAdmin[]) =>
    () =>
        recipe(version({ steps }));
const stepBoxes = (language: 'en' | 'ar') =>
    screen
        .getAllByTestId(new RegExp(`^kitchen-recipe-steps-.*-text-${language}-input$`))
        .map((input) => input.props.value);

describe('translate missing text', () => {
    it('writes only the empty boxes, and marks them until they are typed over', async () => {
        const { repositories } = await openEditor(
            { translateRecipeSteps: async () => ['اغلِ الحليب', 'Stir well'] },
            withSteps(step('Boil the milk', ''), step('', 'حرّك جيداً'), step('Serve', 'قدّم')),
        );
        await press('kitchen-recipe-translate');
        await waitFor(() => {
            expect(stepBoxes('ar')).toEqual(['اغلِ الحليب', 'حرّك جيداً', 'قدّم']);
        });
        expect(stepBoxes('en')).toEqual(['Boil the milk', 'Stir well', 'Serve']);
        expect(repositories.kitchenAdmin.translateRecipeSteps).toHaveBeenCalledWith([
            expect.objectContaining({ to: 'ar', text: 'Boil the milk' }),
            expect.objectContaining({ to: 'en', text: 'حرّك جيداً' }),
        ]);
        expect(screen.getAllByTestId(/^kitchen-recipe-steps-.*-ai-(en|ar)$/)).toHaveLength(2);
        // Nothing left to translate.
        expect(screen.queryByTestId('kitchen-recipe-translate')).toBeNull();

        const [first] = screen.getAllByTestId(/^kitchen-recipe-steps-.*-text-ar-input$/);
        await act(async () => {
            fireEvent.changeText(first!, 'سخّن الحليب');
        });
        expect(screen.getAllByTestId(/^kitchen-recipe-steps-.*-ai-(en|ar)$/)).toHaveLength(1);
    });

    it('changes nothing and says so when the assistant is not answering', async () => {
        await openEditor(
            { translateRecipeSteps: async () => null },
            withSteps(step('Boil the milk', '')),
        );
        await press('kitchen-recipe-translate');
        await untilVisible('kitchen-recipe-translate-down-toast');
        expect(stepBoxes('ar')).toEqual(['']);
        expect(screen.getByTestId('kitchen-recipe-translate')).toBeTruthy();
    });

    it('is not offered when every step has both languages', async () => {
        await openEditor({}, withSteps(step('Serve', 'قدّم')));
        await waitFor(() => {
            expect(stepBoxes('en')).toEqual(['Serve']);
        });
        expect(screen.queryByTestId('kitchen-recipe-translate')).toBeNull();
    });
});

/* ── a quantity that looks wrong ────────────────────────────────────────────────────────────── */

const SHARES = {
    listRecipeUsualShares: async () => [
        { ingredientId: MILK.id, recipes: 3, low: 0.7, typical: 0.9, high: 0.95 },
        { ingredientId: STARCH.id, recipes: 3, low: 0.04, typical: 0.06, high: 0.08 },
    ],
};

async function typeStarch(quantity: string) {
    const input = screen.getAllByTestId(new RegExp(`^${TABLE}-row-.*-qty$`))[1]!;
    await act(async () => {
        fireEvent.changeText(input, quantity);
    });
    expect(screen.queryByTestId(/-odd$/)).toBeNull();
    await act(async () => {
        fireEvent(input, 'blur');
    });
}

describe('a quantity that looks wrong', () => {
    it('is asked about once the box is left, and Use puts the usual one in', async () => {
        await openEditor(SHARES);
        await typeStarch('60000');
        await waitFor(() => {
            expect(screen.getByTestId(/-odd$/)).toHaveTextContent(/60,000.00 G looks too high/);
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(/-odd-use$/));
        });
        expect(quantities().map(Number)).toEqual([9000, 600]);
        expect(screen.queryByTestId(/-odd$/)).toBeNull();
    });

    it('is left alone after Keep', async () => {
        await openEditor(SHARES);
        await typeStarch('60000');
        await waitFor(() => {
            expect(screen.getByTestId(/-odd-keep$/)).toBeTruthy();
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(/-odd-keep$/));
        });
        expect(quantities()).toEqual(['9000', '60000']);
        expect(screen.queryByTestId(/-odd$/)).toBeNull();
    });
});

describe('prices on the recipe', () => {
    it('are read to the cent, however finely the server costs them', async () => {
        const money = (amount: number) => ({ amount, currency: 'USD' as const });
        await openEditor({
            previewRecipeRollup: async () => ({
                ...NO_PREVIEW,
                computedCost: {
                    currency: 'USD',
                    production: {
                        total: money(1234.5678),
                        costPerYieldUnit: null,
                        costPerYieldUnitWithWaste: null,
                        costPerPiece: null,
                        costPerPieceWithWaste: null,
                        wastePercent: 0,
                        uncostedLineNumbers: [],
                        isComplete: true,
                        lines: [MILK, STARCH].map((source, index) => ({
                            lineNumber: index + 1,
                            ingredientId: source.id,
                            unitCost: money(1.2345),
                            lineCost: money(617.2839),
                        })),
                    },
                    packaging: {
                        total: null,
                        costPerYieldUnit: null,
                        costPerYieldUnitWithWaste: null,
                        wastePercent: 0,
                        uncostedLineNumbers: [],
                        isComplete: true,
                        lines: [],
                    },
                    totalCostPerYieldUnit: null,
                    packages: [],
                    packs: [],
                },
            }),
        });
        await waitFor(() => {
            expect(screen.getByTestId(`${TABLE}-row-line-0-unit-price`)).toHaveTextContent('$1.23');
        });
    });
});
