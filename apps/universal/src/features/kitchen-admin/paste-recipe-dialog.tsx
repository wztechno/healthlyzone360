import type { RecipeTextLine } from '@healthy360/api-client/contracts';
import { PACKAGING_CATEGORY_CODE } from '@healthy360/api-client/contracts';
import {
    AssistBar,
    Button,
    Checkbox,
    Dialog,
    Icon,
    QuantityInput,
    Select,
    Text,
    TextInputField,
} from '@healthy360/design-system';
import { useFormatter, useLocale } from '@healthy360/i18n';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useIngredientWholeSetQuery, useReadRecipeText } from '../../data/kitchen-admin-hooks.ts';
import { displayName, parseQuantity, unitShortKey } from './format.ts';
import { useIngredientQuickAdd } from './ingredient-quick-add.tsx';
import { isUsable, lineReplacedBy, pastedRows, withIngredient } from './paste-recipe.ts';
import type { PastedRow } from './paste-recipe.ts';
import { ingredientEntry } from './recipe-line-table.tsx';
import type { LineDraft } from './recipe-line-table.tsx';

/** The option that makes the ingredient instead of choosing one. */
const CREATE = 'create';
/** What the API takes in one go. */
const MAX_TEXT = 8000;

/**
 * Paste a recipe (board AI 1): the text on one side, the lines read out of it on the other, each
 * ticked, corrected or left out before anything reaches the recipe. Mount it while it is open.
 *
 * An ingredient the kitchen does not have is chosen from its list, or created here through the same
 * window the line picker uses (board AI 1c); this one steps aside while that is open and comes back
 * with the row filled in.
 */
export function PasteRecipeDialog({
    text,
    onTextChange,
    lines,
    excludeRecipeId,
    onAdd,
    onClose,
    testID,
}: {
    /** Held by the page, so closing this by mistake does not lose what was pasted. */
    readonly text: string;
    readonly onTextChange: (text: string) => void;
    /** What is on the recipe now — a line that would be replaced says so. */
    readonly lines: readonly LineDraft[];
    /** What this recipe makes is never one of its own ingredients. */
    readonly excludeRecipeId?: string | undefined;
    readonly onAdd: (rows: readonly PastedRow[]) => void;
    readonly onClose: () => void;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const formatter = useFormatter();
    const reader = useReadRecipeText();
    const catalogue = useIngredientWholeSetQuery({ excludeCategoryCode: PACKAGING_CATEGORY_CODE });
    const [rows, setRows] = useState<readonly PastedRow[] | null>(null);
    /** The row the new ingredient is for. */
    const [creatingFor, setCreatingFor] = useState<string | null>(null);

    const { entries, options } = useMemo(() => {
        const offered = (catalogue.data ?? [])
            .map((row) => ({ row, entry: ingredientEntry(row) }))
            .filter(
                ({ entry }) =>
                    excludeRecipeId === undefined || entry.producedBy?.id !== excludeRecipeId,
            );
        return {
            entries: new Map(offered.map(({ entry }) => [entry.id, entry])),
            options: offered.map(({ row, entry }) => ({
                value: entry.id,
                label: displayName(entry.name, locale).value,
                keywords: [row.name.en, row.name.ar, row.reference ?? '', ...row.aliases].join(' '),
            })),
        };
    }, [catalogue.data, excludeRecipeId, locale]);

    const patch = (key: string, change: (row: PastedRow) => PastedRow) => {
        setRows((now) => now?.map((row) => (row.key === key ? change(row) : row)) ?? null);
    };
    const give = (key: string | null, entry: PastedRow['entry']) => {
        if (key !== null) patch(key, (row) => withIngredient(row, entry, lines));
    };

    const quickAdd = useIngredientQuickAdd({
        testID: `${testID}-new`,
        createLabel: t('kitchen:recipes.pasteCreateAndTick'),
        onPick: (ingredient) => {
            give(creatingFor, ingredientEntry(ingredient));
        },
        onCreated: (ingredient) => {
            give(creatingFor, ingredientEntry(ingredient));
        },
    });

    const create = (key: string, name: string, nameAr: string | null = null) => {
        setCreatingFor(key);
        quickAdd.start(name, nameAr);
    };

    const read = () => {
        setRows(null);
        reader.mutate(text, {
            onSuccess: (found: readonly RecipeTextLine[] | null) => {
                if (found !== null) {
                    setRows(pastedRows(found, (id) => entries.get(id) ?? null, lines));
                }
            },
        });
    };
    const down = !reader.isPending && (reader.isError || reader.data === null);
    const ticked = (rows ?? []).filter((row) => row.ticked && isUsable(row)).length;

    const nameOf = ({ name, source }: RecipeTextLine) => name.en ?? name.ar ?? source;
    /** The name to offer as new, in the words the text used. */
    const writtenName = (line: RecipeTextLine) =>
        [line.name.ar, line.name.en].find(
            (name) => name !== null && line.source.toLowerCase().includes(name.toLowerCase()),
        ) ?? nameOf(line);

    const rowView = (row: PastedRow) => {
        const id = `${testID}-row-${row.key}`;
        const { source } = row.line;
        const { entry } = row;
        const replaced = lineReplacedBy(row, lines);
        const note =
            entry === null
                ? t('kitchen:recipes.pasteNotKnown')
                : !isUsable(row)
                  ? t('kitchen:recipes.pasteCheckQuantity')
                  : replaced === undefined
                    ? null
                    : t('kitchen:recipes.pasteReplaces', {
                          quantity: `${formatter.formatNumber(
                              parseQuantity(replaced.quantity) ?? 0,
                              { minimumFractionDigits: 2, maximumFractionDigits: 4 },
                          )} ${t(unitShortKey(replaced.unit))}`,
                      });
        return (
            <View
                key={row.key}
                testID={id}
                className="z-auto min-h-[54px] flex-row items-center gap-3 border-b border-stroke-subtle py-1.5"
            >
                <Checkbox
                    testID={`${id}-tick`}
                    labelHidden
                    label={t('kitchen:recipes.pasteTick', { source })}
                    checked={row.ticked && isUsable(row)}
                    disabled={!isUsable(row)}
                    onChange={(next) => {
                        patch(row.key, (now) => ({ ...now, ticked: next }));
                    }}
                />
                {/* Shrunk to its words, so English text still starts at the start in Arabic. */}
                <View className="min-w-0 flex-1 items-start">
                    <Text tone="secondary">{source}</Text>
                </View>
                <View className="z-auto min-w-0 flex-[1.25] flex-col">
                    {entry === null ? (
                        <Select
                            testID={`${id}-ingredient`}
                            label={t('kitchen:recipes.pasteChooseFor', { source })}
                            labelHidden
                            width="fill"
                            placeholder={t('kitchen:recipes.pasteChoose')}
                            disabled={quickAdd.busy}
                            options={[
                                {
                                    value: CREATE,
                                    label: t('kitchen:recipes.pasteCreate', {
                                        name: writtenName(row.line),
                                    }),
                                },
                                ...options,
                            ]}
                            value={null}
                            noResultsAction={(typed, close) => (
                                <Button
                                    testID={`${id}-create-typed`}
                                    size="sm"
                                    variant="secondary"
                                    label={t('kitchen:recipes.pasteCreate', { name: typed })}
                                    iconStart={<Icon name="plus" size="sm" />}
                                    onPress={() => {
                                        close();
                                        create(row.key, typed);
                                    }}
                                />
                            )}
                            onChange={(value) => {
                                if (value === CREATE) {
                                    create(row.key, nameOf(row.line), row.line.name.ar);
                                } else give(row.key, entries.get(value) ?? null);
                            }}
                        />
                    ) : (
                        <Text testID={`${id}-name`} variant="strong" className="self-start">
                            {displayName(entry.name, locale).value}
                        </Text>
                    )}
                    {note === null ? null : (
                        <Text
                            testID={`${id}-note`}
                            variant="caption"
                            className="self-start font-semibold !text-warning-on-subtle"
                        >
                            {note}
                        </Text>
                    )}
                </View>
                <View className="w-[118px]">
                    {entry === null ? null : (
                        <QuantityInput
                            testID={`${id}-quantity`}
                            label={t('kitchen:recipes.pasteQuantityOf', { source })}
                            labelHidden
                            unit={t(unitShortKey(entry.unit))}
                            placeholder={t('kitchen:fields.quantityPlaceholder')}
                            value={row.amount}
                            onChangeText={(amount) => {
                                patch(row.key, (now) => ({
                                    ...now,
                                    amount,
                                    ticked: isUsable({ ...now, amount }),
                                }));
                            }}
                        />
                    )}
                </View>
            </View>
        );
    };

    return (
        <>
            <Dialog
                look="card"
                size="xwide"
                testID={testID}
                open={quickAdd.form === null}
                onClose={onClose}
                // A press beside the window would throw away the lines being checked.
                dismissOnBackdrop={rows === null && !reader.isPending}
                title={t('kitchen:recipes.pasteRecipe')}
                actions={
                    <>
                        <Button
                            testID={`${testID}-cancel`}
                            variant="quiet"
                            label={t('kitchen:common.cancel')}
                            onPress={onClose}
                        />
                        <Button
                            testID={`${testID}-add`}
                            label={t('kitchen:recipes.pasteAdd', { number: ticked })}
                            disabled={ticked === 0}
                            onPress={() => {
                                onAdd(rows ?? []);
                            }}
                        />
                    </>
                }
            >
                <View className="z-auto flex-row flex-wrap items-start gap-[18px]">
                    <View className="w-full flex-col items-start gap-tight md:w-[300px]">
                        <TextInputField
                            testID={`${testID}-text`}
                            className="w-full"
                            label={t('kitchen:recipes.pasteText')}
                            placeholder={t('kitchen:recipes.pasteExample')}
                            multiline
                            numberOfLines={14}
                            maxLength={MAX_TEXT}
                            autoFocus
                            value={text}
                            onChangeText={onTextChange}
                        />
                        <Button
                            testID={`${testID}-read`}
                            variant="assist"
                            size="sm"
                            iconStart={<Icon name="sparkle" size="sm" />}
                            label={t(
                                reader.isPending
                                    ? 'kitchen:recipes.pasteReading'
                                    : rows === null
                                      ? 'kitchen:recipes.pasteRead'
                                      : 'kitchen:recipes.pasteReadAgain',
                            )}
                            loading={reader.isPending}
                            // Without the kitchen's list every line would read as unknown.
                            disabled={
                                text.trim() === '' ||
                                reader.isPending ||
                                catalogue.data === undefined
                            }
                            onPress={read}
                        />
                    </View>
                    <View className="z-auto min-w-[300px] flex-1 flex-col gap-tight">
                        <Text variant="caption">{t('kitchen:recipes.pasteFound')}</Text>
                        <View
                            testID={`${testID}-lines`}
                            className="z-auto min-h-[330px] flex-col rounded-xl border border-stroke-subtle px-3.5 py-1"
                        >
                            {reader.isPending || down ? (
                                <View className="py-3">
                                    <AssistBar
                                        testID={`${testID}-status`}
                                        tone={down ? 'warning' : 'info'}
                                        working={reader.isPending}
                                        title={t(
                                            down
                                                ? 'kitchen:newIngredient.ai.downTitle'
                                                : 'kitchen:recipes.pasteReading',
                                        )}
                                    />
                                </View>
                            ) : rows?.length === 0 ? (
                                <View className="flex-1 items-center justify-center">
                                    <Text testID={`${testID}-none`} tone="secondary">
                                        {t('kitchen:recipes.pasteNone')}
                                    </Text>
                                </View>
                            ) : (
                                rows?.map(rowView)
                            )}
                        </View>
                        {quickAdd.notice}
                    </View>
                </View>
            </Dialog>
            {quickAdd.form}
        </>
    );
}
