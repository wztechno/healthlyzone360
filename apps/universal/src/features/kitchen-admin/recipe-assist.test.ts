import { applyRecipeAssist, heldByAssist } from './recipe-assist.ts';

const ANSWER = {
    available: true,
    existingMatches: [],
    nameAr: 'مهلبية',
    category: 'dessert',
    subcategory: null,
    descriptionEn: 'Milk pudding.',
    descriptionAr: 'حلوى الحليب.',
} as const;
const BLANK = { nameAr: '', category: null, subcategory: '', description: { en: '', ar: '' } };

describe('the recipe assistant over a form', () => {
    it('fills what is blank and marks it', () => {
        const next = applyRecipeAssist(BLANK, ANSWER, null);
        expect(next).toEqual({
            nameAr: 'مهلبية',
            category: 'dessert',
            subcategory: '',
            description: { en: 'Milk pudding.', ar: 'حلوى الحليب.' },
        });
        expect(Object.values(heldByAssist(next, ANSWER))).toEqual([true, true, false, true, true]);
    });

    it('never writes over what the cook typed, and drops the mark once a word changes', () => {
        const typed = {
            nameAr: 'محلاية',
            category: 'meal' as const,
            subcategory: '',
            description: { en: 'Mine.', ar: '' },
        };
        const next = applyRecipeAssist(typed, ANSWER, null);
        expect(next).toEqual({ ...typed, description: { en: 'Mine.', ar: 'حلوى الحليب.' } });
        expect(heldByAssist(next, ANSWER)).toEqual({
            nameAr: false,
            category: false,
            subcategory: false,
            descriptionEn: false,
            descriptionAr: true,
        });
    });

    it('replaces its own last answer on a second run, and leaves a field it is unsure of', () => {
        const first = applyRecipeAssist(BLANK, ANSWER, null);
        const again = { ...ANSWER, nameAr: 'مهلبية بماء الزهر', category: null };
        expect(applyRecipeAssist(first, again, ANSWER)).toEqual({
            ...first,
            nameAr: 'مهلبية بماء الزهر',
        });
    });

    it('files a sub-category only beneath its own category, and drops it with the category', () => {
        const sauce = { ...ANSWER, category: 'sauce', subcategory: 'cold_sauce_dip' } as const;
        const filed = applyRecipeAssist(BLANK, sauce, null);
        expect(filed.subcategory).toBe('cold_sauce_dip');
        expect(heldByAssist(filed, sauce).subcategory).toBe(true);
        // The cook already chose the category, or the sub-category.
        const chosen = { ...BLANK, category: 'sauce' as const };
        expect(applyRecipeAssist(chosen, sauce, null).subcategory).toBe('cold_sauce_dip');
        expect(
            applyRecipeAssist({ ...chosen, subcategory: 'marinade_prep' }, sauce, null).subcategory,
        ).toBe('marinade_prep');
        expect(applyRecipeAssist({ ...BLANK, category: 'meal' }, sauce, null).subcategory).toBe('');
        // A second answer that is no longer a sauce.
        expect(applyRecipeAssist(filed, ANSWER, sauce)).toMatchObject({
            category: 'dessert',
            subcategory: '',
        });
    });
});
