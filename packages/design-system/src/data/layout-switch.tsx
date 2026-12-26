import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Tabs } from '../navigation/tabs.tsx';
import { Inline } from '../primitives/stack.tsx';

/** How a list draws its rows. */
export type ListLayout = 'table' | 'cards';

export interface LayoutSwitchProps {
    readonly value: ListLayout;
    readonly onChange: (layout: ListLayout) => void;
    /** The list's `ColumnPicker`. Drawn beside the table only: a card has no columns to choose. */
    readonly picker?: ReactNode;
    /** `-table` and `-cards` hang off it. */
    readonly testID: string;
}

/**
 * Table / Cards — the pair of glyphs at the end of a list's `LensBar` (`trailing`).
 *
 * The two are drawings of the same rows, so the page keeps the choice with the list's memory and
 * never puts it in the query.
 */
export function LayoutSwitch({ value, onChange, picker, testID }: LayoutSwitchProps) {
    const { t } = useTranslation();
    return (
        <Inline space="xs" align="center">
            <Tabs<ListLayout>
                variant="segmented"
                radio
                labelHidden
                testID={testID}
                label={t('designSystem:dataTable.layoutLabel')}
                value={value}
                onChange={onChange}
                items={[
                    {
                        value: 'table',
                        label: t('designSystem:dataTable.layoutTable'),
                        icon: 'list',
                        testID: `${testID}-table`,
                    },
                    {
                        value: 'cards',
                        label: t('designSystem:dataTable.layoutCards'),
                        icon: 'layoutGrid',
                        testID: `${testID}-cards`,
                    },
                ]}
            />
            {value === 'table' ? picker : null}
        </Inline>
    );
}
