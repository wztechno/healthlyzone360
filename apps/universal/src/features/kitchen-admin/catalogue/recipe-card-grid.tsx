import type { RecipeAdminSummary } from '@healthy360/api-client/contracts';
import { Badge, Inline, RecordCards, Text } from '@healthy360/design-system';
import type { MenuItem } from '@healthy360/design-system';
import type { KitchenId } from '@healthy360/domain-types';
import type { TFunction } from 'i18next';

import { EntityImage, MediaChip } from '../../../media/entity-image.tsx';
import { displayName, recipeRowTestId, statusShortKey, statusTone } from '../format.ts';
import { allergenLabel } from '../ops-format.ts';
import {
    kindsLabel,
    kitchenCategoryPair,
    recipeCategoryLabel,
    recipeHandle,
    recipePhotoId,
} from './recipe-columns.tsx';

/**
 * The recipe book as cards — the other half of the Table / Cards switch on the recipes screen.
 *
 * The same rows, the same page, the same sort and filters as the table: this is a second drawing of
 * `list.rows`, not a second query, so switching loses nothing and the pager under it still counts
 * the same set. The words come from the table's own helpers in `recipe-columns.tsx` — the handle,
 * the kinds, the filing word — so a card and a row can never name one recipe two ways.
 *
 * The card's shape, the grid and the row's `⋯` are `RecordCards`', which every catalogue list's
 * Cards view draws; this file says only what a recipe puts on it. The photograph is the
 * seller's when something sells the recipe, else `recipe-<slug>` against the bundled dish set, and
 * `EntityImage` falls back to the generated pattern, so every card has a picture of some kind.
 *
 * The photograph carries two chips: the handle at its leading top corner, and — for a reader who can
 * see what sells the recipe — its kinds at the trailing bottom one, "Sauce" or "Meal · Sauce". The
 * kind is a chip rather than a meta word because on the All tab it is what tells one card from the
 * next, and the meta line is already the kitchen and the filing word.
 *
 * A press on the title or the picture opens the editor.
 */

export interface RecipeCardGridProps {
    readonly rows: readonly RecipeAdminSummary[];
    readonly t: TFunction;
    readonly locale: string;
    readonly kitchenName: (kitchenId: KitchenId) => string;
    readonly onOpen: (row: RecipeAdminSummary) => void;
    readonly rowActions: (row: RecipeAdminSummary) => readonly MenuItem[];
    readonly rowActionsLabel: string;
    readonly testID: string;
}

/** How many allergen tags a card draws before the rest collapse into `+N`. */
const MAX_ALLERGEN_TAGS = 4;

export function RecipeCardGrid({
    rows,
    t,
    locale,
    kitchenName,
    onOpen,
    rowActions,
    rowActionsLabel,
    testID,
}: RecipeCardGridProps) {
    return (
        <RecordCards
            testID={testID}
            rows={rows}
            rowKey={(row) => String(row.id)}
            onOpen={onOpen}
            rowActions={rowActions}
            rowActionsLabel={rowActionsLabel}
            card={(row) => {
                const cardID = `${recipeRowTestId(String(row.id))}-card`;
                const name = displayName(row.name, locale);
                const kinds = kindsLabel(row, t);
                return {
                    testID: cardID,
                    title: name.value,
                    media: (
                        <EntityImage
                            testID={`${cardID}-image`}
                            assetId={recipePhotoId(row)}
                            photoUrl={row.photoUrl}
                            variant="card"
                            seed={row.slug}
                            label={t('kitchen:recipes.imageLabel', { recipe: name.value })}
                            aspect="card"
                            flush
                            overlayStart={<MediaChip label={recipeHandle(row)} />}
                            overlayEnd={
                                kinds === null ? undefined : (
                                    <MediaChip testID={`${cardID}-kind`} label={kinds} />
                                )
                            }
                        />
                    ),
                    status: {
                        tone: statusTone(row.meta.status),
                        label: t(statusShortKey(row.meta.status)),
                    },
                    meta: [
                        kitchenName(row.kitchenId),
                        recipeCategoryLabel(row.recipeCategory, t) ??
                            kitchenCategoryPair(row.soldAs?.[0]),
                    ]
                        .filter((part): part is string => part !== null && part !== '')
                        .join(' · '),
                    tags: row.allergenCodes.map((code) => ({
                        key: code,
                        label: allergenLabel(code, t),
                        tone: 'warning' as const,
                        icon: null,
                    })),
                    maxTags: MAX_ALLERGEN_TAGS,
                    body: (
                        <>
                            {name.isFallback || row.lineCount === 0 ? (
                                <Inline space="xs">
                                    {name.isFallback ? (
                                        <Badge
                                            testID={`${cardID}-missing-arabic`}
                                            tone="warning"
                                            label={t('kitchen:list.missingArabic')}
                                        />
                                    ) : null}
                                    {row.lineCount === 0 ? (
                                        <Badge
                                            testID={`${cardID}-not-formulated`}
                                            tone="warning"
                                            label={t('kitchen:recipes.notFormulated')}
                                        />
                                    ) : null}
                                </Inline>
                            ) : null}
                            {row.allergenCodes.length === 0 ? (
                                <Text
                                    testID={`${cardID}-allergens-none`}
                                    variant="caption"
                                    tone="secondary"
                                >
                                    {t('kitchen:recipes.noAllergens')}
                                </Text>
                            ) : null}
                        </>
                    ),
                    figures: [
                        {
                            key: 'version',
                            value: t('kitchen:recipes.versionNumber', {
                                number: row.currentVersionNumber,
                            }),
                        },
                    ],
                };
            }}
        />
    );
}
