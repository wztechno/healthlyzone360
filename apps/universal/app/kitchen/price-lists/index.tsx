import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/price-lists` — what this kitchen charges, and how much of it is actually decided. */
const PriceListsScreen = kitchenScreen(
    'kitchen-price-lists-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).PriceListsScreen,
);

export default function KitchenPriceLists() {
    // `?view=`: the record whose page is open, so an editor sent from it comes back to it.
    const { view } = useLocalSearchParams<{ view?: string }>();
    return <PriceListsScreen view={view} />;
}
