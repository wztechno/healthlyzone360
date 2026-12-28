import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { createRef } from 'react';
import { Platform, type ScrollView, useWindowDimensions } from 'react-native';

import { FormNavigation } from '../forms/form-navigation.tsx';
import { useContentWidth } from '../hooks/use-content-width.tsx';
import { Text } from '../primitives/text.tsx';
import { OfflineIndicator } from '../status/offline-indicator.tsx';
import { assertSubtreeIsLogical, renderWithI18n, withI18n } from '../testing/render.tsx';
import { APP_SHELL_VARIANTS, AppShell, CONTENT_SCROLL_THROTTLE_MS } from './app-shell.tsx';
import type { NavigationItem } from './app-shell.tsx';
import { RailAccount } from './rail-account.tsx';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions');

const mockedDimensions = useWindowDimensions as unknown as jest.Mock;

function setViewport(width: number) {
    mockedDimensions.mockReturnValue({ width, height: 900, scale: 2, fontScale: 1 });
}

function WidthProbe() {
    return <Text testID="content-width">{String(useContentWidth().width)}</Text>;
}

const navigation: readonly NavigationItem[] = [
    {
        key: 'overview',
        label: 'Overview',
        icon: 'organisation',
        active: true,
        onPress: jest.fn(),
        testID: 'nav-overview',
    },
    { key: 'devices', label: 'Devices', icon: 'device', onPress: jest.fn(), testID: 'nav-devices' },
];

beforeEach(() => {
    setViewport(1440);
});

describe('AppShell — variant matrix', () => {
    it.each(APP_SHELL_VARIANTS)('renders its children in the %s variant', async (variant) => {
        await renderWithI18n(
            <AppShell testID="shell" variant={variant} title="Healthy360" navigation={navigation}>
                <Text testID="content">Body</Text>
            </AppShell>,
        );
        expect(screen.getByTestId('content')).toBeTruthy();
    });

    it.each(APP_SHELL_VARIANTS)('renders the banner slot in the %s variant', async (variant) => {
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant={variant}
                banner={<OfflineIndicator testID="net" state="offline" />}
            >
                <Text>Body</Text>
            </AppShell>,
        );
        expect(screen.getByTestId('net')).toBeTruthy();
    });
});

describe('AppShell — public', () => {
    it('has a top bar with the title as the page heading', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="public" title="Healthy360">
                <Text>Body</Text>
            </AppShell>,
        );
        expect(screen.getByTestId('shell-topbar').props.role).toBe('banner');
        expect(screen.getByTestId('shell-title').props.accessibilityRole).toBe('header');
        expect(screen.getByTestId('shell-title')).toHaveTextContent(/Healthy360/);
    });

    it('falls back to the product name when no title is given', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="public">
                <Text>Body</Text>
            </AppShell>,
        );
        expect(screen.getByTestId('shell-title')).toHaveTextContent(/Healthy360/);
    });
});

describe('AppShell — auth', () => {
    it('is a centred card with no navigation at all', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="auth" title="Sign in" navigation={navigation}>
                <Text testID="form">Form</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('shell-card').props.role).toBe('main');
        expect(screen.queryByTestId('shell-navigation')).toBeNull();
        expect(screen.queryByTestId('shell-topbar')).toBeNull();
        expect(screen.getByTestId('form')).toBeTruthy();
    });
});

describe('AppShell — workspace', () => {
    it('shows a persistent sidebar at lg and above', async () => {
        setViewport(1440);
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('shell-sidebar')).toBeTruthy();
        expect(screen.queryByTestId('shell-menu')).toBeNull();
    });

    const page = (
        key: string,
        label: string,
        group: string | undefined,
        extra: Partial<NavigationItem> = {},
    ): NavigationItem => ({
        key,
        label,
        group,
        onPress: jest.fn(),
        testID: `nav-${key}`,
        ...extra,
    });
    const desk = (active: string): readonly NavigationItem[] =>
        [
            page('home', 'Home', undefined, { icon: 'home' }),
            page('meals', 'Meals', 'Catalogue', { groupIcon: 'leaf' }),
            page('plans', 'Plans', 'Catalogue'),
            page('orders', 'Orders', 'Operations'),
        ].map((item) => ({ ...item, active: item.key === active }));
    const deskShell = (active: string, items = desk(active)) => (
        <AppShell testID="shell" variant="workspace" navigation={items} sidebarWidth={256}>
            <WidthProbe />
        </AppShell>
    );
    const width = () =>
        (screen.getByTestId('shell-sidebar').props.style as { width: number }).width;
    const module = (group: string) => screen.getByTestId(`shell-rail-group-${group}`);

    it('shrinks to its icons from the hamburger and widens again, giving the page the room', async () => {
        await renderWithI18n(deskShell('meals'));

        expect(width()).toBe(256);
        // 1440 − 256 − 12px padding each side.
        expect(screen.getByTestId('content-width')).toHaveTextContent('1160');
        const toggle = screen.getByTestId('shell-sidebar-toggle');
        expect(toggle.props.accessibilityLabel).toBe('Collapse the menu');

        await fireEvent.press(toggle);
        expect(width()).toBe(72);
        expect(screen.getByTestId('content-width')).toHaveTextContent('1344');
        // Every destination and module is still there, as an icon; no page is in the tab order.
        expect(screen.getByTestId('nav-home')).toBeTruthy();
        expect(module('Catalogue')).toBeTruthy();
        expect(screen.queryByTestId('nav-meals')).toBeNull();
        expect(screen.getByTestId('shell-sidebar-toggle').props.accessibilityLabel).toBe(
            'Expand the menu',
        );

        await fireEvent.press(screen.getByTestId('shell-sidebar-toggle'));
        expect(width()).toBe(256);
    });

    it('opens a laptop-width window on the icons', async () => {
        setViewport(1280);
        await renderWithI18n(deskShell('meals'));
        expect(width()).toBe(72);
    });

    it('opens on the reader’s remembered choice over the window’s default', async () => {
        jest.replaceProperty(Platform, 'OS', 'web');
        const document_ = {
            cookie: 'h360_locale=en; h360_sidebar=open',
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
        };
        Object.defineProperty(globalThis, 'document', { value: document_, configurable: true });
        try {
            setViewport(1280);
            await renderWithI18n(deskShell('meals'));
            expect(width()).toBe(256);

            await fireEvent.press(screen.getByTestId('shell-sidebar-toggle'));
            expect(document_.cookie).toContain('h360_sidebar=shut');
        } finally {
            Reflect.deleteProperty(globalThis, 'document');
            jest.restoreAllMocks();
        }
    });

    it('opens the page’s module in place, one module at a time', async () => {
        await renderWithI18n(deskShell('meals'));

        expect(module('Catalogue').props.accessibilityState).toMatchObject({
            selected: true,
            expanded: true,
        });
        expect(screen.getByTestId('nav-meals').props['aria-current']).toBe('page');
        expect(screen.getByTestId('nav-plans')).toBeTruthy();
        expect(screen.queryByTestId('nav-orders')).toBeNull();

        await fireEvent.press(module('Operations'));
        expect(screen.getByTestId('nav-orders')).toBeTruthy();
        await waitFor(() => {
            expect(screen.queryByTestId('nav-meals')).toBeNull();
        });
        // Lit is where the page is, not what is open.
        expect(module('Catalogue').props.accessibilityState).toMatchObject({ selected: true });
        expect(module('Operations').props.accessibilityState).toMatchObject({ selected: false });

        await fireEvent.press(module('Operations'));
        await waitFor(() => {
            expect(screen.queryByTestId('nav-orders')).toBeNull();
        });
    });

    it('follows the page to its module when it changes', async () => {
        const { rerender } = await renderWithI18n(deskShell('meals'));
        await rerender(withI18n(deskShell('orders')));

        expect(screen.getByTestId('nav-orders')).toBeTruthy();
        expect(module('Operations').props.accessibilityState).toMatchObject({
            selected: true,
            expanded: true,
        });
        expect(module('Catalogue').props.accessibilityState).toMatchObject({ expanded: false });
    });

    it('opens a module’s pages beside its icon when shrunk, and shuts on a choice', async () => {
        setViewport(1280);
        const items = desk('meals');
        await renderWithI18n(deskShell('meals', items));

        expect(screen.queryByTestId('shell-flyout')).toBeNull();
        await fireEvent.press(module('Operations'));
        const flyout = screen.getByTestId('shell-flyout');
        assertSubtreeIsLogical(flyout);
        await fireEvent.press(within(flyout).getByTestId('nav-orders'));

        expect(items[3]?.onPress).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('shell-flyout')).toBeNull();
    });

    it('keeps the caller’s order, and labels runs of pages inside a module', async () => {
        await renderWithI18n(
            deskShell('', [
                page('kitchen', 'Kitchen', 'Workspace', { section: 'Workspaces' }),
                page('kds', 'Kitchen display', 'Workspace', { section: 'Workspaces' }),
                page('profile', 'Profile', 'Workspace', { section: 'Account', active: true }),
                page('overview', 'Overview', undefined),
            ]),
        );

        const order = within(screen.getByTestId('shell-navigation'))
            .getAllByTestId(/^(shell-rail-group-Workspace|nav-overview)$/)
            .map((entry) => entry.props.testID as string);
        expect(order).toEqual(['shell-rail-group-Workspace', 'nav-overview']);
        // One label per run, not one per item.
        expect(screen.getAllByText('Workspaces')).toHaveLength(1);
        expect(screen.getAllByText('Account')).toHaveLength(1);
    });

    it('holds the foot under the modules, and floats the bar', async () => {
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="workspace"
                navigation={desk('meals')}
                railEnd={<Text testID="rail-foot">Avatar</Text>}
            >
                <Text>Body</Text>
            </AppShell>,
        );
        expect(within(screen.getByTestId('shell-rail-end')).getByTestId('rail-foot')).toBeTruthy();
        expect(screen.getByTestId('shell-topbar-pill').props.className).toContain('rounded-full');
    });

    /**
     * Below `lg` the sidebar must be *absent*, not merely hidden: hidden navigation stays in the
     * accessibility tree and the tab order, which strands keyboard and screen reader users.
     */
    it('replaces the sidebar with a drawer trigger below lg', async () => {
        setViewport(720);
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-sidebar')).toBeNull();
        expect(screen.getByTestId('shell-menu')).toBeTruthy();
        expect(screen.queryByTestId('nav-overview')).toBeNull();
    });

    it('opens the drawer from the menu control', async () => {
        setViewport(720);
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        await fireEvent.press(screen.getByTestId('shell-menu'));
        expect(screen.getByTestId('shell-drawer')).toBeTruthy();
        expect(screen.getByTestId('nav-overview')).toBeTruthy();
    });

    it('closes the drawer when a destination is chosen', async () => {
        setViewport(720);
        const onPress = jest.fn();
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="workspace"
                navigation={[{ key: 'devices', label: 'Devices', onPress, testID: 'nav-devices' }]}
            >
                <Text>Body</Text>
            </AppShell>,
        );

        await fireEvent.press(screen.getByTestId('shell-menu'));
        await fireEvent.press(screen.getByTestId('nav-devices'));

        expect(onPress).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('nav-devices')).toBeNull();
    });

    it('marks the active destination as the current page', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('nav-overview').props['aria-current']).toBe('page');
        expect(screen.getByTestId('nav-devices').props['aria-current']).toBeUndefined();
    });

    it('names the navigation landmark', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );
        const nav = screen.getByTestId('shell-navigation');
        expect(nav.props.role).toBe('navigation');
        expect(nav.props['aria-label']).toBe('Main navigation');
    });

    it('renders exactly the items it is given — filtering is the caller’s job', async () => {
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="workspace"
                navigation={[{ key: 'a', label: 'Only one', onPress: jest.fn(), testID: 'nav-a' }]}
            >
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('nav-a')).toBeTruthy();
        expect(screen.queryByTestId('nav-devices')).toBeNull();
    });

    it('draws no sidebar at all when there is nothing permitted to show', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={[]}>
                <Text>Body</Text>
            </AppShell>,
        );
        expect(screen.queryByTestId('shell-sidebar')).toBeNull();
        expect(screen.queryByTestId('shell-menu')).toBeNull();
    });
});

describe('AppShell — rail', () => {
    it('keeps a narrow icon rail even on a tablet-width viewport', async () => {
        setViewport(820);
        await renderWithI18n(
            <AppShell testID="shell" variant="rail" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        const sidebar = screen.getByTestId('shell-sidebar');
        expect(sidebar.props.className).toContain('w-[88px]');
        // The rail is separated from the page by its own green fill rather than by a hairline.
        expect(sidebar.props.className).toContain('bg-surface-sidebar');
        expect(sidebar.props.className).not.toContain('border-e');
    });
});

describe('AppShell — kiosk', () => {
    it('renders no chrome whatsoever', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="kiosk" title="POS" navigation={navigation}>
                <Text testID="content">Body</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-topbar')).toBeNull();
        expect(screen.queryByTestId('shell-navigation')).toBeNull();
        expect(screen.getByTestId('content')).toBeTruthy();
    });

    it('still scrolls a board taller than the screen (HA-25)', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="kiosk">
                <Text testID="content">Body</Text>
            </AppShell>,
        );

        const port = screen.getByTestId('shell-content');
        expect(port.type).toBe('RCTScrollView');
        expect(within(port).getByTestId('content')).toBeTruthy();
    });
});

describe('AppShell — the workspace switcher bar', () => {
    const switcher: readonly NavigationItem[] = [
        {
            key: 'area-kitchen',
            label: 'Kitchen',
            icon: 'organisation',
            active: true,
            onPress: jest.fn(),
            testID: 'switch-kitchen',
        },
        { key: 'area-kds', label: 'KDS', icon: 'device', onPress: jest.fn(), testID: 'switch-kds' },
    ];
    const rail: readonly NavigationItem[] = [
        { key: 'ingredients', label: 'Ingredients', group: 'Catalogue', onPress: jest.fn() },
    ];

    it('runs under the page column on a two-pane workspace, apart from the rail', async () => {
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="workspace"
                navigation={rail}
                bottomNavigation={switcher}
            >
                <Text>Body</Text>
            </AppShell>,
        );

        const tabs = screen.getByTestId('shell-tabs');
        expect(tabs.props.accessibilityRole).toBe('tablist');
        expect(
            within(screen.getByTestId('shell-sidebar')).queryByTestId('switch-kitchen'),
        ).toBeNull();
        expect(screen.getByTestId('switch-kitchen').props.accessibilityState).toMatchObject({
            selected: true,
        });
    });

    it.each(['workspace', 'kiosk'] as const)(
        'draws the bar in the %s variant with no rail at all',
        async (variant) => {
            await renderWithI18n(
                <AppShell testID="shell" variant={variant} bottomNavigation={switcher}>
                    <Text>Body</Text>
                </AppShell>,
            );

            expect(screen.getByTestId('shell-tabs')).toBeTruthy();
            expect(screen.queryByTestId('shell-sidebar')).toBeNull();
            fireEvent.press(screen.getByTestId('switch-kds'));
            expect(switcher[1]?.onPress).toHaveBeenCalled();
        },
    );

    it('draws no bar when it is given nothing', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={rail}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-tabs')).toBeNull();
    });
});

describe('AppShell — driver', () => {
    it('renders a bottom tab bar with selectable tabs', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="driver" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('shell-tabs').props.accessibilityRole).toBe('tablist');
        expect(screen.getByTestId('nav-overview').props.accessibilityRole).toBe('tab');
        expect(screen.getByTestId('nav-overview').props.accessibilityState).toMatchObject({
            selected: true,
        });
    });

    it('scrolls the run sheet above the tab bar, so no run is out of reach (HA-25)', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="driver" navigation={navigation}>
                <Text testID="content">Body</Text>
            </AppShell>,
        );

        const port = screen.getByTestId('shell-content');
        expect(port.type).toBe('RCTScrollView');
        expect(within(port).getByTestId('content')).toBeTruthy();
        // The tabs stay outside the scroll port, under the thumb.
        expect(within(port).queryByTestId('shell-tabs')).toBeNull();
    });
});

describe('AppShell — direction safety', () => {
    it.each(APP_SHELL_VARIANTS)(
        'uses no physical direction utility in the %s variant',
        async (variant) => {
            await renderWithI18n(
                <AppShell
                    testID="shell"
                    variant={variant}
                    title="Healthy360"
                    navigation={navigation}
                >
                    <Text>محتوى</Text>
                </AppShell>,
                'ar',
            );
            assertSubtreeIsLogical(screen.getByTestId('shell'));
        },
    );
});

describe('AppShell — marketplace', () => {
    it('puts the destinations in the top bar from md upwards', async () => {
        setViewport(1024);
        await renderWithI18n(
            <AppShell testID="shell" variant="marketplace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        const nav = screen.getByTestId('shell-navigation');
        expect(nav.props.role).toBe('navigation');
        expect(nav.props.className).toContain('flex-row');
        expect(screen.queryByTestId('shell-menu')).toBeNull();
        expect(screen.queryByTestId('shell-sidebar')).toBeNull();
    });

    /** Hidden navigation stays in the tab order; the row is removed, not concealed. */
    it('replaces the row with a menu button below md', async () => {
        setViewport(390);
        await renderWithI18n(
            <AppShell testID="shell" variant="marketplace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-navigation')).toBeNull();
        expect(screen.queryByTestId('nav-overview')).toBeNull();
        expect(screen.getByTestId('shell-menu')).toBeTruthy();
    });

    it('opens the drawer from the menu control', async () => {
        setViewport(390);
        await renderWithI18n(
            <AppShell testID="shell" variant="marketplace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        await fireEvent.press(screen.getByTestId('shell-menu'));
        expect(screen.getByTestId('shell-drawer')).toBeTruthy();
        expect(screen.getByTestId('nav-overview')).toBeTruthy();
    });

    it('marks the active destination as the current page', async () => {
        setViewport(1024);
        await renderWithI18n(
            <AppShell testID="shell" variant="marketplace" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('nav-overview').props['aria-current']).toBe('page');
        expect(screen.getByTestId('nav-devices').props['aria-current']).toBeUndefined();
    });

    it('renders the brand, trailing and footer slots', async () => {
        setViewport(1024);
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="marketplace"
                topbarStart={<Text testID="brand">Healthy360</Text>}
                topbarEnd={<Text testID="actions">Sign in</Text>}
                footer={<Text testID="legal">Prototype</Text>}
            >
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('brand')).toBeTruthy();
        expect(screen.getByTestId('actions')).toBeTruthy();
        expect(screen.getByTestId('shell-footer').props.role).toBe('contentinfo');
        expect(screen.getByTestId('legal')).toBeTruthy();
    });

    it('draws no footer landmark when there is no footer', async () => {
        setViewport(1024);
        await renderWithI18n(
            <AppShell testID="shell" variant="marketplace">
                <Text>Body</Text>
            </AppShell>,
        );
        expect(screen.queryByTestId('shell-footer')).toBeNull();
    });

    /*
     * Browser Back with the menu open used to navigate underneath it: the drawer is the shell's
     * own state and the shell outlives the page, so nothing closed it (CHROME-15).
     */
    it('closes an open drawer when the path changes underneath it', async () => {
        setViewport(390);
        const shell = (pathname: string) =>
            withI18n(
                <AppShell
                    testID="shell"
                    variant="marketplace"
                    navigation={navigation}
                    pathname={pathname}
                >
                    <Text>Body</Text>
                </AppShell>,
            );
        const view = await renderWithI18n(
            <AppShell testID="shell" variant="marketplace" navigation={navigation} pathname="/a">
                <Text>Body</Text>
            </AppShell>,
        );

        await fireEvent.press(screen.getByTestId('shell-menu'));
        expect(screen.getByTestId('nav-overview')).toBeTruthy();

        // The same path again — a re-render, a query change — leaves the person's menu open.
        await view.rerender(shell('/a'));
        expect(screen.getByTestId('nav-overview')).toBeTruthy();

        await view.rerender(shell('/b'));
        expect(screen.queryByTestId('nav-overview')).toBeNull();
    });

    /*
     * The marketplace chrome keeps each page's place (browse-04), and the content port is the only
     * thing that scrolls on the web, so the shell hands it over: the ref to move it and the events
     * that say where the reader is.
     */
    it('forwards the content scroll port: its ref, its scroll, size and layout events', async () => {
        setViewport(1024);
        const ref = createRef<ScrollView>();
        const onScroll = jest.fn();
        const onSize = jest.fn();
        const onLayout = jest.fn();
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="marketplace"
                contentRef={ref}
                onContentScroll={onScroll}
                onContentSizeChange={onSize}
                onContentLayout={onLayout}
            >
                <Text>Body</Text>
            </AppShell>,
        );

        const port = screen.getByTestId('shell-content');
        expect(ref.current).not.toBeNull();
        expect(typeof ref.current?.scrollTo).toBe('function');
        // Throttled, not per frame: a remembered place needs a tenth of a second, not sixty.
        expect(port.props.scrollEventThrottle).toBe(CONTENT_SCROLL_THROTTLE_MS);

        await fireEvent.scroll(port, { nativeEvent: { contentOffset: { x: 0, y: 420 } } });
        expect(onScroll).toHaveBeenCalledTimes(1);
        await fireEvent(port, 'contentSizeChange', 1024, 3000);
        expect(onSize).toHaveBeenCalledWith(1024, 3000);
        await fireEvent(port, 'layout', { nativeEvent: { layout: { height: 800 } } });
        expect(onLayout).toHaveBeenCalledTimes(1);
    });

    it('asks for no scroll events when nobody listens for them', async () => {
        setViewport(1024);
        await renderWithI18n(
            <AppShell testID="shell" variant="marketplace">
                <Text>Body</Text>
            </AppShell>,
        );
        expect(screen.getByTestId('shell-content').props.scrollEventThrottle).toBeUndefined();
    });
});

describe('AppShell — every content port is forwarded', () => {
    it.each(['workspace', 'consumer', 'kiosk', 'driver', 'public'] as const)(
        'hands the %s variant’s port to the caller',
        async (variant) => {
            const ref = createRef<ScrollView>();
            await renderWithI18n(
                <AppShell testID="shell" variant={variant} navigation={navigation} contentRef={ref}>
                    <Text>Body</Text>
                </AppShell>,
            );
            expect(screen.getByTestId('shell-content')).toBeTruthy();
            expect(ref.current).not.toBeNull();
        },
    );
});

describe('AppShell — auth aside', () => {
    it('stands the brand panel beside the card from lg up', async () => {
        setViewport(1440);
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="auth"
                authAside={<Text testID="shell-aside-content">brand</Text>}
            >
                <Text>Form</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('shell-aside')).toBeTruthy();
        expect(screen.getByTestId('shell-aside-content')).toBeTruthy();
        expect(screen.getByTestId('shell-card')).toBeTruthy();
    });

    it('drops the panel below lg and keeps the centred card', async () => {
        setViewport(390);
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="auth"
                authAside={<Text testID="shell-aside-content">brand</Text>}
            >
                <Text>Form</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-aside')).toBeNull();
        expect(screen.getByTestId('shell-card')).toBeTruthy();
    });
});

describe('AppShell — sidebar slots', () => {
    it('renders the brand block, the background layer, the badge and the pinned end control', async () => {
        setViewport(1440);
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="workspace"
                navigation={[
                    {
                        key: 'review',
                        label: 'Review queue',
                        badge: <Text testID="nav-review-badge">4</Text>,
                        onPress: () => undefined,
                        testID: 'nav-review',
                    },
                ]}
                sidebarStart={<Text testID="shell-brand-block">Healthy360</Text>}
                sidebarBackground={<Text testID="shell-canopy-gradient">gradient</Text>}
                sidebarEnd={<Text testID="shell-sidebar-sign-out">Sign out</Text>}
            >
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('shell-brand-block')).toBeTruthy();
        expect(screen.getByTestId('shell-canopy-gradient')).toBeTruthy();
        expect(screen.getByTestId('nav-review-badge')).toBeTruthy();
        expect(screen.getByTestId('shell-sidebar-sign-out')).toBeTruthy();
    });

    it('takes the caller’s width', async () => {
        setViewport(1440);
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" navigation={navigation} sidebarWidth={232}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('shell-sidebar').props.style).toMatchObject({ width: 232 });
    });
});

describe('AppShell — consumer', () => {
    it('keeps a sidebar at lg and above', async () => {
        setViewport(1440);
        await renderWithI18n(
            <AppShell testID="shell" variant="consumer" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('shell-sidebar').props.className).toContain('w-[260px]');
        expect(screen.queryByTestId('shell-tabs')).toBeNull();
    });

    /** Below `lg` the destinations belong under the thumb — the same bar the driver shell uses. */
    it('moves the destinations to bottom tabs below lg', async () => {
        setViewport(390);
        await renderWithI18n(
            <AppShell testID="shell" variant="consumer" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-sidebar')).toBeNull();
        const tabs = screen.getByTestId('shell-tabs');
        expect(tabs.props.accessibilityRole).toBe('tablist');
        expect(screen.getByTestId('nav-overview').props.accessibilityRole).toBe('tab');
        expect(screen.getByTestId('nav-overview').props.accessibilityState).toMatchObject({
            selected: true,
        });
    });

    it('meets the touch minimum on every tab', async () => {
        setViewport(390);
        await renderWithI18n(
            <AppShell testID="shell" variant="consumer" navigation={navigation}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.getByTestId('nav-overview').props.className).toContain('min-h-touch');
    });

    it('draws neither sidebar nor tabs when there is nothing permitted to show', async () => {
        setViewport(390);
        await renderWithI18n(
            <AppShell testID="shell" variant="consumer" navigation={[]}>
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-sidebar')).toBeNull();
        expect(screen.queryByTestId('shell-tabs')).toBeNull();
    });
});

describe('AppShell — the docked bar', () => {
    it('draws a sticky form footer on its own bottom edge, outside the scroll port', async () => {
        await renderWithI18n(
            <AppShell testID="shell" variant="workspace" title="Healthy360" navigation={navigation}>
                <Text testID="content">Body</Text>
                <FormNavigation
                    testID="steps"
                    previousLabel="Previous"
                    onPrevious={jest.fn()}
                    counter="Step 1 of 3"
                    actions={null}
                    sticky
                />
            </AppShell>,
        );

        await waitFor(() => {
            expect(screen.getByTestId('shell-dock')).toBeTruthy();
        });
        const dock = screen.getByTestId('shell-dock');
        const content = screen.getByTestId('shell-content');

        expect(screen.getByTestId('steps')).toBeTruthy();
        expect(within(dock).getByTestId('steps')).toBeTruthy();
        expect(within(content).queryByTestId('steps')).toBeNull();
        // Docked, so none of the in-place sticky fallback.
        expect(screen.getByTestId('steps').props.className).not.toContain('web:sticky');
    });

    it('renders the footer in place when there is no shell to dock into', async () => {
        await renderWithI18n(
            <FormNavigation
                testID="steps"
                previousLabel="Previous"
                onPrevious={jest.fn()}
                counter="Step 1 of 3"
                actions={null}
                sticky
            />,
        );

        expect(screen.getByTestId('steps').props.className).toContain('web:sticky');
    });
});

describe('AppShell — the admin frame', () => {
    it('adds a shut module’s page counts into one amber badge, and gives an open one’s to its pages', async () => {
        setViewport(1440);
        await renderWithI18n(
            <AppShell
                testID="shell"
                variant="workspace"
                navigation={[
                    {
                        key: 'review',
                        label: 'Review',
                        group: 'Workbench',
                        count: 3,
                        active: true,
                        onPress: jest.fn(),
                        testID: 'nav-review',
                    },
                    {
                        key: 'exceptions',
                        label: 'Exceptions',
                        group: 'Workbench',
                        count: 2,
                        onPress: jest.fn(),
                        testID: 'nav-exceptions',
                    },
                    {
                        key: 'meals',
                        label: 'Meals',
                        group: 'Catalogue',
                        count: 0,
                        onPress: jest.fn(),
                        testID: 'nav-meals',
                    },
                ]}
            >
                <Text>Body</Text>
            </AppShell>,
        );

        expect(screen.queryByTestId('shell-rail-group-Workbench-count')).toBeNull();
        expect(screen.queryByTestId('shell-rail-group-Catalogue-count')).toBeNull();
        expect(screen.getByTestId('nav-review-badge')).toHaveTextContent('3');
        expect(screen.getByTestId('nav-exceptions-badge')).toHaveTextContent('2');
        expect(screen.getByTestId('nav-review-badge').props.className).toContain(
            'bg-warning-subtle',
        );

        await fireEvent.press(screen.getByTestId('shell-rail-group-Workbench'));
        expect(screen.getByTestId('shell-rail-group-Workbench-count')).toHaveTextContent('5');
    });
});

describe('RailAccount', () => {
    it('opens a card with the name, role and place, and Sign out — nothing else', async () => {
        const onSignOut = jest.fn();
        await renderWithI18n(
            <RailAccount
                name="hala"
                detail="Owner · Main kitchen"
                label="Hala, account"
                menuLabel="Account"
                signOutLabel="Sign out"
                onSignOut={onSignOut}
            />,
        );

        const avatar = screen.getByTestId('account-avatar');
        expect(avatar).toHaveTextContent('H');
        expect(avatar.props.accessibilityLabel).toBe('Hala, account');
        expect(screen.queryByTestId('account-menu')).toBeNull();

        await fireEvent.press(avatar);
        const menu = screen.getByTestId('account-menu');
        expect(within(menu).getByTestId('account-name')).toHaveTextContent('hala');
        expect(within(menu).getByTestId('account-detail')).toHaveTextContent(
            'Owner · Main kitchen',
        );
        expect(within(menu).getAllByRole('menuitem')).toHaveLength(1);
        assertSubtreeIsLogical(menu);

        await fireEvent.press(within(menu).getByTestId('sign-out'));
        expect(onSignOut).toHaveBeenCalledTimes(1);

        await fireEvent.press(avatar);
        expect(screen.queryByTestId('account-menu')).toBeNull();
    });
});
