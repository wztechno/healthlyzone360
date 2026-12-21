import { PRODUCTION_MODES, isValidationFailure } from '@healthy360/api-client/contracts';
import type {
    LocalisedText,
    MealAdmin,
    MeasurementUnitOption,
    ProductionMode,
} from '@healthy360/api-client/contracts';
import {
    Badge,
    BilingualField,
    Button,
    Callout,
    Dialog,
    ErrorState,
    FilterChip,
    FormGrid,
    FormSection,
    FormSkeleton,
    Icon,
    InfoTip,
    Inline,
    InlineChecksButton,
    IssueTrayFrame,
    IssueUnanchored,
    Select,
    Stack,
    Switch,
    Text,
    TextInputField,
    useIssueGroup,
    useIssueTrayController,
    useToast,
} from '@healthy360/design-system';
import type { IssueCardItem, IssuePassedItem, SelectOption } from '@healthy360/design-system';
import { MEAL_TYPES } from '@healthy360/domain-types';
import type { DietClassification, MealId, MealType } from '@healthy360/domain-types';
import { useLocale } from '@healthy360/i18n';
import { useRouter } from 'expo-router';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Gate, useCan } from '../../access/gate.tsx';
import { DishOptionsSection } from './dish-options-section.tsx';
import { toFailure } from '../../data/hooks.ts';
import { useDishOptionsQuery } from '../../data/order-desk-hooks.ts';
import {
    ingredientsFromPages,
    useAdminMealQuery,
    useIngredientsQuery,
    usePublishMealMutation,
    useRetireMealMutation,
    useSetMealAvailabilityMutation,
    useUpdateMealMutation,
} from '../../data/kitchen-admin-hooks.ts';
import { useProcurementReferenceQuery } from '../../data/kitchen-ops-hooks.ts';
import {
    MealAvailabilityEditor,
    availabilityErrors,
    emptyAvailabilityDay,
} from './catalogue-row-editors.tsx';
import type { AvailabilityColumn, AvailabilityDraft } from './catalogue-row-editors.tsx';
import { EditorFrame } from './editor-frame.tsx';
import {
    CATALOGUE_MANAGE_PERMISSION,
    CATALOGUE_VIEW_PERMISSION,
    INVENTORY_VIEW_PERMISSION,
} from './entity-registry.ts';
import { focusField, focusSection } from './field-focus.ts';
import { withReturnTo } from '../../navigation/return-to.ts';
import { useHostSave } from './host-save.ts';
import type { RegisterHostSave } from './host-save.ts';
import {
    adminReferenceUnits,
    displayName,
    isTranslationIncomplete,
    mealTypeKey,
    parseClockTime,
    parseQuantity,
    parseWholeNumber,
    unitCodeLabel,
    unitDimension,
    unitKey,
} from './format.ts';
import { AllergenAssessmentCallout, AssessmentBadges } from './catalogue/allergen-assessment.tsx';
import { stockBlockersSentence } from './catalogue/recipe-columns.tsx';
import { allergenLabel } from './ops-format.ts';
import {
    PacksHostContext,
    packsIssueLabel,
    packsIssuesFromRefusal,
} from './packs-prices-section.tsx';
import { serverFieldErrors } from './server-field-errors.ts';
import { TvaSwitch } from './tva-switch.tsx';
import { useNudgeOnRefusal } from './tray-nudge.ts';
import { useOptimisticConcurrency } from './use-optimistic-concurrency.ts';
import { useUnsavedGuard } from './use-unsaved-guard.ts';

/**
 * A meal's listing — the Selling tab of its page, and the one form in this workspace whose save a
 * shopper can see.
 *
 * ## The page is the recipe
 *
 * A meal's page is its recipe's in the recipe book (`/kitchen/recipes/{recipe}`,
 * `RecipeBookEditScreen`): the recipe the meal is made from, with this listing on a tab of its own,
 * exactly as a sauce's is. So nothing here chooses a recipe — the page already is one — and nothing
 * here creates a meal: the recipe's first save writes the listing that sells it. What stays is
 * everything about the dish *as sold*: its name on the menu, the portion, when in the day it sits,
 * the days it can be ordered, and whether it is public.
 *
 * ## Publication is the whole point of the screen
 *
 * A published meal is in `marketplace.listMeals` and on its own public page; a draft one is invisible
 * outside the kitchen. In this world that is literally true rather than a claim about a future
 * backend — admin and consumer read one store — so the publish dialog states the consequence, lists
 * the allergen label about to go public, and the editor offers a link straight to the public page
 * afterwards. That link is not decoration: it is the shortest way for the person who pressed the
 * button to check that what they published is what a customer now sees.
 *
 * ## Two things are read-only here, each for its own reason (the margin went to Packs & prices)
 *
 * 1. **Allergens.** `MealAdmin.allergens` is frozen at publication from the recipe version's
 *    declaration and the contract has no meal-level setter. Editing a meal's label directly is
 *    exactly the food-safety hole the derivation exists to close, so the panel names its provenance —
 *    the recipe and the version — and links to the place the label can actually be changed.
 * 2. **Channel availability.** `setProductChannelAvailability` is a *product* method. Meals carry
 *    channels on the read shape with no writer, so they are shown as a fact.
 *
 * ## Availability is a calendar, not a rule
 *
 * `setMealAvailability` takes days keyed by `YYYY-MM-DD`. See `../catalogue-row-editors.tsx`: the
 * editor renders exactly that and invents no recurrence the contract cannot store.
 */

/* ------------------------------------------------------------------------------------------------
 * Working copies
 * ---------------------------------------------------------------------------------------------- */

/** The "no shelf of its own" answer of the produced-item picker. Never a real identifier. */
const NO_INGREDIENT = '__none__';

/** The "not stated" answer of the production-mode picker. `production_mode` is nullable. */
const NO_MODE = '__unset__';

/**
 * The free-from tags and the allergen classes that contradict each one, any containment — a copy of
 * `CatalogueItemService::FREE_FROM`. The server refuses to save or publish a contradicting tag and
 * the marketplace drops one already stored; this copy only draws the warning.
 */
const FREE_FROM: Partial<Record<DietClassification, readonly string[]>> = {
    gluten_free: ['gluten'],
    dairy_free: ['milk'],
    nut_free: ['tree_nut', 'peanut'],
};

/**
 * The meal's free-from tags its current label, or a choice it offers, contradicts, with the classes
 * that do — the server's `CatalogueItemService::labelAllergenCodes()`.
 */
function freeFromClashes(meal: MealAdmin, choiceAllergens: readonly string[]) {
    const label = [...meal.allergens.map(String), ...choiceAllergens];
    return meal.dietClassifications.flatMap((tag) => {
        const codes = (FREE_FROM[tag] ?? []).filter((code) => label.includes(code));
        return codes.length === 0 ? [] : [{ tag, codes }];
    });
}

/** The meal's diet tags less the ones its label contradicts, which the server would refuse. */
function tagsTheLabelAllows(
    meal: MealAdmin,
    choiceAllergens: readonly string[],
): readonly DietClassification[] {
    const clashing = freeFromClashes(meal, choiceAllergens).map((clash) => clash.tag);
    return meal.dietClassifications.filter((tag) => !clashing.includes(tag));
}

/**
 * The catalogue string each production mode is named by.
 *
 * A record rather than a template, for the reason `mealTypeKey` is a function in `format.ts`:
 * `pnpm gen:i18n-keys` reads literal keys, and a key assembled by interpolation is invisible to it.
 */
const PRODUCTION_MODE_KEYS: Record<ProductionMode, string> = {
    production: 'kitchen:meals.productionModeProduction',
    supplier: 'kitchen:meals.productionModeSupplier',
    both: 'kitchen:meals.productionModeBoth',
};

/**
 * Diet classifications are **not** here, and that is a scoping decision rather than an oversight.
 *
 * The handoff for this screen draws three sections and none of them is a diet filter, so the chips
 * that used to edit `dietClassifications` are gone. The field itself is untouched: every write below
 * sends back the value the server already holds, so a meal classified elsewhere keeps its
 * classification through a save made here. Nothing on this screen can set one, and nothing on this
 * screen can clear one either.
 *
 * The same is true of `channelAvailability`, which was only ever displayed — `setProductChannel-
 * Availability` is a product method and meals carry channels read-only.
 */
interface DetailsDraft {
    readonly name: LocalisedText;
    readonly description: LocalisedText;
    readonly portionFactor: string;
    /**
     * The finished-stock chain (PROD1), in the order the server checks it: a
     * kitchen that produces the meal, an ingredient its batches make, the opt-in
     * itself, and how much of that ingredient one sold unit is.
     *
     * `netContentQuantity` is the person's own text while they type, like
     * `portionFactor` above — parsed once, on save.
     */
    readonly productionMode: ProductionMode | null;
    readonly ingredientId: string | null;
    readonly sellsFromFinishedStock: boolean;
    readonly netContentQuantity: string;
    readonly netContentUnitId: string | null;
    readonly mealTypes: readonly MealType[];
    /** A sale adds the kitchen's TVA on top of the (pre-TVA) price. */
    readonly tvaApplies: boolean;
}

const EMPTY_DETAILS: DetailsDraft = {
    name: { en: '', ar: '' },
    description: { en: '', ar: '' },
    portionFactor: '1',
    productionMode: null,
    ingredientId: null,
    sellsFromFinishedStock: false,
    netContentQuantity: '',
    netContentUnitId: null,
    mealTypes: [],
    tvaApplies: false,
};

function detailsFrom(meal: MealAdmin): DetailsDraft {
    return {
        name: meal.name,
        description: meal.description,
        portionFactor: String(meal.portionFactor),
        productionMode: meal.productionMode,
        ingredientId: meal.ingredientId,
        sellsFromFinishedStock: meal.sellsFromFinishedStock,
        netContentQuantity: meal.netContentQuantity ?? '',
        netContentUnitId: meal.netContentUnitId,
        mealTypes: meal.mealTypes,
        tvaApplies: meal.tvaApplies ?? false,
    };
}

/**
 * Draft rows in the shape `setMealAvailability` takes.
 *
 * A row with no date is dropped rather than sent: the contract keys days by date, so a dateless row
 * is not a day yet.
 */
function availabilityRequestDays(rows: readonly AvailabilityDraft[]) {
    return rows.flatMap((row) =>
        row.date === null
            ? []
            : [
                  {
                      date: row.date,
                      isAvailable: row.isAvailable,
                      remaining:
                          row.remaining.trim() === '' ? null : parseWholeNumber(row.remaining),
                      orderCutOffAt:
                          row.orderCutOffAt.trim() === ''
                              ? null
                              : parseClockTime(row.orderCutOffAt),
                  },
              ],
    );
}

function availabilityFrom(meal: MealAdmin): readonly AvailabilityDraft[] {
    return meal.availability.map((day, index) => ({
        key: `seed-${String(index)}-${day.date}`,
        date: day.date,
        isAvailable: day.isAvailable,
        remaining: day.remaining === null ? '' : String(day.remaining),
        orderCutOffAt: day.orderCutOffAt ?? '',
    }));
}

/* ------------------------------------------------------------------------------------------------
 * Screen
 * ---------------------------------------------------------------------------------------------- */

export interface MealListingProps {
    /** The meal, already resolved by the page — it never opens on a meal that does not exist. */
    readonly meal: MealId;
    /** Told when the listing's unsaved state changes, so the page can guard its own exits. */
    readonly onDirtyChange?: ((dirty: boolean) => void) | undefined;
    /**
     * Hands this listing's save to the page, whose one Save draft then writes the meal and its
     * service days too (see `host-save.ts`). With it the listing draws no Save of its own.
     */
    readonly onRegisterSave?: RegisterHostSave | undefined;
    /** The page this listing is on, so the shop's meal page can lead back to it. */
    readonly returnHref?: string | undefined;
}

export function MealListing({ meal, onDirtyChange, onRegisterSave, returnHref }: MealListingProps) {
    return (
        <Gate
            area="kitchen"
            requirement={{ allOf: [CATALOGUE_VIEW_PERMISSION] }}
            testID="kitchen-meal-editor"
        >
            <MealListingEditor
                meal={meal}
                onDirtyChange={onDirtyChange}
                onRegisterSave={onRegisterSave}
                returnHref={returnHref}
            />
        </Gate>
    );
}

function MealListingEditor({ meal, onDirtyChange, onRegisterSave, returnHref }: MealListingProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const { locale } = useLocale();
    const toast = useToast();
    const canManage = useCan(CATALOGUE_MANAGE_PERMISSION);
    const packsHost = useContext(PacksHostContext);

    const record = useAdminMealQuery(meal);

    const update = useUpdateMealMutation();
    const setAvailability = useSetMealAvailabilityMutation();
    const publish = usePublishMealMutation();
    const retire = useRetireMealMutation();

    const guard = useUnsavedGuard({ message: t('kitchen:unsaved.browserPrompt') });

    useEffect(() => {
        onDirtyChange?.(guard.isDirty);
    }, [guard.isDirty, onDirtyChange]);

    const [details, setDetails] = useState<DetailsDraft>(EMPTY_DETAILS);
    const [detailsKey, setDetailsKey] = useState<string | null>(null);
    const [detailsDirty, setDetailsDirty] = useState(false);

    const [days, setDays] = useState<readonly AvailabilityDraft[]>([]);
    const [daysKey, setDaysKey] = useState<string | null>(null);
    const [daysDirty, setDaysDirty] = useState(false);
    const [nextDayOrdinal, setNextDayOrdinal] = useState(1);

    const [showPublish, setShowPublish] = useState(false);
    const [showRetire, setShowRetire] = useState(false);

    const data = record.data;
    // What the dish's choices add to the plate: a free-from tag they contradict is refused too.
    const dishOptions = useDishOptionsQuery(String(meal));
    const choiceAllergens = useMemo(
        () =>
            (dishOptions.data ?? []).flatMap((option) =>
                (option.allergens ?? []).map(({ code }) => code),
            ),
        [dishOptions.data],
    );
    const serverKey =
        data === undefined ? null : `${String(data.id)}:${String(data.meta.lockVersion)}`;

    if (data !== undefined && serverKey !== detailsKey && !detailsDirty) {
        setDetailsKey(serverKey);
        setDetails(detailsFrom(data));
    }
    if (data !== undefined && serverKey !== daysKey && !daysDirty) {
        setDaysKey(serverKey);
        setDays(availabilityFrom(data));
    }

    const markDetailsDirty = () => {
        setDetailsDirty(true);
        guard.markDirty();
    };

    const markDaysDirty = () => {
        setDaysDirty(true);
        guard.markDirty();
    };

    const settle = (nextDetailsDirty: boolean, nextDaysDirty: boolean) => {
        setDetailsDirty(nextDetailsDirty);
        setDaysDirty(nextDaysDirty);
        if (!nextDetailsDirty && !nextDaysDirty) guard.markClean();
    };

    const reload = useCallback(() => {
        setDetailsDirty(false);
        setDaysDirty(false);
        setDetailsKey(null);
        setDaysKey(null);
        guard.markClean();
        void record.refetch();
    }, [guard, record]);

    const concurrency = useOptimisticConcurrency({ onReload: reload });

    // The recipe page's tray, which this listing's cards join; a refused save opens it.
    const issueTray = useIssueTrayController();
    const { nudge: nudgeTray } = issueTray;

    const takeDayKey = (): string => {
        const key = `day-${String(nextDayOrdinal)}`;
        setNextDayOrdinal(nextDayOrdinal + 1);
        return key;
    };

    /* ── option lists ────────────────────────────────────────────────────────────────────────── */

    /*
     * The produced item is picked from the ingredient library, and only the library — a meal's
     * shelf is an ingredient a published recipe outputs, and the server refuses anything else. One
     * page of a hundred is what the recipe picker takes too; `searchable` filters within it.
     */
    const ingredients = useIngredientsQuery({ limit: 100 });
    const ingredientRows = ingredientsFromPages(ingredients.data?.pages);
    const ingredientOptions: readonly SelectOption[] = useMemo(
        () => [
            { value: NO_INGREDIENT, label: t('kitchen:meals.producedIngredientNone') },
            ...ingredientRows.map((row) => ({
                value: String(row.id),
                label: displayName(row.name, locale).value,
                description: t(unitKey(row.measurementUnit)),
            })),
        ],
        [ingredientRows, locale, t],
    );

    const producedIngredient =
        ingredientRows.find((row) => String(row.id) === details.ingredientId) ?? null;

    /*
     * Net content is stated against a measurement unit **identifier**, and the only read that
     * carries one is the goods-receipt reference — `useUnitOptions` in `catalogue-row-editors.tsx`
     * builds its options from `MeasureUnit` *codes*, which is what a pack variant stores and is not
     * what this column holds. That read is behind `inventory.view_organisation`, so a
     * catalogue-only role cannot fill this pair in. It is told so rather than shown an empty picker
     * it would blame itself for: see `unitsUnavailable` below.
     */
    const canReadUnits = useCan(INVENTORY_VIEW_PERMISSION);
    const reference = useProcurementReferenceQuery(canReadUnits);
    const referenceUnits: readonly MeasurementUnitOption[] | undefined =
        reference.data?.measurementUnits;
    const unitOptions: readonly SelectOption[] = useMemo(
        () =>
            // The admin's Kg, L, Pc — not every row the server holds (kcal, cm, mg…) — plus the one
            // already chosen, if it is something else.
            adminReferenceUnits(referenceUnits ?? [], details.netContentUnitId).map((unit) => ({
                value: unit.id,
                label: unitCodeLabel(unit.code, t),
                description: unit.nameEn,
            })),
        [referenceUnits, details.netContentUnitId, t],
    );
    const unitsUnavailable = !canReadUnits;

    const productionModeOptions: readonly SelectOption[] = useMemo(
        () => [
            { value: NO_MODE, label: t('kitchen:meals.productionModeUnset') },
            ...PRODUCTION_MODES.map((mode) => ({
                value: mode,
                label: t(PRODUCTION_MODE_KEYS[mode]),
            })),
        ],
        [t],
    );

    /* ── validation ──────────────────────────────────────────────────────────────────────────── */

    const dayErrors = useMemo(
        () =>
            availabilityErrors(days, {
                dateRequired: t('kitchen:availability.dateRequired'),
                dateDuplicate: t('kitchen:availability.dateDuplicate'),
                remainingInvalid: t('kitchen:availability.remainingInvalid'),
                cutOffInvalid: t('kitchen:availability.cutOffInvalid'),
            }),
        [days, t],
    );

    const nameMissing = details.name.en.trim() === '';
    const portion = parseQuantity(details.portionFactor);
    const portionInvalid = portion === null || portion <= 0;

    /* ── the finished-stock chain ────────────────────────────────────────────────────────────── */

    /**
     * Why the toggle cannot be turned on yet, in the words the server would have refused with, or
     * `null` when it can.
     *
     * Two preconditions, checked in the order `CatalogueItemService::finishedStockDeclaration()`
     * checks them: a kitchen that produces the meal, then an ingredient its batches make. Naming
     * the first one that fails rather than both is deliberate — they are sequential, and a person
     * who has set neither is told to set the mode, which is the field above.
     */
    const finishedStockBlockedReason =
        details.productionMode === 'production' || details.productionMode === 'both'
            ? details.ingredientId === null
                ? t('kitchen:meals.finishedStockBlockedIngredient')
                : null
            : t('kitchen:meals.finishedStockBlockedMode');

    /**
     * Whether the shelf behind this meal is counted by weight or volume, which is what makes net
     * content compulsory rather than optional (PROD1).
     *
     * The same rule as `CatalogueItemService::requireNetContentOnAWeighedShelf()`, read one step
     * earlier: the server asks the ingredient's default unit for its dimension, and
     * {@link IngredientAdmin.measurementUnit} *is* that unit. `count`, `package` and `serving`
     * shelves need none — `portionFactor` already means something there.
     *
     * `false` while the ingredient list is still loading, or when the chosen ingredient is on a
     * page this screen has not fetched. Withholding the requirement is the honest failure: the
     * server still refuses the save and says why, where guessing `true` would block a save that is
     * in fact legal.
     */
    const producedShelfWeighed =
        producedIngredient !== null &&
        !['count', 'package', 'serving'].includes(
            unitDimension(producedIngredient.measurementUnit),
        );

    const netContentText = details.netContentQuantity.trim();
    const netContent = netContentText === '' ? null : parseQuantity(netContentText);
    const netContentInvalid = netContentText !== '' && (netContent === null || netContent <= 0);
    /*
     * A number with no unit is not half an answer the server keeps — it silently nulls both, to
     * match the table's own CHECK. Blocking here is what turns that into something a person can
     * see, rather than a figure that vanishes on save.
     */
    const netContentUnitMissing = netContentText !== '' && details.netContentUnitId === null;
    const netContentRequired =
        details.sellsFromFinishedStock && producedShelfWeighed && netContentText === '';

    const detailsBlocked =
        nameMissing ||
        portionInvalid ||
        netContentInvalid ||
        netContentUnitMissing ||
        netContentRequired;

    /**
     * Everything standing between this meal and a public listing.
     *
     * Split from the quarantine deliberately: a blocker is something a person can fix here and now,
     * while a quarantine is a fact about the record that publication is refused from structurally.
     * Unsaved changes are a blocker because publishing publishes what the server holds, not what is
     * on screen — the same rule the recipe editor states.
     *
     * **Meal types are not one of them.** They are stored on the item now (HA-35), but a meal with
     * none is still sellable — the server's readiness gate does not ask for one — and blocking on
     * it here would refuse what the server accepts. The gates that are real live on the server
     * (`CatalogueItemReadiness`), and its refusal is rendered below.
     */
    const publishBlockers = useMemo(() => {
        if (data === undefined) return [];
        const reasons: string[] = [];
        if (isTranslationIncomplete(data.name)) reasons.push(t('kitchen:meals.blockName'));
        // A half-translated *description* no longer blocks publication. The public page falls back
        // to English for it, which is a degraded listing rather than a wrong one — unlike the name,
        // which is what a shopper searches and scans by. The readiness evaluator on the server is
        // still the authority on everything it refuses.
        if (data.availability.length === 0) reasons.push(t('kitchen:meals.blockServiceDays'));
        if (detailsDirty || daysDirty) reasons.push(t('kitchen:meals.blockUnsaved'));
        // A sale that would take nothing off a shelf (HA-45) — the server refuses it too.
        const stock = data.stockBlockers ?? [];
        if (stock.length > 0) reasons.push(stockBlockersSentence(stock, 'publishBlocked', t));
        return reasons;
    }, [data, detailsDirty, daysDirty, t]);

    /**
     * The same predicates as {@link publishBlockers}, shaped for the issue tray: a passed check, or
     * a card saying in a few words what is missing and taking the reader to it. Derived, never a
     * fourth source of truth — the cards and the publish button disable together.
     */
    const gateChecks = useMemo(
        () => [
            {
                key: 'name',
                label: t('kitchen:meals.gateCheckName'),
                passed: !isTranslationIncomplete(data?.name ?? details.name),
                problem: t('kitchen:tray.mealNameMissing'),
                fix: () => {
                    focusField('kitchen-meal-name-ar');
                },
            },
            {
                key: 'saved',
                label: t('kitchen:meals.gateCheckSaved'),
                passed: !(detailsDirty || daysDirty),
                problem: t('kitchen:tray.mealUnsaved'),
                fix: undefined,
            },
            {
                key: 'serviceDays',
                label: t('kitchen:meals.gateCheckServiceDays'),
                passed: (data?.availability.length ?? days.length) > 0,
                problem: t('kitchen:tray.mealNoServiceDay'),
                fix: () => {
                    focusSection('kitchen-meal-availability');
                },
            },
            {
                key: 'stock',
                label: t('kitchen:stockBlockers.gateCheck'),
                passed: (data?.stockBlockers ?? []).length === 0,
                problem: stockBlockersSentence(data?.stockBlockers ?? [], 'publishBlocked', t),
                fix: () => {
                    focusSection('kitchen-meal-production');
                },
            },
        ],
        [data, details.name, days.length, detailsDirty, daysDirty, t],
    );

    /* ── saving ──────────────────────────────────────────────────────────────────────────────── */

    /**
     * The finished-stock chain as a request fragment, shared by the create and update branches.
     *
     * Every key is sent on every save, `null` included — these are not optional-on-the-wire fields
     * being omitted, they are four settings whose cleared state is a real answer. Clearing the
     * produced item must reach the server as `null`, or a meal could never be taken back off a
     * shelf. The one asymmetry is the net-content pair: a quantity the person has half-typed goes
     * as a pair or not at all, which is the all-or-nothing the column's own CHECK states.
     */
    const finishedStockRequest = {
        productionMode: details.productionMode,
        ingredientId: details.ingredientId,
        sellsFromFinishedStock: details.sellsFromFinishedStock,
        netContentQuantity:
            netContent === null || details.netContentUnitId === null ? null : netContent,
        netContentUnitId: netContent === null ? null : details.netContentUnitId,
    };

    /** The meal's own write, at `lockVersion` — one body for Save draft and the host's save. */
    const detailsRequest = (saved: MealAdmin, lockVersion: number, portionFactor: number) => ({
        lockVersion,
        name: details.name,
        description: details.description,
        // No recipe: the page is the recipe, and the writer sends only what it is given.
        portionFactor,
        mealTypes: details.mealTypes,
        tvaApplies: details.tvaApplies,
        // Echoed back so a save here cannot clear a classification set elsewhere — see the note on
        // DetailsDraft — less a free-from tag the label contradicts, which the server refuses.
        dietClassifications: tagsTheLabelAllows(saved, choiceAllergens),
        ...finishedStockRequest,
    });

    /*
     * The host's save (see `host-save.ts`): the meal, then its service days at the version the
     * meal's write answered with — the two writes this listing's own buttons make one at a time,
     * awaited in turn so the recipe can say once that everything saved.
     */
    useHostSave(onRegisterSave, async () => {
        if (data === undefined || !guard.isDirty) return true;
        if (!canManage) return false;
        if (
            (detailsDirty && (detailsBlocked || portion === null)) ||
            (daysDirty && dayErrors.size > 0)
        ) {
            nudgeTray();
            return false;
        }
        try {
            let lockVersion = data.meta.lockVersion;
            if (detailsDirty && portion !== null) {
                const updated = await update.mutateAsync({
                    mealId: data.id,
                    request: detailsRequest(data, lockVersion, portion),
                });
                lockVersion = updated.meta.lockVersion;
            }
            if (daysDirty) {
                await setAvailability.mutateAsync({
                    mealId: data.id,
                    request: { lockVersion, days: availabilityRequestDays(days) },
                });
            }
        } catch (error) {
            concurrency.capture(error);
            return false;
        }
        settle(false, false);
        return true;
    });

    const saveDetails = () => {
        if (detailsBlocked || portion === null) return;
        if (data === undefined) return;
        update.mutate(
            { mealId: data.id, request: detailsRequest(data, data.meta.lockVersion, portion) },
            {
                onSuccess: () => {
                    settle(false, daysDirty);
                    toast.show({
                        testID: 'kitchen-meal-saved-toast',
                        tone: 'success',
                        message: t('kitchen:editor.savedToast'),
                    });
                },
                onError: (error) => {
                    concurrency.capture(error);
                },
            },
        );
    };

    const saveAvailability = () => {
        if (data === undefined || dayErrors.size > 0) return;

        setAvailability.mutate(
            {
                mealId: data.id,
                request: {
                    lockVersion: data.meta.lockVersion,
                    days: availabilityRequestDays(days),
                },
            },
            {
                onSuccess: () => {
                    settle(detailsDirty, false);
                    toast.show({
                        testID: 'kitchen-meal-availability-saved-toast',
                        tone: 'success',
                        message: t('kitchen:availability.savedToast'),
                    });
                },
                onError: (error) => {
                    concurrency.capture(error);
                },
            },
        );
    };

    const saveFailure = toFailure(update.error);
    const availabilityFailure = toFailure(setAvailability.error);
    /*
     * What the server refused, put on the fields it named (BUG-06); what no field shows is a card.
     * Net content is described only while it is drawn: a refusal of a hidden field belongs on the
     * card.
     */
    const netContentDrawn = details.sellsFromFinishedStock && !unitsUnavailable;
    const server = serverFieldErrors(saveFailure, {
        name_en: {
            label: t('kitchen:bilingual.englishShort', { field: t('kitchen:fields.name') }),
            fieldId: 'kitchen-meal-name-en',
        },
        name_ar: {
            label: t('kitchen:bilingual.arabicShort', { field: t('kitchen:fields.name') }),
            fieldId: 'kitchen-meal-name-ar',
        },
        description_en: {
            label: t('kitchen:bilingual.englishShort', {
                field: t('kitchen:meals.descriptionLabel'),
            }),
            fieldId: 'kitchen-meal-description-en',
        },
        description_ar: {
            label: t('kitchen:bilingual.arabicShort', {
                field: t('kitchen:meals.descriptionLabel'),
            }),
            fieldId: 'kitchen-meal-description-ar',
        },
        portion_factor: { label: t('kitchen:meals.portionLabel'), fieldId: 'kitchen-meal-portion' },
        production_mode: {
            label: t('kitchen:meals.productionModeLabel'),
            fieldId: 'kitchen-meal-production-mode',
        },
        ingredient_id: {
            label: t('kitchen:meals.producedIngredientLabel'),
            fieldId: 'kitchen-meal-produced-ingredient',
        },
        sells_from_finished_stock: {
            label: t('kitchen:meals.finishedStockToggleLabel'),
            fieldId: 'kitchen-meal-finished-stock',
        },
        ...(netContentDrawn
            ? {
                  net_content_quantity: {
                      label: t('kitchen:meals.netContentLabel'),
                      fieldId: 'kitchen-meal-net-content',
                  },
                  net_content_unit_id: {
                      label: t('kitchen:meals.netContentUnitLabel'),
                      fieldId: 'kitchen-meal-net-content-unit',
                  },
              }
            : {}),
    });
    // The days go out in table order, less any row with no date: `days.2.…` is the third sent.
    const dayTarget = {
        label: t('kitchen:availability.sectionServiceDays'),
        fieldId: 'kitchen-meal-availability-editor',
    };
    const dayServer = serverFieldErrors(availabilityFailure, {
        'days.*.date': dayTarget,
        'days.*.is_available': dayTarget,
        'days.*.remaining': dayTarget,
        'days.*.order_cut_off_at': dayTarget,
    });
    const dayServerField: Readonly<Record<AvailabilityColumn, string>> = {
        date: 'date',
        serving: 'is_available',
        remaining: 'remaining',
        cutoff: 'order_cut_off_at',
    };
    const sentDays = days.filter((row) => row.date !== null);
    const dayFieldError = (row: AvailabilityDraft, column: AvailabilityColumn) => {
        const index = sentDays.findIndex((entry) => entry.key === row.key);
        return index < 0
            ? undefined
            : dayServer.errorFor(`days.${String(index)}.${dayServerField[column]}`);
    };
    const publishFailure = toFailure(publish.error);
    const publishFields =
        publishFailure !== null && isValidationFailure(publishFailure) ? publishFailure.fields : {};
    const publishRefusedByStatus = Object.keys(publishFields).includes('status');
    const quarantined = data?.meta.status === 'review_required';
    const isPublished = data?.meta.status === 'published';
    const isRetired = data?.meta.status === 'retired';
    useNudgeOnRefusal(update.error ?? setAvailability.error, nudgeTray);

    /*
     * The listing's problems, as cards in the recipe page's tray under the tab's name: what stops
     * publication while it is still a draft, then whatever a save was refused with.
     */
    const gateShown = data !== undefined && !isPublished && !isRetired;
    const listingCards: IssueCardItem[] = [
        ...(quarantined
            ? [
                  {
                      key: 'quarantine',
                      tone: 'warning' as const,
                      label: t('kitchen:publish.quarantineTitle'),
                      // The release is the recipe's: its old and new labels are compared there.
                      action:
                          data?.recipeId == null
                              ? undefined
                              : {
                                    label: t('kitchen:products.openRecipe'),
                                    onPress: () => {
                                        const target = data.recipeId;
                                        if (target === null) return;
                                        guard.intercept(() => {
                                            router.push(
                                                `/kitchen/recipes/${String(target)}` as never,
                                            );
                                        });
                                    },
                                    testID: 'kitchen-meal-quarantine-open-recipe',
                                },
                      testID: 'kitchen-meal-quarantine',
                  },
              ]
            : []),
        // A free-from tag the label contradicts: hidden from customers, and refused on save and
        // publish. The fix drops every such tag at once, or the server refuses the one left.
        ...(data === undefined ? [] : freeFromClashes(data, choiceAllergens)).map((clash) => ({
            key: `diet-clash-${clash.tag}`,
            tone: 'warning' as const,
            label: t('kitchen:meals.dietTagClash', {
                tag: t(`marketplace:diets.${clash.tag}`),
                allergens: clash.codes
                    .map((code) => allergenLabel(code, t))
                    .join(t('kitchen:common.listSeparator')),
            }),
            detail: t('kitchen:meals.dietTagClashDetail'),
            action:
                data === undefined || !canManage
                    ? undefined
                    : {
                          label: t('kitchen:meals.dietTagClashRemove'),
                          onPress: () => {
                              update.mutate(
                                  {
                                      mealId: data.id,
                                      request: {
                                          lockVersion: data.meta.lockVersion,
                                          dietClassifications: tagsTheLabelAllows(
                                              data,
                                              choiceAllergens,
                                          ),
                                      },
                                  },
                                  {
                                      onError: (error) => {
                                          concurrency.capture(error);
                                      },
                                  },
                              );
                          },
                          testID: `kitchen-meal-diet-clash-${clash.tag}-remove`,
                      },
            testID: `kitchen-meal-diet-clash-${clash.tag}`,
        })),
        ...(!gateShown
            ? []
            : gateChecks
                  .filter((check) => !check.passed)
                  .map((check) => ({
                      key: `gate-${check.key}`,
                      tone: 'warning' as const,
                      label: check.problem,
                      detail: t('kitchen:tray.groupPublish'),
                      action: check.fix === undefined ? undefined : { onPress: check.fix },
                      testID: `kitchen-meal-gate-check-${check.key}`,
                  }))),
        // A publish refused for its packs: fixed on Packs & prices, which the page opens.
        ...packsIssuesFromRefusal(publishFields, packsHost?.draft ?? null).map((issue) => ({
            key: `packs-${issue.key}`,
            tone: 'warning' as const,
            label: packsIssueLabel(issue, t),
            detail: t('kitchen:tray.groupPublish'),
            action:
                packsHost === null
                    ? undefined
                    : {
                          onPress: () => {
                              packsHost.open(issue);
                          },
                      },
            testID: `kitchen-meal-packs-${issue.key}`,
        })),
        ...(saveFailure === null
            ? []
            : [
                  {
                      key: 'save-error',
                      tone: 'danger' as const,
                      label: t('kitchen:editor.saveError'),
                      detail: server.unplaced ?? saveFailure.message,
                      testID: 'kitchen-meal-save-error',
                  },
              ]),
        ...(availabilityFailure === null
            ? []
            : [
                  {
                      key: 'availability-error',
                      tone: 'danger' as const,
                      label: t('kitchen:availability.saveError'),
                      detail: dayServer.unplaced ?? availabilityFailure.message,
                      action: {
                          onPress: () => {
                              focusSection('kitchen-meal-availability');
                          },
                      },
                      testID: 'kitchen-meal-availability-error',
                  },
              ]),
        ...(isRetired
            ? [
                  {
                      key: 'retired',
                      tone: 'info' as const,
                      label: t('kitchen:meals.retiredTitle'),
                      testID: 'kitchen-meal-retired',
                  },
              ]
            : []),
    ];
    const listingPassed: IssuePassedItem[] = [
        ...(isPublished
            ? [
                  {
                      key: 'published',
                      label: t('kitchen:tray.onPublicMenu'),
                      testID: 'kitchen-meal-published',
                  },
              ]
            : []),
        ...(!gateShown
            ? []
            : gateChecks
                  .filter((check) => check.passed)
                  .map((check) => ({
                      key: `gate-${check.key}`,
                      label: check.label,
                      testID: `kitchen-meal-gate-check-${check.key}`,
                  }))),
    ];
    const listingGroup = {
        key: 'selling',
        title: t('kitchen:recipes.tabSelling'),
        items: listingCards.map((card) => ({ ...card, anchor: listingIssueAnchor(card.key) })),
        testID: 'kitchen-meal-issues',
    };
    const inHostTray = useIssueGroup(listingGroup, { passed: listingPassed });

    /* ── loading, refusal and not-found ──────────────────────────────────────────────────────── */

    if (record.isPending) {
        return (
            <FormSkeleton
                testID="kitchen-meal-editor-loading"
                partTestID="kitchen-meal"
                sections={3}
                heading={false}
            />
        );
    }

    const loadFailure = toFailure(record.error);
    if (loadFailure !== null) {
        return (
            <Stack space="lg" testID="kitchen-meal-editor-screen">
                <ErrorState
                    testID="kitchen-meal-load-error"
                    failure={loadFailure}
                    title={t('kitchen:meals.loadErrorTitle')}
                    onRetry={() => {
                        void record.refetch();
                    }}
                    retrying={record.isFetching}
                />
            </Stack>
        );
    }

    const editor = (
        <EditorFrame
            testID="kitchen-meal-editor-screen"
            title={t('kitchen:meals.editTitle')}
            meta={data?.meta ?? null}
            guard={guard}
            concurrency={concurrency}
            onSaveDraft={saveDetails}
            saveLabel={t('kitchen:common.saveDraft')}
            saving={update.isPending}
            saveDisabled={!canManage || detailsBlocked}
            // The host page's Save writes this listing when it took its save (`host-save.ts`).
            hideSave={onRegisterSave !== undefined}
            backLabel={t('kitchen:common.cancel')}
            onBack={() => {
                router.push('/kitchen/recipes?kind=meal' as never);
            }}
            actionsPlacement="header"
            headerVariant="plain"
            embedded
            primaryAction={
                <Inline space="xs" wrap justify="end">
                    {/*
                     * The proof, offered where it is useful. In this world the marketplace reads
                     * the same catalogue, so this link goes to the page a customer sees — which is
                     * the only way the person who pressed Publish can check what they published.
                     */}
                    {isPublished && data !== undefined ? (
                        <Button
                            testID="kitchen-meal-view-public"
                            variant="quiet"
                            label={t('kitchen:meals.viewPublic')}
                            onPress={() => {
                                guard.intercept(() => {
                                    // With the way back to this page, which the shop offers
                                    // staff above its trail.
                                    router.push(
                                        withReturnTo(
                                            `/meals/${String(data.id)}`,
                                            returnHref,
                                        ) as never,
                                    );
                                });
                            }}
                        />
                    ) : null}
                    {!canManage ? null : isPublished ? (
                        <Button
                            testID="kitchen-meal-retire"
                            variant="secondary"
                            label={t('kitchen:meals.retire')}
                            onPress={() => {
                                setShowRetire(true);
                            }}
                        />
                    ) : (
                        <Button
                            testID="kitchen-meal-publish"
                            label={t('kitchen:publish.action')}
                            // Visibly disabled while any check in the tray fails. The dialog's
                            // confirm keeps the same guard.
                            disabled={publishBlockers.length > 0 || quarantined}
                            onPress={() => {
                                setShowPublish(true);
                            }}
                        />
                    )}
                </Inline>
            }
        >
            {/*
             * Each section is its own card (`FormSection variant="panel"`), as on every record
             * editor. `EditorFrame` draws no panel around them, so these are the only rectangles.
             * `loose` between cards, the ingredient editor's gap.
             */}
            <View className="z-auto flex-col gap-loose">
                {/*
                 * What the recipe decided and the confidential margin, in one strip on top. Both
                 * render on an unsaved meal too: two empty states say more about what this record
                 * still needs than a blank strip does. What stops publication is in the issue tray.
                 */}
                <View
                    testID="kitchen-meal-summary"
                    className="z-auto flex-row flex-wrap items-start gap-base rounded-[18px] border border-stroke-subtle bg-surface-raised p-4"
                >
                    {/*
                     * Derived and frozen — see the module note. The provenance line stays because
                     * "which version of the recipe is this label from?" is the question a person has
                     * when the label and the recipe disagree.
                     */}
                    <View testID="kitchen-meal-allergens" className="min-w-0 flex-1 gap-2">
                        <Inline space="xs" align="center" wrap>
                            <Text variant="micro" tone="secondary">
                                {t('kitchen:meals.allergensRailTitle')}
                            </Text>
                            {data === undefined ? null : (
                                <InfoTip
                                    testID="kitchen-meal-allergens-provenance"
                                    label={t('kitchen:meals.allergensRailTitle')}
                                    text={
                                        data.recipeVersionId == null
                                            ? t('kitchen:meals.allergensRailFrozen')
                                            : t('kitchen:meals.allergensProvenance', {
                                                  version: String(data.recipeVersionId),
                                              })
                                    }
                                />
                            )}
                            <Badge
                                testID="kitchen-meal-allergens-source"
                                tone="neutral"
                                label={t('kitchen:meals.allergensFromRecipe')}
                            />
                            <AssessmentBadges
                                testID="kitchen-meal-allergens"
                                allergensAssessed={data?.allergensAssessed}
                                onSaleWithoutRecipe={data?.onSaleWithoutRecipe}
                            />
                        </Inline>

                        {data === undefined || data.allergens.length === 0 ? (
                            <Text
                                testID="kitchen-meal-allergens-none"
                                variant="caption"
                                tone="secondary"
                            >
                                {t('kitchen:meals.allergensRailEmpty')}
                            </Text>
                        ) : (
                            <Inline space="xs" wrap>
                                {data.allergens.map((code) => (
                                    <Badge
                                        key={code}
                                        testID={`kitchen-meal-allergen-${String(code)}`}
                                        tone="danger"
                                        label={String(code)}
                                    />
                                ))}
                            </Inline>
                        )}
                        {data?.allergensAssessed === false ? (
                            <AllergenAssessmentCallout
                                testID="kitchen-meal-allergen-assessment"
                                itemId={data.id}
                            />
                        ) : null}
                    </View>
                    {/*
                     * No margin rail: a margin is per pack and per place now, on the recipe's
                     * Packs & prices tab and its Costing table.
                     */}
                </View>
                {/* ── identity ─────────────────────────────────────────────────────────────── */}
                <FormSection
                    variant="panel"
                    first
                    testID="kitchen-meal-details"
                    // Not "Identity": the recipe's own first card is called that, and this one is
                    // what the customer reads — a different name and record.
                    title={t('kitchen:forms.menuListing')}
                >
                    <FormGrid track="half" maxColumns={4} testID="kitchen-meal-details-grid">
                        <BilingualField
                            span={4}
                            testID="kitchen-meal-name"
                            layout="row"
                            fieldLabel={t('kitchen:fields.name')}
                            value={details.name}
                            placeholder={{
                                en: t('kitchen:fields.recipeNamePlaceholderEn'),
                                ar: t('kitchen:fields.recipeNamePlaceholderAr'),
                            }}
                            requiredEnglish
                            {...(nameMissing
                                ? { englishError: t('kitchen:meals.nameRequired') }
                                : server.errorFor('name_en') === undefined
                                  ? {}
                                  : { englishError: server.errorFor('name_en') })}
                            {...(server.errorFor('name_ar') === undefined
                                ? {}
                                : { arabicError: server.errorFor('name_ar') })}
                            onChange={(next) => {
                                setDetails({ ...details, name: next });
                                markDetailsDirty();
                            }}
                        />

                        <BilingualField
                            span={4}
                            testID="kitchen-meal-description"
                            layout="fill"
                            fieldLabel={t('kitchen:meals.descriptionLabel')}
                            multiline
                            value={details.description}
                            placeholder={{
                                en: t('kitchen:fields.descriptionPlaceholderEn'),
                                ar: t('kitchen:fields.descriptionPlaceholderAr'),
                            }}
                            {...(server.errorFor('description_en') === undefined
                                ? {}
                                : { englishError: server.errorFor('description_en') })}
                            {...(server.errorFor('description_ar') === undefined
                                ? {}
                                : { arabicError: server.errorFor('description_ar') })}
                            onChange={(next) => {
                                setDetails({ ...details, description: next });
                                markDetailsDirty();
                            }}
                        />

                        {/*
                         * The portion this listing sells, relative to one serving of the recipe the
                         * page is — half a portion of the same dish takes half its ingredients off the
                         * shelf and carries half its nutrition.
                         */}
                        <TextInputField
                            span={1}
                            testID="kitchen-meal-portion"
                            id="kitchen-meal-portion"
                            label={t('kitchen:meals.portionLabel')}
                            hint={t('kitchen:meals.portionHint')}
                            placeholder={t('kitchen:meals.portionPlaceholder')}
                            value={details.portionFactor}
                            inputMode="decimal"
                            required
                            disabled={!canManage}
                            {...(portionInvalid
                                ? { error: t('kitchen:meals.portionInvalid') }
                                : {})}
                            {...server.flag('portion_factor')}
                            onChangeText={(next) => {
                                setDetails({ ...details, portionFactor: next });
                                markDetailsDirty();
                            }}
                        />
                    </FormGrid>
                    <TvaSwitch
                        testID="kitchen-meal-tva"
                        checked={details.tvaApplies}
                        disabled={!canManage}
                        hint={t('kitchen:tva.itemHint')}
                        onChange={(next) => {
                            setDetails({ ...details, tvaApplies: next });
                            markDetailsDirty();
                        }}
                    />
                </FormSection>
                {/* ── production and finished stock ────────────────────────────────────────── */}
                {/*
                 * The chain the server checks, in the order it checks it (PROD1). A meal sells one
                 * of two ways: cooked when ordered, which explodes its recipe onto the raw-material
                 * shelves, or made in advance, which draws the finished item's own shelf instead.
                 * The second is what the toggle sets, and it is refused until the two fields above
                 * it qualify — so they are here, above it, rather than in an API call.
                 *
                 * Nothing is cleared on switching off, for the reason the ingredient editor's sale
                 * panel states: a meal taken off finished stock for a season keeps the item and the
                 * net content it had, and putting it back is one switch rather than one switch and
                 * two fields somebody has to find again.
                 */}
                <FormSection
                    variant="panel"
                    testID="kitchen-meal-production"
                    nativeID="kitchen-meal-production"
                    title={t('kitchen:meals.sectionProduction')}
                >
                    <Stack space="md">
                        <FormGrid track="half" maxColumns={4} testID="kitchen-meal-production-grid">
                            <Select
                                span={2}
                                testID="kitchen-meal-production-mode"
                                id="kitchen-meal-production-mode"
                                label={t('kitchen:meals.productionModeLabel')}
                                hint={t('kitchen:meals.productionModeHint')}
                                disabled={!canManage}
                                options={productionModeOptions}
                                value={details.productionMode ?? NO_MODE}
                                {...server.flag('production_mode')}
                                onChange={(next) => {
                                    setDetails({
                                        ...details,
                                        productionMode:
                                            next === NO_MODE ? null : (next as ProductionMode),
                                    });
                                    markDetailsDirty();
                                }}
                            />
                            <Select
                                span={2}
                                testID="kitchen-meal-produced-ingredient"
                                id="kitchen-meal-produced-ingredient"
                                label={t('kitchen:meals.producedIngredientLabel')}
                                hint={t('kitchen:meals.producedIngredientHint')}
                                searchable
                                disabled={!canManage}
                                options={ingredientOptions}
                                value={details.ingredientId ?? NO_INGREDIENT}
                                {...server.flag('ingredient_id')}
                                onChange={(next) => {
                                    setDetails({
                                        ...details,
                                        ingredientId: next === NO_INGREDIENT ? null : next,
                                    });
                                    markDetailsDirty();
                                }}
                            />
                        </FormGrid>

                        <Switch
                            testID="kitchen-meal-finished-stock"
                            id="kitchen-meal-finished-stock"
                            label={t('kitchen:meals.finishedStockToggleLabel')}
                            /*
                             * When the chain is incomplete the state label says which link is
                             * missing instead of which way the switch is set — the switch cannot be
                             * set, and "Off" would be a true answer to a question nobody asked. The
                             * wording is the server's own refusal, so pressing save later says the
                             * same thing this said first.
                             */
                            stateLabel={
                                finishedStockBlockedReason ??
                                (details.sellsFromFinishedStock
                                    ? t('kitchen:meals.finishedStockOn')
                                    : t('kitchen:meals.finishedStockOff'))
                            }
                            checked={details.sellsFromFinishedStock}
                            disabled={!canManage || finishedStockBlockedReason !== null}
                            {...server.flag('sells_from_finished_stock')}
                            onChange={(next) => {
                                setDetails({ ...details, sellsFromFinishedStock: next });
                                markDetailsDirty();
                            }}
                        />

                        {/*
                         * Net content is asked only once the meal actually sells from a shelf — it
                         * is the conversion between a sold unit and that shelf's unit, and there is
                         * nothing to convert until there is a shelf. Same `sc-if` shape as the sale
                         * prices in the ingredient editor, and the same refusal to clear on hiding.
                         */}
                        {!details.sellsFromFinishedStock ? null : unitsUnavailable ? (
                            <Callout
                                testID="kitchen-meal-net-content-unavailable"
                                tone="info"
                                title={t('kitchen:meals.netContentLabel')}
                                body={t('kitchen:meals.netContentUnitsForbidden')}
                            />
                        ) : (
                            <FormGrid
                                track="half"
                                maxColumns={4}
                                testID="kitchen-meal-net-content-grid"
                            >
                                <TextInputField
                                    span={1}
                                    testID="kitchen-meal-net-content"
                                    id="kitchen-meal-net-content"
                                    label={t('kitchen:meals.netContentLabel')}
                                    hint={t('kitchen:meals.netContentHint')}
                                    placeholder={t('kitchen:fields.quantityPlaceholder')}
                                    value={details.netContentQuantity}
                                    inputMode="decimal"
                                    required={producedShelfWeighed}
                                    disabled={!canManage}
                                    {...(netContentInvalid
                                        ? { error: t('kitchen:meals.netContentInvalid') }
                                        : netContentRequired
                                          ? { error: t('kitchen:meals.netContentRequired') }
                                          : {})}
                                    {...server.flag('net_content_quantity')}
                                    onChangeText={(next) => {
                                        setDetails({ ...details, netContentQuantity: next });
                                        markDetailsDirty();
                                    }}
                                />
                                <Select
                                    span={1}
                                    testID="kitchen-meal-net-content-unit"
                                    id="kitchen-meal-net-content-unit"
                                    label={t('kitchen:meals.netContentUnitLabel')}
                                    searchable
                                    disabled={!canManage}
                                    options={unitOptions}
                                    value={details.netContentUnitId ?? ''}
                                    {...(netContentUnitMissing
                                        ? { error: t('kitchen:meals.netContentUnitMissing') }
                                        : {})}
                                    {...server.flag('net_content_unit_id')}
                                    onChange={(next) => {
                                        setDetails({ ...details, netContentUnitId: next });
                                        markDetailsDirty();
                                    }}
                                />
                            </FormGrid>
                        )}
                    </Stack>
                </FormSection>
                {/* ── where it sits in the day ──────────────────────────────────────────────── */}
                {/*
                 * Chips rather than a multi-select: the vocabulary is a short, closed platform enum
                 * and every value is worth seeing at once — "is this a snack as well as a lunch?" is
                 * answered by looking, not by opening a dialog. `Select` in this design system is a
                 * single-answer modal radio group, so it could not express this without being made
                 * to lie about the interaction.
                 */}
                <FormSection
                    variant="panel"
                    testID="kitchen-meal-types-section"
                    title={t('kitchen:meals.sectionWhen')}
                >
                    <Inline space="xs" wrap testID="kitchen-meal-types">
                        {MEAL_TYPES.map((type) => (
                            <FilterChip
                                key={type}
                                testID={`kitchen-meal-type-${type}`}
                                size="sm"
                                label={t(mealTypeKey(type))}
                                selected={details.mealTypes.includes(type)}
                                disabled={!canManage}
                                onChange={(selected) => {
                                    setDetails({
                                        ...details,
                                        mealTypes: selected
                                            ? [...details.mealTypes, type]
                                            : details.mealTypes.filter((entry) => entry !== type),
                                    });
                                    markDetailsDirty();
                                }}
                            />
                        ))}
                    </Inline>
                </FormSection>
                <DishOptionsSection itemId={String(meal)} canManage={canManage} />
                {/* Packs and prices are the recipe's Packs & prices tab's, not this listing's. */}
                {/* ── service days ──────────────────────────────────────────────────────────── */}
                <FormSection
                    variant="panel"
                    testID="kitchen-meal-availability"
                    nativeID="kitchen-meal-availability"
                    title={t('kitchen:availability.sectionServiceDays')}
                    aside={
                        <Text
                            testID="kitchen-meal-availability-count"
                            variant="caption"
                            tone="secondary"
                        >
                            {days.length === 0
                                ? t('kitchen:availability.noneYet')
                                : t('kitchen:availability.dayCount', { count: days.length })}
                        </Text>
                    }
                    actions={
                        !canManage ? undefined : (
                            <Button
                                testID="kitchen-meal-availability-add"
                                size="sm"
                                variant="secondary"
                                label={t('kitchen:availability.addDay')}
                                iconStart={<Icon name="plus" size="sm" />}
                                onPress={() => {
                                    setDays([...days, emptyAvailabilityDay(takeDayKey())]);
                                    markDaysDirty();
                                }}
                            />
                        )
                    }
                >
                    <Stack space="md">
                        {days.length === 0 ? (
                            /*
                             * The board's small dashed box rather than the large empty state: an
                             * empty table inside a section, with what to do behind the (i).
                             */
                            <View
                                testID="kitchen-meal-availability-empty"
                                className="flex-row items-center gap-hair rounded-lg border border-dashed border-stroke px-base py-snug"
                            >
                                <Text variant="strong">{t('kitchen:availability.emptyTitle')}</Text>
                                <InfoTip
                                    label={t('kitchen:availability.emptyTitle')}
                                    text={t('kitchen:availability.emptyBody')}
                                />
                            </View>
                        ) : (
                            <MealAvailabilityEditor
                                testID="kitchen-meal-availability-editor"
                                rows={days}
                                errors={dayErrors}
                                fieldError={dayFieldError}
                                canManage={canManage}
                                onChange={(next) => {
                                    setDays(next);
                                    markDaysDirty();
                                }}
                            />
                        )}

                        {/*
                         * Availability saves separately from the record — a different endpoint and
                         * a different lock — so its control appears once there is something to
                         * save, rather than sitting under an untouched empty state.
                         */}
                        {!canManage || !daysDirty || onRegisterSave !== undefined ? null : (
                            <Inline space="sm" wrap justify="end">
                                <Button
                                    testID="kitchen-meal-availability-save"
                                    variant="secondary"
                                    label={t('kitchen:availability.save')}
                                    loading={setAvailability.isPending}
                                    disabled={setAvailability.isPending || dayErrors.size > 0}
                                    onPress={saveAvailability}
                                />
                            </Inline>
                        )}
                    </Stack>
                </FormSection>
                {/* ── source transcription ──────────────────────────────────────────────────── */}
                {data?.composition == null && data?.kitchenCategory == null ? null : (
                    <FormSection
                        variant="panel"
                        testID="kitchen-meal-composition"
                        title={t('kitchen:fields.composition')}
                    >
                        <Stack space="xs">
                            {data.kitchenCategory === null ? null : (
                                <Text
                                    testID="kitchen-meal-composition-category"
                                    variant="caption"
                                    tone="secondary"
                                >
                                    {data.kitchenSubcategory === null
                                        ? data.kitchenCategory
                                        : `${data.kitchenCategory} / ${data.kitchenSubcategory}`}
                                </Text>
                            )}
                            {data.composition === null ? null : (
                                <Text testID="kitchen-meal-composition-text">
                                    {data.composition}
                                </Text>
                            )}
                        </Stack>
                    </FormSection>
                )}
            </View>

            {/* ── publish ──────────────────────────────────────────────────────────────────── */}
            <Dialog
                look="card"
                testID="kitchen-meal-publish-dialog"
                open={showPublish}
                onClose={() => {
                    setShowPublish(false);
                }}
                title={t('kitchen:meals.publishTitle')}
                description={t('kitchen:meals.publishBody')}
                actions={
                    <>
                        <Button
                            testID="kitchen-meal-publish-cancel"
                            variant="quiet"
                            label={t('kitchen:common.cancel')}
                            onPress={() => {
                                setShowPublish(false);
                            }}
                        />
                        <Button
                            testID="kitchen-meal-publish-confirm"
                            label={t('kitchen:publish.confirm')}
                            loading={publish.isPending}
                            disabled={publishBlockers.length > 0 || quarantined}
                            onPress={() => {
                                if (data === undefined) return;
                                publish.mutate(
                                    {
                                        mealId: data.id,
                                        request: { lockVersion: data.meta.lockVersion },
                                    },
                                    {
                                        onSuccess: (published) => {
                                            setShowPublish(false);
                                            toast.show({
                                                testID: 'kitchen-meal-published-toast',
                                                tone: 'success',
                                                message: t('kitchen:meals.publishedToast', {
                                                    name: displayName(published.name, locale).value,
                                                }),
                                            });
                                        },
                                        onError: (error) => {
                                            concurrency.capture(error);
                                        },
                                    },
                                );
                            }}
                        />
                    </>
                }
            >
                <Stack space="sm">
                    <Text testID="kitchen-meal-publish-consequence">
                        {t('kitchen:meals.publishConsequence')}
                    </Text>

                    <Stack space="xs" testID="kitchen-meal-publish-allergens">
                        <Text variant="label">{t('kitchen:meals.publishAllergensTitle')}</Text>
                        {data === undefined || data.allergens.length === 0 ? (
                            <Text
                                testID="kitchen-meal-publish-allergens-none"
                                tone="secondary"
                                variant="caption"
                            >
                                {t('kitchen:meals.publishAllergensNone')}
                            </Text>
                        ) : (
                            <Inline space="xs" wrap>
                                {data.allergens.map((code) => (
                                    <Badge
                                        key={code}
                                        testID={`kitchen-meal-publish-allergen-${String(code)}`}
                                        tone="danger"
                                        label={String(code)}
                                    />
                                ))}
                            </Inline>
                        )}
                    </Stack>

                    {quarantined ? (
                        <Callout
                            testID="kitchen-meal-publish-quarantine"
                            role="alert"
                            tone="warning"
                            title={t('kitchen:publish.quarantineTitle')}
                            body={t('kitchen:publish.quarantineBody')}
                        />
                    ) : null}

                    {publishBlockers.length === 0 ? null : (
                        <Callout
                            testID="kitchen-meal-publish-blocked"
                            role="alert"
                            tone="danger"
                            title={t('kitchen:meals.publishBlockedTitle')}
                        >
                            <Stack space="none">
                                {publishBlockers.map((reason) => (
                                    <Text key={reason} variant="caption">
                                        {reason}
                                    </Text>
                                ))}
                            </Stack>
                        </Callout>
                    )}

                    {publishFailure === null ? null : (
                        <Callout
                            testID={
                                publishRefusedByStatus
                                    ? 'kitchen-meal-publish-refused-quarantine'
                                    : 'kitchen-meal-publish-failed'
                            }
                            role="alert"
                            tone={publishRefusedByStatus ? 'warning' : 'danger'}
                            title={
                                publishRefusedByStatus
                                    ? t('kitchen:publish.quarantineTitle')
                                    : t('kitchen:publish.failedTitle')
                            }
                            body={publishFailure.message}
                        />
                    )}
                </Stack>
            </Dialog>

            {/* ── retire ───────────────────────────────────────────────────────────────────── */}
            <Dialog
                look="card"
                testID="kitchen-meal-retire-dialog"
                open={showRetire}
                onClose={() => {
                    setShowRetire(false);
                }}
                title={t('kitchen:meals.retireTitle')}
                description={t('kitchen:meals.retireBody')}
                actions={
                    <>
                        <Button
                            testID="kitchen-meal-retire-cancel"
                            variant="quiet"
                            label={t('kitchen:common.cancel')}
                            onPress={() => {
                                setShowRetire(false);
                            }}
                        />
                        <Button
                            testID="kitchen-meal-retire-confirm"
                            variant="danger"
                            label={t('kitchen:meals.retireConfirm')}
                            loading={retire.isPending}
                            onPress={() => {
                                if (data === undefined) return;
                                retire.mutate(
                                    {
                                        mealId: data.id,
                                        request: { lockVersion: data.meta.lockVersion },
                                    },
                                    {
                                        onSuccess: () => {
                                            setShowRetire(false);
                                            toast.show({
                                                testID: 'kitchen-meal-retired-toast',
                                                tone: 'success',
                                                message: t('kitchen:meals.retiredToast', {
                                                    name: displayName(details.name, locale).value,
                                                }),
                                            });
                                        },
                                        onError: (error) => {
                                            setShowRetire(false);
                                            concurrency.capture(error);
                                        },
                                    },
                                );
                            }}
                        />
                    </>
                }
            >
                <Text testID="kitchen-meal-retire-consequence">
                    {t('kitchen:meals.retireConsequence')}
                </Text>
            </Dialog>
        </EditorFrame>
    );

    // In the recipe page's tray when there is one; drawn alone, the listing keeps its own.
    return inHostTray ? (
        editor
    ) : (
        <IssueTrayFrame
            tray={{
                title: t('kitchen:tray.title'),
                testID: 'kitchen-meal-tray',
                // Inline, as the recipe editor: each card beside the section it is about.
                placement: 'inline',
                groups: [listingGroup],
                passed: listingPassed,
            }}
            controller={issueTray}
        >
            <Stack space="sm">
                <Inline space="xs" align="center" justify="end" wrap>
                    <InlineChecksButton testID="kitchen-meal-checks" />
                </Inline>
                <IssueUnanchored testID="kitchen-meal-issues-loose" />
                {editor}
            </Stack>
        </IssueTrayFrame>
    );
}

/** The listing section a card belongs to, for a host whose issue tray is inline. */
function listingIssueAnchor(key: string): string | undefined {
    if (key === 'gate-name') return 'kitchen-meal-details';
    if (key === 'gate-serviceDays' || key === 'availability-error')
        return 'kitchen-meal-availability';
    if (key === 'gate-stock') return 'kitchen-meal-production';
    if (key.startsWith('diet-clash-')) return 'kitchen-meal-types-section';
    if (key === 'packs-no_selling_place') return 'kitchen-packs-places';
    if (key.startsWith('packs-')) return 'kitchen-packs-packs';
    return undefined;
}
