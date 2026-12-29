import type { RecipeStepToTranslate } from '@healthy360/api-client/contracts';

import type { StepDraft } from './cooking-steps.tsx';

/** A step written in one language only, and which box is empty. */
export interface MissingStepText extends RecipeStepToTranslate {
    readonly key: string;
}

/** What the assistant wrote, by step: its box carries the AI mark while it still holds this. */
export type StepTranslations = Readonly<
    Record<string, { readonly to: 'en' | 'ar'; readonly text: string }>
>;

export function missingStepTexts(steps: readonly StepDraft[]): readonly MissingStepText[] {
    return steps.flatMap((step): readonly MissingStepText[] => {
        const en = step.instruction.en.trim();
        const ar = step.instruction.ar.trim();
        if ((en === '') === (ar === '')) return [];
        return [
            en === ''
                ? { key: step.key, to: 'en', text: ar }
                : { key: step.key, to: 'ar', text: en },
        ];
    });
}

/** The answer matched back to the steps it was asked for; a step it could not write is left out. */
export function translationsFrom(
    asked: readonly MissingStepText[],
    texts: readonly (string | null)[],
): StepTranslations {
    return Object.fromEntries(
        asked.flatMap(({ key, to }, index) => {
            const text = texts[index] ?? null;
            return text === null ? [] : [[key, { to, text }]];
        }),
    );
}

/**
 * The answer over the steps as they are now. Only a box that is still empty is written, and only
 * while the text it was translated from still reads the same: the cook may have typed meanwhile.
 */
export function applyStepTranslations(
    steps: readonly StepDraft[],
    asked: readonly MissingStepText[],
    given: StepTranslations,
): readonly StepDraft[] {
    const from = new Map(asked.map((one) => [one.key, one.text]));
    return steps.map((step) => {
        const translation = given[step.key];
        if (translation === undefined) return step;
        const { to, text } = translation;
        const source = step.instruction[to === 'en' ? 'ar' : 'en'].trim();
        if (step.instruction[to].trim() !== '' || source !== from.get(step.key)) return step;
        return { ...step, instruction: { ...step.instruction, [to]: text } };
    });
}
