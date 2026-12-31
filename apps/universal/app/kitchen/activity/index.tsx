import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/activity` — who moved the stock, what the waste cost, and the audit trail. */
const ActivityScreen = kitchenScreen(
    'kitchen-activity-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).ActivityScreen,
);

export default function KitchenActivity() {
    return <ActivityScreen />;
}
