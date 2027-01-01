import type {
    IngredientAssistSuggestion,
    NutritionReferenceSelection,
    AllergenReferenceSelection,
} from '@healthy360/api-client/contracts';
import { NutritionReferencePicker } from '../nutrition-reference-picker.tsx';
import { TYPED_NUTRITION_FIELD_ID } from '../nutrition-typed-fields.tsx';
import type { NutritionDraft } from '../nutrition-typed.ts';
import { typedNutritionOf } from '../nutrition-typed.ts';
import type { NutritionMatch } from '../nutrition-reference-picker.tsx';
import type {
    AllergenClass,
    CostAmount,
    IngredientAdmin,
    LocalisedText,
    ReferenceSeries,
} from '@healthy360/api-client/contracts';
import {
    PACKAGING_CATEGORY_CODE,
    PRODUCT_FAMILY_CATEGORY_CODES,
} from '@healthy360/api-client/contracts';
import {
    AiMark,
    Badge,
    BilingualField,
    Button,
    Callout,
    Cascade,
    Checkbox,
    ConflictDialog,
    ErrorState,
    FormGrid,
    FormSection,
    FormSkeleton,
    Icon,
    Inline,
    InlineChecksButton,
    IssueTrayFrame,
    IssueUnanchored,
    LeaveDialog,
    QuantityInput,
    Select,
    Stack,
    Switch,
    Tag,
    Text,
    TextInputField,
    UnsavedMark,
    useIssueTrayController,
    useToast,
} from '@healthy360/design-system';
import type {
    FormIssueItem,
    IssueCardItem,
    IssueGroup,
    IssuePassedItem,
    IssueTrayContent,
    SelectOption,
    TagTone,
} from '@healthy360/design-system';
import {
    INGREDIENT_DIETS,
    IngredientId,
    RecipeId,
    isIngredientDiet,
} from '@healthy360/domain-types';
import type { IngredientDiet } from '@healthy360/domain-types';
import { isCurrencyCode } from '@healthy360/domain-types';
import type { CurrencyCode } from '@healthy360/domain-types';
import { useFormatter, useLocale } from '@healthy360/i18n';
import type { Formatter } from '@healthy360/i18n';
import { coreNutrientDefinition } from '@healthy360/nutrition';
import type { MeasureUnit } from '@healthy360/nutrition';
import { useRouter } from 'expo-router';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text as RNText, View } from 'react-native';

import { Gate, useCan } from '../../../access/gate.tsx';
import { toFailure } from '../../../data/hooks.ts';
import {
    useAddIngredientBarcodesMutation,
    useItemLatestPurchasesQuery,
    useProcurementReferenceQuery,
    useStockItemsQuery,
} from '../../../data/kitchen-ops-hooks.ts';
import {
    subcategoriesOf,
    topLevelCategories,
    useAllergenClassesQuery,
    useCreateIngredientMutation,
    useForkIngredientMutation,
    useIngredientAssist,
    useIngredientDietAssist,
    useIngredientCategoriesQuery,
    useIngredientPageQuery,
    useIngredientQuery,
    useNextReferenceQuery,
    useRecipeQuery,
    useSaveRecordPhotoMutation,
    useSetIngredientPriceMutation,
    useUpdateIngredientMutation,
} from '../../../data/kitchen-admin-hooks.ts';
import { resolveEntityImage } from '../../../media/entity-image.tsx';
import { isStepOfActiveProcess, useProcessStep } from '../../../navigation/active-process.ts';
import { forgetKeptWork, keepWork } from '../../../navigation/kept-work.ts';
import { pathnameOf, withQuery, withReturnTo } from '../../../navigation/return-to.ts';
import { createSessionDraftStore } from '../../../navigation/session-draft.ts';
import { useReturnTo } from '../../../navigation/use-return-to.ts';
import { returnCrumbLabel } from '../came-from.ts';
import { DerivedPanel } from '../catalogue/derived-panel.tsx';
import type { DerivedFigure } from '../catalogue/derived-panel.tsx';
import { ingredientStockPhotoId } from '../catalogue/ingredient-photo.ts';
import {
    CATALOGUE_MANAGE_PERMISSION,
    CATALOGUE_VIEW_PERMISSION,
    INVENTORY_MANAGE_PERMISSION,
    INVENTORY_VIEW_COSTS_PERMISSION,
    INVENTORY_VIEW_PERMISSION,
} from '../entity-registry.ts';
import { focusField, focusSection } from '../field-focus.ts';
import {
    ADMIN_UNITS,
    UNIT_DIMENSIONS,
    adminUnitsWith,
    amountToInput,
    dietClassificationKey,
    displayName,
    formatMoney,
    humaniseCode,
    marginPercent,
    parseAmount,
    parseQuantity,
    statusKey,
    statusTone,
    unitDimension,
    unitDimensionKey,
    unitKey,
    unitCodeLabel,
    unitShortKey,
    withoutMinus,
} from '../format.ts';
import { ImageSlot } from '../image-slot.tsx';
import { parseIngredientNeeds } from '../ingredient-fix.ts';
import type { IngredientNeed } from '../ingredient-fix.ts';
import { IngredientAssistPanel } from '../ingredient-assist-panel.tsx';
import type { IngredientAssistState } from '../ingredient-assist-panel.tsx';
import { AllergenAnswerPanel, allergenHeadingBadges } from '../allergen-answer-panel.tsx';
import type { AllergenAnswer } from '../allergen-answer.ts';
import { answerComplete, answerMappings, productUsable } from '../allergen-answer.ts';
import { halfSavedNotes } from '../half-saved-notes.ts';
import { IngredientAllergenEditor } from '../ingredient-allergen-editor.tsx';
import { barcodeFailureText } from '../barcode-scan.ts';
import {
    IngredientBarcodesSection,
    PendingIngredientBarcodesSection,
    pendingBarcodeRequests,
} from '../ingredient-barcodes-section.tsx';
import type { PendingIngredientBarcode } from '../ingredient-barcodes-section.tsx';
import { STOCK_GAPS_PATH } from '../consumption-exceptions/stock-gap-fix.ts';
import { useKitchenTrailLeaf } from '../kitchen-ops-shell.tsx';
import { focusFirstRefusal } from '../record-form-opening.tsx';
import { serverFieldErrors } from '../server-field-errors.ts';
import type { ServerFieldTarget } from '../server-field-errors.ts';
import { useOptimisticConcurrency } from '../use-optimistic-concurrency.ts';
import { TvaSupplierSwitch } from '../tva-switch.tsx';
import { useUnsavedGuard } from '../use-unsaved-guard.ts';
import { BackPill } from '../../../ui/back-pill.tsx';

/**
 * `/kitchen/ingredients/{ingredient}` — the record editor, as `Catalogue Forms.dc.html` draws it
 * (`isIngredient` and `isPackaging`).
 *
 * ```
 * New ingredient  DRAFT  ING-307                            [ Cancel ]  [ Save ]
 * ✖ 3 required  [ Designation (EN) ] [ Category ] [ Unit price ]   <- once Save is pressed
 * ───────────────────────────────────────────────────────────────────────────────
 * Description ──────────────────────────────────────────────────────────────────
 *   ┌╌╌╌╌╌╌┐  Item (EN)             Item (AR)
 *   ╎ (+)  ╎  Category              Sub-category
 *   └╌╌╌╌╌╌┘
 * Measurement & cost ────────────────────────────────────────────────────────────
 *   Purchase unit  Stock unit  Items per unit  Unit price
 * Sale ──────────────────────────────────────────────────────────────────────────
 *   ●━━  Available for sale
 *   B2B price  B2C price  Margin on cost
 * Nutrition · 100 g   ⚠ Estimated ──────────────────────────────────────────────
 *   Energy  Protein  Carbohydrate  Fat
 *   Fibre   Sugars   Sodium        Saturates
 * Allergens   ⓘ From database ──────────────────────────────────────────────────
 *   ( Egg ) ( Mustard )
 * ```
 *
 * One page, every section open at once, in the design's order. Sections, not cards: §1.3 retires
 * panel outlines in the Catalogue, so a section is a title, a hairline and its content.
 *
 * ## The half track
 *
 * Fields sit on `FormGrid`'s half track — 132px, two of them and their gap being exactly one 280px
 * field. A unit, a count or a price takes one; a designation, a category or a reference takes two.
 * That is still the no-stretch rule (§2), one size down: a two-character unit in a 280px box was the
 * last stretch left on this form, and the design sets four figures on the row where three fields
 * used to sit.
 *
 * ## Save always answers
 *
 * New food requires a suitable reference and preparation acknowledgement before Save is enabled.
 * Other incomplete fields are explained on pressing Save: the required
 * fields that are still empty say so under themselves, and one banner under the header names each
 * of them, each name taking the reader to its field. Before the first press nothing is flagged — a
 * new record opens with every required field blank, and a page of red before anyone has typed is
 * an accusation rather than help. A value that parses badly (a price of `abc`) is flagged at once,
 * because it is about something the reader has already typed.
 *
 * Every control is `sm` — 28px under the `compact` ladder `KitchenOpsShell` supplies — except Save,
 * the page's one `md`. Those numbers are only real under that provider; there is no second one here.
 *
 * ## Fields this screen used to have and the design does not
 *
 * Kitchen reference, Other names and Notes are gone from the form, and so is Archive. They are still
 * on the record and still writable through the contract — this screen simply stops being where they
 * are edited. Composition (made from) left with them and came back: the owner asked for it on create
 * and edit, under the filing fields.
 *
 * **They are therefore omitted from the write, never sent as empty.** `UpdateIngredientRequest`
 * treats a field it does not receive as untouched and an explicit `null` as a clear, so a form that
 * posted the three blanks it no longer collects would erase three columns on the first save of any
 * record that had them. The reference is still *read* — it opens the meta line, as the design draws
 * it — which is exactly the distinction the request has to preserve.
 *
 * ## Two facts from the design's meta line that nothing can back
 *
 * `used in 14 recipes` has no counterpart on `KitchenAdminRepository` at all, and `last costed` is
 * not `updatedAt` — a record whose name was corrected this morning has not been re-costed since
 * March. Reference and category lead the line as drawn; publication status and the changed line
 * follow, because a draft that looks published is the one mistake this header can prevent.
 *
 * ## Nutrition is read-only — handoff §6.2
 *
 * The per-100 g figures come from the database and only from the database. They were inputs for a
 * while, so a kitchen could copy a supplier's label onto a row it had created; that path is closed.
 * The cards draw what the record holds — an em dash where it holds nothing — and **the save never
 * sends `per100g`**, so a save can neither change the figures nor clear them. That is also why there
 * is no "all seven or none" gate any more: a gate over figures nobody can type could only ever block
 * a record the database stored part-filled, with no way for the reader to clear it.
 *
 * The estimate flag and the source's own sentence stay editable beside the cards. They are a claim
 * *about* the figures, which a kitchen is in a position to make, and the server takes either one on
 * its own.
 *
 * **Except where the figures are a recipe's.** An ingredient a published version *outputs* — a
 * pesto mix — has its facts derived from the formulation that makes it, and the server refuses the
 * flag and the note on it too. That record gets a `Derived from a recipe` badge and no flag or note,
 * and the save sends nothing about nutrition at all.
 *
 * Allergens are the exception, and editable. A recipe cannot publish while one of its ingredients
 * has no determination, so a kitchen that creates an ingredient must be able to record one here —
 * `IngredientAllergenEditor`, one choice per class, saved wholesale through
 * `setIngredientAllergens`. An empty set is confirmed in words and recorded by the server as
 * "assessed, carries nothing". The upgrade-only rule on platform baselines stays the server's. A
 * row this caller cannot write still shows its determination as chips. The quarantine banner
 * stays: an ingredient can still *arrive* in `review_required` from a write made elsewhere.
 *
 * ## One lock version, one save
 *
 * A single write, carrying the lock version read from the query cache at the moment of saving rather
 * than held in state. A write that lands from anywhere else moves the version and the next save here
 * is refused with `resource.conflict`, which is what the conflict dialog exists for. The form
 * rehydrates from the server's answer and skips rehydration while it has unsaved edits, so a save
 * never discards a half-typed name.
 */

/* ------------------------------------------------------------------------------------------------
 * Working copy
 * ---------------------------------------------------------------------------------------------- */

interface DetailsDraft {
    readonly name: LocalisedText;
    /** Read, never edited here — it opens the meta line. Not sent on save; see the note above. */
    readonly reference: string;
    readonly categoryCode: string;
    /** `''` means "filed at the top level" — the contract's `null`. */
    readonly subcategoryCode: string;
    /** `''` means "nothing recorded" — the contract's `null`. */
    readonly composition: string;
    readonly measurementUnit: MeasureUnit;
    /**
     * Set only on a new food record while nobody has chosen the stock unit: `measurementUnit` then
     * holds a placeholder the form never sends, and Save asks for the unit (boards, 2026-12-06).
     */
    readonly unitUnset?: boolean | undefined;
    /** The nutrition figures typed by hand; they stand in for a USDA food while they are here. */
    readonly typedNutrition?: NutritionDraft | null | undefined;
    /** `''` means "no purchase pack recorded" — an honest absence, not a default. */
    readonly purchaseUnit: MeasureUnit | '';
    readonly itemsPerUnit: string;
    /**
     * What one stock unit weighs, in grams. Asked only of a non-mass unit, and `''` clears it —
     * an unweighed litre is a real state the roll-up names rather than guesses at.
     */
    readonly gramsPerUnit: string;
    /** The three prices as typed. Parsed on save; `''` clears. */
    readonly unitPrice: string;
    readonly b2bPrice: string;
    readonly b2cPrice: string;
    readonly isSellable: boolean;
    /**
     * `boolean`, though the contract's field has three states.
     *
     * A checkbox has two, and there is no third control to draw: "nobody has said" is the state of
     * a row nobody has opened, and this form is somebody opening it. So a save resolves the null —
     * which is exactly what the server does anyway, recording an unflagged set of facts as a
     * declaration.
     */
    readonly nutritionEstimated: boolean;
    readonly nutritionNote: string;
    /** The diets the ingredient fits. `null` = nobody has said, which a save leaves unsaid. */
    readonly diets: readonly IngredientDiet[] | null;
}

/**
 * The per-100 g figures this form draws, in the order the reference document writes them — the
 * seven the recipe roll-up needs, then saturated fat, which the source table has no column for.
 *
 * Both keys are written out rather than assembled from the id. The two vocabularies are not the
 * same list and only look like it: `nutrientId` is the nutrition package's identifier and the
 * catalogue key is a translator-facing name, so `nutrition:nutrients.${id}` is a coincidence that
 * holds for some of these and breaks on the rest — and an interpolated key that does not exist is
 * an English string appearing in Arabic at run time instead of a compile error.
 */
const NUTRITION_FIELDS: readonly {
    readonly id: string;
    readonly labelKey: string;
    readonly unitKey: string;
}[] = [
    {
        id: 'energy',
        labelKey: 'nutrition:nutrients.energy',
        unitKey: 'kitchen:nutritionFacts.unitKcal',
    },
    {
        id: 'protein',
        labelKey: 'nutrition:nutrients.protein',
        unitKey: 'kitchen:nutritionFacts.unitGrams',
    },
    {
        id: 'carbohydrate',
        labelKey: 'nutrition:nutrients.carbohydrate',
        unitKey: 'kitchen:nutritionFacts.unitGrams',
    },
    {
        id: 'fat',
        labelKey: 'nutrition:nutrients.fat',
        unitKey: 'kitchen:nutritionFacts.unitGrams',
    },
    {
        id: 'fibre',
        labelKey: 'nutrition:nutrients.fibre',
        unitKey: 'kitchen:nutritionFacts.unitGrams',
    },
    {
        id: 'sugars',
        labelKey: 'nutrition:nutrients.sugars',
        unitKey: 'kitchen:nutritionFacts.unitGrams',
    },
    {
        id: 'sodium',
        labelKey: 'nutrition:nutrients.sodium',
        unitKey: 'kitchen:nutritionFacts.unitMilligrams',
    },
    {
        id: 'saturated_fat',
        labelKey: 'nutrition:nutrients.saturatedFat',
        unitKey: 'kitchen:nutritionFacts.unitGrams',
    },
];

/** How long the English name rests before the assistant starts by itself. */
const ASSIST_DELAY_MS = 1000;

const EMPTY_DETAILS: DetailsDraft = {
    name: { en: '', ar: '' },
    reference: '',
    categoryCode: '',
    subcategoryCode: '',
    composition: '',
    measurementUnit: 'g',
    purchaseUnit: '',
    itemsPerUnit: '',
    gramsPerUnit: '',
    unitPrice: '',
    b2bPrice: '',
    b2cPrice: '',
    isSellable: false,
    nutritionEstimated: false,
    nutritionNote: '',
    diets: null,
};

/**
 * The unit price as its field shows it. Blank when it was bought in a unit the stock unit does not
 * convert to: the field asks for a figure of its own, and the hint says what was paid.
 */
function priceToInput(ingredient: IngredientAdmin): string {
    return ingredient.unitPriceSource?.perStockUnit === false
        ? ''
        : amountToInput(ingredient.unitPrice);
}

/** Two diet answers are the same answer: both unsaid, or the same set. */
function detailsFrom(ingredient: IngredientAdmin): DetailsDraft {
    return {
        name: ingredient.name,
        reference: ingredient.reference ?? '',
        categoryCode: ingredient.categoryCode,
        subcategoryCode: ingredient.subcategoryCode ?? '',
        composition: ingredient.composition ?? '',
        measurementUnit: ingredient.measurementUnit,
        purchaseUnit: ingredient.purchaseUnit ?? '',
        itemsPerUnit: ingredient.itemsPerUnit === null ? '' : String(ingredient.itemsPerUnit),
        gramsPerUnit: ingredient.gramsPerUnit === null ? '' : String(ingredient.gramsPerUnit),
        unitPrice: priceToInput(ingredient),
        b2bPrice: amountToInput(ingredient.b2bPrice),
        b2cPrice: amountToInput(ingredient.b2cPrice),
        isSellable: ingredient.isSellable,
        // `?? false`: the row's null is "nobody has said", and an unticked box is what that looks
        // like. Saving resolves it, which is the same answer the server reaches on its own.
        nutritionEstimated: ingredient.nutritionEstimated ?? false,
        nutritionNote: ingredient.nutritionNote ?? '',
        diets: ingredient.dietsAssessed
            ? ingredient.dietClassifications.filter(isIngredientDiet)
            : null,
    };
}

/**
 * Packaging's three: **pack price, waste, holds** — `purchasePrice`, `wastePercent` and
 * `capacity` on `IngredientAdmin`.
 *
 * Drawn and editable for a long time while nothing sent them, so a save threw all three away
 * (HA-30). They are written now, on create and on edit, and only for packaging: food never draws
 * them, so a food save leaves the columns alone. Editing one marks the record dirty like any field.
 */
interface PackagingDraft {
    readonly packPrice: string;
    readonly wastePercent: string;
    readonly capacity: string;
    readonly capacityUnit: MeasureUnit;
}

const EMPTY_PACKAGING: PackagingDraft = {
    packPrice: '',
    wastePercent: '',
    capacity: '',
    capacityUnit: 'l',
};

/**
 * The form's unsaved work, kept for the tab while there is any — so leaving by the sidebar, the
 * page search or a crumb keeps it, and opening the ingredient again puts it back. Only over the
 * record version it was typed against (`serverKey`): a record somebody has moved on since is shown
 * as it now is. The photo and the allergen grid are not carried; while either is unsaved, leaving
 * asks first. Two hours, as the recipe's draft.
 */
interface IngredientDraft {
    readonly serverKey: string;
    readonly details: DetailsDraft;
    readonly packaging: PackagingDraft;
}

const ingredientDrafts = createSessionDraftStore<IngredientDraft>({
    namespace: 'ingredientEditor',
    maxAgeMs: 2 * 60 * 60 * 1000,
    parse: (raw) => {
        if (typeof raw !== 'object' || raw === null) return null;
        const value = raw as Partial<IngredientDraft>;
        return typeof value.serverKey === 'string' &&
            typeof value.details === 'object' &&
            value.details !== null &&
            typeof value.packaging === 'object' &&
            value.packaging !== null
            ? (value as IngredientDraft)
            : null;
    },
});

function packagingFrom(ingredient: IngredientAdmin): PackagingDraft {
    return {
        packPrice: amountToInput(ingredient.purchasePrice),
        wastePercent: ingredient.wastePercent === null ? '' : String(ingredient.wastePercent),
        capacity: ingredient.capacity === null ? '' : String(ingredient.capacity.quantity),
        capacityUnit: ingredient.capacity?.unit ?? 'l',
    };
}

/**
 * Above this, a packaging loss is flagged — the design's `Above 10%`. A warning and not a refusal:
 * a film that tears on the sealer really can lose a fifth, and saying so is the record doing its job.
 */
const WASTE_WARNING_PERCENT = 10;

/**
 * Where a recipe's "fix allergens / nutrition" lands: the line at the top of that section saying
 * what to do. The two have no single field — a determination is fourteen choices, a reference is a
 * search — so the reader is taken to the section, and the line is what they read first.
 */
const NEED_TARGET = {
    allergens: 'kitchen-ingredient-need-allergens',
    nutrition: 'kitchen-ingredient-need-nutrition',
} as const;

/** The sections a tray card lights when its problem is the whole section — see `focusSection`. */
const SECTION_ID = {
    allergens: 'kitchen-ingredient-allergens',
    nutrition: 'kitchen-ingredient-nutrition',
} as const;

/**
 * Where a card's Fix lands: a section that is the problem is lit as a whole; anything else is a
 * field, focused and lit.
 */
function goToTarget(targetId: string): void {
    if (targetId === NEED_TARGET.allergens) focusSection(SECTION_ID.allergens);
    else if (targetId === NEED_TARGET.nutrition) focusSection(SECTION_ID.nutrition);
    else focusField(targetId);
}

/**
 * A typed positive figure, or null for blank and for anything that is not one.
 *
 * Both of this form's bare numeric fields — items per pack, grams per unit — answer `null` to the
 * same three cases (blank, unparseable, not positive), and both contracts read `null` as "clear
 * it". One function rather than two identical ones.
 */
function positiveNumberOf(raw: string): number | null {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * The eight tiles the nutrition section draws, from the record — in the order of the table above.
 *
 * A figure the record has not got comes back `null` and the panel draws an em dash in its place.
 * The row does not collapse to a sentence: see `DerivedPanel` for why an absent figure is still a
 * tile, and why it is never a zero. The unit is the bare unit — `kcal`, `g` — because the section
 * title already says `· 100 g`, and repeating the basis on eight tiles is eight times the same
 * words.
 */
function nutrientFigures(
    amounts: readonly { readonly nutrientId: string; readonly value: number }[] | null,
    t: TFunction,
    formatter: Formatter,
): readonly DerivedFigure[] {
    return NUTRITION_FIELDS.flatMap((field) => {
        const definition = coreNutrientDefinition(field.id);
        if (definition === null) return [];

        const amount = amounts?.find((entry) => entry.nutrientId === field.id) ?? null;

        return [
            {
                key: field.id,
                label: t(field.labelKey),
                value:
                    amount === null
                        ? null
                        : formatter.formatNumber(amount.value, {
                              minimumFractionDigits: definition.precision,
                              maximumFractionDigits: definition.precision,
                          }),
                unit: t(field.unitKey),
            },
        ];
    });
}

/* ------------------------------------------------------------------------------------------------
 * Screen
 * ---------------------------------------------------------------------------------------------- */

/**
 * What differs between the two records this editor writes.
 *
 * A packaging row *is* an ingredient — same table, same contract, same lifecycle — filed under the
 * packaging branch and numbered in its own series. That is the whole difference, so it is four
 * fields rather than a second screen: the alternative was a copy of 1,100 lines that would drift
 * from this one the first time either changed.
 *
 * The same shape `ProductsScreen` already uses for Sauces and Dressings, and for the same reason.
 */
export interface IngredientEditFamily {
    /**
     * The series the server issues a next number in, or `null` where nothing issues one.
     *
     * Drives the Id preview only. The number the record actually takes is the server's, which picks
     * the series from the category — a row filed under packaging joins `PKG-`, anything else `ING-`
     * — so this has to name the same series for the preview to match the saved handle.
     */
    readonly series: ReferenceSeries | null;
    /** Where Back and a successful create land. */
    readonly listRoute: string;
    /** The category this record is filed under, preset on a new one. */
    readonly categoryCode: string;
    /** Title on the create form. */
    readonly createTitleKey: string;
    /**
     * Whether this family's records are food, which decides two whole sections.
     *
     * **Sale** asks whether a raw material is sold as-is outside recipes. A bin liner is not: a
     * disposable a kitchen actually sells over the counter is a resale product with its own record,
     * its own packs and its own routes to market, and answering the question here would put a
     * second, weaker answer beside that one.
     *
     * **Composition & allergens** resolves nutrients and allergen classes from the reference food
     * database. Packaging has no entry there and never will, so the panel drew four em dashes and a
     * sentence explaining that it could not fill them — furniture, on the record where it is most
     * obviously furniture.
     *
     * Hidden, not cleared: `isSellable` and `per100g` stay on the contract and keep whatever the
     * record already holds, so nothing is destroyed by a family that declines to draw them.
     */
    readonly food: boolean;
}

export const INGREDIENT_FAMILY: IngredientEditFamily = {
    series: 'ING-',
    listRoute: '/kitchen/ingredients',
    categoryCode: '',
    createTitleKey: 'kitchen:editor.createTitle',
    food: true,
};

export const PACKAGING_FAMILY: IngredientEditFamily = {
    series: 'PKG-',
    listRoute: '/kitchen/packaging',
    categoryCode: PACKAGING_CATEGORY_CODE,
    createTitleKey: 'kitchen:packaging.createTitle',
    food: false,
};

export interface IngredientEditScreenProps {
    /** The route parameter. `'new'` opens the create form; anything else is an identifier. */
    readonly ingredient: string | undefined;
    /** Defaults to the ingredient family, which is every existing caller. */
    readonly family?: IngredientEditFamily | undefined;
    /**
     * `?returnTo=` — the page that sent the reader here to fix something, as written: a recipe, on
     * the tab its raw material is on. Cancel and a successful Save go back to it.
     */
    readonly returnTo?: string | undefined;
    /** `?needs=` — what that page needs fixed here (`ingredient-fix.ts`), as the route reads it. */
    readonly needs?: string | undefined;
}

export function IngredientEditScreen({
    ingredient,
    family,
    returnTo,
    needs,
}: IngredientEditScreenProps) {
    return (
        <Gate
            area="kitchen"
            requirement={{ allOf: [CATALOGUE_VIEW_PERMISSION] }}
            testID="kitchen-ingredient-editor"
        >
            <IngredientEditor
                ingredient={ingredient}
                family={family}
                returnTo={returnTo}
                needs={needs}
            />
        </Gate>
    );
}

function IngredientEditor({
    ingredient,
    family = INGREDIENT_FAMILY,
    returnTo,
    needs: neededRaw,
}: IngredientEditScreenProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const { locale } = useLocale();
    const formatter = useFormatter();
    const toast = useToast();
    // The page's issue tray; a Save that cannot go through asks it to explain why (`explain`).
    const issueTray = useIssueTrayController();
    const { explain: explainBlocked } = issueTray;
    const canManage = useCan(CATALOGUE_MANAGE_PERMISSION);

    const isCreating = ingredient === undefined || ingredient === 'new';
    const parsed = isCreating ? null : IngredientId.safeParse(ingredient);

    const record = useIngredientQuery(parsed);
    const classes = useAllergenClassesQuery();
    const categories = useIngredientCategoriesQuery();

    /**
     * One page of the catalogue, read for the one thing this record cannot answer about itself and
     * no resource declares: what currency the kitchen prices in. See {@link currency}.
     *
     * It used to carry the category hierarchy too, observed from the `categoryCode` /
     * `subcategoryCode` pairs on the page. That is now a real read — `useIngredientCategoriesQuery`
     * — and the derivation is gone with it.
     */
    const catalogue = useIngredientPageQuery(undefined, 1);
    /*
     * The handle this record is about to take — `ING-307` — read from the same scan the create
     * performs. Only while creating; a saved row has one of its own. It is a preview and not a
     * reservation, so two forms open at once are both shown it and the second save lands at 308.
     *
     * Disabled outright for a family the server issues no numbers for (see `series` above). The
     * prefix still has to be a real member of the union for the query key to type, so it falls back
     * to `ING-` — which is never fetched, because `enabled` is false in exactly that case.
     */
    const nextReference = useNextReferenceQuery(
        family.series ?? 'ING-',
        isCreating && family.series !== null,
    );

    const create = useCreateIngredientMutation();
    const update = useUpdateIngredientMutation();
    const fork = useForkIngredientMutation();
    const photoSave = useSaveRecordPhotoMutation();
    const priceSave = useSetIngredientPriceMutation();
    /*
     * "This ingredient has no allergens", ticked on the new-ingredient form. The empty set needs the
     * record's id and version, so it is written right after the record is created — the same write
     * as the edit page's "Confirm no allergens". A chosen allergen suggestion says otherwise, so
     * the box goes while one is chosen and counts only without one.
     */
    const [allergenAnswer, setAllergenAnswer] = useState<AllergenAnswer | null>(null);
    /*
     * What the create could not finish, read once as the saved page opens (see `halfSavedNotes`).
     * It stays as a strip until its parts are dealt with or the record is saved again.
     */
    const [halfSavedNote, setHalfSavedNote] = useState(() => {
        if (parsed === null) return null;
        const note = halfSavedNotes.read(String(parsed));
        halfSavedNotes.clear(String(parsed));
        return note;
    });
    /** Barcodes entered on the new form: they wait here and are written by the first save. */
    const [pendingBarcodes, setPendingBarcodes] = useState<readonly PendingIngredientBarcode[]>([]);
    const barcodeAdd = useAddIngredientBarcodesMutation();

    /*
     * Leaving keeps the form's work as a draft — see `ingredientDrafts` — so the guard offers
     * "Keep for later" unless the photo or the allergen grid is unsaved, which no draft carries.
     * Kept, the record is listed in the kept work (`kept-work.ts`); discarded, its draft goes.
     * Both read what they need when chosen, through `keptRef`, filled further down.
     */
    const draftKeepable = useRef(true);
    const keptRef = useRef<{ keep: () => void; discard: () => void } | null>(null);
    const guard = useUnsavedGuard({
        message: t('kitchen:unsaved.browserPrompt'),
        keepsDraft: () => draftKeepable.current,
        onKeep: () => keptRef.current?.keep(),
        onDiscard: () => keptRef.current?.discard(),
    });
    /*
     * Cancel and the not-found page's way out go back a step, the way the browser's arrow does —
     * to the list as it was left, its filter and page included — and only fall back to opening the
     * list afresh when there is nothing behind this page (a deep link, a refresh). Sent here from a
     * recipe to fix something, they go back to that recipe instead, and so does a successful Save.
     */
    const back = useReturnTo(returnTo, family.listRoute);
    // Sent here from a process — a recipe fixing a stock gap — this page is the step to come back
    // to: its own address, with what it was asked to fix and the way back.
    useProcessStep(
        isCreating
            ? null
            : withReturnTo(
                  withQuery(`${family.listRoute}/${String(ingredient)}`, {
                      needs: neededRaw === undefined || neededRaw === '' ? null : neededRaw,
                  }),
                  back.returnTo,
              ),
        back.returnTo,
    );
    const needs = useMemo(() => parseIngredientNeeds(neededRaw), [neededRaw]);
    /*
     * The recipe a fix was sent from, by name, so the way back says where it goes. Read from the
     * cache the recipe page filled; a member who may not read recipes gets the plain label.
     */
    const returnRecipeId = useMemo(() => {
        const match = /^\/kitchen\/recipes\/([^/?#]+)/.exec(back.returnTo ?? '');
        return match === null ? null : RecipeId.safeParse(match[1]);
    }, [back.returnTo]);
    const returnRecipe = useRecipeQuery(returnRecipeId);
    const returnName =
        returnRecipe.data === undefined ? null : displayName(returnRecipe.data.name, locale).value;
    const returnLabel = useMemo(
        () => returnCrumbLabel(back.returnTo, t, returnName),
        [back.returnTo, t, returnName],
    );

    /** Whether Save has been pressed — what lets an empty required field call itself out. */
    const [attempted, setAttempted] = useState(false);
    const [packaging, setPackaging] = useState<PackagingDraft>(EMPTY_PACKAGING);
    /*
     * The photo slot, whether its stock picture is off, the record state they were last filled from
     * (`undefined` until the record arrives), and whether they have been changed since. Rehydrated
     * on their own key rather than the lock version: the photo endpoint moves the link and not the
     * version, and a slot reset by the record's own save answer would flash the old photo until the
     * re-read arrives.
     */
    const [photo, setPhoto] = useState<string | null>(null);
    const [stockHidden, setStockHidden] = useState(false);
    const [photoKey, setPhotoKey] = useState<string | undefined>(undefined);
    const [photoDirty, setPhotoDirty] = useState(false);

    /*
     * A new record opens already filed where the list that launched it looks.
     *
     * The packaging list asks the server for one branch by name, so a packaging record saved with
     * an empty category is written successfully and then does not appear on the page that created
     * it — which reads as a save that silently failed. Presetting it is the difference between a
     * form that knows where it came from and one that makes the reader guess.
     *
     * The ingredient family presets nothing, because there is no single branch it belongs to.
     */
    const [details, setDetails] = useState<DetailsDraft>(
        family.categoryCode === ''
            ? family.food && isCreating
                ? { ...EMPTY_DETAILS, unitUnset: true }
                : EMPTY_DETAILS
            : {
                  ...EMPTY_DETAILS,
                  categoryCode: family.categoryCode,
                  // Grams is not on the packaging list; a counted item is the common case.
                  ...(family.food ? {} : { measurementUnit: 'piece' }),
              },
    );
    const [detailsKey, setDetailsKey] = useState<string | null>(null);
    const [detailsDirty, setDetailsDirty] = useState(false);
    /** The unit price is the kitchen's own figure, saved apart from the record it stands on. */
    const [priceDirty, setPriceDirty] = useState(false);
    const [priceShown, setPriceShown] = useState<string | undefined>(undefined);
    /*
     * The USDA food and the allergen answer. The search applies its best match by itself and the
     * match is the answer — no tick to confirm it (boards, 2026-12-06) — so both are sent as
     * confirmed. A rename keeps them; the next assistant run replaces only what it applied itself.
     */
    const [nutritionMatch, setNutritionMatch] = useState<NutritionMatch | null>(null);
    const allergenReference: AllergenReferenceSelection | undefined =
        allergenAnswer?.kind === 'product'
            ? { candidate: allergenAnswer.candidate, confirmed: true }
            : undefined;
    const typedNutrition = details.typedNutrition ?? null;
    const nutritionTyped = typedNutritionOf(typedNutrition) ?? undefined;
    const nutritionReference: NutritionReferenceSelection | undefined =
        nutritionMatch === null || typedNutrition !== null
            ? undefined
            : {
                  ref: nutritionMatch.candidate.ref,
                  sourceHash: nutritionMatch.candidate.source_hash,
                  confirmed: true,
              };

    /*
     * The ingredient assistant (new food records only), run when the English name loses focus.
     *
     * Only the latest request may apply — a sequence number, because two reruns for the same name
     * can resolve out of order and comparing names cannot tell them apart. Even the latest applies
     * a field only while that field is still the assistant's to fill: Arabic into an empty box,
     * the category pair into an empty pair, a nutrition match where none is chosen. Nothing the
     * cook typed or picked is ever replaced.
     */
    const assist = useIngredientAssist();
    const dietAssist = useIngredientDietAssist();
    const assistSequence = useRef(0);
    const assistedName = useRef<string | null>(null);
    /** The name the assistant could not answer for: the two searches run by themselves for it. */
    const [assistFailedFor, setAssistFailedFor] = useState<string | null>(null);
    /** Stop pressed: the answer still on its way is dropped. */
    const [assistStopped, setAssistStopped] = useState(false);
    const latestDetails = useRef(details);
    useEffect(() => {
        latestDetails.current = details;
    });
    const [assisted, setAssisted] = useState<{
        readonly name: string;
        readonly result: IngredientAssistSuggestion;
    } | null>(null);
    /** What the assistant wrote into the Arabic box; the badge holds while the box still says it. */
    const [arabicFromAi, setArabicFromAi] = useState<string | null>(null);
    /**
     * What the assistant last wrote, read at response time. A field still holding exactly that is
     * the assistant's own answer for an earlier name, not the cook's, so the next answer replaces
     * it — otherwise a rename from Cilantro to Chickpeas kept "كزبرة" and the herb category.
     */
    const aiFilled = useRef<{
        arabic: string | null;
        pair: { readonly categoryCode: string; readonly subcategoryCode: string } | null;
        unit: MeasureUnit | null;
        grams: string | null;
        diets: readonly IngredientDiet[] | null;
    }>({ arabic: null, pair: null, unit: null, grams: null, diets: null });
    /** The category pair the assistant wrote; the marks hold while the fields still say it. */
    const [pairFromAi, setPairFromAi] = useState<{
        readonly categoryCode: string;
        readonly subcategoryCode: string;
    } | null>(null);
    /** The unit and the mass of one litre or piece the assistant wrote; markers hold while unchanged. */
    const [unitFromAi, setUnitFromAi] = useState<MeasureUnit | null>(null);
    const [, setGramsFromAi] = useState<string | null>(null);
    const assistForName =
        assisted !== null && assisted.name === details.name.en.trim() ? assisted.result : undefined;
    /*
     * A name already in use: the kitchen's own row blocks Save; a shared-library row says to take
     * that one instead. Found without AI, so it holds with AI down too.
     */
    const existingMatch = assistForName?.existingMatches[0];
    const existingRecord = useIngredientQuery(existingMatch?.id ?? null);
    const existingReference =
        existingRecord.data?.reference ??
        (existingMatch === undefined ? '' : displayName(existingMatch.name, locale).value);
    const isPackaging = details.categoryCode.startsWith('packaging-disposables');
    /*
     * No food is saved without its nutrition and its allergens (2026-12-28). A record saved before
     * that rule is asked for them the next time it is edited; one a recipe makes takes both from
     * the recipe, so it is never asked.
     */
    const factsAsked =
        family.food &&
        !isPackaging &&
        (record.data?.producedByRecipe ?? null) === null &&
        (record.data?.nutritionDerivedFromVersionId ?? null) === null;
    const nutritionMissing =
        factsAsked &&
        nutritionReference === undefined &&
        nutritionTyped === undefined &&
        (isCreating ||
            typedNutrition !== null ||
            (record.data?.categoryCode.startsWith('packaging-disposables') ?? false) ||
            (record.data !== undefined && (record.data.per100g?.amounts.length ?? 0) === 0));
    const allergensMissing =
        factsAsked &&
        (isCreating
            ? !answerComplete(allergenAnswer)
            : record.data !== undefined &&
              record.data.allergens.length === 0 &&
              record.data.allergensAssessedClear !== true);
    const stockUnitMissing = family.food && isCreating && details.unitUnset === true;

    const data = record.data;

    /*
     * The unit price is what recipes cost with today: typed here, or bought. The last purchase is
     * read beside it only to name the delivery a bought price came from. The stock item is the
     * link: a purchase is recorded against the shelf, and the shelf names the ingredient it holds.
     */
    const canViewCosts = useCan(INVENTORY_VIEW_COSTS_PERMISSION);
    const stockItems = useStockItemsQuery(family.food && !isCreating && canViewCosts);
    const stockItemId = useMemo(() => {
        if (parsed === null) return null;
        const shelf = stockItems.data?.find(
            (item) => item.ingredientId !== null && String(item.ingredientId) === String(parsed),
        );
        return shelf === undefined ? null : shelf.id;
    }, [stockItems.data, parsed]);
    const latestPurchaseIds = useMemo(
        () => (stockItemId === null ? [] : [stockItemId]),
        [stockItemId],
    );
    const latestPurchases = useItemLatestPurchasesQuery(latestPurchaseIds, canViewCosts);
    const latestPurchase = latestPurchases.data?.[0] ?? null;
    /*
     * "No price yet" is fixed by typing one here, or by posting what was bought: the receipt form, opened on this ingredient, which goes back to the recipe that asked once it is
     * posted — or to this page, sent here some other way. Only for someone who may post one.
     */
    const canPostReceipt = useCan(INVENTORY_MANAGE_PERMISSION);
    const recordDeliveryHref =
        isCreating || parsed === null
            ? null
            : withReturnTo(
                  withQuery('/kitchen/procurement/new', { ingredient: String(parsed) }),
                  back.returnTo ?? `${family.listRoute}/${String(parsed)}`,
              );

    /**
     * Whether this record is in the stored quarantine — read from the record, not remembered.
     *
     * It stays derived now that this screen no longer writes the mapping that used to produce it: an
     * ingredient can arrive quarantined from a write made anywhere else, and the K1.8 review queue
     * deep-links straight here. Remembering it in state would show no banner at all on the one path
     * that most needs one.
     */
    const quarantined = data?.meta.status === 'review_required';
    /**
     * The version the write is based on, read from the cache at save time rather than held in state.
     * A mutation writes its answer into the detail entry, so this is always the newest version this
     * client has seen — and a version somebody *else* moved is exactly what produces the conflict
     * the dialog exists for.
     */
    const serverKey =
        data === undefined ? null : `${String(data.id)}:${String(data.meta.lockVersion)}`;

    /*
     * Adjusting state during render is React's sanctioned answer to "derive from new props": an
     * effect would render one frame with the previous record's values still in the form. On the
     * first arrival, a draft kept from an earlier visit to this same version is put back instead.
     */
    const draftKey = isCreating
        ? `new:${family.listRoute}`
        : parsed === null
          ? null
          : String(parsed);
    // A record not created yet has no version to match; its draft is the create form's.
    const draftServerKey = isCreating ? 'new' : serverKey;
    const keptKind = family.food ? 'ingredient' : 'packaging';
    const [draftChecked, setDraftChecked] = useState(false);
    const [draftRestored, setDraftRestored] = useState(false);
    if (isCreating && !draftChecked && draftKey !== null) {
        setDraftChecked(true);
        const kept = ingredientDrafts.read(draftKey);
        if (kept !== null && kept.serverKey === 'new') {
            setDetails(kept.details);
            setPackaging(kept.packaging);
            setDetailsDirty(true);
            setDraftRestored(true);
        }
    }
    if (data !== undefined && serverKey !== detailsKey && !detailsDirty && !priceDirty) {
        setDetailsKey(serverKey);
        const kept = draftChecked || draftKey === null ? null : ingredientDrafts.read(draftKey);
        if (kept !== null && kept.serverKey === serverKey) {
            setDetails(kept.details);
            setPackaging(kept.packaging);
            setDetailsDirty(true);
            setDraftRestored(true);
        } else {
            setDetails(detailsFrom(data));
            setPackaging(packagingFrom(data));
        }
        if (!draftChecked) setDraftChecked(true);
    }
    /*
     * The price moves without the record: a delivery posted elsewhere, or the re-read after its own
     * save. So it follows the served figure by itself, unless the reader is typing one.
     */
    const savedPrice = data === undefined ? undefined : priceToInput(data);
    if (savedPrice !== undefined && savedPrice !== priceShown && !priceDirty) {
        setPriceShown(savedPrice);
        if (!draftRestored) setDetails((previous) => ({ ...previous, unitPrice: savedPrice }));
    }
    const savedPhotoKey =
        data === undefined ? undefined : `${data.photoUrl ?? ''}|${String(data.stockPhotoHidden)}`;
    if (data !== undefined && savedPhotoKey !== photoKey && !photoDirty) {
        setPhotoKey(savedPhotoKey);
        setPhoto(data.photoUrl ?? null);
        setStockHidden(data.stockPhotoHidden ?? false);
    }

    /*
     * The stock picture the list draws for this row when it has no upload: the slot shows it too,
     * so the reader sees the picture the row really has — and can replace it or take it off. A copy
     * of a platform row keeps its parent's slug and so its picture, whatever it is renamed to; this
     * is how a renamed copy of Peach showed a peach nobody chose. A new record has no slug yet.
     */
    const stockPhotoOf = (hidden: boolean) =>
        data === undefined
            ? null
            : resolveEntityImage(
                  ingredientStockPhotoId({ slug: data.slug, stockPhotoHidden: hidden }),
                  'card',
              );
    const stockPhoto = stockPhotoOf(stockHidden);
    const hasStockPhoto = stockPhotoOf(false) !== null;
    const savedStockHidden = data?.stockPhotoHidden ?? false;

    const title = isCreating
        ? t(family.createTitleKey)
        : displayName(details.name, locale).value || t('kitchen:editor.editTitle');

    /*
     * The trail's last crumb, which is what makes `Ingredients` above it a link rather than the
     * current page — `Breadcrumbs` strips the press from the final item, so before this the one step
     * a reader wanted from a record was the one step the trail refused to take.
     *
     * The create form names itself too (`Kitchen workspace › Ingredients › New ingredient`): it has
     * no record to read a name from, but it is still a page below the list and still needs the way
     * back. Only a record that has not loaded yet leaves the leaf off, because there is nothing
     * truthful to put in it for the frame or two before it arrives.
     */
    /**
     * Cancel, and the way back to where the reader came from: a leave without saving, which asks
     * like any other. The draft is not cleared here — this runs after "Keep for later" too, and
     * clearing it then left a kept card that opened an empty form. "Discard" clears it through
     * `keptRef`, and a form with nothing unsaved holds no draft.
     */
    const leaveWithoutKeeping = (go: () => void) => guard.intercept(go);

    // Sent from a recipe, the crumb above is that recipe, by name, and takes the reader back to it.
    useKitchenTrailLeaf(
        isCreating || data !== undefined ? title : null,
        back.returnTo === null
            ? undefined
            : () => {
                  leaveWithoutKeeping(back.leave);
              },
        returnLabel ?? undefined,
    );

    const markDetailsDirty = () => {
        setDetailsDirty(true);
        guard.markDirty();
    };

    // Once per arrival: the kept draft is read above, cleared here, and said once.
    const draftAnnounced = useRef(false);
    useEffect(() => {
        if (!draftChecked || draftAnnounced.current) return;
        draftAnnounced.current = true;
        if (draftKey !== null) ingredientDrafts.clear(draftKey);
        if (!draftRestored) return;
        guard.markDirty();
        toast.show({
            testID: 'kitchen-ingredient-draft-restored-toast',
            tone: 'info',
            message: t('kitchen:editor.draftRestoredToast'),
        });
    }, [draftChecked, draftRestored, draftKey, guard, toast, t]);

    // Kept while anything in the form is unsaved; gone once it is saved or deliberately discarded.
    useEffect(() => {
        if (draftKey === null || draftServerKey === null || !draftAnnounced.current) return;
        if (detailsDirty) {
            ingredientDrafts.write(draftKey, { serverKey: draftServerKey, details, packaging });
        } else {
            if (ingredientDrafts.read(draftKey) !== null) ingredientDrafts.clear(draftKey);
            forgetKeptWork(keptKind, draftKey);
        }
    }, [draftKey, draftServerKey, keptKind, details, packaging, detailsDirty, draftChecked]);

    /*
     * Where Continue brings the reader back to, and what the kept work calls it: the create form
     * by its title until it has a name.
     */
    const selfHref = withReturnTo(
        withQuery(`${family.listRoute}/${isCreating ? 'new' : String(parsed)}`, {
            needs: neededRaw === undefined || neededRaw === '' ? null : neededRaw,
        }),
        back.returnTo,
    );
    const keptName = displayName(details.name, locale).value;
    useEffect(() => {
        keptRef.current = {
            keep: () => {
                if (draftKey === null || isStepOfActiveProcess(pathnameOf(selfHref))) return;
                keepWork({
                    kind: keptKind,
                    subject: keptName === '' ? null : keptName,
                    href: selfHref,
                    draft: { namespace: 'ingredientEditor', key: draftKey },
                });
            },
            discard: () => {
                if (draftKey === null) return;
                ingredientDrafts.clear(draftKey);
                forgetKeptWork(keptKind, draftKey);
            },
        };
    });

    /*
     * The allergen set has its own Save, and the record's save remounts its editor — so unsaved
     * allergen choices were dropped by the main Save and by leaving the page (HA-39). They now hold
     * the unsaved guard, and the main Save sends the reader to "Save allergens" first.
     */
    const [allergensDirty, setAllergensDirty] = useState(false);
    useEffect(() => {
        draftKeepable.current =
            !photoDirty && !priceDirty && !allergensDirty && pendingBarcodes.length === 0;
    }, [photoDirty, priceDirty, allergensDirty, pendingBarcodes]);
    const allergensWereDirty = useRef(false);
    useEffect(() => {
        // Clean only on the allergens' own true → false, and only when nothing else is unsaved.
        if (allergensDirty) guard.markDirty();
        else if (allergensWereDirty.current && !detailsDirty && !photoDirty && !priceDirty)
            guard.markClean();
        allergensWereDirty.current = allergensDirty;
    }, [allergensDirty, detailsDirty, photoDirty, priceDirty, guard]);

    const settle = (nextDirty: boolean) => {
        setDetailsDirty(nextDirty);
        if (!nextDirty) {
            guard.markClean();
            setNutritionMatch(null);
            setDetails((previous) => ({ ...previous, typedNutrition: null }));
        }
    };

    const reload = useCallback(() => {
        setNutritionMatch(null);
        setDetailsDirty(false);
        setDetailsKey(null);
        setPhotoDirty(false);
        setPhotoKey(undefined);
        setPriceDirty(false);
        setPriceShown(undefined);
        guard.markClean();
        void record.refetch();
    }, [guard, record]);

    const concurrency = useOptimisticConcurrency({ onReload: reload });

    /* ── what a recipe sent the reader here to fix ───────────────────────────────────────────── */

    /*
     * Each thing `?needs=` asks for, as this page answers it: the section it is in, the element to
     * take the reader to, what to do in one short line, and whether the saved record has done it
     * yet — read from the record, so the list ticks itself off as each save lands. Allergens and
     * nutrition are food's alone; a box is only ever asked about its unit or its price.
     */
    const savedAllergens = data?.allergens ?? [];
    const needItems: readonly {
        readonly key: IngredientNeed;
        readonly section: string;
        readonly message: string;
        readonly targetId: string;
        readonly resolved: boolean;
    }[] = needs
        .filter((need) => family.food || need === 'unit' || need === 'price')
        .map((need) => {
            switch (need) {
                case 'allergens':
                    return {
                        key: need,
                        section: t('kitchen:forms.allergensTitle'),
                        message: t('kitchen:ingredientFix.allergens'),
                        targetId: NEED_TARGET.allergens,
                        resolved:
                            data !== undefined &&
                            !quarantined &&
                            !allergensDirty &&
                            (savedAllergens.length > 0 || data.allergensAssessedClear === true),
                    };
                case 'nutrition':
                    return {
                        key: need,
                        section: t('kitchen:forms.nutritionTitle'),
                        message: t('kitchen:ingredientFix.nutrition'),
                        targetId: NEED_TARGET.nutrition,
                        resolved:
                            data !== undefined &&
                            data.pendingNutrition == null &&
                            data.per100g != null,
                    };
                case 'unit':
                    return {
                        key: need,
                        section: t(
                            family.food
                                ? 'kitchen:editor.sectionMeasurement'
                                : 'kitchen:forms.pack',
                        ),
                        message: t('kitchen:ingredientFix.unit', {
                            unit: t(unitShortKey(details.measurementUnit)),
                        }),
                        targetId:
                            unitDimension(details.measurementUnit) === 'mass'
                                ? 'kitchen-ingredient-unit'
                                : 'kitchen-ingredient-grams-per-unit',
                        resolved:
                            data !== undefined &&
                            (unitDimension(data.measurementUnit) === 'mass' ||
                                data.gramsPerUnit !== null),
                    };
                case 'price':
                    return family.food
                        ? {
                              key: need,
                              section: t('kitchen:editor.sectionMeasurement'),
                              message: t('kitchen:ingredientFix.priceFood'),
                              targetId: 'kitchen-ingredient-unit-price',
                              resolved: data !== undefined && data.unitPrice !== null,
                          }
                        : {
                              key: need,
                              section: t('kitchen:forms.cost'),
                              message: t('kitchen:ingredientFix.pricePack'),
                              targetId: 'kitchen-ingredient-pack-price',
                              resolved: data?.purchasePrice != null,
                          };
            }
        });
    const openNeed = (key: IngredientNeed) =>
        needItems.find((item) => item.key === key && !item.resolved);
    const needsDone = needItems.length > 0 && needItems.every((item) => item.resolved);

    /*
     * Back to the recipe once a save has done what it was sent here for — by this page's Save, or
     * by the moment the last thing asked for is done (allergens have a Save of their own, and a
     * reader who has just pressed it should not have to find a second button). Once: a ref, so the
     * re-read that follows a save never sends the reader back twice.
     */
    const returned = useRef(false);
    const goBackToRecipe = useCallback(() => {
        if (returned.current) return;
        returned.current = true;
        // Named after where it really goes — a recipe, Stock gaps, Requirements, Review — never
        // "your recipe" for a page that is not one.
        toast.show({
            testID: 'kitchen-ingredient-saved-toast',
            tone: 'success',
            message:
                returnLabel === null
                    ? t('kitchen:editor.savedToast')
                    : t('kitchen:ingredientFix.savedBackNamed', { name: returnLabel }),
        });
        // Back to Stock gaps it says the gap was fixed, which retries it on arrival.
        back.finish(
            back.returnTo !== null && pathnameOf(back.returnTo) === STOCK_GAPS_PATH
                ? { fixed: '1' }
                : undefined,
        );
    }, [back, returnLabel, t, toast]);
    const wasDone = useRef(needsDone);
    useEffect(() => {
        const became = needsDone && !wasDone.current;
        wasDone.current = needsDone;
        if (became && back.returnTo !== null && !guard.isDirty) goBackToRecipe();
    }, [needsDone, back.returnTo, guard.isDirty, goBackToRecipe]);

    /* ── option lists ────────────────────────────────────────────────────────────────────────── */

    const classByCode = useMemo(() => {
        const map = new Map<string, AllergenClass>();
        for (const entry of classes.data ?? []) map.set(String(entry.code), entry);
        return map;
    }, [classes.data]);

    /**
     * Units, annotated by the dimension they belong to.
     *
     * Grouping matters because conversion only happens within a dimension (plan §4.5) — a picker
     * that offered grams and millilitres as one undifferentiated list would invite exactly the
     * choice the schema constraint exists to prevent. `Select` has no option-group API, so the
     * dimension travels in the option description and the list is ordered by it, which reads the
     * same way and needs no new design-system component.
     *
     * ## Kg, L or Pc — the admin's three
     *
     * Food and packaging alike are stocked and bought in kilograms, litres or pieces: the owner's
     * list, shared by every unit picker in the admin (`ADMIN_UNITS`). A litre or a piece of food is
     * weighed through "what one unit weighs", which this form asks for whenever the unit is not a
     * mass, so a recipe naming it can still be labelled. A record saved before, in a pack or a bag,
     * keeps its own unit on the list (`savedUnitOptions`), so opening it never shows a placeholder
     * over a value that is set.
     *
     * `slice` and `portion` are gone from both. They have no `measurement_units` row, so
     * `MeasurementUnitLookup` could not resolve either and the write layer dropped the field
     * without a word — picking "Slices" saved nothing and reported success. They stay in
     * `MEASURE_UNITS` because they are the *serving* vocabulary the marketplace uses; they were
     * never stock units.
     */
    const unitOptions: readonly SelectOption[] = useMemo(() => {
        return UNIT_DIMENSIONS.flatMap((dimension) =>
            ADMIN_UNITS.filter((unit) => unitDimension(unit) === dimension).map((unit) => ({
                value: unit,
                label: t(unitKey(unit)),
                description: t(unitDimensionKey(dimension)),
            })),
        );
    }, [t]);

    const savedUnitOptions = (saved: MeasureUnit | null | undefined): readonly SelectOption[] =>
        saved === null ||
        saved === undefined ||
        unitOptions.some((option) => option.value === saved)
            ? unitOptions
            : [
                  ...unitOptions,
                  {
                      value: saved,
                      label: t(unitKey(saved)),
                      description: t(unitDimensionKey(unitDimension(saved))),
                  },
              ];

    /**
     * The top level of the declared tree.
     *
     * Left in the catalogue's own order rather than re-sorted alphabetically: `displayOrder` is a
     * decision somebody made about how the categories should read, and an A–Z sort would discard
     * it. The record's own code is still appended when the tree does not contain it — a category
     * retired after this ingredient was filed under it — so the field never shows a placeholder
     * over a value that is really set.
     */
    const categoryOptions: readonly SelectOption[] = useMemo(() => {
        const known = new Map<string, SelectOption>();
        /*
         * A family that presets its branch offers that branch and nothing else.
         *
         * Packaging is filed under `packaging-disposables` and its list asks the server for that
         * one category by name, so a packaging record saved under Dairy is written successfully
         * and then absent from the page that created it - which a reader can only read as a save
         * that failed. The picker used to offer all eighteen top-level categories, which made that
         * one keystroke away. It is not a choice, so it stops being drawn as one; the sub-category
         * below still is, and is where the real filing decision is made.
         */
        const pinned =
            family.categoryCode === ''
                ? null
                : (topLevelCategories(categories.data).find(
                      (entry) => entry.code === family.categoryCode,
                  ) ?? null);

        /*
         * A raw material cannot be filed where the ingredient list would never show it.
         *
         * Sauce, Dressings, Beverage and Bread hold only finished goods, and the list keeps the
         * `ING-` series alone - so an ingredient filed under one of them would save successfully
         * and then be absent from the page that created it, which is the same trap the packaging
         * branch sets and the same answer. See `PRODUCT_FAMILY_CATEGORY_CODES`.
         */
        const offered =
            pinned === null
                ? topLevelCategories(categories.data).filter(
                      (entry) => !PRODUCT_FAMILY_CATEGORY_CODES.includes(entry.code),
                  )
                : [pinned];

        for (const entry of offered) {
            known.set(entry.code, {
                value: entry.code,
                label: displayName(entry.name, locale).value,
            });
        }
        if (details.categoryCode !== '' && !known.has(details.categoryCode)) {
            known.set(details.categoryCode, {
                value: details.categoryCode,
                label: humaniseCode(details.categoryCode),
            });
        }
        return [...known.values()];
    }, [categories.data, details.categoryCode, family.categoryCode, locale]);

    /**
     * The sub-category picker's options for the category currently chosen — the design's "options
     * follow the selected category", now read from the tree rather than inferred from it.
     *
     * This was derived until the contract grew `listIngredientCategories()`: one page of
     * ingredients, reduced to the `categoryCode` / `subcategoryCode` pairs that appeared on it.
     * Every leaf in this catalogue exists in the table — all 61 of them — but only the ones with
     * something already filed under them, on the first page, could be chosen. That is what made the
     * field look empty on most categories, and it is why the record's own leaf had to be seeded
     * into the set by hand to stop the picker omitting the value it was displaying. Reading the
     * declared tree needs neither trick.
     *
     * "Filed at the top level" still leads, because `subcategoryCode` is nullable and a picker with
     * no route back to null would make the first choice permanent. The record's own leaf is
     * appended when the tree has no such child — a retired leaf, or one moved to another branch —
     * for the same reason the category list does it.
     */
    const subcategoryOptions: readonly SelectOption[] = useMemo(() => {
        const known = new Map<string, SelectOption>();
        for (const entry of subcategoriesOf(categories.data, details.categoryCode)) {
            known.set(entry.code, {
                value: entry.code,
                label: displayName(entry.name, locale).value,
            });
        }
        if (details.subcategoryCode !== '' && !known.has(details.subcategoryCode)) {
            known.set(details.subcategoryCode, {
                value: details.subcategoryCode,
                label: humaniseCode(details.subcategoryCode),
            });
        }
        return [{ value: 'none', label: t('kitchen:fields.subcategoryNone') }, ...known.values()];
    }, [categories.data, details.categoryCode, details.subcategoryCode, locale, t]);

    /**
     * The currency the three prices are quoted in.
     *
     * The record's own money first, because a priced ingredient has already answered the question;
     * then whatever the rest of the catalogue is priced in, by frequency; then the organisation's
     * default currency from the procurement reference — without it, a kitchen that had priced
     * nothing yet could never save its first pack price (HA-30). `null` only when none of the
     * three answers, and the price fields say so rather than guessing a country's money.
     */
    const canReadReference = useCan(INVENTORY_VIEW_PERMISSION);
    const procurementReference = useProcurementReferenceQuery(canReadReference);
    const defaultCurrency = procurementReference.data?.defaultCurrencyCode;
    const currency = useMemo<CurrencyCode | null>(() => {
        const own = [
            data?.unitPrice,
            data?.b2bPrice,
            data?.b2cPrice,
            data?.costPer100g,
            data?.purchasePrice,
        ];
        for (const cost of own) {
            if (cost !== null && cost !== undefined) return cost.currency;
        }

        const counts = new Map<CurrencyCode, number>();
        for (const row of catalogue.data?.items ?? []) {
            for (const cost of [
                row.unitPrice,
                row.b2bPrice,
                row.b2cPrice,
                row.costPer100g,
                row.purchasePrice,
            ]) {
                if (cost === null) continue;
                counts.set(cost.currency, (counts.get(cost.currency) ?? 0) + 1);
            }
        }

        let best: CurrencyCode | null = null;
        let bestCount = 0;
        for (const [code, count] of counts) {
            if (count > bestCount) {
                best = code;
                bestCount = count;
            }
        }
        return best ?? (isCurrencyCode(defaultCurrency) ? defaultCurrency : null);
    }, [data, catalogue.data, defaultCurrency]);

    /* ── validation ──────────────────────────────────────────────────────────────────────────── */

    // `isEditable` is the server's answer for *this* caller, not a property of the row: the shared
    // library is writable by the platform operator and read-only to every kitchen. Deriving it from
    // `organisationId === null` instead — which this screen used to do — made the 306 seeded rows
    // uneditable by everyone, including the operator who owns them.
    //
    // A record still loading has no answer yet, and read-only is the safe reading of one; the whole
    // form is disabled behind a skeleton at that point anyway. A *new* record is editable on
    // permission alone, because there is no row to ask about.
    const editable = canManage && (isCreating || (data?.isEditable ?? false));
    // On a shared library row too: the price is this kitchen's, and typing one copies nothing.
    const priceEditable = family.food && canManage && canViewCosts;
    // The callout explains a read-only record. An operator who can edit this row does not need to
    // be told it is shared — the meta line already says so, and a banner over a working form reads
    // as a refusal.
    const platformNotice = data?.organisationId === null && !editable;

    /**
     * Take a library row into this kitchen, then land on the copy.
     *
     * `router.replace`, not `push`: the library row is not somewhere the reader
     * wants to go back to — they came here to edit, and Back from the fork
     * should return to the catalogue, not to the read-only row they just left.
     *
     * The guard is not consulted. A platform row has no editable field, so
     * there is no draft to lose; `settle` is likewise unnecessary for the same
     * reason.
     *
     * Sent here from a recipe, the copy keeps the fix and the way back — and the way back carries
     * `swapFrom` / `swapTo`, because the server leaves existing recipes on the library row: the
     * recipe swaps its line to this kitchen's copy when the reader returns, or the fix made here
     * would never reach it.
     */
    const forkForKitchen = (): void => {
        if (data === undefined) return;

        fork.mutate(data.id, {
            onSuccess: (created) => {
                toast.show({
                    testID: 'kitchen-ingredient-forked-toast',
                    tone: 'success',
                    message: t('kitchen:editor.forkedToast', {
                        name: displayName(created.name, locale).value,
                    }),
                });
                router.replace(
                    withReturnTo(
                        withQuery(`${family.listRoute}/${String(created.id)}`, {
                            needs: needs.length === 0 ? null : needs.join(','),
                        }),
                        back.returnTo === null
                            ? null
                            : withQuery(back.returnTo, {
                                  swapFrom: String(data.id),
                                  swapTo: String(created.id),
                              }),
                    ) as never,
                );
            },
        });
    };

    /*
     * Opening a library row only reads it. It used to fork on arrival, so every look at a shared
     * ingredient left a kitchen copy and an empty stock row behind. The copy is now the notice's
     * button, pressed on purpose; packaging shares this screen and so the rule.
     */

    const nameMissing = details.name.en.trim() === '';
    const categoryMissing = details.categoryCode.trim() === '';

    const unitPriceValue = parseAmount(details.unitPrice);
    const b2bPriceValue = parseAmount(details.b2bPrice);
    const b2cPriceValue = parseAmount(details.b2cPrice);
    const packPriceValue = family.food ? null : parseAmount(packaging.packPrice);

    // A price cannot be written without a currency to write it in, so an amount typed with no
    // currency resolved is a blocked save rather than a guess.
    const currencyMissing =
        currency === null &&
        [unitPriceValue, b2bPriceValue, b2cPriceValue, packPriceValue].some(
            (value) => typeof value === 'number',
        );

    // Only non-derived food can select a reference. Figures and provenance remain server-managed.
    const nutritionDerived = data?.nutritionDerivedFromVersionId ?? null;
    const nutritionEditable = family.food && nutritionDerived === null;

    /*
     * Everything that stops the save, in the order the fields appear, each naming the field it is
     * about and the control that fixes it. The banner reads this list; the fields read the same
     * flags, so the two cannot disagree about what is wrong.
     *
     * `required` separates the two kinds: a blank that only matters once Save is pressed, against a
     * value already typed that does not parse — which is flagged as it is typed, and counted here so
     * a Save over it still says why nothing happened.
     */
    const blockers: readonly {
        readonly key: string;
        readonly label: string;
        readonly fieldId: string;
        readonly required: boolean;
    }[] = [
        ...(nameMissing
            ? [
                  {
                      key: 'name',
                      label: t('kitchen:newIngredient.messages.trayName'),
                      fieldId: 'kitchen-ingredient-name-en',
                      required: true,
                  },
              ]
            : []),
        ...(isCreating && existingMatch !== undefined && !existingMatch.isPlatform
            ? [
                  {
                      key: 'duplicate',
                      label: t('kitchen:newIngredient.messages.trayDuplicate'),
                      fieldId: 'kitchen-ingredient-name-en',
                      required: false,
                  },
              ]
            : []),
        ...(categoryMissing
            ? [
                  {
                      key: 'category',
                      label: t('kitchen:newIngredient.messages.trayCategory'),
                      fieldId: 'kitchen-ingredient-category',
                      required: true,
                  },
              ]
            : []),
        ...(stockUnitMissing
            ? [
                  {
                      key: 'unit',
                      label: t('kitchen:newIngredient.messages.trayStockUnit'),
                      fieldId: 'kitchen-ingredient-unit',
                      required: true,
                  },
              ]
            : []),
        ...(nutritionMissing && editable
            ? [
                  {
                      key: 'nutrition',
                      label: t('kitchen:newIngredient.messages.trayNutrition'),
                      fieldId:
                          typedNutrition === null
                              ? 'nutrition-reference-query'
                              : TYPED_NUTRITION_FIELD_ID,
                      required: true,
                  },
              ]
            : []),
        ...(allergensMissing && editable
            ? [
                  {
                      key: 'allergens-answer',
                      label: t('kitchen:newIngredient.messages.trayAllergens'),
                      fieldId: 'kitchen-ingredient-mapping-grid',
                      required: true,
                  },
              ]
            : []),
        ...(unitPriceValue === undefined
            ? [
                  {
                      key: 'unit-price',
                      label: t('kitchen:fields.unitPrice'),
                      fieldId: 'kitchen-ingredient-unit-price',
                      required: false,
                  },
              ]
            : []),
        ...(b2bPriceValue === undefined
            ? [
                  {
                      key: 'b2b-price',
                      label: t('kitchen:sale.b2bPrice'),
                      fieldId: 'kitchen-ingredient-b2b-price',
                      required: false,
                  },
              ]
            : []),
        ...(b2cPriceValue === undefined
            ? [
                  {
                      key: 'b2c-price',
                      label: t('kitchen:sale.b2cPrice'),
                      fieldId: 'kitchen-ingredient-b2c-price',
                      required: false,
                  },
              ]
            : []),
        // The allergen set is saved by its own button; the record save would discard it (HA-39).
        ...(allergensDirty
            ? [
                  {
                      key: 'allergens',
                      label: t('kitchen:allergens.save'),
                      fieldId: 'kitchen-ingredient-mapping-grid',
                      required: false,
                  },
              ]
            : []),
        // Now that the pack price is saved, a typo in it must stop the save rather than clear it.
        ...(packPriceValue === undefined
            ? [
                  {
                      key: 'pack-price',
                      label: t('kitchen:packaging.columnPackPrice'),
                      fieldId: 'kitchen-ingredient-pack-price',
                      required: false,
                  },
              ]
            : []),
    ];

    /*
     * The same list as the reader sees it: before the first Save, only what has already been typed
     * wrong; after it, everything.
     */
    const shownBlockers = attempted ? blockers : blockers.filter((entry) => !entry.required);
    const flag = (key: string, message: string): { readonly error?: string } =>
        shownBlockers.some((entry) => entry.key === key) ? { error: message } : {};
    const duplicateMessage =
        !isCreating || existingMatch === undefined
            ? undefined
            : existingMatch.isPlatform
              ? `${t('kitchen:newIngredient.ai.libraryTitle', { name: details.name.en.trim() })} ${t('kitchen:newIngredient.ai.libraryDetail')}`
              : t('kitchen:newIngredient.ai.existsField', { reference: existingReference });
    const flagEnglish: { readonly englishError?: string } = shownBlockers.some(
        (entry) => entry.key === 'name',
    )
        ? { englishError: t('kitchen:newIngredient.messages.name') }
        : duplicateMessage === undefined
          ? {}
          : { englishError: duplicateMessage };

    /*
     * Packaging's one caution: a loss above a tenth is unusual enough to say so. Never blocks: a
     * film that tears on the sealer really can lose a fifth.
     */
    const wasteHigh =
        !family.food && (parseQuantity(packaging.wastePercent) ?? 0) > WASTE_WARNING_PERCENT;

    const blockerItems: readonly FormIssueItem[] = shownBlockers.map((entry) => ({
        key: entry.key,
        label: entry.label,
        // The chip names the field; the field still says what is wrong under itself.
        fieldId: entry.fieldId,
        onPress: () => {
            focusField(entry.fieldId);
        },
    }));
    const warningItems: readonly FormIssueItem[] = wasteHigh
        ? [
              {
                  key: 'waste',
                  label: t('kitchen:forms.waste'),
                  fieldId: 'kitchen-ingredient-waste',
                  onPress: () => {
                      focusField('kitchen-ingredient-waste');
                  },
              },
          ]
        : [];

    /*
     * Over what one stock unit costs today, typed or bought, so it moves with the deliveries.
     */
    const margin = marginPercent(b2bPriceValue, unitPriceValue);
    const marginB2c = marginPercent(b2cPriceValue, unitPriceValue);

    /* ── saving ──────────────────────────────────────────────────────────────────────────────── */

    /** A typed amount as the contract's `CostAmount`, or the null that clears it. */
    const costOf = (value: number | null | undefined): CostAmount | null =>
        typeof value === 'number' && currency !== null ? { amount: value, currency } : null;

    /** Packaging's three as a request takes them, `null` clearing one. Food sends none of them. */
    const packPrice = costOf(packPriceValue);
    const wastePercent = parseQuantity(packaging.wastePercent);
    const capacityQuantity = positiveNumberOf(packaging.capacity);
    const capacity =
        capacityQuantity === null
            ? null
            : { quantity: capacityQuantity, unit: packaging.capacityUnit };
    const packagingWrite = family.food ? {} : { purchasePrice: packPrice, wastePercent, capacity };
    /** The same, for a create, which has nothing to clear. */
    const packagingCreate = family.food
        ? {}
        : {
              ...(packPrice === null ? {} : { purchasePrice: packPrice }),
              ...(wastePercent === null ? {} : { wastePercent }),
              ...(capacity === null ? {} : { capacity }),
          };

    /**
     * The photo, written once the record's own save has answered: it needs the record's id, and a
     * refused upload must not undo a record that is already saved. Answers the failure, or null.
     * An untouched slot is a no-op, so every save calls it.
     */
    const writePhoto = async (
        ingredientId: IngredientId,
        saved: string | null | undefined,
    ): Promise<unknown> => {
        try {
            await photoSave.mutateAsync({
                subject: 'ingredient',
                recordId: String(ingredientId),
                chosen: photo,
                saved,
                clearsStock: hasStockPhoto && stockHidden && !savedStockHidden,
            });
            setPhotoDirty(false);
            return null;
        } catch (error) {
            return error;
        }
    };

    /**
     * The barcodes entered on the new form, written against the record just created. Each is its
     * own write, so one refused code does not hold the others back. Answers the failures.
     */
    const writeBarcodes = async (created: IngredientAdmin): Promise<readonly unknown[]> => {
        if (pendingBarcodes.length === 0) return [];
        try {
            return await barcodeAdd.mutateAsync({
                ingredientId: created.id,
                requests: pendingBarcodeRequests(pendingBarcodes, created.measurementUnit),
            });
        } catch (error) {
            return [error];
        }
    };

    /*
     * What the server can refuse, by its field name, and where that field is on this page — in the
     * order the page draws them, so a refused save takes the reader to the first one (BUG-06).
     */
    const serverTargets: Readonly<Record<string, ServerFieldTarget>> = {
        name_en: {
            label: t('kitchen:bilingual.englishShort', { field: t('kitchen:list.columnItem') }),
            fieldId: 'kitchen-ingredient-name-en',
        },
        name_ar: {
            label: t('kitchen:bilingual.arabicShort', { field: t('kitchen:list.columnItem') }),
            fieldId: 'kitchen-ingredient-name-ar',
        },
        ingredient_category_id: {
            label: t('kitchen:fields.category'),
            fieldId: 'kitchen-ingredient-category',
        },
        ingredient_subcategory_id: {
            label: t('kitchen:fields.subcategory'),
            fieldId: 'kitchen-ingredient-subcategory',
        },
        composition: {
            label: t('kitchen:fields.composition'),
            fieldId: 'kitchen-ingredient-made-from',
        },
        purchase_unit_id: {
            label: t('kitchen:fields.purchaseUnit'),
            fieldId: 'kitchen-ingredient-purchase-unit',
        },
        default_unit_id: {
            label: t(family.food ? 'kitchen:fields.stockUnit' : 'kitchen:forms.issueUnit'),
            fieldId: 'kitchen-ingredient-unit',
        },
        capacity_quantity: {
            label: t('kitchen:forms.holds'),
            fieldId: 'kitchen-ingredient-capacity',
        },
        purchase_price_amount: {
            label: t('kitchen:packaging.columnPackPrice'),
            fieldId: 'kitchen-ingredient-pack-price',
        },
        waste_percent: {
            label: t('kitchen:forms.waste'),
            fieldId: 'kitchen-ingredient-waste',
        },
        b2b_price_amount: {
            label: t('kitchen:sale.b2bPrice'),
            fieldId: 'kitchen-ingredient-b2b-price',
        },
        b2c_price_amount: {
            label: t('kitchen:sale.b2cPrice'),
            fieldId: 'kitchen-ingredient-b2c-price',
        },
    };

    const showSaved = () => {
        setHalfSavedNote(null);
        // Sent here from a recipe: the save is the end of the detour, so it goes straight back.
        if (back.returnTo !== null) {
            goBackToRecipe();
            return;
        }
        toast.show({
            testID: 'kitchen-ingredient-saved-toast',
            tone: 'success',
            message: t('kitchen:editor.savedToast'),
        });
    };

    /** Write the typed unit price, or say why not. True when there was nothing to write, or it is. */
    const writePrice = async (ingredientId: IngredientId): Promise<boolean> => {
        const typed = costOf(unitPriceValue);
        if (!priceDirty) return true;
        // Emptied: a price is replaced, never taken away, so the field goes back to it.
        if (typed === null) {
            setPriceDirty(false);
            setPriceShown(undefined);
            return true;
        }
        try {
            await priceSave.mutateAsync({ ingredientId, price: typed });
            setPriceDirty(false);
            return true;
        } catch {
            return false;
        }
    };

    const save = () => {
        if (!(editable || (priceEditable && priceDirty)) || currencyMissing) return;
        setAttempted(true);
        // A shared library row: its price is the one thing on it this kitchen can write.
        if (!editable) {
            if (data === undefined || unitPriceValue === undefined) return;
            void writePrice(data.id).then((saved) => {
                if (!saved) return;
                settle(false);
                showSaved();
            });
            return;
        }
        // A notice names what stops it, from the tray's cards; its "Show me" runs the first Fix.
        if (blockers.length > 0) {
            explainBlocked({ action: 'save', groups: ['save'] });
            return;
        }

        if (isCreating) {
            const handAllergens =
                allergenAnswer?.kind === 'hand' ? answerMappings(allergenAnswer) : null;
            create.mutate(
                {
                    name: details.name,
                    categoryCode: details.categoryCode,
                    measurementUnit: details.measurementUnit,
                    ...(details.subcategoryCode === ''
                        ? {}
                        : { subcategoryCode: details.subcategoryCode }),
                    ...(details.composition === '' ? {} : { composition: details.composition }),
                    ...(details.purchaseUnit === '' ? {} : { purchaseUnit: details.purchaseUnit }),
                    ...(positiveNumberOf(details.itemsPerUnit) === null
                        ? {}
                        : { itemsPerUnit: positiveNumberOf(details.itemsPerUnit)! }),
                    ...(positiveNumberOf(details.gramsPerUnit) === null
                        ? {}
                        : { gramsPerUnit: positiveNumberOf(details.gramsPerUnit)! }),
                    ...(costOf(unitPriceValue) === null
                        ? {}
                        : { unitPrice: costOf(unitPriceValue)! }),
                    ...(costOf(b2bPriceValue) === null ? {} : { b2bPrice: costOf(b2bPriceValue)! }),
                    ...(costOf(b2cPriceValue) === null ? {} : { b2cPrice: costOf(b2cPriceValue)! }),
                    ...packagingCreate,
                    ...(allergenReference === undefined || isPackaging
                        ? {}
                        : { allergenReference }),
                    ...(handAllergens === null || isPackaging
                        ? {}
                        : {
                              allergens: handAllergens.map((entry) => ({
                                  allergenCode: entry.code,
                                  containment: entry.containment,
                              })),
                          }),
                    ...(nutritionReference === undefined ? {} : { nutritionReference }),
                    ...(nutritionTyped === undefined || isPackaging ? {} : { nutritionTyped }),
                    ...(details.diets === null || !family.food
                        ? {}
                        : { dietClassifications: details.diets }),
                    isSellable: details.isSellable,
                },
                {
                    onSuccess: (created) => {
                        void (async () => {
                            const photoError = await writePhoto(created.id, null);
                            const barcodeErrors = await writeBarcodes(created);
                            settle(false);
                            const createdName = displayName(created.name, locale).value;
                            const savedCodes = pendingBarcodes.length - barcodeErrors.length;
                            toast.show({
                                testID: 'kitchen-ingredient-created-toast',
                                tone: 'success',
                                message:
                                    savedCodes > 0
                                        ? t('kitchen:newIngredient.messages.savedWithBarcodes', {
                                              name: createdName,
                                              count: savedCodes,
                                          })
                                        : t('kitchen:editor.createdToast', { name: createdName }),
                            });
                            /*
                             * What the create could not finish is said on the saved page as a
                             * strip that stays until it is dealt with — a toast would go before
                             * anyone read it (boards, 2026-12-06).
                             */
                            const parts: string[] = [];
                            if (photoError !== null) {
                                const reason = toFailure(photoError)?.message;
                                parts.push(
                                    reason === undefined || reason === ''
                                        ? t('kitchen:newIngredient.messages.partPhotoPlain')
                                        : t('kitchen:newIngredient.messages.partPhoto', { reason }),
                                );
                                photoSave.reset();
                            }
                            barcodeErrors.forEach((barcodeError, index) => {
                                const refused = toFailure(barcodeError);
                                const entry = pendingBarcodes[index];
                                const code = entry?.code;
                                const what =
                                    code === undefined
                                        ? t('kitchen:newIngredient.messages.partKitchenBarcode')
                                        : t('kitchen:newIngredient.messages.partBarcode', { code });
                                const why = barcodeFailureText(t, refused, locale);
                                parts.push(
                                    why === null || why === undefined ? what : `${what} (${why})`,
                                );
                            });
                            if (parts.length > 0) {
                                halfSavedNotes.write(String(created.id), {
                                    name: createdName,
                                    parts,
                                    photo: photoError !== null,
                                    barcodes: barcodeErrors.length > 0,
                                });
                            }
                            // Created: the create form's draft and its kept entry are done.
                            keptRef.current?.discard();
                            router.replace(`${family.listRoute}/${String(created.id)}` as never);
                        })();
                    },
                    onError: (error) => {
                        focusFirstRefusal(error, serverTargets);
                    },
                },
            );
            return;
        }

        if (data === undefined) return;
        const savedPhoto = data.photoUrl;

        /*
         * Only the photo or the price changed: the record write would be an audited act that
         * changed nothing. A refused one leaves its part dirty, with the callout below saying why.
         * A refused photo leaves the slot dirty, with the callout below saying why.
         */
        if (!detailsDirty && (photoDirty || priceDirty)) {
            void Promise.all([
                photoDirty ? writePhoto(data.id, savedPhoto) : null,
                writePrice(data.id),
            ]).then(([photoError, priceSaved]) => {
                if (photoError === null && priceSaved) {
                    settle(false);
                    showSaved();
                }
            });
            return;
        }
        /*
         * Reference, notes and aliases are absent on purpose, not forgotten: the form no longer
         * collects them, and `UpdateIngredientRequest` reads a missing field as untouched and an
         * explicit `null` as a clear. Sending the blanks would erase three columns.
         */
        update.mutate(
            {
                ingredientId: data.id,
                request: {
                    lockVersion: data.meta.lockVersion,
                    name: details.name,
                    categoryCode: details.categoryCode,
                    subcategoryCode:
                        details.subcategoryCode === '' ? null : details.subcategoryCode,
                    composition: details.composition === '' ? null : details.composition,
                    measurementUnit: details.measurementUnit,
                    purchaseUnit: details.purchaseUnit === '' ? null : details.purchaseUnit,
                    itemsPerUnit: positiveNumberOf(details.itemsPerUnit),
                    // Not on a recipe-derived row: the server refuses any mass there, so sending
                    // it — even null — refused the whole save (HA-38).
                    ...(nutritionDerived === null
                        ? { gramsPerUnit: positiveNumberOf(details.gramsPerUnit) }
                        : {}),
                    b2bPrice: costOf(b2bPriceValue),
                    b2cPrice: costOf(b2cPriceValue),
                    ...packagingWrite,
                    // Submit the reviewed reference; the server owns figures and provenance.
                    ...(nutritionReference === undefined ? {} : { nutritionReference }),
                    ...(nutritionTyped === undefined || isPackaging ? {} : { nutritionTyped }),
                    ...(details.diets === null || !family.food
                        ? {}
                        : { dietClassifications: details.diets }),
                    isSellable: details.isSellable,
                },
            },
            {
                onSuccess: () => {
                    void Promise.all([writePhoto(data.id, savedPhoto), writePrice(data.id)]).then(
                        ([photoError, priceSaved]) => {
                            settle(false);
                            if (photoError === null && priceSaved) {
                                showSaved();
                                return;
                            }
                            // The record is saved; only the photo or the price is left to try again.
                            guard.markDirty();
                        },
                    );
                },
                onError: (error) => {
                    if (!concurrency.capture(error)) focusFirstRefusal(error, serverTargets);
                },
            },
        );
    };

    const goBack = () => {
        back.leave();
    };

    const applyAssist = (name: string, result: IngredientAssistSuggestion) => {
        const current = latestDetails.current;
        if (current.name.en.trim() !== name) return;
        setAssisted({ name, result });

        /*
         * The assistant fills four things only: the Arabic name, the category pair and the units
         * (boards, 2026-12-06). Each goes into an empty field, or over the assistant's own earlier
         * answer — never over what the reader typed or picked.
         */
        const { arabic: lastArabic, pair: lastPair } = aiFilled.current;
        const arabicIsAi = lastArabic !== null && current.name.ar === lastArabic;
        const pairIsAi =
            lastPair !== null &&
            current.categoryCode === lastPair.categoryCode &&
            current.subcategoryCode === lastPair.subcategoryCode;
        const fillArabic = arabicIsAi || (result.nameAr !== null && current.name.ar.trim() === '');
        const pairEmpty = current.categoryCode === '' && current.subcategoryCode === '';
        const fillPair =
            family.categoryCode === '' && (pairIsAi || (result.categoryCode !== null && pairEmpty));
        const fillLeaf =
            !fillPair &&
            family.categoryCode === '' &&
            result.subcategoryCode !== null &&
            current.categoryCode === result.categoryCode &&
            current.subcategoryCode === '';
        // The unit pair (purchase and stock, set together) and the mass of one litre or piece.
        const { unit: lastUnit, grams: lastGrams } = aiFilled.current;
        const unitUntouched = current.purchaseUnit === '' && current.unitUnset === true;
        const unitIsAi =
            lastUnit !== null &&
            current.purchaseUnit === lastUnit &&
            current.measurementUnit === lastUnit &&
            current.unitUnset !== true;
        const fillUnit = family.food && result.unit !== null && (unitIsAi || unitUntouched);
        const unitAfter = fillUnit
            ? (result.unit ?? EMPTY_DETAILS.measurementUnit)
            : current.measurementUnit;
        const gramsIsAi = lastGrams !== null && current.gramsPerUnit === lastGrams;
        const gramsAnswer =
            result.unit === unitAfter && result.gramsPerUnit !== null
                ? String(result.gramsPerUnit)
                : '';
        const fillGrams =
            family.food &&
            (fillUnit || ((gramsIsAi || current.gramsPerUnit === '') && gramsAnswer !== ''));
        if (fillArabic || fillPair || fillLeaf || fillUnit || fillGrams) {
            if (fillUnit) {
                aiFilled.current.unit = result.unit;
                setUnitFromAi(result.unit);
            }
            if (fillGrams) {
                aiFilled.current.grams = gramsAnswer === '' ? null : gramsAnswer;
                setGramsFromAi(gramsAnswer === '' ? null : gramsAnswer);
            }
            if (fillArabic) {
                aiFilled.current.arabic = result.nameAr;
                setArabicFromAi(result.nameAr);
            }
            if (fillPair || fillLeaf) {
                const pair =
                    result.categoryCode === null
                        ? null
                        : {
                              categoryCode: result.categoryCode,
                              subcategoryCode: result.subcategoryCode ?? '',
                          };
                aiFilled.current.pair = pair;
                setPairFromAi(pair);
            }
            setDetails((previous) => ({
                ...previous,
                ...(fillArabic ? { name: { ...previous.name, ar: result.nameAr ?? '' } } : {}),
                ...(fillPair
                    ? {
                          categoryCode: result.categoryCode ?? '',
                          subcategoryCode: result.subcategoryCode ?? '',
                      }
                    : {}),
                ...(fillLeaf ? { subcategoryCode: result.subcategoryCode ?? '' } : {}),
                ...(fillUnit
                    ? {
                          purchaseUnit: result.unit ?? '',
                          measurementUnit: unitAfter,
                          unitUnset: false,
                          // Items per unit is a piece question; off the piece it goes with the field.
                          ...(unitAfter === 'piece' ? {} : { itemsPerUnit: '' }),
                      }
                    : {}),
                ...(fillGrams ? { gramsPerUnit: gramsAnswer } : {}),
            }));
            markDetailsDirty();
        }

        /*
         * The same run searched USDA and Open Food Facts with the name. Their best match is applied
         * by itself, chosen by the assistant's pick — unless the reader already picked one. A USDA
         * pick the assistant judged a different food is not applied: the rows are shown instead.
         */
        const nutrition = result.nutrition;
        const pick =
            nutrition === null || nutrition.pick === null
                ? undefined
                : nutrition.candidates[nutrition.pick];
        setNutritionMatch((previous) =>
            previous !== null && previous.how === 'picked'
                ? previous
                : pick !== undefined && pick.suitable && nutrition?.relation !== 'different'
                  ? { candidate: pick, how: 'matched' }
                  : null,
        );
        const allergenPick =
            result.allergens.pick === null
                ? undefined
                : result.allergens.candidates[result.allergens.pick];
        setAllergenAnswer((previous) =>
            previous !== null && !(previous.kind === 'product' && previous.how === 'matched')
                ? previous
                : allergenPick !== undefined && productUsable(allergenPick)
                  ? { kind: 'product', candidate: allergenPick, how: 'matched' }
                  : null,
        );
    };

    const runAssist = (force = false) => {
        const name = latestDetails.current.name.en.trim();
        if (!isCreating || !family.food || !editable || name.length < 2) return;
        if (!force && assistedName.current === name) return;
        assistedName.current = name;
        setAssistStopped(false);
        setAssistFailedFor(null);
        assistSequence.current += 1;
        const sequence = assistSequence.current;
        assist.mutate(name, {
            onSuccess: (result) => {
                if (sequence === assistSequence.current) applyAssist(name, result);
            },
            onError: () => {
                if (sequence !== assistSequence.current) return;
                // The assistant is down: the two searches run by themselves for this name.
                setAssistFailedFor(name);
            },
        });
    };

    /** Stop: the answer on its way is dropped; the name may be tried again. */
    const stopAssist = () => {
        assistSequence.current += 1;
        assistedName.current = null;
        setAssistStopped(true);
    };

    /*
     * The assistant starts by itself one second after typing stops in the English name — no blur
     * needed (boards, 2026-12-06). "Fill with AI" starts it at once.
     */
    const englishName = details.name.en.trim();
    useEffect(() => {
        if (!isCreating || !family.food || englishName.length < 2) return;
        if (assistedName.current === englishName) return;
        const timer = setTimeout(() => {
            runAssist();
        }, ASSIST_DELAY_MS);
        return () => {
            clearTimeout(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed name starts it
    }, [englishName]);

    /* ── loading, refusal and not-found ──────────────────────────────────────────────────────── */

    if (!isCreating && parsed === null) {
        return (
            <Stack space="md" testID="kitchen-ingredient-editor-screen">
                <Callout
                    testID="kitchen-ingredient-not-found"
                    role="alert"
                    tone="warning"
                    title={t('kitchen:editor.notFoundTitle')}
                    actions={
                        <BackPill
                            testID="kitchen-ingredient-not-found-back"
                            label={t('kitchen:editor.backToList')}
                            onPress={goBack}
                        />
                    }
                />
            </Stack>
        );
    }

    if (!isCreating && record.isPending) {
        return (
            <FormSkeleton
                testID="kitchen-ingredient-editor-loading"
                partTestID="kitchen-ingredient"
                sections={3}
            />
        );
    }

    const loadFailure = toFailure(record.error);
    if (!isCreating && loadFailure !== null) {
        return (
            <Stack space="md" testID="kitchen-ingredient-editor-screen">
                <ErrorState
                    testID="kitchen-ingredient-load-error"
                    failure={loadFailure}
                    title={t('kitchen:editor.loadErrorTitle')}
                    onRetry={() => {
                        void record.refetch();
                    }}
                    retrying={record.isFetching}
                />
            </Stack>
        );
    }

    const forkFailure = toFailure(fork.error);

    const saveFailure = toFailure(update.error ?? create.error);
    // What the server refused, put on the fields it named (BUG-06).
    const server = serverFieldErrors(saveFailure, serverTargets);
    // The chosen match's figures until the save returns the record's own — otherwise the cards
    // would sit empty (or show the old reference) while a selection is pending.
    const preview =
        typedNutrition === null ? nutritionMatch?.candidate.nutrition_per_100g : undefined;
    const figures = nutrientFigures(
        preview?.amounts.map((amount) => ({
            nutrientId: amount.nutrient_id,
            value: amount.value,
        })) ??
            data?.per100g?.amounts ??
            null,
        t,
        formatter,
    );

    // Creating, the reference is the one the save is about to assign rather than one the record
    // carries. Empty while the read is in flight, and empty if it fails: better a blank than a
    // number nothing stands behind.
    const reference = isCreating ? (nextReference.data ?? '') : details.reference.trim();

    const photoFailure = toFailure(photoSave.error);
    // A part the reader has since put right drops out of the strip by itself.
    const halfSaved =
        halfSavedNote === null ||
        ((!halfSavedNote.photo || (data?.photoUrl ?? null) !== null) && !halfSavedNote.barcodes)
            ? null
            : halfSavedNote;

    const busy = create.isPending || update.isPending || photoSave.isPending || priceSave.isPending;
    const priceFailure = toFailure(priceSave.error);
    const priceUnit = currency === null ? {} : { unit: currency };

    const currentPriceSource =
        latestPurchase === null
            ? undefined
            : latestPurchase.receivedAt === null
              ? latestPurchase.supplier === null
                  ? t('kitchen:ops.stock.noPurchaseSupplier')
                  : latestPurchase.supplier.nameEn
              : t('kitchen:ops.stock.lastPurchaseFrom', {
                    supplier:
                        latestPurchase.supplier === null
                            ? t('kitchen:ops.stock.noPurchaseSupplier')
                            : latestPurchase.supplier.nameEn,
                    date: formatter.formatDate(latestPurchase.receivedAt, { dateStyle: 'medium' }),
                });

    /*
     * Where the unit price stands, under its field: typed, averaged over a week, or the delivery it
     * was bought in. An empty field says what empty costs a recipe.
     */
    const priceSource = data?.unitPriceSource ?? null;
    const priceHint = !canViewCosts
        ? undefined
        : priceSource === null
          ? t('kitchen:fields.unitPriceNone')
          : !priceSource.perStockUnit && data?.unitPrice != null
            ? t('kitchen:fields.unitPriceBoughtPer', {
                  price: formatMoney(formatter, data.unitPrice.amount, data.unitPrice.currency),
                  unit: priceSource.unitCode === null ? '' : unitCodeLabel(priceSource.unitCode, t),
              })
            : priceSource.kind === 'typed'
              ? t('kitchen:fields.unitPriceTyped')
              : priceSource.kind === 'latest_purchase'
                ? currentPriceSource
                : t('kitchen:fields.unitPriceAverage', {
                      date: formatter.formatDate(priceSource.effectiveFrom, {
                          dateStyle: 'medium',
                      }),
                  });

    /** One field of the draft, and the dirty flag with it — the shape every input below writes. */
    const edit = (patch: Partial<DetailsDraft>) => {
        setDetails({ ...details, ...patch });
        markDetailsDirty();
    };

    /** Ask the assistant for the diets and tick the answer; Save writes it. */
    const askDiets = () => {
        const tick = (diets: readonly IngredientDiet[] | null) => {
            if (diets === null) {
                toast.show({ tone: 'danger', message: t('kitchen:assist.dietsUnavailable') });
                return;
            }
            setDetails((previous) => ({ ...previous, diets }));
            markDetailsDirty();
        };
        if (data === undefined) {
            // A new record has no id to ask about: the assistant's run for the name carries them.
            const name = details.name.en.trim();
            if (name.length < 2) return;
            if (assistForName !== undefined) {
                tick(assistForName.diets);
                return;
            }
            assist.mutate(name, {
                onSuccess: (result) => {
                    tick(result.diets);
                },
                onError: () => {
                    tick(null);
                },
            });
            return;
        }
        dietAssist.mutate(data.id, {
            onSuccess: tick,
            onError: () => {
                tick(null);
            },
        });
    };

    /** One of packaging's three, with the dirty flag like {@link edit}. */
    const editPackaging = (patch: Partial<PackagingDraft>) => {
        setPackaging((current) => ({ ...current, ...patch }));
        markDetailsDirty();
    };

    /*
     * Cost per item: the pack's price over the items in it — a figure somebody checks a delivery
     * note against. Empty rather than a zero when either half is missing, for the reason every
     * derived cell on this workspace gives: a `0.0000` would claim the item is free.
     */
    const itemsPerPack = positiveNumberOf(details.itemsPerUnit);
    const costPerItem =
        typeof packPriceValue === 'number' && itemsPerPack !== null
            ? packPriceValue / itemsPerPack
            : null;

    const nutritionEmpty =
        nutritionEditable && (data?.per100g ?? null) === null && preview === undefined;
    const allergens = data?.allergens ?? [];
    /** Checked, and carries nothing — the one empty set that is a claim rather than a gap. */
    const allergenFree = allergens.length === 0 && data?.allergensAssessedClear === true;

    const issueItems: readonly FormIssueItem[] = [...blockerItems, ...server.items];

    /*
     * The purchase pack and the unit, drawn by both families — the pack first, because it is what
     * the delivery note states and what a reader copies from, and the stock unit is then how that
     * pack is broken down. Packaging calls the stock unit what it is on a packing bench — the unit an
     * item is issued in — and the design keeps the rest.
     */
    /*
     * The "AI" mark on a field the assistant filled: only while the field still holds its value.
     * Edited, the value is the reader's and the mark goes.
     */
    const aiMark = (testID: string, holds: boolean) =>
        isCreating && holds ? <AiMark testID={testID} /> : undefined;
    const unitsFromAi =
        unitFromAi !== null &&
        details.unitUnset !== true &&
        details.measurementUnit === unitFromAi &&
        details.purchaseUnit === unitFromAi;
    const categoryFromAi = pairFromAi !== null && details.categoryCode === pairFromAi.categoryCode;
    const subcategoryFromAi =
        categoryFromAi &&
        pairFromAi.subcategoryCode !== '' &&
        details.subcategoryCode === pairFromAi.subcategoryCode;

    /** What a saved record's figures were read from, drawn as its match until another is picked. */
    const savedSource = data?.nutritionSource ?? null;
    const savedNutrition =
        savedSource === null || typeof savedSource['description'] !== 'string'
            ? undefined
            : {
                  title: savedSource['description'],
                  detail: t('kitchen:newIngredient.nutrition.rowDetail', {
                      ref: String(savedSource['ref'] ?? '').replace(/^[a-z]+:/i, ''),
                      type: String(savedSource['data_type'] ?? ''),
                  }),
              };

    /** Where the AI bar stands for the name in the box. */
    const assistState: IngredientAssistState =
        existingMatch !== undefined
            ? {
                  kind: 'exists',
                  reference: existingReference,
                  library: existingMatch.isPlatform,
                  onOpen: () => {
                      guard.intercept(() => {
                          router.push(`${family.listRoute}/${String(existingMatch.id)}` as never);
                      });
                  },
              }
            : assist.isPending && !assistStopped
              ? { kind: 'working' }
              : assistFailedFor !== null && assistFailedFor === englishName
                ? { kind: 'down' }
                : assistForName === undefined
                  ? { kind: 'idle' }
                  : assistForName.unavailable.includes('assistant')
                    ? { kind: 'down' }
                    : assistForName.nameAr === null &&
                        assistForName.categoryCode === null &&
                        assistForName.unit === null
                      ? { kind: 'unknown' }
                      : {
                            kind: 'done',
                            filled: {
                                arabic: arabicFromAi !== null && details.name.ar === arabicFromAi,
                                category: categoryFromAi,
                                units: unitsFromAi,
                            },
                            nutrition: typedNutrition === null && nutritionMatch?.how === 'matched',
                            allergens:
                                allergenAnswer?.kind === 'product' &&
                                allergenAnswer.how === 'matched'
                                    ? 'found'
                                    : answerComplete(allergenAnswer)
                                      ? 'none'
                                      : 'answer',
                        };
    /** The name the two searches run by themselves for, when the assistant could not. */
    const searchFallback =
        assistFailedFor !== null && assistFailedFor === englishName ? englishName : null;
    const assistSearching = isCreating && assist.isPending && !assistStopped;

    const unitFields = [
        <Select
            key="purchase-unit"
            // Two tracks: the empty box holds "Choose a unit" whole (New ingredient boards).
            span={2}
            testID="kitchen-ingredient-purchase-unit"
            id="kitchen-ingredient-purchase-unit"
            {...server.flag('purchase_unit_id')}
            label={t('kitchen:fields.purchaseUnit')}
            labelAside={aiMark('kitchen-ingredient-purchase-unit-ai', unitsFromAi)}
            placeholder={t('kitchen:fields.unitPlaceholder')}
            searchable
            disabled={!editable}
            options={[
                { value: 'none', label: t('kitchen:fields.purchaseUnitNone') },
                ...savedUnitOptions(data?.purchaseUnit),
            ]}
            value={details.purchaseUnit === '' ? 'none' : details.purchaseUnit}
            onChange={(next) => {
                const purchaseUnit = next === 'none' ? '' : (next as DetailsDraft['purchaseUnit']);
                /*
                 * A food is stocked in the unit it is bought in, so the purchase unit is copied into
                 * the stock unit — which stays editable. The mass goes with the old unit (see the
                 * stock unit's own handler), and items per unit with the piece.
                 */
                const copies =
                    family.food &&
                    purchaseUnit !== '' &&
                    (purchaseUnit !== details.measurementUnit || details.unitUnset === true);
                const stockUnit = copies ? purchaseUnit : details.measurementUnit;
                edit({
                    purchaseUnit,
                    ...(copies
                        ? { measurementUnit: purchaseUnit, gramsPerUnit: '', unitUnset: false }
                        : {}),
                    ...(family.food && purchaseUnit !== 'piece' && stockUnit !== 'piece'
                        ? { itemsPerUnit: '' }
                        : {}),
                });
            }}
        />,
        <Select
            key="unit"
            // Two tracks: the empty box holds "Choose a unit" whole (New ingredient boards).
            span={2}
            testID="kitchen-ingredient-unit"
            id="kitchen-ingredient-unit"
            {...server.flag('default_unit_id')}
            label={t(family.food ? 'kitchen:fields.stockUnit' : 'kitchen:forms.issueUnit')}
            labelAside={aiMark('kitchen-ingredient-unit-ai', unitsFromAi)}
            required={family.food && isCreating}
            placeholder={t('kitchen:fields.unitPlaceholder')}
            searchable
            disabled={!editable}
            {...flag('unit', t('kitchen:newIngredient.messages.stockUnit'))}
            options={savedUnitOptions(data?.measurementUnit)}
            value={details.unitUnset === true ? null : details.measurementUnit}
            onChange={(next) => {
                /*
                 * The mass goes with the unit it was measured against.
                 *
                 * Load-bearing, not tidiness: this form always sends `gramsPerUnit` on a save, so a
                 * kg→l switch that kept the old figure would write the mass of a kilogram onto a
                 * litre — a plausible number nothing downstream can tell is wrong. The server clears
                 * it too, for the callers that are not this screen; here it also has to leave the
                 * field looking like what will be saved.
                 */
                edit({
                    measurementUnit: next as MeasureUnit,
                    unitUnset: false,
                    gramsPerUnit: '',
                    ...(family.food && next !== 'piece' && details.purchaseUnit !== 'piece'
                        ? { itemsPerUnit: '' }
                        : {}),
                });
            }}
        />,
        // A food counts its items only when it is bought or stocked by the piece; a value saved
        // before keeps the field so it is never sent unseen.
        !family.food ||
        details.purchaseUnit === 'piece' ||
        details.measurementUnit === 'piece' ||
        details.itemsPerUnit !== '' ? (
            <QuantityInput
                key="items-per-unit"
                testID="kitchen-ingredient-items-per-unit"
                id="kitchen-ingredient-items-per-unit"
                size="sm"
                label={t(family.food ? 'kitchen:forms.itemsPerUnit' : 'kitchen:forms.itemsPerPack')}
                placeholder={t('kitchen:fields.itemsPerUnitPlaceholder')}
                value={details.itemsPerUnit}
                disabled={!editable}
                onChangeText={(next) => {
                    edit({ itemsPerUnit: next });
                }}
            />
        ) : null,
    ];

    /*
     * Asked only where the answer is not already known.
     *
     * A kilogram weighs a kilogram; drawing this field beside a mass unit would be asking an
     * operator to restate the unit table, and whatever they typed would become a second source of
     * truth for it. A litre and a piece are the units that genuinely need weighing, and the roll-up
     * cannot convert their lines without this figure.
     */
    const gramsField =
        details.unitUnset === true || unitDimension(details.measurementUnit) === 'mass' ? null : (
            <QuantityInput
                testID="kitchen-ingredient-grams-per-unit"
                id="kitchen-ingredient-grams-per-unit"
                size="sm"
                label={t('kitchen:fields.gramsPerUnit', {
                    unit: t(unitShortKey(details.measurementUnit)),
                })}
                placeholder={t('kitchen:fields.gramsPerUnitPlaceholder')}
                unit={t(unitShortKey('g'))}
                value={details.gramsPerUnit}
                // What a recipe could not convert, said on the field that converts it.
                {...(openNeed('unit') === undefined ? {} : { warning: openNeed('unit')?.message })}
                // A recipe-derived row's mass comes from the recipe and is not saved from here.
                disabled={!editable || nutritionDerived !== null}
                onChangeText={(next) => {
                    edit({ gramsPerUnit: next });
                }}
            />
        );

    const referenceField =
        (
            /*
             * Read, never written: the series is the server's to issue, and while creating this is the
             * number the save is about to take rather than one the record carries.
             */
            <TextInputField
                span={2}
                testID="kitchen-ingredient-reference"
                id="kitchen-ingredient-reference"
                label={t('kitchen:list.columnReference')}
                size="sm"
                placeholder={t('kitchen:fields.referencePlaceholder')}
                value={reference}
                disabled
                onChangeText={() => undefined}
            />
        );

    /*
     * The issue tray: what still stands between this ingredient and done, in one place beside the
     * page instead of a callout, a strip and a band of notices stacked under the title. Every card
     * is read off the form and the record each render, so each one leaves as its fix lands.
     */
    const needCards: IssueCardItem[] = needItems
        .filter((item) => !item.resolved)
        .map((item) => ({
            key: item.key,
            tone: 'warning',
            label: t(`kitchen:tray.need.${item.key}`),
            detail: item.section,
            // Food's price is read off receipts, so its fix is posting one, not the read-only field.
            action:
                item.key === 'price' && family.food && canPostReceipt && recordDeliveryHref !== null
                    ? {
                          label: t('kitchen:ingredientFix.recordDelivery'),
                          testID: 'kitchen-ingredient-record-delivery',
                          onPress: () => {
                              guard.intercept(() => {
                                  router.push(recordDeliveryHref as never);
                              });
                          },
                      }
                    : {
                          onPress: () => {
                              goToTarget(item.targetId);
                          },
                      },
            testID: `kitchen-ingredient-fix-${item.key}`,
        }));

    // A food ingredient nobody has assessed: recipes that use it cannot be published.
    const allergensUnassessed =
        data !== undefined &&
        family.food &&
        !isCreating &&
        savedAllergens.length === 0 &&
        data.allergensAssessedClear !== true;

    const saveCards: IssueCardItem[] = [
        ...issueItems.map((item) => ({
            key: item.key,
            tone: 'danger' as const,
            label: item.label,
            action: { onPress: item.onPress },
            testID: `kitchen-ingredient-issues-errors-${item.key}`,
        })),
        ...(saveFailure === null || (server.isValidation && server.unplaced === null)
            ? []
            : [
                  {
                      key: 'save-error',
                      tone: 'danger' as const,
                      label: t('kitchen:editor.saveError'),
                      detail: server.unplaced ?? saveFailure.message,
                      testID: 'kitchen-ingredient-save-error',
                  },
              ]),
        ...(photoFailure === null
            ? []
            : [
                  {
                      key: 'photo-error',
                      tone: 'danger' as const,
                      label: t('kitchen:editor.saveError'),
                      detail: photoFailure.message,
                      testID: 'kitchen-ingredient-photo-error',
                  },
              ]),
        ...(priceFailure === null
            ? []
            : [
                  {
                      key: 'price-error',
                      tone: 'danger' as const,
                      label: t('kitchen:editor.saveError'),
                      detail: priceFailure.message,
                      testID: 'kitchen-ingredient-price-error',
                  },
              ]),
        ...(forkFailure === null
            ? []
            : [
                  {
                      key: 'fork-error',
                      tone: 'danger' as const,
                      label: t('kitchen:editor.forkError'),
                      detail: forkFailure.message,
                      testID: 'kitchen-ingredient-fork-error',
                  },
              ]),
        ...(currencyMissing
            ? [
                  {
                      key: 'currency',
                      tone: 'warning' as const,
                      label: t('kitchen:sale.currencyUnknown'),
                      testID: 'kitchen-ingredient-currency-missing',
                  },
              ]
            : []),
    ];

    const checkCards: IssueCardItem[] = [
        ...(quarantined
            ? [
                  {
                      key: 'quarantine',
                      tone: 'warning' as const,
                      label: t('kitchen:allergens.quarantineTitle'),
                      testID: 'kitchen-ingredient-quarantine',
                  },
              ]
            : []),
        // Added from the recipe editor: AI-filled and owing its confirmed reference.
        ...(data?.pendingNutrition == null || openNeed('nutrition') !== undefined
            ? []
            : [
                  {
                      key: 'pending-nutrition',
                      tone: 'warning' as const,
                      label: t('kitchen:editor.pendingNutritionTitle'),
                      detail: t('kitchen:forms.nutritionTitle'),
                      action: {
                          onPress: () => {
                              goToTarget(NEED_TARGET.nutrition);
                          },
                      },
                      testID: 'kitchen-ingredient-pending-nutrition',
                  },
              ]),
        ...(allergensUnassessed && openNeed('allergens') === undefined
            ? [
                  {
                      key: 'allergens',
                      tone: 'warning' as const,
                      label: t('kitchen:tray.need.allergens'),
                      detail: t('kitchen:tray.blocksRecipes'),
                      action: {
                          onPress: () => {
                              goToTarget(NEED_TARGET.allergens);
                          },
                      },
                      testID: 'kitchen-ingredient-mapping-unassessed',
                  },
              ]
            : []),
        ...warningItems.map((item) => ({
            key: item.key,
            tone: 'warning' as const,
            label: item.label,
            action: { onPress: item.onPress },
            testID: `kitchen-ingredient-issues-warnings-${item.key}`,
        })),
        /*
         * A platform row this kitchen has not taken yet: read only until it does. The way out is
         * on the card, withheld from a reader without manage permission rather than shown
         * disabled — forking is a write.
         */
        ...(platformNotice
            ? [
                  {
                      key: 'platform',
                      tone: 'info' as const,
                      label: t('kitchen:editor.platformLibraryTitle'),
                      testID: 'kitchen-ingredient-platform-library',
                      action: canManage
                          ? {
                                label: t('kitchen:editor.forkAction'),
                                loading: fork.isPending,
                                onPress: forkForKitchen,
                                testID: 'kitchen-ingredient-fork',
                            }
                          : undefined,
                  },
              ]
            : []),
    ];

    const passedChecks: IssuePassedItem[] =
        data === undefined || !family.food
            ? []
            : [
                  ...(allergensUnassessed
                      ? []
                      : [{ key: 'allergens', label: t('kitchen:tray.passed.allergens') }]),
                  ...(data.pendingNutrition == null && data.per100g != null
                      ? [{ key: 'nutrition', label: t('kitchen:tray.passed.nutrition') }]
                      : []),
                  ...(data.unitPrice !== null
                      ? [{ key: 'price', label: t('kitchen:tray.passed.price') }]
                      : []),
              ];

    const trayGroups: IssueGroup[] = [
        {
            key: 'needs',
            title: t('kitchen:tray.groupForRecipe'),
            items: needCards,
            testID: 'kitchen-ingredient-fix',
        },
        {
            key: 'save',
            title: t('kitchen:tray.groupSave'),
            items: saveCards,
            testID: 'kitchen-ingredient-issues',
        },
        { key: 'check', title: t('kitchen:tray.groupCheck'), items: checkCards },
    ];

    const cameFromRecipe = needItems.length > 0 && back.returnTo !== null;
    const trayContent: IssueTrayContent = {
        title: t('kitchen:tray.title'),
        testID: 'kitchen-ingredient-tray',
        // Inline, as the recipe editor: each card beside the section it is about, the checks in
        // one pill in the header.
        placement: 'inline',
        groups: trayGroups.map((group) => ({
            ...group,
            items: group.items.map((item) => ({
                ...item,
                key: `${group.key}-${item.key}`,
                anchor: ingredientIssueAnchor(item.key, family.food),
            })),
        })),
        passed: passedChecks,
        ...(cameFromRecipe
            ? {
                  context: {
                      label:
                          returnLabel === null
                              ? t('kitchen:tray.forYourRecipe')
                              : t('kitchen:tray.forRecipe', { name: returnLabel }),
                  },
              }
            : {}),
        ...(needsDone ? { doneLabel: t('kitchen:ingredientFix.doneTitle') } : {}),
        // Everything the recipe asked for is done: the way back is the next step.
        ...(cameFromRecipe
            ? {
                  doneAction: {
                      label:
                          returnLabel === null
                              ? t('kitchen:ingredientFix.back')
                              : t('kitchen:ingredientFix.backNamed', { name: returnLabel }),
                      onPress: () => {
                          leaveWithoutKeeping(back.leave);
                      },
                      testID: 'kitchen-ingredient-fix-back',
                  },
              }
            : {}),
    };

    /*
     * A food record is one card with its sections ruled off, as the Ingredient edit board draws it;
     * packaging's board draws a flat card per section. `z-auto` down the column either way: see
     * `FormSection` on why a View would trap a dropdown.
     */
    const sectionVariant = family.food ? ('ruled' as const) : ('panel' as const);
    const sectionsClass = family.food
        ? 'z-auto flex-col rounded-[22px] border border-stroke-subtle bg-surface-raised px-6 pb-2 pt-1'
        : 'z-auto flex-col gap-loose';
    const headerCategory = categoryOptions.find(
        (option) => option.value === details.categoryCode,
    )?.label;
    const headerChanged =
        data === undefined
            ? undefined
            : data.meta.updatedByName === null
              ? t('kitchen:editor.lastUpdatedBySeed', {
                    when: formatter.formatRelativeTime(data.meta.updatedAt),
                })
              : t('kitchen:editor.lastUpdatedBy', {
                    when: formatter.formatRelativeTime(data.meta.updatedAt),
                    name: data.meta.updatedByName,
                });
    const headerMeta = [headerCategory, headerChanged]
        .filter((part): part is string => part !== undefined && part !== '')
        .join(t('kitchen:recordView.metaSeparator'));

    return (
        <IssueTrayFrame tray={trayContent} controller={issueTray}>
            <Cascade space="md" testID="kitchen-ingredient-editor-screen">
                {/*
                 * The opening: the title with its status and handle beside it, Cancel and Save at the
                 * inline end, the banners under it and one rule closing it. No trail here —
                 * `KitchenOpsShell` draws it, and this screen names its last crumb instead.
                 */}
                <View
                    testID="kitchen-ingredient-editor-screen-header"
                    className="z-auto flex-row flex-wrap items-end justify-between gap-base"
                >
                    <View className="min-w-0 shrink flex-col gap-1">
                        <View className="flex-row flex-wrap items-center gap-2.5">
                            <RNText
                                testID="kitchen-ingredient-editor-screen-title"
                                accessibilityRole="header"
                                aria-level={1}
                                className="font-display text-role-title font-bold text-content-primary text-start"
                            >
                                {title}
                            </RNText>
                            {/* Wrapped: `Badge` pins itself `self-start`, off the title's middle. */}
                            <View>
                                <Badge
                                    testID="kitchen-ingredient-editor-screen-status"
                                    {...(family.food ? {} : { variant: 'caps' as const })}
                                    tone={statusTone(data?.meta.status ?? 'draft')}
                                    label={t(statusKey(data?.meta.status ?? 'draft'))}
                                />
                            </View>
                            {guard.isDirty ? (
                                <UnsavedMark testID="kitchen-ingredient-editor-screen-dirty" />
                            ) : null}
                            {family.food || reference === '' ? null : (
                                <Text
                                    testID="kitchen-ingredient-editor-screen-identity"
                                    tone="secondary"
                                    variant="label"
                                    className="tabular-nums"
                                >
                                    {reference}
                                </Text>
                            )}
                        </View>
                        {family.food ? (
                            <View
                                testID="kitchen-ingredient-editor-screen-meta"
                                className="flex-row flex-wrap items-center gap-1"
                            >
                                {reference === '' ? null : (
                                    <Text
                                        testID="kitchen-ingredient-editor-screen-identity"
                                        tone="secondary"
                                        variant="label"
                                        className="tabular-nums"
                                    >
                                        {reference}
                                    </Text>
                                )}
                                {headerMeta === '' ? null : (
                                    <Text
                                        testID="kitchen-ingredient-editor-screen-changed"
                                        tone="secondary"
                                        variant="label"
                                    >
                                        {reference === ''
                                            ? headerMeta
                                            : `${t('kitchen:recordView.metaSeparator')}${headerMeta}`}
                                    </Text>
                                )}
                            </View>
                        ) : null}
                    </View>
                    <Inline space="xs" align="center">
                        <InlineChecksButton testID="kitchen-ingredient-checks" />
                        <Button
                            testID="kitchen-ingredient-editor-screen-back"
                            variant="secondary"
                            {...(family.food ? {} : { size: 'sm' as const })}
                            label={t('kitchen:editor.cancel')}
                            onPress={() => {
                                leaveWithoutKeeping(goBack);
                            }}
                        />
                        {/*
                         * Save in the header, as the recipe editor keeps it: no save bar at the
                         * page's foot, and no Discard — Cancel is how unsaved work is dropped.
                         * Hidden rather than always disabled on a record this caller cannot write.
                         */}
                        {platformNotice && !priceDirty ? null : (
                            <Button
                                testID="kitchen-ingredient-editor-screen-save"
                                label={t('kitchen:editor.save')}
                                iconStart={<Icon name="check" size="sm" />}
                                loading={busy}
                                // Pressable over an unconfirmed match: the notice says so.
                                disabled={!(editable || priceDirty) || currencyMissing || busy}
                                onPress={save}
                            />
                        )}
                    </Inline>
                </View>

                <IssueUnanchored testID="kitchen-ingredient-issues-loose" />

                {halfSaved === null ? null : (
                    <Callout
                        testID="kitchen-ingredient-half-saved"
                        role="alert"
                        tone="danger"
                        title={t('kitchen:newIngredient.messages.halfSaved', {
                            name: halfSaved.name,
                            count: halfSaved.parts.length,
                            parts: halfSaved.parts.join(t('kitchen:allergenBoard.summaryJoin')),
                        })}
                        actions={
                            <Button
                                testID="kitchen-ingredient-half-saved-fix"
                                variant="secondary"
                                size="sm"
                                label={t(
                                    halfSaved.photo
                                        ? 'kitchen:newIngredient.messages.choosePhoto'
                                        : 'kitchen:newIngredient.messages.openBarcodes',
                                )}
                                onPress={() => {
                                    if (halfSaved.photo) focusField('kitchen-ingredient-image');
                                    else focusField('kitchen-ingredient-barcode-code');
                                }}
                            />
                        }
                    />
                )}

                {/* `z-auto` down the column: see `FormSection` on why a View would trap a dropdown. */}
                <View className={sectionsClass}>
                    {/* ── identity ─────────────────────────────────────────────────────────────── */}
                    <FormSection
                        first
                        variant={sectionVariant}
                        testID="kitchen-ingredient-identity"
                        title={t('kitchen:forms.description')}
                    >
                        <View className="z-auto flex-row flex-wrap items-start gap-base">
                            {/*
                             * The photo leads a food record and packaging has none — a bin liner is
                             * identified by its reference, and the design draws no slot for it. Written
                             * after the record's save; see `writePhoto`.
                             */}
                            {!family.food ? null : (
                                <ImageSlot
                                    testID="kitchen-ingredient-image"
                                    uri={photo}
                                    fallback={stockPhoto}
                                    disabled={!editable}
                                    onChange={(next) => {
                                        // Clearing takes the stock picture off as well as an upload;
                                        // an upload puts it back on, server side, when it is saved.
                                        const hidden = next === null;
                                        setPhoto(next);
                                        setStockHidden(hidden);
                                        const changed =
                                            next !== (data?.photoUrl ?? null) ||
                                            (hasStockPhoto && hidden !== savedStockHidden);
                                        setPhotoDirty(changed);
                                        if (changed) guard.markDirty();
                                    }}
                                />
                            )}

                            {/*
                             * Beside the photo a food record has four half tracks, which is two 280px
                             * fields — the item pair on the first row, the filing on the second. It
                             * draws no reference field: the handle is beside the title already, and a
                             * read-only box repeating it was a field nobody could use. Packaging has no
                             * photo and opens on its handle, so the reference leads and the row takes
                             * all six.
                             */}
                            <FormGrid
                                track="half"
                                {...(family.food ? { maxColumns: 4 } : {})}
                                testID="kitchen-ingredient-identity-grid"
                            >
                                {/*
                                 * Not on a new record either: nothing has been issued yet, so the box
                                 * could only ever say "Assigned on save". The handle is beside the
                                 * title once it exists.
                                 */}
                                {family.food || isCreating ? null : referenceField}

                                {/*
                                 * One `BilingualField` rather than two inputs, because that component
                                 * owns the per-language writing direction; `row` puts the halves side
                                 * by side inside the four tracks `span={4}` claims.
                                 */}
                                <BilingualField
                                    span={4}
                                    layout="row"
                                    testID="kitchen-ingredient-name"
                                    fieldLabel={t('kitchen:list.columnItem')}
                                    placeholder={
                                        family.food
                                            ? {
                                                  en: t(
                                                      'kitchen:fields.ingredientNamePlaceholderEn',
                                                  ),
                                                  ar: t(
                                                      'kitchen:fields.ingredientNamePlaceholderAr',
                                                  ),
                                              }
                                            : {
                                                  en: t(
                                                      'kitchen:fields.packagingNamePlaceholderEn',
                                                  ),
                                                  ar: t(
                                                      'kitchen:fields.packagingNamePlaceholderAr',
                                                  ),
                                              }
                                    }
                                    value={details.name}
                                    requiredEnglish
                                    disabled={!editable}
                                    {...flagEnglish}
                                    {...(server.errorFor('name_en') === undefined ||
                                    flagEnglish.englishError !== undefined
                                        ? {}
                                        : { englishError: server.errorFor('name_en') })}
                                    {...(server.errorFor('name_ar') === undefined
                                        ? {}
                                        : { arabicError: server.errorFor('name_ar') })}
                                    arabicAside={aiMark(
                                        'kitchen-ingredient-name-ar-ai',
                                        arabicFromAi !== null && details.name.ar === arabicFromAi,
                                    )}
                                    onChange={(next) => {
                                        edit({ name: next });
                                    }}
                                />

                                <Select
                                    span={2}
                                    testID="kitchen-ingredient-category"
                                    id="kitchen-ingredient-category"
                                    label={t('kitchen:fields.category')}
                                    labelAside={aiMark(
                                        'kitchen-ingredient-category-ai',
                                        categoryFromAi,
                                    )}
                                    placeholder={t('kitchen:fields.categoryPlaceholder')}
                                    searchable
                                    required
                                    // Locked for a family whose branch is the family - see
                                    // `categoryOptions`.
                                    disabled={!editable || family.categoryCode !== ''}
                                    options={categoryOptions}
                                    value={
                                        details.categoryCode === '' ? null : details.categoryCode
                                    }
                                    {...flag(
                                        'category',
                                        t('kitchen:newIngredient.messages.category'),
                                    )}
                                    {...server.flag('ingredient_category_id')}
                                    onChange={(next) => {
                                        // Changing the parent invalidates the leaf: a sub-category
                                        // from the previous branch would be refused on save.
                                        edit({ categoryCode: next, subcategoryCode: '' });
                                    }}
                                />

                                <Select
                                    span={2}
                                    testID="kitchen-ingredient-subcategory"
                                    id="kitchen-ingredient-subcategory"
                                    {...server.flag('ingredient_subcategory_id')}
                                    label={t('kitchen:fields.subcategory')}
                                    labelAside={aiMark(
                                        'kitchen-ingredient-subcategory-ai',
                                        subcategoryFromAi,
                                    )}
                                    placeholder={t('kitchen:fields.subcategoryPlaceholder')}
                                    searchable
                                    disabled={!editable || details.categoryCode === ''}
                                    options={subcategoryOptions}
                                    value={
                                        details.subcategoryCode === ''
                                            ? 'none'
                                            : details.subcategoryCode
                                    }
                                    onChange={(next) => {
                                        edit({ subcategoryCode: next === 'none' ? '' : next });
                                    }}
                                />

                                <TextInputField
                                    span={4}
                                    testID="kitchen-ingredient-made-from"
                                    id="kitchen-ingredient-made-from"
                                    label={t('kitchen:fields.composition')}
                                    hint={t('kitchen:fields.compositionHint')}
                                    size="sm"
                                    multiline
                                    maxLength={2000}
                                    value={details.composition}
                                    disabled={!editable}
                                    {...server.flag('composition')}
                                    onChangeText={(next) => {
                                        edit({ composition: next });
                                    }}
                                />
                            </FormGrid>
                        </View>
                        {isCreating && family.food ? (
                            <IngredientAssistPanel
                                name={details.name.en}
                                state={assistState}
                                onFill={() => {
                                    runAssist(true);
                                }}
                                onStop={stopAssist}
                                onJump={(target) => {
                                    if (target === 'nutrition') goToTarget(NEED_TARGET.nutrition);
                                    else if (target === 'allergens')
                                        goToTarget(NEED_TARGET.allergens);
                                    else
                                        focusField(
                                            target === 'arabic'
                                                ? 'kitchen-ingredient-name-ar'
                                                : target === 'category'
                                                  ? 'kitchen-ingredient-category'
                                                  : 'kitchen-ingredient-unit',
                                        );
                                }}
                            />
                        ) : null}
                    </FormSection>

                    {/* ── measurement & cost / pack ────────────────────────────────────────────── */}
                    <FormSection
                        variant={sectionVariant}
                        testID="kitchen-ingredient-measurement"
                        title={t(
                            family.food
                                ? 'kitchen:editor.sectionMeasurement'
                                : 'kitchen:forms.pack',
                        )}
                    >
                        <FormGrid track="half" testID="kitchen-ingredient-measurement-grid">
                            {unitFields}

                            {/*
                             * `QuantityInput`, not `TextInputField`: every figure on this screen is set
                             * in the mono role, flush to the trailing edge (§1.2). The currency rides in
                             * the unit slot as a static suffix — a price carrying its own currency is a
                             * string no cost cascade can multiply.
                             */}
                            {/*
                             * What one stock unit costs today. Typed for stock with no delivery behind
                             * it; the next delivery with a price moves it.
                             */}
                            {!family.food ? null : (
                                <QuantityInput
                                    testID="kitchen-ingredient-unit-price"
                                    id="kitchen-ingredient-unit-price"
                                    size="sm"
                                    readOnly={!canViewCosts}
                                    disabled={canViewCosts && !priceEditable}
                                    label={t('kitchen:fields.unitPrice')}
                                    placeholder={
                                        canViewCosts
                                            ? t('kitchen:fields.unitPricePlaceholder')
                                            : t('kitchen:ops.stock.lastPurchaseHidden')
                                    }
                                    value={details.unitPrice}
                                    {...(currency === null || !canViewCosts
                                        ? {}
                                        : {
                                              unit: t('kitchen:fields.unitPricePer', {
                                                  currency,
                                                  unit: t(unitShortKey(details.measurementUnit)),
                                              }),
                                          })}
                                    {...flag('unit-price', t('kitchen:sale.priceInvalid'))}
                                    {...(openNeed('price') === undefined
                                        ? priceHint === undefined
                                            ? {}
                                            : { hint: priceHint }
                                        : { warning: openNeed('price')?.message })}
                                    onChangeText={(next) => {
                                        if (isCreating) {
                                            edit({ unitPrice: next });
                                            return;
                                        }
                                        setDetails({ ...details, unitPrice: next });
                                        setPriceDirty(true);
                                        guard.markDirty();
                                    }}
                                />
                            )}

                            {/*
                             * What one item holds, in two cells: the figure and its unit. Packaging
                             * only — a cap or a label holds nothing and leaves it blank.
                             */}
                            {family.food ? null : (
                                <QuantityInput
                                    testID="kitchen-ingredient-capacity"
                                    id="kitchen-ingredient-capacity"
                                    size="sm"
                                    label={t('kitchen:forms.holds')}
                                    placeholder={t('kitchen:fields.quantityPlaceholder')}
                                    value={packaging.capacity}
                                    disabled={!editable}
                                    {...server.flag('capacity_quantity')}
                                    onChangeText={(next) => {
                                        editPackaging({ capacity: next });
                                    }}
                                />
                            )}
                            {family.food ? null : (
                                <Select
                                    testID="kitchen-ingredient-capacity-unit"
                                    id="kitchen-ingredient-capacity-unit"
                                    label={t('kitchen:forms.holdsUnit')}
                                    placeholder={t('kitchen:fields.unitPlaceholder')}
                                    disabled={!editable}
                                    options={adminUnitsWith(packaging.capacityUnit).map((unit) => ({
                                        value: unit,
                                        label: t(unitShortKey(unit)),
                                    }))}
                                    value={packaging.capacityUnit}
                                    onChange={(next) => {
                                        editPackaging({ capacityUnit: next as MeasureUnit });
                                    }}
                                />
                            )}

                            {gramsField}
                        </FormGrid>
                        {/*
                         * Purchase side: kept out of cost, because the kitchen reclaims it. The
                         * kitchen's own setting, library rows included; it saves where it stands.
                         */}
                        {isCreating || data === undefined ? null : (
                            <TvaSupplierSwitch ingredientId={data.id} disabled={!canManage} />
                        )}
                    </FormSection>

                    {/* ── cost (packaging) ─────────────────────────────────────────────────────── */}
                    {family.food ? null : (
                        <FormSection
                            variant={sectionVariant}
                            testID="kitchen-ingredient-cost"
                            title={t('kitchen:forms.cost')}
                        >
                            <FormGrid track="half" testID="kitchen-ingredient-cost-grid">
                                <QuantityInput
                                    testID="kitchen-ingredient-pack-price"
                                    id="kitchen-ingredient-pack-price"
                                    size="sm"
                                    label={t('kitchen:packaging.columnPackPrice')}
                                    placeholder={t('kitchen:fields.unitPricePlaceholder')}
                                    value={packaging.packPrice}
                                    disabled={!editable}
                                    {...priceUnit}
                                    {...flag('pack-price', t('kitchen:sale.priceInvalid'))}
                                    {...server.flag('purchase_price_amount')}
                                    {...(openNeed('price') === undefined
                                        ? {}
                                        : { warning: openNeed('price')?.message })}
                                    onChangeText={(next) => {
                                        editPackaging({ packPrice: next });
                                    }}
                                />
                                <QuantityInput
                                    testID="kitchen-ingredient-waste"
                                    id="kitchen-ingredient-waste"
                                    size="sm"
                                    label={t('kitchen:forms.waste')}
                                    placeholder={t('kitchen:fields.percentPlaceholder')}
                                    unit="%"
                                    value={packaging.wastePercent}
                                    disabled={!editable}
                                    {...(wasteHigh
                                        ? {
                                              warning: t('kitchen:forms.aboveWaste', {
                                                  percent: WASTE_WARNING_PERCENT,
                                              }),
                                          }
                                        : {})}
                                    {...server.flag('waste_percent')}
                                    onChangeText={(next) => {
                                        editPackaging({ wastePercent: withoutMinus(next) });
                                    }}
                                />
                                {/*
                                 * The derived third cell, in the `readOnly` variant — a figure on the
                                 * sunken fill, in a field's shape, that nobody types into.
                                 */}
                                <QuantityInput
                                    testID="kitchen-ingredient-cost-per-item"
                                    id="kitchen-ingredient-cost-per-item"
                                    size="sm"
                                    readOnly
                                    label={t('kitchen:forms.costPerItem')}
                                    placeholder={t('kitchen:sale.marginUnavailable')}
                                    {...priceUnit}
                                    value={
                                        costPerItem === null
                                            ? ''
                                            : formatter.formatNumber(costPerItem, {
                                                  minimumFractionDigits: 2,
                                                  maximumFractionDigits: 2,
                                              })
                                    }
                                    onChangeText={() => undefined}
                                />
                            </FormGrid>
                        </FormSection>
                    )}

                    {/* ── sale (food) ──────────────────────────────────────────────────────────── */}
                    {!family.food ? null : (
                        <FormSection
                            variant={sectionVariant}
                            testID="kitchen-ingredient-sale"
                            title={t('kitchen:sale.title')}
                        >
                            <Stack space="sm">
                                <Switch
                                    testID="kitchen-ingredient-sellable"
                                    id="kitchen-ingredient-sellable"
                                    label={t('kitchen:sale.toggleLabel')}
                                    checked={details.isSellable}
                                    disabled={!editable}
                                    onChange={(next) => {
                                        edit({ isSellable: next });
                                    }}
                                />

                                {/*
                                 * The prices appear only while the ingredient is sold. They are not
                                 * cleared on toggling off: an ingredient taken off sale for a season
                                 * keeps the prices it had, and re-listing it is one switch.
                                 */}
                                {details.isSellable ? (
                                    <FormGrid track="half" testID="kitchen-ingredient-sale-grid">
                                        <QuantityInput
                                            testID="kitchen-ingredient-b2b-price"
                                            id="kitchen-ingredient-b2b-price"
                                            size="sm"
                                            label={t('kitchen:sale.b2bPrice')}
                                            placeholder={t('kitchen:fields.unitPricePlaceholder')}
                                            value={details.b2bPrice}
                                            disabled={!editable}
                                            {...priceUnit}
                                            {...flag('b2b-price', t('kitchen:sale.priceInvalid'))}
                                            {...server.flag('b2b_price_amount')}
                                            onChangeText={(next) => {
                                                edit({ b2bPrice: next });
                                            }}
                                        />
                                        <QuantityInput
                                            testID="kitchen-ingredient-b2c-price"
                                            id="kitchen-ingredient-b2c-price"
                                            size="sm"
                                            label={t('kitchen:sale.b2cPrice')}
                                            placeholder={t('kitchen:fields.unitPricePlaceholder')}
                                            value={details.b2cPrice}
                                            disabled={!editable}
                                            {...priceUnit}
                                            {...flag('b2c-price', t('kitchen:sale.priceInvalid'))}
                                            {...server.flag('b2c_price_amount')}
                                            onChangeText={(next) => {
                                                edit({ b2cPrice: next });
                                            }}
                                        />
                                        {/*
                                         * A dash rather than a stand-in figure when the sum cannot
                                         * be stated: a `0.0` would claim the margin is nil.
                                         */}
                                        <View
                                            testID="kitchen-ingredient-margin"
                                            className="flex-col gap-1"
                                        >
                                            <Text variant="label" tone="secondary">
                                                {t('kitchen:sale.margin')}
                                            </Text>
                                            <View className="h-control-sm flex-row items-center gap-4">
                                                {(
                                                    [
                                                        [
                                                            'b2b',
                                                            t('kitchen:sale.marginB2b'),
                                                            margin,
                                                        ],
                                                        [
                                                            'b2c',
                                                            t('kitchen:sale.marginB2c'),
                                                            marginB2c,
                                                        ],
                                                    ] as const
                                                ).map(([key, label, value]) => (
                                                    <View
                                                        key={key}
                                                        className="flex-row items-baseline gap-1.5"
                                                    >
                                                        <Text variant="caption" tone="secondary">
                                                            {label}
                                                        </Text>
                                                        <Text
                                                            testID={`kitchen-ingredient-margin-${key}`}
                                                            variant="strong"
                                                            tone={
                                                                value === null
                                                                    ? 'secondary'
                                                                    : 'primary'
                                                            }
                                                            className="tabular-nums"
                                                        >
                                                            {value === null
                                                                ? t(
                                                                      'kitchen:sale.marginUnavailable',
                                                                  )
                                                                : `${formatter.formatNumber(value, {
                                                                      minimumFractionDigits: 1,
                                                                      maximumFractionDigits: 1,
                                                                      signDisplay: 'exceptZero',
                                                                  })}%`}
                                                        </Text>
                                                    </View>
                                                ))}
                                            </View>
                                        </View>
                                    </FormGrid>
                                ) : null}
                            </Stack>
                        </FormSection>
                    )}

                    {/* ── nutrition · 100 g (food) ─────────────────────────────────────────────── */}
                    {!family.food ? null : (
                        <FormSection
                            variant={sectionVariant}
                            testID="kitchen-ingredient-nutrition"
                            nativeID={SECTION_ID.nutrition}
                            title={t('kitchen:forms.nutritionTitle')}
                            {...(nutritionDerived === null && editable && !isPackaging
                                ? {
                                      description: `${t('kitchen:nutritionLookup.serverManaged')} ${t('kitchen:nutritionLookup.allergensSeparate')}`,
                                  }
                                : {})}
                            aside={
                                /*
                                 * Where the figures stand, as labels on the heading rather than a
                                 * paragraph under it: derived from a recipe, read from the shared
                                 * library, flagged as an estimate, or not recorded at all.
                                 */
                                <Inline space="xs" align="center" wrap>
                                    {nutritionDerived !== null ? (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-nutrition-derived"
                                            tone="info"
                                            label={t('kitchen:nutritionFacts.derivedBadge')}
                                        />
                                    ) : data?.organisationId === null ? (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-nutrition-source"
                                            tone="info"
                                            label={t('kitchen:composition.fromDatabase')}
                                        />
                                    ) : typedNutrition !== null ? (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-nutrition-by-hand"
                                            tone="info"
                                            label={t('kitchen:newIngredient.nutrition.byHand')}
                                        />
                                    ) : nutritionMatch !== null ||
                                      (data?.per100g != null && savedNutrition !== undefined) ? (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-nutrition-usda"
                                            tone="info"
                                            label={t('kitchen:newIngredient.nutrition.fromUsda')}
                                        />
                                    ) : null}
                                    {details.nutritionEstimated ? (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-nutrition-estimated-badge"
                                            tone="warning"
                                            label={t('kitchen:nutritionFacts.estimatedBadge')}
                                        />
                                    ) : null}
                                    {nutritionEmpty ? (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-nutrition-empty"
                                            tone={attempted ? 'danger' : 'warning'}
                                            label={t(
                                                attempted
                                                    ? 'kitchen:newIngredient.nutrition.noMatch'
                                                    : 'kitchen:newIngredient.nutrition.noFigures',
                                            )}
                                        />
                                    ) : null}
                                </Inline>
                            }
                        >
                            <NeedLine
                                nativeID={NEED_TARGET.nutrition}
                                message={openNeed('nutrition')?.message}
                            />
                            {nutritionDerived === null ? (
                                <Stack space="sm">
                                    {/*
                                     * The same cards the recipe's technical sheet draws — one shape
                                     * for an ingredient's nutrition and a recipe's, which is how the
                                     * design sets them. Read from the record, never typed: see the
                                     * file header.
                                     */}
                                    {typedNutrition === null ? (
                                        <DerivedPanel
                                            testID="kitchen-ingredient-nutrition-grid"
                                            variant="tiles"
                                            figures={figures}
                                            emptyValue={t('kitchen:sale.marginUnavailable')}
                                        />
                                    ) : null}

                                    {/* Where the saved figures came from: data, so it stays on the page. */}
                                    {data?.nutritionNote == null ? null : (
                                        <Text tone="secondary" variant="caption">
                                            {data.nutritionNote}
                                        </Text>
                                    )}
                                    {editable && !isPackaging ? (
                                        <NutritionReferencePicker
                                            key={String(data?.id ?? 'new')}
                                            name={details.name.en}
                                            value={nutritionMatch}
                                            suggestion={
                                                assistForName?.nutrition ??
                                                // The quick add's stored pick, offered — never chosen.
                                                (data?.pendingNutrition?.suggestion == null
                                                    ? undefined
                                                    : {
                                                          candidates: [
                                                              data.pendingNutrition.suggestion,
                                                          ],
                                                          pick: 0,
                                                          relation: null,
                                                          reason: null,
                                                      })
                                            }
                                            searching={assistSearching}
                                            autoSearch={searchFallback}
                                            {...(savedNutrition === undefined
                                                ? {}
                                                : { saved: savedNutrition })}
                                            {...(attempted && nutritionMissing
                                                ? {
                                                      error: t(
                                                          'kitchen:newIngredient.nutrition.required',
                                                      ),
                                                  }
                                                : {})}
                                            typed={typedNutrition}
                                            onTypedChange={(next) => {
                                                edit({ typedNutrition: next });
                                            }}
                                            {...(data?.per100g == null
                                                ? {}
                                                : { savedAmounts: data.per100g.amounts })}
                                            attempted={attempted}
                                            onChange={(next) => {
                                                setNutritionMatch(next);
                                                setDetailsDirty(true);
                                                guard.markDirty();
                                            }}
                                        />
                                    ) : null}
                                </Stack>
                            ) : (
                                <DerivedPanel
                                    testID="kitchen-ingredient-nutrition-panel"
                                    variant="tiles"
                                    figures={figures}
                                    emptyValue={t('kitchen:sale.marginUnavailable')}
                                />
                            )}
                        </FormSection>
                    )}

                    {/* ── allergens (food) ─────────────────────────────────────────────────────── */}
                    {!family.food ? null : (
                        <FormSection
                            variant={sectionVariant}
                            testID="kitchen-ingredient-allergens"
                            nativeID={SECTION_ID.allergens}
                            title={t('kitchen:forms.allergensTitle')}
                            {...(editable
                                ? { description: t('kitchen:allergenLookup.guidance') }
                                : {})}
                            aside={
                                <Inline space="xs" align="center" wrap>
                                    {editable ? null : (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-allergens-source"
                                            tone="info"
                                            label={t('kitchen:composition.fromDatabase')}
                                        />
                                    )}
                                    {isCreating
                                        ? allergenHeadingBadges(
                                              allergenAnswer,
                                              {
                                                  attempted,
                                                  needsAnswer:
                                                      assistState.kind === 'done' &&
                                                      assistState.allergens === 'answer',
                                              },
                                              t,
                                          ).map((badge) => (
                                              <Badge
                                                  key={badge.key}
                                                  variant="label"
                                                  icon={null}
                                                  testID={`kitchen-ingredient-allergens-badge-${badge.key}`}
                                                  tone={badge.tone}
                                                  label={badge.label}
                                              />
                                          ))
                                        : null}
                                    {/* Checked and empty: said on the heading, where the eye lands. */}
                                    {allergenFree ? (
                                        <Badge
                                            variant="label"
                                            testID="kitchen-ingredient-allergens-none-badge"
                                            tone="success"
                                            label={t('kitchen:allergens.noneBadge')}
                                        />
                                    ) : null}
                                </Inline>
                            }
                        >
                            <NeedLine
                                nativeID={NEED_TARGET.allergens}
                                message={openNeed('allergens')?.message}
                            />
                            {isCreating && classes.data !== undefined ? (
                                <AllergenAnswerPanel
                                    name={details.name.en}
                                    classes={classes.data}
                                    value={allergenAnswer}
                                    onChange={(next) => {
                                        setAllergenAnswer(next);
                                        guard.markDirty();
                                    }}
                                    suggestion={assistForName?.allergens}
                                    searching={assistSearching}
                                    autoSearch={searchFallback}
                                    disabled={!editable}
                                    {...(attempted && allergensMissing
                                        ? {
                                              error: t(
                                                  allergenAnswer?.kind === 'hand'
                                                      ? 'kitchen:newIngredient.allergens.handEmpty'
                                                      : 'kitchen:newIngredient.allergens.required',
                                              ),
                                          }
                                        : {})}
                                />
                            ) : null}
                            {editable && data !== undefined && classes.data !== undefined ? (
                                <IngredientAllergenEditor
                                    key={`${data.allergenReviewToken ?? ''}-${String(data.meta.lockVersion)}-${allergens
                                        .map((m) => `${String(m.allergenCode)}:${m.containment}`)
                                        .join(
                                            ',',
                                        )}-${String(data.allergensAssessedClear === true)}`}
                                    ingredient={data}
                                    classes={classes.data}
                                    onDirtyChange={setAllergensDirty}
                                    hideUnassessed
                                />
                            ) : isCreating ? null : allergenFree ? (
                                <Tag
                                    testID="kitchen-ingredient-allergens-none"
                                    tone="success"
                                    label={t('kitchen:allergens.noneBadge')}
                                />
                            ) : allergens.length === 0 ? (
                                // An em dash, not a sentence: "none recorded" and "free of all
                                // fourteen" are different claims, and this panel can state neither.
                                <Text
                                    testID="kitchen-ingredient-allergens-none"
                                    variant="mono"
                                    tone="secondary"
                                >
                                    {t('kitchen:list.noValue')}
                                </Text>
                            ) : (
                                <DerivedPanel
                                    testID="kitchen-ingredient-composition"
                                    figures={[]}
                                    emptyValue={t('kitchen:sale.marginUnavailable')}
                                    chips={allergens.map((mapping) => {
                                        const code = String(mapping.allergenCode);
                                        const known = classByCode.get(code);
                                        // `contains` and `may_contain` are two different claims and
                                        // never one colour: the tone separates them, and the class
                                        // name carries the rest.
                                        const tone: TagTone =
                                            mapping.containment === 'contains'
                                                ? 'danger'
                                                : 'warning';

                                        return (
                                            <Tag
                                                key={code}
                                                testID={`kitchen-ingredient-allergen-${code}`}
                                                tone={tone}
                                                label={
                                                    known === undefined
                                                        ? code
                                                        : displayName(known.name, locale).value
                                                }
                                            />
                                        );
                                    })}
                                />
                            )}
                        </FormSection>
                    )}

                    {/* ── diets (food) ─ what a recipe's diets are worked out from ─────────────── */}
                    {!family.food ? null : (
                        <FormSection
                            variant={sectionVariant}
                            testID="kitchen-ingredient-diets"
                            title={t('kitchen:fields.diets')}
                            {...(editable ? { description: t('kitchen:fields.dietsHint') } : {})}
                            {...(editable
                                ? {
                                      actions: (
                                          <Button
                                              testID="kitchen-ingredient-diets-ask"
                                              variant="assist"
                                              size="sm"
                                              iconStart={<Icon name="sparkle" size="sm" />}
                                              label={t('kitchen:assist.askDiets')}
                                              loading={
                                                  dietAssist.isPending ||
                                                  (isCreating && assist.isPending)
                                              }
                                              disabled={
                                                  isCreating && details.name.en.trim().length < 2
                                              }
                                              onPress={askDiets}
                                          />
                                      ),
                                  }
                                : {})}
                        >
                            {editable ? (
                                <View
                                    testID="kitchen-ingredient-diets-options"
                                    className="flex-row flex-wrap gap-2"
                                >
                                    {INGREDIENT_DIETS.map((diet) => (
                                        <Checkbox
                                            shape="card"
                                            key={diet}
                                            testID={`kitchen-ingredient-diet-${diet}`}
                                            label={t(dietClassificationKey(diet))}
                                            checked={details.diets?.includes(diet) ?? false}
                                            onChange={(selected) => {
                                                const chosen = details.diets ?? [];
                                                edit({
                                                    diets: INGREDIENT_DIETS.filter((entry) =>
                                                        entry === diet
                                                            ? selected
                                                            : chosen.includes(entry),
                                                    ),
                                                });
                                            }}
                                        />
                                    ))}
                                </View>
                            ) : details.diets === null || details.diets.length === 0 ? (
                                <Text
                                    testID="kitchen-ingredient-diets-none"
                                    variant="mono"
                                    tone="secondary"
                                >
                                    {t('kitchen:list.noValue')}
                                </Text>
                            ) : (
                                <Inline space="xs" wrap>
                                    {details.diets.map((diet) => (
                                        <Badge
                                            key={diet}
                                            testID={`kitchen-ingredient-diet-${diet}`}
                                            tone="info"
                                            label={t(dietClassificationKey(diet))}
                                        />
                                    ))}
                                </Inline>
                            )}
                        </FormSection>
                    )}

                    {/*
                     * ── barcodes ─ the kitchen's own rows, written on the spot rather than by Save, so
                     * a platform record and packaging have them too. A code needs an ingredient to
                     * point at, so on the new form they wait in the form and its first save writes them.
                     */}
                    {parsed !== null ? (
                        <IngredientBarcodesSection
                            ingredientId={parsed}
                            defaultUnit={details.measurementUnit}
                            canManage={canManage}
                            variant={sectionVariant}
                        />
                    ) : isCreating && editable ? (
                        <PendingIngredientBarcodesSection
                            pending={pendingBarcodes}
                            onChange={(next) => {
                                setPendingBarcodes(next);
                                guard.markDirty();
                            }}
                            defaultUnit={details.measurementUnit}
                            variant={sectionVariant}
                        />
                    ) : null}
                </View>

                <LeaveDialog guard={guard} testID="kitchen-ingredient-editor-screen" />

                <ConflictDialog
                    open={concurrency.conflict !== null}
                    detail={concurrency.conflict?.failure.message}
                    onKeepEditing={concurrency.keepEditing}
                    onReload={concurrency.reload}
                    testID="kitchen-ingredient-editor-screen"
                />
            </Cascade>
        </IssueTrayFrame>
    );
}

/**
 * What a recipe needs from this section, said at the top of it — the line a fix lands on
 * (`NEED_TARGET`). Nothing at all once it is done, or when no recipe asked.
 */
function NeedLine({
    message,
    nativeID,
}: {
    readonly message: string | undefined;
    readonly nativeID: string;
}) {
    // Nothing to say, but still the section's anchor: the tray's cards scroll here.
    if (message === undefined) return <View nativeID={nativeID} />;
    return (
        <View nativeID={nativeID} testID={nativeID} className="flex-row items-center gap-tight">
            <Icon name="warning" size="sm" className="text-warning-strong" />
            <Text variant="label" tone="warning">
                {message}
            </Text>
        </View>
    );
}

/**
 * Which section a tray card belongs to, by its key: the editor's tray is inline, so each card is
 * drawn beside that section's title (the FormSection whose testID this is). A card no section
 * claims — a refused save, the platform notice — goes to the row under the header.
 */
function ingredientIssueAnchor(key: string, food: boolean): string | undefined {
    if (key === 'name' || key === 'category') return 'kitchen-ingredient-identity';
    // Food's price stands with its units; only packaging has a Cost section.
    if (key === 'unit-price') return 'kitchen-ingredient-measurement';
    if (key === 'price') return food ? 'kitchen-ingredient-measurement' : 'kitchen-ingredient-cost';
    if (key === 'pack-price' || key === 'waste') return 'kitchen-ingredient-cost';
    if (key === 'b2b-price' || key === 'b2c-price' || key === 'currency')
        return 'kitchen-ingredient-sale';
    // `reference` is the nutrition match waiting to be confirmed, so it sits where the match is.
    if (key === 'nutrition' || key === 'pending-nutrition' || key === 'reference')
        return 'kitchen-ingredient-nutrition';
    if (key === 'allergens' || key === 'quarantine') return 'kitchen-ingredient-allergens';
    return undefined;
}
