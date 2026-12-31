import { ApiError, apiFailure, rateLimitFailure, validationFailure } from '@healthy360/api-client';
import { otpInvalidFailure } from '@healthy360/api-client/contracts';
import type { LoginResult, MeResponse, PendingConsent } from '@healthy360/api-client';
import type {
    ActiveContext,
    Branch,
    BranchId,
    Device,
    DeviceId,
    Membership,
    MembershipId,
    MembershipRole,
    OrganisationId,
    RoleId,
} from '@healthy360/domain-types';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { Text } from 'react-native';

import { queryKeys } from '../data/query-keys.ts';
import { RedirectIfSignedIn } from '../navigation/redirect-if-signed-in.tsx';
import { withReturnTo } from '../navigation/return-to.ts';
import { useAccessState } from '../session/session-provider.tsx';
import { AreaShell } from '../shell/area-shell.tsx';
import type { ExpoRouterMock } from '../testing/expo-router-mock.ts';
import {
    TEST_USER_ID,
    kitchenManagerSession,
    testActiveContext,
    testBranch,
    testMeResponse,
    testMembership,
    testOrganisation,
    DRIVER_PERMISSIONS,
} from '../testing/session-fixtures.ts';
import { sequence } from '../testing/stub-repositories.ts';
import { renderStubScreen } from '../testing/stub-screen.tsx';
import { DevicesScreen } from './devices-screen.tsx';
import { ForbiddenScreen } from './forbidden-screen.tsx';
import { NotFoundScreen } from './not-found-screen.tsx';
import { LandingScreen } from './landing-screen.tsx';
import { OrganisationPickerScreen } from './organisation-picker-screen.tsx';
import { ProfileScreen } from './profile-screen.tsx';
import { ChangePasswordScreen } from './change-password-screen.tsx';
import { RegisterScreen } from './register-screen.tsx';
import { SignInScreen } from './sign-in-screen.tsx';
import { VerifyEmailScreen } from './verify-email-screen.tsx';
import { WorkspaceOrgSwitcher, WorkspaceSelectorScreen } from './workspace-selector-screen.tsx';

/**
 * The world these suites run in is *authored here*, not signed into.
 *
 * Every screen below is rendered by `renderStubScreen` against a declared session and a declared set
 * of repository answers, so each case states the exact server behaviour it is about — a wrong
 * password, a rate limit, a step-up demand — instead of arranging a fixture world into the state
 * that happens to produce it. Anything a screen reaches for that a case did not declare rejects with
 * `StubNotConfiguredError` naming the surface.
 */

const DIETITIAN_EMAIL = 'layla.haddad@cedarclinic.example';

const role = (key: string, name: string): MembershipRole => ({
    id: `test-0000-role-${key}` as RoleId,
    key,
    name,
});

const CEDAR_CLINIC = testOrganisation({
    id: 'test-0000-org-clinic' as OrganisationId,
    name: 'Cedar Clinic',
    slug: 'cedar-clinic',
    type: 'clinic',
});

const VERDANT_KITCHEN = testOrganisation({
    id: 'test-0000-org-kitchen' as OrganisationId,
    name: 'Verdant Kitchen',
    slug: 'verdant-kitchen',
});

const HAMRA: Branch = testBranch({
    id: 'test-0000-branch-hamra' as BranchId,
    organisationId: CEDAR_CLINIC.id,
    name: 'Hamra',
    code: 'hamra',
});

const JOUNIEH: Branch = testBranch({
    id: 'test-0000-branch-jounieh' as BranchId,
    organisationId: CEDAR_CLINIC.id,
    name: 'Jounieh',
    code: 'jounieh',
});

const AL_QUOZ: Branch = testBranch({
    id: 'test-0000-branch-al-quoz' as BranchId,
    organisationId: VERDANT_KITCHEN.id,
    name: 'Al Quoz',
    code: 'al-quoz',
});

const CLINIC_MEMBERSHIP: Membership = testMembership({
    id: 'test-0000-membership-clinic' as MembershipId,
    organisation: CEDAR_CLINIC,
    roles: [role('clinic_dietitian', 'Clinic dietitian')],
    branches: [HAMRA, JOUNIEH],
});

const KITCHEN_MEMBERSHIP: Membership = testMembership({
    id: 'test-0000-membership-kitchen' as MembershipId,
    organisation: VERDANT_KITCHEN,
    roles: [role('kitchen_manager', 'Kitchen manager')],
    branches: [AL_QUOZ],
});

/** Listed by the picker, never selectable (plan §10 step 2). */
const PENDING_MEMBERSHIP: Membership = testMembership({
    id: 'test-0000-membership-pending' as MembershipId,
    organisation: VERDANT_KITCHEN,
    status: 'pending',
    roles: [role('clinic_receptionist', 'Clinic receptionist')],
    branches: [],
});

const MARKETING_CONSENT: PendingConsent = {
    code: 'marketing_updates',
    version: '2026-01',
    required: false,
    publishedAt: '2026-01-05T00:00:00.000Z',
};

/**
 * A dietitian in two organisations plus a pending invitation, with no context chosen yet — the
 * session the picker, profile and device suites all start from.
 */
function dietitianSession(activeContext: ActiveContext | null = null): MeResponse {
    return testMeResponse({
        user: { email: DIETITIAN_EMAIL },
        profile: { displayName: 'Layla Haddad', givenName: 'Layla', familyName: 'Haddad' },
        memberships: [CLINIC_MEMBERSHIP, KITCHEN_MEMBERSHIP, PENDING_MEMBERSHIP],
        activeContext,
        pendingConsents: [MARKETING_CONSENT],
    });
}

const device = (
    slug: string,
    name: string,
    platform: Device['platform'],
    overrides: Partial<Device> = {},
): Device => ({
    id: `test-0000-device-${slug}` as DeviceId,
    userId: TEST_USER_ID,
    name,
    platform,
    lastUsedAt: '2026-08-10T18:42:00.000Z',
    isCurrent: false,
    ...overrides,
});

const LAPTOP = device('laptop', 'Chrome on Windows', 'web', { isCurrent: true });
const PHONE = device('phone', 'iPhone 16', 'ios');
const TABLET = device('tablet', 'Galaxy Tab S10', 'android');

jest.mock('expo-router', () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../testing/expo-router-mock.ts').createExpoRouterMock({ pathname: '/workspace' }),
);

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as ExpoRouterMock;

beforeEach(() => {
    // The router mock is module scoped, so navigation from one case would otherwise still be
    // recorded when the next one asserts on it.
    routerMock.__reset();
});

describe('SignInScreen', () => {
    it('validates before it ever reaches the repository', async () => {
        // `auth.login` is deliberately left unstubbed: reaching it at all would reject with
        // StubNotConfiguredError, which is exactly the failure this case is about.
        const { repositories } = await renderStubScreen(<SignInScreen />);

        await fireEvent.press(screen.getByTestId('sign-in-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('sign-in-email-error')).toBeTruthy();
        });
        expect(screen.getByTestId('sign-in-password-error')).toBeTruthy();
        expect(repositories.auth.login).not.toHaveBeenCalled();
    });

    it('shows the credentials message for a wrong password', async () => {
        await renderStubScreen(<SignInScreen />, {
            repositories: {
                auth: {
                    login: () =>
                        Promise.reject(new ApiError(apiFailure('auth.invalid_credentials'))),
                },
            },
        });

        await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'wrong');
        await fireEvent.press(screen.getByTestId('sign-in-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('sign-in-error')).toHaveTextContent(
                /do not match our records/,
            );
        });
    });

    it('reports the wait when the attempt limit is reached', async () => {
        // The allowance is the *server's* bookkeeping, so it is expressed as what the server
        // answers per attempt: the first is a plain refusal, the next one carries the wait. The
        // screen only has to render what it is told, and must not keep showing the first message.
        await renderStubScreen(<SignInScreen />, {
            repositories: {
                auth: {
                    login: sequence<LoginResult>(
                        new ApiError(apiFailure('auth.invalid_credentials')),
                        new ApiError(rateLimitFailure(30)),
                    ),
                },
            },
        });

        await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'wrong');
        await fireEvent.press(screen.getByTestId('sign-in-submit'));
        await waitFor(() => {
            expect(screen.getByTestId('sign-in-error')).toHaveTextContent(
                /do not match our records/,
            );
        });

        await fireEvent.press(screen.getByTestId('sign-in-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('sign-in-error')).toHaveTextContent(/30 seconds/);
        });
    });

    it('advances to the two-factor step instead of reporting an error', async () => {
        await renderStubScreen(<SignInScreen />, {
            repositories: {
                auth: {
                    login: async (): Promise<LoginResult> => ({
                        status: 'two_factor_required',
                        challengeId: 'test-challenge-0001',
                        recoveryCodesAvailable: true,
                    }),
                },
            },
        });

        await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');
        await fireEvent.press(screen.getByTestId('sign-in-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('two-factor-screen')).toBeTruthy();
        });
        expect(screen.queryByTestId('sign-in-error')).toBeNull();
    });

    it.each(['sign-in-email-input', 'sign-in-password-input'])(
        'signs in on Enter in %s, as the button does',
        async (field) => {
            const { repositories } = await renderStubScreen(<SignInScreen />, {
                repositories: {
                    auth: {
                        login: async (): Promise<LoginResult> => ({
                            status: 'two_factor_required',
                            challengeId: 'test-challenge-0001',
                            recoveryCodesAvailable: true,
                        }),
                    },
                },
            });

            await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
            await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');
            expect(screen.getByTestId(field)).toHaveProp('returnKeyType', 'go');
            await fireEvent(screen.getByTestId(field), 'submitEditing');

            await waitFor(() => {
                expect(screen.getByTestId('two-factor-screen')).toBeTruthy();
            });
            expect(repositories.auth.login).toHaveBeenCalledWith({
                email: DIETITIAN_EMAIL,
                password: 'password',
                remember: false,
            });
        },
    );

    it('rejects a wrong authenticator code inline on the code field', async () => {
        const { repositories } = await renderStubScreen(<SignInScreen />, {
            repositories: {
                auth: {
                    login: async (): Promise<LoginResult> => ({
                        status: 'two_factor_required',
                        challengeId: 'test-challenge-0001',
                        recoveryCodesAvailable: true,
                    }),
                    challengeTwoFactor: () =>
                        Promise.reject(
                            new ApiError(validationFailure({ code: ['That code is not right.'] })),
                        ),
                },
            },
        });

        await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');
        await fireEvent.press(screen.getByTestId('sign-in-submit'));
        await waitFor(() => screen.getByTestId('two-factor-code-input'));

        await fireEvent.changeText(screen.getByTestId('two-factor-code-input'), '000000');
        await fireEvent.press(screen.getByTestId('two-factor-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('two-factor-code-error')).toBeTruthy();
        });
        expect(repositories.auth.challengeTwoFactor).toHaveBeenCalledWith({
            challengeId: 'test-challenge-0001',
            code: '000000',
            recovery: false,
        });
    });

    it('switches the challenge between authenticator and recovery codes', async () => {
        await renderStubScreen(<SignInScreen />, {
            repositories: {
                auth: {
                    login: async (): Promise<LoginResult> => ({
                        status: 'two_factor_required',
                        challengeId: 'test-challenge-0001',
                        recoveryCodesAvailable: true,
                    }),
                },
            },
        });

        await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');
        await fireEvent.press(screen.getByTestId('sign-in-submit'));
        await waitFor(() => screen.getByTestId('two-factor-toggle-recovery'));

        await fireEvent.press(screen.getByTestId('two-factor-toggle-recovery'));
        expect(screen.getByTestId('two-factor-code-label')).toHaveTextContent(/Recovery code/);
    });
});

/**
 * The split sign-in field (AA1 decision 5).
 *
 * A kitchen employee's address is `name@kitchen.healthy360.app` and the half after the `@` is the
 * same for everyone who works there, so the screen supplies it. What these cases pin is that the
 * convenience never becomes a cage: the picker stays away when there is nothing to pick, and a
 * consumer typing a whole address anywhere still signs in.
 */
describe('SignInScreen — the staff domain', () => {
    const domains = (...entries: readonly string[]) => ({
        accessAdmin: {
            listStaffSignInDomains: async () =>
                entries.map((domain) => ({ organisationName: domain, domain })),
        },
        auth: {
            login: async (): Promise<LoginResult> => ({
                status: 'two_factor_required',
                challengeId: 'test-challenge-0001',
                recoveryCodesAvailable: true,
            }),
        },
    });

    it('renders today\u2019s plain address field when no kitchen has a domain', async () => {
        await renderStubScreen(<SignInScreen />, { repositories: domains() });

        await waitFor(() => {
            expect(screen.getByTestId('sign-in-email-input')).toBeTruthy();
        });
        expect(screen.queryByTestId('sign-in-domain')).toBeNull();
        expect(screen.queryByTestId('sign-in-local-part-input')).toBeNull();
    });

    it('fixes the one domain beside the name rather than offering a list of one', async () => {
        await renderStubScreen(<SignInScreen />, {
            repositories: domains('verdant.healthy360.app'),
        });

        await waitFor(() => {
            expect(screen.getByTestId('sign-in-local-part-input')).toBeTruthy();
        });
        expect(screen.queryByTestId('sign-in-domain')).toBeNull();
        expect(screen.getByTestId('sign-in-domain-fixed')).toHaveTextContent(
            '@verdant.healthy360.app',
        );
    });

    it('offers a picker once there is a second kitchen to choose between', async () => {
        await renderStubScreen(<SignInScreen />, {
            repositories: domains('verdant.healthy360.app', 'cedar.healthy360.app'),
        });

        await waitFor(() => {
            expect(screen.getByTestId('sign-in-domain')).toBeTruthy();
        });
        expect(screen.queryByTestId('sign-in-domain-fixed')).toBeNull();
    });

    it('composes the name and the domain into the address it submits', async () => {
        const { repositories } = await renderStubScreen(<SignInScreen />, {
            repositories: domains('verdant.healthy360.app'),
        });

        await waitFor(() => screen.getByTestId('sign-in-local-part-input'));

        await fireEvent.changeText(screen.getByTestId('sign-in-local-part-input'), 'ahmad');
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');

        expect(screen.getByTestId('sign-in-composed')).toHaveTextContent(
            /ahmad@verdant\.healthy360\.app/,
        );

        await fireEvent.press(screen.getByTestId('sign-in-submit'));

        await waitFor(() => {
            expect(repositories.auth.login).toHaveBeenCalled();
        });
        expect(repositories.auth.login).toHaveBeenCalledWith(
            expect.objectContaining({ email: 'ahmad@verdant.healthy360.app' }),
        );
    });

    it('lets a whole address typed into the name field through untouched', async () => {
        // The escape hatch that keeps a consumer out of the trap: a value carrying an `@` is
        // already an address, so nothing is appended to it.
        const { repositories } = await renderStubScreen(<SignInScreen />, {
            repositories: domains('verdant.healthy360.app'),
        });

        await waitFor(() => screen.getByTestId('sign-in-local-part-input'));

        await fireEvent.changeText(
            screen.getByTestId('sign-in-local-part-input'),
            'layla@example.com',
        );
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');

        expect(screen.getByTestId('sign-in-composed')).toHaveTextContent(/layla@example\.com/);

        await fireEvent.press(screen.getByTestId('sign-in-submit'));

        await waitFor(() => {
            expect(repositories.auth.login).toHaveBeenCalled();
        });
        expect(repositories.auth.login).toHaveBeenCalledWith(
            expect.objectContaining({ email: 'layla@example.com' }),
        );
    });

    it('gives a consumer an explicit way back to the plain address field', async () => {
        await renderStubScreen(<SignInScreen />, {
            repositories: domains('verdant.healthy360.app'),
        });

        await waitFor(() => screen.getByTestId('sign-in-use-full-email'));

        await fireEvent.press(screen.getByTestId('sign-in-use-full-email'));

        await waitFor(() => {
            expect(screen.getByTestId('sign-in-email-input')).toBeTruthy();
        });
        expect(screen.queryByTestId('sign-in-local-part-input')).toBeNull();
    });
});

describe('OrganisationPickerScreen', () => {
    it('lists every membership with its roles and status', async () => {
        await renderStubScreen(<OrganisationPickerScreen />, { session: dietitianSession() });

        await waitFor(() => {
            expect(screen.getByTestId('organisation-cedar-clinic')).toBeTruthy();
        });
        expect(screen.getByTestId('organisation-cedar-clinic-role-clinic_dietitian')).toBeTruthy();
        expect(screen.getByTestId('organisation-cedar-clinic-status')).toHaveTextContent(/active/);
    });

    it('disables a membership that is not active', async () => {
        await renderStubScreen(<OrganisationPickerScreen />, { session: dietitianSession() });

        // Non-active memberships carry a status-suffixed testID (uniqueness when the same
        // organisation appears twice) and render as a disabled, non-pressable row.
        await waitFor(() => screen.getByTestId('organisation-verdant-kitchen-pending'));
        const pending = screen.getByTestId('organisation-verdant-kitchen-pending');
        expect(
            pending.props.accessibilityState?.disabled ?? pending.props.onPress === undefined,
        ).toBeTruthy();
    });

    it('redirects a consumer with no memberships straight to the marketplace home', async () => {
        await renderStubScreen(<OrganisationPickerScreen />, {
            // A consumer: a global identity with no organisation at all (decision D1).
            session: testMeResponse(),
        });

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith('/discover');
        });
        expect(screen.queryByTestId('organisation-picker-empty')).toBeNull();
    });

    it('auto-skips when there is exactly one active membership', async () => {
        const applied = testActiveContext({
            organisationId: CEDAR_CLINIC.id,
            branchId: HAMRA.id,
            membershipId: CLINIC_MEMBERSHIP.id,
        });
        const { repositories } = await renderStubScreen(<OrganisationPickerScreen />, {
            session: testMeResponse({ memberships: [CLINIC_MEMBERSHIP], activeContext: null }),
            repositories: { context: { setContext: async () => applied } },
        });

        await waitFor(() => {
            expect(screen.getByTestId('organisation-picker-autoskip')).toBeTruthy();
        });
        // A picker with one option is a dead click, so the context is applied without a press.
        await waitFor(() => {
            expect(repositories.context.setContext).toHaveBeenCalledWith({
                organisationId: CEDAR_CLINIC.id,
            });
        });
    });

    /*
     * "Switch organisation" with one membership auto-selects the organisation already in use.
     * Naming no branch made the server forget the remembered one, and a manager of a two-branch
     * kitchen lost the kitchen and its display with nothing to pick them back from.
     */
    it('keeps the branch when the organisation chosen is the one already in use', async () => {
        const current = testActiveContext({
            organisationId: VERDANT_KITCHEN.id,
            branchId: AL_QUOZ.id,
            membershipId: KITCHEN_MEMBERSHIP.id,
        });
        const { repositories } = await renderStubScreen(<OrganisationPickerScreen />, {
            session: testMeResponse({ memberships: [KITCHEN_MEMBERSHIP], activeContext: current }),
            repositories: { context: { setContext: async () => current } },
        });

        await waitFor(() => {
            expect(repositories.context.setContext).toHaveBeenCalledWith({
                organisationId: VERDANT_KITCHEN.id,
                branchId: AL_QUOZ.id,
            });
        });
        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith('/workspace');
        });
    });

    it('applies the chosen organisation', async () => {
        const applied = testActiveContext({
            organisationId: CEDAR_CLINIC.id,
            branchId: null,
            membershipId: CLINIC_MEMBERSHIP.id,
        });
        const { repositories } = await renderStubScreen(<OrganisationPickerScreen />, {
            session: dietitianSession(),
            repositories: { context: { setContext: async () => applied } },
        });

        await waitFor(() => screen.getByTestId('organisation-cedar-clinic'));
        await fireEvent.press(screen.getAllByTestId('organisation-cedar-clinic')[0]!);

        await waitFor(() => {
            expect(repositories.context.setContext).toHaveBeenCalledWith({
                organisationId: CEDAR_CLINIC.id,
            });
        });
        // No branch came back, and the journey still continues at the workspace page: its
        // top-bar switcher opens on the choice, so there is no page in between.
        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith('/workspace');
        });
    });
});

describe('WorkspaceSelectorScreen', () => {
    /** A kitchen manager whose organisation and branch the server has already confirmed. */
    function kitchenSession(): MeResponse {
        return testMeResponse({
            memberships: [KITCHEN_MEMBERSHIP],
            activeContext: testActiveContext({
                organisationId: VERDANT_KITCHEN.id,
                branchId: AL_QUOZ.id,
                membershipId: KITCHEN_MEMBERSHIP.id,
            }),
        });
    }

    it('offers only the areas the kernel would admit, and marks the context', async () => {
        await renderStubScreen(<WorkspaceSelectorScreen />, { session: kitchenSession() });

        await waitFor(() => {
            expect(screen.getByTestId('workspace-selector-title')).toBeTruthy();
        });

        // The confirmed context is on the screen, not merely in the cache.
        await waitFor(() => {
            expect(screen.getByTestId('workspace-hero-chips')).toHaveTextContent(/Verdant Kitchen/);
        });
        expect(screen.getByTestId('workspace-hero-chips')).toHaveTextContent(/Al Quoz/);

        // The kitchen gate opens on this context; the platform-admin one does not, because the
        // server's permission set does not carry `organisation.manage_platform`.
        expect(screen.getByTestId('workspace-area-kitchen')).toBeTruthy();
        expect(screen.queryByTestId('workspace-area-platform-admin')).toBeNull();
    });

    it('offers a colleague Deliveries while they hold one', async () => {
        await renderStubScreen(<WorkspaceSelectorScreen />, {
            session: kitchenSession(),
            repositories: {
                driverJobs: {
                    countAssignedJobs: async () => 1,
                    listJobs: async () => ({ jobs: [], available: [] }),
                },
            },
        });

        expect(await screen.findByTestId('workspace-area-driver')).toBeTruthy();
        // What nobody has taken yet is a driver's to see, so its count is not on this tile.
        expect(screen.queryByTestId('workspace-area-driver-badge')).toBeNull();
    });

    it('offers none to a colleague who holds none, and never reads the run sheet', async () => {
        const { repositories } = await renderStubScreen(<WorkspaceSelectorScreen />, {
            session: kitchenSession(),
            repositories: { driverJobs: { countAssignedJobs: async () => 0 } },
        });

        await waitFor(() => {
            expect(repositories.driverJobs.countAssignedJobs).toHaveBeenCalled();
        });
        expect(await screen.findByTestId('workspace-area-kitchen')).toBeTruthy();
        expect(screen.queryByTestId('workspace-area-driver')).toBeNull();
        expect(repositories.driverJobs.listJobs).not.toHaveBeenCalled();
    });

    describe('for somebody who only drives', () => {
        const driving = (memberships: MeResponse['memberships']) =>
            testMeResponse({
                memberships,
                activeContext: testActiveContext({
                    organisationId: VERDANT_KITCHEN.id,
                    branchId: null,
                    membershipId: KITCHEN_MEMBERSHIP.id,
                    permissions: DRIVER_PERMISSIONS,
                }),
            });

        it('goes straight to the deliveries', async () => {
            await renderStubScreen(<WorkspaceSelectorScreen />, {
                session: driving([KITCHEN_MEMBERSHIP]),
            });

            await waitFor(() => {
                expect(routerMock.__redirect).toHaveBeenCalledWith('/driver');
            });
        });

        it('keeps the page, and its kitchen switcher, for a driver at two kitchens', async () => {
            await renderStubScreen(<WorkspaceSelectorScreen />, {
                session: driving([KITCHEN_MEMBERSHIP, CLINIC_MEMBERSHIP]),
                repositories: {
                    driverJobs: { listJobs: async () => ({ jobs: [], available: [] }) },
                },
            });

            expect(await screen.findByTestId('workspace-area-driver')).toBeTruthy();
            expect(screen.queryByTestId('workspace-area-customer')).toBeNull();
            expect(routerMock.__redirect).not.toHaveBeenCalledWith('/driver');
        });
    });

    it('sends a shopper to the shop, never drawing the page', async () => {
        await renderStubScreen(<WorkspaceSelectorScreen />, { session: testMeResponse() });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith('/discover');
        });
        expect(screen.queryByTestId('workspace-selector-title')).toBeNull();
    });

    describe('greeting', () => {
        /*
         * Only the clock is faked. The stub screen's queries and `waitFor` run on real timers, and
         * faking those as well would leave every pending answer waiting on a clock nobody advances.
         */
        function setClock(now: Date): void {
            jest.useFakeTimers({
                now,
                doNotFake: [
                    'hrtime',
                    'nextTick',
                    'performance',
                    'queueMicrotask',
                    'requestAnimationFrame',
                    'cancelAnimationFrame',
                    'requestIdleCallback',
                    'cancelIdleCallback',
                    'setImmediate',
                    'clearImmediate',
                    'setInterval',
                    'clearInterval',
                    'setTimeout',
                    'clearTimeout',
                ],
            });
        }

        afterEach(() => {
            jest.useRealTimers();
        });

        it('greets the person by first name for the morning, with the date and time', async () => {
            setClock(new Date(2026, 9, 25, 9, 5));
            await renderStubScreen(<WorkspaceSelectorScreen />, { session: kitchenSession() });

            // The first frame is drawn before the session answers, so wait for the name.
            await waitFor(() => {
                expect(screen.getByTestId('workspace-hero-title')).toHaveTextContent(
                    'Good morning, Test',
                );
            });
            const today = screen.getByTestId('workspace-hero-subtitle');
            expect(today).toHaveTextContent(/Sunday/);
            expect(today).toHaveTextContent(/2026/);
            expect(today).toHaveTextContent(/9:05/);
        });

        it('says good evening after six, and through the small hours', async () => {
            setClock(new Date(2026, 9, 25, 2, 30));
            await renderStubScreen(<WorkspaceSelectorScreen />, { session: kitchenSession() });

            await waitFor(() => {
                expect(screen.getByTestId('workspace-hero-title')).toHaveTextContent(
                    'Good evening, Test',
                );
            });
        });
    });

    it('offers a switch back to the organisation picker', async () => {
        await renderStubScreen(<WorkspaceOrgSwitcher />, { session: kitchenSession() });

        await fireEvent.press(await screen.findByTestId('workspace-org-trigger'));
        await fireEvent.press(await screen.findByTestId('workspace-switch-organisation'));
        expect(routerMock.__push).toHaveBeenCalledWith('/select-organisation');
    });

    /*
     * An organisation-wide member of a two-branch kitchen starts with no branch. The choice is
     * made in the switcher, which opens on it unasked, rather than on a page of its own.
     */
    it('opens on the branch choice when several are on offer and none is chosen', async () => {
        const marina = { ...AL_QUOZ, id: 'branch-marina' as typeof AL_QUOZ.id, name: 'Marina' };
        const membership = { ...KITCHEN_MEMBERSHIP, branchId: null, branches: [AL_QUOZ, marina] };
        const context = testActiveContext({
            organisationId: VERDANT_KITCHEN.id,
            branchId: null,
            membershipId: membership.id,
        });
        const { repositories } = await renderStubScreen(<WorkspaceOrgSwitcher />, {
            session: testMeResponse({ memberships: [membership], activeContext: context }),
            repositories: {
                context: { setContext: async () => ({ ...context, branchId: marina.id }) },
            },
        });

        // No press on the trigger: the menu is already open, and the button says what is wanted.
        const option = await screen.findByTestId(`workspace-branch-${marina.id}`);
        expect(screen.getByTestId('workspace-org-trigger')).toHaveTextContent(/Choose a branch/);

        await fireEvent.press(option);
        await waitFor(() => {
            expect(repositories.context.setContext).toHaveBeenCalledWith({
                organisationId: VERDANT_KITCHEN.id,
                branchId: marina.id,
            });
        });
        expect(routerMock.__push).not.toHaveBeenCalledWith('/select-branch');
    });

    it('offers the profile as a card beside the areas', async () => {
        await renderStubScreen(<WorkspaceSelectorScreen />, { session: kitchenSession() });

        await fireEvent.press(await screen.findByTestId('workspace-profile'));
        expect(routerMock.__push).toHaveBeenCalledWith('/profile');
    });
});

describe('ProfileScreen', () => {
    it('renders the account, memberships and consents read-only', async () => {
        await renderStubScreen(<ProfileScreen />, { session: dietitianSession() });

        await waitFor(() => {
            expect(screen.getByTestId('profile-email')).toHaveTextContent(DIETITIAN_EMAIL);
        });
        expect(screen.getByTestId('profile-display-name')).toHaveTextContent(/Layla Haddad/);
        expect(screen.getByTestId('profile-membership-cedar-clinic')).toBeTruthy();
        expect(screen.getByTestId('profile-consent-marketing_updates')).toBeTruthy();
    });

    it('says so plainly when no organisation has been chosen', async () => {
        await renderStubScreen(<ProfileScreen />, { session: dietitianSession(null) });

        await waitFor(() => {
            expect(screen.getByTestId('profile-no-context')).toBeTruthy();
        });
    });

    it('edits nothing itself, but takes the reader to the password page', async () => {
        await renderStubScreen(<ProfileScreen />, { session: dietitianSession() });
        await waitFor(() => screen.getByTestId('profile-change-password'));

        await fireEvent.press(screen.getByTestId('profile-change-password'));
        expect(routerMock.__push).toHaveBeenCalledWith('/change-password');
    });

    it('names the language rather than printing its code', async () => {
        await renderStubScreen(<ProfileScreen />, { session: dietitianSession() });

        await waitFor(() => {
            expect(screen.getByTestId('profile-locale')).not.toHaveTextContent(/^(en|ar)$/);
        });
    });
});

describe('DevicesScreen', () => {
    it('lists the sessions and marks the current one', async () => {
        await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: { devices: { list: async () => [LAPTOP, PHONE, TABLET] } },
        });

        await waitFor(() => {
            expect(screen.getByTestId(`device-${LAPTOP.id}`)).toBeTruthy();
        });
        expect(screen.getByTestId(`device-${LAPTOP.id}-current`)).toBeTruthy();
        expect(screen.getByTestId(`device-${PHONE.id}-revoke`)).toBeTruthy();
    });

    it('sets this session apart from the ones to prune', async () => {
        await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: { devices: { list: async () => [LAPTOP, PHONE, TABLET] } },
        });
        await waitFor(() => screen.getByTestId('devices-others'));

        const others = within(screen.getByTestId('devices-others'));
        expect(others.queryByTestId(`device-${LAPTOP.id}`)).toBeNull();
        expect(others.getByTestId(`device-${PHONE.id}`)).toBeTruthy();
        expect(others.getByTestId(`device-${TABLET.id}`)).toBeTruthy();
        // The session in hand has nothing to revoke from here.
        expect(screen.queryByTestId(`device-${LAPTOP.id}-revoke`)).toBeNull();
    });

    it('points at the second step — the password — under a list worth pruning', async () => {
        await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: { devices: { list: async () => [LAPTOP, PHONE] } },
        });
        await waitFor(() => screen.getByTestId('devices-unrecognised'));

        await fireEvent.press(screen.getByTestId('devices-change-password'));
        expect(routerMock.__push).toHaveBeenCalledWith('/change-password');
    });

    it('says this is the only session, and drops the note, when it is', async () => {
        await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: { devices: { list: async () => [LAPTOP] } },
        });

        await waitFor(() => {
            expect(screen.getByTestId('devices-others-empty')).toBeTruthy();
        });
        expect(screen.queryByTestId('devices-unrecognised')).toBeNull();
    });

    it('signs out every other session after a confirmation, and leaves this one', async () => {
        const revoke = jest.fn(() => Promise.resolve());

        await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: { devices: { list: async () => [LAPTOP, PHONE, TABLET], revoke } },
        });
        await waitFor(() => screen.getByTestId('devices-revoke-others'));

        await fireEvent.press(screen.getByTestId('devices-revoke-others'));
        await fireEvent.press(screen.getByTestId('revoke-others-dialog-confirm'));

        await waitFor(() => {
            expect(revoke).toHaveBeenCalledTimes(2);
        });
        expect(revoke).not.toHaveBeenCalledWith(LAPTOP.id);
    });

    it('asks for confirmation before revoking', async () => {
        await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: { devices: { list: async () => [LAPTOP, PHONE, TABLET] } },
        });
        await waitFor(() => screen.getByTestId(`device-${PHONE.id}-revoke`));

        await fireEvent.press(screen.getByTestId(`device-${PHONE.id}-revoke`));
        expect(screen.getByTestId('revoke-dialog')).toBeTruthy();
        expect(screen.getByTestId('revoke-dialog-confirm')).toBeTruthy();
    });

    /**
     * The step-up loop is the interesting behaviour: a 403 opens the password prompt, and the
     * original revocation is retried automatically once the password is confirmed.
     */
    it('opens the step-up prompt when the server demands one', async () => {
        await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: {
                devices: {
                    list: async () => [LAPTOP, PHONE, TABLET],
                    revoke: () => Promise.reject(new ApiError(apiFailure('auth.step_up_required'))),
                },
            },
        });
        await waitFor(() => screen.getByTestId(`device-${PHONE.id}-revoke`));

        await fireEvent.press(screen.getByTestId(`device-${PHONE.id}-revoke`));
        await fireEvent.press(screen.getByTestId('revoke-dialog-confirm'));

        await waitFor(() => {
            expect(screen.getByTestId('step-up-dialog')).toBeTruthy();
        });
        expect(screen.getByTestId('step-up-password-input')).toBeTruthy();
    });

    it('rejects a wrong step-up password inline and keeps the device', async () => {
        const { repositories } = await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: {
                devices: {
                    list: async () => [LAPTOP, PHONE, TABLET],
                    revoke: () => Promise.reject(new ApiError(apiFailure('auth.step_up_required'))),
                },
                auth: {
                    confirmPassword: () =>
                        Promise.reject(
                            new ApiError(
                                validationFailure({
                                    password: ['That password is not right.'],
                                }),
                            ),
                        ),
                },
            },
        });
        await waitFor(() => screen.getByTestId(`device-${PHONE.id}-revoke`));

        await fireEvent.press(screen.getByTestId(`device-${PHONE.id}-revoke`));
        await fireEvent.press(screen.getByTestId('revoke-dialog-confirm'));
        await waitFor(() => screen.getByTestId('step-up-password-input'));

        await fireEvent.changeText(screen.getByTestId('step-up-password-input'), 'nope');
        await fireEvent.press(screen.getByTestId('step-up-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('step-up-password-error')).toBeTruthy();
        });
        expect(await repositories.devices.list()).toHaveLength(3);
    });

    it('retries the revocation automatically after the password is confirmed', async () => {
        // The world the screen changes: a closure the stub reads on every list, so the revocation
        // is a real mutation the refetch can observe rather than a call count.
        let remaining: readonly Device[] = [LAPTOP, PHONE, TABLET];

        const { repositories } = await renderStubScreen(<DevicesScreen />, {
            session: dietitianSession(),
            repositories: {
                devices: {
                    list: async () => remaining,
                    // The first attempt is refused for a step-up; the retry after the password is
                    // confirmed actually removes the device.
                    revoke: sequence<void>(
                        new ApiError(apiFailure('auth.step_up_required')),
                        () => {
                            remaining = remaining.filter((entry) => entry.id !== PHONE.id);
                        },
                    ),
                },
                auth: {
                    confirmPassword: async () => ({
                        confirmedUntil: '2026-08-11T10:15:00.000Z',
                    }),
                },
            },
        });
        await waitFor(() => screen.getByTestId(`device-${PHONE.id}-revoke`));

        await fireEvent.press(screen.getByTestId(`device-${PHONE.id}-revoke`));
        await fireEvent.press(screen.getByTestId('revoke-dialog-confirm'));
        await waitFor(() => screen.getByTestId('step-up-password-input'));

        await fireEvent.changeText(screen.getByTestId('step-up-password-input'), 'password');
        await fireEvent.press(screen.getByTestId('step-up-submit'));

        // No second press of "Revoke": the intent was already expressed. The world change is
        // the durable fact; the toast auto-dismisses, so it is asserted inside the SAME retry
        // window rather than afterwards (outside, worker contention loses the race - it did).
        await waitFor(async () => {
            expect(await repositories.devices.list()).toHaveLength(2);
            expect(screen.getByTestId('device-revoked-toast')).toBeTruthy();
        });
    });
});

/**
 * The mail carries a link *and* six digits (D-036), and the digits are the half a native client
 * can finish on: the link opens a browser and the trip back loses the session often enough to be
 * where onboarding is abandoned. So the screen has to accept a typed code, and the endpoints it
 * types into name no challenge — the server holds the only live one.
 */
/**
 * Change password, from inside a live session (AA1 decision 6).
 *
 * The screen has two voices for one form. An account an administrator opened is carrying a
 * password somebody else also knows, and the copy says so; anybody arriving by choice gets an
 * ordinary settings form. The difference is the whole reason the screen is not just the reset one
 * with the token fields hidden.
 */
describe('ChangePasswordScreen', () => {
    it('reads as an obligation when the change is being forced', async () => {
        await renderStubScreen(<ChangePasswordScreen />, {
            session: testMeResponse({ user: { mustChangePassword: true } }),
        });

        // The route's `<Gate>` holds a restoring session, so in the application the screen never
        // renders before `/me` has answered. Rendered bare, it settles a tick later.
        await waitFor(() => {
            expect(screen.getByTestId('change-password-title')).toHaveTextContent(
                'Choose your own password',
            );
        });
    });

    it('reads as an ordinary settings form for somebody who came by choice', async () => {
        await renderStubScreen(<ChangePasswordScreen />);

        await waitFor(() => {
            expect(screen.getByTestId('change-password-title')).toHaveTextContent(
                'Change your password',
            );
        });
        expect(screen.getByTestId('change-password-cancel')).toBeTruthy();
    });

    it('sends the old password with the new one and keeps the session', async () => {
        // `current_password` is required even when the change is forced: a session is not a
        // password, and the point of the route is to take the old one away from whoever else has it.
        const { repositories } = await renderStubScreen(<ChangePasswordScreen />, {
            session: testMeResponse({ user: { mustChangePassword: true } }),
            repositories: { auth: { updatePassword: jest.fn().mockResolvedValue(undefined) } },
        });

        await waitFor(() => screen.getByTestId('change-password-current-input'));

        await fireEvent.changeText(
            screen.getByTestId('change-password-current-input'),
            'handed-over-once',
        );
        await fireEvent.changeText(
            screen.getByTestId('change-password-new-input'),
            'a-much-better-secret-9',
        );
        await fireEvent.changeText(
            screen.getByTestId('change-password-confirmation-input'),
            'a-much-better-secret-9',
        );
        await fireEvent.press(screen.getByTestId('change-password-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('change-password-success-title')).toBeTruthy();
        });
        expect(repositories.auth.updatePassword).toHaveBeenCalledWith({
            currentPassword: 'handed-over-once',
            password: 'a-much-better-secret-9',
            passwordConfirmation: 'a-much-better-secret-9',
        });
    });

    it('refuses a confirmation that does not match, without asking the server', async () => {
        const { repositories } = await renderStubScreen(<ChangePasswordScreen />);

        await waitFor(() => screen.getByTestId('change-password-current-input'));

        await fireEvent.changeText(screen.getByTestId('change-password-current-input'), 'old-one');
        await fireEvent.changeText(
            screen.getByTestId('change-password-new-input'),
            'a-much-better-secret-9',
        );
        await fireEvent.changeText(
            screen.getByTestId('change-password-confirmation-input'),
            'a-much-better-secret-8',
        );
        await fireEvent.press(screen.getByTestId('change-password-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('change-password-confirmation-error')).toBeTruthy();
        });
        expect(repositories.auth.updatePassword).not.toHaveBeenCalled();
    });
});

describe('VerifyEmailScreen', () => {
    const unverified = (): MeResponse => testMeResponse({ user: { emailVerifiedAt: null } });

    it('spends a typed code against the account', async () => {
        const { repositories } = await renderStubScreen(<VerifyEmailScreen />, {
            session: unverified(),
            repositories: { verification: { verifyEmailPasscode: async () => undefined } },
        });

        await waitFor(() => screen.getByTestId('verify-email-code-input'));

        await fireEvent.changeText(screen.getByTestId('verify-email-code-input'), '123456');
        await fireEvent.press(screen.getByTestId('verify-email-submit'));

        await waitFor(() => {
            expect(repositories.verification.verifyEmailPasscode).toHaveBeenCalledWith({
                code: '123456',
            });
        });
    });

    /** The server knows whether the code was wrong, expired or spent; each has its own remedy. */
    it('reports the refusal on the field and asks the server for another code', async () => {
        const { repositories } = await renderStubScreen(<VerifyEmailScreen />, {
            session: unverified(),
            repositories: {
                verification: {
                    verifyEmailPasscode: () => Promise.reject(new ApiError(otpInvalidFailure(2))),
                },
            },
        });

        await waitFor(() => screen.getByTestId('verify-email-code-input'));
        await fireEvent.changeText(screen.getByTestId('verify-email-code-input'), '000000');
        await fireEvent.press(screen.getByTestId('verify-email-submit'));

        await waitFor(() => {
            expect(screen.getByTestId('verify-email-code-error')).toBeTruthy();
        });

        // Unstubbed on purpose: what matters is which endpoint the button reaches for, and a
        // stubbed-out surface rejects loudly rather than quietly doing nothing.
        await fireEvent.press(screen.getByTestId('verify-email-resend'));
        await waitFor(() => {
            expect(repositories.verification.sendEmailPasscode).toHaveBeenCalled();
        });
    });

    it('offers nothing to confirm once the address is confirmed', async () => {
        await renderStubScreen(<VerifyEmailScreen />, { session: testMeResponse() });

        await waitFor(() => screen.getByTestId('verify-email-verified'));
        expect(screen.queryByTestId('verify-email-code-input')).toBeNull();
    });
});

describe('ForbiddenScreen', () => {
    it('translates the denial reason and names each missing permission by its label', async () => {
        await renderStubScreen(
            <ForbiddenScreen
                reason="permission_missing"
                missing={['audit.view_organisation', 'organisation.manage_platform']}
            />,
        );

        expect(screen.getByTestId('forbidden-reason-title')).toHaveTextContent(
            /You do not have access/,
        );
        // The raw reason code is no longer shown to a person.
        expect(screen.queryByTestId('forbidden-reason-code')).toBeNull();
        expect(screen.queryByText('permission_missing')).toBeNull();
        expect(screen.getByTestId('forbidden-missing-audit.view_organisation')).toHaveTextContent(
            'See the audit trail',
        );
        // A key with no catalogue label (an entitlement, say) falls back to the key itself.
        expect(
            screen.getByTestId('forbidden-missing-organisation.manage_platform'),
        ).toHaveTextContent('organisation.manage_platform');
    });

    it('offers a way out rather than a dead end', async () => {
        await renderStubScreen(<ForbiddenScreen reason="entitlement_missing" />, {
            session: testMeResponse({
                memberships: [testMembership()],
                activeContext: testActiveContext(),
            }),
        });

        expect(await screen.findByTestId('forbidden-workspace')).toBeTruthy();
        expect(screen.getByTestId('forbidden-switch-organisation')).toBeTruthy();
    });

    /*
     * A shopper was offered the staff exits too: "Go to your workspace" opened the staff workspace
     * selector, and the organisation picker spun and then sent them to the shop (AUTH-18).
     */
    it('offers a shopper Back and the marketplace home instead of staff exits', async () => {
        await renderStubScreen(<ForbiddenScreen reason="entitlement_missing" />, {
            session: testMeResponse(),
        });

        await fireEvent.press(await screen.findByTestId('forbidden-home'));
        expect(screen.getByTestId('forbidden-home')).toHaveTextContent('Go to Discover');
        expect(routerMock.__replace).toHaveBeenCalledWith('/discover');
        expect(screen.queryByTestId('forbidden-workspace')).toBeNull();
        expect(screen.queryByTestId('forbidden-switch-organisation')).toBeNull();

        // No history after a deep link or a refresh, so Back lands on the shop rather than nowhere.
        await fireEvent.press(screen.getByTestId('forbidden-back'));
        expect(routerMock.__replace).toHaveBeenLastCalledWith('/discover');
    });
});

describe('NotFoundScreen', () => {
    it('wears the shop’s header and offers Back and the marketplace home (AUTH-18)', async () => {
        routerMock.__set({ canGoBack: true });
        await renderStubScreen(<NotFoundScreen />);

        expect(screen.getByTestId('marketplace-shell')).toBeTruthy();
        expect(screen.getByTestId('not-found-title')).toHaveTextContent('Page not found');

        await fireEvent.press(screen.getByTestId('not-found-back'));
        expect(routerMock.__router.back).toHaveBeenCalledTimes(1);

        await fireEvent.press(screen.getByTestId('not-found-home'));
        expect(routerMock.__replace).toHaveBeenCalledWith('/discover');
        // Never the launch resolver, which sends an unconfirmed account to verification.
        expect(routerMock.__push).not.toHaveBeenCalledWith('/');
    });
});

/* ── the sign-in round trip (AUTH-02, 05, 07; ACCOUNT-10) ───────────────────────────────────── */

/**
 * Every authentication ends by replacing itself with `/?returnTo=…`, and the landing decides
 * whether the session may go there yet. These cases pin both halves: what each auth screen hands
 * the landing, and what the landing does with it.
 */
const CHECKOUT = '/customer/checkout?channel=web-shop';

const SESSION = { token: 'test-token-0001', userId: TEST_USER_ID, expiresAt: null } as const;
const SIGNED_IN: LoginResult = { status: 'authenticated', session: SESSION };

async function signIn(returnTo?: string) {
    const harness = await renderStubScreen(<SignInScreen returnTo={returnTo} />, {
        repositories: { auth: { login: async () => SIGNED_IN } },
    });
    await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
    await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    return harness;
}

describe('SignInScreen — where it finishes', () => {
    it('finishes through the landing, carrying the page that sent the person here', async () => {
        await signIn(CHECKOUT);

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(withReturnTo('/', CHECKOUT));
        });
    });

    it('still finishes at `/` when nothing sent the person here', async () => {
        await signIn();

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith('/');
        });
    });

    it('ignores a return that would leave the application', async () => {
        await signIn('//evil.example/phish');

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith('/');
        });
    });

    it('finishes the second factor the same way', async () => {
        await renderStubScreen(<SignInScreen returnTo={CHECKOUT} />, {
            repositories: {
                auth: {
                    login: async (): Promise<LoginResult> => ({
                        status: 'two_factor_required',
                        challengeId: 'test-challenge-0001',
                        recoveryCodesAvailable: true,
                    }),
                    challengeTwoFactor: async () => SESSION,
                },
            },
        });

        await fireEvent.changeText(screen.getByTestId('sign-in-email-input'), DIETITIAN_EMAIL);
        await fireEvent.changeText(screen.getByTestId('sign-in-password-input'), 'password');
        await fireEvent.press(screen.getByTestId('sign-in-submit'));
        await waitFor(() => screen.getByTestId('two-factor-code-input'));
        await fireEvent.changeText(screen.getByTestId('two-factor-code-input'), '123456');
        await fireEvent.press(screen.getByTestId('two-factor-submit'));

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(withReturnTo('/', CHECKOUT));
        });
    });

    it('keeps browsing back to a public page by popping to it', async () => {
        await renderStubScreen(<SignInScreen returnTo="/meals?diet=vegan" />);

        await fireEvent.press(screen.getByTestId('sign-in-keep-browsing'));
        expect(routerMock.__router.dismissTo).toHaveBeenCalledWith('/meals?diet=vegan');
        expect(routerMock.__replace).not.toHaveBeenCalled();
    });

    it('keeps browsing away from a gated page: Back, or the home after a cold start', async () => {
        await renderStubScreen(<SignInScreen returnTo={CHECKOUT} />);

        await fireEvent.press(screen.getByTestId('sign-in-keep-browsing'));
        expect(routerMock.__replace).toHaveBeenCalledWith('/discover');
        expect(routerMock.__router.dismissTo).not.toHaveBeenCalled();

        routerMock.__set({ canGoBack: true });
        await fireEvent.press(screen.getByTestId('sign-in-keep-browsing'));
        expect(routerMock.__router.back).toHaveBeenCalledTimes(1);
    });
});

describe('RegisterScreen — where it finishes', () => {
    it('hands the return on to email confirmation', async () => {
        await renderStubScreen(<RegisterScreen returnTo={CHECKOUT} />, {
            repositories: {
                auth: {
                    register: async () => ({ session: SESSION, emailVerified: false }),
                },
            },
        });

        await fireEvent.changeText(screen.getByTestId('register-name-input'), 'Rana Saleh');
        await fireEvent.changeText(screen.getByTestId('register-email-input'), DIETITIAN_EMAIL);
        await fireEvent.changeText(
            screen.getByTestId('register-password-input'),
            'a-much-better-secret-9',
        );
        await fireEvent.changeText(
            screen.getByTestId('register-password-confirmation-input'),
            'a-much-better-secret-9',
        );
        await fireEvent.press(screen.getByTestId('register-accept-terms-control'));
        await fireEvent.press(screen.getByTestId('register-accept-privacy-control'));
        await fireEvent.press(screen.getByTestId('register-submit'));

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                withReturnTo('/verify-email', CHECKOUT),
            );
        });
    });

    it('offers the same way back to the shop as sign-in', async () => {
        await renderStubScreen(<RegisterScreen returnTo="/kitchens" />);

        await fireEvent.press(screen.getByTestId('register-keep-browsing'));
        expect(routerMock.__router.dismissTo).toHaveBeenCalledWith('/kitchens');
    });
});

describe('VerifyEmailScreen — where it finishes', () => {
    it('continues to the page the person was on their way to', async () => {
        await renderStubScreen(<VerifyEmailScreen returnTo={CHECKOUT} />, {
            session: testMeResponse(),
        });

        await fireEvent.press(await screen.findByTestId('verify-email-continue'));
        expect(routerMock.__replace).toHaveBeenCalledWith(withReturnTo('/', CHECKOUT));
    });

    it('lets an unconfirmed person keep browsing without signing out', async () => {
        await renderStubScreen(<VerifyEmailScreen returnTo="/meals" />, {
            session: testMeResponse({ user: { emailVerifiedAt: null } }),
        });

        await fireEvent.press(await screen.findByTestId('verify-email-keep-browsing'));
        expect(routerMock.__router.dismissTo).toHaveBeenCalledWith('/meals');
    });
});

describe('RedirectIfSignedIn', () => {
    const form = (
        <RedirectIfSignedIn returnTo="/meals">
            <Text testID="auth-form">form</Text>
        </RedirectIfSignedIn>
    );

    it('sends a visitor who is already signed in on, with their return', async () => {
        await renderStubScreen(form, { session: testMeResponse() });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith(withReturnTo('/', '/meals'));
        });
    });

    it('shows the form to somebody signed out', async () => {
        await renderStubScreen(form);

        expect(await screen.findByTestId('auth-form')).toBeTruthy();
        expect(routerMock.__redirect).not.toHaveBeenCalled();
    });
});

describe('ChangePasswordScreen — the two ways out', () => {
    async function change(session: MeResponse, returnTo?: string) {
        const { queryClient } = await renderStubScreen(
            <ChangePasswordScreen returnTo={returnTo} />,
            {
                session,
                repositories: { auth: { updatePassword: jest.fn().mockResolvedValue(undefined) } },
            },
        );
        // Forced or by choice is read from `/me`, and fixed at submit: wait for it to answer.
        await waitFor(() => {
            expect(queryClient.getQueryData(queryKeys.me())).toBeDefined();
        });
        await waitFor(() => screen.getByTestId('change-password-current-input'));
        await fireEvent.changeText(screen.getByTestId('change-password-current-input'), 'old-one');
        await fireEvent.changeText(
            screen.getByTestId('change-password-new-input'),
            'a-much-better-secret-9',
        );
        await fireEvent.changeText(
            screen.getByTestId('change-password-confirmation-input'),
            'a-much-better-secret-9',
        );
        await fireEvent.press(screen.getByTestId('change-password-submit'));
        await fireEvent.press(await screen.findByTestId('change-password-continue'));
    }

    it('returns a voluntary change to the page that opened it', async () => {
        await change(testMeResponse(), '/customer/account?section=profile');

        expect(routerMock.__router.dismissTo).toHaveBeenCalledWith(
            '/customer/account?section=profile',
        );
        expect(routerMock.__replace).not.toHaveBeenCalledWith('/');
    });

    it('cancels a voluntary change back where it came from', async () => {
        await renderStubScreen(
            <ChangePasswordScreen returnTo="/customer/account?section=profile" />,
            {
                session: testMeResponse(),
            },
        );

        await fireEvent.press(await screen.findByTestId('change-password-cancel'));
        expect(routerMock.__router.dismissTo).toHaveBeenCalledWith(
            '/customer/account?section=profile',
        );
    });

    it('keeps the forced change as it was: no Cancel, and on through the landing', async () => {
        await renderStubScreen(<ChangePasswordScreen />, {
            session: testMeResponse({ user: { mustChangePassword: true } }),
        });
        // Rendered bare, the screen reads the flag a tick after `/me` answers.
        await waitFor(() => {
            expect(screen.getByTestId('change-password-title')).toHaveTextContent(
                'Choose your own password',
            );
        });
        expect(screen.queryByTestId('change-password-cancel')).toBeNull();
    });

    it('finishes a forced change through the landing, carrying its return', async () => {
        await change(testMeResponse({ user: { mustChangePassword: true } }), CHECKOUT);

        expect(routerMock.__replace).toHaveBeenCalledWith(withReturnTo('/', CHECKOUT));
    });
});

describe('LandingScreen — the return', () => {
    it('goes on to the return once the session may be there, popping rather than stacking', async () => {
        await renderStubScreen(<LandingScreen returnTo={CHECKOUT} />, {
            session: testMeResponse(),
        });

        await waitFor(() => {
            expect(routerMock.__router.dismissTo).toHaveBeenCalledWith(CHECKOUT);
        });
        expect(routerMock.__redirect).not.toHaveBeenCalled();
    });

    it('confirms the email address first, carrying the return through it', async () => {
        await renderStubScreen(<LandingScreen returnTo={CHECKOUT} />, {
            session: testMeResponse({ user: { emailVerifiedAt: null } }),
        });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith(
                withReturnTo('/verify-email', CHECKOUT),
            );
        });
    });

    it('changes a forced password first, carrying the return through it', async () => {
        await renderStubScreen(<LandingScreen returnTo={CHECKOUT} />, {
            session: testMeResponse({ user: { mustChangePassword: true } }),
        });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith(
                withReturnTo('/change-password', CHECKOUT),
            );
        });
    });

    it('lands on the home instead of a return into an area the session cannot open', async () => {
        await renderStubScreen(<LandingScreen returnTo="/kitchen/orders" />, {
            session: testMeResponse(),
        });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith('/discover');
        });
        expect(routerMock.__router.dismissTo).not.toHaveBeenCalled();
    });

    it('sends staff to the workspace page, not back to the shop page they signed in from', async () => {
        await renderStubScreen(<LandingScreen returnTo="/meals?diet=vegan" />, {
            session: kitchenManagerSession(),
        });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith('/workspace');
        });
        expect(routerMock.__router.dismissTo).not.toHaveBeenCalled();
    });

    it('still takes staff on to a workspace page they were sent to', async () => {
        await renderStubScreen(<LandingScreen returnTo="/kitchen/orders" />, {
            session: kitchenManagerSession(),
        });

        await waitFor(() => {
            expect(routerMock.__router.dismissTo).toHaveBeenCalledWith('/kitchen/orders');
        });
    });

    it('lands a shopper on the shop, not on a return to the workspace page', async () => {
        await renderStubScreen(<LandingScreen returnTo="/workspace" />, {
            session: testMeResponse(),
        });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith('/discover');
        });
        expect(routerMock.__router.dismissTo).not.toHaveBeenCalled();
    });

    it('still takes staff on to the workspace page', async () => {
        await renderStubScreen(<LandingScreen returnTo="/workspace" />, {
            session: kitchenManagerSession(),
        });

        await waitFor(() => {
            expect(routerMock.__router.dismissTo).toHaveBeenCalledWith('/workspace');
        });
    });

    it('lands as it always did with no return', async () => {
        await renderStubScreen(<LandingScreen />, { session: testMeResponse() });

        await waitFor(() => {
            expect(routerMock.__redirect).toHaveBeenCalledWith('/discover');
        });
    });
});

describe('AreaShell — the Workspaces button', () => {
    /** Drawn once `/me` has arrived, so an absent button is a decision rather than a race. */
    function SessionLoaded() {
        const { emailVerified } = useAccessState();
        return emailVerified ? <Text testID="session-loaded">loaded</Text> : null;
    }

    async function devicesPage(session: MeResponse) {
        routerMock.__set({ pathname: '/devices' });
        await renderStubScreen(
            <AreaShell area="auth" variant="workspace" unguarded testID="workspace-shell">
                <SessionLoaded />
            </AreaShell>,
            { session },
        );
        await waitFor(() => {
            expect(screen.getByTestId('session-loaded')).toBeTruthy();
        });
    }

    it('leads staff back to the workspace page', async () => {
        await devicesPage(kitchenManagerSession());

        expect(screen.getByTestId('workspaces-button')).toBeTruthy();
    });

    it('is not offered to a shopper, who has no workspace page', async () => {
        await devicesPage(testMeResponse());

        expect(screen.queryByTestId('workspaces-button')).toBeNull();
    });
});
