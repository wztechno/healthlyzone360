import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/ingredients/{ingredient}` — the record editor.
 *
 * `new` is a value of the same parameter rather than a sibling route file: creating and editing are
 * the same form with the same validation and the same unsaved guard, and two route files would be
 * two places to keep that in step. The identifier is validated in the screen, so a hand-typed link
 * produces the designed not-found state rather than a repository failure.
 *
 * `?needs=` and `?returnTo=` are what a recipe sends when one of its raw materials has something
 * to fix here: what to fix, and the recipe to go back to once it is saved (`ingredient-fix.ts`).
 */
const IngredientEditScreen = kitchenScreen(
    'kitchen-ingredient-editor-loading',
    async () =>
        (await import('../../../../src/features/kitchen-admin/screens/index.ts'))
            .IngredientEditScreen,
);

export default function KitchenIngredientEditor() {
    const { ingredient, returnTo, needs } = useLocalSearchParams<{
        ingredient?: string;
        returnTo?: string;
        needs?: string;
    }>();
    return <IngredientEditScreen ingredient={ingredient} returnTo={returnTo} needs={needs} />;
}
