import type {
    AllergenCode,
    CartId,
    IsoDateTime,
    KitchenId,
    MealId,
    Money,
    OrderId,
    PlanDuration,
    PlanVariantId,
    SubscriptionId,
    SubscriptionPlanId,
    SubscriptionState,
} from '@healthy360/domain-types';

import type { DishLineChoices, DishOption } from './dish-options.ts';
import type { KitchenOrderFulfilmentType as FulfilmentType } from './kitchen-orders.ts';

import type { MealSlot, PlanSitting } from './marketplace.ts';
import type { CursorPage, CursorPageRequest } from './pagination.ts';

/**
 * Cart, checkout preview and subscriptions (Prompt 2, "Marketplace meal-plan subscription").
 *
 * **Proposed, not implemented, and deliberately payment-free.** There is no method here that takes
 * a card, a token or a payment-provider reference, and there is no `confirmCheckout`. The prototype
 * previews a checkout and stops; a contract that *could* take a payment is a contract somebody will
 * eventually wire to a live gateway by accident.
 *
 * `previewCheckout` and `previewSubscription` are queries, not commands: they take a proposed
 * configuration and return what it would cost. Nothing is reserved and nothing is charged.
 */

export interface CartItem {
    readonly id: string;
    readonly mealId: MealId;
    readonly kitchenId: KitchenId;
    /** The kitchen's display name, when the line was hydrated from a marketplace meal. */
    readonly kitchenName?: string | undefined;
    readonly name: string;
    readonly quantity: number;
    readonly unitPrice: Money;
    readonly lineTotal: Money;
    readonly allergens: readonly AllergenCode[];
    /** `YYYY-MM-DD`, when the person chose a delivery date for this line. */
    readonly deliveryDate: string | null;
    /** What this line changes about the dish. Empty on a plain line. */
    readonly options?: readonly DishOption[] | undefined;
    readonly note?: string | null | undefined;
}

export interface Cart {
    readonly id: CartId;
    /**
     * The kitchen whose channel this basket is open on. A basket is single-kitchen by construction
     * (its channel belongs to one kitchen), so this is known even while it is empty — which is what
     * lets an add tell "an empty basket at another kitchen" (open the right one) from "a basket of
     * another kitchen's meals" (ask first). Optional: a world that does not model channels leaves it
     * out, and the lines' own `kitchenId` is the answer then.
     */
    readonly kitchenId?: KitchenId | undefined;
    readonly items: readonly CartItem[];
    readonly subtotal: Money;
    readonly itemCount: number;
    readonly updatedAt: IsoDateTime;
}

export interface AddCartItemRequest extends DishLineChoices {
    readonly mealId: MealId;
    readonly quantity: number;
    readonly deliveryDate?: string | undefined;
}

export interface DeliveryAddress {
    readonly label: string;
    readonly line1: string;
    readonly line2: string | null;
    readonly area: string;
    readonly city: string;
    readonly countryCode: string;
    readonly instructions: string | null;
}

export interface DeliverySlot {
    /** Stable slot code, e.g. `morning`. */
    readonly code: string;
    readonly label: string;
    /** `HH:mm`. */
    readonly startsAt: string;
    readonly endsAt: string;
}

export interface PriceLine {
    readonly code: string;
    readonly label: string;
    readonly amount: Money;
    /**
     * On the `tva` line only: the rate it was charged at, as the server stated it (`"11.00"`), so
     * the row is labelled with the real rate and never a hardcoded one.
     */
    readonly ratePercent?: string | undefined;
}

/**
 * A meal that clashes with the customer's declared allergies, by the server's rule — the one
 * subscription generation enforces. `allergen_declared` names the allergens; `excluded` is an
 * ingredient the customer excluded; `unassessed` is a meal with no allergen information at all.
 */
export interface AllergenConflict {
    readonly mealId: MealId;
    readonly reason: 'allergen_declared' | 'excluded' | 'unassessed';
    readonly allergenCodes: readonly string[];
}

export interface CheckoutPreview {
    readonly cartId: CartId;
    readonly lines: readonly PriceLine[];
    readonly subtotal: Money;
    readonly deliveryFee: Money | null;
    readonly discount: Money | null;
    readonly total: Money;
    readonly earliestDeliveryDate: string | null;
    readonly warnings: readonly string[];
    /**
     * The slot codes the address's delivery zone offers. `null` when there is no address or no
     * serving zone — no filtering applies then; `[]` is a zone that offers no slot at all.
     */
    readonly offeredWindowCodes: readonly string[] | null;
    /** The basket's meals that clash with the buyer's allergies. Absent from a world without the rule. */
    readonly allergenConflicts?: readonly AllergenConflict[] | undefined;
    /** Always `true` in the prototype: no payment method is ever attached. */
    readonly paymentDeferred: true;
}

export interface PreviewCheckoutRequest {
    readonly cartId: CartId;
    /**
     * A saved delivery address, exactly as {@link PlaceOrderRequest.addressId} names one — the
     * zone, and the fee it prices, are resolved server-side from the address's service area, so a
     * typed street line would resolve to neither. Omitted when the shopper has not chosen an
     * address yet: the cart screen has no address at all, and the preview reports that absence as
     * a warning (`address_missing`) rather than refusing to price the basket.
     */
    readonly addressId?: string | undefined;
    readonly slotCode?: string | undefined;
    readonly deliveryDate?: string | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * Subscriptions
 * ---------------------------------------------------------------------------------------------- */

export interface SubscriptionConfiguration {
    readonly planId: SubscriptionPlanId;
    readonly variantId: PlanVariantId;
    readonly duration: PlanDuration;
    /** `YYYY-MM-DD`. */
    readonly startDate: string;
    /** ISO weekdays, `1` Monday to `7` Sunday. */
    readonly deliveryWeekdays: readonly number[];
    readonly slotCode: string;
    readonly address: DeliveryAddress;
    /**
     * The customer's meals for every delivery day, chosen before paying. Empty on a subscription
     * read back from the server — its days are {@link CommerceRepository.listSubscriptionDays}.
     *
     * There is no diet or allergen field here on purpose. Neither is a property of a subscription:
     * a plan's diet classification belongs to the plan, and safety comes from the customer's
     * dietary profile, which generation applies to every delivery.
     */
    readonly days: readonly ChosenDay[];
}

/** One sitting of one day, filled with a dish. */
export interface ChosenMeal {
    readonly slot: MealSlot;
    readonly sequence: number;
    readonly mealId: MealId;
}

/** One delivery day's meals — every sitting the configuration serves. */
export interface ChosenDay {
    /** `YYYY-MM-DD`. */
    readonly date: string;
    readonly meals: readonly ChosenMeal[];
}

export interface SubscriptionPreview {
    readonly configuration: SubscriptionConfiguration;
    readonly lines: readonly PriceLine[];
    /** What one delivery day lists at, before the duration discount. */
    readonly perDayListPrice: Money;
    /** What one delivery day costs after the discount — the figure a refund is computed from. */
    readonly perDayPrice: Money;
    /** The per-day price × the delivery days chosen each week. An estimate of a week's spend. */
    readonly weeklyPrice: Money;
    readonly discountPercent: number;
    /**
     * What the run comes to: `perDayPrice × deliveryCount` plus its TVA, both as the server stated
     * them. The TVA is also a `tva` line in {@link lines}, labelled with its rate.
     */
    readonly total: Money;
    readonly firstDeliveryDate: string;
    readonly lastDeliveryDate: string;
    /** The delivery days the run buys — the balance a purchase creates. */
    readonly deliveryCount: number;
    readonly warnings: readonly string[];
    /** The picked meals that clash with the customer's allergies. Absent when none were picked. */
    readonly allergenConflicts?: readonly AllergenConflict[] | undefined;
    readonly paymentDeferred: true;
}

/**
 * The consumable balance, as it appears on the subscription itself.
 *
 * A plan is **a balance of delivery days**, not a calendar range (S1 semantics §1). Twenty days is
 * twenty deliveries; skipping and pausing consume nothing and simply stretch the balance into the
 * future. These three numbers are on `Subscription` rather than only behind
 * {@link CommerceRepository.getSubscriptionBalance} because the backend's own presenter carries
 * them there — a list of subscriptions that had to fire one balance request per row to say "6 of 20
 * left" would be an N+1 invented by the client.
 *
 * `consumed` is a **stored** count, not `total - remaining` recomputed from the ledger: the backend
 * stores it per delivery row, and a skipped delivery is a row that exists and consumed nothing.
 */
export interface SubscriptionDays {
    readonly total: number;
    readonly consumed: number;
    readonly remaining: number;
}

export interface Subscription {
    readonly id: SubscriptionId;
    readonly state: SubscriptionState;
    readonly configuration: SubscriptionConfiguration;
    readonly planName: string;
    readonly kitchenId: KitchenId;
    readonly weeklyPrice: Money;
    /** The balance of delivery days. See {@link SubscriptionDays}. */
    readonly days: SubscriptionDays;
    readonly nextDeliveryDate: string | null;
    /** `YYYY-MM-DD` dates the person has skipped. */
    readonly skippedDates: readonly string[];
    readonly createdAt: IsoDateTime;
    readonly updatedAt: IsoDateTime;
}

export interface CreateSubscriptionRequest {
    readonly configuration: SubscriptionConfiguration;
    /** Recorded so the UI can prove the person saw the terms summary. */
    readonly acknowledgedTerms: boolean;
    /** Saved customer address. Required for API-mode create; mock may use configuration.address. */
    readonly addressId?: string | undefined;
}

/**
 * A pause lasts until the person resumes it. There is no "resume on" date: the platform has no
 * scheduled resume, and a field for one would collect a date nothing ever acts on.
 */
export interface PauseSubscriptionRequest {
    readonly reason?: string | undefined;
}

export interface SkipDayRequest {
    readonly date: string;
    readonly reason?: string | undefined;
}

export interface ChangeAddressRequest {
    readonly address: DeliveryAddress;
    /** Saved customer address id. Required for API-mode change; mock may use `address`. */
    readonly addressId?: string | undefined;
    /** `YYYY-MM-DD` from which the new address applies. Omitted means the next delivery. */
    readonly effectiveFrom?: string | undefined;
}

export interface ChangeSlotRequest {
    readonly slotCode: string;
    readonly deliveryWeekdays?: readonly number[] | undefined;
    readonly effectiveFrom?: string | undefined;
}

/**
 * The order history's page request. Only the cursor and the page size: `GET /me/orders` publishes
 * no filters, and a client-side one dressed as a parameter would page wrongly.
 */
export type MyOrderFilter = CursorPageRequest;

export interface SubscriptionFilter extends CursorPageRequest {
    readonly states?: readonly SubscriptionState[] | undefined;
}

/* ------------------------------------------------------------------------------------------------
 * S1 — the balance, the ledger, cancellation, the weekday and meal editors, and a real quote
 *
 * Every shape below is an *extension* of the surface above rather than a parallel one. The approved
 * semantics (`docs/s1-subscription-semantics-proposal.md`) turn a subscription from "a thing with a
 * weekly price" into "a consumable balance of delivery days with a ledger behind it", and the
 * interface has to be able to say so without a screen inferring anything.
 * ---------------------------------------------------------------------------------------------- */

/**
 * What happened to one day of the balance.
 *
 * Seven states, matching the backend's `SubscriptionDeliveryStatus` exactly. The three `skipped_*`
 * values are separate rather than one `skipped` with a reason field because they mean genuinely
 * different things to the person reading the ledger: `skipped_customer` is a choice they made,
 * `skipped_no_safe_meal` is the allergen rule refusing to substitute (semantics §6) and
 * `skipped_unavailable` is the kitchen. **None of the three consumes a day.**
 */
export const SUBSCRIPTION_DELIVERY_STATUSES = [
    'scheduled',
    'generated',
    'skipped_customer',
    'skipped_no_safe_meal',
    'skipped_unavailable',
    'delivered',
    'cancelled',
] as const;
export type SubscriptionDeliveryStatus = (typeof SUBSCRIPTION_DELIVERY_STATUSES)[number];

/** Why a day was skipped. `null` on every status that is not a skip. */
export const SUBSCRIPTION_SKIP_REASONS = [
    'customer_request',
    'no_safe_meal',
    'unavailable',
] as const;
export type SubscriptionSkipReason = (typeof SUBSCRIPTION_SKIP_REASONS)[number];

/**
 * One row of the delivery ledger.
 *
 * `consumed` is carried rather than derived from `status`. The backend stores it as its own column
 * with a CHECK constraint tying the two together, and a client that recomputed it would be a second
 * implementation of the rule that decides whether somebody's twenty days became nineteen.
 */
export interface SubscriptionDelivery {
    readonly id: string;
    /** `YYYY-MM-DD`. One row per subscription per day — the backend's unique index says so. */
    readonly date: string;
    readonly status: SubscriptionDeliveryStatus;
    readonly consumed: boolean;
    readonly skipReason: SubscriptionSkipReason | null;
    readonly slotCode: string;
}

export interface SubscriptionDeliveryFilter extends CursorPageRequest {
    readonly statuses?: readonly SubscriptionDeliveryStatus[] | undefined;
}

/**
 * The balance read.
 *
 * `perDayPrice` is the **effective** price actually paid — after the duration discount — because
 * that is the number a refund is computed from (semantics §3) and the number a person needs to
 * check the arithmetic on a credit memo. A screen that divided a weekly price by seven would print
 * a different number from the one the refund uses.
 */
export interface SubscriptionBalance {
    readonly subscriptionId: SubscriptionId;
    readonly state: SubscriptionState;
    readonly days: SubscriptionDays;
    readonly perDayPrice: Money;
    /** Days that were scheduled and skipped. They cost nothing and are not in `days.consumed`. */
    readonly skippedDays: number;
    readonly nextDeliveryDate: string | null;
    /** ISO weekdays currently in effect, `1` Monday to `7` Sunday. */
    readonly deliveryWeekdays: readonly number[];
    /** From the plan's `change_cutoff_hours`. The 24-hour rule is configuration, not a constant. */
    readonly changeCutoffHours: number;
}

export interface CancelSubscriptionRequest {
    readonly reason?: string | undefined;
}

/** Cancellation's answer. It is paid per delivery, so no money is held and no credit comes back. */
export interface SubscriptionCancellation {
    readonly subscription: Subscription;
}

export interface SetSubscriptionWeekdaysRequest {
    /** ISO weekdays, `1` Monday to `7` Sunday. Never empty — the backend refuses `weekdays_empty`. */
    readonly deliveryWeekdays: readonly number[];
}

/**
 * Who chose this meal. `repeated` is a day nobody chose for (a skip pushed the balance onto it),
 * filled with the customer's own latest choices for that weekday; `kitchen_default` is a slot the
 * retired plan menu filled.
 */
export const MEAL_CHOICE_SOURCES = [
    'customer',
    'kitchen_default',
    'substituted',
    'repeated',
] as const;
export type MealChoiceSource = (typeof MEAL_CHOICE_SOURCES)[number];

export interface SubscriptionMealChoice {
    /** `YYYY-MM-DD` — the delivery day this choice is for. */
    readonly date: string;
    readonly slot: MealSlot;
    readonly sequence: number;
    readonly mealId: MealId;
    readonly mealName: string;
    readonly source: MealChoiceSource;
}

/**
 * One delivery day of a subscription, from today to the end of the balance, with its meals.
 *
 * `basis` says whether the day has a delivery row (`actual`) or is what the weekdays and the
 * balance say is coming (`projected`). `editable` is the server's answer — the change window is
 * open and nothing has been generated — so a screen never offers a change the write will refuse.
 */
export interface SubscriptionPlanDay {
    readonly date: string;
    readonly basis: 'actual' | 'projected';
    readonly status: string;
    readonly editable: boolean;
    readonly changeDeadline: IsoDateTime;
    readonly meals: readonly SubscriptionMealChoice[];
}

export interface SubscriptionPlanDays {
    /** The sittings every day of this subscription fills, as sold. */
    readonly sittings: readonly PlanSitting[];
    readonly days: readonly SubscriptionPlanDay[];
}

/**
 * Free Selection, choosing ahead of the cut-off.
 *
 * A **replace**, not a merge: the request carries the whole day. The backend deletes the rows whose
 * source is `customer` and writes these, which means "I no longer want a second meal" is expressible
 * — a merge would make removal impossible without a second delete operation.
 */
export interface SetSubscriptionMealChoicesRequest {
    readonly date: string;
    /** Every sitting of the day — the server refuses a partial day as `meals_incomplete`. */
    readonly choices: readonly ChosenMeal[];
}

/** Why a plan cannot be quoted. The backend's own refusal vocabulary, verbatim. */
export const SUBSCRIPTION_QUOTE_REFUSALS = [
    'plan_not_subscription',
    'duration_unknown',
    'duration_not_fixed',
    'duration_not_offered',
    /**
     * Two runs offered for the same configuration with the same number of days.
     *
     * The quote names a run by its day count — the only identity a shopper holds, since the public
     * plan read publishes durations without identifiers — so two runs sharing one cannot be told
     * apart. It is a *kitchen's* configuration mistake rather than a limit on the customer, and the
     * refusal carries the competing codes so the kitchen reading its own error can see which two.
     */
    'duration_ambiguous',
    'pricing_basis_unsupported',
    'unpriced',
] as const;
export type SubscriptionQuoteRefusal = (typeof SUBSCRIPTION_QUOTE_REFUSALS)[number];

export interface SubscriptionQuoteRequest {
    readonly planId: SubscriptionPlanId;
    readonly variantId: PlanVariantId;
    readonly duration: PlanDuration;
    /**
     * The delivery weekdays the person has chosen. Only shapes {@link SubscriptionQuote.earliestStartDate}:
     * the first day the kitchen can start is the first of *these* weekdays outside the cut-off.
     * Omitted, every weekday counts.
     */
    readonly deliveryWeekdays?: readonly number[] | undefined;
}

/**
 * Availability and price, in one read.
 *
 * **This method exists to delete a hack.** Until now the application discovered which weekdays a
 * plan delivers on by pricing the same subscription seven times, once per weekday, and reading
 * which answers carried a `subscription.delivery_day_unavailable` warning
 * (`apps/universal/src/data/commerce-hooks.ts`). That was honest — it used only what the contract
 * published — and it was seven round trips for a fact that belongs on the plan. `availableWeekdays`
 * is that fact.
 *
 * `refusals` is a list rather than a thrown failure because "this plan cannot be subscribed to for
 * that duration" is something a configurator **draws**, not something it crashes on. When it is
 * non-empty the price fields are zero and `available` is false.
 */
export interface SubscriptionQuote {
    readonly planId: SubscriptionPlanId;
    readonly variantId: PlanVariantId;
    readonly duration: PlanDuration;
    readonly available: boolean;
    /** ISO weekdays this plan delivers on. The seven-probe hack's replacement. */
    readonly availableWeekdays: readonly number[];
    /** How many delivery days the duration buys — the balance a purchase would create. */
    readonly days: number;
    readonly listPrice: Money;
    readonly discountPercent: number;
    /** After the discount. This is the number a future refund is computed against. */
    readonly perDayPrice: Money;
    /** After the discount and **before TVA**: `perDayPrice × days`. */
    readonly total: Money;
    /** TVA on one delivery day after the discount; every generated day charges it on top. */
    readonly perDayTva?: Money | undefined;
    /** TVA on the whole run, `perDayTva × days`. Zero when the plan carries none. */
    readonly tva?: Money | undefined;
    /** The rate the TVA was computed at (`"11.00"`); `"0.00"` when there is none. */
    readonly tvaRatePercent?: string | undefined;
    /** Whether this plan lets the customer choose each meal (semantics §7, choose-ahead). */
    readonly allowsFreeSelection: boolean;
    readonly changeCutoffHours: number;
    /**
     * `YYYY-MM-DD` — the first day a subscription on the requested weekdays can start: past the
     * plan's cut-off, on one of those weekdays. The purchase refuses an earlier `startDate` with a
     * `422` rather than moving it, so this is the floor a start-date picker offers. `null` on a
     * refused quote.
     */
    readonly earliestStartDate: string | null;
    readonly refusals: readonly SubscriptionQuoteRefusal[];
}

/** Which sales channel to open the basket on. Omitted means the storefront default (`web-shop`). */
export interface GetCartOptions {
    readonly channelCode?: string | undefined;
    /**
     * The kitchen whose channel to open — a meal's `kitchenId`.
     *
     * Every kitchen trades through its own `web-shop`, so the code alone names a kind of channel,
     * not one. Adding a meal names its kitchen, and the basket opens on that kitchen's channel
     * instead of refusing the meal for belonging to another (browse-03). Omitted, the server
     * returns the basket the person already has open, preferring one with something in it — the
     * header count, the basket page and checkout all mean that one.
     */
    readonly kitchenId?: KitchenId | undefined;
}

export interface CommerceRepository {
    /** `POST /api/v1/carts` creates one lazily; this returns the current cart, creating if needed. */
    getCart(options?: GetCartOptions): Promise<Cart>;
    addCartItem(cartId: CartId, request: AddCartItemRequest): Promise<Cart>;
    removeCartItem(cartId: CartId, itemId: string): Promise<Cart>;

    /** `POST /api/v1/checkouts/preview` — a priced quotation. Reserves nothing, charges nothing. */
    previewCheckout(request: PreviewCheckoutRequest): Promise<CheckoutPreview>;

    /**
     * `POST /api/v1/orders` — turn the priced basket into an order.
     *
     * **Still payment-free, and that is why it may exist.** The one-off order is cash on delivery:
     * placing it creates an obligation to cook and to drive, and takes nothing. That is the whole
     * reason this method can be added to a contract whose header refuses to grow a payment surface
     * — there is no instrument field here, no token, no provider reference, and adding one would be
     * a visible change to this signature rather than a value quietly passed through.
     *
     * `addressId` rather than an address value object: delivery is resolved from the address's
     * service area — a zone, a window, a fee — and a typed street line resolves to none of them.
     * The idempotency key is the repository's business, not the caller's: it is generated per
     * attempt so a retry after a dropped connection returns the order that was already placed
     * instead of placing a second one, and no screen can forget to send it.
     */
    placeOrder(request: PlaceOrderRequest): Promise<PlacedOrder>;

    /**
     * `GET /api/v1/me/orders` — the caller's own one-off orders, newest first.
     *
     * **The same shape a placement answers.** The endpoint serves the customer projection
     * `POST /orders` does, so each row is a {@link PlacedOrder}: an order history row and the
     * confirmation that created it cannot disagree about a line name or a total. The direction is
     * the endpoint's, not a parameter, and there are no filters — a person has tens of orders and
     * the whole history fits in a page or two (the route's own note says why that trade was made).
     *
     * Subscription deliveries are not here. They are a subscription's ledger
     * ({@link CommerceRepository.listSubscriptionDeliveries}), not orders a person placed.
     */
    listMyOrders(filter?: MyOrderFilter): Promise<CursorPage<PlacedOrder>>;

    /**
     * `GET /api/v1/me/orders/{order}` — one of the caller's orders, by **identifier**.
     *
     * Not by the order number, tempting though it is: the number is printed on a receipt that
     * passes through a courier's hands, and a route that accepted it would turn a scrap of paper
     * into an address. Another account's order is a 404, indistinguishable from one that does not
     * exist.
     */
    getMyOrder(orderId: OrderId): Promise<PlacedOrder>;

    /**
     * `POST /api/v1/me/orders/{order}/cancel` — the customer calls off their own order, only while
     * it is still `placed`. Once the kitchen accepts it the server answers `409` with `reason:
     * order_already_accepted`, and the customer contacts the kitchen instead; an order already
     * cancelled is `reason: order_already_cancelled`. Nothing was paid.
     */
    cancelMyOrder(orderId: OrderId): Promise<PlacedOrder>;

    /** `POST /api/v1/subscriptions/preview`. */
    previewSubscription(configuration: SubscriptionConfiguration): Promise<SubscriptionPreview>;

    /** `POST /api/v1/subscriptions`. Creates the subscription record; no payment is taken. */
    createSubscription(request: CreateSubscriptionRequest): Promise<Subscription>;

    getSubscription(subscriptionId: SubscriptionId): Promise<Subscription>;
    listSubscriptions(filter?: SubscriptionFilter): Promise<CursorPage<Subscription>>;

    pause(
        subscriptionId: SubscriptionId,
        request?: PauseSubscriptionRequest,
    ): Promise<Subscription>;
    resume(subscriptionId: SubscriptionId): Promise<Subscription>;
    skipDay(subscriptionId: SubscriptionId, request: SkipDayRequest): Promise<Subscription>;

    changeAddress(
        subscriptionId: SubscriptionId,
        request: ChangeAddressRequest,
    ): Promise<Subscription>;
    changeSlot(subscriptionId: SubscriptionId, request: ChangeSlotRequest): Promise<Subscription>;

    /* ── S1 ──────────────────────────────────────────────────────────────────────────────────── */

    /**
     * `GET /api/v1/subscription-plans/{plan}/quote` — availability and price for a proposed plan.
     *
     * A **query**: it reserves nothing. It replaces `useAllowedDeliveryWeekdaysQuery`'s seven
     * previews with one read (see {@link SubscriptionQuote}).
     */
    getSubscriptionQuote(request: SubscriptionQuoteRequest): Promise<SubscriptionQuote>;

    /** `GET /api/v1/subscriptions/{subscription}/balance`. */
    getSubscriptionBalance(subscriptionId: SubscriptionId): Promise<SubscriptionBalance>;

    /**
     * `GET /api/v1/subscriptions/{subscription}/deliveries` — the ledger.
     *
     * Every day the subscription has had or will have, with what became of it. This is the only
     * place the difference between "you used a day" and "nothing happened that day" is visible, and
     * it is the evidence behind the balance rather than a restatement of it.
     */
    listSubscriptionDeliveries(
        subscriptionId: SubscriptionId,
        filter?: SubscriptionDeliveryFilter,
    ): Promise<CursorPage<SubscriptionDelivery>>;

    /**
     * `POST /api/v1/subscriptions/{subscription}/cancel` — terminal, and it answers with the money.
     *
     * Returns the credit memo it minted, not a boolean. The refund is *unused days × the effective
     * per-day price actually paid* (semantics §3): the discount already enjoyed on delivered days is
     * not clawed back. Nothing is transferred — the memo is settled by hand until PAY1 exists.
     */
    cancelSubscription(
        subscriptionId: SubscriptionId,
        request?: CancelSubscriptionRequest,
    ): Promise<SubscriptionCancellation>;

    /**
     * `PUT /api/v1/subscriptions/{subscription}/weekdays`.
     *
     * Separate from {@link changeSlot}, which could already carry `deliveryWeekdays`, because the
     * two are different decisions with different consequences: a slot change moves the hour, a
     * weekday change re-plans the whole remaining ledger. Refused with `inside_cut_off` when it
     * would touch a delivery less than the plan's cut-off away (semantics §2).
     */
    setSubscriptionWeekdays(
        subscriptionId: SubscriptionId,
        request: SetSubscriptionWeekdaysRequest,
    ): Promise<Subscription>;

    /**
     * `PUT /api/v1/me/subscriptions/{subscription}/choices` — change one day's meals before its
     * cut-off. The whole day, every sitting.
     */
    setSubscriptionMealChoices(
        subscriptionId: SubscriptionId,
        request: SetSubscriptionMealChoicesRequest,
    ): Promise<readonly SubscriptionMealChoice[]>;

    /**
     * `GET /api/v1/me/subscriptions/{subscription}/days` — the customer's meals, day by day, to
     * the end of the balance.
     */
    listSubscriptionDays(subscriptionId: SubscriptionId): Promise<SubscriptionPlanDays>;
}

/** Placed orders. Declared for completeness of the identifier vocabulary; not read in Phase 2. */
export interface OrderReference {
    readonly id: OrderId;
    readonly placedAt: IsoDateTime;
}

export interface PlaceOrderRequest {
    readonly cartId: CartId;
    /** A saved delivery address. The zone, the window and the fee are all resolved from it. */
    readonly addressId: string;
    /** The delivery window the person chose, e.g. `morning`. Empty when they expressed no choice. */
    readonly slotCode?: string | undefined;
    /** `YYYY-MM-DD`. Absent means the earliest the kitchen can manage. */
    readonly deliveryDate?: string | undefined;
    /**
     * The person saw the basket's allergen conflicts and chose to order anyway. Without it the
     * server refuses `allergen_conflict`, re-checked against the allergies as they stand now.
     */
    readonly acknowledgeAllergenConflicts?: boolean | undefined;
}

export const ORDER_STATES = [
    'placed',
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'out_for_delivery',
    'delivered',
    'cancelled',
] as const;
export type OrderState = (typeof ORDER_STATES)[number];

/**
 * When the order reached each step after placement — `null` for a step it has not reached, or whose
 * moment was never recorded (an order the kitchen started before Start was stamped).
 */
export interface OrderStepTimes {
    readonly confirmed: IsoDateTime | null;
    readonly preparing: IsoDateTime | null;
    readonly ready_for_pickup: IsoDateTime | null;
    readonly out_for_delivery: IsoDateTime | null;
    readonly delivered: IsoDateTime | null;
}

export interface PlacedOrderLine {
    readonly id: string;
    readonly name: string;
    readonly quantity: number;
    readonly unitPrice: Money;
    readonly lineTotal: Money;
    /** What the line changed about the dish, as chosen. Empty on a plain line. */
    readonly options?: readonly DishOption[] | undefined;
    readonly note?: string | null | undefined;
}

/**
 * An order that exists.
 *
 * `reference` is the human-quotable string — what somebody writes down, reads over a phone or finds
 * in a confirmation message — and `id` is what the system uses. Both, because conflating them
 * produces either an unreadable reference or a guessable identifier. The shape deliberately mirrors
 * `GuestOrder` (`./guest.ts`): the same person may place one order as a guest and the next as an
 * account holder, and a confirmation screen that had to branch on which would be two screens.
 */
export interface PlacedOrder {
    readonly id: OrderId;
    readonly reference: string;
    readonly state: OrderState;
    readonly lines: readonly PlacedOrderLine[];
    readonly priceLines: readonly PriceLine[];
    readonly total: Money;
    readonly address: DeliveryAddress;
    readonly slotCode: string;
    /** The kitchen's own name for the window, in each language (HA-22); `null` when it named none. */
    readonly slotNames?: { readonly en: string | null; readonly ar: string | null } | undefined;
    readonly deliveryDate: string;
    readonly placedAt: IsoDateTime;
    /** When it reached each later step. Absent on an order built without them (a fixture). */
    readonly stepTimes?: OrderStepTimes | undefined;
    /** `delivery`, `pickup` or `counter`. Absent on an order built without it (a fixture). */
    readonly fulfilmentType?: FulfilmentType | undefined;
}
