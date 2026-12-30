import { neutral } from '@healthy360/design-tokens';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, TextInput as RNTextInput, Text as RNText, View } from 'react-native';

import { useDensity } from '../hooks/use-density.tsx';
import { cx } from '../internal/class-names.ts';
import { hoverTextProps } from '../internal/truncation-hover.ts';
import { webRole } from '../internal/web-props.ts';
import { FormField, NUMBER_MAX_LENGTH } from './form-field.tsx';
import type { FieldControlProps } from './form-field.tsx';
import { withLeadingZero } from './quantity-input.tsx';
import { inputFrameClassName } from './text-input.tsx';
import type { InputSize } from './text-input.tsx';

/**
 * PriceInput — a price that is either typed or worked out from a margin, in one box.
 *
 * ```
 *  [      4.50  ($) % ]     fixed: the amount somebody typed
 *  [        40   $ (%)]     margin: the percentage the price keeps
 * ```
 *
 * The switch is the box's own unit, so choosing how a price is set costs no line of its own. A glyph
 * alone does not say that `$` means "fixed" and `%` means "margin", so each side says it on hover
 * and is named by it for a screen reader.
 *
 * The box holds text, as `QuantityInput` does and for the same reason; what the figure becomes when
 * the switch turns is the caller's to work out (`onModeChange`), because only the caller knows the
 * cost.
 */
export type PriceInputMode = 'fixed' | 'margin';

export interface PriceInputProps {
    readonly label: string;
    readonly labelHidden?: boolean | undefined;
    /** The amount or the percentage, as typed, whichever `mode` says. */
    readonly value: string;
    readonly onChangeText: (value: string) => void;
    readonly mode: PriceInputMode;
    /** Absent draws no switch: the unit alone, for a reader who may not see costs. */
    readonly onModeChange?: ((mode: PriceInputMode) => void) | undefined;
    /** The currency's sign — `$`, or the code where it has none. */
    readonly currencySign: string;
    readonly placeholder?: string | undefined;
    readonly error?: string | undefined;
    /** The red edge without the words — for a narrow box whose row says the message itself. */
    readonly invalid?: boolean | undefined;
    readonly disabled?: boolean | undefined;
    readonly size?: InputSize | undefined;
    readonly id?: string | undefined;
    readonly className?: string | undefined;
    readonly testID?: string | undefined;
}

const MODES: readonly PriceInputMode[] = ['fixed', 'margin'];

export function PriceInput({
    label,
    labelHidden = false,
    value,
    onChangeText,
    mode,
    onModeChange,
    currencySign,
    placeholder,
    error,
    invalid = false,
    disabled = false,
    size = 'sm',
    id,
    className,
    testID,
}: PriceInputProps) {
    const { t } = useTranslation();
    const density = useDensity();
    const [focused, setFocused] = useState(false);
    const compact = density === 'compact';
    const sign = (which: PriceInputMode) => (which === 'margin' ? '%' : currencySign);
    const modeName = (which: PriceInputMode) =>
        t(which === 'margin' ? 'designSystem:priceInput.margin' : 'designSystem:priceInput.fixed');

    return (
        <FormField
            label={label}
            labelHidden={labelHidden}
            disabled={disabled}
            {...(error === undefined ? {} : { error })}
            {...(id === undefined ? {} : { id })}
            {...(className === undefined ? {} : { className })}
            {...(testID === undefined ? {} : { testID })}
        >
            {(control: FieldControlProps) => (
                <View
                    className={cx(
                        inputFrameClassName({
                            invalid: invalid || error !== undefined,
                            focused,
                            disabled,
                            density,
                            size,
                        }),
                        // The switch sits against the frame, as a segment inside it.
                        onModeChange === undefined ? null : '!pe-1',
                    )}
                >
                    <RNTextInput
                        {...control}
                        aria-invalid={invalid || error !== undefined}
                        testID={testID === undefined ? undefined : `${testID}-input`}
                        value={value}
                        onChangeText={onChangeText}
                        editable={!disabled}
                        inputMode="decimal"
                        keyboardType="decimal-pad"
                        maxLength={NUMBER_MAX_LENGTH}
                        {...(placeholder === undefined ? {} : { placeholder })}
                        placeholderTextColor={neutral[600]}
                        className={cx(
                            'min-w-0 flex-1 border-0 bg-transparent font-semibold tabular-nums text-end outline-none',
                            compact ? 'text-role-body' : 'text-base',
                            disabled ? 'text-content-secondary' : 'text-content-primary',
                        )}
                        onFocus={() => {
                            setFocused(true);
                        }}
                        onBlur={() => {
                            setFocused(false);
                            const whole = withLeadingZero(value);
                            if (whole !== value) onChangeText(whole);
                        }}
                    />
                    {onModeChange === undefined ? (
                        <RNText
                            aria-hidden
                            accessibilityElementsHidden
                            testID={testID === undefined ? undefined : `${testID}-unit`}
                            className={cx(
                                'text-content-secondary',
                                compact ? 'text-role-caption' : 'text-sm',
                            )}
                        >
                            {sign(mode)}
                        </RNText>
                    ) : (
                        <View
                            {...webRole('radiogroup')}
                            aria-label={label}
                            className="flex-row rounded-lg bg-surface-sunken p-0.5"
                        >
                            {MODES.map((which) => {
                                const on = which === mode;
                                return (
                                    <Pressable
                                        key={which}
                                        testID={
                                            testID === undefined ? undefined : `${testID}-${which}`
                                        }
                                        role="radio"
                                        accessibilityRole="radio"
                                        accessibilityLabel={modeName(which)}
                                        aria-label={modeName(which)}
                                        aria-checked={on}
                                        accessibilityState={{ checked: on, disabled }}
                                        aria-disabled={disabled}
                                        disabled={disabled}
                                        {...hoverTextProps(modeName(which))}
                                        onPress={() => {
                                            if (!on) onModeChange(which);
                                        }}
                                        className={cx(
                                            'items-center justify-center rounded-md px-1.5',
                                            compact ? 'h-6 min-w-6' : 'h-9 min-w-9',
                                            on ? 'bg-surface-brand-subtle' : null,
                                        )}
                                    >
                                        <RNText
                                            className={cx(
                                                'font-semibold',
                                                compact ? 'text-role-caption' : 'text-sm',
                                                on
                                                    ? 'text-content-on-brand-subtle'
                                                    : 'text-content-secondary',
                                            )}
                                        >
                                            {sign(which)}
                                        </RNText>
                                    </Pressable>
                                );
                            })}
                        </View>
                    )}
                </View>
            )}
        </FormField>
    );
}
