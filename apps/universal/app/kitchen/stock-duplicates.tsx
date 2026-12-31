import { kitchenScreen } from '../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/stock-duplicates` — the stock rows sharing a name that need a person. */
export default kitchenScreen(
    'kitchen-stock-duplicates-loading',
    async () =>
        (await import('../../src/features/kitchen-admin/screens/index.ts')).StockDuplicatesScreen,
);
