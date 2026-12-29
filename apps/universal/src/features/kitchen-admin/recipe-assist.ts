import type { RecipeAssistSuggestion, RecipeSellerKind } from '@healthy360/api-client/contracts';
import type { LocalisedText } from '@healthy360/api-client/contracts';

/** The fields the assistant may write on a recipe. */
export interface RecipeWords {
    readonly nameAr: string;
    readonly category: RecipeSellerKind | null;
    /** `''` when none is picked. */
    readonly subcategory: string;
    readonly description: LocalisedText;
}

/**
 * The assistant's answer over what the cook has: only a blank box, or one still holding the last
 * answer, is written. Anything typed stays.
 */
export function applyRecipeAssist(
    current: RecipeWords,
    answer: RecipeAssistSuggestion,
    previous: RecipeAssistSuggestion | null,
): RecipeWords {
    const fill = (now: string, next: string | null, last: string | null | undefined) =>
        next !== null && (now.trim() === '' || now === last) ? next : now;
    const category =
        answer.category !== null &&
        (current.category === null || current.category === previous?.category)
            ? answer.category
            : current.category;
    // A sub-category belongs to the category it was picked under: a new category drops the old one,
    // and the answer's own is only written beneath the answer's category.
    const subcategory = category === current.category ? current.subcategory : '';
    return {
        nameAr: fill(current.nameAr, answer.nameAr, previous?.nameAr),
        category,
        subcategory:
            category === answer.category
                ? fill(subcategory, answer.subcategory, previous?.subcategory)
                : subcategory,
        description: {
            en: fill(current.description.en, answer.descriptionEn, previous?.descriptionEn),
            ar: fill(current.description.ar, answer.descriptionAr, previous?.descriptionAr),
        },
    };
}

export interface RecipeAssistHeld {
    readonly nameAr: boolean;
    readonly category: boolean;
    readonly subcategory: boolean;
    readonly descriptionEn: boolean;
    readonly descriptionAr: boolean;
}

/** Which fields still hold the assistant's own words, so they carry its mark. */
export function heldByAssist(
    current: RecipeWords,
    answer: RecipeAssistSuggestion | null,
): RecipeAssistHeld {
    const same = (now: string | null, given: string | null | undefined) =>
        given != null && given !== '' && now === given;
    return {
        nameAr: same(current.nameAr, answer?.nameAr),
        category: same(current.category, answer?.category),
        subcategory: same(current.subcategory, answer?.subcategory),
        descriptionEn: same(current.description.en, answer?.descriptionEn),
        descriptionAr: same(current.description.ar, answer?.descriptionAr),
    };
}
