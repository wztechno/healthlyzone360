import { kitchenScreen } from '../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/storefront` — the tagline, description and cuisines a customer reads on the kitchen's
 * marketplace page.
 */
const StorefrontProfileScreen = kitchenScreen(
    'kitchen-storefront-loading',
    async () =>
        (await import('../../src/features/kitchen-admin/screens/index.ts')).StorefrontProfileScreen,
);

export default function KitchenStorefront() {
    return <StorefrontProfileScreen />;
}
