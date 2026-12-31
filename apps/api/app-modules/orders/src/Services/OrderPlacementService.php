<?php

declare(strict_types=1);

namespace Healthy360\Orders\Services;

use Carbon\CarbonImmutable;
use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Cart\Models\Cart;
use Healthy360\Cart\Models\CartItem;
use Healthy360\Cart\Services\CartService;
use Healthy360\Cart\Services\LineProbe;
use Healthy360\Catalogues\Enums\CatalogueItemType;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Models\CatalogueItemPackVariant;
use Healthy360\Catalogues\Models\SalesChannel;
use Healthy360\Catalogues\Services\DerivedAllergenService;
use Healthy360\Catalogues\Services\DishOptions;
use Healthy360\Customers\Contracts\AreaServiceLookup;
use Healthy360\Customers\Enums\CustomerAccountType;
use Healthy360\Customers\Enums\CustomerAddressType;
use Healthy360\Customers\Models\CustomerAccount;
use Healthy360\Customers\Models\CustomerAddress;
use Healthy360\Delivery\Models\DeliveryZone;
use Healthy360\Delivery\Services\ZoneResolver;
use Healthy360\Delivery\Services\ZoneWindowService;
use Healthy360\Orders\Contracts\BuyerAllergenCheck;
use Healthy360\Orders\Contracts\OrderStockConsumption;
use Healthy360\Orders\Enums\FulfilmentType;
use Healthy360\Orders\Enums\OrderStatus;
use Healthy360\Orders\Enums\PaymentMethod;
use Healthy360\Orders\Exceptions\PlacementRefused;
use Healthy360\Orders\Models\Order;
use Healthy360\Orders\Models\OrderLine;
use Healthy360\Organisations\Services\OrganisationTradingGuard;
use Healthy360\Pricing\Contracts\BuyerAgreementLookup;
use Healthy360\ReferenceData\Models\DeliveryArea;
use Healthy360\Support\Alerts\StaffAlerts;
use Healthy360\Support\Alerts\StaffAlertType;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/**
 * Turning a basket into an order.
 *
 * The one irreversible act in the customer journey, and the place where every
 * question the platform has been deferring has to be answered at once.
 *
 * ## The prices are decided *here*
 *
 * **Every line is repriced at placement.** The cart's prices — the ones the
 * probe found when each line was added — are advisory and were never stored;
 * these are authoritative and become the snapshot. A tariff can change between
 * a customer filling a basket on Tuesday and paying for it on Friday, and the
 * price that governs is the one standing when they commit. Anything else means
 * either charging a price the kitchen has withdrawn or showing a total that is
 * not what will be taken at the door.
 *
 * The consequence is that a line can be refused at checkout that was
 * acceptable in the basket, and that is correct: the article was retired, the
 * channel stopped offering it, the last confirmed price expired. Those are all
 * things that really happened, and `PlacementRefused` names every one of them
 * at once rather than one per attempt.
 *
 * ## One currency, never converted
 *
 * The order takes the cart's currency. Any line that prices in another — and
 * any delivery zone that charges in another — refuses the whole placement.
 * There is no conversion anywhere in this service, because converting would
 * mean inventing an exchange rate, storing a number nobody quoted, and
 * producing a total that reconciles against nothing.
 *
 * ## What is checked, and in what order
 *
 * 1. The cart is open and has lines.
 * 2. The party may order — `CheckoutEligibility`, which asks the right gate for
 *    the shape of account: the activation evaluator for a consumer, a live
 *    `PlaceOrder` guest session for a guest, provisioning status for a company.
 * 3. The address is this customer's and is a delivery address.
 * 4. Somebody delivers there, and specifically *this kitchen* does —
 *    `ZoneResolver`, which is the single place the branch-beats-organisation
 *    precedence lives. The `AreaServiceLookup` port answers the broader
 *    question, so a refusal can say "nobody delivers to this area yet" rather
 *    than the less useful "we do not".
 * 5. A serving branch can still make it for the requested day and window —
 *    `OrderTimingRules`, over the kitchen's opening hours and cut-offs.
 * 6. Every line is repriced and re-checked, and the subtotal meets the zone's
 *    minimum.
 *
 * All of it inside one transaction, with the cart marked converted in the same
 * transaction: an order that exists beside a still-open basket is how a
 * customer orders twice.
 *
 * ## Idempotency
 *
 * `place()` takes an optional key and runs the whole placement inside
 * `OrderIdempotency`, which claims the key before the order exists and returns
 * the original order on a replay. The guarantee is here rather than in a
 * middleware so that it also holds for a placement made by a job or a console
 * command (master plan v2 §4.14).
 *
 * ## The seller's context
 *
 * The whole placement runs inside `SellerContext::during()`. A customer is a
 * member of no organisation, and the delivery map and the allergen label both
 * live in organisation-scoped tables that fail closed. Stating once that a
 * checkout is transacted in the seller's context is the alternative to
 * re-deriving both of those rules here with a tenancy bypass.
 *
 * ## Orders the platform composes — S1's additive entry point
 *
 * `placeComposed()` places an order that has no basket behind it. S1's
 * subscription generation was the first caller: a delivery day crosses its
 * cut-off and one real order has to exist for it, placed by a scheduled command
 * with no request, no session and no cart. The Order Desk is the second, and it
 * is what made this entry point grow a shape.
 *
 * It is a second entry point rather than a second service, because everything
 * after "where do the lines come from" is identical and having two of it is how
 * a subscription order eventually stops checking the delivery zone. The
 * eligibility gate, the address-ownership rule, the zone resolution, the branch
 * cut-off, the seller context, the idempotency guarantee and the audit event
 * are all the same code; only `repriced()` has a sibling.
 *
 * **Two things differ, and both are deliberate.**
 *
 * 1. **There is no cart to convert.** `ComposedPlacement` states the seller,
 *    channel, branch and currency a cart used to carry; see that class for why
 *    a transient basket was the wrong answer.
 * 2. **A line may carry a `PriceOverride`.** This is the one exception to
 *    "every line is repriced at placement", and it exists because S1's approved
 *    semantics grandfather a subscription's per-day price for the whole of its
 *    balance (§5). The line is still probed — the article must be published,
 *    the channel must offer it that day, the variant must be active — and only
 *    the *price* half of the probe's answer is replaced. `unpriced` and
 *    `currency_mismatch` stop being refusals for an overridden line, because
 *    the caller has supplied both; everything else still refuses. The
 *    provenance is written to `order_lines.price_source`, so a reconciliation
 *    can read why the number disagrees with the standing tariff.
 *
 * ## The composed gate matrix — what a pickup and a counter sale skip, and why
 *
 * A composed placement now states how the order leaves (`ComposedPlacement::
 * $fulfilmentType`), and three of the checks above only make sense for one of
 * the three ways. `composeNow()` is where that is decided, once, so that no
 * later caller has to remember which gate applies to what:
 *
 * | check | delivery | pickup | counter |
 * |---|---|---|---|
 * | `assertTrading()`, empty lines | yes | yes | yes |
 * | `shapeReasons()` | yes | yes | yes |
 * | `CheckoutEligibility::outstanding()` | self-service only | self-service only | self-service only |
 * | `addressReasons()`, `zoneFor()`, fee currency | yes | — | — |
 * | `windowReasons()` | unless `enforceWindowOffer` is false | — | — |
 * | `composedTimingReasons()` | yes | **yes** | — |
 * | `composedSnapshots()` (repricing) | yes | yes | yes |
 * | `agreementReasons()`, agreement snapshot | yes | yes | yes |
 *
 * The two rows worth arguing about are the last two.
 *
 * **A pickup is still cooked to a slot.** The address gates fall away because
 * nothing travels, but the kitchen's cut-off is about when the food can be
 * *made*, not about when it can be carried, so a pickup asked for after the
 * branch stopped taking orders for that day is refused exactly as a delivery is.
 * A counter sale is handed over now and has no requested day to be late for.
 *
 * **The agreement gate runs on all three**, and today it is a guaranteed no-op:
 * it returns immediately unless the buyer is a `b2b` account on a channel with
 * private pricing, and neither composed caller is that — subscription generation
 * places for consumers, the desk places on a `pos` channel. It is here for
 * parity rather than for effect. `placeNow()` has always run it, and the day a
 * composed caller places on a private channel — a corporate standing order is
 * the obvious one — the alternative would be a wholesale order placed without a
 * minimum-order check, discovered in a reconciliation months later.
 *
 * ## Allergies reach the cook
 *
 * `persist()` snapshots every allergy the buyer declared onto the order, so a
 * customer, desk, subscription or quotation order all carry it and a walk-in can
 * carry a note. A conflict with what was declared is refused until acknowledged:
 * always online, and on the composed path only when staff placed it. Generation
 * has already chosen safe meals, and a quotation was agreed in writing.
 *
 * Managers are alerted once for any order with a snapshot or a note, except
 * subscription generation, whose orders would alert every day.
 */
final readonly class OrderPlacementService
{
    public function __construct(
        private LineProbe $probe,
        private CartService $carts,
        private CheckoutEligibility $eligibility,
        private AreaServiceLookup $areas,
        private ZoneResolver $zones,
        private ZoneWindowService $zoneWindows,
        private OrderTimingRules $timing,
        private DerivedAllergenService $allergens,
        private OrderNumbers $numbers,
        private OrderIdempotency $idempotency,
        private SellerContext $seller,
        private AuditRecorder $audit,
        private TenantContext $context,
        private BuyerAgreementLookup $agreements,
        private OrganisationTradingGuard $trading,
        private BuyerAllergenCheck $allergenCheck,
        private OrderStockConsumption $stock,
        private OrderAmendability $amendability,
        private StaffAlerts $alerts,
        private CalendarPortions $portions,
        private DishOptions $dishOptions,
        private DeliveryPhone $phones,
        private SalesTva $tva,
    ) {}

    /**
     * Place the basket as an order.
     *
     * @param  string|null  $deliveryWindowCode  the slot the customer chose, as the window's own code
     * @param  CarbonImmutable|null  $requestedDate  the day asked for; taken from the lines when they name one
     * @param  string|null  $idempotencyKey  the client's replay key, when it sent one
     * @param  bool  $allergenConflictsAcknowledged  the customer saw the basket's allergen conflicts and chose to order anyway
     * @param  bool  $requireDeliveryPhone  refuse `phone_required` when the driver would have no number — the customer's own checkout, online or guest
     *
     * @throws PlacementRefused|ApiException
     */
    public function place(
        Cart $cart,
        CustomerAddress $address,
        ?string $deliveryWindowCode = null,
        ?CarbonImmutable $requestedDate = null,
        ?string $idempotencyKey = null,
        bool $allergenConflictsAcknowledged = false,
        bool $requireDeliveryPhone = false,
    ): PlacementResult {
        $account = $this->accountOf($cart);

        $fingerprint = $this->idempotency->fingerprint([
            'cart_id' => (string) $cart->getKey(),
            'customer_account_id' => (string) $account->getKey(),
            'address_id' => (string) $address->getKey(),
            'delivery_window' => $deliveryWindowCode,
            'requested_date' => $requestedDate?->toDateString(),
            'allergen_conflicts_acknowledged' => $allergenConflictsAcknowledged,
        ]);

        // Exactly one subject, which is what the table's CHECK now demands: a
        // registered customer keys on their identity, a guest on the account
        // that is the only durable thing about them.
        $outcome = $this->idempotency->around(
            $idempotencyKey,
            $account->user_id,
            $account->user_id === null ? (string) $account->getKey() : null,
            $fingerprint,
            fn (): Order => $this->seller->during(
                $cart->organisation_id,
                $cart->branch_id,
                fn (): Order => $this->placeNow($cart, $account, $address, $deliveryWindowCode, $requestedDate, $allergenConflictsAcknowledged, $requireDeliveryPhone),
            ),
        );

        if ($outcome['replay'] !== null) {
            $replayed = Order::query()->whereKey($outcome['replay']['order_id'] ?? null)->first();

            if ($replayed instanceof Order) {
                return new PlacementResult($replayed, replayed: true);
            }

            // The envelope named an order that is no longer there. Refusing is
            // the only honest answer: silently placing a second one is exactly
            // what the key was sent to prevent.
            throw new ApiException(
                ErrorCode::ResourceConflict,
                'This request was already answered, but that order can no longer be read.',
            );
        }

        /** @var Order $order */
        $order = $outcome['order'];

        return new PlacementResult($order);
    }

    /**
     * Place an order the platform composed — S1's subscription deliveries, and
     * everything the Order Desk sells.
     *
     * Same seller context and same idempotency guarantee as `place()`; the gates
     * are the same ones, applied per fulfilment type (see the class docblock's
     * matrix). The lines are supplied rather than read from a basket, and any of
     * them may carry a grandfathered price.
     *
     * @param  string|null  $idempotencyKey  the caller's replay key — subscription generation keys on subscription + date
     *
     * @throws PlacementRefused|ApiException
     */
    public function placeComposed(ComposedPlacement $placement, ?string $idempotencyKey = null): PlacementResult
    {
        $account = $placement->account;

        // Every component is null-safe now, and the three new ones are here
        // because they change what was placed. Two desk taps a second apart with
        // the same basket, the same customer and the same key — one a pickup and
        // one a delivery, or one paid at the counter and one by WISH — are two
        // different orders, and a fingerprint that could not tell them apart
        // would answer the second with the first.
        $fingerprint = $this->idempotency->fingerprint([
            'composed' => 'v1',
            'customer_account_id' => $account === null ? null : (string) $account->getKey(),
            'address_id' => $placement->address === null ? null : (string) $placement->address->getKey(),
            'sales_channel_id' => $placement->salesChannelId,
            'delivery_window' => $placement->deliveryWindowCode,
            'requested_date' => $placement->requestedDate?->toDateString(),
            'fulfilment_type' => $placement->fulfilmentType->value,
            'placed_on_behalf_by' => $placement->placedOnBehalfBy,
            'payment_method' => $placement->paymentMethod->value,
            'allergy_note' => $placement->allergyNote,
            'allergen_conflicts_acknowledged' => $placement->allergenConflictsAcknowledged,
            'lines' => (string) json_encode(array_map(
                static fn (ComposedLine $line): array => [
                    $line->catalogueItemId,
                    $line->catalogueItemVariantId,
                    $line->quantity,
                    $line->price?->unitPriceMinor,
                    $line->optionIds,
                    $line->note,
                ],
                $placement->lines,
            ), JSON_THROW_ON_ERROR),
        ]);

        [$subjectUserId, $subjectAccountId] = $this->composedSubject($placement);

        $outcome = $this->idempotency->around(
            $idempotencyKey,
            $subjectUserId,
            $subjectAccountId,
            $fingerprint,
            fn (): Order => $this->seller->during(
                $placement->organisationId,
                $placement->branchId,
                fn (): Order => $this->composeNow($placement),
            ),
        );

        if ($outcome['replay'] !== null) {
            $replayed = Order::query()->whereKey($outcome['replay']['order_id'] ?? null)->first();

            if ($replayed instanceof Order) {
                return new PlacementResult($replayed, replayed: true);
            }

            throw new ApiException(
                ErrorCode::ResourceConflict,
                'This request was already answered, but that order can no longer be read.',
            );
        }

        /** @var Order $order */
        $order = $outcome['order'];

        return new PlacementResult($order);
    }

    /**
     * @throws PlacementRefused|ApiException
     */
    private function composeNow(ComposedPlacement $placement): Order
    {
        $now = CarbonImmutable::now();

        // The same PA1 stop as `placeNow()`. A subscription's next delivery is
        // composed by a scheduled job rather than a person, and a suspended
        // kitchen must not have orders quietly generated against it while the
        // platform is deciding what to do with it. A desk sale is the same rule
        // seen from the other side: a withdrawn tenant must not keep selling
        // lunch over the counter either.
        $this->trading->assertTrading($placement->organisationId);

        if ($placement->lines === []) {
            throw new PlacementRefused([['reason' => 'cart_empty']]);
        }

        $account = $placement->account;
        $address = $placement->address;

        $reasons = $this->shapeReasons($placement);

        // **The eligibility bypass, and why it is here rather than inside the
        // evaluator.** A desk order is placed for somebody the kitchen has in
        // front of it: a cold caller whose account was provisioned a minute ago
        // has no verified email, no dietary declaration and a `provisional`
        // status, and every one of those is a real requirement for *self*-
        // service. The member of staff is the verification the checklist was
        // asking for.
        //
        // Teaching `CheckoutEligibility` about staff would weaken it for
        // everybody — one flag on the evaluator and the next caller to pass it
        // is a web request. So the gate is untouched and the *call* is skipped,
        // which means the bypass is visible in one place and applies to exactly
        // the placements that name the member of staff responsible for it.
        if ($placement->placedOnBehalfBy === null && $account !== null) {
            $reasons = [...$reasons, ...$this->eligibility->outstanding($account)];
        }

        // The other half of having a person at the desk: the same check the
        // customer's own checkout meets, cleared by the cashier saying the
        // customer was told.
        if ($placement->placedOnBehalfBy !== null && $account !== null && ! $placement->allergenConflictsAcknowledged) {
            $reasons = [...$reasons, ...$this->allergenReasons($account, array_map(
                static fn (ComposedLine $line): string => $line->catalogueItemId,
                $placement->lines,
            ), array_map(static fn (ComposedLine $line): array => $line->optionIds, $placement->lines))];
        }

        $effectiveDate = $placement->requestedDate;
        $zone = null;

        // Delivery only. A pickup and a counter sale have no destination, so
        // "is this address theirs", "do we serve it" and "does the fee price in
        // this order's currency" are three questions about nothing — and
        // `zoneFor()` on a null address is not a refusal, it is a crash.
        if ($placement->fulfilmentType->requiresAddress() && $address !== null) {
            if ($account !== null) {
                $reasons = [...$reasons, ...$this->addressReasons((string) $account->getKey(), $address)];
            }

            // The desk only: generation and quotations were agreed earlier.
            if ($placement->requireDeliveryPhone && ! $this->phones->resolves($address->contact_point_id, $account === null ? null : (string) $account->getKey())) {
                $reasons[] = ['reason' => 'phone_required'];
            }

            [$zone, $zoneReasons] = $this->zoneFor($placement->branchId, $address);
            $reasons = [...$reasons, ...$zoneReasons];

            // Subscription generation passes false: a standing subscriber is
            // not refused retroactively because a kitchen edited its map.
            if ($placement->enforceWindowOffer) {
                $reasons = [...$reasons, ...$this->windowReasons($zone, $placement->deliveryWindowCode)];
            }

            if ($zone instanceof DeliveryZone && $zone->delivery_fee_minor !== null && $zone->currency_code !== $placement->currencyCode) {
                $reasons[] = [
                    'reason' => 'currency_mismatch',
                    'subject' => 'delivery_fee',
                    'expected_currency' => $placement->currencyCode,
                    'offered_currency' => $zone->currency_code,
                ];
            }
        }

        // Delivery *and* pickup. The cut-off is about when the food can be made,
        // not about when it can be carried, so a collection asked for after the
        // branch closed its book for that day is refused exactly as a delivery
        // is. A counter sale is handed over now and has no day to be late for.
        if ($placement->fulfilmentType !== FulfilmentType::Counter) {
            $reasons = [...$reasons, ...$this->composedTimingReasons($placement, $zone, $effectiveDate, $now)];
        }

        $channel = SalesChannel::withoutTenancy()->whereKey($placement->salesChannelId)->first();

        [$snapshots, $lineReasons] = $this->composedSnapshots($placement, $effectiveDate);
        $reasons = [...$reasons, ...$lineReasons];

        // Guarded exactly as `placeNow()` guards it, and for the same reason: a
        // subtotal summed over the lines that survived is not this order's
        // subtotal, so testing it against an agreement minimum would invent a
        // `minimum_order_not_met` on top of the refusals that are already true.
        if ($lineReasons === []) {
            $subtotal = array_sum(array_map(static fn (array $line): int => $line['line_total_minor'], $snapshots));
            $reasons = [...$reasons, ...$this->agreementReasons($account, $channel, $subtotal, $effectiveDate ?? $now)];
        }

        if ($reasons !== []) {
            throw new PlacementRefused($reasons);
        }

        $agreement = $this->activeAgreementSnapshot($account, $channel, $effectiveDate ?? $now);

        $order = $this->persist(
            account: $account,
            address: $address,
            organisationId: $placement->organisationId,
            salesChannelId: $placement->salesChannelId,
            branchId: $placement->branchId,
            currencyCode: $placement->currencyCode,
            snapshots: $snapshots,
            zone: $zone,
            deliveryWindowCode: $placement->deliveryWindowCode,
            effectiveDate: $effectiveDate,
            now: $now,
            fulfilmentType: $placement->fulfilmentType,
            paymentMethod: $placement->paymentMethod,
            placedOnBehalfBy: $placement->placedOnBehalfBy,
            b2bAgreementId: $agreement['agreement_id'] ?? null,
            priceListId: $agreement['price_list_id'] ?? null,
            allergyNote: $placement->allergyNote,
            allergenConflictsAcknowledged: $placement->allergenConflictsAcknowledged,
            // False only for subscription generation, which would alert daily.
            alertsManagers: $placement->enforceWindowOffer,
            // A subscription day and an accepted quotation were settled earlier:
            // the calendar is not asked about them, so it is not charged for them.
            countsPortions: ! $placement->keepsAgreedDay(),
            waivesDeliveryFee: $placement->waivesDeliveryFee,
        );

        $this->audit->record(
            'order.placed',
            actorUserId: $this->context->userId(),
            subjectType: 'order',
            subjectId: (string) $order->getKey(),
            metadata: [
                'composed' => true,
                'customer_account_id' => $account === null ? null : (string) $account->getKey(),
                'fulfilment_type' => $placement->fulfilmentType->value,
                'placed_on_behalf_by' => $placement->placedOnBehalfBy,
                'line_count' => count($snapshots),
                'total_minor' => $order->total_minor,
                'currency' => $order->currency_code,
                'payment_method' => $order->payment_method->value,
            ],
        );

        return $order;
    }

    /**
     * Whether the placement's own fields agree with the way it says the order
     * leaves — as refusals, not as exceptions.
     *
     * `FulfilmentType::requiresCustomer()` and `requiresAddress()` are the same
     * two predicates `orders_fulfilment_shape_check` states in SQL, asked here
     * so the answer arrives as a sentence rather than as SQLSTATE 23514 from
     * three layers down. The database keeps the constraint regardless — an
     * importer or a backfill is not going through this method — but a desk agent
     * who picked "counter" for a customer they had already given an address for
     * is owed "an address does not apply to a counter sale", not a 500.
     *
     * Three reasons, and the third is the one that would otherwise go unsaid:
     *
     *  * `customer_required` — delivery and pickup. Somebody has to be rung.
     *  * `address_required` — delivery. Somebody has to be driven to.
     *  * `address_not_applicable` — pickup and counter. Refused rather than
     *    silently dropped, because an address supplied and ignored means the
     *    caller believed something about this order that is not true of it, and
     *    the honest answer is to say so before the food is cooked.
     *
     * Collected beside every other reason rather than thrown, so that a
     * placement wrong in two ways says both.
     *
     * @return list<array<string, mixed>>
     */
    private function shapeReasons(ComposedPlacement $placement): array
    {
        $type = $placement->fulfilmentType;
        $reasons = [];

        if ($type->requiresCustomer() && $placement->account === null) {
            $reasons[] = ['reason' => 'customer_required', 'fulfilment_type' => $type->value];
        }

        if ($type->requiresAddress() && $placement->address === null) {
            $reasons[] = ['reason' => 'address_required', 'fulfilment_type' => $type->value];
        }

        if (! $type->requiresAddress() && $placement->address !== null) {
            $reasons[] = ['reason' => 'address_not_applicable', 'fulfilment_type' => $type->value];
        }

        return $reasons;
    }

    /**
     * Who holds the idempotency key for a composed placement.
     *
     * `idempotency_keys_subject_check` is `num_nonnulls(user_id,
     * customer_account_id) = 1` — exactly one subject, never both — so this is a
     * choice and not a pair, and the choice moved when the desk arrived.
     *
     * **A staff placement keys on the member of staff.** The customer may be an
     * account provisioned during the call, or on a counter sale may not exist at
     * all, and neither is a durable subject for a replay guard. The agent is:
     * they are who double-taps the button, they are who the retry comes from,
     * and their user id is already on the placement as `placedOnBehalfBy`.
     * `customerAccountId` is null on that arm because the CHECK forbids the
     * pair, not because the customer is unknown.
     *
     * **Everything else is unchanged** — a registered customer keys on their own
     * identity, a guest on the account that is the only durable thing about
     * them, exactly as `place()` does.
     *
     * Both null is reachable and deliberate: a counter sale with no customer and
     * no staff user is a legal composed shape, and `OrderIdempotency` answers
     * that by declining to protect the placement rather than by inventing a
     * subject. Nothing on the platform composes one today — the desk always
     * names its agent — and a placement with no subject at all has nobody whose
     * retry the key would be recognising.
     *
     * @return array{0: string|null, 1: string|null}
     */
    private function composedSubject(ComposedPlacement $placement): array
    {
        if ($placement->placedOnBehalfBy !== null) {
            return [$placement->placedOnBehalfBy, null];
        }

        $account = $placement->account;

        if (! $account instanceof CustomerAccount) {
            return [null, null];
        }

        return [
            $account->user_id,
            $account->user_id === null ? (string) $account->getKey() : null,
        ];
    }

    /**
     * @throws PlacementRefused|ApiException
     */
    private function placeNow(
        Cart $cart,
        CustomerAccount $account,
        CustomerAddress $address,
        ?string $deliveryWindowCode,
        ?CarbonImmutable $requestedDate,
        bool $allergenConflictsAcknowledged = false,
        bool $requireDeliveryPhone = false,
    ): Order {
        $now = CarbonImmutable::now();
        $reasons = [];

        // PA1. The seller's standing is checked before anything is accumulated,
        // and it throws its own code rather than joining `reasons`. Every entry
        // in that list describes something the shopper can fix — a closed
        // branch, a passed cut-off, a price that moved — and a client that
        // renders them together would file "this kitchen has been suspended"
        // under "try again with a different slot". A withdrawn tenant is not a
        // basket problem.
        $this->trading->assertTrading($cart->organisation_id);

        if (! $cart->isShoppable()) {
            // Nothing else can be usefully said about a basket that is no
            // longer a basket, and repricing a converted one would be work
            // done to produce a refusal that is already certain.
            throw new PlacementRefused([['reason' => 'cart_not_open', 'status' => $cart->status->value]]);
        }

        /** @var list<CartItem> $lines */
        $lines = $cart->items()->orderBy('created_at')->orderBy('id')->get()->all();

        if ($lines === []) {
            throw new PlacementRefused([['reason' => 'cart_empty']]);
        }

        $reasons = [...$reasons, ...$this->eligibility->outstanding($account)];
        $reasons = [...$reasons, ...$this->addressReasons($cart->customer_account_id, $address)];

        if ($requireDeliveryPhone && ! $this->phones->resolves($address->contact_point_id, (string) $account->getKey())) {
            $reasons[] = ['reason' => 'phone_required'];
        }

        // Read at placement, not trusted from the preview: allergies changed
        // on another device since the basket was filled are caught here.
        if (! $allergenConflictsAcknowledged) {
            $reasons = [...$reasons, ...$this->allergenReasons($account, array_map(
                static fn (CartItem $line): string => $line->catalogue_item_id,
                $lines,
            ), array_map(static fn (CartItem $line): array => array_column($line->selected_options ?? [], 'id'), $lines))];
        }

        $effectiveDate = $this->effectiveDate($lines, $requestedDate, $reasons);

        [$zone, $zoneReasons] = $this->zoneFor($cart->branch_id, $address);
        $reasons = [...$reasons, ...$zoneReasons];
        $reasons = [...$reasons, ...$this->windowReasons($zone, $deliveryWindowCode)];

        if ($zone instanceof DeliveryZone && $zone->delivery_fee_minor !== null && $zone->currency_code !== $cart->currency_code) {
            $reasons[] = [
                'reason' => 'currency_mismatch',
                'subject' => 'delivery_fee',
                'expected_currency' => $cart->currency_code,
                'offered_currency' => $zone->currency_code,
            ];
        }

        // The basket's branch is usually null, and `OrderTimingRules` answers
        // for whichever branches serve it then. A customer who names no day is
        // asked about today, as `LineProbe` reads it: leaving the field blank
        // must not be a way round the kitchen's hours.
        $reasons = [...$reasons, ...$this->timing->refusals(
            $cart->organisation_id,
            $cart->branch_id,
            $zone,
            $effectiveDate,
            $deliveryWindowCode,
            $now,
            leadTime: true,
        )];
        $reasons = [...$reasons, ...$this->timing->pauseRefusals($cart->organisation_id, $now)];
        $reasons = [...$reasons, ...$this->timing->capacityRefusals($cart->organisation_id, $effectiveDate, $deliveryWindowCode)];

        $channel = SalesChannel::withoutTenancy()->whereKey($cart->sales_channel_id)->first();
        $reasons = [...$reasons, ...$this->timing->hiddenRefusals($channel)];

        [$snapshots, $lineReasons] = $this->repriced($cart, $lines, $effectiveDate, $account);
        $reasons = [...$reasons, ...$lineReasons];

        if ($lineReasons === []) {
            $subtotal = array_sum(array_map(static fn (array $line): int => $line['line_total_minor'], $snapshots));
            $reasons = [...$reasons, ...$this->agreementReasons($account, $channel, $subtotal, $effectiveDate ?? $now)];
            $reasons = [...$reasons, ...$this->timing->minimumRefusals($zone, $subtotal, $cart->currency_code)];
        }

        if ($reasons !== []) {
            throw new PlacementRefused($reasons);
        }

        $agreement = $this->activeAgreementSnapshot($account, $channel, $effectiveDate ?? $now);

        $order = $this->persist(
            account: $account,
            address: $address,
            organisationId: $cart->organisation_id,
            salesChannelId: $cart->sales_channel_id,
            branchId: $cart->branch_id,
            currencyCode: $cart->currency_code,
            snapshots: $snapshots,
            zone: $zone,
            deliveryWindowCode: $deliveryWindowCode,
            effectiveDate: $effectiveDate,
            now: $now,
            // Both stated rather than defaulted, which is the restructuring the
            // Order Desk forced: `persist()` used to hardcode cash on delivery,
            // and a shared writer that decides a commercial fact for its callers
            // is a writer the second caller has to work around. A cart checkout
            // is a courier delivery paid at the door — that has not changed, and
            // now it is said here instead of being assumed there.
            fulfilmentType: FulfilmentType::Delivery,
            paymentMethod: PaymentMethod::CashOnDelivery,
            b2bAgreementId: $agreement['agreement_id'] ?? null,
            priceListId: $agreement['price_list_id'] ?? null,
            allergenConflictsAcknowledged: $allergenConflictsAcknowledged,
            // Same transaction, deliberately. An order beside a still-open
            // basket is how a customer orders the same food twice.
            within: function (Order $order) use ($cart): void {
                $this->timing->holdCapacity($order);
                $this->carts->markConverted($cart, (string) $order->getKey());
            },
        );

        $this->audit->record(
            'order.placed',
            actorUserId: $this->context->userId(),
            subjectType: 'order',
            subjectId: (string) $order->getKey(),
            metadata: [
                'cart_id' => (string) $cart->getKey(),
                'customer_account_id' => (string) $account->getKey(),
                'line_count' => count($snapshots),
                'total_minor' => $order->total_minor,
                'currency' => $order->currency_code,
                'payment_method' => $order->payment_method->value,
            ],
        );

        return $order;
    }

    /**
     * Write the order and its lines, in one transaction.
     *
     * Extracted so a basket placement and a composed one cannot drift: the
     * address snapshot, the zone fee, the payment method and the line copy are
     * the same act whoever asked for it, and two copies of this would be two
     * copies of the §4.8 denylist decision about what an order line may carry.
     *
     * **Nothing commercial is decided here any more.** `payment_method` was
     * hardcoded to cash on delivery in this method for the whole of C1, which
     * was true of every order the platform could then take and stopped being
     * true the moment somebody could pay at a counter. Both callers now state
     * the fulfilment type and the payment method, so the one place that knows
     * *how* the order was sold is the one that took it, and this method's job is
     * back to being the shape of the row.
     *
     * **The address snapshot is conditional.** A pickup and a counter sale have
     * no destination, and `orders_fulfilment_shape_check` refuses either of them
     * carrying a `delivery_line_one`. When `$address` is null every `delivery_*`
     * column is simply never written and stays null — including the fee, which
     * keeps `orders_total_check` (`total = subtotal + COALESCE(fee, 0) + tva`)
     * satisfied without a special case. The TVA is the sum of the lines' own,
     * which `withTva()` put on the snapshots; it is never charged on the fee.
     * What is *still* written on that branch is `delivery_window_code` and
     * `requested_delivery_date`: a pickup has a promised slot, and the promise
     * is not about travel.
     *
     * **And when there is an address, the whole of it is copied now.** The
     * building, the floor, the apartment, the directions and the contact point
     * have been on `customer_addresses` since it was created and never reached
     * the order; the fulfilment migration added the columns and this is the
     * method that fills them. Both paths flow through here, so a cart checkout
     * gains the richer snapshot too — which is the point. An order delivered to
     * "Rue Gouraud 12" with the *fourth floor, ring twice* part left behind in a
     * table the customer may edit tomorrow is a snapshot that failed at the one
     * job a snapshot has.
     *
     * `$within` runs inside the same transaction after the order exists. The
     * basket path uses it to mark the cart converted; the composed path passes
     * nothing, because there is no basket to convert.
     *
     * **The allergy snapshot is here so no path can miss it**, and it follows the
     * lines because it names the ones each allergy conflicts with. `StaffAlerts`
     * is safe inside this transaction: it cannot refuse the order it is about.
     *
     * @param  CustomerAccount|null  $account  null only on a counter sale for somebody the desk did not name
     * @param  CustomerAddress|null  $address  null for pickup and counter; the whole snapshot block turns on it
     * @param  list<array<string, mixed>>  $snapshots
     * @param  (callable(Order): mixed)|null  $within
     */
    private function persist(
        ?CustomerAccount $account,
        ?CustomerAddress $address,
        string $organisationId,
        string $salesChannelId,
        ?string $branchId,
        string $currencyCode,
        array $snapshots,
        ?DeliveryZone $zone,
        ?string $deliveryWindowCode,
        ?CarbonImmutable $effectiveDate,
        CarbonImmutable $now,
        FulfilmentType $fulfilmentType,
        PaymentMethod $paymentMethod,
        ?string $placedOnBehalfBy = null,
        ?callable $within = null,
        ?string $b2bAgreementId = null,
        ?string $priceListId = null,
        ?string $allergyNote = null,
        bool $allergenConflictsAcknowledged = false,
        bool $alertsManagers = true,
        bool $countsPortions = true,
        bool $waivesDeliveryFee = false,
    ): Order {
        $subtotal = array_sum(array_map(static fn (array $line): int => $line['line_total_minor'], $snapshots));
        [$tva, $tvaRate] = self::orderTva($snapshots);
        $fee = $zone instanceof DeliveryZone ? $zone->delivery_fee_minor : null;

        if ($waivesDeliveryFee && $fee !== null) {
            $fee = 0;
        }

        return DB::transaction(function () use (
            $account, $address, $organisationId, $salesChannelId, $branchId, $currencyCode,
            $snapshots, $zone, $fee, $subtotal, $tva, $tvaRate, $deliveryWindowCode, $effectiveDate, $now, $within,
            $b2bAgreementId, $priceListId, $fulfilmentType, $paymentMethod, $placedOnBehalfBy,
            $allergyNote, $allergenConflictsAcknowledged, $alertsManagers, $countsPortions,
        ): Order {
            $order = new Order;
            $order->order_number = $this->numbers->next();
            $order->organisation_id = $organisationId;
            $order->customer_account_id = $account === null ? null : (string) $account->getKey();
            $order->sales_channel_id = $salesChannelId;
            $order->branch_id = $branchId;
            $order->status = OrderStatus::Placed;
            $order->currency_code = $currencyCode;
            $order->subtotal_minor = $subtotal;
            $order->delivery_fee_minor = $fee;
            $order->tva_minor = $tva;
            $order->tva_rate_percent = $tvaRate;
            $order->total_minor = $subtotal + ($fee ?? 0) + $tva;
            $order->fulfilment_type = $fulfilmentType;

            if ($address !== null) {
                // The address as it stands right now, copied. Editing it later
                // must not change where this order was sent.
                $this->destinationColumns($order, $address, $zone);
            }

            // Outside the address branch on purpose. "Be here at six" is a
            // promise whether or not the food travels, so a pickup keeps its
            // window and its day while carrying no destination at all.
            $order->delivery_window_code = $deliveryWindowCode;
            $order->requested_delivery_date = $effectiveDate;
            $order->payment_method = $paymentMethod;
            $order->placed_on_behalf_by = $placedOnBehalfBy;
            $order->b2b_agreement_id = $b2bAgreementId;
            $order->price_list_id = $priceListId;
            $order->placed_at = $now;
            $order->created_by = $this->context->userId();
            $order->allergy_note = $allergyNote;
            $order->lock_version = 0;
            $order->save();

            $lines = array_map(fn (array $snapshot): OrderLine => $this->writeLine($order, $snapshot), $snapshots);

            $this->snapshotAllergy($order, $account, $lines, $allergenConflictsAcknowledged, $placedOnBehalfBy, $now);

            if ($countsPortions) {
                $this->portions->take($order);
                $order->portions_counted = true;
            }

            $order->save();

            if ($within !== null) {
                $within($order);
            }

            if ($alertsManagers) {
                $this->alertAllergy($order);
            }

            return $order;
        });
    }

    /**
     * `allergen_conflict`, one per conflicting meal.
     *
     * Read at placement, not trusted from a preview: allergies changed on another
     * device since the basket was filled are caught here. `cause` carries the
     * rule's own word for it, since `reason` names the refusal.
     *
     * @param  list<string>  $catalogueItemIds
     * @param  array<int, list<string>>  $optionIds  each line's chosen options, by the same index
     * @return list<array<string, mixed>>
     */
    private function allergenReasons(CustomerAccount $account, array $catalogueItemIds, array $optionIds): array
    {
        return array_map(static fn (array $conflict): array => [
            'reason' => 'allergen_conflict',
            'catalogue_item_id' => $conflict['catalogue_item_id'],
            'cause' => $conflict['reason'],
            'allergen_codes' => $conflict['allergen_codes'],
        ], $this->allergenCheck->conflicts($account, $catalogueItemIds, $optionIds));
    }

    /**
     * Copy the buyer's declared allergies onto the order, each with the lines it
     * conflicts with, and record who accepted a conflict.
     *
     * Every allergy, not only conflicts: the cook should know about a severe one
     * even when the check found no match. An `unassessed` meal conflicts with all
     * of them, because nothing says what it holds. An `excluded` one names no
     * allergy, so it reaches only the acknowledgement.
     *
     * Asked only when there is something to find, so a customer who declared
     * nothing costs subscription generation no per-line check.
     *
     * @param  list<OrderLine>  $lines
     * @param  string|null  $acknowledgedBy  the cashier; null when the customer acknowledged it
     */
    private function snapshotAllergy(
        Order $order,
        ?CustomerAccount $account,
        array $lines,
        bool $acknowledged,
        ?string $acknowledgedBy,
        CarbonImmutable $now,
    ): void {
        $declared = $account === null ? [] : $this->allergenCheck->declared($account);

        // Asked line by line, because two lines of one dish with different
        // sauces are different food: the conflict is the line's, not the dish's.
        $conflicts = [];

        if ($account !== null && ($declared !== [] || $acknowledged)) {
            foreach ($lines as $line) {
                foreach ($this->allergenCheck->conflicts($account, [$line->catalogue_item_id], [array_column($line->selected_options ?? [], 'id')]) as $conflict) {
                    $conflicts[] = [...$conflict, 'line_id' => (string) $line->getKey()];
                }
            }
        }

        $order->allergy_snapshot = $declared === [] ? null : array_map(static function (array $allergy) use ($conflicts): array {
            $lineIds = [];

            foreach ($conflicts as $conflict) {
                if ($conflict['reason'] === 'unassessed' || in_array($allergy['allergen_code'], $conflict['allergen_codes'], true)) {
                    $lineIds[] = $conflict['line_id'];
                }
            }

            return [...$allergy, 'conflicts_with_line' => $lineIds];
        }, $declared);

        $accepted = $acknowledged && $conflicts !== [];

        $order->allergy_acknowledged_at = $accepted ? $now : null;
        $order->allergy_acknowledged_by = $accepted ? $acknowledgedBy : null;
    }

    /**
     * Tell the managers about an order with an allergy on it. The allergens stay
     * off the alert, which outlives the customer; the link shows the rest.
     */
    private function alertAllergy(Order $order): void
    {
        if ($order->allergy_snapshot === null && $order->allergy_note === null) {
            return;
        }

        $this->alerts->send(StaffAlertType::AllergyOrder, $order->organisation_id, (string) $order->getKey(), [
            'order_number' => $order->order_number,
            'total_minor' => $order->total_minor,
            'currency_code' => $order->currency_code,
            'severe' => $order->hasSevereAllergy(),
        ]);
    }

    /**
     * Copy an address onto the order's delivery snapshot — at placement, and
     * again when an edit sends the order somewhere new.
     */
    private function destinationColumns(Order $order, CustomerAddress $address, ?DeliveryZone $zone): void
    {
        $area = DeliveryArea::query()->whereKey($address->delivery_area_id)->first();

        $order->delivery_label = $address->label;
        $order->delivery_line_one = $address->line_one;
        $order->delivery_line_two = $address->line_two;
        // The gazetteer's `region` — the governorate or district. It is
        // deliberately unpopulated in the platform data (OD-12), so this is
        // usually null; the column exists because a courier manifest has a city
        // line and a snapshot that could not fill it would send somebody back
        // to a table that has since changed.
        $order->delivery_city = $area?->region;
        $order->delivery_area_name_en = $area?->name_en;
        $order->delivery_area_name_ar = $area?->name_ar;
        $order->delivery_area_id = $address->delivery_area_id;
        $order->delivery_zone_id = $zone?->getKey() === null ? null : (string) $zone->getKey();
        // The half of the address that never used to travel. Copied rather than
        // joined for the reason the rest of the block is: the row it came from
        // may be edited, moved or deleted, and the delivery that already
        // happened may not be rewritten by any of that. The contact point is a
        // reference and not a copied number — which number the courier was
        // *given* is the durable fact, and the verification state travels with
        // the row.
        $order->delivery_building = $address->building;
        $order->delivery_floor = $address->floor;
        $order->delivery_apartment = $address->apartment;
        $order->delivery_directions = $address->directions;
        $order->delivery_contact_point_id = $address->contact_point_id;
    }

    /**
     * Write one snapshot as an order line.
     *
     * @param  array<string, mixed>  $snapshot
     */
    private function writeLine(Order $order, array $snapshot): OrderLine
    {
        $line = new OrderLine;
        $line->order_id = (string) $order->getKey();
        $line->catalogue_item_id = $snapshot['catalogue_item_id'];
        $line->catalogue_item_variant_id = $snapshot['catalogue_item_variant_id'];
        $line->name_en = $snapshot['name_en'];
        $line->name_ar = $snapshot['name_ar'];
        $line->variant_label = $snapshot['variant_label'];
        $line->quantity = $snapshot['quantity'];
        $line->unit_price_minor = $snapshot['unit_price_minor'];
        $line->line_total_minor = $snapshot['line_total_minor'];
        $line->tva_minor = $snapshot['tva_minor'];
        $line->currency_code = $snapshot['currency_code'];
        $line->allergens = $snapshot['allergens'];
        $line->pack_summary = $snapshot['pack_summary'];
        $line->selected_options = ($snapshot['selected_options'] ?? []) === [] ? null : $snapshot['selected_options'];
        $line->note = $snapshot['note'] ?? null;
        $line->line_key = $snapshot['line_key'] ?? '';
        $line->price_list_id = $snapshot['price_list_id'];
        $line->price_list_item_id = $snapshot['price_list_item_id'];
        // NULL for every line the resolver priced — which is every line except
        // a subscription's grandfathered one.
        $line->price_source = $snapshot['price_source'] ?? null;
        $line->save();

        return $line;
    }

    /**
     * Change an order already placed: its lines, and optionally its address,
     * its day and slot, and how it will be paid.
     *
     * Staff only — the Order Desk's `PATCH`. The order keeps its customer, its
     * channel, its branch, its currency and how it leaves; everything else is
     * re-decided by the same gates a placement passes, with three differences:
     *
     *  * **Every line is repriced** on the order's own channel, on the day it is
     *    for — the desk's quote asks the same question, so the total read out is
     *    the total saved.
     *  * **Only what changed is re-checked.** The address gates run for a new
     *    address; the window gate for a new address or slot; the schedule gate
     *    for a new day or slot. An edit to a quantity must not be refused because
     *    the slot it already holds has since closed.
     *  * **The allergens are re-checked whatever changed**, against the customer's
     *    declarations as they stand now, and the snapshot is refreshed with them.
     *    An earlier acknowledgement covered a different basket, so a conflict that
     *    remains is refused until acknowledged again.
     *  * **The cut-off is staff's to override**, and only the cut-off: a day in
     *    the past or a day the branch is closed is still refused. Overriding it
     *    is recorded on the audit row.
     *
     * Lines are matched by article (item + variant). An unchanged quantity keeps
     * its row and is repriced in place; a changed or removed one is released
     * from stock and deleted, and a changed or added one inserted and consumed —
     * delete before insert, because `order_lines_one_row_per_article` holds one
     * row per article. Stock moves only on a confirmed order: a placed one has
     * not been consumed yet.
     *
     * Refused, as `order.placement_refused`, with `order_not_amendable` (see
     * `OrderAmendability` for every `because`), `total_below_paid` when money
     * already received exceeds the new total, and the whole placement vocabulary
     * for everything else.
     *
     * @throws PlacementRefused|ApiException
     */
    public function amend(Order $order, OrderAmendment $draft, int $ifMatch): Order
    {
        return $this->seller->during(
            $order->organisation_id,
            $order->branch_id,
            fn (): Order => DB::transaction(fn (): Order => $this->amendNow($order, $draft, $ifMatch)),
        );
    }

    /**
     * @throws PlacementRefused|ApiException
     */
    private function amendNow(Order $order, OrderAmendment $draft, int $ifMatch): Order
    {
        $now = CarbonImmutable::now();

        // The lock serialises this edit against Start, Ready, a receipt and a
        // colleague's edit; the version check is the lost-update guard.
        $locked = Order::query()->whereKey($order->getKey())->lockForUpdate()->first();

        if (! $locked instanceof Order || $locked->lock_version !== $ifMatch) {
            throw new ApiException(
                ErrorCode::ResourceConflict,
                'This order changed while you were working on it. Reload it and try again.',
            );
        }

        $this->trading->assertTrading($locked->organisation_id);

        if ($draft->lines === []) {
            throw new PlacementRefused([['reason' => 'cart_empty']]);
        }

        $stored = $locked->lines()->orderBy('created_at')->orderBy('id')->get();

        $because = $this->amendability->reason($locked, $stored);

        if ($because !== null) {
            throw new PlacementRefused([['reason' => 'order_not_amendable', 'because' => $because]]);
        }

        $account = $locked->customer_account_id === null
            ? null
            : CustomerAccount::query()->whereKey($locked->customer_account_id)->first();

        $storedDate = $locked->requested_delivery_date?->toDateString();
        $dateChanged = $draft->requestedDate !== null && $draft->requestedDate->toDateString() !== $storedDate;
        $windowChanged = $draft->windowCode !== null && $draft->windowCode !== $locked->delivery_window_code;
        $effectiveDate = $draft->requestedDate ?? $locked->requested_delivery_date;
        $windowCode = $draft->windowCode ?? $locked->delivery_window_code;
        $address = $draft->address;
        $fulfilmentType = $locked->fulfilment_type;

        $placement = new ComposedPlacement(
            account: $account,
            address: $address,
            organisationId: $locked->organisation_id,
            salesChannelId: $locked->sales_channel_id,
            branchId: $locked->branch_id,
            currencyCode: $locked->currency_code,
            lines: $draft->lines,
            deliveryWindowCode: $windowCode,
            requestedDate: $effectiveDate,
            fulfilmentType: $fulfilmentType,
            placedOnBehalfBy: $this->context->userId(),
            paymentMethod: $draft->paymentMethod ?? $locked->payment_method,
        );

        $reasons = [];
        $zone = null;

        if ($address !== null) {
            if (! $fulfilmentType->requiresAddress()) {
                $reasons[] = ['reason' => 'address_not_applicable', 'fulfilment_type' => $fulfilmentType->value];
            } else {
                if ($account !== null) {
                    $reasons = [...$reasons, ...$this->addressReasons((string) $account->getKey(), $address)];
                }

                [$zone, $zoneReasons] = $this->zoneFor($locked->branch_id, $address);
                $reasons = [...$reasons, ...$zoneReasons];

                if ($zone instanceof DeliveryZone && $zone->delivery_fee_minor !== null && $zone->currency_code !== $locked->currency_code) {
                    $reasons[] = [
                        'reason' => 'currency_mismatch',
                        'subject' => 'delivery_fee',
                        'expected_currency' => $locked->currency_code,
                        'offered_currency' => $zone->currency_code,
                    ];
                }
            }
        }

        $servingZone = $zone ?? ($locked->delivery_zone_id === null
            ? null
            : DeliveryZone::query()->whereKey($locked->delivery_zone_id)->first());

        if ($fulfilmentType->requiresAddress() && ($address !== null || $windowChanged)) {
            $reasons = [...$reasons, ...$this->windowReasons($servingZone, $windowCode)];
        }

        $cutOffOverridden = false;

        if ($fulfilmentType !== FulfilmentType::Counter && ($dateChanged || $windowChanged) && $effectiveDate instanceof CarbonImmutable) {
            $timing = fn (bool $waiveCutOff): array => $this->timing->refusals(
                $locked->organisation_id,
                $locked->branch_id,
                $servingZone,
                $effectiveDate,
                $windowCode,
                $now,
                leadTime: false,
                waiveCutOff: $waiveCutOff,
            );

            $refused = $timing(false);

            if (($refused[0]['reason'] ?? null) === 'cut_off_passed') {
                $cutOffOverridden = true;
                $refused = $timing(true);
            }

            $reasons = [...$reasons, ...$refused];
        }

        if ($account !== null && ! $draft->allergenConflictsAcknowledged) {
            $reasons = [...$reasons, ...$this->allergenReasons($account, array_map(
                static fn (ComposedLine $line): string => $line->catalogueItemId,
                $draft->lines,
            ), array_map(static fn (ComposedLine $line): array => $line->optionIds, $draft->lines))];
        }

        $channel = SalesChannel::withoutTenancy()->whereKey($locked->sales_channel_id)->first();

        // A line the order already holds for this day keeps its place. The
        // calendar is about what can still be sold, and a kitchen that sold out
        // after taking this order has not un-taken it.
        $heldItemIds = $dateChanged ? [] : array_values($stored->pluck('catalogue_item_id')->map(static fn (mixed $id): string => (string) $id)->all());

        [$snapshots, $lineReasons] = $this->composedSnapshots($placement, $effectiveDate, $heldItemIds);
        $reasons = [...$reasons, ...$lineReasons];

        $subtotal = array_sum(array_map(static fn (array $line): int => $line['line_total_minor'], $snapshots));
        [$tva, $tvaRate] = self::orderTva($snapshots);
        $fee = $address !== null ? $zone?->delivery_fee_minor : $locked->delivery_fee_minor;
        $total = $subtotal + ($fee ?? 0) + $tva;

        // Both read the new subtotal, so neither is asked about a basket that
        // is already refused line by line — the same guard `composeNow()` has.
        if ($lineReasons === []) {
            $reasons = [...$reasons, ...$this->agreementReasons($account, $channel, $subtotal, $effectiveDate ?? $now)];

            // Read after the lock: a receipt written a moment ago counts.
            $paid = $locked->receivedMinor();

            if ($total < $paid) {
                $reasons[] = [
                    'reason' => 'total_below_paid',
                    'total_minor' => $total,
                    'paid_minor' => $paid,
                    'currency_code' => $locked->currency_code,
                ];
            }
        }

        if ($reasons !== []) {
            throw new PlacementRefused($reasons);
        }

        $totalBefore = $locked->total_minor;
        $confirmed = $locked->status === OrderStatus::Confirmed;

        // Against the day and the lines still on the order, before either moves.
        $this->portions->release($locked);

        /** @var array<string, OrderLine> $remaining */
        $remaining = [];

        foreach ($stored as $line) {
            $remaining[$line->catalogue_item_id.'|'.($line->catalogue_item_variant_id ?? '').'|'.$line->line_key] = $line;
        }

        $kept = [];
        $gone = [];
        $toInsert = [];
        $changedCount = 0;

        foreach ($snapshots as $snapshot) {
            $key = $snapshot['catalogue_item_id'].'|'.($snapshot['catalogue_item_variant_id'] ?? '').'|'.$snapshot['line_key'];
            $existing = $remaining[$key] ?? null;
            unset($remaining[$key]);

            if ($existing instanceof OrderLine && $this->sameQuantity((string) $existing->quantity, (string) $snapshot['quantity'])) {
                $kept[] = [$existing, $snapshot];

                continue;
            }

            if ($existing instanceof OrderLine) {
                $gone[] = $existing;
                $changedCount++;
            }

            $toInsert[] = $snapshot;
        }

        $removedCount = count($remaining);
        $gone = [...$gone, ...array_values($remaining)];
        $goneIds = array_map(static fn (OrderLine $line): string => (string) $line->getKey(), $gone);

        // Release first, while the consumes still name lines that exist.
        if ($confirmed) {
            $this->stock->restore($locked, $goneIds);
        }

        foreach ($kept as [$line, $snapshot]) {
            // The price moves; `pack_summary` does not — it is what the stock
            // deduction already read to know how much one sold unit took.
            $line->unit_price_minor = $snapshot['unit_price_minor'];
            $line->line_total_minor = $snapshot['line_total_minor'];
            $line->tva_minor = $snapshot['tva_minor'];
            $line->currency_code = $snapshot['currency_code'];
            $line->price_list_id = $snapshot['price_list_id'];
            $line->price_list_item_id = $snapshot['price_list_item_id'];
            $line->save();
        }

        if ($goneIds !== []) {
            OrderLine::query()->whereIn('id', $goneIds)->delete();
        }

        $inserted = array_map(fn (array $snapshot): OrderLine => $this->writeLine($locked, $snapshot), $toInsert);

        if ($confirmed && $inserted !== []) {
            $this->stock->consume($locked, $inserted);
        }

        $agreement = $this->activeAgreementSnapshot($account, $channel, $effectiveDate ?? $now);

        $locked->subtotal_minor = $subtotal;
        $locked->delivery_fee_minor = $fee;
        $locked->tva_minor = $tva;
        $locked->tva_rate_percent = $tvaRate;
        $locked->total_minor = $total;
        $locked->payment_method = $placement->paymentMethod;
        $locked->requested_delivery_date = $effectiveDate;
        $locked->delivery_window_code = $windowCode;
        $locked->b2b_agreement_id = $agreement['agreement_id'] ?? null;
        $locked->price_list_id = $agreement['price_list_id'] ?? null;

        if ($address !== null) {
            $this->destinationColumns($locked, $address, $zone);
        }

        if ($draft->allergyNote !== null) {
            $locked->allergy_note = $draft->allergyNote === '' ? null : $draft->allergyNote;
        }

        $this->snapshotAllergy(
            $locked,
            $account,
            array_values($locked->lines()->get()->all()),
            $draft->allergenConflictsAcknowledged,
            $this->context->userId(),
            $now,
        );

        if ($locked->portions_counted) {
            $this->portions->take($locked);
        }

        $locked->lock_version = $ifMatch + 1;
        $locked->save();

        $this->alertAllergy($locked);

        // No key may contain "code": the audit redactor matches by substring
        // and would blank `window_code` — hence `window`.
        $this->audit->record(
            'order.amended',
            actorUserId: $this->context->userId(),
            subjectType: 'order',
            subjectId: (string) $locked->getKey(),
            metadata: [
                'lines_added' => count($toInsert) - $changedCount,
                'lines_removed' => $removedCount,
                'lines_changed' => $changedCount,
                'total_before' => $totalBefore,
                'total_after' => $total,
                'window' => $windowCode,
                'date' => $effectiveDate?->toDateString(),
                'payment_method' => $placement->paymentMethod->value,
                'address_changed' => $address !== null,
                'cut_off_overridden' => $cutOffOverridden,
                'lock_version' => $locked->lock_version,
            ],
        );

        return $locked;
    }

    /**
     * Compared as decimals, never as strings: the column hands back `2.0000`
     * for the `2` an edit sends, and the two are the same quantity.
     */
    private function sameQuantity(string $stored, string $requested): bool
    {
        return is_numeric($stored) && is_numeric($requested) && bccomp($stored, $requested, 6) === 0;
    }

    /**
     * What a composed order is asked about its day and slot.
     *
     * **A subscription and an accepted quotation keep the path they always had**
     * (`ComposedPlacement::keepsAgreedDay()`): their own branch's schedule when
     * they have one, and nothing when they do not. A standing subscriber is not
     * refused retroactively and a quotation's day was agreed in writing, so none
     * of the wider rules a one-off order now meets reach either.
     *
     * **Everything else composed is a desk sale.** A cashier is talking to the
     * kitchen, so the lead time and the zone minimum do not apply; a closed
     * kitchen and a slot that has ended still do. No named day means nothing to
     * ask, as `ComposedPlacement` says of `requestedDate`.
     *
     * @return list<array<string, mixed>>
     */
    private function composedTimingReasons(
        ComposedPlacement $placement,
        ?DeliveryZone $zone,
        ?CarbonImmutable $effectiveDate,
        CarbonImmutable $now,
    ): array {
        if (! $effectiveDate instanceof CarbonImmutable) {
            return [];
        }

        if ($placement->keepsAgreedDay()) {
            $refusal = $placement->branchId === null
                ? null
                : $this->timing->scheduleRefusal($placement->branchId, $effectiveDate, $now);

            return $refusal === null ? [] : [$refusal];
        }

        return $this->timing->refusals(
            $placement->organisationId,
            $placement->branchId,
            $zone,
            $effectiveDate,
            $placement->deliveryWindowCode,
            $now,
            leadTime: false,
        );
    }

    /**
     * Probe and snapshot the lines of a composed placement.
     *
     * The sibling of `repriced()`, and it runs the *same* probe: a composed
     * order is refused for a withdrawn article, an unoffered one or an inactive
     * variant exactly as a basket is. The one difference is what happens to the
     * price half of the answer — see `PriceOverride`. Two refusals become
     * inapplicable when an override is supplied, `unpriced` and
     * `currency_mismatch`, because the caller has supplied both halves of the
     * thing that was missing; every other refusal stands, including a
     * `currency_mismatch` in the override itself, which is checked here rather
     * than trusted.
     *
     * The calendar is asked of everything but a subscription and an accepted
     * quotation, exempt for the reason `composedTimingReasons()` gives, and
     * `$heldItemIds`, the
     * articles an order being edited already holds for that day.
     *
     * @param  list<string>  $heldItemIds
     * @return array{0: list<array<string, mixed>>, 1: list<array<string, mixed>>}
     */
    private function composedSnapshots(ComposedPlacement $placement, ?CarbonImmutable $on, array $heldItemIds = []): array
    {
        $channel = SalesChannel::withoutTenancy()->whereKey($placement->salesChannelId)->first();

        if (! $channel instanceof SalesChannel) {
            return [[], [['reason' => 'channel_unknown', 'sales_channel_id' => $placement->salesChannelId]]];
        }

        $snapshots = [];
        $refusals = [];

        foreach ($placement->lines as $line) {
            $override = $line->price;

            $result = $this->probe->probe(
                $channel,
                $line->catalogueItemId,
                $line->catalogueItemVariantId,
                $line->quantity,
                $on,
                $placement->currencyCode,
                $placement->account,
                enforceCalendar: ! $placement->keepsAgreedDay()
                    && ($on !== null || $placement->fulfilmentType === FulfilmentType::Counter)
                    && ! in_array($line->catalogueItemId, $heldItemIds, true),
                // A standing subscription was sold before the dish lost its assessment,
                // and an edited order already holds its line. Each must keep going
                // rather than quietly stop. An accepted quotation is not exempt: a
                // dish nobody has assessed must not reach a plate through one.
                enforceAssessment: $placement->enforceWindowOffer
                    && ! in_array($line->catalogueItemId, $heldItemIds, true),
            );

            // A grandfathered line answers price and currency itself. A
            // subscription's own plan line answers channel availability too:
            // plans carry no channel rows (the plan editor has no writer for
            // them, and the storefront sells a plan on publication alone), and
            // the subscription is proof it was bought from the plan's own page.
            $waived = $override === null
                ? []
                : ($result->item?->item_type === CatalogueItemType::SubscriptionPlan
                    ? ['unpriced', 'currency_mismatch', 'channel_unavailable']
                    : ['unpriced', 'currency_mismatch']);

            $blocking = array_values(array_filter(
                $result->refusals,
                static fn (array $refusal): bool => ! in_array($refusal['reason'] ?? null, $waived, true),
            ));

            if ($override !== null && $override->currencyCode !== $placement->currencyCode) {
                $blocking[] = [
                    'reason' => 'currency_mismatch',
                    'catalogue_item_id' => $line->catalogueItemId,
                    'expected_currency' => $placement->currencyCode,
                    'offered_currency' => $override->currencyCode,
                ];
            }

            $item = $result->item;

            if ($blocking !== [] || ! $item instanceof CatalogueItem) {
                foreach ($blocking as $refusal) {
                    $refusals[] = $refusal + ['catalogue_item_id' => $line->catalogueItemId];
                }

                continue;
            }

            $selected = $this->dishOptions->snapshot($line->catalogueItemId, $line->optionIds);

            if ($selected === null) {
                $refusals[] = ['reason' => $this->dishOptions->refusal($line->catalogueItemId, $line->optionIds), 'catalogue_item_id' => $line->catalogueItemId];

                continue;
            }

            $variant = $result->variant;
            $unitPriceMinor = $override === null ? $result->price?->amountMinor : $override->unitPriceMinor;

            if ($unitPriceMinor === null) {
                $refusals[] = ['reason' => 'unpriced', 'catalogue_item_id' => $line->catalogueItemId];

                continue;
            }

            // Minor units, so the rounding happens exactly once, at the line
            // total — the same arithmetic `repriced()` performs.
            $lineTotal = (int) round($unitPriceMinor * (float) $line->quantity);

            $snapshots[] = [
                'catalogue_item_id' => (string) $item->getKey(),
                'catalogue_item_variant_id' => $variant?->getKey() === null ? null : (string) $variant->getKey(),
                'name_en' => $item->name_en,
                'name_ar' => $item->name_ar,
                'variant_label' => $variant === null ? null : ($variant->name_en ?? $variant->code),
                'quantity' => $line->quantity,
                'unit_price_minor' => $unitPriceMinor,
                'line_total_minor' => $lineTotal,
                'currency_code' => $placement->currencyCode,
                'allergens' => $this->publicAllergens($item, $line->optionIds),
                'pack_summary' => $variant === null ? null : $this->packSummary((string) $variant->getKey()),
                'selected_options' => $selected,
                'note' => $line->note,
                'line_key' => DishOptions::lineKey($line->optionIds, $line->note),
                // The tariff row is still recorded when there was one, even
                // behind an override: "which row said so today" is worth
                // knowing beside "what we actually charged".
                'price_list_id' => $result->price?->priceListId,
                'price_list_item_id' => $result->price?->priceListItemId,
                'price_source' => $override?->source,
                // Agreed earlier (a quotation's) and kept; null is computed below.
                'tva_minor' => $override?->tvaMinor,
            ];

            // ...with the rate it was agreed at, which `withTva()` keeps.
            if ($override?->tvaRatePercent !== null) {
                $snapshots[array_key_last($snapshots)]['tva_rate_percent'] = $override->tvaRatePercent;
            }
        }

        return [$this->withTva($placement->organisationId, $snapshots), $refusals];
    }

    /**
     * Reprice every line and snapshot what the customer is agreeing to.
     *
     * Collected rather than short-circuited: a basket with three withdrawn
     * articles tells the customer about three.
     *
     * @param  list<CartItem>  $lines
     * @return array{0: list<array<string, mixed>>, 1: list<array<string, mixed>>}
     */
    private function repriced(Cart $cart, array $lines, ?CarbonImmutable $on, CustomerAccount $buyer): array
    {
        $channel = SalesChannel::withoutTenancy()->whereKey($cart->sales_channel_id)->first();

        if (! $channel instanceof SalesChannel) {
            return [[], [['reason' => 'channel_unknown', 'sales_channel_id' => $cart->sales_channel_id]]];
        }

        $snapshots = [];
        $refusals = [];

        foreach ($lines as $line) {
            $result = $this->probe->probe(
                $channel,
                $line->catalogue_item_id,
                $line->catalogue_item_variant_id,
                $line->quantity,
                $on ?? $line->delivery_date,
                $cart->currency_code,
                $buyer,
            );

            if (! $result->isOrderable()) {
                foreach ($result->refusals as $refusal) {
                    $refusals[] = $refusal + ['cart_item_id' => (string) $line->getKey()];
                }

                continue;
            }

            $item = $result->item;
            $variant = $result->variant;
            $price = $result->price;

            // Re-read from the dish: an option withdrawn since it was added is not sold.
            $selected = $this->dishOptions->snapshot($line->catalogue_item_id, array_column($line->selected_options ?? [], 'id'));

            if ($selected === null) {
                $refusals[] = [
                    'reason' => $this->dishOptions->refusal($line->catalogue_item_id, array_column($line->selected_options ?? [], 'id')),
                    'catalogue_item_id' => $line->catalogue_item_id,
                    'cart_item_id' => (string) $line->getKey(),
                ];

                continue;
            }

            // Minor units, so the multiplication is integer × decimal and the
            // rounding happens exactly once, at the line total. Rounding the
            // unit price would compound across the order.
            $lineTotal = (int) round($price->amountMinor * (float) $line->quantity);

            $snapshots[] = [
                'catalogue_item_id' => (string) $item->getKey(),
                'catalogue_item_variant_id' => $variant?->getKey() === null ? null : (string) $variant->getKey(),
                'name_en' => $item->name_en,
                'name_ar' => $item->name_ar,
                'variant_label' => $variant === null ? null : ($variant->name_en ?? $variant->code),
                'quantity' => $line->quantity,
                'unit_price_minor' => $price->amountMinor,
                'line_total_minor' => $lineTotal,
                'currency_code' => $price->currencyCode,
                'allergens' => $this->publicAllergens($item, array_column($selected, 'id')),
                'pack_summary' => $variant === null ? null : $this->packSummary((string) $variant->getKey()),
                'selected_options' => $selected,
                'note' => $line->note,
                'line_key' => $line->line_key,
                'price_list_id' => $price->priceListId,
                'price_list_item_id' => $price->priceListItemId,
            ];
        }

        return [$this->withTva($cart->organisation_id, $snapshots), $refusals];
    }

    /**
     * TVA enters the snapshots here, once, for every line that does not already
     * carry it (a quotation's was agreed when it was quoted). Each line also carries
     * the rate it was computed at, so the order can record it.
     *
     * @param  list<array<string, mixed>>  $snapshots
     * @return list<array<string, mixed>>
     */
    private function withTva(string $sellerOrganisationId, array $snapshots): array
    {
        if ($snapshots === []) {
            return [];
        }

        $pending = array_filter($snapshots, static fn (array $line): bool => ($line['tva_minor'] ?? null) === null);

        $tva = $this->tva->for($sellerOrganisationId, array_values(array_map(static fn (array $line): array => [
            'catalogue_item_id' => $line['catalogue_item_id'],
            'line_total_minor' => $line['line_total_minor'],
        ], $pending)));

        foreach (array_keys($pending) as $position => $index) {
            $snapshots[$index]['tva_minor'] = $tva['lines'][$position];
        }

        return array_map(static fn (array $line): array => $line + ['tva_rate_percent' => $tva['rate_percent']], $snapshots);
    }

    /**
     * The order's TVA and the rate it was charged at. No TVA records a rate of 0,
     * so an order with every switch off is exactly what it was before TVA.
     *
     * @param  list<array<string, mixed>>  $snapshots
     * @return array{0: int, 1: string}
     */
    private static function orderTva(array $snapshots): array
    {
        $tva = array_sum(array_map(static fn (array $line): int => $line['tva_minor'], $snapshots));

        return [$tva, $tva > 0 ? $snapshots[0]['tva_rate_percent'] : '0.00'];
    }

    /**
     * The customer-facing allergen label, and nothing else.
     *
     * `DerivedAllergenService` returns the derivation and the source
     * ingredient beside the code and the containment; both are dropped here.
     * A source ingredient names part of a formulation, and an order line is
     * the most likely row on the platform to be handed to a courier or a
     * marketplace partner.
     *
     * A sauce or side chosen on the line joins the dish's label: the kitchen's
     * ticket, the desk and the customer's receipt all read this one list.
     *
     * @param  list<string>  $optionIds
     * @return list<array{allergen_code: string, containment: string}>
     */
    private function publicAllergens(CatalogueItem $item, array $optionIds): array
    {
        $derived = $this->allergens->forItem($item);

        $dish = array_map(
            static fn (array $allergen): array => [
                'allergen_code' => $allergen['allergen_code'],
                'containment' => $allergen['containment'],
            ],
            $derived['allergens'],
        );

        if ($optionIds === []) {
            return $dish;
        }

        return DishOptions::merge($dish, $this->dishOptions->allergensOf($optionIds)['allergens']);
    }

    /**
     * The pack as the customer bought it. Public detail only — size, unit,
     * pieces, net weight — never a cost or a supplier.
     *
     * @return array<string, mixed>|null
     */
    private function packSummary(string $variantId): ?array
    {
        $pack = CatalogueItemPackVariant::withoutTenancy()->whereKey($variantId)->first();

        if (! $pack instanceof CatalogueItemPackVariant) {
            return null;
        }

        return [
            'pack_quantity' => $pack->pack_quantity,
            'pack_unit_id' => $pack->pack_unit_id,
            'pack_piece_count' => $pack->pack_piece_count,
            'pack_format' => $pack->pack_format?->value,
            'net_weight_grams' => $pack->net_weight_grams,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function addressReasons(string $customerAccountId, CustomerAddress $address): array
    {
        if ($address->customer_account_id !== $customerAccountId) {
            // Deliberately the same answer as "no such address": confirming
            // that an identifier belongs to somebody else is a disclosure.
            return [['reason' => 'address_not_owned']];
        }

        if ($address->address_type !== CustomerAddressType::Delivery) {
            return [['reason' => 'address_not_deliverable', 'address_type' => $address->address_type->value]];
        }

        return [];
    }

    /**
     * Which zone serves this address for this kitchen, and why not when none
     * does.
     *
     * `ZoneResolver::explain` distinguishes "we have never delivered there"
     * from "we have paused delivering there", and the `AreaServiceLookup` port
     * adds the third case that neither of those covers: nobody on the platform
     * delivers there yet. Three different sentences for a customer, from three
     * different facts.
     *
     * @return array{0: DeliveryZone|null, 1: list<array<string, mixed>>}
     */
    private function zoneFor(?string $branchId, CustomerAddress $address): array
    {
        $areaId = $address->delivery_area_id;

        $explained = $this->zones->explain($areaId, $branchId);

        if ($explained['serves'] && $explained['zone'] instanceof DeliveryZone) {
            return [$explained['zone'], []];
        }

        if ($explained['zone'] instanceof DeliveryZone) {
            return [null, [[
                'reason' => 'zone_suspended',
                'delivery_area_id' => $areaId,
                'zone_status' => $explained['status'],
            ]]];
        }

        return [null, [[
            'reason' => 'area_not_served',
            'delivery_area_id' => $areaId,
            'served_by_anyone' => $this->areas->isServed($areaId),
        ]]];
    }

    /**
     * `window_not_offered` when the slot asked for is not one the resolved
     * zone runs — `ZoneWindowService::offeredCodes()` is the definition, a
     * code naming no window at all included. Nothing to say when no zone
     * resolved (`zoneFor()` already refused) or no slot was named.
     *
     * @return list<array<string, mixed>>
     */
    private function windowReasons(?DeliveryZone $zone, ?string $deliveryWindowCode): array
    {
        if (! $zone instanceof DeliveryZone || $deliveryWindowCode === null) {
            return [];
        }

        if (in_array($deliveryWindowCode, $this->zoneWindows->offeredCodes($zone), true)) {
            return [];
        }

        return [[
            'reason' => 'window_not_offered',
            'delivery_window_code' => $deliveryWindowCode,
            'delivery_zone_id' => (string) $zone->getKey(),
        ]];
    }

    /**
     * The single day this order is for.
     *
     * **This phase's orders carry one delivery date.** A basket whose lines
     * ask for two different days is a subscription-shaped order — the same
     * meal on Monday and on Wednesday — and it is refused rather than
     * flattened, because flattening would deliver Wednesday's food on Monday.
     * S1 is where a schedule becomes a thing an order can hold. Until then the
     * refusal is the honest answer, and `cart_items.delivery_date` is already
     * shaped to carry the schedule when it arrives.
     *
     * An explicit `$requestedDate` wins, and a basket that disagrees with it
     * is a contradiction rather than a preference.
     *
     * @param  list<CartItem>  $lines
     * @param  list<array<string, mixed>>  $reasons  appended to in place
     */
    private function effectiveDate(array $lines, ?CarbonImmutable $requested, array &$reasons): ?CarbonImmutable
    {
        $dates = [];

        foreach ($lines as $line) {
            if ($line->delivery_date !== null) {
                $dates[$line->delivery_date->toDateString()] = $line->delivery_date;
            }
        }

        if (count($dates) > 1) {
            $reasons[] = ['reason' => 'mixed_delivery_dates', 'dates' => array_keys($dates)];

            return $requested;
        }

        $fromLines = $dates === [] ? null : reset($dates);

        if ($requested !== null && $fromLines instanceof CarbonImmutable && $requested->toDateString() !== $fromLines->toDateString()) {
            $reasons[] = [
                'reason' => 'mixed_delivery_dates',
                'dates' => [$requested->toDateString(), $fromLines->toDateString()],
            ];
        }

        return $requested ?? ($fromLines instanceof CarbonImmutable ? $fromLines : null);
    }

    /**
     * Commercial terms that apply only to corporate buyers on private channels.
     *
     * The account is nullable because a counter sale may name nobody, and a
     * buyer who does not exist has no negotiated tariff — the same immediate
     * "not applicable" the three existing guards produce, reached one condition
     * earlier. Nullable rather than gated at the call site so that the composed
     * path can run this on all three fulfilment types without asking again what
     * "no buyer" means.
     *
     * @return list<array<string, mixed>>
     */
    private function agreementReasons(
        ?CustomerAccount $account,
        ?SalesChannel $channel,
        int $subtotalMinor,
        CarbonImmutable $on,
    ): array {
        if (! $account instanceof CustomerAccount
            || ! $channel instanceof SalesChannel
            || $account->account_type !== CustomerAccountType::B2b
            || $account->organisation_id === null
            || ! $channel->channel_kind->hasPrivatePricing()) {
            return [];
        }

        $agreement = $this->agreements->activeAgreementFor(
            $account->organisation_id,
            $channel->organisation_id,
            $on->startOfDay(),
        );

        if ($agreement === null) {
            return [[
                'reason' => 'agreement_required',
                'sales_channel_id' => (string) $channel->getKey(),
            ]];
        }

        $minimum = $agreement['minimum_order_minor'];

        if ($minimum !== null && $subtotalMinor < $minimum) {
            return [[
                'reason' => 'minimum_order_not_met',
                'minimum_order_minor' => $minimum,
                'subtotal_minor' => $subtotalMinor,
                'currency_code' => $agreement['currency_code'],
            ]];
        }

        // Credit exposure is not tracked yet — `credit_limit_minor` is enforced
        // once open-order exposure can be summed against the agreement.

        return [];
    }

    /**
     * @return array{agreement_id: string, price_list_id: string}|null
     */
    private function activeAgreementSnapshot(
        ?CustomerAccount $account,
        ?SalesChannel $channel,
        CarbonImmutable $on,
    ): ?array {
        if (! $account instanceof CustomerAccount
            || ! $channel instanceof SalesChannel
            || $account->account_type !== CustomerAccountType::B2b
            || $account->organisation_id === null
            || ! $channel->channel_kind->hasPrivatePricing()) {
            return null;
        }

        $agreement = $this->agreements->activeAgreementFor(
            $account->organisation_id,
            $channel->organisation_id,
            $on->startOfDay(),
        );

        if ($agreement === null) {
            return null;
        }

        return [
            'agreement_id' => $agreement['agreement_id'],
            'price_list_id' => $agreement['price_list_id'],
        ];
    }

    /**
     * @throws ApiException
     */
    private function accountOf(Cart $cart): CustomerAccount
    {
        $account = CustomerAccount::query()->whereKey($cart->customer_account_id)->first();

        if (! $account instanceof CustomerAccount) {
            throw new ApiException(ErrorCode::ResourceNotFound, 'The customer account behind this basket could not be read.');
        }

        return $account;
    }
}
