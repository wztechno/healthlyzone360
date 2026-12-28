import { applyRecipeAssist, heldByAssist } from './recipe-assist.ts';

const ANSWER = {
    nameAr: 'مهلبية',
    category: 'dessert',
    descriptionEn: 'Milk pudding.',
    descriptionAr: 'حلوى الحليب.',
} as const;
const BLANK = { nameAr: '', category: null, description: { en: '', ar: '' } };

describe('the recipe assistant over a form', () => {
    it('fills what is blank and marks it', () => {
        const next = applyRecipeAssist(BLANK, ANSWER, null);
        expect(next).toEqual({
            nameAr: 'مهلبية',
            category: 'dessert',
            description: { en: 'Milk pudding.', ar: 'حلوى الحليب.' },
        });
        expect(Object.values(heldByAssist(next, ANSWER))).toEqual([true, true, true, true]);
    });

    it('never writes over what the cook typed, and drops the mark once a word changes', () => {
        const typed = {
            nameAr: 'محلاية',
            category: 'meal' as const,
            description: { en: 'Mine.', ar: '' },
        };
        const next = applyRecipeAssist(typed, ANSWER, null);
        expect(next).toEqual({ ...typed, description: { en: 'Mine.', ar: 'حلوى الحليب.' } });
        expect(heldByAssist(next, ANSWER)).toEqual({
            nameAr: false,
            category: false,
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
});
