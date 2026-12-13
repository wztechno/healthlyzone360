import type { ReactNode } from 'react';
import { Text as RNText, View } from 'react-native';

import { cx } from '../internal/class-names.ts';
import { BarcodeGlyph } from './barcode-glyph.tsx';

export type ProductCardGroupTone = 'danger' | 'warning' | 'neutral';

export interface ProductCardGroup {
    readonly key: string;
    /** "Contains", "May contain", "Not listed". */
    readonly label: string;
    readonly tone: ProductCardGroupTone;
    readonly items: readonly string[];
    /**
     * `pills` draws each item as a toned pill (Milk, Soybeans); `text` one plain sentence — what a
     * product does not list is read, not scanned.
     */
    readonly display?: 'pills' | 'text' | undefined;
}

export interface ProductCardProps {
    /** The product's barcode, drawn on the card's start. */
    readonly code: string | null;
    readonly title: string;
    /** Brand · source · when it was read, one line. */
    readonly detail?: string | undefined;
    /** A link after the detail ("View source"); the page owns where it goes. */
    readonly detailLink?: ReactNode;
    /** The way to pick another product: one `Button` (Change). */
    readonly action?: ReactNode;
    /** What the product brings, in columns: Contains / May contain / Not listed. */
    readonly groups: readonly ProductCardGroup[];
    /** Under the groups, at the start: who picked it ("Matched from the name"). */
    readonly footnote?: string | undefined;
    /** Under the groups, at the end: one quiet `Button` (Edit by hand). */
    readonly footerAction?: ReactNode;
    readonly testID?: string | undefined;
}

const COUNT_CLASS: Record<ProductCardGroupTone, string> = {
    danger: 'bg-danger-subtle text-danger-on-subtle',
    warning: 'bg-warning-subtle text-warning-on-subtle',
    neutral: 'bg-surface-sunken text-content-secondary',
};

const PILL_CLASS: Record<ProductCardGroupTone, { frame: string; dot: string; text: string }> = {
    danger: {
        frame: 'bg-danger-subtle',
        dot: 'bg-danger-on-subtle',
        text: 'text-danger-on-subtle',
    },
    warning: {
        frame: 'bg-warning-subtle',
        dot: 'bg-warning-on-subtle',
        text: 'text-warning-on-subtle',
    },
    neutral: {
        frame: 'bg-surface-sunken',
        dot: 'bg-content-secondary',
        text: 'text-content-primary',
    },
};

const HEAD_CLASS: Record<ProductCardGroupTone, string> = {
    danger: 'text-danger-on-subtle',
    warning: 'text-warning-on-subtle',
    neutral: 'text-content-secondary',
};

/**
 * A product a search applied, with what it declares (New ingredient boards, 2026-12-06): its
 * barcode drawn, its name, brand and source on the head; its claims grouped in columns under it.
 *
 * The data is the source's own, never the assistant's — so it carries no AI mark, only the source
 * in its detail line. The page owns the words and the buttons.
 */
export function ProductCard({
    code,
    title,
    detail,
    detailLink,
    action,
    groups,
    footnote,
    footerAction,
    testID,
}: ProductCardProps) {
    const sub = (suffix: string) => (testID === undefined ? undefined : `${testID}-${suffix}`);
    return (
        <View
            testID={testID}
            className="z-auto overflow-hidden rounded-2xl border border-stroke-subtle bg-surface-raised"
        >
            <View className="flex-row flex-wrap items-center gap-3 border-b border-stroke-subtle bg-success-subtle px-3 py-2.5">
                <BarcodeGlyph code={code} testID={sub('barcode')} />
                <View className="min-w-0 flex-1 flex-col gap-0.5">
                    <RNText
                        testID={sub('title')}
                        className="text-role-section font-semibold text-content-primary text-start"
                    >
                        {title}
                    </RNText>
                    {detail === undefined && detailLink === undefined ? null : (
                        <View className="flex-row flex-wrap items-center gap-1">
                            {detail === undefined ? null : (
                                <RNText className="text-role-caption text-content-secondary text-start">
                                    {detail}
                                </RNText>
                            )}
                            {detailLink}
                        </View>
                    )}
                </View>
                {action === undefined || action === null ? null : <View>{action}</View>}
            </View>

            <View className="flex-row flex-wrap gap-4 px-3 py-3">
                {groups.map((group) => {
                    const pill = PILL_CLASS[group.tone];
                    return (
                        <View
                            key={group.key}
                            testID={sub(`group-${group.key}`)}
                            className="min-w-0 flex-col gap-2"
                            style={{ flexBasis: 160, flexGrow: 1 }}
                        >
                            <View className="flex-row items-center gap-1.5">
                                <RNText
                                    className={cx(
                                        'text-role-micro font-bold uppercase tracking-wide',
                                        HEAD_CLASS[group.tone],
                                    )}
                                >
                                    {group.label}
                                </RNText>
                                <RNText
                                    testID={sub(`group-${group.key}-count`)}
                                    className={cx(
                                        'rounded-full px-1.5 text-role-micro font-bold tabular-nums',
                                        COUNT_CLASS[group.tone],
                                    )}
                                >
                                    {String(group.items.length)}
                                </RNText>
                            </View>
                            {group.items.length === 0 ? null : group.display === 'text' ? (
                                <RNText className="text-role-caption text-content-secondary text-start">
                                    {group.items.join(', ')}
                                </RNText>
                            ) : (
                                <View className="flex-row flex-wrap gap-1.5">
                                    {group.items.map((item) => (
                                        <View
                                            key={item}
                                            className={cx(
                                                'h-6 flex-row items-center gap-1.5 rounded-full px-2',
                                                pill.frame,
                                            )}
                                        >
                                            <View
                                                aria-hidden
                                                className={cx('h-1.5 w-1.5 rounded-full', pill.dot)}
                                            />
                                            <RNText
                                                className={cx(
                                                    'text-role-caption font-semibold',
                                                    pill.text,
                                                )}
                                            >
                                                {item}
                                            </RNText>
                                        </View>
                                    ))}
                                </View>
                            )}
                        </View>
                    );
                })}
            </View>

            {footnote === undefined &&
            (footerAction === undefined || footerAction === null) ? null : (
                <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-stroke-subtle px-3 py-2">
                    <RNText
                        testID={sub('footnote')}
                        className="text-role-caption text-content-secondary text-start"
                    >
                        {footnote ?? ''}
                    </RNText>
                    {footerAction}
                </View>
            )}
        </View>
    );
}
