import {
    AllergenCode,
    DeliveryZoneId,
    IngredientId,
    MealId,
    ProductId,
    RecipeId,
    SubscriptionPlanId,
    isIngredientDiet,
} from '@healthy360/domain-types';
import type {
    DeliveryWindowId,
    KitchenBranchId,
    PriceListId,
    RecipeVersionId,
} from '@healthy360/domain-types';
import type { MeasureUnit } from '@healthy360/nutrition';

import type {
    AllergenReferenceCandidate,
    BranchOperating,
    CostAmount,
    CreateDeliveryWindowRequest,
    CreateDeliveryZoneRequest,
    CreateIngredientRequest,
    CreateMealRequest,
    RecordPhotoSubject,
    SetRecordPhotoRequest,
    CreatePlanRequest,
    CreateProductRequest,
    CreateRecipeRequest,
    DeliveryWindow,
    DeliveryZoneAdmin,
    IngredientAdmin,
    IngredientAllergenMapping,
    ImportReport,
    ImportRowNote,
    IngredientSuggestionRef,
    IngredientSuggestionResult,
    ImportRowOutcomeKind,
    ImportUpload,
    KitchenAdminRepository,
    AllergenReferenceSearchResult,
    NutritionReferenceCandidate,
    NutritionReferenceSelection,
    TypedNutrition,
    IngredientAssistReference,
    LockedRequest,
    MealAdmin,
    PlanAdmin,
    PriceListAdmin,
    PriceListEntry,
    ProductAdmin,
    ProductionMode,
    RecipeAdmin,
    RecipeRollupDraft,
    RecipeRollupPreview,
    SetBranchOperatingRequest,
    SetChannelAvailabilityRequest,
    ItemChannelPrices,
    ItemPacks,
    SetItemChannelPricesRequest,
    SetItemPacksRequest,
    SetIngredientAllergensRequest,
    SetMealAvailabilityRequest,
    SetPlanCombinationsRequest,
    SetPlanDurationsRequest,
    SetPlanVariantsRequest,
    SetPriceListEntriesRequest,
    SetRecipeLinesRequest,
    SetRecipePackagingRequest,
    SetRecipeOutputsRequest,
    RecipeStepPhoto,
    SetRecipeStepsRequest,
    SetZoneAreasRequest,
    SetZoneWindowsRequest,
    TransferResource,
    UpdateDeliveryWindowRequest,
    UpdateDeliveryZoneRequest,
    UpdateIngredientRequest,
    UpdateMealRequest,
    UpdatePlanRequest,
    UpdateProductRequest,
    UpdateRecipeRequest,
} from '../contracts/kitchen-admin.ts';
import type {
    AdminCatalogueItem,
    AdminCatalogueItemVariant,
    AdminIngredient,
    AdminRecipeVersion,
    AdminSalesChannel,
    DeliveryWindow as WireDeliveryWindow,
    EnergyBand,
    IngredientAssistReference as IngredientAssistReferenceWire,
    IngredientAssistSuggestion as IngredientAssistSuggestionWire,
    IngredientDietSuggestion as IngredientDietSuggestionWire,
    RecipeAssistSuggestion as RecipeAssistSuggestionWire,
    RecipeStepTranslations as RecipeStepTranslationsWire,
    RecipeTextReading as RecipeTextReadingWire,
    RecipeUsualShare as RecipeUsualShareWire,
    IngredientCategory,
    MealCombinationOption,
    PlanDurationOption,
    PlanVariantCell,
    ProcurementReference,
    RecipeRollupPreview as RecipeRollupPreviewWire,
} from '../generated/types.ts';
import {
    buildCategoryLookup,
    mapDeliveryWindow,
    mapRecipeRollupPreview,
    mapItemChannelPrices,
    mapItemPacks,
    mapMeasureUnit,
    pickCurrentRecipeVersion,
    salesChannelIdFor,
    type CategoryLookup,
    type WireItemChannelPrices,
    type WireItemPacks,
} from './kitchen-admin-mappers.ts';
import { createApiKitchenAdminReads } from './kitchen-admin-repository.ts';
import { createApiKitchenAdminWholesale } from './kitchen-admin-wholesale.ts';
import type { ApiKitchenAdminWholesale } from './kitchen-admin-wholesale.ts';
import { MultipartBody } from './transport.ts';
import type { Transport } from './transport.ts';

/**
 * Kitchen catalogue writes backed by real Laravel routes (K1 Phase 3).
 */
export type ApiKitchenAdminWrites = Pick<
    KitchenAdminRepository,
    | 'createIngredient'
    | 'updateIngredient'
    | 'setRecordPhoto'
    | 'importRecords'
    | 'confirmIngredientSuggestions'
    | 'setIngredientPrice'
    | 'fillIngredientGaps'
    | 'removeRecordPhoto'
    | 'archiveIngredient'
    | 'forkIngredient'
    | 'setIngredientAllergens'
    | 'searchAllergenReferences'
    | 'importIngredientAllergenReference'
    | 'searchNutritionReferences'
    | 'assistIngredient'
    | 'assistIngredientDiets'
    | 'assistRecipe'
    | 'readRecipeText'
    | 'translateRecipeSteps'
    | 'listRecipeUsualShares'
    | 'confirmIngredientAllergens'
    | 'createRecipe'
    | 'createRecipeVersion'
    | 'updateRecipe'
    | 'setRecipeLines'
    | 'setRecipePackaging'
    | 'setRecipeSteps'
    | 'uploadRecipeStepPhoto'
    | 'setRecipeOutputs'
    | 'previewRecipeRollup'
    | 'publishRecipe'
    | 'retireRecipe'
    | 'releaseRecipeVersion'
    | 'createProduct'
    | 'updateProduct'
    | 'publishProduct'
    | 'archiveProduct'
    | 'setProductChannelAvailability'
    | 'setItemChannelPrices'
    | 'setItemPacks'
    | 'setPriceListEntries'
    | 'publishPriceList'
    | 'createMeal'
    | 'updateMeal'
    | 'publishMeal'
    | 'retireMeal'
    | 'markAllergensAssessed'
    | 'setMealAvailability'
    | 'createPlan'
    | 'updatePlan'
    | 'publishPlan'
    | 'retirePlan'
    | 'setPlanVariants'
    | 'setPlanDurations'
    | 'setPlanCombinations'
    | 'createZone'
    | 'updateZone'
    | 'archiveZone'
    | 'setZoneAreas'
    | 'setZoneWindows'
    | 'createDeliveryWindow'
    | 'updateDeliveryWindow'
    | 'archiveDeliveryWindow'
    | 'setBranchOperating'
> &
    ApiKitchenAdminWholesale;

function ifMatch(lockVersion: number): Readonly<Record<string, string>> {
    return { 'If-Match': `"${lockVersion}"` };
}

/**
 * The item's category, as the id the server files it under (HA-31). A code that happens to be a
 * UUID is still honoured, which is all the write used to accept — and why a picked category, a
 * code like `beverage`, never reached the server.
 */
function productCategoryWire(
    categoryId: string | null | undefined,
    categoryCode: string | undefined,
): { readonly product_category_id?: string | null } {
    if (categoryId !== undefined) return { product_category_id: categoryId };
    return categoryCode !== undefined && isUuid(categoryCode)
        ? { product_category_id: categoryCode }
        : {};
}

/**
 * Both halves of a description. An emptied Arabic text is sent as `null`, which clears it: left
 * out, the server kept the old text and it came back on reopen (HA-34).
 */
function descriptionWire(text: { readonly en: string; readonly ar?: string | undefined }): {
    readonly description_en?: string;
    readonly description_ar?: string | null;
} {
    return {
        description_en: text.en,
        ...(text.ar === undefined ? {} : { description_ar: text.ar === '' ? null : text.ar }),
    };
}

/**
 * The finished-stock half of a meal write (PROD1).
 *
 * Every key is omitted unless the caller said something about it, which is what
 * lets one helper serve both the create — where an absent key takes the column
 * default — and the patch, where an absent key means "leave it alone" and an
 * explicit `null` means "clear it". Collapsing the two would make clearing a net
 * content indistinguishable from not mentioning it.
 */
function finishedStockWire(request: {
    readonly productionMode?: ProductionMode | null | undefined;
    readonly ingredientId?: string | null | undefined;
    readonly sellsFromFinishedStock?: boolean | undefined;
    readonly netContentQuantity?: number | null | undefined;
    readonly netContentUnitId?: string | null | undefined;
}): Record<string, unknown> {
    return {
        ...(request.productionMode === undefined
            ? {}
            : { production_mode: request.productionMode }),
        ...(request.ingredientId === undefined ? {} : { ingredient_id: request.ingredientId }),
        ...(request.sellsFromFinishedStock === undefined
            ? {}
            : { sells_from_finished_stock: request.sellsFromFinishedStock }),
        ...(request.netContentQuantity === undefined
            ? {}
            : { net_content_quantity: request.netContentQuantity }),
        ...(request.netContentUnitId === undefined
            ? {}
            : { net_content_unit_id: request.netContentUnitId }),
    };
}

function slugifyCode(label: string): string {
    const slug = label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
    return slug === '' ? 'item' : slug;
}

/** The window code column's width. */
const WINDOW_CODE_MAX = 30;

/**
 * A new window's code: the English name slugged and cut to the column's 30 characters, made unique
 * against the kitchen's existing codes with a numeric suffix (`morning`, `morning-2`, …).
 */
export function deriveWindowCode(name: string, existing: readonly string[]): string {
    const base = slugifyCode(name).slice(0, WINDOW_CODE_MAX).replace(/-+$/, '') || 'window';
    const taken = new Set(existing);
    if (!taken.has(base)) return base;
    for (let suffix = 2; ; suffix += 1) {
        const tail = `-${String(suffix)}`;
        const candidate = `${base.slice(0, WINDOW_CODE_MAX - tail.length).replace(/-+$/, '')}${tail}`;
        if (!taken.has(candidate)) return candidate;
    }
}

/** The editable window fields, sent only when present. An Arabic name left empty is omitted. */
function deliveryWindowWire(request: UpdateDeliveryWindowRequest): Record<string, unknown> {
    return {
        ...(request.label === undefined
            ? {}
            : {
                  name_en: request.label.en,
                  ...(request.label.ar === '' ? {} : { name_ar: request.label.ar }),
              }),
        ...(request.weekdays === undefined ? {} : { weekdays: [...request.weekdays] }),
        ...(request.startsAt === undefined ? {} : { starts_at: request.startsAt }),
        ...(request.endsAt === undefined ? {} : { ends_at: request.endsAt }),
        ...(request.isActive === undefined ? {} : { is_active: request.isActive }),
    };
}

function isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Heuristic sitting flags for org meal-combination vocabulary. The admin contract
 * carries meals/snacks counts; the wire carries breakfast/lunch/dinner booleans.
 */
function sittingsForMealsPerDay(mealsPerDay: number): {
    readonly includes_breakfast: boolean;
    readonly includes_lunch: boolean;
    readonly includes_dinner: boolean;
} {
    if (mealsPerDay >= 3) {
        return { includes_breakfast: true, includes_lunch: true, includes_dinner: true };
    }
    if (mealsPerDay === 2) {
        return { includes_breakfast: false, includes_lunch: true, includes_dinner: true };
    }
    return { includes_breakfast: false, includes_lunch: true, includes_dinner: false };
}

/**
 * The platform's measurement units, by code.
 *
 * `/catalogue/procurement/reference` is the only endpoint that publishes the
 * vocabulary itself — every other surface hands out the identifier of a unit
 * something already uses. It used to be read off `/catalogue/ingredients`,
 * which meant a unit no ingredient had been keyed in with was unresolvable:
 * the demo kitchen's ingredients are all in grams, so a pack quoted in
 * kilograms had no identifier to send and the write was refused. Every role
 * that holds `catalogue.manage_organisation` holds `inventory.view_organisation`
 * too, so the read is available wherever a catalogue write is.
 */
class MeasurementUnitLookup {
    readonly #codeToId = new Map<string, string>();

    #loaded = false;

    async resolve(transport: Transport, unit: MeasureUnit): Promise<string | null> {
        const cached = this.#codeToId.get(unit);
        if (cached !== undefined) return cached;
        if (this.#loaded) return null;

        const envelope = await transport.requestEnvelope<ProcurementReference>({
            method: 'GET',
            path: '/catalogue/procurement/reference',
        });

        for (const row of envelope.data.measurement_units) {
            this.#codeToId.set(row.code, row.id);
        }
        this.#loaded = true;

        return this.#codeToId.get(unit) ?? null;
    }

    /** The code a stored unit id names, from the same lookup; `null` when it names none. */
    async codeOf(transport: Transport, unitId: string): Promise<string | null> {
        if (!this.#loaded) await this.resolve(transport, 'g');
        for (const [code, id] of this.#codeToId) {
            if (id === unitId) return code;
        }
        return null;
    }

    /**
     * The same lookup, for a caller that cannot carry on without an answer.
     *
     * Every write that resolves a unit does `if (unitId !== null) body.x = unitId` — so a code with
     * no `measurement_units` row was silently omitted from the request, the save succeeded, and the
     * field came back unchanged. Picking "Slices" in the ingredient editor did exactly that:
     * reported success, saved nothing.
     *
     * Dropping a field the user chose is worse than failing, because only one of the two is
     * visible. The pickers no longer offer a code this cannot resolve; this is what makes the next
     * one that slips through say so.
     */
    async require(transport: Transport, unit: MeasureUnit): Promise<string> {
        const id = await this.resolve(transport, unit);

        if (id === null) {
            throw new Error(
                `No measurement unit is registered for the code "${unit}", so a write naming it ` +
                    'would silently drop the field. This is a client/reference-data mismatch ' +
                    'rather than anything a user did.',
            );
        }

        return id;
    }
}

function wireAllergenVerification(
    verification: IngredientAllergenMapping['verification'],
): string | undefined {
    switch (verification) {
        case 'requires_review':
            return 'requires_review';
        case 'requires_supplier_confirmation':
            return 'requires_supplier_confirmation';
        case 'operator_confirmed':
        case 'laboratory_tested':
            return 'verified';
        case 'supplier_declared':
            return 'requires_supplier_confirmation';
        default:
            return 'unverified';
    }
}

function wireIngredientAllergens(mappings: readonly IngredientAllergenMapping[]): Array<{
    readonly allergen_code: string;
    readonly containment: string;
    readonly verification_status?: string;
    readonly evidence?: string | null;
}> {
    return mappings.map((mapping) => {
        const verification = wireAllergenVerification(mapping.verification);
        return {
            allergen_code: String(mapping.allergenCode),
            containment: mapping.containment,
            ...(verification === undefined ? {} : { verification_status: verification }),
            ...(mapping.sourceNote === undefined ? {} : { evidence: mapping.sourceNote }),
        };
    });
}

/** Where each kind of record keeps its photo (BUG-14). */
const PHOTO_PATHS: Readonly<Record<RecordPhotoSubject, string>> = {
    ingredient: '/catalogue/ingredients',
    recipe: '/catalogue/recipes',
    catalogue_item: '/catalogue/items',
};

/** Where each resource's workbook is uploaded. */
const IMPORT_PATHS: Readonly<Record<TransferResource, string>> = {
    ingredients: '/catalogue/ingredients/imports',
    recipes: '/catalogue/recipes/imports',
    stock: '/catalogue/inventory/counts/imports',
};

/** An import's report as the server answers it. */
interface WireImportReport {
    readonly created: number;
    readonly updated: number;
    readonly unchanged: number;
    readonly skipped: number;
    readonly failed: number;
    readonly incomplete?: number;
    readonly ai_queued?: number;
    readonly ignored_columns?: readonly string[] | null;
    readonly rows: ReadonlyArray<{
        readonly row: number;
        readonly outcome: ImportRowOutcomeKind;
        readonly reference?: string | null;
        readonly message?: string | null;
        readonly notes?: readonly ImportRowNote[];
    }>;
}

export function createApiKitchenAdminWrites(transport: Transport): ApiKitchenAdminWrites {
    const reads = createApiKitchenAdminReads(transport);
    const units = new MeasurementUnitLookup();

    let categoryLookup: CategoryLookup | null = null;

    async function loadCategoryLookup(): Promise<CategoryLookup> {
        if (categoryLookup !== null) return categoryLookup;
        const categories = await transport.request<IngredientCategory[]>({
            method: 'GET',
            path: '/catalogue/ingredient-categories',
        });
        categoryLookup = buildCategoryLookup(categories);
        return categoryLookup;
    }

    async function loadSalesChannels(): Promise<readonly AdminSalesChannel[]> {
        return transport.request<AdminSalesChannel[]>({
            method: 'GET',
            path: '/catalogue/sales-channels',
        });
    }

    async function fetchCatalogueItemShow(itemId: string): Promise<{
        readonly item: AdminCatalogueItem;
        readonly variants: AdminCatalogueItemVariant[];
    }> {
        const envelope = await transport.requestEnvelope<{
            readonly item: AdminCatalogueItem;
            readonly variants: AdminCatalogueItemVariant[];
        }>({
            method: 'GET',
            path: `/catalogue/items/${encodeURIComponent(itemId)}`,
        });
        return envelope.data;
    }

    async function versionContext(recipeId: string): Promise<{
        readonly versionNumber: number;
        readonly lockVersion: number;
    }> {
        const envelope = await transport.requestEnvelope<{
            readonly versions: AdminRecipeVersion[];
        }>({
            method: 'GET',
            path: `/catalogue/recipes/${encodeURIComponent(recipeId)}`,
        });

        const current = pickCurrentRecipeVersion(envelope.data.versions);
        if (current === null) {
            return { versionNumber: 1, lockVersion: 1 };
        }

        return {
            versionNumber: current.version_number,
            lockVersion: current.lock_version,
        };
    }

    async function wirePriceListEntry(entry: PriceListEntry): Promise<{
        readonly catalogue_item_id: string;
        readonly catalogue_item_variant_id?: string | null;
        readonly price_status: string;
        readonly unit_amount_minor?: number | null;
    }> {
        const ref = entry.item;
        let itemId: string;
        let variantId: string | null = null;

        switch (ref.kind) {
            case 'product':
                itemId = String(ref.productId);
                if (ref.packCode !== null) {
                    const show = await fetchCatalogueItemShow(itemId);
                    const variant = show.variants.find((row) => row.code === ref.packCode);
                    variantId = variant?.id ?? null;
                }
                break;
            case 'meal':
                itemId = String(ref.mealId);
                break;
            case 'plan':
                itemId = String(ref.planId);
                if (ref.variantId !== null) {
                    variantId = String(ref.variantId);
                }
                break;
        }

        return {
            catalogue_item_id: itemId,
            catalogue_item_variant_id: variantId,
            price_status: entry.priceStatus,
            unit_amount_minor: entry.amountMinor,
        };
    }

    /**
     * The contract's packs as the variant set-replacement body.
     *
     * `pack_unit_id` is required — a pack quantity with no unit is not a size —
     * and it is *not* derivable from `ProductPackVariant.netUnit` for a pack
     * that already exists. `netUnit` is a `MeasureUnit`, the ten-value nutrition
     * vocabulary, and the platform's `measurement_units` table is wider than it
     * (`bunch`, for one). So a stored pack keeps its unit unless the reader
     * changed it: the stored unit is compared with what the read showed for it
     * (`mapMeasureUnit`), and only a different pick is resolved and sent. That
     * keeps a save from restating a `bunch` pack in grams, and — the half that
     * used to be missing (HA-32) — lets a real change of unit through.
     *
     * @param existing the item's stored variants, keyed by code — empty when the
     *   item is being created and there is nothing to preserve.
     */
    async function wireProductVariants(
        packs: CreateProductRequest['packVariants'] | UpdateProductRequest['packVariants'],
        existing: ReadonlyMap<string, AdminCatalogueItemVariant> = new Map(),
    ): Promise<
        Array<{
            readonly code: string;
            readonly name_en?: string;
            readonly name_ar?: string;
            readonly pack?: {
                readonly pack_quantity: number;
                readonly pack_unit_id?: string;
                readonly pack_piece_count: number;
            };
        }>
    > {
        if (packs === undefined) return [];

        const wired = [];

        for (const pack of packs) {
            const stored = existing.get(pack.code)?.pack?.pack_unit_id;
            const unchanged =
                stored !== undefined &&
                mapMeasureUnit(await units.codeOf(transport, stored)) === pack.netUnit;
            const picked = unchanged ? null : await units.resolve(transport, pack.netUnit);
            const unitId = unchanged ? stored : (picked ?? stored ?? null);

            wired.push({
                code: pack.code,
                name_en: pack.label.en,
                name_ar: pack.label.ar,
                pack: {
                    pack_quantity: pack.netQuantity,
                    ...(unitId === null ? {} : { pack_unit_id: unitId }),
                    pack_piece_count: pack.unitsPerPack,
                },
            });
        }

        return wired;
    }

    /** The item's stored variants by code, for a submission that has to preserve them. */
    async function storedVariantsByCode(
        itemId: string,
    ): Promise<ReadonlyMap<string, AdminCatalogueItemVariant>> {
        const show = await fetchCatalogueItemShow(itemId);
        return new Map(show.variants.map((variant) => [variant.code, variant]));
    }

    /**
     * Each accepted write bumps the item's `lock_version`, so the version a
     * later call in the same save has to send is the one the previous call
     * answered with — not the one the editor opened on. Returning it is what
     * lets a caller chain them without guessing.
     */
    async function patchCatalogueItem(
        itemId: string,
        lockVersion: number,
        body: Record<string, unknown>,
    ): Promise<number> {
        const data = await transport.request<{ readonly item: AdminCatalogueItem }>({
            method: 'PATCH',
            path: `/catalogue/items/${encodeURIComponent(itemId)}`,
            headers: ifMatch(lockVersion),
            body,
        });

        return data.item.lock_version;
    }

    async function replaceItemVariants(
        itemId: string,
        lockVersion: number,
        variants: Awaited<ReturnType<typeof wireProductVariants>>,
    ): Promise<number> {
        if (variants.length === 0) return lockVersion;
        const data = await transport.request<{ readonly item: AdminCatalogueItem }>({
            method: 'PUT',
            path: `/catalogue/items/${encodeURIComponent(itemId)}/variants`,
            headers: ifMatch(lockVersion),
            body: { variants },
        });

        return data.item.lock_version;
    }

    async function replaceDietClassifications(
        itemId: string,
        lockVersion: number,
        codes: readonly string[],
    ): Promise<void> {
        await transport.request({
            method: 'PUT',
            path: `/catalogue/items/${encodeURIComponent(itemId)}/diet-classifications`,
            headers: ifMatch(lockVersion),
            body: { diet_classifications: codes },
        });
    }

    /** Send only the reviewed reference. Figures and provenance are resolved by the server. */
    function referenceFields(
        selection: NutritionReferenceSelection | undefined,
    ): Record<string, unknown> {
        return selection === undefined
            ? {}
            : {
                  nutrition_reference: selection.ref,
                  nutrition_reference_hash: selection.sourceHash,
                  nutrition_reference_confirmed: selection.confirmed,
              };
    }

    /** The eight figures typed by hand, in the server's spelling. */
    function typedNutritionFields(typed: TypedNutrition | undefined): Record<string, unknown> {
        if (typed === undefined) return {};
        const { saturatedFat, ...rest } = typed;
        return { nutrition_typed: { ...rest, saturated_fat: saturatedFat } };
    }

    /**
     * The price fields of an ingredient body, and of a recipe version's.
     *
     * The two resources carry the same pair under the same names, so they share
     * one helper rather than two that drift. A recipe version has no unit price
     * — it is priced per unit of its yield, and the yield is already on the
     * body — so it passes `undefined` there and the field is never emitted.
     *
     * The server keeps **one** currency for all three amounts — an article
     * quoted in two currencies is a price list, not a column — so the code is
     * taken from whichever price carries one and sent once. A set that
     * disagrees is refused by the server rather than silently resolved here;
     * this module states the server's shape, it does not arbitrate it.
     *
     * `null` clears an amount, and clearing every amount leaves the currency
     * alone: the CHECK only requires a currency while an amount survives.
     *
     * The unit price is a third parameter rather than a second function. It
     * shares the currency, so a caller sending only a unit price has to reach
     * the same precedence chain — splitting them is how one of the two ends up
     * sending an amount with no code and collecting a 422.
     */
    function priceFields(
        b2b: CostAmount | null | undefined,
        b2c: CostAmount | null | undefined,
        unit: CostAmount | null | undefined,
    ): Record<string, unknown> {
        if (b2b === undefined && b2c === undefined && unit === undefined) return {};

        const currency = b2b?.currency ?? b2c?.currency ?? unit?.currency;

        return {
            ...(b2b === undefined ? {} : { b2b_price_amount: b2b === null ? null : b2b.amount }),
            ...(b2c === undefined ? {} : { b2c_price_amount: b2c === null ? null : b2c.amount }),
            ...(unit === undefined
                ? {}
                : { unit_price_amount: unit === null ? null : unit.amount }),
            ...(currency === undefined ? {} : { price_currency_code: currency }),
        };
    }

    /**
     * Packaging's pack price, waste and capacity (HA-30) — drawn on the form and, until this,
     * never sent, so a save threw all three away. `undefined` leaves a field alone and `null`
     * clears it. The capacity's unit is `resolve`d, not `require`d: an unknown code drops the
     * pair whole, which the server's both-or-neither rule needs.
     */
    async function packagingFields(
        purchasePrice: CostAmount | null | undefined,
        wastePercent: number | null | undefined,
        capacity: { readonly quantity: number; readonly unit: MeasureUnit } | null | undefined,
    ): Promise<Record<string, unknown>> {
        const body: Record<string, unknown> = {};
        if (purchasePrice !== undefined) {
            body.purchase_price_amount = purchasePrice === null ? null : purchasePrice.amount;
            if (purchasePrice !== null) body.purchase_price_currency = purchasePrice.currency;
        }
        if (wastePercent !== undefined) body.waste_percent = wastePercent;
        if (capacity === null) {
            body.capacity_quantity = null;
            body.capacity_unit_id = null;
        } else if (capacity !== undefined) {
            const unitId = await units.resolve(transport, capacity.unit);
            if (unitId !== null) {
                body.capacity_quantity = capacity.quantity;
                body.capacity_unit_id = unitId;
            }
        }
        return body;
    }

    return {
        ...createApiKitchenAdminWholesale(transport),
        async searchAllergenReferences(request) {
            const params = new URLSearchParams();
            if (request.barcode) params.set('barcode', request.barcode);
            else params.set('q', request.query);
            return transport.request<AllergenReferenceSearchResult>({
                method: 'GET',
                path: `/catalogue/ingredients/allergen-references?${params.toString()}`,
            });
        },
        async importIngredientAllergenReference(ingredientId, request) {
            await transport.requestEnvelope({
                method: 'POST',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/allergens/import-reference`,
                body: {
                    selection_token: request.selectionToken,
                    review_token: request.reviewToken,
                    confirmed: request.confirmed,
                },
            });
            return reads.getIngredient(ingredientId);
        },
        async searchNutritionReferences(query) {
            return transport.request<readonly NutritionReferenceCandidate[]>({
                method: 'GET',
                path: `/catalogue/ingredients/nutrition-references?q=${encodeURIComponent(query)}`,
            });
        },
        async assistIngredient(nameEn) {
            const wire = await transport.request<IngredientAssistSuggestionWire>({
                method: 'POST',
                path: '/catalogue/ingredients/assist',
                body: { name_en: nameEn },
            });
            const reference = (row: IngredientAssistReferenceWire): IngredientAssistReference => ({
                id: IngredientId.unsafe(row.id),
                name: row.name,
                isPlatform: row.is_platform,
                reason: row.reason ?? null,
            });
            return {
                existingMatches: wire.existing_matches.map(reference),
                possibleDuplicates: wire.possible_duplicates.map(reference),
                nameAr: wire.name_ar,
                categoryCode: wire.category_code,
                subcategoryCode: wire.subcategory_code,
                nutrition:
                    wire.nutrition === null
                        ? null
                        : {
                              candidates: wire.nutrition
                                  .candidates as unknown as readonly NutritionReferenceCandidate[],
                              pick: wire.nutrition.pick,
                              relation: wire.nutrition.relation,
                              reason: wire.nutrition.reason,
                          },
                unit: wire.unit,
                gramsPerUnit: wire.grams_per_unit,
                allergens: {
                    candidates: wire.allergens
                        .candidates as unknown as readonly AllergenReferenceCandidate[],
                    notices: wire.allergens.notices,
                    pick: wire.allergens.pick,
                    codes:
                        wire.allergens.codes?.map((entry) => ({
                            allergenCode: AllergenCode.unsafe(entry.code),
                            containment: entry.containment,
                        })) ?? null,
                    reason: wire.allergens.reason,
                },
                diets: wire.diets?.filter(isIngredientDiet) ?? null,
                unavailable: wire.unavailable,
            };
        },
        async assistIngredientDiets(ingredientId) {
            const wire = await transport.request<IngredientDietSuggestionWire>({
                method: 'POST',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/assist-diets`,
                body: {},
            });
            return wire.diets?.filter(isIngredientDiet) ?? null;
        },
        async assistRecipe({ nameEn, ingredients }) {
            const wire = await transport.request<RecipeAssistSuggestionWire>({
                method: 'POST',
                path: '/catalogue/recipes/assist',
                body: { name_en: nameEn, ingredients: ingredients.slice(0, 60) },
            });
            return {
                available: wire.available,
                existingMatches: wire.existing_matches.map((row) => ({
                    id: RecipeId.unsafe(row.id),
                    name: row.name,
                })),
                nameAr: wire.name_ar,
                category: wire.category,
                subcategory: wire.subcategory,
                descriptionEn: wire.description_en,
                descriptionAr: wire.description_ar,
            };
        },
        async readRecipeText(text) {
            const wire = await transport.request<RecipeTextReadingWire>({
                method: 'POST',
                path: '/catalogue/recipes/read-text',
                body: { text },
            });
            return wire.available
                ? wire.lines.map((line) => ({
                      source: line.source,
                      name: { en: line.name_en, ar: line.name_ar },
                      quantity: line.quantity,
                      unit: line.unit,
                      ingredientId:
                          line.ingredient_id === null
                              ? null
                              : IngredientId.unsafe(line.ingredient_id),
                  }))
                : null;
        },
        async translateRecipeSteps(steps) {
            const wire = await transport.request<RecipeStepTranslationsWire>({
                method: 'POST',
                path: '/catalogue/recipes/translate-steps',
                body: { steps: steps.map(({ to, text }) => ({ to, text })) },
            });
            return wire.available ? wire.texts : null;
        },
        async listRecipeUsualShares() {
            const wire = await transport.request<readonly RecipeUsualShareWire[]>({
                method: 'GET',
                path: '/catalogue/recipes/usual-shares',
            });
            return wire.map((row) => ({
                ingredientId: IngredientId.unsafe(row.ingredient_id),
                recipes: row.recipes,
                low: row.low,
                typical: row.typical,
                high: row.high,
            }));
        },
        async confirmIngredientAllergens(ingredientId, request) {
            await transport.requestEnvelope({
                method: 'POST',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/allergens/confirm`,
                body: {
                    review_token: request.reviewToken,
                    evidence: request.evidence,
                    ...(request.supplierEvidence === undefined
                        ? {}
                        : { supplier_evidence: request.supplierEvidence }),
                    confirm_no_allergens: request.confirmNoAllergens,
                },
            });
            return reads.getIngredient(ingredientId);
        },
        async setRecordPhoto(request: SetRecordPhotoRequest): Promise<string> {
            const form = new FormData();
            form.append('photo', request.photo, request.fileName);
            const wire = await transport.request<{ readonly photo: { readonly url: string } }>({
                method: 'POST',
                path: `${PHOTO_PATHS[request.subject]}/${encodeURIComponent(request.recordId)}/photo`,
                body: new MultipartBody(form),
            });
            return wire.photo.url;
        },

        async importRecords(
            resource: TransferResource,
            upload: ImportUpload,
        ): Promise<ImportReport> {
            const form = new FormData();
            // The cast covers React Native's `{uri, name, type}` triple, which its `FormData`
            // accepts in a `Blob`'s place.
            form.append('file', upload.file as Blob, upload.fileName);
            const wire = await transport.request<WireImportReport>({
                method: 'POST',
                path: IMPORT_PATHS[resource],
                body: new MultipartBody(form),
            });
            return {
                created: wire.created,
                updated: wire.updated,
                unchanged: wire.unchanged,
                skipped: wire.skipped,
                failed: wire.failed,
                incomplete: wire.incomplete ?? 0,
                aiQueued: wire.ai_queued ?? 0,
                ignoredColumns: wire.ignored_columns ?? [],
                rows: wire.rows.map((row) => ({
                    row: row.row,
                    outcome: row.outcome,
                    reference: row.reference ?? null,
                    message: row.message ?? null,
                    notes: row.notes ?? [],
                })),
            };
        },

        async confirmIngredientSuggestions(
            rows: readonly IngredientSuggestionRef[],
        ): Promise<readonly IngredientSuggestionResult[]> {
            const wire = await transport.request<{
                readonly results: ReadonlyArray<{
                    readonly id: string;
                    readonly outcome: IngredientSuggestionResult['outcome'];
                    readonly message: string | null;
                }>;
            }>({
                method: 'POST',
                path: '/catalogue/ingredients/confirm-suggestions',
                body: {
                    ingredients: rows.map((row) => ({ id: row.id, lock_version: row.lockVersion })),
                },
            });
            return wire.results.map((result) => ({
                ...result,
                id: IngredientId.unsafe(result.id),
            }));
        },

        async setIngredientPrice(ingredientId: IngredientId, price: CostAmount): Promise<void> {
            await transport.request<unknown>({
                method: 'PUT',
                path: `/catalogue/ingredients/${String(ingredientId)}/price`,
                body: { amount: price.amount, currency_code: price.currency },
            });
        },

        async fillIngredientGaps(): Promise<number> {
            const wire = await transport.request<{ readonly queued: number }>({
                method: 'POST',
                path: '/catalogue/ingredients/fill-gaps',
            });
            return wire.queued;
        },

        async removeRecordPhoto(subject: RecordPhotoSubject, recordId: string): Promise<void> {
            await transport.requestVoid({
                method: 'DELETE',
                path: `${PHOTO_PATHS[subject]}/${encodeURIComponent(recordId)}/photo`,
            });
        },

        async createIngredient(request: CreateIngredientRequest): Promise<IngredientAdmin> {
            const lookup = await loadCategoryLookup();
            const categoryId = lookup.codeToId.get(request.categoryCode);
            const subcategoryId =
                request.subcategoryCode === undefined
                    ? undefined
                    : lookup.codeToId.get(request.subcategoryCode);
            // `require`, not `resolve`: a stock unit is the one field on this form that decides
            // whether every recipe line naming the row can be weighed, and dropping it quietly is
            // how a row ends up in a unit nobody chose.
            const unitId = await units.require(transport, request.measurementUnit);
            // `purchase_unit_id` was on the contract and never sent (HA-5): a pack chosen on
            // create came back "Not recorded". `resolve`, as on update — the pack is optional.
            const purchaseUnitId =
                request.purchaseUnit === undefined
                    ? null
                    : await units.resolve(transport, request.purchaseUnit);

            const envelope = await transport.requestEnvelope<{
                readonly ingredient: AdminIngredient;
            }>({
                method: 'POST',
                path: '/catalogue/ingredients',
                body: {
                    name_en: request.name.en,
                    ...(request.name.ar === undefined ? {} : { name_ar: request.name.ar }),
                    ...(categoryId === undefined ? {} : { ingredient_category_id: categoryId }),
                    ...(subcategoryId === undefined
                        ? {}
                        : { ingredient_subcategory_id: subcategoryId }),
                    default_unit_id: unitId,
                    ...(purchaseUnitId === null ? {} : { purchase_unit_id: purchaseUnitId }),
                    ...(request.composition === undefined
                        ? {}
                        : { composition: request.composition }),
                    // `items_per_unit` was on the contract and never sent — a gap, not a decision:
                    // a create that stated the pack size silently dropped it and the first save
                    // after had to state it again.
                    ...(request.itemsPerUnit === undefined
                        ? {}
                        : { items_per_unit: request.itemsPerUnit }),
                    ...(request.gramsPerUnit === undefined
                        ? {}
                        : { grams_per_unit: request.gramsPerUnit }),
                    // Same three fields, same flattening, as the update below — a create that
                    // dropped the facts made the form state them twice, which is how the first
                    // save after a create used to be the one that stuck.
                    ...(request.allergenReference === undefined
                        ? {}
                        : {
                              allergen_reference_token:
                                  request.allergenReference.candidate.selection_token,
                              allergen_reference_confirmed: request.allergenReference.confirmed,
                          }),
                    ...referenceFields(request.nutritionReference),
                    ...typedNutritionFields(request.nutritionTyped),
                    ...(request.allergens === undefined
                        ? {}
                        : request.allergens.length === 0
                          ? { confirm_no_allergens: true }
                          : {
                                allergens: request.allergens.map((entry) => ({
                                    allergen_code: entry.allergenCode,
                                    containment: entry.containment,
                                })),
                            }),
                    ...priceFields(request.b2bPrice, request.b2cPrice, request.unitPrice),
                    ...(await packagingFields(
                        request.purchasePrice,
                        request.wastePercent,
                        request.capacity,
                    )),
                    ...(request.isSellable === undefined
                        ? {}
                        : { is_sellable: request.isSellable }),
                    ...(request.notes === undefined ? {} : { notes: request.notes }),
                    ...(request.dietClassifications === undefined
                        ? {}
                        : { diet_classifications: request.dietClassifications }),
                },
            });

            const ingredientId = envelope.data.ingredient.id;
            if (request.aliases !== undefined) {
                for (const alias of request.aliases) {
                    await transport.request({
                        method: 'POST',
                        path: `/catalogue/ingredients/${encodeURIComponent(ingredientId)}/aliases`,
                        body: { alias },
                    });
                }
            }

            return reads.getIngredient(IngredientId.unsafe(ingredientId));
        },

        async updateIngredient(
            ingredientId: IngredientId,
            request: UpdateIngredientRequest,
        ): Promise<IngredientAdmin> {
            const lookup = await loadCategoryLookup();
            const body: Record<string, unknown> = {};

            if (request.name !== undefined) {
                body.name_en = request.name.en;
                body.name_ar = request.name.ar;
            }
            if (request.categoryCode !== undefined) {
                const categoryId = lookup.codeToId.get(request.categoryCode);
                if (categoryId !== undefined) body.ingredient_category_id = categoryId;
            }
            if (request.subcategoryCode !== undefined) {
                // `null` is a real instruction — file it at the top level — so it is sent as null
                // rather than skipped. An unknown code is dropped: sending an id we could not
                // resolve would be worse than leaving the leaf where it is.
                if (request.subcategoryCode === null) {
                    body.ingredient_subcategory_id = null;
                } else {
                    const subcategoryId = lookup.codeToId.get(request.subcategoryCode);
                    if (subcategoryId !== undefined) {
                        body.ingredient_subcategory_id = subcategoryId;
                    }
                }
            }
            if (request.measurementUnit !== undefined) {
                body.default_unit_id = await units.require(transport, request.measurementUnit);
            }
            if (request.purchaseUnit !== undefined) {
                if (request.purchaseUnit === null) {
                    body.purchase_unit_id = null;
                } else {
                    const unitId = await units.resolve(transport, request.purchaseUnit);
                    if (unitId !== null) body.purchase_unit_id = unitId;
                }
            }
            if (request.composition !== undefined) body.composition = request.composition;
            if (request.itemsPerUnit !== undefined) body.items_per_unit = request.itemsPerUnit;
            if (request.gramsPerUnit !== undefined) body.grams_per_unit = request.gramsPerUnit;
            Object.assign(body, priceFields(request.b2bPrice, request.b2cPrice, request.unitPrice));
            Object.assign(
                body,
                await packagingFields(
                    request.purchasePrice,
                    request.wastePercent,
                    request.capacity,
                ),
            );
            if (request.isSellable !== undefined) body.is_sellable = request.isSellable;
            Object.assign(body, referenceFields(request.nutritionReference));
            Object.assign(body, typedNutritionFields(request.nutritionTyped));
            if (request.notes !== undefined) body.notes = request.notes;
            if (request.dietClassifications !== undefined) {
                body.diet_classifications = request.dietClassifications;
            }

            await transport.request({
                method: 'PATCH',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}`,
                headers: ifMatch(request.lockVersion),
                body,
            });

            if (request.aliases !== undefined) {
                const current = await reads.getIngredient(ingredientId);
                const currentAliases = new Set(current.aliases);
                const nextAliases = new Set(request.aliases);
                for (const alias of request.aliases) {
                    if (!currentAliases.has(alias)) {
                        await transport.request({
                            method: 'POST',
                            path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/aliases`,
                            body: { alias },
                        });
                    }
                }
                for (const alias of current.aliases) {
                    if (!nextAliases.has(alias)) {
                        await transport.requestVoid({
                            method: 'DELETE',
                            path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/aliases/${encodeURIComponent(alias)}`,
                        });
                    }
                }
            }

            return reads.getIngredient(ingredientId);
        },

        async archiveIngredient(
            ingredientId: IngredientId,
            request: LockedRequest,
        ): Promise<IngredientAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/archive`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getIngredient(ingredientId);
        },

        /**
         * Copies a library row into this kitchen and answers with the copy.
         *
         * The response carries the fork, so the id in the envelope is the *new*
         * row's — not the one that was posted to. Read back through
         * `getIngredient` on that id rather than the argument, or the caller
         * gets the library row it was trying to leave behind.
         *
         * No `If-Match`: nothing is being changed, so there is no version to
         * send. Retrying is safe — the server returns the existing fork rather
         * than making a second copy — which is what lets this be a plain POST
         * with no idempotency key.
         */
        async forkIngredient(ingredientId: IngredientId): Promise<IngredientAdmin> {
            const envelope = await transport.requestEnvelope<{
                readonly ingredient: { readonly id: string };
            }>({
                method: 'POST',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/fork`,
            });

            return reads.getIngredient(IngredientId.unsafe(envelope.data.ingredient.id));
        },

        async setIngredientAllergens(
            ingredientId: IngredientId,
            request: SetIngredientAllergensRequest,
        ): Promise<IngredientAdmin> {
            await transport.request({
                method: 'PUT',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/allergens`,
                headers: ifMatch(request.lockVersion),
                body: { mappings: wireIngredientAllergens(request.mappings) },
            });
            return reads.getIngredient(ingredientId);
        },

        async createRecipe(request: CreateRecipeRequest): Promise<RecipeAdmin> {
            const envelope = await transport.requestEnvelope<{
                readonly recipe: { readonly id: string };
                readonly version: AdminRecipeVersion;
            }>({
                method: 'POST',
                path: '/catalogue/recipes',
                body: {
                    name_en: request.name.en,
                    ...(request.name.ar === undefined ? {} : { name_ar: request.name.ar }),
                    notes: request.description.en,
                    ...(request.recipeCategory === undefined
                        ? {}
                        : { recipe_category: request.recipeCategory }),
                    ...(request.shelfLifeDays === undefined
                        ? {}
                        : { shelf_life_days: request.shelfLifeDays }),
                    ...(request.producesIngredient === true ? { produces_ingredient: true } : {}),
                    ...(request.filedKind === undefined ? {} : { filed_kind: request.filedKind }),
                },
            });

            const recipeId = envelope.data.recipe.id;
            const yieldUnitId = await units.resolve(transport, request.yieldUnit);

            await transport.request({
                method: 'PATCH',
                path: `/catalogue/recipes/${encodeURIComponent(recipeId)}/versions/${encodeURIComponent(String(envelope.data.version.version_number))}`,
                headers: ifMatch(envelope.data.version.lock_version),
                body: {
                    yield_quantity: request.yieldQuantity,
                    ...(yieldUnitId === null ? {} : { yield_unit_id: yieldUnitId }),
                    ...(request.yieldPieces === undefined
                        ? {}
                        : { yield_piece_count: request.yieldPieces }),
                    ...(request.wastePercent === undefined
                        ? {}
                        : { waste_coefficient_percent: request.wastePercent }),
                    ...(request.packagingWastePercent === undefined
                        ? {}
                        : { packaging_waste_percent: request.packagingWastePercent }),
                    ...priceFields(request.b2bPrice, request.b2cPrice, undefined),
                },
            });

            return reads.getRecipe(RecipeId.unsafe(recipeId));
        },

        async createRecipeVersion(
            recipeId: RecipeId,
            copyFromVersion: number,
        ): Promise<RecipeAdmin> {
            // No `If-Match`: this adds a version row and writes nothing that already exists.
            await transport.request({
                method: 'POST',
                path: `/catalogue/recipes/${encodeURIComponent(String(recipeId))}/versions`,
                body: { copy_from_version: copyFromVersion },
            });

            return reads.getRecipe(recipeId);
        },

        async updateRecipe(recipeId: RecipeId, request: UpdateRecipeRequest): Promise<RecipeAdmin> {
            const id = String(recipeId);
            const body: Record<string, unknown> = {};

            if (request.name !== undefined) {
                body.name_en = request.name.en;
                body.name_ar = request.name.ar;
            }
            if (request.description !== undefined) body.notes = request.description.en;
            // `null` clears it, `undefined` leaves it alone — `RecipeService::update` reads its
            // payload key by key and treats the empty string as a clear for this column.
            if (request.recipeCategory !== undefined) body.recipe_category = request.recipeCategory;
            // The recipe's, never the version's: this body is the one a published recipe accepts.
            if (request.shelfLifeDays !== undefined) body.shelf_life_days = request.shelfLifeDays;
            if (request.filedKind !== undefined) body.filed_kind = request.filedKind;
            if (request.producesIngredient === true) body.produces_ingredient = true;

            if (Object.keys(body).length > 0) {
                await transport.request({
                    method: 'PATCH',
                    path: `/catalogue/recipes/${encodeURIComponent(id)}`,
                    headers: ifMatch(request.lockVersion),
                    body,
                });
            }

            const versionBody: Record<string, unknown> = {};
            if (request.yieldQuantity !== undefined)
                versionBody.yield_quantity = request.yieldQuantity;
            if (request.yieldUnit !== undefined) {
                const unitId = await units.resolve(transport, request.yieldUnit);
                if (unitId !== null) versionBody.yield_unit_id = unitId;
            }
            if (request.yieldPieces !== undefined)
                versionBody.yield_piece_count = request.yieldPieces;
            if (request.wastePercent !== undefined) {
                versionBody.waste_coefficient_percent = request.wastePercent;
            }
            if (request.packagingWastePercent !== undefined) {
                versionBody.packaging_waste_percent = request.packagingWastePercent;
            }

            // On the version body and not the record's: the prices are stated against *this*
            // version's yield and cost, and the server stores them on the row that carries both.
            Object.assign(versionBody, priceFields(request.b2bPrice, request.b2cPrice, undefined));

            if (Object.keys(versionBody).length > 0) {
                const ctx = await versionContext(id);
                await transport.request({
                    method: 'PATCH',
                    path: `/catalogue/recipes/${encodeURIComponent(id)}/versions/${encodeURIComponent(String(ctx.versionNumber))}`,
                    headers: ifMatch(ctx.lockVersion),
                    body: versionBody,
                });
            }

            return reads.getRecipe(recipeId);
        },

        async setRecipeLines(
            recipeId: RecipeId,
            request: SetRecipeLinesRequest,
        ): Promise<RecipeAdmin> {
            const id = String(recipeId);
            const ctx = await versionContext(id);

            const lines = await Promise.all(
                request.lines.map(async (line) => {
                    const unitId = await units.resolve(transport, line.unit);
                    return {
                        ingredient_id: String(line.ingredientId),
                        quantity: line.quantity,
                        ...(unitId === null ? {} : { unit_id: unitId }),
                        ...(line.sourceDesignation === undefined
                            ? {}
                            : { source_designation: line.sourceDesignation }),
                    };
                }),
            );

            await transport.request({
                method: 'PUT',
                path: `/catalogue/recipes/${encodeURIComponent(id)}/versions/${encodeURIComponent(String(ctx.versionNumber))}/lines`,
                headers: ifMatch(ctx.lockVersion),
                body: { lines },
            });

            return reads.getRecipe(recipeId);
        },

        /**
         * Replaces the packaging set on the current version.
         *
         * `versionContext` rather than the `versionId` argument, matching `setRecipeLines`: the
         * write always targets the version the recipe is currently on, and its `lock_version` is
         * the precondition. The argument is kept on the contract because a future editor of an
         * older version needs it, and a signature that could not name a version would have to be
         * broken to add one.
         *
         * `quantity` is sent only where the caller set it. Two of the three bases compute their own
         * count server-side, so sending a stale draft figure for those would be noise the server
         * has to ignore — and the read-back is what the screen renders anyway.
         */
        async setRecipePackaging(
            recipeId: RecipeId,
            _versionId: RecipeVersionId,
            request: SetRecipePackagingRequest,
        ): Promise<RecipeAdmin> {
            const id = String(recipeId);
            const ctx = await versionContext(id);

            await transport.request({
                method: 'PUT',
                path: `/catalogue/recipes/${encodeURIComponent(id)}/versions/${encodeURIComponent(String(ctx.versionNumber))}/packaging`,
                headers: ifMatch(ctx.lockVersion),
                body: {
                    packaging: request.packaging.map((line) => ({
                        ingredient_id: String(line.ingredientId),
                        basis: line.basis,
                        ...(line.quantity === undefined ? {} : { quantity: line.quantity }),
                        ...(line.comment === undefined ? {} : { comment: line.comment }),
                    })),
                },
            });

            return reads.getRecipe(recipeId);
        },

        async uploadRecipeStepPhoto(photo: Blob, fileName: string): Promise<RecipeStepPhoto> {
            const form = new FormData();
            form.append('photo', photo, fileName);
            const wire = await transport.request<{ readonly photo: RecipeStepPhoto }>({
                method: 'POST',
                path: '/catalogue/recipe-step-photos',
                body: new MultipartBody(form),
            });
            return { id: wire.photo.id, url: wire.photo.url };
        },

        async setRecipeSteps(
            recipeId: RecipeId,
            request: SetRecipeStepsRequest,
        ): Promise<RecipeAdmin> {
            const id = String(recipeId);
            const ctx = await versionContext(id);

            await transport.request({
                method: 'PUT',
                path: `/catalogue/recipes/${encodeURIComponent(id)}/versions/${encodeURIComponent(String(ctx.versionNumber))}/steps`,
                headers: ifMatch(ctx.lockVersion),
                body: {
                    steps: request.steps.map((step) => ({
                        instruction_en: step.instruction.en,
                        instruction_ar: step.instruction.ar,
                        minutes: step.minutes ?? null,
                        photo_id: step.photoId ?? null,
                    })),
                },
            });

            return reads.getRecipe(recipeId);
        },

        async setRecipeOutputs(
            recipeId: RecipeId,
            request: SetRecipeOutputsRequest,
        ): Promise<RecipeAdmin> {
            const id = String(recipeId);
            const ctx = await versionContext(id);

            const outputs = await Promise.all(
                request.outputs.map(async (output) => {
                    const unitId = await units.resolve(transport, output.unit);
                    return {
                        ingredient_id: String(output.ingredientId),
                        output_quantity: output.quantity,
                        unit_id: unitId ?? undefined,
                        is_primary: output.isPrimary ?? false,
                    };
                }),
            );

            await transport.request({
                method: 'PUT',
                path: `/catalogue/recipes/${encodeURIComponent(id)}/versions/${encodeURIComponent(String(ctx.versionNumber))}/outputs`,
                headers: ifMatch(ctx.lockVersion),
                body: { outputs },
            });

            return reads.getRecipe(recipeId);
        },

        async publishRecipe(recipeId: RecipeId, _request: LockedRequest): Promise<RecipeAdmin> {
            const id = String(recipeId);
            const ctx = await versionContext(id);

            await transport.request({
                method: 'POST',
                path: `/catalogue/recipes/${encodeURIComponent(id)}/versions/${encodeURIComponent(String(ctx.versionNumber))}/publish`,
                headers: ifMatch(ctx.lockVersion),
            });

            return reads.getRecipe(recipeId);
        },

        async retireRecipe(recipeId: RecipeId, request: LockedRequest): Promise<RecipeAdmin> {
            const id = String(recipeId);
            await transport.request({
                method: 'POST',
                path: `/catalogue/recipes/${encodeURIComponent(id)}/archive`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getRecipe(recipeId);
        },

        async releaseRecipeVersion(
            recipeId: RecipeId,
            versionId: RecipeVersionId,
            lockVersion: number,
        ): Promise<RecipeAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/recipes/${encodeURIComponent(String(recipeId))}/versions/${encodeURIComponent(String(versionId))}/release`,
                headers: ifMatch(lockVersion),
                body: { confirmed: true },
            });
            return reads.getRecipe(recipeId);
        },

        async createProduct(request: CreateProductRequest): Promise<ProductAdmin> {
            const envelope = await transport.requestEnvelope<{ readonly item: AdminCatalogueItem }>(
                {
                    method: 'POST',
                    path: '/catalogue/items',
                    body: {
                        item_type: request.itemType ?? 'product',
                        name_en: request.name.en,
                        ...(request.name.ar === undefined ? {} : { name_ar: request.name.ar }),
                        ...descriptionWire(request.description),
                        ...productCategoryWire(request.categoryId, request.categoryCode),
                        ...(request.recipeId === undefined
                            ? {}
                            : { recipe_id: String(request.recipeId) }),
                        ...(request.isMarketPriced === undefined
                            ? {}
                            : { is_market_priced: request.isMarketPriced }),
                        ...(request.isAssorted === undefined
                            ? {}
                            : { is_assorted: request.isAssorted }),
                        ...(request.tvaApplies === undefined
                            ? {}
                            : { tva_applies: request.tvaApplies }),
                        ...finishedStockWire(request),
                    },
                },
            );

            const itemId = envelope.data.item.id;
            let lockVersion = envelope.data.item.lock_version;

            const variants = await wireProductVariants(request.packVariants);
            if (variants.length > 0) {
                lockVersion = await replaceItemVariants(itemId, lockVersion, variants);
            }

            if (
                request.dietClassifications !== undefined &&
                request.dietClassifications.length > 0
            ) {
                await replaceDietClassifications(itemId, lockVersion, request.dietClassifications);
            }

            return reads.getProduct(ProductId.unsafe(itemId));
        },

        async updateProduct(
            productId: ProductId,
            request: UpdateProductRequest,
        ): Promise<ProductAdmin> {
            const id = String(productId);
            const body: Record<string, unknown> = {};

            if (request.name !== undefined) {
                body.name_en = request.name.en;
                body.name_ar = request.name.ar;
            }
            if (request.description !== undefined)
                Object.assign(body, descriptionWire(request.description));
            Object.assign(body, productCategoryWire(request.categoryId, request.categoryCode));
            if (request.recipeId !== undefined) {
                body.recipe_id = request.recipeId === null ? null : String(request.recipeId);
            }
            if (request.isMarketPriced !== undefined)
                body.is_market_priced = request.isMarketPriced;
            if (request.isAssorted !== undefined) body.is_assorted = request.isAssorted;
            if (request.tvaApplies !== undefined) body.tva_applies = request.tvaApplies;
            Object.assign(body, finishedStockWire(request));

            // One editor save, up to three lock-versioned writes. Each accepted
            // one bumps the item, so the second and third have to carry what the
            // one before them answered with — sending the version the editor
            // opened on made every save with both a renamed field and a pack
            // list a lost race against itself.
            let lockVersion = request.lockVersion;

            if (Object.keys(body).length > 0) {
                lockVersion = await patchCatalogueItem(id, lockVersion, body);
            }

            const variants = await wireProductVariants(
                request.packVariants,
                request.packVariants === undefined ? new Map() : await storedVariantsByCode(id),
            );
            if (variants.length > 0) {
                lockVersion = await replaceItemVariants(id, lockVersion, variants);
            }

            if (request.dietClassifications !== undefined) {
                await replaceDietClassifications(id, lockVersion, request.dietClassifications);
            }

            return reads.getProduct(productId);
        },

        async publishProduct(productId: ProductId, request: LockedRequest): Promise<ProductAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/items/${encodeURIComponent(String(productId))}/publish`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getProduct(productId);
        },

        async archiveProduct(productId: ProductId, request: LockedRequest): Promise<ProductAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/items/${encodeURIComponent(String(productId))}/retire`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getProduct(productId);
        },

        async setProductChannelAvailability(
            productId: ProductId,
            request: SetChannelAvailabilityRequest,
        ): Promise<ProductAdmin> {
            const channels = await loadSalesChannels();

            // A row naming a channel this organisation does not run is left
            // out rather than pointed at some other channel: the set is a
            // replacement, and a guess would both mis-state the offering and
            // collide with the row that channel legitimately holds.
            const assignments = request.availability.flatMap((row) => {
                const salesChannelId = salesChannelIdFor(row.channel, channels);
                if (salesChannelId === null) return [];

                return [
                    {
                        sales_channel_id: salesChannelId,
                        is_available: row.isAvailable,
                        available_from: row.availableFrom,
                        available_to: row.availableUntil,
                    },
                ];
            });

            await transport.request({
                method: 'PUT',
                path: `/catalogue/items/${encodeURIComponent(String(productId))}/channels`,
                headers: ifMatch(request.lockVersion),
                body: { channels: assignments },
            });

            return reads.getProduct(productId);
        },

        async setItemChannelPrices(
            itemId: ProductId | MealId,
            request: SetItemChannelPricesRequest,
        ): Promise<ItemChannelPrices> {
            const body: Record<string, unknown> = {};
            for (const channel of ['b2b', 'b2c'] as const) {
                const offer = request[channel];
                if (offer === undefined) continue;
                body[channel] =
                    offer === null
                        ? null
                        : {
                              quantity: offer.quantity,
                              unit: offer.unit,
                              amount_minor: offer.amountMinor,
                          };
            }

            const data = await transport.request<WireItemChannelPrices>({
                method: 'PUT',
                path: `/catalogue/items/${encodeURIComponent(String(itemId))}/channel-prices`,
                headers: ifMatch(request.lockVersion),
                body,
            });
            return mapItemChannelPrices(data);
        },

        async setItemPacks(
            itemId: ProductId | MealId,
            request: SetItemPacksRequest,
        ): Promise<ItemPacks> {
            const data = await transport.request<WireItemPacks>({
                method: 'PUT',
                path: `/catalogue/items/${encodeURIComponent(String(itemId))}/packs`,
                headers: ifMatch(request.lockVersion),
                body: {
                    places: request.places,
                    packs: request.packs.map((pack) => ({
                        ...(pack.id === undefined ? {} : { id: pack.id }),
                        fill: { quantity: pack.fill.quantity, unit: pack.fill.unit },
                        components: pack.components.map((component) => ({
                            ingredient_id: String(component.ingredientId),
                            quantity: component.quantity,
                            is_container: component.isContainer,
                        })),
                        prices: {
                            home: pack.prices.home,
                            business: pack.prices.business,
                            counter: pack.prices.counter,
                        },
                        ...(pack.margins === undefined
                            ? {}
                            : {
                                  margins: {
                                      home: pack.margins.home,
                                      business: pack.margins.business,
                                      counter: pack.margins.counter,
                                  },
                              }),
                        ...(pack.sellsIn === undefined ? {} : { sells_in: pack.sellsIn }),
                    })),
                },
            });
            return mapItemPacks(data);
        },

        async setPriceListEntries(
            priceListId: PriceListId,
            request: SetPriceListEntriesRequest,
        ): Promise<PriceListAdmin> {
            const entries = await Promise.all(
                request.entries.map((entry) => wirePriceListEntry(entry)),
            );

            await transport.request({
                method: 'PUT',
                path: `/catalogue/price-lists/${encodeURIComponent(String(priceListId))}/entries`,
                headers: ifMatch(request.lockVersion),
                body: { entries },
            });

            return reads.getPriceList(priceListId);
        },

        async publishPriceList(
            priceListId: PriceListId,
            request: LockedRequest,
        ): Promise<PriceListAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/price-lists/${encodeURIComponent(String(priceListId))}/publish`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getPriceList(priceListId);
        },

        async createMeal(request: CreateMealRequest): Promise<MealAdmin> {
            const envelope = await transport.requestEnvelope<{ readonly item: AdminCatalogueItem }>(
                {
                    method: 'POST',
                    path: '/catalogue/items',
                    body: {
                        item_type: 'meal',
                        name_en: request.name.en,
                        ...(request.name.ar === undefined ? {} : { name_ar: request.name.ar }),
                        ...descriptionWire(request.description),
                        ...(request.recipeId === undefined
                            ? {}
                            : { recipe_id: String(request.recipeId) }),
                        // Omitted rather than sent as 1: the column defaults to
                        // one piece per sold unit, and an explicit null is a 422.
                        ...(request.portionFactor === undefined
                            ? {}
                            : { portion_factor: request.portionFactor }),
                        // Breakfast, lunch… — stored on the item now (HA-35).
                        ...(request.mealTypes === undefined
                            ? {}
                            : { meal_types: [...request.mealTypes] }),
                        ...finishedStockWire(request),
                    },
                },
            );

            const itemId = envelope.data.item.id;
            const lockVersion = envelope.data.item.lock_version;

            if (
                request.dietClassifications !== undefined &&
                request.dietClassifications.length > 0
            ) {
                await replaceDietClassifications(itemId, lockVersion, request.dietClassifications);
            }

            return reads.getMeal(MealId.unsafe(itemId));
        },

        async updateMeal(mealId: MealId, request: UpdateMealRequest): Promise<MealAdmin> {
            const id = String(mealId);
            const body: Record<string, unknown> = {};

            if (request.name !== undefined) {
                body.name_en = request.name.en;
                body.name_ar = request.name.ar;
            }
            if (request.description !== undefined)
                Object.assign(body, descriptionWire(request.description));
            if (request.recipeId !== undefined) {
                body.recipe_id = request.recipeId === null ? null : String(request.recipeId);
            }
            if (request.portionFactor !== undefined) body.portion_factor = request.portionFactor;
            // The whole list, so `[]` clears it (HA-35).
            if (request.mealTypes !== undefined) body.meal_types = [...request.mealTypes];
            if (request.tvaApplies !== undefined) body.tva_applies = request.tvaApplies;
            Object.assign(body, finishedStockWire(request));

            // The same chain `updateProduct` carries: an accepted `PATCH` bumps the item, so the
            // diet write has to send what the `PATCH` answered with. Sending the version the
            // editor opened on made every meal save a conflict against itself.
            let lockVersion = request.lockVersion;

            if (Object.keys(body).length > 0) {
                lockVersion = await patchCatalogueItem(id, lockVersion, body);
            }

            if (request.dietClassifications !== undefined) {
                await replaceDietClassifications(id, lockVersion, request.dietClassifications);
            }

            return reads.getMeal(mealId);
        },

        async publishMeal(mealId: MealId, request: LockedRequest): Promise<MealAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/items/${encodeURIComponent(String(mealId))}/publish`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getMeal(mealId);
        },

        async retireMeal(mealId: MealId, request: LockedRequest): Promise<MealAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/items/${encodeURIComponent(String(mealId))}/retire`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getMeal(mealId);
        },

        async markAllergensAssessed(itemId: ProductId | MealId): Promise<void> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/items/${encodeURIComponent(String(itemId))}/allergens-assessed`,
            });
        },

        async createPlan(request: CreatePlanRequest): Promise<PlanAdmin> {
            const envelope = await transport.requestEnvelope<{ readonly item: AdminCatalogueItem }>(
                {
                    method: 'POST',
                    path: '/catalogue/items',
                    body: {
                        item_type: 'subscription_plan',
                        name_en: request.name.en,
                        ...(request.name.ar === undefined ? {} : { name_ar: request.name.ar }),
                        description_en: request.description.en,
                        ...(request.description.ar === undefined
                            ? {}
                            : { description_ar: request.description.ar }),
                        ...(request.tvaApplies === undefined
                            ? {}
                            : { tva_applies: request.tvaApplies }),
                    },
                },
            );

            const itemId = envelope.data.item.id;
            const lockVersion = envelope.data.item.lock_version;

            await transport.request({
                method: 'PUT',
                path: `/catalogue/plans/${encodeURIComponent(itemId)}/profile`,
                headers: ifMatch(lockVersion),
                body: {
                    summary_en: request.summary.en,
                    ...(request.summary.ar === undefined ? {} : { summary_ar: request.summary.ar }),
                    ...(request.changeCutOffHours === undefined
                        ? {}
                        : { change_cutoff_hours: request.changeCutOffHours }),
                },
            });

            if (
                request.dietClassifications !== undefined &&
                request.dietClassifications.length > 0
            ) {
                await replaceDietClassifications(
                    itemId,
                    lockVersion + 1,
                    request.dietClassifications,
                );
            }

            return reads.getPlan(SubscriptionPlanId.unsafe(itemId));
        },

        async updatePlan(
            planId: SubscriptionPlanId,
            request: UpdatePlanRequest,
        ): Promise<PlanAdmin> {
            const id = String(planId);
            const body: Record<string, unknown> = {};

            /*
             * Up to three writes against one row's version, so each carries the version the one
             * before it left behind. Every one of them advances it: sending the version read at the
             * start to all three made the profile write refuse as a conflict the moment the item
             * patch had landed — every edit of a saved plan's name, summary or cut-off failed with
             * "this resource changed", having half-applied.
             */
            let version = request.lockVersion;

            if (request.name !== undefined) {
                body.name_en = request.name.en;
                body.name_ar = request.name.ar;
            }
            if (request.description !== undefined)
                Object.assign(body, descriptionWire(request.description));
            if (request.tvaApplies !== undefined) body.tva_applies = request.tvaApplies;

            if (Object.keys(body).length > 0) {
                version = await patchCatalogueItem(id, version, body);
            }

            const profile: Record<string, unknown> = {};
            if (request.summary !== undefined) {
                profile.summary_en = request.summary.en;
                profile.summary_ar = request.summary.ar;
            }
            if (request.changeCutOffHours !== undefined) {
                profile.change_cutoff_hours = request.changeCutOffHours;
            }

            if (Object.keys(profile).length > 0) {
                const written = await transport.request<{
                    readonly item?: AdminCatalogueItem | undefined;
                }>({
                    method: 'PUT',
                    path: `/catalogue/plans/${encodeURIComponent(id)}/profile`,
                    headers: ifMatch(version),
                    body: profile,
                });
                version = written?.item?.lock_version ?? version + 1;
            }

            if (request.dietClassifications !== undefined) {
                await replaceDietClassifications(id, version, request.dietClassifications);
            }

            return reads.getPlan(planId);
        },

        async publishPlan(planId: SubscriptionPlanId, request: LockedRequest): Promise<PlanAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/items/${encodeURIComponent(String(planId))}/publish`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getPlan(planId);
        },

        async retirePlan(planId: SubscriptionPlanId, request: LockedRequest): Promise<PlanAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/items/${encodeURIComponent(String(planId))}/retire`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getPlan(planId);
        },

        async setPlanVariants(
            planId: SubscriptionPlanId,
            request: SetPlanVariantsRequest,
        ): Promise<PlanAdmin> {
            const id = String(planId);
            let combinations = await transport.request<MealCombinationOption[]>({
                method: 'GET',
                path: '/catalogue/plan-vocabulary/combinations',
            });
            let bands = await transport.request<EnergyBand[]>({
                method: 'GET',
                path: '/catalogue/plan-vocabulary/energy-bands',
            });

            /*
             * A configuration's meals a day and energy band are its coordinates, and the server keys
             * them by the kitchen's vocabulary rows. The editor no longer has a section that writes
             * that vocabulary, so a coordinate the kitchen has never used is created here, as
             * `setPlanDurations` creates a duration — rather than dropping the configuration, which
             * sent an empty `cells` list, came back 200, and saved a plan with nothing in it.
             */
            for (const variant of request.variants) {
                if (combinations.some((row) => row.meals_per_day === variant.mealsPerDay)) continue;
                const created = await transport.requestEnvelope<{
                    readonly combination: MealCombinationOption;
                }>({
                    method: 'POST',
                    path: '/catalogue/plan-vocabulary/combinations',
                    body: {
                        code: slugifyCode(`${String(variant.mealsPerDay)}-meals`),
                        name_en: `${String(variant.mealsPerDay)} meals a day`,
                        meals_per_day: variant.mealsPerDay,
                        ...sittingsForMealsPerDay(variant.mealsPerDay),
                    },
                });
                combinations = [...combinations, created.data.combination];
            }
            for (const variant of request.variants) {
                const { min, max } = variant.energyBand;
                if (bands.some((row) => row.min_kcal === min && row.max_kcal === max)) continue;
                const created = await transport.requestEnvelope<{
                    readonly energy_band: EnergyBand;
                }>({
                    method: 'POST',
                    path: '/catalogue/plan-vocabulary/energy-bands',
                    body: {
                        code: slugifyCode(`${String(min)}-${String(max)}-kcal`),
                        name_en: `${String(min)}–${String(max)} kcal`,
                        min_kcal: min,
                        max_kcal: max,
                    },
                });
                bands = [...bands, created.data.energy_band];
            }

            const cells = request.variants.flatMap((variant) => {
                const combination = combinations.find(
                    (row) => row.meals_per_day === variant.mealsPerDay,
                );
                if (combination === undefined) return [];

                const band = bands.find(
                    (row) =>
                        row.min_kcal === variant.energyBand.min &&
                        row.max_kcal === variant.energyBand.max,
                );

                return [
                    {
                        meal_combination_option_id: combination.id,
                        energy_band_id: band?.id ?? null,
                        meals_per_day: variant.mealsPerDay,
                        snacks_per_day: variant.snacksPerDay,
                        includes_snacks: variant.snacksPerDay > 0,
                        name_en: variant.name.en,
                        name_ar: variant.name.ar,
                        status: variant.isActive === false ? 'archived' : 'active',
                        ...(variant.id === null ? {} : { id: String(variant.id) }),
                    },
                ];
            });

            await transport.request({
                method: 'PUT',
                path: `/catalogue/plans/${encodeURIComponent(id)}/variants`,
                headers: ifMatch(request.lockVersion),
                body: { cells },
            });

            return reads.getPlan(planId);
        },

        async setPlanDurations(
            planId: SubscriptionPlanId,
            request: SetPlanDurationsRequest,
        ): Promise<PlanAdmin> {
            const id = String(planId);
            let durations = await transport.request<PlanDurationOption[]>({
                method: 'GET',
                path: '/catalogue/plan-vocabulary/durations',
            });

            for (const duration of request.durations) {
                const existing = durations.find(
                    (row) =>
                        row.duration_kind === duration.kind && row.duration_days === duration.days,
                );
                if (existing !== undefined) continue;

                const created = await transport.requestEnvelope<{
                    readonly duration: PlanDurationOption;
                }>({
                    method: 'POST',
                    path: '/catalogue/plan-vocabulary/durations',
                    body: {
                        code: slugifyCode(
                            duration.kind === 'one_off' ? 'one-off' : `${duration.days}-days`,
                        ),
                        duration_kind: duration.kind,
                        duration_days: duration.days,
                        name_en: duration.kind === 'one_off' ? 'One-off' : `${duration.days} days`,
                    },
                });
                durations = [...durations, created.data.duration];
            }

            const variantsEnvelope = await transport.requestEnvelope<{
                readonly cells: PlanVariantCell[];
            }>({
                method: 'GET',
                path: `/catalogue/plans/${encodeURIComponent(id)}/variants`,
            });

            const assignments: Array<Record<string, unknown>> = [];
            for (const variant of variantsEnvelope.data.cells) {
                for (const duration of request.durations) {
                    const option = durations.find(
                        (row) =>
                            row.duration_kind === duration.kind &&
                            row.duration_days === duration.days,
                    );
                    if (option === undefined) continue;

                    assignments.push({
                        catalogue_item_variant_id: variant.catalogue_item_variant_id,
                        plan_duration_id: option.id,
                        discount_percent: duration.discountPercent,
                    });
                }
            }

            await transport.request({
                method: 'PUT',
                path: `/catalogue/plans/${encodeURIComponent(id)}/variant-durations`,
                headers: ifMatch(request.lockVersion),
                body: { assignments },
            });

            return reads.getPlan(planId);
        },

        /**
         * Org-scoped meal combinations, not plan-scoped. The contract keys the
         * write by plan so the editor can round-trip; the vocabulary itself is
         * shared across the kitchen's plans (same as durations).
         */
        async setPlanCombinations(
            planId: SubscriptionPlanId,
            request: SetPlanCombinationsRequest,
        ): Promise<PlanAdmin> {
            let combinations = await transport.request<MealCombinationOption[]>({
                method: 'GET',
                path: '/catalogue/plan-vocabulary/combinations',
            });

            const requestedCodes = new Set(request.combinations.map((row) => row.code));

            for (const combination of request.combinations) {
                const sittings = sittingsForMealsPerDay(combination.mealsPerDay);
                const existing = combinations.find((row) => row.code === combination.code);

                if (existing === undefined) {
                    const created = await transport.requestEnvelope<{
                        readonly combination: MealCombinationOption;
                    }>({
                        method: 'POST',
                        path: '/catalogue/plan-vocabulary/combinations',
                        body: {
                            code: combination.code,
                            name_en: combination.label.en,
                            ...(combination.label.ar === undefined || combination.label.ar === ''
                                ? {}
                                : { name_ar: combination.label.ar }),
                            meals_per_day: combination.mealsPerDay,
                            ...sittings,
                        },
                    });
                    combinations = [...combinations, created.data.combination];
                    continue;
                }

                const updated = await transport.requestEnvelope<{
                    readonly combination: MealCombinationOption;
                }>({
                    method: 'PATCH',
                    path: `/catalogue/plan-vocabulary/combinations/${encodeURIComponent(existing.id)}`,
                    body: {
                        name_en: combination.label.en,
                        ...(combination.label.ar === undefined
                            ? {}
                            : { name_ar: combination.label.ar }),
                        meals_per_day: combination.mealsPerDay,
                        is_active: combination.isAvailable,
                        ...sittings,
                    },
                });
                combinations = combinations.map((row) =>
                    row.id === existing.id ? updated.data.combination : row,
                );
            }

            for (const existing of combinations) {
                if (requestedCodes.has(existing.code) || !existing.is_active) continue;

                await transport.request({
                    method: 'PATCH',
                    path: `/catalogue/plan-vocabulary/combinations/${encodeURIComponent(existing.id)}`,
                    body: { is_active: false },
                });
            }

            return reads.getPlan(planId);
        },

        async createZone(request: CreateDeliveryZoneRequest): Promise<DeliveryZoneAdmin> {
            const envelope = await transport.requestEnvelope<{
                readonly delivery_zone: { readonly id: string };
            }>({
                method: 'POST',
                path: '/catalogue/delivery-zones',
                body: {
                    code: slugifyCode(request.name.en),
                    name_en: request.name.en,
                    ...(request.name.ar === undefined ? {} : { name_ar: request.name.ar }),
                    currency_code: request.currency,
                    ...(request.deliveryFeeMinor === undefined
                        ? {}
                        : { delivery_fee_minor: request.deliveryFeeMinor }),
                    ...(request.minimumOrderMinor === undefined
                        ? {}
                        : { minimum_order_minor: request.minimumOrderMinor }),
                    ...(request.estimatedMinutes === undefined
                        ? {}
                        : { estimated_minutes: request.estimatedMinutes }),
                    ...(request.branchIds !== undefined && request.branchIds.length > 0
                        ? { branch_id: String(request.branchIds[0]!) }
                        : {}),
                },
            });

            return reads.getZone(DeliveryZoneId.unsafe(envelope.data.delivery_zone.id));
        },

        async updateZone(
            zoneId: DeliveryZoneId,
            request: UpdateDeliveryZoneRequest,
        ): Promise<DeliveryZoneAdmin> {
            const body: Record<string, unknown> = {};

            if (request.name !== undefined) {
                body.name_en = request.name.en;
                body.name_ar = request.name.ar;
            }
            if (request.deliveryFeeMinor !== undefined) {
                body.delivery_fee_minor = request.deliveryFeeMinor;
            }
            if (request.minimumOrderMinor !== undefined) {
                body.minimum_order_minor = request.minimumOrderMinor;
            }
            if (request.estimatedMinutes !== undefined) {
                body.estimated_minutes = request.estimatedMinutes;
            }
            if (request.branchIds !== undefined) {
                body.branch_id =
                    request.branchIds.length > 0 ? String(request.branchIds[0]!) : null;
            }

            await transport.request({
                method: 'PATCH',
                path: `/catalogue/delivery-zones/${encodeURIComponent(String(zoneId))}`,
                headers: ifMatch(request.lockVersion),
                body,
            });

            return reads.getZone(zoneId);
        },

        async archiveZone(
            zoneId: DeliveryZoneId,
            request: LockedRequest,
        ): Promise<DeliveryZoneAdmin> {
            await transport.request({
                method: 'POST',
                path: `/catalogue/delivery-zones/${encodeURIComponent(String(zoneId))}/archive`,
                headers: ifMatch(request.lockVersion),
            });
            return reads.getZone(zoneId);
        },

        async setZoneAreas(
            zoneId: DeliveryZoneId,
            request: SetZoneAreasRequest,
        ): Promise<DeliveryZoneAdmin> {
            await transport.request({
                method: 'PUT',
                path: `/catalogue/delivery-zones/${encodeURIComponent(String(zoneId))}/areas`,
                headers: ifMatch(request.lockVersion),
                body: {
                    service_area_ids: request.serviceAreaIds.map((areaId) => String(areaId)),
                },
            });
            return reads.getZone(zoneId);
        },

        async setZoneWindows(
            zoneId: DeliveryZoneId,
            request: SetZoneWindowsRequest,
        ): Promise<DeliveryZoneAdmin> {
            await transport.request({
                method: 'PUT',
                path: `/catalogue/delivery-zones/${encodeURIComponent(String(zoneId))}/windows`,
                headers: ifMatch(request.lockVersion),
                body: { delivery_window_ids: request.windowIds.map((id) => String(id)) },
            });
            return reads.getZone(zoneId);
        },

        async createDeliveryWindow(request: CreateDeliveryWindowRequest): Promise<DeliveryWindow> {
            const existing = await transport.request<WireDeliveryWindow[]>({
                method: 'GET',
                path: '/catalogue/delivery-windows',
            });
            const envelope = await transport.requestEnvelope<{
                readonly delivery_window: WireDeliveryWindow;
            }>({
                method: 'POST',
                path: '/catalogue/delivery-windows',
                body: {
                    code: deriveWindowCode(
                        request.label.en,
                        existing.map((row) => row.code),
                    ),
                    ...deliveryWindowWire(request),
                },
            });
            return mapDeliveryWindow(envelope.data.delivery_window);
        },

        async updateDeliveryWindow(
            windowId: DeliveryWindowId,
            request: UpdateDeliveryWindowRequest,
        ): Promise<DeliveryWindow> {
            const envelope = await transport.requestEnvelope<{
                readonly delivery_window: WireDeliveryWindow;
            }>({
                method: 'PATCH',
                path: `/catalogue/delivery-windows/${encodeURIComponent(String(windowId))}`,
                body: deliveryWindowWire(request),
            });
            return mapDeliveryWindow(envelope.data.delivery_window);
        },

        async archiveDeliveryWindow(windowId: DeliveryWindowId): Promise<DeliveryWindow> {
            const envelope = await transport.requestEnvelope<{
                readonly delivery_window: WireDeliveryWindow;
            }>({
                method: 'POST',
                path: `/catalogue/delivery-windows/${encodeURIComponent(String(windowId))}/archive`,
            });
            return mapDeliveryWindow(envelope.data.delivery_window);
        },

        async setMealAvailability(
            mealId: MealId,
            request: SetMealAvailabilityRequest,
        ): Promise<MealAdmin> {
            await transport.request({
                method: 'PUT',
                path: `/catalogue/items/${encodeURIComponent(String(mealId))}/availability`,
                headers: ifMatch(request.lockVersion),
                body: {
                    days: request.days.map((day) => ({
                        date: day.date,
                        is_available: day.isAvailable,
                        remaining: day.remaining,
                        order_cut_off_at: day.orderCutOffAt,
                    })),
                },
            });

            return reads.getMeal(mealId);
        },

        async previewRecipeRollup(draft: RecipeRollupDraft): Promise<RecipeRollupPreview> {
            const lines = await Promise.all(
                draft.lines.map(async (line) => {
                    const unitId = await units.resolve(transport, line.unit);
                    return {
                        ingredient_id: String(line.ingredientId),
                        quantity: line.quantity,
                        ...(unitId === null ? {} : { unit_id: unitId }),
                    };
                }),
            );

            // Resolved the same way a line's unit is, and for the same reason: the contract
            // speaks unit *codes* and the API takes ids, and `units.resolve` is the one cache
            // that maps between them.
            const yieldUnitId =
                draft.yieldUnit === undefined
                    ? null
                    : await units.resolve(transport, draft.yieldUnit);

            const envelope = await transport.requestEnvelope<RecipeRollupPreviewWire>({
                method: 'POST',
                path: '/catalogue/recipes/roll-up-preview',
                body: {
                    recipe_id: draft.recipeId === null ? null : String(draft.recipeId),
                    // Null travels: the server reads it as "nobody has said", and answers with a
                    // null `per_serving` rather than a label computed over an invented count.
                    servings: draft.servings,
                    ...(draft.wastePercent === undefined
                        ? {}
                        : { waste_percent: draft.wastePercent }),
                    ...(draft.yieldQuantity === undefined
                        ? {}
                        : { yield_quantity: draft.yieldQuantity }),
                    ...(yieldUnitId === null ? {} : { yield_unit_id: yieldUnitId }),
                    ...(draft.yieldPieceCount === undefined
                        ? {}
                        : { yield_piece_count: draft.yieldPieceCount }),
                    ...(draft.packagingWastePercent === undefined
                        ? {}
                        : { packaging_waste_percent: draft.packagingWastePercent }),
                    lines,
                    /*
                     * No unit resolution here, unlike the lines above.
                     *
                     * A packaging line's unit is the item's own `default_unit_id` and the server
                     * reads it off the record; the request carries a basis and, for `per_batch`
                     * alone, a typed quantity. The other two bases are computed from the yield and
                     * the item's capacity — by the same `preparePackaging()` a save runs, which is
                     * what makes a preview and a save agree about how many bottles a batch fills.
                     */
                    ...(draft.packaging === undefined
                        ? {}
                        : {
                              packaging: draft.packaging.map((line) => ({
                                  ingredient_id: String(line.ingredientId),
                                  basis: line.basis,
                                  ...(line.quantity === undefined
                                      ? {}
                                      : { quantity: line.quantity }),
                              })),
                          }),
                    ...(draft.packs === undefined
                        ? {}
                        : {
                              packs: draft.packs.map((pack) => ({
                                  key: pack.key,
                                  fill_quantity: pack.fillQuantity,
                                  fill_unit: pack.fillUnit,
                                  components: pack.components.map((component) => ({
                                      ingredient_id: String(component.ingredientId),
                                      quantity: component.quantity,
                                      is_container: component.isContainer,
                                  })),
                              })),
                          }),
                },
            });

            return mapRecipeRollupPreview(envelope.data);
        },

        async setBranchOperating(
            branchId: KitchenBranchId,
            request: SetBranchOperatingRequest,
        ): Promise<BranchOperating> {
            await transport.request({
                method: 'PUT',
                path: '/kitchen/branch-operating',
                body: {
                    days: request.days.map((day) => ({
                        weekday: day.weekday,
                        opens_at: day.opensAt,
                        closes_at: day.closesAt,
                        order_cut_off_at: day.orderCutOffAt,
                    })),
                },
            });

            return reads.getBranchOperating(branchId);
        },
    };
}
