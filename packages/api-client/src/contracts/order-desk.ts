import type { AllergenConflict } from './commerce.ts';
import type { MealSlot } from './marketplace.ts';
import type { BranchId, CurrencyCode, IsoDateTime } from '@healthy360/domain-types';

import type { DishChoices, DishOptionDraft, KitchenDishOption } from './dish-options.ts';
import type { DriverJobStatus, DriverJobTrackingStatus } from './driver-jobs.ts';
import type { ServiceArea } from './kitchen-admin.ts';
import type {
    KitchenOrder,
    KitchenOrderFulfilmentType,
    KitchenOrderPaymentMethod,
    KitchenOrderStatus,
} from './kitchen-orders.ts';

/**
 * The Order Desk's queue — the open order book in the order somebody at a desk has to work it.
 *
 * ## Why this is not a filter on `KitchenOrdersRepository.listOrders`
 *
 * The order book is a *book*: every order, newest first, walked with a cursor, and the question it
 * answers is "what did we take last Tuesday?" or "where is H360-…?". This is the *queue*, and the
 * question is "what is next?" — which is a different sort, and on this wire it is a computed one:
 * `due_at` is derived in SQL from the requested day, the delivery window's opening time and the
 * branch's timezone. `CursorPage` re-sorts whatever it constrains (`pagination.ts`), so a cursor and
 * this ordering cannot both be true of one query. The endpoint is therefore **bounded rather than
 * paged** — two hundred rows, with {@link OrderDeskQueueMeta.truncated} when more matched — and this
 * contract carries no cursor for the same reason `KitchenQuotationsRepository.listQuotations`
 * carries none: a `nextCursor: null` field would promise paging that cannot exist here.
 *
 * ## The row is the kitchen's order, plus what the desk needs and the kitchen did not
 *
 * {@link OrderDeskQueueRow} extends {@link KitchenOrder} rather than restating it, because it *is*
 * that order — the same identifier, the same lines, the same `lockVersion` the lifecycle writes
 * send. Three things are added, and each one is a fact the order book has no column for.
 *
 * ## `dueAt` is never null, and that is the whole point of the endpoint
 *
 * An order with no requested day is not scheduled for nothing; it is scheduled for as soon as
 * possible. The server falls through the end of the requested day when the window has no hours,
 * through UTC when no branch was named, and through `placedAt` when the customer named no day at
 * all — so every row sorts, and nothing lands in a silent "unknown" bucket at the bottom. A client
 * must never re-derive it from `delivery.requestedDate`: it would not have the branch's clock.
 *
 * ## Both seats are now filled
 *
 * `payment` and `deliveryJob` were declared as untyped seats while nothing populated them, so the
 * row would not change shape under a screen when they landed. Both have since been filled by the
 * operations that write them, and both are typed here on their own terms.
 *
 * {@link OrderDeskPaymentSummary} is **never null** — an order whose payment position is unknown is
 * not a state this platform reaches, and zero received against a total is a position rather than an
 * absence. {@link OrderDeskDeliveryJob} *is* nullable, and its null is a real answer about three
 * different orders — see its own note.
 *
 * ## `customer` is optional, and its optionality is the disclosure boundary
 *
 * The block is present **only when the caller holds `order.view_customer_contact_organisation`**,
 * and *absent* — not null — without it. That difference is load-bearing: `displayName: null` is a
 * fact about the customer ("this account has been anonymised"), and a screen could not tell that
 * apart from a fact about the reader ("you may not see names") unless the two cases differed in
 * shape. So the field is `?:` here rather than `| null`, and a screen renders an em dash for both —
 * see the queue screen, which must not look broken to a reader who simply is not permitted.
 *
 * That is the whole of the disclosure: a name and a number. No email, no address beyond the delivery
 * snapshot the order book already serves, no allergen declaration, no account identifier to pivot
 * on, and no order history.
 */

/**
 * Which slice of the open book the desk is looking at.
 *
 * Three questions somebody at a desk actually asks, rather than a date range that could express a
 * hundred nobody does. `today` **also carries every order with no requested date at all** — an order
 * whose customer named no day is scheduled for as soon as possible, and a plain range would drop
 * exactly the set nobody has committed to a day yet. `overdue` does not inherit that rule: a
 * dateless order is never late, because there is no day it has missed. `next_7` runs from today to
 * seven days after it, inclusive at both ends.
 */
export const ORDER_DESK_WINDOWS = ['today', 'overdue', 'next_7', 'range'] as const;
export type OrderDeskWindow = (typeof ORDER_DESK_WINDOWS)[number];

/**
 * The two statuses the queue lists, as its own union rather than as `KitchenOrderStatus`.
 *
 * `fulfilled` and `cancelled` are not accepted by the endpoint at all — they are finished with, and
 * they are the order book's business. The `satisfies` keeps this narrowing honest: these two are
 * order statuses, and the day the order machine renames one, this line stops compiling.
 */
export const ORDER_DESK_QUEUE_STATUSES = [
    'placed',
    'confirmed',
] as const satisfies readonly KitchenOrderStatus[];
export type OrderDeskQueueStatus = (typeof ORDER_DESK_QUEUE_STATUSES)[number];

/**
 * The customer's name, and the number somebody can ring them on.
 *
 * Either field may be null on its own — an anonymised account has no name, and a customer who never
 * gave a number has no number. The number is served **verified or not**: a courier ringing about
 * tonight's delivery needs the number the customer gave, not one the platform has proved.
 */
/** One sitting's dish on a plan day: what the subscriber picked. */
export interface OrderDeskPlanMealDish {
    readonly slot: MealSlot;
    readonly sequence: number;
    readonly catalogueItemId: string;
    readonly nameEn: string | null;
    readonly nameAr: string | null;
}

/**
 * A subscriber's plan day that is not an order yet. `scheduled`: the generator has claimed it;
 * `projected`: the plan's weekdays say it is coming. Fewer `meals` than the servings means the rest
 * are not chosen yet.
 */
export interface OrderDeskPlanMeal {
    readonly subscriptionId: string;
    readonly basis: 'scheduled' | 'projected';
    readonly plan: { readonly nameEn: string | null; readonly nameAr: string | null };
    readonly mealsPerDay: number | null;
    readonly snacksPerDay: number | null;
    readonly meals: readonly OrderDeskPlanMealDish[];
    readonly customer?: OrderDeskCustomerContact | undefined;
}

export interface OrderDeskCustomerContact {
    /**
     * The **account's** name, always. There is no snapshot of a name on an order and there should
     * not be: a name is who somebody is, which does not change per delivery.
     */
    readonly displayName: string | null;
    /**
     * E.164, as the contact point stores it.
     *
     * **The number the courier was given, when the order snapshot carries one; the account's
     * primary otherwise.** A delivery order records the contact point the customer nominated *for
     * that delivery*, and the server prefers it — a caller ordering to their mother's flat gives
     * their mother's landline, and the account's primary is then a mobile in somebody's pocket in
     * another building. Every pickup, every counter sale and every delivery placed before the
     * snapshot column existed falls through to the account's own number.
     *
     * A client never re-derives this and has nothing to re-derive it from: the snapshot's contact
     * point is not on the row, deliberately, because the desk needs the number rather than the
     * identifier of the record it came from.
     */
    readonly phone: string | null;
}

/**
 * Where an order stands on being paid — derived on read and **stored nowhere**.
 *
 * `method` is the order's *intended* method, not any receipt's: a desk reads this before the money
 * arrives, because it is how somebody knows what to ask the customer for.
 *
 * **`receipted`, not `paid`.** The word is doing real work. This platform holds no proof that money
 * exists, only that somebody wrote down that it arrived. It is `receivedMinor >= totalMinor`, an
 * inequality in both directions: a part payment leaves it false until the balance lands, and an
 * over-payment does not make it truer.
 */
export interface OrderDeskPaymentSummary {
    readonly method: KitchenOrderPaymentMethod;
    /** The sum of every receipt against this order, in the order's currency. Zero, never null. */
    readonly receivedMinor: number;
    readonly receipted: boolean;
}

/**
 * The run this order became: which driver has it, what state it is in, and when it was handed over.
 *
 * ## `null` is a real answer, and it is true of three different orders
 *
 * A pickup or a counter sale is never driven anywhere. A delivery order still `placed` has no run
 * yet, because a job is projected on *confirm* — the moment a kitchen commits to cook — and a placed
 * order may still be cancelled without a driver hearing about it. And a delivery order confirmed
 * before the delivery chain shipped was never projected and will not be retrospectively.
 *
 * All three read as `null` here, deliberately: the job is the same absence in every case. A screen
 * that needs to tell them apart has {@link KitchenOrder.fulfilmentType} and
 * {@link KitchenOrder.status} on the same row, which is where those two facts already live — and a
 * three-valued "why is there no job" field would be a second, quieter copy of them.
 *
 * ## The statuses are the driver contract's, read whole
 *
 * `status` and `trackingStatus` are {@link DriverJobStatus} and {@link DriverJobTrackingStatus}
 * rather than desk-shaped unions of the same six and five values. There is one delivery job and one
 * wire vocabulary for it; the dispatch seat and the driver's seat differ in *what they may do* with
 * a job, never in what states one can be in. Two copies would agree today and drift the day the
 * wire gains a seventh.
 *
 * ## There is no address here, and no driver name
 *
 * Where the food is going is already on the row's own `delivery` block, and a second copy inside the
 * job would be two answers to one question. `driverUserId` is an identifier and **not** a person a
 * screen can name: no operation on this surface resolves a member to a display name, so a column
 * showing it would be showing a UUID. It is here because it answers "has anybody been given this?",
 * which is the question the desk actually asks.
 */
export interface OrderDeskDeliveryJob {
    /**
     * The job. Unbranded, on the same terms as {@link DriverJob.id}: no `DeliveryJobId` codec exists
     * and this identifier is never crossed with another kind — it is read from a row and handed
     * straight back to {@link OrderDeskRepository.assignDeliveryJob}.
     */
    readonly id: string;
    readonly status: DriverJobStatus;
    readonly trackingStatus: DriverJobTrackingStatus;
    /** `null` until dispatch assigns one. */
    readonly driverUserId: string | null;
    readonly assignedAt: IsoDateTime | null;
    /**
     * The job's **own** validator, carried on the queue row so an assignment has its `If-Match`
     * without re-reading the job.
     *
     * It is not the order's `lockVersion` and the two move independently: assigning a driver
     * deliberately does not touch the order, so a screen holding both must send each to its own
     * write. Crossing them earns a `resource.conflict` on a race nobody entered.
     */
    readonly lockVersion: number;
}

/**
 * The job as it stands after an assignment, with the validator to send next.
 *
 * A superset of what the queue row carries plus `orderId`, which is what the wire answers: a board
 * refreshing one row from this response does not have to reconcile two vocabularies. Nothing here
 * is re-derived — in particular `status` and `trackingStatus` are read from the response rather than
 * assumed to be `assigned`, because what an assignment does to the tracking axis is the server's
 * decision and a client that guessed would tell a customer something nobody promised them.
 */
export interface AssignedDeliveryJob extends OrderDeskDeliveryJob {
    readonly orderId: string;
}

/**
 * Who takes this run.
 *
 * One object carrying the job, the person and the validator — the shape every other lock-versioned
 * write on this client uses ({@link QuoteKitchenQuotationRequest}, the B2B application's writes) —
 * because `lockVersion` is not an optional refinement of the call, it is half of what makes it safe.
 *
 * `driverUserId` deliberately has **no null**: unassigning is a different decision — it would need
 * its own route and its own audit action — and cannot arrive here as an omitted key. The identifier
 * must name an **active member of this organisation**; one that does not is a `422` carrying
 * `details.fields.driver_user_id`, which is a validation failure about the person rather than a
 * refusal about the job.
 */
export interface AssignDeliveryJobRequest {
    /** The job's identifier, from {@link OrderDeskDeliveryJob.id}. */
    readonly jobId: string;
    readonly driverUserId: string;
    /**
     * The **job's** version, from {@link OrderDeskDeliveryJob.lockVersion} — never the order's. The
     * two rows are versioned separately and assigning a driver does not touch the order.
     */
    readonly lockVersion: number;
}

export interface OrderDeskQueueRow extends KitchenOrder {
    /**
     * The instant this order is actually due, as a UTC timestamp, and **never null**. It is what the
     * queue is sorted by and what an ageing badge is measured against. Never re-derived on the
     * client: the fall-through chain runs on the branch's clock, which no screen holds.
     */
    readonly dueAt: IsoDateTime;
    /** Never null. See {@link OrderDeskPaymentSummary}. */
    readonly payment: OrderDeskPaymentSummary;
    /** `null` on three quite different orders — see {@link OrderDeskDeliveryJob}. */
    readonly deliveryJob: OrderDeskDeliveryJob | null;
    /** Absent — not null — without `order.view_customer_contact_organisation`. See the header. */
    readonly customer?: OrderDeskCustomerContact | undefined;
}

/**
 * What the server measured the queue against, echoed because the client did not choose it and
 * cannot derive it.
 */
export interface OrderDeskQueueMeta {
    /** Rows in this response. */
    readonly count: number;
    /** The most rows this operation will ever return. There is no second page. */
    readonly limit: number;
    /**
     * More orders matched than were returned. A screen showing a truncated queue **has to say so**:
     * a silent truncation would hide exactly the backlog the queue exists to surface.
     */
    readonly truncated: boolean;
    readonly window: OrderDeskWindow;
    /** `YYYY-MM-DD` — first day of the `window: 'range'` span; null for the other windows. */
    readonly from: string | null;
    /** `YYYY-MM-DD` — last day of the `window: 'range'` span; null for the other windows. */
    readonly to: string | null;
    /** `YYYY-MM-DD` — the day the window was measured from. */
    readonly today: string;
    /** The IANA zone that day was computed in: the named branch's, or `UTC` when none was named. */
    readonly timezone: string;
    /**
     * Open orders past their due time **across all dates**, whatever this view shows and however
     * many rows it was capped to.
     */
    readonly pastDueCount: number;
    /** Those at least {@link OrderDeskQueueMeta.overdueGraceMinutes} past due. */
    readonly overdueCount: number;
    /** The server's rule, read rather than copied, so a red badge and the count cannot disagree. */
    readonly overdueGraceMinutes: number;
}

/** One bounded queue read. Not a page — see the file header. */
export interface OrderDeskQueue {
    readonly rows: readonly OrderDeskQueueRow[];
    readonly meta: OrderDeskQueueMeta;
}

export interface OrderDeskQueueFilters {
    /** Defaults to `today` server-side when omitted, which is why this is not required here. */
    readonly window?: OrderDeskWindow | undefined;
    /**
     * `YYYY-MM-DD` — first and last day of the span `window: 'range'` looks at, inclusive, past or
     * future (the same day twice is one day). Both required with that window — the server answers
     * `422` without either, or with `to` before `from` — and ignored by the others.
     */
    readonly from?: string | undefined;
    readonly to?: string | undefined;
    /**
     * Narrow to one production site — **and** name the clock `today` is read on. A branch is a
     * place and a place has a working day; unnamed, the day boundary is UTC.
     *
     * A query parameter rather than the `X-Branch-Id` header the stock surfaces use, and
     * deliberately: an organisation-wide desk agent selects no branch at all, so a header that had
     * to be present could not express the organisation-wide read this queue exists to serve.
     */
    readonly branchId?: BranchId | undefined;
    /** Omitted, both open statuses are listed. An empty array means the same thing. */
    readonly statuses?: readonly OrderDeskQueueStatus[] | undefined;
    /**
     * One way of leaving the kitchen. Omitted, all three are listed.
     *
     * **A single value, unlike {@link OrderDeskQueueFilters.statuses}.** The two look alike and are
     * not. The statuses are a *subset* question — a desk watching for unconfirmed work wants
     * `placed` alone, and selecting neither means both. The three fulfilment types are three
     * different jobs done by three different people: a dispatch board wants deliveries, a
     * collection counter wants pickups. Nobody asks for "deliveries and counter sales but not
     * pickups", so an array here would be inventing a question to justify a control.
     */
    readonly fulfilmentType?: OrderDeskFulfilmentType | undefined;
    /** `past_due` lists every order past its due time, whatever its date, in place of the window. */
    readonly lens?: 'past_due' | undefined;
    /** One named delivery slot, by the window's own code. */
    readonly deliveryWindowCode?: string | undefined;
    /**
     * A partial order number, matched case-insensitively — **and nothing else**. Not a name, not a
     * phone number: the queue is reachable by people who may not read either, so a search that
     * matched them would leak the fields the permission gate exists to withhold.
     */
    readonly query?: string | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * The calendar: the same week counted three ways
 * ---------------------------------------------------------------------------------------------- */

/**
 * How much work a day carries, on three separate books.
 *
 * **They are never added together, and there is deliberately no total in this type.** They overlap
 * by construction — a projected day becomes a claimed one, a claimed one becomes an order, and the
 * forecast is optimistic about days a claim already exists for — so a sum over-counts, and a kitchen
 * buying ingredients from that sum over-buys quietly. Three numbers, rendered as three numbers.
 *
 * The naming is the wire's and it is worth keeping: `order` is what exists, `scheduled` is what has
 * been claimed, `projected` is what is merely expected.
 */
export interface OrderDeskCalendarCounts {
    /** Real orders due that day, every non-cancelled status. Dateless orders are counted nowhere. */
    readonly order: number;
    /** Subscription delivery days the generator has claimed and not yet turned into an order. */
    readonly scheduled: number;
    /**
     * **A forecast, not a fact.** Computed from an active subscription's weekday pattern and
     * remaining balance, and no row asserts it: the projection does not consult the generator's own
     * cursor, so after an outage it keeps showing the pattern the customer bought rather than the
     * backlog the kitchen is working. Right for planning, wrong for promising — a screen showing it
     * must **label** it, which is why {@link CALENDAR_FORECAST_BASIS} exists rather than each screen
     * remembering which of the three words meant "guess".
     */
    readonly projected: number;
}

/** The three books, in the order a day is read: what exists, what is claimed, what is expected. */
export const CALENDAR_BASES = ['order', 'scheduled', 'projected'] as const;
export type CalendarBasis = (typeof CALENDAR_BASES)[number];

/**
 * The one basis that is a forecast rather than a record.
 *
 * Named here rather than spelled `=== 'projected'` at each call site, because "which of these is a
 * guess?" is a fact about the wire and not about any one screen — and the day a fourth basis lands,
 * a screen that hard-coded the word would silently stop labelling it.
 */
export const CALENDAR_FORECAST_BASIS: CalendarBasis = 'projected';

/**
 * One delivery slot's share of a day.
 *
 * `code` is the kitchen's own vocabulary, or **`null`** for the day's unslotted work — legitimate on
 * both books, and null rather than an invented placeholder word because any word chosen here would
 * be one a kitchen could also have typed as a real code. The null entry, when present, is last.
 *
 * **Only slots carrying something appear.** A slot missing from a day is therefore a *true zero*,
 * not an unknown: the server walked every day and omitted the empty ones. A screen must not render
 * an em dash for it — see {@link OrderDeskCalendar} for the one case that genuinely is unknown.
 */
export interface OrderDeskCalendarWindow {
    readonly code: string | null;
    readonly counts: OrderDeskCalendarCounts;
}

export interface OrderDeskCalendarDay {
    /** `YYYY-MM-DD`. */
    readonly date: string;
    /** The whole day. Equal to its windows summed **per basis** — never across them. */
    readonly counts: OrderDeskCalendarCounts;
    /** Named slots first, the unslotted bucket last. Empty on a day with nothing on any book. */
    readonly windows: readonly OrderDeskCalendarWindow[];
}

/** What the server answered against, echoed because the client did not choose all of it. */
export interface OrderDeskCalendarMeta {
    /** `YYYY-MM-DD`, inclusive. */
    readonly from: string;
    /** `YYYY-MM-DD`, inclusive. */
    readonly to: string;
    /**
     * How many squares the grid has. A count of **days**, never of work — there is no count of work
     * anywhere in this response, because that would be the total the three bases must not have.
     */
    readonly dayCount: number;
    /**
     * The longest window this operation will answer, counted inclusively. Echoed so a client can
     * bound its own range rather than discover the limit as a `422`.
     */
    readonly maxWindowDays: number;
}

/**
 * A window of days, each counted three ways.
 *
 * **Every day of the requested range is present, including the empty ones** — a calendar with holes
 * is one the client has to reconstruct, and "nothing that day" is itself an answer. That promise is
 * what makes the one unknown case sharp: a screen renders the days *it* derived (a week, a month),
 * and a date that is not in `days` was not answered at all. That is an em dash, never a zero — a
 * zero would say "nothing is due" about a day nobody asked about.
 */
export interface OrderDeskCalendar {
    readonly days: readonly OrderDeskCalendarDay[];
    readonly meta: OrderDeskCalendarMeta;
}

export interface OrderDeskCalendarFilters {
    /** `YYYY-MM-DD`, inclusive. Required — this endpoint has no default window. */
    readonly from: string;
    /** `YYYY-MM-DD`, inclusive. Not before `from`, and no more than `maxWindowDays` after it. */
    readonly to: string;
    /**
     * Narrow every basis to one production site. Omitted, the calendar is organisation-wide.
     *
     * Unlike on the queue it names **no clock**: a calendar's days are the dates customers asked
     * for, which are dates rather than instants, so there is nothing here for a timezone to move.
     */
    readonly branchId?: BranchId | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * What to buy for it
 * ---------------------------------------------------------------------------------------------- */

/**
 * One shelf the window needs something of.
 *
 * Every quantity is a **decimal string**, not a number, and for the reason every other quantity on
 * this client is: a `numeric` column crossed through IEEE-754 is a quantity that stops being the one
 * the server computed. `required` carries six places (the scale the recipe explosion works at) while
 * `onHand`, `reserved`, `available`, `short` and `suggestedBuy` carry four (the scale the stock
 * column stores). The
 * difference is deliberate on the server's side — see the operation — and is passed through here
 * rather than normalised, because rounding a figure to make two columns agree is inventing one.
 *
 * `unitCode` is null when the shelf has no resolved unit. That is a genuine unknown and takes the em
 * dash; the quantities beside it are still real.
 */
export interface OrderDeskRequirement {
    readonly ingredientId: string;
    readonly stockItemId: string;
    /** The shelf's own code. Rows arrive ordered by it. */
    readonly code: string;
    /**
     * The shelf's name, English only — `stock_items` carries one name column, the same field the
     * stock levels list serves as `item_name_en`. Not a translation this operation withheld.
     */
    readonly nameEn: string;
    readonly unitId: string | null;
    readonly unitCode: string | null;
    /** How much the window needs, six decimal places. */
    readonly required: string;
    /**
     * What is physically on the shelf before any claim, four places. `0` is a shelf holding none —
     * never an unknown.
     */
    readonly onHand: string;
    /**
     * How much of `onHand` confirmed production orders have claimed, four places. Carried so a
     * screen can explain the gap between `onHand` and `available` rather than just applying it.
     */
    readonly reserved: string;
    /**
     * `onHand − reserved`, four places — what the window can actually draw on. **May be negative**
     * where more is claimed than is there; render it as it arrives, because clamping it would hide
     * an over-committed shelf.
     */
    readonly available: string;
    /** `max(0, required − available)`, four places, so net of production's claims. Zero is a true zero. */
    readonly short: string;
    /** What to order: buy-up-to-par where a par is set, the bare shortfall otherwise. */
    readonly suggestedBuy: string;
}

/**
 * The part of the window nobody could turn into a number.
 *
 * **Never render this as a zero in the table.** "Buy nothing for that" and "we could not work out
 * what to buy for that" are opposite statements, and the whole reason this arrives as a separate
 * object rather than as rows with empty quantities is that a client cannot then merge them by
 * accident.
 *
 * `days` counts distinct **dates**, not demand items: two orders and a subscription day all failing
 * on one Tuesday is one day the buy list is incomplete for. `reasons` counts, per code, the days
 * that code spoiled — so an elaborate recipe failing on one day does not outweigh a simple one.
 *
 * `reasons` is an open map on purpose. The server's vocabulary today is `meals_not_chosen`,
 * `meal_has_no_recipe`, `no_yield_piece_count`, `unquantified_recipe_line`,
 * `no_ingredient_link`, `no_stock_item`, `no_stock_unit` and `unit_conversion_unsupported`; a code
 * added later must reach a screen as data rather than as a parse failure, so a renderer looks its
 * label up with a fallback to the code itself.
 */
export interface OrderDeskNotComputable {
    readonly days: number;
    readonly reasons: Readonly<Record<string, number>>;
}

/** What the server answered against, echoed because a buy list for the wrong shelf looks identical. */
export interface OrderDeskRequirementsMeta {
    /** `YYYY-MM-DD`, inclusive. */
    readonly from: string;
    /** `YYYY-MM-DD`, inclusive. */
    readonly to: string;
    /** The branch the `available` column is about. Always present — the operation requires it. */
    readonly branchId: string;
    /** The longest window this operation will answer, counted inclusively. */
    readonly maxWindowDays: number;
}

/** A branch's buy list for a window, and the part of that window nobody could compute. */
export interface OrderDeskRequirements {
    readonly requirements: readonly OrderDeskRequirement[];
    readonly notComputable: OrderDeskNotComputable;
    readonly meta: OrderDeskRequirementsMeta;
}

export interface OrderDeskRequirementsFilters {
    /** `YYYY-MM-DD`, inclusive. Required. */
    readonly from: string;
    /** `YYYY-MM-DD`, inclusive. Not before `from`, and no more than `maxWindowDays` after it. */
    readonly to: string;
    /**
     * **Required, unlike every other filter on this contract.** Half the answer is `available`, and
     * there is no honest organisation-wide value for a quantity on a shelf. The branch narrows
     * availability only — the demand stays the whole organisation's book.
     */
    readonly branchId: BranchId;
}

/**
 * The badge behind the buy list: how many ingredients the next seven days are short of.
 *
 * **`count` is `null` when no branch was named, and null is not zero.** Zero shortfalls is good
 * news; not knowing is not news at all, so a badge renders *nothing* for null rather than a
 * reassuring `0`. The window is fixed at seven days server-side and takes no parameter, so two
 * people looking at one hub cannot disagree about how bad things are.
 */
export interface OrderDeskShortfallCount {
    readonly count: number | null;
    readonly branchId: string | null;
}

/** A sum of money in one currency. */
export interface OrderDeskTodayAmount {
    readonly currencyCode: CurrencyCode;
    readonly amountMinor: number;
}

/**
 * The kitchen home's Today card, on the cash report's local day. Every amount is per currency, and
 * nothing adds two.
 */
export interface OrderDeskToday {
    /** `YYYY-MM-DD`, today on {@link OrderDeskToday.timezone}. */
    readonly day: string;
    readonly timezone: string;
    /** Orders placed today and not cancelled. */
    readonly sales: readonly OrderDeskTodayAmount[];
    readonly orders: number;
    /** What the open tills should hold now: the float, counter cash and hand-ins, less refunds. */
    readonly cashExpected: readonly OrderDeskTodayAmount[];
    /** Each till's last count today. */
    readonly cashCounted: readonly OrderDeskTodayAmount[];
    /** Open orders past due by more than the grace. */
    readonly overdue: number;
    /** Open orders past due — the desk's `past_due` lens. */
    readonly pastDue: number;
    readonly cancelled: {
        readonly returned: number;
        readonly wasted: number;
        readonly other: number;
    };
}

/** One item the weekly check found short, as it stood when the check ran. Decimal strings. */
export interface WeeklyStockShortfall {
    readonly stockItemId: string;
    readonly code: string;
    readonly name: string;
    readonly unitCode: string | null;
    readonly required: string;
    readonly available: string;
    readonly short: string;
    readonly suggestedBuy: string;
}

/**
 * The latest weekly stock check for one branch — the scheduler's Monday run of the buy list over
 * the next seven days. A snapshot: it can differ from the live list, which keeps moving.
 */
export interface WeeklyStockCheck {
    readonly id: string;
    readonly branchId: string;
    readonly windowFrom: string;
    readonly windowTo: string;
    readonly checkedAt: string;
    readonly requirementCount: number;
    readonly shortCount: number;
    readonly notComputableDays: number;
    readonly shortfalls: readonly WeeklyStockShortfall[];
}

/* ------------------------------------------------------------------------------------------------
 * The day's takings
 * ---------------------------------------------------------------------------------------------- */

/**
 * What one agent took, one way, in one currency, on one day.
 *
 * ## The currency is part of the row's identity, not an attribute of it
 *
 * The row is `(confirmedBy, method, currencyCode)` — an agent who took cash and a WISH transfer is
 * two rows, and an agent who took dollars and dirhams is two more. That is not normalisation for
 * its own sake: `amountMinorSum` is only meaningful inside one currency, and a shape that let a
 * group span two would be a shape in which a number belonging to no currency could be written. The
 * defence is structural rather than a rule somebody has to remember.
 *
 * ## What this is for, and what it cannot do
 *
 * It is the **till-shift mitigation**. This platform has no shift table: nothing opens a drawer
 * with a float or closes it against a count, so nothing can say whether the cash box balances. What
 * it can say is who took how much, which is what makes the money attributable while the real
 * reconciliation is still a later table.
 */
export interface OrderDeskCashReportRow {
    /** `YYYY-MM-DD` — the local day, on `meta.timezone`, the receipts were confirmed on. Part of the row's identity. */
    readonly day: string;
    readonly confirmedBy: string;
    /**
     * **Null for an agent whose profile was never completed.** They still took the money, so they
     * are still listed — dropping a row to avoid a null would be losing cash from a reconciliation
     * to protect a formatting concern. Renders as an em dash; sorted last by the server.
     */
    readonly displayName: string | null;
    readonly method: KitchenOrderPaymentMethod;
    readonly currencyCode: CurrencyCode;
    /** How many separate receipts make up the sum beside it. Never zero — a row exists because one does. */
    readonly receiptCount: number;
    /** The sum of those receipts, in minor units of {@link OrderDeskCashReportRow.currencyCode}. */
    readonly amountMinorSum: number;
}

/**
 * The same money one level up: one method, one currency, across every agent.
 *
 * Derived by the server from the rows, so a total can never disagree with the table above it.
 * **There is no grand total in this contract and there will not be** — it would have to add
 * currencies, and the only reliable defence against that is a type with nowhere to put it.
 */
export interface OrderDeskCashReportTotal {
    readonly method: KitchenOrderPaymentMethod;
    readonly currencyCode: CurrencyCode;
    readonly receiptCount: number;
    readonly amountMinorSum: number;
}

/** What the report was measured against, echoed because the client chose only half of it. */
export interface OrderDeskCashReportMeta {
    /** `YYYY-MM-DD` — the first day reported. */
    readonly from: string;
    /** `YYYY-MM-DD` — the last day reported, inclusive. */
    readonly to: string;
    /** The site it was narrowed to, or `null` for the whole organisation. */
    readonly branchId: string | null;
    /**
     * The IANA zone the days were measured on: the branch's when one was named, else the
     * organisation's. A screen states it, because otherwise it is implying the reader's own midnight.
     */
    readonly timezone: string;
    /** Every branch, so every till, the kitchen's first branch first. */
    readonly branches: readonly { readonly id: string; readonly name: string }[];
    /** Rows in this response. Not a count of receipts. */
    readonly count: number;
}

/** A window's takings, day by day, by agent and by method. */
/** What came off the takings. Beside the rows, never netted into them. */
export interface OrderDeskCashReportAdjustment {
    readonly day: string;
    /** `courier_expense` is a prepaid run's courier fee: the kitchen paid it, no hand-in carried it. */
    readonly kind: 'refund' | 'receipt_correction' | 'courier_fee' | 'courier_expense' | 'short';
    /** Who recorded a refund, the courier, or the driver who was short. */
    readonly displayName: string | null;
    readonly currencyCode: CurrencyCode;
    readonly entryCount: number;
    readonly amountMinorSum: number;
}

export interface OrderDeskCashReport {
    readonly rows: readonly OrderDeskCashReportRow[];
    readonly totals: readonly OrderDeskCashReportTotal[];
    readonly adjustments: readonly OrderDeskCashReportAdjustment[];
    readonly meta: OrderDeskCashReportMeta;
}

export interface OrderDeskCashReportFilters {
    /**
     * `YYYY-MM-DD`, both inclusive, at most 31 days apart. Each day stays on its own rows, so a
     * week is still read one till-day at a time.
     */
    readonly from: string;
    readonly to: string;
    /**
     * Narrow to one branch's till, resolved as the daily close resolves it, and read the days on
     * that branch's clock. Omitted, the report is organisation-wide on the organisation's clock.
     */
    readonly branchId?: BranchId | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * The people a run can be given to
 * ---------------------------------------------------------------------------------------------- */

/**
 * Somebody who could take tonight's run.
 *
 * This organisation's **active members**, not a driver role: no `driver` template role exists on
 * this platform, and the assign endpoint's own rule is "an active member of this organisation".
 * Listing anything narrower here would offer a picker that refuses half its own rows.
 *
 * `displayName` is null for a member whose account exists but whose profile was never completed.
 * They are still a member and still assignable, so they are listed — with the em dash the platform
 * uses for every other unknown, and sorted after everybody who has a name, because a list that
 * opened with three dashes would look broken rather than incomplete.
 */
export interface OrderDeskDriver {
    readonly userId: string;
    readonly displayName: string | null;
}

/**
 * One driver listing.
 *
 * Carries `limit` as well as the rows for the reason {@link OrderDeskCustomerSearch} does: there is
 * **no second page**, and a screen that showed exactly `limit` rows without saying so would look
 * like it had found them all. A kitchen with more active members than this has an organisation
 * chart rather than a rota.
 */
export interface OrderDeskDrivers {
    readonly rows: readonly OrderDeskDriver[];
    readonly limit: number;
}

/**
 * A slot a desk sale can be booked into: one of the kitchen's **active** delivery windows, by the
 * code the placement's `deliveryWindowCode` takes. Times are kitchen-local `HH:mm`, null on a
 * window somebody named before deciding its hours.
 */
export interface OrderDeskDeliveryWindow {
    readonly code: string;
    readonly nameEn: string;
    readonly nameAr: string;
    readonly startsAt: string | null;
    readonly endsAt: string | null;
}

/* ------------------------------------------------------------------------------------------------
 * Selling: the quote, the placement, and the customer a sale is for
 * ---------------------------------------------------------------------------------------------- */

/**
 * The three shapes a desk sale can take, and the whole of what distinguishes them.
 *
 * `fulfilmentType` decides which of the other fields are **required, forbidden or merely allowed**,
 * and the rule is not soft: a body carrying a field its shape forbids is refused rather than having
 * the field quietly dropped, because a field supplied and ignored means the caller believed
 * something about this order that is not true of it.
 *
 * - `counter` — a walk-in. No address ever. Pays now: {@link PlaceOrderDeskSaleRequest.payment} is
 *   **required**, and the order comes back already `fulfilled`.
 * - `pickup` — collected later. Needs a customer, takes **no** address, pays on collection.
 * - `delivery` — needs a customer **and** one of that customer's addresses; pays at the door.
 *
 * Ordered counter-first because that is the shortest sale and the one a counter makes most often.
 */
export const ORDER_DESK_FULFILMENT_TYPES = [
    'counter',
    'pickup',
    'delivery',
] as const satisfies readonly KitchenOrderFulfilmentType[];
export type OrderDeskFulfilmentType = (typeof ORDER_DESK_FULFILMENT_TYPES)[number];

/**
 * One line as the desk sends it — one tap, or several merged.
 *
 * Both endpoints merge lines naming the same `(article, pack)` into one whose quantity is the sum,
 * first-seen position preserved, because `order_lines` holds one row per article. The client
 * aggregates too, so the number the agent reads out is the number that will be charged.
 */
export interface OrderDeskBasketLine {
    readonly catalogueItemId: string;
    /** `null` for an article sold plain. An article and the same article in a pack are two lines. */
    readonly catalogueItemVariantId: string | null;
    /** A decimal string, never a number — a counter sells 0.35 kg as readily as three coffees. */
    readonly quantity: string;
    /** The dish's free options chosen. Lines made differently do not merge. */
    readonly optionIds?: readonly string[] | undefined;
    readonly note?: string | null | undefined;
}

/** Everything a quote and a sale share. A sale adds only how the customer is paying. */
export interface OrderDeskSaleRequest {
    readonly fulfilmentType: OrderDeskFulfilmentType;
    readonly lines: readonly OrderDeskBasketLine[];
    /**
     * Which branch produces this. **Not a filter**: it decides which cut-off applies and which
     * branch-scoped delivery zone wins, both of which change the answer.
     */
    readonly branchId?: BranchId | undefined;
    /** Required for pickup and delivery. Resolved by identifier, never inferred from the caller. */
    readonly customerAccountId?: string | undefined;
    /** Delivery only, and it must belong to `customerAccountId` — one that does not is a `404`. */
    readonly customerAddressId?: string | undefined;
    /** `YYYY-MM-DD`. Applies to a pickup as well as a delivery; a counter sale has no day. */
    readonly requestedDeliveryDate?: string | undefined;
    readonly deliveryWindowCode?: string | undefined;
    /**
     * Quote an **edit** of this order rather than a new sale: priced on the order's own channel,
     * customer, branch and fulfilment type, keeping its stored zone and fee unless a new address is
     * named, and never refused for a passed cut-off. `fulfilmentType` is still sent (the order's).
     */
    readonly amendingOrderId?: string | undefined;
}

/**
 * The whole basket of an existing order, plus whatever else changed. Every optional field left out
 * keeps what is stored — customer, fulfilment type and branch are fixed for the life of the order,
 * and every line is repriced.
 */
export interface AmendOrderDeskOrderRequest {
    readonly id: string;
    /** The version the screen read — sent as `If-Match`; a stale one is `409 resource.conflict`. */
    readonly lockVersion: number;
    readonly lines: readonly OrderDeskBasketLine[];
    /** A new delivery address, which must belong to the order's customer. */
    readonly customerAddressId?: string | undefined;
    readonly requestedDeliveryDate?: string | undefined;
    readonly deliveryWindowCode?: string | undefined;
    readonly paymentMethod?: KitchenOrderPaymentMethod | undefined;
    /** Omitted keeps the stored note; empty clears it. */
    readonly allergyNote?: string | undefined;
    /** The customer was told about the new basket's conflicts. Every edit re-checks them. */
    readonly acknowledgeAllergenConflicts?: boolean | undefined;
}

/**
 * One thing standing between this basket and a sale, **as data**.
 *
 * Refusals arrive on a `200` from the quote and inside the `409` envelope from the placement — they
 * are not errors, they are the answer. `reason` is a stable machine key; `context` is whatever
 * identifies the offending thing (`catalogueItemId` on a line refusal, `cutOffAt` on a schedule
 * one), carried through untyped because the two endpoints extend that vocabulary together and
 * pinning the context keys per reason would freeze it.
 *
 * Line-level reasons: `item_unknown`, `item_not_published`, `variant_unknown`, `variant_not_active`,
 * `channel_unavailable`, `unpriced`, `currency_mismatch`, `channel_not_trading`. Order-level:
 * `customer_required`, `address_required`, `address_not_applicable`, `address_not_deliverable`,
 * `area_not_served`, `zone_suspended`, `currency_mismatch`, `cut_off_passed`, `branch_closed`,
 * `date_in_the_past`.
 */
export interface OrderDeskRefusal {
    readonly reason: string;
    /** Everything the wire sent alongside `reason`, in wire casing. Rendered, never branched on. */
    readonly context: Readonly<Record<string, unknown>>;
}

/**
 * One line of the quote, priced or explained.
 *
 * The price-bearing fields are **null together** whenever the line was refused: there is no price to
 * show for an article the kitchen has withdrawn, and a zero would read as free. `refusals` says why;
 * an empty array says the line is sellable.
 */
export interface OrderDeskQuoteLine {
    readonly catalogueItemId: string;
    readonly catalogueItemVariantId: string | null;
    /** The **merged** quantity — duplicate taps summed, because that is what will be charged. */
    readonly quantity: string;
    /** Null when the article could not be read at all — another kitchen's, or one since deleted. */
    readonly nameEn: string | null;
    readonly nameAr: string | null;
    readonly unitPriceMinor: number | null;
    /** Rounded once at the line total, so rounding cannot compound across an order. */
    readonly lineTotalMinor: number | null;
    readonly currencyCode: CurrencyCode;
    readonly refusals: readonly OrderDeskRefusal[];
    /** The options and note this line was quoted with, so a row finds its own quote. */
    readonly optionIds?: readonly string[] | undefined;
    readonly note?: string | null | undefined;
    /**
     * Ingredients this line would draw that have stock on quality hold. A warning while free
     * stock is left; beside a `quality_hold` refusal once nothing else is. Empty when nothing is
     * held.
     */
    readonly heldStock?: readonly string[];
    /**
     * What the line is sold with, never refused for, in the refusal shape. Today only
     * `stock_short`: the line needs more than the free stock. Absent on older payloads.
     */
    readonly warnings?: readonly OrderDeskRefusal[];
}

/**
 * What this basket would come to, and everything standing in the way of it.
 *
 * **The totals are summed over the refusal-free lines only**, and they are offered even when the
 * sale cannot proceed, because "drop the soup and it comes to eleven dollars" is the agent's next
 * sentence. They are not what would be charged — that is what {@link OrderDeskQuote.quotable} is
 * for, and it is false whenever *any* refusal exists at all.
 */
export interface OrderDeskQuote {
    readonly lines: readonly OrderDeskQuoteLine[];
    readonly subtotalMinor: number;
    /**
     * **Null rather than zero when no fee applies.** Zero is a fee somebody decided on — a
     * free-delivery zone — and a pickup or a counter sale has no fee at all. Null also when the
     * destination was refused, because an unserved area has no fee to quote.
     */
    readonly deliveryFeeMinor: number | null;
    /** TVA on the lines, included in `totalMinor`; never on the delivery fee. 0 when none. */
    readonly tvaMinor?: number | undefined;
    /** The rate it was charged at (`"11.00"`); `"0.00"` when there is none. */
    readonly tvaRatePercent?: string | undefined;
    readonly totalMinor: number;
    /** The desk channel's own tariff currency. Nothing is ever converted. */
    readonly currencyCode: CurrencyCode;
    /** Order-level refusals — the shape, the destination, the schedule. Line refusals are on lines. */
    readonly refusals: readonly OrderDeskRefusal[];
    readonly quotable: boolean;
    /**
     * The slot codes the delivery address's zone offers. Non-null only for a delivery whose
     * address resolves to a serving zone; `null` means no filtering applies.
     */
    readonly offeredWindowCodes: readonly string[] | null;
    /**
     * The meals that clash with the named customer's allergies. Not refusals, and no part of
     * `quotable`: the sale goes ahead once the agent says the customer was told.
     */
    readonly allergenConflicts: readonly AllergenConflict[];
    /** `kitchen_paused` and `window_full`: a customer is refused, the desk is told and decides. */
    readonly serviceWarnings: OrderDeskQuote['refusals'];
}

/**
 * Money handed over at the counter, recorded as it happens.
 *
 * Present on a `counter` sale and **refused on the other two**, because that is what the three words
 * mean: a walk-in pays now, and a counter order left unpaid would be a pickup wearing the wrong
 * label. A delivery is settled at the door and a pickup on collection, both afterwards through the
 * receipts operation, recorded by whoever actually took the money.
 *
 * **There is no amount.** The receipt is written for exactly the order's total. A discrepancy at the
 * till is a till problem, not an order problem.
 */
export interface OrderDeskCounterPayment {
    /**
     * How the money turned up — deliberately **not** constrained to equal the order's
     * `paymentMethod`. A sale taken as cash and settled by a WISH transfer while the customer stood
     * there is an ordinary evening.
     */
    readonly method: KitchenOrderPaymentMethod;
    /** The transfer identifier on a WISH payment. Confidential at rest. */
    readonly reference?: string | undefined;
    readonly notes?: string | undefined;
}

export interface PlaceOrderDeskSaleRequest extends OrderDeskSaleRequest {
    /** Required on every placement — the intent recorded on the order. */
    readonly paymentMethod: KitchenOrderPaymentMethod;
    /** Required on `counter`, **prohibited** on the other two. A `422` either way. */
    readonly payment?: OrderDeskCounterPayment | undefined;
    /**
     * Delivery only (`422` otherwise): hand the run the placement creates to this person. Needs
     * `order.manage_organisation` (`403` without it) and an active member (`422` otherwise). Omit
     * it to leave the run in the unassigned pool drivers claim from.
     */
    readonly driverUserId?: string | undefined;
    /** Any allergy the customer mentioned. How a walk-in with no profile is covered. */
    readonly allergyNote?: string | undefined;
    /** The customer was told about the basket's conflicts. Refused `allergen_conflict` without it. */
    readonly acknowledgeAllergenConflicts?: boolean | undefined;
}

/** How a customer record came to exist. `staff` is a caller some kitchen wrote down at a desk. */
export const ORDER_DESK_CUSTOMER_ORIGINS = [
    'self_service',
    'guest',
    'b2b_provisioning',
    'staff',
    'import',
] as const;
export type OrderDeskCustomerOrigin = (typeof ORDER_DESK_CUSTOMER_ORIGINS)[number];

/**
 * A customer as the order desk sees them: enough to pick the right one out of a list of five, and
 * nothing more.
 *
 * The disclosure is a name and a number — the same pair the queue row carries, behind the same
 * permission code, because a search revealing more than the queue would make the queue's gating
 * pointless. No email, no account identifier, no addresses, no order history.
 */
export interface OrderDeskCustomer {
    readonly id: string;
    /** Null on an anonymised account. */
    readonly displayName: string | null;
    /** E.164, as the contact point stores it. Served verified or not. */
    readonly phone: string | null;
    readonly origin: OrderDeskCustomerOrigin;
    /** Whether **this** kitchen holds at least one order against the account — a regular. */
    readonly hasOrdersWithOrg: boolean;
}

/**
 * One customer search.
 *
 * Carries `limit` as well as the rows because there is **no second page**: the agent has somebody on
 * the telephone, and the answer to a full list is a longer query. A screen that showed exactly
 * `limit` rows without saying so would look like it had found them all.
 */
export interface OrderDeskCustomerSearch {
    readonly rows: readonly OrderDeskCustomer[];
    readonly limit: number;
}

/** What a chosen customer has declared. `declared: false` is "never asked", not "no allergens". */
export interface OrderDeskCustomerAllergies {
    readonly declared: boolean;
    readonly declaresNoAllergens: boolean;
    readonly allergens: readonly {
        readonly allergenCode: string;
        readonly severity: 'avoidance' | 'intolerance' | 'allergy' | 'anaphylaxis';
    }[];
}

export interface CreateOrderDeskCustomerRequest {
    /** One field rather than a given/family pair — the platform's customer may be a company. */
    readonly displayName: string;
    /**
     * **Required, because a cold caller is a telephone number.** Already in E.164, or a `422`: the
     * platform does not infer a country code from a local number, because guessing would send
     * somebody else's handset a passcode.
     */
    readonly phone: string;
    readonly preferredLanguageCode?: string | undefined;
    readonly countryCode?: string | undefined;
}

/**
 * A correction to a customer the desk can sell to. Each field is keyed on presence: an absent one is
 * left as it is, and at least one must be sent.
 *
 * A new `phone` becomes the account's main number; the old one is retired, not rewritten, so orders
 * already placed keep the number they were given.
 */
export interface UpdateOrderDeskCustomerRequest {
    readonly customerId: string;
    readonly displayName?: string | undefined;
    /** E.164, or a `422` on this field — the create rule. */
    readonly phone?: string | undefined;
}

/**
 * A newly written customer, and who else already answers to that number.
 *
 * `possibleDuplicates` is a **warning, never a refusal**: two customers genuinely share a telephone
 * — a household, a reception desk, an office floor — and refusing would make an existing customer's
 * flatmate unserveable at a counter with somebody waiting. Always present; usually empty.
 */
export interface OrderDeskCustomerCreated {
    readonly customer: OrderDeskCustomer;
    readonly possibleDuplicates: readonly OrderDeskCustomer[];
}

/**
 * An address written down for a customer at the desk.
 *
 * `deliveryAreaId` is a foreign key into the platform gazetteer and **never free text** — matching a
 * typed area name against a delivery zone is how an order gets accepted for somewhere nobody drives
 * to. Whether anybody serves it is answered at save time, as `isDeliverable`.
 */
export interface AddOrderDeskCustomerAddressRequest {
    readonly customerAccountId: string;
    readonly deliveryAreaId: string;
    readonly label?: string | undefined;
    readonly lineOne: string;
    readonly lineTwo?: string | undefined;
    readonly building?: string | undefined;
    readonly floor?: string | undefined;
    readonly apartment?: string | undefined;
    readonly directions?: string | undefined;
    readonly postalCode?: string | undefined;
}

/** The saved address, as much of it as the desk needs to name it again. */
export interface OrderDeskCustomerAddress {
    readonly id: string;
    readonly label: string | null;
    readonly lineOne: string;
    readonly lineTwo: string | null;
    readonly deliveryAreaId: string;
    /**
     * Whether anybody serves this area **today**, recomputed on every read — not the same as "was
     * accepted": a zone can be paused after an address was saved.
     */
    readonly isDeliverable: boolean;
}

/** One delivered run a hand-in can cover. */
export interface CashRun {
    readonly jobId: string;
    readonly orderId: string;
    readonly orderNumber: string;
    readonly deliveredAt: IsoDateTime | null;
    /** The driver's cash from this run, or what the order still owes on a courier's. */
    readonly amountMinor: number;
}

export interface CourierCashRun extends CashRun {
    readonly feeMinor: number;
    /** Owed nothing at the door, or paid by Whish: no cash, and the fee is a kitchen expense. */
    readonly prepaid: boolean;
    readonly reference: string | null;
}

/**
 * The till a sum belongs to, one per branch. Null on a kitchen with no branch, and on rows from
 * before tills were per branch, which count as the kitchen's first branch.
 */
export interface TillBranch {
    readonly branchId: string | null;
    readonly branchName: string | null;
}

export interface DriverCashOwed extends TillBranch {
    readonly driverUserId: string;
    readonly displayName: string | null;
    readonly currencyCode: CurrencyCode;
    readonly collectedMinor: number;
    readonly runs: readonly CashRun[];
}

export interface CourierCashOwed extends TillBranch {
    readonly courierName: string;
    readonly currencyCode: CurrencyCode;
    readonly dueMinor: number;
    /** Fees on cash-on-delivery runs, netted from the hand-in. */
    readonly feeMinor: number;
    /** Fees on prepaid runs, a kitchen expense outside the hand-in. */
    readonly expenseMinor: number;
    readonly runs: readonly CourierCashRun[];
}

export interface CashSettlementRecord extends TillBranch {
    readonly id: string;
    readonly kind: 'driver' | 'courier';
    readonly partyName: string | null;
    readonly currencyCode: CurrencyCode;
    readonly expectedMinor: number;
    readonly feeMinor: number;
    readonly expenseMinor: number;
    readonly handedInMinor: number;
    readonly shortMinor: number;
    readonly shortReason: string | null;
    readonly recordedByName: string | null;
    readonly recordedAt: IsoDateTime;
    readonly signedOffByName: string | null;
    readonly signedOffAt: IsoDateTime | null;
}

export interface OrderDeskSettlements {
    readonly drivers: readonly DriverCashOwed[];
    readonly couriers: readonly CourierCashOwed[];
    /** The last fifty, newest first. */
    readonly settlements: readonly CashSettlementRecord[];
}

export interface RecordCashSettlementRequest {
    readonly jobIds: readonly string[];
    readonly handedInMinor: number;
    /** Required when the hand-in is short. */
    readonly shortReason?: string | undefined;
}

/** A till, by branch and currency, with cash moving since its last close. */
export interface OpenDailyClose extends TillBranch {
    readonly currencyCode: CurrencyCode;
    /** The kitchen's local day the shift opened on. */
    readonly businessDate: string;
    readonly openedAt: IsoDateTime;
    readonly suggestedFloatMinor: number;
    readonly counterCashMinor: number;
    readonly handedInMinor: number;
    readonly cashRefundsMinor: number;
}

export interface DailyCloseRecord extends TillBranch {
    readonly id: string;
    readonly currencyCode: CurrencyCode;
    readonly businessDate: string;
    readonly openedAt: IsoDateTime;
    readonly closedAt: IsoDateTime;
    readonly openingFloatMinor: number;
    readonly counterCashMinor: number;
    readonly handedInMinor: number;
    readonly cashRefundsMinor: number;
    readonly expectedMinor: number;
    readonly countedMinor: number;
    /** Counted less expected. Negative is short. */
    readonly varianceMinor: number;
    readonly varianceReason: string | null;
    readonly recordedByName: string | null;
    readonly signedOffByName: string | null;
    readonly signedOffAt: IsoDateTime | null;
}

/**
 * Every till's closes on one local day, in one currency. Cash moved and variance sum every shift;
 * counted is each till's last count of the day.
 */
export interface DailyCloseTotal {
    readonly businessDate: string;
    readonly currencyCode: CurrencyCode;
    readonly tillCount: number;
    readonly counterCashMinor: number;
    readonly handedInMinor: number;
    readonly cashRefundsMinor: number;
    readonly countedMinor: number;
    readonly varianceMinor: number;
}

export interface OrderDeskCloses {
    /** The clock the business dates are read on. */
    readonly timezone: string;
    /** Every branch, so every till, the kitchen's first branch first. */
    readonly branches: readonly { readonly id: string; readonly name: string }[];
    readonly open: readonly OpenDailyClose[];
    /** The kitchen total per local day, newest first. */
    readonly totals: readonly DailyCloseTotal[];
    /** The last fifty, newest first. */
    readonly closes: readonly DailyCloseRecord[];
}

export interface RecordDailyCloseRequest {
    /** The till counted. Null is the kitchen's first branch. */
    readonly branchId: string | null;
    readonly currencyCode: CurrencyCode;
    readonly openingFloatMinor: number;
    readonly countedMinor: number;
    /** Required when the count is short. */
    readonly varianceReason?: string | undefined;
}

export interface OrderDeskRepository {
    /** What can be changed about a dish, with its portions at the counter's prices. */
    getDishChoices(itemId: string): Promise<DishChoices>;
    /** The kitchen's list of a dish's free options. */
    listDishOptions(itemId: string): Promise<readonly KitchenDishOption[]>;
    replaceDishOptions(
        itemId: string,
        options: readonly DishOptionDraft[],
    ): Promise<readonly KitchenDishOption[]>;

    getCloses(): Promise<OrderDeskCloses>;
    recordClose(request: RecordDailyCloseRequest): Promise<DailyCloseRecord>;
    /** A manager accepts a short close. */
    signOffClose(closeId: string): Promise<DailyCloseRecord>;
    getSettlements(): Promise<OrderDeskSettlements>;
    recordSettlement(request: RecordCashSettlementRequest): Promise<CashSettlementRecord>;
    /** A manager accepts a short hand-in. */
    signOffSettlement(settlementId: string): Promise<CashSettlementRecord>;

    /**
     * The open queue in due order, capped, with the day and clock it was measured against.
     *
     * Answers {@link OrderDeskQueue} rather than a bare array because `meta.truncated` is not
     * decoration — a screen that dropped it would show a capped list as if it were the whole one.
     */
    listQueue(filters?: OrderDeskQueueFilters): Promise<OrderDeskQueue>;

    /**
     * The same days counted on three separate books.
     *
     * `from` and `to` are **required**: this operation has no default window, because a calendar
     * with an implied range is one whose caller cannot say what it drew. The range is capped
     * server-side (`meta.maxWindowDays`, sixty days at the time of writing) and a longer one is a
     * `422` rather than a truncation — a silently shortened calendar would be a screen quietly
     * lying about the far end of the month.
     *
     * Answers {@link OrderDeskCalendar} rather than a bare array of days for the queue's reason:
     * `meta` carries the answer's own terms, and `maxWindowDays` in particular is what lets a
     * screen bound its next request instead of discovering the ceiling by hitting it.
     */
    listCalendar(filters: OrderDeskCalendarFilters): Promise<OrderDeskCalendar>;

    /**
     * One day's plan meals that are not orders yet, one row per subscriber, with the dishes each
     * has picked — the calendar's plan-meal count for that day, opened. A day already turned into
     * an order is absent (its order is on the book). `customer` is present only for a caller who
     * may see contact details.
     */
    listPlanMeals(day: string, branchId?: BranchId): Promise<readonly OrderDeskPlanMeal[]>;

    /**
     * What one branch must buy to cook a window, and the part of that window nobody could compute.
     *
     * `branchId` is **required** here where it is optional everywhere else on this contract, and the
     * signature enforces it rather than leaving it to the server's `422`: a screen that could ask
     * this question without a branch would have to decide what an organisation-wide `available`
     * means, and there is no answer — summing three sites' shelves says a kitchen has flour while
     * the one that needs it has none.
     *
     * Answers {@link OrderDeskRequirements} rather than a bare array for the calendar's reason, plus
     * one of its own: `notComputable` must arrive *beside* the rows rather than inside them, because
     * a hole rendered as a zero quantity is the single worst mistake a buy list can make.
     *
     * The window is capped server-side at `meta.maxWindowDays` (thirty-one at the time of writing —
     * shorter than the calendar's sixty, because a buy list beyond a month is speculation) and a
     * longer one is a `422` naming `to` rather than a silent truncation.
     */
    listRequirements(filters: OrderDeskRequirementsFilters): Promise<OrderDeskRequirements>;

    /**
     * How many ingredients the next seven days are short of — the hub badge.
     *
     * `branchId` is optional here and required on {@link OrderDeskRepository.listRequirements}, which
     * is the whole point: a badge nobody asked for must not be an error because the manager holds an
     * organisation-wide membership. Omitted, the answer is `count: null`, and **a null count renders
     * as nothing at all** — see {@link OrderDeskShortfallCount}.
     *
     * The window is the server's and takes no parameter. Cheap enough to poll on a hub, and answered
     * against the application clock rather than the branch's.
     */
    countRequirementShortfalls(branchId?: BranchId | undefined): Promise<OrderDeskShortfallCount>;

    /** The kitchen home's Today card. `branchId` narrows to one till. Behind `order.manage_organisation`. */
    getToday(branchId?: BranchId | undefined): Promise<OrderDeskToday>;

    /**
     * The latest weekly stock check for one branch, or `null` when none is named or it has never
     * been checked — and null is not an all-clear.
     */
    getWeeklyStockCheck(branchId?: BranchId | undefined): Promise<WeeklyStockCheck | null>;

    /**
     * The people {@link OrderDeskRepository.assignDeliveryJob} will accept.
     *
     * This organisation's active members, named where a name exists. It exists so that assigning a
     * run is a choice between people rather than a typed identifier: the assign endpoint takes a
     * `driver_user_id` that must name an active member, and until this operation landed the only
     * control a screen could offer was a free-text box for a UUID.
     *
     * Bounded and unpaged — see {@link OrderDeskDrivers}. Read when a picker opens rather than kept
     * warm: the membership of a kitchen changes on the timescale of employment, and the answer is
     * only ever wanted at the moment somebody is choosing.
     */
    listDrivers(): Promise<OrderDeskDrivers>;

    /** This kitchen's active delivery windows, in display order — the desk sale's slot choice. */
    listDeliveryWindows(): Promise<readonly OrderDeskDeliveryWindow[]>;

    /**
     * The areas a desk sale can be delivered to: those this kitchen's **active, organisation-wide**
     * zones claim — what the desk's quote would accept, since a desk sale states no branch. The
     * address picker reads this rather than the whole gazetteer, so an agent is never offered a
     * place the save would refuse with `address.area_not_served`.
     */
    listDeliveryAreas(): Promise<readonly ServiceArea[]>;

    /**
     * A window's takings, day by day, by agent, method and currency — **the till-shift mitigation**.
     *
     * The desk takes cash and this platform has no shift table: nothing opens a drawer with a float
     * or closes it against a count, so nothing here can say whether the box balances. What it can
     * say is who took how much, which is what keeps the money attributable until a real drawer
     * reconciliation exists.
     *
     * Answers {@link OrderDeskCashReport} rather than a bare array for the calendar's reason plus one
     * of its own: `meta.timezone` is the clock the days were cut on, which a client cannot derive
     * and can name rather than imply the reader's own midnight. `totals` arrives beside the rows rather than being summed
     * on the client, because summing per method is only legal inside one currency and a client that
     * did it would eventually add two.
     *
     * Requires `order.manage_organisation` — a manager's reconciliation of their agents' takings.
     */
    getCashReport(filters: OrderDeskCashReportFilters): Promise<OrderDeskCashReport>;

    /**
     * What this basket would come to. **The only price authority on this surface.**
     *
     * No client ever computes a desk total: the tariff that prices the counter is resolved
     * server-side through the desk channel's own price lists, in priority order, and a number
     * derived any other way would disagree with the sale that follows it. Refusals come back on a
     * `200` as data.
     */
    quoteSale(request: OrderDeskSaleRequest): Promise<OrderDeskQuote>;

    /**
     * Sell it.
     *
     * Answers the order as the kitchen sees it: `placed` on a delivery or a pickup, and **already
     * `fulfilled`** on a counter sale — one call performs the whole till transaction, so there is
     * nothing left for the agent to do afterwards. A refused placement is a `409`
     * `order.placement_refused` carrying its reasons; it is **never** retried automatically.
     */
    placeSale(request: PlaceOrderDeskSaleRequest): Promise<KitchenOrder>;

    /**
     * Edit a placed order: `PATCH` with `If-Match`, no idempotency key (the validator is the replay
     * guard). A stale version is `409 resource.conflict`; a refused edit is `409
     * order.placement_refused` with its reasons, including `order_not_amendable` and
     * `total_below_paid`.
     */
    amendOrder(request: AmendOrderDeskOrderRequest): Promise<KitchenOrder>;

    /**
     * Find the customer this sale is for. **Three characters minimum** — the server refuses less
     * with a `422`, and the screen mirrors the gate so a two-letter query is a hint rather than an
     * error.
     */
    searchCustomers(query: string): Promise<OrderDeskCustomerSearch>;

    /** Take a dish off today, or put it back: one row on the kitchen's calendar. */
    setItemOffToday(itemId: string, off: boolean): Promise<void>;

    /** What the chosen customer has declared. The server records the read. */
    getCustomerAllergies(customerId: string): Promise<OrderDeskCustomerAllergies>;

    /** Write down a cold caller. Answers the new row **and** who else already has that number. */
    createCustomer(request: CreateOrderDeskCustomerRequest): Promise<OrderDeskCustomerCreated>;

    /**
     * Correct a customer's name, number or both, instead of writing them down a second time.
     * Answers the corrected row and who else already has the new number.
     */
    updateCustomer(request: UpdateOrderDeskCustomerRequest): Promise<OrderDeskCustomerCreated>;

    /**
     * Add an address to a customer, for a delivery.
     *
     * There is no operation to *list* a customer's addresses from the desk, so every delivery taken
     * here writes the destination down as the caller gives it. See the sale screen's own note.
     */
    addCustomerAddress(
        request: AddOrderDeskCustomerAddressRequest,
    ): Promise<OrderDeskCustomerAddress>;

    /**
     * Give a run to a driver — **the one write on this surface that is lock-versioned**.
     *
     * `request.lockVersion` is the *job's*, read from {@link OrderDeskQueueRow.deliveryJob}, never
     * the order's: the two rows have separate validators and assigning a driver does not touch the
     * order. It is required, and required by this signature rather than by the server alone — the
     * endpoint answers `428 request.precondition_required` when the header is absent, which is a
     * round trip spent learning something the caller already held.
     *
     * Three refusals are worth telling apart at the call site, and all three arrive as failures
     * rather than as data (this is a write, not a quote):
     *
     * - **`409 resource.conflict`** — two different situations under one code. A lost race carries
     *   `currentLockVersion`, which is the value to reload against. A job that has already finished
     *   carries **none**: the endpoint names the terminal state in `details.status`, but
     *   `contracts/failure.ts` normalises this code down to the optional version and drops the rest,
     *   so on this client the two are told apart by whether a number came back. That is the right
     *   distinction anyway — re-reading will not make a delivered job assignable.
     * - **`422 validation.failed`** — `fields.driver_user_id`: the named person is not an active
     *   member here. A fact about the *person*, correctable in a picker.
     * - **`404`** — another organisation's job, decided before the body is read. Never a `403`,
     *   because confirming that the identifier names something real is itself a disclosure.
     *
     * Answers the job with its **new** validator, so a board can offer a reassignment immediately
     * without a re-read.
     *
     * The people this call names are listed by {@link OrderDeskRepository.listDrivers}, which is
     * what turns the `driverUserId` from a UUID somebody types into a person somebody picks. Before
     * that operation existed there was no directory anywhere on the wire, and this method sat
     * implemented and unreachable for exactly that reason.
     */
    assignDeliveryJob(request: AssignDeliveryJobRequest): Promise<AssignedDeliveryJob>;
}
