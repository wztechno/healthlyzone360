import { ApiError, apiFailure, conflictFailure, validationFailure } from '@healthy360/api-client';
import type {
    AmendOrderDeskOrderRequest,
    CursorPage,
    KitchenOrder,
    MealAdmin,
    OrderDeskCustomer,
    OrderDeskCustomerAddress,
    OrderDeskCustomerAllergies,
    OrderDeskCustomerCreated,
    OrderDeskQuote,
    OrderDeskQuoteLine,
    OrderDeskSaleRequest,
    PlaceOrderDeskSaleRequest,
    ProductAdmin,
    ProductAdminFilter,
    ServiceArea,
} from '@healthy360/api-client/contracts';
import { KitchenId, MealId, OrderId, ProductId, ServiceAreaId } from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { withDeskWidth } from '../../testing/desk-width.ts';
import { kitchenManagerSession } from '../../testing/session-fixtures.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { todayIso } from '../commerce/dates.ts';
import { OrderDeskSaleScreen } from './screens/order-desk-sale-screen.tsx';

/* `mock`-prefixed so the factory below may close over them — Jest's hoisting rule. */
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
/** The route's query — `{ order }` opens the page in edit mode. */
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
    __esModule: true,
    useRouter: () => ({
        push: mockPush,
        replace: mockReplace,
        dismissTo: mockDismissTo,
        canGoBack: () => false,
        back: jest.fn(),
    }),
    usePathname: () => '/kitchen/order-desk/sale',
    useLocalSearchParams: () => mockParams,
    Redirect: () => null,
    Link: ({ children }: { children: React.ReactNode }) => children,
}));

/**
 * The sale page (Kitchen v2 `4f`), against repositories this file writes.
 *
 * The sale's state rules and the basket are proved in `order-desk-sale-model.test.ts`; what is
 * asserted here is what only a rendered page can answer — that a tile's price is the quote's answer
 * for one of it, that a tap lands on the ticket, that Charge opens a checkout asking how the order
 * leaves, that the kind of sale opens exactly the cards it needs and the ticket says what is still
 * missing, that a counter sale clears for the next customer
 * while a collection goes back to the queue, and that a refusal is rendered as reasons.
 *
 * Every `fireEvent` that changes a debounced value is followed by a real wait, because the quote and
 * both searches wait 300 ms before asking anything.
 */

const MEAL_ID = MealId.unsafe('test-0000-meal-0001');
const PRODUCT_ID = ProductId.unsafe('test-0000-prod-0001');
const KITCHEN_ID = KitchenId.unsafe('test-0000-kitchen-01');
const ACCOUNT_ID = 'test-0000-account-001';

/** What the stub quote charges for one of each article, in minor units. */
const UNIT_PRICE: Readonly<Record<string, number>> = {
    [String(MEAL_ID)]: 3_200,
    [String(PRODUCT_ID)]: 1_500,
};

function pageOf<T>(items: readonly T[]): CursorPage<T> {
    return { items, nextCursor: null, hasMore: false, totalCount: items.length };
}

function adminMeal(): MealAdmin {
    return {
        id: MEAL_ID,
        meta: {
            status: 'published',
            lockVersion: 1,
            updatedAt: '2026-08-01T09:00:00.000Z',
            updatedByName: 'Seed',
        },
        name: { en: 'Mujaddara bowl', ar: 'مجدرة' },
        description: { en: 'Served warm.', ar: 'يُقدَّم دافئًا.' },
        kitchenCategory: null,
        kitchenSubcategory: null,
        composition: null,
        kitchenId: KITCHEN_ID,
        recipeId: null,
        recipeVersionId: null,
        productionMode: null,
        ingredientId: null,
        sellsFromFinishedStock: false,
        netContentQuantity: null,
        netContentUnitId: null,
        portionFactor: 1,
        mealTypes: ['lunch'],
        dietClassifications: [],
        allergens: [],
        channelAvailability: [],
        availability: [],
        imagePlaceholderId: 'placeholder-1',
        marginPercent: 42,
    };
}

function adminProduct(): ProductAdmin {
    return {
        id: PRODUCT_ID,
        meta: {
            status: 'published',
            lockVersion: 1,
            updatedAt: '2026-08-01T09:00:00.000Z',
            updatedByName: 'Seed',
        },
        name: { en: 'Garlic sauce', ar: 'صلصة الثوم' },
        description: { en: 'A pot of it.', ar: 'علبة منه.' },
        categoryId: null,
        categoryCode: 'sauces',
        itemType: 'sauce',
        reference: null,
        kitchenCategory: null,
        kitchenSubcategory: null,
        composition: null,
        kitchenId: KITCHEN_ID,
        isMarketPriced: false,
        isAssorted: false,
        netContentQuantity: null,
        netContentUnitId: null,
        packVariants: [],
        channelAvailability: [],
        recipeId: null,
        dietClassifications: [],
        dataQualityFlags: [],
        imagePlaceholderId: 'sauce-garlic-sauce',
    };
}

interface QuoteRules {
    /** Articles refused `channel_unavailable` at any quantity. */
    readonly refuse?: ReadonlySet<string>;
    /** Refuse an article only at this quantity — a ticket line, never the one-of-each shelf. */
    readonly refuseAtQuantity?: string;
    readonly orderRefusals?: OrderDeskQuote['refusals'];
    /** The slot codes the delivery address's zone offers; `null` (the default) filters nothing. */
    readonly offeredWindowCodes?: readonly string[] | null;
}

/** A quote that prices whatever it is asked, by {@link UNIT_PRICE}. */
function quoteFor(request: OrderDeskSaleRequest, rules: QuoteRules = {}): OrderDeskQuote {
    const lines: OrderDeskQuoteLine[] = request.lines.map((line) => {
        const refused =
            (rules.refuse?.has(line.catalogueItemId) ?? false) ||
            rules.refuseAtQuantity === line.quantity;
        const unit = UNIT_PRICE[line.catalogueItemId] ?? 1_000;
        return {
            catalogueItemId: line.catalogueItemId,
            catalogueItemVariantId: line.catalogueItemVariantId,
            quantity: line.quantity,
            nameEn: null,
            nameAr: null,
            // Null together — a refused line has no price, and a zero reads as free.
            unitPriceMinor: refused ? null : unit,
            lineTotalMinor: refused ? null : unit * Number(line.quantity),
            currencyCode: 'AED',
            refusals: refused ? [{ reason: 'channel_unavailable', context: {} }] : [],
        };
    });
    const subtotal = lines.reduce((sum, line) => sum + (line.lineTotalMinor ?? 0), 0);
    const orderRefusals = rules.orderRefusals ?? [];
    return {
        lines,
        subtotalMinor: subtotal,
        deliveryFeeMinor: null,
        totalMinor: subtotal,
        currencyCode: 'AED',
        refusals: orderRefusals,
        quotable: orderRefusals.length === 0 && lines.every((line) => line.refusals.length === 0),
        offeredWindowCodes: rules.offeredWindowCodes ?? null,
        allergenConflicts: [],
        serviceWarnings: [],
    };
}

function placedOrder(overrides: Partial<KitchenOrder> = {}): KitchenOrder {
    return {
        id: OrderId.unsafe('test-0000-order-0001'),
        orderNumber: 'H360-2026-0500',
        branchId: null,
        status: 'fulfilled',
        currencyCode: 'AED',
        subtotalMinor: 6_400,
        deliveryFeeMinor: null,
        totalMinor: 6_400,
        paymentMethod: 'cash_at_counter',
        fulfilmentType: 'counter',
        delivery: {
            label: null,
            lineOne: null,
            lineTwo: null,
            city: null,
            areaNameEn: null,
            areaNameAr: null,
            areaId: null,
            windowCode: null,
            requestedDate: null,
            zoneId: null,
        },
        placedAt: '2026-08-16T09:00:00.000Z',
        confirmedAt: '2026-08-16T09:00:00.000Z',
        fulfilledAt: '2026-08-16T09:00:00.000Z',
        cancelledAt: null,
        cancellationReason: null,
        lockVersion: 2,
        customerAccountId: null,
        amendable: false,
        allergy: null,
        lineCount: 1,
        lines: [],
        ...overrides,
    };
}

/** A placed delivery the desk may still edit: two of the meal, for Breakfast on 14 October. */
function editableOrder(overrides: Partial<KitchenOrder> = {}): KitchenOrder {
    return placedOrder({
        status: 'placed',
        confirmedAt: null,
        fulfilledAt: null,
        fulfilmentType: 'delivery',
        paymentMethod: 'cash_on_delivery',
        customerAccountId: ACCOUNT_ID,
        amendable: true,
        delivery: {
            label: null,
            lineOne: 'Villa 12, Street 8b',
            lineTwo: null,
            city: null,
            areaNameEn: 'Al Quoz 1',
            areaNameAr: 'القوز ١',
            areaId: null,
            windowCode: 'morning',
            requestedDate: '2026-10-14',
            zoneId: null,
        },
        lines: [
            {
                id: 'line-1',
                catalogueItemId: String(MEAL_ID),
                catalogueItemVariantId: null,
                nameEn: 'Mujaddara bowl',
                nameAr: 'مجدرة',
                variantLabel: null,
                quantity: '2.000',
                unitPriceMinor: 3_200,
                lineTotalMinor: 6_400,
                currencyCode: 'AED',
                allergens: [],
                packSummary: null,
                priceListId: null,
                priceListItemId: null,
            },
        ],
        ...overrides,
    });
}

function customer(overrides: Partial<OrderDeskCustomer> = {}): OrderDeskCustomer {
    return {
        id: ACCOUNT_ID,
        displayName: 'Layla Haddad',
        phone: '+9613000111',
        origin: 'staff',
        hasOrdersWithOrg: true,
        ...overrides,
    };
}

interface SaleStubs {
    readonly quoteSale?: (request: OrderDeskSaleRequest) => Promise<OrderDeskQuote>;
    readonly placeSale?: (request: PlaceOrderDeskSaleRequest) => Promise<KitchenOrder>;
    readonly createCustomer?: () => Promise<OrderDeskCustomerCreated>;
    readonly getCustomerAllergies?: () => Promise<OrderDeskCustomerAllergies>;
    readonly listMeals?: () => Promise<CursorPage<MealAdmin>>;
    readonly listProducts?: (filter?: ProductAdminFilter) => Promise<CursorPage<ProductAdmin>>;
    readonly listDeliveryAreas?: () => Promise<readonly ServiceArea[]>;
    readonly listServiceAreas?: () => Promise<CursorPage<ServiceArea>>;
    readonly addCustomerAddress?: () => Promise<OrderDeskCustomerAddress>;

    readonly getOrder?: () => Promise<KitchenOrder>;
    readonly amendOrder?: (request: AmendOrderDeskOrderRequest) => Promise<KitchenOrder>;
}

/** Past the customer card, which holds the menu shut until it is answered. */
async function chooseWalkIn() {
    await untilVisible('kitchen-order-desk-sale-walk-in');
    await act(async () => {
        fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-walk-in'));
    });
}

/** A new sale past the customer card; an edit has no such card. */
async function renderSale(stubs: SaleStubs = {}) {
    const rendered = await renderSaleShut(stubs);
    if (mockParams.order === undefined) await chooseWalkIn();
    return rendered;
}

async function renderSaleShut(stubs: SaleStubs = {}) {
    return renderStubScreen(<OrderDeskSaleScreen />, {
        session: kitchenManagerSession(),
        repositories: {
            kitchenAdmin: {
                listMeals: stubs.listMeals ?? (async () => pageOf([adminMeal()])),
                listProducts: stubs.listProducts ?? (async () => pageOf([adminProduct()])),
                listServiceAreas: stubs.listServiceAreas ?? (async () => pageOf([])),
            },
            kitchenOrders: {
                getOrder: stubs.getOrder ?? (async () => editableOrder()),
            },
            orderDesk: {
                quoteSale: stubs.quoteSale ?? (async (request) => quoteFor(request)),
                placeSale: stubs.placeSale ?? (async () => placedOrder()),
                amendOrder: stubs.amendOrder ?? (async () => editableOrder()),
                searchCustomers: async () => ({ rows: [customer()], limit: 20 }),
                getCustomerAllergies:
                    stubs.getCustomerAllergies ??
                    (async () => ({ declared: false, declaresNoAllergens: false, allergens: [] })),
                listDeliveryAreas: stubs.listDeliveryAreas ?? (async () => []),
                listDeliveryWindows: async () => [
                    {
                        code: 'morning',
                        nameEn: 'Breakfast',
                        nameAr: 'فطور',
                        startsAt: '08:00',
                        endsAt: '10:00',
                    },
                    {
                        code: 'midday',
                        nameEn: 'Lunch',
                        nameAr: 'غداء',
                        startsAt: '12:00',
                        endsAt: '14:00',
                    },
                ],
                createCustomer:
                    stubs.createCustomer ??
                    (async () => ({ customer: customer(), possibleDuplicates: [] })),
                ...(stubs.addCustomerAddress === undefined
                    ? {}
                    : { addCustomerAddress: stubs.addCustomerAddress }),
            },
        },
    });
}

async function untilVisible(testID: string) {
    await waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 5000 },
    );
}

/** Past every debounce on the page: the quote and both searches wait 300 ms. */
async function settle() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 400));
    });
}

const MEAL_TILE = `kitchen-order-desk-sale-tile-${String(MEAL_ID)}`;

/** The first `source` under an image frame — the bundled `require` or the kitchen's `{ uri }`. */
interface PhotoNode {
    readonly props: Record<string, unknown>;
    readonly children: readonly (PhotoNode | string)[];
}

function sourceUnder(node: PhotoNode): unknown {
    if (node.props.source !== undefined) return node.props.source;
    for (const child of node.children) {
        if (typeof child === 'string') continue;
        const found = sourceUnder(child);
        if (found !== undefined) return found;
    }
    return undefined;
}
const MEAL_LINE = `kitchen-order-desk-sale-line-${String(MEAL_ID)}`;
const SUBMIT = 'kitchen-order-desk-sale-submit';
const CHARGE = 'kitchen-order-desk-sale-charge';

/** Tap the seeded meal `times` times, each tap its own commit as a finger's would be. */
async function tapMeal(times = 1) {
    await untilVisible(MEAL_TILE);
    for (let tap = 0; tap < times; tap += 1) {
        await act(async () => {
            fireEvent.press(screen.getByTestId(MEAL_TILE));
        });
    }
    await settle();
}

/** Charge, from the menu: the ticket must already hold a line the desk sells. */
async function charge() {
    await waitFor(
        () => {
            expect(screen.getByTestId(CHARGE)).toBeEnabled();
        },
        { timeout: 5000 },
    );
    await act(async () => {
        fireEvent.press(screen.getByTestId(CHARGE));
    });
}

/** Into the checkout, if not there yet, and choose how the order leaves. */
async function chooseKind(kind: 'counter' | 'pickup' | 'delivery') {
    if (screen.queryByTestId(CHARGE) !== null) await charge();
    await untilVisible(`kitchen-order-desk-sale-kind-${kind}`);
    await act(async () => {
        fireEvent.press(screen.getByTestId(`kitchen-order-desk-sale-kind-${kind}`));
    });
}

async function chooseLayla() {
    await untilVisible('kitchen-order-desk-sale-customer-search-input');
    await act(async () => {
        fireEvent.changeText(
            screen.getByTestId('kitchen-order-desk-sale-customer-search-input'),
            'Layla',
        );
    });
    await settle();
    await untilVisible(`kitchen-order-desk-sale-customer-${ACCOUNT_ID}-choose`);
    await act(async () => {
        fireEvent.press(
            screen.getByTestId(`kitchen-order-desk-sale-customer-${ACCOUNT_ID}-choose`),
        );
    });
}

beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockDismissTo.mockClear();
    mockParams = {};
});

afterEach(() => {
    jest.useRealTimers();
});

describe('sale — who it is for comes first', () => {
    it('holds the menu shut until a customer or a walk-in is chosen', async () => {
        await renderSaleShut();

        await untilVisible('kitchen-order-desk-sale-party-pending');
        expect(screen.queryByTestId(MEAL_TILE)).toBeNull();

        await chooseWalkIn();

        await untilVisible(MEAL_TILE);
        await untilVisible('kitchen-order-desk-sale-walk-in-chosen');
    });

    it('says what the chosen customer declared and marks the dish that conflicts', async () => {
        await renderSaleShut({
            getCustomerAllergies: async () => ({
                declared: true,
                declaresNoAllergens: false,
                allergens: [{ allergenCode: 'milk', severity: 'anaphylaxis' }],
            }),
            quoteSale: async (request) => ({
                ...quoteFor(request),
                allergenConflicts: request.lines.some(
                    (line) => line.catalogueItemId === String(MEAL_ID),
                )
                    ? [{ mealId: MEAL_ID, reason: 'allergen_declared', allergenCodes: ['milk'] }]
                    : [],
            }),
        });

        await chooseLayla();

        await untilVisible('kitchen-order-desk-sale-customer-allergies');
        await untilVisible(`${MEAL_TILE}-conflict`);
        // Warned, never stopped: the agent tells the customer at checkout.
        expect(screen.getByTestId(MEAL_TILE)).toBeEnabled();
    });

    it('names two allergens on the tile band and opens the full list from it', async () => {
        await renderSaleShut({
            getCustomerAllergies: async () => ({
                declared: true,
                declaresNoAllergens: false,
                allergens: [{ allergenCode: 'milk', severity: 'anaphylaxis' }],
            }),
            quoteSale: async (request) => ({
                ...quoteFor(request),
                allergenConflicts: request.lines.some(
                    (line) => line.catalogueItemId === String(MEAL_ID),
                )
                    ? [
                          {
                              mealId: MEAL_ID,
                              reason: 'allergen_declared',
                              allergenCodes: ['milk', 'eggs', 'fish', 'sesame', 'mustard'],
                          },
                      ]
                    : [],
            }),
        });

        await chooseLayla();

        await untilVisible(`${MEAL_TILE}-conflict`);
        const band = screen.getByTestId(`${MEAL_TILE}-conflict`);
        expect(band).toHaveTextContent(/Milk, Eggs.*\+3/);
        expect(screen.queryByText('Mustard')).toBeNull();

        await act(async () => {
            fireEvent.press(band);
        });
        await waitFor(() => {
            expect(screen.getByText('Mustard')).toBeTruthy();
        });
    });

    it('does not let "never asked" read as "no allergens"', async () => {
        await renderSaleShut();

        await chooseLayla();

        await untilVisible('kitchen-order-desk-sale-customer-allergies-none');
        expect(
            screen.getByTestId('kitchen-order-desk-sale-customer-allergies-none'),
        ).toHaveTextContent(/asked/i);
    });
});

describe('sale — the menu', () => {
    it('prices each tile from a quote of one of each, and starts with an empty ticket', async () => {
        const quoteSale = jest.fn(async (request: OrderDeskSaleRequest) => quoteFor(request));
        await renderSale({ quoteSale });

        await waitFor(() => {
            expect(screen.getByTestId(`${MEAL_TILE}-price`)).toHaveTextContent('AED 32.00');
        });
        // The shelf is asked as a counter basket of one per tile — the tariff the ticket will use.
        expect(quoteSale).toHaveBeenCalledWith({
            fulfilmentType: 'counter',
            lines: [
                { catalogueItemId: String(MEAL_ID), catalogueItemVariantId: null, quantity: '1' },
            ],
        });
        expect(screen.getByTestId('kitchen-order-desk-sale-ticket-empty')).toBeTruthy();
        expect(screen.getByTestId(CHARGE)).toBeDisabled();
        // How the order leaves is asked after Charge, never above the menu.
        expect(screen.queryByTestId('kitchen-order-desk-sale-kind')).toBeNull();
        expect(screen.queryByTestId(SUBMIT)).toBeNull();
    });

    it('marks a product the desk does not sell, and will not add it', async () => {
        await renderSale({
            quoteSale: async (request) => quoteFor(request, { refuse: new Set([String(MEAL_ID)]) }),
        });

        await waitFor(() => {
            expect(screen.getByTestId(`${MEAL_TILE}-price`)).toHaveTextContent('Not sold here');
        });
        expect(screen.getByTestId(MEAL_TILE)).toBeDisabled();
    });

    it('reads a packaged section through the product endpoint by its item type', async () => {
        const listProducts = jest.fn(async () => pageOf([adminProduct()]));
        await renderSale({ listProducts });
        await untilVisible(MEAL_TILE);

        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-order-desk-sale-menu-toolbar-status-sauce'),
            );
        });

        await untilVisible(`kitchen-order-desk-sale-tile-${String(PRODUCT_ID)}`);
        expect(listProducts).toHaveBeenCalledWith(
            expect.objectContaining({ itemType: 'sauce', statuses: ['published'] }),
        );
    });

    it("draws a tile's own photo, else its recipe's, before any stock picture", async () => {
        const RECIPE_PHOTO = 'https://api.test/api/v1/media/photos/recipe-photo';
        const OWN_PHOTO = 'https://api.test/api/v1/media/photos/own-photo';
        await renderSale({
            listMeals: async () =>
                pageOf([{ ...adminMeal(), photoUrl: null, recipePhotoUrl: RECIPE_PHOTO }]),
            listProducts: async () =>
                pageOf([{ ...adminProduct(), photoUrl: OWN_PHOTO, recipePhotoUrl: RECIPE_PHOTO }]),
        });
        await untilVisible(MEAL_TILE);

        const photoOf = (tile: string) =>
            sourceUnder(
                screen.getByTestId(`${tile}-image`, {
                    includeHiddenElements: true,
                }) as unknown as PhotoNode,
            ) as { uri?: string } | undefined;

        expect(photoOf(MEAL_TILE)?.uri).toBe(RECIPE_PHOTO);

        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-order-desk-sale-menu-toolbar-status-sauce'),
            );
        });
        const product = `kitchen-order-desk-sale-tile-${String(PRODUCT_ID)}`;
        await untilVisible(product);
        expect(photoOf(product)?.uri).toBe(OWN_PHOTO);
    });

    it('shows the menu failure with a retry rather than an empty menu', async () => {
        await renderSale({
            // What a dedicated `order_desk_agent` actually gets: no `catalogue.view_organisation`.
            listMeals: async () => {
                throw new ApiError(apiFailure('server'));
            },
        });

        await untilVisible('kitchen-order-desk-sale-menu-error');
        expect(screen.queryByTestId(MEAL_TILE)).toBeNull();
    });

    it('goes back to the Orders page from the menu', async () => {
        await renderSale();
        await untilVisible('kitchen-order-desk-sale-back-to-desk');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-back-to-desk'));
        });

        // No page sent it, so it goes to the Orders page's own start.
        expect(mockReplace).toHaveBeenCalledWith('/kitchen/orders?tab=today');
    });
});

describe('sale — the ticket is priced by the quote alone', () => {
    it('adds a line per tap, counts it on the tile, and totals it from the quote', async () => {
        await renderSale();
        await tapMeal(2);

        await waitFor(() => {
            expect(screen.getByTestId(`${MEAL_LINE}-total`)).toHaveTextContent('AED 64.00');
        });
        expect(screen.getByTestId(`${MEAL_LINE}-quantity`)).toHaveTextContent('2');
        // The stepper on the tile shows the count, and the tile's own label speaks it.
        expect(screen.getByTestId(`${MEAL_TILE}-stepper-count`)).toHaveTextContent('2');
        expect(screen.getByTestId(MEAL_TILE)).toHaveAccessibleName(/2 on the ticket/);
        expect(screen.getByTestId('kitchen-order-desk-sale-total')).toHaveTextContent('AED 64.00');
        // Null is not zero: a counter sale has no fee at all.
        expect(screen.queryByTestId('kitchen-order-desk-sale-fee')).toBeNull();
        expect(screen.getByTestId(CHARGE)).toHaveTextContent(/^Charge AED 64\.00/);
        // How it is paid depends on how it leaves, which is not asked yet.
        expect(screen.queryByTestId('kitchen-order-desk-sale-method')).toBeNull();
    });

    it('asks the ticket quote once, debounced, rather than per tap', async () => {
        const quoteSale = jest.fn(async (request: OrderDeskSaleRequest) => quoteFor(request));
        await renderSale({ quoteSale });
        await tapMeal(3);
        await untilVisible('kitchen-order-desk-sale-totals');

        // The shelf asks for one of each; every other call is the ticket's, and there is one.
        const ticketCalls = quoteSale.mock.calls.filter(([request]) =>
            request.lines.some((line) => line.quantity !== '1'),
        );
        expect(ticketCalls).toEqual([
            [
                {
                    fulfilmentType: 'counter',
                    lines: [
                        {
                            catalogueItemId: String(MEAL_ID),
                            catalogueItemVariantId: null,
                            quantity: '3',
                        },
                    ],
                },
            ],
        ]);
    });

    it('takes the line off when it is stepped below one', async () => {
        await renderSale();
        await tapMeal();
        await untilVisible(MEAL_LINE);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${MEAL_LINE}-decrement`));
        });

        expect(screen.queryByTestId(MEAL_LINE)).toBeNull();
        expect(screen.getByTestId('kitchen-order-desk-sale-ticket-empty')).toBeTruthy();
    });

    it('renders a line refusal against its own line and will not place the order', async () => {
        await renderSale({
            quoteSale: async (request) => quoteFor(request, { refuseAtQuantity: '2' }),
        });
        await tapMeal(2);

        await untilVisible(`${MEAL_LINE}-refusal-channel_unavailable`);
        // No price to show, and an em dash rather than a confident zero.
        expect(screen.getByTestId(`${MEAL_LINE}-total`)).toHaveTextContent('—');
        expect(screen.getByTestId(CHARGE)).toBeDisabled();
    });

    it('says a line is running low, and still prices it', async () => {
        await renderSale({
            quoteSale: async (request) => {
                const quote = quoteFor(request);
                // Short only on the ticket line, never on the one-of-each shelf quote.
                return {
                    ...quote,
                    lines: quote.lines.map((line) =>
                        line.quantity === '2'
                            ? { ...line, warnings: [{ reason: 'stock_short', context: {} }] }
                            : line,
                    ),
                };
            },
        });
        expect(screen.queryByTestId('kitchen-order-desk-sale-running-low')).toBeNull();
        await tapMeal(2);

        await untilVisible('kitchen-order-desk-sale-running-low');
        expect(screen.getByTestId('kitchen-order-desk-sale-running-low')).toHaveTextContent(
            /Mujaddara bowl/,
        );
        // A warning, never a refusal: the line keeps its price.
        expect(screen.getByTestId(`${MEAL_LINE}-total`)).not.toHaveTextContent('—');
    });
});

describe('sale — allergies', () => {
    const conflicted = (request: OrderDeskSaleRequest): OrderDeskQuote => ({
        ...quoteFor(request),
        allergenConflicts:
            request.customerAccountId === undefined
                ? []
                : [{ mealId: MEAL_ID, reason: 'allergen_declared', allergenCodes: ['sesame'] }],
    });

    it('sends a note on any sale', async () => {
        const placeSale = jest.fn(async () => placedOrder());
        await renderSale({ placeSale });
        await tapMeal();
        await chooseKind('counter');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-allergy-note'),
                ' No nuts please ',
            );
        });
        await waitFor(() => {
            expect(screen.getByTestId(SUBMIT)).toBeEnabled();
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(SUBMIT));
        });

        await waitFor(() => {
            expect(placeSale).toHaveBeenCalledWith(
                expect.objectContaining({ allergyNote: 'No nuts please' }),
            );
        });
    });

    it('will not place a conflict until the agent ticks that the customer was told', async () => {
        const placeSale = jest.fn(async () => placedOrder());
        await renderSale({ placeSale, quoteSale: async (request) => conflicted(request) });
        await tapMeal();
        await chooseKind('pickup');
        await chooseLayla();

        await untilVisible('kitchen-order-desk-sale-allergy-conflict');
        expect(screen.getByTestId('kitchen-order-desk-sale-allergy-conflict')).toHaveTextContent(
            /Sesame/,
        );
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-order-desk-sale-shortfall')).toHaveTextContent(
                /allergy conflict/,
            );
        });
        expect(screen.getByTestId(SUBMIT)).toBeDisabled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-allergy-ack-control'));
        });
        await waitFor(() => {
            expect(screen.getByTestId(SUBMIT)).toBeEnabled();
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(SUBMIT));
        });

        await waitFor(() => {
            expect(placeSale).toHaveBeenCalledWith(
                expect.objectContaining({ acknowledgeAllergenConflicts: true }),
            );
        });
    });
});

describe('sale — a counter sale', () => {
    it('places it with its payment, then clears the ticket for the next customer', async () => {
        const placeSale = jest.fn(async () => placedOrder());
        await renderSale({ placeSale });
        await tapMeal(2);
        await chooseKind('counter');
        expect(screen.getByTestId(SUBMIT)).toHaveTextContent(
            'Charge AED 64.00 · Cash at the counter',
        );
        await waitFor(() => {
            expect(screen.getByTestId(SUBMIT)).toBeEnabled();
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId(SUBMIT));
        });

        await untilVisible('kitchen-order-desk-sale-sold');
        // Back on the menu for the next customer, with nothing chosen for them.
        expect(screen.getByTestId(CHARGE)).toBeDisabled();
        expect(screen.queryByTestId('kitchen-order-desk-sale-kind')).toBeNull();
        expect(placeSale).toHaveBeenCalledWith({
            fulfilmentType: 'counter',
            lines: [
                { catalogueItemId: String(MEAL_ID), catalogueItemVariantId: null, quantity: '2' },
            ],
            paymentMethod: 'cash_at_counter',
            // Required on a counter sale; the wire is a 422 without it.
            payment: { method: 'cash_at_counter' },
        });
        expect(
            within(screen.getByTestId('kitchen-order-desk-sale-sold')).getByText(/H360-2026-0500/),
        ).toBeTruthy();
        // The order is already fulfilled, so there is no queue to send anybody to.
        expect(mockReplace).not.toHaveBeenCalled();
        expect(screen.getByTestId('kitchen-order-desk-sale-ticket-empty')).toBeTruthy();
    });

    it('holds a WISH payment until the transfer reference is written down', async () => {
        const placeSale = jest.fn(async () => placedOrder());
        await renderSale({ placeSale });
        await tapMeal();
        await chooseKind('counter');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-method-wish'));
        });
        expect(screen.getByTestId(SUBMIT)).toBeDisabled();
        expect(screen.getByTestId('kitchen-order-desk-sale-shortfall')).toHaveTextContent(
            'Write down the transfer reference to take a Whish payment.',
        );

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-reference-input'),
                'WSH-4471',
            );
        });
        await waitFor(() => {
            expect(screen.getByTestId(SUBMIT)).toBeEnabled();
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId(SUBMIT));
        });
        await untilVisible('kitchen-order-desk-sale-sold');
        expect(placeSale).toHaveBeenCalledWith(
            expect.objectContaining({
                paymentMethod: 'wish',
                payment: { method: 'wish', reference: 'WSH-4471' },
            }),
        );
    });

    it('lists every reason a placement was refused, and never retries', async () => {
        const placeSale = jest.fn(async (): Promise<KitchenOrder> => {
            throw new ApiError({
                ...apiFailure('server'),
                code: 'order.placement_refused',
                message: 'This order could not be placed.',
                reasons: [
                    { reason: 'cut_off_passed', context: { cut_off_at: '11:00' } },
                    { reason: 'channel_unavailable', context: {} },
                ],
            });
        });
        // At a desk's width, the sale page's own layout.
        await withDeskWidth(async () => {
            await renderSale({ placeSale });
            await tapMeal();
            await chooseKind('counter');
            await waitFor(() => {
                expect(screen.getByTestId(SUBMIT)).toBeEnabled();
            });

            await act(async () => {
                fireEvent.press(screen.getByTestId(SUBMIT));
            });

            await untilVisible('kitchen-order-desk-sale-refusal');
            const refusal = screen.getByTestId('kitchen-order-desk-sale-refusal');
            expect(refusal).toHaveTextContent(/The cut-off for that day has passed/);
            expect(refusal).toHaveTextContent(/not offered at the counter/);
            // The ticket is still there, nothing sold and nothing auto-retried.
            expect(screen.getByTestId(MEAL_LINE)).toBeTruthy();
            expect(placeSale).toHaveBeenCalledTimes(1);

            // Changing the ticket clears it: the sale it was about is no longer the one on screen.
            await act(async () => {
                fireEvent.press(
                    screen.getByTestId(`kitchen-order-desk-sale-line-${String(MEAL_ID)}-increment`),
                );
            });
            await waitFor(() => {
                expect(screen.queryByTestId('kitchen-order-desk-sale-refusal')).toBeNull();
            });
        });
    });

    it('says a total that could not be worked out under the ticket, and charges nothing', async () => {
        await withDeskWidth(async () => {
            await renderSale({
                quoteSale: async (request) => {
                    // The shelf's one-of-each quote still answers; the ticket's does not.
                    if (request.lines.some((line) => line.quantity !== '1')) {
                        throw new ApiError({
                            ...apiFailure('server'),
                            message: 'Pricing is down.',
                        });
                    }
                    return quoteFor(request);
                },
            });
            await tapMeal(2);

            await untilVisible('kitchen-order-desk-sale-quote-error');
            expect(screen.getByTestId('kitchen-order-desk-sale-quote-error')).toHaveTextContent(
                /The total could not be worked out/,
            );
            expect(screen.getByTestId('kitchen-order-desk-sale-total')).toHaveTextContent('—');
            expect(screen.getByTestId(CHARGE)).toBeDisabled();
            // The sale page has no issue tray, so nothing else says it.
            expect(screen.queryByTestId('kitchen-order-desk-sale-tray')).toBeNull();
        });
    });
});

describe('sale — collections and deliveries', () => {
    it('opens the customer card for a collection and holds the order until one is chosen', async () => {
        await renderSale({
            quoteSale: async (request) =>
                quoteFor(request, {
                    orderRefusals:
                        request.fulfilmentType !== 'counter' &&
                        request.customerAccountId === undefined
                            ? [{ reason: 'customer_required', context: {} }]
                            : [],
                }),
        });
        await untilVisible('kitchen-order-desk-sale-walk-in-chosen');

        await tapMeal();
        await chooseKind('pickup');
        // A collection cannot be nameless, so the walk-in goes and the search comes back without it.
        await untilVisible('kitchen-order-desk-sale-customer-search-input');
        expect(screen.queryByTestId('kitchen-order-desk-sale-walk-in-chosen')).toBeNull();
        expect(screen.queryByTestId('kitchen-order-desk-sale-walk-in')).toBeNull();
        // A collection has nowhere to go.
        expect(screen.queryByTestId('kitchen-order-desk-sale-address')).toBeNull();

        await settle();
        expect(screen.getByTestId(SUBMIT)).toBeDisabled();
        expect(screen.getByTestId('kitchen-order-desk-sale-shortfall')).toHaveTextContent(
            'Choose the customer to place this order.',
        );
        // The order-level refusal is listed while the rest is still totalled.
        await untilVisible('kitchen-order-desk-sale-order-refusal-customer_required');
        expect(screen.getByTestId('kitchen-order-desk-sale-total')).toHaveTextContent('AED 32.00');
    });

    it('places a collection for the chosen customer, with no payment block, and returns to the queue', async () => {
        // Before the midday slot closes: once both are over the When card rolls to tomorrow.
        // Only Date is faked, so React Query and waitFor keep their real timers.
        jest.useFakeTimers({
            now: new Date(2026, 9, 14, 11, 0),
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
        const placeSale = jest.fn(async () =>
            placedOrder({ fulfilmentType: 'pickup', status: 'confirmed' }),
        );
        await renderSale({ placeSale });
        await tapMeal();
        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-customer');
        await chooseLayla();

        // The card folds to the one line it answered.
        await untilVisible('kitchen-order-desk-sale-customer-chosen');
        expect(screen.getByTestId('kitchen-order-desk-sale-customer-chosen')).toHaveTextContent(
            /Layla Haddad/,
        );

        await settle();
        await waitFor(() => {
            expect(screen.getByTestId(SUBMIT)).toBeEnabled();
        });
        expect(screen.getByTestId(SUBMIT)).toHaveTextContent('Place order · AED 32.00');

        await act(async () => {
            fireEvent.press(screen.getByTestId(SUBMIT));
        });

        await waitFor(() => {
            // On the order's own day, lit up — see `landingHref`.
            expect(mockDismissTo).toHaveBeenCalledWith(
                expect.stringMatching(/^\/kitchen\/orders\?tab=today(&day=[\d-]+)?&hl=/),
            );
        });
        // Forbidden on a collection: the wire is a 422 with it.
        expect(placeSale).toHaveBeenCalledWith({
            fulfilmentType: 'pickup',
            lines: [
                { catalogueItemId: String(MEAL_ID), catalogueItemVariantId: null, quantity: '1' },
            ],
            paymentMethod: 'cash_at_counter',
            customerAccountId: ACCOUNT_ID,
            // Untouched When card: today, and the checkout's midday slot the kitchen offers.
            requestedDeliveryDate: todayIso(),
            deliveryWindowCode: 'midday',
        });
    });

    it('opens the address card for a delivery and asks for it once the customer is known', async () => {
        await renderSale();
        await tapMeal();
        await chooseKind('delivery');
        await untilVisible('kitchen-order-desk-sale-customer');
        await untilVisible('kitchen-order-desk-sale-address');
        // Cash at the counter is not a thing that can happen to a delivery.
        expect(screen.getByTestId('kitchen-order-desk-sale-method-cash_on_delivery')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-order-desk-sale-method-cash_at_counter')).toBeNull();

        await settle();
        expect(screen.getByTestId('kitchen-order-desk-sale-shortfall')).toHaveTextContent(
            'Choose the customer to place this order.',
        );

        await chooseLayla();
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-order-desk-sale-shortfall')).toHaveTextContent(
                'Save the delivery address to place this order.',
            );
        });
        expect(screen.getByTestId(SUBMIT)).toBeDisabled();
        // One street line only — the second line was dropped from the desk's address card.
        expect(screen.getByTestId('kitchen-order-desk-sale-address-line-one')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-order-desk-sale-address-line-two')).toBeNull();
    });

    it('offers only the areas this kitchen delivers to, never the whole gazetteer', async () => {
        const served: ServiceArea = {
            id: ServiceAreaId.unsafe('0198e3a0-0000-7000-8000-00000000a001'),
            name: { en: 'Achrafieh', ar: 'الأشرفية' },
            countryCode: 'LB',
            parentName: null,
            isActive: true,
        };
        const listServiceAreas = jest.fn(async () => pageOf<ServiceArea>([]));
        await renderSale({ listDeliveryAreas: async () => [served], listServiceAreas });
        await tapMeal();
        await chooseKind('delivery');
        await untilVisible('kitchen-order-desk-sale-customer');
        await chooseLayla();
        await untilVisible('kitchen-order-desk-sale-address-area-trigger');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-address-area-trigger'));
        });

        await untilVisible(`kitchen-order-desk-sale-address-area-option-${String(served.id)}`);
        expect(screen.getByTestId('kitchen-order-desk-sale-address-area-list')).toHaveTextContent(
            /Achrafieh/,
        );
        expect(listServiceAreas).not.toHaveBeenCalled();
    });

    it('warns on the address card when nobody delivers to it, and Change reopens it', async () => {
        const served: ServiceArea = {
            id: ServiceAreaId.unsafe('0198e3a0-0000-7000-8000-00000000a001'),
            name: { en: 'Achrafieh', ar: 'الأشرفية' },
            countryCode: 'LB',
            parentName: null,
            isActive: true,
        };
        await withDeskWidth(async () => {
            await renderSale({
                listDeliveryAreas: async () => [served],
                addCustomerAddress: async () => ({
                    id: 'test-0000-address-001',
                    label: null,
                    lineOne: 'Rue Sursock 12',
                    lineTwo: null,
                    deliveryAreaId: String(served.id),
                    isDeliverable: false,
                }),
            });
            await tapMeal();
            await chooseKind('delivery');
            await untilVisible('kitchen-order-desk-sale-customer');
            await chooseLayla();
            await untilVisible('kitchen-order-desk-sale-address-area-trigger');
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-address-area-trigger'));
            });
            await untilVisible(`kitchen-order-desk-sale-address-area-option-${String(served.id)}`);
            await act(async () => {
                fireEvent.press(
                    screen.getByTestId(
                        `kitchen-order-desk-sale-address-area-option-${String(served.id)}`,
                    ),
                );
            });
            await act(async () => {
                fireEvent.changeText(
                    screen.getByTestId('kitchen-order-desk-sale-address-line-one-input'),
                    'Rue Sursock 12',
                );
            });
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-address-save'));
            });

            // Saved and folded, and the warning heads the card, naming the street.
            await untilVisible('kitchen-order-desk-sale-address-saved');
            await untilVisible('kitchen-order-desk-sale-address-undeliverable');
            expect(
                screen.getByTestId('kitchen-order-desk-sale-address-undeliverable'),
            ).toHaveTextContent(/Rue Sursock 12/);

            // Change opens the address again; the warning stays until it is changed.
            await act(async () => {
                fireEvent.press(
                    screen.getByTestId('kitchen-order-desk-sale-address-undeliverable-fix'),
                );
            });
            await untilVisible('kitchen-order-desk-sale-address-line-one');
            expect(
                screen.getByTestId('kitchen-order-desk-sale-address-undeliverable'),
            ).toBeTruthy();
        });
    });

    it('says so when this kitchen delivers nowhere yet', async () => {
        await renderSale({ listDeliveryAreas: async () => [] });
        await tapMeal();
        await chooseKind('delivery');
        await untilVisible('kitchen-order-desk-sale-customer');
        await chooseLayla();

        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-order-desk-sale-address-area-trigger'),
            ).toHaveTextContent(/This kitchen does not deliver anywhere yet/);
        });
    });

    it('keeps the customer and closes the address when the sale goes back to the counter', async () => {
        await renderSale();
        await tapMeal();
        await chooseKind('delivery');
        await untilVisible('kitchen-order-desk-sale-customer');
        await chooseLayla();

        await chooseKind('counter');

        await untilVisible('kitchen-order-desk-sale-customer-chosen');
        expect(screen.queryByTestId('kitchen-order-desk-sale-address')).toBeNull();
        // The same food is being sold either way, so the ticket stays.
        expect(screen.getByTestId(MEAL_LINE)).toBeTruthy();
    });

    it('never spends a request on a customer search shorter than the server accepts', async () => {
        const { repositories } = await renderSale();
        await tapMeal();
        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-customer');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-customer-search-input'),
                'La',
            );
        });
        await settle();

        // A hint, not an error, and no 422 spent finding out.
        await untilVisible('kitchen-order-desk-sale-customer-too-short');
        expect(repositories.orderDesk.searchCustomers).not.toHaveBeenCalled();
    });

    it('corrects the chosen customer in place, sending only what changed', async () => {
        const updateCustomer = jest.fn(async () => ({
            customer: customer({ phone: '+9613000222' }),
            possibleDuplicates: [],
        }));
        await renderStubScreen(<OrderDeskSaleScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listMeals: async () => pageOf([adminMeal()]),
                    listProducts: async () => pageOf([adminProduct()]),
                    listServiceAreas: async () => pageOf([]),
                },
                orderDesk: {
                    quoteSale: async (request) => quoteFor(request),
                    searchCustomers: async () => ({ rows: [customer()], limit: 20 }),
                    getCustomerAllergies: async () => ({
                        declared: false,
                        declaresNoAllergens: false,
                        allergens: [],
                    }),
                    listDeliveryWindows: async () => [],
                    updateCustomer,
                },
            },
        });

        await chooseWalkIn();
        await tapMeal();
        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-customer');
        await chooseLayla();
        await untilVisible('kitchen-order-desk-sale-customer-edit');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-customer-edit'));
        });
        // Opens holding what is on file, so a correction starts from the record.
        expect(
            screen.getByTestId('kitchen-order-desk-sale-customer-edit-phone-input').props.value,
        ).toBe('+9613000111');
        // Nothing changed yet, so there is nothing to save.
        expect(screen.getByTestId('kitchen-order-desk-sale-customer-edit-save')).toBeDisabled();

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-customer-edit-phone-input'),
                '+9613000222',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-customer-edit-save'));
        });

        await waitFor(() => {
            expect(updateCustomer).toHaveBeenCalledWith({
                customerId: ACCOUNT_ID,
                phone: '+9613000222',
            });
        });
        // Folds back to the corrected record.
        await untilVisible('kitchen-order-desk-sale-customer-chosen');
        expect(screen.getByTestId('kitchen-order-desk-sale-customer-chosen')).toHaveTextContent(
            /\+9613000222/,
        );
    });

    it('surfaces possible duplicates as a warning with a way to use the other record', async () => {
        const other = customer({ id: 'test-0000-account-002', displayName: 'L. Haddad' });
        // At a desk's width, the sale page's own layout.
        await withDeskWidth(async () => {
            await renderSale({
                createCustomer: async () => ({
                    customer: customer({ id: 'test-0000-account-003' }),
                    possibleDuplicates: [other],
                }),
            });
            await tapMeal();
            await chooseKind('pickup');
            await untilVisible('kitchen-order-desk-sale-customer');

            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-customer-new'));
            });
            await untilVisible('kitchen-order-desk-sale-customer-form');
            await act(async () => {
                fireEvent.changeText(
                    screen.getByTestId('kitchen-order-desk-sale-customer-name-input'),
                    'Layla Haddad',
                );
                fireEvent.changeText(
                    screen.getByTestId('kitchen-order-desk-sale-customer-phone-input'),
                    '+9613000111',
                );
            });
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-customer-create'));
            });

            // A warning, never a refusal — a household genuinely shares a telephone — on the
            // customer card, with the other record one press away.
            const card = `kitchen-order-desk-sale-customer-duplicate-${other.id}`;
            await untilVisible(card);
            expect(screen.getByTestId(card)).toHaveTextContent(/L\. Haddad/);
            // The new customer was chosen straight away, so the ticket no longer asks for one.
            await settle();
            expect(screen.queryByTestId('kitchen-order-desk-sale-shortfall')).toBeNull();

            // Using the other record is the fix: the sale is now theirs, and the warning goes.
            await act(async () => {
                fireEvent.press(screen.getByTestId(`${card}-choose`));
            });
            await untilVisible('kitchen-order-desk-sale-customer-chosen');
            expect(screen.getByTestId('kitchen-order-desk-sale-customer-chosen')).toHaveTextContent(
                /L\. Haddad/,
            );
            await waitFor(() => {
                expect(screen.queryByTestId(card)).toBeNull();
            });
        });
    });

    async function openNewCustomer(createCustomer?: () => Promise<OrderDeskCustomerCreated>) {
        const result = await renderSale(createCustomer === undefined ? {} : { createCustomer });
        await tapMeal();
        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-customer');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-customer-new'));
        });
        await untilVisible('kitchen-order-desk-sale-customer-form');
        return result;
    }

    it('opens the number on the kitchen code and marks a short Lebanese number on the field', async () => {
        const createCustomer = jest.fn(async () => ({
            customer: customer(),
            possibleDuplicates: [],
        }));
        await openNewCustomer(createCustomer);
        // The test kitchen is in the UAE.
        expect(screen.getByTestId('kitchen-order-desk-sale-customer-phone-input').props.value).toBe(
            '+971 ',
        );

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-customer-name-input'),
                'Layla Haddad',
            );
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-customer-phone-input'),
                '+961 70 12',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-customer-create'));
        });

        expect(screen.getByTestId('kitchen-order-desk-sale-customer-phone')).toHaveTextContent(
            /A number after \+961 has 7 or 8 digits/,
        );
        expect(createCustomer).not.toHaveBeenCalled();
    });

    it('puts a refused number on the phone field instead of a general error', async () => {
        await openNewCustomer(async () => {
            throw new ApiError(
                validationFailure(
                    { phone: ['Enter the number in international format.'] },
                    { message: 'The submitted data is invalid.' },
                ),
            );
        });
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-customer-name-input'),
                'Layla Haddad',
            );
            fireEvent.changeText(
                screen.getByTestId('kitchen-order-desk-sale-customer-phone-input'),
                '+971 50 123 4567',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-customer-create'));
        });

        await waitFor(() => {
            expect(screen.getByTestId('kitchen-order-desk-sale-customer-phone')).toHaveTextContent(
                /Enter the number in international format/,
            );
        });
        expect(screen.queryByTestId('kitchen-order-desk-sale-customer-create-error')).toBeNull();
    });
});

describe('sale — Charge opens the checkout', () => {
    it('swaps the menu for the checkout, and asks how the order leaves before offering payment', async () => {
        await renderSale();
        await tapMeal();
        await charge();

        await untilVisible('kitchen-order-desk-sale-kind');
        // The menu is out of the way; the ticket stays beside the checkout.
        expect(screen.queryByTestId(MEAL_TILE)).toBeNull();
        expect(screen.getByTestId(MEAL_LINE)).toBeTruthy();
        // Nothing is chosen for the agent, so there is nothing to pay or press yet.
        for (const kind of ['counter', 'pickup', 'delivery']) {
            expect(
                screen.getByTestId(`kitchen-order-desk-sale-kind-${kind}`).props.accessibilityState,
            ).toEqual(expect.objectContaining({ checked: false }));
        }
        expect(screen.getByTestId('kitchen-order-desk-sale-kind-pending')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-order-desk-sale-method')).toBeNull();
        expect(screen.queryByTestId(SUBMIT)).toBeNull();

        await chooseKind('counter');
        expect(screen.getByTestId('kitchen-order-desk-sale-method')).toBeTruthy();
        expect(screen.getByTestId(SUBMIT)).toBeTruthy();
        // Who it is for was answered before the menu, and stays said above the checkout.
        expect(screen.getByTestId('kitchen-order-desk-sale-walk-in-chosen')).toBeTruthy();
    });

    it('goes back to the menu with the ticket and the chosen customer kept', async () => {
        await renderSale();
        await tapMeal();
        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-customer');
        await chooseLayla();
        await untilVisible('kitchen-order-desk-sale-customer-chosen');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-back'));
        });
        await untilVisible(MEAL_TILE);
        expect(screen.getByTestId(MEAL_LINE)).toBeTruthy();

        await tapMeal();
        await charge();
        // Still a collection for Layla, folded as it was left.
        await untilVisible('kitchen-order-desk-sale-customer-chosen');
        expect(
            screen.getByTestId('kitchen-order-desk-sale-kind-pickup').props.accessibilityState,
        ).toEqual(expect.objectContaining({ checked: true }));
        expect(screen.getByTestId(`${MEAL_LINE}-quantity`)).toHaveTextContent('2');
    });

    it('returns to the menu when the ticket is emptied during checkout', async () => {
        await renderSale();
        await tapMeal();
        await chooseKind('counter');
        await untilVisible(SUBMIT);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${MEAL_LINE}-decrement`));
        });

        await untilVisible(MEAL_TILE);
        expect(screen.getByTestId('kitchen-order-desk-sale-ticket-empty')).toBeTruthy();
        expect(screen.getByTestId(CHARGE)).toBeDisabled();
    });
});

describe('sale — the menu turns pages, and the ticket says only what applies', () => {
    it('pages the menu with the page buttons rather than a count to search past', async () => {
        const listMeals = jest.fn(async (): Promise<CursorPage<MealAdmin>> => ({
            ...pageOf([adminMeal()]),
            totalCount: 19,
            hasMore: true,
        }));
        await renderSale({ listMeals });
        await untilVisible('kitchen-order-desk-sale-menu-pager');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-menu-pager-pages-page-2'));
        });

        await waitFor(() => {
            expect(listMeals).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
        });
    });

    it('says nothing about a missing customer once Back returns to the menu', async () => {
        await renderSale({
            quoteSale: async (request) =>
                quoteFor(request, {
                    orderRefusals:
                        request.fulfilmentType !== 'counter' &&
                        request.customerAccountId === undefined
                            ? [{ reason: 'customer_required', context: {} }]
                            : [],
                }),
        });
        await tapMeal();
        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-order-refusal-customer_required');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-back'));
        });

        // The walk-in went with the collection, so the menu asks again who this is for.
        await untilVisible('kitchen-order-desk-sale-party-pending');
        expect(
            screen.queryByTestId('kitchen-order-desk-sale-order-refusal-customer_required'),
        ).toBeNull();
        // And the food alone can still be charged.
        expect(screen.getByTestId(CHARGE)).toBeEnabled();
    });

    it('draws a subtotal only when there is a fee to add to it', async () => {
        await renderSale({
            quoteSale: async (request) => {
                const quote = quoteFor(request);
                return request.fulfilmentType === 'delivery'
                    ? { ...quote, deliveryFeeMinor: 500, totalMinor: quote.subtotalMinor + 500 }
                    : quote;
            },
        });
        await tapMeal();
        await untilVisible('kitchen-order-desk-sale-totals');
        expect(screen.queryByTestId('kitchen-order-desk-sale-subtotal')).toBeNull();

        await chooseKind('delivery');
        await untilVisible('kitchen-order-desk-sale-fee');
        expect(screen.getByTestId('kitchen-order-desk-sale-subtotal')).toHaveTextContent(
            'AED 32.00',
        );
        expect(screen.getByTestId('kitchen-order-desk-sale-total')).toHaveTextContent('AED 37.00');
    });

    it('draws the TVA row with the rate the quote carries, and the subtotal above it', async () => {
        await renderSale({
            quoteSale: async (request) => {
                const quote = quoteFor(request);
                return request.fulfilmentType === 'pickup'
                    ? {
                          ...quote,
                          tvaMinor: 160,
                          tvaRatePercent: '5.00',
                          totalMinor: quote.subtotalMinor + 160,
                      }
                    : quote;
            },
        });
        await tapMeal();
        await untilVisible('kitchen-order-desk-sale-totals');
        // No TVA on the quote: no row, and nothing for a subtotal to differ from.
        expect(screen.queryByTestId('kitchen-order-desk-sale-tva')).toBeNull();
        expect(screen.queryByTestId('kitchen-order-desk-sale-subtotal')).toBeNull();

        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-tva');
        expect(screen.getByTestId('kitchen-order-desk-sale-tva')).toHaveTextContent('AED 1.60');
        // The rate is the quote's, never a number of the screen's own.
        expect(screen.getByText('TVA (5 %)')).toBeTruthy();
        expect(screen.getByTestId('kitchen-order-desk-sale-subtotal')).toHaveTextContent(
            'AED 32.00',
        );
        expect(screen.getByTestId('kitchen-order-desk-sale-total')).toHaveTextContent('AED 33.60');
    });
});

describe('sale — the slots the address zone offers', () => {
    it('offers only the zone’s slots on a delivery, and defaults among them', async () => {
        await renderSale({
            quoteSale: async (request) =>
                quoteFor(request, {
                    offeredWindowCodes: request.fulfilmentType === 'delivery' ? ['morning'] : null,
                }),
        });
        await tapMeal();
        await chooseKind('delivery');
        await settle();

        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-order-desk-sale-slot-midday')).toBeNull();
        });
        expect(
            screen.getByTestId('kitchen-order-desk-sale-slot-morning').props.accessibilityState,
        ).toEqual(expect.objectContaining({ checked: true }));
    });

    it('says so when the zone offers none of the kitchen’s slots', async () => {
        await renderSale({
            quoteSale: async (request) =>
                quoteFor(request, {
                    offeredWindowCodes: request.fulfilmentType === 'delivery' ? [] : null,
                }),
        });
        await tapMeal();
        await chooseKind('delivery');
        await settle();

        await untilVisible('kitchen-order-desk-sale-no-slots');
        expect(screen.getByTestId('kitchen-order-desk-sale-no-slots')).toHaveTextContent(
            /offers none of the kitchen’s slots/,
        );
    });

    it('shows a slot that is already over today but will not let it be chosen', async () => {
        // 11:00 — Breakfast (08:00–10:00) has ended, Lunch (12:00–14:00) is still to come.
        jest.useFakeTimers({
            now: new Date(2026, 9, 14, 11, 0),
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
        await renderSale();
        await tapMeal();
        await chooseKind('pickup');
        await untilVisible('kitchen-order-desk-sale-slot-morning');

        const breakfast = screen.getByTestId('kitchen-order-desk-sale-slot-morning');
        expect(breakfast.props.accessibilityState).toEqual(
            expect.objectContaining({ disabled: true, checked: false }),
        );

        fireEvent.press(breakfast);
        await settle();
        expect(
            screen.getByTestId('kitchen-order-desk-sale-slot-midday').props.accessibilityState,
        ).toEqual(expect.objectContaining({ checked: true, disabled: false }));
    });

    it('keeps every slot on a collection, where no zone applies', async () => {
        await renderSale();
        await tapMeal();
        await chooseKind('pickup');

        await untilVisible('kitchen-order-desk-sale-slot-midday');
        expect(screen.getByTestId('kitchen-order-desk-sale-slot-morning')).toBeTruthy();
    });

    it('names a window_not_offered refusal in words', async () => {
        await renderSale({
            quoteSale: async (request) =>
                quoteFor(request, {
                    orderRefusals: [{ reason: 'window_not_offered', context: {} }],
                }),
        });
        await tapMeal();
        // A slot is a question of how the order leaves, so it is said in the checkout.
        expect(
            screen.queryByTestId('kitchen-order-desk-sale-order-refusal-window_not_offered'),
        ).toBeNull();
        await chooseKind('pickup');

        await untilVisible('kitchen-order-desk-sale-order-refusal-window_not_offered');
        expect(
            screen.getByTestId('kitchen-order-desk-sale-order-refusal-window_not_offered'),
        ).toHaveTextContent(/does not offer that slot/);
    });
});

describe('sale — editing a placed order', () => {
    const ORDER = String(placedOrder().id);

    /** 11:00 on the order's own day: its Breakfast slot has already ended. */
    function atElevenOnTheDay() {
        jest.useFakeTimers({
            now: new Date(2026, 9, 14, 11, 0),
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

    async function save() {
        await waitFor(
            () => {
                expect(screen.getByTestId(SUBMIT)).toBeEnabled();
            },
            { timeout: 5000 },
        );
        await act(async () => {
            fireEvent.press(screen.getByTestId(SUBMIT));
        });
    }

    it('seeds the order, hides what is fixed, keeps an ended stored slot, and sends only the basket', async () => {
        atElevenOnTheDay();
        mockParams = { order: ORDER };
        const quoteSale = jest.fn(async (request: OrderDeskSaleRequest) => quoteFor(request));
        const amendOrder = jest.fn(async () => editableOrder());
        await renderSale({ quoteSale, amendOrder });

        await untilVisible('kitchen-order-desk-sale-editing');
        expect(screen.getByTestId('kitchen-order-desk-sale-editing')).toHaveTextContent(
            'Editing order H360-2026-0500',
        );
        // How it leaves, who it is for and who drives it are not this page's to change.
        expect(screen.queryByTestId('kitchen-order-desk-sale-kind-card')).toBeNull();
        expect(screen.queryByTestId('kitchen-order-desk-sale-customer')).toBeNull();
        expect(screen.queryByTestId('kitchen-order-desk-sale-driver')).toBeNull();
        // The stored destination, with the address form only behind Change address.
        expect(
            screen.getByTestId('kitchen-order-desk-sale-edit-address-current'),
        ).toHaveTextContent('Villa 12, Street 8b, Al Quoz 1');
        expect(screen.queryByTestId('kitchen-order-desk-sale-address')).toBeNull();
        expect(screen.getByTestId(`${MEAL_LINE}-quantity`)).toHaveTextContent('2');

        // Breakfast ended an hour ago and is still the order's slot: shown, chosen, not refused.
        await untilVisible('kitchen-order-desk-sale-slot-morning');
        expect(
            screen.getByTestId('kitchen-order-desk-sale-slot-morning').props.accessibilityState,
        ).toEqual(expect.objectContaining({ checked: true, disabled: false }));

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${MEAL_LINE}-increment`));
        });
        await settle();
        await waitFor(() => {
            expect(screen.getByTestId(SUBMIT)).toHaveTextContent('Save changes · AED 96.00');
        });
        // Quoted as an edit, on the day and slot the save keeps.
        expect(quoteSale).toHaveBeenLastCalledWith(
            expect.objectContaining({
                fulfilmentType: 'delivery',
                amendingOrderId: ORDER,
                requestedDeliveryDate: '2026-10-14',
                deliveryWindowCode: 'morning',
            }),
        );

        await save();
        await waitFor(() => {
            // On the order's own day, lit up — see `landingHref`.
            expect(mockDismissTo).toHaveBeenCalledWith(
                expect.stringMatching(/^\/kitchen\/orders\?tab=today(&day=[\d-]+)?&hl=/),
            );
        });
        // The basket whole; the untouched day, slot and method not at all.
        expect(amendOrder).toHaveBeenCalledWith({
            id: ORDER,
            lockVersion: 2,
            lines: [
                { catalogueItemId: String(MEAL_ID), catalogueItemVariantId: null, quantity: '3' },
            ],
        });
    });

    it('sends the slot once the agent moves it', async () => {
        atElevenOnTheDay();
        mockParams = { order: ORDER };
        const amendOrder = jest.fn(async (_request: AmendOrderDeskOrderRequest) => editableOrder());
        await renderSale({ amendOrder });

        await untilVisible('kitchen-order-desk-sale-slot-midday');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-slot-midday'));
        });
        await settle();
        await save();

        await waitFor(() => {
            expect(amendOrder).toHaveBeenCalledTimes(1);
        });
        expect(amendOrder).toHaveBeenCalledWith(
            expect.objectContaining({ deliveryWindowCode: 'midday' }),
        );
        expect(amendOrder.mock.calls[0]?.[0]).not.toHaveProperty('requestedDeliveryDate');
    });

    it('offers Reload on a stale version and re-reads the order', async () => {
        mockParams = { order: ORDER };
        const getOrder = jest.fn(async () => editableOrder());
        await renderSale({
            getOrder,
            amendOrder: async () => {
                throw new ApiError(conflictFailure({ currentLockVersion: 3 }));
            },
        });

        await untilVisible('kitchen-order-desk-sale-editing');
        await settle();
        await save();
        await untilVisible('kitchen-order-desk-sale-conflict');
        const reads = getOrder.mock.calls.length;

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-order-desk-sale-conflict-reload'));
        });
        await waitFor(() => {
            expect(getOrder.mock.calls.length).toBeGreaterThan(reads);
        });
        expect(screen.queryByTestId('kitchen-order-desk-sale-conflict')).toBeNull();
    });

    it('says why an edit was refused, in words', async () => {
        mockParams = { order: ORDER };
        await renderSale({
            amendOrder: async () => {
                throw new ApiError({
                    ...apiFailure('server'),
                    code: 'order.placement_refused',
                    message: 'This order could not be placed.',
                    reasons: [
                        { reason: 'order_not_amendable', context: { because: 'kitchen_started' } },
                        {
                            reason: 'total_below_paid',
                            context: {
                                total_minor: 3_200,
                                paid_minor: 6_400,
                                currency_code: 'AED',
                            },
                        },
                    ],
                });
            },
        });

        await untilVisible('kitchen-order-desk-sale-editing');
        await settle();
        await save();
        await untilVisible('kitchen-order-desk-sale-refusal');
        expect(
            screen.getByTestId('kitchen-order-desk-sale-refusal-order_not_amendable'),
        ).toHaveTextContent(/The kitchen has started this order\./);
        expect(
            screen.getByTestId('kitchen-order-desk-sale-refusal-total_below_paid'),
        ).toHaveTextContent(/AED 32\.00/);
    });

    it('does not open an order the server says can no longer be edited', async () => {
        mockParams = { order: ORDER };
        await renderSale({ getOrder: async () => editableOrder({ amendable: false }) });

        await untilVisible('kitchen-order-desk-sale-not-amendable');
        expect(screen.queryByTestId('kitchen-order-desk-sale-screen')).toBeNull();
    });
});
