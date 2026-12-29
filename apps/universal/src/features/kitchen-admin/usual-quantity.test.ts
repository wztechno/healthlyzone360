import type { RecipeUsualShare } from '@healthy360/api-client/contracts';
import { IngredientId } from '@healthy360/domain-types';

import type { LineDraft, PickerEntry } from './recipe-line-table.tsx';
import { oddQuantities } from './usual-quantity.ts';

const entry = (id: string, unit: PickerEntry['unit'] = 'kg', gramsPerUnit?: number) =>
    ({ id, unit, gramsPerUnit }) as PickerEntry;
const ENTRIES = [
    entry('milk', 'l'),
    entry('starch'),
    entry('sugar'),
    entry('salt'),
    entry('gold'),
    entry('egg', 'piece', 50),
    entry('pita', 'piece'),
];
const share = (id: string, low: number, typical: number, high: number): RecipeUsualShare => ({
    ingredientId: IngredientId.unsafe(id),
    recipes: 3,
    low,
    typical,
    high,
});
const SHARES = [
    share('milk', 0.6, 0.8, 0.9),
    share('starch', 0.04, 0.06, 0.08),
    share('sugar', 0.05, 0.09, 0.15),
    share('salt', 0.002, 0.004, 0.009),
];
const row = (
    ingredientId: string,
    quantity: string,
    unit: LineDraft['unit'] = 'kg',
): LineDraft => ({
    key: ingredientId,
    ingredientId,
    quantity,
    unit,
    note: '',
    isOptional: false,
});
const odd = (rows: readonly LineDraft[], yieldKg: number | null = null) =>
    Object.fromEntries(oddQuantities(rows, ENTRIES, SHARES, yieldKg));

describe('a quantity that looks wrong', () => {
    it('finds the one wrong line and not the ones it distorts', () => {
        expect(odd([row('milk', '8', 'l'), row('starch', '60'), row('sugar', '0.9')])).toEqual({
            starch: { direction: 'high', suggested: 0.6 },
        });
        expect(odd([row('milk', '8', 'l'), row('starch', '0.0006'), row('sugar', '0.9')])).toEqual({
            starch: { direction: 'low', suggested: 0.6 },
        });
    });

    it('finds two, and answers in the unit the line is written in', () => {
        expect(
            odd([
                row('milk', '8', 'l'),
                row('starch', '60000', 'g'),
                row('sugar', '0.9'),
                row('salt', '40'),
            ]),
        ).toEqual({
            starch: { direction: 'high', suggested: 600 },
            salt: { direction: 'high', suggested: 0.04 },
        });
    });

    it('leaves a batch alone whatever its size, and an amount that is only generous', () => {
        expect(odd([row('milk', '800', 'l'), row('starch', '60'), row('sugar', '90')])).toEqual({});
        expect(odd([row('milk', '8', 'l'), row('starch', '1.5'), row('sugar', '0.9')])).toEqual({});
    });

    it('waits for the batch to have its body before calling the first spice too much', () => {
        expect(odd([row('salt', '0.04'), row('starch', '0.6')])).toEqual({});
        // The yield says how big the batch is before its body is typed.
        expect(odd([row('salt', '4'), row('starch', '0.6')], 9)).toEqual({
            salt: { direction: 'high', suggested: 0.04 },
        });
        // Something nobody can weigh may be the body.
        expect(
            odd([row('salt', '0.04'), row('starch', '0.6'), row('pita', '40', 'piece')]),
        ).toEqual({});
    });

    it('says nothing about an ingredient it does not know, or because of one', () => {
        expect(odd([row('gold', '900'), row('milk', '8', 'l'), row('starch', '0.6')])).toEqual({});
        expect(odd([row('milk', '8', 'l')])).toEqual({});
    });
});
