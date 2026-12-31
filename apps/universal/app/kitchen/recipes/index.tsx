import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/recipes` — the recipe book, with its filters and the create affordance. */
const RecipesScreen = kitchenScreen(
    'kitchen-recipes-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).RecipesScreen,
);

export default function KitchenRecipes() {
    // `?view=`: the record whose page is open, so an editor sent from it comes back to it.
    const { view } = useLocalSearchParams<{ view?: string }>();
    return <RecipesScreen view={view} />;
}
