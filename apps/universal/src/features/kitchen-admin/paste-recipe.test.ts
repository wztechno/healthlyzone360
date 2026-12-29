import type { RecipeTextLine } from '@healthy360/api-client/contracts';
import { IngredientId } from '@healthy360/domain-types';

import type { StepDraft } from './cooking-steps.tsx';
import { addPastedRows, amountIn, pastedRows, withIngredient } from './paste-recipe.ts';
import type { LineDraft, PickerEntry } from './recipe-line-table.tsx';
import { applyStepTranslations, missingStepTexts, translationsFrom } from './step-translation.ts';

const entry = (id: string, unit: PickerEntry['unit'], gramsPerUnit?: number) =>
    ({ id, unit, gramsPerUnit }) as PickerEntry;
const STARCH = entry('starch', 'kg');
const MILK = entry('milk', 'l', 1030);
const entryOf = (id: string) => [STARCH, MILK].find((one) => one.id === id) ?? null;
const read = (over: Partial<RecipeTextLine>): RecipeTextLine => ({
    source: '600 g corn starch',
    name: { en: 'Corn starch', ar: null },
    quantity: 600,
    unit: 'g',
    ingredientId: IngredientId.unsafe('starch'),
    ...over,
});
const line = (over: Partial<LineDraft>): LineDraft => ({
    key: 'line-0',
    ingredientId: 'starch',
    quantity: '1',
    unit: 'kg',
    note: 'Dissolve first',
    isOptional: false,
    ...over,
});
const keyOf = (index: number) => `new-${String(index)}`;

describe('a pasted recipe', () => {
    it('counts each quantity the way the ingredient is counted, and never by guessing', () => {
        expect(amountIn(600, 'g', STARCH)).toBe(0.6);
        expect(amountIn(2, 'cup', MILK)).toBe(0.48);
        expect(amountIn(515, 'g', MILK)).toBe(0.5);
        expect(amountIn(2, 'cup', STARCH)).toBeNull();
        expect(amountIn(3, 'piece', STARCH)).toBeNull();
    });

    it('ticks what can be added as it is, and leaves the rest to the cook', () => {
        const rows = pastedRows(
            [
                read({}),
                read({ quantity: null }),
                read({ ingredientId: null }),
                read({ quantity: 2, unit: 'g' }),
            ],
            entryOf,
            [],
        );
        expect(rows.map((row) => [row.amount, row.ticked])).toEqual([
            ['0.60', true],
            ['', false],
            ['', false],
            ['0.002', true],
        ]);
        // Created or chosen, the line takes the quantity it was read with.
        expect(withIngredient(rows[2]!, STARCH, [])).toMatchObject({
            amount: '0.60',
            ticked: true,
        });
    });

    it('replaces a line only when it is ticked, and keeps its comment', () => {
        const lines = [line({})];
        const rows = pastedRows([read({})], entryOf, lines);
        expect(rows[0]?.ticked).toBe(false);
        expect(addPastedRows(lines, rows, keyOf).lines).toEqual(lines);
        expect(addPastedRows(lines, [{ ...rows[0]!, ticked: true }], keyOf).lines).toEqual([
            line({ quantity: '0.6' }),
        ]);
    });

    it('keeps an ingredient the text names twice as two lines', () => {
        const rows = pastedRows([read({}), read({ quantity: 100 })], entryOf, []);
        expect(addPastedRows([], rows, keyOf).lines.map((one) => [one.key, one.quantity])).toEqual([
            ['new-0', '0.6'],
            ['new-1', '0.1'],
        ]);
    });
});

describe('translating the missing text of the steps', () => {
    const step = (key: string, en: string, ar: string): StepDraft => ({
        key,
        instruction: { en, ar },
        minutes: '',
        photoId: null,
        photoUri: null,
    });
    const steps = [
        step('a', 'Heat the milk.', ''),
        step('b', '', 'حرّك.'),
        step('c', 'Serve.', 'قدّم.'),
        step('d', '', ''),
    ];
    const asked = missingStepTexts(steps);

    it('asks only for a step written in one language', () => {
        expect(asked).toEqual([
            { key: 'a', to: 'ar', text: 'Heat the milk.' },
            { key: 'b', to: 'en', text: 'حرّك.' },
        ]);
    });

    it('fills the empty box and never one typed in, or whose source has changed', () => {
        const given = translationsFrom(asked, ['سخّن الحليب.', 'Stir.']);
        expect(applyStepTranslations(steps, asked, given).map((one) => one.instruction)).toEqual([
            { en: 'Heat the milk.', ar: 'سخّن الحليب.' },
            { en: 'Stir.', ar: 'حرّك.' },
            { en: 'Serve.', ar: 'قدّم.' },
            { en: '', ar: '' },
        ]);
        const typed = [step('a', 'Heat the milk.', 'كتابتي'), step('b', '', 'حرّك جيدًا.')];
        expect(applyStepTranslations(typed, asked, given)).toEqual(typed);
        expect(translationsFrom(asked, [null, 'Stir.'])).toEqual({
            b: { to: 'en', text: 'Stir.' },
        });
    });
});
