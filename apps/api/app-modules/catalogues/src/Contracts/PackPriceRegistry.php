<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Contracts;

use Healthy360\Catalogues\Models\CatalogueItem;

/**
 * An item's active packs, each with what it is made of and its price at the
 * Marketplace, Business and the counter.
 *
 * **A port, for the reason {@see SellingPlaceRegistry} is one**: a place's price
 * lives on its public tariff, which only pricing can name. Dish margins asks it;
 * pricing answers it with the Packs & prices tab's own read, and
 * `NullPackPriceRegistry` is the answer when nothing does — no packs at all.
 *
 * The counter's price is null while it charges the Marketplace's.
 */
interface PackPriceRegistry
{
    /**
     * Default pack first, then in the order they were made. A price is the
     * pack's own standing row, or the item's pack-less one (`inherited`); null
     * when there is neither, or the place has no channel with a tariff. A margin is
     * what the price is worked out from, null for a fixed price; one with no price beside it
     * is waiting for the pack's first complete cost.
     *
     * @return list<array{
     *     id: string,
     *     code: string,
     *     name_en: string|null,
     *     fill: array{quantity: string, unit: string},
     *     components: list<array{ingredient_id: string, quantity: string, is_container: bool}>,
     *     prices: array{
     *         home: array{amount_minor: int, currency_code: string, inherited: bool}|null,
     *         business: array{amount_minor: int, currency_code: string, inherited: bool}|null,
     *         counter: array{amount_minor: int, currency_code: string, inherited: bool}|null,
     *     },
     *     margins: array{home: array{percent: numeric-string, currency_code: string}|null, business: array{percent: numeric-string, currency_code: string}|null, counter: array{percent: numeric-string, currency_code: string}|null},
     * }>
     */
    public function packPricesOf(CatalogueItem $item): array;

    /**
     * Write the price a pack's margin now works out to, on one place.
     *
     * @param  'home'|'business'|'counter'  $place
     */
    public function followMargin(CatalogueItem $item, string $packId, string $place, int $amountMinor): void;
}
