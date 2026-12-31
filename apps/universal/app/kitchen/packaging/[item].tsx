import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/packaging/{item}` — the packaging record editor.
 *
 * `new` is a value of the same parameter rather than a sibling route file, the call
 * `/kitchen/ingredients/{ingredient}` already makes: creating and editing are one form with one set
 * of validation and one unsaved guard, and two route files would be two places to keep that in
 * step. The identifier is validated in the screen, so a hand-typed link produces the designed
 * not-found state rather than a repository failure.
 */
const PackagingEditScreen = kitchenScreen(
    'kitchen-ingredient-editor-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).PackagingEditScreen,
);

export default function KitchenPackagingEditor() {
    // `?returnTo=` and `?needs=`: a recipe sent the reader here to fix this item, and back.
    const { item, returnTo, needs } = useLocalSearchParams<{
        item?: string;
        returnTo?: string;
        needs?: string;
    }>();
    return <PackagingEditScreen item={item} returnTo={returnTo} needs={needs} />;
}
