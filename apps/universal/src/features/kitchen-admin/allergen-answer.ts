import type {
    AllergenContainment,
    AllergenReferenceCandidate,
} from '@healthy360/api-client/contracts';

import type { AllergenChoice } from './allergen-choice-row.tsx';

/**
 * How an ingredient's allergens are answered on its form (New ingredient boards, 2026-12-06):
 *
 * - `product` — an Open Food Facts product, applied by the search (`matched`) or picked by the
 *   reader (`picked`); its own declarations are the answer.
 * - `hand` — the reader's own answer: "no allergens" ticked, or one choice per class, starting
 *   from the product it was opened from (`from`) so a changed row can say so.
 */
export type AllergenAnswer =
    | {
          readonly kind: 'product';
          readonly candidate: AllergenReferenceCandidate;
          readonly how: 'matched' | 'picked';
      }
    | {
          readonly kind: 'hand';
          readonly none: boolean;
          readonly choices: ReadonlyMap<string, AllergenChoice>;
          readonly from: AllergenReferenceCandidate | null;
      };

/** A product can stand as the answer only when it lists something: an empty list is not proof. */
export function productUsable(candidate: AllergenReferenceCandidate): boolean {
    return (
        candidate.importable && candidate.selection_token !== null && candidate.mappings.length > 0
    );
}

/** What a product says about each class, as the by-hand rows read it. */
export function productChoices(
    candidate: AllergenReferenceCandidate | null,
): ReadonlyMap<string, AllergenChoice> {
    return new Map(
        (candidate?.mappings ?? []).map((mapping) => [
            String(mapping.allergen_code),
            mapping.containment,
        ]),
    );
}

/** Opens "Edit by hand" from what is there now. */
export function handFrom(answer: AllergenAnswer | null): AllergenAnswer {
    if (answer?.kind === 'hand') return answer;
    const from = answer?.kind === 'product' ? answer.candidate : null;
    return { kind: 'hand', none: false, choices: productChoices(from), from };
}

/** The classes the answer declares, by containment; `null` while it is not an answer yet. */
export function answerMappings(
    answer: AllergenAnswer | null,
): readonly { readonly code: string; readonly containment: AllergenContainment }[] | null {
    if (answer === null) return null;
    if (answer.kind === 'product') {
        return answer.candidate.mappings.map((mapping) => ({
            code: String(mapping.allergen_code),
            containment: mapping.containment,
        }));
    }
    if (answer.none) return [];
    const chosen = [...answer.choices]
        .filter(([, choice]) => choice !== 'none')
        .map(([code, choice]) => ({ code, containment: choice as AllergenContainment }));
    return chosen.length === 0 ? null : chosen;
}

/** Whether the answer is complete enough to save. */
export function answerComplete(answer: AllergenAnswer | null): boolean {
    return answerMappings(answer) !== null;
}

/** The ref as people read it: the barcode, without the provider's prefix. */
export function plainRef(ref: string): string {
    return ref.replace(/^[a-z]+:/i, '');
}
