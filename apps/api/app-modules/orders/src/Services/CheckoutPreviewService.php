<?php

declare(strict_types=1);

namespace Healthy360\Orders\Services;

use Carbon\CarbonImmutable;
use Healthy360\Cart\Models\Cart;
use Healthy360\Cart\Models\CartItem;
use Healthy360\Cart\Services\LineProbe;
use Healthy360\Catalogues\Models\SalesChannel;
use Healthy360\Customers\Enums\CustomerAddressType;
use Healthy360\Customers\Models\CustomerAccount;
use Healthy360\Customers\Models\CustomerAddress;
use Healthy360\Delivery\Models\DeliveryZone;
use Healthy360\Delivery\Services\ZoneResolver;
use Healthy360\Delivery\Services\ZoneWindowService;
use Healthy360\Orders\Contracts\BuyerAllergenCheck;

/**
 * "What would this basket cost, right now, delivered where?" — a query that
 * reserves nothing and charges nothing. The one row it can write is the
 * kitchen's default service settings, created by `KitchenServiceSettingsLookup`
 * the first time a lead time is asked for.
 *
 * **The same two engines `OrderPlacementService` runs at placement**, run here
 * for a preview instead: `LineProbe` reprices every line exactly as it would
 * be repriced at checkout, and `ZoneResolver` resolves the delivery fee from
 * the address's service area by the identical branch-beats-organisation rule.
 * Two implementations of either would eventually disagree — a preview quoting
 * one number and a placement charging another is the specific failure this
 * class exists to prevent.
 *
 * **Nothing here is a refusal.** `OrderPlacementService::place()` collects a
 * list of reasons and throws `PlacementRefused` with all of them; a preview
 * has no transaction to abort and no order to refuse, so the same facts —
 * `cart_empty`, `address_missing`, `address_not_deliverable`,
 * `area_not_served`, `zone_suspended`, `currency_mismatch`,
 * `window_not_offered`, `phone_required`, what `OrderTimingRules` refuses, plus the line-probe vocabulary — come back as
 * `CheckoutPreviewResult::$warnings` inside an ordinary answer. Deliberately
 * the *same words* placement would refuse with: a customer taught one
 * vocabulary for "we don't deliver there" on the cart screen and a different
 * one at checkout has been taught nothing at all.
 *
 * **Every warning is collected, never short-circuited** — the same reason
 * `OrderPlacementService::repriced()` gives: a basket with three unpriceable
 * lines and no address at all should say so in one answer, not four.
 *
 * **Runs inside `SellerContext::during()`**, for the same reason placement
 * does: a customer is a member of no organisation, and the delivery map and
 * the channel's own catalogue assignments both live in organisation-scoped
 * tables that fail closed with no organisation resolved.
 */
final readonly class CheckoutPreviewService
{
    public function __construct(
        private LineProbe $probe,
        private ZoneResolver $zones,
        private ZoneWindowService $zoneWindows,
        private SellerContext $seller,
        private BuyerAllergenCheck $allergens,
        private OrderTimingRules $timing,
        private DeliveryPhone $phones,
        private SalesTva $tva,
    ) {}

    /**
     * Deliberately throws nothing of its own: every unresolved fact about the
     * cart or the address becomes a warning instead of an exception.
     *
     * Runs inside the cart's own seller context, for the identical reason
     * `OrderPlacementService::place()` does: the delivery map and the
     * allergen-free item lookup both live in organisation-scoped tables that
     * fail closed for a customer, who is a member of no organisation.
     */
    public function preview(
        Cart $cart,
        ?CustomerAddress $address,
        ?string $deliveryWindowCode = null,
        ?CarbonImmutable $requestedDate = null,
    ): CheckoutPreviewResult {
        return $this->seller->during(
            $cart->organisation_id,
            $cart->branch_id,
            function () use ($cart, $address, $deliveryWindowCode, $requestedDate): CheckoutPreviewResult {
                /** @var list<CartItem> $lines */
                $lines = $cart->items()->orderBy('created_at')->orderBy('id')->get()->all();

                $warnings = $lines === [] ? ['cart_empty'] : [];

                // The one day placement would use for the whole basket.
                /** @var CarbonImmutable|null $day */
                $day = $requestedDate ?? collect($lines)->pluck('delivery_date')->filter()->first();

                [$subtotal, $lineWarnings, $stockWarnings, $tva] = $this->pricedSubtotal($cart, $lines, $day);
                $warnings = [...$warnings, ...$lineWarnings, ...$stockWarnings];

                [$fee, $zoneWarnings, $zone] = $this->deliveryFee($cart, $address);
                $warnings = [...$warnings, ...$zoneWarnings];

                // Placement's own `phone_required`, said before the button.
                if ($address instanceof CustomerAddress
                    && $address->address_type === CustomerAddressType::Delivery
                    && ! $this->phones->resolves($address->contact_point_id, $cart->customer_account_id)) {
                    $warnings[] = 'phone_required';
                }

                // The rule placement refuses by, run here so the basket can
                // say which meals clash before the customer reaches the button.
                $conflicts = $this->allergenConflicts($cart, $lines);

                if ($conflicts !== []) {
                    $warnings[] = 'allergen_conflict';
                }

                // The slots this address may pick, so a client filters its
                // picker by the same rule placement refuses by. Null when no
                // zone resolved — there is nothing to offer, not "nothing".
                $offered = $zone instanceof DeliveryZone ? $this->zoneWindows->offeredCodes($zone) : null;

                if ($offered !== null && $deliveryWindowCode !== null && ! in_array($deliveryWindowCode, $offered, true)) {
                    $warnings[] = 'window_not_offered';
                }

                if ($lines !== []) {
                    // The same rules on the same day placement would ask about,
                    // with a subtotal only when every line priced, as there.
                    $refusals = [
                        ...$this->timing->refusals(
                            $cart->organisation_id,
                            $cart->branch_id,
                            $zone,
                            $day,
                            $deliveryWindowCode,
                            CarbonImmutable::now(),
                            leadTime: true,
                        ),
                        ...$this->timing->pauseRefusals($cart->organisation_id, CarbonImmutable::now()),
                        ...$this->timing->hiddenRefusals(SalesChannel::withoutTenancy()->whereKey($cart->sales_channel_id)->first()),
                        ...$this->timing->capacityRefusals($cart->organisation_id, $day, $deliveryWindowCode),
                        ...($lineWarnings === [] ? $this->timing->minimumRefusals($zone, $subtotal, $cart->currency_code) : []),
                    ];

                    $warnings = [...$warnings, ...array_column($refusals, 'reason')];
                }

                return new CheckoutPreviewResult(
                    cartId: (string) $cart->getKey(),
                    currencyCode: $cart->currency_code,
                    subtotalMinor: $subtotal,
                    deliveryFeeMinor: $fee,
                    totalMinor: $subtotal + ($fee ?? 0) + $tva['tva_minor'],
                    lineCount: count($lines),
                    // Deduplicated and reindexed: three lines refused for the
                    // same reason should read as one fact, not three repeats
                    // of it.
                    warnings: array_values(array_unique($warnings)),
                    offeredWindowCodes: $offered,
                    allergenConflicts: $conflicts,
                    tvaMinor: $tva['tva_minor'],
                    tvaRatePercent: $tva['tva_minor'] > 0 ? $tva['rate_percent'] : '0.00',
                );
            },
        );
    }

    /**
     * Reprice every line, exactly as `OrderPlacementService::repriced()` would,
     * and sum what is priceable. A line the probe refuses contributes nothing
     * to the subtotal and its refusal reason to the warnings, instead of
     * aborting the whole preview — the honest answer to "what would this
     * basket cost" when part of it no longer can be bought is "this much, and
     * here is what's wrong with the rest".
     *
     * The TVA comes back fourth: `SalesTva` over the priced lines, the same rule
     * placement's snapshots run, read in the seller's context.
     *
     * @param  list<CartItem>  $lines
     * @return array{0: int, 1: list<string>, 2: list<string>, 3: array{lines: list<int>, tva_minor: int, rate_percent: string}}
     */
    private function pricedSubtotal(Cart $cart, array $lines, ?CarbonImmutable $day): array
    {
        $none = ['lines' => [], 'tva_minor' => 0, 'rate_percent' => '0.00'];

        if ($lines === []) {
            return [0, [], [], $none];
        }

        $channel = SalesChannel::withoutTenancy()->whereKey($cart->sales_channel_id)->first();

        if (! $channel instanceof SalesChannel) {
            return [0, ['channel_unknown'], [], $none];
        }

        $buyer = CustomerAccount::query()->whereKey($cart->customer_account_id)->first();

        $subtotal = 0;
        $warnings = [];
        $stockWarnings = [];
        $priced = [];

        foreach ($lines as $line) {
            $result = $this->probe->probe(
                $channel,
                $line->catalogue_item_id,
                $line->catalogue_item_variant_id,
                $line->quantity,
                $day,
                $cart->currency_code,
                $buyer,
                // A basket with no day yet is still priced whole: the calendar
                // answers once a day is chosen.
                enforceCalendar: $day !== null,
            );

            if (! $result->isOrderable()) {
                foreach ($result->refusals as $refusal) {
                    $warnings[] = (string) ($refusal['reason'] ?? 'line_unpriceable');
                }

                continue;
            }

            // Sold with a warning, never refused: kept apart so the zone
            // minimum still runs over a basket that priced whole.
            foreach ($result->warnings as $warning) {
                $stockWarnings[] = (string) $warning['reason'];
            }

            // Minor units, rounded exactly once, at the line total — the same
            // arithmetic `OrderPlacementService::repriced()` performs, so a
            // preview and the placement it precedes never disagree on a line
            // neither one refused.
            $lineTotal = (int) round($result->price->amountMinor * (float) $line->quantity);
            $subtotal += $lineTotal;
            $priced[] = ['catalogue_item_id' => $line->catalogue_item_id, 'line_total_minor' => $lineTotal];
        }

        return [$subtotal, $warnings, $stockWarnings, $this->tva->for($cart->organisation_id, $priced)];
    }

    /**
     * The basket's meals that clash with the buyer's declared allergies.
     *
     * @param  list<CartItem>  $lines
     * @return list<array{catalogue_item_id: string, reason: string, allergen_codes: list<string>}>
     */
    private function allergenConflicts(Cart $cart, array $lines): array
    {
        $buyer = CustomerAccount::query()->whereKey($cart->customer_account_id)->first();

        if (! $buyer instanceof CustomerAccount || $lines === []) {
            return [];
        }

        return $this->allergens->conflicts(
            $buyer,
            array_map(static fn (CartItem $line): string => $line->catalogue_item_id, $lines),
            array_map(static fn (CartItem $line): array => array_column($line->selected_options ?? [], 'id'), $lines),
        );
    }

    /**
     * The delivery fee, resolved exactly as `OrderPlacementService::zoneFor()`
     * resolves it — branch claim beats organisation-wide, and a zone with no
     * fee configured is `null`, never `0`. The serving zone comes back third,
     * whenever one resolved, for the window question.
     *
     * @return array{0: int|null, 1: list<string>, 2: DeliveryZone|null}
     */
    private function deliveryFee(Cart $cart, ?CustomerAddress $address): array
    {
        if (! $address instanceof CustomerAddress) {
            return [null, ['address_missing'], null];
        }

        if ($address->address_type !== CustomerAddressType::Delivery) {
            return [null, ['address_not_deliverable'], null];
        }

        $explained = $this->zones->explain($address->delivery_area_id, $cart->branch_id);

        if ($explained['zone'] instanceof DeliveryZone && ! $explained['serves']) {
            return [null, ['zone_suspended'], null];
        }

        $zone = $explained['zone'];

        if (! $zone instanceof DeliveryZone) {
            return [null, ['area_not_served'], null];
        }

        if ($zone->delivery_fee_minor === null) {
            return [null, [], $zone];
        }

        if ($zone->currency_code !== $cart->currency_code) {
            return [null, ['currency_mismatch'], $zone];
        }

        return [$zone->delivery_fee_minor, [], $zone];
    }
}
