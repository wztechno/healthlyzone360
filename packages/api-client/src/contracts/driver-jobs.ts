import type { CurrencyCode, IsoDateTime, OrderId } from '@healthy360/domain-types';

/**
 * A driver's own run sheet — the delivery jobs assigned to the signed-in person, the unassigned pool
 * beside them, and the two actions: claim one from the pool, and close one.
 *
 * ## The pool
 *
 * `available` is every projected run nobody has been given (`driver_user_id IS NULL`, `pending`),
 * in the same row shape. There is no driver role, so any member who opens the sheet sees it, and
 * {@link DriverJobsRepository.claimJob} takes one — first tap wins, the second is
 * `resource.conflict`.
 *
 * ## Why this is not a filter on the dispatch board
 *
 * `/delivery/jobs` and `/driver/jobs` read the same table and answer different shapes, and the
 * difference is the point. The board is the organisation's — every driver's jobs, newest first,
 * capped at fifty — and it carries `driver_user_id` because the question it answers is "who has
 * this one?". The run sheet is one driver's, oldest first, and `driver_user_id` is deliberately
 * **absent** from it: it would say the same thing on every row, and that thing is "you".
 *
 * The narrowing is `where driver_user_id = me`, which is ownership rather than authority — which is
 * why the two driver routes carry no permission code at all, only `org.context`. Nothing on this
 * contract may be reached for somebody else's jobs, because there is no call shape that could ask.
 *
 * ## What a row carries, and the one thing it deliberately does not
 *
 * The order's *number*, where it is going in enough detail to find a door, when the run was handed
 * over, the number to ring when the building still cannot be found, and what is still owed.
 * `driverUserId` is absent because it would say the same thing on every row — the caller's own id,
 * which they already have.
 *
 * ## No cursor, no cap, no filters
 *
 * The wire offers none of the three, and that is a fit to the subject rather than an omission a
 * later version fills in: a run sheet is what one person can carry in a car this afternoon. A list
 * that needed paging would be a rota, not a run.
 *
 * `listJobs` therefore answers two plain arrays rather than a `CursorPage`, on the same terms as
 * `KitchenQuotationsRepository.listQuotations` — a `nextCursor: null` field would be a promise of
 * paging this endpoint cannot keep.
 *
 * ## Terminal jobs are simply not on it
 *
 * The endpoint excludes `delivered` and `cancelled`, so the run sheet empties itself as the run is
 * worked. Both values stay in {@link DRIVER_JOB_STATUSES} because they are the wire's vocabulary
 * and the mapper reads it literally — a narrower union here would be a second, quieter copy of the
 * server's filter, and the day the filter changes the two would disagree silently.
 *
 * ## Delivering says how much was collected
 *
 * There is no lock version on a delivery job and therefore no `If-Match` anywhere in this contract,
 * but `deliverJob` is no longer a stamp: what the driver says they took becomes a receipt, so a
 * closed run answers `resource.conflict` and a second tap writes nothing. It is safe to press twice.
 *
 * It answers nothing worth keeping, which is why it answers `void`. The acknowledgement on the wire
 * is `{id, status}` with `status` typed as a bare string — not the enum — so mapping it into a
 * `DriverJob` would mean inventing three fields the server did not send and trusting a fourth it
 * did not type. The run sheet re-reads instead, and re-reading is what the screen wants anyway: the
 * delivered job leaves the list.
 */

/**
 * Dispatch state — where the job is in the organisation's process.
 *
 * `delivered` and `cancelled` are terminal and never appear on a run sheet (see the header); they
 * are here because this is the wire's enum, read whole.
 */
export const DRIVER_JOB_STATUSES = [
    'pending',
    'assigned',
    'in_transit',
    'delivered',
    'failed',
    'cancelled',
] as const;
export type DriverJobStatus = (typeof DRIVER_JOB_STATUSES)[number];

/**
 * What the customer would be told — a second axis rather than a finer {@link DriverJobStatus},
 * because "assigned but not yet collected" and "collected" are the same dispatch state and two
 * different customer messages. The driver's screen shows both for that reason: the first says what
 * the job *is*, the second says what somebody has already been promised about it.
 */
export const DRIVER_JOB_TRACKING_STATUSES = [
    'awaiting_assignment',
    'picked_up',
    'en_route',
    'arrived',
    'delivered',
] as const;
export type DriverJobTrackingStatus = (typeof DRIVER_JOB_TRACKING_STATUSES)[number];

/**
 * Where this run is going, **as the order recorded it at placement** — never as the customer's
 * address book stands now.
 *
 * A customer who edits their address at eight o'clock has not changed where tonight's food is going,
 * and a run sheet reading the live address would send a driver to a door the order was never for.
 *
 * Every field is nullable and the nulls are ordinary rather than faults: an order placed before the
 * snapshot was widened carries no building or floor, an as-soon-as-possible order names no day, and
 * a kitchen that has not named its slots has no window code. The screen renders what it has and
 * omits the rest — an "unknown" line for a floor nobody recorded is noise on a phone held one-handed
 * in a stairwell.
 */
export interface DriverJobDelivery {
    /** The street. What gets somebody to the building. */
    readonly lineOne: string | null;
    readonly building: string | null;
    readonly floor: string | null;
    readonly apartment: string | null;
    /** Free text the customer wrote for the courier. Never parsed. */
    readonly directions: string | null;
    readonly areaNameEn: string | null;
    readonly areaNameAr: string | null;
    readonly windowCode: string | null;
    /** `YYYY-MM-DD`, or `null` on an order that named no day. */
    readonly requestedDate: string | null;
    /** Who to ask for at the door — the account's display name. `null` for a guest or anonymised account. */
    readonly customerName: string | null;
    /**
     * E.164. The number the order was given, else the customer's best live phone — the same number
     * the order desk shows. `null` only when the customer has no phone at all.
     */
    readonly phone: string | null;
}

export interface DriverJob {
    /**
     * The delivery job. Unbranded: no `DeliveryJobId` codec exists in `@healthy360/domain-types`,
     * and this identifier is never compared with, or substituted for, another kind — it is read
     * from a row and handed straight back to `deliverJob`. Same treatment as `KitchenOrderLine.id`.
     */
    readonly id: string;
    /**
     * The order being delivered. Branded, because this one *is* crossed with other surfaces — it is
     * the reference a driver reads out and the kitchen looks up.
     */
    readonly orderId: OrderId;
    /**
     * The number printed on the bag, so a courier can match one to the other.
     *
     * Nullable on the wire and kept nullable here rather than defaulted to the identifier: "this job
     * carries no number" and "here is the number" are different facts, and a screen that wants a
     * heading either way should fall back visibly, at the point of rendering, rather than be handed
     * a UUID wearing the name of a reference somebody could read aloud.
     */
    readonly orderNumber: string | null;
    readonly status: DriverJobStatus;
    readonly trackingStatus: DriverJobTrackingStatus;
    /** The allergens on this order, for the handover. Names only, never the profile's notes or severity. */
    readonly allergyAllergenCodes: readonly string[];
    /**
     * The order's free allergy note, as the desk wrote it. A walk-in has no saved profile, so this is
     * the only allergy record it carries; the driver sees it either way (owner, 3 Nov 2026).
     */
    readonly allergyNote: string | null;
    /** The order's total less its receipts, in {@link DriverJob.currencyCode}. Never negative. */
    readonly amountDueMinor: number;
    readonly currencyCode: CurrencyCode;
    /** `wish` has nothing to collect at the door, whatever it still owes. `null` only on a fault. */
    readonly paymentMethod: string | null;
    /** When this run was handed to the caller. `null` on a job nobody has assigned. */
    readonly assignedAt: IsoDateTime | null;
    /** When the caller said they had collected the food. `null` until they press Picked up. */
    readonly pickedUpAt: IsoDateTime | null;
    /** When the kitchen marked the food ready. Picked up waits for it (HA-28). */
    readonly readyAt: IsoDateTime | null;
    /** Never null itself — see {@link DriverJobDelivery}, whose every field is. */
    readonly delivery: DriverJobDelivery;
}

/** What a driver says when they close a job. */
export interface DeliverDriverJobRequest {
    /**
     * What they took, in minor units. Required on a cash order, and never asked for on WISH. Above
     * what is owed is refused; zero with money owed needs a {@link DeliverDriverJobRequest.note}.
     */
    readonly collectedMinor?: number | undefined;
    /** Free text kept on the job. Up to 1000 characters. */
    readonly note?: string | undefined;
}

/** Why a run came back. */
export const DELIVERY_FAILURE_REASONS = [
    'no_answer',
    'wrong_address',
    'refused',
    'unreachable',
    'other',
] as const;
export type DeliveryFailureReason = (typeof DELIVERY_FAILURE_REASONS)[number];

/** What a driver, or the kitchen for a courier, says when a run comes back. */
export interface FailDeliveryRequest {
    readonly reason: DeliveryFailureReason;
    /** Free text kept on the job. Up to 1000 characters. */
    readonly note?: string | undefined;
}

/** The two lists one read of the run sheet answers. */
export interface DriverRunSheet {
    /** The caller's own live jobs, oldest first. Empty when there is nothing to run. */
    readonly jobs: readonly DriverJob[];
    /** Unassigned `pending` runs the caller may claim, oldest first. Empty without the code for it. */
    readonly available: readonly DriverJob[];
}

export interface DriverJobsRepository {
    listJobs(): Promise<DriverRunSheet>;

    /** How many live runs the caller holds: a number, with no customer behind it. */
    countAssignedJobs(): Promise<number>;

    /**
     * Take an unassigned run. `resource.conflict` when somebody else got there first; the sheet
     * re-reads either way.
     */
    claimJob(jobId: string): Promise<void>;

    /**
     * "Picked up" — the caller has the food and is on their way. Moves the run to `in_transit` and
     * the customer's order to "Out for delivery". `resource.conflict` when it was already picked up.
     */
    pickUpJob(jobId: string): Promise<void>;

    /**
     * Close a job, saying what was collected.
     *
     * Answers nothing — see the header. A closed job is `resource.conflict`, and a job that is not
     * the caller's is `resource.not_found`, which is the same answer as a job that does not exist: the endpoint
     * declines to confirm that somebody else's job is out there.
     */
    deliverJob(jobId: string, request?: DeliverDriverJobRequest): Promise<void>;

    /**
     * The driver could not hand it over. The order stays `confirmed`, a manager is alerted and the
     * run leaves the sheet. `resource.conflict` unless it is `in_transit`.
     */
    failJob(jobId: string, request: FailDeliveryRequest): Promise<void>;
}
