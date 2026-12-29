import type { RecipeUsualShare } from '@healthy360/api-client/contracts';

import { parseQuantity } from './format.ts';
import type { LineDraft, PickerEntry } from './recipe-line-table.tsx';
import { lineWeightKg } from './recipe-weight.ts';

/** A line's quantity that is far from what the kitchen's own recipes use. */
export interface OddQuantity {
    readonly direction: 'high' | 'low';
    /** What was probably meant: the same digits with the decimal point moved. In the line's unit. */
    readonly suggested: number;
}

/** How far outside the usual range a quantity has to be before it is asked about. */
const FAR = 8;
/** The slips a keyboard makes: grams typed as kilos, a lost decimal point. */
const SLIPS = [0.1, 10, 0.01, 100, 0.001, 1000];
/** A batch has its body once something that is usually this much of one is on it. */
const BODY_SHARE = 0.1;

/** A share as a multiple of everything else in the batch. */
const againstRest = (share: number) => (share >= 1 ? Infinity : share / (1 - share));

/**
 * The lines whose quantity looks wrong, by row key — 60 kg of cornstarch in ten litres of milk.
 *
 * Plain arithmetic over the shares the kitchen's published recipes use. One wrong line distorts the
 * share of every other, so the worst is found first, put right in the reckoning, and the rest are
 * judged again: 60 kg of cornstarch must not make the milk "too low".
 *
 * It says nothing rather than guess. A high quantity is only judged once the yield is typed or the
 * batch has its body, because the first spice on an empty recipe is always all of it; and an
 * ingredient the shares do not know never counts towards calling another one low.
 */
export function oddQuantities(
    rows: readonly LineDraft[],
    entries: readonly PickerEntry[],
    shares: readonly RecipeUsualShare[],
    yieldKg: number | null,
): ReadonlyMap<string, OddQuantity> {
    const byId = new Map(entries.map((entry) => [String(entry.id), entry]));
    const usual = new Map(shares.map((share) => [String(share.ingredientId), share]));
    let unweighed = false;
    const lines = rows.flatMap((row) => {
        const quantity = parseQuantity(row.quantity);
        if (row.ingredientId === null || quantity === null || quantity <= 0) return [];
        const kg = lineWeightKg(quantity, row.unit, byId.get(row.ingredientId));
        if (kg === null) {
            unweighed = true;
            return [];
        }
        return [{ key: row.key, quantity, kg, usual: usual.get(row.ingredientId) }];
    });
    /** The batch around a line: everything else on it, never less than the yield leaves room for. */
    const restOf = (index: number, typical: number) =>
        Math.max(
            lines.reduce((sum, other, at) => sum + (at === index ? 0 : other.kg), 0),
            (yieldKg ?? 0) * (1 - typical),
        );
    const knownRestOf = (index: number) =>
        lines.reduce(
            (sum, other, at) => sum + (at === index || other.usual === undefined ? 0 : other.kg),
            0,
        );
    /** The slip that brings a weight closest to its usual share. */
    const slipOf = (index: number, kg: number, typical: number, high: boolean) => {
        const rest = high ? restOf(index, typical) : knownRestOf(index);
        const target = (againstRest(Math.min(typical, 0.99)) * rest) / kg;
        return SLIPS.reduce((best, next) =>
            Math.abs(Math.log(next / target)) < Math.abs(Math.log(best / target)) ? next : best,
        );
    };

    const found: { index: number; kg: number; typical: number; high: boolean }[] = [];
    for (;;) {
        let worst: { index: number; by: number; high: boolean } | null = null;
        for (const [index, line] of lines.entries()) {
            if (line.usual === undefined || found.some((one) => one.index === index)) continue;
            const { low, typical, high } = line.usual;
            const hasBody =
                (yieldKg ?? 0) > 0 ||
                (!unweighed &&
                    lines.some(
                        (other, at) => at !== index && (other.usual?.typical ?? 0) >= BODY_SHARE,
                    ));
            const rest = restOf(index, typical);
            const known = knownRestOf(index);
            const over = rest > 0 && hasBody ? line.kg / rest / againstRest(high) : 0;
            const under = known > 0 ? low / (line.kg / (line.kg + known)) : 0;
            const by = Math.max(over, under);
            if (by >= FAR && by > (worst?.by ?? 0)) worst = { index, by, high: over >= under };
        }
        const line = worst === null ? undefined : lines[worst.index];
        if (worst === null || line?.usual === undefined) break;
        const { typical } = line.usual;
        found.push({ index: worst.index, kg: line.kg, typical, high: worst.high });
        line.kg *= slipOf(worst.index, line.kg, typical, worst.high);
    }

    // Suggested only now: the first one found was measured beside the others' wrong weights.
    return new Map(
        found.map(({ index, kg, typical, high }) => {
            const line = lines[index]!;
            return [
                line.key,
                {
                    direction: high ? ('high' as const) : ('low' as const),
                    // The API keeps four decimals.
                    suggested: Number(
                        (line.quantity * slipOf(index, kg, typical, high)).toFixed(4),
                    ),
                },
            ];
        }),
    );
}
