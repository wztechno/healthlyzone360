import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';

import type { DataTableColumn } from './data-table-columns.ts';
import { DataTable } from './data-table.tsx';
import { LayoutSwitch } from './layout-switch.tsx';
import type { ListLayout } from './layout-switch.tsx';
import { columnFigures } from './record-cards.tsx';

interface Row {
    readonly id: string;
    readonly name: string;
    readonly price: string;
}

const ROWS: readonly Row[] = Array.from({ length: 20 }, (_, index) => ({
    id: String(index + 1),
    name: `Item ${String(index + 1)}`,
    price: `${String(index + 1)}.00`,
}));

const COLUMNS: readonly DataTableColumn<Row>[] = [
    {
        key: 'name',
        label: 'Item',
        width: 200,
        priority: 100,
        role: 'title',
        value: (row) => row.name,
    },
    { key: 'price', label: 'Unit price', width: 100, priority: 50, value: (row) => row.price },
];

function List({
    onOpen,
    onArchive,
}: {
    readonly onOpen: (row: Row) => void;
    readonly onArchive: (row: Row) => void;
}) {
    const [layout, setLayout] = useState<ListLayout>('table');
    return (
        <View>
            <LayoutSwitch
                testID="layout"
                value={layout}
                onChange={setLayout}
                picker={<Text testID="picker">Columns</Text>}
            />
            <DataTable
                testID="table"
                label="Items"
                columns={COLUMNS}
                rows={ROWS}
                rowKey={(row) => row.id}
                onRowPress={onOpen}
                rowActionsLabel="Row actions"
                rowActions={(row) => [
                    {
                        key: 'archive',
                        label: 'Archive',
                        testID: `archive-${row.id}`,
                        onSelect: () => {
                            onArchive(row);
                        },
                    },
                ]}
                cards={
                    layout === 'cards'
                        ? {
                              testID: 'cards',
                              card: (row) => ({
                                  testID: `card-${row.id}`,
                                  title: row.name,
                                  media: <View testID={`card-${row.id}-image`} />,
                                  status: { tone: 'success', label: 'Published' },
                                  figures: [
                                      ...columnFigures(COLUMNS, ['price', 'nothing'], row),
                                      { key: 'note', value: 'Version 3' },
                                  ],
                              }),
                          }
                        : undefined
                }
            />
        </View>
    );
}

async function press(testID: string, hidden = false) {
    await act(async () => {
        fireEvent.press(screen.getByTestId(testID, { includeHiddenElements: hidden }));
    });
}

describe('a list drawn as cards', () => {
    it('draws the table’s page of rows, and goes back', async () => {
        await render(<List onOpen={jest.fn()} onArchive={jest.fn()} />);
        expect(screen.queryByTestId('cards')).toBeNull();
        expect(screen.getByTestId('picker')).toBeTruthy();

        await press('layout-cards');

        expect(screen.queryByTestId('table')).toBeNull();
        // Columns are a table's question.
        expect(screen.queryByTestId('picker')).toBeNull();
        expect(screen.getByTestId('card-1-title')).toHaveTextContent('Item 1');
        expect(screen.getByTestId('card-1-status')).toBeTruthy();
        // The same eighteen rows, under the same pager.
        expect(screen.getAllByTestId(/^card-\d+$/)).toHaveLength(18);
        expect(screen.getByTestId('table-pagination')).toBeTruthy();

        await press('layout-table');
        expect(screen.getByTestId('table')).toBeTruthy();
        expect(screen.queryByTestId('cards')).toBeNull();
    });

    it('reads a figure off its column, and draws one without a label as its own line', async () => {
        await render(<List onOpen={jest.fn()} onArchive={jest.fn()} />);
        await press('layout-cards');

        expect(screen.getByTestId('card-2-price')).toHaveTextContent('2.00');
        expect(screen.getByTestId('card-2-note')).toHaveTextContent('Version 3');
        expect(screen.getAllByText('Unit price')).toHaveLength(18);
        expect(screen.queryByTestId('card-2-nothing')).toBeNull();
    });

    it('opens the row from the title and the picture, and runs the row’s own actions', async () => {
        const onOpen = jest.fn();
        const onArchive = jest.fn();
        await render(<List onOpen={onOpen} onArchive={onArchive} />);
        await press('layout-cards');

        await press('card-3-open');
        await press('card-4-media', true);
        expect(onOpen.mock.calls.map(([row]) => (row as Row).id)).toEqual(['3', '4']);

        await press('card-5-actions-trigger');
        await press('archive-5');
        expect(onArchive).toHaveBeenCalledWith(ROWS[4]);
        expect(onOpen).toHaveBeenCalledTimes(2);
    });
});
