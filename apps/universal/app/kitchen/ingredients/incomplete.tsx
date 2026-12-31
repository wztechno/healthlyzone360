import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/ingredients/incomplete` — imported ingredients still owing nutrition or allergens. */
export default kitchenScreen(
    'kitchen-ingredients-incomplete-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts'))
            .IncompleteIngredientsScreen,
);
