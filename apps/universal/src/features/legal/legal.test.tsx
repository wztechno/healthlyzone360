import { consentLegalPage } from '../account/consent-labels.ts';
import { LEGAL_PAGES } from './legal-pages.tsx';
import { LEGAL_DETAILS, TERMS, readLegalDocument } from './legal-text.ts';

const words = (blocks: ReturnType<typeof readLegalDocument>['blocks']) =>
    blocks.flatMap((block) => (block.kind === 'list' ? block.items : [block.text])).join('\n');

describe('the legal documents', () => {
    it('publishes terms and privacy, with no detail left as a code', () => {
        expect(LEGAL_PAGES.map((page) => page.slug)).toEqual(['terms', 'privacy']);
        for (const page of LEGAL_PAGES) {
            const text = words(readLegalDocument(page.document, 'en').blocks);
            expect(text).toContain(LEGAL_DETAILS.name);
            expect(text).not.toMatch(/\{\{|\}\}|\[insert name\]/);
        }
    });

    it('gives an Arabic reader the English, marked as English, until there is Arabic', () => {
        expect(readLegalDocument(TERMS, 'ar').language).toBe('en');

        const both = { ...TERMS, ar: [{ kind: 'text', text: 'أهلًا بك في {{name}}' }] } as const;
        const arabic = readLegalDocument(both, 'ar');
        expect(arabic.language).toBe('ar');
        expect(words(arabic.blocks)).toBe(`أهلًا بك في ${LEGAL_DETAILS.name ?? ''}`);
        expect(readLegalDocument(both, 'en').language).toBe('en');
    });

    it('knows which consent is about which page', () => {
        expect(consentLegalPage('consent.terms')).toBe('terms');
        expect(consentLegalPage('privacy_notice')).toBe('privacy');
        expect(consentLegalPage('marketing_email')).toBeNull();
        expect(consentLegalPage('something_new')).toBeNull();
    });
});
