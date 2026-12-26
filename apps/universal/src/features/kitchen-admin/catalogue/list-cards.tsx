import type { IngredientAdmin, ProductAdmin } from '@healthy360/api-client/contracts';
import { Badge, Inline, Text, columnFigures } from '@healthy360/design-system';
import type { DataTableColumn, RecordCard } from '@healthy360/design-system';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';

import { EntityImage, MediaChip } from '../../../media/entity-image.tsx';
import {
    availableChannels,
    channelKey,
    displayName,
    ingredientRowTestId,
    productRowTestId,
    statusShortKey,
    statusTone,
} from '../format.ts';
import { AssessmentBadges } from './allergen-assessment.tsx';
import { ingredientStockPhotoId } from './ingredient-photo.ts';
import {
    packagingRowTestId,
    packagingStatusKey,
    packagingStatusTone,
} from './packaging-columns.tsx';

/**
 * What an ingredient, a packaging item and a product say when their list is drawn as cards.
 *
 * Content only: the grid, the card's shape, its `⋯` and what a press opens are `RecordCards`',
 * which `DataTable` draws for its `cards` prop. Figures, categories and allergens are read off the
 * table's own columns, so a card and a row never name or format one thing two ways. A recipe's card
 * is `recipe-card-grid.tsx`.
 */
interface CardDeps<Row> {
    readonly t: TFunction;
    readonly locale: string;
    /** The list's whole column spec, not the picked ones: a card says the same whatever is shown. */
    readonly columns: readonly DataTableColumn<Row>[];
}

interface FiledCardDeps<Row> extends CardDeps<Row> {
    readonly categoryName: (code: string) => string;
}

export function ingredientCard(
    row: IngredientAdmin,
    { t, locale, columns, categoryName }: FiledCardDeps<IngredientAdmin>,
): RecordCard {
    const testID = `${ingredientRowTestId(row.id)}-card`;
    const title = displayName(row.name, locale).value;
    return {
        testID,
        title,
        media: photo(testID, title, row, ingredientStockPhotoId(row)),
        status: { tone: statusTone(row.meta.status), label: t(statusShortKey(row.meta.status)) },
        meta: filing(row, columns, categoryName),
        // The table's own chips, every one: a cut-off allergen is a false answer on a card too.
        body: cell(columns, 'allergens', row),
        figures: columnFigures(columns, ['unitPrice', 'unit'], row),
    };
}

export function packagingCard(
    row: IngredientAdmin,
    { t, locale, columns, categoryName }: FiledCardDeps<IngredientAdmin>,
): RecordCard {
    const testID = `${packagingRowTestId(row.id)}-card`;
    const title = displayName(row.name, locale).value;
    return {
        testID,
        title,
        media: photo(testID, title, row, `ingredient-${row.slug}`),
        status: {
            tone: packagingStatusTone(row.meta.status),
            label: t(packagingStatusKey(row.meta.status)),
        },
        meta: filing(row, columns, categoryName),
        figures: columnFigures(columns, ['purchasePrice', 'capacity'], row),
    };
}

export function productCard(
    row: ProductAdmin,
    { t, locale, columns }: CardDeps<ProductAdmin>,
): RecordCard {
    const testID = `${productRowTestId(String(row.id))}-card`;
    const name = displayName(row.name, locale);
    const channels = availableChannels(row.channelAvailability);
    return {
        testID,
        title: name.value,
        media: photo(testID, name.value, row, row.imagePlaceholderId),
        status: { tone: statusTone(row.meta.status), label: t(statusShortKey(row.meta.status)) },
        meta: cellText(columns, 'category', row),
        tags: channels.map((channel) => ({ key: channel, label: t(channelKey(channel)) })),
        body: (
            <>
                {channels.length === 0 ? (
                    <Text testID={`${testID}-channels-none`} variant="caption" tone="secondary">
                        {t('kitchen:products.noChannels')}
                    </Text>
                ) : null}
                <Inline space="xs">
                    {name.isFallback ? (
                        <Badge
                            testID={`${testID}-missing-arabic`}
                            tone="warning"
                            label={t('kitchen:list.missingArabic')}
                        />
                    ) : null}
                    <AssessmentBadges
                        testID={testID}
                        allergensAssessed={row.allergensAssessed}
                        onSaleWithoutRecipe={row.onSaleWithoutRecipe}
                    />
                    {row.isMarketPriced ? (
                        <Badge
                            testID={`${testID}-market-priced`}
                            tone="warning"
                            label={t('kitchen:products.marketPricedShort')}
                        />
                    ) : null}
                    {row.isAssorted ? (
                        <Badge
                            testID={`${testID}-assorted`}
                            tone="neutral"
                            label={t('kitchen:products.assortedShort')}
                        />
                    ) : null}
                    {/* In words: the row's bare count reads under a header, which a card has not. */}
                    {row.dataQualityFlags.length === 0 ? null : (
                        <Badge
                            testID={`${testID}-data-quality`}
                            tone="warning"
                            label={t('kitchen:products.dataQualityCount', {
                                count: row.dataQualityFlags.length,
                            })}
                        />
                    )}
                </Inline>
            </>
        ),
        figures: [
            ...columnFigures(columns, ['packs'], row),
            // The count only when there is more than the pack already named, as on the row.
            ...(row.packVariants.length > 1
                ? [
                      {
                          key: 'packs-count',
                          value: t('kitchen:products.packCount', {
                              count: row.packVariants.length,
                          }),
                      },
                  ]
                : []),
        ],
    };
}

/** The record's photograph with its reference on the corner, as the recipe card wears its handle. */
function photo(
    testID: string,
    label: string,
    row: Pick<IngredientAdmin | ProductAdmin, 'id' | 'photoUrl' | 'reference'>,
    assetId: string | undefined,
): ReactNode {
    return (
        <EntityImage
            testID={`${testID}-image`}
            assetId={assetId}
            photoUrl={row.photoUrl}
            variant="card"
            seed={String(row.id)}
            label={label}
            aspect="card"
            flush
            overlayStart={
                row.reference === null ? undefined : (
                    <MediaChip testID={`${testID}-reference`} label={row.reference} />
                )
            }
        />
    );
}

/** "Dairy · Cheese": the Category cell, then the filing under it when it has one. */
function filing(
    row: IngredientAdmin,
    columns: readonly DataTableColumn<IngredientAdmin>[],
    categoryName: (code: string) => string,
): string {
    const category = cellText(columns, 'category', row);
    return row.subcategoryCode === null
        ? category
        : `${category} · ${categoryName(row.subcategoryCode)}`;
}

function cell<Row>(columns: readonly DataTableColumn<Row>[], key: string, row: Row): ReactNode {
    return columns.find((column) => column.key === key)?.render?.(row);
}

function cellText<Row>(columns: readonly DataTableColumn<Row>[], key: string, row: Row): string {
    return columns.find((column) => column.key === key)?.value?.(row) ?? '';
}
