import { EMPTY_NUTRITION, draftFromAmounts, typedNutritionOf } from './nutrition-typed.ts';

const FULL = {
    energy: '320',
    protein: '0.5',
    carbohydrate: '79',
    fat: '1',
    fibre: '0',
    sugars: '0',
    saturatedFat: '0',
    sodium: '5',
};

describe('typed nutrition', () => {
    it('takes zero as an answer and a blank as none', () => {
        expect(typedNutritionOf(FULL)).toMatchObject({ energy: 320, fibre: 0, sodium: 5 });
        expect(typedNutritionOf({ ...FULL, fibre: '' })).toBeNull();
        expect(typedNutritionOf(EMPTY_NUTRITION)).toBeNull();
        expect(typedNutritionOf(null)).toBeNull();
    });

    it('refuses what no food can hold', () => {
        expect(typedNutritionOf({ ...FULL, fat: '101' })).toBeNull();
        expect(typedNutritionOf({ ...FULL, protein: '-1' })).toBeNull();
        expect(typedNutritionOf({ ...FULL, energy: 'abc' })).toBeNull();
    });

    it('starts from the figures it was opened on, leaving what they lack blank', () => {
        const draft = draftFromAmounts([
            { nutrient_id: 'energy', unit: 'kcal', value: 239 },
            { nutrient_id: 'saturated_fat', unit: 'g', value: 0 },
        ]);
        expect(draft).toEqual({ ...EMPTY_NUTRITION, energy: '239', saturatedFat: '0' });
        expect(draftFromAmounts([{ nutrientId: 'saturatedFat', value: 2 }]).saturatedFat).toBe('2');
    });
});
