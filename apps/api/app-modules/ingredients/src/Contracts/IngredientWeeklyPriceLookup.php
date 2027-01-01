<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Contracts;

/**
 * What an ingredient cost, on average, over the most recent week that has a
 * published price — the estimating basis for recipe costing, technical sheets and
 * production plans (PROD1).
 *
 * The ingredients module declares the question and Procurement answers it, the
 * same inverted port as {@see IngredientUsageRegistry}. The edge has to run this
 * way round: the figure is computed from `goods_receipt_lines`, which Procurement
 * owns, and the callers are Recipes and Inventory, neither of which may depend on
 * Procurement without closing the `Procurement → Inventory → Recipes` cycle.
 * Declaring it here — upstream of all three — costs no new registry edge at all.
 *
 * {@see NullIngredientWeeklyPriceLookup} is the answer before Procurement is
 * installed, and is what keeps recipe costing working and testable without it.
 *
 * **A missing price is null, never zero.** Every caller is expected to fall back
 * to the ingredient's typed purchase price and say visibly that it did, or to
 * leave the line uncosted. A zero here would cost a whole formulation wrongly and
 * silently, which is the one failure the costing layer's complete/partial
 * distinction exists to prevent.
 */
interface IngredientWeeklyPriceLookup
{
    /**
     * The standing weekly price for one ingredient, or null when it has never been
     * bought at a recorded price that can be expressed in the unit it stocks in
     * today.
     */
    public function standing(string $organisationId, string $ingredientId): ?WeeklyIngredientPrice;

    /**
     * The standing weekly price for many ingredients, in one read.
     *
     * A batch method rather than a loop over {@see standing()} because costing a
     * formulation asks about every line at once, and a technical sheet that issued
     * one query per ingredient would be an N+1 on the most-read cost surface in
     * the product.
     *
     * Ingredients with no usable price are **absent from the result**, not present
     * with a null — a caller iterating the map then cannot mistake a missing price
     * for a free ingredient.
     *
     * @param  list<string>  $ingredientIds
     * @return array<string, WeeklyIngredientPrice> keyed by ingredient id
     */
    public function standingFor(string $organisationId, array $ingredientIds): array;

    /**
     * The weekly price each ingredient carried in the week before its standing one — what a line
     * table compares against to say "↑ 12%".
     *
     * Absent for an ingredient priced for one week only: there is nothing to compare with.
     *
     * @param  list<string>  $ingredientIds
     * @return array<string, WeeklyIngredientPrice> keyed by ingredient id
     */
    public function previousFor(string $organisationId, array $ingredientIds): array;

    /**
     * The prices as they stood when one specific publication was the newest — what
     * a completed production batch pinned, so that later publications cannot move a
     * historical estimate.
     *
     * An ingredient that publication does not name answers with the price it already
     * had, because a publication holds only what its own week bought, or one price
     * typed by hand. A week recomputed afterwards is not read: the pinned answer must
     * be the one the batch actually saw.
     *
     * @param  list<string>  $ingredientIds
     * @return array<string, WeeklyIngredientPrice> keyed by ingredient id
     */
    public function atPublication(string $organisationId, string $publicationId, array $ingredientIds): array;

    /**
     * The newest priced purchase of each ingredient, for one that has no weekly
     * price yet (owner decision, 13 Oct 2026: cost a new ingredient from what was
     * just paid rather than leave its recipes "Not costed" until Monday).
     *
     * Absent, never null, for an ingredient never bought at a recorded price.
     *
     * @param  list<string>  $ingredientIds
     * @return array<string, WeeklyIngredientPrice> keyed by ingredient id, source `latest_purchase`
     */
    public function latestPurchaseFor(string $organisationId, array $ingredientIds): array;

    /**
     * What each ingredient costs today: its standing price, or the latest purchase
     * where it has none.
     *
     * @param  list<string>  $ingredientIds
     * @return array<string, WeeklyIngredientPrice> keyed by ingredient id
     */
    public function currentFor(string $organisationId, array $ingredientIds): array;
}
