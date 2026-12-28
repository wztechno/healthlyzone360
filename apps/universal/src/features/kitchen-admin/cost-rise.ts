import type { CostAmount, RecipeCostHalf } from '@healthy360/api-client/contracts';

import { displayName } from './format.ts';
import type { PickerEntry } from './recipe-line-table.tsx';

export interface CostRise {
    /** How much more the batch costs than it did last week. */
    readonly total: CostAmount;
    /** The line that rose the most, and by how much. */
    readonly name: string;
    readonly part: CostAmount;
}

/**
 * Why a batch costs more than last week, or `null` when it does not.
 *
 * Every line whose unit price has a week before it is re-costed at that price; the rest did not move
 * as far as anyone knows. The quantities are today's on both sides, so editing the recipe never reads
 * as a price rising. Under a cent is rounding and says nothing.
 */
export function costRise(
    production: RecipeCostHalf | null,
    entries: readonly PickerEntry[],
    locale: string,
): CostRise | null {
    if (production === null) return null;
    let total = 0;
    let most: { readonly id: string; readonly amount: number } | null = null;
    let currency: CostAmount['currency'] | null = null;
    for (const line of production.lines) {
        const now = line.unitCost;
        const was = line.previousUnitCost ?? null;
        if (now === null || was === null || line.lineCost === null || now.amount <= 0) continue;
        if (was.currency !== now.currency) continue;
        const moved = line.lineCost.amount * (1 - was.amount / now.amount);
        total += moved;
        currency = line.lineCost.currency;
        if (moved > (most?.amount ?? 0)) most = { id: String(line.ingredientId), amount: moved };
    }
    if (currency === null || most === null || total < 0.01) return null;
    const entry = entries.find((candidate) => candidate.id === most.id);
    if (entry === undefined) return null;
    return {
        total: { amount: total, currency },
        name: displayName(entry.name, locale).value,
        part: { amount: most.amount, currency },
    };
}
