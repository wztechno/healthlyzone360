import type { IngredientAdmin } from '@healthy360/api-client/contracts';
import {
    Badge,
    Button,
    Cascade,
    Checkbox,
    DATA_TABLE_PRIORITY,
    DATA_TABLE_ROW_ICONS,
    DataTable,
    EmptyState,
    ErrorState,
    Inline,
    LensBar,
    PageHeader,
    TableSkeleton,
    Text,
    useToast,
} from '@healthy360/design-system';
import type { BadgeTone, DataTableColumn, LensFigure } from '@healthy360/design-system';
import { useFormatter, useLocale } from '@healthy360/i18n';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Gate, useCan } from '../../../access/gate.tsx';
import { toFailure } from '../../../data/hooks.ts';
import {
    useConfirmIngredientSuggestionsMutation,
    useFillIngredientGapsMutation,
    useIngredientWholeSetQuery,
} from '../../../data/kitchen-admin-hooks.ts';
import { withReturnTo } from '../../../navigation/return-to.ts';
import { AllergenChip } from '../catalogue/allergen-chip.tsx';
import { CATALOGUE_MANAGE_PERMISSION, CATALOGUE_VIEW_PERMISSION } from '../entity-registry.ts';
import { displayName, trimDecimal } from '../format.ts';
import { useKitchenTrailLeaf } from '../kitchen-ops-shell.tsx';
import { allergenLabel } from '../ops-format.ts';

const ROUTE = '/kitchen/ingredients/incomplete';
const FILTER = { incomplete: true } as const;
/** How often the page looks again while the assistant is still working. */
const POLL_MS = 10_000;

type Standing = 'ready' | 'waiting' | 'manual';

const STANDING_TONE: Readonly<Record<Standing, BadgeTone>> = {
    ready: 'success',
    waiting: 'info',
    manual: 'warning',
};

/** Something suggested can be confirmed; nothing yet but still being looked up; or a person's turn. */
function standingOf(row: IngredientAdmin): Standing {
    // Both halves come from one run, so a row is offered once it is over, not half-way through.
    if (row.aiFill?.status === 'queued') return 'waiting';
    return row.pendingNutrition?.suggestion != null || row.pendingAllergens?.suggestion != null
        ? 'ready'
        : 'manual';
}

/**
 * `/kitchen/ingredients/incomplete` — where what an import left out is finished. The assistant's
 * nutrition and allergens are suggestions until a person confirms them here, one row or many; a row
 * it could not answer opens in the ingredient form.
 */
export function IncompleteIngredientsScreen() {
    return (
        <Gate
            area="kitchen"
            requirement={{ allOf: [CATALOGUE_VIEW_PERMISSION] }}
            testID="kitchen-ingredients-incomplete"
        >
            <IncompleteIngredients />
        </Gate>
    );
}

function IncompleteIngredients() {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const formatter = useFormatter();
    const router = useRouter();
    const toast = useToast();
    const canManage = useCan(CATALOGUE_MANAGE_PERMISSION);
    const query = useIngredientWholeSetQuery(FILTER);
    const confirm = useConfirmIngredientSuggestionsMutation();
    const askAgain = useFillIngredientGapsMutation();
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const [standing, setStanding] = useState<Standing | null>(null);
    useKitchenTrailLeaf(t('kitchen:incomplete.title'));

    const every = useMemo(() => query.data ?? [], [query.data]);
    const rows = standing === null ? every : every.filter((row) => standingOf(row) === standing);
    const count = (of: Standing) => every.filter((row) => standingOf(row) === of).length;
    const waiting = count('waiting');
    const ready = rows.filter((row) => standingOf(row) === 'ready');
    // A row that left the list, or is being looked up again, is no longer picked whatever the set says.
    const selected = ready.filter((row) => picked.has(String(row.id)));

    const { refetch } = query;
    useEffect(() => {
        if (waiting === 0) return undefined;
        const timer = setInterval(() => void refetch(), POLL_MS);
        return () => {
            clearInterval(timer);
        };
    }, [waiting, refetch]);

    const run = (chosen: readonly IngredientAdmin[]) => {
        confirm.mutate(
            chosen.map((row) => ({ id: row.id, lockVersion: row.meta.lockVersion })),
            {
                onSuccess: (results) => {
                    const done = results.filter((result) => result.outcome === 'confirmed').length;
                    const left = results.length - done;
                    setPicked(new Set());
                    if (done > 0) {
                        toast.show({
                            testID: 'kitchen-ingredients-incomplete-confirmed-toast',
                            tone: 'success',
                            message: t('kitchen:incomplete.confirmedToast', { count: done }),
                        });
                    }
                    if (left > 0) {
                        toast.show({
                            testID: 'kitchen-ingredients-incomplete-left-toast',
                            tone: 'warning',
                            message: t('kitchen:incomplete.notConfirmedToast', { count: left }),
                        });
                    }
                },
                onError: (error) => {
                    toast.show({
                        testID: 'kitchen-ingredients-incomplete-failed-toast',
                        tone: 'danger',
                        message: toFailure(error)?.message ?? t('kitchen:incomplete.failedToast'),
                    });
                },
            },
        );
    };

    const ask = () => {
        askAgain.mutate(undefined, {
            onSuccess: (queued) => {
                toast.show({
                    testID: 'kitchen-ingredients-incomplete-asked-toast',
                    tone: queued === 0 ? 'warning' : 'success',
                    message:
                        queued === 0
                            ? t('kitchen:incomplete.askedNoneToast')
                            : t('kitchen:incomplete.askedToast', { count: queued }),
                });
            },
            onError: (error) => {
                toast.show({
                    testID: 'kitchen-ingredients-incomplete-failed-toast',
                    tone: 'danger',
                    message: toFailure(error)?.message ?? t('kitchen:incomplete.askedNoneToast'),
                });
            },
        });
    };

    const open = (row: IngredientAdmin) => {
        router.push(withReturnTo(`/kitchen/ingredients/${String(row.id)}`, ROUTE) as never);
    };

    /** What a half with no suggestion says: settled, still being looked up, or nothing found. */
    const blank = (row: IngredientAdmin, owed: boolean) =>
        !owed
            ? t('kitchen:incomplete.settled')
            : standingOf(row) === 'waiting'
              ? t('kitchen:incomplete.lookingUp')
              : t('kitchen:incomplete.noMatch');

    const figuresOf = (row: IngredientAdmin): string | null => {
        const suggestion = row.pendingNutrition?.suggestion;
        if (suggestion == null) return null;
        const amounts = new Map(
            suggestion.nutrition_per_100g.amounts.map((entry) => [entry.nutrient_id, entry.value]),
        );
        const figure = (id: string) =>
            formatter.formatNumber(amounts.get(id) ?? 0, { maximumFractionDigits: 1 });
        return t('kitchen:incomplete.nutritionPer100g', {
            kcal: figure('energy'),
            protein: figure('protein'),
            carbohydrate: figure('carbohydrate'),
            fat: figure('fat'),
        });
    };

    const filledOf = (row: IngredientAdmin): string =>
        (row.aiFill?.fields ?? [])
            .filter((field) => field !== 'name_ar')
            .map((field) => {
                const label = t(`kitchen:incomplete.field.${field}`);
                if (field === 'grams_per_unit' && row.gramsPerUnit !== null) {
                    return `${label}: ${trimDecimal(String(row.gramsPerUnit))}`;
                }
                return label;
            })
            .join(' · ');

    const columns: readonly DataTableColumn<IngredientAdmin>[] = [
        {
            key: 'select',
            label: t('kitchen:incomplete.columnSelect'),
            width: 72,
            priority: DATA_TABLE_PRIORITY.designation,
            role: 'meta',
            value: () => '',
            render: (row) =>
                canManage && standingOf(row) === 'ready' ? (
                    <Checkbox
                        testID={`kitchen-ingredients-incomplete-pick-${String(row.id)}`}
                        labelHidden
                        label={t('kitchen:incomplete.selectRow', {
                            name: displayName(row.name, locale).value,
                        })}
                        checked={picked.has(String(row.id))}
                        onChange={(on) => {
                            const next = new Set(picked);
                            if (on) next.add(String(row.id));
                            else next.delete(String(row.id));
                            setPicked(next);
                        }}
                    />
                ) : null,
        },
        {
            key: 'name',
            label: t('kitchen:incomplete.columnName'),
            width: 200,
            priority: DATA_TABLE_PRIORITY.designation,
            role: 'title',
            value: (row) => displayName(row.name, locale).value,
            render: (row) => (
                <View className="min-w-0 flex-1 py-1">
                    <Text variant="strong" numberOfLines={2}>
                        {displayName(row.name, locale).value}
                    </Text>
                    <Text variant="caption" tone="secondary">
                        {row.reference ?? ''}
                    </Text>
                    {/* The assistant's Arabic name is already saved, so a wrong one has to be seen here. */}
                    {row.aiFill?.fields.includes('name_ar') === true ? (
                        <Text variant="caption" tone="secondary" numberOfLines={2}>
                            {t('kitchen:incomplete.aiName', { name: row.name.ar })}
                        </Text>
                    ) : null}
                </View>
            ),
        },
        {
            key: 'nutrition',
            label: t('kitchen:incomplete.columnNutrition'),
            width: 300,
            min: 220,
            priority: DATA_TABLE_PRIORITY.reference,
            role: 'meta',
            value: (row) => figuresOf(row) ?? blank(row, row.pendingNutrition != null),
            render: (row) => {
                const figures = figuresOf(row);
                return figures === null ? (
                    <Text tone="secondary">{blank(row, row.pendingNutrition != null)}</Text>
                ) : (
                    <View className="min-w-0 flex-1 py-1">
                        <Text numberOfLines={2}>{row.pendingNutrition?.suggestion?.label}</Text>
                        <Text variant="caption" tone="secondary" numberOfLines={2}>
                            {figures}
                        </Text>
                    </View>
                );
            },
        },
        {
            key: 'allergens',
            label: t('kitchen:incomplete.columnAllergens'),
            width: 260,
            min: 200,
            priority: DATA_TABLE_PRIORITY.reference,
            role: 'meta',
            value: (row) => {
                const suggestion = row.pendingAllergens?.suggestion;
                if (suggestion == null) return blank(row, row.pendingAllergens != null);
                if (suggestion.allergens.length === 0) return t('kitchen:incomplete.none');
                return suggestion.allergens
                    .map((entry) => {
                        const name = allergenLabel(entry.allergenCode, t);
                        return entry.containment === 'contains'
                            ? name
                            : t('kitchen:incomplete.mayContain', { name });
                    })
                    .join(t('kitchen:common.listSeparator'));
            },
            render: (row) => {
                const suggestion = row.pendingAllergens?.suggestion;
                if (suggestion == null) {
                    return <Text tone="secondary">{blank(row, row.pendingAllergens != null)}</Text>;
                }
                return (
                    <View className="min-w-0 flex-1 gap-1 py-1">
                        {suggestion.allergens.length === 0 ? (
                            <Text>{t('kitchen:incomplete.none')}</Text>
                        ) : (
                            <View className="flex-row flex-wrap gap-1">
                                {suggestion.allergens.map((entry) => (
                                    <AllergenChip
                                        key={String(entry.allergenCode)}
                                        code={String(entry.allergenCode)}
                                        containment={entry.containment}
                                    />
                                ))}
                            </View>
                        )}
                        {suggestion.reason === null ? null : (
                            <Text variant="caption" tone="secondary" numberOfLines={3}>
                                {suggestion.reason}
                            </Text>
                        )}
                    </View>
                );
            },
        },
        {
            key: 'filled',
            label: t('kitchen:incomplete.columnFilled'),
            width: 200,
            priority: DATA_TABLE_PRIORITY.updated,
            role: 'meta',
            value: (row) => filledOf(row),
            render: (row) => (
                <View className="min-w-0 flex-1 py-1">
                    <Text variant="caption" tone="secondary" numberOfLines={4}>
                        {filledOf(row)}
                    </Text>
                </View>
            ),
        },
        {
            key: 'status',
            label: t('kitchen:incomplete.columnStatus'),
            width: 150,
            priority: DATA_TABLE_PRIORITY.status,
            role: 'status',
            value: (row) => t(STANDING_LABEL[standingOf(row)]),
            render: (row) => (
                <Badge
                    variant="dot"
                    tone={STANDING_TONE[standingOf(row)]}
                    label={t(STANDING_LABEL[standingOf(row)])}
                />
            ),
        },
    ];

    const figure = (key: Standing): LensFigure => ({
        key,
        label: t(STANDING_LABEL[key]),
        value: query.isPending ? null : count(key),
        tone:
            STANDING_TONE[key] === 'success'
                ? 'success'
                : STANDING_TONE[key] === 'info'
                  ? 'info'
                  : 'warning',
        active: standing === key,
        onPress: () => {
            setStanding(standing === key ? null : key);
        },
        accessibilityLabel: t(STANDING_LABEL[key]),
    });
    const failure = toFailure(query.error);
    const joined = !query.isPending && failure === null && rows.length > 0;

    return (
        <Cascade space="md" testID="kitchen-ingredients-incomplete-screen">
            <PageHeader
                testID="kitchen-ingredients-incomplete-header"
                title={t('kitchen:incomplete.title')}
                info={t('kitchen:incomplete.info')}
            />
            <View className={joined ? 'z-10' : 'z-10 gap-4'}>
                <LensBar
                    testID="kitchen-ingredients-incomplete-toolbar"
                    joined={joined}
                    label={t('kitchen:incomplete.caption')}
                    figures={[
                        {
                            key: 'all',
                            label: t('kitchen:incomplete.statAll'),
                            value: query.isPending ? null : every.length,
                            active: standing === null,
                            onPress: () => {
                                setStanding(null);
                            },
                            accessibilityLabel: t('kitchen:incomplete.caption'),
                        },
                        { ...figure('ready'), separated: true },
                        figure('waiting'),
                        figure('manual'),
                    ]}
                    scope={
                        canManage && ready.length > 0 ? (
                            <Checkbox
                                testID="kitchen-ingredients-incomplete-pick-all"
                                label={t('kitchen:incomplete.selectAll')}
                                checked={selected.length === ready.length}
                                mixed={selected.length > 0 && selected.length < ready.length}
                                onChange={(on) => {
                                    setPicked(
                                        new Set(on ? ready.map((row) => String(row.id)) : []),
                                    );
                                }}
                            />
                        ) : undefined
                    }
                    actions={
                        canManage ? (
                            <Inline space="xs" align="center">
                                <Button
                                    testID="kitchen-ingredients-incomplete-ask"
                                    variant="secondary"
                                    label={t('kitchen:incomplete.askAgain')}
                                    loading={askAgain.isPending}
                                    disabled={
                                        count('manual') === 0 && ready.length === every.length
                                    }
                                    onPress={ask}
                                />
                                <Button
                                    testID="kitchen-ingredients-incomplete-confirm"
                                    label={t('kitchen:incomplete.confirmSelected', {
                                        count: selected.length,
                                    })}
                                    loading={confirm.isPending}
                                    disabled={selected.length === 0}
                                    onPress={() => {
                                        run(selected);
                                    }}
                                />
                            </Inline>
                        ) : undefined
                    }
                    result={
                        query.isPending
                            ? null
                            : t('kitchen:lens.result', { shown: rows.length, total: every.length })
                    }
                    clearLabel={t('kitchen:lens.clear')}
                />
                {query.isPending ? (
                    <TableSkeleton
                        testID="kitchen-ingredients-incomplete-loading"
                        partTestID="kitchen-ingredients-incomplete"
                    />
                ) : failure !== null ? (
                    <ErrorState
                        testID="kitchen-ingredients-incomplete-error"
                        failure={failure}
                        onRetry={() => {
                            void refetch();
                        }}
                        retrying={query.isFetching}
                    />
                ) : rows.length === 0 ? (
                    <EmptyState
                        testID="kitchen-ingredients-incomplete-empty"
                        title={t('kitchen:incomplete.emptyTitle')}
                        body={standing === null ? t('kitchen:incomplete.emptyBody') : undefined}
                    />
                ) : (
                    <DataTable<IngredientAdmin>
                        testID="kitchen-ingredients-incomplete-table"
                        label={t('kitchen:incomplete.caption')}
                        joined
                        columns={columns}
                        rows={rows}
                        rowKey={(row) => String(row.id)}
                        isRowSelected={(row) => picked.has(String(row.id))}
                        onRowPress={open}
                        rowActionsLabel={t('kitchen:list.rowActions')}
                        rowActions={
                            canManage
                                ? (row) => [
                                      ...(standingOf(row) === 'ready'
                                          ? [
                                                {
                                                    key: 'confirm',
                                                    label: t('kitchen:incomplete.confirm'),
                                                    icon: 'check' as const,
                                                    testID: `kitchen-ingredients-incomplete-confirm-${String(row.id)}`,
                                                    disabled: confirm.isPending,
                                                    onSelect: () => {
                                                        run([row]);
                                                    },
                                                },
                                            ]
                                          : []),
                                      {
                                          key: 'edit',
                                          label: t('kitchen:incomplete.edit'),
                                          icon: DATA_TABLE_ROW_ICONS.edit,
                                          testID: `kitchen-ingredients-incomplete-edit-${String(row.id)}`,
                                          onSelect: () => {
                                              open(row);
                                          },
                                      },
                                  ]
                                : undefined
                        }
                    />
                )}
            </View>
        </Cascade>
    );
}

const STANDING_LABEL: Readonly<Record<Standing, string>> = {
    ready: 'kitchen:incomplete.statReady',
    waiting: 'kitchen:incomplete.statWaiting',
    manual: 'kitchen:incomplete.statManual',
};
