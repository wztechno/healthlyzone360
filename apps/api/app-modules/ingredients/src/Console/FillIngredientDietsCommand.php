<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Console;

use Healthy360\Ingredients\Assistant\IngredientAssistService;
use Healthy360\Ingredients\Models\Ingredient;
use Healthy360\Ingredients\Models\IngredientAllergen;
use Healthy360\Ingredients\Services\IngredientDietService;
use Healthy360\Organisations\Models\Organisation;
use Healthy360\Tenancy\Database\DatabaseTenantContext;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

/**
 * Ask the assistant for the diets of every food ingredient nobody has assessed.
 *
 * Without `--org` it fills the platform library; with it, that kitchen's own
 * rows. Rows already assessed — by a person, a recipe or an earlier run — are
 * left alone, so the command is safe to run again after a failure.
 */
final class FillIngredientDietsCommand extends Command
{
    protected $signature = 'ingredients:fill-diets {--org= : Organisation UUID or slug; omit for the platform library} {--limit= : Stop after this many ingredients}';

    protected $description = 'Fill the diets of ingredients that have none, using the ingredient assistant.';

    public function handle(TenantContext $context, DatabaseTenantContext $database, IngredientAssistService $assistant, IngredientDietService $diets): int
    {
        $org = $this->option('org');
        $organisationId = null;

        if (is_string($org) && $org !== '') {
            $organisation = Organisation::query()->where('slug', $org)->first();

            if ($organisation === null && Str::isUuid($org)) {
                $organisation = Organisation::query()->find($org);
            }

            if ($organisation === null) {
                $this->error('Organisation not found.');

                return self::FAILURE;
            }

            $organisationId = (string) $organisation->getKey();
        }

        $limit = is_numeric($this->option('limit')) ? max(1, (int) $this->option('limit')) : null;
        $ambient = $context->toArray();

        try {
            return $database->during(null, $organisationId, null, function () use ($context, $organisationId, $limit, $assistant, $diets): int {
                $context->restore(['user_id' => null, 'organisation_id' => $organisationId, 'branch_id' => null]);

                $query = Ingredient::withoutTenancy()
                    ->whereNull('diets_assessed_at')
                    ->excludingPackaging()
                    ->orderBy('id');

                $organisationId === null ? $query->whereNull('organisation_id') : $query->where('organisation_id', $organisationId);

                if ($limit !== null) {
                    $query->limit($limit);
                }

                $filled = 0;
                $skipped = 0;

                foreach ($query->get() as $ingredient) {
                    $allergenCodes = IngredientAllergen::withoutTenancy()
                        ->where('ingredient_id', $ingredient->getKey())
                        ->pluck('allergen_code')
                        ->unique()
                        ->values()
                        ->all();

                    $answer = $assistant->assistDiets($ingredient->name_en, $allergenCodes);

                    if ($answer['diets'] === null) {
                        $skipped++;
                        $this->warn($ingredient->name_en.': no answer');

                        continue;
                    }

                    $diets->replace($ingredient, $answer['diets'], IngredientDietService::SOURCE_AI);
                    $filled++;
                    $this->line($ingredient->name_en.': '.($answer['diets'] === [] ? 'none' : implode(', ', $answer['diets'])));
                }

                $this->info("Filled {$filled} ingredients; {$skipped} got no answer.");

                return self::SUCCESS;
            });
        } finally {
            $context->restore($ambient);
        }
    }
}
