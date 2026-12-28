import type {
    IngredientAssistSuggestion,
    NutritionReferenceCandidate,
} from '@healthy360/api-client/contracts';
import {
    Badge,
    Button,
    Callout,
    Icon,
    Inline,
    MatchCard,
    ResultRow,
    Stack,
    Tag,
    Text,
    TextInputField,
} from '@healthy360/design-system';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useNutritionReferenceSearch } from '../../data/kitchen-admin-hooks.ts';
import { plainRef } from './allergen-answer.ts';
import { NutritionTypedFields } from './nutrition-typed-fields.tsx';
import type { NutritionDraft } from './nutrition-typed.ts';
import { EMPTY_NUTRITION, draftFromAmounts } from './nutrition-typed.ts';

/** `saturated_fat` → `saturatedFat`: the provider's ids are snake case, the catalogue's keys are not. */
export function nutrientKey(id: string): string {
    return `nutrition:nutrients.${id.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())}`;
}

/** The USDA food the nutrition figures come from, and who chose it. */
export interface NutritionMatch {
    readonly candidate: NutritionReferenceCandidate;
    readonly how: 'matched' | 'picked';
}

export interface NutritionMatchPanelProps {
    readonly name: string;
    readonly value: NutritionMatch | null;
    readonly onChange: (next: NutritionMatch | null) => void;
    /** The assistant's run of the USDA search, standing in for one until the reader searches. */
    readonly suggestion?: NonNullable<IngredientAssistSuggestion['nutrition']> | undefined;
    readonly searching?: boolean | undefined;
    /** Run the search by itself for this name — the assistant could not. */
    readonly autoSearch?: string | null | undefined;
    /** What a saved record already holds, drawn as the match until another is picked. */
    readonly saved?: { readonly title: string; readonly detail: string } | undefined;
    /** The figures typed by hand, standing in for a USDA food; `null` while one is searched for. */
    readonly typed?: NutritionDraft | null | undefined;
    /** Offers "Fill in by hand". */
    readonly onTypedChange?: ((next: NutritionDraft | null) => void) | undefined;
    /** What a record saved without a source holds, for "Edit by hand" to start from. */
    readonly savedAmounts?: readonly { readonly nutrientId: string; readonly value: number }[];
    /** Save was pressed. */
    readonly attempted?: boolean | undefined;
    readonly error?: string | undefined;
    readonly disabled?: boolean | undefined;
}

/** Usable first, then the provider's order. */
function usableFirst(
    candidates: readonly NutritionReferenceCandidate[],
): NutritionReferenceCandidate[] {
    return [...candidates].sort((a, b) => Number(b.suitable) - Number(a.suitable));
}

export function energyOf(candidate: NutritionReferenceCandidate): number | null {
    const energy = candidate.nutrition_per_100g.amounts.find(
        (amount) => amount.nutrient_id === 'energy',
    );
    return energy === undefined ? null : Math.round(energy.value);
}

/**
 * The USDA food an ingredient takes its nutrition from (New ingredient boards, 2026-12-06).
 *
 * The search the assistant ran applies its best match by itself — no tick to confirm. What it
 * applied is a `MatchCard` saying "USDA", never "AI": the figures are the source's. Change lists
 * the other matches with the one in use marked; with no match yet, the search row and its rows.
 */
export function NutritionReferencePicker({
    name,
    value,
    onChange,
    suggestion,
    searching = false,
    autoSearch = null,
    saved,
    typed: typedFigures = null,
    onTypedChange,
    savedAmounts,
    attempted = false,
    error,
    disabled = false,
}: NutritionMatchPanelProps) {
    const { t } = useTranslation();
    const search = useNutritionReferenceSearch();
    const [query, setQuery] = useState('');
    const [showResults, setShowResults] = useState(false);
    const [showOthers, setShowOthers] = useState(false);
    const typed = query.trim() === '' ? name.trim() : query.trim();

    const run = (forQuery = typed) => {
        if (search.isPending || forQuery.length < 2) return;
        search.mutate(forQuery);
    };

    useEffect(() => {
        if (autoSearch === null || autoSearch.trim().length < 2) return;
        if (search.variables === autoSearch.trim()) return;
        run(autoSearch.trim());
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per name, not per render
    }, [autoSearch]);

    const listed = usableFirst(search.data ?? suggestion?.candidates ?? []);
    const inUse = value?.candidate.ref ?? null;
    const lookedFor = search.variables ?? name.trim();

    const rows = (candidates: readonly NutritionReferenceCandidate[]) =>
        candidates.length === 0 ? null : (
            <View className="overflow-hidden rounded-xl border border-stroke-subtle">
                {candidates.map((candidate, index) => {
                    const kcal = energyOf(candidate);
                    const selected = inUse === candidate.ref;
                    const clean =
                        !candidate.unsupported_basis && candidate.missing_nutrients.length === 0;
                    return (
                        <ResultRow
                            key={candidate.ref}
                            testID={`nutrition-reference-${candidate.ref}`}
                            title={candidate.label}
                            selected={selected}
                            disabled={!candidate.suitable}
                            divider={index < candidates.length - 1}
                            detail={t('kitchen:newIngredient.nutrition.rowDetail', {
                                ref: plainRef(candidate.ref),
                                type: candidate.data_type,
                            })}
                            tags={
                                clean ? undefined : (
                                    <Inline space="xs" wrap>
                                        {candidate.unsupported_basis ? (
                                            <Tag
                                                testID={`nutrition-reference-basis-${candidate.ref}`}
                                                tone="warning"
                                                label={t('kitchen:nutritionLookup.notPerGram')}
                                            />
                                        ) : null}
                                        {candidate.missing_nutrients.length === 0 ? null : (
                                            <Tag
                                                testID={`nutrition-reference-missing-${candidate.ref}`}
                                                tone="warning"
                                                label={t('kitchen:nutritionLookup.missing', {
                                                    list: candidate.missing_nutrients
                                                        .map((id) => t(nutrientKey(id)))
                                                        .join(', '),
                                                })}
                                            />
                                        )}
                                    </Inline>
                                )
                            }
                            {...(kcal === null ? {} : { metric: `${String(kcal)} kcal` })}
                            action={
                                selected ? (
                                    <Badge
                                        testID={`nutrition-reference-in-use-${candidate.ref}`}
                                        variant="label"
                                        tone="success"
                                        label={t('kitchen:newIngredient.nutrition.inUse')}
                                    />
                                ) : (
                                    <Button
                                        testID={`nutrition-reference-select-${candidate.ref}`}
                                        size="sm"
                                        variant="secondary"
                                        label={t('kitchen:newIngredient.nutrition.useThis')}
                                        disabled={disabled || !candidate.suitable}
                                        onPress={() => {
                                            setShowResults(false);
                                            setShowOthers(false);
                                            onChange({ candidate, how: 'picked' });
                                        }}
                                    />
                                )
                            }
                        />
                    );
                })}
            </View>
        );

    const errorLine =
        error === undefined ? null : (
            <Text testID="nutrition-reference-error-line" variant="caption" tone="danger">
                {error}
            </Text>
        );

    const byHandButton = (from: NutritionDraft, key: 'fillByHand' | 'editByHand') =>
        onTypedChange === undefined ? null : (
            <View>
                <Button
                    testID="nutrition-reference-by-hand"
                    variant="quiet"
                    size="sm"
                    label={t(`kitchen:newIngredient.nutrition.${key}`)}
                    disabled={disabled}
                    onPress={() => {
                        setShowResults(false);
                        onTypedChange(from);
                    }}
                />
            </View>
        );

    if (typedFigures !== null && onTypedChange !== undefined) {
        return (
            <NutritionTypedFields
                value={typedFigures}
                attempted={attempted}
                disabled={disabled}
                onChange={onTypedChange}
                onSearchInstead={() => {
                    setShowResults(true);
                    onTypedChange(null);
                }}
            />
        );
    }

    const changeButton = (
        <Button
            testID="nutrition-reference-change"
            iconStart={<Icon name="searchLens" size="sm" />}
            size="sm"
            variant="secondary"
            label={t('common:action.change')}
            disabled={disabled}
            onPress={() => {
                setShowResults(true);
            }}
        />
    );

    if (value !== null && !showResults) {
        const kcal = energyOf(value.candidate);
        const others = listed.filter((candidate) => candidate.ref !== value.candidate.ref);
        return (
            <Stack space="xs" testID="nutrition-reference-picker">
                <MatchCard
                    testID="nutrition-reference-match"
                    title={value.candidate.label}
                    detail={t('kitchen:newIngredient.nutrition.matchDetail', {
                        ref: plainRef(value.candidate.ref),
                        type: value.candidate.data_type,
                        kcal: kcal === null ? '—' : String(kcal),
                        how: t(
                            value.how === 'matched'
                                ? 'kitchen:newIngredient.nutrition.matchedFromName'
                                : 'kitchen:newIngredient.nutrition.pickedByYou',
                        ),
                    })}
                    action={changeButton}
                />
                {byHandButton(
                    draftFromAmounts(value.candidate.nutrition_per_100g.amounts),
                    'editByHand',
                )}
                {others.length === 0 ? null : (
                    <View>
                        <Button
                            testID="nutrition-reference-others"
                            variant="quiet"
                            size="sm"
                            iconEnd={
                                <Icon name={showOthers ? 'chevronUp' : 'chevronDown'} size="sm" />
                            }
                            label={
                                showOthers
                                    ? t('kitchen:newIngredient.nutrition.hideMatches')
                                    : t('kitchen:newIngredient.nutrition.otherMatches', {
                                          count: others.length,
                                      })
                            }
                            onPress={() => {
                                setShowOthers((open) => !open);
                            }}
                        />
                    </View>
                )}
                {showOthers ? rows(listed) : null}
            </Stack>
        );
    }

    if (value === null && saved !== undefined && !showResults) {
        return (
            <Stack space="xs" testID="nutrition-reference-picker">
                <MatchCard
                    testID="nutrition-reference-match"
                    title={saved.title}
                    detail={saved.detail}
                    action={changeButton}
                />
                {byHandButton(draftFromAmounts(savedAmounts ?? []), 'editByHand')}
            </Stack>
        );
    }

    const down = search.isError;
    return (
        <Stack space="sm" testID="nutrition-reference-picker">
            <Inline space="xs" align="end" wrap={false}>
                <View className="max-w-field flex-1">
                    <TextInputField
                        testID="nutrition-reference-query"
                        size="sm"
                        label={t('kitchen:newIngredient.nutrition.query')}
                        placeholder={t('kitchen:newIngredient.nutrition.queryPlaceholder')}
                        value={query === '' ? name : query}
                        disabled={disabled}
                        onChangeText={setQuery}
                        onSubmitEditing={() => {
                            run();
                        }}
                        returnKeyType="search"
                        maxLength={150}
                    />
                </View>
                <View>
                    <Button
                        testID="nutrition-reference-search"
                        variant="secondary"
                        size="sm"
                        iconStart={<Icon name="searchLens" size="sm" />}
                        label={t('kitchen:nutritionLookup.search')}
                        loading={search.isPending || searching}
                        disabled={disabled || typed.length < 2 || search.isPending}
                        onPress={() => {
                            run();
                        }}
                    />
                </View>
            </Inline>
            {down ? (
                <Callout
                    testID="nutrition-reference-down"
                    tone="warning"
                    title={t('kitchen:newIngredient.nutrition.down')}
                    actions={
                        <Button
                            testID="nutrition-reference-retry"
                            variant="secondary"
                            size="sm"
                            label={t('kitchen:newIngredient.ai.retry')}
                            onPress={() => {
                                run(search.variables ?? typed);
                            }}
                        />
                    }
                />
            ) : search.data?.length === 0 ? (
                <Callout
                    testID="nutrition-reference-empty"
                    tone="warning"
                    title={t('kitchen:newIngredient.nutrition.none', { query: lookedFor })}
                />
            ) : null}
            {rows(listed)}
            {byHandButton(
                savedAmounts === undefined ? EMPTY_NUTRITION : draftFromAmounts(savedAmounts),
                savedAmounts === undefined ? 'fillByHand' : 'editByHand',
            )}
            {errorLine}
        </Stack>
    );
}
