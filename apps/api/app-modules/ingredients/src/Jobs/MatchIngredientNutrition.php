<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Jobs;

use Healthy360\Ingredients\Assistant\IngredientGapFiller;
use Healthy360\Ingredients\Nutrition\NutritionReferenceService;
use Healthy360\Ingredients\Nutrition\ProviderUnavailable;
use Healthy360\Tenancy\Database\DatabaseTenantContext;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Throwable;

/**
 * USDA for one group of imported ingredients: search each name, let the assistant pick one food
 * per row, and keep its figures as a suggestion.
 *
 * A search is cached for a day, so a run that stops part-way — out of time, or out of USDA's
 * hourly budget — picks up where it left off when it runs again.
 */
final class MatchIngredientNutrition implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;

    /** Ten minutes apart: long enough to outlast an hour's budget spent by a large file. */
    public int $tries = 9;

    public int $backoff = 600;

    public int $timeout = 85;

    /** Seconds of searching after which the picking is left to a fresh run. */
    private const int SEARCH_SECONDS = 25;

    /** @param array<string, string> $queries ingredient id => what to search USDA for */
    public function __construct(private readonly string $organisationId, private readonly array $queries, private readonly int $run = 1)
    {
        $this->onQueue('default');
    }

    /** @throws ProviderUnavailable */
    public function handle(DatabaseTenantContext $database, TenantContext $context, IngredientGapFiller $filler, NutritionReferenceService $references): void
    {
        $started = microtime(true);
        $choices = [];

        foreach ($this->queries as $id => $query) {
            try {
                $choices[$id] = $references->choices($query);
            } catch (ProviderUnavailable $error) {
                // No key, or a refused one: waiting will not change the answer.
                if (($error->details['retryable'] ?? true) === false) {
                    $this->fail($error);

                    return;
                }

                throw $error;
            }

            if (microtime(true) - $started > self::SEARCH_SECONDS && $this->run < 10) {
                self::dispatch($this->organisationId, $this->queries, $this->run + 1);

                return;
            }
        }

        FillIngredientGaps::inKitchen($database, $context, $this->organisationId, function () use ($filler, $choices): void {
            $filler->suggestNutrition($choices);
            $filler->mark(array_keys($choices), 'done');
        });
    }

    public function failed(?Throwable $error): void
    {
        FillIngredientGaps::inKitchen(app(DatabaseTenantContext::class), app(TenantContext::class), $this->organisationId, function (): void {
            app(IngredientGapFiller::class)->mark(array_keys($this->queries), 'failed');
        });
    }
}
