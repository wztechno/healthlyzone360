import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/production-desk/{order}/sheet` — the sheet confirm snapshotted, which never moves. */
const ProductionBatchSheetScreen = kitchenScreen(
    'kitchen-production-batch-sheet-loading',
    async () =>
        (await import('../../../../src/features/kitchen-admin/screens/index.ts'))
            .ProductionBatchSheetScreen,
);

export default function KitchenProductionBatchSheet() {
    const { order } = useLocalSearchParams<{ order?: string }>();
    return <ProductionBatchSheetScreen order={order} />;
}
