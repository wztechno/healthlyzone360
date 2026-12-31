import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/production-desk` — the batches this kitchen still has to move, with their edges. */
const ProductionDeskScreen = kitchenScreen(
    'kitchen-production-desk-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).ProductionDeskScreen,
);

export default function KitchenProductionDesk() {
    return <ProductionDeskScreen />;
}
