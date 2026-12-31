import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/supplier-bills` — receipts to price and bills to pay, one tab each. */
const SupplierBillsScreen = kitchenScreen(
    'kitchen-supplier-bills-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).SupplierBillsScreen,
);

export default function KitchenSupplierBills() {
    return <SupplierBillsScreen />;
}
