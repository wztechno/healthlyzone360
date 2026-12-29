import type {
    RecipeAdmin,
    RecipeSellerKind,
    ReferenceSeries,
} from '@healthy360/api-client/contracts';
import type { SelectOption } from '@healthy360/design-system';
import type { TFunction } from 'i18next';

import { RECIPE_KIND_LABEL_KEYS } from './catalogue/recipe-columns.tsx';

/**
 * How a recipe is filed: its category, that category's sub-categories, and the numbers each runs in.
 *
 * The category is asked on the Description tab. It is what the recipe is sold as — a dessert's item
 * is a `dessert` — and, while nothing sells it, what it is filed under in the recipe book.
 */

/** The catalogue-item category each packaged kind files into. `ProductCategorySeeder`'s own codes. */
export const ITEM_CATEGORY: Readonly<Record<Exclude<RecipeSellerKind, 'meal'>, string>> = {
    sauce: 'sauce',
    dressing: 'dressing',
    frozen_meal: 'frozen_meal',
    dessert: 'dessert',
};

/**
 * The reference series each kind numbers in — `SAC-0016`, `DRS-0015`, and a meal's recipe its own
 * `RC-`.
 *
 * A sauce's handle is the item's, because a cook quotes it off the sauces sheet. Meals carry no
 * series of their own — the sheets do not number them all — so a meal's create form shows the
 * recipe's.
 */
export const REFERENCE_SERIES: Readonly<Record<RecipeSellerKind, ReferenceSeries>> = {
    meal: 'RC-',
    sauce: 'SAC-',
    dressing: 'DRS-',
    frozen_meal: 'FRZ-',
    dessert: 'DST-',
};

export function categoryOptions(
    kinds: readonly RecipeSellerKind[],
    t: TFunction,
): readonly SelectOption<RecipeSellerKind>[] {
    return kinds.map((kind) => ({ value: kind, label: t(RECIPE_KIND_LABEL_KEYS[kind]) }));
}

/**
 * The sub-category words, as the sauces sheet's own filter lists them.
 *
 * Values are the `recipe_category` column's — snake case, matching `cooking_sauce`, which the
 * import already writes for every SC- row. Dressings have one, `salad_dressing` — the value the
 * import writes for every dressing — and it is drawn even so, beside the category, so a dressing is
 * filed the way a sauce is. The other kinds have no list: the form still draws the field, greyed
 * out, so it does not appear out of nowhere when a sauce is picked.
 */
export function subcategoryOptions(
    kind: RecipeSellerKind | null,
    t: TFunction,
): readonly SelectOption[] {
    if (kind === 'dressing') {
        return [{ value: 'salad_dressing', label: t('kitchen:dressings.kindSaladDressing') }];
    }
    if (kind !== 'sauce') return [];

    return [
        { value: 'cold_sauce_dip', label: t('kitchen:sauces.kindColdSauce') },
        { value: 'cooking_sauce', label: t('kitchen:sauces.kindCookingSauce') },
        { value: 'dessert_sauce', label: t('kitchen:sauces.kindDessertSauce') },
        { value: 'marinade_prep', label: t('kitchen:sauces.kindMarinadePrep') },
    ];
}

/** The category a saved recipe stands under: what sells it, else what it was filed under. */
export function categoryOf(recipe: RecipeAdmin): RecipeSellerKind | null {
    return recipe.soldAs?.[0]?.itemType ?? recipe.filedKind ?? null;
}
