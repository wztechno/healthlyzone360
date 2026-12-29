import {
    PACKAGING_CATEGORY_CODE,
    PRODUCT_FAMILY_CATEGORY_CODES,
} from '@healthy360/api-client/contracts';
import type { IngredientAdmin, IngredientAssistSuggestion } from '@healthy360/api-client/contracts';
import type { MeasureUnit } from '@healthy360/nutrition';
import {
    AiMark,
    BilingualField,
    Button,
    Callout,
    Dialog,
    FormGrid,
    QuantityInput,
    Select,
    Stack,
    Text,
    parseQuantity,
} from '@healthy360/design-system';
import { useLocale } from '@healthy360/i18n';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { toFailure } from '../../data/hooks.ts';
import {
    topLevelCategories,
    useAllergenClassesQuery,
    useCreateIngredientMutation,
    useIngredientCategoriesQuery,
} from '../../data/kitchen-admin-hooks.ts';
import type { AllergenAnswer } from './allergen-answer.ts';
import { answerComplete, answerMappings, productUsable } from './allergen-answer.ts';
import { AllergenAnswerPanel } from './allergen-answer-panel.tsx';
import { ADMIN_UNITS, displayName, unitDimension, unitKey, unitShortKey } from './format.ts';
import type { NutritionMatch } from './nutrition-reference-picker.tsx';
import { NutritionReferencePicker } from './nutrition-reference-picker.tsx';
import type { NutritionDraft } from './nutrition-typed.ts';
import { typedNutritionOf } from './nutrition-typed.ts';
import { serverFieldErrors } from './server-field-errors.ts';
import { useKitchenCurrency } from './use-kitchen-currency.ts';

/** The USDA food the assistant chose, unless it said itself that it is a different food. */
function matchFrom(result: IngredientAssistSuggestion | null): NutritionMatch | null {
    const nutrition = result?.nutrition ?? null;
    if (nutrition === null || nutrition.pick === null || nutrition.relation === 'different') {
        return null;
    }
    const candidate = nutrition.candidates[nutrition.pick];
    return candidate === undefined || !candidate.suitable ? null : { candidate, how: 'matched' };
}

/** The product the assistant chose, when it lists something: an empty list is never "none". */
function answerFrom(result: IngredientAssistSuggestion | null): AllergenAnswer | null {
    const pick = result?.allergens.pick ?? null;
    const candidate = pick === null ? undefined : result?.allergens.candidates[pick];
    return candidate === undefined || !productUsable(candidate)
        ? null
        : { kind: 'product', candidate, how: 'matched' };
}

/**
 * An ingredient made without leaving the recipe that needs it: what the assistant could fill is
 * filled and marked, and the cook checks it, because no food is saved without its nutrition and an
 * allergen answer (2026-12-28). Mount it per name; it opens filled from `result`, or from the name
 * alone when the assistant did not answer (`result` null) — the two searches then run by themselves.
 */
export function NewIngredientDialog({
    name: typedName,
    nameAr = null,
    result,
    createLabel,
    onClose,
    onCreated,
    testID,
}: {
    readonly name: string;
    /** The Arabic name, when it came with the English one (a pasted recipe). */
    readonly nameAr?: string | null | undefined;
    readonly result: IngredientAssistSuggestion | null;
    readonly createLabel?: string | undefined;
    readonly onClose: () => void;
    readonly onCreated: (ingredient: IngredientAdmin) => void;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const categories = useIngredientCategoriesQuery();
    const classes = useAllergenClassesQuery();
    const create = useCreateIngredientMutation();
    const currency = useKitchenCurrency();
    const [tried, setTried] = useState(false);
    const [name, setName] = useState({ en: typedName, ar: nameAr ?? result?.nameAr ?? '' });
    /** Per stock unit, and optional: what the recipe costs with until the first delivery. */
    const [price, setPrice] = useState('');
    const [category, setCategory] = useState<string | null>(result?.categoryCode ?? null);
    const [unit, setUnit] = useState<MeasureUnit | null>(result?.unit ?? null);
    const [grams, setGrams] = useState(
        result?.gramsPerUnit == null ? '' : String(result.gramsPerUnit),
    );
    const [match, setMatch] = useState<NutritionMatch | null>(() => matchFrom(result));
    const [typed, setTyped] = useState<NutritionDraft | null>(null);
    const [allergens, setAllergens] = useState<AllergenAnswer | null>(() => answerFrom(result));

    // The searches run by themselves only when the assistant did not run them.
    const searchFor = result === null ? typedName : null;
    const needsWeight = unit !== null && unitDimension(unit) !== 'mass';
    const weight = grams.trim() === '' ? null : parseQuantity(grams);
    const weightWrong = needsWeight && grams.trim() !== '' && (weight === null || weight <= 0);
    const amount = price.trim() === '' ? null : parseQuantity(price);
    const priceWrong = price.trim() !== '' && (amount === null || amount < 0);
    const nutritionTyped = typedNutritionOf(typed);
    const nutritionReady = typed === null ? match !== null : nutritionTyped !== null;
    const ready =
        name.en.trim() !== '' &&
        category !== null &&
        unit !== null &&
        !weightWrong &&
        !priceWrong &&
        nutritionReady &&
        answerComplete(allergens);

    const failure = toFailure(create.error);
    const server = serverFieldErrors(failure, {
        name_en: {
            label: t('kitchen:bilingual.englishShort', { field: t('kitchen:list.columnItem') }),
            fieldId: `${testID}-name-en`,
        },
        ingredient_category_id: {
            label: t('kitchen:fields.category'),
            fieldId: `${testID}-category`,
        },
    });

    const submit = () => {
        setTried(true);
        if (!ready || category === null || unit === null) return;
        const byHand = allergens?.kind === 'hand' ? answerMappings(allergens) : null;
        create.mutate(
            {
                name: { en: name.en.trim(), ar: name.ar.trim() },
                categoryCode: category,
                // The assistant's leaf belongs to its own category only.
                ...(result?.subcategoryCode != null && category === result.categoryCode
                    ? { subcategoryCode: result.subcategoryCode }
                    : {}),
                measurementUnit: unit,
                purchaseUnit: unit,
                ...(needsWeight && weight !== null ? { gramsPerUnit: weight } : {}),
                ...(amount === null || currency === null
                    ? {}
                    : { unitPrice: { amount, currency } }),
                ...(result?.diets == null ? {} : { dietClassifications: result.diets }),
                ...(nutritionTyped !== null
                    ? { nutritionTyped }
                    : match === null
                      ? {}
                      : {
                            nutritionReference: {
                                ref: match.candidate.ref,
                                sourceHash: match.candidate.source_hash,
                                confirmed: true as const,
                            },
                        }),
                ...(allergens?.kind === 'product'
                    ? {
                          allergenReference: {
                              candidate: allergens.candidate,
                              confirmed: true as const,
                          },
                      }
                    : {}),
                ...(byHand === null
                    ? {}
                    : {
                          allergens: byHand.map((entry) => ({
                              allergenCode: entry.code,
                              containment: entry.containment,
                          })),
                      }),
            },
            { onSuccess: onCreated },
        );
    };

    const ai = (field: string, holds: boolean) =>
        holds ? <AiMark testID={`${testID}-${field}-ai`} /> : undefined;
    const nameError =
        server.errorFor('name_en') ??
        (tried && name.en.trim() === '' ? t('kitchen:newIngredient.messages.name') : undefined);

    return (
        <Dialog
            look="card"
            size="wide"
            testID={`${testID}-dialog`}
            open
            onClose={onClose}
            title={t('kitchen:recipes.quickAddTitle')}
            actions={
                <>
                    <Button
                        testID={`${testID}-cancel`}
                        variant="quiet"
                        label={t('kitchen:common.cancel')}
                        onPress={onClose}
                    />
                    <Button
                        testID={`${testID}-create`}
                        label={createLabel ?? t('kitchen:recipes.quickAddCreate')}
                        loading={create.isPending}
                        onPress={submit}
                    />
                </>
            }
        >
            <Stack space="md">
                {result !== null && !result.unavailable.includes('assistant') ? null : (
                    <Callout
                        testID={`${testID}-assistant-down`}
                        tone="warning"
                        title={t('kitchen:newIngredient.ai.downTitle')}
                    />
                )}
                {create.error === null || server.errorFor('name_en') !== undefined ? null : (
                    <Text testID={`${testID}-error`} tone="danger">
                        {server.unplaced ??
                            failure?.message ??
                            t('kitchen:recipes.quickAddFailed', { name: name.en.trim() })}
                    </Text>
                )}
                <FormGrid maxColumns={4} testID={`${testID}-grid`}>
                    <BilingualField
                        span={4}
                        layout="fill"
                        testID={`${testID}-name`}
                        fieldLabel={t('kitchen:list.columnItem')}
                        value={name}
                        requiredEnglish
                        {...(nameError === undefined ? {} : { englishError: nameError })}
                        arabicAside={ai('name-ar', name.ar !== '' && name.ar === result?.nameAr)}
                        onChange={(next) => {
                            setName({ en: next.en, ar: next.ar });
                        }}
                    />
                    <Select
                        span={2}
                        testID={`${testID}-category`}
                        id={`${testID}-category`}
                        label={t('kitchen:fields.category')}
                        labelAside={ai(
                            'category',
                            category !== null && category === result?.categoryCode,
                        )}
                        required
                        placeholder={t('kitchen:newIngredient.messages.trayCategory')}
                        loading={categories.isPending}
                        options={topLevelCategories(categories.data)
                            .filter(
                                (entry) =>
                                    entry.code !== PACKAGING_CATEGORY_CODE &&
                                    !PRODUCT_FAMILY_CATEGORY_CODES.includes(entry.code),
                            )
                            .map((entry) => ({
                                value: entry.code,
                                label: displayName(entry.name, locale).value,
                            }))}
                        value={category}
                        onChange={setCategory}
                        {...(tried && category === null
                            ? { error: t('kitchen:newIngredient.messages.category') }
                            : {})}
                    />
                    <Select
                        testID={`${testID}-unit`}
                        id={`${testID}-unit`}
                        label={t('kitchen:fields.stockUnit')}
                        labelAside={ai('unit', unit !== null && unit === result?.unit)}
                        required
                        placeholder={t('kitchen:fields.unitPlaceholder')}
                        options={ADMIN_UNITS.map((entry) => ({
                            value: entry,
                            label: t(unitKey(entry)),
                        }))}
                        value={unit}
                        onChange={(next) => {
                            // A weight belongs to the unit it was measured against.
                            if (next !== unit) setGrams('');
                            setUnit(next as MeasureUnit);
                        }}
                        {...(tried && unit === null
                            ? { error: t('kitchen:newIngredient.messages.stockUnit') }
                            : {})}
                    />
                    {needsWeight ? (
                        <QuantityInput
                            testID={`${testID}-grams`}
                            id={`${testID}-grams`}
                            label={t('kitchen:fields.gramsPerUnit', {
                                unit: t(unitShortKey(unit)),
                            })}
                            unit={t('kitchen:nutritionFacts.unitGrams')}
                            value={grams}
                            onChangeText={setGrams}
                            {...(weightWrong
                                ? { error: t('kitchen:newIngredient.nutrition.blank') }
                                : {})}
                        />
                    ) : null}
                    {unit === null || currency === null ? null : (
                        <QuantityInput
                            testID={`${testID}-price`}
                            id={`${testID}-price`}
                            label={t('kitchen:recipes.newIngredientPrice', {
                                unit: t(unitShortKey(unit)),
                            })}
                            unit={currency}
                            placeholder={t('kitchen:fields.quantityPlaceholder')}
                            value={price}
                            onChangeText={setPrice}
                            {...(priceWrong
                                ? { error: t('kitchen:newIngredient.nutrition.blank') }
                                : {})}
                        />
                    )}
                </FormGrid>

                <Stack space="xs">
                    <Text variant="section">{t('kitchen:forms.nutritionTitle')}</Text>
                    <NutritionReferencePicker
                        name={name.en}
                        value={match}
                        onChange={setMatch}
                        typed={typed}
                        onTypedChange={setTyped}
                        suggestion={result?.nutrition ?? undefined}
                        autoSearch={searchFor}
                        attempted={tried}
                        {...(tried && !nutritionReady
                            ? { error: t('kitchen:newIngredient.nutrition.required') }
                            : {})}
                    />
                </Stack>

                <Stack space="xs">
                    <Text variant="section">{t('kitchen:forms.allergensTitle')}</Text>
                    {classes.data === undefined ? (
                        tried ? (
                            <Text tone="danger" variant="caption">
                                {t('kitchen:newIngredient.allergens.required')}
                            </Text>
                        ) : null
                    ) : (
                        <AllergenAnswerPanel
                            name={name.en}
                            classes={classes.data}
                            value={allergens}
                            onChange={setAllergens}
                            suggestion={result?.allergens}
                            autoSearch={searchFor}
                            {...(tried && !answerComplete(allergens)
                                ? {
                                      error: t(
                                          allergens?.kind === 'hand'
                                              ? 'kitchen:newIngredient.allergens.handEmpty'
                                              : 'kitchen:newIngredient.allergens.required',
                                      ),
                                  }
                                : {})}
                        />
                    )}
                </Stack>
            </Stack>
        </Dialog>
    );
}
