<?php

declare(strict_types=1);

namespace Healthy360\Procurement\Services;

use Healthy360\ReferenceData\Models\Currency;

/**
 * The TVA on a supplier receipt: the one purchase rule, shared by posting and by
 * late pricing so the two can never disagree (owner decision, 2026-12-21).
 *
 * Per priced line whose tick is on: the base is the line total less its share of
 * the header discount, shared in proportion to the line totals, and the TVA is
 * that base times the receipt's rate, rounded half-up to the currency's
 * `minor_units`. Unpriced and unticked lines carry 0.
 *
 * Amounts are major units, as every procurement amount is (`decimal(18,6)`).
 * This is not `SalesTva`, which works in integer minor units on sell prices.
 *
 * The TVA is reclaimable (the kitchen is registered), so it never reaches an
 * ingredient's cost: `ReceiptLineCosting` reads `line_total_amount` alone.
 */
final readonly class ReceiptTva
{
    /** bcmath scale for intermediate arithmetic, well past the six places stored. */
    private const int WORK_SCALE = 12;

    /**
     * Each line's TVA, in the order given, and the header figure. `tax_amount` is null
     * when no priced line is ticked, so a receipt without TVA is stored exactly as it
     * was before TVA existed.
     *
     * @param  list<array{line_total_amount: numeric-string|null, tva_applies: bool}>  $lines
     * @param  numeric-string  $discount  the header discount, 0 when none
     * @param  numeric-string  $ratePercent  the receipt's rate
     * @return array{lines: list<numeric-string>, tax_amount: numeric-string|null, taxed_line_count: int, minor_units: int}
     */
    public function compute(array $lines, string $discount, string $ratePercent, ?string $currencyCode): array
    {
        $minorUnits = $this->minorUnits($currencyCode);

        $subtotal = '0';

        foreach ($lines as $line) {
            if ($line['line_total_amount'] !== null) {
                $subtotal = bcadd($subtotal, $line['line_total_amount'], self::WORK_SCALE);
            }
        }

        // What is left of the goods after the discount; a discount larger than the goods
        // leaves nothing to tax rather than a negative TVA.
        $net = bcsub($subtotal, $discount, self::WORK_SCALE);
        $net = bccomp($net, '0', self::WORK_SCALE) < 0 ? '0' : $net;
        $sharesDiscount = bccomp($subtotal, '0', self::WORK_SCALE) > 0;

        $amounts = [];
        $total = '0';
        $taxed = 0;

        foreach ($lines as $line) {
            if ($line['line_total_amount'] === null || ! $line['tva_applies']) {
                $amounts[] = '0.000000';

                continue;
            }

            $base = $sharesDiscount
                ? bcdiv(bcmul($line['line_total_amount'], $net, self::WORK_SCALE), $subtotal, self::WORK_SCALE)
                : $line['line_total_amount'];

            $tva = $this->roundHalfUp(bcdiv(bcmul($base, $ratePercent, self::WORK_SCALE), '100', self::WORK_SCALE), $minorUnits);

            $amounts[] = $tva;
            $total = bcadd($total, $tva, 6);
            $taxed++;
        }

        return [
            'lines' => $amounts,
            'tax_amount' => $taxed === 0 ? null : $total,
            'taxed_line_count' => $taxed,
            'minor_units' => $minorUnits,
        ];
    }

    private function minorUnits(?string $currencyCode): int
    {
        if ($currencyCode === null) {
            return 2;
        }

        $units = Currency::query()->where('code', $currencyCode)->value('minor_units');

        return $units === null ? 2 : (int) $units;
    }

    /**
     * Half-up at `$places` decimals (the value is never negative), written at the six
     * places the money columns hold.
     *
     * @param  numeric-string  $value
     * @return numeric-string
     */
    private function roundHalfUp(string $value, int $places): string
    {
        $half = bcdiv('5', bcpow('10', (string) ($places + 1), 0), $places + 1);

        return bcadd(bcadd($value, $half, $places), '0', 6);
    }
}
