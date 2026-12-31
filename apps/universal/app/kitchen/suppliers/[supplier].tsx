import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/suppliers/{supplier}` — the supplier record and its named contacts.
 *
 * The parameter is validated in the screen, so a hand-typed link produces the designed not-found
 * state rather than a repository failure. Creating is `new.tsx` beside this file, which Expo Router
 * matches first.
 */
const SupplierDetailScreen = kitchenScreen(
    'kitchen-supplier-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).SupplierDetailScreen,
);

export default function KitchenSupplierDetail() {
    // `?returnTo=`: the page that sent the reader here — the supplier list, on this record's view.
    // `?step=`: the step to open on, after a new supplier's Save and next.
    const { supplier, returnTo, step } = useLocalSearchParams<{
        supplier?: string;
        returnTo?: string;
        step?: string;
    }>();
    return <SupplierDetailScreen supplier={supplier} returnTo={returnTo} step={step} />;
}
