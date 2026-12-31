import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/delivery-zones/{zone}` — the zone editor.
 *
 * `new` opens the create form, exactly as the ingredient, recipe, product, meal and plan editors do:
 * `KitchenAdminRepository` publishes `createZone`, so the route parameter genuinely has a
 * non-identifier value. Anything else is validated in the screen, so a hand-typed link produces the
 * designed not-found state rather than a repository failure.
 */
const DeliveryZoneEditScreen = kitchenScreen(
    'kitchen-zone-editor-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts'))
            .DeliveryZoneEditScreen,
);

export default function KitchenDeliveryZoneEditor() {
    // `?returnTo=`: the page that sent the reader here — the zone list, on this zone's view.
    const { zone, returnTo } = useLocalSearchParams<{ zone?: string; returnTo?: string }>();
    return <DeliveryZoneEditScreen zone={zone} returnTo={returnTo} />;
}
