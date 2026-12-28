import { autoWastePercent, goesIn, lineWeightKg } from './recipe-weight.ts';
import type { LineDraft, PickerEntry } from './recipe-line-table.tsx';

const entry = (id: string, unit: PickerEntry['unit'], gramsPerUnit: number | null) =>
    ({ id, unit, gramsPerUnit }) as PickerEntry;
const row = (ingredientId: string, quantity: string, unit: LineDraft['unit']): LineDraft => ({
    key: ingredientId,
    ingredientId,
    quantity,
    unit,
    note: '',
    isOptional: false,
});

describe('what a line weighs', () => {
    it('reads a mass as itself, a litre as a kilo, and a piece by its own weight', () => {
        expect(lineWeightKg(350, 'g', undefined)).toBeCloseTo(0.35);
        expect(lineWeightKg(8, 'l', undefined)).toBe(8);
        expect(lineWeightKg(3, 'piece', entry('egg', 'piece', 55))).toBeCloseTo(0.165);
    });

    it('uses a litre’s own weight when the ingredient says one', () => {
        expect(lineWeightKg(2, 'l', entry('honey', 'l', 1420))).toBeCloseTo(2.84);
    });

    it('does not guess a piece nobody weighed, or a figure given for another unit', () => {
        expect(lineWeightKg(3, 'piece', entry('egg', 'piece', null))).toBeNull();
        expect(lineWeightKg(3, 'piece', entry('egg', 'kg', 1000))).toBeNull();
    });
});

describe('what goes in', () => {
    it('adds the lines up, and leaves a half-typed one out', () => {
        const total = goesIn([row('a', '8', 'l'), row('b', '350', 'g'), row('c', '', 'kg')], []);
        expect(total.kg).toBeCloseTo(8.35);
    });

    it('gives no total when one line has no weight, and names it once', () => {
        expect(
            goesIn([row('a', '8', 'l'), row('b', '2', 'piece'), row('b', '1', 'piece')], []),
        ).toEqual({ kg: null, unweighed: ['b'] });
    });
});

describe('the waste', () => {
    it('is the share that did not come out, and never less than nothing', () => {
        expect(autoWastePercent(9.97, 9.4)).toBeCloseTo(5.717, 2);
        expect(autoWastePercent(1, 2.5)).toBe(0);
        expect(autoWastePercent(null, 9.4)).toBeNull();
        expect(autoWastePercent(9.97, null)).toBeNull();
    });
});
