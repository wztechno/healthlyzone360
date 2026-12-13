import { forgetColumnChoice, rememberColumnChoice } from '@healthy360/design-system';
import { ApiError, apiFailure } from '@healthy360/api-client';
import type {
    OrderDeskRequirement,
    OrderDeskRequirements,
    OrderDeskRequirementsFilters,
} from '@healthy360/api-client/contracts';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { kitchenManagerSession, testActiveContext } from '../../testing/session-fixtures.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { addDays, todayIso } from '../commerce/dates.ts';
import { OrderDeskRequirementsScreen } from './screens/order-desk-requirements-screen.tsx';
import { Dimensions } from 'react-native';

/**
 * These screens draw their tables through `DataTable`, which only lays out columns at `md` and
 * above; React Native's Jest window is 750px. Desk width for the whole file, restored afterwards.
 */
const narrowWindow = Dimensions.get('window');
const narrowScreen = Dimensions.get('screen');
beforeAll(() => {
    Dimensions.set({
        window: { ...narrowWindow, width: 1440, height: 900 },
        screen: { ...narrowScreen, width: 1440, height: 900 },
    });
});
afterAll(() => {
    Dimensions.set({ window: narrowWindow, screen: narrowScreen });
});
jest.mock('expo-router', () => {
    const push = jest.fn();
    return {
        __esModule: true,
        useRouter: () => ({ push, replace: jest.fn(), back: jest.fn() }),
        usePathname: () => '/kitchen/order-desk/requirements',
        useLocalSearchParams: () => ({}),
        Redirect: () => null,
        Link: ({ children }: { children: React.ReactNode }) => children,
        __push: push,
    };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as { __push: jest.Mock };

/**
 * The requirements screen: the buy list, and the three things it must never say.
 *
 * 1. **It must not ask without a branch.** Availability is a quantity on one shelf, so the screen
 *    states the reason rather than spending a `422` on a manager whose only mistake was holding an
 *    organisation-wide membership. The test asserts the *absence of the request*, not just the
 *    absence of the table — a screen that fetched anyway and hid the result would still be wrong.
 * 2. **A hole is not a zero.** `not_computable` renders as its own warning above the table, and the
 *    ingredients that could not be computed produce **no row at all**. A row with `0` next to it
 *    would read as "you have enough", which is the opposite of what happened.
 * 3. **An unknown is an em dash and a zero is a zero.** A shelf with no resolved unit renders `—`;
 *    a shelf holding nothing renders `0`. Both appear in one fixture below, because the difference
 *    is invisible in any single case.
 */

const SHELF_ID = 'stock-0000-0000-0001';
const SECOND_SHELF_ID = 'stock-0000-0000-0002';

function requirement(overrides: Partial<OrderDeskRequirement> = {}): OrderDeskRequirement {
    return {
        ingredientId: 'ingredient-0000-0001',
        stockItemId: SHELF_ID,
        code: 'sku-flour',
        nameEn: 'Flour',
        unitId: 'unit-0000-0001',
        unitCode: 'kg',
        required: '10.000000',
        onHand: '2.0000',
        reserved: '0.0000',
        available: '2.0000',
        short: '8.0000',
        suggestedBuy: '8.0000',
        ...overrides,
    };
}

function answer(
    rows: readonly OrderDeskRequirement[],
    notComputable: OrderDeskRequirements['notComputable'] = { days: 0, reasons: {} },
): OrderDeskRequirements {
    return {
        requirements: rows,
        notComputable,
        meta: {
            from: '2026-09-07',
            to: '2026-09-20',
            branchId: 'test-0000-branch-0001',
            maxWindowDays: 31,
        },
    };
}

async function renderRequirements(
    listRequirements: (filters: OrderDeskRequirementsFilters) => Promise<OrderDeskRequirements>,
) {
    return renderStubScreen(<OrderDeskRequirementsScreen />, {
        session: kitchenManagerSession(),
        repositories: { orderDesk: { listRequirements } },
    });
}

async function settled() {
    await waitFor(
        () => {
            expect(screen.getByTestId('kitchen-order-desk-requirements-table')).toBeTruthy();
        },
        { timeout: 5000 },
    );
}

const TABLE = 'kitchen-order-desk-requirements-table';

/** Reserved and Available are off by default (six columns); these tests read them. */
function showStockColumns(): void {
    rememberColumnChoice(TABLE, ['ingredient', 'onHand', 'reserved', 'available', 'unit']);
}

afterEach(() => {
    forgetColumnChoice(TABLE);
    routerMock.__push.mockClear();
});

describe('order desk requirements — create order', () => {
    it('hands only the short shelves to the supply-order builder', async () => {
        await renderRequirements(async () =>
            answer([
                requirement(),
                requirement({
                    stockItemId: SECOND_SHELF_ID,
                    code: 'sku-salt',
                    nameEn: 'Salt',
                    short: '0.0000',
                    suggestedBuy: '0.0000',
                }),
            ]),
        );
        await settled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-requirements-create-order'));
        });

        expect(routerMock.__push).toHaveBeenCalledTimes(1);
        const href = String(routerMock.__push.mock.calls[0]?.[0]);
        const query = new URLSearchParams(href.slice(href.indexOf('?') + 1));
        expect(href.startsWith('/kitchen/supply-orders/new?')).toBe(true);
        expect(query.get('items')).toBe(SHELF_ID);
        // Back to the same window, so the list the order was raised from is the one that returns.
        expect(decodeURIComponent(query.get('returnTo') ?? '')).toMatch(
            /^\/kitchen\/order-desk\/requirements\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/,
        );
    });

    it('offers no order when nothing is short', async () => {
        await renderRequirements(async () => answer([requirement({ short: '0.0000' })]));
        await settled();

        expect(screen.queryByTestId('kitchen-order-desk-requirements-create-order')).toBeNull();
    });
});

describe('order desk requirements — the ladder', () => {
    it('shows skeletons, then the table', async () => {
        let release: (value: OrderDeskRequirements) => void = () => undefined;
        const held = new Promise<OrderDeskRequirements>((resolve) => {
            release = resolve;
        });

        await renderRequirements(async () => held);

        await waitFor(
            () => {
                expect(screen.getByTestId('kitchen-order-desk-requirements-loading')).toBeTruthy();
            },
            { timeout: 5000 },
        );
        expect(screen.queryByTestId('kitchen-order-desk-requirements-table')).toBeNull();

        release(answer([requirement()]));
        await settled();
    });

    it('shows the failure with a retry rather than an empty buy list', async () => {
        await renderRequirements(async () => {
            throw new ApiError(apiFailure('server'));
        });

        await waitFor(
            () => {
                expect(screen.getByTestId('kitchen-order-desk-requirements-error')).toBeTruthy();
            },
            { timeout: 5000 },
        );
        expect(screen.queryByTestId('kitchen-order-desk-requirements-table')).toBeNull();
    });

    it('says a window the server answered and found nothing in, under the table header', async () => {
        await renderRequirements(async () => answer([]));

        await waitFor(
            () => {
                expect(screen.getByTestId('kitchen-order-desk-requirements-empty')).toBeTruthy();
            },
            { timeout: 5000 },
        );
        // The header stays, so the page keeps its shape.
        expect(screen.getByTestId('kitchen-order-desk-requirements-table')).toBeTruthy();
    });
});

describe('order desk requirements — the branch gate', () => {
    /**
     * **Nothing is asked without a branch, and the `kitchen` area is what guarantees it.**
     *
     * `requiresBranch` names this area, so a member with no branch selected never reaches the
     * screen at all — the guard sends them to the branch picker first. The screen still carries its
     * own refusal (`…-branch-required`) as a belt-and-braces answer, because a data precondition
     * that lives only in a routing table is one refactor away from being nobody's, but the reachable
     * assertion is this one: no branch, no screen, and above all **no request**.
     */
    it('asks for nothing at all when no branch is selected', async () => {
        const harness = await renderStubScreen(<OrderDeskRequirementsScreen />, {
            session: kitchenManagerSession({
                activeContext: testActiveContext({ branchId: null }),
            }),
            repositories: { orderDesk: { listRequirements: async () => answer([]) } },
        });

        await waitFor(
            () => {
                expect(screen.queryByTestId('kitchen-order-desk-requirements-table')).toBeNull();
            },
            { timeout: 5000 },
        );

        expect(screen.queryByTestId('kitchen-order-desk-requirements-screen')).toBeNull();
        // The absent request is the point. A screen that asked anyway and hid the answer would be
        // learning its own preconditions from a `422`.
        expect(harness.repositories.orderDesk.listRequirements).not.toHaveBeenCalled();
    });
});

describe('order desk requirements — what the rows say', () => {
    it('renders an em dash for a shelf with no unit and a zero for a shelf holding none', async () => {
        showStockColumns();
        await renderRequirements(async () =>
            answer([
                requirement({
                    stockItemId: SHELF_ID,
                    unitId: null,
                    unitCode: null,
                    onHand: '0.0000',
                    available: '0.0000',
                }),
            ]),
        );

        await settled();

        // The unit is genuinely unknown; the quantity beside it genuinely is nothing.
        expect(
            screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-unit`),
        ).toHaveTextContent('—');
        expect(
            screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-available`),
        ).toHaveTextContent('0');
    });

    /**
     * A shelf that is full and still short is the reservation case, and the table has to show why
     * or it reads as a bug: the buyer sees 10 kg of flour, a suggestion to buy 8 more, and no
     * explanation. `onHand` and `reserved` are the explanation.
     */
    it('shows what is claimed beside what is on the shelf when production has reserved it', async () => {
        showStockColumns();
        await renderRequirements(async () =>
            answer([
                requirement({
                    stockItemId: SHELF_ID,
                    onHand: '10.0000',
                    reserved: '8.0000',
                    available: '2.0000',
                    short: '8.0000',
                    suggestedBuy: '8.0000',
                }),
            ]),
        );

        await settled();

        expect(
            screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-on-hand`),
        ).toHaveTextContent('10');
        expect(
            screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-reserved`),
        ).toHaveTextContent('8');
        expect(
            screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-available`),
        ).toHaveTextContent('2');
    });

    /**
     * Over-claimed is a real state, not a rendering fault. A shelf holding 4 with 6 claimed has a
     * negative `available`, and the screen passes it through — clamping it to zero would hide the
     * part of the problem the buyer is being asked to fix.
     */
    it('renders a negative available rather than clamping an over-claimed shelf to zero', async () => {
        showStockColumns();
        await renderRequirements(async () =>
            answer([
                requirement({
                    stockItemId: SHELF_ID,
                    onHand: '4.0000',
                    reserved: '6.0000',
                    available: '-2.0000',
                    short: '12.0000',
                    suggestedBuy: '12.0000',
                }),
            ]),
        );

        await settled();

        expect(
            screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-available`),
        ).toHaveTextContent('-2');
    });

    it('marks a short row by its Short figure, with no position column', async () => {
        await renderRequirements(async () =>
            answer([
                requirement({ stockItemId: SHELF_ID, short: '8.0000' }),
                requirement({
                    stockItemId: SECOND_SHELF_ID,
                    code: 'sku-rice',
                    nameEn: 'Rice',
                    onHand: '50.0000',
                    available: '50.0000',
                    short: '0.0000',
                    suggestedBuy: '0.0000',
                }),
            ]),
        );

        await settled();

        expect(
            screen.queryByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-short-badge`),
        ).toBeNull();
        expect(
            screen.queryByTestId(`kitchen-order-desk-requirement-${SECOND_SHELF_ID}-covered-badge`),
        ).toBeNull();
        expect(screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-short`)).toBeTruthy();
    });

    it('reports what could not be computed beside the table rather than as a zero inside it', async () => {
        await renderRequirements(async () =>
            answer([requirement()], {
                days: 3,
                reasons: { meals_not_chosen: 2, meal_has_no_recipe: 1 },
            }),
        );

        await settled();

        const card = screen.getByTestId(
            'kitchen-order-desk-requirements-toolbar-figure-notComputable',
        );

        expect(
            screen.getByTestId(
                'kitchen-order-desk-requirements-toolbar-figure-notComputable-value',
            ),
        ).toHaveTextContent('3');
        expect(card).toHaveTextContent(/Meals not chosen yet \(2\)/);
        expect(card).toHaveTextContent(/Meal has no recipe \(1\)/);

        // And the table still carries exactly the one row that could be computed.
        expect(
            screen.getByTestId(`kitchen-order-desk-requirement-${SHELF_ID}-required`),
        ).toBeTruthy();
    });

    it('says nothing about holes when there are none', async () => {
        await renderRequirements(async () => answer([requirement()]));

        await settled();

        expect(
            screen.getByTestId(
                'kitchen-order-desk-requirements-toolbar-figure-notComputable-value',
            ),
        ).toHaveTextContent('0');
    });
});

describe('order desk requirements — the period', () => {
    it('opens on the next two weeks, and writes both days when a period is picked', async () => {
        const listRequirements = jest.fn(async () => answer([requirement()]));
        await renderStubScreen(<OrderDeskRequirementsScreen />, {
            session: kitchenManagerSession(),
            repositories: { orderDesk: { listRequirements } },
        });
        await settled();
        const today = todayIso();

        expect(
            screen.getByTestId('kitchen-order-desk-requirements-period-trigger'),
        ).toHaveTextContent(/Next 2 weeks/);
        // No issue tray on this page.
        expect(screen.queryByTestId('kitchen-order-desk-requirements-tray')).toBeNull();

        fireEvent.press(screen.getByTestId('kitchen-order-desk-requirements-period-trigger'));
        fireEvent.press(
            await screen.findByTestId('kitchen-order-desk-requirements-period-tomorrow'),
        );
        const tomorrow = addDays(today, 1);
        await waitFor(() => {
            expect(listRequirements).toHaveBeenLastCalledWith(
                expect.objectContaining({ from: tomorrow, to: tomorrow }),
            );
        });
    });
});

describe('order desk requirements — the Batches tab', () => {
    it('opens on orders, and asks the planned batches only once their tab is picked', async () => {
        const listRequirements = jest.fn(async (_filters: OrderDeskRequirementsFilters) =>
            answer([requirement()]),
        );
        const listProductionRequirements = jest.fn(async () => ({
            ...answer([requirement({ nameEn: 'Mayonnaise', code: 'sku-mayo', short: '3.0000' })]),
            batchCount: 2,
        }));

        await renderStubScreen(<OrderDeskRequirementsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                orderDesk: { listRequirements },
                kitchenOps: { listProductionRequirements },
            },
        });
        await settled();

        expect(screen.getByText('Flour')).toBeTruthy();
        expect(listProductionRequirements).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-requirements-tab-batches'));
        });
        await waitFor(() => {
            expect(screen.getByText('Mayonnaise')).toBeTruthy();
        });

        // The same window and the same branch, put to the other question.
        expect(listProductionRequirements).toHaveBeenCalledWith(
            listRequirements.mock.calls[0]?.[0],
        );
        expect(screen.queryByText('Flour')).toBeNull();
    });

    it('says when no batch is planned for the window', async () => {
        await renderStubScreen(<OrderDeskRequirementsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                orderDesk: { listRequirements: async () => answer([requirement()]) },
                kitchenOps: {
                    listProductionRequirements: async () => ({ ...answer([]), batchCount: 0 }),
                },
            },
        });
        await settled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-requirements-tab-batches'));
        });

        await waitFor(() => {
            expect(screen.getByText('No batches planned for these days')).toBeTruthy();
        });
    });
});
