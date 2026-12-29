import { useId } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Modal,
    Pressable,
    Text as RNText,
    ScrollView,
    View,
    useWindowDimensions,
} from 'react-native';

import { IconButton } from '../actions/button.tsx';
import { Icon } from '../icons/icon.tsx';
import { cx } from '../internal/class-names.ts';
import { FadeIn } from '../motion/fade-in.tsx';
import { SlideIn } from '../motion/slide-in.tsx';
import { RECORD_WINDOW_SIDE } from './record-window.tsx';

/**
 * `md` is the confirmation: 480px wide, as tall as its content. `wide` is the same
 * at 820px, for a grid to pick from; `xwide` at 1000px, for two panes side by side. `square` is a
 * form with a table in it — `RecordWindow`'s 640 × 640 frame, a pinned header and footer around a
 * scrolling body.
 */
export type DialogSize = 'md' | 'wide' | 'xwide' | 'square';

export interface DialogProps {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly title: string;
    /** Beside the title — an `InfoTip` carrying what would otherwise be a sentence under it. */
    readonly titleAside?: ReactNode | undefined;
    readonly description?: string | undefined;
    readonly children?: ReactNode | undefined;
    /** Buttons. Rendered in a row that wraps, with the confirming action last. */
    readonly actions?: ReactNode | undefined;
    /** Blocks dismissal by backdrop tap. Escape still works — never trap a keyboard user. */
    readonly dismissOnBackdrop?: boolean | undefined;
    readonly size?: DialogSize | undefined;
    /**
     * `md` and `wide`. `card`: the kitchen desk's pop-up (Toasts / pop-ups / banners canvas, 2026-11-11)
     * — a 22px corner, the question as the title in the display face, one 14px line under it, and
     * a rise as it opens.
     */
    readonly look?: 'standard' | 'card' | undefined;
    readonly className?: string | undefined;
    readonly testID?: string | undefined;
}

/** The backdrop's breathing room around a square, on either axis. */
const SQUARE_GUTTER = 32;

/**
 * Dialog.
 *
 * Built on React Native's `Modal` on both platforms, which is what avoids a `.web.tsx` split:
 * react-native-web's `Modal` already renders into a portal, traps focus inside the surface and
 * calls `onRequestClose` when Escape is pressed. Reimplementing any of that by hand is how focus
 * escapes to the page behind and how axe ends up reporting a dialog with no accessible name.
 *
 * `aria-modal` plus `aria-labelledby`/`aria-describedby` are set explicitly rather than left to the
 * platform, because native has no equivalent and the two would otherwise diverge.
 *
 * ## The dialog never grows past the screen
 *
 * A confirmation with a form in it — a delivery address, a repeat picker — is easily taller than a
 * short viewport, and a centred surface that overflows loses **both** ends: the title above and,
 * far worse, the confirming button below. Nothing scrolls it back, because the surface is inside a
 * fixed modal rather than in the page. So the surface is bounded by the screen and its body — the
 * description and the caller's children — is the part that scrolls; the title row and the actions
 * are always on screen, which is the property a confirmation depends on.
 *
 * ## The square
 *
 * `size="square"` is for a form whose body is a table — a settlement with a row per shelf. At 480px
 * every input stacked under its label and every row under the last; the square gives the table its
 * width. Its side is set in pixels on a plain wrapper, for the reason `RecordWindow` states: a class
 * cap on the animated wrapper did not hold.
 */
export function Dialog({
    open,
    onClose,
    title,
    titleAside,
    description,
    children,
    actions,
    dismissOnBackdrop = true,
    size = 'md',
    look = 'standard',
    className,
    testID,
}: DialogProps) {
    const card = look === 'card';
    const { t } = useTranslation();
    const generated = useId();
    const viewport = useWindowDimensions();
    const base = testID ?? `dialog-${generated.replace(/:/g, '')}`;
    const titleId = `${base}-title`;
    const descriptionId = description === undefined ? undefined : `${base}-description`;
    const square = size === 'square';
    const side = Math.max(
        0,
        Math.min(
            RECORD_WINDOW_SIDE,
            viewport.width - SQUARE_GUTTER * 2,
            viewport.height - SQUARE_GUTTER * 2,
        ),
    );

    const descriptionNode =
        description === undefined ? null : (
            <RNText
                nativeID={descriptionId}
                testID={`${base}-description`}
                className={cx(
                    card ? 'text-sm leading-relaxed' : 'text-sm',
                    'text-content-secondary text-start',
                )}
            >
                {description}
            </RNText>
        );

    const actionsNode =
        actions === undefined ? null : (
            <View
                testID={`${base}-actions`}
                className={cx(
                    'flex-row flex-wrap items-center justify-end gap-2',
                    // Padded rather than a fixed `h-12`: a wrapping row in a fixed box packs its
                    // line at the top, which sat the buttons on the rule above them.
                    square ? 'border-t border-stroke-subtle px-base py-3' : null,
                )}
            >
                {actions}
            </View>
        );

    return (
        <Modal
            visible={open}
            transparent
            // animationType 'none' for the same reason as Drawer: react-native-web's
            // animated modals never fire animationend here, so the dialog role and focus
            // trap would stay inactive. FadeIn below supplies the entrance.
            animationType="none"
            onRequestClose={onClose}
            // Names react-native-web's own dialog wrapper (it spreads unrecognised props
            // onto that element): an active modal without an accessible name is an axe
            // serious violation (aria-dialog-name). RN's Modal typing does not declare
            // aria props, hence the cast.
            {...({ 'aria-labelledby': titleId } as object)}
            // No accessibilityViewIsModal: react-native-web maps it to aria-modal on this roleless
            // wrapper (an axe-critical aria-allowed-attr violation). The dialog semantics live on
            // the panel below; native Modal is already modal to screen readers.
        >
            <View className="flex-1 items-center justify-center p-4">
                <Pressable
                    testID={`${base}-backdrop`}
                    // The backdrop is scenery: it must never appear in the tab order or be
                    // announced, or a screen reader user meets an unlabelled button before the
                    // dialog's own content.
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    aria-hidden
                    focusable={false}
                    onPress={dismissOnBackdrop ? onClose : undefined}
                    className="absolute inset-0 bg-overlay"
                />

                {square ? (
                    <FadeIn>
                        <View style={{ width: side, height: side }}>
                            <View
                                testID={base}
                                role="dialog"
                                aria-modal
                                aria-labelledby={titleId}
                                aria-describedby={descriptionId}
                                className={cx(
                                    'h-full w-full flex-col overflow-hidden rounded border border-stroke bg-surface-raised shadow-elevation-4',
                                    className,
                                )}
                            >
                                <View className="h-11 flex-row items-center gap-2.5 border-b border-stroke-subtle pe-2.5 ps-base">
                                    <RNText
                                        nativeID={titleId}
                                        testID={`${base}-title`}
                                        accessibilityRole="header"
                                        aria-level={2}
                                        numberOfLines={1}
                                        className="min-w-0 shrink text-role-strong text-content-primary text-start"
                                    >
                                        {title}
                                    </RNText>
                                    {titleAside}
                                    <View className="flex-1" />
                                    <IconButton
                                        testID={`${base}-close`}
                                        variant="ghost"
                                        size="sm"
                                        label={t('common:action.close')}
                                        icon={<Icon name="close" size="sm" />}
                                        onPress={onClose}
                                    />
                                </View>

                                <ScrollView
                                    testID={`${base}-body`}
                                    className="min-h-0 flex-1"
                                    contentContainerClassName="flex-col gap-base px-base pb-base pt-3.5"
                                >
                                    {descriptionNode}
                                    {children}
                                </ScrollView>

                                {actionsNode}
                            </View>
                        </View>
                    </FadeIn>
                ) : (
                    /*
                     * The width bound is on a plain `View`, not on `FadeIn`. `FadeIn` is an
                     * `Animated.View`, which drops `className` on the web, so a bound written there
                     * was never applied: the panel sized to its content, and a dialog with a wide
                     * body — the column picker's eighteen checkboxes — spread across the screen.
                     */
                    <View
                        className={cx(
                            'w-full',
                            size === 'xwide'
                                ? 'max-w-[1000px]'
                                : size === 'wide'
                                  ? 'max-w-[820px]'
                                  : 'max-w-[480px]',
                        )}
                    >
                        <Entrance card={card}>
                            <View
                                testID={base}
                                role="dialog"
                                aria-modal
                                aria-labelledby={titleId}
                                aria-describedby={descriptionId}
                                // `max-h` in viewport units, not per cent: the animating wrapper's
                                // box is whatever this panel asks for, so a percentage would resolve
                                // against the panel itself and bound nothing at all.
                                className={cx(
                                    'w-full max-h-[85vh] min-h-0 shrink flex-col gap-4 bg-surface-raised p-6',
                                    card
                                        ? 'rounded-[22px] border border-stroke-subtle shadow-elevation-5'
                                        : 'rounded-xl shadow-elevation-4',
                                    className,
                                )}
                            >
                                <View className="flex-row items-start gap-3">
                                    <View className="min-w-0 flex-1 flex-row items-center gap-2">
                                        <RNText
                                            nativeID={titleId}
                                            testID={`${base}-title`}
                                            accessibilityRole="header"
                                            aria-level={2}
                                            className={cx(
                                                'min-w-0 shrink text-xl text-content-primary text-start',
                                                card
                                                    ? 'font-display font-bold tracking-tight'
                                                    : 'font-semibold',
                                            )}
                                        >
                                            {title}
                                        </RNText>
                                        {titleAside}
                                    </View>
                                    <IconButton
                                        testID={`${base}-close`}
                                        size="sm"
                                        label={t('common:action.close')}
                                        icon={<Icon name="close" />}
                                        onPress={onClose}
                                    />
                                </View>

                                <ScrollView
                                    testID={`${base}-body`}
                                    className="min-h-0 shrink"
                                    contentContainerClassName="flex-col gap-4"
                                >
                                    {descriptionNode}
                                    {children}
                                </ScrollView>

                                {actionsNode}
                            </View>
                        </Entrance>
                    </View>
                )}
            </View>
        </Modal>
    );
}

/** The confirmation's entrance: a fade, or — the desk's card — a 16px rise. */
function Entrance({ card, children }: { readonly card: boolean; readonly children: ReactNode }) {
    return card ? (
        <SlideIn edge="bottom" distance="medium" duration="slow">
            {children}
        </SlideIn>
    ) : (
        <FadeIn>{children}</FadeIn>
    );
}
