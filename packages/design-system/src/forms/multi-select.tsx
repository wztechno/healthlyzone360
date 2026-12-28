import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';

import { useDensity } from '../hooks/use-density.tsx';
import { Icon } from '../icons/icon.tsx';
import { cx } from '../internal/class-names.ts';
import { webRole } from '../internal/web-props.ts';
import { Dropdown } from '../overlays/dropdown.tsx';
import type { GridSpanProps } from '../primitives/grid-shared.ts';
import { FormField, REQUIRED_MARK } from './form-field.tsx';
import type { FieldControlProps } from './form-field.tsx';
import { inputFrameClassName } from './text-input.tsx';

export interface MultiSelectOption<T extends string = string> {
    readonly value: T;
    readonly label: string;
    /** A second line under the name — why it cannot be picked, or what it is. */
    readonly description?: string | undefined;
    readonly disabled?: boolean | undefined;
}

export interface MultiSelectProps<T extends string = string> extends GridSpanProps {
    readonly label: string;
    readonly options: readonly MultiSelectOption<T>[];
    readonly value: readonly T[];
    /** The new set, in the options' own order. */
    readonly onChange: (value: readonly T[]) => void;
    readonly placeholder?: string | undefined;
    readonly hint?: string | undefined;
    readonly error?: string | undefined;
    readonly required?: boolean | undefined;
    readonly disabled?: boolean | undefined;
    readonly id?: string | undefined;
    readonly className?: string | undefined;
    readonly testID?: string | undefined;
}

/**
 * Several of a few values, in one field — the recipe editor's "Sells in".
 *
 * ```
 *  Sells in *
 *  [ Marketplace, Counter      ⌄ ]
 *   ┌──────────────────────────┐
 *   │ ☑ Marketplace            │   a press ticks or unticks and the list stays open
 *   │ ☐ Business (B2B)         │
 *   │ ☑ Counter                │
 *   └──────────────────────────┘
 * ```
 *
 * `Select` picks one value and closes; this ticks any number and stays, which is why it is a part of
 * its own rather than a mode of that one. The frame, the card and the row are `Select`'s, so the two
 * read as one family. For a set the page has room to show, use `Checkbox shape="card"`.
 */
export function MultiSelect<T extends string = string>({
    label,
    options,
    value,
    onChange,
    placeholder,
    hint,
    error,
    required = false,
    disabled = false,
    id,
    className,
    testID,
}: MultiSelectProps<T>) {
    const { t } = useTranslation();
    const density = useDensity();
    const chosen = options.filter((option) => value.includes(option.value));
    const displayText =
        chosen.length === 0
            ? (placeholder ?? t('designSystem:select.placeholder'))
            : chosen.map((option) => option.label).join(t('designSystem:select.listSeparator'));
    const accessibleName = `${label}${required ? ` ${REQUIRED_MARK}` : ''}: ${displayText}`;

    const toggle = (option: MultiSelectOption<T>) => {
        onChange(
            options
                .filter((entry) =>
                    entry.value === option.value
                        ? !value.includes(entry.value)
                        : value.includes(entry.value),
                )
                .map((entry) => entry.value),
        );
    };

    return (
        <FormField
            label={label}
            required={required}
            disabled={disabled}
            {...(hint === undefined ? {} : { hint })}
            {...(error === undefined ? {} : { error })}
            {...(id === undefined ? {} : { id })}
            {...(className === undefined ? {} : { className })}
            {...(testID === undefined ? {} : { testID })}
        >
            {(control: FieldControlProps) => (
                <Dropdown
                    role="dialog"
                    label={label}
                    {...(testID === undefined ? {} : { testID: `${testID}-list` })}
                    panelClassName="w-full max-h-[360px] overflow-hidden !rounded-xl !shadow-elevation-bar p-1.5"
                    trigger={({ triggerProps, toggle: open, open: isOpen }) => (
                        <Pressable
                            {...(testID === undefined ? {} : { testID: `${testID}-trigger` })}
                            nativeID={control.nativeID}
                            role="button"
                            accessibilityRole="button"
                            accessibilityLabel={accessibleName}
                            aria-label={accessibleName}
                            {...(control['aria-describedby'] === undefined
                                ? {}
                                : { 'aria-describedby': control['aria-describedby'] })}
                            aria-invalid={control['aria-invalid']}
                            {...triggerProps}
                            accessibilityState={{ disabled, expanded: isOpen }}
                            aria-disabled={disabled}
                            focusable={!disabled}
                            disabled={disabled}
                            onPress={open}
                            className={inputFrameClassName({
                                invalid: error !== undefined,
                                focused: isOpen,
                                disabled,
                                density,
                                size: density === 'compact' ? 'sm' : 'md',
                            })}
                        >
                            <RNText
                                {...(testID === undefined ? {} : { testID: `${testID}-value` })}
                                numberOfLines={1}
                                className={cx(
                                    'min-w-0 flex-1 text-start',
                                    density === 'compact' ? 'text-role-body' : 'text-base',
                                    chosen.length === 0
                                        ? 'text-content-secondary'
                                        : 'text-content-primary',
                                )}
                            >
                                {displayText}
                            </RNText>
                            <Icon name="chevronDown" size="sm" className="text-content-secondary" />
                        </Pressable>
                    )}
                >
                    <ScrollView keyboardShouldPersistTaps="handled" className="min-h-0 shrink">
                        <View {...webRole('listbox')} aria-label={label} aria-multiselectable>
                            {options.map((option) => {
                                const ticked = value.includes(option.value);
                                const inert = option.disabled === true;
                                return (
                                    <Pressable
                                        key={option.value}
                                        {...(testID === undefined
                                            ? {}
                                            : { testID: `${testID}-option-${option.value}` })}
                                        role="option"
                                        accessibilityRole="none"
                                        accessibilityLabel={option.label}
                                        aria-label={option.label}
                                        aria-selected={ticked}
                                        accessibilityState={{ selected: ticked, disabled: inert }}
                                        aria-disabled={inert}
                                        focusable={!inert}
                                        disabled={inert}
                                        onPress={() => {
                                            toggle(option);
                                        }}
                                        className={cx(
                                            'min-h-9 flex-row items-center gap-2 rounded-lg px-2.5 py-1.5',
                                            inert
                                                ? 'opacity-50'
                                                : 'hover:bg-surface-brand-subtle focus:bg-surface-brand-subtle',
                                        )}
                                    >
                                        <View
                                            aria-hidden
                                            className={cx(
                                                'h-[18px] w-[18px] items-center justify-center rounded-[5px] border',
                                                ticked
                                                    ? 'border-surface-brand bg-surface-brand'
                                                    : 'border-stroke-strong bg-surface-raised',
                                            )}
                                        >
                                            {ticked ? (
                                                <Icon
                                                    name="check"
                                                    size="sm"
                                                    className="text-content-on-brand"
                                                />
                                            ) : null}
                                        </View>
                                        <View className="min-w-0 flex-1 flex-col">
                                            <RNText
                                                numberOfLines={1}
                                                className="text-role-body font-medium text-content-primary text-start"
                                            >
                                                {option.label}
                                            </RNText>
                                            {option.description === undefined ? null : (
                                                <RNText className="text-role-caption text-content-secondary text-start">
                                                    {option.description}
                                                </RNText>
                                            )}
                                        </View>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </ScrollView>
                </Dropdown>
            )}
        </FormField>
    );
}
