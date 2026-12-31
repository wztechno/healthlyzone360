import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

const TemperatureLogsScreen = kitchenScreen(
    'kitchen-temperature-logs-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts'))
            .TemperatureLogsScreen,
);

export default function KitchenTemperatureLogs() {
    return <TemperatureLogsScreen />;
}
