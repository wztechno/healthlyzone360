import type { ReactNode } from 'react';
import { Text as RNText, View } from 'react-native';

import { cx } from '../internal/class-names.ts';

export interface ResultRowProps {
    /** The result's own name, whole: it wraps rather than being cut. */
    readonly title: string;
    /** Where it comes from, on the line under the name ("USDA 171077 · Foundation"). */
    readonly detail?: string | undefined;
    /** What the result brings or lacks, under the detail — a `TagRow`, or one `Tag`. */
    readonly tags?: ReactNode;
    /** The one figure that tells results apart ("120 kcal"), before the action. */
    readonly metric?: string | undefined;
    /** "Use this", or "In use" on the one picked. */
    readonly action?: ReactNode;
    /** The one in use. */
    readonly selected?: boolean | undefined;
    /** Cannot be picked: drawn faded, its action left to the page to switch off. */
    readonly disabled?: boolean | undefined;
    /** The hairline under every row but a list's last. */
    readonly divider?: boolean | undefined;
    readonly testID?: string | undefined;
}

/**
 * One row of a search's results inside a form (New ingredient boards, 2026-12-06): a USDA food, an
 * Open Food Facts product. The name on the first line, its source under it, what it brings under
 * that, and the figure and "Use this" at the row's end.
 *
 * Not `ListItem`: that row keeps one line and moves its meta to the right of the name, which cut the
 * long USDA names short. A results list wraps the name and keeps the source under it.
 */
export function ResultRow({
    title,
    detail,
    tags,
    metric,
    action,
    selected = false,
    disabled = false,
    divider = false,
    testID,
}: ResultRowProps) {
    return (
        <View
            testID={testID}
            className={cx(
                'z-auto flex-row items-center gap-3 px-control-sm py-2',
                divider ? 'border-b border-stroke-subtle' : null,
                selected ? 'bg-surface-brand-subtle' : null,
            )}
        >
            <View className={cx('min-w-0 flex-1 flex-col gap-0.5', disabled ? 'opacity-50' : null)}>
                <RNText
                    {...(testID === undefined ? {} : { testID: `${testID}-title` })}
                    className="text-role-body font-medium text-content-primary text-start"
                >
                    {title}
                </RNText>
                {detail === undefined ? null : (
                    <RNText
                        {...(testID === undefined ? {} : { testID: `${testID}-detail` })}
                        className="text-role-caption text-content-secondary text-start"
                    >
                        {detail}
                    </RNText>
                )}
                {tags === undefined || tags === null ? null : <View className="pt-1">{tags}</View>}
            </View>
            {metric === undefined ? null : (
                <RNText
                    {...(testID === undefined ? {} : { testID: `${testID}-metric` })}
                    className={cx(
                        'text-role-body tabular-nums text-content-secondary',
                        disabled ? 'opacity-50' : null,
                    )}
                >
                    {metric}
                </RNText>
            )}
            {action === undefined || action === null ? null : <View>{action}</View>}
        </View>
    );
}
