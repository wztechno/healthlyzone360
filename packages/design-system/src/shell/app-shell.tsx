import { useEffect, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { useIsRtl } from '@healthy360/i18n';
import { useTranslation } from 'react-i18next';
import {
    Animated,
    Easing,
    Platform,
    Pressable,
    ScrollView,
    Text as RNText,
    View,
} from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import { IconButton } from '../actions/button.tsx';
import { Icon } from '../icons/icon.tsx';
import type { IconName } from '../icons/icon.tsx';
import { useBreakpoint } from '../hooks/use-breakpoint.ts';
import { ContentWidthProvider } from '../hooks/use-content-width.tsx';
import { AnimatedView } from '../internal/animated-view.ts';
import { cx } from '../internal/class-names.ts';
import { startAfterPaint } from '../motion/start-after-paint.ts';
import { useMotion } from '../motion/use-motion.ts';
import { Drawer } from '../overlays/drawer.tsx';
import { ShellDockHost, ShellTopbarHost } from './shell-dock.tsx';
import {
    RAIL_WIDTH,
    RowCount,
    SIDEBAR_TRANSITION_MS,
    SIDEBAR_WIDTH,
    WorkspaceSidebar,
} from './workspace-sidebar.tsx';

export const APP_SHELL_VARIANTS = [
    'public',
    'auth',
    'workspace',
    'rail',
    'kiosk',
    'driver',
    'marketplace',
    'consumer',
] as const;
export type AppShellVariant = (typeof APP_SHELL_VARIANTS)[number];

export interface NavigationItem {
    readonly key: string;
    readonly label: string;
    readonly icon?: IconName | undefined;
    readonly active?: boolean | undefined;
    /**
     * Heading this item sits under in the sidebar. Items sharing a group are drawn together under
     * one heading, in caller order; items with no group come first, unheaded. A workspace with
     * twenty destinations is a list nobody scans — "Workbench, Catalogue, Commercial, Operations"
     * is what turns it back into four short ones.
     *
     * Only the sidebar honours it. The drawer, the rail and the bottom tabs are too narrow or too
     * short for headings to buy anything.
     */
    readonly group?: string | undefined;
    /**
     * The module's glyph on the collapsed sidebar, where a group is drawn as one icon. The first
     * item in a group that carries one names it; without any, the group's first item's `icon`.
     */
    readonly groupIcon?: IconName | undefined;
    /**
     * A sub-heading inside the module's panel — "Workspaces", "Account". A label is drawn wherever
     * an item's section differs from the one before it; items without one draw no label.
     */
    readonly section?: string | undefined;
    /**
     * Trailing slot on the item row — a count badge for a queue destination. Honoured by the
     * sidebar and the drawer; the rail and the bottom tabs have no room for one.
     */
    readonly badge?: ReactNode | undefined;
    /**
     * A queue count — what is waiting on this page. The shell draws it itself as an amber pill on the
     * row, and the workspace rail adds a module's counts into one badge on its icon, so a waiting
     * page is visible while its module is shut. Zero and `undefined` draw nothing. Takes the place
     * of `badge` wherever both are given.
     */
    readonly count?: number | undefined;
    readonly onPress: () => void;
    readonly testID?: string | undefined;
}

export interface AppShellProps {
    readonly variant: AppShellVariant;
    readonly children: ReactNode;
    readonly title?: string | undefined;
    /**
     * Already filtered by the caller. The shell renders what it is given — permission filtering is
     * the application's job, and a shell that could hide items would be a second, weaker guard.
     */
    readonly navigation?: readonly NavigationItem[] | undefined;
    /**
     * The area switcher, drawn as the bottom tab bar under the page on `workspace`, `rail` and
     * `kiosk` — every admin page keeps it in the same place, apart from the area's own rail. On a
     * two-pane workspace it runs under the content column only; the rail keeps the full height.
     * `driver` and `consumer` draw `navigation` in that bar instead and ignore this.
     */
    readonly bottomNavigation?: readonly NavigationItem[] | undefined;
    /** Leading topbar slot — brand, back control. */
    readonly topbarStart?: ReactNode | undefined;
    /**
     * Replaces the top bar's title text — a breadcrumb trail that already names the page. Omit, or
     * pass `undefined` on a page the trail has nothing to say about, and `title` is drawn instead.
     * Not used by the `marketplace` bar, which draws no title.
     */
    readonly topbarTitle?: ReactNode | undefined;
    /**
     * The workspace bar's search, drawn after the title. With it the title keeps its own width and
     * a spacer pushes `topbarEnd` to the inline end; without it the title takes the spare width.
     */
    readonly topbarSearch?: ReactNode | undefined;
    /** Trailing topbar slot — locale switch, avatar, sign out. */
    readonly topbarEnd?: ReactNode | undefined;
    /** Full-width strip above everything: offline indicator, mock-data banner. */
    readonly banner?: ReactNode | undefined;
    readonly footer?: ReactNode | undefined;
    /**
     * Sidebar width in pixels. Applied as a style so the default `w-[260px]`/`w-[88px]` classes —
     * and the suites that assert them — stay exactly as they are when this is not passed.
     */
    readonly sidebarWidth?: number | undefined;
    /** Absolute-fill layer behind the sidebar's content — drawn over the sidebar's flat fill. */
    readonly sidebarBackground?: ReactNode | undefined;
    /** Above the sidebar's navigation — a brand block. Sidebar only; the drawer has a title bar. */
    readonly sidebarStart?: ReactNode | undefined;
    /** `sidebarStart` for the collapsed sidebar — a brand mark without the wordmark. */
    readonly sidebarStartCollapsed?: ReactNode | undefined;
    /** `sidebarEnd` for the collapsed sidebar — the same control as an icon. */
    readonly sidebarEndCollapsed?: ReactNode | undefined;
    /**
     * The foot of the workspace's sidebar, under the modules — the account (`RailAccount`). Below
     * `lg` there is no sidebar, and the caller keeps it in the top bar.
     */
    readonly railEnd?: ReactNode | undefined;
    /**
     * Pinned at the bottom of the sidebar — a sign-out control. Sidebar only: the drawer is a
     * white overlay with its own title bar. Below `lg`
     * the caller keeps such a control in the top bar instead.
     */
    readonly sidebarEnd?: ReactNode | undefined;
    /**
     * `auth` variant only: a brand panel beside the card from `lg` up — the split-panel auth
     * opening. Dropped below `lg`, where the centred card keeps the whole width.
     */
    readonly authAside?: ReactNode | undefined;
    readonly contentClassName?: string | undefined;
    /**
     * Where the application is — the route's pathname. The shell does not route, so it cannot see
     * a navigation on its own; told the path, it closes an open navigation drawer when the path
     * changes. Without it, browser Back on a phone navigated *underneath* the open drawer, and the
     * person found the menu still covering a page they had not chosen (CHROME-15).
     */
    readonly pathname?: string | undefined;
    /**
     * The content scroll port — the one `ScrollView` every page under this shell scrolls in. The
     * web document never scrolls (`body` is `overflow: hidden`), so this is the only handle there
     * is on where a reader is. A chrome that keeps each page's place across navigation — the
     * marketplace's, which puts a new page at the top and a page returned to where it was left —
     * holds the ref to move it and reads the three events below to know where it stands.
     *
     * Every variant with a content port forwards it; `auth` does not, because its card is not a
     * page anybody returns to part-way down.
     */
    readonly contentRef?: Ref<ScrollView> | undefined;
    /**
     * Scroll events from the content port, throttled to one per `CONTENT_SCROLL_THROTTLE_MS` while
     * the reader scrolls, plus one when they stop.
     */
    readonly onContentScroll?:
        ((event: NativeSyntheticEvent<NativeScrollEvent>) => void) | undefined;
    /** The content port's content height changed — the page underneath grew or shrank. */
    readonly onContentSizeChange?: ((width: number, height: number) => void) | undefined;
    /** The content port itself was laid out — its own height is the reader's viewport. */
    readonly onContentLayout?: ((event: LayoutChangeEvent) => void) | undefined;
    readonly testID?: string | undefined;
}

/**
 * How often the content port reports a scroll while the reader is scrolling. Remembering a position
 * needs nothing finer than a tenth of a second, and on the web React Native Web reports the resting
 * position once more when scrolling stops, so the last place is never lost to the throttle.
 */
export const CONTENT_SCROLL_THROTTLE_MS = 100;

/**
 * Application shell.
 *
 * One component, six chromes, because "which chrome" is a *routing* decision (which area am I in?)
 * crossed with a *viewport* decision (is there room for a sidebar?), and putting that crossing in
 * one place is the only way the answer stays consistent.
 *
 * | variant       | chrome                                                                |
 * | ------------- | --------------------------------------------------------------------- |
 * | `public`      | top bar, centred content, no navigation                               |
 * | `auth`        | no navigation at all — a centred card on a sunken background          |
 * | `workspace`   | `WorkspaceSidebar` at `lg`+; below that a top bar with a drawer       |
 * | `rail`        | permanent narrow icon rail — tablets, where a full sidebar is greedy  |
 * | `kiosk`       | bare: no chrome whatsoever (POS/KDS hardware)                         |
 * | `driver`      | bottom tab bar, thumb-reachable                                       |
 * | `marketplace` | public site chrome: brand, horizontal nav at `md`+, menu below, footer |
 * | `consumer`    | signed-in customer: sidebar at `lg`+, bottom tabs below               |
 *
 * Every variant that has to choose between two navigation shapes *switches* rather than rendering
 * both and hiding one with a responsive class. Hidden navigation is still in the accessibility tree
 * and still in the tab order, which axe reports and which strands keyboard users in an invisible
 * menu.
 *
 * The two Phase 2 variants differ from `workspace` in what the viewport buys. A marketplace is a
 * *reading* surface: its navigation belongs in the top bar where it costs no width, and it needs a
 * footer, which no workspace does. A consumer app is a *task* surface: below `lg` its destinations
 * belong under the thumb, which is the same bottom bar the `driver` variant uses — and it is
 * literally the same code, so the two cannot drift.
 */
export function AppShell(props: AppShellProps) {
    /*
     * The bar a page docks to the content column's bottom edge (`ShellDock`) — the multi-step
     * form's Previous / Next. Held in this thin wrapper so the layout below re-renders to draw it
     * while the page element it was handed as `children` stays the same one.
     */
    const [dock, setDock] = useState<ReactNode>(null);
    // A page that draws its own top asks for the bar to go (`HideShellTopbar`). The shop only.
    const [topbarHidden, setTopbarHidden] = useState(false);

    return (
        <ShellDockHost value={setDock}>
            <ShellTopbarHost value={setTopbarHidden}>
                <AppShellLayout {...props} dock={dock} topbarHidden={topbarHidden} />
            </ShellTopbarHost>
        </ShellDockHost>
    );
}

function AppShellLayout({
    dock,
    topbarHidden,
    variant,
    children,
    title,
    navigation = [],
    bottomNavigation = [],
    topbarStart,
    topbarTitle,
    topbarSearch,
    topbarEnd,
    banner,
    footer,
    sidebarWidth,
    sidebarBackground,
    sidebarStart,
    sidebarEnd,
    sidebarStartCollapsed,
    sidebarEndCollapsed,
    railEnd,
    authAside,
    contentClassName,
    pathname,
    contentRef,
    onContentScroll,
    onContentSizeChange,
    onContentLayout,
    testID,
}: AppShellProps & { readonly dock: ReactNode; readonly topbarHidden: boolean }) {
    const { t } = useTranslation();
    const { atLeast, width: windowWidth } = useBreakpoint();
    const [drawerOpen, setDrawerOpen] = useState(false);
    /*
     * A change of path closes the drawer (CHROME-15). Adjusted during render rather than in an
     * effect, so the new page never paints one frame with the old menu still over it. A press on a
     * destination already closed it; this catches what no press inside the shell sees — browser
     * Back and Forward, a link inside the page, a redirect.
     */
    const [drawerPathname, setDrawerPathname] = useState(pathname);
    if (drawerPathname !== pathname) {
        setDrawerPathname(pathname);
        setDrawerOpen(false);
    }
    /**
     * Spread onto every variant's content port: one place decides what a caller is handed, so the
     * marketplace's and a workspace's ports can never differ in what they report.
     */
    const contentPort = {
        ref: contentRef,
        onScroll: onContentScroll,
        scrollEventThrottle: onContentScroll === undefined ? undefined : CONTENT_SCROLL_THROTTLE_MS,
        onContentSizeChange,
        onLayout: onContentLayout,
    };
    /**
     * The workspace's sidebar, shrunk to its icons by the top bar's hamburger. Held here, in the
     * shell, so it survives navigation: a layout keeps one shell mounted across every route under it.
     *
     * It opens on the reader's last choice when there is one, and otherwise on the window: labelled
     * where there is room for it, icons on a laptop, where its width is a fifth of the page.
     */
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
        const stored = readPersistedSidebar();
        return stored === null ? windowWidth < SIDEBAR_OPEN_MIN_WIDTH : stored === 'shut';
    });
    const wideEnoughForSidebar = atLeast('lg');
    const twoPane = variant === 'workspace' && wideEnoughForSidebar && navigation.length > 0;
    const workspaceSidebarWidth = sidebarWidth ?? SIDEBAR_WIDTH;
    /*
     * What the page loses to the chrome, for `useContentWidth`. It follows the sidebar's target
     * state, so a page re-lays itself the moment the hamburger is pressed rather than after the
     * slide. The `rail` variant's tablet strip is left out: no desk page renders under it.
     */
    const contentInset = {
        chrome: twoPane ? (sidebarCollapsed ? RAIL_WIDTH : workspaceSidebarWidth) : 0,
        padding: twoPane ? 12 : wideEnoughForSidebar ? CONTENT_PADDING_LG : CONTENT_PADDING,
    };

    const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(
        () => () => {
            if (settleTimer.current !== null) clearTimeout(settleTimer.current);
        },
        [],
    );
    /** The reader's own choice — remembered. */
    const toggleSidebar = () => {
        const next = !sidebarCollapsed;
        setSidebarCollapsed(next);
        persistSidebar(next ? 'shut' : 'open');
        if (settleTimer.current !== null) clearTimeout(settleTimer.current);
        // Lists that fit their columns to the port measure on `resize`. The port changed width with
        // the sidebar but the window did not, so they are told once the slide has settled.
        settleTimer.current = setTimeout(() => {
            if (Platform.OS === 'web' && typeof window !== 'undefined') {
                window.dispatchEvent(new Event('resize'));
            }
        }, SIDEBAR_TRANSITION_MS + 20);
    };

    const activeKey = navigation.find((item) => item.active === true)?.key;

    // One bottom bar, shared by `driver` and `consumer` (their `navigation`) and by the admin
    // variants (their `bottomNavigation`). Extracted rather than duplicated so they can never drift
    // into two subtly different tab semantics.
    //
    // Two elements, not one: the bar is a navigation landmark *and* the row of tabs is a tablist.
    // They cannot be the same element — `role` and `accessibilityRole` on one `View` do not compose,
    // the DOM keeps whichever wins, and the loser takes the other with it. When `navigation` won,
    // every `role="tab"` below sat with no `tablist` ancestor, which is an axe-critical
    // `aria-required-parent` finding on every phone-width screen in the consumer area.
    const renderTabBar = (items: readonly NavigationItem[]) => (
        <View
            role="navigation"
            aria-label={t('designSystem:shell.primaryNavigation')}
            className="border-t border-stroke-subtle bg-surface-raised"
        >
            <View
                testID={testID === undefined ? undefined : `${testID}-tabs`}
                role="tablist"
                accessibilityRole="tablist"
                aria-label={t('designSystem:shell.primaryNavigation')}
                className="flex-row"
            >
                {items.map((item) => (
                    <Pressable
                        key={item.key}
                        testID={item.testID}
                        role="tab"
                        accessibilityRole="tab"
                        accessibilityLabel={item.label}
                        accessibilityState={{ selected: item.active === true }}
                        aria-selected={item.active === true}
                        focusable
                        onPress={item.onPress}
                        className="min-h-touch flex-1 items-center justify-center gap-0.5 py-2"
                    >
                        {item.icon === undefined ? null : (
                            <Icon
                                name={item.icon}
                                className={
                                    item.active === true
                                        ? 'text-content-on-brand-subtle'
                                        : 'text-content-secondary'
                                }
                            />
                        )}
                        <RNText
                            className={cx(
                                'text-xs',
                                item.active === true
                                    ? 'text-content-on-brand-subtle font-medium'
                                    : 'text-content-secondary',
                            )}
                        >
                            {item.label}
                        </RNText>
                    </Pressable>
                ))}
            </View>
        </View>
    );

    const tabBar = renderTabBar(navigation);
    /** The admin variants' area switcher — nothing when the caller passes none. */
    const bottomBar = bottomNavigation.length === 0 ? null : renderTabBar(bottomNavigation);

    /*
     * The kiosk and driver variants draw no chrome around the page, but the page still scrolls
     * (HA-25). The web document never scrolls — `body` is `overflow: hidden` and every variant's
     * own scroll port does it — so a board with more tickets than the wall, or a run sheet with
     * more runs than the phone, was cut off under the bottom bar with no way to reach the rest.
     * `flex-grow` keeps a short page filling the screen, as the plain `View` did.
     */
    if (variant === 'kiosk') {
        return (
            <View testID={testID} className="flex-1 bg-surface-base">
                {banner}
                <ScrollView
                    {...contentPort}
                    testID={testID === undefined ? undefined : `${testID}-content`}
                    className="flex-1"
                    contentContainerClassName={cx('flex-grow', contentClassName)}
                >
                    {children}
                </ScrollView>
                {bottomBar}
            </View>
        );
    }

    if (variant === 'auth') {
        return (
            <View testID={testID} className="flex-1 bg-surface-sunken">
                {banner}
                <View className="flex-1 flex-row">
                    {authAside !== undefined && wideEnoughForSidebar ? (
                        <View
                            testID={testID === undefined ? undefined : `${testID}-aside`}
                            className="w-[440px] shrink-0 overflow-hidden"
                        >
                            {authAside}
                        </View>
                    ) : null}
                    <ScrollView contentContainerClassName="flex-grow items-center justify-center p-4">
                        <View
                            testID={testID === undefined ? undefined : `${testID}-card`}
                            role="main"
                            className={cx(
                                'w-full max-w-[440px] flex-col gap-6 rounded-xl bg-surface-base p-6 shadow-elevation-2',
                                contentClassName,
                            )}
                        >
                            {title === undefined ? null : (
                                <RNText
                                    accessibilityRole="header"
                                    aria-level={1}
                                    className="text-2xl font-semibold text-content-primary text-start"
                                >
                                    {title}
                                </RNText>
                            )}
                            {children}
                        </View>
                        {footer}
                    </ScrollView>
                </View>
            </View>
        );
    }

    if (variant === 'driver') {
        return (
            <View testID={testID} className="flex-1 bg-surface-base">
                {banner}
                <ScrollView
                    {...contentPort}
                    testID={testID === undefined ? undefined : `${testID}-content`}
                    role="main"
                    className="flex-1"
                    contentContainerClassName={cx('flex-grow', contentClassName)}
                >
                    {children}
                </ScrollView>
                {tabBar}
            </View>
        );
    }

    /** The docked bar, on the content column's bottom edge and outside its scroll port. */
    const dockBar =
        dock === null ? null : (
            <View testID={testID === undefined ? undefined : `${testID}-dock`}>{dock}</View>
        );

    /*
     * The staff desks' bar floats: a 60px pill with a 12px gutter from the window and the sidebar, as
     * the admin frame boards draw it. The customer variants keep the flat bar under a hairline.
     */
    const floatingBar = variant === 'workspace' || variant === 'rail';
    const titleWide = topbarSearch === undefined;
    const topBarRow = (
        <>
            {variant === 'workspace' && !wideEnoughForSidebar && navigation.length > 0 ? (
                <IconButton
                    testID={testID === undefined ? undefined : `${testID}-menu`}
                    label={t('designSystem:shell.openNavigation')}
                    icon={<Icon name="menu" />}
                    onPress={() => {
                        setDrawerOpen(true);
                    }}
                />
            ) : null}
            {twoPane ? (
                <IconButton
                    testID={testID === undefined ? undefined : `${testID}-sidebar-toggle`}
                    size="sm"
                    variant="quiet"
                    round
                    label={
                        sidebarCollapsed
                            ? t('designSystem:shell.showNavigation')
                            : t('designSystem:shell.hideNavigation')
                    }
                    aria-expanded={!sidebarCollapsed}
                    icon={<Icon name="menu" size="lg" className="text-content-primary" />}
                    onPress={toggleSidebar}
                />
            ) : null}
            {topbarStart}
            {topbarTitle === undefined ? (
                <RNText
                    testID={testID === undefined ? undefined : `${testID}-title`}
                    accessibilityRole="header"
                    aria-level={1}
                    numberOfLines={1}
                    className={cx(
                        'text-base font-semibold text-content-primary text-start',
                        titleWide ? 'flex-1' : 'min-w-0 shrink ps-2',
                    )}
                >
                    {title ?? t('common:app.name')}
                </RNText>
            ) : (
                // `flex-1` when nothing follows: the trail's column pushes the trailing controls to
                // the inline end, and `min-w-0` lets a long trail wrap rather than shove them off.
                <View
                    className={cx('min-w-0 flex-row items-center', titleWide ? 'flex-1' : 'shrink')}
                >
                    {topbarTitle}
                </View>
            )}
            {/*
             * The search and the room after it are one column, so the search gets all the slack. It
             * used to share it half-and-half with a spacer, and a long trail left it a sliver.
             */}
            {titleWide ? null : (
                <View className="min-w-0 flex-1 flex-row items-center">{topbarSearch}</View>
            )}
            {topbarEnd}
        </>
    );
    const topBar = floatingBar ? (
        <View
            testID={testID === undefined ? undefined : `${testID}-topbar`}
            role="banner"
            // Raised above the page it heads: on the web every View is its own stacking context, so
            // a panel dropped from the bar — the top bar's Continue list — was painted under the page.
            className="z-raised px-3 pt-3"
        >
            <View
                testID={testID === undefined ? undefined : `${testID}-topbar-pill`}
                className="min-h-[60px] flex-row items-center gap-2 rounded-2xl border border-stroke-subtle bg-surface-raised py-1.5 pe-2.5 ps-2 shadow-elevation-bar md:rounded-full"
            >
                {topBarRow}
            </View>
        </View>
    ) : (
        <View
            testID={testID === undefined ? undefined : `${testID}-topbar`}
            role="banner"
            className="z-raised flex-row items-center gap-3 border-b border-stroke-subtle bg-surface-raised px-4 py-2 shadow-elevation-1"
        >
            {topBarRow}
        </View>
    );

    /**
     * The navigation list, in one of two tones.
     *
     * `sidebar` is the `rail` and `consumer` variants' column (`surface-sidebar`): `on-sidebar` item
     * text, `on-sidebar-muted` headings and icons, and the active item a `surface-sidebar-active`
     * pill. `surface` is the drawer, a white overlay with its own title bar, where the active item
     * takes the subtle green. Every pair is gated in `colour.test.ts`. The workspace's own sidebar
     * is `WorkspaceSidebar`.
     */
    const navigationList = (compact: boolean, tone: 'sidebar' | 'surface' = 'surface') => {
        const onSidebar = tone === 'sidebar';
        const renderItem = (item: NavigationItem) => (
            <Pressable
                key={item.key}
                testID={item.testID}
                role="link"
                accessibilityRole="link"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: item.active === true }}
                aria-current={item.active === true ? 'page' : undefined}
                focusable
                onPress={() => {
                    setDrawerOpen(false);
                    item.onPress();
                }}
                className={cx(
                    'min-h-touch flex-row items-center gap-2 rounded-lg px-3 py-2',
                    compact ? 'justify-center' : null,
                    item.active !== true
                        ? 'bg-transparent'
                        : onSidebar
                          ? 'bg-surface-sidebar-active'
                          : 'bg-surface-brand-subtle',
                )}
            >
                {/*
                 * The item's own icon only on the compact rail, where it is the whole item. With
                 * labels, every destination takes the same bullet: the module heading above names
                 * the group, so a distinct glyph per item was a second thing to read.
                 */}
                {compact && item.icon === undefined ? null : (
                    <Icon
                        name={compact && item.icon !== undefined ? item.icon : 'dot'}
                        {...(compact ? {} : { size: 'sm' as const })}
                        className={
                            item.active === true
                                ? onSidebar
                                    ? 'text-content-on-sidebar-active'
                                    : 'text-content-on-brand-subtle'
                                : onSidebar
                                  ? 'text-content-on-sidebar-muted'
                                  : 'text-content-secondary'
                        }
                    />
                )}
                {compact ? null : (
                    <RNText
                        numberOfLines={1}
                        className={cx(
                            'flex-1 text-sm text-start',
                            item.active === true
                                ? onSidebar
                                    ? 'text-content-on-sidebar-active font-bold'
                                    : 'text-content-on-brand-subtle font-medium'
                                : onSidebar
                                  ? 'text-content-on-sidebar font-medium'
                                  : 'text-content-primary',
                        )}
                    >
                        {item.label}
                    </RNText>
                )}
                {compact ? null : <RowCount item={item} />}
            </Pressable>
        );

        /** A run of items, with a section label wherever an item's section changes. */
        const withSections = (members: readonly NavigationItem[]) =>
            members.flatMap((item, index) => {
                const opensSection =
                    item.section !== undefined && item.section !== members[index - 1]?.section;
                return opensSection
                    ? [
                          <RNText
                              key={`section-${item.section ?? ''}`}
                              accessibilityRole="header"
                              aria-level={3}
                              className={cx(
                                  // A step under the module heading: the module names the panel,
                                  // this names a run of pages inside it.
                                  'px-3 pb-1 pt-2 text-xs font-semibold text-start',
                                  onSidebar
                                      ? 'text-content-on-sidebar-muted'
                                      : 'text-content-secondary',
                              )}
                          >
                              {item.section}
                          </RNText>,
                          renderItem(item),
                      ]
                    : [renderItem(item)];
            });

        // Grouped by first appearance rather than by sorting, so the caller's order survives and a
        // group split across the table stays split rather than being silently reassembled.
        const ungrouped = navigation.filter((item) => item.group === undefined);
        const groups: string[] = [];
        for (const item of navigation) {
            if (item.group !== undefined && !groups.includes(item.group)) groups.push(item.group);
        }
        const showGroups = !compact && groups.length > 0;

        return (
            <View
                testID={testID === undefined ? undefined : `${testID}-navigation`}
                role="navigation"
                aria-label={t('designSystem:shell.primaryNavigation')}
                className="flex-col gap-1 p-2"
            >
                {(showGroups ? ungrouped : navigation).map(renderItem)}
                {!showGroups
                    ? null
                    : groups.map((group) => (
                          <View key={group} className="flex-col gap-1">
                              <RNText
                                  testID={
                                      testID === undefined
                                          ? undefined
                                          : `${testID}-navigation-group-${group}`
                                  }
                                  // A heading, not a label: it names the section that follows, and
                                  // a screen reader should be able to jump between them.
                                  accessibilityRole="header"
                                  aria-level={2}
                                  className={cx(
                                      // Sentence case, a step *above* the items it heads (`text-base`
                                      // bold over their `text-sm`), so a module reads as the parent
                                      // of the destinations under it. It was `uppercase
                                      // tracking-widest`, one of the five shapes this product used to
                                      // draw a demoted label in; size and weight carry it now.
                                      'px-3 pb-1 pt-3 text-base font-bold text-start',
                                      onSidebar
                                          ? 'text-content-on-sidebar-muted'
                                          : 'text-content-secondary',
                                  )}
                              >
                                  {group}
                              </RNText>
                              {withSections(navigation.filter((item) => item.group === group))}
                          </View>
                      ))}
            </View>
        );
    };

    /** The `rail` and `consumer` variants' permanent column. */
    const sidebar = (
        <View
            testID={testID === undefined ? undefined : `${testID}-sidebar`}
            className={cx(
                // The fill is the edge: a green panel against the page needs no hairline as well.
                'h-full flex-col overflow-hidden bg-surface-sidebar',
                variant === 'rail' ? 'w-[88px]' : 'w-[260px]',
            )}
            style={sidebarWidth === undefined ? undefined : { width: sidebarWidth }}
        >
            {sidebarBackground === undefined ? null : (
                <View className="absolute inset-0" pointerEvents="none">
                    {sidebarBackground}
                </View>
            )}
            {sidebarStart}
            <ScrollView
                testID={testID === undefined ? undefined : `${testID}-sidebar-scroll`}
                className="flex-1"
            >
                {navigationList(variant === 'rail', 'sidebar')}
            </ScrollView>
            {sidebarEnd}
        </View>
    );

    const navigationDrawer = (
        <Drawer
            testID={testID === undefined ? undefined : `${testID}-drawer`}
            open={drawerOpen}
            onClose={() => {
                setDrawerOpen(false);
            }}
            title={t('designSystem:shell.primaryNavigation')}
        >
            {navigationList(false)}
        </Drawer>
    );

    if (variant === 'marketplace') {
        // A marketing surface earns its navigation a top bar rather than a sidebar: horizontal
        // space is what the content wants back, and `md` is where a row of destinations still fits
        // beside the brand. Below that it is the same drawer every other variant collapses to.
        const wideEnoughForTopNav = atLeast('md');
        const showTopNav = wideEnoughForTopNav && navigation.length > 0;

        return (
            <View testID={testID} className="flex-1 bg-surface-base">
                {banner}

                {topbarHidden ? null : (
                    <View
                        testID={testID === undefined ? undefined : `${testID}-topbar`}
                        role="banner"
                        /*
                         * The accepted shop design floats the bar: a raised card with a gap from the
                         * window's edges and fully rounded ends, rather than a hairline across the top
                         * of the document. This outer box is only the gap; the card is the row inside.
                         */
                        className="z-raised bg-surface-base px-3 pb-2 pt-2.5 md:px-6 md:pt-4 lg:px-8"
                    >
                        <MarketplaceBarEntrance replayKey={activeKey}>
                            {/*
                             * The card: exactly 68px tall from `md` (at least 56px on a phone), 1312px at most, its contents
                             * inset 12px at the start and 10px at the end. `rounded-3xl` below `lg`, where a
                             * long Arabic row may still wrap onto a second line and a pill would pinch it;
                             * fully round from `lg`, where it fits.
                             *
                             * The gap is 16px from `md` to `lg`: at 768px the destinations and the
                             * signed-in controls fit on one line only without the wider gap.
                             */}
                            {/*
                             * A phone's bar is the accepted phone boards': a 56px pill, the page's
                             * own start (the brand, or where it delivers), the switches and the
                             * basket, and the menu button last.
                             */}
                            <View className="mx-auto h-14 w-full max-w-[1312px] 2xl:max-w-[1520px] flex-row items-center gap-1 rounded-full border border-stroke-subtle bg-surface-raised pe-1.5 ps-2 shadow-elevation-bar md:h-[68px] md:gap-3 md:rounded-3xl md:pe-2.5 md:ps-3 lg:gap-[18px] lg:rounded-full">
                                {topbarStart}

                                {/*
                                 * No title in this bar, unlike every other variant.
                                 *
                                 * It was rendering a tagline as `aria-level={1}` beside the wordmark — but
                                 * every screen under this shell opens with a `PageHero` that renders its own
                                 * level-1 heading, so each marketplace page shipped *two* h1s, and the first
                                 * one named the product rather than the page. A screen-reader user landing on
                                 * the meals catalogue heard the tagline before the word "Meals".
                                 *
                                 * The brand mark in `topbarStart` is a link to home and carries its own
                                 * accessible name, so nothing is lost by dropping the text: the banner
                                 * landmark is still a banner, and the page's heading is now the page's own.
                                 */}

                                {/*
                                 * The destinations take the middle of the bar, centred between the brand and
                                 * the trailing controls. `web:xl:min-w-max` keeps them on one line from `xl`;
                                 * below that there is not always room, and wrapping is what keeps the bar
                                 * inside the window.
                                 */}
                                <View className="flex-1 flex-row items-center justify-center web:xl:min-w-max">
                                    {showTopNav ? (
                                        <View
                                            testID={
                                                testID === undefined
                                                    ? undefined
                                                    : `${testID}-navigation`
                                            }
                                            role="navigation"
                                            aria-label={t('designSystem:shell.primaryNavigation')}
                                            // `shrink` is load-bearing: react-native-web gives every View
                                            // flex-shrink: 0, so without it the row renders at max-content
                                            // width and overflows the document at 768-1023px instead of
                                            // wrapping (flex-wrap only engages once the box can be narrowed).
                                            //
                                            // The destinations sit in a sunken track, and the active one is a
                                            // filled pill inside it — the accepted design's segmented look.
                                            className="shrink flex-row flex-wrap items-center gap-0.5 rounded-3xl bg-surface-base p-1 lg:rounded-full"
                                        >
                                            <MarketplaceNavItems
                                                navigation={navigation}
                                                pillTestID={
                                                    testID === undefined
                                                        ? undefined
                                                        : `${testID}-nav-active-bar`
                                                }
                                            />
                                        </View>
                                    ) : null}
                                </View>

                                {topbarEnd}
                                {!wideEnoughForTopNav && navigation.length > 0 ? (
                                    <IconButton
                                        testID={testID === undefined ? undefined : `${testID}-menu`}
                                        label={t('designSystem:shell.openNavigation')}
                                        icon={<Icon name="menu" />}
                                        onPress={() => {
                                            setDrawerOpen(true);
                                        }}
                                    />
                                ) : null}
                            </View>
                        </MarketplaceBarEntrance>
                    </View>
                )}

                <ScrollView
                    {...contentPort}
                    testID={testID === undefined ? undefined : `${testID}-content`}
                    role="main"
                    className="flex-1"
                    // A measure, not a stretch, with one wider step on a large monitor (`2xl`), where
                    // the whole shop is also drawn bigger (`global.css`). Past ~1150px a catalogue row grows to five and six
                    // cards and the eye loses the start of the next line; the gutters are wider
                    // here than in a workspace because there is no sidebar taking the same space.
                    contentContainerClassName={cx(
                        'flex-grow gap-4 p-4 md:px-10 md:pt-8 lg:px-11',
                        contentClassName,
                    )}
                >
                    {/*
                     * `self-stretch` then capped, not `self-center`. `align-self: center` makes
                     * the box shrink to its own content in the cross axis, which collapsed the
                     * whole catalogue column to 237px and stacked a forty-card grid one card
                     * wide. Stretch fills the container, `max-w` caps it, and the auto inline
                     * margins centre what is left over.
                     *
                     * `w-full` is what keeps that stretch honest below the cap. React Native
                     * defaults `flexShrink` to 0, so without an explicit width this box takes its
                     * own max-content size whenever that exceeds the space available — 405px
                     * against a 343px content box on a 375px phone — and since `body` sets
                     * `overflow-x: hidden`, the excess is not scrollable but simply cut off. Every
                     * page in the shell lost its right edge on any viewport under ~437px.
                     * `width: 100%` resolves against the parent's content box, so the box now
                     * tracks the space it is given and `max-w` still caps it on wide screens.
                     */}
                    <View className="mx-auto w-full max-w-[1184px] flex-col gap-4 self-stretch 2xl:max-w-[1400px]">
                        {children}
                    </View>
                    {footer === undefined ? null : (
                        <View
                            testID={testID === undefined ? undefined : `${testID}-footer`}
                            role="contentinfo"
                            // The accepted shop design ends every page in a rounded panel on the
                            // header's 1312px measure, inset from the window like the header, rather
                            // than a line of small print or a band bleeding to both edges. The panel
                            // itself is the caller's `footer`.
                            className="mx-auto mt-10 w-full max-w-[1312px] self-stretch 2xl:max-w-[1520px]"
                        >
                            {footer}
                        </View>
                    )}
                </ScrollView>
                {dockBar}

                {!wideEnoughForTopNav && navigation.length > 0 ? navigationDrawer : null}
            </View>
        );
    }

    if (variant === 'consumer') {
        const showSidebar = wideEnoughForSidebar && navigation.length > 0;
        const showTabs = !wideEnoughForSidebar && navigation.length > 0;

        return (
            <View testID={testID} className="flex-1 bg-surface-base">
                {banner}
                {topBar}

                <View className="flex-1 flex-row">
                    {showSidebar ? sidebar : null}

                    <ScrollView
                        {...contentPort}
                        testID={testID === undefined ? undefined : `${testID}-content`}
                        role="main"
                        className="flex-1"
                        contentContainerClassName={cx(
                            'flex-grow gap-4 p-4 lg:p-7',
                            contentClassName,
                        )}
                    >
                        {children}
                        {footer}
                    </ScrollView>
                </View>

                {dockBar}
                {showTabs ? tabBar : null}
            </View>
        );
    }

    if (twoPane) {
        const foot = (
            <>
                {railEnd === undefined ? null : (
                    <View
                        testID={testID === undefined ? undefined : `${testID}-rail-end`}
                        className="border-t border-content-on-sidebar/15 p-3"
                    >
                        {railEnd}
                    </View>
                )}
                {sidebarCollapsed ? sidebarEndCollapsed : sidebarEnd}
            </>
        );

        return (
            <View testID={testID} className="flex-1 flex-row bg-surface-base">
                <WorkspaceSidebar
                    testID={testID}
                    navigation={navigation}
                    collapsed={sidebarCollapsed}
                    width={workspaceSidebarWidth}
                    background={sidebarBackground}
                    start={sidebarStart}
                    startCollapsed={sidebarStartCollapsed}
                    end={foot}
                />

                <View className="min-w-0 flex-1 flex-col">
                    {banner}
                    {topBar}
                    <ScrollView
                        {...contentPort}
                        testID={testID === undefined ? undefined : `${testID}-content`}
                        role="main"
                        // Room for the scrollbar is always kept, so a page that grows past the fold keeps the width
                        // it measured: the order desk menu cuts its tiles from that width.
                        className="flex-1 web:[scrollbar-gutter:stable]"
                        contentContainerClassName={cx(
                            'flex-grow gap-4 p-4 lg:px-3 lg:pb-7 lg:pt-[18px]',
                            contentClassName,
                        )}
                    >
                        <ContentWidthProvider value={contentInset}>{children}</ContentWidthProvider>
                        {footer}
                    </ScrollView>
                    {dockBar}
                    {bottomBar}
                </View>
            </View>
        );
    }

    const sidebarVisible = navigation.length > 0 && variant === 'rail';

    return (
        <View testID={testID} className="flex-1 bg-surface-base">
            {banner}
            {topBar}

            <View className="flex-1 flex-row">
                {sidebarVisible ? sidebar : null}

                <ScrollView
                    {...contentPort}
                    testID={testID === undefined ? undefined : `${testID}-content`}
                    role="main"
                    className="flex-1"
                    contentContainerClassName={cx('flex-grow gap-4 p-4 lg:p-7', contentClassName)}
                >
                    <ContentWidthProvider value={contentInset}>{children}</ContentWidthProvider>
                    {footer}
                </ScrollView>
            </View>

            {dockBar}
            {bottomBar}

            {variant === 'workspace' && !wideEnoughForSidebar && navigation.length > 0
                ? navigationDrawer
                : null}
        </View>
    );
}

/**
 * The narrowest window the workspace sidebar opens labelled on by itself. Not a breakpoint: only
 * whether the shell spends its width on labels the icons can summon. A 1920×1080 laptop at 150%
 * scaling hands the browser 1280, where the page needs it back. The reader's own choice, once made,
 * outranks this either way.
 */
export const SIDEBAR_OPEN_MIN_WIDTH = 1440;

/** The content column's padding per side: `p-4`, and `lg:p-7` from `lg` up. */
const CONTENT_PADDING = 16;
const CONTENT_PADDING_LG = 28;

/** Web only, beside the theme and locale cookies, and the same one-year, root, Lax shape. */
const SIDEBAR_COOKIE = 'h360_sidebar';
const SIDEBAR_COOKIE_MAX_AGE = 31_536_000;

type SidebarChoice = 'open' | 'shut';

function readPersistedSidebar(): SidebarChoice | null {
    if (Platform.OS !== 'web') return null;
    try {
        const cookie = globalThis.document?.cookie ?? '';
        const value = new RegExp(`(?:^|;\\s*)${SIDEBAR_COOKIE}=([^;]*)`).exec(cookie)?.[1];
        return value === 'open' || value === 'shut' ? value : null;
    } catch {
        return null;
    }
}

function persistSidebar(choice: SidebarChoice): void {
    if (Platform.OS !== 'web') return;
    try {
        const document_ = globalThis.document;
        if (document_ === undefined) return;
        document_.cookie = `${SIDEBAR_COOKIE}=${choice}; path=/; max-age=${String(SIDEBAR_COOKIE_MAX_AGE)}; samesite=lax`;
    } catch {
        // A refused cookie still leaves a working toggle; the choice just does not outlive the tab.
    }
}

/** The accepted shop design's overshoot: the pill grows a little past full size and settles. */
const POP_EASING = Easing.bezier(0.34, 1.4, 0.64, 1);
const POP_MS = 600;
const POP_DELAY_MS = 200;
const DROP_MS = 600;

/**
 * The marketplace bar's entrance: it drops 14px into place and grows from 98% as it fades in. The
 * design opens every page with it (`navdrop`), so it plays when the shell mounts and again each
 * time the destination changes — the shop's tabs share one shell, which would otherwise play it
 * only on the first page. Under reduced motion the final style is rendered directly.
 */
function MarketplaceBarEntrance({
    replayKey,
    children,
}: {
    /** The active destination: a change replays the drop. */
    readonly replayKey: string | undefined;
    readonly children: ReactNode;
}) {
    const { enabled, easing } = useMotion();
    const progress = useRef(new Animated.Value(enabled ? 0 : 1)).current;

    useEffect(() => {
        if (!enabled) {
            progress.setValue(1);
            return;
        }
        progress.setValue(0);
        return startAfterPaint(
            Animated.timing(progress, {
                toValue: 1,
                duration: DROP_MS,
                easing: easing.decelerate,
                useNativeDriver: true,
            }),
        );
    }, [enabled, progress, easing, replayKey]);

    const style = enabled
        ? {
              opacity: progress,
              transform: [
                  {
                      translateY: progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [-14, 0],
                      }),
                  },
                  { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) },
              ],
          }
        : { opacity: 1 };

    return (
        <AnimatedView className="w-full" style={style}>
            {children}
        </AnimatedView>
    );
}

interface PillPlace {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/**
 * The shop's destinations, and one filled pill behind the active one — the accepted design's
 * segmented bar. Each item reports where it sits; when the page changes the pill **pops in** on
 * the new destination as the board opens every page: it fades in from 60% and grows a little past
 * full size before settling (`pillin`, 600ms after a 200ms beat). Reduced motion places it at once.
 */
function MarketplaceNavItems({
    navigation,
    pillTestID,
}: {
    readonly navigation: readonly NavigationItem[];
    readonly pillTestID?: string | undefined;
}) {
    const { enabled } = useMotion();
    const isRtl = useIsRtl();
    const [measured, setPlaces] = useState<Readonly<Record<string, PillPlace>>>({});
    const active = navigation.find((item) => item.active === true);
    /*
     * Layout reports `x` from the physical left. The pill is anchored at the logical start, so in
     * Arabic its offset is measured from the right instead: the track's width (its widest item's
     * far edge plus the track's 4px padding) less the item's far edge.
     */
    const trackWidth =
        Math.max(0, ...Object.values(measured).map((place) => place.x + place.width)) + 4;
    const fromStart = (place: PillPlace): PillPlace =>
        isRtl ? { ...place, x: trackWidth - place.x - place.width } : place;
    const measuredActive = active === undefined ? undefined : measured[active.key];
    const target = measuredActive === undefined ? undefined : fromStart(measuredActive);
    // In Arabic a positive offset from the start runs leftwards.
    const sign = isRtl ? -1 : 1;

    const x = useRef(new Animated.Value(0)).current;
    const y = useRef(new Animated.Value(0)).current;
    const width = useRef(new Animated.Value(0)).current;
    const height = useRef(new Animated.Value(0)).current;
    const pop = useRef(new Animated.Value(enabled ? 0 : 1)).current;

    // Plain numbers for the effect, so a re-render with the same place does not slide it again.
    const tx = target?.x;
    const ty = target?.y;
    const tw = target?.width;
    const th = target?.height;

    useEffect(() => {
        if (tx === undefined || ty === undefined || tw === undefined || th === undefined) {
            return undefined;
        }
        x.setValue(tx);
        y.setValue(ty);
        width.setValue(tw);
        height.setValue(th);
        if (!enabled) {
            pop.setValue(1);
            return undefined;
        }
        // Stand on the new destination and pop in there, as the design opens each page.
        pop.setValue(0);
        return startAfterPaint(
            Animated.timing(pop, {
                toValue: 1,
                duration: POP_MS,
                delay: POP_DELAY_MS,
                easing: POP_EASING,
                useNativeDriver: false,
            }),
        );
    }, [enabled, height, pop, th, tw, tx, ty, width, x, y]);

    return (
        <>
            {active === undefined ? null : (
                <AnimatedView
                    // Named off the *shell*, not off the item: the responsive suite enumerates
                    // `[data-testid^="marketplace-nav-"]` controls and checks each is touch-sized.
                    testID={pillTestID}
                    aria-hidden
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    pointerEvents="none"
                    className="absolute start-0 top-0 rounded-full bg-surface-brand shadow-elevation-brand-glow"
                    style={{
                        width,
                        height,
                        opacity: target === undefined ? 0 : pop,
                        transform: [
                            { translateX: Animated.multiply(x, sign) },
                            { translateY: y },
                            {
                                scale: pop.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [0.6, 1],
                                }),
                            },
                        ],
                    }}
                />
            )}
            {navigation.map((item) => (
                <Pressable
                    // Keyed by direction too: a tab's size does not change when the bar flips, so
                    // the web would not report its new place — remounting it makes it measure again.
                    key={`${item.key}-${isRtl ? 'rtl' : 'ltr'}`}
                    testID={item.testID}
                    role="link"
                    accessibilityRole="link"
                    accessibilityLabel={item.label}
                    accessibilityState={{
                        selected: item.active === true,
                    }}
                    aria-current={item.active === true ? 'page' : undefined}
                    focusable
                    onPress={item.onPress}
                    onLayout={(event: LayoutChangeEvent) => {
                        const {
                            x: left,
                            y: top,
                            width: wide,
                            height: tall,
                        } = event.nativeEvent.layout;
                        setPlaces((current) => {
                            const known = current[item.key];
                            if (
                                known !== undefined &&
                                known.x === left &&
                                known.y === top &&
                                known.width === wide &&
                                known.height === tall
                            ) {
                                return current;
                            }
                            return {
                                ...current,
                                [item.key]: { x: left, y: top, width: wide, height: tall },
                            };
                        });
                    }}
                    // The design's tabs are one width, 118px, from `xl`, so the pill is the same
                    // size on every destination; narrower bars size each to its word.
                    className={cx(
                        'relative min-h-touch flex-row items-center justify-center rounded-full px-1.5 lg:px-2.5 xl:w-[118px] xl:px-0',
                        item.active === true
                            ? null
                            : 'transition duration-normal ease-standard hover:bg-surface-brand-subtle',
                    )}
                >
                    {/*
                     * No glyph here, unlike the drawer and the sidebar: a top bar is read as a line
                     * of words, and a row of icons costs the space the row has least of.
                     */}
                    <RNText
                        numberOfLines={1}
                        className={cx(
                            'text-sm font-semibold text-start transition-colors duration-normal',
                            item.active === true
                                ? 'text-content-on-brand'
                                : 'text-content-secondary',
                        )}
                    >
                        {item.label}
                    </RNText>
                </Pressable>
            ))}
        </>
    );
}
