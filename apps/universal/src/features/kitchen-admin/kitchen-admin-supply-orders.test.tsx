import type {
    CursorPage,
    OrderProposal,
    OrderProposalItem,
    PurchaseOrder,
    PurchaseOrderLine,
    RecipientSnapshot,
    StockItem,
    Supplier,
    SupplyNeedsCount,
} from '@healthy360/api-client/contracts';
import { BranchId, PurchaseOrderId, StockItemId, SupplierId } from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { TEST_BRANCH_ID, kitchenManagerSession } from '../../testing/session-fixtures.ts';
import type { RepositoryOverrides } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import {
    purchaseOrderLineTestId,
    purchaseOrderRowTestId,
    supplyOrderGroupTestId,
    supplyOrderRowTestId,
} from './ops-format.ts';
import { SupplyOrderBuilderScreen } from './screens/supply-order-builder-screen.tsx';
import { SupplyOrderDetailScreen } from './screens/supply-order-detail-screen.tsx';
import { SupplyOrdersScreen } from './screens/supply-orders-screen.tsx';

/*
 * The Operations lists are desk surfaces: at desk width a row draws every column the spec declares.
 * Jest's default window is phone-sized, where the same list collapses to two-line rows, so these
 * suites render at the width the screens are built for.
 */
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
    __esModule: true,
    default: () => ({ width: 1280, height: 900, scale: 1, fontScale: 1 }),
}));

/**
 * The supply-orders landing page, the builder and one order's own page (SUP3, SUP4), against a
 * world this file authors.
 *
 * Nothing here stubs a hook: every proposal row below is declared in this file and handed to
 * `renderStubScreen`, so a repository method a screen reaches for and this file did not declare
 * rejects with `StubNotConfiguredError` naming it rather than rendering an empty state over a hole.
 *
 * Eleven things this file exists to prove:
 *
 * 1. **The union renders as one list in the server's order.** Out of stock first, then low, then
 *    requested — and a row that is both empty and below its threshold is one row wearing the Out
 *    badge, not two rows.
 * 2. **An empty queue is a good state.** "Nothing needs ordering" with the tick, and the secondary
 *    action stays so a manager can still order ahead of a busy weekend.
 * 3. **A suggestion is prefilled and a missing one is left blank.** The blank is the designed
 *    state for a shelf with no par, not an error, and it is emphatically not a zero.
 * 4. **The supplier cell has three states.** Named-and-preferred, choose-between-these, and
 *    nothing-on-file — the last of which is a different section with a different picker.
 * 5. **Remembering a link is its own write.** Choosing a supplier for an unlinked shelf with the
 *    box ticked fires `upsertSupplierLink` standalone; unticking it fires nothing.
 * 6. **The grouping preview follows what is typed**, one block per supplier.
 * 7. **Refresh asks first only when there is something to lose.**
 * 8. **The commit bar counts what is about to be created**, and the dialog it opens sends exactly
 *    the payload the preview was built from — the same pure function, so the two cannot drift.
 * 9. **A failed batch says nothing was saved**, in the dialog rather than as a toast, because the
 *    create is atomic and there is no partial state to explain.
 * 10. **The landing page lists the orders that exist**, with an Open action per row.
 * 11. **The order page is three screens wearing one layout**, and which one is decided by the
 *     closed capability records over all five statuses — including the two the receiving slice
 *     will start producing.
 */

jest.mock('expo-router', () => {
    const push = jest.fn();
    const replace = jest.fn();
    // What the route was opened with; a test that needs `?items=` sets it and `beforeEach` clears it.
    const params: { current: Record<string, string> } = { current: {} };
    return {
        __esModule: true,
        useRouter: () => ({
            push,
            replace,
            setParams: jest.fn(),
            back: jest.fn(),
            prefetch: jest.fn(),
        }),
        usePathname: () => '/kitchen/supply-orders',
        useLocalSearchParams: () => params.current,
        Redirect: () => null,
        Link: ({ children }: { children: ReactNode }) => children,
        Slot: () => null,
        Stack: () => null,
        __push: push,
        __replace: replace,
        __params: params,
    };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as {
    __push: jest.Mock;
    __replace: jest.Mock;
    __params: { current: Record<string, string> };
};

beforeEach(() => {
    routerMock.__push.mockClear();
    routerMock.__replace.mockClear();
    routerMock.__params.current = {};
});

/**
 * Waits for an element, with the same contention headroom the other kitchen suites document.
 *
 * 10 s, deliberately *under* jest's 20 s `testTimeout`: at 20 s the wait and the test expire
 * together, so an element that never arrives kills the test with a bare "Exceeded timeout" instead
 * of `waitFor`'s "Unable to find an element with testID …" and the rendered tree beneath it. That
 * is the difference between a diagnosable failure and a mystery.
 */
function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

/** The builder is one page: every region is drawn at once, so "opening" one is waiting for it. */
const BUILDER_REGIONS = {
    needs: 'kitchen-supply-order-needs',
    unlinked: 'kitchen-supply-order-unlinked',
    review: 'kitchen-supply-order-preview',
} as const;

async function openBuilderStep(step: keyof typeof BUILDER_REGIONS) {
    await untilVisible(BUILDER_REGIONS[step]);
}

/* ------------------------------------------------------------------------------------------------
 * The world this file authors
 * ---------------------------------------------------------------------------------------------- */

const BRANCH = BranchId.unsafe(String(TEST_BRANCH_ID));

function itemId(ordinal: number): StockItemId {
    return StockItemId.unsafe(`01935f6d-0000-7000-8000-00000000e00${String(ordinal)}`);
}

function supplierId(ordinal: number): SupplierId {
    return SupplierId.unsafe(`01935f6d-0000-7000-8000-00000000f00${String(ordinal)}`);
}

function option(ordinal: number, isPreferred = false) {
    return {
        id: supplierId(ordinal),
        code: `SUP-0${String(ordinal)}`,
        nameEn: `Supplier ${String(ordinal)}`,
        nameAr: null,
        isPreferred,
        leadTimeDays: null,
    };
}

function proposalRow(
    ordinal: number,
    overrides: Partial<OrderProposalItem> = {},
): OrderProposalItem {
    return {
        stockItemId: itemId(ordinal),
        itemCode: `ITM-0${String(ordinal)}`,
        itemNameEn: `Item ${String(ordinal)}`,
        unitId: null,
        unitCode: 'kg',
        branchId: BRANCH,
        quantityOnHand: '0.0000',
        reorderThreshold: null,
        parLevel: null,
        isOutOfStock: true,
        isLow: false,
        origin: 'outOfStock',
        suggestedQuantity: null,
        suggestedQuantityBasis: 'none',
        supplierOptions: [],
        suggestedSupplierId: null,
        unassignedReason: null,
        onOrderQuantity: '0.0000',
        openOrders: [],
        ...overrides,
    };
}

function proposal(items: readonly OrderProposalItem[]): OrderProposal {
    return {
        items,
        branchId: BRANCH,
        outOfStockCount: items.filter((item) => item.origin === 'outOfStock').length,
        lowStockCount: items.filter((item) => item.origin === 'lowStock').length,
        unassignedCount: items.filter((item) => item.unassignedReason !== null).length,
        requestedItemCount: items.filter((item) => item.origin === 'requested').length,
    };
}

function counts(items: readonly OrderProposalItem[]): SupplyNeedsCount {
    const queue = items.filter((item) => item.origin !== 'requested');
    const outOfStock = queue.filter((item) => item.origin === 'outOfStock').length;
    return {
        count: queue.length,
        outOfStockCount: outOfStock,
        lowStockCount: queue.length - outOfStock,
    };
}

function supplierRecord(ordinal: number): Supplier {
    return {
        id: supplierId(ordinal),
        code: `SUP-0${String(ordinal)}`,
        name: { en: `Supplier ${String(ordinal)}`, ar: '' },
        currencyCode: null,
        contactEmail: null,
        contactPhone: null,
        address: null,
        paymentTerms: null,
        leadTimeDays: null,
        notes: null,
        archivedAt: null,
        contactCount: 0,
        suppliedItemCount: 0,
        primaryContact: null,
    };
}

function stockItem(ordinal: number): StockItem {
    return {
        id: itemId(ordinal),
        code: `ITM-0${String(ordinal)}`,
        nameEn: `Item ${String(ordinal)}`,
        unitCode: 'kg',
        ingredientId: null,
        catalogueItemId: null,
        backing: 'ingredient',
        isStocked: false,
        hasHistory: false,
        tvaApplies: false,
    };
}

/** The queue the union produces: two empty shelves — one of them also below its threshold — and one low. */
const OUT_ONLY = proposalRow(1, { itemNameEn: 'Almonds', itemCode: 'ALM-1' });
const OUT_AND_LOW = proposalRow(2, {
    itemNameEn: 'Coriander',
    itemCode: 'COR-1',
    reorderThreshold: '3.0000',
    isLow: true,
});
const LOW_ONLY = proposalRow(3, {
    itemNameEn: 'Butter',
    itemCode: 'BUT-1',
    quantityOnHand: '5.0000',
    reorderThreshold: '5.0000',
    parLevel: '20.0000',
    isOutOfStock: false,
    isLow: true,
    origin: 'lowStock',
    suggestedQuantity: '15.0000',
    suggestedQuantityBasis: 'par',
    supplierOptions: [option(1, true), option(2)],
    suggestedSupplierId: supplierId(1),
});

function purchaseOrderId(ordinal: number): PurchaseOrderId {
    return PurchaseOrderId.unsafe(`01935f6d-0000-7000-8000-00000000d00${String(ordinal)}`);
}

function orderLine(
    ordinal: number,
    quantity = '4.0000',
    received = '0.0000',
    outstanding?: string,
): PurchaseOrderLine {
    return {
        id: `01935f6d-0000-7000-8000-00000000c00${String(ordinal)}`,
        stockItemId: itemId(ordinal),
        itemCode: `ITM-0${String(ordinal)}`,
        itemNameEn: `Item ${String(ordinal)}`,
        itemNameAr: null,
        quantity,
        // SUP5: the three quantities on a row always add up, so a fixture that
        // states one has to state the other two.
        receivedQuantity: received,
        outstandingQuantity: outstanding ?? quantity,
        unitCode: 'kg',
        supplierItemRef: null,
        notes: null,
        displayOrder: ordinal - 1,
    };
}

/** One order, defaulting to a draft. `overrides` is how each status case states its own shape. */
function purchaseOrder(ordinal: number, overrides: Partial<PurchaseOrder> = {}): PurchaseOrder {
    return {
        id: purchaseOrderId(ordinal),
        number: `PO-ABCDEF0${String(ordinal)}`,
        status: 'draft',
        branch: { id: BRANCH, name: 'Main kitchen' },
        supplier: {
            id: supplierId(1),
            code: 'SUP-01',
            nameEn: 'Supplier 1',
            nameAr: null,
            archivedAt: null,
        },
        recipientSnapshot: null,
        notes: null,
        lineCount: 1,
        issuedAt: null,
        receivedAt: null,
        closedAt: null,
        closeShortReason: null,
        cancelledAt: null,
        createdAt: '2026-08-17T09:00:00+00:00',
        lines: [orderLine(1)],
        receipts: [],
        ...overrides,
    };
}

/** The frozen document an issued order carries — deliberately different from the live supplier. */
const SNAPSHOT: RecipientSnapshot = {
    supplierId: supplierId(1),
    code: 'SUP-01',
    nameEn: 'Supplier 1 as it was',
    nameAr: null,
    address: 'Gate 4, behind the cold store',
    paymentTerms: 'Net 30',
    leadTimeDays: 2,
    contactEmail: null,
    contactPhone: null,
    contacts: [
        {
            name: 'Samir',
            roleTitle: 'Sales',
            email: null,
            phone: '+96171111111',
            whatsappPhone: null,
            isPrimary: true,
        },
    ],
};

function page(orders: readonly PurchaseOrder[]): CursorPage<PurchaseOrder> {
    return { items: orders, nextCursor: null, hasMore: false, totalCount: null };
}

function landingOverrides(
    items: readonly OrderProposalItem[],
    orders: readonly PurchaseOrder[] = [],
): RepositoryOverrides {
    return {
        kitchenOps: {
            countSupplyNeeds: async () => counts(items),
            getOrderProposal: async () => proposal(items),
            listPurchaseOrders: async () => page(orders),
            // The Supplier header's values are the supplier book.
            listSuppliers: async () => [supplierRecord(1), supplierRecord(2)],
        },
    };
}

function detailOverrides(
    order: PurchaseOrder,
    extra: RepositoryOverrides['kitchenOps'] = {},
): RepositoryOverrides {
    return {
        kitchenOps: {
            getPurchaseOrder: async () => order,
            listStockItems: async () => [stockItem(1), stockItem(2), stockItem(9)],
            ...extra,
        },
    };
}

function builderOverrides(
    items: readonly OrderProposalItem[],
    extra: RepositoryOverrides['kitchenOps'] = {},
): RepositoryOverrides {
    return {
        kitchenOps: {
            getOrderProposal: async () => proposal(items),
            listSuppliers: async () => [supplierRecord(1), supplierRecord(2), supplierRecord(7)],
            listStockItems: async () => [stockItem(1), stockItem(2), stockItem(3), stockItem(9)],
            ...extra,
        },
    };
}

/* ------------------------------------------------------------------------------------------------
 * Landing
 * ---------------------------------------------------------------------------------------------- */

describe('supply orders landing', () => {
    it('shows the two shortage metrics and previews the queue in the server order', async () => {
        await renderStubScreen(<SupplyOrdersScreen />, {
            session: kitchenManagerSession(),
            repositories: landingOverrides([OUT_ONLY, OUT_AND_LOW, LOW_ONLY]),
        });

        await untilVisible('kitchen-supply-orders-preview');

        // Two of the three numbers, never a third claiming a total: they partition the count.
        expect(
            screen.getByTestId('kitchen-supply-orders-toolbar-figure-outOfStock-value'),
        ).toHaveTextContent(/2/);
        expect(
            screen.getByTestId('kitchen-supply-orders-toolbar-figure-low-value'),
        ).toHaveTextContent(/1/);

        const both = supplyOrderRowTestId(String(OUT_AND_LOW.stockItemId));
        // Both rules at once is one row wearing the Out badge — the label the server chose.
        expect(screen.getByTestId(`${both}-out`)).toBeTruthy();
        expect(screen.queryByTestId(`${both}-low`)).toBeNull();

        const low = supplyOrderRowTestId(String(LOW_ONLY.stockItemId));
        expect(screen.getByTestId(`${low}-low`)).toBeTruthy();
        expect(screen.getByTestId(`${low}-reorder-at`)).toHaveTextContent('5');
    });

    it('pages the queue rather than cutting it off', async () => {
        const many = Array.from({ length: 20 }, (_, index) => proposalRow(index + 1));

        await renderStubScreen(<SupplyOrdersScreen />, {
            session: kitchenManagerSession(),
            repositories: landingOverrides(many),
        });

        await untilVisible('kitchen-supply-orders-preview-pagination');

        // A page of the queue, and the rest one press away — never a count of rows nobody can reach.
        expect(screen.getByTestId('kitchen-supply-orders-needs-count')).toHaveTextContent(/20/);
        expect(screen.getByTestId(supplyOrderRowTestId(String(itemId(18))))).toBeTruthy();
        expect(screen.queryByTestId(supplyOrderRowTestId(String(itemId(19))))).toBeNull();

        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-supply-orders-preview-pagination-pages-page-2'),
            );
        });

        expect(screen.getByTestId(supplyOrderRowTestId(String(itemId(19))))).toBeTruthy();
        expect(screen.queryByTestId(supplyOrderRowTestId(String(itemId(1))))).toBeNull();
    });

    it('reads an empty queue as good news and still offers a way in', async () => {
        await renderStubScreen(<SupplyOrdersScreen />, {
            session: kitchenManagerSession(),
            repositories: landingOverrides([]),
        });

        await untilVisible('kitchen-supply-orders-empty');

        // A fully stocked kitchen is not a screen with no content: the good-news state keeps its own
        // way in beside the toolbar's Prepare order.
        expect(screen.getByTestId('kitchen-supply-orders-prepare')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-orders-order-anyway'));
        });
        expect(routerMock.__push).toHaveBeenCalledWith('/kitchen/supply-orders/new');
    });

    /**
     * Summing three branches' shortages would be the one mistake a buy list must never make, so
     * nothing is asked without a branch — and it is the `kitchen` area that guarantees it.
     *
     * `requiresBranch` names that area (`ROUTE_REQUIREMENTS.kitchen`), so a member with no branch
     * selected is redirected to the branch picker and never reaches the screen. The screen keeps
     * its own `…-branch-required` refusal as belt-and-braces — a data precondition that lives only
     * in a routing table is one refactor away from being nobody's — but it is unreachable through
     * the guard, so the reachable assertion is the one this test makes, exactly as the order-desk
     * requirements suite makes it: no branch, no screen, and above all **no request**.
     */
    it('refuses to guess a branch it was not given', async () => {
        const harness = await renderStubScreen(<SupplyOrdersScreen />, {
            session: kitchenManagerSession({
                activeContext: { ...kitchenManagerSession().activeContext!, branchId: null },
            }),
            repositories: { kitchenOps: {} },
        });

        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-supply-orders-preview')).toBeNull();
        });

        expect(screen.queryByTestId('kitchen-supply-orders-screen')).toBeNull();
        expect(harness.repositories.kitchenOps.countSupplyNeeds).not.toHaveBeenCalled();
        expect(harness.repositories.kitchenOps.getOrderProposal).not.toHaveBeenCalled();
        expect(harness.repositories.kitchenOps.listPurchaseOrders).not.toHaveBeenCalled();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Builder
 * ---------------------------------------------------------------------------------------------- */

describe('supply order builder', () => {
    it('prefills a par-based suggestion and leaves a row without one blank', async () => {
        await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([OUT_ONLY, LOW_ONLY]),
        });

        await untilVisible('kitchen-supply-order-rows');

        const suggested = screen.getByTestId(
            `${supplyOrderRowTestId(String(LOW_ONLY.stockItemId))}-quantity-input`,
        );
        expect(suggested.props.value).toBe('15');

        // Blank, never "0". Zero is a decision; empty is the absence of one, and prefilling zero
        // would make "not ordering" the default for the rows that most need a human number.
        const manual = screen.getByTestId(
            `${supplyOrderRowTestId(String(OUT_ONLY.stockItemId))}-quantity-input`,
        );
        expect(manual.props.value).toBe('');
    });

    it('says what is already on order, and leaves a shelf its open orders cover unticked', async () => {
        const covered = proposalRow(6, {
            itemNameEn: 'Olive oil',
            suggestedQuantity: null,
            suggestedQuantityBasis: 'none',
            onOrderQuantity: '10.0000',
            openOrders: [
                {
                    id: PurchaseOrderId.unsafe('0198c5f2-7d3a-7b1e-9c4d-2f6a8b0e7002'),
                    number: 'PO-CE9EXBGM',
                    status: 'draft',
                },
            ],
        });

        await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY, covered]),
        });
        await untilVisible('kitchen-supply-order-rows');

        const coveredRow = supplyOrderRowTestId(String(covered.stockItemId));
        expect(screen.getByTestId(`${coveredRow}-on-order`)).toHaveTextContent(/PO-CE9EXBGM/);
        // Not ticked: pressing Create again must not draft the same order twice.
        expect(screen.getByTestId(`${coveredRow}-quantity-input`)).toBeDisabled();
        // A shelf with nothing on order shows no such line.
        expect(
            screen.queryByTestId(`${supplyOrderRowTestId(String(LOW_ONLY.stockItemId))}-on-order`),
        ).toBeNull();
    });

    it('names a preferred supplier and asks for a choice when there is no preference', async () => {
        const undecided = proposalRow(4, {
            itemNameEn: 'Cumin',
            supplierOptions: [option(1), option(2)],
            suggestedSupplierId: null,
        });

        await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY, undecided]),
        });

        await untilVisible('kitchen-supply-order-rows');

        // The picker names the chosen supplier; the badge beside it says it is the preferred one.
        const preferred = supplyOrderRowTestId(String(LOW_ONLY.stockItemId));
        // The trigger also carries its chevron glyph, so the name is matched rather than equated.
        expect(screen.getByTestId(`${preferred}-supplier-select-trigger`)).toHaveTextContent(
            /Supplier 1/,
        );
        expect(screen.getByTestId(`${preferred}-preferred`)).toBeTruthy();

        // Two candidates and no preference recorded: the system declines to guess and says so,
        // which is a different state from having nobody to choose from.
        const choose = supplyOrderRowTestId(String(undecided.stockItemId));
        expect(screen.getByTestId(`${choose}-choose-supplier`)).toBeTruthy();
        expect(screen.queryByTestId(`${choose}-preferred`)).toBeNull();
    });

    it('separates shelves with no supplier on file and names the archived case differently', async () => {
        const unlinked = proposalRow(5, { itemNameEn: 'Dill', unassignedReason: 'noSupplier' });
        const archived = proposalRow(6, {
            itemNameEn: 'Endive',
            unassignedReason: 'suppliersArchived',
        });

        await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY, unlinked, archived]),
        });

        await openBuilderStep('unlinked');
        await untilVisible('kitchen-supply-order-unlinked');

        // Different problems, different fixes — one empty dropdown for both would leave the person
        // guessing which they had.
        expect(
            screen.getByTestId(`${supplyOrderRowTestId(String(unlinked.stockItemId))}-reason`),
        ).toHaveTextContent(/No supplier is linked/);
        expect(
            screen.getByTestId(`${supplyOrderRowTestId(String(archived.stockItemId))}-reason`),
        ).toHaveTextContent(/archived/);

        // The linked row stays in region A rather than being dragged into region B.
        expect(
            screen.queryByTestId(`${supplyOrderRowTestId(String(LOW_ONLY.stockItemId))}-reason`),
        ).toBeNull();
    });

    it('writes the link standalone when remember is ticked, and not when it is cleared', async () => {
        const unlinked = proposalRow(5, { itemNameEn: 'Dill', unassignedReason: 'noSupplier' });
        const upsertSupplierLink = jest.fn(async () => ({
            supplierId: supplierId(7),
            stockItemId: unlinked.stockItemId,
            isPreferred: false,
            supplierItemRef: null,
        }));

        const { repositories } = await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([unlinked], { upsertSupplierLink }),
        });

        await openBuilderStep('unlinked');
        await untilVisible('kitchen-supply-order-unlinked');

        const testID = supplyOrderRowTestId(String(unlinked.stockItemId));

        // Ticked by default: somebody assigning a supplier to an unlinked shelf almost always
        // wants the link.
        // `-trigger` is the button; the bare testID is the field wrapper, which opens nothing.
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${testID}-supplier-select-trigger`));
        });
        await act(async () => {
            fireEvent.press(
                await screen.findByTestId(
                    `${testID}-supplier-select-option-${String(supplierId(7))}`,
                ),
            );
        });

        await waitFor(() => {
            expect(repositories.kitchenOps.upsertSupplierLink).toHaveBeenCalledWith({
                supplierId: supplierId(7),
                stockItemId: unlinked.stockItemId,
            });
        });

        // Standalone, never folded into a create: §4 is explicit that ordering never changes links
        // implicitly, so the write happens here or not at all.
        (repositories.kitchenOps.upsertSupplierLink as jest.Mock).mockClear();

        // `-control` is the checkbox itself; `-remember-box` is the field wrapper.
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${testID}-remember-box-control`));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${testID}-supplier-select-trigger`));
        });
        await act(async () => {
            fireEvent.press(
                await screen.findByTestId(
                    `${testID}-supplier-select-option-${String(supplierId(1))}`,
                ),
            );
        });

        await waitFor(() => {
            expect(screen.getByTestId(`${testID}-supplier-select`)).toBeTruthy();
        });
        expect(repositories.kitchenOps.upsertSupplierLink).not.toHaveBeenCalled();
    });

    it('groups what has been typed by supplier and counts what is being left behind', async () => {
        const unlinked = proposalRow(5, { itemNameEn: 'Dill', unassignedReason: 'noSupplier' });

        await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY, OUT_ONLY, unlinked]),
        });

        await openBuilderStep('review');
        await untilVisible('kitchen-supply-order-preview');

        // The suggested row is already in the preview: it opened with a quantity and a supplier.
        expect(screen.getByTestId(supplyOrderGroupTestId(String(supplierId(1))))).toBeTruthy();

        // The unlinked row has no quantity and no supplier, so it is excluded rather than
        // unassigned — and the two counts are reported separately.
        expect(screen.getByTestId('kitchen-supply-order-excluded')).toHaveTextContent(/2/);
        expect(screen.queryByTestId('kitchen-supply-order-unassigned-warning')).toBeNull();

        // Typing a quantity on a row with nobody to buy it from moves it into the warning.
        await openBuilderStep('unlinked');
        await untilVisible(`${supplyOrderRowTestId(String(unlinked.stockItemId))}-quantity-input`);
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId(
                    `${supplyOrderRowTestId(String(unlinked.stockItemId))}-quantity-input`,
                ),
                '4',
            );
        });

        await openBuilderStep('review');
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-supply-order-unassigned-warning')).toHaveTextContent(
                /1/,
            );
        });
    });

    it('asks before refreshing only once something has been typed', async () => {
        const { repositories } = await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY]),
        });

        await untilVisible('kitchen-supply-order-rows');

        // An untouched screen refreshes straight away: a confirmation with nothing to lose is a
        // dialog that teaches people to dismiss dialogs.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-refresh'));
        });
        expect(screen.queryByTestId('kitchen-supply-order-refresh-confirm')).toBeNull();

        /*
         * That first press really did refetch, and a refetch in flight puts the button in its
         * loading state — where it is disabled, and a second press is a press the screen never
         * sees. So wait for the refetch to *start* (the second call) and then to *land* (loading
         * off) before pressing again; asserting only "not busy" would pass on the frame before
         * TanStack has even flipped `isFetching`, which is the race this test used to lose.
         */
        await waitFor(() => {
            expect(repositories.kitchenOps.getOrderProposal).toHaveBeenCalledTimes(2);
        });
        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-supply-order-refresh').props.accessibilityState,
            ).toMatchObject({ busy: false });
        });

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId(
                    `${supplyOrderRowTestId(String(LOW_ONLY.stockItemId))}-quantity-input`,
                ),
                '9',
            );
        });

        /*
         * Pressed until the screen takes the press. Waiting for "not busy" above narrows the race
         * but cannot close it: on a loaded CI runner a fetch was still holding the button in its
         * loading state at this press, and the run failed with the typed 9 on screen, the page
         * marked unsaved, and no dialog. Once something has been typed a press never refetches —
         * it only asks — so pressing again cannot change what this test is checking.
         */
        await waitFor(
            () => {
                fireEvent.press(screen.getByTestId('kitchen-supply-order-refresh'));
                expect(screen.getByTestId('kitchen-supply-order-refresh-confirm')).toBeTruthy();
            },
            { timeout: 10_000 },
        );
    });

    it('counts what it is about to create and sends exactly the plan the preview shows', async () => {
        const unlinked = proposalRow(5, { itemNameEn: 'Dill', unassignedReason: 'noSupplier' });
        const createPurchaseOrders = jest.fn(async () => [purchaseOrder(1)]);

        const { repositories } = await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY, OUT_ONLY, unlinked], {
                createPurchaseOrders,
            }),
        });

        await openBuilderStep('review');
        await untilVisible('kitchen-supply-order-preview-total');

        // One supplier, one line — LOW_ONLY opened with a suggestion and a preferred supplier, and
        // the other two rows carry no quantity.
        expect(screen.getByTestId('kitchen-supply-order-preview-total')).toHaveTextContent(/1/);
        expect(screen.getByTestId('kitchen-supply-order-preview-lines')).toHaveTextContent(/1/);
        expect(screen.getByTestId('kitchen-supply-order-preview-left-behind')).toHaveTextContent(
            /2/,
        );

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-builder-create'));
        });
        await untilVisible('kitchen-supply-order-create-confirm');

        // The two kinds of "left behind" are named apart in the confirmation (§4), because they
        // have different fixes and lumping them together hides the one that matters.
        expect(screen.getByTestId('kitchen-supply-order-create-excluded')).toHaveTextContent(/2/);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-create-confirm-action'));
        });

        // Exactly `toBatchPayload(plan)` — the same object the supplier rows were built from.
        await waitFor(() => {
            expect(repositories.kitchenOps.createPurchaseOrders).toHaveBeenCalledWith({
                orders: [
                    {
                        supplierId: supplierId(1),
                        branchId: BRANCH,
                        lines: [{ stockItemId: LOW_ONLY.stockItemId, quantity: '15' }],
                    },
                ],
            });
        });

        /*
         * The builder steps aside: leaving somebody on a form whose rows have just been ordered
         * invites a second batch. It carries the new identifiers with it (SUP7, §7) so the landing
         * page can offer **Print them** — a standing callout rather than a toast action, because
         * the design system's toast has no action slot and a control that vanishes on a timer is a
         * control a person loses by looking away.
         */
        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                `/kitchen/supply-orders?created=${encodeURIComponent(String(purchaseOrderId(1)))}`,
            );
        });
    });

    it('says nothing was saved when the batch fails, in the dialog rather than as a toast', async () => {
        const createPurchaseOrders = jest.fn(async () => {
            throw new Error('nope');
        });

        await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY], { createPurchaseOrders }),
        });

        await openBuilderStep('review');
        await untilVisible('kitchen-supply-order-builder-create');

        // Create is at the foot of Ready to order, under what it creates.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-builder-create'));
        });
        await untilVisible('kitchen-supply-order-create-confirm');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-create-confirm-action'));
        });

        // The batch is atomic, so there is no partial state to explain — and the dialog stays open
        // because the honest offer is to try the same thing again.
        await untilVisible('kitchen-supply-order-create-failed');
        expect(screen.getByTestId('kitchen-supply-order-create-confirm')).toBeTruthy();
        expect(routerMock.__replace).not.toHaveBeenCalled();
    });

    it('adds a manually chosen shelf by re-asking the server rather than inventing a row', async () => {
        const { repositories } = await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY]),
        });

        await untilVisible('kitchen-supply-order-add-select-trigger');

        // Items are named, never coded: the catalogue code is a slug of the name beside it.
        expect(screen.queryByText(LOW_ONLY.itemCode)).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-add-select-trigger'));
        });
        const option = await screen.findByTestId(
            `kitchen-supply-order-add-select-option-${String(itemId(9))}`,
        );
        expect(option).toHaveTextContent(/^Item 9/);
        expect(option).not.toHaveTextContent(/ITM-09/);
        await act(async () => {
            fireEvent.press(option);
        });

        // One place decides what a proposal row looks like, suppliers resolved and all — so a shelf
        // somebody typed in comes back the same shape as the shelf that ran out.
        await waitFor(() => {
            expect(repositories.kitchenOps.getOrderProposal).toHaveBeenCalledWith(BRANCH, [
                itemId(9),
            ]);
        });
    });

    it('opens on the shortfall Requirements handed over, asking the server for those shelves', async () => {
        routerMock.__params.current = {
            items: `${String(itemId(7))},${String(itemId(8))}`,
            returnTo: '/kitchen/order-desk/requirements',
        };

        const { repositories } = await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([LOW_ONLY]),
        });

        await waitFor(() => {
            expect(repositories.kitchenOps.getOrderProposal).toHaveBeenCalledWith(BRANCH, [
                itemId(7),
                itemId(8),
            ]);
        });
        // Seeded once: the first ask already carried them, there was no empty one before it.
        expect(repositories.kitchenOps.getOrderProposal).not.toHaveBeenCalledWith(BRANCH, []);
    });
});

/* ------------------------------------------------------------------------------------------------
 * The order book on the landing page
 * ---------------------------------------------------------------------------------------------- */

describe('supply orders book', () => {
    it('lists the orders that exist and opens one', async () => {
        await renderStubScreen(<SupplyOrdersScreen />, {
            session: kitchenManagerSession(),
            repositories: landingOverrides(
                [LOW_ONLY],
                [purchaseOrder(1), purchaseOrder(2, { status: 'issued', lineCount: 3 })],
            ),
        });

        await untilVisible('kitchen-supply-orders-book-table');

        const first = purchaseOrderRowTestId(String(purchaseOrderId(1)));
        expect(screen.getByTestId(`${first}-number`)).toHaveTextContent('PO-ABCDEF01');
        expect(screen.getByTestId(`${first}-supplier`)).toHaveTextContent('Supplier 1');
        expect(screen.getByTestId(`${first}-lines`)).toHaveTextContent('1');

        // A word and a tone, never colour alone.
        expect(screen.getByTestId(`${first}-status`)).toHaveTextContent(/Draft/);
        expect(
            screen.getByTestId(`${purchaseOrderRowTestId(String(purchaseOrderId(2)))}-status`),
        ).toHaveTextContent(/Issued/);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${first}-open`));
        });
        expect(routerMock.__push).toHaveBeenCalledWith(
            `/kitchen/supply-orders/${String(purchaseOrderId(1))}`,
        );
    });

    /**
     * SUP7. The builder replaces itself with this page and hands over the identifiers it just
     * created; **Print them** lives in the callout that reads them.
     *
     * The count comes from the query string rather than from the book on purpose: the list is a
     * keyset page whose `totalCount` is null by contract, so counting the rows in hand would say
     * "2 orders created" whether two were created or twenty.
     */
    it('offers to print the batch the builder just created', async () => {
        const created = [purchaseOrderId(1), purchaseOrderId(2)].map(String);

        await renderStubScreen(<SupplyOrdersScreen created={created.join(',')} />, {
            session: kitchenManagerSession(),
            repositories: landingOverrides([LOW_ONLY], [purchaseOrder(1), purchaseOrder(2)]),
        });

        await untilVisible('kitchen-supply-orders-created');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-orders-created-print'));
        });
        expect(routerMock.__push).toHaveBeenCalledWith(
            `/kitchen/supply-orders/print?orders=${encodeURIComponent(created.join(','))}`,
        );
    });

    it('shows no created notice when the page was not reached from the builder', async () => {
        await renderStubScreen(<SupplyOrdersScreen />, {
            session: kitchenManagerSession(),
            repositories: landingOverrides([LOW_ONLY], [purchaseOrder(1)]),
        });

        await untilVisible('kitchen-supply-orders-book-table');
        expect(screen.queryByTestId('kitchen-supply-orders-created')).toBeNull();
    });

    it('dresses an empty book as a beginning rather than a failure', async () => {
        await renderStubScreen(<SupplyOrdersScreen />, {
            session: kitchenManagerSession(),
            repositories: landingOverrides([LOW_ONLY], []),
        });

        await untilVisible('kitchen-supply-orders-book-empty');

        // The draft figure counts the rows in hand and says so — "on this page", never a
        // kitchen-wide total, because the list is a keyset walk with a null total.
        expect(
            screen.getByTestId('kitchen-supply-orders-toolbar-figure-draft-value'),
        ).toHaveTextContent('0');
        expect(screen.getByTestId('kitchen-supply-orders-toolbar-figure-draft')).toHaveTextContent(
            /on this page/,
        );
    });
});

/* ------------------------------------------------------------------------------------------------
 * One order's own page
 * ---------------------------------------------------------------------------------------------- */

describe('purchase order detail', () => {
    it('lets a draft be edited, adds and removes lines, and saves the whole set', async () => {
        const updatePurchaseOrder = jest.fn(async () => purchaseOrder(1));

        const { repositories } = await renderStubScreen(
            <SupplyOrderDetailScreen order={String(purchaseOrderId(1))} />,
            {
                session: kitchenManagerSession(),
                repositories: detailOverrides(
                    purchaseOrder(1, { lines: [orderLine(1), orderLine(2)], lineCount: 2 }),
                    { updatePurchaseOrder },
                ),
            },
        );

        await untilVisible('kitchen-supply-order-detail-lines-table');

        // A draft names the live supplier: the order is still being addressed.
        expect(
            screen.getByTestId('kitchen-supply-order-detail-summary-supplier'),
        ).toHaveTextContent(/Supplier 1$/);

        // The summary states the order; its buttons live in the opening only.
        expect(screen.queryByTestId('kitchen-supply-order-detail-summary-issue')).toBeNull();

        // The summary beside the form counts the lines being edited, not the ones last saved.
        expect(screen.getByTestId('kitchen-supply-order-detail-summary-total')).toHaveTextContent(
            '2',
        );

        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`${purchaseOrderLineTestId(String(itemId(2)))}-remove`),
            );
        });

        expect(screen.getByTestId('kitchen-supply-order-detail-summary-total')).toHaveTextContent(
            '1',
        );
        expect(screen.getByTestId('kitchen-supply-order-detail-screen-dirty')).toBeTruthy();

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId(`${purchaseOrderLineTestId(String(itemId(1)))}-quantity-input`),
                '7.5',
            );
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-detail-screen-save'));
        });

        // A full replace: the body states the whole desired set, because the endpoint is a replace
        // and a diff would need an identity for a line the client does not name.
        await waitFor(() => {
            expect(repositories.kitchenOps.updatePurchaseOrder).toHaveBeenCalledWith(
                purchaseOrderId(1),
                { notes: null, lines: [{ stockItemId: itemId(1), quantity: '7.5' }] },
            );
        });
    });

    it('shows the frozen snapshot on an issued order and refuses every edit', async () => {
        await renderStubScreen(<SupplyOrderDetailScreen order={String(purchaseOrderId(1))} />, {
            session: kitchenManagerSession(),
            repositories: detailOverrides(
                purchaseOrder(1, {
                    status: 'issued',
                    issuedAt: '2026-08-17T10:00:00+00:00',
                    recipientSnapshot: SNAPSHOT,
                }),
            ),
        });

        await untilVisible('kitchen-supply-order-detail-issued-notice');

        // The document, not the live record (§3.5). A supplier that has since been renamed must not
        // rewrite the copy they are holding.
        expect(
            screen.getByTestId('kitchen-supply-order-detail-summary-supplier'),
        ).toHaveTextContent(/Supplier 1 as it was$/);
        expect(screen.getByTestId('kitchen-supply-order-detail-subtitle')).toHaveTextContent(
            /Supplier 1 as it was/,
        );

        // Frozen: no save, no quantity box, no add picker, no issue — and cancel survives, because
        // an issued order can still be called off.
        expect(screen.queryByTestId('kitchen-supply-order-detail-screen-save')).toBeNull();
        expect(
            screen.queryByTestId(`${purchaseOrderLineTestId(String(itemId(1)))}-quantity-input`),
        ).toBeNull();
        expect(screen.queryByTestId('kitchen-supply-order-detail-add-line-trigger')).toBeNull();
        expect(screen.queryByTestId('kitchen-supply-order-detail-issue')).toBeNull();
        expect(screen.getByTestId('kitchen-supply-order-detail-cancel')).toBeTruthy();
    });

    it.each([
        ['draft', { save: true, issue: true, cancel: true, print: true }],
        ['issued', { save: false, issue: false, cancel: true, print: true }],
        ['partially_received', { save: false, issue: false, cancel: false, print: true }],
        ['received', { save: false, issue: false, cancel: false, print: true }],
        ['cancelled', { save: false, issue: false, cancel: false, print: false }],
    ] as const)('offers exactly the controls a %s order permits', async (status, expected) => {
        await renderStubScreen(<SupplyOrderDetailScreen order={String(purchaseOrderId(1))} />, {
            session: kitchenManagerSession(),
            repositories: detailOverrides(
                purchaseOrder(1, {
                    status,
                    issuedAt: status === 'draft' ? null : '2026-08-17T10:00:00+00:00',
                    cancelledAt: status === 'cancelled' ? '2026-08-18T10:00:00+00:00' : null,
                    recipientSnapshot: status === 'draft' ? null : SNAPSHOT,
                }),
            ),
        });

        await untilVisible('kitchen-supply-order-detail-lines-table');

        // The closed capability records, read through the screen. The two receiving rows are filled
        // in ahead of the slice that produces them, and `cancel: false` on both is §3.5: an order
        // with deliveries against it is never cancelled as though nothing happened.
        const present = (testID: string) => screen.queryByTestId(testID) !== null;

        expect(present('kitchen-supply-order-detail-screen-save')).toBe(expected.save);
        expect(present('kitchen-supply-order-detail-issue')).toBe(expected.issue);
        expect(present('kitchen-supply-order-detail-cancel')).toBe(expected.cancel);
        /*
         * SUP7. Four of the five have a document worth putting on paper — a draft's is a preview
         * carrying a Draft marker. `cancelled` is the exception and it is the interesting one: the
         * sheet exists to be handed to a supplier, and handing over an order that was called off is
         * how a delivery nobody ordered turns up at the door.
         */
        expect(present('kitchen-supply-order-detail-print')).toBe(expected.print);
    });

    it('confirms before issuing, then opens the sheet it just froze', async () => {
        const issuePurchaseOrder = jest.fn(async () =>
            purchaseOrder(1, {
                status: 'issued',
                issuedAt: '2026-08-17T10:00:00+00:00',
                recipientSnapshot: SNAPSHOT,
            }),
        );

        const { repositories } = await renderStubScreen(
            <SupplyOrderDetailScreen order={String(purchaseOrderId(1))} />,
            {
                session: kitchenManagerSession(),
                repositories: detailOverrides(purchaseOrder(1), { issuePurchaseOrder }),
            },
        );

        await untilVisible('kitchen-supply-order-detail-issue');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-detail-issue'));
        });
        await untilVisible('kitchen-supply-order-detail-issue-confirm');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-detail-issue-confirm-action'));
        });

        await waitFor(() => {
            expect(repositories.kitchenOps.issuePurchaseOrder).toHaveBeenCalledWith(
                purchaseOrderId(1),
            );
        });

        /*
         * §7's **Issue and print**, and the order of the two halves is the claim. The navigation
         * happens inside `onSuccess`, so the sheet is only ever reached once the server has frozen
         * the document — printing first would put a Draft-marked preview in somebody's hand and
         * leave the real one unprinted.
         */
        await waitFor(() => {
            expect(routerMock.__push).toHaveBeenCalledWith(
                `/kitchen/supply-orders/print?orders=${encodeURIComponent(String(purchaseOrderId(1)))}`,
            );
        });
    });

    it('answers an identifier that is not one with the not-found state rather than a failure', async () => {
        await renderStubScreen(<SupplyOrderDetailScreen order="not-an-identifier" />, {
            session: kitchenManagerSession(),
            repositories: { kitchenOps: {} },
        });

        await untilVisible('kitchen-supply-order-detail-not-found');

        // Nothing was fetched: a hand-typed link is a client-side answer, not a round trip.
        expect(screen.queryByTestId('kitchen-supply-order-detail-lines-table')).toBeNull();
    });
});

describe('supply order builder — a new supplier made in place', () => {
    it('adds the supplier without leaving, and chooses it on the rows still waiting for one', async () => {
        const unlinked = proposalRow(5, { itemNameEn: 'Dill', unassignedReason: 'noSupplier' });
        const createSupplier = jest.fn(async () => supplierRecord(8));

        const { repositories } = await renderStubScreen(<SupplyOrderBuilderScreen />, {
            session: kitchenManagerSession(),
            repositories: builderOverrides([unlinked], { createSupplier }),
        });

        await openBuilderStep('unlinked');
        await untilVisible('kitchen-supply-order-unlinked');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-add-supplier'));
        });
        // A pop-up on this page — going to the Suppliers page would lose the order in progress.
        expect(routerMock.__push).not.toHaveBeenCalled();
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-supply-order-new-supplier-name'),
                'Supplier 8',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-supply-order-new-supplier-confirm'));
        });

        await waitFor(() => {
            expect(repositories.kitchenOps.createSupplier).toHaveBeenCalledTimes(1);
        });
        expect(
            await screen.findByTestId('kitchen-supply-order-supplier-added-toast'),
        ).toHaveTextContent(/Supplier 8 added and chosen for 1 item/);
        // Still here, on the same order.
        expect(routerMock.__push).not.toHaveBeenCalled();
        expect(routerMock.__replace).not.toHaveBeenCalled();
        expect(screen.getByTestId('kitchen-supply-order-unlinked')).toBeTruthy();
    });
});
