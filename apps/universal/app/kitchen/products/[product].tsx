import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/products/{product}` — the product editor.
 *
 * `new` is a value of the same parameter rather than a sibling route file, exactly as the ingredient
 * and recipe editors do it: creating and editing share the form, the validation and the unsaved
 * guard, and two route files would be two places to keep that in step. The identifier is validated
 * in the screen, so a hand-typed link produces the designed not-found state rather than a repository
 * failure.
 */
const ProductEditScreen = kitchenScreen(
    'kitchen-product-editor-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).ProductEditScreen,
);

export default function KitchenProductEditor() {
    // `?returnTo=`: the page that sent the reader here — the review queue, on this record.
    const { product, returnTo } = useLocalSearchParams<{ product?: string; returnTo?: string }>();
    return <ProductEditScreen product={product} returnTo={returnTo} />;
}
