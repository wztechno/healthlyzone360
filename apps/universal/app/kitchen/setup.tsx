import { kitchenScreen } from '../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/setup` — the guided steps and the go-live gate. */
export default kitchenScreen(
    'kitchen-setup-loading',
    async () =>
        (await import('../../src/features/kitchen-admin/screens/index.ts')).KitchenSetupScreen,
);
