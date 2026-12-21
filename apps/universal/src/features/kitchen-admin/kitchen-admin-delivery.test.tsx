import {
    apiFailure,
    conflictFailure,
    throwFailure,
    validationFailure,
} from '@healthy360/api-client/contracts';
import type {
    AdminEntityMeta,
    AdminRecordMeta,
    BranchOperating,
    CursorPage,
    DeliveryWindow,
    DeliveryZoneAdmin,
    DeliveryZoneAdminFilter,
    ServiceArea,
    ServiceAreaFilter,
    SetZoneWindowsRequest,
} from '@healthy360/api-client/contracts';
import {
    DeliveryWindowId,
    DeliveryZoneId,
    KitchenBranchId,
    KitchenId,
    ServiceAreaId,
} from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useState } from 'react';
import type { ReactNode } from 'react';

import KitchenWindowsRoute from '../../../app/kitchen/delivery-windows/index.tsx';
import KitchenZonesRoute from '../../../app/kitchen/delivery-zones/index.tsx';
import {
    TEST_BRANCH_ID,
    kitchenManagerSession,
    testActiveContext,
    testBranch,
    testMembership,
} from '../../testing/session-fixtures.ts';
import { page } from '../../testing/stub-repositories.ts';
import type { RepositoryOverrides } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import {
    areaMatches,
    assignedWindows,
    changedWindows,
    copyDayToOpenDays,
    groupServiceAreas,
    moneyInputState,
    moneyInputValue,
    normaliseWeekdays,
    operatingDraftsFrom,
    operatingErrors,
    operatingIssues,
    operatingRequest,
    summariseOperating,
    summariseWindows,
    toggleArea,
    windowDraft,
    windowErrors,
    windowWrite,
    withDayClosed,
} from './delivery-model.ts';
import type { DeliveryWindowDraft, OperatingDayDraft } from './delivery-model.ts';
import { ServiceAreaPicker } from './delivery-row-editors.tsx';
import { ZONE_STATUS_FILTERS, zoneRowTestId } from './format.ts';
import { BranchOperatingScreen } from './screens/branch-operating-screen.tsx';
import { DeliveryWindowsScreen } from './screens/delivery-windows-screen.tsx';
import { DeliveryZoneEditScreen } from './screens/delivery-zone-edit-screen.tsx';
import { DeliveryZonesScreen } from './screens/delivery-zones-screen.tsx';
import { KitchenHomeScreen } from './screens/kitchen-home-screen.tsx';
import { StorefrontProfileScreen } from './screens/storefront-profile-screen.tsx';

/*
 * The Commercial lists are desk surfaces: above  a row draws every column the spec declares.
 * Jest's default window is phone-sized, where the same list collapses to two-line rows, so these
 * suites render at the width the screens are built for.
 */
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
    __esModule: true,
    default: () => ({ width: 1280, height: 900, scale: 1, fontScale: 1 }),
}));

/**
 * The delivery half of the kitchen workspace, against a world this file declares (K1.7).
 *
 * Nothing here stubs a hook, and nothing here signs into somebody else's fixture world: every zone,
 * every gazetteer row and every trading week below is authored in this file and handed to
 * `renderStubScreen`. A repository method a screen reaches for and this file did not declare
 * rejects loudly with `StubNotConfiguredError` naming it, rather than rendering an empty state over
 * a hole in the test.
 *
 * Six things this file exists to prove, in rough order of how badly it would matter if they were
 * wrong:
 *
 * 1. **A closed day is a row, and closing one removes its fields.** The contract encodes closed as
 *    three nulls and refuses a week that is not seven rows; the editor has to produce exactly that,
 *    and a disabled-but-populated field would send a time nobody meant to keep.
 * 2. **`null` and `0` survive the round trip, separately.** "No fee recorded" and "delivery is
 *    free" are different promises to a customer. The caption says which is held, the request
 *    carries `null` for the first and `0` for the second, and the record reads back the difference.
 * 3. **The two time rules are enforced before a save, per row.** Closing before opening, and a
 *    same-day cut-off after closing time, are refused with the offending day named. A cut-off
 *    *before* opening is deliberately allowed — a meal-prep kitchen takes tomorrow's orders at 06:00
 *    and opens at 08:00 — and the test says so, because a rule nobody wrote is as expensive as a
 *    rule that is missing.
 * 4. **The area picker works at gazetteer scale.** The authored world carries four areas and the
 *    plan's production gazetteer has around 125, so the picker is asserted against a synthesised 125
 *    as well: search narrows, the cap holds, the hidden count is honest, and a chip removes what the
 *    list selected.
 * 5. **Windows are the kitchen's; a zone only chooses among them.** The windows page writes row by
 *    row and never touches an untouched row; the zone editor only ticks windows and saves the set
 *    through `setZoneWindows` under the zone's lock version — a new zone starting with every
 *    active window ticked.
 * 6. **The two safety mechanisms fire here too**: a stale `lockVersion` opens the conflict dialog
 *    rather than overwriting, and leaving a dirty editor asks first.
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
            // No history in a suite: the zone editor's Cancel and finished save open the list.
            canGoBack: () => false,
            dismissTo: jest.fn(),
            prefetch: jest.fn(),
        }),
        usePathname: () => '/kitchen/delivery-zones',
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

/**
 * Sets one day's Trading switch: Open | Closed side by side (Opening hours option A, 2026-11-23),
 * where it used to be a select and before that a Closed checkbox.
 */
async function setTrading(row: string, value: 'open' | 'closed') {
    await untilVisible(`${row}-trading-${value}`);
    await act(async () => {
        fireEvent.press(screen.getByTestId(`${row}-trading-${value}`));
    });
}

/** Opens one of the zone wizard's steps from its progress row (Commercial §3.4), as a person would. */
async function openZoneStep(step: 'zone' | 'areas' | 'windows') {
    await untilVisible(`kitchen-zone-editor-screen-steps-${step}`);
    await act(async () => {
        fireEvent.press(screen.getByTestId(`kitchen-zone-editor-screen-steps-${step}`));
    });
}

/** Presses the one save the editor has: in the header, on every step. */
async function saveZone() {
    await untilVisible('kitchen-zone-editor-screen-save');
    await act(async () => {
        fireEvent.press(screen.getByTestId('kitchen-zone-editor-screen-save'));
    });
}

/** Waits for an element, with the same contention headroom the other kitchen suites document. */
function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 20_000 },
    );
}

/* ------------------------------------------------------------------------------------------------
 * The world this file authors
 *
 * Every builder is typed against its contract shape, so a contract that grows a required field
 * fails the typecheck here rather than producing a record the screen cannot render.
 * ---------------------------------------------------------------------------------------------- */

const KITCHEN_ID = KitchenId.unsafe('01935f6d-0000-7000-8000-00000000a001');
/** The kitchen branch the session's active branch resolves to — see `branch-operating-screen.tsx`. */
const BRANCH_ID = KitchenBranchId.unsafe(String(TEST_BRANCH_ID));

/** UUID-shaped, because `DeliveryZoneEditScreen` parses the route parameter with `DeliveryZoneId`. */
function zoneId(ordinal: number): DeliveryZoneId {
    return DeliveryZoneId.unsafe(`01935f6d-0000-7000-8000-00000000e00${String(ordinal)}`);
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

function recordMeta(overrides: Partial<AdminRecordMeta> = {}): AdminRecordMeta {
    return {
        lockVersion: 1,
        updatedAt: '2026-08-01T09:00:00.000Z',
        updatedByName: 'Rana Haddad',
        ...overrides,
    };
}

function serviceArea(ordinal: number, overrides: Partial<ServiceArea> = {}): ServiceArea {
    return {
        id: ServiceAreaId.unsafe(`01935f6d-0000-7000-8000-00000000f00${String(ordinal)}`),
        name: { en: `District ${String(ordinal)}`, ar: `حي ${String(ordinal)}` },
        countryCode: 'AE',
        parentName: { en: 'Dubai', ar: 'دبي' },
        isActive: true,
        ...overrides,
    };
}

/** The gazetteer this world publishes. Four rows: two on the zone, two it may still reach for. */
const GAZETTEER: readonly ServiceArea[] = [
    serviceArea(1),
    serviceArea(2),
    serviceArea(3, { parentName: { en: 'Sharjah', ar: 'الشارقة' } }),
    serviceArea(4, { parentName: { en: 'Sharjah', ar: 'الشارقة' }, isActive: false }),
];

/**
 * A row from another market, which the platform gazetteer really does carry.
 *
 * `delivery_areas` has no `organisation_id` — the committed rows are Lebanese and a demo tenant's
 * are Emirati — while `setZoneAreas` refuses an area outside the organisation's own country. So an
 * unscoped read is not a harmless extra option: it is a checkbox whose save cannot succeed.
 */
const FOREIGN_AREA: ServiceArea = serviceArea(9, {
    name: { en: 'Achrafieh', ar: 'الأشرفية' },
    countryCode: 'LB',
    parentName: { en: 'Beirut', ar: 'بيروت' },
});

function deliveryWindow(ordinal: number, overrides: Partial<DeliveryWindow> = {}): DeliveryWindow {
    return {
        id: DeliveryWindowId.unsafe(
            `01935f6d-0000-7000-8000-000000010${String(ordinal).padStart(3, '0')}`,
        ),
        code: `window-${String(ordinal)}`,
        label: { en: `Window ${String(ordinal)}`, ar: `نافذة ${String(ordinal)}` },
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        startsAt: '08:00',
        endsAt: '11:00',
        capacity: null,
        isActive: true,
        archivedAt: null,
        zoneIds: [],
        ...overrides,
    };
}

function zone(ordinal: number, overrides: Partial<DeliveryZoneAdmin> = {}): DeliveryZoneAdmin {
    return {
        id: zoneId(ordinal),
        meta: meta(),
        name: { en: `Ring ${String(ordinal)}`, ar: `حلقة ${String(ordinal)}` },
        kitchenId: KITCHEN_ID,
        branchIds: [BRANCH_ID],
        areas: [],
        deliveryFeeMinor: null,
        minimumOrderMinor: null,
        currency: 'USD',
        estimatedMinutes: null,
        windowIds: [],
        ...overrides,
    };
}

/**
 * The kitchen's windows: two the seeded zone offers, and a withdrawn one it does not.
 *
 * The first covers the whole week on purpose — a window that never reached Sunday would make the
 * list's day count indistinguishable from a broken summary.
 */
const MORNING_WINDOW = deliveryWindow(1, { zoneIds: [zoneId(1)] });
const EVENING_WINDOW = deliveryWindow(2, {
    label: { en: 'Evening', ar: 'مساء' },
    weekdays: [1, 2, 3],
    startsAt: '17:00',
    endsAt: '20:00',
    zoneIds: [zoneId(1)],
});
const LATE_WINDOW = deliveryWindow(3, {
    label: { en: 'Late', ar: 'متأخر' },
    startsAt: '21:00',
    endsAt: '23:00',
    isActive: false,
});
const KITCHEN_WINDOWS: readonly DeliveryWindow[] = [MORNING_WINDOW, EVENING_WINDOW, LATE_WINDOW];

/** The zone every editor assertion is written against: two areas, two windows, a fee and a minimum. */
const SEEDED_ZONE: DeliveryZoneAdmin = zone(1, {
    meta: meta({ status: 'published', lockVersion: 2 }),
    name: { en: 'Marina ring', ar: 'حلقة المارينا' },
    areas: [GAZETTEER[0]!, GAZETTEER[1]!],
    deliveryFeeMinor: 1500,
    minimumOrderMinor: 5000,
    estimatedMinutes: 45,
    windowIds: [MORNING_WINDOW.id, EVENING_WINDOW.id],
});

/** A zone nobody has decided a fee for: `null`, which is not zero and must not read as one. */
const UNDECIDED_ZONE: DeliveryZoneAdmin = zone(2, {
    name: { en: 'Undecided ring', ar: 'حلقة غير محسومة' },
});

/** A zone whose fee is a decided zero: free delivery, and somebody chose it. */
const FREE_ZONE: DeliveryZoneAdmin = zone(3, {
    name: { en: 'Free ring', ar: 'حلقة مجانية' },
    deliveryFeeMinor: 0,
    minimumOrderMinor: 0,
});

/** The branch's trading week: open Monday to Friday, shut at the weekend. */
const BRANCH_OPERATING: BranchOperating = {
    branchId: BRANCH_ID,
    meta: recordMeta(),
    timeZone: 'Asia/Dubai',
    days: [1, 2, 3, 4, 5, 6, 7].map((weekday) =>
        weekday <= 5
            ? { weekday, opensAt: '08:00', closesAt: '22:00', orderCutOffAt: '18:00' }
            : { weekday, opensAt: null, closesAt: null, orderCutOffAt: null },
    ),
};

/**
 * The zone listing, answering the filters the screens actually send.
 *
 * `query` and `statuses` are real server filters (`DeliveryZoneAdminFilter`), and three call sites
 * depend on them behaving: the list screen's search box, the hub card's per-status counts, and the
 * editor's currency derivation. Reading a getter rather than a captured array is what lets a test
 * move the world on mid-flight and assert the refetch.
 */
function zoneListing(
    read: () => readonly DeliveryZoneAdmin[],
): (filter?: DeliveryZoneAdminFilter) => Promise<CursorPage<DeliveryZoneAdmin>> {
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

/**
 * The gazetteer read, honouring the one filter the endpoint applies itself.
 *
 * `country_code` is a real server filter, so the stub applies it rather than answering every row to
 * every caller — a picker that reads unscoped would otherwise pass here and offer a manager places
 * their zone can never cover.
 */
function gazetteerListing(
    read: () => readonly ServiceArea[] = () => GAZETTEER,
): (filter?: ServiceAreaFilter) => Promise<CursorPage<ServiceArea>> {
    return async (filter) => {
        const country = filter?.countryCode;
        return page(read().filter((area) => country === undefined || area.countryCode === country));
    };
}

/**
 * Everything the zone editor reads before it can render anything.
 *
 * All four fire on every render of the editor, including the create form and the not-found state —
 * the queries start before the route parameter is judged — so they are declared together rather
 * than per test.
 */
function zoneEditorReads(
    read: () => DeliveryZoneAdmin,
    zones: () => readonly DeliveryZoneAdmin[] = () => [read()],
) {
    return {
        getZone: async () => read(),
        listZones: zoneListing(zones),
        listPriceLists: async () => page([]),
        listServiceAreas: gazetteerListing(),
        listDeliveryWindows: async () => KITCHEN_WINDOWS,
    };
}

/** The same four, for the create form and the not-found state, where there is no record to read. */
function zonelessEditorReads() {
    return {
        listZones: zoneListing(() => [SEEDED_ZONE]),
        listPriceLists: async () => page([]),
        listServiceAreas: gazetteerListing(),
        listDeliveryWindows: async () => KITCHEN_WINDOWS,
    };
}

/** The server's rule for a zone's window set: replaced wholesale, and the zone moves on a version. */
function assignWindows(
    record: DeliveryZoneAdmin,
    request: SetZoneWindowsRequest,
): DeliveryZoneAdmin {
    return {
        ...record,
        windowIds: request.windowIds,
        meta: { ...record.meta, lockVersion: request.lockVersion + 1 },
    };
}

/**
 * Everything the hub reads.
 *
 * The kitchen manager holds every workspace permission, so the grid renders every family and each
 * card fetches its own summary. Declaring all of them is the point of the harness: a card whose
 * listing this file forgot would reject with `StubNotConfiguredError` naming it, rather than
 * quietly rendering "Count unavailable" over a hole in the test.
 */
function hubRepositories(zones: readonly DeliveryZoneAdmin[]): RepositoryOverrides {
    return {
        kitchenAdmin: {
            listIngredients: async () => page([]),
            listRecipes: async () => page([]),
            listProducts: async () => page([]),
            listMeals: async () => page([]),
            listPlans: async () => page([]),
            listPriceLists: async () => page([]),
            listZones: zoneListing(() => zones),
            listAllergenClasses: async () => [],
            getBranchOperating: async () => BRANCH_OPERATING,
        },
        kitchenOps: {
            countLowStockLevels: async () => 0,
            countUnresolvedConsumptionExceptions: async () => 0,
        },
    };
}

/**
 * A kitchen manager whose membership names the branch in context.
 *
 * `BranchOperatingScreen` reads the branch's *name* off `me()` rather than fetching it, so a
 * membership with no branches would render the honest "unknown branch" badge instead of the one a
 * person actually sees.
 */
function kitchenSession() {
    return kitchenManagerSession({
        memberships: [testMembership({ branches: [testBranch()] })],
    });
}

/* ------------------------------------------------------------------------------------------------
 * Pure helpers
 * ---------------------------------------------------------------------------------------------- */

function windowRow(overrides: Partial<DeliveryWindowDraft> = {}): DeliveryWindowDraft {
    return {
        key: 'w1',
        id: null,
        label: { en: 'Morning', ar: 'صباح' },
        weekdays: [1, 2, 3, 4, 5],
        startsAt: '08:00',
        endsAt: '11:00',
        isActive: true,
        ...overrides,
    };
}

function openDay(weekday: number, overrides: Partial<OperatingDayDraft> = {}): OperatingDayDraft {
    return {
        weekday,
        isClosed: false,
        opensAt: '08:00',
        closesAt: '22:00',
        orderCutOffAt: '18:00',
        ...overrides,
    };
}

const WINDOW_MESSAGES = {
    labelRequired: 'label',
    weekdaysRequired: 'weekdays',
    startInvalid: 'start',
    endInvalid: 'end',
    endBeforeStart: 'order',
};

const DAY_MESSAGES = {
    opensInvalid: 'opens',
    closesInvalid: 'closes',
    closesBeforeOpens: 'order',
    cutOffInvalid: 'cut-off',
    cutOffAfterCloses: 'late',
};

/** A synthesised gazetteer at the scale the plan states — 125 names across five governorates. */
function largeGazetteer(): readonly ServiceArea[] {
    const parents = ['Dubai', 'Sharjah', 'Ajman', 'Abu Dhabi', 'Ras Al Khaimah'];
    return Array.from({ length: 125 }, (_, index) => ({
        id: ServiceAreaId.unsafe(`area-${String(index)}`),
        name: { en: `District ${String(index + 1)}`, ar: `حي ${String(index + 1)}` },
        countryCode: 'AE',
        parentName: {
            en: parents[index % parents.length] ?? 'Dubai',
            ar: parents[index % parents.length] ?? 'Dubai',
        },
        isActive: index % 20 !== 0,
    }));
}

/* ------------------------------------------------------------------------------------------------
 * The model
 * ---------------------------------------------------------------------------------------------- */

describe('the delivery model', () => {
    it('normalises a weekday set into ISO order without duplicates or strays', () => {
        expect(normaliseWeekdays([7, 1, 1, 3])).toEqual([1, 3, 7]);
        expect(normaliseWeekdays([0, 8, 4.5, 2])).toEqual([2]);
        expect(normaliseWeekdays([])).toEqual([]);
    });

    it('tells an unrecorded amount from a decided zero', () => {
        expect(moneyInputState('', 'USD')).toBe('unset');
        expect(moneyInputState('   ', 'USD')).toBe('unset');
        expect(moneyInputState('0', 'USD')).toBe('zero');
        expect(moneyInputState('0.00', 'USD')).toBe('zero');
        expect(moneyInputState('9.50', 'USD')).toBe('amount');
        expect(moneyInputState('9.505', 'USD')).toBe('invalid');
        expect(moneyInputState('nine', 'USD')).toBe('invalid');

        // And the value that follows from each: `null` for both absences, `0` only for the decision.
        expect(moneyInputValue('', 'USD')).toBeNull();
        expect(moneyInputValue('0', 'USD')).toBe(0);
        expect(moneyInputValue('9.50', 'USD')).toBe(950);
        expect(moneyInputValue('nine', 'USD')).toBeNull();
    });

    it('refuses a window that is unlabelled, undated, mistyped or backwards', () => {
        expect(windowErrors([windowRow()], WINDOW_MESSAGES).size).toBe(0);

        const label = windowErrors(
            [windowRow({ label: { en: ' ', ar: 'صباح' } })],
            WINDOW_MESSAGES,
        );
        expect(label.get('w1')).toBe('label');

        // Punctuation is not a name: "." was saved as one.
        expect(
            windowErrors([windowRow({ label: { en: '.', ar: '.' } })], WINDOW_MESSAGES).get('w1'),
        ).toBe('label');
        // Any script or a digit is.
        expect(
            windowErrors([windowRow({ label: { en: 'غداء', ar: '' } })], WINDOW_MESSAGES).size,
        ).toBe(0);
        expect(
            windowErrors([windowRow({ label: { en: 'Slot 2', ar: '' } })], WINDOW_MESSAGES).size,
        ).toBe(0);

        const days = windowErrors([windowRow({ weekdays: [] })], WINDOW_MESSAGES);
        expect(days.get('w1')).toBe('weekdays');

        const start = windowErrors([windowRow({ startsAt: '25:00' })], WINDOW_MESSAGES);
        expect(start.get('w1')).toBe('start');

        // Equal times are not a window, and a window may not cross midnight — the contract carries
        // two wall-clock times and no day offset.
        const equal = windowErrors(
            [windowRow({ startsAt: '11:00', endsAt: '11:00' })],
            WINDOW_MESSAGES,
        );
        expect(equal.get('w1')).toBe('order');
        const overnight = windowErrors(
            [windowRow({ startsAt: '22:00', endsAt: '02:00' })],
            WINDOW_MESSAGES,
        );
        expect(overnight.get('w1')).toBe('order');
    });

    it('writes a window with padded times and trimmed names', () => {
        const request = windowWrite(
            windowRow({ startsAt: '8:00', label: { en: ' Morning ', ar: '' } }),
        );
        expect(request.startsAt).toBe('08:00');
        expect(request.label).toEqual({ en: 'Morning', ar: '' });
        expect(request.isActive).toBe(true);
    });

    it('writes only new and changed windows, never an untouched one', () => {
        const rows = KITCHEN_WINDOWS.map((window, index) => windowDraft(window, index));
        expect(changedWindows(rows, KITCHEN_WINDOWS)).toEqual([]);

        const edited = rows.map((row) =>
            row.id === EVENING_WINDOW.id ? { ...row, endsAt: '21:00' } : row,
        );
        const added = [...edited, windowRow({ key: 'new' })];
        expect(changedWindows(added, KITCHEN_WINDOWS).map((row) => row.key)).toEqual([
            edited[1]!.key,
            'new',
        ]);
    });

    it('resolves a zone’s window ids against the kitchen’s list, in the kitchen’s order', () => {
        expect(
            assignedWindows([EVENING_WINDOW.id, MORNING_WINDOW.id], KITCHEN_WINDOWS).map(
                (window) => window.id,
            ),
        ).toEqual([MORNING_WINDOW.id, EVENING_WINDOW.id]);
    });

    it('always produces seven operating rows, filling anything the server omitted as closed', () => {
        const partial: BranchOperating = {
            branchId: KitchenBranchId.unsafe('branch'),
            meta: { lockVersion: 1, updatedAt: '2026-01-01T00:00:00Z', updatedByName: null },
            timeZone: 'Asia/Dubai',
            days: [
                { weekday: 1, opensAt: '08:00', closesAt: '22:00', orderCutOffAt: '18:00' },
                { weekday: 5, opensAt: null, closesAt: null, orderCutOffAt: null },
            ],
        };

        const rows = operatingDraftsFrom(partial);
        expect(rows).toHaveLength(7);
        expect(rows.map((row) => row.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(rows[0]?.isClosed).toBe(false);
        expect(rows[4]?.isClosed).toBe(true);
        // A weekday the response never mentioned is closed, not missing.
        expect(rows[1]?.isClosed).toBe(true);
    });

    it('clears the times when a day is closed, rather than hiding them behind a disabled field', () => {
        const closed = withDayClosed(openDay(3), true);
        expect(closed).toEqual({
            weekday: 3,
            isClosed: true,
            opensAt: '',
            closesAt: '',
            orderCutOffAt: '',
        });

        // Re-opening starts empty. Nobody has said when this day trades, and prefilling would be
        // the editor inventing an answer.
        const reopened = withDayClosed(closed, false);
        expect(reopened.opensAt).toBe('');
        expect(reopened.isClosed).toBe(false);
    });

    it('enforces closing after opening and a cut-off no later than closing — and nothing else', () => {
        expect(operatingErrors([openDay(1)], DAY_MESSAGES).size).toBe(0);

        const backwards = operatingErrors(
            [openDay(1, { opensAt: '22:00', closesAt: '08:00' })],
            DAY_MESSAGES,
        );
        expect(backwards.get(1)).toBe('order');

        const equal = operatingErrors(
            [openDay(1, { opensAt: '10:00', closesAt: '10:00' })],
            DAY_MESSAGES,
        );
        expect(equal.get(1)).toBe('order');

        const lateCutOff = operatingErrors([openDay(2, { orderCutOffAt: '23:00' })], DAY_MESSAGES);
        expect(lateCutOff.get(2)).toBe('late');

        // Deliberately legal: a meal-prep kitchen takes same-day orders before it opens its doors.
        expect(operatingErrors([openDay(3, { orderCutOffAt: '06:00' })], DAY_MESSAGES).size).toBe(
            0,
        );
        // And a blank cut-off is legal too — it means the day has none.
        expect(operatingErrors([openDay(4, { orderCutOffAt: '' })], DAY_MESSAGES).size).toBe(0);

        // A closed day is never validated: there is nothing on it to be wrong.
        expect(
            operatingErrors(
                [withDayClosed(openDay(5, { opensAt: 'nonsense' }), true)],
                DAY_MESSAGES,
            ).size,
        ).toBe(0);
    });

    it('names the one field each day is wrong in, so the problem is drawn under it', () => {
        const issues = operatingIssues(
            [
                openDay(1, { opensAt: '8am' }),
                openDay(2, { opensAt: '22:00', closesAt: '08:00' }),
                openDay(3, { orderCutOffAt: '23:00' }),
                openDay(4),
            ],
            DAY_MESSAGES,
        );

        expect(issues.get(1)?.field).toBe('opens');
        // Closing before opening is the closing time's fault: that is the box a person changes.
        expect(issues.get(2)).toEqual({ field: 'closes', message: 'order' });
        expect(issues.get(3)).toEqual({ field: 'cutOff', message: 'late' });
        expect(issues.has(4)).toBe(false);
    });

    it('sends a closed day as three nulls and the week in weekday order', () => {
        const rows = [
            openDay(3),
            withDayClosed(openDay(1), true),
            openDay(2, { orderCutOffAt: '' }),
        ];
        const request = operatingRequest(rows);

        expect(request.map((day) => day.weekday)).toEqual([1, 2, 3]);
        expect(request[0]).toEqual({
            weekday: 1,
            opensAt: null,
            closesAt: null,
            orderCutOffAt: null,
        });
        // A blank cut-off on an open day is `null`, and the two other times are still there.
        expect(request[1]).toEqual({
            weekday: 2,
            opensAt: '08:00',
            closesAt: '22:00',
            orderCutOffAt: null,
        });
    });

    it('copies one day onto the open days and leaves the closed ones shut', () => {
        const rows = [
            openDay(1, { opensAt: '09:00', closesAt: '21:00', orderCutOffAt: '17:00' }),
            openDay(2),
            withDayClosed(openDay(3), true),
        ];

        const copied = copyDayToOpenDays(rows, 1);
        expect(copied[1]?.opensAt).toBe('09:00');
        expect(copied[1]?.orderCutOffAt).toBe('17:00');
        expect(copied[2]?.isClosed).toBe(true);
        expect(copied[2]?.opensAt).toBe('');

        // Copying *from* a closed day changes nothing: there is nothing to copy.
        expect(copyDayToOpenDays(rows, 3)).toBe(rows);
    });

    it('summarises a trading week and a delivery week from what is on screen', () => {
        const week = [
            openDay(1),
            openDay(2, { orderCutOffAt: '' }),
            withDayClosed(openDay(3), true),
        ];
        expect(summariseOperating(week)).toEqual({ openDays: 2, closedDays: 1, withCutOff: 1 });

        const coverage = summariseWindows([
            { weekdays: [1, 2, 3], isActive: true },
            { weekdays: [3, 6], isActive: true },
            { weekdays: [7], isActive: false },
        ]);
        expect(coverage).toEqual({ total: 3, active: 2, weekdays: [1, 2, 3, 6] });
    });

    it('searches the gazetteer across both languages, the parent, and without diacritics', () => {
        const areas = largeGazetteer();
        const first = areas[0];
        if (first === undefined) throw new Error('The synthesised gazetteer is empty.');

        expect(areaMatches(first, 'district 1')).toBe(true);
        expect(areaMatches(first, 'حي ١')).toBe(false);
        expect(areaMatches(first, first.name.ar)).toBe(true);
        // The parent is searchable, which is how "everything in Sharjah" is asked for.
        expect(areas.filter((area) => areaMatches(area, 'Sharjah'))).toHaveLength(25);
        expect(areas.filter((area) => areaMatches(area, ''))).toHaveLength(125);
    });

    it('groups the gazetteer by parent and keeps a selection in gazetteer order', () => {
        const areas = largeGazetteer();
        const groups = groupServiceAreas(areas);
        expect(groups).toHaveLength(5);
        expect(groups.reduce((total, group) => total + group.areas.length, 0)).toBe(125);

        const third = areas[2]?.id;
        const first = areas[0]?.id;
        if (third === undefined || first === undefined) throw new Error('Gazetteer too short.');

        // Chosen out of order, held in gazetteer order — so the chips never jump under the reader.
        const selected = toggleArea(toggleArea([], third, true, areas), first, true, areas);
        expect(selected).toEqual([first, third]);
        expect(toggleArea(selected, first, false, areas)).toEqual([third]);
        // Selecting the same row twice is not two selections.
        expect(toggleArea(selected, third, true, areas)).toEqual(selected);
    });

    it('offers only the statuses this family can actually reach', () => {
        // There is no `publishZone` on the contract, so nothing can quarantine a zone and a
        // `review_required` chip would never match a row.
        expect([...ZONE_STATUS_FILTERS]).toEqual(['draft', 'published', 'retired']);
    });
});

/* ------------------------------------------------------------------------------------------------
 * The zone list
 * ---------------------------------------------------------------------------------------------- */

describe('the delivery-zone list', () => {
    it('renders skeletons, then the authored zones with their areas, windows and charges', async () => {
        // A visible latency, so the pending frame is deterministically observable rather than a
        // race against a stub that resolves on a microtask.
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            latencyMs: 40,
            repositories: {
                kitchenAdmin: {
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                    listZones: zoneListing(() => [SEEDED_ZONE, UNDECIDED_ZONE]),
                },
            },
        });

        await untilVisible('kitchen-zones-loading');
        await untilVisible('kitchen-zones-table');

        const row = zoneRowTestId(String(SEEDED_ZONE.id));
        expect(screen.getByTestId(`${row}-name`)).toBeTruthy();
        // Two areas and two windows, which is what this file authored onto the zone.
        expect(screen.getByTestId(`${row}-area-count`)).toHaveTextContent(/2/);
        // Resolved from the zone's window ids against the kitchen's own list.
        await waitFor(() => {
            expect(screen.getByTestId(`${row}-window-count`)).toHaveTextContent(/2/);
        });
        expect(screen.getByTestId(`${row}-status`)).toBeTruthy();
    });

    it('counts a zone’s assigned windows, and says when none of them is active', async () => {
        const withdrawnOnly = zone(4, {
            name: { en: 'Late ring', ar: 'حلقة متأخرة' },
            windowIds: [LATE_WINDOW.id],
        });
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                    listZones: zoneListing(() => [withdrawnOnly]),
                },
            },
        });
        await untilVisible('kitchen-zones-table');

        const row = zoneRowTestId(String(withdrawnOnly.id));
        await waitFor(() => {
            expect(screen.getByTestId(`${row}-windows`)).toHaveTextContent(/1 window/);
        });
        expect(screen.getByTestId(`${row}-windows`)).toHaveTextContent(/none of them are active/i);
    });

    it('states an unrecorded fee as an absence rather than as a zero', async () => {
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                    listZones: zoneListing(() => [SEEDED_ZONE, UNDECIDED_ZONE]),
                },
            },
        });
        await untilVisible('kitchen-zones-table');

        const row = zoneRowTestId(String(UNDECIDED_ZONE.id));

        // `null` is "nothing recorded". The word "free" must not appear for it, because a free
        // delivery is a decision somebody made and this is the absence of one.
        expect(screen.getByTestId(`${row}-fee`)).toHaveTextContent(/no fee recorded/i);
        expect(screen.getByTestId(`${row}-minimum`)).toHaveTextContent(/no minimum recorded/i);
        expect(screen.getByTestId(`${row}-areas-none`)).toBeTruthy();
        expect(screen.getByTestId(`${row}-windows-none`)).toBeTruthy();
    });

    it('states a decided zero fee as free', async () => {
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                    listZones: zoneListing(() => [SEEDED_ZONE, FREE_ZONE]),
                },
            },
        });
        await untilVisible('kitchen-zones-table');

        const row = zoneRowTestId(String(FREE_ZONE.id));

        expect(screen.getByTestId(`${row}-fee`)).toHaveTextContent(/free/i);
        expect(screen.getByTestId(`${row}-fee`)).not.toHaveTextContent(/no fee recorded/i);
    });

    it('puts a sort or a filter on every column header', async () => {
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                    listZones: zoneListing(() => [SEEDED_ZONE, UNDECIDED_ZONE]),
                },
            },
        });
        await untilVisible('kitchen-zones-table');

        for (const key of ['name', 'areas', 'charges', 'windows', 'estimated', 'status']) {
            expect(screen.getByTestId(`kitchen-zones-column-${key}-trigger`)).toBeTruthy();
        }
    });

    it('sorts by the fee from its header, with an unrecorded fee last both ways', async () => {
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listZones: zoneListing(() => [UNDECIDED_ZONE, SEEDED_ZONE, FREE_ZONE]),
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                },
            },
        });
        await untilVisible('kitchen-zones-table');

        const names = () =>
            screen
                .getAllByTestId(/^kitchen-zone-.+-name$/)
                .map((node) => node.props.children as string);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-zones-column-charges-trigger'));
        });
        await waitFor(() => {
            expect(names()).toEqual(['Free ring', 'Marina ring', 'Undecided ring']);
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-zones-column-charges-trigger'));
        });
        await waitFor(() => {
            expect(names()).toEqual(['Marina ring', 'Free ring', 'Undecided ring']);
        });
    });

    it('filters by status from the Status header, through the request', async () => {
        const listZones = jest.fn(zoneListing(() => [SEEDED_ZONE, UNDECIDED_ZONE]));
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { listZones, listDeliveryWindows: async () => KITCHEN_WINDOWS },
            },
        });
        await untilVisible('kitchen-zones-table');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-zones-column-status-trigger'));
        });
        await untilVisible('kitchen-zones-column-status-draft');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-zones-column-status-draft'));
        });

        await waitFor(() => {
            // `some`: the earlier, unfiltered query key is still live and may refetch.
            expect(
                listZones.mock.calls.some(([sent]) => sent?.statuses?.includes('draft') === true),
            ).toBe(true);
        });
        // One wait for both: the refetch passes through a loading frame with no rows at all.
        await waitFor(
            () => {
                expect(
                    screen.getByTestId(`${zoneRowTestId(String(UNDECIDED_ZONE.id))}-name`),
                ).toBeTruthy();
                expect(
                    screen.queryByTestId(`${zoneRowTestId(String(SEEDED_ZONE.id))}-name`),
                ).toBeNull();
            },
            { timeout: 10_000 },
        );
    });

    it('separates a filtered empty result from an empty kitchen', async () => {
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                    listZones: zoneListing(() => [SEEDED_ZONE, UNDECIDED_ZONE]),
                },
            },
        });
        await untilVisible('kitchen-zones-table');

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-zones-toolbar-search-input'),
                'no such zone anywhere',
            );
        });

        await untilVisible('kitchen-zones-empty');
        expect(screen.getByTestId('kitchen-zones-empty')).toHaveTextContent(/filters/i);
    });

    it('renders the error state when the listing fails', async () => {
        await renderStubScreen(<DeliveryZonesScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listZones: async () => throwFailure(apiFailure('server', { message: 'Boom.' })),
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                },
            },
        });

        await untilVisible('kitchen-zones-error');
    });

    it('renders through the code-split route as well as directly', async () => {
        await renderStubScreen(<KitchenZonesRoute />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    listDeliveryWindows: async () => KITCHEN_WINDOWS,
                    listZones: zoneListing(() => [SEEDED_ZONE]),
                },
            },
        });
        await untilVisible('kitchen-zones-screen');
    });
});

/* ------------------------------------------------------------------------------------------------
 * The zone editor
 * ---------------------------------------------------------------------------------------------- */

describe('the delivery-zone editor', () => {
    it('refuses an amount the currency cannot hold, and blocks the step on it', async () => {
        await renderStubScreen(<DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: zoneEditorReads(() => SEEDED_ZONE) },
        });
        await untilVisible('kitchen-zone-editor-screen');

        // A typo locks the later steps rather than silently sending `null` and erasing the fee,
        // and it is named at once — it was typed, not left blank.
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-zone-fee-input'), '12.505');
        });
        expect(
            screen.getByTestId('kitchen-zone-editor-screen-steps-areas').props.accessibilityState,
        ).toEqual(expect.objectContaining({ disabled: true }));
        expect(screen.getByTestId('kitchen-zone-editor-screen-issues-errors')).toBeTruthy();

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-zone-fee-input'), '12.50');
        });
        expect(
            screen.getByTestId('kitchen-zone-editor-screen-steps-areas').props.accessibilityState,
        ).toEqual(expect.objectContaining({ disabled: false }));
    });

    it('writes an emptied fee back as null rather than as zero', async () => {
        let stored: DeliveryZoneAdmin = SEEDED_ZONE;

        const { repositories } = await renderStubScreen(
            <DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />,
            {
                session: kitchenSession(),
                repositories: {
                    kitchenAdmin: {
                        ...zoneEditorReads(
                            () => stored,
                            () => [stored],
                        ),
                        updateZone: async (_id, request) => {
                            stored = {
                                ...stored,
                                ...(request.name === undefined ? {} : { name: request.name }),
                                deliveryFeeMinor: request.deliveryFeeMinor ?? null,
                                minimumOrderMinor: request.minimumOrderMinor ?? null,
                                estimatedMinutes: request.estimatedMinutes ?? null,
                                meta: { ...stored.meta, lockVersion: request.lockVersion + 1 },
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-zone-editor-screen');

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-zone-fee-input'), '');
        });
        await saveZone();

        await waitFor(() => {
            expect(repositories.kitchenAdmin.updateZone).toHaveBeenNthCalledWith(
                1,
                SEEDED_ZONE.id,
                expect.objectContaining({
                    lockVersion: SEEDED_ZONE.meta.lockVersion,
                    deliveryFeeMinor: null,
                }),
            );
        });
        await waitFor(() => {
            expect(stored.deliveryFeeMinor).toBeNull();
        });

        // And a typed zero is a zero, not another absence.
        await openZoneStep('zone');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-zone-fee-input'), '0');
        });
        await saveZone();

        await waitFor(() => {
            expect(stored.deliveryFeeMinor).toBe(0);
        });
        expect(repositories.kitchenAdmin.updateZone).toHaveBeenNthCalledWith(
            2,
            SEEDED_ZONE.id,
            expect.objectContaining({ deliveryFeeMinor: 0 }),
        );
    });

    it('adds and removes gazetteer areas, and saves the set', async () => {
        let stored: DeliveryZoneAdmin = SEEDED_ZONE;

        await renderStubScreen(<DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    ...zoneEditorReads(
                        () => stored,
                        () => [stored],
                    ),
                    setZoneAreas: async (_id, request) => {
                        stored = {
                            ...stored,
                            areas: request.serviceAreaIds.flatMap((areaId) =>
                                GAZETTEER.filter((area) => area.id === areaId),
                            ),
                            meta: { ...stored.meta, lockVersion: request.lockVersion + 1 },
                        };
                        return stored;
                    },
                },
            },
        });
        await openZoneStep('areas');
        await untilVisible('kitchen-zone-area-picker-search');

        const target = GAZETTEER.find(
            (area) => !SEEDED_ZONE.areas.some((existing) => existing.id === area.id),
        );
        if (target === undefined) throw new Error('Every gazetteer row is already on the zone.');

        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`kitchen-zone-area-picker-option-${String(target.id)}-control`),
            );
        });
        await saveZone();

        await waitFor(() => {
            expect(stored.areas.map((area) => String(area.id))).toContain(String(target.id));
        });

        // The chip is the other way out, and it removes what the checkbox added.
        await openZoneStep('areas');
        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`kitchen-zone-area-picker-chip-${String(target.id)}-remove`),
            );
        });
        await saveZone();

        await waitFor(() => {
            expect(stored.areas.map((area) => String(area.id))).not.toContain(String(target.id));
        });
    });

    /**
     * The picker asks for one country: the one its own organisation operates in.
     *
     * `setZoneAreas` refuses an area from anywhere else (`area_country_mismatch`), and the gazetteer
     * is a platform table spanning every market the platform has opened — so a picker that read it
     * whole would offer checkboxes whose save is refused, which is what a real API run found. The
     * country comes off the session's membership, and the assertion is on both halves: the request
     * carries it, and the foreign row never becomes an option.
     */
    it('offers the gazetteer of its own organisation’s country and no other', async () => {
        const listServiceAreas = jest.fn(gazetteerListing(() => [...GAZETTEER, FOREIGN_AREA]));

        await renderStubScreen(<DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    ...zoneEditorReads(() => SEEDED_ZONE),
                    listServiceAreas,
                },
            },
        });
        await openZoneStep('areas');
        await untilVisible('kitchen-zone-area-picker-search');

        expect(listServiceAreas).toHaveBeenCalledWith(
            expect.objectContaining({ countryCode: 'AE' }),
        );

        const local = GAZETTEER[2];
        if (local === undefined) throw new Error('The authored gazetteer is empty.');
        expect(
            screen.queryByTestId(`kitchen-zone-area-picker-option-${String(local.id)}-control`),
        ).toBeTruthy();
        expect(
            screen.queryByTestId(
                `kitchen-zone-area-picker-option-${String(FOREIGN_AREA.id)}-control`,
            ),
        ).toBeNull();
    });

    it('lists every kitchen window read-only, ticked where the zone offers it', async () => {
        await renderStubScreen(<DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: zoneEditorReads(() => SEEDED_ZONE) },
        });
        await openZoneStep('windows');
        await untilVisible(`kitchen-zone-window-${String(LATE_WINDOW.id)}`);

        const box = (id: string) =>
            screen.getByTestId(`kitchen-zone-window-${id}-control`).props.accessibilityState;
        expect(box(String(MORNING_WINDOW.id))).toMatchObject({ checked: true });
        expect(box(String(EVENING_WINDOW.id))).toMatchObject({ checked: true });
        expect(box(String(LATE_WINDOW.id))).toMatchObject({ checked: false });
        expect(
            screen.getByTestId(`kitchen-zone-window-${String(LATE_WINDOW.id)}-inactive`),
        ).toBeTruthy();
        expect(
            screen.getByTestId(`kitchen-zone-window-${String(EVENING_WINDOW.id)}`),
        ).toHaveTextContent(/17:00–20:00/);

        // Assignment only: no name, day or hour controls, and a way to where they are edited.
        expect(screen.queryByTestId('kitchen-zone-window-rows')).toBeNull();
        expect(screen.queryByTestId('kitchen-zone-window-rows-add')).toBeNull();
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-zone-windows-manage'));
        });
        // With the zone as the way back.
        expect(routerMock.__push).toHaveBeenCalledWith(
            '/kitchen/delivery-windows?returnTo=%252Fkitchen%252Fdelivery-zones',
        );
    });

    it('saves a changed assignment with setZoneWindows under the zone’s lock version', async () => {
        let stored: DeliveryZoneAdmin = SEEDED_ZONE;
        const sent: SetZoneWindowsRequest[] = [];

        await renderStubScreen(<DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    ...zoneEditorReads(
                        () => stored,
                        () => [stored],
                    ),
                    setZoneWindows: async (_id, request) => {
                        sent.push(request);
                        stored = assignWindows(stored, request);
                        return stored;
                    },
                },
            },
        });
        await openZoneStep('windows');
        await untilVisible(`kitchen-zone-window-${String(LATE_WINDOW.id)}`);

        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`kitchen-zone-window-${String(EVENING_WINDOW.id)}-control`),
            );
        });
        await act(async () => {
            fireEvent.press(
                screen.getByTestId(`kitchen-zone-window-${String(LATE_WINDOW.id)}-control`),
            );
        });
        await saveZone();

        await waitFor(() => {
            expect(sent).toHaveLength(1);
        });
        expect(sent[0]).toEqual({
            lockVersion: SEEDED_ZONE.meta.lockVersion,
            windowIds: [MORNING_WINDOW.id, LATE_WINDOW.id],
        });
        expect(stored.meta.lockVersion).toBe(SEEDED_ZONE.meta.lockVersion + 1);
    });

    it('starts a new zone with every active window ticked, and saves them once it exists', async () => {
        const created = zone(9, { meta: meta({ lockVersion: 0 }) });
        const sent: { zoneId: string; request: SetZoneWindowsRequest }[] = [];

        await renderStubScreen(<DeliveryZoneEditScreen zone="new" />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    ...zonelessEditorReads(),
                    createZone: async () => created,
                    setZoneWindows: async (zoneIdentifier, request) => {
                        sent.push({ zoneId: String(zoneIdentifier), request });
                        return assignWindows(created, request);
                    },
                },
            },
        });
        await untilVisible('kitchen-zone-name-en-input');
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-zone-name-en-input'), 'New ring');
        });
        // The later steps unlock once the details would save (the currency is derived on load).
        await waitFor(() => {
            expect(
                screen.getByTestId('kitchen-zone-editor-screen-steps-windows').props
                    .accessibilityState,
            ).toEqual(expect.objectContaining({ disabled: false }));
        });
        await openZoneStep('windows');
        await untilVisible(`kitchen-zone-window-${String(LATE_WINDOW.id)}`);

        // Active windows pre-ticked; the withdrawn one is not.
        expect(
            screen.getByTestId(`kitchen-zone-window-${String(MORNING_WINDOW.id)}-control`).props
                .accessibilityState,
        ).toMatchObject({ checked: true });
        expect(
            screen.getByTestId(`kitchen-zone-window-${String(LATE_WINDOW.id)}-control`).props
                .accessibilityState,
        ).toMatchObject({ checked: false });

        await saveZone();
        await waitFor(() => {
            expect(sent).toHaveLength(1);
        });
        expect(sent[0]).toEqual({
            zoneId: String(created.id),
            request: { lockVersion: 0, windowIds: [MORNING_WINDOW.id, EVENING_WINDOW.id] },
        });
    });

    it('offers reload-or-keep when somebody else has moved the zone on', async () => {
        let stored: DeliveryZoneAdmin = SEEDED_ZONE;

        const { repositories } = await renderStubScreen(
            <DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />,
            {
                session: kitchenSession(),
                repositories: {
                    kitchenAdmin: {
                        ...zoneEditorReads(
                            () => stored,
                            () => [stored],
                        ),
                        updateZone: async (_id, request) => {
                            // The server's rule: a stale `lockVersion` is refused rather than
                            // applied over whatever landed in between.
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
                                meta: { ...stored.meta, lockVersion: request.lockVersion + 1 },
                            };
                            return stored;
                        },
                    },
                },
            },
        );
        await untilVisible('kitchen-zone-editor-screen');

        // Somebody else saves the same row: the editor now holds a superseded version, which is
        // exactly the state `If-Match` exists to detect.
        stored = {
            ...stored,
            estimatedMinutes: 99,
            meta: { ...stored.meta, lockVersion: stored.meta.lockVersion + 1 },
        };

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-zone-name-en-input'), 'My version');
        });
        await saveZone();

        await untilVisible('kitchen-zone-editor-screen-conflict-dialog');

        // One attempt, refused: the other tab's write stands and nothing was overwritten.
        expect(repositories.kitchenAdmin.updateZone).toHaveBeenCalledTimes(1);
        expect(stored.name.en).toBe(SEEDED_ZONE.name.en);
        expect(stored.estimatedMinutes).toBe(99);
    });

    it('states what archiving costs, counted from the record', async () => {
        await renderStubScreen(<DeliveryZoneEditScreen zone={String(SEEDED_ZONE.id)} />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: zoneEditorReads(() => SEEDED_ZONE) },
        });
        await untilVisible('kitchen-zone-editor-screen');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-zone-archive'));
        });

        await untilVisible('kitchen-zone-archive-dialog');
        // Counted from what this file authored: one branch, two areas, two windows.
        expect(screen.getByTestId('kitchen-zone-archive-branches')).toHaveTextContent(/1/);
        expect(screen.getByTestId('kitchen-zone-archive-areas')).toHaveTextContent(/2/);
        expect(screen.getByTestId('kitchen-zone-archive-windows')).toHaveTextContent(/2/);
    });

    it('locks the later steps until the zone exists', async () => {
        await renderStubScreen(<DeliveryZoneEditScreen zone="new" />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: zonelessEditorReads() },
        });
        await untilVisible('kitchen-zone-editor-screen');

        // The currency is chosen on the create form and stated afterwards.
        expect(screen.getByTestId('kitchen-zone-currency-select')).toBeTruthy();

        for (const step of ['areas', 'windows'] as const) {
            expect(
                screen.getByTestId(`kitchen-zone-editor-screen-steps-${step}`).props
                    .accessibilityState,
            ).toEqual(expect.objectContaining({ disabled: true }));
        }
        // Pressing one anyway leaves the form where it is.
        await openZoneStep('areas');
        expect(screen.getByTestId('kitchen-zone-details')).toBeTruthy();
    });

    it('renders the designed not-found state for a hand-typed identifier', async () => {
        await renderStubScreen(<DeliveryZoneEditScreen zone="not-a-uuid" />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: zonelessEditorReads() },
        });
        await untilVisible('kitchen-zone-not-found');
    });
});

/* ------------------------------------------------------------------------------------------------
 * The kitchen's delivery windows page
 * ---------------------------------------------------------------------------------------------- */

function windowsPageReads(windows: () => readonly DeliveryWindow[] = () => KITCHEN_WINDOWS) {
    return {
        listDeliveryWindows: async () => windows(),
        listZones: zoneListing(() => [SEEDED_ZONE, UNDECIDED_ZONE]),
    };
}

const windowRowId = (window: DeliveryWindow) =>
    `kitchen-windows-rows-row-window-${String(window.id)}`;

describe('the delivery-windows page', () => {
    it('lists the kitchen’s windows with the zones that offer each', async () => {
        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: windowsPageReads() },
        });
        await untilVisible(windowRowId(LATE_WINDOW));

        await waitFor(() => {
            expect(screen.getByTestId(`${windowRowId(MORNING_WINDOW)}-zones`)).toHaveTextContent(
                'Marina ring',
            );
        });
        expect(screen.getByTestId(`${windowRowId(LATE_WINDOW)}-zones`)).toHaveTextContent(
            /no zone/i,
        );
        // A saved window cannot be deleted — only withdrawn through Offered.
        expect(screen.queryByTestId(`${windowRowId(MORNING_WINDOW)}-remove`)).toBeNull();
        expect(screen.getByTestId(`${windowRowId(LATE_WINDOW)}-active-state`)).toBeTruthy();
    });

    it('leaves an archived window off the list', async () => {
        const archived = deliveryWindow(9, {
            label: { en: 'Old slot', ar: '' },
            isActive: false,
            archivedAt: '2026-10-20T12:00:00Z',
        });
        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: windowsPageReads(() => [...KITCHEN_WINDOWS, archived]) },
        });
        await untilVisible(windowRowId(LATE_WINDOW));

        expect(screen.queryByTestId(windowRowId(archived))).toBeNull();
    });

    it('archives a saved window after asking, and only once its edits are saved', async () => {
        const archiveDeliveryWindow = jest.fn(async (id: DeliveryWindow['id']) => ({
            ...KITCHEN_WINDOWS.find((window) => window.id === id)!,
            isActive: false,
            archivedAt: '2026-10-20T12:00:00Z',
            zoneIds: [],
        }));

        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: { ...windowsPageReads(), archiveDeliveryWindow } },
        });
        await untilVisible(`${windowRowId(MORNING_WINDOW)}-archive`);

        await act(async () => {
            fireEvent.press(screen.getByTestId(`${windowRowId(MORNING_WINDOW)}-archive`));
        });
        await untilVisible('kitchen-windows-archive-dialog');
        // Asking is not doing.
        expect(archiveDeliveryWindow).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-windows-archive-confirm'));
        });
        await untilVisible('kitchen-windows-archived-toast');
        expect(archiveDeliveryWindow).toHaveBeenCalledWith(MORNING_WINDOW.id);
    });

    it('holds Archive back while there are unsaved edits', async () => {
        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: windowsPageReads() },
        });
        await untilVisible(`${windowRowId(MORNING_WINDOW)}-archive`);

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-windows-rows-add'));
        });

        await waitFor(() => {
            expect(screen.queryByTestId(`${windowRowId(MORNING_WINDOW)}-archive`)).toBeNull();
        });
    });

    it('saves only the changed row, and creates an added one in no zone', async () => {
        const updateDeliveryWindow = jest.fn(async (id: DeliveryWindow['id']) => ({
            ...KITCHEN_WINDOWS.find((window) => window.id === id)!,
        }));
        const createDeliveryWindow = jest.fn(async () =>
            deliveryWindow(4, { label: { en: 'Brunch', ar: '' } }),
        );

        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { ...windowsPageReads(), updateDeliveryWindow, createDeliveryWindow },
            },
        });
        await untilVisible(windowRowId(EVENING_WINDOW));

        // Nothing changed yet: nothing to save.
        expect(screen.getByTestId('kitchen-windows-save')).toBeDisabled();

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId(`${windowRowId(EVENING_WINDOW)}-ends-input`),
                '21:00',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-windows-rows-add'));
        });
        const added = 'kitchen-windows-rows-row-window-new-1';
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-label-en-input`), 'Brunch');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-starts-input`), '10:00');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${added}-ends-input`), '12:00');
        });

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-windows-save'));
        });

        await untilVisible('kitchen-windows-saved-toast');
        expect(updateDeliveryWindow).toHaveBeenCalledTimes(1);
        expect(updateDeliveryWindow).toHaveBeenCalledWith(
            EVENING_WINDOW.id,
            expect.objectContaining({ startsAt: '17:00', endsAt: '21:00' }),
        );
        expect(createDeliveryWindow).toHaveBeenCalledTimes(1);
        expect(createDeliveryWindow).toHaveBeenCalledWith(
            expect.objectContaining({
                label: { en: 'Brunch', ar: '' },
                startsAt: '10:00',
                endsAt: '12:00',
                isActive: true,
            }),
        );
    });

    it('puts a refused save’s message on the field the server named (BUG-06)', async () => {
        const message = 'A window that starts needs to end.';
        const updateDeliveryWindow = jest.fn(async () =>
            throwFailure(validationFailure({ ends_at: [message] }, { message: 'Refused.' })),
        );

        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: { ...windowsPageReads(), updateDeliveryWindow } },
        });
        await untilVisible(windowRowId(EVENING_WINDOW));

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId(`${windowRowId(EVENING_WINDOW)}-ends-input`),
                '21:00',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-windows-save'));
        });

        await untilVisible(`${windowRowId(EVENING_WINDOW)}-ends-error`);
        expect(screen.getByTestId(`${windowRowId(EVENING_WINDOW)}-ends-error`)).toHaveTextContent(
            message,
        );
        // Only the row whose write was refused is marked.
        expect(screen.queryByTestId(`${windowRowId(MORNING_WINDOW)}-ends-error`)).toBeNull();
        // The callout still says the save failed; the field carries the reason.
        expect(screen.getByTestId('kitchen-windows-save-error')).not.toHaveTextContent(message);
    });

    it('is read-only without the delivery-zone manage permission', async () => {
        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenManagerSession({
                memberships: [testMembership({ branches: [testBranch()] })],
                activeContext: testActiveContext({ permissions: ['catalogue.view_organisation'] }),
            }),
            repositories: { kitchenAdmin: windowsPageReads() },
        });
        await untilVisible(windowRowId(MORNING_WINDOW));

        expect(screen.queryByTestId('kitchen-windows-save')).toBeNull();
        expect(screen.queryByTestId('kitchen-windows-rows-add')).toBeNull();
        expect(
            screen.getByTestId(`${windowRowId(MORNING_WINDOW)}-weekday-1`).props.accessibilityState,
        ).toMatchObject({ disabled: true });
    });

    it('opens an empty kitchen on an empty state with a way to add the first window', async () => {
        await renderStubScreen(<DeliveryWindowsScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: windowsPageReads(() => []) },
        });
        await untilVisible('kitchen-windows-empty');
        expect(screen.getByTestId('kitchen-windows-empty-add')).toBeTruthy();
    });

    it('renders through the code-split route', async () => {
        await renderStubScreen(<KitchenWindowsRoute />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: windowsPageReads() },
        });
        await untilVisible('kitchen-windows-screen');
    });
});

/* ------------------------------------------------------------------------------------------------
 * The gazetteer picker, at scale
 * ---------------------------------------------------------------------------------------------- */

function PickerHarness({ gazetteer }: { readonly gazetteer: readonly ServiceArea[] }) {
    const [selected, setSelected] = useState<readonly ServiceAreaId[]>([]);
    return (
        <ServiceAreaPicker
            testID="picker"
            gazetteer={gazetteer}
            selected={selected}
            onChange={setSelected}
            canManage
            locale="en"
            truncated={false}
        />
    );
}

describe('the service-area picker at gazetteer scale', () => {
    it('caps the list, says how many are hidden, and narrows on search', async () => {
        const gazetteer = largeGazetteer();
        // No repository overrides: the picker is handed its gazetteer as a prop, so a version that
        // started fetching would fail here with StubNotConfiguredError.
        await renderStubScreen(<PickerHarness gazetteer={gazetteer} />, {
            session: kitchenSession(),
        });
        await untilVisible('picker-search');

        // 125 rows, 100 drawn: the count is honest about both halves.
        expect(screen.getByTestId('picker-count')).toHaveTextContent(/125 of 125/);
        expect(screen.getByTestId('picker-more')).toHaveTextContent(/25/);
        expect(screen.queryByTestId('picker-option-area-0')).toBeTruthy();
        expect(screen.queryByTestId('picker-option-area-124')).toBeNull();

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('picker-search-input'), 'District 125');
        });

        expect(screen.queryByTestId('picker-option-area-124')).toBeTruthy();
        expect(screen.queryByTestId('picker-more')).toBeNull();
    });

    it('keeps a chosen area reachable after the search moves past it', async () => {
        const gazetteer = largeGazetteer();
        await renderStubScreen(<PickerHarness gazetteer={gazetteer} />, {
            session: kitchenSession(),
        });
        await untilVisible('picker-search');

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('picker-search-input'), 'District 101');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('picker-option-area-100-control'));
        });

        // Clear the search: the chosen row is past the cap, and is drawn anyway — otherwise it
        // could never be unselected from the list.
        await act(async () => {
            fireEvent.changeText(screen.getByTestId('picker-search-input'), '');
        });
        expect(screen.queryByTestId('picker-option-area-100')).toBeTruthy();
        expect(screen.getByTestId('picker-chip-area-100')).toBeTruthy();

        await act(async () => {
            fireEvent.press(screen.getByTestId('picker-chip-area-100-remove'));
        });
        expect(screen.queryByTestId('picker-chip-area-100')).toBeNull();
    });

    it('says so when nothing matches, rather than drawing an empty group', async () => {
        await renderStubScreen(<PickerHarness gazetteer={largeGazetteer()} />, {
            session: kitchenSession(),
        });
        await untilVisible('picker-search');

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('picker-search-input'), 'Reykjavík');
        });
        expect(screen.getByTestId('picker-empty')).toBeTruthy();
    });
});

/* ------------------------------------------------------------------------------------------------
 * Branch operating hours
 * ---------------------------------------------------------------------------------------------- */

describe('the kitchen service timings', () => {
    const TIMINGS = {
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
    };

    it('reads the four timings and saves a changed one with the rest', async () => {
        const { repositories } = await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                staffAlerts: {
                    getServiceSettings: async () => TIMINGS,
                    saveServiceSettings: async (saved) => ({ ...saved, pausedUntil: null }),
                },
            },
        });
        await untilVisible('kitchen-service-timings');

        expect(screen.getByTestId('kitchen-service-timings-lead-input').props.value).toBe('120');

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-service-timings-lead-input'), '90');
        });
        // The page's one unsaved marker covers this form too.
        await untilVisible('kitchen-branch-hours-screen-dirty');
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-service-timings-save'));
        });

        await untilVisible('kitchen-service-timings-saved-toast');
        // The pause has its own endpoint: this save does not carry it.
        const { pausedUntil: _pause, ...timings } = TIMINGS;
        expect(repositories.staffAlerts.saveServiceSettings).toHaveBeenCalledWith({
            ...timings,
            orderLeadMinutes: 90,
        });
    });

    it('will not save an empty timing as zero', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                staffAlerts: { getServiceSettings: async () => TIMINGS },
            },
        });
        await untilVisible('kitchen-service-timings');

        await act(async () => {
            fireEvent.changeText(screen.getByTestId('kitchen-service-timings-alarm-input'), '');
        });

        expect(screen.getByTestId('kitchen-service-timings-save')).toBeDisabled();
    });

    it('shows the stored TVA rate and saves a changed one as typed', async () => {
        const { repositories } = await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                staffAlerts: {
                    getServiceSettings: async () => TIMINGS,
                    saveServiceSettings: async (saved) => ({ ...saved, pausedUntil: null }),
                },
            },
        });
        await untilVisible('kitchen-service-timings');

        const rate = screen.getByTestId('kitchen-service-timings-tvaRate-input');
        expect(rate.props.value).toBe('11');

        await act(async () => {
            fireEvent.changeText(rate, '12.5%');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-service-timings-save'));
        });

        await untilVisible('kitchen-service-timings-saved-toast');
        const { pausedUntil: _pause, ...timings } = TIMINGS;
        expect(repositories.staffAlerts.saveServiceSettings).toHaveBeenCalledWith({
            ...timings,
            tvaRatePercent: '12.5',
        });
    });

    it('is not drawn for someone who may only read the week', async () => {
        const { repositories } = await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenManagerSession({
                memberships: [testMembership({ branches: [testBranch()] })],
                activeContext: testActiveContext({ permissions: ['catalogue.view_organisation'] }),
            }),
            repositories: { kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING } },
        });
        await untilVisible('kitchen-branch-hours-screen');

        expect(screen.queryByTestId('kitchen-service-timings')).toBeNull();
        expect(repositories.staffAlerts.getServiceSettings).not.toHaveBeenCalled();
    });
});

describe('the service timings in groups (Opening hours option A)', () => {
    const TIMINGS = {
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
    };

    it('puts each setting in its group, the waits in the order an order meets them', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                staffAlerts: { getServiceSettings: async () => TIMINGS },
            },
        });
        await untilVisible('kitchen-service-timings');

        const orders = within(screen.getByTestId('kitchen-service-timings-group-orders'));
        const waits = within(screen.getByTestId('kitchen-service-timings-group-waits'));
        const owner = within(screen.getByTestId('kitchen-service-timings-group-owner'));
        expect(orders.getByTestId('kitchen-service-timings-lead-input')).toBeTruthy();
        expect(orders.getByTestId('kitchen-service-timings-capacity-input')).toBeTruthy();
        expect(owner.getByTestId('kitchen-service-timings-refund-input').props.value).toBe('50');
        expect(owner.getByTestId('kitchen-service-timings-priceLimit-input')).toBeTruthy();
        expect(owner.getByTestId('kitchen-service-timings-marginTarget-input')).toBeTruthy();

        const order = ['alarm', 'manager', 'owner'].map(
            (copy) => waits.getByTestId(`kitchen-service-timings-${copy}-input`).props.value,
        );
        expect(order).toEqual(['5', '10', '20']);
        // The whole-kitchen scope is said once, on the card, rather than in a sentence.
        expect(screen.getByTestId('kitchen-service-timings-scope')).toHaveTextContent(
            'Whole kitchen',
        );
    });

    it('shows an empty optional limit as off, not as a blank box', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                staffAlerts: { getServiceSettings: async () => TIMINGS },
            },
        });
        await untilVisible('kitchen-service-timings');

        const capacity = screen.getByTestId('kitchen-service-timings-capacity-input');
        expect(capacity.props.value).toBe('');
        expect(capacity.props.placeholder).toBe('No limit');
        expect(
            screen.getByTestId('kitchen-service-timings-marginTarget-input').props.placeholder,
        ).toBe('Off');
    });
});

describe('the branch closures (Opening hours option A)', () => {
    const CHRISTMAS = {
        id: 'closure-1',
        closedFrom: '2099-12-25',
        closedTo: '2099-12-25',
        note: 'Christmas',
    };
    const NEW_YEAR = {
        id: 'closure-2',
        closedFrom: '2099-12-31',
        closedTo: '2100-01-01',
        note: null,
    };

    it('lists the closures as rows, and says when one is a single day', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                kitchenOps: { listBranchClosures: async () => [CHRISTMAS, NEW_YEAR] },
            },
        });
        await untilVisible('kitchen-branch-closures-list');

        const christmas = within(screen.getByTestId('kitchen-branch-closures-list'));
        expect(christmas.getByText('One day')).toBeTruthy();
        expect(christmas.getByText('Christmas')).toBeTruthy();
        // The add form is a pop-up, not three fields above the list.
        expect(screen.queryByTestId('kitchen-branch-closures-from')).toBeNull();
    });

    it('opens the add pop-up and will not add a closure without a first day', async () => {
        const addBranchClosure = jest.fn();
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                kitchenOps: { listBranchClosures: async () => [], addBranchClosure },
            },
        });
        await untilVisible('kitchen-branch-closures-add');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-branch-closures-add'));
        });
        await untilVisible('kitchen-branch-closures-from');

        expect(screen.getByTestId('kitchen-branch-closures-add-save')).toBeDisabled();
        expect(addBranchClosure).not.toHaveBeenCalled();
    });

    it('removes a closure from its row menu only after asking', async () => {
        let rows = [CHRISTMAS, NEW_YEAR];
        const removeBranchClosure = jest.fn(async (id: string) => {
            rows = rows.filter((row) => row.id !== id);
        });
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING },
                kitchenOps: { listBranchClosures: async () => rows, removeBranchClosure },
            },
        });
        await untilVisible('kitchen-branch-closures-row-closure-1-remove');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-branch-closures-row-closure-1-remove'));
        });
        await untilVisible('kitchen-branch-closures-remove-body');
        expect(screen.getByTestId('kitchen-branch-closures-remove-body')).toHaveTextContent(
            /able to order for .+ again/u,
        );
        // Nothing is removed until the confirmation.
        expect(removeBranchClosure).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-branch-closures-remove-confirm'));
        });
        await untilVisible('kitchen-branch-closures-removed-toast');
        expect(removeBranchClosure).toHaveBeenCalledWith('closure-1');
    });
});

describe('the storefront profile', () => {
    const PROFILE = {
        tagline: { en: 'Grilled, never fried', ar: '' },
        description: { en: '', ar: '' },
        cuisines: { en: ['Lebanese'], ar: [] },
    };

    it('reads the copy and saves the cuisines typed with either comma as a list', async () => {
        const { repositories } = await renderStubScreen(<StorefrontProfileScreen />, {
            session: kitchenSession(),
            repositories: {
                staffAlerts: {
                    getStorefrontProfile: async () => PROFILE,
                    saveStorefrontProfile: async (saved) => saved,
                },
            },
        });
        await untilVisible('kitchen-storefront-profile');

        expect(screen.getByTestId('kitchen-storefront-profile-cuisines-en-input').props.value).toBe(
            'Lebanese',
        );

        await act(async () => {
            fireEvent.changeText(
                screen.getByTestId('kitchen-storefront-profile-cuisines-ar-input'),
                'لبناني، مشاوي, ',
            );
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-storefront-profile-save'));
        });

        await untilVisible('kitchen-storefront-profile-saved-toast');
        expect(repositories.staffAlerts.saveStorefrontProfile).toHaveBeenCalledWith({
            ...PROFILE,
            cuisines: { en: ['Lebanese'], ar: ['لبناني', 'مشاوي'] },
        });
    });

    it('refuses a reader', async () => {
        const { repositories } = await renderStubScreen(<StorefrontProfileScreen />, {
            session: kitchenManagerSession({
                memberships: [testMembership({ branches: [testBranch()] })],
                activeContext: testActiveContext({ permissions: ['catalogue.view_organisation'] }),
            }),
        });
        await untilVisible('kitchen-storefront-forbidden');

        expect(screen.queryByTestId('kitchen-storefront-profile')).toBeNull();
        expect(repositories.staffAlerts.getStorefrontProfile).not.toHaveBeenCalled();
    });

    it('is no longer drawn on the opening hours page', async () => {
        const { repositories } = await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING } },
        });
        await untilVisible('kitchen-branch-hours-screen');

        expect(screen.queryByTestId('kitchen-storefront-profile')).toBeNull();
        expect(repositories.staffAlerts.getStorefrontProfile).not.toHaveBeenCalled();
    });
});

describe('the branch operating week', () => {
    it('renders all seven days for the branch already in context', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING } },
        });
        await untilVisible('kitchen-branch-hours-screen');

        for (const weekday of [1, 2, 3, 4, 5, 6, 7]) {
            expect(
                screen.getByTestId(`kitchen-branch-hours-rows-day-${String(weekday)}`),
            ).toBeTruthy();
        }
        // No context band and no week heading: the title and the rows carry the page.
        expect(screen.queryByTestId('kitchen-branch-hours-context')).toBeNull();
        expect(screen.queryByTestId('kitchen-branch-hours-week-summary')).toBeNull();

        // No summary card under the week (2026-11-26): a closed day says so on its own row, and the
        // time zone the times are read in sits beside the week's title.
        expect(screen.queryByTestId('kitchen-branch-hours-summary')).toBeNull();
        const closed = BRANCH_OPERATING.days.find((day) => day.opensAt === null);
        if (closed !== undefined) {
            expect(
                screen.getByTestId(
                    `kitchen-branch-hours-rows-day-${String(closed.weekday)}-closed-badge`,
                ),
            ).toHaveTextContent(/Closed/);
        }
        expect(screen.getByTestId('kitchen-branch-hours-time-zone')).toHaveTextContent(
            BRANCH_OPERATING.timeZone,
        );
    });

    it('clears and disables the time fields when a day is closed, and restores them empty', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING } },
        });
        await untilVisible('kitchen-branch-hours-screen');

        const open = BRANCH_OPERATING.days.find((day) => day.opensAt !== null);
        if (open === undefined) throw new Error('The authored branch is closed all week.');
        const row = `kitchen-branch-hours-rows-day-${String(open.weekday)}`;

        expect(screen.getByTestId(`${row}-opens-input`)).toBeTruthy();

        await setTrading(row, 'closed');

        // Cleared in the same action, and drawn disabled: the column stays where it is with nothing
        // in it, so no field still holding `08:00` shows a time that is not being saved.
        expect(screen.getByTestId(`${row}-opens-input`).props.value).toBe('');
        expect(screen.getByTestId(`${row}-cut-off-input`).props.value).toBe('');
        expect(screen.getByTestId(`${row}-opens-input`).props.editable).toBe(false);
        expect(screen.getByTestId(`${row}-closed-badge`)).toBeTruthy();

        await setTrading(row, 'open');
        expect(screen.getByTestId(`${row}-opens-input`).props.value).toBe('');
        expect(screen.getByTestId(`${row}-opens-input`).props.editable).not.toBe(false);
    });

    it('marks the offending day when a rule is broken, and blocks the save', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING } },
        });
        await untilVisible('kitchen-branch-hours-screen');

        const open = BRANCH_OPERATING.days.find((day) => day.opensAt !== null);
        if (open === undefined) throw new Error('The authored branch is closed all week.');
        const row = `kitchen-branch-hours-rows-day-${String(open.weekday)}`;

        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-opens-input`), '22:00');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-closes-input`), '08:00');
        });

        // Drawn under the field to change — closing before opening is the closing time's fault.
        expect(screen.getByTestId(`${row}-closes-error`)).toBeTruthy();
        expect(screen.queryByTestId(`${row}-opens-error`)).toBeNull();
        expect(
            screen.getByTestId('kitchen-branch-hours-screen-save').props.accessibilityState,
        ).toEqual(expect.objectContaining({ disabled: true }));

        // A cut-off after closing is the second rule, and it is reported on its own day.
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-opens-input`), '08:00');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-closes-input`), '17:00');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-cut-off-input`), '19:00');
        });
        expect(screen.getByTestId(`${row}-cut-off-error`)).toHaveTextContent(/cut-off/i);
        expect(screen.queryByTestId(`${row}-closes-error`)).toBeNull();
    });

    it('copies one day onto every open day, announces it, and saves the week', async () => {
        let stored: BranchOperating = BRANCH_OPERATING;

        const { repositories } = await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: {
                kitchenAdmin: {
                    getBranchOperating: async () => stored,
                    setBranchOperating: async (_branchId, request) => {
                        stored = {
                            ...stored,
                            ...(request.timeZone === undefined
                                ? {}
                                : { timeZone: request.timeZone }),
                            days: request.days,
                            meta: { ...stored.meta, lockVersion: request.lockVersion + 1 },
                        };
                        return stored;
                    },
                },
            },
        });
        await untilVisible('kitchen-branch-hours-screen');

        const open = BRANCH_OPERATING.days.find((day) => day.opensAt !== null);
        const closed = BRANCH_OPERATING.days.find((day) => day.opensAt === null);
        if (open === undefined) throw new Error('The authored branch is closed all week.');
        const row = `kitchen-branch-hours-rows-day-${String(open.weekday)}`;

        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-opens-input`), '09:15');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-closes-input`), '21:45');
        });
        await act(async () => {
            fireEvent.changeText(screen.getByTestId(`${row}-cut-off-input`), '17:30');
        });
        await act(async () => {
            fireEvent.press(screen.getByTestId(`${row}-copy`));
        });

        // A copy that changes four rows below the fold is invisible without an announcement.
        expect(screen.getByTestId('kitchen-branch-hours-rows-announcer')).toHaveTextContent(
            /copied/i,
        );

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-branch-hours-screen-save'));
        });

        await waitFor(() => {
            expect(repositories.kitchenAdmin.setBranchOperating).toHaveBeenCalledWith(
                BRANCH_ID,
                expect.objectContaining({ lockVersion: BRANCH_OPERATING.meta.lockVersion }),
            );
        });

        await waitFor(() => {
            expect(stored.days).toHaveLength(7);
            const openDays = stored.days.filter((day) => day.opensAt !== null);
            expect(openDays.length).toBeGreaterThan(1);
            for (const day of openDays) {
                expect(day.opensAt).toBe('09:15');
                expect(day.orderCutOffAt).toBe('17:30');
            }
        });

        // A day that was closed stays closed, carrying three nulls rather than disappearing.
        if (closed !== undefined) {
            expect(stored.days.find((day) => day.weekday === closed.weekday)).toEqual({
                weekday: closed.weekday,
                opensAt: null,
                closesAt: null,
                orderCutOffAt: null,
            });
        }
    });

    it('warns rather than silently accepting a branch that never trades', async () => {
        await renderStubScreen(<BranchOperatingScreen />, {
            session: kitchenSession(),
            repositories: { kitchenAdmin: { getBranchOperating: async () => BRANCH_OPERATING } },
        });
        await untilVisible('kitchen-branch-hours-screen');

        for (const weekday of [1, 2, 3, 4, 5, 6, 7]) {
            const row = `kitchen-branch-hours-rows-day-${String(weekday)}`;
            const alreadyClosed = screen.queryByTestId(`${row}-closed-badge`) !== null;
            if (!alreadyClosed) {
                // Sequential on purpose: each choice is applied against the state the previous one
                // produced, and firing all seven at once would make the last write win.
                await setTrading(row, 'closed');
            }
        }

        await untilVisible('kitchen-branch-hours-all-closed');
    });
});

/* ------------------------------------------------------------------------------------------------
 * The hub
 * ---------------------------------------------------------------------------------------------- */

describe('the delivery cards on the hub', () => {
    it('offers both families from the Go to list', async () => {
        await renderStubScreen(<KitchenHomeScreen />, {
            session: kitchenSession(),
            repositories: hubRepositories([SEEDED_ZONE, UNDECIDED_ZONE]),
        });
        await untilVisible('kitchen-home-screen');

        await act(async () => {
            fireEvent.press(screen.getByTestId('kitchen-home-section-commercial-more'));
        });
        expect(screen.getByTestId('kitchen-family-delivery-zones')).toBeTruthy();
        expect(screen.getByTestId('kitchen-family-branch-operating')).toBeTruthy();
    });
});
