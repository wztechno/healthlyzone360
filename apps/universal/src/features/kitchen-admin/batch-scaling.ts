import type { RecipeVersionAdmin } from '@healthy360/api-client/contracts';
import type { MeasureUnit } from '@healthy360/nutrition';

import { normaliseQuantity, unitDimension } from './format.ts';

/**
 * Scaling a recipe version to a batch — the whole arithmetic of the batch planner, as pure
 * functions.
 *
 * Client-side and nothing else: there is no scaling endpoint, and there does not need to be. A
 * version already states what it makes (`yieldQuantity` in `yieldUnit`, and `yieldPieces` when it
 * counts), so "how much of each line for 10 kg?" is one division and two multiplications per row —
 * the batch factor and the waste rate ({@link withWaste}).
 * Keeping it here rather than in the screen is what lets the interesting cases — a target of zero,
 * a recipe with no piece count, a box that cannot be bought in fifths — be asserted without
 * rendering anything.
 *
 * **The arithmetic never converts a unit.** A line written in grams scales in grams; the planner
 * never turns 2500 g into 2.5 kg on the way to a figure. The one re-expression is on the way *out*:
 * {@link displayQuantity} reads a fraction of a kilogram as grams (and of a litre as millilitres),
 * because a cook weighs out 526 g and not 0.526 kg — and it borrows `format.ts`'s conversion table
 * rather than keeping a second one here.
 */

/** Which figure the cook is stating: a quantity in the yield unit, or a number of pieces. */
export type BatchMode = 'yield' | 'pieces';

/**
 * How many times over the recipe is being made, or `null` when that cannot be answered.
 *
 * `null` covers every unusable case as one: nothing typed, a zero or negative target, a version
 * with no yield recorded, and pieces mode on a recipe that does not count in pieces. They are one
 * answer because the screen gives them one treatment — it asks for a target instead of scaling —
 * and a caller that had to distinguish "no yield" from "no target" would be re-deriving what the
 * controls already say.
 *
 * The factor is deliberately not rounded. `10 ÷ 3` is 3.333…, and rounding it to a "sensible"
 * number of batches here would quietly restate the quantity the cook asked for.
 */
export function batchFactor(
    version: Pick<RecipeVersionAdmin, 'yieldQuantity' | 'yieldPieces'>,
    mode: BatchMode,
    target: number | null,
): number | null {
    const base = mode === 'pieces' ? version.yieldPieces : version.yieldQuantity;
    if (base === null || !Number.isFinite(base) || base <= 0) return null;
    if (target === null || !Number.isFinite(target) || target <= 0) return null;
    return target / base;
}

/**
 * The batch factor with a waste rate on top — what a line is actually issued at.
 *
 * The production batch's own rule (`MealExplosion::explodeBatch()` on the server), so the planner
 * shows what a batch planned for the same yield reserves: every ingredient line carries the
 * version's production waste rate and every packaging line its packaging waste rate. Ingredients go
 * through `withWaste(factor, version.wastePercent)`, packaging through
 * `withWaste(factor, version.packagingWastePercent)` *before* {@link scalePackaging} rounds anything
 * up — the server's order, so a 2 % allowance on 9.9 boxes asks for 11, not 10.
 *
 * The yield is untouched: waste is extra input, not less output, so the batches and portions
 * figures stay on the bare factor.
 */
export function withWaste(factor: number, wastePercent: number): number {
    return factor * (1 + wastePercent / 100);
}

/**
 * An ingredient quantity at this factor. Exact, never rounded.
 *
 * A fraction of a countable ingredient is a real instruction: one egg at 0.4 of a batch is 0.4 of
 * an egg, and a cook beating two eggs and using part of them is how that gets weighed out. Rounding
 * it up would silently change the recipe's proportions, which are the only thing this page exists
 * to preserve.
 *
 * The factor arrives with its waste already on it — see {@link withWaste}.
 */
export function scaleLine(quantity: number, factor: number): number {
    return quantity * factor;
}

/**
 * A packaging quantity at this factor, rounded **up** on anything counted.
 *
 * Packaging is the one place a fraction is not an instruction. Half a box is not a thing anybody
 * can pick off a shelf, and a planner that asked for 2.4 boxes would have a cook take two and run
 * out. So `count` and `package` units ceil; mass and volume — a litre of brine filling bottles,
 * cling film by the metre — stay exact, because those genuinely are divisible.
 */
export function scalePackaging(quantity: number, factor: number, unit: MeasureUnit): number {
    const scaled = quantity * factor;
    const dimension = unitDimension(unit);
    if (dimension !== 'count' && dimension !== 'package') return scaled;
    // Floating point first: 3 × (2.1 ÷ 0.7) is 9.000000000000002, and a bare ceil would call that
    // ten boxes. A figure within a billionth of a whole number is that whole number.
    return Math.ceil(scaled - WHOLE_NUMBER_TOLERANCE);
}

/** Far below any count a kitchen states, far above the error a product of two decimals carries. */
const WHOLE_NUMBER_TOLERANCE = 1e-9;

/** The unit a fraction of the larger one is read in. Two pairs; the table in `format.ts` has no more. */
const SMALLER_UNIT: Readonly<Partial<Record<MeasureUnit, MeasureUnit>>> = { kg: 'g', l: 'ml' };

/**
 * A scaled quantity, in the unit a cook would actually read it in.
 *
 * Under one kilogram reads as grams and under one litre as millilitres — `0.526 kg` is `526 g` on
 * the scale, and a column of `0.012 Kg` is a column of numbers nobody weighs. The figure is not
 * changed, only restated, so it stays exact; anything at or above one unit, in any other unit, or
 * empty, comes back as it was.
 */
export function displayQuantity(
    quantity: number,
    unit: MeasureUnit,
): { readonly quantity: number; readonly unit: MeasureUnit } {
    const smaller = SMALLER_UNIT[unit];
    if (smaller === undefined || quantity <= 0 || quantity >= 1) return { quantity, unit };
    const restated = normaliseQuantity(quantity, unit, smaller);
    return restated === null ? { quantity, unit } : { quantity: restated, unit: smaller };
}

/** One recipe on a day plan: its version's lines and how many times over it is made. */
export interface DayPlanEntry {
    /** Whatever names the recipe to the caller — its id. */
    readonly key: string;
    readonly version: Pick<
        RecipeVersionAdmin,
        'lines' | 'packaging' | 'wastePercent' | 'packagingWastePercent'
    >;
    /** The bare batch factor ({@link batchFactor}); `null` while the row has no usable target. */
    readonly factor: number | null;
}

/** How much of one total a single recipe asks for. */
export interface DayPlanUse {
    readonly key: string;
    readonly quantity: number;
}

/** One ingredient in one unit, across every recipe on the plan. */
export interface DayPlanTotal {
    readonly ingredientId: RecipeVersionAdmin['lines'][number]['ingredientId'];
    readonly unit: MeasureUnit;
    readonly total: number;
    /** Per recipe, in plan order — they sum to `total`. */
    readonly uses: readonly DayPlanUse[];
}

/**
 * Every ingredient a day's batches take, added up.
 *
 * Each recipe is scaled exactly as it is alone — its own factor, its own waste rates, packaging
 * rounded up **per recipe** ({@link scalePackaging}), because each batch takes whole boxes off the
 * shelf on its own. Then the same ingredient in the same unit is one row, keeping what each recipe
 * asked for.
 *
 * **Still no unit conversion.** Flour in kilograms in one recipe and grams in another is two rows:
 * adding them would be the one place this file changed a unit, and a total nobody can check against
 * either recipe.
 *
 * A row with no usable target adds nothing. Rows come out most-shared first — the ingredients that
 * decide whether the day works — and otherwise in the order the plan met them.
 */
export function sumDayPlan(entries: readonly DayPlanEntry[]): readonly DayPlanTotal[] {
    const totals = new Map<
        string,
        {
            readonly ingredientId: DayPlanTotal['ingredientId'];
            readonly unit: MeasureUnit;
            total: number;
            readonly uses: { readonly key: string; quantity: number }[];
        }
    >();

    const add = (
        entryKey: string,
        ingredientId: DayPlanTotal['ingredientId'],
        unit: MeasureUnit,
        quantity: number,
    ) => {
        const id = `${String(ingredientId)}|${unit}`;
        const row = totals.get(id) ?? { ingredientId, unit, total: 0, uses: [] };
        row.total += quantity;
        const use = row.uses.find((candidate) => candidate.key === entryKey);
        if (use === undefined) row.uses.push({ key: entryKey, quantity });
        else use.quantity += quantity;
        totals.set(id, row);
    };

    for (const { key, version, factor } of entries) {
        if (factor === null) continue;
        const ingredientFactor = withWaste(factor, version.wastePercent);
        const packagingFactor = withWaste(factor, version.packagingWastePercent);
        for (const line of version.lines) {
            add(key, line.ingredientId, line.unit, scaleLine(line.quantity, ingredientFactor));
        }
        for (const row of version.packaging) {
            add(
                key,
                row.ingredientId,
                row.unit,
                scalePackaging(row.quantity, packagingFactor, row.unit),
            );
        }
    }

    // `sort` is stable, so equally shared rows keep the order the plan met them in.
    return [...totals.values()].sort((left, right) => right.uses.length - left.uses.length);
}
