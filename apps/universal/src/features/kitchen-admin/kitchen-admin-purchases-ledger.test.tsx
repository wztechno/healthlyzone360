import type {
    CursorPage,
    PurchaseLedgerLine,
    SpendSummary,
    SpendSummaryCurrencyTotals,
    SpendSummaryPeriod,
    StockItem,
    Supplier,
} from '@healthy360/api-client/contracts';
import { GoodsReceiptId, StockItemId, SupplierId } from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { kitchenManagerSession } from '../../testing/session-fixtures.ts';
import type { RepositoryOverrides } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { PurchasesLedgerScreen } from './screens/purchases-ledger-screen.tsx';

/**
 * The purchases ledger and its two summary modes (INV1.1, SUP6), against a world this file authors.
 *
 * Nothing here stubs a hook: every row below is declared in this file and handed to
 * `renderStubScreen`, so a repository method the screen reaches for and this file did not declare
 * rejects with `StubNotConfiguredError` naming it rather than rendering an empty state over a hole.
 *
 * Six things this file exists to prove:
 *
 * 1. **Only the visible mode fetches.** Two modes of one screen must not cost two requests.
 * 2. **Switching modes keeps the filters.** A manager who narrowed to one supplier and then asked
 *    for the monthly total should not have to say "this supplier" twice.
 * 3. **A complete period and an incomplete one look different**, and the difference is a badge with
 *    its own icon and words — never colour alone — with the reason behind an (i).
 * 4. **Two currencies are two figures**, and there is no figure anywhere adding them.
 * 5. **A period with nothing priced shows no money at all.** §3.7: an unpriced line contributes to
 *    quantity history and not to money, and a zero there would read as a quiet week.
 * 6. **An empty range is a good state**, not an error and not a blank card.
 */

/*
 * The screen renders inside `Gate`, which imports `Redirect` from `expo-router`, which pulls in
 * `standard-navigation` — untranspiled ESM that this app's `transformIgnorePatterns` does not let
 * through, so the whole suite failed to load with "Cannot use import statement outside a module"
 * before a single test ran. Every other screen suite in the repo mocks the router for the same
 * reason; this one was the only one that did not.
 */
jest.mock('expo-router', () => ({
    __esModule: true,
    useRouter: () => ({
        push: jest.fn(),
        replace: jest.fn(),
        setParams: jest.fn(),
        back: jest.fn(),
        prefetch: jest.fn(),
    }),
    usePathname: () => '/kitchen/purchases',
    useLocalSearchParams: () => ({}),
    Redirect: () => null,
}));

const SUPPLIER_A = SupplierId.unsafe('01935f6d-0000-7000-8000-0000000000a1');
const ITEM_A = StockItemId.unsafe('01935f6d-0000-7000-8000-0000000000b1');

function supplier(): Supplier {
    return {
        id: SUPPLIER_A,
        code: 'SUP-A',
        name: { en: 'Gulf Fresh', ar: 'الخليج الطازج' },
        currencyCode: 'USD',
        contactEmail: null,
        contactPhone: null,
        address: null,
        paymentTerms: null,
        leadTimeDays: null,
        notes: null,
        archivedAt: null,
        contactCount: 0,
        suppliedItemCount: 1,
        primaryContact: null,
    };
}

function stockItem(): StockItem {
    return {
        id: ITEM_A,
        code: 'FLR-1',
        nameEn: 'Flour',
        unitCode: 'kg',
        ingredientId: null,
        catalogueItemId: null,
        backing: 'ingredient',
        isStocked: true,
        hasHistory: true,
        tvaApplies: false,
    };
}

function ledgerLine(overrides: Partial<PurchaseLedgerLine> = {}): PurchaseLedgerLine {
    return {
        id: '01935f6d-0000-7000-8000-0000000000c1',
        goodsReceiptId: GoodsReceiptId.unsafe('01935f6d-0000-7000-8000-0000000000d1'),
        receivedAt: '2026-07-27T09:00:00Z',
        receivedOn: '2026-07-27',
        supplier: { id: SUPPLIER_A, code: 'SUP-A', nameEn: 'Gulf Fresh' },
        documentRef: 'DN-1',
        purchaseOrderId: null,
        purchaseOrderNumber: null,
        costStatus: 'complete',
        stockItemId: ITEM_A,
        itemCode: 'FLR-1',
        itemNameEn: 'Flour',
        ingredientId: null,
        quantity: '10.0000',
        unitId: null,
        unitPriceAmount: '2.500000',
        lineTotalAmount: '25.000000',
        costCurrencyCode: 'USD',
        lastUnitPriceAmount: null,
        priceVariancePercent: null,
        valuationPendingFx: false,
        costsRedacted: false,
        gtin: null,
        supplierLot: null,
        expiresOn: null,
        bestBeforeOn: null,
        ...overrides,
    };
}

/** A second line: more of a dearer item, at a smaller total, so each column orders differently. */
const SUGAR_LINE = ledgerLine({
    id: '01935f6d-0000-7000-8000-0000000000c2',
    stockItemId: StockItemId.unsafe('01935f6d-0000-7000-8000-0000000000b2'),
    itemCode: 'SGR-1',
    itemNameEn: 'Sugar',
    quantity: '40.0000',
    unitPriceAmount: '0.400000',
    lineTotalAmount: '16.000000',
});

function totals(overrides: Partial<SpendSummaryCurrencyTotals> = {}): SpendSummaryCurrencyTotals {
    return {
        currencyCode: 'USD',
        receiptCount: 1,
        receivedLineCount: 2,
        itemSubtotal: '30.000000',
        discountTotal: '2.000000',
        taxTotal: '1.500000',
        deliveryTotal: '5.000000',
        otherChargesTotal: '0.500000',
        invoiceTotal: '35.000000',
        invoicedReceiptCount: 1,
        bySupplier: null,
        byStockItem: null,
        ...overrides,
    };
}

function period(overrides: Partial<SpendSummaryPeriod> = {}): SpendSummaryPeriod {
    return {
        period: '2026-W31',
        periodStart: '2026-07-27',
        periodEnd: '2026-08-02',
        receiptCount: 1,
        unpricedReceiptCount: 0,
        unpricedLineCount: 0,
        valuationPendingLineCount: 0,
        isComplete: true,
        totalsByCurrency: [totals()],
        ...overrides,
    };
}

function summary(periods: readonly SpendSummaryPeriod[]): SpendSummary {
    return { groupBy: 'week', from: '2025-08-18', to: '2026-08-18', periods };
}

function ledgerPage(): CursorPage<PurchaseLedgerLine> {
    return { items: [ledgerLine()], nextCursor: null, hasMore: false, totalCount: null };
}

function overrides(extra: RepositoryOverrides['kitchenOps'] = {}): RepositoryOverrides {
    return {
        kitchenOps: {
            listSuppliers: async () => [supplier()],
            listStockItems: async () => [stockItem()],
            listPurchasesLedger: async () => ledgerPage(),
            ...extra,
        },
    };
}

/** Waits for an element, with the same contention headroom the other kitchen suites document. */
function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

describe('purchases ledger detail mode', () => {
    it('lists the lines and never asks the summary endpoint for a page it is not showing', async () => {
        const harness = await renderStubScreen(<PurchasesLedgerScreen />, {
            session: kitchenManagerSession(),
            repositories: overrides({ getSpendSummary: async () => summary([]) }),
        });

        await untilVisible('kitchen-purchases-ledger-table');

        expect(harness.repositories.kitchenOps.getSpendSummary).not.toHaveBeenCalled();

        // No banner explaining the cost permission: the team's no-helper-copy rule.
        expect(screen.queryByTestId('kitchen-purchases-ledger-cost-note')).toBeNull();
    });

    it('keeps its filters on one row: the dates beside the search, and no panel under it', async () => {
        await renderStubScreen(<PurchasesLedgerScreen />, {
            session: kitchenManagerSession(),
            repositories: overrides(),
        });

        await untilVisible('kitchen-purchases-ledger-table');

        const toolbar = screen.getByTestId('kitchen-ledger-toolbar');
        expect(within(toolbar).getByTestId('kitchen-ledger-filter-from')).toBeTruthy();
        expect(within(toolbar).getByTestId('kitchen-ledger-filter-to')).toBeTruthy();
        // Supplier, item and price state are header filters now; nothing repeats them.
        expect(screen.queryByTestId('kitchen-ledger-filters')).toBeNull();
        expect(screen.queryByTestId('kitchen-ledger-filter-supplier')).toBeNull();
        expect(screen.queryByTestId('kitchen-ledger-filter-item')).toBeNull();
        expect(screen.queryByTestId('kitchen-ledger-cost-status-unpriced')).toBeNull();
    });

    it('pages like every other table, from the cursors the server hands back', async () => {
        const harness = await renderStubScreen(<PurchasesLedgerScreen />, {
            session: kitchenManagerSession(),
            repositories: overrides({
                listPurchasesLedger: async (filter) =>
                    filter?.cursor === 'page-2'
                        ? {
                              items: [SUGAR_LINE],
                              nextCursor: null,
                              hasMore: false,
                              totalCount: null,
                          }
                        : {
                              items: [ledgerLine()],
                              nextCursor: 'page-2',
                              hasMore: true,
                              totalCount: null,
                          },
            }),
        });

        await untilVisible('kitchen-purchases-ledger-pagination-pages-page-2');
        expect(harness.repositories.kitchenOps.listPurchasesLedger).toHaveBeenCalledWith(
            expect.objectContaining({ limit: 18 }),
        );
        // There is no button promising a page the server has not said exists.
        expect(screen.queryByTestId('kitchen-purchases-ledger-pagination-pages-page-3')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-purchases-ledger-pagination-pages-page-2'));
        });
        await waitFor(() => {
            expect(screen.getByText('Sugar')).toBeTruthy();
        });
        expect(harness.repositories.kitchenOps.listPurchasesLedger).toHaveBeenCalledWith(
            expect.objectContaining({ cursor: 'page-2', limit: 18 }),
        );

        // Back to the first page: no cursor at all.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-purchases-ledger-pagination-pages-page-1'));
        });
        await waitFor(() => {
            expect(screen.getByText('Flour')).toBeTruthy();
        });
    });
});

describe('purchases ledger column headers', () => {
    // Above `md` the Catalogue draws tracks with headers; Jest's default 750px window is below it.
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

    it('sends the Supplier and State header filters with the request, since the ledger is paged', async () => {
        const harness = await renderStubScreen(<PurchasesLedgerScreen />, {
            session: kitchenManagerSession(),
            repositories: overrides(),
        });

        await untilVisible('kitchen-purchases-ledger-table');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-purchases-ledger-column-supplier-trigger'));
        });
        await untilVisible(`kitchen-purchases-ledger-column-supplier-${String(SUPPLIER_A)}`);
        await act(async () => {
            fireEvent.press(
                screen.getByTestId(
                    `kitchen-purchases-ledger-column-supplier-${String(SUPPLIER_A)}`,
                ),
            );
        });

        await waitFor(() => {
            expect(harness.repositories.kitchenOps.listPurchasesLedger).toHaveBeenCalledWith(
                expect.objectContaining({ supplierId: SUPPLIER_A }),
            );
        });

        await untilVisible('kitchen-purchases-ledger-column-state-trigger');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-purchases-ledger-column-state-trigger'));
        });
        await untilVisible('kitchen-purchases-ledger-column-state-partial');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-purchases-ledger-column-state-partial'));
        });

        await waitFor(() => {
            expect(harness.repositories.kitchenOps.listPurchasesLedger).toHaveBeenCalledWith(
                expect.objectContaining({ supplierId: SUPPLIER_A, costStatus: 'partial' }),
            );
        });
    });

    it('filters by item from its header, and sends it with the request', async () => {
        const harness = await renderStubScreen(<PurchasesLedgerScreen />, {
            session: kitchenManagerSession(),
            repositories: overrides(),
        });

        await untilVisible('kitchen-purchases-ledger-column-item-trigger');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-purchases-ledger-column-item-trigger'));
        });
        await untilVisible(`kitchen-purchases-ledger-column-item-${String(ITEM_A)}`);
        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`kitchen-purchases-ledger-column-item-${String(ITEM_A)}`),
            );
        });

        await waitFor(() => {
            expect(harness.repositories.kitchenOps.listPurchasesLedger).toHaveBeenCalledWith(
                expect.objectContaining({ stockItemId: ITEM_A }),
            );
        });
    });

    it('shows the item by name, the price in its own column, and sorts every figure', async () => {
        await renderStubScreen(<PurchasesLedgerScreen />, {
            session: kitchenManagerSession(),
            repositories: overrides({
                listPurchasesLedger: async () => ({
                    items: [ledgerLine(), SUGAR_LINE],
                    nextCursor: null,
                    hasMore: false,
                    totalCount: null,
                }),
            }),
        });

        await untilVisible('kitchen-purchases-ledger-table');
        // The name alone — the code is the name's slug, and the price is a column of its own.
        expect(screen.queryByText('FLR-1', { exact: false })).toBeNull();
        expect(
            screen.getByTestId('kitchen-ledger-01935f6d-0000-7000-8000-0000000000c1-unit-price'),
        ).toHaveTextContent('2.50 USD');

        const order = () =>
            screen
                .getAllByTestId(/^kitchen-ledger-.*-total$/)
                .map((cell) => String(cell.props.testID).slice(-7, -6));

        // Quantity, ascending: Flour (10) before Sugar (40).
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-purchases-ledger-column-quantity-trigger'));
        });
        expect(order()).toEqual(['1', '2']);

        // Line total, ascending: Sugar (16.00) before Flour (25.00).
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-purchases-ledger-column-lineTotal-trigger'),
            );
        });
        expect(order()).toEqual(['2', '1']);

        // Unit price, descending on the second press: Flour (2.50) before Sugar (0.40).
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-purchases-ledger-column-unitPrice-trigger'),
            );
        });
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-purchases-ledger-column-unitPrice-trigger'),
            );
        });
        expect(order()).toEqual(['1', '2']);
    });
});

describe('purchases ledger summary modes', () => {
    // The summary is a Catalogue table too, and its cells are drawn as tracks only above `md`.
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

    it('shows a complete period with its money, and switching modes keeps the filters', async () => {
        const harness = await renderStubScreen(
            <PurchasesLedgerScreen supplier={String(SUPPLIER_A)} />,
            {
                session: kitchenManagerSession(),
                repositories: overrides({ getSpendSummary: async () => summary([period()]) }),
            },
        );

        await untilVisible('kitchen-purchases-ledger-table');

        // Three buttons, every mode in sight — no menu to open first.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ledger-mode-weekly'));
        });

        await untilVisible('kitchen-ledger-period-2026-W31');

        // The deep-linked supplier survives the switch: one set of filters, two modes.
        await waitFor(() => {
            expect(harness.repositories.kitchenOps.getSpendSummary).toHaveBeenCalledWith(
                expect.objectContaining({ groupBy: 'week', supplierId: SUPPLIER_A }),
            );
        });

        // A regex, not a bare string: the badge carries its own icon glyph beside the word (which is
        // the point of §3 — never colour alone), and `toHaveTextContent` matches a string exactly.
        expect(screen.getByTestId('kitchen-ledger-period-2026-W31-state')).toHaveTextContent(
            /Complete/,
        );
        expect(screen.getByTestId('kitchen-ledger-period-2026-W31-USD-subtotal')).toHaveTextContent(
            '30.00 USD',
        );
        // Item spend and the invoiced total are two named figures, never one.
        expect(
            screen.getByTestId('kitchen-ledger-period-2026-W31-USD-invoice-total'),
        ).toHaveTextContent('35.00 USD');

        // The charges behind the difference are columns in the picker, not on by default.
        expect(screen.queryByTestId('kitchen-ledger-period-2026-W31-USD-tax')).toBeNull();
        // A summary has no item to search for, and says which window it read in the date buttons.
        expect(screen.queryByTestId('kitchen-ledger-toolbar-search')).toBeNull();
        expect(screen.queryByTestId('kitchen-ledger-summary-range')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ledger-mode-monthly'));
        });

        await waitFor(() => {
            expect(harness.repositories.kitchenOps.getSpendSummary).toHaveBeenCalledWith(
                expect.objectContaining({ groupBy: 'month', supplierId: SUPPLIER_A }),
            );
        });
    });

    it('opens straight into a summary from the deep link and separates two currencies', async () => {
        await renderStubScreen(<PurchasesLedgerScreen mode="monthly" />, {
            session: kitchenManagerSession(),
            repositories: overrides({
                getSpendSummary: async () =>
                    summary([
                        period({
                            period: '2026-07',
                            periodStart: '2026-07-01',
                            periodEnd: '2026-07-31',
                            totalsByCurrency: [
                                totals({ currencyCode: 'EUR', itemSubtotal: '12.000000' }),
                                totals({ currencyCode: 'USD', itemSubtotal: '30.000000' }),
                            ],
                        }),
                    ]),
            }),
        });

        await untilVisible('kitchen-ledger-period-2026-07');

        // Two lines, two figures, and nothing anywhere adding 12 and 30 — there is no
        // exchange rate in this system.
        expect(screen.getByTestId('kitchen-ledger-period-2026-07-EUR-subtotal')).toHaveTextContent(
            '12.00 EUR',
        );
        expect(screen.getByTestId('kitchen-ledger-period-2026-07-USD-subtotal')).toHaveTextContent(
            '30.00 USD',
        );
        expect(screen.queryByTestId('kitchen-purchases-ledger-table')).toBeNull();
    });

    it('shows an unpriced period as Incomplete with no money at all', async () => {
        await renderStubScreen(<PurchasesLedgerScreen mode="weekly" />, {
            session: kitchenManagerSession(),
            repositories: overrides({
                getSpendSummary: async () =>
                    summary([
                        period({
                            receiptCount: 1,
                            unpricedReceiptCount: 1,
                            unpricedLineCount: 2,
                            valuationPendingLineCount: 1,
                            isComplete: false,
                            totalsByCurrency: [],
                        }),
                    ]),
            }),
        });

        await untilVisible('kitchen-ledger-period-2026-W31');

        // The two counts are two different jobs and are said separately, each as a badge.
        expect(screen.getByTestId('kitchen-ledger-period-2026-W31-unpriced')).toHaveTextContent(
            /2 unpriced/,
        );
        expect(screen.getByTestId('kitchen-ledger-period-2026-W31-pending-fx')).toHaveTextContent(
            /1 pending FX/,
        );
        // Why the figures are short sits behind the (i), not as a sentence on the row.
        expect(screen.getByTestId('kitchen-ledger-period-2026-W31-info')).toBeTruthy();
        // No money, rather than a zero that would read as a quiet week.
        expect(screen.getByTestId('kitchen-ledger-period-2026-W31-no-money')).toHaveTextContent(
            'Nothing priced',
        );
        expect(screen.queryByTestId('kitchen-ledger-period-2026-W31-USD-subtotal')).toBeNull();
    });

    it('counts the periods on the Lens bar, and filters the table by completeness', async () => {
        await renderStubScreen(<PurchasesLedgerScreen mode="monthly" />, {
            session: kitchenManagerSession(),
            repositories: overrides({
                getSpendSummary: async () =>
                    summary([
                        period({
                            period: '2026-10',
                            periodStart: '2026-10-01',
                            periodEnd: '2026-10-31',
                            unpricedLineCount: 1,
                            isComplete: false,
                        }),
                        period({
                            period: '2026-09',
                            periodStart: '2026-09-01',
                            periodEnd: '2026-09-30',
                        }),
                    ]),
            }),
        });

        await untilVisible('kitchen-ledger-period-2026-10');

        const figure = (key: string) =>
            screen.getByTestId(`kitchen-ledger-toolbar-figure-${key}-value`);
        expect(figure('all')).toHaveTextContent('2');
        expect(figure('complete')).toHaveTextContent('1');
        expect(figure('incomplete')).toHaveTextContent('1');
        expect(figure('unpriced')).toHaveTextContent('1');
        // Priced lines plus the unpriced one: the period's every delivery.
        expect(screen.getByTestId('kitchen-ledger-period-2026-10-lines')).toHaveTextContent('3');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ledger-toolbar-figure-incomplete'));
        });

        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-ledger-period-2026-09')).toBeNull();
        });
        expect(screen.getByTestId('kitchen-ledger-period-2026-10')).toBeTruthy();
        expect(screen.getByTestId('kitchen-ledger-toolbar-result')).toHaveTextContent('1 of 2');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-ledger-toolbar-clear'));
        });
        await untilVisible('kitchen-ledger-period-2026-09');
    });

    it('treats a range with no deliveries as a good state', async () => {
        await renderStubScreen(<PurchasesLedgerScreen mode="weekly" />, {
            session: kitchenManagerSession(),
            repositories: overrides({ getSpendSummary: async () => summary([]) }),
        });

        await untilVisible('kitchen-purchases-ledger-summary-empty');

        expect(screen.queryByTestId('kitchen-purchases-ledger-error')).toBeNull();
    });
});
