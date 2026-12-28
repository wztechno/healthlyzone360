import type { NutritionReferenceCandidate, TypedNutrition } from '@healthy360/api-client/contracts';
import { parseQuantity } from '@healthy360/design-system';

/** The eight figures of an ingredient, in the order its tiles draw them, and what each is in. */
export const TYPED_NUTRIENTS = [
    { key: 'energy', wire: 'energy', unit: 'kcal', max: 1000 },
    { key: 'protein', wire: 'protein', unit: 'g', max: 100 },
    { key: 'carbohydrate', wire: 'carbohydrate', unit: 'g', max: 100 },
    { key: 'fat', wire: 'fat', unit: 'g', max: 100 },
    { key: 'fibre', wire: 'fibre', unit: 'g', max: 100 },
    { key: 'sugars', wire: 'sugars', unit: 'g', max: 100 },
    { key: 'sodium', wire: 'sodium', unit: 'mg', max: 100000 },
    { key: 'saturatedFat', wire: 'saturated_fat', unit: 'g', max: 100 },
] as const satisfies readonly {
    readonly key: keyof TypedNutrition;
    readonly wire: string;
    readonly unit: string;
    readonly max: number;
}[];

export type NutritionDraft = Readonly<Record<keyof TypedNutrition, string>>;

export const EMPTY_NUTRITION: NutritionDraft = {
    energy: '',
    protein: '',
    carbohydrate: '',
    fat: '',
    fibre: '',
    sugars: '',
    saturatedFat: '',
    sodium: '',
};

/** Opens "Fill in by hand" from the figures already there: a USDA food's, or the record's own. */
export function draftFromAmounts(
    amounts:
        | readonly { readonly nutrientId: string; readonly value: number }[]
        | NutritionReferenceCandidate['nutrition_per_100g']['amounts'],
): NutritionDraft {
    const values = new Map(
        amounts.map((entry) => [
            'nutrientId' in entry ? entry.nutrientId : entry.nutrient_id,
            entry.value,
        ]),
    );
    const draft: Record<keyof TypedNutrition, string> = { ...EMPTY_NUTRITION };
    for (const { key, wire } of TYPED_NUTRIENTS) {
        const value = values.get(wire) ?? values.get(key);
        if (value !== undefined) draft[key] = String(value);
    }
    return draft;
}

/** Whether one figure can be saved: a zero can, a blank cannot. */
export function typedFigureValid(
    entry: (typeof TYPED_NUTRIENTS)[number],
    draft: NutritionDraft,
): boolean {
    const value = parseQuantity(draft[entry.key]);
    return value !== null && value >= 0 && value <= entry.max;
}

/** All eight figures, or `null` while one is still blank or impossible. */
export function typedNutritionOf(draft: NutritionDraft | null): TypedNutrition | null {
    if (draft === null || !TYPED_NUTRIENTS.every((entry) => typedFigureValid(entry, draft))) {
        return null;
    }
    const figures = Object.fromEntries(
        TYPED_NUTRIENTS.map(({ key }) => [key, parseQuantity(draft[key])]),
    );
    return figures as unknown as TypedNutrition;
}
