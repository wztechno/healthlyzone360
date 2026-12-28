import type { MeasureUnit } from '@healthy360/nutrition';

import { parseQuantity } from './format.ts';
import { massKg } from './packs-prices-section.tsx';
import type { LineDraft, PickerEntry } from './recipe-line-table.tsx';

/**
 * What a recipe's lines weigh, and what is lost between them and the yield.
 *
 * A line in grams or kilograms weighs what it says. Anything else is weighed by the ingredient's own
 * grams per unit — an egg, a litre of honey — when the line is written in the unit that figure is
 * per. A litre with no figure weighs a kilo, the kitchen's own rule (packs and the cost sheet read
 * it the same way). A piece with no figure cannot be weighed, and is named rather than left out:
 * a total that skipped it would report its weight as gained in the pan.
 */
export interface GoesIn {
    /** `null` when nothing is on the recipe yet or a line cannot be weighed. */
    readonly kg: number | null;
    /** The ingredients with no weight, each once, in line order. */
    readonly unweighed: readonly string[];
}

export function lineWeightKg(
    quantity: number,
    unit: MeasureUnit,
    entry: Pick<PickerEntry, 'unit' | 'gramsPerUnit'> | undefined,
): number | null {
    if (unit === 'kg' || unit === 'g') return massKg(quantity, unit);
    if (entry?.gramsPerUnit != null && entry.gramsPerUnit > 0 && entry.unit === unit) {
        return (quantity * entry.gramsPerUnit) / 1000;
    }
    return massKg(quantity, unit);
}

export function goesIn(rows: readonly LineDraft[], entries: readonly PickerEntry[]): GoesIn {
    const byId = new Map(entries.map((entry) => [String(entry.id), entry]));
    const unweighed: string[] = [];
    let kg = 0;
    let weighed = 0;
    for (const row of rows) {
        const quantity = parseQuantity(row.quantity);
        if (row.ingredientId === null || quantity === null) continue;
        const weight = lineWeightKg(quantity, row.unit, byId.get(String(row.ingredientId)));
        if (weight === null) {
            if (!unweighed.includes(row.ingredientId)) unweighed.push(row.ingredientId);
            continue;
        }
        kg += weight;
        weighed += 1;
    }
    return { kg: weighed === 0 || unweighed.length > 0 ? null : kg, unweighed };
}

/**
 * The share of what went in that did not come out, as a percentage. Never negative: rice that takes
 * up water loses nothing. `null` when either side is not known.
 */
export function autoWastePercent(inKg: number | null, outKg: number | null): number | null {
    if (inKg === null || inKg <= 0 || outKg === null || outKg <= 0) return null;
    return Math.max(0, ((inKg - outKg) / inKg) * 100);
}
