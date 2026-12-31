import { useLocalSearchParams } from 'expo-router';

import { kitchenScreen } from '../../../../src/features/kitchen-admin/kitchen-screen.tsx';

/**
 * `/kitchen/recipes/item/{item}?kind=…` — a catalogue item, addressed before it is known by its
 * recipe.
 *
 * The old meal, sauce, dressing and frozen-meal editor addresses land here, and so does the review
 * queue's link for a meal with no recipe yet. An item with a recipe is replaced by the recipe's own
 * page at once; one without is where its formulation is started. `?kind=` says which endpoint the id
 * belongs to — a meal and a packaged kind are read apart — and an address without one is answered
 * as not found rather than guessed at.
 *
 * Nested under `/kitchen/recipes`, so the rail, the trail and the registry file it under the book.
 *
 * A stock gap's `?returnTo=`, `?fix=` and `?ingredient=` are handed down too, so the hand-over to the
 * recipe carries them, and so does `?tab=`. The review queue sends `?returnTo=` too — the
 * record's page in the queue — and an item with no recipe opens as the full recipe editor.
 */
const CookedItemEditScreen = kitchenScreen(
    'kitchen-recipe-item-loading',
    async () =>
        (await import('../../../../src/features/kitchen-admin/screens/index.ts'))
            .CookedItemEditScreen,
);

export default function KitchenRecipeItem() {
    const { item, kind, returnTo, fix, ingredient, tab } = useLocalSearchParams<{
        item?: string;
        kind?: string;
        returnTo?: string;
        fix?: string;
        ingredient?: string;
        tab?: string;
    }>();
    return (
        <CookedItemEditScreen
            item={item}
            kind={kind}
            returnTo={returnTo}
            fix={fix}
            ingredient={ingredient}
            tab={tab}
        />
    );
}
