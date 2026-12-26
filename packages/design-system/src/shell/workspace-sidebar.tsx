import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, Text as RNText, View } from 'react-native';

import { showFloatingLabel } from '../actions/floating-label.ts';
import type { FloatingLabel } from '../actions/floating-label.ts';
import { Icon } from '../icons/icon.tsx';
import type { IconName } from '../icons/icon.tsx';
import { cx } from '../internal/class-names.ts';
import { Collapse } from '../motion/collapse.tsx';
import { useDismiss } from '../overlays/anchored-surface.ts';
import type { NavigationItem } from './app-shell.tsx';
import { SidebarExpandedContext } from './sidebar-expanded.ts';

/** The workspace sidebar shrunk to its icons: a 48px button and 12px either side. */
export const RAIL_WIDTH = 72;
/** The workspace sidebar's width with its labels, when the caller names none. */
export const SIDEBAR_WIDTH = 256;
/** How long the sidebar takes to shrink or widen. */
export const SIDEBAR_TRANSITION_MS = 200;

const FLYOUT_WIDTH = 232;
const FLYOUT_ROW = 40;
const FLYOUT_CHROME = 60;
/** Long enough to cross from an icon to its flyout without it closing under the pointer. */
const FLYOUT_CLOSE_MS = 140;

interface ModuleSlot {
    readonly group: string;
    readonly icon: IconName;
    readonly items: readonly NavigationItem[];
    readonly active: boolean;
    /** What is waiting anywhere in the module, so a queue shows while the module is shut. */
    readonly count: number;
}

/** In the caller's order: a destination where it appears, a module where its first page does. */
function slotsOf(navigation: readonly NavigationItem[]): readonly (NavigationItem | ModuleSlot)[] {
    const slots: (NavigationItem | ModuleSlot)[] = [];
    const seen = new Set<string>();
    for (const item of navigation) {
        const { group } = item;
        if (group === undefined) {
            slots.push(item);
            continue;
        }
        if (seen.has(group)) continue;
        seen.add(group);
        const items = navigation.filter((candidate) => candidate.group === group);
        slots.push({
            group,
            items,
            icon:
                items.find((candidate) => candidate.groupIcon !== undefined)?.groupIcon ??
                items[0]?.icon ??
                'dot',
            active: items.some((candidate) => candidate.active === true),
            count: items.reduce((sum, candidate) => sum + (candidate.count ?? 0), 0),
        });
    }
    return slots;
}

function isModule(slot: NavigationItem | ModuleSlot): slot is ModuleSlot {
    return 'items' in slot;
}

/**
 * A box's distance from the top of the window. The web's own measure: native has no pointer to
 * hover with, and its flyout opens from the sidebar's top.
 */
function topOf(node: View | null | undefined): number {
    const box = node as unknown as { getBoundingClientRect?: () => { top: number } } | null;
    return Platform.OS === 'web' ? (box?.getBoundingClientRect?.().top ?? 0) : 0;
}

export interface WorkspaceSidebarProps {
    readonly navigation: readonly NavigationItem[];
    readonly collapsed: boolean;
    readonly width: number;
    readonly background?: ReactNode | undefined;
    /** The brand block, and its mark alone for the collapsed sidebar. */
    readonly start?: ReactNode | undefined;
    readonly startCollapsed?: ReactNode | undefined;
    readonly end?: ReactNode | undefined;
    readonly testID?: string | undefined;
}

/**
 * The staff desks' sidebar: one green column down the window's leading edge.
 *
 * ```
 *  [leaf] Healthy360          brand
 *         Kitchen
 *  ─────────────────
 *  ⌂  Overview                a destination
 *  MODULES ─────────
 *  ▤  Order desk        4  ›  a shut module, with what is waiting in it
 * ▌♨  Catalogue            ⌄  the page's module: a white pill, a marker on the window's edge
 *    │ Ingredients
 *    │ [Recipes]              the page
 *  ─────────────────
 *  (H) Hala                   the account
 * ```
 *
 * One module is open at a time. It follows the page until the reader presses another module, and
 * follows it again once the page changes.
 *
 * Collapsed, it is the icons alone. A module's pages then open in a flyout beside its icon, on
 * hover or on a press; a press also moves the keyboard into it.
 */
export function WorkspaceSidebar({
    navigation,
    collapsed,
    width,
    background,
    start,
    startCollapsed,
    end,
    testID,
}: WorkspaceSidebarProps) {
    const { t } = useTranslation();
    const id = (suffix: string) => (testID === undefined ? undefined : `${testID}-${suffix}`);
    const slots = slotsOf(navigation);
    const activeKey = navigation.find((item) => item.active === true)?.key;
    const activeGroup = navigation.find((item) => item.active === true)?.group;

    /** `undefined` follows the page; `null` is every module shut; a name is the reader's pick. */
    const [picked, setPicked] = useState<string | null | undefined>(undefined);
    const [flyout, setFlyout] = useState<{ group: string; focus: boolean; top: number } | null>(
        null,
    );
    // A new page takes the sidebar back to it. During render, so no frame shows the old module.
    const [lastActiveKey, setLastActiveKey] = useState(activeKey);
    if (lastActiveKey !== activeKey) {
        setLastActiveKey(activeKey);
        setPicked(undefined);
        setFlyout(null);
    }
    if (!collapsed && flyout !== null) setFlyout(null);
    const openGroup = picked === undefined ? activeGroup : picked;

    const rootRef = useRef<View | null>(null);
    const [rootHeight, setRootHeight] = useState(0);
    const iconRefs = useRef<Record<string, View | null>>({});
    const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const keepFlyout = useCallback(() => {
        if (closeTimer.current !== null) clearTimeout(closeTimer.current);
        closeTimer.current = null;
    }, []);
    const leaveFlyout = useCallback(() => {
        keepFlyout();
        closeTimer.current = setTimeout(() => {
            setFlyout(null);
        }, FLYOUT_CLOSE_MS);
    }, [keepFlyout]);
    useEffect(() => keepFlyout, [keepFlyout]);
    useDismiss({
        open: flyout !== null,
        onClose: () => {
            setFlyout(null);
        },
        containerRef: rootRef,
    });

    const flyoutModule = slots.filter(isModule).find((slot) => slot.group === flyout?.group);
    /** Level with the module's icon, moved up as far as it takes to stay inside the window. */
    const flyoutTop = (group: string) => {
        const members = navigation.filter((item) => item.group === group);
        const labels = new Set(members.map((item) => item.section ?? '')).size;
        const height = FLYOUT_CHROME + (members.length + labels) * FLYOUT_ROW;
        const top = topOf(iconRefs.current[group]) - topOf(rootRef.current);
        return Math.max(8, rootHeight === 0 ? top : Math.min(top, rootHeight - height - 8));
    };

    const openFlyout = (group: string, focus: boolean) => {
        keepFlyout();
        setFlyout({ group, focus, top: flyoutTop(group) });
    };

    const transition =
        Platform.OS === 'web'
            ? ({
                  transitionProperty: 'width',
                  transitionDuration: `${String(SIDEBAR_TRANSITION_MS)}ms`,
                  transitionTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)',
              } as object)
            : undefined;

    const labelled = slots.map((slot, index) => {
        if (!isModule(slot)) return <DestinationRow key={slot.key} item={slot} />;
        const previous = slots[index - 1];
        // Under the destinations that stand alone, so the modules read as a list of their own.
        const heading = previous !== undefined && !isModule(previous);
        const open = openGroup === slot.group;
        return (
            <View key={`group-${slot.group}`} className="flex-col">
                {heading ? <SidebarHeading label={t('designSystem:shell.modules')} /> : null}
                <SidebarRow
                    testID={id(`rail-group-${slot.group}`)}
                    label={slot.group}
                    icon={slot.icon}
                    active={slot.active}
                    expanded={open}
                    count={open ? 0 : slot.count}
                    onPress={() => {
                        setPicked(open ? null : slot.group);
                    }}
                />
                <Collapse open={open} duration="fast">
                    <View className="me-3 ms-[22px] mt-1 flex-col gap-0.5 border-s border-content-on-sidebar/25 pb-1 ps-3">
                        <PageRows items={slot.items} />
                    </View>
                </Collapse>
            </View>
        );
    });

    const icons = slots.map((slot) => {
        if (!isModule(slot)) {
            return (
                <RailSlot key={slot.key} active={slot.active === true}>
                    <ShellRailButton
                        testID={slot.testID}
                        label={slot.label}
                        icon={slot.icon ?? 'dot'}
                        active={slot.active}
                        count={slot.count}
                        onPress={slot.onPress}
                    />
                </RailSlot>
            );
        }
        return (
            <View
                key={`group-${slot.group}`}
                className="w-full"
                ref={(node) => {
                    iconRefs.current[slot.group] = node;
                }}
            >
                <RailSlot active={slot.active}>
                    <ShellRailButton
                        testID={id(`rail-group-${slot.group}`)}
                        label={slot.group}
                        icon={slot.icon}
                        role="button"
                        active={slot.active}
                        expanded={flyout?.group === slot.group}
                        count={slot.count}
                        // The flyout names the module itself.
                        hoverLabel={false}
                        onHoverChange={(hovered) => {
                            if (hovered) openFlyout(slot.group, false);
                            else leaveFlyout();
                        }}
                        onPress={() => {
                            openFlyout(slot.group, true);
                        }}
                    />
                </RailSlot>
            </View>
        );
    });

    return (
        <SidebarExpandedContext.Provider value={!collapsed}>
            {/*
             * Raised over the page, so the flyout and the account card it opens are painted above
             * it. The clip is one level in: it must not cut those two.
             */}
            <View
                ref={rootRef}
                testID={id('sidebar')}
                className="z-raised h-full flex-col bg-surface-sidebar"
                style={{ width: collapsed ? RAIL_WIDTH : width, ...transition }}
                onLayout={(event) => {
                    setRootHeight(event.nativeEvent.layout.height);
                }}
            >
                {background === undefined ? null : (
                    <View className="absolute inset-0 overflow-hidden" pointerEvents="none">
                        {background}
                    </View>
                )}
                <View className="min-h-0 w-full flex-1 overflow-hidden">
                    {/* Laid out at its final width, so nothing in it reflows while it slides. */}
                    <View
                        className="min-h-0 flex-1 flex-col"
                        style={{ width: collapsed ? RAIL_WIDTH : width }}
                    >
                        {collapsed ? startCollapsed : start}
                        <ScrollView
                            testID={id('rail-scroll')}
                            showsVerticalScrollIndicator={false}
                            className="flex-1"
                            scrollEventThrottle={32}
                            onScroll={() => {
                                setFlyout(null);
                            }}
                        >
                            <View
                                testID={id('navigation')}
                                role="navigation"
                                aria-label={t('designSystem:shell.primaryNavigation')}
                                className={cx(
                                    'flex-col py-3',
                                    collapsed ? 'items-center gap-1.5' : 'gap-1',
                                )}
                            >
                                {collapsed ? icons : labelled}
                            </View>
                        </ScrollView>
                    </View>
                </View>
                {end}
                {flyoutModule === undefined ? null : (
                    <View
                        testID={id('flyout')}
                        role="group"
                        aria-label={flyoutModule.group}
                        className="absolute start-full rounded-e-xl bg-surface-sidebar p-2.5 shadow-elevation-3"
                        style={{ top: flyout?.top ?? 0, width: FLYOUT_WIDTH }}
                        {...({ onMouseEnter: keepFlyout, onMouseLeave: leaveFlyout } as object)}
                    >
                        <RNText
                            numberOfLines={1}
                            className="px-2.5 pb-2 pt-1 text-role-body font-semibold text-content-on-sidebar text-start"
                        >
                            {flyoutModule.group}
                        </RNText>
                        <View className="flex-col gap-0.5">
                            <PageRows
                                key={`${flyoutModule.group}-${String(flyout?.focus)}`}
                                items={flyoutModule.items}
                                focusFirst={flyout?.focus === true}
                                onChoose={() => {
                                    setFlyout(null);
                                }}
                            />
                        </View>
                    </View>
                )}
            </View>
        </SidebarExpandedContext.Provider>
    );
}

/** The light mark on the window's own edge, beside the row the page is under. */
function EdgeMarker() {
    return (
        <View
            aria-hidden
            className="absolute bottom-2 start-0 top-2 w-1 rounded-e-full bg-content-on-sidebar"
        />
    );
}

function RailSlot({
    active,
    children,
}: {
    readonly active: boolean;
    readonly children: ReactNode;
}) {
    return (
        <View className="w-full items-center">
            {active ? <EdgeMarker /> : null}
            {children}
        </View>
    );
}

function SidebarHeading({ label }: { readonly label: string }) {
    return (
        <View className="flex-row items-center gap-2.5 px-6 pb-2 pt-3">
            <RNText
                accessibilityRole="header"
                aria-level={2}
                className="text-role-micro font-semibold uppercase tracking-widest text-content-on-sidebar-muted text-start"
            >
                {label}
            </RNText>
            <View className="h-px flex-1 bg-content-on-sidebar/15" />
        </View>
    );
}

function DestinationRow({ item }: { readonly item: NavigationItem }) {
    return (
        <SidebarRow
            testID={item.testID}
            label={item.label}
            icon={item.icon ?? 'dot'}
            active={item.active === true}
            trailing={<RowCount item={item} />}
            onPress={item.onPress}
        />
    );
}

/** A labelled top-level row: a destination, or (with `expanded`) a module that opens in place. */
function SidebarRow({
    label,
    icon,
    active,
    expanded,
    count = 0,
    trailing,
    onPress,
    testID,
}: {
    readonly label: string;
    readonly icon: IconName;
    readonly active: boolean;
    readonly expanded?: boolean | undefined;
    readonly count?: number | undefined;
    readonly trailing?: ReactNode | undefined;
    readonly onPress: () => void;
    readonly testID?: string | undefined;
}) {
    const [hovered, setHovered] = useState(false);
    const role = expanded === undefined ? 'link' : 'button';
    const ink = active ? 'text-content-on-sidebar-active' : 'text-content-on-sidebar';
    return (
        <View className="px-3">
            {active ? <EdgeMarker /> : null}
            <Pressable
                testID={testID}
                role={role}
                accessibilityRole={role}
                accessibilityLabel={count > 0 ? `${label}, ${String(count)}` : label}
                accessibilityState={{ selected: active }}
                {...(expanded === undefined
                    ? { 'aria-current': active ? ('page' as const) : undefined }
                    : { 'aria-expanded': expanded })}
                focusable
                onPress={onPress}
                onHoverIn={() => {
                    setHovered(true);
                }}
                onHoverOut={() => {
                    setHovered(false);
                }}
                className={cx(
                    'h-10 flex-row items-center gap-3 rounded-xl px-3',
                    active
                        ? 'bg-surface-sidebar-active shadow-elevation-1'
                        : hovered
                          ? 'bg-content-on-sidebar/10'
                          : 'bg-transparent',
                )}
            >
                <Icon name={icon} size="md" className={ink} />
                <RNText
                    numberOfLines={1}
                    className={cx(
                        'min-w-0 flex-1 text-role-body text-start',
                        active ? 'font-semibold' : 'font-medium',
                        ink,
                    )}
                >
                    {label}
                </RNText>
                {trailing}
                <CountPill
                    count={count}
                    testID={testID === undefined ? undefined : `${testID}-count`}
                />
                {expanded === undefined ? null : (
                    <Icon
                        name={expanded ? 'chevronDown' : 'chevronEnd'}
                        size="sm"
                        className={ink}
                    />
                )}
            </Pressable>
        </View>
    );
}

/** A module's pages, with a label wherever a page's `section` differs from the one before it. */
function PageRows({
    items,
    focusFirst = false,
    onChoose,
}: {
    readonly items: readonly NavigationItem[];
    readonly focusFirst?: boolean | undefined;
    readonly onChoose?: (() => void) | undefined;
}) {
    return (
        <>
            {items.map((item, index) => (
                <View key={item.key} className="flex-col">
                    {item.section !== undefined && item.section !== items[index - 1]?.section ? (
                        <RNText
                            accessibilityRole="header"
                            aria-level={3}
                            className="px-2.5 pb-1 pt-2 text-role-micro font-semibold text-content-on-sidebar-muted text-start"
                        >
                            {item.section}
                        </RNText>
                    ) : null}
                    <PageRow
                        item={item}
                        focusOnMount={focusFirst && index === 0}
                        onChoose={onChoose}
                    />
                </View>
            ))}
        </>
    );
}

interface DomRow {
    readonly focus?: () => void;
    readonly scrollIntoView?: (options: { readonly block: 'nearest' }) => void;
}

function PageRow({
    item,
    focusOnMount,
    onChoose,
}: {
    readonly item: NavigationItem;
    readonly focusOnMount: boolean;
    readonly onChoose?: (() => void) | undefined;
}) {
    const [hovered, setHovered] = useState(false);
    const active = item.active === true;
    const ref = useRef<View | null>(null);

    useEffect(() => {
        if (focusOnMount && Platform.OS === 'web') (ref.current as DomRow | null)?.focus?.();
    }, [focusOnMount]);
    // The page's own row is brought into view when its module sits below the fold, once the module
    // has finished opening.
    useEffect(() => {
        if (!active || Platform.OS !== 'web') return undefined;
        const timer = setTimeout(() => {
            (ref.current as DomRow | null)?.scrollIntoView?.({ block: 'nearest' });
        }, SIDEBAR_TRANSITION_MS + 50);
        return () => {
            clearTimeout(timer);
        };
    }, [active]);

    return (
        <Pressable
            ref={ref}
            testID={item.testID}
            role="link"
            accessibilityRole="link"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            aria-current={active ? 'page' : undefined}
            focusable
            onPress={() => {
                onChoose?.();
                item.onPress();
            }}
            onHoverIn={() => {
                setHovered(true);
            }}
            onHoverOut={() => {
                setHovered(false);
            }}
            className={cx(
                'min-h-[34px] flex-row items-center gap-2 rounded-lg px-2.5 py-1',
                active
                    ? 'bg-content-on-sidebar/20'
                    : hovered
                      ? 'bg-content-on-sidebar/10'
                      : 'bg-transparent',
            )}
        >
            {/* The box aligns, not the text: an English name in an Arabic menu keeps to the start. */}
            <View className="min-w-0 flex-1 items-start">
                <RNText
                    numberOfLines={2}
                    className={cx(
                        'max-w-full text-role-body text-start',
                        active
                            ? 'font-semibold text-content-on-sidebar'
                            : hovered
                              ? 'text-content-on-sidebar'
                              : 'text-content-on-sidebar-muted',
                    )}
                >
                    {item.label}
                </RNText>
            </View>
            <RowCount item={item} />
        </Pressable>
    );
}

function CountPill({
    count,
    testID,
}: {
    readonly count: number;
    readonly testID?: string | undefined;
}) {
    if (count <= 0) return null;
    return (
        <View
            testID={testID}
            className="h-[22px] min-w-[24px] items-center justify-center rounded-full bg-warning-subtle px-1.5"
        >
            <RNText className="text-xs font-bold tabular-nums text-warning-on-subtle">
                {String(count)}
            </RNText>
        </View>
    );
}

/**
 * A row's trailing count: the shell's own amber pill when the item carries a `count`, else the
 * caller's `badge`. Named `<item testID>-badge`, as the callers' own badges were.
 */
export function RowCount({ item }: { readonly item: NavigationItem }) {
    if (item.count === undefined) return <>{item.badge}</>;
    return (
        <CountPill
            count={item.count}
            testID={item.testID === undefined ? undefined : `${item.testID}-badge`}
        />
    );
}

/**
 * One 48px control on the collapsed sidebar: a module or a destination. A white pill when lit, a
 * soft tint on hover and while its flyout is open. Its name floats beside it on hover, at the
 * sidebar's inline end. A `count` over zero is an amber badge on its corner.
 */
export interface ShellRailButtonProps {
    readonly label: string;
    readonly icon: IconName;
    readonly active?: boolean | undefined;
    /** A module icon whose pages are showing. `undefined` on a plain destination. */
    readonly expanded?: boolean | undefined;
    readonly count?: number | undefined;
    /** `link` for a destination (the default); `button` for a control that opens something. */
    readonly role?: 'link' | 'button' | undefined;
    /** Off where hovering already opens something that carries the name. */
    readonly hoverLabel?: boolean | undefined;
    readonly onHoverChange?: ((hovered: boolean) => void) | undefined;
    readonly onPress: () => void;
    readonly testID?: string | undefined;
}

export function ShellRailButton({
    label,
    icon,
    active = false,
    expanded,
    count = 0,
    role = 'link',
    hoverLabel = true,
    onHoverChange,
    onPress,
    testID,
}: ShellRailButtonProps) {
    const floating = useRef<FloatingLabel | null>(null);
    const [hovered, setHovered] = useState(false);
    const hide = useCallback(() => {
        floating.current?.hide();
        floating.current = null;
    }, []);
    useEffect(() => hide, [hide]);

    return (
        <Pressable
            testID={testID}
            role={role}
            accessibilityRole={role}
            accessibilityLabel={count > 0 ? `${label}, ${String(count)}` : label}
            accessibilityState={{ selected: active }}
            {...(role === 'link' ? { 'aria-current': active ? ('page' as const) : undefined } : {})}
            focusable
            {...(expanded === undefined ? {} : { 'aria-expanded': expanded })}
            onPress={() => {
                hide();
                onPress();
            }}
            onHoverIn={(event) => {
                setHovered(true);
                onHoverChange?.(true);
                if (Platform.OS !== 'web' || !hoverLabel) return;
                hide();
                floating.current = showFloatingLabel(
                    (event as unknown as { currentTarget?: unknown }).currentTarget,
                    label,
                    testID === undefined ? undefined : `${testID}-hover-label`,
                    'end',
                );
            }}
            onHoverOut={() => {
                setHovered(false);
                onHoverChange?.(false);
                hide();
            }}
            className={cx(
                'h-11 w-12 items-center justify-center rounded-xl',
                active
                    ? 'bg-surface-sidebar-active shadow-elevation-1'
                    : expanded === true || hovered
                      ? 'bg-content-on-sidebar/20'
                      : 'bg-transparent',
            )}
        >
            <Icon
                name={icon}
                size="lg"
                className={active ? 'text-content-on-sidebar-active' : 'text-content-on-sidebar'}
            />
            {count > 0 ? (
                <View
                    testID={testID === undefined ? undefined : `${testID}-count`}
                    aria-hidden
                    className="absolute -top-0.5 end-0 h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-surface-sidebar bg-warning px-1"
                >
                    <RNText className="text-xs font-bold tabular-nums text-warning-on-default">
                        {String(count)}
                    </RNText>
                </View>
            ) : null}
        </Pressable>
    );
}
