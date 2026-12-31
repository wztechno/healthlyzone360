import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/delivery-windows` — the kitchen's delivery slots, which each zone then chooses among. */
const DeliveryWindowsScreen = kitchenScreen(
    'kitchen-windows-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts'))
            .DeliveryWindowsScreen,
);

export default function KitchenDeliveryWindows() {
    return <DeliveryWindowsScreen />;
}
