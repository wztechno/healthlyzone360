import { ApiError, barcodeInvalidFailure, validationFailure } from '@healthy360/api-client';
import type {
    BarcodeScan,
    IngredientBarcodeScan,
    ItemLatestPurchase,
    LinkIngredientBarcodeRequest,
    PostGoodsReceiptRequest,
    ProcurementReference,
    ReceivableOrder,
    StockItem,
} from '@healthy360/api-client/contracts';
import {
    GoodsReceiptId,
    IngredientId,
    PurchaseOrderId,
    StockItemId,
    SupplierId,
} from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useRouter } from 'expo-router';

import { TEST_BRANCH_ID, kitchenManagerSession } from '../../testing/session-fixtures.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { stockItemLinesToReceiptInputs } from './ops-line-editor.tsx';
import { PostReceiptScreen } from './screens/post-receipt-screen.tsx';

/**
 * The Post Receipt page (`/kitchen/procurement/new`), against a world this file authors.
 *
 * 1. **A market purchase refuses on press, and says why.** Post is never greyed out: pressing it
 *    with an incomplete line names each missing field in the issue tray and posts nothing;
 *    completing it posts exactly the rows on screen, with no supplier and no order.
 *
 * The window is a desk's (1440 wide), so the tray is docked beside the page, open, its cards drawn.
 * 2. **A price far from the last one is flagged** — the size of a slipped decimal.
 * 3. **A delivery is filled from its order.** Choosing the order prefills what is still to come —
 *    and only that — ties each row to its order line, and brings the supplier with it.
 * 4. **An over-receipt has to be said out loud.** More than was outstanding opens the confirmation
 *    and the note, both named as blockers until given, and both sent once they are.
 * 5. **A server refusal lands on its fields** and in the tray, not in a generic card (BUG-06).
 */

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
    __esModule: true,
    default: () => ({ width: 1440, height: 900, scale: 1, fontScale: 1 }),
}));

jest.mock('expo-router', () => {
    const push = jest.fn();
    const replace = jest.fn();
    return {
        __esModule: true,
        useRouter: () => ({
            push,
            replace,
            setParams: jest.fn(),
            back: jest.fn(),
            prefetch: jest.fn(),
        }),
        usePathname: () => '/kitchen/procurement/new',
        useLocalSearchParams: () => ({}),
        Redirect: () => null,
    };
});

/*
 * The form is four steps and draws one at a time (Procurement boards, 2026-11-24). The helpers open
 * the step a control sits on before touching it, the way a reader clicks its name in the step row.
 */
const STEP_OF: readonly (readonly [string, string])[] = [
    ['kitchen-procurement-post-order', 'arrival'],
    ['kitchen-procurement-post-orders-empty', 'arrival'],
    ['kitchen-post-receipt-arrival', 'arrival'],
    ['kitchen-post-receipt-open-orders', 'arrival'],
    ['kitchen-procurement-post-supplier', 'receipt'],
    ['kitchen-procurement-post-new-supplier', 'receipt'],
    ['kitchen-procurement-post-document-ref', 'receipt'],
    ['kitchen-procurement-post-invoice-ref', 'receipt'],
    ['kitchen-procurement-post-received-on', 'receipt'],
    ['kitchen-post-receipt-details', 'receipt'],
    ['kitchen-procurement-post-confirm', 'check'],
    ['kitchen-post-receipt-summary', 'check'],
    ['kitchen-post-receipt-rises', 'check'],
    ['kitchen-post-receipt-fixes', 'check'],
    ['kitchen-procurement-post-', 'lines'],
    ['kitchen-post-receipt-', 'lines'],
];

function openStepFor(testID: string) {
    if (screen.queryByTestId(testID) !== null) return;
    const step = STEP_OF.find(([prefix]) => testID.startsWith(prefix))?.[1];
    const tab =
        step === undefined ? null : screen.queryByTestId(`kitchen-post-receipt-steps-${step}`);
    if (tab !== null) fireEvent.press(tab);
}

/** Waits for an element, with the contention headroom the other kitchen suites document. */
function untilVisible(testID: string) {
    return waitFor(
        () => {
            openStepFor(testID);
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

async function press(testID: string) {
    await act(async () => {
        openStepFor(testID);
    });
    await act(async () => {
        fireEvent.press(screen.getByTestId(testID));
    });
}

async function choose(selectTestID: string, value: string) {
    await press(`${selectTestID}-trigger`);
    await act(async () => {
        fireEvent.press(await screen.findByTestId(`${selectTestID}-option-${value}`));
    });
}

async function type(testID: string, text: string) {
    await act(async () => {
        openStepFor(testID);
    });
    await act(async () => {
        fireEvent.changeText(screen.getByTestId(testID), text);
    });
}

/* ------------------------------------------------------------------------------------------------
 * The world
 * ---------------------------------------------------------------------------------------------- */

const CHICKEN = StockItemId.unsafe('01935f6d-0000-7000-8000-0000000000b1');
const OIL = StockItemId.unsafe('01935f6d-0000-7000-8000-0000000000b2');
const QUINOA = StockItemId.unsafe('01935f6d-0000-7000-8000-0000000000b3');
const SUPPLIER = SupplierId.unsafe('01935f6d-0000-7000-8000-0000000000a1');
const ORDER = PurchaseOrderId.unsafe('01935f6d-0000-7000-8000-0000000000c1');
const KG = 'unit-kg';
const LITRE = 'unit-l';

function shelf(id: StockItemId, code: string, nameEn: string, unitCode: string): StockItem {
    return {
        id,
        code,
        nameEn,
        unitCode,
        ingredientId: null,
        catalogueItemId: null,
        backing: 'ingredient',
        isStocked: true,
        hasHistory: true,
        tvaApplies: false,
    };
}

const STOCK_ITEMS: readonly StockItem[] = [
    shelf(CHICKEN, 'ING-0031', 'Chicken breast, fresh', 'kg'),
    shelf(OIL, 'ING-0009', 'Olive oil, extra virgin', 'l'),
    shelf(QUINOA, 'ING-0104', 'Quinoa, white', 'kg'),
];

const REFERENCE: ProcurementReference = {
    currencies: [],
    defaultCurrencyCode: 'USD',
    measurementUnits: [
        { id: KG, code: 'kg', dimension: 'mass', nameEn: 'Kilogram' },
        { id: 'unit-g', code: 'g', dimension: 'mass', nameEn: 'Gram' },
        { id: LITRE, code: 'l', dimension: 'volume', nameEn: 'Litre' },
    ],
};

const OPEN_ORDER: ReceivableOrder = {
    id: ORDER,
    number: 'SO-2026-0035',
    status: 'partially_received',
    branchId: TEST_BRANCH_ID,
    supplier: { id: SUPPLIER, code: 'BEQAA-FRESH', nameEn: 'Beqaa Fresh Produce' },
    issuedAt: '2026-09-20T08:00:00Z',
    lineCount: 3,
    outstandingLineCount: 2,
    lines: [
        {
            purchaseOrderLineId: 'po-line-chicken',
            stockItemId: CHICKEN,
            itemCode: 'ING-0031',
            itemNameEn: 'Chicken breast, fresh',
            itemNameAr: null,
            unitCode: 'kg',
            unitId: KG,
            orderedQuantity: '40',
            receivedQuantity: '16',
            outstandingQuantity: '24',
        },
        {
            purchaseOrderLineId: 'po-line-oil',
            stockItemId: OIL,
            itemCode: 'ING-0009',
            itemNameEn: 'Olive oil, extra virgin',
            itemNameAr: null,
            unitCode: 'l',
            unitId: LITRE,
            orderedQuantity: '30',
            receivedQuantity: '30',
            outstandingQuantity: '0',
        },
        {
            purchaseOrderLineId: 'po-line-quinoa',
            stockItemId: QUINOA,
            itemCode: 'ING-0104',
            itemNameEn: 'Quinoa, white',
            itemNameAr: null,
            unitCode: 'kg',
            unitId: KG,
            orderedQuantity: '20',
            receivedQuantity: '0',
            outstandingQuantity: '20',
        },
    ],
};

const CHICKEN_LAST: ItemLatestPurchase = {
    stockItemId: CHICKEN,
    supplier: null,
    goodsReceiptId: GoodsReceiptId.unsafe('01935f6d-0000-7000-8000-0000000000d1'),
    documentRef: 'DN-4400',
    receivedAt: '2026-09-01T08:00:00Z',
    quantity: '20',
    unitId: KG,
    unitCode: 'kg',
    unitPriceAmount: '2.000000',
    costCurrencyCode: 'USD',
};

function world(posted: PostGoodsReceiptRequest[]) {
    return {
        kitchenOps: {
            listSuppliers: async () => [],
            listStockItems: async () => STOCK_ITEMS,
            getProcurementReference: async () => REFERENCE,
            listReceivableOrders: async () => [OPEN_ORDER],
            listItemLatestPurchases: async () => [CHICKEN_LAST],
            postGoodsReceipt: async (request: PostGoodsReceiptRequest) => {
                posted.push(request);
                return {
                    id: GoodsReceiptId.unsafe('01935f6d-0000-7000-8000-0000000000e1'),
                    receivedOn: request.receivedOn ?? null,
                    costStatus: 'complete' as const,
                };
            },
        },
    };
}

const LINES = 'kitchen-procurement-post-lines';
/** The tray's "Blocks save" cards: what stops the post, which the form's opening registers. */
const ISSUES = 'kitchen-post-receipt-screen-issues-errors';

/* ------------------------------------------------------------------------------------------------
 * The market purchase
 * ---------------------------------------------------------------------------------------------- */

describe('post a goods receipt — the payload builder', () => {
    const tvaOn = (stockItemId: string) => stockItemId === String(CHICKEN);

    it('sends every line its TVA tick, an explicit false included', () => {
        const inputs = stockItemLinesToReceiptInputs(
            [
                { key: 'a', stockItemId: String(CHICKEN), quantity: '2', unitPrice: '3' },
                { key: 'b', stockItemId: String(CHICKEN), quantity: '1', tva: false },
                { key: 'c', stockItemId: String(OIL), quantity: '4' },
                { key: 'd', stockItemId: String(OIL), quantity: '4', tva: true },
            ],
            'USD',
            tvaOn,
        );

        expect(inputs.map((input) => input.tva)).toEqual([true, false, false, true]);
        // `false` is a value on the wire, not an absence the server would fill with its default.
        expect(inputs[1]).toHaveProperty('tva', false);
        expect(inputs[0]).toMatchObject({ unitPriceAmount: 3, costCurrencyCode: 'USD' });
        expect(inputs[0]).not.toHaveProperty('taxAmount');
    });
});

describe('post a goods receipt — a market purchase', () => {
    it('names what stops the post on press, then posts exactly the rows on screen', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world(posted),
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        // The summary is the last step's: opened, it has nothing rising yet.
        await untilVisible('kitchen-post-receipt-rises-empty');

        // Pressed with an empty line: the tray names it, a card per field, and nothing is sent.
        await press('kitchen-procurement-post-confirm');
        await untilVisible('kitchen-post-receipt-screen-issues-errors');
        expect(screen.getByTestId(`${ISSUES}-line-line-first-item-label`)).toHaveTextContent(
            'Line 1 — stock item',
        );
        expect(screen.getByTestId(`${ISSUES}-line-line-first-quantity-label`)).toHaveTextContent(
            'Line 1 — quantity',
        );
        expect(posted).toHaveLength(0);

        await choose(`${LINES}-row-line-first-item`, String(CHICKEN));
        await type(`${LINES}-row-line-first-quantity-input`, '24');
        await type(`${LINES}-row-line-first-unit-price-input`, '2.10');

        // The aside says what the shelves will read after.
        await untilVisible('kitchen-post-receipt-rises');
        expect(screen.getByText('+24 Kg')).toBeTruthy();
        // Each card clears itself as its field is filled.
        await waitFor(() => {
            expect(screen.queryByTestId(`${ISSUES}-line-line-first-item`)).toBeNull();
        });
        expect(screen.queryByTestId(`${ISSUES}-line-line-first-quantity`)).toBeNull();

        await press('kitchen-procurement-post-confirm');
        await waitFor(() => {
            expect(posted).toHaveLength(1);
        });
        expect(posted[0]).toMatchObject({
            branchId: TEST_BRANCH_ID,
            supplierId: null,
            purchaseOrderId: null,
            lines: [
                {
                    stockItemId: CHICKEN,
                    quantity: 24,
                    unitId: KG,
                    unitPriceAmount: 2.1,
                    costCurrencyCode: 'USD',
                    // The shelf's own switch is off, and the tick is still sent.
                    tva: false,
                },
            ],
        });
        expect(posted[0]?.lines[0]).not.toHaveProperty('purchaseOrderLineId');
    });

    it('totals the check step with the TVA of the ticked lines, at the kitchen’s rate (UAT 2026-12-21)', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        const repositories = world(posted);
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                ...repositories,
                staffAlerts: {
                    getServiceSettings: async () => ({
                        orderLeadMinutes: 120,
                        alarmAfterMinutes: 5,
                        ordersPerWindow: null,
                        pausedUntil: null,
                        managerAlertAfterMinutes: 10,
                        ownerAlertAfterMinutes: 20,
                        refundApprovalAboveMinor: 5000,
                        priceApprovalAbovePercent: null,
                        dishMarginTargetPercent: null,
                        tvaRatePercent: '11.00',
                    }),
                },
            },
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        await choose(`${LINES}-row-line-first-item`, String(CHICKEN));
        await type(`${LINES}-row-line-first-quantity-input`, '10');
        await type(`${LINES}-row-line-first-unit-price-input`, '12');
        await press(`${LINES}-row-line-first-tva-control`);

        // 120.00 of goods and 13.20 of TVA: the supplier is owed both.
        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-post-receipt-steps-check-caption'),
            ).toHaveTextContent('133.20 USD');
        });
    });

    it('opens on the short shelf a stock gap sent it to, and goes back there once posted', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        const QUINOA_INGREDIENT = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000000f2');
        const base = world(posted);
        const gapReturn = '/kitchen/consumption-exceptions?gap=exception-1';
        await renderStubScreen(
            <PostReceiptScreen ingredient={String(QUINOA_INGREDIENT)} returnTo={gapReturn} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenOps: {
                        ...base.kitchenOps,
                        listStockItems: async () =>
                            STOCK_ITEMS.map((entry) =>
                                entry.id === QUINOA
                                    ? { ...entry, ingredientId: QUINOA_INGREDIENT }
                                    : entry,
                            ),
                    },
                },
            },
        );

        // The quantity is the one thing left to type: the shelf and its unit are already there.
        await untilVisible(`${LINES}-row-line-first-quantity-input`);
        await type(`${LINES}-row-line-first-quantity-input`, '5');
        await type(`${LINES}-row-line-first-unit-price-input`, '3.00');
        await press('kitchen-procurement-post-confirm');

        await waitFor(() => {
            expect(posted).toHaveLength(1);
        });
        expect(posted[0]?.lines[0]).toMatchObject({ stockItemId: QUINOA, quantity: 5, unitId: KG });
        // `fixed=1`: the gap retries itself on arrival, with nothing left to press.
        expect(useRouter().replace).toHaveBeenCalledWith(`${gapReturn}&fixed=1`);
    });

    it('flags a price ten per cent or more from the last one paid', async () => {
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world([]),
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        await choose(`${LINES}-row-line-first-item`, String(CHICKEN));
        await waitFor(() => {
            expect(screen.getByText('Last paid 2.00 / Kg')).toBeTruthy();
        });

        await type(`${LINES}-row-line-first-unit-price-input`, '2.50');
        await waitFor(() => {
            expect(screen.getByText('+25% on last 2.00')).toBeTruthy();
        });
    });

    it('receives an item in its own unit only, written with a capital', async () => {
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world([]),
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        await choose(`${LINES}-row-line-first-item`, String(CHICKEN));

        // A kilogram shelf: no grams offered beside it, so the picker is shut and reads its unit.
        const unit = screen.getByTestId(`${LINES}-row-line-first-unit-trigger`);
        expect(unit.props.accessibilityState).toMatchObject({ disabled: true });
        expect(screen.getByTestId(`${LINES}-row-line-first-unit-value`)).toHaveTextContent('Kg');
    });

    it('labels a stock item by its name once, and by its code only where two share a name', async () => {
        const twin = StockItemId.unsafe('01935f6d-0000-7000-8000-0000000000b4');
        const base = world([]);
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenOps: {
                    ...base.kitchenOps,
                    listStockItems: async () => [
                        ...STOCK_ITEMS,
                        shelf(twin, 'quinoa-white-2', 'Quinoa, white', 'kg'),
                    ],
                },
            },
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        await press(`${LINES}-row-line-first-item-trigger`);
        const chicken = await screen.findByTestId(`${LINES}-row-line-first-item-option-${CHICKEN}`);
        expect(chicken.props.accessibilityLabel).toBe('Chicken breast, fresh');
        expect(screen.queryByText('ING-0031')).toBeNull();
        // The two quinoa shelves carry their codes on the second line, and only they do.
        expect(screen.getByText('ING-0104')).toBeTruthy();
        expect(screen.getByText('quinoa-white-2')).toBeTruthy();
    });

    it('marks a negative quantity as it is typed, and refuses to post it', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world(posted),
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        await choose(`${LINES}-row-line-first-item`, String(CHICKEN));
        await type(`${LINES}-row-line-first-quantity-input`, '-5');

        // Before any press: the field says so, and the tray is not involved yet.
        await waitFor(() => {
            expect(screen.getAllByText('Must be above 0').length).toBeGreaterThan(0);
        });
        expect(screen.getByTestId(`${LINES}-row-line-first-quantity-input`).props).toMatchObject({
            'aria-invalid': true,
        });
        expect(screen.queryByTestId('kitchen-post-receipt-screen-issues-errors')).toBeNull();

        await press('kitchen-procurement-post-confirm');
        await untilVisible('kitchen-post-receipt-screen-issues-errors');
        expect(screen.getByText('Line 1 — quantity')).toBeTruthy();
        expect(posted).toHaveLength(0);

        await type(`${LINES}-row-line-first-quantity-input`, '5');
        await waitFor(() => {
            expect(screen.queryByText('Must be above 0')).toBeNull();
        });
    });

    it('marks a price that does not read as it is typed, and refuses to post it', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world(posted),
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        await choose(`${LINES}-row-line-first-item`, String(CHICKEN));
        await type(`${LINES}-row-line-first-quantity-input`, '24');
        await type(`${LINES}-row-line-first-unit-price-input`, '-2');

        await waitFor(() => {
            expect(screen.getAllByText('Not a valid price').length).toBeGreaterThan(0);
        });
        // The problem takes the slot the "Last paid" note would have had.
        expect(screen.queryByText('Last paid 2.00 / Kg')).toBeNull();

        await press('kitchen-procurement-post-confirm');
        await untilVisible('kitchen-post-receipt-screen-issues-errors');
        expect(screen.getByText('Line 1 — unit price')).toBeTruthy();
        expect(posted).toHaveLength(0);
    });

    it('puts a refusal on the fields the server named and names them in the tray (BUG-06)', async () => {
        const base = world([]);
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenOps: {
                    ...base.kitchenOps,
                    postGoodsReceipt: async () => {
                        throw new ApiError(
                            validationFailure({
                                supplier_invoice_ref: ['The invoice number is too long.'],
                                'lines.0.quantity': ['The quantity must be at least 0.0001.'],
                            }),
                        );
                    },
                },
            },
        });

        await untilVisible(`${LINES}-row-line-first-item`);
        await choose(`${LINES}-row-line-first-item`, String(CHICKEN));
        await type(`${LINES}-row-line-first-quantity-input`, '24');
        await type('kitchen-procurement-post-invoice-ref-input', 'INV-0001');
        await press('kitchen-procurement-post-confirm');

        await untilVisible('kitchen-procurement-post-invoice-ref-error');
        expect(screen.getByTestId('kitchen-procurement-post-invoice-ref-error')).toHaveTextContent(
            'The invoice number is too long.',
        );
        // The refusal opened the Receipt step, the first it names; the line's is on Lines.
        await press('kitchen-post-receipt-steps-lines');
        expect(screen.getAllByText('The quantity must be at least 0.0001.').length).toBeGreaterThan(
            0,
        );
        const blocking = screen.getByTestId(ISSUES);
        expect(blocking).toHaveTextContent(/Invoice number/);
        expect(blocking).toHaveTextContent(/Line 1 — quantity/);
        // Every refused field was placed, so the generic card has nothing left to say.
        expect(screen.queryByTestId('kitchen-procurement-post-error')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * A delivery about to be typed in as a market purchase
 * ---------------------------------------------------------------------------------------------- */

describe('post a goods receipt — open orders at this branch', () => {
    const NOTICE = 'kitchen-post-receipt-open-orders';

    it('says so, and takes the reader to the one order it could be', async () => {
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world([]),
        });

        await untilVisible(NOTICE);
        expect(screen.getByText('1 order is waiting for delivery here')).toBeTruthy();

        await press(`${NOTICE}-receive`);

        expect(useRouter().push).toHaveBeenCalledWith(
            `/kitchen/procurement/receive?order=${String(ORDER)}`,
        );
    });

    it('goes quiet once the delivery is against an order', async () => {
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world([]),
        });

        await untilVisible(NOTICE);
        await press('kitchen-post-receipt-arrival-order');

        await waitFor(() => {
            expect(screen.queryByTestId(NOTICE)).toBeNull();
        });
    });

    it('says nothing about a supplier with no order out', async () => {
        const other = SupplierId.unsafe('01935f6d-0000-7000-8000-0000000000a2');
        const repositories = world([]);
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenOps: {
                    ...repositories.kitchenOps,
                    listSuppliers: async () => [
                        {
                            id: other,
                            code: 'OTHER',
                            name: { en: 'Someone else', ar: '' },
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
                        },
                    ],
                },
            },
        });

        await untilVisible(NOTICE);
        await choose('kitchen-procurement-post-supplier', String(other));

        await waitFor(() => {
            expect(screen.queryByTestId(NOTICE)).toBeNull();
        });
    });

    it('says nothing when no order is out', async () => {
        const repositories = world([]);
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenOps: { ...repositories.kitchenOps, listReceivableOrders: async () => [] },
            },
        });

        await untilVisible('kitchen-post-receipt-arrival-order');
        expect(screen.queryByTestId(NOTICE)).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The delivery against an order
 * ---------------------------------------------------------------------------------------------- */

describe('post a goods receipt — a delivery against an order', () => {
    it('fills what is still to come, and makes an over-receipt say so and say why', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: world(posted),
        });

        await untilVisible('kitchen-post-receipt-arrival-order');
        await press('kitchen-post-receipt-arrival-order');
        await untilVisible('kitchen-procurement-post-order');
        await choose('kitchen-procurement-post-order', String(ORDER));

        // Two rows: the oil has all arrived already, so it is not asked for again.
        const chickenRow = `${LINES}-row-order-line-po-line-chicken`;
        await untilVisible(`${chickenRow}-quantity`);
        expect(screen.getByTestId(`${LINES}-row-order-line-po-line-quinoa-quantity`)).toBeTruthy();
        expect(screen.queryByTestId(`${LINES}-row-order-line-po-line-oil-quantity`)).toBeNull();
        expect(screen.getByTestId(`${chickenRow}-quantity-input`).props.value).toBe('24');
        // The step row names the order the delivery is against.
        expect(screen.getByTestId('kitchen-post-receipt-steps-arrival-caption')).toHaveTextContent(
            'SO-2026-0035',
        );

        // More chicken than was still on order.
        await type(`${chickenRow}-quantity-input`, '30');
        await untilVisible('kitchen-procurement-post-variance');

        await press('kitchen-procurement-post-confirm');
        await untilVisible('kitchen-post-receipt-screen-issues-errors');
        expect(screen.getByText('Over-receipt — confirm it')).toBeTruthy();
        expect(screen.getByText('Why this delivery differs — say why')).toBeTruthy();
        expect(posted).toHaveLength(0);

        await press('kitchen-procurement-post-over-confirm-control');
        await type('kitchen-procurement-post-variance-note-input', 'Supplier sent a full case.');

        await press('kitchen-procurement-post-confirm');
        await waitFor(() => {
            expect(posted).toHaveLength(1);
        });
        expect(posted[0]).toMatchObject({
            supplierId: SUPPLIER,
            purchaseOrderId: ORDER,
            overReceiptConfirmed: true,
            varianceNote: 'Supplier sent a full case.',
            lines: [
                { stockItemId: CHICKEN, quantity: 30, purchaseOrderLineId: 'po-line-chicken' },
                { stockItemId: QUINOA, quantity: 20, purchaseOrderLineId: 'po-line-quinoa' },
            ],
        });
    });
});

/* ------------------------------------------------------------------------------------------------
 * Scanning a delivery (ingredient barcodes)
 * ---------------------------------------------------------------------------------------------- */

describe('post a goods receipt — scanning', () => {
    const CHICKEN_INGREDIENT = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000000f1');
    const EAN = '4006381333931';
    const SCAN = 'kitchen-procurement-post-scan';

    function scanned(overrides: Partial<IngredientBarcodeScan> = {}): IngredientBarcodeScan {
        return {
            gtin: `0${EAN}`,
            supplierLot: 'LOT1',
            expiresOn: '2026-12-31',
            bestBeforeOn: null,
            boundaryVerified: true,
            originHint: 'supplier',
            link: {
                id: 'barcode-1',
                ingredientId: CHICKEN_INGREDIENT,
                nameEn: 'Chicken breast, fresh',
                nameAr: null,
                origin: 'supplier',
                packQuantity: '5.0000',
                packUnitCode: 'kg',
            },
            ...overrides,
        };
    }

    function scanningWorld(
        posted: PostGoodsReceiptRequest[],
        linked: LinkIngredientBarcodeRequest[] = [],
    ) {
        const base = world(posted);
        let linkedYet = false;
        return {
            kitchenOps: {
                ...base.kitchenOps,
                listStockItems: async () =>
                    STOCK_ITEMS.map((item) =>
                        item.id === CHICKEN ? { ...item, ingredientId: CHICKEN_INGREDIENT } : item,
                    ),
                scanIngredientBarcode: async (scan: BarcodeScan) => {
                    switch (scan.data) {
                        case EAN:
                            return scanned();
                        case 'SECOND-LOT':
                            return scanned({ supplierLot: 'LOT2' });
                        case 'LOOSE':
                            return scanned({
                                supplierLot: 'LOT4217261130',
                                expiresOn: null,
                                boundaryVerified: false,
                            });
                        case '96385074':
                            return linkedYet
                                ? scanned({
                                      gtin: '00000096385074',
                                      supplierLot: null,
                                      expiresOn: null,
                                  })
                                : scanned({
                                      gtin: '00000096385074',
                                      supplierLot: null,
                                      link: null,
                                  });
                        default:
                            throw new ApiError(barcodeInvalidFailure('variable_measure'));
                    }
                },
                linkIngredientBarcodeAtReceiving: async (request: LinkIngredientBarcodeRequest) => {
                    linked.push(request);
                    linkedYet = true;
                    return {
                        id: 'barcode-2',
                        ingredientId: request.ingredientId,
                        gtin: '00000096385074',
                        origin: 'supplier' as const,
                        packQuantity: null,
                        packUnitCode: null,
                        createdAt: null,
                    };
                },
            },
        };
    }

    async function scan(code: string) {
        await type(`${SCAN}-code-input`, code);
        await act(async () => {
            fireEvent(screen.getByTestId(`${SCAN}-code-input`), 'submitEditing');
        });
    }

    async function openOrder() {
        await untilVisible('kitchen-post-receipt-arrival-order');
        await press('kitchen-post-receipt-arrival-order');
        await untilVisible('kitchen-procurement-post-order');
        await choose('kitchen-procurement-post-order', String(ORDER));
        await untilVisible(`${LINES}-row-order-line-po-line-chicken-quantity`);
    }

    it('replaces the prefill on the first scan, counts packs, and splits a second lot', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: scanningWorld(posted),
        });
        await openOrder();
        const chickenRow = `${LINES}-row-order-line-po-line-chicken`;
        expect(screen.getByTestId(`${chickenRow}-quantity-input`).props.value).toBe('24');

        // One pack of 5 kg — the outstanding 24 is dropped, never added to.
        await scan(EAN);
        await waitFor(() => {
            expect(screen.getByTestId(`${chickenRow}-quantity-input`).props.value).toBe('5');
        });
        await scan(EAN);
        await waitFor(() => {
            expect(screen.getByTestId(`${chickenRow}-quantity-input`).props.value).toBe('10');
        });

        // A second lot is its own line on the same order line.
        await scan('SECOND-LOT');
        await waitFor(() => {
            expect(screen.getByDisplayValue('LOT2')).toBeTruthy();
        });

        // 10 + 5 of 24 is short, not over: no confirmation is asked for.
        expect(screen.queryByTestId('kitchen-procurement-post-variance')).toBeNull();
        await press('kitchen-procurement-post-confirm');
        await waitFor(() => {
            expect(posted).toHaveLength(1);
        });
        expect(posted[0]?.lines).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    stockItemId: CHICKEN,
                    quantity: 10,
                    purchaseOrderLineId: 'po-line-chicken',
                    gtin: `0${EAN}`,
                    supplierLot: 'LOT1',
                    expiresOn: '2026-12-31',
                }),
                expect.objectContaining({
                    stockItemId: CHICKEN,
                    quantity: 5,
                    purchaseOrderLineId: 'po-line-chicken',
                    supplierLot: 'LOT2',
                }),
            ]),
        );
    });

    it('holds an unverified lot back until it is ticked', async () => {
        const posted: PostGoodsReceiptRequest[] = [];
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: scanningWorld(posted),
        });
        await openOrder();

        await scan('LOOSE');
        await untilVisible('kitchen-procurement-post-trace-order-line-po-line-chicken-lot-checked');
        await press('kitchen-procurement-post-confirm');
        await untilVisible('kitchen-post-receipt-screen-issues-errors');
        expect(screen.getByText('Line 1 — check the lot')).toBeTruthy();
        expect(posted).toHaveLength(0);

        await press(
            'kitchen-procurement-post-trace-order-line-po-line-chicken-lot-checked-control',
        );
        await press('kitchen-procurement-post-confirm');
        await waitFor(() => {
            expect(posted).toHaveLength(1);
        });
        expect(posted[0]?.lines[0]).toMatchObject({ supplierLot: 'LOT4217261130' });
    });

    it('links an unknown code at the dock and counts it, and refuses a weighed-item label', async () => {
        const linked: LinkIngredientBarcodeRequest[] = [];
        await renderStubScreen(<PostReceiptScreen />, {
            session: kitchenManagerSession(),
            repositories: scanningWorld([], linked),
        });
        await untilVisible(`${SCAN}-code-input`);

        await scan('2012345678903');
        await untilVisible(`${SCAN}-message`);
        expect(screen.getByText(/weighed-item or price label/)).toBeTruthy();

        await scan('96385074');
        await untilVisible(`${SCAN}-link`);
        await choose(`${SCAN}-link-shelf`, String(CHICKEN));
        await press(`${SCAN}-link-save`);
        await waitFor(() => {
            expect(linked).toEqual([
                expect.objectContaining({ ingredientId: CHICKEN_INGREDIENT, code: '96385074' }),
            ]);
        });
        // The scan ran again and landed: the chicken shelf now has a row of its own.
        await untilVisible('kitchen-procurement-post-trace');
    });
});
