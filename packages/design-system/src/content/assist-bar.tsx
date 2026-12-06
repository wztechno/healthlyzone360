import type { ReactNode } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';

import { Icon } from '../icons/icon.tsx';
import type { IconName } from '../icons/icon.tsx';
import { cx } from '../internal/class-names.ts';

export const ASSIST_BAR_TONES = ['info', 'neutral', 'warning', 'danger'] as const;
export type AssistBarTone = (typeof ASSIST_BAR_TONES)[number];

export interface AssistBarChip {
    readonly key: string;
    readonly label: string;
    /**
     * `done` is ticked; `pending` is still being worked out and cannot be pressed; `attention` is
     * the part the reader still has to answer (amber, with an arrow to it).
     */
    readonly state?: 'done' | 'pending' | 'attention' | undefined;
    /** Takes the reader to the field the chip names. */
    readonly onPress?: (() => void) | undefined;
}

export interface AssistBarProps {
    /** `info` while the assistant works or has answered, `neutral` while it has nothing to go on. */
    readonly tone?: AssistBarTone | undefined;
    readonly title: string;
    readonly detail?: string | undefined;
    /** The buttons at the row's end: Fill with AI, Run again, Try again, Open. */
    readonly actions?: ReactNode;
    /** A thin bar under the title while the assistant is working. */
    readonly working?: boolean | undefined;
    /** What the assistant filled, one chip each. */
    readonly chips?: readonly AssistBarChip[] | undefined;
    readonly testID?: string | undefined;
}

const TONE_FRAME: Record<AssistBarTone, string> = {
    // The AI blue (the `blue` tint), the board's pale bar under a soft blue rule.
    info: 'border-tint-blue-fill/30 bg-tint-blue/40',
    neutral: 'border-stroke-subtle bg-surface-sunken',
    warning: 'border-warning-border bg-warning-subtle',
    danger: 'border-danger-border bg-danger-subtle',
};

const TONE_TITLE: Record<AssistBarTone, string> = {
    info: 'text-tint-blue-on',
    neutral: 'text-content-primary',
    warning: 'text-warning-on-subtle',
    danger: 'text-danger-on-subtle',
};

const TONE_DETAIL: Record<AssistBarTone, string> = {
    info: 'text-tint-blue-on',
    neutral: 'text-content-secondary',
    warning: 'text-warning-on-subtle',
    danger: 'text-danger-on-subtle',
};

const TONE_ICON: Record<AssistBarTone, IconName> = {
    info: 'sparkle',
    neutral: 'sparkle',
    warning: 'warning',
    danger: 'error',
};

/**
 * The AI assistant bar a form carries under the field the assistant reads (New ingredient boards,
 * 2026-12-06): one line saying what the assistant is doing or did, its buttons at the end, and a
 * chip for each field it filled.
 *
 * It is a status region, so a screen reader hears each change of title. The page owns the words
 * and the buttons; this part only draws them, the same in every tone.
 */
export function AssistBar({
    tone = 'info',
    title,
    detail,
    actions,
    working = false,
    chips = [],
    testID,
}: AssistBarProps) {
    return (
        <View
            testID={testID}
            role="status"
            className={cx('z-auto flex-col gap-2 rounded-2xl border px-3 py-2.5', TONE_FRAME[tone])}
        >
            <View className="flex-row flex-wrap items-center gap-2.5">
                <Icon name={TONE_ICON[tone]} size="md" className={TONE_TITLE[tone]} />
                <View className="min-w-0 flex-1 flex-col">
                    <RNText
                        {...(testID === undefined ? {} : { testID: `${testID}-title` })}
                        className={cx('text-role-label font-semibold text-start', TONE_TITLE[tone])}
                    >
                        {title}
                    </RNText>
                    {detail === undefined ? null : (
                        <RNText
                            {...(testID === undefined ? {} : { testID: `${testID}-detail` })}
                            className={cx('text-role-caption text-start', TONE_DETAIL[tone])}
                        >
                            {detail}
                        </RNText>
                    )}
                </View>
                {actions === undefined || actions === null ? null : (
                    <View className="flex-row flex-wrap items-center gap-2">{actions}</View>
                )}
            </View>
            {working ? (
                <View
                    {...(testID === undefined ? {} : { testID: `${testID}-working` })}
                    aria-hidden
                    className="h-1 overflow-hidden rounded-full bg-surface-raised"
                >
                    <View className="h-1 w-2/5 rounded-full bg-tint-blue-fill" />
                </View>
            ) : null}
            {chips.length === 0 ? null : (
                <View className="flex-row flex-wrap gap-1.5">
                    {chips.map((chip) => {
                        const pending = chip.state === 'pending';
                        const attention = chip.state === 'attention';
                        const body = (
                            <>
                                {pending ? null : (
                                    <Icon
                                        name={attention ? 'warning' : 'check'}
                                        size="sm"
                                        className={
                                            attention
                                                ? 'text-warning-on-subtle'
                                                : 'text-content-on-brand-subtle'
                                        }
                                    />
                                )}
                                <RNText
                                    className={cx(
                                        'text-role-caption font-semibold',
                                        pending
                                            ? 'text-content-secondary'
                                            : attention
                                              ? 'text-warning-on-subtle'
                                              : 'text-content-primary',
                                    )}
                                >
                                    {chip.label}
                                </RNText>
                                {attention && chip.onPress !== undefined ? (
                                    <Icon
                                        name="chevronForward"
                                        size="sm"
                                        className="text-warning-on-subtle"
                                    />
                                ) : null}
                            </>
                        );
                        const frame = cx(
                            'h-7 flex-row items-center gap-1.5 rounded-full border px-2.5',
                            pending
                                ? 'border-dashed border-stroke'
                                : attention
                                  ? 'border-warning-border bg-warning-subtle'
                                  : 'border-stroke-subtle bg-surface-raised',
                        );
                        const chipTestID =
                            testID === undefined ? undefined : `${testID}-chip-${chip.key}`;
                        return chip.onPress === undefined || pending ? (
                            <View key={chip.key} testID={chipTestID} className={frame}>
                                {body}
                            </View>
                        ) : (
                            <Pressable
                                key={chip.key}
                                testID={chipTestID}
                                accessibilityRole="button"
                                accessibilityLabel={chip.label}
                                onPress={chip.onPress}
                                className={cx(frame, 'web:hover:bg-surface-sunken')}
                            >
                                {body}
                            </Pressable>
                        );
                    })}
                </View>
            )}
        </View>
    );
}
