import { kitchenScreen } from '../../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/order-desk/requirements` — what this branch must buy for the days ahead. */
const OrderDeskRequirementsScreen = kitchenScreen(
    'kitchen-order-desk-requirements-loading',
    async () =>
        (await import('../../../../src/features/kitchen-admin/screens/index.ts'))
            .OrderDeskRequirementsScreen,
);

export default function KitchenOrderDeskRequirements() {
    return <OrderDeskRequirementsScreen />;
}
