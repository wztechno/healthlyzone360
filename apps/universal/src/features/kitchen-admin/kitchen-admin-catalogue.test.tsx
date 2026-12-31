import {
    apiFailure,
    conflictFailure,
    throwFailure,
    validationFailure,
} from '@healthy360/api-client/contracts';
import type {
    AdminEntityMeta,
    ChannelAvailability,
    CursorPage,
    IngredientAdmin,
    MealAdmin,
    ProcurementReference,
    ProductAdmin,
    ProductAdminFilter,
    ProductPackVariant,
    RecipeAdminSummary,
} from '@healthy360/api-client/contracts';
import {
    AllergenCode,
    IngredientId,
    KitchenId,
    MealId,
    PriceListId,
    ProductId,
    RoleId,
} from '@healthy360/domain-types';
import type { MeasureUnit } from '@healthy360/nutrition';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Dimensions } from 'react-native';

import {
    KITCHEN_MANAGER_PERMISSIONS,
    MEMBER_PERMISSIONS,
    kitchenManagerSession,
    testActiveContext,
    testMeResponse,
    testMembership,
    testOrganisation,
    kitchenManagerSessionWithout,
} from '../../testing/session-fixtures.ts';
import { withDeskWidth } from '../../testing/desk-width.ts';
import { page } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import { availabilityErrors, firstPackErrorColumn, packErrors } from './catalogue-row-editors.tsx';
import type { AvailabilityDraft, PackDraft } from './catalogue-row-editors.tsx';
import {
    availableChannels,
    defaultPackVariant,
    parseClockTime,
    parseWholeNumber,
} from './format.ts';
import { MealListing } from './meal-listing.tsx';
import { ProductEditScreen } from './screens/product-edit-screen.tsx';
import { ProductsScreen } from './screens/products-screen.tsx';

/**
 * The product and meal half of the kitchen workspace, against a world this file declares.
 *
 * Nothing here stubs a hook: the screens still run through `Repositories`, the interface production
 * speaks. What changed with the mock world's removal is where the records come from — every product,
 * pack, meal, availability day and rejection below is authored here and handed to
 * `renderStubScreen`, so "two packs" is a statement about what this test wrote.
 *
 * Five things this file exists to prove:
 *
 * 1. **The product list tells the truth about what it cannot do.** A product's publication has a
 *    gate a row has nowhere to show, so no row offers it. (Meals are listed in the recipe book now;
 *    their listing is still proved here.)
 * 2. **The pack editor keeps the row-editor promises.** Add, remove, undo to the row's own position,
 *    and a save that is refused — with the reason on the offending row — rather than silently
 *    writing a duplicate code that would orphan a price.
 * 3. **Channel and availability writes are their own acts.** Each has its own save, each lands
 *    through its own contract method carrying the version it was based on, and each is read back
 *    from the record the write answered with.
 * 4. **Publishing a meal is a gate with a consequence stated in front of it.** The dialog names the
 *    label about to go public, the write carries the lock version, and the editor only claims public
 *    visibility once the server has answered `published`.
 * 5. **The confidential field is confidential by construction.** The margin renders in the admin
 *    editor, labelled, and `null` renders as an honest refusal rather than a fabricated zero.
 */

jest.mock('expo-router', () => {
    const push = jest.fn();
    const replace = jest.fn();
    return {
        __esModule: true,
        useSegments: () => [],
        useGlobalSearchParams: () => ({}),
        useNavigation: () => ({}),
        useRouter: () => ({
            push,
            replace,
            setParams: jest.fn(),
            back: jest.fn(),
            canGoBack: () => false,
            dismissTo: jest.fn(),
            prefetch: jest.fn(),
        }),
        usePathname: () => '/kitchen/products',
        useLocalSearchParams: () => ({}),
        Redirect: () => null,
        Link: ({ children }: { children: ReactNode }) => children,
        Slot: () => null,
        Stack: () => null,
        __push: push,
        __replace: replace,
    };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routerMock = require('expo-router') as { __push: jest.Mock; __replace: jest.Mock };

beforeEach(() => {
    routerMock.__push.mockClear();
    routerMock.__replace.mockClear();
});

/** Waits for an element, with the contention headroom the other kitchen suites document. */
function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

/* ------------------------------------------------------------------------------------------------
 * The world this file authors
 *
 * Every builder is typed against its contract shape, so a contract that grows a required field fails
 * the typecheck here rather than producing a record the screen cannot render. Identifiers are
 * UUIDv7-shaped because both editors parse their route parameter with `…Id.safeParse`.
 * ---------------------------------------------------------------------------------------------- */

const TEST_KITCHEN_ID = KitchenId.unsafe('01935f6d-0000-7000-8000-00000000c001');

function productIdentifier(ordinal: number): ProductId {
    return ProductId.unsafe(`01935f6d-0000-7000-8000-0000000d000${String(ordinal)}`);
}

function mealIdentifier(ordinal: number): MealId {
    return MealId.unsafe(`01935f6d-0000-7000-8000-0000000f000${String(ordinal)}`);
}

function meta(overrides: Partial<AdminEntityMeta> = {}): AdminEntityMeta {
    return {
        lockVersion: 1,
        status: 'draft',
        updatedAt: '2026-08-01T09:00:00.000Z',
        updatedByName: 'Rana Haddad',
        ...overrides,
    };
}

function packVariant(
    code: string,
    overrides: Partial<ProductPackVariant> = {},
): ProductPackVariant {
    return {
        code,
        label: { en: code, ar: code },
        netQuantity: 250,
        netUnit: 'g',
        unitsPerPack: 1,
        ...overrides,
    };
}

function channel(name: ChannelAvailability['channel'], isAvailable: boolean): ChannelAvailability {
    return { channel: name, isAvailable, availableFrom: null, availableUntil: null };
}

interface ProductSeed {
    readonly ordinal: number;
    readonly name?: string;
    readonly overrides?: Partial<ProductAdmin>;
}

/** A product carrying more than one pack and at least one channel — the shape both halves need. */
function product({ ordinal, name, overrides = {} }: ProductSeed): ProductAdmin {
    const label = name ?? `Product ${String(ordinal)}`;
    return {
        id: productIdentifier(ordinal),
        meta: meta(),
        name: { en: label, ar: `${label} بالعربية` },
        description: { en: 'A jar of it.', ar: 'برطمان منه.' },
        categoryId: null,
        categoryCode: 'store-cupboard',
        itemType: 'product',
        reference: null,
        kitchenCategory: null,
        kitchenSubcategory: null,
        composition: null,
        kitchenId: TEST_KITCHEN_ID,
        isMarketPriced: false,
        isAssorted: false,
        netContentQuantity: null,
        netContentUnitId: null,
        packVariants: [
            packVariant('JAR', { label: { en: 'Jar', ar: 'برطمان' } }),
            packVariant('TRAY', {
                label: { en: 'Tray', ar: 'صينية' },
                netQuantity: 3000,
                unitsPerPack: 12,
            }),
        ],
        channelAvailability: [channel('b2c', true), channel('b2b', false)],
        recipeId: null,
        dietClassifications: [],
        dataQualityFlags: [],
        imagePlaceholderId: `product-${String(ordinal)}`,
        ...overrides,
    };
}

interface MealSeed {
    readonly ordinal: number;
    readonly name?: string;
    readonly overrides?: Partial<MealAdmin>;
}

/**
 * A saved draft meal: both languages on both fields, and a meal type.
 *
 * Deliberately *not* publishable — `availability` is empty, and the publish gate counts one service
 * day. Most of this suite is about the record rather than the calendar, and the availability tests
 * add their own days from an empty list, so a seeded day here would have to be undone more often
 * than it was wanted. The tests that need the gate cleared use {@link publishableMeal}.
 */
function meal({ ordinal, name, overrides = {} }: MealSeed): MealAdmin {
    const label = name ?? `Meal ${String(ordinal)}`;
    return {
        id: mealIdentifier(ordinal),
        meta: meta(),
        name: { en: label, ar: `${label} بالعربية` },
        description: { en: 'Served warm.', ar: 'يُقدَّم دافئًا.' },
        kitchenCategory: null,
        kitchenSubcategory: null,
        composition: null,
        kitchenId: TEST_KITCHEN_ID,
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
        allergens: [AllergenCode.parse('gluten')],
        channelAvailability: [channel('b2c', true)],
        availability: [],
        imagePlaceholderId: 'placeholder-1',
        marginPercent: 42,
        ...overrides,
    };
}

function productListing(
    read: () => readonly ProductAdmin[],
): (filter?: ProductAdminFilter) => Promise<CursorPage<ProductAdmin>> {
    return async (filter) => {
        const statuses = filter?.statuses;
        const needle = filter?.query?.trim().toLocaleLowerCase() ?? '';
        return page(
            read().filter(
                (row) =>
                    (statuses === undefined || statuses.includes(row.meta.status)) &&
                    (needle === '' ||
                        row.name.en.toLocaleLowerCase().includes(needle) ||
                        row.name.ar.includes(needle)),
            ),
        );
    };
}

/** The recipe picker's vocabulary. Empty is legal — "bought in rather than cooked" is an answer. */
const NO_RECIPES: readonly RecipeAdminSummary[] = [];

/**
 * Somebody who belongs to an organisation and may do nothing in it — the registry's `member` role.
 *
 * This was `organisationOwnerSession`, built from a nine-code `ORGANISATION_OWNER_PERMISSIONS` that
 * happened to lack every catalogue code. An owner holds all forty-three, so the fixture was wrong
 * and the refusal it proved was an accident of the wrongness. `member` is the role that genuinely
 * cannot open a kitchen screen, which is what these tests were always reaching for.
 */
function organisationMemberSession() {
    return testMeResponse({
        memberships: [
            testMembership({
                organisation: testOrganisation({
                    name: 'Cedar Clinic',
                    slug: 'cedar-clinic',
                    type: 'clinic',
                }),
                roles: [
                    {
                        id: RoleId.unsafe('test-0000-role-0002'),
                        key: 'member',
                        name: 'Member',
                    },
                ],
            }),
        ],
        activeContext: testActiveContext({ permissions: MEMBER_PERMISSIONS }),
    });
}

/* ------------------------------------------------------------------------------------------------
 * Pure helpers
 * ---------------------------------------------------------------------------------------------- */

function pack(overrides: Partial<PackDraft>): PackDraft {
    return {
        key: 'a',
        code: 'SINGLE',
        label: { en: 'Single', ar: 'مفردة' },
        netQuantity: '250',
        netUnit: 'g',
        unitsPerPack: '1',
        ...overrides,
    };
}

function day(overrides: Partial<AvailabilityDraft>): AvailabilityDraft {
    return {
        key: 'a',
        date: '2026-08-12',
        isAvailable: true,
        remaining: '',
        orderCutOffAt: '',
        ...overrides,
    };
}

const PACK_MESSAGES = {
    codeRequired: 'code required',
    codeDuplicate: 'code duplicate',
    quantityInvalid: 'quantity invalid',
    unitsInvalid: 'units invalid',
};

const DAY_MESSAGES = {
    dateRequired: 'date required',
    dateDuplicate: 'date duplicate',
    remainingInvalid: 'remaining invalid',
    cutOffInvalid: 'cut-off invalid',
};

describe('catalogue display helpers', () => {
    it('reads a whole count and refuses a fraction of one', () => {
        expect(parseWholeNumber('12')).toBe(12);
        expect(parseWholeNumber('0')).toBe(0);
        expect(parseWholeNumber('')).toBeNull();
        expect(parseWholeNumber('2.5')).toBeNull();
        expect(parseWholeNumber('-1')).toBeNull();
    });

    it('reads a branch-local cut-off and normalises the hour', () => {
        expect(parseClockTime('18:00')).toBe('18:00');
        expect(parseClockTime('9:30')).toBe('09:30');
        expect(parseClockTime('24:00')).toBeNull();
        expect(parseClockTime('18:60')).toBeNull();
        expect(parseClockTime('six')).toBeNull();
    });

    it('calls the first pack the default one, because position is the only ordering there is', () => {
        const packs = product({ ordinal: 1 }).packVariants;
        expect(defaultPackVariant([])).toBeNull();
        expect(defaultPackVariant(packs)?.code).toBe(packs[0]!.code);
        expect(defaultPackVariant(packs)?.code).toBe('JAR');
    });

    it('reports only the channels a record is actually available on', () => {
        expect(
            availableChannels([
                { channel: 'b2c', isAvailable: true },
                { channel: 'b2b', isAvailable: false },
            ]),
        ).toEqual(['b2c']);
    });

    it('refuses a pack with no code, a duplicate code or an impossible measure', () => {
        // Each refusal names the column that has to change, so it is drawn under that field.
        expect(packErrors([pack({ code: '  ' })], PACK_MESSAGES).get('a')).toEqual({
            code: 'code required',
        });

        const duplicates = packErrors(
            [pack({ key: 'a', code: 'TRAY' }), pack({ key: 'b', code: 'tray' })],
            PACK_MESSAGES,
        );
        expect(duplicates.get('a')).toBeUndefined();
        expect(duplicates.get('b')).toEqual({ code: 'code duplicate' });

        expect(packErrors([pack({ netQuantity: '0' })], PACK_MESSAGES).get('a')).toEqual({
            quantity: 'quantity invalid',
        });
        expect(packErrors([pack({ unitsPerPack: '0' })], PACK_MESSAGES).get('a')).toEqual({
            'units-per-pack': 'units invalid',
        });
        // A row wrong in two places says both, each on its own column; the first is the code.
        const twice = packErrors([pack({ code: '', netQuantity: '-1' })], PACK_MESSAGES).get('a');
        expect(twice).toEqual({ code: 'code required', quantity: 'quantity invalid' });
        expect(firstPackErrorColumn(twice ?? {})).toBe('code');
        expect(firstPackErrorColumn({ 'units-per-pack': 'x', quantity: 'y' })).toBe('quantity');
        expect(packErrors([pack({})], PACK_MESSAGES).size).toBe(0);
    });

    it('refuses two answers about one calendar day, and an unparseable count or cut-off', () => {
        expect(availabilityErrors([day({ date: null })], DAY_MESSAGES).get('a')).toBe(
            'date required',
        );

        const duplicates = availabilityErrors([day({ key: 'a' }), day({ key: 'b' })], DAY_MESSAGES);
        expect(duplicates.get('b')).toBe('date duplicate');

        expect(availabilityErrors([day({ remaining: 'lots' })], DAY_MESSAGES).get('a')).toBe(
            'remaining invalid',
        );
        expect(availabilityErrors([day({ orderCutOffAt: 'evening' })], DAY_MESSAGES).get('a')).toBe(
            'cut-off invalid',
        );
        // Blank is `null` on the wire, not zero and not midnight — both are legal.
        expect(availabilityErrors([day({})], DAY_MESSAGES).size).toBe(0);
    });
});

/* ------------------------------------------------------------------------------------------------
 * The product list
 * ---------------------------------------------------------------------------------------------- */

/**
 * The product list is a desk surface, and above `md` the Catalogue draws a record as tracks rather
 * than as the two-line row it falls back to below it (§4.1). The two are different trees with
 * different element counts — the branch is JavaScript, not a class variant — so a column assertion
 * is only meaningful once the window is wide enough to draw columns.
 *
 * `Dimensions.set` rather than a mocked `useBreakpoint`: the branch reads the real window, and a
 * test that stubbed the hook would prove the stub. React Native's Jest default window is 750px,
 * eighteen short of the 768 `md` asks for, which is why this is needed at all. The narrow default
 * is captured up front and put back afterwards, so the editor blocks below keep the phone shape
 * they were written against.
 */
function atDeskWidth() {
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
}

describe('the product list', () => {
    atDeskWidth();

    it('renders skeletons, then the authored rows with their packs, channels and status', async () => {
        const row = product({ ordinal: 1, name: 'Pomegranate molasses' });

        // A visible latency, so the pending frame is deterministically observable rather than a
        // race against a stub that resolves on a microtask.
        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            latencyMs: 40,
            repositories: {
                kitchenAdmin: { listProducts: productListing(() => [row]) },
            },
        });

        await untilVisible('kitchen-products-loading');
        await untilVisible('kitchen-products-table');

        const base = `kitchen-product-${String(row.id)}`;
        expect(screen.getByTestId(`${base}-name`)).toBeTruthy();
        expect(screen.getByTestId(`${base}-category`)).toBeTruthy();
        // The product list had no photograph at all; the imported dishes are product rows, so
        // this is where their photographs appear in the admin.
        expect(
            screen.getByTestId(`kitchen-products-table-row-${String(row.id)}-image`, {
                includeHiddenElements: true,
            }),
        ).toBeTruthy();
        expect(screen.getByTestId(`${base}-packs`)).toBeTruthy();
        // Two packs, because this test authored two.
        expect(row.packVariants).toHaveLength(2);
        expect(screen.getByTestId(`${base}-packs-count`)).toHaveTextContent(/2/);
        // One channel is on and one is off, so the cell is the list rather than its "none" fallback.
        expect(screen.getByTestId(`${base}-channels`)).toBeTruthy();
        expect(screen.queryByTestId(`${base}-channels-none`)).toBeNull();
        expect(screen.getByTestId(`${base}-status`)).toBeTruthy();
        // Updated has left every Catalogue list: when a record last moved is a fact about
        // that record, not about a list, and the View panel still carries it along with who
        // moved it — which the 96px track never had room for.
        expect(screen.queryByTestId(`${base}-updated`)).toBeNull();
    });

    it('draws the same rows as cards', async () => {
        const molasses = product({
            ordinal: 1,
            name: 'Pomegranate molasses',
            overrides: {
                reference: 'RSL-055',
                isMarketPriced: true,
                allergensAssessed: false,
                dataQualityFlags: ['a', 'b'],
            },
        });
        const sumac = product({
            ordinal: 2,
            name: 'Sumac',
            overrides: { packVariants: [], channelAvailability: [] },
        });
        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: { listProducts: productListing(() => [molasses, sumac]) },
            },
        });
        await untilVisible('kitchen-products-table');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-products-layout-cards'));
        });
        await untilVisible('kitchen-products-cards');
        expect(screen.queryByTestId('kitchen-products-table')).toBeNull();

        const card = `kitchen-product-${String(molasses.id)}-card`;
        expect(screen.getByTestId(`${card}-title`)).toHaveTextContent('Pomegranate molasses');
        expect(
            screen.getByTestId(`${card}-reference`, { includeHiddenElements: true }),
        ).toHaveTextContent('RSL-055');
        expect(screen.getByTestId(`${card}-packs`)).toHaveTextContent(/Jar/);
        expect(screen.getByTestId(`${card}-packs-count`)).toHaveTextContent(/2/);
        expect(screen.getByTestId(`${card}-tags`)).toBeTruthy();
        expect(screen.getByTestId(`${card}-not-assessed`)).toBeTruthy();
        expect(screen.getByTestId(`${card}-market-priced`)).toBeTruthy();
        // The count carries its word: a card has no column header to explain a bare number.
        expect(screen.getByTestId(`${card}-data-quality`)).toHaveTextContent(/2 \D+/);

        const bare = `kitchen-product-${String(sumac.id)}-card`;
        expect(screen.getByTestId(`${bare}-channels-none`)).toBeTruthy();
        expect(screen.queryByTestId(`${bare}-packs-count`)).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${card}-open`));
        });
        await untilVisible('kitchen-products-view');
    });

    it('offers View and no Edit to a reader, in the row menu and in the record', async () => {
        const row = product({ ordinal: 1 });

        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSessionWithout('catalogue.manage_organisation'),
            repositories: { kitchenAdmin: { listProducts: productListing(() => [row]) } },
        });
        await untilVisible('kitchen-products-table');

        const base = `kitchen-product-${String(row.id)}`;
        expect(screen.queryByTestId(`${base}-open`)).toBeNull();
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${base}-view`));
        });
        await untilVisible('kitchen-products-view');
        expect(screen.queryByTestId('kitchen-products-view-actions')).toBeNull();
        expect(screen.queryByTestId('kitchen-products-view-edit')).toBeNull();
    });

    it('offers no publish control, because the contract publishes none for a product', async () => {
        const row = product({ ordinal: 1 });

        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listProducts: productListing(() => [row]) } },
        });
        await untilVisible('kitchen-products-table');

        const base = `kitchen-product-${String(row.id)}`;
        expect(screen.getByTestId(`${base}-open`)).toBeTruthy();
        expect(screen.getByTestId(`${base}-archive`)).toBeTruthy();
        expect(screen.queryByTestId(`${base}-publish`)).toBeNull();
    });

    it('opens the Lens bar with its status figures wired to a filter', async () => {
        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listProducts: productListing(() => [
                        product({ ordinal: 1, name: 'Pomegranate molasses' }),
                        product({
                            ordinal: 2,
                            name: 'Tahini',
                            overrides: { meta: meta({ status: 'published' }) },
                        }),
                        product({ ordinal: 3, name: 'Sumac', overrides: { packVariants: [] } }),
                    ]),
                },
            },
        });
        await untilVisible('kitchen-products-table');

        // Three rows, one of them still draft — and one with no pack at all, which is the figure
        // this family gets in the slot the ingredient list spends on Uncosted.
        await untilVisible('kitchen-products-toolbar-figure-draft-value');
        expect(screen.getByTestId('kitchen-products-toolbar-figure-all-value')).toHaveTextContent(
            '3',
        );
        expect(screen.getByTestId('kitchen-products-toolbar-figure-draft-value')).toHaveTextContent(
            '2',
        );
        expect(
            screen.getByTestId('kitchen-products-toolbar-figure-noPack-value'),
        ).toHaveTextContent('1');

        // Draft is a filter, not a read-out: pressing it narrows the list the figure counts.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-products-toolbar-figure-draft'));
        });

        await waitFor(() => {
            expect(screen.getByTestId('kitchen-products-toolbar-result')).toHaveTextContent(
                '2 of 2',
            );
        });
    });

    it('archives a row at the version the list was showing, and says so', async () => {
        const row = product({ ordinal: 1, name: 'Pomegranate molasses' });
        const archived = { ...row, meta: meta({ status: 'retired', lockVersion: 2 }) };

        const { repositories } = await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listProducts: productListing(() => [row]),
                    archiveProduct: async () => archived,
                },
            },
        });
        await untilVisible('kitchen-products-table');

        await act(async () => {
            fireEvent.press(screen.getByTestId(`kitchen-product-${String(row.id)}-archive`));
        });

        await untilVisible('kitchen-products-archive-dialog');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-products-archive-confirm'));
        });

        await untilVisible('kitchen-products-archived-toast');
        // The version the row was rendered at, not one the client invented — an archive based on a
        // stale record is what optimistic locking exists to refuse.
        expect(repositories.kitchenAdmin.archiveProduct).toHaveBeenCalledWith(row.id, {
            lockVersion: row.meta.lockVersion,
        });
    });

    it('reads a record in the View panel without loading the editor', async () => {
        const row = product({ ordinal: 1, name: 'Pomegranate molasses' });

        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            repositories: { kitchenAdmin: { listProducts: productListing(() => [row]) } },
        });
        await untilVisible('kitchen-products-table');

        await act(async () => {
            fireEvent.press(screen.getByTestId(`kitchen-product-${String(row.id)}-view`));
        });

        // Every field is read off the record the list already holds, so no second read is made and
        // nothing routes away from the list.
        await untilVisible('kitchen-products-view-field-defaultPack');
        expect(screen.getByTestId('kitchen-products-view-field-packs')).toHaveTextContent(/2/);
        expect(routerMock.__push).not.toHaveBeenCalled();
    });

    it('answers a search nothing matches with the filtered empty state', async () => {
        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listProducts: productListing(() => [
                        product({ ordinal: 1, name: 'Pomegranate molasses' }),
                        product({ ordinal: 2, name: 'Tahini' }),
                    ]),
                },
            },
        });
        await untilVisible('kitchen-products-table');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-products-toolbar-search-input'),
                'nothing-like-this-exists',
            );
        });

        await untilVisible('kitchen-products-empty');
        expect(screen.getByTestId('kitchen-products-clear')).toBeTruthy();
    });

    it('renders the error state when the listing fails', async () => {
        await renderStubScreen(<ProductsScreen />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listProducts: async () =>
                        throwFailure(apiFailure('server', { message: 'Boom.' })),
                },
            },
        });

        await untilVisible('kitchen-products-error');
    });

    it('refuses a role with no catalogue permission', async () => {
        // No repository overrides at all: the gate refuses before the table can ask for anything, so
        // a screen that fetched here would fail loudly with StubNotConfiguredError.
        await renderStubScreen(<ProductsScreen />, { session: organisationMemberSession() });

        await untilVisible('kitchen-products-forbidden');
        expect(screen.queryByTestId('kitchen-products-table')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The product editor
 * ---------------------------------------------------------------------------------------------- */

describe('creating and editing a product', () => {
    it('creates a draft and lands on its own address', async () => {
        const created = product({ ordinal: 9, name: 'Cold-pressed pomegranate' });

        const { repositories } = await renderStubScreen(<ProductEditScreen product="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    // The category picker's vocabulary is derived from the codes already in use,
                    // so this listing is what makes `store-cupboard` an option at all.
                    listProducts: productListing(() => [
                        product({
                            ordinal: 1,
                            overrides: { categoryId: 'category-store-cupboard' },
                        }),
                    ]),
                    listRecipes: async () => page(NO_RECIPES),
                    createProduct: async () => created,
                },
            },
        });

        await untilVisible('kitchen-product-name-en-input');
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-product-name-en-input'),
                'Cold-pressed pomegranate',
            );
        });
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-product-name-ar-input'),
                'رمّان معصور على البارد',
            );
        });

        // A category is required, and the derived vocabulary is what the picker offers.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-category-trigger'));
        });
        // The dialog opens at once; its options land when the library query resolves. Waiting on
        // the list alone races the 25ms stub latency under a loaded worker pool.
        await untilVisible('kitchen-product-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-category-option-store-cupboard'));
        });

        /*
         * And a pack, because the save gate counts one. A product with no pack is a record no price
         * list can point at and no order line can measure, so the editor refuses it rather than
         * writing a row that every downstream screen would then have to special-case. Packs are
         * the form's second section, on the same page.
         */
        await untilVisible('kitchen-product-packs-add');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-packs-add'));
        });
        const pack = 'kitchen-product-pack-editor-row-pack-1';
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${pack}-code-input`), 'RSL-055');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${pack}-quantity-input`), '0.5');
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                `/kitchen/products/${String(created.id)}`,
            );
        });

        // Exactly this request and nothing else. `CreateProductRequest` carries no status field at
        // all, and the equality is what proves the screen invents none — both halves of the
        // bilingual name travel, because the person typing is responsible for both.
        expect(repositories.kitchenAdmin.createProduct).toHaveBeenCalledWith({
            name: { en: 'Cold-pressed pomegranate', ar: 'رمّان معصور على البارد' },
            description: { en: '', ar: '' },
            categoryCode: 'store-cupboard',
            // The id is what the server files the item under; the code alone was dropped (HA-31).
            categoryId: 'category-store-cupboard',
            itemType: 'product',
            isMarketPriced: false,
            isAssorted: false,
            packVariants: [
                {
                    code: 'RSL-055',
                    label: { en: '', ar: '' },
                    netQuantity: 0.5,
                    netUnit: 'kg',
                    unitsPerPack: 1,
                },
            ],
            // What one sold unit takes off the shelf (PROD1), sent as a cleared pair rather than
            // omitted: a row taken off a weighed shelf has to be able to drop it.
            netContentQuantity: null,
            netContentUnitId: null,
            // A new item charges no TVA until the switch is turned on.
            tvaApplies: false,
        });
    });

    it('takes B2B and B2C on a new item, and writes them once the item exists', async () => {
        const created = product({ ordinal: 9, name: 'Cold-pressed pomegranate' });
        const getItemChannelPrices = jest.fn(async () => ({
            lockVersion: 7,
            b2b: {
                salesChannelId: 'wholesale',
                priceListId: PriceListId.unsafe('trade-usd'),
                currency: 'USD' as const,
                pack: null,
                amountMinor: null,
            },
            b2c: null,
        }));

        const { repositories } = await renderStubScreen(<ProductEditScreen product="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listProducts: productListing(() => [
                        product({
                            ordinal: 1,
                            overrides: { categoryId: 'category-store-cupboard' },
                        }),
                    ]),
                    listRecipes: async () => page(NO_RECIPES),
                    createProduct: async () => created,
                    getItemChannelPrices,
                    setItemChannelPrices: async () => await getItemChannelPrices(),
                },
            },
        });

        await untilVisible('kitchen-product-name-en-input');
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-product-name-en-input'),
                'Cold-pressed pomegranate',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-category-trigger'));
        });
        await untilVisible('kitchen-product-category-option-store-cupboard');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-category-option-store-cupboard'));
        });
        await untilVisible('kitchen-product-packs-add');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-packs-add'));
        });
        const pack = 'kitchen-product-pack-editor-row-pack-1';
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${pack}-code-input`), 'RSL-055');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${pack}-quantity-input`), '0.5');
        });

        // The section is on the new form, as a card, with no Save of its own.
        await untilVisible('kitchen-channel-prices-b2b-weight-input');
        expect(screen.queryByTestId('kitchen-channel-prices-save')).toBeNull();
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-channel-prices-b2b-weight-input'),
                '1',
            );
        });
        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-channel-prices-b2b-price-input'),
                '12',
            );
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.setItemChannelPrices).toHaveBeenCalledWith(
                created.id,
                { lockVersion: 7, b2b: { quantity: 1, unit: 'kg', amountMinor: 1200 } },
            );
        });
        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith(
                `/kitchen/products/${String(created.id)}`,
            );
        });
    });

    it('adds a pack, undoes a removal to its own position, and refuses a duplicate code', async () => {
        const stored = product({ ordinal: 1, name: 'Pomegranate molasses' });
        const first = stored.packVariants[0]!;
        const second = stored.packVariants[1]!;

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                    },
                },
            },
        );
        await untilVisible('kitchen-product-packs-add');

        const firstRow = `kitchen-product-pack-editor-row-seed-0-${first.code}`;
        const secondRow = `kitchen-product-pack-editor-row-seed-1-${second.code}`;

        /*
         * Position is the only ordering a pack list has — the first row is the default pack — so
         * "to its own position" is read off the codes in document order rather than a badge. The
         * editor draws no default marker now that the rows are a table under one header; the order
         * is the statement, and it is what the request is built from.
         */
        const packCodes = () =>
            screen
                .getAllByTestId(/^kitchen-product-pack-editor-row-.+-code-input$/)
                .map((node) => String(node.props.value));

        expect(packCodes()).toEqual([first.code, second.code]);

        // Remove the first pack; undo puts it back at the head, not on the end.
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${firstRow}-remove`));
        });
        expect(screen.queryByTestId(firstRow)).toBeNull();
        expect(packCodes()).toEqual([second.code]);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-pack-editor-removed-bar-undo'));
        });
        await untilVisible(firstRow);
        expect(packCodes()).toEqual([first.code, second.code]);

        // A duplicate code is refused on the offending row and blocks the save, because a price
        // list points at a pack by its code and two of them make the reference ambiguous. It is
        // named at once — it was typed, not left blank — and Save answers by naming it again
        // rather than writing.
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${secondRow}-code-input`), first.code);
        });
        await withDeskWidth(async () => {
            await untilVisible('kitchen-product-issues-errors-packs');
            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
            });
            expect(screen.getByTestId('kitchen-product-issues-errors-packs')).toBeTruthy();
        });
        expect(repositories.kitchenAdmin.updateProduct).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-packs-add'));
        });
        expect(screen.getByTestId('kitchen-product-pack-editor-row-pack-1')).toBeTruthy();
    });

    it('saves a new pack through the record write, and the editor reads it back', async () => {
        let stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        // The server's rule, stated once: an accepted write answers with the record
                        // at its *next* version.
                        updateProduct: async (_id, request) => {
                            stored = {
                                ...stored,
                                ...(request.name === undefined ? {} : { name: request.name }),
                                ...(request.packVariants === undefined
                                    ? {}
                                    : { packVariants: request.packVariants }),
                                meta: meta({ lockVersion: request.lockVersion + 1 }),
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-product-packs-add');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-packs-add'));
        });
        const added = 'kitchen-product-pack-editor-row-pack-1';
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-code-input`), 'CASE24');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-quantity-input`), '6000');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-units-per-pack-input`), '24');
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        // The whole pack list travels with the record write — packs are a *field* on
        // `UpdateProductRequest`, not a sub-resource — at the version the editor opened with.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateProduct).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({
                    lockVersion: 1,
                    packVariants: expect.arrayContaining([
                        expect.objectContaining({ code: 'CASE24', unitsPerPack: 24 }),
                    ]),
                }),
            );
        });

        // …and the editor rehydrates from the answer: the saved pack comes back as a seeded row
        // rather than staying the unsaved one it was typed into.
        await untilVisible('kitchen-product-pack-editor-row-seed-2-CASE24');
        expect(screen.queryByTestId('kitchen-product-editor-screen-dirty')).toBeNull();
    });

    /**
     * A pack code is the identity a price list points at, and the code is what the server matches a
     * submitted pack to its stored row by. The editor used to upper-case every code on the way out,
     * which on a catalogue whose codes are `1-kg` renamed all of them: the stored row counted as
     * absent from the submission and was archived, a new `1-KG` was inserted beside it, and every
     * price that quoted the old one was left pointing at a withdrawn pack.
     */
    it('submits each pack under the code it is stored with, case and all', async () => {
        const stored = product({
            ordinal: 1,
            name: 'Marinated chicken breast',
            overrides: {
                packVariants: [packVariant('1-kg', { label: { en: '1 Kg', ar: '1 Kg' } })],
            },
        });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        updateProduct: async () => stored,
                    },
                },
            },
        );
        await untilVisible('kitchen-product-packs-add');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-packs-add'));
        });
        const added = 'kitchen-product-pack-editor-row-pack-1';
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-code-input`), 'case-24');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-quantity-input`), '6000');
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateProduct).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({
                    packVariants: [
                        expect.objectContaining({ code: '1-kg' }),
                        expect.objectContaining({ code: 'case-24' }),
                    ],
                }),
            );
        });
    });

    it('flags a wrong pack quantity on the quantity cell, never on the code', async () => {
        const stored = product({ ordinal: 1 });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        updateProduct: async () => stored,
                    },
                },
            },
        );
        await untilVisible('kitchen-product-packs-add');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-packs-add'));
        });
        const added = 'kitchen-product-pack-editor-row-pack-1';
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-code-input`), 'CASE24');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-quantity-input`), '0');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-units-per-pack-input`), '0');
        });

        expect(screen.getByTestId(`${added}-quantity-error`)).toHaveTextContent(
            'Net quantity must be a number greater than zero.',
        );
        expect(screen.getByTestId(`${added}-units-per-pack-error`)).toHaveTextContent(
            'Units per pack must be a whole number of at least one.',
        );
        expect(screen.queryByTestId(`${added}-code-error`)).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });
        expect(repositories.kitchenAdmin.updateProduct).not.toHaveBeenCalled();
    });

    it('offers only the channels the organisation can sell on (HA-33)', async () => {
        const stored = product({
            ordinal: 1,
            overrides: {
                channelAvailability: [
                    {
                        channel: 'corporate',
                        isAvailable: true,
                        availableFrom: null,
                        availableUntil: null,
                    },
                ],
            },
        });

        await renderStubScreen(<ProductEditScreen product={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getProduct: async () => stored,
                    listProducts: productListing(() => [stored]),
                    listRecipes: async () => page(NO_RECIPES),
                    listSellableChannels: async () => ['b2c', 'pos'],
                },
            },
        });
        await untilVisible('kitchen-product-channel-editor-b2c');

        expect(screen.getByTestId('kitchen-product-channel-editor-pos')).toBeTruthy();
        // A tick on a channel with no row was thrown away on save, so it is not offered…
        expect(screen.queryByTestId('kitchen-product-channel-editor-delivery')).toBeNull();
        // …but one the record is already on stays drawn, so nothing stored is hidden.
        expect(screen.getByTestId('kitchen-product-channel-editor-corporate')).toBeTruthy();
    });

    it('persists a channel toggle through its own contract method', async () => {
        let stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        setProductChannelAvailability: async (_id, request) => {
                            stored = {
                                ...stored,
                                channelAvailability: request.availability,
                                meta: meta({ lockVersion: request.lockVersion + 1 }),
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-product-channel-editor');

        // Every channel is a row, including the ones this product is not sold through.
        expect(screen.getByTestId('kitchen-product-channel-editor-pos')).toBeTruthy();
        expect(availableChannels(stored.channelAvailability)).not.toContain('pos');

        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-product-channel-editor-pos-toggle-control'),
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        // Its own contract method, its own audit entry: a route to market is a commercial act, not
        // a rename. The one Save writes only what changed, so the toggle lands through
        // `setProductChannelAvailability` alone.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.setProductChannelAvailability).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({
                    lockVersion: 1,
                    availability: expect.arrayContaining([
                        expect.objectContaining({ channel: 'pos', isAvailable: true }),
                    ]),
                }),
            );
        });
        expect(repositories.kitchenAdmin.updateProduct).not.toHaveBeenCalled();
        await untilVisible('kitchen-product-channels-saved-toast');
        expect(availableChannels(stored.channelAvailability)).toContain('pos');
    });

    it('writes a renamed record and a channel toggle in one save, rebasing the lock version', async () => {
        let stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        updateProduct: async (_id, request) => {
                            stored = {
                                ...stored,
                                ...(request.name === undefined ? {} : { name: request.name }),
                                meta: meta({ lockVersion: request.lockVersion + 1 }),
                            };
                            return stored;
                        },
                        setProductChannelAvailability: async (_id, request) => {
                            stored = {
                                ...stored,
                                channelAvailability: request.availability,
                                meta: meta({ lockVersion: request.lockVersion + 1 }),
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-product-channel-editor');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-product-name-en-input'),
                'Pomegranate molasses, thick',
            );
        });
        await act(async () => {
            fireEvent.press(
                screen.getByTestId('kitchen-product-channel-editor-pos-toggle-control'),
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        // The record first, at the version the editor opened on; then the channels, at the version
        // the record's answer carries — a second write at the first version would be refused.
        await untilVisible('kitchen-product-saved-toast');
        expect(repositories.kitchenAdmin.updateProduct).toHaveBeenCalledWith(
            stored.id,
            expect.objectContaining({ lockVersion: 1 }),
        );
        expect(repositories.kitchenAdmin.setProductChannelAvailability).toHaveBeenCalledWith(
            stored.id,
            expect.objectContaining({ lockVersion: 2 }),
        );
        expect(stored.meta.lockVersion).toBe(3);
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-product-editor-screen-dirty')).toBeNull();
        });
    });

    it('names every required field once Save is pressed on an empty form', async () => {
        const { repositories } = await renderStubScreen(<ProductEditScreen product="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    listProducts: productListing(() => [product({ ordinal: 1 })]),
                    listRecipes: async () => page(NO_RECIPES),
                },
            },
        });
        await untilVisible('kitchen-product-name-en-input');

        await withDeskWidth(async () => {
            // Nothing is flagged before anyone has typed — a page of red on arrival is not help.
            expect(screen.queryByTestId('kitchen-product-issues-errors-name')).toBeNull();

            await act(async () => {
                fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
            });

            // One chip per required field, beside its section.
            await untilVisible('kitchen-product-issues-errors-name');
            for (const key of ['name', 'category', 'packs']) {
                expect(screen.getByTestId(`kitchen-product-issues-errors-${key}`)).toBeTruthy();
            }
        });
        expect(screen.getByTestId('kitchen-product-packs-required')).toBeTruthy();
        expect(repositories.kitchenAdmin.createProduct).not.toHaveBeenCalled();
    });

    it('puts a refusal on the fields the server named and names them in the tray (BUG-06)', async () => {
        const stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        await renderStubScreen(<ProductEditScreen product={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getProduct: async () => stored,
                    listProducts: productListing(() => [stored]),
                    listRecipes: async () => page(NO_RECIPES),
                    updateProduct: async () =>
                        throwFailure(
                            validationFailure({
                                name_ar: [
                                    'The Arabic name may not be greater than 255 characters.',
                                ],
                                'variants.0.pack.pack_quantity': [
                                    'The pack quantity must be greater than 0.',
                                ],
                            }),
                        ),
                },
            },
        });
        await untilVisible('kitchen-product-name-en-input');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-product-name-en-input'),
                'Pomegranate molasses, thick',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        await untilVisible('kitchen-product-name-ar-error');
        expect(screen.getByTestId('kitchen-product-name-ar-error')).toHaveTextContent(
            'The Arabic name may not be greater than 255 characters.',
        );
        // The first pack's quantity cell, not its code.
        expect(
            screen.getAllByTestId(/^kitchen-product-pack-editor-row-.*-quantity-error$/)[0],
        ).toHaveTextContent('The pack quantity must be greater than 0.');
        await withDeskWidth(async () => {
            const group = screen.getByTestId('kitchen-product-issues-errors');
            expect(group).toHaveTextContent(/Item \(AR\)/);
            expect(group).toHaveTextContent(/Net quantity/);
            // Every refusal was placed, so the generic card has nothing left to say.
            expect(screen.queryByTestId('kitchen-product-save-error')).toBeNull();
        });
    });

    it('publishes through the generic item endpoint, and the button waits for the gate', async () => {
        /*
         * The gap this closes: `POST /catalogue/items/{item}/publish` was never meal-specific, but
         * only `publishMeal` called it, so 55 imported resale rows sat in draft with no in-app way
         * out. What is asserted here is the two halves of that — the call reaches the contract with
         * the record's lock version, and the control refuses before it while the record cannot pass
         * the gate it draws.
         */
        let stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        publishProduct: async (_id, request) => {
                            stored = {
                                ...stored,
                                meta: meta({
                                    status: 'published',
                                    lockVersion: request.lockVersion + 1,
                                }),
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-product-publish');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-publish'));
        });
        await untilVisible('kitchen-product-publish-dialog');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-publish-confirm'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.publishProduct).toHaveBeenCalledWith(stored.id, {
                lockVersion: 1,
            });
        });
        // The toast is what says the write *settled* — `toHaveBeenCalledWith` only says it started,
        // and the stub answers behind a latency, so asserting the record here would read the draft.
        await untilVisible('kitchen-product-published-toast');
        expect(stored.meta.status).toBe('published');
        // And it stops offering to do it again.
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-product-publish')).toBeNull();
        });
    });

    it('refuses to publish while an edit is unsaved, because publish sends a lock version', async () => {
        /*
         * Publication publishes what the *server* holds. A screen that let somebody type a new name
         * and press Publish would put the old one on the public page and say it had worked.
         */
        const stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                    },
                },
            },
        );
        await untilVisible('kitchen-product-publish');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-product-name-en-input'),
                'Pomegranate molasses, thick',
            );
        });

        // Asserted as behaviour rather than as a `disabled` prop: what matters is that the act
        // cannot be started, not which attribute stops it.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-publish'));
        });
        expect(screen.queryByTestId('kitchen-product-publish-dialog')).toBeNull();
        expect(repositories.kitchenAdmin.publishProduct).not.toHaveBeenCalled();
    });

    it('archives behind a confirmation that says nothing is deleted', async () => {
        let stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        archiveProduct: async (_id, request) => {
                            stored = {
                                ...stored,
                                meta: meta({
                                    status: 'retired',
                                    lockVersion: request.lockVersion + 1,
                                }),
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-product-archive');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-archive'));
        });
        await untilVisible('kitchen-product-archive-dialog');
        expect(screen.getByTestId('kitchen-product-archive-consequence')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-archive-confirm'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.archiveProduct).toHaveBeenCalledWith(stored.id, {
                lockVersion: 1,
            });
        });
        // Nothing is deleted: the record comes back retired, and the editor's status says so.
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-product-editor-screen-status')).toHaveTextContent(
                /Archived/,
            );
        });
        expect(stored.meta.status).toBe('retired');
    });

    it('offers reload-or-keep when somebody else has moved the product on', async () => {
        let stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        const { repositories } = await renderStubScreen(
            <ProductEditScreen product={String(stored.id)} />,
            {
                session: kitchenManagerSession(),
                repositories: {
                    kitchenAdmin: {
                        getProduct: async () => stored,
                        listProducts: productListing(() => [stored]),
                        listRecipes: async () => page(NO_RECIPES),
                        updateProduct: async (_id, request) => {
                            if (request.lockVersion !== stored.meta.lockVersion) {
                                throwFailure(
                                    conflictFailure({
                                        currentLockVersion: stored.meta.lockVersion,
                                    }),
                                );
                            }
                            stored = {
                                ...stored,
                                ...(request.name === undefined ? {} : { name: request.name }),
                                meta: meta({ lockVersion: request.lockVersion + 1 }),
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-product-name-en-input');

        // Somebody else saves the same product. The editor is now holding a superseded version —
        // exactly the state `If-Match` exists to detect.
        stored = {
            ...stored,
            description: { en: 'Changed by the other tab.', ar: 'غُيّر من التبويب الآخر.' },
            meta: meta({ lockVersion: 2 }),
        };

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-product-name-en-input'), 'My version');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-save'));
        });

        await untilVisible('kitchen-product-editor-screen-conflict-dialog');

        // One attempt, refused, and the other tab's write stands.
        expect(repositories.kitchenAdmin.updateProduct).toHaveBeenCalledTimes(1);
        expect(stored.name.en).toBe('Pomegranate molasses');
        expect(stored.description.en).toBe('Changed by the other tab.');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-conflict-reload'));
        });
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-product-name-en-input').props.value).toBe(
                'Pomegranate molasses',
            );
        });
    });

    it('asks before throwing away an unsaved pack', async () => {
        const stored = product({ ordinal: 1, name: 'Pomegranate molasses' });

        await renderStubScreen(<ProductEditScreen product={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getProduct: async () => stored,
                    listProducts: productListing(() => [stored]),
                    listRecipes: async () => page(NO_RECIPES),
                },
            },
        });
        await untilVisible('kitchen-product-packs-add');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-packs-add'));
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-back'));
        });

        await untilVisible('kitchen-product-editor-screen-unsaved-dialog');
        expect(routerMock.__replace).not.toHaveBeenCalledWith('/kitchen/products');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-product-editor-screen-unsaved-discard'));
        });
        // Back steps out of the editor; with no history under it, it lands on the list.
        await waitFor(() => {
            expect(routerMock.__replace).toHaveBeenCalledWith('/kitchen/products');
        });
    });
});

describe('the last purchase on a resale item', () => {
    /** The shelf that *is* the product — linked by catalogue item, as a resold product's is. */
    function resaleShelf(productId: ProductId) {
        return {
            id: 'stock-item-7' as never,
            code: 'ITEM-7',
            nameEn: 'Shelf',
            unitCode: 'pc',
            ingredientId: 'ingredient-7' as never,
            catalogueItemId: String(productId),
            backing: 'product' as const,
            isStocked: true,
            hasHistory: true,
            tvaApplies: false,
        };
    }

    function productReads(stored: ProductAdmin) {
        return {
            getProduct: async () => stored,
            listProducts: productListing(() => [stored]),
            listRecipes: async () => page(NO_RECIPES),
        };
    }

    it('shows what was last paid, per unit, and offers nothing to type into', async () => {
        const stored = product({ ordinal: 7, name: 'Seven Up' });

        await renderStubScreen(<ProductEditScreen product={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: productReads(stored),
                kitchenOps: {
                    listStockItems: async () => [resaleShelf(stored.id)],
                    listItemLatestPurchases: async (ids) =>
                        ids.map((stockItemId) => ({
                            stockItemId,
                            goodsReceiptId: 'receipt-1' as never,
                            documentRef: null,
                            receivedAt: '2026-10-14T09:00:00Z' as never,
                            quantity: '24',
                            unitId: null,
                            unitCode: 'pc',
                            unitPriceAmount: '0.450000',
                            costCurrencyCode: 'USD',
                            supplier: { id: 'supplier-1' as never, code: 'S-1', nameEn: 'Fizz Co' },
                        })),
                },
            },
        });

        await waitFor(() => {
            expect(screen.getByTestId('kitchen-product-unit-price-input').props.value).toBe('0.45');
        });
        expect(screen.getByTestId('kitchen-product-unit-price-input').props.editable).toBe(false);
        expect(
            screen.getByTestId('kitchen-product-unit-price-unit', { includeHiddenElements: true }),
        ).toHaveTextContent('USD / Pc');
    });

    it('says "Never bought" when nothing has been received for it', async () => {
        const stored = product({ ordinal: 7, name: 'Seven Up' });

        await renderStubScreen(<ProductEditScreen product={String(stored.id)} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: productReads(stored),
                kitchenOps: {
                    listStockItems: async () => [resaleShelf(stored.id)],
                    listItemLatestPurchases: async () => [],
                },
            },
        });

        await waitFor(() => {
            expect(screen.getByTestId('kitchen-product-unit-price-input').props.placeholder).toBe(
                'Never bought',
            );
        });
        expect(screen.getByTestId('kitchen-product-unit-price-input').props.value).toBe('');
    });

    it('is not there for a member who may not see costs', async () => {
        const stored = product({ ordinal: 7, name: 'Seven Up' });
        const listStockItems = jest.fn(async () => [resaleShelf(stored.id)]);

        await renderStubScreen(<ProductEditScreen product={String(stored.id)} />, {
            session: kitchenManagerSession({
                activeContext: testActiveContext({
                    permissions: KITCHEN_MANAGER_PERMISSIONS.filter(
                        (code) => code !== 'inventory.view_costs_organisation',
                    ),
                }),
            }),
            repositories: {
                kitchenAdmin: productReads(stored),
                kitchenOps: { listStockItems },
            },
        });
        await untilVisible('kitchen-product-sale');

        expect(screen.queryByTestId('kitchen-product-unit-price')).toBeNull();
        expect(listStockItems).not.toHaveBeenCalled();
    });

    it('is not there on a new item', async () => {
        const stored = product({ ordinal: 7, name: 'Seven Up' });
        const listStockItems = jest.fn(async () => [resaleShelf(stored.id)]);

        await renderStubScreen(<ProductEditScreen product="new" />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: productReads(stored),
                kitchenOps: { listStockItems },
            },
        });
        await untilVisible('kitchen-product-sale');

        expect(screen.queryByTestId('kitchen-product-unit-price')).toBeNull();
        expect(listStockItems).not.toHaveBeenCalled();
    });
});

/* ------------------------------------------------------------------------------------------------
 * The meal editor
 * ---------------------------------------------------------------------------------------------- */

describe('editing a meal', () => {
    it('saves both halves of a bilingual name and a changed portion', async () => {
        let stored = meal({ ordinal: 1, name: 'Freekeh bowl' });

        const { repositories } = await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                    updateMeal: async (_id, request) => {
                        stored = {
                            ...stored,
                            ...(request.name === undefined ? {} : { name: request.name }),
                            ...(request.portionFactor === undefined
                                ? {}
                                : { portionFactor: request.portionFactor }),
                            meta: meta({ lockVersion: request.lockVersion + 1 }),
                        };
                        return stored;
                    },
                },
            },
        });
        await untilVisible('kitchen-meal-name-en-input');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-meal-name-en-input'),
                'Freekeh bowl, larger',
            );
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-meal-portion-input'), '1.5');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-editor-screen-save'));
        });

        // The Arabic half travels untouched beside the changed English one: a form that dropped the
        // language it was not editing would make the record unpublishable without saying so.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateMeal).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({
                    lockVersion: 1,
                    name: { en: 'Freekeh bowl, larger', ar: 'Freekeh bowl بالعربية' },
                    portionFactor: 1.5,
                }),
            );
        });
        // …and the write really landed: the record the next read answers with carries both.
        await waitFor(() => {
            expect(stored.name.en).toBe('Freekeh bowl, larger');
        });
        expect(stored.portionFactor).toBe(1.5);
    });

    it('warns about a free-from tag a choice the dish offers contradicts', async () => {
        const stored = meal({ ordinal: 1, overrides: { dietClassifications: ['nut_free'] } });

        await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                },
                orderDesk: {
                    listDishOptions: async () => [
                        {
                            id: 'option-1',
                            kind: 'choice',
                            groupEn: 'Sauce',
                            groupAr: 'صلصة',
                            nameEn: 'Satay',
                            nameAr: 'ساتاي',
                            recipeId: 'recipe-satay',
                            allergens: [{ code: 'peanut', containment: 'contains' }],
                        },
                    ],
                },
            },
        });

        await untilVisible('kitchen-meal-name-en-input');

        // The dish's own label is clean; the server would refuse the tag, so the card says so.
        await withDeskWidth(async () => {
            await untilVisible('kitchen-meal-diet-clash-nut_free');
        });
    });

    it('refuses a portion of nothing rather than dividing by it', async () => {
        const stored = meal({ ordinal: 1 });

        const { repositories } = await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                },
            },
        });
        await untilVisible('kitchen-meal-portion-input');

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-meal-portion-input'), '0');
        });

        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-meal-editor-screen-save').props.accessibilityState
                    ?.disabled,
            ).toBe(true);
        });
        // Refused in front of the request, not behind it: `updateMeal` is never reached, because a
        // portion of nothing is a division the margin would have to perform.
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-editor-screen-save'));
        });
        expect(repositories.kitchenAdmin.updateMeal).not.toHaveBeenCalled();
    });

    it('writes a day of availability by its calendar date, and reads it back', async () => {
        let stored = meal({ ordinal: 1, name: 'Freekeh bowl' });

        const { repositories } = await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                    setMealAvailability: async (_id, request) => {
                        stored = {
                            ...stored,
                            availability: request.days,
                            meta: meta({ lockVersion: request.lockVersion + 1 }),
                        };
                        return stored;
                    },
                },
            },
        });
        await untilVisible('kitchen-meal-availability-add');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-availability-add'));
        });

        const row = 'kitchen-meal-availability-editor-row-day-1';
        await untilVisible(row);

        // The date field is the design system's, so the value is set through its own onChange.
        await act(async () => {
            fireEvent(screen.getByTestId(`${row}-date`), 'onChange', '2026-09-01');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-remaining-input`), '40');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-cutoff-input`), '18:00');
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-availability-save'));
        });

        // Keyed by the calendar date, with the branch-local cut-off as wall-clock text — no
        // recurrence rule the contract cannot store, and no timestamp with this browser's offset
        // baked into it.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.setMealAvailability).toHaveBeenCalledWith(stored.id, {
                lockVersion: 1,
                days: [
                    {
                        date: '2026-09-01',
                        isAvailable: true,
                        remaining: 40,
                        orderCutOffAt: '18:00',
                    },
                ],
            });
        });

        // …and it is read back from the record the write answered with, as a seeded row.
        await untilVisible('kitchen-meal-availability-editor-row-seed-0-2026-09-01');
    });

    it('leaves prices and margins to the recipe’s Packs & prices tab', async () => {
        /*
         * The margin rail and the B2B/B2C block used to sit on this listing. A margin is per pack
         * and per place now, read off the recipe's Packs & prices tab and its Costing table, so the
         * listing draws neither — and never a single item-wide figure that could disagree with them.
         */
        const stored = meal({ ordinal: 1, name: 'Freekeh bowl' });

        await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                },
            },
        });
        await untilVisible('kitchen-meal-summary');

        expect(screen.queryByTestId('kitchen-meal-confidential')).toBeNull();
        expect(screen.queryByTestId('kitchen-meal-margin')).toBeNull();
        expect(screen.queryByTestId('kitchen-meal-margin-unknown')).toBeNull();
        expect(screen.queryByTestId('kitchen-channel-prices')).toBeNull();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Publication
 * ---------------------------------------------------------------------------------------------- */

/**
 * A meal the publish gate lets through.
 *
 * `meal()` is deliberately left with no service days — most of this suite is about the record, not
 * the calendar — but publication now blocks on one, for the reason the gate states: a meal nobody
 * can order on any date is a listing that reads as broken the moment a shopper opens it. These
 * tests are about what happens *after* the gate, so they clear it here rather than re-asserting it
 * in five places.
 */
function publishableMeal(seed: MealSeed): MealAdmin {
    return meal({
        ...seed,
        overrides: {
            availability: [
                { date: '2026-09-01', isAvailable: true, remaining: null, orderCutOffAt: null },
            ],
            ...seed.overrides,
        },
    });
}

describe('publishing a meal', () => {
    it('claims public visibility only once the server has answered published', async () => {
        let stored = publishableMeal({ ordinal: 3, name: 'Charred aubergine bowl' });

        const { repositories } = await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                    publishMeal: async (_id, request) => {
                        stored = {
                            ...stored,
                            meta: meta({
                                status: 'published',
                                lockVersion: request.lockVersion + 1,
                            }),
                        };
                        return stored;
                    },
                },
            },
        });

        await untilVisible('kitchen-meal-publish');
        // A draft claims nothing: no published banner, and no route to a public page that does not
        // exist yet. That is the state publication changes.
        expect(screen.queryByTestId('kitchen-meal-published')).toBeNull();
        expect(screen.queryByTestId('kitchen-meal-view-public')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-publish'));
        });

        await untilVisible('kitchen-meal-publish-dialog');
        // The dialog states the consequence and the label before it asks.
        expect(screen.getByTestId('kitchen-meal-publish-consequence')).toBeTruthy();
        expect(screen.getByTestId('kitchen-meal-publish-allergens')).toBeTruthy();
        expect(screen.getByTestId('kitchen-meal-publish-allergen-gluten')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-publish-confirm'));
        });

        // Published at the version the editor was holding — a distinct lifecycle method, never a
        // status field on an update request.
        await waitFor(() => {
            expect(repositories.kitchenAdmin.publishMeal).toHaveBeenCalledWith(stored.id, {
                lockVersion: 1,
            });
        });
        expect(repositories.kitchenAdmin.updateMeal).not.toHaveBeenCalled();

        // …and only now does the editor offer the way to go and look at it.
        await untilVisible('kitchen-meal-view-public');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-view-public'));
        });
        await waitFor(() => {
            expect(routerMock.__push).toHaveBeenCalledWith(`/meals/${String(stored.id)}`);
        });
    });

    /**
     * The gate lists what a person can fix, and nothing they cannot.
     *
     * `MealAdmin.mealTypes` is empty for every meal this API can answer with — no column on
     * `catalogue_items` records whether a dish is a breakfast or a dinner, and the marketplace names
     * `meal_types` among the filters it accepts and cannot honour. A blocker on it was therefore a
     * reason nobody could clear, and it left the confirm button of every publish dialog in the
     * workspace permanently disabled.
     */
    it('does not withhold publication over a meal type this contract cannot store', async () => {
        let stored = publishableMeal({
            ordinal: 7,
            name: 'Bought-in bowl',
            overrides: { mealTypes: [] },
        });

        const { repositories } = await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                    publishMeal: async (_id, request) => {
                        stored = {
                            ...stored,
                            meta: meta({
                                status: 'published',
                                lockVersion: request.lockVersion + 1,
                            }),
                        };
                        return stored;
                    },
                },
            },
        });

        await untilVisible('kitchen-meal-publish');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-publish'));
        });
        await untilVisible('kitchen-meal-publish-dialog');

        expect(screen.queryByTestId('kitchen-meal-publish-blocked')).toBeNull();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-publish-confirm'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.publishMeal).toHaveBeenCalledWith(stored.id, {
                lockVersion: 1,
            });
        });
        await untilVisible('kitchen-meal-view-public');
    });

    it('gives a new meal no allergen label it did not earn', async () => {
        // A meal with no recipe version behind it has nothing to derive a label from, and
        // `MealAdmin.allergens` is frozen at publication from that version. Inheriting a label from
        // anywhere else would publish a food-safety claim nobody made about this dish — so the
        // dialog that is about to make it public says plainly that there is none.
        const stored = publishableMeal({
            ordinal: 4,
            name: 'Plain rice',
            overrides: { allergens: [], recipeId: null, recipeVersionId: null },
        });

        await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                },
            },
        });

        await untilVisible('kitchen-meal-allergens-none');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-publish'));
        });
        await untilVisible('kitchen-meal-publish-dialog');

        expect(screen.getByTestId('kitchen-meal-publish-allergens-none')).toBeTruthy();
        expect(screen.queryByTestId('kitchen-meal-publish-allergen-gluten')).toBeNull();
    });

    /**
     * The quarantine refusal, driven from the repository.
     *
     * What is genuinely this screen's job is rendering the server's structural refusal as a
     * quarantine rather than as a generic error, and leaving the meal unpublished. That is what a
     * `validation.failed` on `status` produces, and that is what is asserted here.
     */
    it('renders a refusal on `status` as a quarantine, and the meal stays unpublished', async () => {
        const stored = publishableMeal({ ordinal: 5, name: 'Contested tabbouleh' });

        await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                    publishMeal: async () =>
                        throwFailure(
                            validationFailure({
                                status: [
                                    'This meal is quarantined for review because its allergen ' +
                                        'information contradicts a published recipe.',
                                ],
                            }),
                        ),
                },
            },
        });

        await untilVisible('kitchen-meal-publish');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-publish'));
        });
        await untilVisible('kitchen-meal-publish-dialog');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-publish-confirm'));
        });

        // A quarantine, not a red apology: the refusal is a fact about the record.
        await untilVisible('kitchen-meal-publish-refused-quarantine');
        expect(screen.queryByTestId('kitchen-meal-publish-failed')).toBeNull();

        // …and nothing about the record changed: it still offers publish, and claims no public page.
        expect(screen.getByTestId('kitchen-meal-editor-screen-status')).toHaveTextContent(/Draft/);
        expect(screen.queryByTestId('kitchen-meal-view-public')).toBeNull();
    });

    it('withdraws a published meal, and the editor stops claiming it is public', async () => {
        let stored = meal({
            ordinal: 6,
            name: 'Freekeh bowl',
            overrides: { meta: meta({ status: 'published', lockVersion: 4 }) },
        });

        const { repositories } = await renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                    retireMeal: async (_id, request) => {
                        stored = {
                            ...stored,
                            meta: meta({
                                status: 'retired',
                                lockVersion: request.lockVersion + 1,
                            }),
                        };
                        return stored;
                    },
                },
            },
        });
        await untilVisible('kitchen-meal-retire');
        expect(screen.getByTestId('kitchen-meal-view-public')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-retire'));
        });
        await untilVisible('kitchen-meal-retire-dialog');
        expect(screen.getByTestId('kitchen-meal-retire-consequence')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-retire-confirm'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.retireMeal).toHaveBeenCalledWith(stored.id, {
                lockVersion: 4,
            });
        });

        // Retiring *is* the archive: nothing is deleted, the record comes back retired, and the
        // editor drops the claim that a customer can see it.
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-meal-editor-screen-status')).toHaveTextContent(
                /Archived/,
            );
        });
        await waitFor(() => {
            expect(screen.queryByTestId('kitchen-meal-view-public')).toBeNull();
        });
    });
});

describe('converting a meal to sell from finished stock', () => {
    /*
     * The chain the server checks, on the one screen a kitchen manager can reach it from.
     *
     * Before this, `production_mode` and a meal's `ingredient_id` were settable from no screen at
     * all — so the finished-stock flag would have been a control most meals could not legally use,
     * refused for reasons pointing at fields nobody could edit. These tests are about the walk:
     * disabled with the reason, then the two preconditions, then the toggle, then the save.
     */
    const SALAD_INGREDIENT = '019ffc6a-68d2-70d1-9f6c-6ddc160642c1';
    const KILOGRAM = '019ffc6a-68d2-70d1-9f6c-6ddc160642c2';
    const GRAM = '019ffc6a-68d2-70d1-9f6c-6ddc160642c3';

    const producedIngredient = (unit: MeasureUnit = 'kg'): IngredientAdmin =>
        ({
            id: IngredientId.unsafe(SALAD_INGREDIENT),
            meta: meta(),
            name: { en: 'Prepared Caesar salad', ar: 'سلطة سيزر جاهزة' },
            slug: 'prepared-caesar-salad',
            reference: 'IG-900',
            categoryCode: 'prepared',
            subcategoryCode: null,
            measurementUnit: unit,
            purchaseUnit: null,
            composition: null,
            itemsPerUnit: null,
            gramsPerUnit: null,
            unitPrice: null,
            purchasePrice: null,
            capacity: null,
            status: 'published',
            dataQualityFlags: [],
            imagePlaceholderId: 'product-prepared-caesar-salad',
        }) as unknown as IngredientAdmin;

    const units = (): ProcurementReference => ({
        currencies: [],
        defaultCurrencyCode: 'AED',
        measurementUnits: [
            { id: KILOGRAM, code: 'kg', dimension: 'mass', nameEn: 'Kilogram' },
            { id: GRAM, code: 'g', dimension: 'mass', nameEn: 'Gram' },
        ],
    });

    // The listing itself, not the page it sits on: a meal's page is its recipe, and these assert
    // the Selling tab's own form. `cooked-item-page.test.tsx` covers the page that mounts it.
    const openEditor = async (stored: MealAdmin, unit: MeasureUnit = 'kg') =>
        renderStubScreen(<MealListing meal={stored.id} />, {
            session: kitchenManagerSession(),
            repositories: {
                kitchenAdmin: {
                    getMeal: async () => stored,
                    listRecipes: async () => page(NO_RECIPES),
                    listIngredients: async () => page([producedIngredient(unit)]),
                    updateMeal: async (_id, request) => ({
                        ...stored,
                        meta: meta({ lockVersion: request.lockVersion + 1 }),
                    }),
                },
                kitchenOps: { getProcurementReference: async () => units() },
            },
        });

    it('will not let a meal sell from a shelf until it says who fills it', async () => {
        await openEditor(meal({ ordinal: 1, name: 'Caesar salad' }));
        await untilVisible('kitchen-meal-finished-stock');

        // Disabled, and saying which link is missing — in the words the server would have refused
        // with. "Off" would be a true answer to a question nobody can ask yet.
        expect(screen.getByTestId('kitchen-meal-finished-stock-control')).toBeDisabled();
        expect(
            within(screen.getByTestId('kitchen-meal-finished-stock')).getByText(
                /Where it comes from/i,
            ),
        ).toBeTruthy();
    });

    it('names the missing produced item once the kitchen says it makes the meal', async () => {
        await openEditor(meal({ ordinal: 1, overrides: { productionMode: 'production' } }));
        await untilVisible('kitchen-meal-finished-stock');

        // Half the chain: the mode is right, so the reason moves on to the shelf.
        expect(screen.getByTestId('kitchen-meal-finished-stock-control')).toBeDisabled();
        expect(
            within(screen.getByTestId('kitchen-meal-finished-stock')).getByText(
                /Name a produced item first/i,
            ),
        ).toBeTruthy();
    });

    it('sends the whole chain when a kitchen converts an ordinary meal', async () => {
        const stored = meal({ ordinal: 1, name: 'Caesar salad' });
        const { repositories } = await openEditor(stored);
        await untilVisible('kitchen-meal-production-mode-trigger');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-production-mode-trigger'));
        });
        await untilVisible('kitchen-meal-production-mode-option-production');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-production-mode-option-production'));
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-produced-ingredient-trigger'));
        });
        await untilVisible(`kitchen-meal-produced-ingredient-option-${SALAD_INGREDIENT}`);
        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`kitchen-meal-produced-ingredient-option-${SALAD_INGREDIENT}`),
            );
        });

        // Both preconditions met — the toggle is now the kitchen's to set.
        await waitFor(() => {
            expect(screen.getByTestId('kitchen-meal-finished-stock-control')).not.toBeDisabled();
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-finished-stock-control'));
        });

        // The shelf is counted in kilograms, so the net content is now compulsory and the save is
        // held until it is stated — the same refusal the server would give, said first.
        await untilVisible('kitchen-meal-net-content-input');
        expect(screen.getByTestId('kitchen-meal-editor-screen-save')).toBeDisabled();

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-meal-net-content-input'), '0.3');
        });

        // A quantity with no unit is not half an answer the server keeps — it nulls both. So it is
        // blocked here, where somebody can see it.
        expect(screen.getByTestId('kitchen-meal-editor-screen-save')).toBeDisabled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-net-content-unit-trigger'));
        });
        await untilVisible(`kitchen-meal-net-content-unit-option-${KILOGRAM}`);
        await act(async () => {
            fireEvent.press(screen.getByTestId(`kitchen-meal-net-content-unit-option-${KILOGRAM}`));
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateMeal).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({
                    productionMode: 'production',
                    ingredientId: SALAD_INGREDIENT,
                    sellsFromFinishedStock: true,
                    netContentQuantity: 0.3,
                    netContentUnitId: KILOGRAM,
                }),
            );
        });
    });

    it('asks nothing about net content when the shelf is counted in pieces', async () => {
        // `portionFactor` already means something on a counted shelf, so demanding a second answer
        // there would be asking for the same fact twice.
        const stored = meal({
            ordinal: 1,
            overrides: {
                productionMode: 'production',
                ingredientId: SALAD_INGREDIENT,
                sellsFromFinishedStock: true,
            },
        });
        const { repositories } = await openEditor(stored, 'piece');
        await untilVisible('kitchen-meal-net-content-input');

        expect(screen.getByTestId('kitchen-meal-editor-screen-save')).not.toBeDisabled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-meal-editor-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateMeal).toHaveBeenCalledWith(
                stored.id,
                expect.objectContaining({
                    sellsFromFinishedStock: true,
                    netContentQuantity: null,
                    netContentUnitId: null,
                }),
            );
        });
    });

    it('reads a configured meal back as configured', async () => {
        await openEditor(
            meal({
                ordinal: 1,
                overrides: {
                    productionMode: 'production',
                    ingredientId: SALAD_INGREDIENT,
                    sellsFromFinishedStock: true,
                    netContentQuantity: '0.3000',
                    netContentUnitId: KILOGRAM,
                },
            }),
        );
        await untilVisible('kitchen-meal-net-content-input');

        expect(screen.getByTestId('kitchen-meal-finished-stock-control')).not.toBeDisabled();
        expect(screen.getByTestId('kitchen-meal-net-content-input').props.value).toBe('0.3000');
        expect(
            within(screen.getByTestId('kitchen-meal-net-content-unit')).getByText('Kg'),
        ).toBeTruthy();
    });
});
