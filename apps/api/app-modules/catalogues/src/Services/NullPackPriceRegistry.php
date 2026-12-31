<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Services;

use Healthy360\Catalogues\Contracts\PackPriceRegistry;
use Healthy360\Catalogues\Models\CatalogueItem;

/**
 * The answer when no module prices anything: no packs, so Dish margins says
 * `no_pack` rather than invent a price.
 */
final class NullPackPriceRegistry implements PackPriceRegistry
{
    /**
     * @return array{}
     */
    public function packPricesOf(CatalogueItem $item): array
    {
        return [];
    }

    public function followMargin(CatalogueItem $item, string $packId, string $place, int $amountMinor): void {}
}
