import { kitchenScreen } from '../../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/order-desk/cash` — cash taken, hand-ins and the daily close, one tab each. */
const OrderDeskCashScreen = kitchenScreen(
    'kitchen-order-desk-cash-loading',
    async () =>
        (await import('../../../../src/features/kitchen-admin/screens/index.ts'))
            .OrderDeskCashScreen,
);

export default function KitchenOrderDeskCash() {
    return <OrderDeskCashScreen />;
}
