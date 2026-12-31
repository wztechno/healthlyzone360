import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { ExpoRouterMock } from '../testing/expo-router-mock.ts';
import {
    DRIVER_PERMISSIONS,
    kitchenManagerSession,
    testActiveContext,
    testMembership,
    testOrganisation,
} from '../testing/session-fixtures.ts';
import { renderStubScreen } from '../testing/stub-screen.tsx';
import { AreaShell } from './area-shell.tsx';

jest.mock('expo-router', () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../testing/expo-router-mock.ts').createExpoRouterMock({ pathname: '/driver' }),
);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as ExpoRouterMock;

const driver = (memberships = [testMembership()]) =>
    kitchenManagerSession({
        memberships,
        activeContext: testActiveContext({ permissions: DRIVER_PERMISSIONS }),
    });

async function bar(pathname: string, session = driver()) {
    routerMock.__set({ pathname });
    await renderStubScreen(
        <AreaShell area="driver">
            <Text>page</Text>
        </AreaShell>,
        { session },
    );
    return screen.findByTestId('workspaces-button');
}

/** A driver has no workspace page, but still needs their password, their devices and a way back. */
describe('the top bar’s way out', () => {
    beforeEach(() => {
        routerMock.__reset();
    });

    it('takes a driver to their profile, and from there back to the deliveries', async () => {
        const profile = await bar('/driver');
        expect(profile).toHaveAccessibleName('Profile');
        await fireEvent.press(profile);
        expect(routerMock.__push).toHaveBeenCalledWith('/profile');
        expect(screen.getByTestId('sign-out')).toBeTruthy();
    });

    it('leads back to the deliveries from the profile', async () => {
        const back = await bar('/profile');
        expect(back).toHaveAccessibleName('Deliveries');
        await fireEvent.press(back);
        expect(routerMock.__push).toHaveBeenCalledWith('/driver');
    });

    it('keeps Workspaces for a driver at two kitchens, who changes kitchen there', async () => {
        const second = testMembership({
            id: 'test-0000-membership-0002' as ReturnType<typeof testMembership>['id'],
            organisation: testOrganisation({
                id: 'test-0000-org-0002' as ReturnType<typeof testOrganisation>['id'],
                slug: 'second-kitchen',
            }),
        });
        expect(await bar('/driver', driver([testMembership(), second]))).toHaveAccessibleName(
            'Workspaces',
        );
    });

    it('keeps Workspaces for everybody else', async () => {
        expect(await bar('/driver', kitchenManagerSession())).toHaveAccessibleName('Workspaces');
    });
});
