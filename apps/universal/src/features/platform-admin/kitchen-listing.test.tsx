import type { PlatformKitchen } from '@healthy360/api-client/contracts';
import type { IsoDateTime } from '@healthy360/domain-types';
import { OrganisationId } from '@healthy360/domain-types';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import {
    PLATFORM_ADMINISTRATOR_PERMISSIONS,
    testActiveContext,
    testMeResponse,
    testMembership,
} from '../../testing/session-fixtures.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { PlatformKitchensScreen } from './screens/kitchens-screen.tsx';

/** The marketplace switch on a kitchen's record: hiding asks first, showing again does not. */

jest.mock('expo-router', () => ({
    __esModule: true,
    useSegments: () => [],
    useGlobalSearchParams: () => ({}),
    useNavigation: () => ({}),
    useRouter: () => ({
        push: jest.fn(),
        replace: jest.fn(),
        setParams: jest.fn(),
        back: jest.fn(),
    }),
    usePathname: () => '/platform-admin',
    useLocalSearchParams: () => ({ view: 'verdant-kitchen' }),
    Redirect: () => null,
    Link: ({ children }: { children: ReactNode }) => children,
    Slot: () => null,
}));

function kitchen(hiddenAt: string | null): PlatformKitchen {
    return {
        id: OrganisationId.unsafe('01a08514-8584-7074-aca9-02b91ae2fa02'),
        slug: 'verdant-kitchen',
        name: 'Verdant Kitchen',
        status: 'active',
        countryCode: 'LB',
        currencyCode: 'USD',
        languageCode: 'en',
        branchCount: 0,
        activeBranchCount: 0,
        ownerCount: 0,
        catalogue: { meals: 0, products: 0, plans: 0, published: 0, draft: 0 },
        suspendedAt: null,
        marketplaceHiddenAt: hiddenAt as IsoDateTime | null,
        lockVersion: 7,
        createdAt: null,
        suspensionReason: null,
        suspendedBy: null,
        owners: [],
        branches: [],
    };
}

async function open(hiddenAt: string | null) {
    const record = kitchen(hiddenAt);
    const hideKitchen = jest.fn(async () => record);
    const unhideKitchen = jest.fn(async () => record);
    const renameKitchen = jest.fn(async () => record);
    await renderStubScreen(<PlatformKitchensScreen />, {
        session: testMeResponse({
            memberships: [testMembership()],
            activeContext: testActiveContext({ permissions: PLATFORM_ADMINISTRATOR_PERMISSIONS }),
        }),
        repositories: {
            platformAdmin: {
                listKitchens: async () => ({
                    items: [record],
                    nextCursor: null,
                    hasMore: false,
                    totalCount: null,
                }),
                getKitchen: async () => record,
                hideKitchen,
                unhideKitchen,
                renameKitchen,
            },
        },
    });
    await waitFor(() => {
        expect(screen.getByTestId('platform-admin-kitchen-marketplace')).toBeTruthy();
    });
    return { hideKitchen, unhideKitchen, renameKitchen };
}

describe('the marketplace switch', () => {
    it('hides a listed kitchen once the dialog is confirmed', async () => {
        const { hideKitchen } = await open(null);

        await fireEvent.press(screen.getByRole('switch'));
        expect(hideKitchen).not.toHaveBeenCalled();

        await fireEvent.press(screen.getByTestId('platform-admin-hide-confirm'));
        await waitFor(() => {
            expect(hideKitchen).toHaveBeenCalledWith('verdant-kitchen', { lockVersion: 7 });
        });
    });

    it('shows a hidden kitchen again in one press, and marks it Hidden until then', async () => {
        const { unhideKitchen } = await open('2026-12-31T08:00:00Z');

        expect(screen.getByTestId(/-hidden$/)).toHaveTextContent('Hidden');
        await fireEvent.press(screen.getByRole('switch'));
        await waitFor(() => {
            expect(unhideKitchen).toHaveBeenCalledWith('verdant-kitchen', { lockVersion: 7 });
        });
    });
});

describe('Rename', () => {
    it('opens from the ⋯ menu with the current name and saves the new one', async () => {
        const { renameKitchen } = await open(null);

        await fireEvent.press(screen.getAllByTestId(/actions?(-trigger)?$/)[0]!);
        await fireEvent.press(screen.getAllByTestId(/-rename$/)[0]!);

        const field = screen.getByDisplayValue('Verdant Kitchen');
        await fireEvent.press(screen.getByTestId('platform-admin-rename-confirm'));
        expect(renameKitchen).not.toHaveBeenCalled();

        await fireEvent.changeText(field, ' Green Fork ');
        await fireEvent.press(screen.getByTestId('platform-admin-rename-confirm'));
        await waitFor(() => {
            expect(renameKitchen).toHaveBeenCalledWith('verdant-kitchen', {
                lockVersion: 7,
                name: 'Green Fork',
            });
        });
    });
});
