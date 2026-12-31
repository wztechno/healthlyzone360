<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Services;

/**
 * Where one formulation line's estimating cost came from, and how old it is.
 *
 * The provenance is on the wire beside the amount rather than inferred from it,
 * because the four sources are not interchangeable and a reader has to be able to
 * tell them apart:
 *
 * - `weekly` — the published weighted average of what was actually paid. The
 *   answer this whole feature exists to give.
 * - `component_recipe` — the line names something the kitchen *makes*, so the
 *   figure is that recipe's own cost per unit of what it produces. This is what
 *   stops a dressing's olive oil being counted once inside the dressing and again
 *   inside the salad.
 * - `ingredient_fallback` — nobody has bought it at a recorded price, so the
 *   operator's typed purchase price stands in. Real, and visibly weaker than the
 *   other two: the requirement's "flag ingredients with no purchase history for
 *   initial price entry" is read off exactly these lines.
 * - `none` — no usable figure. The line stays **uncosted** and the total is
 *   withheld. Never zero, which would silently make an ingredient free.
 *
 * `effectiveFrom` is null on the last two — a typed price has no week, and a
 * missing one has no date at all.
 */
final readonly class WeeklyLineCost
{
    public const string SOURCE_WEEKLY = 'weekly';

    /** The newest priced purchase, for an ingredient with no weekly price yet. */
    public const string SOURCE_LATEST_PURCHASE = 'latest_purchase';

    public const string SOURCE_COMPONENT = 'component_recipe';

    public const string SOURCE_FALLBACK = 'ingredient_fallback';

    public const string SOURCE_NONE = 'none';

    /**
     * A cost the request itself stated — the importer's `as_recorded` path. Never an answer of
     * this costing; carried on a draft preview's line beside the four above (S6).
     */
    public const string SOURCE_QUOTED = 'quoted';

    /**
     * @param  'weekly'|'latest_purchase'|'component_recipe'|'ingredient_fallback'|'none'  $source
     * @param  numeric-string|null  $unitCostAmount  per the line's own unit
     */
    public function __construct(
        public int $lineNumber,
        public string $ingredientId,
        public string $source,
        public ?string $unitCostAmount,
        public ?string $currencyCode,
        public ?string $effectiveFrom,
        public ?string $sourceRecipeVersionId = null,
        public bool $carriedForward = false,
        /**
         * The publication this figure came out of, on a `weekly` line and nowhere
         * else (PROD1).
         *
         * Carried so that a caller freezing an estimate can say **which** week it
         * stood on. Null on `component_recipe`, `ingredient_fallback` and `none`,
         * because those have no week — and a null is the honest answer there
         * rather than the nearest publication that happened to exist.
         */
        public ?string $publicationId = null,
        /** The recipe that makes it uses something with no price, which its cost counts as zero. */
        public bool $isPartial = false,
    ) {}

    public static function none(int $lineNumber, string $ingredientId): self
    {
        return new self($lineNumber, $ingredientId, self::SOURCE_NONE, null, null, null);
    }

    public function isCosted(): bool
    {
        return $this->unitCostAmount !== null && $this->currencyCode !== null;
    }

    /** Whether this line is one the initial-price-entry list should name. */
    public function needsInitialPrice(): bool
    {
        return $this->isPartial || $this->source === self::SOURCE_NONE || $this->source === self::SOURCE_FALLBACK;
    }
}
