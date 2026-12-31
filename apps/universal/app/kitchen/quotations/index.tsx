import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

const QuotationsScreen = kitchenScreen(
    'kitchen-quotations-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).QuotationsScreen,
);

export default function KitchenQuotations() {
    // `?view=`: the record whose page is open, so an editor sent from it comes back to it.
    const { view } = useLocalSearchParams<{ view?: string }>();
    return <QuotationsScreen view={view} />;
}
