import { Fragment, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, Text as RNText, View } from 'react-native';

import { useDensity } from '../hooks/use-density.tsx';
import { Icon } from '../icons/icon.tsx';
import { IconButton } from '../actions/button.tsx';
import { cx } from '../internal/class-names.ts';
import { descriptionProps } from '../internal/a11y.ts';
import { FadeIn } from '../motion/fade-in.tsx';
import { REQUIRED_MARK } from './form-field.tsx';
import { TextInputField, inputFrameClassName } from './text-input.tsx';
import { InfoTip } from '../overlays/info-tip.tsx';
import { useAreaLook } from '../hooks/area-look.tsx';
import { optionMatches, optionText, resolveSearchable, sectionRuns } from './select-shared.ts';
import type { SelectOption, SelectProps } from './select-shared.ts';

export type { SelectOption, SelectProps } from './select-shared.ts';

/**
 * Select — native.
 *
 * Implemented as **a button that opens a modal radio group**, not as an ARIA `combobox`.
 *
 * This is the half a phone gets, and the modal is the right answer there rather than a
 * compatibility fallback: an anchored panel on a 375px viewport is a list squeezed against the
 * bottom of the screen with the keyboard over it. The web half renders the same options in a
 * dropdown under the field — see `select.web.tsx`.
 *
 * A combobox is the obvious choice on the web and the wrong one here: its required attribute and
 * owned-element rules (`aria-controls` pointing at a listbox that only exists while open,
 * `aria-activedescendant` tracking) are easy to get subtly wrong, axe reports every slip as a
 * serious violation, and none of it maps onto React Native, so the two platforms would drift. A
 * dialog containing `role="radiogroup"` is unambiguously valid ARIA and is the native pattern
 * anyway. React Native's `Modal` traps focus and calls `onRequestClose` on the hardware back
 * gesture, so none of it has to be hand-rolled.
 *
 * `searchable` does **not** change that decision. The filter is a plain, separately labelled text
 * field that happens to narrow the radio group below it: two independent, individually valid
 * widgets, rather than one text field that owns a list and therefore has to be a combobox. It goes
 * through {@link TextInputField} so the web build emits a real `<label for>` — the association axe
 * resolves without asking whether the label is on screen — and the same input frame and focus ring
 * as every other field. The count under it is a polite live region: filtering silently shortens the
 * list, and a screen reader user who cannot see it shrink has to be told that it did.
 */
export function Select<T extends string = string>({
    label,
    labelHidden = false,
    options,
    value,
    onChange,
    placeholder,
    hint,
    labelAside,
    error,
    warning,
    required = false,
    disabled = false,
    searchable: searchableSetting,
    look: lookProp,
    trigger: triggerKind = 'field',
    loading = false,
    noResultsAction,
    size: sizeProp,
    id,
    className,
    testID,
}: SelectProps<T>) {
    const { t } = useTranslation();
    const density = useDensity();
    const generated = useId();
    const base = id ?? `select-${generated.replace(/:/g, '')}`;
    const labelId = `${base}-label`;
    const hintId = hint === undefined ? undefined : `${base}-hint`;
    const errorId = error === undefined ? undefined : `${base}-error`;
    // One message under the control, as `FormField` draws it: an error outranks a caution.
    const caution = error === undefined ? warning : undefined;
    const warningId = caution === undefined ? undefined : `${base}-warning`;
    const statusId = `${base}-search-status`;

    // The phone always opens its sheet, so a `pill` here is drawn as the field it stands for; what
    // it changes is only the filter's default, which follows the admin's card look.
    const areaLook = useAreaLook() === 'desk' ? 'card' : 'field';
    const look = lookProp ?? areaLook;
    const searchable = resolveSearchable(
        searchableSetting,
        triggerKind === 'field' ? look : 'card',
        options.length,
        noResultsAction !== undefined,
    );
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const selected = options.find((option) => option.value === value) ?? null;
    const displayText = selected?.label ?? placeholder ?? t('designSystem:select.placeholder');
    const accessibleName = required
        ? `${label} ${REQUIRED_MARK}: ${displayText}`
        : `${label}: ${displayText}`;

    const needle = query.trim().toLocaleLowerCase();
    const filtering = searchable && needle.length > 0;
    const visible = filtering ? options.filter((option) => optionMatches(option, needle)) : options;

    // Filtering is a view of the dialog, not of the field: a dialog that reopens still holding the
    // last search would hide options the reader never asked to hide.
    const close = () => {
        setOpen(false);
        setQuery('');
    };

    const statusText = !filtering
        ? ''
        : visible.length === 0
          ? t('designSystem:select.noResults')
          : t('designSystem:select.searchResults', { count: visible.length });

    return (
        <View className={cx('flex-col gap-1', className)} testID={testID}>
            {labelHidden ? null : (
                <View className="z-auto flex-row items-center gap-hair">
                    <RNText
                        nativeID={labelId}
                        className={cx(
                            'text-start',
                            density === 'compact' ? 'text-role-label' : 'text-sm font-medium',
                            disabled ? 'text-content-disabled' : 'text-content-primary',
                        )}
                    >
                        {label}
                        {required ? <RNText className="text-danger-strong">{' *'}</RNText> : null}
                    </RNText>
                    {/* A tip on the label's line, as `FormField` draws it — see `InfoTip`. */}
                    {hint === undefined ? null : <InfoTip label={label} text={hint} />}
                    {labelAside}
                </View>
            )}

            {hint === undefined ? null : (
                <RNText nativeID={hintId} className="absolute h-px w-px overflow-hidden opacity-0">
                    {hint}
                </RNText>
            )}

            <Pressable
                testID={testID === undefined ? undefined : `${testID}-trigger`}
                nativeID={base}
                role="button"
                accessibilityRole="button"
                aria-haspopup="dialog"
                aria-expanded={open}
                accessibilityLabel={accessibleName}
                aria-label={accessibleName}
                {...(labelHidden ? {} : { 'aria-labelledby': labelId })}
                {...descriptionProps([hintId, errorId, warningId], error ?? caution ?? hint)}
                aria-invalid={error !== undefined}
                /*
                 * No `aria-required` here. The trigger is a `button`, and ARIA 1.2 does not support
                 * `aria-required` on that role — axe reports it as an `aria-allowed-attr` critical.
                 * Required-ness travels the way `FormField` sends it instead: the visible `*` beside
                 * the label, and the same mark inside the accessible name above.
                 */
                accessibilityState={{ disabled, expanded: open }}
                aria-disabled={disabled}
                focusable={!disabled}
                disabled={disabled}
                onPress={() => {
                    setOpen(true);
                }}
                className={inputFrameClassName({
                    invalid: error !== undefined,
                    caution: caution !== undefined,
                    focused: open,
                    disabled,
                    density,
                    size: sizeProp ?? (density === 'compact' ? 'sm' : 'md'),
                })}
            >
                <RNText
                    testID={testID === undefined ? undefined : `${testID}-value`}
                    className={cx(
                        'flex-1 text-start',
                        density === 'compact' ? 'text-role-body' : 'text-base',
                        selected === null ? 'text-content-secondary' : 'text-content-primary',
                    )}
                    numberOfLines={1}
                >
                    {displayText}
                </RNText>
                <Icon name="chevronDown" size="sm" className="text-content-secondary" />
            </Pressable>

            {error === undefined ? null : (
                <View className="flex-row items-center gap-1">
                    <Icon name="error" size="sm" className="text-danger-strong" />
                    <RNText
                        nativeID={errorId}
                        testID={testID === undefined ? undefined : `${testID}-error`}
                        role="alert"
                        accessibilityRole="alert"
                        className="flex-1 text-xs text-danger-strong text-start"
                    >
                        {error}
                    </RNText>
                </View>
            )}

            {caution === undefined ? null : (
                <View className="flex-row items-center gap-1">
                    <Icon name="warning" size="sm" className="text-warning-strong" />
                    <RNText
                        nativeID={warningId}
                        testID={testID === undefined ? undefined : `${testID}-warning`}
                        role="status"
                        className="flex-1 text-xs text-warning-strong text-start"
                    >
                        {caution}
                    </RNText>
                </View>
            )}

            <Modal
                visible={open}
                transparent
                // animationType 'none' for the same reason as Dialog and Drawer: react-native-web's
                // animated modals never fire animationend here, so the modal never activates — the
                // wrapper keeps `aria-modal` without ever gaining its dialog role (an axe-critical
                // aria-allowed-attr violation), the focus trap stays off, and Escape is ignored.
                // FadeIn below supplies the entrance.
                animationType="none"
                onRequestClose={close}
                // Names react-native-web's own dialog wrapper, exactly as `Dialog` does: it spreads
                // unrecognised props onto that element, and an active modal without an accessible
                // name is an axe serious violation (`aria-dialog-name`). RN's Modal typing does not
                // declare aria props, hence the cast.
                {...({ 'aria-labelledby': `${base}-dialog-title` } as object)}
            >
                <View className="flex-1 items-center justify-center bg-overlay p-4">
                    <FadeIn className="w-full max-w-[420px]">
                        <View
                            testID={testID === undefined ? undefined : `${testID}-list`}
                            role="dialog"
                            accessibilityRole="none"
                            aria-modal
                            aria-labelledby={`${base}-dialog-title`}
                            className="w-full overflow-hidden rounded-xl bg-surface-raised"
                        >
                            <View className="flex-row items-center justify-between gap-2 border-b border-stroke-subtle p-4">
                                <RNText
                                    nativeID={`${base}-dialog-title`}
                                    accessibilityRole="header"
                                    aria-level={2}
                                    className="flex-1 text-base font-semibold text-content-primary text-start"
                                >
                                    {label}
                                </RNText>
                                <IconButton
                                    testID={testID === undefined ? undefined : `${testID}-close`}
                                    size="sm"
                                    label={t('common:action.close')}
                                    icon={<Icon name="close" />}
                                    onPress={close}
                                />
                            </View>

                            {!searchable ? null : (
                                <View className="flex-col gap-1 border-b border-stroke-subtle p-4">
                                    <TextInputField
                                        testID={
                                            testID === undefined ? undefined : `${testID}-search`
                                        }
                                        id={`${base}-search`}
                                        label={t('designSystem:select.searchLabel')}
                                        placeholder={t('designSystem:select.searchPlaceholder')}
                                        value={query}
                                        onChangeText={setQuery}
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        inputMode="search"
                                    />
                                    <RNText
                                        nativeID={statusId}
                                        testID={
                                            testID === undefined
                                                ? undefined
                                                : `${testID}-search-status`
                                        }
                                        role="status"
                                        aria-live="polite"
                                        accessibilityLiveRegion="polite"
                                        className="text-xs text-content-secondary text-start"
                                    >
                                        {statusText}
                                    </RNText>
                                </View>
                            )}

                            <ScrollView
                                role="radiogroup"
                                aria-labelledby={`${base}-dialog-title`}
                                {...(searchable ? { 'aria-describedby': statusId } : {})}
                                className="max-h-[360px]"
                            >
                                {(!searchable && !loading) || visible.length > 0 ? null : (
                                    <RNText
                                        testID={
                                            testID === undefined
                                                ? undefined
                                                : `${testID}-no-results`
                                        }
                                        className="px-4 py-3 text-sm text-content-secondary text-start"
                                    >
                                        {t(
                                            loading
                                                ? 'designSystem:select.loading'
                                                : 'designSystem:select.noResults',
                                        )}
                                    </RNText>
                                )}
                                {visible.length > 0 ||
                                !filtering ||
                                loading ||
                                noResultsAction === undefined ? null : (
                                    <View className="px-4 pb-3">
                                        {noResultsAction(query.trim(), close)}
                                    </View>
                                )}
                                {sectionRuns(visible).map((run, runIndex) => (
                                    <Fragment key={`run-${String(runIndex)}`}>
                                        {run.section === undefined ? null : (
                                            // A heading between radios, not one of them.
                                            <RNText
                                                testID={
                                                    testID === undefined
                                                        ? undefined
                                                        : `${testID}-section-${String(runIndex)}`
                                                }
                                                accessibilityRole="header"
                                                className="border-b border-stroke-subtle px-4 pb-1 pt-3 text-role-micro text-content-secondary text-start"
                                            >
                                                {run.section}
                                            </RNText>
                                        )}
                                        {run.options.map(optionRow)}
                                    </Fragment>
                                ))}
                            </ScrollView>
                        </View>
                    </FadeIn>
                </View>
            </Modal>
        </View>
    );

    function optionRow(option: SelectOption<T>) {
        const isSelected = option.value === value;
        return (
            <Pressable
                key={option.value}
                testID={
                    option.testID ??
                    (testID === undefined ? undefined : `${testID}-option-${option.value}`)
                }
                role="radio"
                accessibilityRole="radio"
                accessibilityLabel={optionText(option)}
                aria-label={optionText(option)}
                aria-checked={isSelected}
                accessibilityState={{
                    checked: isSelected,
                    disabled: option.disabled === true,
                }}
                aria-disabled={option.disabled === true}
                focusable={option.disabled !== true}
                disabled={option.disabled === true}
                onPress={() => {
                    onChange(option.value);
                    close();
                }}
                className={cx(
                    'flex-row items-center gap-3 border-b border-stroke-subtle px-4 py-3 min-h-touch',
                    option.disabled === true ? 'opacity-50' : null,
                )}
            >
                <View className="w-5">
                    {isSelected ? (
                        <Icon name="check" className="text-content-on-brand-subtle" />
                    ) : null}
                </View>
                {/* One line, as on the web: the context at the end. */}
                <RNText
                    numberOfLines={1}
                    className="min-w-0 flex-1 text-base text-content-primary text-start"
                >
                    {optionText(option)}
                </RNText>
                {option.description === undefined ? null : (
                    <RNText
                        numberOfLines={1}
                        className="shrink-0 text-xs text-content-secondary text-end"
                    >
                        {option.description}
                    </RNText>
                )}
            </Pressable>
        );
    }
}
