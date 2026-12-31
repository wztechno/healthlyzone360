import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

const PurchasesLedgerScreen = kitchenScreen(
    'kitchen-purchases-ledger-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts'))
            .PurchasesLedgerScreen,
);

/**
 * `?supplier=` and `?item=` are the two deep links into the ledger (SUP2) — from a supplier's page
 * and from a stock row's **History** — and `?mode=weekly|monthly` opens the summary directly (SUP6).
 * They are read here and handed down as props, which the screen uses to *seed* its filters and its
 * mode rather than to drive them: somebody who followed a link must be able to widen the view they
 * landed on, and to switch back to the lines behind it.
 */
export default function KitchenPurchasesLedger() {
    // `?view=`: the line whose page is open, so Back and a refresh keep it open.
    const { supplier, item, mode, view } = useLocalSearchParams<{
        supplier?: string;
        item?: string;
        mode?: string;
        view?: string;
    }>();

    return <PurchasesLedgerScreen supplier={supplier} item={item} mode={mode} view={view} />;
}
