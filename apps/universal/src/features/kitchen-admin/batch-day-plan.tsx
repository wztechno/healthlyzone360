import type {
    IngredientAdmin,
    RecipeAdmin,
    RecipeVersionAdmin,
} from '@healthy360/api-client/contracts';
import {
    Badge,
    Button,
    compareNumber,
    compareText,
    DataTable,
    DatePicker,
    EmptyState,
    FormSection,
    Heading,
    Icon,
    Inline,
    QuantityInput,
    SegmentedControl,
    Select,
    Skeleton,
    Tabs,
    Text,
    useSummariseFields,
    useToast,
} from '@healthy360/design-system';
import type { ControlledColumn, DataTableColumn, SelectOption } from '@healthy360/design-system';
import { RecipeId } from '@healthy360/domain-types';
import { useFormatter, useLocale } from '@healthy360/i18n';
import type { MeasureUnit } from '@healthy360/nutrition';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useCan } from '../../access/gate.tsx';
import { toFailure } from '../../data/hooks.ts';
import {
    recipesFromPages,
    useAllRecipesQuery,
    useIngredientsByIds,
    useRecipesByIds,
} from '../../data/kitchen-admin-hooks.ts';
import { useCreateProductionOrdersMutation } from '../../data/kitchen-ops-hooks.ts';
import { useAccessState } from '../../session/session-provider.tsx';
import { todayIso } from '../commerce/dates.ts';
import { batchFactor, scaleLine, scalePackaging, sumDayPlan, withWaste } from './batch-scaling.ts';
import type { BatchMode, DayPlanTotal } from './batch-scaling.ts';
import { PRODUCTION_MANAGE_PERMISSION } from './entity-registry.ts';
import { displayName, localDay, parseQuantity, unitShortKey } from './format.ts';
import { BATCH_QUANTITY_FORMAT } from './operations/batch-sheet.tsx';
import { usePrintSheet } from './print-sheet.tsx';
import { ProductionTable } from './production-desk/production-table.tsx';
import { serverFieldErrors } from './server-field-errors.ts';

/**
 * The batch planner's Day plan (batch planner canvas, board D, built 2026-12-07).
 *
 * ```
 * Plan for [▦ Mon 7 Dec ⌄]                              [Print all sheets] [+ Start 3 batches]
 * ┌ Recipes  3 ───────────────────────────────────────────────────────────────────────────────┐
 * │ RECIPE                  PLAN BY           TARGET          BATCHES   PORTIONS            ⋯ │
 * │ Crispy Chicken          [Kg | Portions]   [260 portions]  2         260                 ⋯ │
 * │ 7 Kg · 140 portions a batch                                                               │
 * │ [+ Add a recipe ⌄]                                                                        │
 * └───────────────────────────────────────────────────────────────────────────────────────────┘
 * ┌ To issue  [All ingredients added up | Per recipe]                              14 items ──┐
 * │ ITEM            UNIT   USED BY                              TOTAL TO ISSUE                │
 * │ Flour           Kg     (Crispy 2.229) (Cheese 1.1)          3.329                         │
 * └───────────────────────────────────────────────────────────────────────────────────────────┘
 * ```
 *
 * ## Several recipes, one day, one button
 *
 * Each row is the single planner in a line: a recipe, weight or portions, a target. Under them every
 * ingredient the day takes is added up ({@link sumDayPlan}), with what each recipe asks for beside
 * the total. Start opens a **draft** batch per row, all of them or none, dated the chosen day — no
 * stock is claimed, and each batch is confirmed on its own afterwards (the user's decisions,
 * 2026-12-07).
 *
 * ## Only a published recipe can be added
 *
 * A batch is cut from the published version, and only the *current* version arrives with its lines.
 * So the figures here are the batch's own exactly when the two are one — and the Add list offers
 * just those recipes. One with a draft on top is planned from New batch, which says so.
 *
 * ## The rows send the factor
 *
 * The same exact factor the To issue list is scaled by, so a batch reserves what this page showed.
 * The server derives the yield, as it does for one batch.
 */

/** One row of the plan, as typed. */
export interface DayPlanRow {
    readonly recipeId: RecipeId;
    readonly basis: BatchMode;
    readonly target: string;
}

/** The rows as one URL value, so a reload keeps the plan: `id:basis:target,id:basis:target`. */
export function encodeDayPlanRows(rows: readonly DayPlanRow[]): string {
    return rows.map((row) => `${String(row.recipeId)}:${row.basis}:${row.target}`).join(',');
}

/** Reads {@link encodeDayPlanRows} back. Anything unreadable is dropped, never half-applied. */
export function decodeDayPlanRows(raw: string | undefined): readonly DayPlanRow[] {
    if (typeof raw !== 'string' || raw === '') return [];
    const rows: DayPlanRow[] = [];
    for (const part of raw.split(',')) {
        const [id, basis, target = ''] = part.split(':');
        const recipeId = RecipeId.safeParse(id ?? '');
        if (recipeId === null || rows.some((row) => row.recipeId === recipeId)) continue;
        rows.push({
            recipeId,
            basis: basis === 'pieces' ? 'pieces' : 'yield',
            target: parseQuantity(target) === null ? '' : target,
        });
    }
    return rows;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The day handed in the URL, or today when there is none or it has passed. */
export function initialDayPlanDay(raw: string | undefined, today: string = todayIso()): string {
    return typeof raw === 'string' && ISO_DAY.test(raw) && raw >= today ? raw : today;
}

type IssueView = 'sum' | 'per';

/** Below this a figure was not rounded — it is floating-point noise, not another batch. */
const ROUNDED_TOLERANCE = 1e-6;

/** A row worked out: its recipe once read, the version a batch is cut from, and its factor. */
interface PlannedRow extends DayPlanRow {
    readonly index: number;
    readonly record: RecipeAdmin | null;
    /** The published version, when it is the current one — the only one that arrives with lines. */
    readonly version: RecipeVersionAdmin | null;
    readonly mode: BatchMode;
    readonly factor: number | null;
    /** Why no batch can be made of this recipe, already translated; `null` when one can. */
    readonly problem: string | null;
}

function targetFieldId(recipeId: RecipeId): string {
    return `kitchen-batch-day-row-${String(recipeId)}-target`;
}

export interface BatchDayPlanProps {
    readonly rows: readonly DayPlanRow[];
    readonly onRowsChange: (rows: readonly DayPlanRow[]) => void;
    readonly day: string;
    readonly onDayChange: (day: string) => void;
}

export function BatchDayPlan({ rows, onRowsChange, day, onDayChange }: BatchDayPlanProps) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const formatter = useFormatter();
    const router = useRouter();
    const toast = useToast();
    const print = usePrintSheet();
    const canStart = useCan(PRODUCTION_MANAGE_PERMISSION);
    const branchId = useAccessState().branch?.id ?? null;
    const create = useCreateProductionOrdersMutation();

    const [view, setView] = useState<IssueView>('sum');
    const [submitted, setSubmitted] = useState(false);

    const today = todayIso();
    const number = (value: number): string => formatter.formatNumber(value, BATCH_QUANTITY_FORMAT);
    const dash = t('kitchen:list.noValue');

    const recipes = useAllRecipesQuery();
    const book = useMemo(() => recipesFromPages(recipes.data?.pages), [recipes.data]);
    const records = useRecipesByIds(useMemo(() => rows.map((row) => row.recipeId), [rows]));

    const planned: readonly PlannedRow[] = rows.map((row, index) => {
        const record = records[String(row.recipeId)] ?? null;
        const current = record?.currentVersion ?? null;
        const version = current !== null && current.status === 'published' ? current : null;
        const name = record === null ? '' : displayName(record.name, locale).value;
        const problem =
            record === null
                ? null
                : version === null
                  ? t('kitchen:ops.batch.day.rowUnpublished', { name })
                  : version.outputs.length === 0
                    ? t('kitchen:ops.production.recipeNoOutput', { name })
                    : null;
        const mode: BatchMode =
            version === null || version.yieldPieces === null ? 'yield' : row.basis;
        return {
            ...row,
            index,
            record,
            version,
            mode,
            factor:
                version === null || problem !== null
                    ? null
                    : batchFactor(version, mode, parseQuantity(row.target)),
            problem,
        };
    });

    const totals = useMemo(
        () =>
            sumDayPlan(
                planned.flatMap((row) =>
                    row.version === null
                        ? []
                        : [{ key: String(row.recipeId), version: row.version, factor: row.factor }],
                ),
            ),
        // The rows' figures are what the sum reads; `planned` is rebuilt every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [records, rows],
    );

    const ingredientIds = useMemo(() => {
        const byId = new Map<string, IngredientAdmin['id']>();
        for (const record of Object.values(records)) {
            for (const line of record.currentVersion.lines) {
                byId.set(String(line.ingredientId), line.ingredientId);
            }
            for (const line of record.currentVersion.packaging) {
                byId.set(String(line.ingredientId), line.ingredientId);
            }
        }
        return [...byId.values()];
    }, [records]);
    const ingredients = useIngredientsByIds(ingredientIds);
    const ingredientName = (id: IngredientAdmin['id']): string => {
        const found = ingredients[String(id)];
        return found === undefined ? dash : displayName(found.name, locale).value;
    };

    const failure = toFailure(create.error);
    const server = serverFieldErrors(failure);
    /** What the server refused on a row, whichever of its fields it named. */
    const serverRowError = (index: number): string | undefined =>
        server.errorFor(`items.${String(index)}.recipe_version_id`) ??
        server.errorFor(`items.${String(index)}.planned_yield`) ??
        server.errorFor(`items.${String(index)}.batch_factor`);
    const rowError = (row: PlannedRow): string | null =>
        row.problem ??
        serverRowError(row.index) ??
        (submitted && row.record !== null && row.factor === null
            ? t('kitchen:ops.production.amountRequired')
            : null);

    // A row's problem is said once, under the row — not a second time under its target box.
    useSummariseFields(
        planned.filter((row) => rowError(row) !== null).map((row) => targetFieldId(row.recipeId)),
    );

    const update = (recipeId: RecipeId, patch: Partial<DayPlanRow>) => {
        onRowsChange(rows.map((row) => (row.recipeId === recipeId ? { ...row, ...patch } : row)));
    };

    /** Restates the target in the other unit, so switching the basis keeps the row's plan. */
    const switchBasis = (row: PlannedRow, next: BatchMode) => {
        if (next === row.mode || row.version === null) return;
        const { version, factor } = row;
        if (factor === null || version.yieldPieces === null) {
            update(row.recipeId, { basis: next });
            return;
        }
        const restated =
            next === 'pieces' ? factor * version.yieldPieces : factor * version.yieldQuantity;
        update(row.recipeId, { basis: next, target: String(Math.round(restated * 1000) / 1000) });
    };

    const onPlan = new Set(rows.map((row) => String(row.recipeId)));
    const addable: readonly SelectOption[] = book
        // Published and current are one for these — see the note on the component.
        .filter((recipe) => recipe.meta.status === 'published' && !onPlan.has(String(recipe.id)))
        .map((recipe) => ({
            value: String(recipe.id),
            label: displayName(recipe.name, locale).value,
            ...(recipe.reference === null ? {} : { keywords: recipe.reference }),
        }));

    const ready = planned.filter((row) => row.factor !== null);
    const loading = planned.some((row) => row.record === null);

    const start = () => {
        setSubmitted(true);
        if (branchId === null || rows.length === 0 || loading) return;
        if (planned.some((row) => row.problem !== null || row.factor === null)) return;
        create.mutate(
            {
                branchId,
                plannedFor: day,
                items: planned.flatMap((row) =>
                    row.version === null || row.factor === null
                        ? []
                        : [
                              {
                                  recipeVersionId: row.version.id,
                                  // Six places: what the server stores a factor at.
                                  batchFactor: Math.round(row.factor * 1e6) / 1e6,
                              },
                          ],
                ),
            },
            {
                onSuccess: (orders) => {
                    toast.show({
                        testID: 'kitchen-batch-day-toast',
                        tone: 'success',
                        message: t('kitchen:ops.batch.day.createdToast', { count: orders.length }),
                    });
                    router.replace('/kitchen/production-desk');
                },
            },
        );
    };

    if (branchId === null) {
        return (
            <EmptyState
                testID="kitchen-batch-day-no-branch"
                title={t('kitchen:ops.production.noBranchTitle')}
                body={t('kitchen:ops.production.noBranchBody')}
            />
        );
    }

    const recipeColumns: readonly DataTableColumn<PlannedRow>[] = [
        {
            key: 'recipe',
            role: 'title',
            label: t('kitchen:ops.batch.recipeLabel'),
            width: 260,
            priority: 100,
            render: (row) =>
                row.record === null ? (
                    <Skeleton heightClassName="h-5" widthClassName="w-40" />
                ) : (
                    <View className="min-w-0 gap-0.5 py-1">
                        <Text
                            variant="bodyStrong"
                            numberOfLines={1}
                            testID={`kitchen-batch-day-row-${String(row.recipeId)}-name`}
                        >
                            {displayName(row.record.name, locale).value}
                        </Text>
                        {row.version === null ? null : (
                            <Text variant="caption" tone="secondary" numberOfLines={1}>
                                {batchLine(row.version, number, t)}
                            </Text>
                        )}
                    </View>
                ),
        },
        {
            key: 'basis',
            label: t('kitchen:ops.batch.day.columnPlanBy'),
            width: 220,
            priority: 80,
            render: (row) => (
                <SegmentedControl<BatchMode>
                    testID={`kitchen-batch-day-row-${String(row.recipeId)}-basis`}
                    label={t('kitchen:ops.batch.day.planByFor', { name: rowName(row, locale) })}
                    value={row.mode}
                    radio
                    onChange={(next) => {
                        switchBasis(row, next);
                    }}
                    items={[
                        {
                            value: 'yield',
                            label: t(unitShortKey(row.version?.yieldUnit ?? 'kg')),
                            disabled: row.version === null,
                            testID: `kitchen-batch-day-row-${String(row.recipeId)}-basis-yield`,
                        },
                        {
                            value: 'pieces',
                            label: t('kitchen:ops.batch.basisPortions'),
                            disabled: row.version === null || row.version.yieldPieces === null,
                            testID: `kitchen-batch-day-row-${String(row.recipeId)}-basis-pieces`,
                        },
                    ]}
                />
            ),
        },
        {
            key: 'target',
            label: t('kitchen:ops.batch.targetLabel'),
            width: 180,
            priority: 95,
            render: (row) => (
                <QuantityInput
                    testID={targetFieldId(row.recipeId)}
                    id={targetFieldId(row.recipeId)}
                    size="xs"
                    labelHidden
                    label={t('kitchen:ops.batch.day.targetFor', { name: rowName(row, locale) })}
                    placeholder={t('kitchen:fields.quantityPlaceholder')}
                    value={row.target}
                    disabled={row.version === null}
                    unit={
                        row.mode === 'pieces'
                            ? t('kitchen:ops.batch.portionsUnit')
                            : t(unitShortKey(row.version?.yieldUnit ?? 'kg'))
                    }
                    {...(rowError(row) === null ? {} : { error: rowError(row) ?? '' })}
                    onChangeText={(target) => {
                        update(row.recipeId, { target });
                    }}
                />
            ),
        },
        {
            key: 'batches',
            role: 'metric',
            label: t('kitchen:ops.batch.factBatches'),
            width: 100,
            priority: 70,
            mono: true,
            render: (row) => (
                <Text
                    variant="bodyStrong"
                    className="tabular-nums"
                    testID={`kitchen-batch-day-row-${String(row.recipeId)}-batches`}
                >
                    {row.factor === null ? dash : number(Math.ceil(row.factor - ROUNDED_TOLERANCE))}
                </Text>
            ),
        },
        {
            key: 'portions',
            label: t('kitchen:ops.batch.factPortions'),
            width: 100,
            priority: 60,
            mono: true,
            render: (row) => (
                <Text
                    variant="mono"
                    tone="secondary"
                    testID={`kitchen-batch-day-row-${String(row.recipeId)}-portions`}
                >
                    {row.factor === null || row.version === null || row.version.yieldPieces === null
                        ? dash
                        : number(Math.round(row.factor * row.version.yieldPieces))}
                </Text>
            ),
        },
    ];

    const recipeLabel = (key: string): string => {
        const record = records[key];
        return record === undefined ? dash : displayName(record.name, locale).value;
    };

    const totalColumns: readonly ControlledColumn<DayPlanTotal, DataTableColumn<DayPlanTotal>>[] = [
        {
            key: 'name',
            role: 'title',
            label: t('kitchen:ops.batch.columnDesignation'),
            width: 220,
            priority: 100,
            sort: (left, right, direction) =>
                compareText(
                    ingredientName(left.ingredientId),
                    ingredientName(right.ingredientId),
                    direction,
                ),
            render: (row) => (
                <View className="min-w-0 gap-0.5">
                    <Text variant="bodyStrong" numberOfLines={1} testID={`${totalRowId(row)}-name`}>
                        {ingredientName(row.ingredientId)}
                    </Text>
                    {ingredients[String(row.ingredientId)]?.reference == null ? null : (
                        <Text variant="caption" tone="secondary" numberOfLines={1}>
                            {ingredients[String(row.ingredientId)]?.reference}
                        </Text>
                    )}
                </View>
            ),
        },
        {
            key: 'unit',
            label: t('kitchen:ops.batch.columnUnit'),
            width: 80,
            priority: 60,
            value: (row) => t(unitShortKey(row.unit)),
        },
        {
            key: 'uses',
            label: t('kitchen:ops.batch.day.columnUsedBy'),
            width: 320,
            priority: 50,
            render: (row) => (
                <View className="flex-row flex-wrap gap-1 py-1" testID={`${totalRowId(row)}-uses`}>
                    {row.uses.map((use) => (
                        <Badge
                            key={use.key}
                            tone="neutral"
                            icon={null}
                            label={t('kitchen:ops.batch.day.usedBy', {
                                name: recipeLabel(use.key),
                                quantity: number(use.quantity),
                            })}
                        />
                    ))}
                </View>
            ),
        },
        {
            key: 'total',
            role: 'metric',
            label: t('kitchen:ops.batch.day.columnTotal'),
            width: 140,
            priority: 90,
            mono: true,
            sort: (left, right, direction) => compareNumber(left.total, right.total, direction),
            render: (row) => (
                <Text
                    variant="bodyStrong"
                    className="tabular-nums"
                    testID={`${totalRowId(row)}-total`}
                >
                    {number(row.total)}
                </Text>
            ),
        },
    ];

    const dayLabel =
        day === today
            ? t('kitchen:ops.batch.day.today', {
                  date: formatter.formatDate(localDay(day), {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                  }),
              })
            : formatter.formatDate(localDay(day), {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
              });

    return (
        <View testID="kitchen-batch-day" className="z-auto gap-3">
            {/* ── Plan for, and the two actions ─────────────────────────────────────────── */}
            <View className="relative z-sticky flex-row flex-wrap items-center gap-3">
                <Heading level={1} className="!text-role-title font-bold">
                    {t('kitchen:ops.batch.day.planFor')}
                </Heading>
                <DatePicker
                    testID="kitchen-batch-day-date"
                    trigger="pill"
                    label={t('kitchen:ops.batch.day.dateLabel')}
                    value={day}
                    valueLabel={dayLabel}
                    today={today}
                    min={today}
                    onChange={onDayChange}
                />
                <View className="flex-1" />
                <Inline space="xs" align="center">
                    {print.mode === 'browser' ? (
                        <Button
                            testID="kitchen-batch-day-print"
                            size="sm"
                            variant="secondary"
                            label={t('kitchen:ops.batch.day.printAll')}
                            iconStart={<Icon name="printer" size="sm" />}
                            disabled={ready.length === 0}
                            onPress={print.print}
                        />
                    ) : null}
                    {canStart ? (
                        <Button
                            testID="kitchen-batch-day-start"
                            size="sm"
                            label={
                                rows.length === 0
                                    ? t('kitchen:ops.batch.day.startNone')
                                    : t('kitchen:ops.batch.day.start', { count: rows.length })
                            }
                            iconStart={<Icon name="plus" size="sm" />}
                            disabled={rows.length === 0}
                            loading={create.isPending}
                            onPress={start}
                        />
                    ) : null}
                </Inline>
            </View>

            {/* A refusal that names no row still has to say something. */}
            {failure !== null && (!server.isValidation || server.unplaced !== null) ? (
                <Text testID="kitchen-batch-day-error" variant="caption" tone="danger">
                    {server.unplaced ?? failure.message}
                </Text>
            ) : null}

            {/* ── The recipes ────────────────────────────────────────────────────────────── */}
            <View className="relative z-raised">
                <FormSection
                    first
                    variant="panel"
                    testID="kitchen-batch-day-recipes"
                    title={t('kitchen:ops.batch.day.recipesHeading')}
                    aside={
                        <Badge
                            testID="kitchen-batch-day-recipe-count"
                            tone="neutral"
                            icon={null}
                            label={String(rows.length)}
                        />
                    }
                >
                    <View className="z-auto gap-3">
                        {rows.length === 0 ? null : (
                            <DataTable<PlannedRow>
                                lines
                                testID="kitchen-batch-day-rows"
                                label={t('kitchen:ops.batch.day.recipesHeading')}
                                columns={recipeColumns}
                                rows={planned}
                                rowKey={(row) => String(row.recipeId)}
                                density="sm"
                                rowActionsLabel={t('kitchen:list.rowActions')}
                                rowActions={(row) => [
                                    {
                                        key: 'remove',
                                        label: t('kitchen:ops.batch.day.remove'),
                                        tone: 'danger',
                                        onSelect: () => {
                                            onRowsChange(
                                                rows.filter(
                                                    (other) => other.recipeId !== row.recipeId,
                                                ),
                                            );
                                        },
                                    },
                                ]}
                                rowTone={(row) => (rowError(row) === null ? undefined : 'danger')}
                                rowNote={(row): ReactNode => {
                                    const error = rowError(row);
                                    return error === null ? null : (
                                        <Text
                                            testID={`kitchen-batch-day-row-${String(row.recipeId)}-error`}
                                            variant="caption"
                                            tone="danger"
                                        >
                                            {error}
                                        </Text>
                                    );
                                }}
                            />
                        )}
                        <View className="z-auto flex-row">
                            <Select
                                testID="kitchen-batch-day-add"
                                trigger="pill"
                                label={t('kitchen:ops.batch.day.addRecipe')}
                                placeholder={t('kitchen:ops.batch.day.addRecipe')}
                                value={null}
                                loading={recipes.isPending}
                                options={addable}
                                onChange={(value) => {
                                    const recipeId = RecipeId.safeParse(value);
                                    if (recipeId === null) return;
                                    onRowsChange([
                                        ...rows,
                                        { recipeId, basis: 'pieces', target: '' },
                                    ]);
                                }}
                            />
                        </View>
                    </View>
                </FormSection>
            </View>

            {/* ── To issue ───────────────────────────────────────────────────────────────── */}
            <FormSection
                first
                variant="panel"
                testID="kitchen-batch-day-issue"
                title={t('kitchen:ops.batch.columnToIssue')}
                aside={
                    totals.length === 0 ? undefined : (
                        <Text
                            testID="kitchen-batch-day-item-count"
                            variant="caption"
                            tone="secondary"
                        >
                            {t('kitchen:ops.batch.day.itemCount', { count: totals.length })}
                        </Text>
                    )
                }
                actions={
                    <Tabs<IssueView>
                        testID="kitchen-batch-day-view"
                        variant="segmented"
                        label={t('kitchen:ops.batch.day.viewLabel')}
                        value={view}
                        onChange={setView}
                        items={[
                            {
                                value: 'sum',
                                label: t('kitchen:ops.batch.day.viewSum'),
                                testID: 'kitchen-batch-day-view-sum',
                            },
                            {
                                value: 'per',
                                label: t('kitchen:ops.batch.day.viewPer'),
                                testID: 'kitchen-batch-day-view-per',
                            },
                        ]}
                    />
                }
            >
                {ready.length === 0 ? (
                    <EmptyState
                        testID="kitchen-batch-day-empty"
                        title={t(
                            rows.length === 0
                                ? 'kitchen:ops.batch.day.emptyTitle'
                                : 'kitchen:ops.batch.targetNeededTitle',
                        )}
                    />
                ) : view === 'sum' ? (
                    <ProductionTable<DayPlanTotal>
                        bare
                        testID="kitchen-batch-day-totals"
                        title={t('kitchen:ops.batch.day.viewSum')}
                        rows={totals}
                        columns={totalColumns}
                        rowKey={totalRowId}
                    />
                ) : (
                    <View className="gap-4">
                        {ready.map((row) =>
                            row.version === null || row.factor === null ? null : (
                                <RecipeIssue
                                    key={String(row.recipeId)}
                                    recipeId={row.recipeId}
                                    name={rowName(row, locale)}
                                    version={row.version}
                                    factor={row.factor}
                                    ingredientName={ingredientName}
                                />
                            ),
                        )}
                    </View>
                )}
            </FormSection>
        </View>
    );
}

function totalRowId(row: DayPlanTotal): string {
    return `kitchen-batch-day-total-${String(row.ingredientId)}-${row.unit}`;
}

function rowName(row: PlannedRow, locale: string): string {
    return row.record === null ? '' : displayName(row.record.name, locale).value;
}

/** What one batch of the version makes — "7 Kg · 20 portions a batch". */
function batchLine(
    version: RecipeVersionAdmin,
    number: (value: number) => string,
    t: ReturnType<typeof useTranslation>['t'],
): string {
    const quantity = `${number(version.yieldQuantity)} ${t(unitShortKey(version.yieldUnit))}`;
    return version.yieldPieces === null
        ? t('kitchen:ops.batch.batchMakes', { quantity })
        : t('kitchen:ops.batch.batchMakesPortions', { quantity, count: version.yieldPieces });
}

/** One line of a recipe's own sheet: an ingredient or a packaging item, per batch and to issue. */
interface IssueLine {
    readonly id: string;
    readonly ingredientId: IngredientAdmin['id'];
    readonly unit: MeasureUnit;
    readonly base: number;
    readonly issue: number;
}

interface RecipeIssueProps {
    readonly recipeId: RecipeId;
    readonly name: string;
    readonly version: RecipeVersionAdmin;
    readonly factor: number;
    readonly ingredientName: (id: IngredientAdmin['id']) => string;
}

/** The Per recipe view's group: the recipe, its batches and factor, then its own lines. */
function RecipeIssue({ recipeId, name, version, factor, ingredientName }: RecipeIssueProps) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const number = (value: number): string => formatter.formatNumber(value, BATCH_QUANTITY_FORMAT);

    const ingredientFactor = withWaste(factor, version.wastePercent);
    const packagingFactor = withWaste(factor, version.packagingWastePercent);
    const lines: readonly IssueLine[] = [
        ...version.lines.map((line, index) => ({
            id: `line-${String(index)}`,
            ingredientId: line.ingredientId,
            unit: line.unit,
            base: line.quantity,
            issue: scaleLine(line.quantity, ingredientFactor),
        })),
        ...version.packaging.map((line, index) => ({
            id: `packaging-${String(index)}`,
            ingredientId: line.ingredientId,
            unit: line.unit,
            base: line.quantity,
            issue: scalePackaging(line.quantity, packagingFactor, line.unit),
        })),
    ];

    const columns: readonly ControlledColumn<IssueLine, DataTableColumn<IssueLine>>[] = [
        {
            key: 'name',
            role: 'title',
            label: t('kitchen:ops.batch.columnDesignation'),
            width: 220,
            priority: 100,
            sort: (left, right, direction) =>
                compareText(
                    ingredientName(left.ingredientId),
                    ingredientName(right.ingredientId),
                    direction,
                ),
            render: (line) => <Text variant="bodyStrong">{ingredientName(line.ingredientId)}</Text>,
        },
        {
            key: 'unit',
            label: t('kitchen:ops.batch.columnUnit'),
            width: 80,
            priority: 60,
            value: (line) => t(unitShortKey(line.unit)),
        },
        {
            key: 'base',
            label: t('kitchen:ops.batch.columnPerBatch'),
            width: 120,
            priority: 50,
            mono: true,
            sort: (left, right, direction) => compareNumber(left.base, right.base, direction),
            value: (line) => number(line.base),
        },
        {
            key: 'issue',
            role: 'metric',
            label: t('kitchen:ops.batch.columnToIssue'),
            width: 120,
            priority: 90,
            mono: true,
            sort: (left, right, direction) => compareNumber(left.issue, right.issue, direction),
            render: (line) => (
                <Text variant="bodyStrong" className="tabular-nums">
                    {number(line.issue)}
                </Text>
            ),
        },
    ];

    const testID = `kitchen-batch-day-per-${String(recipeId)}`;
    return (
        <View testID={testID} className="gap-2">
            <View className="flex-row flex-wrap items-center gap-2">
                <Heading level={3}>{name}</Heading>
                <Badge
                    tone="brand"
                    icon={null}
                    label={t('kitchen:ops.batch.quickBatches', {
                        count: Math.ceil(factor - ROUNDED_TOLERANCE),
                    })}
                />
                <Text variant="caption" tone="secondary">
                    {t('kitchen:ops.batch.baseTimes', { factor: number(factor) })}
                </Text>
            </View>
            <ProductionTable<IssueLine>
                bare
                testID={`${testID}-lines`}
                title={name}
                rows={lines}
                columns={columns}
                rowKey={(line) => line.id}
            />
        </View>
    );
}
