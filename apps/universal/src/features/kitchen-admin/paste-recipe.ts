import type { RecipeTextLine } from '@healthy360/api-client/contracts';
import type { MeasureUnit } from '@healthy360/nutrition';

import { parseQuantity } from './format.ts';
import type { LineDraft, PickerEntry } from './recipe-line-table.tsx';

/** One line read out of a pasted recipe, as the cook checks it. */
export interface PastedRow {
    readonly key: string;
    readonly line: RecipeTextLine;
    /** The kitchen's ingredient; `null` until one is chosen or created. */
    readonly entry: PickerEntry | null;
    /** In the ingredient's own unit, as typed. Blank when the text's could not be turned into it. */
    readonly amount: string;
    readonly ticked: boolean;
}

/** Grams or millilitres in one of a unit. The spoons and the cup are the API's own. */
const MASS: Partial<Record<MeasureUnit, number>> = { g: 1, kg: 1000 };
const VOLUME: Partial<Record<MeasureUnit, number>> = { ml: 1, l: 1000, tsp: 5, tbsp: 15, cup: 240 };

/**
 * A quantity as the ingredient is counted, or `null` when nothing says how: a cup of flour is not
 * turned into kilos by guessing what flour weighs.
 */
export function amountIn(
    quantity: number,
    unit: MeasureUnit,
    entry: Pick<PickerEntry, 'unit' | 'gramsPerUnit'>,
): number | null {
    if (unit === entry.unit) return quantity;
    for (const ratios of [MASS, VOLUME]) {
        const from = ratios[unit];
        const to = ratios[entry.unit];
        if (from !== undefined && to !== undefined) return (quantity * from) / to;
    }
    const grams = MASS[unit];
    return grams !== undefined && entry.gramsPerUnit != null && entry.gramsPerUnit > 0
        ? (quantity * grams) / entry.gramsPerUnit
        : null;
}

/** A figure for the box: two decimals, or the four the API keeps when it needs them. */
function amountText(value: number | null): string {
    if (value === null) return '';
    const kept = Number(value.toFixed(4));
    if (kept <= 0) return '';
    return kept === Number(kept.toFixed(2)) ? kept.toFixed(2) : String(kept);
}

export function isUsable(row: PastedRow): boolean {
    return row.entry !== null && (parseQuantity(row.amount) ?? 0) > 0;
}

/** What the recipe already says about the row's ingredient — the line that adding it replaces. */
export function lineReplacedBy(row: PastedRow, lines: readonly LineDraft[]): LineDraft | undefined {
    return row.entry === null
        ? undefined
        : lines.find((line) => line.ingredientId === row.entry?.id);
}

/** Gives a row its ingredient. Ticked when it can be added as it is and replaces nothing. */
export function withIngredient(
    row: PastedRow,
    entry: PickerEntry | null,
    lines: readonly LineDraft[],
): PastedRow {
    const { quantity, unit } = row.line;
    const next: PastedRow = {
        ...row,
        entry,
        amount:
            entry === null || quantity === null || unit === null
                ? ''
                : amountText(amountIn(quantity, unit, entry)),
        ticked: false,
    };
    return { ...next, ticked: isUsable(next) && lineReplacedBy(next, lines) === undefined };
}

export function pastedRows(
    read: readonly RecipeTextLine[],
    entryOf: (id: string) => PickerEntry | null,
    lines: readonly LineDraft[],
): readonly PastedRow[] {
    return read.map((line, index) =>
        withIngredient(
            { key: String(index), line, entry: null, amount: '', ticked: false },
            line.ingredientId === null ? null : entryOf(String(line.ingredientId)),
            lines,
        ),
    );
}

/**
 * The ticked rows on the recipe. One whose ingredient is already there takes that line's place and
 * keeps its comment; an ingredient the text names twice is two lines, as it was written.
 */
export function addPastedRows(
    lines: readonly LineDraft[],
    rows: readonly PastedRow[],
    keyOf: (index: number) => string,
): { readonly lines: readonly LineDraft[]; readonly changed: readonly LineDraft[] } {
    const next = [...lines];
    const changed: LineDraft[] = [];
    for (const [index, row] of rows.entries()) {
        const { entry } = row;
        if (!row.ticked || entry === null || !isUsable(row)) continue;
        const quantity = String(parseQuantity(row.amount));
        const at = next.findIndex(
            (line) => line.ingredientId === entry.id && !changed.includes(line),
        );
        const replaced = lines.some((line) => line.key === next[at]?.key) ? next[at] : undefined;
        const line: LineDraft =
            replaced === undefined
                ? {
                      key: keyOf(index),
                      ingredientId: entry.id,
                      quantity,
                      unit: entry.unit,
                      note: '',
                      isOptional: false,
                  }
                : { ...replaced, quantity, unit: entry.unit };
        if (replaced === undefined) next.push(line);
        else next[at] = line;
        changed.push(line);
    }
    return { lines: next, changed };
}
