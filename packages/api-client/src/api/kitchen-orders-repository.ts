import {
    AllergenCode,
    BranchId,
    DeliveryZoneId,
    OrderId,
    PriceListId,
    isCurrencyCode,
} from '@healthy360/domain-types';
import type { CurrencyCode, IsoDateTime } from '@healthy360/domain-types';

import type {
    OrderComplaint,
    RecordComplaintRequest,
    UpdateComplaintRequest,
} from '../contracts/complaints.ts';
import type {
    CancelKitchenOrderRequest,
    CloseFailedDeliveryRequest,
    DecideOrderRefundRequest,
    FailKitchenOrderDeliveryRequest,
    HandToCourierRequest,
    KitchenDisplay,
    KitchenOrder,
    KitchenOrderBookRow,
    KitchenOrderDelivery,
    KitchenOrderFilters,
    KitchenOrderLine,
    KitchenOrderPage,
    KitchenOrderPaymentReceipt,
    KitchenOrderPaymentSummary,
    KitchenOrdersRepository,
    KitchenOrderTransitionRequest,
    OrderRefundLedger,
    RecordOrderRefundRequest,
    RecordedKitchenOrderPayment,
    RecordKitchenOrderPaymentRequest,
    RedeliverKitchenOrderRequest,
} from '../contracts/kitchen-orders.ts';
import type {
    KitchenDisplayEnvelope,
    KitchenOrder as WireKitchenOrder,
    KitchenOrderBookRow as WireKitchenOrderBookRow,
    KitchenOrderDelivery as WireKitchenOrderDelivery,
    KitchenOrderLine as WireKitchenOrderLine,
    OrderComplaint as WireOrderComplaint,
    OrderPaymentReceipt as WireOrderPaymentReceipt,
    OrderRefundLedgerEnvelope,
    OrderPaymentSummary as WireOrderPaymentSummary,
    PaginationMeta,
    StorePaymentReceiptRequest,
} from '../generated/types.ts';
import { generateRequestId } from './config.ts';
import { failureBody } from './driver-jobs-repository.ts';
import { mapDishOption } from './marketplace-mappers.ts';
import type { Transport } from './transport.ts';

/**
 * Kitchen-side orders, backed by the real Laravel routes under `/catalogue/orders`.
 *
 * ## `If-Match`, on every write and nowhere else
 *
 * Same convention as `kitchen-admin-writes.ts`: the header value is the lock version wrapped in
 * double quotes, which is the form the server hands back in `ETag` and the form its parser expects.
 * All four writes carry it. Two failures follow from that and both are surfaced verbatim rather
 * than translated:
 *
 * - **omitted** → `request.precondition_required` (which this module makes unreachable — the
 *   contract requires `lockVersion`, so there is no call shape that could forget it);
 * - **stale** → `resource.conflict`, "This order changed while you were working on it". The detail
 *   panel re-reads and offers the action again; nothing here retries, because a silent retry with a
 *   refreshed version is exactly the lost update the guard exists to prevent.
 *
 * An illegal transition is *also* `resource.conflict` (with `details.transition`), not a validation
 * failure — the request was well formed, the world had moved.
 *
 * ## Two response shapes, one endpoint family
 *
 * The list answers a **bare array** in `data` with the cursor in `meta`, so it needs
 * `requestEnvelope`; the single read and the three lifecycle writes answer `data.order`. That
 * asymmetry is the wire's, and it is read literally here rather than smoothed over.
 *
 * ## The fourth write is a payment, and it is here rather than on the order desk
 *
 * `recordPayment` is worked by a desk agent and every other operation that agent performs lives on
 * `order-desk-repository.ts`. It is here anyway, because that module's own header states the rule:
 * *the lifecycle writes an order needs are `kitchenOrders`', because duplicating them behind a
 * desk-shaped name would give two modules the ability to move the same order with two different
 * ideas of what version they hold.* This write sends the **order's** `lockVersion`, which is exactly
 * the discriminator that header drew — `assignDeliveryJob` sits on the desk because it carries the
 * *job's* validator instead. Audience follows surface, not the other way round.
 *
 * It is the one write here that does **not** answer `data.order`, and the one that does not bump the
 * version it sent: nothing on the order row is modified, so a screen may record two part payments in
 * a row without re-reading between them. It answers the receipt and the order's new payment position
 * together, because a screen needs both and a second read for the second would be a round trip for a
 * number the server has just computed.
 */

function currencyOf(code: string): CurrencyCode {
    return isCurrencyCode(code) ? code : 'USD';
}

function mapLine(wire: WireKitchenOrderLine): KitchenOrderLine {
    return {
        id: wire.id,
        catalogueItemId: wire.catalogue_item_id,
        catalogueItemVariantId: wire.catalogue_item_variant_id,
        nameEn: wire.name_en,
        nameAr: wire.name_ar,
        variantLabel: wire.variant_label,
        quantity: wire.quantity,
        unitPriceMinor: wire.unit_price_minor,
        lineTotalMinor: wire.line_total_minor,
        currencyCode: currencyOf(wire.currency_code),
        allergens: wire.allergens.map((allergen) => ({
            allergenCode: AllergenCode.unsafe(allergen.allergen_code),
            containment: allergen.containment,
        })),
        packSummary: wire.pack_summary,
        options: (wire.options ?? []).map(mapDishOption),
        note: wire.note ?? null,
        priceListId: wire.price_list_id === null ? null : PriceListId.unsafe(wire.price_list_id),
        priceListItemId: wire.price_list_item_id,
    };
}

function mapComplaint(wire: WireOrderComplaint): OrderComplaint {
    return {
        id: wire.id,
        orderId: OrderId.unsafe(wire.order_id),
        orderNumber: wire.order_number,
        cause: wire.cause,
        description: wire.description,
        costMinor: wire.cost_minor,
        currencyCode: currencyOf(wire.currency_code),
        outcome: wire.outcome ?? null,
        remakeOrderId: wire.remake_order_id === null ? null : OrderId.unsafe(wire.remake_order_id),
        remakeOrderNumber: wire.remake_order_number,
        orderRefundId: wire.order_refund_id,
        createdAt: wire.created_at as OrderComplaint['createdAt'],
        closedAt: wire.closed_at as OrderComplaint['closedAt'],
    };
}

function mapDelivery(wire: WireKitchenOrderDelivery): KitchenOrderDelivery {
    return {
        label: wire.label,
        lineOne: wire.line_one,
        lineTwo: wire.line_two,
        city: wire.city,
        areaNameEn: wire.area_name_en,
        areaNameAr: wire.area_name_ar,
        areaId: wire.area_id,
        windowCode: wire.window_code,
        requestedDate: wire.requested_date,
        zoneId: wire.zone_id === null ? null : DeliveryZoneId.unsafe(wire.zone_id),
        zoneNameEn: wire.zone_name_en ?? null,
        windowNameEn: wire.window_name_en ?? null,
        windowNameAr: wire.window_name_ar ?? null,
        zoneNameAr: wire.zone_name_ar ?? null,
        pickedUpAt: wire.picked_up_at ?? null,
    };
}

export function mapKitchenOrder(wire: WireKitchenOrder): KitchenOrder {
    return {
        id: OrderId.unsafe(wire.id),
        orderNumber: wire.order_number,
        branchId: wire.branch_id === null ? null : BranchId.unsafe(wire.branch_id),
        status: wire.status,
        currencyCode: currencyOf(wire.currency_code),
        subtotalMinor: wire.subtotal_minor,
        deliveryFeeMinor: wire.delivery_fee_minor,
        tvaMinor: wire.tva_minor ?? 0,
        tvaRatePercent: wire.tva_rate_percent ?? '0.00',
        totalMinor: wire.total_minor,
        paymentMethod: wire.payment_method,
        // Read literally rather than defaulted to `'delivery'`: the column's *database* default is
        // delivery, and repeating that here would turn a wire fault into a confident claim that an
        // order nobody is driving anywhere is going out on a van.
        fulfilmentType: wire.fulfilment_type,
        delivery: mapDelivery(wire.delivery),
        placedAt: wire.placed_at,
        confirmedAt: wire.confirmed_at,
        preparingAt: wire.preparing_at ?? null,
        readyAt: wire.ready_at ?? null,
        dueAt: wire.due_at ?? null,
        fulfilledAt: wire.fulfilled_at,
        cancelledAt: wire.cancelled_at,
        cancellationReason: wire.cancellation_reason,
        cancellationDisposition: wire.cancellation_disposition ?? null,
        cancelledByName: wire.cancelled_by_name ?? null,
        remakeOf:
            wire.remake_of === null || wire.remake_of === undefined
                ? null
                : { id: OrderId.unsafe(wire.remake_of.id), number: wire.remake_of.number },
        deliveryRun:
            wire.delivery_run === null || wire.delivery_run === undefined
                ? null
                : {
                      status: wire.delivery_run.status,
                      trackingStatus: wire.delivery_run.tracking_status,
                      driverName: wire.delivery_run.driver_name,
                      assignedAt: wire.delivery_run.assigned_at,
                      pickedUpAt: wire.delivery_run.picked_up_at,
                      deliveredAt: wire.delivery_run.delivered_at,
                      failedAt: wire.delivery_run.failed_at ?? null,
                      failureReason: wire.delivery_run.failure_reason ?? null,
                      failureNote: wire.delivery_run.failure_note ?? null,
                      courierName: wire.delivery_run.courier_name ?? null,
                  },
        lockVersion: wire.lock_version,
        customerAccountId: wire.customer_account_id,
        amendable: wire.amendable,
        allergy:
            wire.allergy === null || wire.allergy === undefined
                ? null
                : {
                      severe: wire.allergy.severe,
                      items: wire.allergy.items.map((item) => ({
                          allergenCode: item.allergen_code,
                          severity: item.severity,
                          notes: item.notes,
                          conflictsWithLine: item.conflicts_with_line,
                      })),
                      note: wire.allergy.note,
                      acknowledgedAt: wire.allergy.acknowledged_at,
                  },
        lineCount: wire.line_count,
        lines: wire.lines.map(mapLine),
        planDay:
            wire.plan_day === null || wire.plan_day === undefined
                ? null
                : {
                      planLineId: wire.plan_day.plan_line_id,
                      meals: wire.plan_day.meals.map((meal) => ({
                          slot: meal.slot,
                          sequence: meal.sequence,
                          catalogueItemId: meal.catalogue_item_id,
                          lineId: meal.line_id,
                          source: meal.source,
                      })),
                  },
    };
}

function mapRefundLedger(wire: OrderRefundLedgerEnvelope['data']): OrderRefundLedger {
    return {
        receivedMinor: wire.received_minor,
        refundedMinor: wire.refunded_minor,
        correctedMinor: wire.corrected_minor,
        pendingMinor: wire.pending_minor,
        refundableMinor: wire.refundable_minor,
        windowClosesAt: wire.window_closes_at as IsoDateTime | null,
        entries: wire.entries.map((entry) => ({
            id: entry.id,
            kind: entry.kind,
            status: entry.status,
            method: entry.method,
            amountMinor: entry.amount_minor,
            reason: entry.reason,
            requestedByName: entry.requested_by_name,
            requestedAt: entry.requested_at as IsoDateTime,
            decidedByName: entry.decided_by_name,
            decidedAt: entry.decided_at as IsoDateTime | null,
        })),
    };
}

/**
 * One receipt, as written.
 *
 * Nothing is defaulted. `amount_minor` in particular is read straight through: a `?? 0` on a
 * malformed field would put a receipt for nothing into a cash ledger, which is worse than an error.
 */
function mapPaymentReceipt(wire: WireOrderPaymentReceipt): KitchenOrderPaymentReceipt {
    return {
        id: wire.id,
        orderId: wire.order_id,
        method: wire.method,
        amountMinor: wire.amount_minor,
        currencyCode: currencyOf(wire.currency_code),
        reference: wire.reference,
        confirmedBy: wire.confirmed_by,
        confirmedAt: wire.confirmed_at,
        notes: wire.notes,
    };
}

/**
 * Where the order stands afterwards.
 *
 * The same three fields `order-desk-mappers.ts` maps for the queue row, mapped again here rather
 * than imported across: this module is the order's, that one is the desk's, and an import in either
 * direction would make one repository's shape depend on the other's file layout. The wire type is
 * the single source both read (`OrderPaymentSummary`), which is what actually keeps them in step.
 */
function mapPaymentSummary(wire: WireOrderPaymentSummary): KitchenOrderPaymentSummary {
    return {
        method: wire.method,
        receivedMinor: wire.received_minor,
        receipted: wire.receipted,
    };
}

/**
 * One row of the book: the order, what has been paid, its run and — when the reader may see it —
 * the customer. The run and the customer are mapped here rather than imported from the desk's
 * mappers, on `mapPaymentSummary`'s terms; the wire types are the shared source. `customer` is
 * spread only when present, because its absence is the permission signal.
 */
export function mapKitchenOrderBookRow(wire: WireKitchenOrderBookRow): KitchenOrderBookRow {
    const job = wire.delivery_job;
    return {
        ...mapKitchenOrder(wire),
        payment: mapPaymentSummary(wire.payment),
        deliveryJob:
            job === null
                ? null
                : {
                      id: job.id,
                      status: job.status,
                      trackingStatus: job.tracking_status,
                      driverUserId: job.driver_user_id,
                      assignedAt: job.assigned_at,
                      lockVersion: job.lock_version,
                  },
        ...(wire.customer === undefined
            ? {}
            : {
                  customer: {
                      displayName: wire.customer.display_name,
                      phone: wire.customer.phone,
                  },
              }),
    };
}

/** Same shape as `kitchen-admin-repository.ts`'s `cursorQuery`, narrowed to this endpoint's filters. */
function ordersQuery(filters?: KitchenOrderFilters): string {
    if (filters === undefined) return '';

    const search = new URLSearchParams();
    if (filters.status !== undefined) search.set('status', filters.status);
    if (filters.requestedDeliveryDate !== undefined) {
        search.set('requested_delivery_date', filters.requestedDeliveryDate);
    }
    if (filters.from !== undefined) search.set('from', filters.from);
    if (filters.to !== undefined) search.set('to', filters.to);
    // The bracketed name, repeated — the only form PHP reads as a set.
    for (const code of filters.deliveryWindowCodes ?? []) {
        search.append('delivery_window_code[]', code);
    }
    if (filters.fulfilmentType !== undefined) search.set('fulfilment_type', filters.fulfilmentType);
    if (filters.branchId !== undefined) search.set('branch_id', String(filters.branchId));
    if (filters.query !== undefined && filters.query.trim() !== '') {
        search.set('query', filters.query.trim());
    }
    if (filters.customerAccountId !== undefined) {
        search.set('customer_account_id', filters.customerAccountId);
    }
    if (filters.cursor !== undefined) search.set('cursor', filters.cursor);
    if (filters.page !== undefined) {
        search.set('page', String(filters.page));
        if (filters.limit !== undefined) search.set('per_page', String(filters.limit));
    } else if (filters.limit !== undefined) {
        search.set('limit', String(filters.limit));
    }

    const rendered = search.toString();
    return rendered === '' ? '' : `?${rendered}`;
}

/** The lock version as an entity tag, matching `kitchen-admin-writes.ts`'s `ifMatch`. */
function ifMatch(lockVersion: number): Readonly<Record<string, string>> {
    return { 'If-Match': `"${lockVersion}"` };
}

export function createApiKitchenOrdersRepository(transport: Transport): KitchenOrdersRepository {
    async function transition(
        orderId: OrderId,
        lockVersion: number,
        action: 'confirm' | 'start' | 'ready' | 'fulfil' | 'cancel',
        body?: Record<string, unknown>,
    ): Promise<KitchenOrder> {
        const payload = await transport.request<{ readonly order: WireKitchenOrder }>({
            method: 'POST',
            path: `/catalogue/orders/${encodeURIComponent(String(orderId))}/${action}`,
            headers: ifMatch(lockVersion),
            ...(body === undefined ? {} : { body }),
        });
        return mapKitchenOrder(payload.order);
    }

    /** The `/delivery/*` actions. `courier` and `fail` write the run alone and carry no `If-Match`. */
    async function deliveryAction(
        orderId: OrderId,
        action: 'courier' | 'fail' | 'redeliver' | 'close-failed',
        body: Record<string, unknown>,
        lockVersion?: number,
    ): Promise<KitchenOrder> {
        const payload = await transport.request<{ readonly order: WireKitchenOrder }>({
            method: 'POST',
            path: `/catalogue/orders/${encodeURIComponent(String(orderId))}/delivery/${action}`,
            ...(lockVersion === undefined ? {} : { headers: ifMatch(lockVersion) }),
            body,
        });
        return mapKitchenOrder(payload.order);
    }

    return {
        async listOrders(filters?: KitchenOrderFilters): Promise<KitchenOrderPage> {
            const envelope = await transport.requestEnvelope<readonly WireKitchenOrderBookRow[]>({
                method: 'GET',
                path: `/catalogue/orders${ordersQuery(filters)}`,
            });

            const meta = envelope.meta as
                | (Partial<PaginationMeta> & {
                      readonly page?: number;
                      readonly total_count?: number;
                      readonly total_pages?: number;
                  })
                | null;
            return {
                items: envelope.data.map(mapKitchenOrderBookRow),
                nextCursor: meta?.next_cursor ?? null,
                hasMore:
                    meta?.has_more ??
                    (meta?.page !== undefined && meta.total_pages !== undefined
                        ? meta.page < meta.total_pages
                        : false),
                ...(meta?.total_count === undefined ? {} : { totalCount: meta.total_count }),
                ...(meta?.total_pages === undefined ? {} : { totalPages: meta.total_pages }),
            };
        },

        async getDisplay(): Promise<KitchenDisplay> {
            const display = await transport.request<KitchenDisplayEnvelope['data']>({
                method: 'GET',
                path: '/catalogue/kitchen-display',
            });
            return {
                orders: display.orders.map(mapKitchenOrder),
                truncated: display.truncated,
                alarmAfterMinutes: display.alarm_after_minutes,
                unacceptedOpenMinutes: display.unaccepted_open_minutes,
            };
        },

        async getOrder(orderId: OrderId): Promise<KitchenOrder> {
            const payload = await transport.request<{ readonly order: WireKitchenOrder }>({
                method: 'GET',
                path: `/catalogue/orders/${encodeURIComponent(String(orderId))}`,
            });
            return mapKitchenOrder(payload.order);
        },

        async confirmOrder(request: KitchenOrderTransitionRequest): Promise<KitchenOrder> {
            return transition(request.id, request.lockVersion, 'confirm');
        },

        async startOrder(request: KitchenOrderTransitionRequest): Promise<KitchenOrder> {
            return transition(request.id, request.lockVersion, 'start');
        },

        async markOrderReady(request: KitchenOrderTransitionRequest): Promise<KitchenOrder> {
            return transition(request.id, request.lockVersion, 'ready');
        },

        async fulfilOrder(request: KitchenOrderTransitionRequest): Promise<KitchenOrder> {
            return transition(request.id, request.lockVersion, 'fulfil');
        },

        async cancelOrder(request: CancelKitchenOrderRequest): Promise<KitchenOrder> {
            return transition(request.id, request.lockVersion, 'cancel', {
                reason: request.reason,
                ...(request.disposition === undefined ? {} : { disposition: request.disposition }),
            });
        },

        async handToCourier(request: HandToCourierRequest): Promise<KitchenOrder> {
            return deliveryAction(request.id, 'courier', {
                name: request.name,
                ...(request.reference === undefined ? {} : { reference: request.reference }),
                ...(request.feeMinor === undefined ? {} : { fee_minor: request.feeMinor }),
            });
        },

        async failDelivery(request: FailKitchenOrderDeliveryRequest): Promise<KitchenOrder> {
            return deliveryAction(request.id, 'fail', failureBody(request));
        },

        async redeliverOrder(request: RedeliverKitchenOrderRequest): Promise<KitchenOrder> {
            return deliveryAction(
                request.id,
                'redeliver',
                {
                    ...(request.date === undefined ? {} : { date: request.date }),
                    ...(request.window === undefined ? {} : { window: request.window }),
                },
                request.lockVersion,
            );
        },

        async closeFailedDelivery(request: CloseFailedDeliveryRequest): Promise<KitchenOrder> {
            return deliveryAction(
                request.id,
                'close-failed',
                { disposition: request.disposition },
                request.lockVersion,
            );
        },

        async listComplaints(): Promise<readonly OrderComplaint[]> {
            const payload = await transport.request<{
                readonly complaints: readonly WireOrderComplaint[];
            }>({ method: 'GET', path: '/catalogue/complaints' });
            return payload.complaints.map(mapComplaint);
        },

        async recordComplaint(request: RecordComplaintRequest): Promise<OrderComplaint> {
            const payload = await transport.request<{ readonly complaint: WireOrderComplaint }>({
                method: 'POST',
                path: `/catalogue/orders/${encodeURIComponent(String(request.orderId))}/complaints`,
                body: {
                    cause: request.cause,
                    description: request.description,
                    cost_minor: request.costMinor,
                },
            });
            return mapComplaint(payload.complaint);
        },

        async updateComplaint(request: UpdateComplaintRequest): Promise<OrderComplaint> {
            const payload = await transport.request<{ readonly complaint: WireOrderComplaint }>({
                method: 'PATCH',
                path: `/catalogue/complaints/${encodeURIComponent(request.complaintId)}`,
                body: {
                    ...(request.costMinor === undefined ? {} : { cost_minor: request.costMinor }),
                    ...(request.outcome === undefined ? {} : { outcome: request.outcome }),
                    ...(request.orderRefundId === undefined
                        ? {}
                        : { order_refund_id: request.orderRefundId }),
                },
            });
            return mapComplaint(payload.complaint);
        },

        async remakeComplaint(complaintId: string): Promise<OrderComplaint> {
            const payload = await transport.request<{ readonly complaint: WireOrderComplaint }>({
                method: 'POST',
                path: `/catalogue/complaints/${encodeURIComponent(complaintId)}/remake`,
            });
            return mapComplaint(payload.complaint);
        },

        async getRefunds(orderId: OrderId): Promise<OrderRefundLedger> {
            return mapRefundLedger(
                await transport.request<OrderRefundLedgerEnvelope['data']>({
                    method: 'GET',
                    path: `/catalogue/orders/${encodeURIComponent(String(orderId))}/refunds`,
                }),
            );
        },

        async recordRefund(request: RecordOrderRefundRequest): Promise<OrderRefundLedger> {
            return mapRefundLedger(
                await transport.request<OrderRefundLedgerEnvelope['data']>({
                    method: 'POST',
                    path: `/catalogue/orders/${encodeURIComponent(String(request.orderId))}/refunds`,
                    headers: { 'Idempotency-Key': generateRequestId() },
                    body: {
                        kind: request.kind,
                        method: request.method,
                        amount_minor: request.amountMinor,
                        reason: request.reason,
                    },
                }),
            );
        },

        async decideRefund(request: DecideOrderRefundRequest): Promise<OrderRefundLedger> {
            const order = encodeURIComponent(String(request.orderId));
            const refund = encodeURIComponent(request.refundId);

            return mapRefundLedger(
                await transport.request<OrderRefundLedgerEnvelope['data']>({
                    method: 'POST',
                    path: `/catalogue/orders/${order}/refunds/${refund}/${request.approved ? 'approve' : 'reject'}`,
                }),
            );
        },

        async recordPayment(
            request: RecordKitchenOrderPaymentRequest,
        ): Promise<RecordedKitchenOrderPayment> {
            const body: StorePaymentReceiptRequest = {
                method: request.method,
                amount_minor: request.amountMinor,
                // Spread rather than set to `undefined`: `exactOptionalPropertyTypes` would let a
                // present-but-empty key through, and the server distinguishes "no reference" from
                // a reference somebody cleared. There is deliberately no `currency_code` — the
                // order's is the only one this receipt can be in.
                ...(request.reference === undefined ? {} : { reference: request.reference }),
                ...(request.notes === undefined ? {} : { notes: request.notes }),
            };

            const payload = await transport.request<{
                readonly receipt: WireOrderPaymentReceipt;
                readonly payment: WireOrderPaymentSummary;
            }>({
                method: 'POST',
                path: `/catalogue/orders/${encodeURIComponent(String(request.id))}/payments`,
                headers: {
                    // The **order's** version, and this write does not bump it: what the
                    // precondition guards is that nobody records money against an order somebody
                    // cancelled in the meantime.
                    ...ifMatch(request.lockVersion),
                    // A fresh key per attempt, minted here so no screen can forget it — the rule
                    // `order-repository.ts` and `order-desk-repository.ts` follow. Per *attempt* is
                    // the important half: a held key would make a deliberate second payment replay
                    // the first receipt instead of recording the balance.
                    'Idempotency-Key': generateRequestId(),
                },
                body,
            });

            return {
                receipt: mapPaymentReceipt(payload.receipt),
                payment: mapPaymentSummary(payload.payment),
            };
        },
    };
}
