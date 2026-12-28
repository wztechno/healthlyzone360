import type { RecipeCostHalf } from '@healthy360/api-client/contracts';

import { costRise } from './cost-rise.ts';
import type { PickerEntry } from './recipe-line-table.tsx';

const usd = (amount: number) => ({ amount, currency: 'USD' as const });
const ENTRIES = [
    { id: 'pistachio', name: { en: 'Pistachio', ar: 'فستق' } },
    { id: 'milk', name: { en: 'Milk', ar: 'حليب' } },
] as unknown as readonly PickerEntry[];
const half = (lines: readonly object[]) => ({ lines }) as unknown as RecipeCostHalf;

describe('why a batch costs more than last week', () => {
    it('adds up what each price moved, and names the line that moved most', () => {
        const rise = costRise(
            half([
                {
                    ingredientId: 'pistachio',
                    unitCost: usd(24),
                    previousUnitCost: usd(21.43),
                    lineCost: usd(8.4),
                },
                {
                    ingredientId: 'milk',
                    unitCost: usd(1.1),
                    previousUnitCost: usd(1.08),
                    lineCost: usd(8.8),
                },
            ]),
            ENTRIES,
            'en',
        );
        expect(rise?.name).toBe('Pistachio');
        expect(rise?.part.amount).toBeCloseTo(0.9, 2);
        expect(rise?.total.amount).toBeCloseTo(1.06, 2);
    });

    it('says nothing when nothing rose, or no week came before', () => {
        const milk = { ingredientId: 'milk', unitCost: usd(1), lineCost: usd(8) };
        expect(costRise(half([{ ...milk, previousUnitCost: usd(1.2) }]), ENTRIES, 'en')).toBeNull();
        expect(costRise(half([{ ...milk, previousUnitCost: null }]), ENTRIES, 'en')).toBeNull();
        expect(costRise(null, ENTRIES, 'en')).toBeNull();
    });
});
