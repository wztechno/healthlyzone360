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

    it('has the same numbered sections in both languages', () => {
        const numbers = (locale: string) =>
            readLegalDocument(TERMS, locale)
                .blocks.flatMap((block) => (block.kind === 'heading' ? [block.text] : []))
                .map((heading) => heading.split('.')[0]);
        expect(readLegalDocument(TERMS, 'ar').language).toBe('ar');
        expect(numbers('ar')).toEqual(numbers('en'));
        expect(words(readLegalDocument(TERMS, 'ar').blocks)).not.toMatch(/\{\{|\[insert name\]/);
    });

    it('gives an Arabic reader the English, marked as English, where there is no Arabic', () => {
        expect(readLegalDocument({ en: TERMS.en }, 'ar').language).toBe('en');
    });

    it('knows which consent is about which page', () => {
        expect(consentLegalPage('consent.terms')).toBe('terms');
        expect(consentLegalPage('privacy_notice')).toBe('privacy');
        expect(consentLegalPage('marketing_email')).toBeNull();
        expect(consentLegalPage('something_new')).toBeNull();
    });
});
