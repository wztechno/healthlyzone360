import { describe, expect, it } from 'vitest';

import { COUNTRY_CODES } from './countries.ts';

describe('COUNTRY_CODES', () => {
    it('holds every ISO 3166-1 alpha-2 code once, as the API’s countries table does', () => {
        expect(COUNTRY_CODES).toHaveLength(249);
        expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
        expect(COUNTRY_CODES.every((code) => /^[A-Z]{2}$/u.test(code))).toBe(true);
    });

    it('includes the markets the platform sells in', () => {
        for (const code of ['AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'JO', 'EG', 'LB', 'US']) {
            expect(COUNTRY_CODES).toContain(code);
        }
    });
});
