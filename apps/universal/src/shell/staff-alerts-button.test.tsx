import type { StaffAlert, StaffAlertList } from '@healthy360/api-client/contracts';
import type { OrderId } from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { queryKeys } from '../data/query-keys.ts';
import { playAlertTone } from '../features/kds/alert-tone.ts';
import {
    ORDER_SUPERVISE_PERMISSION,
    ORDER_VIEW_PERMISSION,
    PRODUCTION_VIEW_PERMISSION,
} from '../features/kitchen-admin/entity-registry.ts';
import { useUnsavedGuard } from '../navigation/use-unsaved-guard.ts';
import { useAccessState } from '../session/session-provider.tsx';
import type { ExpoRouterMock } from '../testing/expo-router-mock.ts';
import { kitchenManagerSession, testActiveContext } from '../testing/session-fixtures.ts';
import { renderStubScreen } from '../testing/stub-screen.tsx';
import { StaffAlertsButton, alertSeenKey, freshAlerts } from './staff-alerts-button.tsx';

jest.mock('expo-router', () =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../testing/expo-router-mock.ts').createExpoRouterMock({
        pathname: '/kitchen/stock',
    }),
);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as ExpoRouterMock;

jest.mock('../features/kds/alert-tone.ts', () => ({ playAlertTone: jest.fn() }));

function alert(id: string, overrides: Partial<StaffAlert> = {}): StaffAlert {
    return {
        id,
        type: 'delivery_failed',
        orderId: `order-${id}` as OrderId,
        orderNumber: `H-${id}`,
        severe: false,
        readAt: null,
        createdAt: '2026-11-02T09:00:00Z',
        ...overrides,
    };
}

function list(...alerts: readonly StaffAlert[]): StaffAlertList {
    return { alerts, unreadCount: alerts.filter((row) => row.readAt === null).length };
}

const SUPERVISOR = kitchenManagerSession({
    // With the pages the alerts below open: an alert offers no way to a page that would refuse.
    activeContext: testActiveContext({
        permissions: [
            ORDER_SUPERVISE_PERMISSION,
            ORDER_VIEW_PERMISSION,
            PRODUCTION_VIEW_PERMISSION,
        ],
    }),
});

/** Appears once `me()` has landed, so an absent bell means refused rather than not yet known. */
function SessionSettled() {
    return useAccessState().organisation === undefined ? null : <View testID="session-settled" />;
}

/** An editor with unsaved work on the page, for `guardNavigation` to stop at. */
function DirtyEditor() {
    const { markDirty } = useUnsavedGuard({ message: 'Unsaved' });
    useEffect(() => {
        markDirty();
    }, [markDirty]);
    return null;
}

/** Renders the bell over a list a test can change, and a way to make the next poll happen. */
async function renderBell(first: StaffAlertList, session = SUPERVISOR, beside: ReactNode = null) {
    let current = first;
    const bell = (
        <>
            <StaffAlertsButton />
            <SessionSettled />
            {beside}
        </>
    );
    const harness = await renderStubScreen(bell, {
        session,
        repositories: {
            staffAlerts: {
                listAlerts: async () => current,
                markAlertRead: async () => undefined,
                markAllAlertsRead: async () => undefined,
            },
        },
    });
    return {
        ...harness,
        poll: async (next: StaffAlertList) => {
            current = next;
            await act(async () => {
                await harness.queryClient.refetchQueries({
                    queryKey: queryKeys.staffAlerts.list(),
                });
            });
        },
    };
}

beforeEach(() => {
    routerMock.__reset();
    jest.mocked(playAlertTone).mockClear();
});

describe('the alerts bell', () => {
    it('shows the unread count', async () => {
        await renderBell(
            list(alert('1'), alert('2'), alert('3', { readAt: '2026-11-02T10:00:00Z' })),
        );
        expect(await screen.findByTestId('staff-alerts-count')).toHaveTextContent('2');
    });

    it('shows no count when nothing is unread', async () => {
        await renderBell(list());
        expect(await screen.findByTestId('staff-alerts-button')).toBeTruthy();
        expect(screen.queryByTestId('staff-alerts-count')).toBeNull();
    });

    it('is hidden without the permission, and asks for nothing', async () => {
        const { repositories } = await renderBell(
            list(alert('1')),
            kitchenManagerSession({ activeContext: testActiveContext({ permissions: [] }) }),
        );
        await screen.findByTestId('session-settled');

        expect(screen.queryByTestId('staff-alerts-button')).toBeNull();
        expect(repositories.staffAlerts.listAlerts).not.toHaveBeenCalled();
    });

    it('is drawn, and polls, for the same session with the permission', async () => {
        const { repositories } = await renderBell(
            list(alert('1')),
            kitchenManagerSession({
                activeContext: testActiveContext({ permissions: [ORDER_SUPERVISE_PERMISSION] }),
            }),
        );
        await screen.findByTestId('session-settled');

        expect(screen.getByTestId('staff-alerts-button')).toBeTruthy();
        await waitFor(() => {
            expect(repositories.staffAlerts.listAlerts).toHaveBeenCalled();
        });
    });

    it('words an alert by its type and order number, and calls a severe allergy severe', async () => {
        await renderBell(
            list(
                alert('1', { type: 'allergy_order' }),
                alert('2', { type: 'allergy_order', severe: true }),
            ),
        );
        fireEvent.press(await screen.findByTestId('staff-alerts-button'));
        expect(await screen.findByText('New order H-1 has an allergy on it')).toBeTruthy();
        expect(screen.getByText('New order H-2 has a severe allergy on it')).toBeTruthy();
    });

    it('links an item to its order, marks it read and shuts the panel', async () => {
        const { repositories } = await renderBell(list(alert('1')));
        await screen.findByTestId('staff-alerts-count');
        fireEvent.press(screen.getByTestId('staff-alerts-button'));

        const target = await screen.findByTestId('staff-alerts-panel-open');
        await act(async () => {
            fireEvent.press(target);
        });

        // Carrying the page the reader was on, so the order leads back to it.
        expect(routerMock.__push).toHaveBeenCalledWith(
            '/kitchen/orders?view=order-1&returnTo=%252Fkitchen%252Fstock',
        );
        expect(repositories.staffAlerts.markAlertRead).toHaveBeenCalledWith('1');
        expect(screen.queryByTestId('staff-alerts-panel')).toBeNull();
    });

    it('links a stuck batch to its batch rather than to an order', async () => {
        await renderBell(list(alert('1', { type: 'batch_stuck' })));
        await screen.findByTestId('staff-alerts-count');
        fireEvent.press(screen.getByTestId('staff-alerts-button'));

        const target = await screen.findByTestId('staff-alerts-panel-open');
        await act(async () => {
            fireEvent.press(target);
        });

        expect(routerMock.__push).toHaveBeenCalledWith(
            '/kitchen/production-desk/order-1?returnTo=%252Fkitchen%252Fstock',
        );
    });

    it('offers no way into a page the reader cannot open', async () => {
        await renderBell(
            list(alert('1', { type: 'batch_stuck' })),
            kitchenManagerSession({
                activeContext: testActiveContext({ permissions: [ORDER_SUPERVISE_PERMISSION] }),
            }),
        );
        await screen.findByTestId('staff-alerts-count');
        fireEvent.press(screen.getByTestId('staff-alerts-button'));

        expect(await screen.findByTestId('staff-alerts-panel-row')).toBeTruthy();
        expect(screen.queryByTestId('staff-alerts-panel-open')).toBeNull();
    });

    it('leaves an alert unread while an unsaved editor is holding the reader', async () => {
        const { repositories } = await renderBell(list(alert('1')), SUPERVISOR, <DirtyEditor />);
        await screen.findByTestId('staff-alerts-count');
        fireEvent.press(screen.getByTestId('staff-alerts-button'));

        const target = await screen.findByTestId('staff-alerts-panel-open');
        await act(async () => {
            fireEvent.press(target);
        });

        expect(routerMock.__push).not.toHaveBeenCalled();
        expect(repositories.staffAlerts.markAlertRead).not.toHaveBeenCalled();
    });

    it('marks everything read from the panel', async () => {
        const { repositories } = await renderBell(list(alert('1'), alert('2')));
        await screen.findByTestId('staff-alerts-count');
        fireEvent.press(screen.getByTestId('staff-alerts-button'));

        const target = await screen.findByTestId('staff-alerts-mark-all');
        await act(async () => {
            fireEvent.press(target);
        });

        expect(repositories.staffAlerts.markAllAlertsRead).toHaveBeenCalledTimes(1);
    });

    it('does not sound for rows already unread on load', async () => {
        await renderBell(list(alert('1'), alert('2')));
        await screen.findByTestId('staff-alerts-count');

        expect(playAlertTone).not.toHaveBeenCalled();
        expect(screen.queryByTestId('staff-alerts-toast')).toBeNull();
    });

    it('sounds for a row newer than the last seen', async () => {
        const { poll } = await renderBell(list(alert('1')));
        await screen.findByTestId('staff-alerts-count');

        await poll(list(alert('2'), alert('1')));

        await waitFor(() => {
            expect(playAlertTone).toHaveBeenCalledTimes(1);
        });
        const toast = within(await screen.findByTestId('staff-alerts-toast'));
        expect(toast.getByText('Delivery failed for order H-2')).toBeTruthy();
    });

    it('sounds again when a repeat delivery failure brings the same row back', async () => {
        const { poll } = await renderBell(list(alert('1')));
        await screen.findByTestId('staff-alerts-count');

        await poll(list(alert('1', { createdAt: '2026-11-02T09:30:00Z' })));

        await waitFor(() => {
            expect(playAlertTone).toHaveBeenCalledTimes(1);
        });
        const toast = within(await screen.findByTestId('staff-alerts-toast'));
        expect(toast.getByText('Delivery failed for order H-1')).toBeTruthy();
    });

    it('sounds for the first row of a bell that loaded empty', async () => {
        const { poll } = await renderBell(list());
        fireEvent.press(await screen.findByTestId('staff-alerts-button'));
        await screen.findByTestId('staff-alerts-panel-empty');

        await poll(list(alert('1')));

        await waitFor(() => {
            expect(playAlertTone).toHaveBeenCalledTimes(1);
        });
    });

    it('sounds once for several rows in one poll, and not again for the same rows', async () => {
        const { poll } = await renderBell(list(alert('1')));
        await screen.findByTestId('staff-alerts-count');

        const next = list(alert('3'), alert('2'), alert('1'));
        await poll(next);
        await poll({ ...next });

        await waitFor(() => {
            expect(playAlertTone).toHaveBeenCalledTimes(1);
        });
        const toast = within(await screen.findByTestId('staff-alerts-toast'));
        expect(toast.getByText('2 new alerts')).toBeTruthy();
    });
});

describe('freshAlerts', () => {
    it('finds nothing on the first look, which only sets the mark', () => {
        expect(freshAlerts([alert('1')], null)).toEqual([]);
    });

    it('finds a row not seen before, including one created in the same second', () => {
        const old = alert('1');
        const sameSecond = alert('2', { createdAt: old.createdAt });
        expect(freshAlerts([sameSecond, old], new Set([alertSeenKey(old)]))).toEqual([sameSecond]);
    });

    it('finds a row that came back with a later time, and not one that did not', () => {
        const old = alert('1');
        const back = alert('1', { createdAt: '2026-11-02T09:30:00Z' });
        expect(freshAlerts([back], new Set([alertSeenKey(old)]))).toEqual([back]);
        expect(freshAlerts([old], new Set([alertSeenKey(old)]))).toEqual([]);
    });

    it('leaves out a new row already read elsewhere', () => {
        const read = alert('2', { readAt: '2026-11-02T10:00:00Z' });
        expect(freshAlerts([read], new Set(['1']))).toEqual([]);
    });
});
