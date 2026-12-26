import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Badge } from '../content/badge.tsx';
import type { BadgeTone } from '../content/badge.tsx';
import { BrowseCard } from '../content/browse-card.tsx';
import { CardGrid, CardGridItem } from '../content/card-grid.tsx';
import type { TagRowItem } from '../content/tag.tsx';
import type { MenuItem } from '../overlays/menu.tsx';
import { Text } from '../primitives/text.tsx';
import type { DataTableColumn } from './data-table-columns.ts';
import { RowMenu } from './row-menu.tsx';

/** One figure at the card's foot. Without a `label` it is a quiet line of its own ("Version 3"). */
export interface RecordCardFigure {
    readonly key: string;
    readonly label?: string | undefined;
    readonly value: string;
}

/** What a list says about one record when it draws it as a card. */
export interface RecordCard {
    /** `-image`, `-open`, `-status`, `-actions` and `-<figure key>` hang off it. */
    readonly testID: string;
    readonly title: string;
    /** The photograph, 4:3 and flush. The page draws it: pictures are the application's. */
    readonly media: ReactNode;
    readonly status: { readonly label: string; readonly tone: BadgeTone };
    /** One line under the name: what it is filed under. */
    readonly meta?: string | undefined;
    readonly tags?: readonly TagRowItem[] | undefined;
    readonly maxTags?: number | undefined;
    /** Anything else the card says, under the tags. */
    readonly body?: ReactNode;
    readonly figures: readonly RecordCardFigure[];
}

export interface RecordCardsProps<Row> {
    readonly rows: readonly Row[];
    readonly rowKey: (row: Row) => string;
    readonly card: (row: Row) => RecordCard;
    readonly onOpen?: ((row: Row) => void) | undefined;
    readonly rowActions?: ((row: Row) => readonly MenuItem[]) | undefined;
    /** Translated — each `⋯`'s accessible name. */
    readonly rowActionsLabel: string;
    readonly testID: string;
}

/**
 * A list of records drawn as cards — the other half of the Table / Cards switch (`LayoutSwitch`).
 *
 * A second drawing of the rows the table was given, never a second query. `DataTable` draws it for
 * its `cards` prop, so the two share their rows, their actions and what a press opens.
 *
 * The card is not one pressable target: its foot carries the row's `⋯`, and a card-wide press
 * around a button is a nested control. The title is the link, and the picture opens the same record
 * without adding a tab stop.
 */
export function RecordCards<Row>({
    rows,
    rowKey,
    card,
    onOpen,
    rowActions,
    rowActionsLabel,
    testID,
}: RecordCardsProps<Row>) {
    return (
        <CardGrid testID={testID}>
            {rows.map((row) => {
                const shown = card(row);
                const open =
                    onOpen === undefined
                        ? undefined
                        : () => {
                              onOpen(row);
                          };
                return (
                    <CardGridItem key={rowKey(row)}>
                        <BrowseCard
                            testID={shown.testID}
                            className="grow"
                            titleAction={
                                open === undefined
                                    ? undefined
                                    : {
                                          onPress: open,
                                          accessibilityLabel: shown.title,
                                          testID: `${shown.testID}-open`,
                                      }
                            }
                            mediaAction={open}
                            media={shown.media}
                            title={shown.title}
                            trailing={
                                <Badge
                                    testID={`${shown.testID}-status`}
                                    tone={shown.status.tone}
                                    label={shown.status.label}
                                />
                            }
                            meta={shown.meta}
                            metaLines={1}
                            tags={shown.tags}
                            maxTags={shown.maxTags}
                            footer={
                                <View className="flex-row items-center justify-between gap-2">
                                    <View className="min-w-0 flex-1 flex-row flex-wrap items-end gap-x-4 gap-y-1">
                                        {shown.figures.map((figure) => (
                                            <Figure
                                                key={figure.key}
                                                figure={figure}
                                                testID={`${shown.testID}-${figure.key}`}
                                            />
                                        ))}
                                    </View>
                                    <RowMenu
                                        actions={rowActions?.(row) ?? []}
                                        label={rowActionsLabel}
                                        testID={`${shown.testID}-actions`}
                                    />
                                </View>
                            }
                        >
                            {shown.body}
                        </BrowseCard>
                    </CardGridItem>
                );
            })}
        </CardGrid>
    );
}

function Figure({
    figure,
    testID,
}: {
    readonly figure: RecordCardFigure;
    readonly testID: string;
}) {
    if (figure.label === undefined) {
        return (
            <Text testID={testID} variant="caption" tone="secondary" numberOfLines={1}>
                {figure.value}
            </Text>
        );
    }
    return (
        <View className="min-w-0 flex-col">
            <Text variant="caption" tone="secondary" numberOfLines={1}>
                {figure.label}
            </Text>
            <Text testID={testID} variant="strong" numberOfLines={1} className="tabular-nums">
                {figure.value}
            </Text>
        </View>
    );
}

/**
 * Figures read off the table's own columns, in the order asked: the header's word and the cell's
 * value, so a card and a row never name or format one thing two ways.
 */
export function columnFigures<Row>(
    columns: readonly DataTableColumn<Row>[],
    keys: readonly string[],
    row: Row,
): readonly RecordCardFigure[] {
    return keys.flatMap((key) => {
        const column = columns.find((candidate) => candidate.key === key);
        return column === undefined
            ? []
            : [{ key, label: column.label, value: column.value?.(row) ?? '' }];
    });
}
