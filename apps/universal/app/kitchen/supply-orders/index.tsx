import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/supply-orders` — what this branch is short of, and the way into ordering it.
 *
 * `?created=` is optional and only ever set by the builder replacing itself after a successful
 * batch (SUP7): it carries the new orders' identifiers so the page can offer **Print them**.
 * Arriving here any other way simply has no parameter and no callout.
 */
const SupplyOrdersScreen = kitchenScreen(
    'kitchen-supply-orders-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).SupplyOrdersScreen,
);

export default function KitchenSupplyOrders() {
    // `?view=`: the order whose page is open, so the order page sent from it comes back to it.
    const { created, view } = useLocalSearchParams<{ created?: string; view?: string }>();
    return <SupplyOrdersScreen created={created} view={view} />;
}
