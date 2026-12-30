import { PRIVACY_EN } from './privacy.en.ts';
import { TERMS_AR } from './terms.ar.ts';
import { TERMS_EN } from './terms.en.ts';

/** One piece of a legal document, in reading order. */
export type LegalBlock =
    | { readonly kind: 'heading' | 'subheading' | 'text' | 'strong'; readonly text: string }
    | { readonly kind: 'list'; readonly items: readonly string[] };

/**
 * The details the documents leave blank. A `null` prints the document's own blank
 * (`[insert email]`), so a missing one is seen rather than guessed.
 */
export const LEGAL_DETAILS: Readonly<Record<'name' | 'email' | 'website', string | null>> = {
    name: 'Healthy360',
    email: null,
    website: null,
};

export interface LegalDocument {
    readonly en: readonly LegalBlock[];
    /** Absent until the owner supplies it; an Arabic reader gets the English meanwhile. */
    readonly ar?: readonly LegalBlock[];
}

export const TERMS: LegalDocument = { en: TERMS_EN, ar: TERMS_AR };
export const PRIVACY: LegalDocument = { en: PRIVACY_EN };

function fill(text: string): string {
    return text.replace(/\{\{(name|email|website)\}\}/g, (_, key: keyof typeof LEGAL_DETAILS) => {
        return LEGAL_DETAILS[key] ?? `[insert ${key}]`;
    });
}

/** The document in the reader's language, with the language it is really in and its blanks filled. */
export function readLegalDocument(
    document: LegalDocument,
    locale: string,
): { readonly language: 'en' | 'ar'; readonly blocks: readonly LegalBlock[] } {
    const arabic = locale.startsWith('ar') ? document.ar : undefined;
    return {
        language: arabic === undefined ? 'en' : 'ar',
        blocks: (arabic ?? document.en).map((block) =>
            block.kind === 'list'
                ? { kind: block.kind, items: block.items.map(fill) }
                : { kind: block.kind, text: fill(block.text) },
        ),
    };
}
