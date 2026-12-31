<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Jobs;

use Healthy360\Ingredients\Assistant\IngredientGapFiller;
use Healthy360\Tenancy\Database\DatabaseTenantContext;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Throwable;

/**
 * One group of imported ingredients through the assistant: the blanks first, then
 * {@see MatchIngredientNutrition} for the rows that still owe nutrition.
 *
 * Safe to run again — only blanks are filled, so a retry finds nothing to do where the first
 * run landed.
 */
final class FillIngredientGaps implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;

    public int $tries = 3;

    /** Under the queue's 90 s `retry_after`, or a slow answer would be asked for twice. */
    public int $timeout = 85;

    /** @param list<string> $ingredientIds */
    public function __construct(
        private readonly string $organisationId,
        private readonly array $ingredientIds,
        private readonly bool $asksAgain = false,
    ) {
        $this->onQueue('default');
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return [60, 600];
    }

    public function handle(DatabaseTenantContext $database, TenantContext $context, IngredientGapFiller $filler): void
    {
        self::inKitchen($database, $context, $this->organisationId, function () use ($filler): void {
            ['queries' => $queries, 'unanswered' => $unanswered] = $filler->fill($this->ingredientIds);

            if ($queries !== []) {
                MatchIngredientNutrition::dispatch($this->organisationId, $queries);
            }

            $filler->mark(array_values(array_diff($this->ingredientIds, array_keys($queries), $unanswered)), 'done');

            if ($unanswered === []) {
                return;
            }

            // Left out of the answer: asked once more on their own, then left to a person.
            if ($this->asksAgain) {
                $filler->mark($unanswered, 'failed');
            } else {
                self::dispatch($this->organisationId, $unanswered, true);
            }
        });
    }

    public function failed(?Throwable $error): void
    {
        self::inKitchen(app(DatabaseTenantContext::class), app(TenantContext::class), $this->organisationId, function (): void {
            app(IngredientGapFiller::class)->mark($this->ingredientIds, 'failed');
        });
    }

    /** Run as the kitchen, with no user: nothing here is anybody's edit. */
    public static function inKitchen(DatabaseTenantContext $database, TenantContext $context, string $organisationId, callable $work): void
    {
        $ambient = $context->toArray();

        try {
            $database->during(null, $organisationId, null, function () use ($context, $organisationId, $work): void {
                $context->restore(['user_id' => null, 'organisation_id' => $organisationId, 'branch_id' => null]);
                $work();
            });
        } finally {
            $context->restore($ambient);
        }
    }
}
