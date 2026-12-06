import type { AllergenClass, AllergenReferenceCandidate } from '@healthy360/api-client/contracts';
import {
    Badge,
    Button,
    Callout,
    Checkbox,
    Icon,
    Inline,
    ProductCard,
    ResultRow,
    Stack,
    Tag,
    TagRow,
    Text,
    TextInputField,
} from '@healthy360/design-system';
import type { BadgeTone } from '@healthy360/design-system';
import { useLocale } from '@healthy360/i18n';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';

import { useAllergenReferenceSearch } from '../../data/kitchen-admin-hooks.ts';
import { CameraScanButton } from '../../ui/camera-scan-button.tsx';
import type { AllergenAnswer } from './allergen-answer.ts';
import {
    answerMappings,
    handFrom,
    plainRef,
    productChoices,
    productUsable,
} from './allergen-answer.ts';
import { AllergenChoiceRow } from './allergen-choice-row.tsx';
import { containmentKey, displayName } from './format.ts';

/** What the products the assistant's search found hand this panel. */
export interface AllergenSuggestion {
    readonly candidates: readonly AllergenReferenceCandidate[];
    readonly pick: number | null;
}

export interface AllergenAnswerPanelProps {
    /** The English name: what a search is for when nothing else was typed. */
    readonly name: string;
    readonly classes: readonly AllergenClass[];
    readonly value: AllergenAnswer | null;
    readonly onChange: (next: AllergenAnswer | null) => void;
    /** The assistant's own run of the product search, standing in for one until the reader searches. */
    readonly suggestion?: AllergenSuggestion | undefined;
    /** While the assistant is still searching. */
    readonly searching?: boolean | undefined;
    /** Run the product search by itself for this name — the assistant could not. */
    readonly autoSearch?: string | null | undefined;
    /** "Search a product, or fill in by hand." once Save was pressed with no answer. */
    readonly error?: string | undefined;
    readonly disabled?: boolean | undefined;
}

/**
 * The allergens of an ingredient, answered (New ingredient boards 2 and 5, 2026-12-06): the product
 * the search applied as a `ProductCard`; or the reader's own answer, by hand; or — while neither —
 * the search and its products to pick from. The same on the new form and a saved one.
 *
 * Products that list no allergen are never taken as "no allergens": an empty list is not proof. When
 * that is all a search found, an amber box asks the reader to answer.
 */
export function AllergenAnswerPanel({
    name,
    classes,
    value,
    onChange,
    suggestion,
    searching = false,
    autoSearch = null,
    error,
    disabled = false,
}: AllergenAnswerPanelProps) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const search = useAllergenReferenceSearch();
    const [query, setQuery] = useState('');
    const [showResults, setShowResults] = useState(false);
    const typed = query.trim() === '' ? name.trim() : query.trim();

    const run = (forQuery = typed, barcode?: string) => {
        if (search.isPending) return;
        if (barcode === undefined && forQuery.length < 2) return;
        search.mutate({ query: forQuery, ...(barcode === undefined ? {} : { barcode }) });
    };

    // The assistant could not run the search: run it here, once per name.
    useEffect(() => {
        if (autoSearch === null || autoSearch.trim().length < 2) return;
        if (search.variables?.query === autoSearch.trim()) return;
        run(autoSearch.trim());
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per name, not per render
    }, [autoSearch]);

    const className = (code: string) => {
        const known = classes.find((entry) => String(entry.code) === code);
        return known === undefined ? code : displayName(known.name, locale).value;
    };
    const active = classes.filter((entry) => entry.isActive);
    const candidates = search.data?.candidates ?? suggestion?.candidates ?? [];
    const lookedFor = search.variables?.barcode ?? search.variables?.query ?? name.trim();
    const down =
        search.isError ||
        (search.data !== undefined &&
            search.data.candidates.length === 0 &&
            search.data.notices.length > 0);
    const busy = searching || search.isPending;

    const searchRow = (
        <Inline space="xs" align="end" wrap={false}>
            <View className="max-w-field flex-1">
                <TextInputField
                    testID="allergen-answer-query"
                    size="sm"
                    label={t('kitchen:newIngredient.allergens.query')}
                    placeholder={t('kitchen:newIngredient.allergens.queryPlaceholder')}
                    value={query === '' ? name : query}
                    disabled={disabled}
                    onChangeText={setQuery}
                    onSubmitEditing={() => {
                        const digits = typed.replace(/\s/g, '');
                        if (/^[0-9]{8,14}$/.test(digits)) run(typed, digits);
                        else run();
                    }}
                    returnKeyType="search"
                    maxLength={150}
                    trailing={
                        <CameraScanButton
                            testID="allergen-answer-camera"
                            onScan={(scan) => {
                                const digits = scan.data.trim();
                                if (digits === '') return;
                                setQuery(digits);
                                run(digits, digits);
                            }}
                        />
                    }
                />
            </View>
            <View>
                <Button
                    testID="allergen-answer-search"
                    iconStart={<Icon name="searchLens" size="sm" />}
                    variant="secondary"
                    size="sm"
                    label={t('kitchen:nutritionLookup.search')}
                    loading={search.isPending}
                    disabled={disabled || typed.length < 2 || search.isPending}
                    onPress={() => {
                        const digits = typed.replace(/\s/g, '');
                        if (/^[0-9]{8,14}$/.test(digits)) run(typed, digits);
                        else run();
                    }}
                />
            </View>
        </Inline>
    );

    const fillByHand = (
        <Button
            testID="allergen-answer-by-hand"
            variant="quiet"
            size="sm"
            label={t('kitchen:newIngredient.allergens.fillByHand')}
            disabled={disabled}
            onPress={() => {
                setShowResults(false);
                onChange(handFrom(null));
            }}
        />
    );

    const errorLine =
        error === undefined ? null : (
            <Text testID="allergen-answer-error" variant="caption" tone="danger">
                {error}
            </Text>
        );

    /* ── a product applied ─────────────────────────────────────────────────────────────────── */
    if (value?.kind === 'product' && !showResults) {
        const candidate = value.candidate;
        const listed = productChoices(candidate);
        const namesBy = (choice: 'contains' | 'may_contain') =>
            [...listed].filter(([, c]) => c === choice).map(([code]) => className(code));
        const notListed = active
            .filter((entry) => !listed.has(String(entry.code)))
            .map((entry) => displayName(entry.name, locale).value);
        return (
            <Stack space="sm" testID="allergen-answer">
                <ProductCard
                    testID="allergen-answer-product"
                    code={plainRef(candidate.ref)}
                    title={candidate.label}
                    detail={
                        candidate.brand === null
                            ? t('kitchen:newIngredient.allergens.productDetailNoBrand', {
                                  when: readWhen(candidate.retrieved_at, t),
                              })
                            : t('kitchen:newIngredient.allergens.productDetail', {
                                  brand: candidate.brand,
                                  when: readWhen(candidate.retrieved_at, t),
                              })
                    }
                    detailLink={
                        <Text
                            variant="caption"
                            tone="brand"
                            accessibilityRole="link"
                            onPress={() => {
                                void Linking.openURL(candidate.source_url);
                            }}
                        >
                            {t('kitchen:newIngredient.allergens.viewSource')}
                        </Text>
                    }
                    action={
                        <Button
                            testID="allergen-answer-change"
                            iconStart={<Icon name="searchLens" size="sm" />}
                            variant="secondary"
                            size="sm"
                            label={t('common:action.change')}
                            disabled={disabled}
                            onPress={() => {
                                setShowResults(true);
                            }}
                        />
                    }
                    groups={[
                        {
                            key: 'contains',
                            label: t('kitchen:newIngredient.allergens.contains'),
                            tone: 'danger',
                            items: namesBy('contains'),
                        },
                        {
                            key: 'may',
                            label: t('kitchen:newIngredient.allergens.mayContain'),
                            tone: 'warning',
                            items: namesBy('may_contain'),
                        },
                        {
                            key: 'not-listed',
                            label: t('kitchen:newIngredient.allergens.notListed'),
                            tone: 'neutral',
                            display: 'text',
                            items: notListed,
                        },
                    ]}
                    footnote={t(
                        value.how === 'matched'
                            ? 'kitchen:newIngredient.allergens.matchedFromName'
                            : 'kitchen:newIngredient.allergens.pickedByYou',
                    )}
                    footerAction={
                        <Button
                            testID="allergen-answer-edit"
                            variant="quiet"
                            size="sm"
                            label={t('kitchen:newIngredient.allergens.editByHand')}
                            disabled={disabled}
                            onPress={() => {
                                onChange(handFrom(value));
                            }}
                        />
                    }
                />
            </Stack>
        );
    }

    /* ── by hand ───────────────────────────────────────────────────────────────────────────── */
    if (value?.kind === 'hand') {
        const fromChoices = productChoices(value.from);
        return (
            <Stack space="sm" testID="allergen-answer">
                <Inline space="xs" align="center" justify="between">
                    <Text variant="label">{t('kitchen:newIngredient.allergens.byHand')}</Text>
                    <Button
                        testID="allergen-answer-search-instead"
                        variant="quiet"
                        size="sm"
                        label={t('kitchen:newIngredient.allergens.searchInstead')}
                        disabled={disabled}
                        onPress={() => {
                            setShowResults(true);
                            onChange(null);
                        }}
                    />
                </Inline>
                <Checkbox
                    testID="allergen-answer-none"
                    label={t('kitchen:allergens.createNone')}
                    checked={value.none}
                    disabled={disabled}
                    onChange={(none) => {
                        onChange({
                            ...value,
                            none,
                            choices: none ? new Map() : value.choices,
                        });
                    }}
                />
                {value.none ? null : (
                    <View
                        testID="allergen-answer-grid"
                        nativeID="kitchen-ingredient-mapping-grid"
                        className="flex-row flex-wrap gap-x-5 gap-y-1.5"
                    >
                        {active.map((entry) => {
                            const code = String(entry.code);
                            const choice = value.choices.get(code) ?? 'none';
                            const changed =
                                value.from !== null && (fromChoices.get(code) ?? 'none') !== choice;
                            return (
                                <AllergenChoiceRow
                                    key={code}
                                    testID={`kitchen-ingredient-mapping-${code}`}
                                    nativeID={`kitchen-ingredient-mapping-${code}`}
                                    name={displayName(entry.name, locale).value}
                                    value={choice}
                                    disabled={disabled}
                                    {...(changed
                                        ? {
                                              note: t(
                                                  'kitchen:newIngredient.allergens.changedByYou',
                                              ),
                                          }
                                        : {})}
                                    onChange={(next) => {
                                        onChange({
                                            ...value,
                                            choices: new Map(value.choices).set(code, next),
                                        });
                                    }}
                                />
                            );
                        })}
                    </View>
                )}
                {errorLine}
            </Stack>
        );
    }

    /* ── not answered yet: searching, the amber box, or the products to pick from ───────────── */
    const noneLists =
        candidates.length > 0 && candidates.every((candidate) => candidate.mappings.length === 0);

    if (busy && candidates.length === 0) {
        return (
            <Stack space="sm" testID="allergen-answer">
                <Text testID="allergen-answer-searching" variant="caption" tone="secondary">
                    {t('kitchen:newIngredient.allergens.searching', { name: lookedFor })}
                </Text>
            </Stack>
        );
    }

    if (noneLists && !showResults && value === null && !busy) {
        return (
            <Stack space="sm" testID="allergen-answer">
                <Callout
                    testID="allergen-answer-none-listed"
                    tone="warning"
                    title={t('kitchen:newIngredient.allergens.noneListedBox', {
                        count: candidates.length,
                        name: lookedFor,
                    })}
                >
                    <Stack space="xs">
                        <Checkbox
                            testID="allergen-answer-none-listed-tick"
                            label={t('kitchen:allergens.createNone')}
                            checked={false}
                            disabled={disabled}
                            onChange={(checked) => {
                                if (checked)
                                    onChange({
                                        kind: 'hand',
                                        none: true,
                                        choices: new Map(),
                                        from: null,
                                    });
                            }}
                        />
                        <Inline space="xs" wrap>
                            {fillByHand}
                            <Button
                                testID="allergen-answer-see-products"
                                variant="quiet"
                                size="sm"
                                label={t('kitchen:newIngredient.allergens.seeProducts', {
                                    count: candidates.length,
                                })}
                                onPress={() => {
                                    setShowResults(true);
                                }}
                            />
                        </Inline>
                    </Stack>
                </Callout>
                {errorLine}
            </Stack>
        );
    }

    const inUse = value?.kind === 'product' ? value.candidate.ref : null;
    return (
        <Stack space="sm" testID="allergen-answer">
            {searchRow}
            {down ? (
                <Callout
                    testID="allergen-answer-down"
                    tone="warning"
                    title={t('kitchen:newIngredient.allergens.down')}
                    actions={
                        <>
                            <Button
                                testID="allergen-answer-retry"
                                variant="secondary"
                                size="sm"
                                label={t('kitchen:newIngredient.ai.retry')}
                                onPress={() => {
                                    run(
                                        search.variables?.barcode ??
                                            search.variables?.query ??
                                            typed,
                                    );
                                }}
                            />
                            {fillByHand}
                        </>
                    }
                />
            ) : search.data !== undefined && search.data.candidates.length === 0 ? (
                <Callout
                    testID="allergen-answer-nothing"
                    tone="warning"
                    title={t('kitchen:newIngredient.allergens.nothingFound', {
                        query: lookedFor,
                    })}
                />
            ) : null}
            {candidates.length === 0 ? null : (
                <Stack space="xs">
                    <Text variant="caption" tone="secondary">
                        {t('kitchen:newIngredient.allergens.found', {
                            count: candidates.length,
                            name: lookedFor,
                        })}
                    </Text>
                    <View className="overflow-hidden rounded-xl border border-stroke-subtle">
                        {candidates.map((candidate, index) => {
                            const usable = productUsable(candidate);
                            const code = plainRef(candidate.ref);
                            return (
                                <ResultRow
                                    key={candidate.ref}
                                    testID={`allergen-reference-${candidate.ref}`}
                                    title={candidate.label}
                                    divider={index < candidates.length - 1}
                                    selected={inUse === candidate.ref}
                                    detail={
                                        candidate.brand === null
                                            ? t(
                                                  'kitchen:newIngredient.allergens.rowDetailNoBrand',
                                                  { code },
                                              )
                                            : t('kitchen:newIngredient.allergens.rowDetail', {
                                                  brand: candidate.brand,
                                                  code,
                                              })
                                    }
                                    tags={
                                        candidate.mappings.length === 0 ? (
                                            <Tag
                                                testID={`allergen-reference-lists-none-${candidate.ref}`}
                                                label={t(
                                                    'kitchen:newIngredient.allergens.listsNone',
                                                )}
                                            />
                                        ) : (
                                            <TagRow
                                                items={candidate.mappings.map((mapping) => ({
                                                    key: String(mapping.allergen_code),
                                                    tone:
                                                        mapping.containment === 'contains'
                                                            ? 'danger'
                                                            : 'warning',
                                                    label: `${className(String(mapping.allergen_code))} · ${t(containmentKey(mapping.containment))}`,
                                                }))}
                                            />
                                        )
                                    }
                                    action={
                                        inUse === candidate.ref ? (
                                            <Badge
                                                testID={`allergen-reference-in-use-${candidate.ref}`}
                                                variant="label"
                                                tone="success"
                                                label={t('kitchen:newIngredient.allergens.inUse')}
                                            />
                                        ) : usable ? (
                                            <Button
                                                testID={`allergen-reference-select-${candidate.ref}`}
                                                variant="secondary"
                                                size="sm"
                                                label={t(
                                                    'kitchen:newIngredient.allergens.useProduct',
                                                )}
                                                disabled={disabled}
                                                onPress={() => {
                                                    setShowResults(false);
                                                    onChange({
                                                        kind: 'product',
                                                        candidate,
                                                        how: 'picked',
                                                    });
                                                }}
                                            />
                                        ) : null
                                    }
                                />
                            );
                        })}
                    </View>
                </Stack>
            )}
            {down ? null : <View>{fillByHand}</View>}
            {errorLine}
        </Stack>
    );
}

/** "today", or the day it was read. */
function readWhen(retrievedAt: string, t: TFunction): string {
    const read = new Date(retrievedAt);
    const now = new Date();
    if (Number.isNaN(read.getTime()) || read.toDateString() === now.toDateString()) {
        return t('kitchen:newIngredient.allergens.readToday');
    }
    return read.toLocaleDateString();
}

/** The badges beside the Allergens heading: what the answer holds, and where it came from. */
export function allergenHeadingBadges(
    value: AllergenAnswer | null,
    state: { readonly attempted: boolean; readonly needsAnswer: boolean },
    t: TFunction,
): readonly { readonly key: string; readonly tone: BadgeTone; readonly label: string }[] {
    const mappings = answerMappings(value);
    if (value === null || mappings === null) {
        if (state.needsAnswer)
            return [
                {
                    key: 'needed',
                    tone: 'warning',
                    label: t('kitchen:newIngredient.allergens.answerNeeded'),
                },
            ];
        return [
            {
                key: 'unanswered',
                tone: state.attempted ? 'danger' : 'neutral',
                label: t(
                    state.attempted
                        ? 'kitchen:newIngredient.allergens.notAnswered'
                        : 'kitchen:newIngredient.allergens.notAnsweredYet',
                ),
            },
            ...(value?.kind === 'hand'
                ? [
                      {
                          key: 'source',
                          tone: 'neutral' as const,
                          label: t('kitchen:newIngredient.allergens.byHand'),
                      },
                  ]
                : []),
        ];
    }
    if (mappings.length === 0) {
        return [
            {
                key: 'none',
                tone: 'success',
                label: t('kitchen:newIngredient.allergens.noAllergens'),
            },
            { key: 'source', tone: 'neutral', label: t('kitchen:newIngredient.allergens.byHand') },
        ];
    }
    const contains = mappings.filter((entry) => entry.containment === 'contains').length;
    const may = mappings.length - contains;
    return [
        ...(contains === 0
            ? []
            : [
                  {
                      key: 'contains',
                      tone: 'danger' as const,
                      label: t('kitchen:newIngredient.allergens.containsCount', {
                          count: contains,
                      }),
                  },
              ]),
        ...(may === 0
            ? []
            : [
                  {
                      key: 'may',
                      tone: 'warning' as const,
                      label: t('kitchen:newIngredient.allergens.mayContainCount', { count: may }),
                  },
              ]),
        {
            key: 'source',
            tone: 'info',
            label: t(
                value.kind === 'product'
                    ? 'kitchen:newIngredient.allergens.fromOff'
                    : value.from === null
                      ? 'kitchen:newIngredient.allergens.byHand'
                      : 'kitchen:newIngredient.allergens.offThenHand',
            ),
        },
    ];
}
