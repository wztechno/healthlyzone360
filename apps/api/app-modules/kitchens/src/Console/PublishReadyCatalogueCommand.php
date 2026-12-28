<?php

declare(strict_types=1);

namespace Healthy360\Kitchens\Console;

use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Catalogues\Enums\CatalogueItemStatus;
use Healthy360\Catalogues\Models\CatalogueItem;
use Healthy360\Catalogues\Services\CatalogueItemReadiness;
use Healthy360\Catalogues\Services\CatalogueItemService;
use Healthy360\Catalogues\Services\DerivedAllergenService;
use Healthy360\Kitchens\Console\Concerns\RunsInsideOneKitchen;
use Healthy360\Recipes\Enums\RecipeVersionStatus;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\Recipes\Services\RecipeVersionReadiness;
use Healthy360\Recipes\Services\RecipeVersionService;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Collection;
use Throwable;

/**
 * Publish everything in one kitchen that passes its readiness gate (DEC1,
 * key 3).
 *
 * The owner's instruction was "publish everything that passes readiness" — not
 * "publish everything". The distinction is the whole command: it never lowers a
 * gate, never backfills a field to get past one, and never publishes a thing it
 * could not defend. It asks the same two evaluators the API asks
 * (`RecipeVersionReadiness`, `CatalogueItemReadiness`), publishes what returns
 * an empty list of reasons, and prints every refusal with the reasons attached.
 *
 * The refusals are the useful half of the output. Roughly half of the imported
 * technical sheets are indicative drafts with no quantities on their lines,
 * because the source workbook did not state any; those fail `no_lines` or
 * `line_quantity_missing` and they should. A run that published them would be
 * inventing formulations.
 *
 * **The selling rule is off here, explicitly** (S3). Both evaluators are asked
 * with `applySellingRule: false`, and versions publish the same way: whether a
 * dish has a pack and a price is commercial, not food-safety, and this
 * bootstrap ran before packs were priced. Its behaviour stays what it was.
 *
 * **Order matters and is fixed**: recipe versions, then catalogue items. A meal
 * whose allergen basis is a published recipe version cannot pass its own gate
 * until that version is published, so publishing recipes second would refuse
 * items for a reason that had already been fixed.
 *
 * **On the permission stack.** The HTTP publish route additionally requires
 * `plan.publish_organisation` for a subscription plan, checked against the
 * authenticated caller. There is no authenticated caller here and no way to
 * invent one honestly, so this command performs the state transition itself
 * rather than through `PublishCatalogueItem` — the *same* readiness gate, the
 * same compare-and-swap, the same audit event, and no pretence that an RBAC
 * check was satisfied when nobody was there to satisfy it. Its authority is the
 * environment allowlist, exactly as the importer's is. That is a deviation from
 * the API path and it is recorded as one.
 */
final class PublishReadyCatalogueCommand extends Command
{
    use RunsInsideOneKitchen;

    protected $signature = 'kitchen:publish-ready
        {--org= : The kitchen organisation to publish within (defaults to the configured one)}
        {--dry-run : Report what would publish and what would be refused, and write nothing}';

    protected $description = 'Publish every recipe version and catalogue item of a kitchen that passes its readiness gate.';

    /** @var array<string, int> */
    private array $published = ['recipe_version' => 0, 'meal' => 0, 'product' => 0, 'subscription_plan' => 0, 'sauce' => 0, 'dressing' => 0, 'dessert' => 0];

    /** @var list<array{type: string, name: string, reasons: string}> */
    private array $refusals = [];

    /** @var list<array{type: string, name: string, detail: string}> */
    private array $failures = [];

    public function handle(
        RecipeVersionReadiness $versionReadiness,
        RecipeVersionService $versions,
        CatalogueItemReadiness $itemReadiness,
        CatalogueItemService $items,
        DerivedAllergenService $allergens,
        AuditRecorder $audit,
    ): int {
        // Artisan resolves a command once and reuses the instance, so two runs
        // in one process would otherwise accumulate one another's counts and
        // refusals.
        $this->published = ['recipe_version' => 0, 'meal' => 0, 'product' => 0, 'subscription_plan' => 0, 'sauce' => 0, 'dressing' => 0, 'dessert' => 0];
        $this->refusals = [];
        $this->failures = [];

        if ($this->refusesThisEnvironment('kitchen:publish-ready')) {
            return self::FAILURE;
        }

        $organisation = $this->resolveOrganisation();

        if ($organisation === null) {
            return self::FAILURE;
        }

        $dryRun = (bool) $this->option('dry-run');

        $this->components->info(sprintf(
            'Publication run — mode: %s · organisation: %s · environment: %s',
            $dryRun ? 'dry-run' : 'live',
            $organisation->slug,
            $this->laravel->environment(),
        ));
        $this->line('');

        $this->insideOrganisation($organisation, function (string $organisationId) use (
            $versionReadiness,
            $versions,
            $itemReadiness,
            $items,
            $allergens,
            $audit,
            $dryRun,
        ): void {
            $this->publishRecipeVersions($organisationId, $versionReadiness, $versions, $dryRun);
            $this->publishCatalogueItems($organisationId, $itemReadiness, $items, $allergens, $audit, $dryRun);
        });

        $this->render($dryRun);

        return self::SUCCESS;
    }

    /**
     * The one unambiguous ready draft of every recipe in the kitchen.
     *
     * The command's job is to publish things that are *ready*, not to resurrect
     * stale duplicates — and a draft alone does not say which it is (R-033).
     * Two situations are ambiguous and this command must not guess at either:
     *
     * - **A recipe that already has a published version but still carries a
     *   draft.** The draft may be a genuine pending revision, or it may be a
     *   leftover duplicate that has already been superseded — the exact trap
     *   that bit the Caesar Sauce, whose leftover v1 draft was auto-published
     *   over the correct v2 and made the live product under-declare sulphites.
     *   Auto-publishing it would risk demoting the correct incumbent, so it is
     *   skipped and reported as `has_published_version_and_pending_draft`.
     * - **A never-published recipe with more than one draft.** Picking the
     *   highest-numbered one is a guess, and guessing is what caused R-033, so
     *   it is skipped and reported as `ambiguous_multiple_drafts`.
     *
     * Auto-publish proceeds only for a recipe with no currently-published
     * version and exactly one draft reaching readiness — an unambiguous, never
     * -published recipe going live for the first time. Both skips are surfaced
     * in the refusals table for an operator to resolve deliberately (retire the
     * duplicate, or promote the revision), and the run stays idempotent: once
     * the correct version is published and no draft remains, later runs have
     * nothing to pick.
     */
    private function publishRecipeVersions(
        string $organisationId,
        RecipeVersionReadiness $readiness,
        RecipeVersionService $versions,
        bool $dryRun,
    ): void {
        $recipes = Recipe::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->orderBy('name_en')
            ->get();

        $this->section(sprintf('Recipe versions (%d recipe(s))', $recipes->count()));

        foreach ($recipes as $recipe) {
            $drafts = RecipeVersion::withoutTenancy()
                ->where('recipe_id', $recipe->getKey())
                ->where('status', RecipeVersionStatus::Draft->value)
                ->orderByDesc('version_number')
                ->get();

            if ($drafts->isEmpty()) {
                continue;
            }

            $hasPublishedVersion = RecipeVersion::withoutTenancy()
                ->where('recipe_id', $recipe->getKey())
                ->where('status', RecipeVersionStatus::Published->value)
                ->exists();

            if ($hasPublishedVersion) {
                $this->refuseAmbiguousRecipe($recipe, $drafts, 'has_published_version_and_pending_draft');

                continue;
            }

            if ($drafts->count() > 1) {
                $this->refuseAmbiguousRecipe($recipe, $drafts, 'ambiguous_multiple_drafts');

                continue;
            }

            /** @var RecipeVersion $version */
            $version = $drafts->first();

            $reasons = $readiness->reasons($version, applySellingRule: false);

            if ($reasons !== []) {
                $this->refusals[] = [
                    'type' => 'recipe_version',
                    'name' => sprintf('%s v%d', $recipe->name_en, $version->version_number),
                    'reasons' => $this->summarise($reasons),
                ];

                continue;
            }

            if ($dryRun) {
                $this->published['recipe_version']++;

                continue;
            }

            try {
                $versions->publish($version, $version->lock_version, applySellingRule: false);
                $this->published['recipe_version']++;
            } catch (Throwable $exception) {
                $this->failures[] = [
                    'type' => 'recipe_version',
                    'name' => sprintf('%s v%d', $recipe->name_en, $version->version_number),
                    'detail' => $exception->getMessage(),
                ];
            }
        }

        $this->line(sprintf('  %d ready · %d refused', $this->published['recipe_version'], count($this->refusals)));
    }

    /**
     * Record a recipe whose draft(s) this command refuses to auto-publish
     * because it cannot tell a stale duplicate from a genuine revision (R-033).
     * Surfaced in the same refusals table as a readiness refusal, so it is one
     * an operator resolves by hand rather than a silent skip.
     *
     * @param  Collection<int, RecipeVersion>  $drafts
     */
    private function refuseAmbiguousRecipe(Recipe $recipe, Collection $drafts, string $reason): void
    {
        $draftLabels = $drafts
            ->map(static fn (RecipeVersion $draft): string => 'v'.$draft->version_number)
            ->implode(', ');

        $this->refusals[] = [
            'type' => 'recipe_version',
            'name' => sprintf('%s (drafts: %s)', $recipe->name_en, $draftLabels),
            'reasons' => $reason,
        ];
    }

    /**
     * Every draft catalogue item, in the order a kitchen would work through
     * them: meals, then products, then plans.
     */
    private function publishCatalogueItems(
        string $organisationId,
        CatalogueItemReadiness $readiness,
        CatalogueItemService $items,
        DerivedAllergenService $allergens,
        AuditRecorder $audit,
        bool $dryRun,
    ): void {
        $drafts = CatalogueItem::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->where('status', CatalogueItemStatus::Draft->value)
            ->orderBy('item_type')
            ->orderBy('name_en')
            ->get();

        $this->section(sprintf('Catalogue items (%d draft(s))', $drafts->count()));

        foreach ($drafts as $item) {
            $reasons = $readiness->reasons($item, applySellingRule: false);
            $type = $item->item_type->value;

            if ($reasons !== []) {
                $this->refusals[] = [
                    'type' => $type,
                    'name' => $item->name_en,
                    'reasons' => $this->summarise($reasons),
                ];

                continue;
            }

            if ($dryRun) {
                $this->published[$type]++;

                continue;
            }

            try {
                $this->publishItem($item, $items, $allergens, $audit);
                $this->published[$type]++;
            } catch (Throwable $exception) {
                $this->failures[] = ['type' => $type, 'name' => $item->name_en, 'detail' => $exception->getMessage()];
            }
        }
    }

    /**
     * The transition `PublishCatalogueItem::publish()` performs, minus the RBAC
     * check there is no caller to satisfy — see the class docblock.
     */
    private function publishItem(
        CatalogueItem $item,
        CatalogueItemService $items,
        DerivedAllergenService $allergens,
        AuditRecorder $audit,
    ): void {
        $items->compareAndSwap($item, [
            'status' => CatalogueItemStatus::Published->value,
            'review_reason' => null,
        ], $item->lock_version);

        $derived = $allergens->forItem($item);

        $audit->record(
            'catalogue.item_published',
            subjectType: 'catalogue_item',
            subjectId: (string) $item->getKey(),
            metadata: [
                'slug' => $item->slug,
                'item_type' => $item->item_type->value,
                'allergen_basis' => $derived['basis'],

                // Never a key containing `code`: the audit redactor matches it
                // as a substring and would blank the value (OQ-036).
                'allergen_classes' => array_map(
                    static fn (array $row): string => $row['allergen_code'],
                    $derived['allergens'],
                ),
                'origin' => 'kitchen:publish-ready',
                'lock_version' => $item->lock_version,
            ],
        );
    }

    /**
     * @param  list<array{code: string, detail: string, context: array<string, mixed>}>  $reasons
     */
    private function summarise(array $reasons): string
    {
        return implode(', ', array_map(
            static function (array $reason): string {
                $context = $reason['context'];
                $counts = [];

                foreach ($context as $key => $value) {
                    if (is_array($value) && $value !== []) {
                        $counts[] = $key.'×'.count($value);
                    }
                }

                return $reason['code'].($counts === [] ? '' : ' ('.implode(' ', $counts).')');
            },
            $reasons,
        ));
    }

    private function render(bool $dryRun): void
    {
        $this->section($dryRun ? 'Would publish' : 'Published');

        foreach ($this->published as $type => $count) {
            $this->line(sprintf('  %-20s %d', $type, $count));
        }

        $this->section(sprintf('Refusals (%d)', count($this->refusals)));

        if ($this->refusals === []) {
            $this->line('  nothing was refused');
        } else {
            $this->table(
                ['Type', 'Name', 'Reasons'],
                array_map(
                    static fn (array $row): array => [$row['type'], $row['name'], $row['reasons']],
                    $this->refusals,
                ),
            );
        }

        if ($this->failures === []) {
            return;
        }

        $this->section(sprintf('Failures (%d)', count($this->failures)));

        foreach ($this->failures as $failure) {
            $this->components->error(sprintf('  %s "%s" — %s', $failure['type'], $failure['name'], $failure['detail']));
        }
    }
}
