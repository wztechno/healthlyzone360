import { lazyScreen } from '../../../src/shell/lazy-screen.tsx';

/** `/kitchen/ingredients/incomplete` — imported ingredients still owing nutrition or allergens. */
export default lazyScreen(
    'kitchen-ingredients-incomplete-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts'))
            .IncompleteIngredientsScreen,
);
