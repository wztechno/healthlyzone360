<?php

declare(strict_types=1);

namespace Healthy360\Recipes\Services;

use Healthy360\Audit\Services\AuditRecorder;
use Healthy360\Catalogues\Services\CatalogueItemService;
use Healthy360\Recipes\Contracts\RecipeUsageRegistry;
use Healthy360\Recipes\Enums\DerivationState;
use Healthy360\Recipes\Enums\RecipeCompleteness;
use Healthy360\Recipes\Enums\RecipeConfidentiality;
use Healthy360\Recipes\Enums\RecipeStatus;
use Healthy360\Recipes\Enums\RecipeVersionStatus;
use Healthy360\Recipes\Exceptions\RecipeInUse;
use Healthy360\Recipes\Models\Recipe;
use Healthy360\Recipes\Models\RecipeVersion;
use Healthy360\Support\Api\ErrorCode;
use Healthy360\Support\Api\Exceptions\ApiException;
use Healthy360\Support\Api\Exceptions\StaleLockVersion;
use Healthy360\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Every write to a recipe *identity* — the row a kitchen names and searches
 * for. Version content belongs to `RecipeVersionService`.
 *
 * The one non-obvious behaviour is `create()`: it also writes version 1 as a
 * draft, in the same transaction. A recipe with no versions is a name with
 * nothing behind it — every read path would have to handle "no versions yet"
 * and every client would have to make two calls to reach an editable thing.
 * The version is the unit of work, so creating a recipe creates one.
 */
final readonly class RecipeService
{
    /** The reference series for a kitchen's own recipes. */
    private const string REFERENCE_PREFIX = 'RC-';

    /**
     * The series a recipe may be numbered in — one, and it is the library's.
     *
     * `SAC-` and `DRS-` were briefly here, on the reading that a sauce is a recipe. The data says
     * otherwise: those handles are on `catalogue_items` and on the ingredient twin the import
     * writes beside each one, forty-three and nineteen of them, while this table holds two rows. A
     * series scanned here would have handed a new sauce `SAC-001`, which a kitchen already has.
     * {@see CatalogueItemService::nextReferenceFor}.
     */
    public const array REFERENCE_PREFIXES = ['RC-'];

    public function __construct(
        private TenantContext $context,
        private AuditRecorder $audit,
        private RecipeUsageRegistry $usage,
        private RecipeTwinOutputs $twins,
    ) {}

    /**
     * `source_system` is for internal callers only — the catalogue backfill stamps its placeholders
     * `catalogue_backfill` so they can be told apart from a recipe somebody wrote. The HTTP request
     * has no rule for it, so `validated()` never carries one here: provenance is server-authored.
     *
     * @param  array{
     *     name_en: string,
     *     name_ar?: string|null,
     *     slug?: string|null,
     *     branch_id?: string|null,
     *     recipe_category?: string|null,
     *     source_system?: string|null,
     *     source_ref?: string|null,
     *     source_kind?: string|null,
     *     confidentiality?: string|null,
     *     notes?: string|null,
     *     filed_kind?: string|null,
     *     shelf_life_days?: int|null,
     *     produces_ingredient?: bool|null
     * }  $attributes  `produces_ingredient` creates the recipe as a preparation with its own
     *                 ingredient twin ({@see RecipeTwinOutputs::giveTwin()}); a sold recipe's twin
     *                 is its listing's, so the flag is false by default
     * @return array{recipe: Recipe, version: RecipeVersion}
     *
     * @throws ApiException
     */
    public function create(array $attributes): array
    {
        $organisationId = $this->requireOrganisation();
        $nameEn = trim($attributes['name_en']);

        return DB::transaction(function () use ($attributes, $organisationId, $nameEn): array {
            $recipe = new Recipe;
            $recipe->organisation_id = $organisationId;
            $recipe->branch_id = $attributes['branch_id'] ?? null;
            $recipe->slug = self::uniqueSlug($attributes['slug'] ?? $nameEn, $organisationId);
            $recipe->name_en = $nameEn;
            $recipe->name_ar = $this->trimmedOrNull($attributes['name_ar'] ?? null) ?? '';
            $recipe->source_ref = $this->trimmedOrNull($attributes['source_ref'] ?? null)
                ?? $this->nextReferenceFor($organisationId, self::REFERENCE_PREFIX);
            $recipe->recipe_category = $this->trimmedOrNull($attributes['recipe_category'] ?? null);
            $recipe->filed_kind = $attributes['filed_kind'] ?? null;
            $recipe->source_kind = $this->trimmedOrNull($attributes['source_kind'] ?? null);
            $recipe->confidentiality = RecipeConfidentiality::tryFrom((string) ($attributes['confidentiality'] ?? ''))
                ?? RecipeConfidentiality::Confidential;
            $recipe->status = RecipeStatus::Active;
            $recipe->notes = $this->trimmedOrNull($attributes['notes'] ?? null);
            $recipe->shelf_life_days = $attributes['shelf_life_days'] ?? null;
            $recipe->source_system = $this->trimmedOrNull($attributes['source_system'] ?? null);
            $recipe->lock_version = 0;
            $recipe->created_by = $this->context->userId();
            $recipe->updated_by = $this->context->userId();

            // A preparation is made to be used inside other recipes, and a line names an
            // ingredient: it gets its own twin now, before any yield exists to state on an output.
            if ((bool) ($attributes['produces_ingredient'] ?? false)) {
                $this->twins->giveTwin($recipe);
            }

            $recipe->save();

            $version = new RecipeVersion;
            $version->recipe_id = (string) $recipe->getKey();
            $version->organisation_id = $organisationId;
            $version->version_number = 1;
            $version->status = RecipeVersionStatus::Draft;
            $version->completeness = RecipeCompleteness::Indicative;

            // Not the column's 3.00: what is lost in the pan is already in the cost through the
            // yield (`RecipeVersionService::createVersion`).
            $version->waste_coefficient_percent = '0.00';

            // `current`, because version 1 has no lines: there is nothing to derive, so the empty
            // label it carries is the true one. The first content write marks it `stale` in the
            // same transaction (`RecipeVersionService::replaceWithin`), and a version with no lines
            // cannot publish (`no_lines`), so this never puts an underived label before a customer.
            // `stale` here only filed every new recipe in the review queue with nothing to review.
            $version->derivation_state = DerivationState::Current;
            $version->lock_version = 0;
            $version->created_by = $this->context->userId();
            $version->updated_by = $this->context->userId();
            $version->save();

            $this->audit->record(
                'catalogue.recipe_created',
                actorUserId: $this->context->userId(),
                subjectType: 'recipe',
                subjectId: (string) $recipe->getKey(),
                metadata: [
                    'slug' => $recipe->slug,
                    'source_ref' => $recipe->source_ref,
                    'status' => $recipe->status->value,
                ],
            );

            $this->audit->record(
                'catalogue.recipe_version_created',
                actorUserId: $this->context->userId(),
                subjectType: 'recipe_version',
                subjectId: (string) $version->getKey(),
                metadata: ['recipe_id' => (string) $recipe->getKey(), 'version_number' => 1, 'origin' => 'recipe_created'],
            );

            return ['recipe' => $recipe, 'version' => $version];
        });
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ApiException
     */
    public function update(Recipe $recipe, array $attributes, int $expectedLockVersion): Recipe
    {
        $changes = [];

        foreach (['name_en', 'name_ar', 'branch_id', 'recipe_category', 'filed_kind', 'source_kind', 'confidentiality', 'notes', 'shelf_life_days'] as $field) {
            if (! array_key_exists($field, $attributes)) {
                continue;
            }

            $value = $attributes[$field];

            if (is_string($value)) {
                $value = trim($value);
            }

            if ($value === '' && in_array($field, ['notes', 'recipe_category', 'source_kind'], true)) {
                $value = null;
            }

            // The column is not nullable; a blank Arabic name is stored as `create()` stores it.
            if ($field === 'name_ar' && $value === null) {
                $value = '';
            }

            $changes[$field] = $value;
        }

        $needsTwin = (bool) ($attributes['produces_ingredient'] ?? false) && $recipe->twin_ingredient_id === null;

        if ($changes === [] && ! $needsTwin) {
            return $recipe;
        }

        $changes['updated_by'] = $this->context->userId();

        DB::transaction(function () use ($recipe, $changes, $expectedLockVersion, $needsTwin): void {
            $this->compareAndSwap($recipe, $changes, $expectedLockVersion);

            if ($needsTwin) {
                $this->twins->ensureOwnTwin($recipe);
                $this->twins->followYieldOf($recipe);
            }
        });

        $this->audit->record(
            'catalogue.recipe_updated',
            actorUserId: $this->context->userId(),
            subjectType: 'recipe',
            subjectId: (string) $recipe->getKey(),
            metadata: [
                'changed_fields' => array_values(array_diff(array_keys($changes), ['updated_by'])),
                'lock_version' => $recipe->lock_version,
            ],
        );

        return $recipe;
    }

    /**
     * Archive a recipe — a lifecycle action with its own route and its own
     * audit event (master plan v2 §4.15).
     *
     * Refused while a published version exists, **or while a published
     * catalogue item sells the recipe**. Archiving is not a way to withdraw
     * something from sale: retiring the version is, and so is retiring the
     * listing, and each has its own permission. Allowing archive to do either
     * implicitly would let a manager pull a live recipe with a route that never
     * mentions publication, and the audit trail would say "archived" where the
     * meaningful event was "withdrawn".
     *
     * The listing half matters because a live item need not have a published
     * version behind it: an item whose allergen basis is its own ingredient
     * list, or the one ingredient it is, can be on sale while its recipe is
     * still a draft, and archiving that recipe would take the dish out of the
     * recipe book while a customer can still order it. It is asked through
     * `RecipeUsageRegistry` — recipes never read catalogue tables — and a draft
     * listing does not hold, for the reason the port gives: somebody drafting
     * next month's menu must not stop this month's clean-up.
     *
     * @throws ApiException
     */
    public function archive(Recipe $recipe, int $expectedLockVersion): Recipe
    {
        if ($recipe->status === RecipeStatus::Archived) {
            throw new ApiException(
                ErrorCode::ResourceConflict,
                'This recipe is already archived.',
                ['current_lock_version' => $recipe->lock_version, 'status' => $recipe->status->value],
            );
        }

        $published = array_values(RecipeVersion::query()
            ->where('recipe_id', $recipe->getKey())
            ->where('status', RecipeVersionStatus::Published->value)
            ->pluck('id')
            ->map(static fn (mixed $id): string => (string) $id)
            ->all());

        $sellers = $this->usage->publishedItemIds($recipe);

        if ($published !== [] || $sellers !== []) {
            throw new RecipeInUse($published, $sellers);
        }

        $this->compareAndSwap($recipe, [
            'status' => RecipeStatus::Archived->value,
            'updated_by' => $this->context->userId(),
        ], $expectedLockVersion);

        $this->audit->record(
            'catalogue.recipe_archived',
            actorUserId: $this->context->userId(),
            subjectType: 'recipe',
            subjectId: (string) $recipe->getKey(),
            metadata: ['slug' => $recipe->slug, 'lock_version' => $recipe->lock_version],
        );

        return $recipe;
    }

    /**
     * The conditional update that makes `If-Match` mean something: a single
     * `UPDATE … WHERE lock_version = ?`, never a read followed by a write,
     * because the gap between the two is precisely the race the header exists
     * to close.
     *
     * @param  array<string, mixed>  $changes
     *
     * @throws StaleLockVersion
     */
    private function compareAndSwap(Recipe $recipe, array $changes, int $expectedLockVersion): void
    {
        $affected = DB::transaction(fn (): int => Recipe::withoutTenancy()
            ->whereKey($recipe->getKey())
            ->where('lock_version', $expectedLockVersion)
            ->update($changes + [
                'lock_version' => $expectedLockVersion + 1,
                'updated_at' => now(),
            ]));

        if ($affected === 0) {
            $current = Recipe::withoutTenancy()->whereKey($recipe->getKey())->value('lock_version');

            throw new StaleLockVersion(is_numeric($current) ? (int) $current : $expectedLockVersion);
        }

        $recipe->refresh();
    }

    /**
     * @throws ApiException
     */
    private function requireOrganisation(): string
    {
        $organisationId = $this->context->organisationId();

        if ($organisationId === null) {
            throw new ApiException(ErrorCode::ContextOrganisationRequired);
        }

        return $organisationId;
    }

    /**
     * The next `RC-0001` for this kitchen.
     *
     * The same idea as the ingredient library's `ING-001`: a short, sequential, human-quotable
     * handle a cook can read down a column and say out loud. A slug cannot do that job — it is
     * derived from the name, so it changes meaning when the name does and sorts alphabetically
     * rather than by age — which is why the editor was showing a slug in a field labelled
     * "Reference" and why that read as no reference at all.
     *
     * Per organisation, not global: two kitchens both having an `RC-0001` is correct, because the
     * reference is theirs. Derived by scanning rather than by a counter column, so an imported
     * recipe that already carries `RC-0042` is respected and the next one lands at `RC-0043`.
     *
     * Zero-padded to four, matching the design's `RC-0104`. A kitchen past 9,999 recipes simply gets
     * a five-digit reference; nothing breaks, the number just grows.
     */
    /**
     * The next number in one series, for this kitchen.
     *
     * Public because the form asks for it *before* it saves: a create screen draws the handle the
     * record is about to take, and the only way for that to be the real one is for the same scan to
     * answer both questions. It is a read, so it is a preview and not a reservation — two people
     * starting a sauce at the same moment both see the same number and the second one saves at the
     * next. That is the honest behaviour for a series derived by scanning, and the alternative — a
     * counter column handing out reservations nobody may ever use — leaves permanent holes in a
     * sequence a cook reads down a column.
     */
    public function nextReferenceFor(string $organisationId, string $prefix): string
    {
        $highest = 0;

        $existing = Recipe::withoutTenancy()
            ->where('organisation_id', $organisationId)
            ->whereNotNull('source_ref')
            ->pluck('source_ref');

        foreach ($existing as $reference) {
            if (preg_match('/^'.preg_quote($prefix, '/').'(\d+)$/', (string) $reference, $matches) !== 1) {
                continue;
            }

            $highest = max($highest, (int) $matches[1]);
        }

        return $prefix.str_pad((string) ($highest + 1), 4, '0', STR_PAD_LEFT);
    }

    /**
     * A slug no other recipe in this kitchen holds: the name's slug, then `-2`, `-3`, … on a clash.
     *
     * Public and static because the v6 importer writes recipes without this service and has to land
     * on the same rule — `recipes(organisation_id, slug)` is unique, and a sheet whose designation
     * slugs to a name a placeholder recipe already took would otherwise fail the whole import. The
     * importer finds its sheets again by `source_ref`, never by slug, so a suffix costs it nothing.
     */
    public static function uniqueSlug(string $source, string $organisationId): string
    {
        $base = Str::limit(Str::slug($source), 110, '');

        if ($base === '') {
            $base = 'recipe';
        }

        $slug = $base;
        $suffix = 2;

        while (Recipe::withoutTenancy()->where('organisation_id', $organisationId)->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$suffix;
            $suffix++;
        }

        return $slug;
    }

    private function trimmedOrNull(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
