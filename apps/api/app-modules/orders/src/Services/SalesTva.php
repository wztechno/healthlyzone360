<?php

declare(strict_types=1);

namespace Healthy360\Orders\Services;

use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Kitchens\Services\KitchenServiceSettingsLookup;
use Healthy360\Tenancy\Database\DatabaseTenantContext;

/**
 * The TVA a kitchen charges on what it sells: the one sales rule.
 *
 * A sell price is typed before TVA (owner decision, 2026-12-21), so a line's TVA is
 * its total times the kitchen's one rate when the item's `tva_applies` is on, and 0
 * when it is off. Rounded half-up per line, in integers: `rate × 100` basis points
 * read from the decimal string, never a float.
 *
 * Read in the **seller's** context. A customer's or a buyer's request must not read,
 * or create, kitchen settings under its own tenant.
 */
final readonly class SalesTva
{
    public function __construct(
        private DatabaseTenantContext $database,
        private KitchenServiceSettingsLookup $settings,
    ) {}

    /**
     * @param  list<array{catalogue_item_id: string, line_total_minor: int}>  $lines
     * @return array{lines: list<int>, tva_minor: int, rate_percent: string} `lines` in the order given
     */
    public function for(string $sellerOrganisationId, array $lines): array
    {
        [$rate, $applies] = $this->database->during(null, $sellerOrganisationId, null, function () use ($sellerOrganisationId, $lines): array {
            $ids = array_values(array_unique(array_column($lines, 'catalogue_item_id')));

            return [
                (string) $this->settings->for($sellerOrganisationId)->tva_rate_percent,
                $ids === [] ? [] : CatalogueItem::withoutTenancy()
                    ->whereIn('id', $ids)
                    ->where('tva_applies', true)
                    ->pluck('id')
                    ->map(static fn (mixed $id): string => (string) $id)
                    ->all(),
            ];
        });

        $basisPoints = (int) bcmul($rate, '100', 0);

        $perLine = array_map(
            static fn (array $line): int => in_array($line['catalogue_item_id'], $applies, true)
                ? intdiv($line['line_total_minor'] * $basisPoints + 5000, 10000)
                : 0,
            $lines,
        );

        return ['lines' => $perLine, 'tva_minor' => array_sum($perLine), 'rate_percent' => $rate];
    }
}
