import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { layoutScale } from '../hooks/layout-scale.ts';
import type { AnchoredLayerProps } from './anchored-layer-shared.ts';

/**
 * Where an open anchored panel is mounted — web: on `document.body`, at the trigger's screen box.
 *
 * ## Why a panel cannot simply out-rank the page
 *
 * react-native-web renders most `View`s with `position: relative; z-index: 0`, and a positioned box
 * with a z-index *is* a stacking context. So every view is one, and a z-index only ever orders an
 * element against its siblings inside its parent. `Dropdown` used to raise its own container to
 * `z-tooltip` while open, which beat the siblings in the same row — and nothing else: the toolbar
 * the trigger sat in was still `z-index: 0`, and the table painted after it covered the panel. Every
 * dropdown on every page had the same ceiling, set by whichever ancestor it happened to be inside.
 * Scroll ports and `overflow-hidden` cards clipped it on top of that.
 *
 * Lifting the panel out of the tree is the fix that does not depend on the ancestors. A portal keeps
 * it in the React tree — context, density, i18n and synthetic events all still flow from the
 * trigger — while the DOM node sits on `body`, above everything the page draws.
 *
 * ## Placement
 *
 * Fixed, from the trigger's `getBoundingClientRect`: under it by default, above it when there is no
 * room below and there is room above. When it fits neither way it stays below (above only when
 * below is a sliver and above is roomier), capped to the room there, and scrolls inside — a fixed
 * panel is never reachable by scrolling the page. `start` hangs from the trigger's leading edge (left in LTR,
 * right in RTL) and `end` from its trailing edge, the same meaning `anchoredPanelClass` gives them in
 * place. It is re-placed on any scroll — captured, because the page scrolls inside the shell's
 * `ScrollView` rather than the window — on resize, and when the panel's own size changes.
 *
 * Theme and direction need nothing: both are set on `<html>`, which `body` sits inside.
 */

export const PANEL_IS_LIFTED = true;

/** The 4px gap between trigger and panel — `mt-1`, which the in-place panel uses. */
const GAP = 4;

/**
 * One above react-native-web's `Modal` (9999 in `ModalAnimation`), which `Dialog` and `Drawer` are
 * built on and which also mounts on `body`. At `z-tooltip` (500) a Select opened inside a dialog
 * listed its options under the dialog's backdrop, where none of them could be picked.
 */
const ABOVE_MODAL_Z_INDEX = 10000;

/** The gap a panel keeps from the viewport's top and bottom edges. */
const EDGE = 8;

/** Below this much room under the trigger, a panel that fits neither way opens above instead. */
const MIN_ROOM = 240;

interface Placement {
    readonly top: number;
    /** Set only when the panel fits neither below nor above; it then scrolls inside. */
    readonly maxHeight?: number | undefined;
    readonly left?: number;
    readonly right?: number;
    /** The anchor's width: a list is never narrower than the field it opens from. */
    readonly minWidth: number;
    readonly direction: 'ltr' | 'rtl';
}

interface ReactDomPortal {
    readonly createPortal: (children: ReactNode, container: Element) => ReactNode;
}

// `react-dom` is what react-native-web renders through, so it is always present on the web; its
// types are not installed, and this is the one function the package needs from it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createPortal } = require('react-dom') as ReactDomPortal;

export function AnchoredLayer({ anchorRef, align, children }: AnchoredLayerProps) {
    const layerRef = useRef<HTMLDivElement | null>(null);
    const [placement, setPlacement] = useState<Placement | null>(null);

    useLayoutEffect(() => {
        const place = () => {
            const anchor = anchorRef.current as HTMLElement | null;
            const layer = layerRef.current;
            if (anchor === null) return;

            const scale = layoutScale();
            const box = anchor.getBoundingClientRect();
            const rect = {
                top: box.top / scale,
                bottom: box.bottom / scale,
                left: box.left / scale,
                right: box.right / scale,
                width: box.width / scale,
            };
            // The root's own width stays in window pixels when the page is enlarged; the body's does not.
            const viewportWidth =
                scale === 1 ? document.documentElement.clientWidth : document.body.offsetWidth;
            const viewportHeight = window.innerHeight / scale;
            const direction = getComputedStyle(anchor).direction === 'rtl' ? 'rtl' : 'ltr';

            // `scrollHeight`, not `offsetHeight`: once a cap is set the box is only as tall as the
            // cap, and measuring that would make the next pass think the panel now fits.
            const height = layer?.scrollHeight ?? 0;
            const below = rect.bottom + GAP;
            const roomBelow = viewportHeight - below - EDGE;
            const roomAbove = rect.top - GAP - EDGE;

            let top = below;
            let maxHeight: number | undefined;
            if (height > roomBelow) {
                if (height <= roomAbove) {
                    top = rect.top - GAP - height;
                } else if (roomBelow < MIN_ROOM && roomAbove > roomBelow) {
                    // Fits neither way: stay below, where the eye expects it, unless below is a
                    // sliver and above has more; either way the panel scrolls inside.
                    maxHeight = roomAbove;
                    top = rect.top - GAP - roomAbove;
                } else {
                    maxHeight = Math.max(roomBelow, 0);
                }
            }

            // `start` is the leading edge: left in LTR, right in RTL.
            const fromLeft = (align === 'start') === (direction === 'ltr');
            setPlacement(
                fromLeft
                    ? { top, maxHeight, left: rect.left, minWidth: rect.width, direction }
                    : {
                          top,
                          maxHeight,
                          right: viewportWidth - rect.right,
                          minWidth: rect.width,
                          direction,
                      },
            );
        };

        place();
        window.addEventListener('scroll', place, true);
        window.addEventListener('resize', place);
        const observer =
            typeof ResizeObserver === 'undefined' || layerRef.current === null
                ? null
                : new ResizeObserver(place);
        if (observer !== null && layerRef.current !== null) observer.observe(layerRef.current);

        return () => {
            window.removeEventListener('scroll', place, true);
            window.removeEventListener('resize', place);
            observer?.disconnect();
        };
    }, [anchorRef, align]);

    if (typeof document === 'undefined') return <>{children}</>;

    return createPortal(
        <div
            ref={layerRef}
            dir={placement?.direction}
            className="fixed flex flex-col"
            style={{
                zIndex: ABOVE_MODAL_Z_INDEX,
                top: placement?.top ?? 0,
                maxHeight: placement?.maxHeight,
                overflowY: placement?.maxHeight === undefined ? undefined : 'auto',
                left: placement?.left,
                right: placement?.right,
                minWidth: placement?.minWidth,
                // Measured before it is shown, so the first frame is never at the page's corner.
                visibility: placement === null ? 'hidden' : 'visible',
            }}
        >
            {children}
        </div>,
        document.body,
    );
}
