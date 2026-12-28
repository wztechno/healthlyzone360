import { Pressable, Text as RNText } from 'react-native';

import { Icon } from '../icons/icon.tsx';
import { cx } from '../internal/class-names.ts';

/** The dashed row's frame — shared with `Select trigger="row"`, which adds a chevron at its end. */
export function addRowClass(lit: boolean, disabled: boolean): string {
    return cx(
        'min-h-10 w-full flex-row items-center gap-2 rounded-field border border-dashed px-3 web:transition-colors',
        lit
            ? 'border-stroke-strong bg-surface-brand-subtle'
            : 'border-stroke-strong bg-surface-raised hover:bg-surface-brand-subtle focus:bg-surface-brand-subtle',
        disabled ? 'opacity-50' : null,
    );
}

/**
 * The dashed full-width row under a form's own lines that adds the next one — "＋ Add a step".
 *
 * It stands where the new line will appear, so the reader adds and types in one place. When adding
 * means *picking* something, it is `Select trigger="row"`, which draws this same row and opens the
 * list from it.
 */
export function AddRow({
    label,
    onPress,
    disabled = false,
    nativeID,
    testID,
}: {
    readonly label: string;
    readonly onPress: () => void;
    readonly disabled?: boolean | undefined;
    readonly nativeID?: string | undefined;
    readonly testID?: string | undefined;
}) {
    return (
        <Pressable
            {...(testID === undefined ? {} : { testID })}
            {...(nativeID === undefined ? {} : { nativeID })}
            role="button"
            accessibilityRole="button"
            accessibilityLabel={label}
            aria-label={label}
            accessibilityState={{ disabled }}
            aria-disabled={disabled}
            disabled={disabled}
            onPress={onPress}
            className={addRowClass(false, disabled)}
        >
            <Icon name="plus" size="md" className="text-content-on-brand-subtle" />
            <RNText className="text-role-strong text-content-on-brand-subtle text-start">
                {label}
            </RNText>
        </Pressable>
    );
}
