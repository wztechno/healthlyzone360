<?php

declare(strict_types=1);

namespace Healthy360\Delivery\Http\Controllers;

use Carbon\CarbonImmutable;
use Closure;
use Healthy360\Audit\Enums\PurposeOfUse;
use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Delivery\Models\DeliveryJob;
use Healthy360\Support\Api\ApiResponse;
use Healthy360\Support\Enums\DataClassification;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * GET /api/v1/driver/jobs — the caller's own outstanding runs, with enough on
 * each row to actually do one, and the unassigned pool beside them.
 *
 * ## Two lists, one row shape
 *
 * `jobs` is the caller's own live work. `available` is every projected run
 * nobody has been given yet — `driver_user_id IS NULL AND status = pending` —
 * which a driver may take with `POST /driver/jobs/{job}/claim`. The pool is served
 * only to a holder of `delivery.take_unassigned_organisation`, the code the claim
 * asks for, and is empty for everybody else: its rows are other people's names,
 * numbers and doors. A member's own runs need no code, whatever their role; the
 * organisation scope on the model is what keeps both to this kitchen. Both lists serve the same row, because a
 * driver deciding whether to claim a run needs to know where it is going.
 *
 * ## Why the row got wider
 *
 * Until C3 this served four identifiers and two status strings. That was
 * honest while nothing created delivery jobs and no driver client existed to
 * read them; it stopped being honest the moment `OrderLifecycle::confirm()`
 * started projecting real runs, because a courier holding `{id, order_id,
 * status}` cannot deliver anything. They would have to open a second screen per
 * job to find out where they were going — and there is no such screen on a
 * driver's build, so in practice they could not.
 *
 * So the row now carries what somebody standing next to a van needs: which
 * order this is by the number printed on the bag, where the food is going in
 * enough detail to find a door, when it was promised, when they were given it,
 * and the number to ring when they still cannot find the building.
 *
 * ## Read from the order's snapshot, never from the customer's address book
 *
 * Every delivery field here comes from `orders`, which took its copy at
 * placement. That is the whole point of the snapshot: a customer who edits
 * their address book at eight o'clock has not changed where tonight's delivery
 * is going, and a run sheet that joined the live address would send a driver to
 * a door the order was never for.
 *
 * `orders` is joined as a **table** rather than through
 * `Healthy360\Orders\Models\Order`, and deliberately. The module registry gives
 * Delivery edges to Support, ReferenceData, Organisations, Tenancy,
 * AccessControl and Audit — not to Orders — and a read-only join for a
 * projection is not the argument for opening one. `OrderDeskQueue::
 * contactsFor()` reads `contact_points` the same way and records the same
 * reasoning: two columns of a lookup is not a dependency, and a later slice that
 * needs more than a projection should open a **port** rather than inherit an
 * import nobody decided on.
 *
 * ## Who to ask for, and the number to ring
 *
 * A courier at a door they cannot find rings the customer, and asks for them
 * by name when somebody else answers. So the row carries the customer's name
 * and a number, the same pair the order desk shows beside the same order.
 *
 * The number prefers `orders.delivery_contact_point_id` — *which contact the
 * courier was handed at placement* — and falls back to the account's best live
 * phone when the order names none (every order placed before the snapshot was
 * widened, and every address that never carried a contact). The fallback uses
 * the order desk's ordering — primary, account-owned, proven, oldest — so the
 * desk and the driver name one number. This used to be a deliberate `null`;
 * in practice it left every desk order and most app orders reaching the driver
 * with no number at all, and a run sheet with no way to reach the customer is
 * worse than the narrower lookup it was protecting.
 *
 * A `retired_at` snapshot contact is still served: a courier at the door needs
 * the number the order carried, and a number withdrawn from the customer's
 * profile an hour ago is more use than nothing. The fallback, which is a
 * choice rather than a record, skips retired rows.
 *
 * The name is the account's `display_name`. There is no snapshot of it on the
 * order — `OrderDeskQueue::contactsForOrders()` records why — and a guest or an
 * anonymised account answers `null`.
 *
 * ## Which allergens are on the order, and nothing more
 *
 * `allergy_allergen_codes` is the codes from the order's own snapshot, so a
 * driver handing a bag to somebody can say what to watch for. The customer's own
 * notes and the severities stay with the kitchen: they are health detail, and a
 * run sheet has no decision that turns on them. Even the codes are
 * `SpecialCategory`, so the read is recorded, daily because this sheet polls.
 *
 * `allergy_note` is the order's free note, as the desk wrote it. A walk-in has
 * no saved profile and so no codes, and the note is all there is: the owner ruled
 * on 3 Nov 2026 that the driver sees it, as they see a profile's codes. Its read
 * is recorded the same way.
 *
 * ## What is still deliberately absent
 *
 * `driver_user_id`. It would say the same thing on every row — the caller's own
 * id, which they already have — and the dispatch board is the surface where
 * whose job it is is a question worth answering.
 *
 * ## What the driver has to collect
 *
 * `amount_due_minor` is the order's total less its receipts, with any receipt
 * corrected as a mistake counted back in, never below zero. It
 * is worked out in the sheet's own statement, so a long run sheet costs no extra
 * reads, and `order_payment_receipts` is read as a table for the reason `orders`
 * is. The driver needs it at the door, and what they say they took is what
 * becomes a receipt (`DriverJobDeliverController`). `payment_method` comes with
 * it because a WISH order has nothing to collect, whatever it still owes.
 *
 * ## A courier's run is on neither list
 *
 * A handover to a courier clears `driver_user_id` and moves the run to
 * `in_transit`, so it matches neither `jobs` nor `available`. No filter here says
 * so because none is needed; `CourierHandoverTest` holds that line.
 *
 * **Scoped in the query, not filtered afterwards.** `jobs`' `where
 * driver_user_id = me` *is* its isolation, on top of the organisation scope the
 * model applies and which fails closed.
 */
final class DriverJobIndexController
{
    /**
     * States a run has finished in. A driver's sheet is what is left to do.
     *
     * @var list<string>
     */
    public const array CLOSED_STATUSES = ['delivered', 'cancelled', 'failed'];

    /**
     * The order's half of a run sheet row, aliased so the joined values land as
     * plain attributes on the hydrated job.
     *
     * Each entry is written `table.column as alias` rather than as an
     * associative array: Laravel's `addSelect()` only honours a string key when
     * the value is a sub-query, and a plain column would silently lose its
     * alias — the sort of failure that reads as "the join returned nothing".
     *
     * @var list<string>
     */
    private const array ORDER_COLUMNS = [
        'orders.order_number as order_number',
        'orders.delivery_line_one as delivery_line_one',
        'orders.delivery_building as delivery_building',
        'orders.delivery_floor as delivery_floor',
        'orders.delivery_apartment as delivery_apartment',
        'orders.delivery_directions as delivery_directions',
        'orders.delivery_area_name_en as delivery_area_name_en',
        'orders.delivery_area_name_ar as delivery_area_name_ar',
        'orders.delivery_window_code as delivery_window_code',
        'orders.requested_delivery_date as requested_delivery_date',
        'orders.ready_at as order_ready_at',
        'orders.allergy_snapshot as allergy_snapshot',
        'orders.allergy_note as allergy_note',
        'orders.currency_code as currency_code',
        'orders.payment_method as payment_method',
        'ca.display_name as customer_name',
    ];

    /**
     * The order's own contact while it is a live phone, else the account's best
     * live phone — in `OrderDeskQueue::phoneRows()`'s ordering. Both ownership
     * arms, because a phone hangs off the account or off the user behind it.
     *
     * A retired or non-phone snapshot falls through to the fallback: the driver
     * has to ring someone, and a number the customer removed is the one most
     * likely dead. The desk keeps showing the retired snapshot on purpose
     * (`OrderDeskQueue::contactsForOrders()`).
     */
    private const string PHONE_SQL = <<<'SQL'
        coalesce(case when cp.channel = 'phone' and cp.retired_at is null then cp.value_normalised end, (
            select fallback.value_normalised
            from contact_points as fallback
            where fallback.channel = 'phone'
              and fallback.retired_at is null
              and (
                  fallback.customer_account_id = orders.customer_account_id
                  or (ca.user_id is not null and fallback.user_id = ca.user_id)
              )
            order by fallback.is_primary desc,
                     (fallback.customer_account_id is not null) desc,
                     (fallback.verified_at is not null) desc,
                     fallback.created_at,
                     fallback.id
            limit 1
        )) as delivery_phone
        SQL;

    /** What is still owed, in the row's own statement rather than a read per job. */
    private const string AMOUNT_DUE_SQL = <<<'SQL'
        greatest(orders.total_minor - coalesce((
            select sum(receipts.amount_minor)
            from order_payment_receipts as receipts
            where receipts.order_id = orders.id
        ), 0) + coalesce((
            select sum(corrections.amount_minor)
            from order_refunds as corrections
            where corrections.order_id = orders.id
              and corrections.kind = 'receipt_correction'
              and corrections.status = 'completed'
        ), 0), 0) as amount_due_minor
        SQL;

    public function __construct(private readonly AuditRecorder $audit) {}

    public function __invoke(): JsonResponse
    {
        $userId = (string) auth()->id();

        return ApiResponse::data([
            'jobs' => $this->sheet(fn (Builder $query) => $query
                ->where('delivery_jobs.driver_user_id', $userId)
                ->whereNotIn('delivery_jobs.status', self::CLOSED_STATUSES)),
            // The unassigned pool: projected runs nobody has been given yet,
            // which a holder of the code may claim (`DriverJobClaimController`) —
            // once the kitchen has marked the food ready (HA-28). A run is
            // projected on confirm, which for a scheduled order is days before
            // it is cooked; offering it then let a driver claim and "pick up"
            // food that did not exist yet.
            'available' => Gate::allows('delivery.take_unassigned_organisation')
                ? $this->sheet(fn (Builder $query) => $query
                    ->whereNull('delivery_jobs.driver_user_id')
                    ->where('delivery_jobs.status', 'pending')
                    ->whereNotNull('orders.ready_at'))
                : [],
        ]);
    }

    /**
     * One list of run-sheet rows, narrowed by `$narrow`.
     *
     * @param  Closure(Builder<DeliveryJob>): mixed  $narrow
     * @return array<int, array<string, mixed>>
     */
    private function sheet(Closure $narrow): array
    {
        $query = DeliveryJob::query()
            // `delivery_jobs.*` explicitly: both joins bring an `id` and a pair
            // of timestamps with them, and an unqualified `select *` would
            // hydrate a `DeliveryJob` whose primary key is an order's.
            ->select('delivery_jobs.*')
            ->addSelect(self::ORDER_COLUMNS)
            ->addSelect(DB::raw(self::PHONE_SQL))
            ->addSelect(DB::raw(self::AMOUNT_DUE_SQL))
            // An inner join would be the truer statement of the schema — the
            // foreign key is NOT NULL and cascades — but a left join is what
            // keeps a driver's whole sheet from disappearing if one order ever
            // fails to resolve. A row with no address is a job somebody can
            // still ring the kitchen about; a 200 with an empty list is a driver
            // who thinks their shift is over.
            ->leftJoin('orders', 'orders.id', '=', 'delivery_jobs.order_id')
            ->leftJoin('contact_points as cp', 'cp.id', '=', 'orders.delivery_contact_point_id')
            ->leftJoin('customer_accounts as ca', 'ca.id', '=', 'orders.customer_account_id');

        $narrow($query);

        return $query
            ->orderBy('delivery_jobs.created_at')
            ->get()
            ->map(fn (DeliveryJob $job): array => $this->row($job))
            ->all();
    }

    /**
     * @return array{
     *     id: string,
     *     order_id: string,
     *     order_number: string|null,
     *     status: string,
     *     tracking_status: string,
     *     assigned_at: string|null,
     *     picked_up_at: string|null,
     *     ready_at: string|null,
     *     allergy_allergen_codes: list<string>,
     *     allergy_note: string|null,
     *     amount_due_minor: int,
     *     currency_code: string|null,
     *     payment_method: string|null,
     *     delivery: array{
     *         line_one: string|null,
     *         building: string|null,
     *         floor: string|null,
     *         apartment: string|null,
     *         directions: string|null,
     *         area_name_en: string|null,
     *         area_name_ar: string|null,
     *         window_code: string|null,
     *         requested_date: string|null,
     *         customer_name: string|null,
     *         phone: string|null
     *     }
     * }
     */
    private function row(DeliveryJob $job): array
    {
        return [
            'id' => (string) $job->getKey(),
            'order_id' => $job->order_id,
            'order_number' => $this->text($job, 'order_number'),
            'status' => $job->status,
            'tracking_status' => $job->tracking_status,
            'assigned_at' => $job->assigned_at?->utc()->toIso8601String(),
            'picked_up_at' => $job->picked_up_at?->utc()->toIso8601String(),
            // When the kitchen marked the food ready; the driver's Picked up
            // waits for it (HA-28).
            'ready_at' => $this->instant($job, 'order_ready_at'),
            'allergy_allergen_codes' => $this->allergenCodes($job),
            'allergy_note' => $this->allergyNote($job),
            'amount_due_minor' => (int) $job->getAttribute('amount_due_minor'),
            'currency_code' => $this->text($job, 'currency_code'),
            'payment_method' => $this->text($job, 'payment_method'),
            'delivery' => [
                'line_one' => $this->text($job, 'delivery_line_one'),
                // The half of the snapshot a courier navigates by: the street
                // gets them to the building, and these get them to the door.
                'building' => $this->text($job, 'delivery_building'),
                'floor' => $this->text($job, 'delivery_floor'),
                'apartment' => $this->text($job, 'delivery_apartment'),
                'directions' => $this->text($job, 'delivery_directions'),
                'area_name_en' => $this->text($job, 'delivery_area_name_en'),
                'area_name_ar' => $this->text($job, 'delivery_area_name_ar'),
                'window_code' => $this->text($job, 'delivery_window_code'),
                'requested_date' => $this->date($job, 'requested_delivery_date'),
                // Who to ask for at the door. Null for a guest or an
                // anonymised account.
                'customer_name' => $this->text($job, 'customer_name'),
                // The number the order was given, else the account's best
                // live one. Null only when the customer has no phone at all.
                'phone' => $this->text($job, 'delivery_phone'),
            ],
        ];
    }

    /**
     * The allergen codes on the order's snapshot, and the recorded read of them.
     *
     * The joined column is the raw JSON: there is no cast on this model for it.
     *
     * @return list<string>
     */
    private function allergenCodes(DeliveryJob $job): array
    {
        /** @var list<array{allergen_code: string}> $allergies */
        $allergies = json_decode($this->text($job, 'allergy_snapshot') ?? '[]', true, flags: JSON_THROW_ON_ERROR);

        if ($allergies === []) {
            return [];
        }

        $this->recordAllergyRead($job);

        return array_column($allergies, 'allergen_code');
    }

    /**
     * The order's free allergy note, recorded as read like the codes: for a
     * walk-in it is the only allergy record there is.
     */
    private function allergyNote(DeliveryJob $job): ?string
    {
        $note = $this->text($job, 'allergy_note');

        if ($note !== null) {
            $this->recordAllergyRead($job);
        }

        return $note;
    }

    private function recordAllergyRead(DeliveryJob $job): void
    {
        $this->audit->recordAccessDaily(
            'order.allergy_read',
            PurposeOfUse::OrderFulfilment,
            DataClassification::SpecialCategory,
            (string) auth()->id(),
            'order',
            $job->order_id,
        );
    }

    /**
     * A joined timestamp column as ISO 8601 UTC, or null.
     */
    private function instant(DeliveryJob $job, string $attribute): ?string
    {
        $value = $job->getAttribute($attribute);

        if ($value === null || $value === '') {
            return null;
        }

        return CarbonImmutable::parse((string) $value)->utc()->toIso8601String();
    }

    /**
     * A joined column as a string, or null.
     *
     * The joined values arrive as raw attributes on a model that has no casts
     * for them, so they are strings or nulls. Normalising here keeps every
     * branch of "the order did not resolve" and "the column is empty" answering
     * `null`, which is the one thing a client can render.
     */
    private function text(DeliveryJob $job, string $attribute): ?string
    {
        $value = $job->getAttribute($attribute);

        if (! is_scalar($value)) {
            return null;
        }

        $string = (string) $value;

        return $string === '' ? null : $string;
    }

    /**
     * `requested_delivery_date` is a date on `orders` and an uncast attribute
     * here, so it arrives as whatever the driver hands back — `2026-05-10` on
     * PostgreSQL, occasionally with a time appended. Parsed and re-rendered so
     * the wire carries a plain date exactly as `OrderPresenter` serves it.
     */
    private function date(DeliveryJob $job, string $attribute): ?string
    {
        $value = $this->text($job, $attribute);

        return $value === null ? null : CarbonImmutable::parse($value)->toDateString();
    }
}
