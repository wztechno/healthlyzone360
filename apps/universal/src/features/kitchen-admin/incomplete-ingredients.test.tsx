import type { IngredientAdmin } from '@healthy360/api-client/contracts';
import { AllergenCode, IngredientId } from '@healthy360/domain-types';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { TEST_ORGANISATION_ID, kitchenManagerSession } from '../../testing/session-fixtures.ts';
import { withDeskWidth } from '../../testing/desk-width.ts';
import { page } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { IncompleteIngredientsScreen } from './screens/incomplete-ingredients-screen.tsx';

/**
 * The page where an import's gaps are finished. What matters: only a row whose look-up is over can
 * be confirmed; a confirmation names the version that was read; and a row with nothing suggested
 * sends the reader to the form instead.
 */

jest.mock('expo-router', () => {
    const push = jest.fn();
    return {
        __esModule: true,
        useRouter: () => ({ push, replace: jest.fn(), setParams: jest.fn(), back: jest.fn() }),
        usePathname: () => '/kitchen/ingredients/incomplete',
        useLocalSearchParams: () => ({}),
        Link: ({ children }: { children: ReactNode }) => children,
        __push: push,
    };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as { __push: jest.Mock };

const SCREEN = 'kitchen-ingredients-incomplete';
const id = (n: number) => IngredientId.unsafe(`0198c5f2-7d3a-7b1e-9c4d-2f6a8b0e360${String(n)}`);

function row(n: number, name: string, overrides: Partial<IngredientAdmin>): IngredientAdmin {
    return {
        id: id(n),
        meta: {
            status: 'draft',
            lockVersion: n,
            createdAt: '2026-12-31T08:00:00Z',
            updatedAt: '2026-12-31T08:00:00Z',
            updatedByName: null,
        },
        name: { en: name, ar: name },
        slug: name,
        reference: `ING-90${String(n)}`,
        categoryCode: '',
        subcategoryCode: null,
        measurementUnit: 'kg',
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
        allergensAssessedClear: false,
        dietClassifications: [],
        dietsAssessed: false,
        aliases: [],
        organisationId: TEST_ORGANISATION_ID,
        forkedFromId: null,
        isEditable: true,
        notes: null,
        ...overrides,
    } as IngredientAdmin;
}

const NUTRITION = {
    ref: 'usda:1',
    provider: 'usda',
    label: 'Seeds, sesame butter, tahini',
    brand: null,
    data_type: 'SR Legacy',
    nutrition_per_100g: {
        basis: 'per_100g',
        amounts: [
            { nutrient_id: 'energy', value: 592, unit: 'kcal' },
            { nutrient_id: 'protein', value: 17.4, unit: 'g' },
        ],
    },
    suitable: true,
    reasons: [],
    missing_nutrients: [],
    unsupported_basis: false,
    source_hash: 'a',
    retrieved_at: '2026-12-31T08:00:00Z',
} as const;

const SESAME = {
    suggestion: {
        allergens: [{ allergenCode: AllergenCode.unsafe('sesame'), containment: 'contains' }],
        reason: 'Made from sesame.',
    },
} as const;

const TAHINI = row(1, 'Tahini', {
    pendingNutrition: { suggestion: NUTRITION },
    pendingAllergens: SESAME,
    aiFill: { status: 'done', fields: ['category', 'diets'] },
});
const WAITING = row(2, 'Sumac', {
    pendingNutrition: { suggestion: null },
    pendingAllergens: SESAME,
    aiFill: { status: 'queued', fields: [] },
});
const MANUAL = row(3, 'House blend', {
    pendingNutrition: { suggestion: null },
    aiFill: { status: 'done', fields: [] },
});

function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

describe('Incomplete ingredients', () => {
    it('confirms what is ready, at the version it was read, and leaves the rest', async () =>
        withDeskWidth(async () => {
            const confirm = jest.fn(async () => [
                { id: TAHINI.id, outcome: 'confirmed' as const, message: null },
            ]);
            const list = jest.fn(async () => page([TAHINI, WAITING, MANUAL]));
            await renderStubScreen(<IncompleteIngredientsScreen />, {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: { listIngredients: list, confirmIngredientSuggestions: confirm },
                },
            });
            await untilVisible(`${SCREEN}-table`);

            expect(list).toHaveBeenCalledWith(expect.objectContaining({ incomplete: true }));
            expect(screen.getByText('Seeds, sesame butter, tahini')).toBeTruthy();
            expect(screen.getAllByText('Made from sesame.')).toHaveLength(2);
            // Still being looked up, and nothing found: neither can be ticked.
            expect(screen.queryByTestId(`${SCREEN}-pick-${String(WAITING.id)}`)).toBeNull();
            expect(screen.queryByTestId(`${SCREEN}-pick-${String(MANUAL.id)}`)).toBeNull();
            expect(screen.getByTestId(`${SCREEN}-confirm`)).toBeDisabled();

            await fireEvent.press(screen.getByTestId(`${SCREEN}-pick-all-control`));
            await fireEvent.press(screen.getByTestId(`${SCREEN}-confirm`));

            await untilVisible(`${SCREEN}-confirmed-toast`);
            expect(confirm).toHaveBeenCalledWith([{ id: TAHINI.id, lockVersion: 1 }]);
        }));

    it('asks the assistant again, and says so when nothing was taken', async () =>
        withDeskWidth(async () => {
            const fill = jest.fn(async () => 0);
            await renderStubScreen(<IncompleteIngredientsScreen />, {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        listIngredients: async () => page([MANUAL]),
                        fillIngredientGaps: fill,
                    },
                },
            });
            await untilVisible(`${SCREEN}-table`);
            await fireEvent.press(screen.getByTestId(`${SCREEN}-ask`));

            await untilVisible(`${SCREEN}-asked-toast`);
            expect(fill).toHaveBeenCalledTimes(1);
            expect(routerMock.__push).not.toHaveBeenCalled();
        }));
});
