import type { ComponentType } from 'react';

import { lazyScreen } from '../../shell/lazy-screen.tsx';
import { KitchenPageGuard } from './kitchen-page-guard.tsx';

/**
 * `lazyScreen` for a route under `app/kitchen`: the address guard first, then the page's module. A
 * reader who may not open the page neither loads its code nor mounts it. Every kitchen route is
 * built with this — `entity-registry.test.ts` walks the folder and says so.
 */
export function kitchenScreen<Props extends object>(
    testID: string,
    load: () => Promise<ComponentType<Props>>,
): ComponentType<Props> {
    const Screen = lazyScreen(testID, load);
    return function KitchenScreen(props: Props) {
        return (
            <KitchenPageGuard>
                <Screen {...props} />
            </KitchenPageGuard>
        );
    };
}
