import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';

import { Button } from '../actions/button.tsx';
import { Icon } from '../icons/icon.tsx';
import { cx } from '../internal/class-names.ts';
import type { TabItem } from './tabs.tsx';

export interface StepNavProps<T extends string = string> {
    /** The same items the page's `Tabs variant="pills"` draws, so a button names the step it opens. */
    readonly items: readonly TabItem<T>[];
    readonly value: T;
    readonly onChange: (value: T) => void;
    /**
     * The step row's `testID`. After a press the row is brought back into view — a new step is read
     * from its top, not from where the last one's foot was.
     */
    readonly trackTestID?: string | undefined;
    /** What Next does when it is more than a move: a first save, or a check that has to pass. */
    readonly next?:
        | {
              /** Reads "Save and next: …". */
              readonly saves?: boolean | undefined;
              /** In place of moving on; the page moves itself. */
              readonly onPress?: (() => void) | undefined;
              readonly loading?: boolean | undefined;
              readonly disabled?: boolean | undefined;
          }
        | undefined;
    readonly className?: string | undefined;
    /** `{testID}-back` and `{testID}-next` are the two buttons. */
    readonly testID: string;
}

/** The floating top bar and the page's own title row, which sit above the step row. */
const TRACK_CLEARANCE = 132;

/** On the frame after the press, once the new step is drawn. */
function returnToTrack(testID: string): void {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    requestAnimationFrame(() => {
        const track = document.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
        if (track === null) return;
        // Only when it is off screen; the margin keeps it, and the page's title above it, clear of
        // the top bar floating over the page. Optional: jsdom has no scrolling.
        if (track.getBoundingClientRect().top < TRACK_CLEARANCE) {
            track.style.scrollMarginTop = `${String(TRACK_CLEARANCE)}px`;
            track.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
        }
        // The first and last steps draw one button, so the one just pressed may be gone: the
        // keyboard carries on from the step it opened rather than from the top of the page.
        if (document.activeElement === null || document.activeElement === document.body) {
            track.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({
                preventScroll: true,
            });
        }
    });
}

/**
 * Back and Next under a stepped form — the way through it without going back up to the step row
 * (Next / Back canvas, option A, 2026-12-28).
 *
 * ```
 * ( ← Back )                                  ( Next: Production → )
 * ```
 *
 * On the page itself, straight after the form's last card: no bar, no card, no background. Back
 * keeps the start side and Next the end side on every step, so a second click never lands on the
 * other one. The first step has no Back; the last has no Next, because what finishes a form (Save,
 * Post, Publish) is in the page's header.
 *
 * Next moves on whatever is still missing: the step row's own count says so.
 */
export function StepNav<T extends string = string>({
    items,
    value,
    onChange,
    trackTestID,
    next,
    className,
    testID,
}: StepNavProps<T>) {
    const { t } = useTranslation();
    const index = items.findIndex((item) => item.value === value);
    const before = index > 0 ? items[index - 1] : undefined;
    const after = index >= 0 ? items[index + 1] : undefined;
    if (before === undefined && after === undefined) return null;

    const move = (target: TabItem<T>) => {
        onChange(target.value);
        if (trackTestID !== undefined) returnToTrack(trackTestID);
    };

    return (
        <View
            testID={testID}
            className={cx('flex-row flex-wrap items-center justify-between gap-3', className)}
        >
            {before === undefined ? null : (
                <Button
                    testID={`${testID}-back`}
                    variant="secondary"
                    size="lg"
                    label={t('designSystem:stepNav.back')}
                    iconStart={<Icon name="arrowBack" size="sm" />}
                    onPress={() => {
                        move(before);
                    }}
                />
            )}
            {after === undefined ? null : (
                <Button
                    testID={`${testID}-next`}
                    variant="next"
                    size="lg"
                    className="ms-auto"
                    label={t(
                        next?.saves === true
                            ? 'designSystem:stepNav.saveAndNext'
                            : 'designSystem:stepNav.next',
                        { step: after.label },
                    )}
                    iconEnd={<Icon name="arrowForward" size="sm" />}
                    loading={next?.loading ?? false}
                    disabled={next?.disabled ?? false}
                    onPress={
                        next?.onPress ??
                        (() => {
                            move(after);
                        })
                    }
                />
            )}
        </View>
    );
}
