import { screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Pressable, Text } from 'react-native';

import {
    kitchenManagerSession,
    testActiveContext,
    testBranch,
    testMembership,
} from '../../testing/session-fixtures.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { KitchenPageGuard, useCanOpen } from './kitchen-page-guard.tsx';

let mockPathname = '/kitchen/suppliers';

jest.mock('expo-router', () => ({
    __esModule: true,
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), canGoBack: () => false }),
    useGlobalSearchParams: () => ({}),
    useLocalSearchParams: () => ({}),
    usePathname: () => mockPathname,
    Redirect: () => null,
}));

const mounted = jest.fn();

/** Stands in for a page: says it mounted, which is when a real one would start reading. */
function Page() {
    useEffect(() => {
        mounted();
    }, []);
    return <Text testID="page">page</Text>;
}

const holding = (...permissions: string[]) =>
    kitchenManagerSession({
        memberships: [testMembership({ branches: [testBranch()] })],
        activeContext: testActiveContext({ permissions }),
    });

async function open(path: string, ...permissions: string[]) {
    mockPathname = path;
    await renderStubScreen(
        <KitchenPageGuard>
            <Page />
        </KitchenPageGuard>,
        { session: holding(...permissions) },
    );
}

describe('the kitchen address guard', () => {
    beforeEach(() => {
        mounted.mockClear();
    });

    it('opens a page its reader may read', async () => {
        await open('/kitchen/suppliers', 'inventory.view_organisation');
        expect(await screen.findByTestId('page')).toBeTruthy();
    });

    it('refuses a typed address without ever mounting the page', async () => {
        await open('/kitchen/plans/abc', 'catalogue.view_organisation');
        expect(await screen.findByTestId('kitchen-page-forbidden')).toBeTruthy();
        expect(mounted).not.toHaveBeenCalled();
    });

    it('refuses a page the role hides, though its permission is held, and reads nothing', async () => {
        mockPathname = '/kitchen/suppliers/abc';
        const permissions = ['inventory.view_organisation'];
        await renderStubScreen(
            <KitchenPageGuard>
                <Page />
            </KitchenPageGuard>,
            {
                session: kitchenManagerSession({
                    memberships: [testMembership({ branches: [testBranch()] })],
                    activeContext: testActiveContext({
                        permissions,
                        rolePages: [{ permissions, hiddenPages: ['suppliers'] }],
                    }),
                }),
            },
        );
        expect(await screen.findByTestId('kitchen-page-forbidden')).toBeTruthy();
        expect(mounted).not.toHaveBeenCalled();
    });

    it('refuses a new form to somebody who may only read, naming the edit code', async () => {
        await open('/kitchen/suppliers/new', 'inventory.view_organisation');
        expect(
            await screen.findByTestId(
                'kitchen-page-forbidden-missing-inventory.manage_organisation',
            ),
        ).toBeTruthy();
        expect(mounted).not.toHaveBeenCalled();
    });

    it('leaves an address under no page to its own gate', async () => {
        await open('/kitchen/order-desk/sale', 'order.create_on_behalf_organisation');
        expect(await screen.findByTestId('page')).toBeTruthy();
    });
});

describe('useCanOpen', () => {
    function Links() {
        const canOpen = useCanOpen();
        return (
            <>
                {['/kitchen/supplier-bills?tab=unpriced', '/kitchen/suppliers'].map((href) => (
                    <Pressable key={href} testID={`${href}-${String(canOpen(href))}`} />
                ))}
            </>
        );
    }

    it('reads the page off a link, its query aside', async () => {
        await renderStubScreen(<Links />, { session: holding('inventory.view_organisation') });
        expect(await screen.findByTestId('/kitchen/suppliers-true')).toBeTruthy();
        expect(screen.getByTestId('/kitchen/supplier-bills?tab=unpriced-false')).toBeTruthy();
    });
});
