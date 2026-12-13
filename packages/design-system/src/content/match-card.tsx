import type { ReactNode } from 'react';
import { Text as RNText, View } from 'react-native';

import { Icon } from '../icons/icon.tsx';

export interface MatchCardProps {
    /** What was picked: the food's or the product's own name. */
    readonly title: string;
    /** Where it came from and who picked it, on one line. */
    readonly detail?: string | undefined;
    /** What the pick brings with it — a product's allergens as a `TagRow`. */
    readonly children?: ReactNode;
    /** The way to pick something else: one `Button`. */
    readonly action?: ReactNode;
    readonly testID?: string | undefined;
}

/**
 * What the reader picked from a search, standing where the search was (New ingredient boards,
 * 2026-12-06): a USDA food for the nutrition figures, a product for its allergens. A tick, the
 * name, one line of source, whatever the pick brings, and Change.
 *
 * The results list above it is `ResultRow` rows; this card is only the answer.
 */
export function MatchCard({ title, detail, children, action, testID }: MatchCardProps) {
    return (
        <View
            testID={testID}
            className="z-auto flex-row flex-wrap items-center gap-2.5 rounded-2xl border border-success-border bg-success-subtle px-3 py-2.5"
        >
            <View
                aria-hidden
                className="h-6 w-6 items-center justify-center rounded-full bg-surface-brand"
            >
                <Icon name="check" size="sm" className="text-content-on-brand" />
            </View>
            <View className="min-w-0 flex-1 flex-col gap-0.5">
                <RNText
                    {...(testID === undefined ? {} : { testID: `${testID}-title` })}
                    className="text-role-label font-semibold text-content-primary text-start"
                >
                    {title}
                </RNText>
                {detail === undefined ? null : (
                    <RNText className="text-role-caption text-content-secondary text-start">
                        {detail}
                    </RNText>
                )}
                {children === undefined || children === null ? null : (
                    <View className="pt-1">{children}</View>
                )}
            </View>
            {action === undefined || action === null ? null : <View>{action}</View>}
        </View>
    );
}
