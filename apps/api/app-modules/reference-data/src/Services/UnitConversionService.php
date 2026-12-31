<?php

declare(strict_types=1);

namespace Healthy360\ReferenceData\Services;

use Healthy360\ReferenceData\Exceptions\UnitConversionUnsupported;
use Healthy360\ReferenceData\Models\MeasurementUnit;
use RuntimeException;

/**
 * Convert a quantity from one measurement unit to another, within a dimension.
 *
 * Three rules, the same three the recipe costing layer runs on.
 *
 * 1. **bcmath, never floats.** A quantity that changes when it is divided and
 *    multiplied back is not a quantity. Every figure is a decimal string;
 *    intermediate arithmetic runs at twelve places and is rounded half away
 *    from zero to six exactly once, at the end. Binary floating point cannot
 *    represent `0.1`, and a stock deduction that lost a millionth per hop would
 *    drift a real balance over a real month.
 * 2. **Within a dimension only.** Conversion is `quantity × from.base_ratio ÷
 *    to.base_ratio`, where `base_ratio` is the factor to the dimension's
 *    canonical base (mass = gram, volume = millilitre). Two units of different
 *    dimensions have no ratio between them and the service refuses — there is
 *    no density here to turn a litre into a kilogram, exactly as there is no
 *    exchange rate to turn a dollar into a pound.
 * 3. **Only the dimensions with validated factors convert.** `count`,
 *    `serving`, `package`, `energy` and `length` all carry `base_ratio` 1, and
 *    the service refuses to convert *between different units* inside them: a
 *    bunch is not a can, and kcal↔kJ is a real conversion this slice has not
 *    validated. Converting a unit to *itself* always succeeds, whatever its
 *    dimension — it is the identity, and it needs no factor.
 */
final class UnitConversionService
{
    private const int SCALE = 6;

    private const int WORKING_SCALE = 12;

    /**
     * The dimensions whose `base_ratio` values are real conversion factors.
     * Everything else carries an identity 1 that must never be divided across
     * two different units (INV1.0).
     *
     * @var list<string>
     */
    private const array CONVERTIBLE_DIMENSIONS = ['mass', 'volume'];

    /**
     * @param  numeric-string  $quantity
     * @return numeric-string
     *
     * @throws UnitConversionUnsupported when the two units cannot be converted between
     */
    public function convert(string $quantity, MeasurementUnit $from, MeasurementUnit $to): string
    {
        $qty = $this->numeric($quantity);

        // The identity is always legal, in any dimension: converting kilograms
        // to kilograms, or pieces to pieces, needs no factor and refuses
        // nobody.
        if ($from->getKey() === $to->getKey()) {
            return $this->round($qty);
        }

        if ($from->dimension !== $to->dimension) {
            throw UnitConversionUnsupported::crossDimension($from, $to);
        }

        if (! in_array($from->dimension, self::CONVERTIBLE_DIMENSIONS, true)) {
            throw UnitConversionUnsupported::withinNonConvertibleDimension($from, $to);
        }

        $inBase = bcmul($qty, $this->numeric((string) $from->base_ratio), self::WORKING_SCALE);
        $converted = bcdiv($inBase, $this->numeric((string) $to->base_ratio), self::WORKING_SCALE);

        return $this->round($converted);
    }

    /**
     * {@see convert()}, and where that refuses, the bridge an ingredient's own
     * weight gives: `grams_per_unit` is what one of its default unit weighs, so a
     * litre of soy sauce that weighs 1080 g turns 0.075 kg into 0.069 l.
     *
     * Not a density table — the figure belongs to one ingredient and is passed in
     * by whoever knows which ingredient this is. Without it, or when neither unit
     * reaches the default unit or a mass, the original refusal stands.
     *
     * @param  numeric-string  $quantity
     * @return numeric-string
     *
     * @throws UnitConversionUnsupported when not even the weight bridges the two
     */
    public function convertByWeight(string $quantity, MeasurementUnit $from, MeasurementUnit $to, ?string $gramsPerUnit, ?MeasurementUnit $defaultUnit): string
    {
        try {
            return $this->convert($quantity, $from, $to);
        } catch (UnitConversionUnsupported $refusal) {
            $fromGrams = $this->gramsInOne($from, $gramsPerUnit, $defaultUnit);
            $toGrams = $this->gramsInOne($to, $gramsPerUnit, $defaultUnit);

            if ($fromGrams === null || $toGrams === null || bccomp($toGrams, '0', self::WORKING_SCALE) !== 1) {
                throw $refusal;
            }

            $grams = bcmul($this->numeric($quantity), $fromGrams, self::WORKING_SCALE);

            return $this->round(bcdiv($grams, $toGrams, self::WORKING_SCALE));
        }
    }

    /**
     * A price per `$from`, told per `$to`. A price moves the opposite way to a quantity: one
     * `$to` costs what the `$from` in it cost.
     *
     * @param  numeric-string  $amount
     * @return numeric-string
     *
     * @throws UnitConversionUnsupported on the terms of {@see convertByWeight()}
     */
    public function convertPrice(string $amount, MeasurementUnit $from, MeasurementUnit $to, ?string $gramsPerUnit = null, ?MeasurementUnit $defaultUnit = null): string
    {
        if ($from->getKey() === $to->getKey()) {
            return $this->round($this->numeric($amount));
        }

        // A thousand rather than one, so six decimals still say how many kilograms a gram is.
        $inAThousand = $this->convertByWeight('1000', $to, $from, $gramsPerUnit, $defaultUnit);

        return $this->round(bcdiv(bcmul($this->numeric($amount), $inAThousand, self::WORKING_SCALE), '1000', self::WORKING_SCALE));
    }

    /**
     * Grams in one `$unit`: a mass's own factor, or through the ingredient's
     * default unit and what one of those weighs. Null when neither applies.
     *
     * @return numeric-string|null
     */
    private function gramsInOne(MeasurementUnit $unit, ?string $gramsPerUnit, ?MeasurementUnit $defaultUnit): ?string
    {
        if ($unit->dimension === 'mass') {
            return $this->numeric((string) $unit->base_ratio);
        }

        if ($gramsPerUnit === null || ! is_numeric($gramsPerUnit) || ! $defaultUnit instanceof MeasurementUnit || ! $this->canConvert($unit, $defaultUnit)) {
            return null;
        }

        $defaultRatio = $this->numeric((string) $defaultUnit->base_ratio);

        if (bccomp($defaultRatio, '0', self::WORKING_SCALE) !== 1) {
            return null;
        }

        $inDefault = bcdiv($this->numeric((string) $unit->base_ratio), $defaultRatio, self::WORKING_SCALE);

        return bcmul($inDefault, $this->numeric($gramsPerUnit), self::WORKING_SCALE);
    }

    /**
     * Whether two units can be converted between at all — the identity, or a
     * pair sharing a convertible dimension. Lets a caller branch before
     * committing to a movement rather than catching the refusal.
     */
    public function canConvert(MeasurementUnit $from, MeasurementUnit $to): bool
    {
        if ($from->getKey() === $to->getKey()) {
            return true;
        }

        return $from->dimension === $to->dimension
            && in_array($from->dimension, self::CONVERTIBLE_DIMENSIONS, true);
    }

    /**
     * Round half away from zero to the six places the stock and cost columns
     * store. Copied deliberately from `RecipeCostingService`: bcmath truncates,
     * which would bias every conversion downwards, and one rounding rule across
     * the money-and-stock arithmetic is one fewer place for two answers to
     * disagree.
     *
     * @param  numeric-string  $value
     * @return numeric-string
     */
    private function round(string $value): string
    {
        $half = '0.'.str_repeat('0', self::SCALE).'5';
        $negative = str_starts_with($value, '-');

        return bcadd($value, $negative ? '-'.$half : $half, self::SCALE);
    }

    /**
     * bcmath handed a non-numeric string returns zero rather than erroring, so
     * a malformed factor would silently make a conversion free. This is the
     * guard that turns that into a loud failure instead.
     *
     * @return numeric-string
     */
    private function numeric(string $value): string
    {
        if (! is_numeric($value)) {
            throw new RuntimeException("Unit conversion received a non-numeric value [{$value}].");
        }

        return $value;
    }
}
