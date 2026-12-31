<?php

declare(strict_types=1);

namespace Healthy360\Pricing\Services;

use Carbon\CarbonImmutable;
use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Catalogues\Contracts\PackPriceRegistry;
use Healthy360\Catalogues\Contracts\SellingPlaceRegistry;
use Healthy360\Catalogues\Enums\CatalogueItemStatus;
use Healthy360\Catalogues\Enums\SalesChannelKind;
use Healthy360\Catalogues\Enums\SalesChannelStatus;
use Healthy360\Catalogues\Enums\VariantStatus;
use Healthy360\Catalogues\Enums\VariantType;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Models\CatalogueItemPackComponent;
use Healthy360\Catalogues\Models\CatalogueItemPackVariant;
use Healthy360\Catalogues\Models\CatalogueItemVariant;
use Healthy360\Catalogues\Models\ChannelCatalogueItem;
use Healthy360\Catalogues\Models\SalesChannel;
use Healthy360\Catalogues\Services\CatalogueItemService;
use Healthy360\Catalogues\Services\DishMargins;
use Healthy360\Catalogues\Services\SellingReadiness;
use Healthy360\Pricing\Enums\PriceListStatus;
use Healthy360\Pricing\Models\ChannelPriceList;
use Healthy360\Pricing\Models\PriceList;
use Healthy360\Pricing\Models\PriceListItem;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * A cooked item's Packs & prices tab, read and written as one statement: the
 * packs it sells, the packaging each is made of, each pack's price at each of the
 * three places it sells.
 *
 * ## The places
 *
 * - `home` — the kitchen's first active `b2c_web` channel;
 * - `business` — its first active `b2b` channel;
 * - `counter` — the active channel coded `desk` (the literal
 *   {@see ChannelPackPriceService::offerOnDesk()} explains).
 *
 * Home and Business are priced on their public tariff
 * ({@see PriceResolver::publicTariffFor()}); a place with no channel, or no
 * tariff, is null.
 *
 * ## The counter's own price
 *
 * The desk reads its lists in order and the first that prices a pack wins. A counter
 * price is written on the desk's own first list, which stands in front of the Marketplace's;
 * a pack with none there falls through and charges the Marketplace price for as long as
 * the desk still reads that list (`follows_home`). The desk's own list is opened the first
 * time a counter price is stated ({@see self::ownCounterList()}), so a kitchen that never
 * states one keeps the lists it has, and opening it moves no other item's price.
 *
 * ## Inherited prices (S1)
 *
 * The resolver gives a pack with no row of its own the item's pack-less price,
 * so the read reports that price as `inherited`. The write makes every price
 * explicit and closes the item's pack-less rows on both tariffs, so from then on
 * a pack with no price is not sold there.
 *
 * ## Fixed price or margin
 *
 * A price is stated as an amount, or as the margin it keeps (`margins`) together with
 * the amount that margin works out to now. The amount is the price either way; the
 * margin is remembered beside it, on the pack, and {@see DishMargins} moves the price
 * when the cost moves ({@see self::followMargin()}). A price typed anywhere else — a
 * price list — no longer matches the remembered amount, and reads as fixed. A margin
 * with no amount is a pack not costed yet; its price comes with the first complete cost.
 *
 * ## Which pack sells where
 *
 * `sells_in` names each pack's places. A place every pack sells in is one item-level
 * offer, as before; a place only some do is offered pack by pack, which is what
 * checkout already reads. Left out, a pack sells in every ticked place.
 *
 * ## One write, one lock
 *
 * Variants, pack rows, components, prices and offers are written directly in
 * one transaction behind one compare-and-swap on the item. Not through
 * `VariantService::replace` or `ChannelAvailabilityService::replace`: each moves
 * the item's lock itself, and the second deletes every offer row. Of the
 * offers, only the item-level row of each place's channel is touched — its
 * dates, every per-pack row and every other channel's rows are left as they are.
 *
 * It also answers the catalogue's {@see SellingPlaceRegistry} port, so
 * {@see SellingReadiness} reads places and prices exactly as this tab does, and
 * its {@see PackPriceRegistry} port, so {@see DishMargins} prices each pack from
 * this same read. A write refreshes that item's Dish margins once it commits.
 */
final readonly class ItemPacksService implements PackPriceRegistry, SellingPlaceRegistry
{
    private const string DESK_CODE = 'desk';

    private const string COUNTER_LIST_CODE = 'counter';

    /** @var array<'home'|'business', SalesChannelKind> the places found by their channel's kind */
    private const array CHANNEL_KINDS = ['home' => SalesChannelKind::B2cWeb, 'business' => SalesChannelKind::B2b];

    /** @var array<'home'|'business'|'counter', string> */
    private const array PLACE_NAMES = ['home' => 'Marketplace', 'business' => 'Business', 'counter' => 'Counter'];

    public function __construct(
        private TenantContext $context,
        private AuditRecorder $audit,
        private CatalogueItemService $items,
        private PriceResolver $resolver,
        private PriceEntryService $entries,
        private PriceListService $lists,
    ) {}

    /**
     * @return array{
     *     places: array{
     *         home: array{sales_channel_id: string, price_list_id: string, currency_code: string, offered: bool}|null,
     *         business: array{sales_channel_id: string, price_list_id: string, currency_code: string, offered: bool}|null,
     *         counter: array{sales_channel_id: string, currency_code: string|null, offered: bool, follows_home: bool, price_list_name: string|null}|null,
     *     },
     *     packs: list<array{
     *         id: string, code: string, name_en: string|null, name_ar: string|null, is_default: bool,
     *         fill: array{quantity: string, unit: string},
     *         components: list<array{ingredient_id: string, quantity: string, is_container: bool}>,
     *         prices: array{home: array{amount_minor: int, inherited: bool}|null, business: array{amount_minor: int, inherited: bool}|null, counter: array{amount_minor: int, inherited: bool}|null},
     *         margins: array{home: numeric-string|null, business: numeric-string|null, counter: numeric-string|null},
     *         sells_in: list<'home'|'business'|'counter'>,
     *     }>,
     * }
     */
    public function read(CatalogueItem $item): array
    {
        $places = $this->places($item);
        $packs = $this->activePacks($item);
        $ids = array_map(static fn (CatalogueItemVariant $pack): string => (string) $pack->getKey(), $packs);

        $sizes = CatalogueItemPackVariant::sizesOf($ids);
        $components = [];

        foreach (CatalogueItemPackComponent::withoutTenancy()
            ->whereIn('catalogue_item_variant_id', $ids)
            ->orderByDesc('is_container')
            ->orderBy('created_at')
            ->orderBy('id')
            ->get() as $component) {
            $components[$component->catalogue_item_variant_id][] = [
                'ingredient_id' => $component->ingredient_id,
                'quantity' => self::trimmed((string) $component->quantity),
                'is_container' => $component->is_container,
            ];
        }

        $standing = $this->standingByPlace($item, $places);

        $out = ['places' => ['home' => null, 'business' => null, 'counter' => null], 'packs' => []];

        foreach (['home', 'business'] as $place) {
            $step = $places[$place];
            $out['places'][$place] = $step === null ? null : [
                'sales_channel_id' => (string) $step['channel']->getKey(),
                'price_list_id' => (string) $step['list']->getKey(),
                'currency_code' => (string) $step['list']->currency_code,
                'offered' => $this->isOffered($item, $step['channel']),
            ];
        }

        $offers = [];

        foreach (SellingReadiness::PLACES as $place) {
            $offers[$place] = $places[$place] === null ? null : $this->openOffers($item, $places[$place]['channel']);
        }

        $margins = $this->marginsOf($ids);

        $counter = $places['counter'];
        $out['places']['counter'] = $counter === null ? null : [
            'sales_channel_id' => (string) $counter['channel']->getKey(),
            'currency_code' => $counter['list']->currency_code ?? $places['home']['list']->currency_code ?? null,
            'offered' => $this->isOffered($item, $counter['channel']),
            'follows_home' => $counter['follows_home'],
            'price_list_name' => $counter['list']?->name_en,
        ];

        foreach ($packs as $pack) {
            $id = (string) $pack->getKey();
            $prices = ['home' => null, 'business' => null, 'counter' => null];
            $byMargin = ['home' => null, 'business' => null, 'counter' => null];

            foreach (SellingReadiness::PLACES as $place) {
                $price = self::effective($standing[$place], $id);
                $margin = $margins[$id][$place] ?? null;

                // A counter margin still waiting for its first cost: the Marketplace price the desk
                // falls through to meanwhile is not the counter's.
                if ($place === 'counter' && $margin !== null && $margin['amount'] === null && ($price['inherited'] ?? true)) {
                    $price = null;
                }

                $prices[$place] = $price;
                // In force while the price is the one it produced; typed over anywhere, it is not.
                $byMargin[$place] = $margin !== null && $margin['amount'] === ($price['amount_minor'] ?? null) ? $margin['percent'] : null;
            }

            // A counter charging the Marketplace price moves with it, so it keeps its margin too.
            if ($byMargin['counter'] === null && self::counterMirrorsHome($prices, $counter['follows_home'] ?? false)) {
                $byMargin['counter'] = $byMargin['home'];
            }

            // An offer naming the pack is that pack's own. One naming none is the whole item's, and
            // there a blank price has always meant "not sold here".
            $sellsIn = array_values(array_filter(SellingReadiness::PLACES, static function (string $place) use ($offers, $prices, $id): bool {
                $open = $offers[$place];

                if ($open === null || in_array($id, $open, true)) {
                    return $open !== null;
                }

                return in_array(null, $open, true) && $prices[$place] !== null;
            }));

            $out['packs'][] = [
                'id' => $id,
                'code' => $pack->code,
                'name_en' => $pack->name_en,
                'name_ar' => $pack->name_ar,
                'is_default' => $pack->is_default,
                // A pack nobody sized has no row; the wire's fill is a required object, so it reads empty.
                'fill' => isset($sizes[$id]) ? ['quantity' => $sizes[$id]['size'], 'unit' => $sizes[$id]['unit']] : ['quantity' => '', 'unit' => ''],
                'components' => $components[$id] ?? [],
                'prices' => $prices,
                'margins' => $byMargin,
                'sells_in' => $sellsIn,
            ];
        }

        return $out;
    }

    /**
     * @param  array{
     *     places: array{home: bool, business: bool, counter: bool},
     *     packs: list<array{
     *         id: string|null,
     *         fill: array{quantity: string, unit: string},
     *         components: list<array{ingredient_id: string, quantity: string, is_container: bool}>,
     *         prices: array{home: int|null, business: int|null, counter: int|null},
     *         margins: array{home: numeric-string|null, business: numeric-string|null, counter: numeric-string|null},
     *         sells_in: list<string>|null,
     *     }>,
     * }  $statement  a null counter price charges the Marketplace's
     *
     * @throws ApiException
     */
    public function write(CatalogueItem $item, array $statement, int $expectedLockVersion): CatalogueItem
    {
        $this->items->assertEditable($item);

        $places = $this->places($item);
        $ticked = $statement['places'];

        /** @var array<string, CatalogueItemVariant> $existing */
        $existing = CatalogueItemVariant::withoutTenancy()
            ->where('catalogue_item_id', $item->getKey())
            ->where('variant_type', VariantType::Pack->value)
            ->get()
            ->keyBy(static fn (CatalogueItemVariant $variant): string => (string) $variant->getKey())
            ->all();

        /** @var array<string, string> $units code → id */
        $units = MeasurementUnit::query()->pluck('id', 'code')->map(static fn (mixed $id): string => (string) $id)->all();

        $packaging = CatalogueItemPackComponent::usablePackaging(array_values(array_merge([], ...array_map(
            static fn (array $pack): array => array_column($pack['components'], 'ingredient_id'),
            $statement['packs'],
        ))));

        $plan = [];
        $named = [];

        foreach ($statement['packs'] as $index => $pack) {
            $variant = null;

            if ($pack['id'] !== null) {
                $variant = $existing[$pack['id']] ?? null;

                if ($variant === null || isset($named[$pack['id']])) {
                    throw $this->invalid("packs.{$index}.id", 'This pack does not belong to this item, or is listed twice.');
                }

                $named[$pack['id']] = true;
            }

            $unitId = $units[$pack['fill']['unit']] ?? null;

            if ($unitId === null) {
                throw $this->invalid("packs.{$index}.fill.unit", 'This measurement unit does not exist.');
            }

            $container = null;
            $seen = [];

            foreach ($pack['components'] as $position => $component) {
                $field = "packs.{$index}.components.{$position}";
                $packagingItem = $packaging[$component['ingredient_id']] ?? null;

                if ($packagingItem === null) {
                    throw $this->invalid("{$field}.ingredient_id", 'This is not a packaging item you can use. Only active items under Packaging can make up a pack.');
                }

                if (isset($seen[$component['ingredient_id']])) {
                    throw $this->invalid("{$field}.ingredient_id", 'This packaging item is already on this pack. Change its quantity instead.');
                }

                $seen[$component['ingredient_id']] = true;

                if (! $component['is_container']) {
                    continue;
                }

                if ($container !== null) {
                    throw $this->invalid("packs.{$index}.components", 'A pack is filled into one container. Mark only one of its packaging items as the container.');
                }

                if ($packagingItem->capacity_quantity === null) {
                    throw $this->invalid("{$field}.is_container", 'This container records no capacity, so it cannot say how much one pack holds. Record its capacity on the packaging item first.');
                }

                $container = $packagingItem;
            }

            foreach (self::PLACE_NAMES as $place => $name) {
                if ($pack['prices'][$place] !== null && ! $this->canPrice($places, $place)) {
                    throw $this->invalid("packs.{$index}.prices.{$place}", "This kitchen has no active {$name} channel with a price list to price it on. Set one up under Price lists first.");
                }
            }

            $this->assertOnePricePerList($places, $pack['prices'], $index);

            $plan[] = [
                'variant' => $variant,
                'fill' => $pack['fill'],
                'unit_id' => $unitId,
                'components' => $pack['components'],
                'prices' => $pack['prices'],
                'margins' => $pack['margins'],
                'sells_in' => $pack['sells_in'],
                'container' => $container === null ? null : [
                    'id' => (string) $container->getKey(),
                    'source_ref' => $container->source_ref,
                    'name_en' => $container->name_en,
                    'name_ar' => $container->name_ar,
                ],
            ];
        }

        if ($item->status === CatalogueItemStatus::Published) {
            $this->assertStillSellable($statement, $places);
        }

        DB::transaction(function () use ($item, $expectedLockVersion, $existing, $named, $plan, $places, $ticked): void {
            $this->items->compareAndSwap($item, ['updated_by' => $this->context->userId()], $expectedLockVersion);

            $statesCounter = array_filter($plan, static fn (array $step): bool => $step['prices']['counter'] !== null || $step['margins']['counter'] !== null) !== [];

            if ($places['counter'] !== null && $places['counter']['list'] === null && $statesCounter && $places['home'] !== null) {
                $places['counter']['list'] = $this->ownCounterList($places['counter']['channel'], $places['home']['list']);
            }

            foreach ($existing as $id => $variant) {
                if ($variant->status === VariantStatus::Active && ! isset($named[$id])) {
                    $variant->status = VariantStatus::Archived;
                    $variant->is_default = false;
                    $variant->updated_by = $this->context->userId();
                    $variant->lock_version = $variant->lock_version + 1;
                    $variant->save();
                }
            }

            $kept = [];
            $selling = ['home' => [], 'business' => [], 'counter' => []];
            $alike = ['home' => true, 'business' => true, 'counter' => true];

            foreach ($plan as $step) {
                $variant = $step['variant'] ?? $this->createPack($item, $step['container']);

                if ($variant->status !== VariantStatus::Active) {
                    $variant->status = VariantStatus::Active;
                    $variant->updated_by = $this->context->userId();
                    $variant->lock_version = $variant->lock_version + 1;
                    $variant->save();
                }

                $this->writeFill($item, $variant, $step['fill']['quantity'], $step['unit_id'], $step['prices'], $step['margins']);
                $this->replaceComponents($item, $variant, $step['components']);

                foreach ($this->pricesByList($places, $step['prices']) as ['list' => $list, 'amount' => $amount]) {
                    $this->entries->setBasePrice($list, (string) $item->getKey(), (string) $variant->getKey(), $amount);
                }

                $kept[] = $variant;

                foreach (SellingReadiness::PLACES as $place) {
                    if ($step['sells_in'] === null || in_array($place, $step['sells_in'], true)) {
                        $selling[$place][] = (string) $variant->getKey();
                        // A pack ticked before it is priced keeps an offer of its own, or the tick would be lost.
                        $alike[$place] = $alike[$place] && ($step['sells_in'] === null || self::chargedAt($place, $step['prices'], $places['counter']['follows_home'] ?? false) !== null);
                    } else {
                        $alike[$place] = false;
                    }
                }
            }

            $this->keepOneDefault($item, $kept);

            // S1: from now on a pack's own row is its price, and a blank is "not sold here".
            $closed = [];

            foreach (SellingReadiness::PLACES as $place) {
                $list = $places[$place]['list'] ?? null;

                if ($list instanceof PriceList && ! isset($closed[(string) $list->getKey()])) {
                    $this->entries->setBasePrice($list, (string) $item->getKey(), null, null);
                    $closed[(string) $list->getKey()] = true;
                }
            }

            foreach (['home', 'business', 'counter'] as $place) {
                $channel = $places[$place]['channel'] ?? null;

                if ($channel instanceof SalesChannel) {
                    $this->setOffered($item, $channel, $ticked[$place], $alike[$place] ? null : $selling[$place]);
                }
            }
        });

        $this->audit->record(
            'catalogue.item_packs_set',
            actorUserId: $this->context->userId(),
            subjectType: 'catalogue_item',
            subjectId: (string) $item->getKey(),
            metadata: [
                'changed_fields' => ['packs', 'places'],
                'pack_count' => count($plan),
                'places' => array_keys(array_filter($ticked)),
                'lock_version' => $item->lock_version,
            ],
        );

        $this->refreshMargins($item);

        return $item;
    }

    /**
     * @return list<array{id: string, code: string, name_en: string|null, fill: array{quantity: string, unit: string}, components: list<array{ingredient_id: string, quantity: string, is_container: bool}>, prices: array{home: array{amount_minor: int, currency_code: string, inherited: bool}|null, business: array{amount_minor: int, currency_code: string, inherited: bool}|null, counter: array{amount_minor: int, currency_code: string, inherited: bool}|null}, margins: array{home: array{percent: numeric-string, currency_code: string}|null, business: array{percent: numeric-string, currency_code: string}|null, counter: array{percent: numeric-string, currency_code: string}|null}}>
     */
    public function packPricesOf(CatalogueItem $item): array
    {
        $read = $this->read($item);
        $out = [];

        foreach ($read['packs'] as $pack) {
            $prices = ['home' => null, 'business' => null, 'counter' => null];
            $margins = ['home' => null, 'business' => null, 'counter' => null];
            // The Marketplace row already says it.
            $mirrors = self::counterMirrorsHome($pack['prices'], $read['places']['counter']['follows_home'] ?? false);

            foreach (SellingReadiness::PLACES as $place) {
                if ($place === 'counter' && $mirrors) {
                    continue;
                }

                $price = $pack['prices'][$place];
                $currency = $read['places'][$place]['currency_code'] ?? null;
                $percent = $pack['margins'][$place];
                $margins[$place] = $percent === null || $currency === null ? null : ['percent' => $percent, 'currency_code' => $currency];
                $prices[$place] = $price === null || $currency === null ? null : [...$price, 'currency_code' => $currency];
            }

            $out[] = [
                'id' => $pack['id'],
                'code' => $pack['code'],
                'name_en' => $pack['name_en'],
                'fill' => $pack['fill'],
                'components' => $pack['components'],
                'prices' => $prices,
                'margins' => $margins,
            ];
        }

        return $out;
    }

    /**
     * Bring this item's Dish margins rows up to date after a committed write
     * (plan S7), so the page agrees with the tab without the nightly run.
     *
     * Resolved here rather than injected: `DishMargins` reads packs through
     * {@see PackPriceRegistry}, which is this class, so a constructor
     * dependency would be a cycle. Its own transaction is a savepoint inside
     * any outer one, so a failure rolls back only the refresh; it is reported
     * and never fails the write the owner just made.
     */
    private function refreshMargins(CatalogueItem $item): void
    {
        try {
            DB::transaction(static fn () => app(DishMargins::class)->refreshItem($item));
        } catch (Throwable $e) {
            report($e);
        }
    }

    /**
     * @return array{offered: list<'home'|'business'|'counter'>, priced: list<'home'|'business'|'counter'>}
     */
    public function placesOf(CatalogueItem $item): array
    {
        $places = $this->places($item);
        $standing = $this->standingByPlace($item, $places);
        $ids = array_map(static fn (CatalogueItemVariant $pack): string => (string) $pack->getKey(), $this->activePacks($item));

        $offered = [];
        $priced = [];

        foreach (['home', 'business', 'counter'] as $place) {
            $step = $places[$place];

            if ($step === null) {
                continue;
            }

            if ($this->isOffered($item, $step['channel'])) {
                $offered[] = $place;
            }

            foreach ($ids as $id) {
                if (self::effective($standing[$place], $id) !== null) {
                    $priced[] = $place;

                    break;
                }
            }
        }

        return ['offered' => $offered, 'priced' => $priced];
    }

    /**
     * The three places, each with the list it is priced on. The same list is
     * one instance across places, so a second price write to it carries the
     * lock version the first one moved.
     *
     * @return array{
     *     home: array{channel: SalesChannel, list: PriceList}|null,
     *     business: array{channel: SalesChannel, list: PriceList}|null,
     *     counter: array{channel: SalesChannel, list: PriceList|null, lists: list<PriceList>, follows_home: bool}|null,
     * } the counter's `list` is the desk's own, null while its first list is the Marketplace's or it has none; `lists` is every one it reads, in order
     */
    private function places(CatalogueItem $item): array
    {
        /** @var array<string, PriceList> $lists */
        $lists = [];
        $tariffs = function (SalesChannel $channel) use (&$lists): array {
            $out = [];

            foreach ($this->resolver->publicTariffsFor($channel) as $list) {
                $out[] = $lists[(string) $list->getKey()] ??= $list;
            }

            return $out;
        };

        $out = ['home' => null, 'business' => null, 'counter' => null];

        foreach (self::CHANNEL_KINDS as $place => $kind) {
            $channel = SalesChannel::withoutTenancy()
                ->where('organisation_id', $item->organisation_id)
                ->where('channel_kind', $kind->value)
                ->where('status', SalesChannelStatus::Active->value)
                ->orderBy('created_at')
                ->orderBy('id')
                ->first();
            $list = $channel === null ? null : ($tariffs($channel)[0] ?? null);

            if ($channel !== null && $list !== null) {
                $out[$place] = ['channel' => $channel, 'list' => $list];
            }
        }

        $desk = SalesChannel::withoutTenancy()
            ->where('organisation_id', $item->organisation_id)
            ->where('code', self::DESK_CODE)
            ->where('status', SalesChannelStatus::Active->value)
            ->first();

        if ($desk instanceof SalesChannel) {
            $read = $tariffs($desk);
            $home = $out['home']['list'] ?? null;

            $out['counter'] = [
                'channel' => $desk,
                'list' => ($read[0] ?? null) === $home ? null : ($read[0] ?? null),
                'lists' => $read,
                'follows_home' => $home !== null && in_array($home, $read, true),
            ];
        }

        return $out;
    }

    /**
     * @return list<CatalogueItemVariant> default first, then in the order they were made
     */
    private function activePacks(CatalogueItem $item): array
    {
        return array_values(CatalogueItemVariant::withoutTenancy()
            ->where('catalogue_item_id', $item->getKey())
            ->where('variant_type', VariantType::Pack->value)
            ->where('status', VariantStatus::Active->value)
            ->orderByDesc('is_default')
            ->orderBy('created_at')
            ->orderBy('id')
            ->get()
            ->all());
    }

    /**
     * The item's standing confirmed base prices on one list.
     *
     * @return array<string, int> pack id → amount; the pack-less row under `''`
     */
    private function standingPrices(CatalogueItem $item, PriceList $list): array
    {
        $out = [];

        foreach (PriceListItem::withoutTenancy()
            ->where('price_list_id', $list->getKey())
            ->where('catalogue_item_id', $item->getKey())
            ->whereNull('min_quantity')
            ->confirmedOpenRows()
            ->get() as $row) {
            if ($row->unit_amount_minor !== null) {
                $out[$row->catalogue_item_variant_id ?? ''] = $row->unit_amount_minor;
            }
        }

        return $out;
    }

    /**
     * What each place's lists say of this item, in the order the place reads them.
     *
     * @param  array{home: array{list: PriceList, ...}|null, business: array{list: PriceList, ...}|null, counter: array{list: PriceList|null, lists: list<PriceList>, ...}|null}  $places
     * @return array{home: list<array<string, int>>, business: list<array<string, int>>, counter: list<array<string, int>>}
     */
    private function standingByPlace(CatalogueItem $item, array $places): array
    {
        /** @var array<string, array<string, int>> $byList */
        $byList = [];
        $of = function (PriceList $list) use ($item, &$byList): array {
            return $byList[(string) $list->getKey()] ??= $this->standingPrices($item, $list);
        };

        $counter = $places['counter'] === null ? [] : array_map($of, $places['counter']['lists']);

        return [
            'home' => $places['home'] === null ? [] : [$of($places['home']['list'])],
            'business' => $places['business'] === null ? [] : [$of($places['business']['list'])],
            // With no list of its own in front, everything the desk charges is another place's price.
            'counter' => $places['counter'] !== null && $places['counter']['list'] === null ? [[], ...$counter] : $counter,
        ];
    }

    /**
     * The pack's own price, else the item's pack-less one, on the first list that has either —
     * `PriceResolver`'s order. Only the pack's own row on the first list is its own price.
     *
     * @param  list<array<string, int>>  $standing
     * @return array{amount_minor: int, inherited: bool}|null
     */
    private static function effective(array $standing, string $packId): ?array
    {
        foreach ($standing as $position => $rows) {
            $amount = $rows[$packId] ?? $rows[''] ?? null;

            if ($amount !== null) {
                return ['amount_minor' => $amount, 'inherited' => $position > 0 || ! isset($rows[$packId])];
            }
        }

        return null;
    }

    /**
     * Whether the counter has no price of its own and so charges the Marketplace's.
     *
     * @param  array{home: array{amount_minor: int, ...}|null, counter: array{amount_minor: int, inherited: bool}|null, ...}  $prices
     */
    private static function counterMirrorsHome(array $prices, bool $followsHome): bool
    {
        if (! $followsHome) {
            return false;
        }

        return $prices['counter'] === null
            ? $prices['home'] === null
            : $prices['counter']['inherited'] && $prices['counter']['amount_minor'] === ($prices['home']['amount_minor'] ?? null);
    }

    /**
     * What a pack would charge at a place under a statement: its price there, and at the counter
     * the Marketplace's when it states none.
     *
     * @param  array{home: int|null, business: int|null, counter: int|null}  $prices
     */
    private static function chargedAt(string $place, array $prices, bool $followsHome): ?int
    {
        return match ($place) {
            'home' => $prices['home'],
            'business' => $prices['business'],
            default => $prices['counter'] ?? ($followsHome ? $prices['home'] : null),
        };
    }

    /**
     * @param  array{home: array<string, mixed>|null, business: array<string, mixed>|null, counter: array{list: PriceList|null, ...}|null}  $places
     */
    private function canPrice(array $places, string $place): bool
    {
        // A desk with no list of its own is given one, in the Marketplace list's currency.
        return $place === 'counter'
            ? $places['counter'] !== null && ($places['counter']['list'] !== null || $places['home'] !== null)
            : $places[$place] !== null;
    }

    /**
     * Two places reading one list can only charge one price for a pack.
     *
     * @param  array<string, array{list: PriceList|null, ...}|null>  $places
     * @param  array{home: int|null, business: int|null, counter: int|null}  $prices
     *
     * @throws ApiException
     */
    private function assertOnePricePerList(array $places, array $prices, int $index): void
    {
        /** @var array<string, string> $first list id → the first place priced on it */
        $first = [];

        foreach (self::PLACE_NAMES as $place => $name) {
            $list = $places[$place]['list'] ?? null;

            if ($list === null || $prices[$place] === null) {
                continue;
            }

            $other = $first[(string) $list->getKey()] ??= $place;

            if ($prices[$other] !== $prices[$place]) {
                throw $this->invalid("packs.{$index}.prices.{$place}", self::PLACE_NAMES[$other]." and {$name} quote from the same price list, so one pack can only have one price on both.");
            }
        }
    }

    /**
     * What to write for one pack, once per list: two places on one list state one price.
     *
     * @param  array<string, array{list: PriceList|null, ...}|null>  $places
     * @param  array{home: int|null, business: int|null, counter: int|null}  $prices
     * @return array<string, array{list: PriceList, amount: int|null}>
     */
    private function pricesByList(array $places, array $prices): array
    {
        $out = [];

        foreach (self::PLACE_NAMES as $place => $name) {
            $list = $places[$place]['list'] ?? null;

            if ($list instanceof PriceList) {
                $out[(string) $list->getKey()] = ['list' => $list, 'amount' => $out[(string) $list->getKey()]['amount'] ?? $prices[$place]];
            }
        }

        return $out;
    }

    /**
     * The desk's own list, opened in front of every list it reads now. Nothing else is moved: an
     * item with no price on it falls through to the lists behind, as before.
     *
     * The channel is locked, so two first saves cannot open two. One this method opened before and
     * somebody has since put behind is brought back to the front.
     */
    private function ownCounterList(SalesChannel $desk, PriceList $home): PriceList
    {
        SalesChannel::withoutTenancy()->whereKey($desk->getKey())->lockForUpdate()->first();

        $taken = PriceList::withoutTenancy()
            ->where('organisation_id', $desk->organisation_id)
            ->where('code', 'like', self::COUNTER_LIST_CODE.'%')
            ->get()
            ->keyBy('code');

        $assignments = ChannelPriceList::withoutTenancy()->where('sales_channel_id', $desk->getKey())->get();
        $list = $taken->first(static fn (PriceList $list): bool => $assignments->contains('price_list_id', (string) $list->getKey())
            && preg_match('/^'.self::COUNTER_LIST_CODE.'(-\d+)?$/', $list->code) === 1
            && $list->status === PriceListStatus::Active
            && $list->currency_code === $home->currency_code
            && $list->isInEffectOn(CarbonImmutable::now()->startOfDay()));

        if ($list === null) {
            $code = self::COUNTER_LIST_CODE;

            for ($suffix = 2; $taken->has($code); $suffix++) {
                $code = self::COUNTER_LIST_CODE."-{$suffix}";
            }

            $list = $this->lists->create([
                'code' => $code,
                'name_en' => 'Counter prices',
                'name_ar' => 'أسعار الكاونتر',
                'currency_code' => $home->currency_code,
            ]);
            // Not through publish(): that refuses a list with no rows yet, and this one's first
            // row is written later in the same transaction.
            $this->lists->compareAndSwap($list, ['status' => PriceListStatus::Active->value], $list->lock_version);
        }

        $row = $assignments->firstWhere('price_list_id', (string) $list->getKey()) ?? new ChannelPriceList;
        $row->organisation_id = $desk->organisation_id;
        $row->sales_channel_id = (string) $desk->getKey();
        $row->price_list_id = (string) $list->getKey();
        $row->priority = min(0, (int) $assignments->min('priority')) - 1;
        $row->created_by ??= $this->context->userId();
        $row->save();

        return $list;
    }

    /**
     * Offered as checkout reads it (`LineProbe::offeredOn`): through the item's
     * own row, or through the row of any pack still on sale. Kitchens priced
     * before this tab offer pack by pack, and are on sale all the same.
     */
    private function isOffered(CatalogueItem $item, SalesChannel $channel): bool
    {
        return $this->openOffers($item, $channel) !== [];
    }

    /**
     * The offers of this item open on a channel today: a pack id for a pack offered by
     * itself, null for the item as a whole.
     *
     * @return list<string|null>
     */
    private function openOffers(CatalogueItem $item, SalesChannel $channel): array
    {
        $today = CarbonImmutable::now()->toDateString();
        $activePacks = CatalogueItemVariant::withoutTenancy()
            ->select('id')
            ->where('catalogue_item_id', $item->getKey())
            ->where('status', VariantStatus::Active->value);

        return array_values(ChannelCatalogueItem::withoutTenancy()
            ->where('sales_channel_id', $channel->getKey())
            ->where('catalogue_item_id', $item->getKey())
            ->where(static fn ($query) => $query->whereNull('catalogue_item_variant_id')->orWhereIn('catalogue_item_variant_id', $activePacks))
            ->where('is_available', true)
            ->where(static fn ($query) => $query->whereNull('available_from')->orWhere('available_from', '<=', $today))
            ->where(static fn ($query) => $query->whereNull('available_to')->orWhere('available_to', '>=', $today))
            ->pluck('catalogue_item_variant_id')
            ->map(static fn (mixed $id): ?string => $id === null ? null : (string) $id)
            ->all());
    }

    /**
     * The published-listing rule (S3): a write may pause a listing, never leave
     * it offered somewhere nothing can be bought.
     *
     * @param  array{places: array{home: bool, business: bool, counter: bool}, packs: list<array{prices: array{home: int|null, business: int|null, counter: int|null}, sells_in: list<string>|null, ...}>}  $statement
     * @param  array{home: mixed, business: mixed, counter: array{follows_home: bool, ...}|null}  $places
     *
     * @throws ApiException
     */
    private function assertStillSellable(array $statement, array $places): void
    {
        $offered = array_values(array_filter(
            SellingReadiness::PLACES,
            static fn (string $place): bool => $statement['places'][$place] && $places[$place] !== null,
        ));

        $priced = [];

        foreach ($statement['packs'] as $pack) {
            foreach (SellingReadiness::PLACES as $place) {
                $amount = self::chargedAt($place, $pack['prices'], $places['counter']['follows_home'] ?? false);

                // Priced means by a pack that sells there: another pack's price is not on offer.
                if ($amount !== null && ($pack['sells_in'] === null || in_array($place, $pack['sells_in'], true)) && ! in_array($place, $priced, true)) {
                    $priced[] = $place;
                }
            }
        }

        $fields = [];

        foreach (SellingReadiness::evaluate(true, $offered, $priced) as $reason) {
            if ($reason['code'] === 'place_unpriced') {
                $fields['places.'.$reason['context']['place']] = [$reason['detail']];
            }
        }

        if ($fields !== []) {
            throw new ApiException(
                ErrorCode::ValidationFailed,
                'This listing is on sale, and this would leave it offered where no pack has a price. Price a pack for each ticked place, or untick the place.',
                ['fields' => $fields],
            );
        }
    }

    /**
     * A new pack, coded and named after its container.
     *
     * @param  array{id: string, source_ref: string|null, name_en: string, name_ar: string}|null  $container
     */
    private function createPack(CatalogueItem $item, ?array $container): CatalogueItemVariant
    {
        $ref = $container === null ? '' : mb_strtolower(trim((string) $container['source_ref']));
        $base = match (true) {
            $container === null => 'pack',
            $ref !== '' => $ref,
            default => 'pack-'.substr(str_replace('-', '', $container['id']), -8),
        };
        // Room for a `-NN` suffix inside the column's 60.
        $base = mb_substr($base, 0, 56);

        $taken = CatalogueItemVariant::withoutTenancy()
            ->where('catalogue_item_id', $item->getKey())
            ->pluck('code')
            ->all();

        $code = $base;

        for ($suffix = 2; in_array($code, $taken, true); $suffix++) {
            $code = "{$base}-{$suffix}";
        }

        $variant = new CatalogueItemVariant;
        $variant->organisation_id = $item->organisation_id;
        $variant->catalogue_item_id = (string) $item->getKey();
        $variant->variant_type = VariantType::Pack;
        $variant->code = $code;
        $variant->name_en = $container['name_en'] ?? null;
        $variant->name_ar = $container['name_ar'] ?? null;
        // Made the default, when there is none, by keepOneDefault().
        $variant->is_default = false;
        $variant->status = VariantStatus::Active;
        $variant->created_by = $this->context->userId();
        $variant->lock_version = 0;
        $variant->save();

        return $variant;
    }

    /**
     * @param  array{home: int|null, business: int|null, counter: int|null}  $prices
     * @param  array{home: numeric-string|null, business: numeric-string|null, counter: numeric-string|null}  $margins
     */
    private function writeFill(CatalogueItem $item, CatalogueItemVariant $variant, string $quantity, string $unitId, array $prices, array $margins): void
    {
        $pack = CatalogueItemPackVariant::withoutTenancy()->whereKey($variant->getKey())->first() ?? new CatalogueItemPackVariant;
        $pack->catalogue_item_variant_id = (string) $variant->getKey();
        $pack->organisation_id = $item->organisation_id;
        $pack->pack_quantity = $quantity;
        $pack->pack_unit_id = $unitId;

        // Only a mass unit states a net weight without a density — `ChannelPackPriceService::upsertPack`'s rule.
        $grams = match (MeasurementUnit::query()->whereKey($unitId)->value('code')) {
            'kg' => (int) round((float) $quantity * 1000),
            'g' => (int) round((float) $quantity),
            default => null,
        };
        $pack->net_weight_grams = $grams !== null && $grams > 0 ? $grams : null;

        foreach (SellingReadiness::PLACES as $place) {
            $pack->setAttribute("{$place}_margin_percent", $margins[$place]);
            $pack->setAttribute("{$place}_margin_amount_minor", $margins[$place] === null ? null : $prices[$place]);
        }

        $pack->save();
    }

    /**
     * The margins remembered for these packs, with the amount each last produced.
     *
     * @param  list<string>  $ids
     * @return array<string, array<'home'|'business'|'counter', array{percent: numeric-string, amount: int|null}>>
     */
    private function marginsOf(array $ids): array
    {
        $out = [];

        foreach (CatalogueItemPackVariant::withoutTenancy()->whereIn('catalogue_item_variant_id', $ids)->get() as $pack) {
            $stored = [
                'home' => [$pack->home_margin_percent, $pack->home_margin_amount_minor],
                'business' => [$pack->business_margin_percent, $pack->business_margin_amount_minor],
                'counter' => [$pack->counter_margin_percent, $pack->counter_margin_amount_minor],
            ];

            foreach ($stored as $place => [$percent, $amount]) {
                if ($percent !== null && is_numeric($percent)) {
                    $out[(string) $pack->getKey()][$place] = ['percent' => $percent, 'amount' => $amount];
                }
            }
        }

        return $out;
    }

    /**
     * The price is moved on the place's tariff through the same history rules a typed price
     * goes through, so what it was stays on record. The item's lock does not move: nobody edited
     * the item, and an open editor must not be refused because the night's costs came in.
     *
     * A tariff that cannot be written leaves the price as it stands — the pack keeps selling at
     * it — and the failure is reported rather than stopping the rest of the kitchen's run.
     */
    public function followMargin(CatalogueItem $item, string $packId, string $place, int $amountMinor): void
    {
        $list = $this->places($item)[$place]['list'] ?? null;

        if (! $list instanceof PriceList) {
            return;
        }

        try {
            DB::transaction(function () use ($item, $packId, $place, $amountMinor, $list): void {
                $this->entries->setBasePrice($list, (string) $item->getKey(), $packId, $amountMinor);
                CatalogueItemPackVariant::withoutTenancy()->whereKey($packId)->update(["{$place}_margin_amount_minor" => $amountMinor, 'updated_at' => now()]);
            });
        } catch (Throwable $e) {
            report($e);
        }
    }

    /**
     * @param  list<array{ingredient_id: string, quantity: string, is_container: bool}>  $components
     */
    private function replaceComponents(CatalogueItem $item, CatalogueItemVariant $variant, array $components): void
    {
        CatalogueItemPackComponent::withoutTenancy()->where('catalogue_item_variant_id', $variant->getKey())->delete();

        foreach ($components as $component) {
            $row = new CatalogueItemPackComponent;
            $row->organisation_id = $item->organisation_id;
            $row->catalogue_item_variant_id = (string) $variant->getKey();
            /** @var numeric-string $quantity the request validates it as a number */
            $quantity = $component['quantity'];
            $row->ingredient_id = $component['ingredient_id'];
            $row->quantity = $quantity;
            $row->is_container = $component['is_container'];
            $row->save();
        }
    }

    /**
     * The item keeps its default if it still has one; otherwise the first
     * pack of the statement takes it.
     *
     * @param  list<CatalogueItemVariant>  $kept
     */
    private function keepOneDefault(CatalogueItem $item, array $kept): void
    {
        if ($kept === []) {
            return;
        }

        $hasDefault = CatalogueItemVariant::withoutTenancy()
            ->where('catalogue_item_id', $item->getKey())
            ->where('status', VariantStatus::Active->value)
            ->where('is_default', true)
            ->exists();

        if ($hasDefault) {
            return;
        }

        $first = $kept[0];
        $first->is_default = true;
        $first->save();
    }

    /**
     * On → the item-level row is created or switched on. Off → every row this
     * item has on the channel is switched off, its packs' own rows included:
     * a pack still offered by itself would keep the item on sale behind an
     * unticked place. Nothing is deleted, and date windows are left as they are.
     *
     * With `$packs`, only those packs are sold there: the item-level row is switched off,
     * each named pack's own row on, and every other pack's off.
     *
     * @param  list<string>|null  $packs  null when every pack is
     */
    private function setOffered(CatalogueItem $item, SalesChannel $channel, bool $offered, ?array $packs): void
    {
        $rows = ChannelCatalogueItem::withoutTenancy()
            ->where('sales_channel_id', $channel->getKey())
            ->where('catalogue_item_id', $item->getKey());

        if (! $offered || $packs !== null) {
            (clone $rows)
                ->where('is_available', true)
                ->when($offered, static fn ($query) => $query->where(static fn ($other) => $other->whereNull('catalogue_item_variant_id')->orWhereNotIn('catalogue_item_variant_id', $packs ?? [])))
                ->update(['is_available' => false, 'updated_at' => now()]);
        }

        if (! $offered) {
            return;
        }

        foreach ($packs ?? [null] as $packId) {
            if ((clone $rows)->where('catalogue_item_variant_id', $packId)->update(['is_available' => true, 'updated_at' => now()]) === 0) {
                $this->createOffer($item, $channel, $packId);
            }
        }
    }

    private function createOffer(CatalogueItem $item, SalesChannel $channel, ?string $packId): void
    {

        $new = new ChannelCatalogueItem;
        $new->organisation_id = $item->organisation_id;
        $new->sales_channel_id = (string) $channel->getKey();
        $new->catalogue_item_id = (string) $item->getKey();
        $new->catalogue_item_variant_id = $packId;
        $new->is_available = true;
        $new->created_by = $this->context->userId();
        $new->save();
    }

    private static function trimmed(string $decimal): string
    {
        return str_contains($decimal, '.') ? rtrim(rtrim($decimal, '0'), '.') : $decimal;
    }

    private function invalid(string $field, string $message): ApiException
    {
        return new ApiException(ErrorCode::ValidationFailed, $message, ['fields' => [$field => [$message]]]);
    }
}
