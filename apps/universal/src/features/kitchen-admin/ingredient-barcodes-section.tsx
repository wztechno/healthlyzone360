import { formatGtin } from '@healthy360/api-client/contracts';
import type {
    AddIngredientBarcodeRequest,
    ApiFailure,
    BarcodeScan,
    IngredientBarcode,
} from '@healthy360/api-client/contracts';
import {
    BarcodeCard,
    Button,
    FailureToast,
    FormSection,
    Icon,
    IconButton,
    QuantityInput,
    Stack,
    Text,
    TextInputField,
} from '@healthy360/design-system';
import type { IngredientId } from '@healthy360/domain-types';
import { useLocale } from '@healthy360/i18n';
import type { MeasureUnit } from '@healthy360/nutrition';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { toFailure } from '../../data/hooks.ts';
import {
    useAddIngredientBarcodeMutation,
    useIngredientBarcodesQuery,
    useRemoveIngredientBarcodeMutation,
    useResolveBarcodeScan,
} from '../../data/kitchen-ops-hooks.ts';
import { barcodeSymbology, checkBarcode } from './barcode-check.ts';
import { barcodeFailureText } from './barcode-scan.ts';
import { CameraScanButton } from '../../ui/camera-scan-button.tsx';
import { unitCodeLabel, unitShortKey } from './format.ts';

/**
 * An ingredient's barcodes (ingredient barcodes, plan §8): producer's codes and the one kitchen code.
 *
 * Writes immediately rather than through the editor's Save — a barcode is the kitchen's own row,
 * not a field of the ingredient — which is also why it works on a platform-library record whose own
 * fields are read-only, and on packaging, which reuses this editor.
 *
 * A record not saved yet has nothing to point a code at, so its form uses
 * {@link PendingIngredientBarcodesSection}: the same rows, held by the editor and written by the
 * first save.
 */
export interface IngredientBarcodesSectionProps {
    readonly ingredientId: IngredientId;
    /** The ingredient's default unit — what a pack size is counted in. */
    readonly defaultUnit: MeasureUnit;
    readonly canManage: boolean;
    /** `ruled` inside a form drawn as one card; `panel` a flat card of its own. */
    readonly variant?: 'card' | 'ruled' | 'panel' | undefined;
}

/**
 * A code waiting for the record's first save: what will be sent, less the unit — a pack is counted
 * in the stock unit the form holds when it saves, which may still change.
 */
export type PendingIngredientBarcode = Pick<
    AddIngredientBarcodeRequest,
    'origin' | 'code' | 'symbology' | 'packQuantity'
>;

/** The requests a new record's waiting codes become once it has an id and a unit. */
export function pendingBarcodeRequests(
    pending: readonly PendingIngredientBarcode[],
    defaultUnit: MeasureUnit,
): AddIngredientBarcodeRequest[] {
    return pending.map((entry) =>
        entry.packQuantity == null ? entry : { ...entry, packUnitCode: defaultUnit },
    );
}

interface BarcodeRow {
    readonly key: string;
    /** The digits; `null` for a kitchen code the first save will make. */
    readonly code: string | null;
    readonly origin: IngredientBarcode['origin'];
    /** What one scan counts ("2 kg"); `null` is one stock unit. */
    readonly pack: string | null;
    readonly onPrint?: (() => void) | undefined;
    readonly onRemove: () => void;
}

export function IngredientBarcodesSection({
    ingredientId,
    defaultUnit,
    canManage,
    variant = 'card',
}: IngredientBarcodesSectionProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const barcodes = useIngredientBarcodesQuery(ingredientId);
    const add = useAddIngredientBarcodeMutation(ingredientId);
    const remove = useRemoveIngredientBarcodeMutation(ingredientId);
    const [failure, setFailure] = useState<ApiFailure | null>(null);

    const rows = barcodes.data ?? [];

    return (
        <BarcodesFrame
            variant={variant}
            defaultUnit={defaultUnit}
            canManage={canManage}
            canGenerate={
                barcodes.data !== undefined && !rows.some((row) => row.origin === 'system')
            }
            adding={add.isPending}
            removing={remove.isPending}
            failure={failure}
            ingredientId={ingredientId}
            rows={rows.map((row) => ({
                key: row.id,
                code: formatGtin(row.gtin),
                origin: row.origin,
                pack:
                    row.packQuantity === null
                        ? null
                        : `${String(Number(row.packQuantity))} ${unitCodeLabel(row.packUnitCode ?? '', t)}`,
                onPrint:
                    row.origin === 'system'
                        ? () => {
                              router.push(`/kitchen/ingredients/${String(ingredientId)}/label`);
                          }
                        : undefined,
                onRemove: () => {
                    setFailure(null);
                    remove.mutate(row.id, {
                        onError: (error) => {
                            setFailure(toFailure(error));
                        },
                    });
                },
            }))}
            onAdd={(request, done) => {
                setFailure(null);
                add.mutate(
                    request.packQuantity == null
                        ? request
                        : { ...request, packUnitCode: defaultUnit },
                    {
                        onSuccess: done,
                        onError: (error) => {
                            setFailure(toFailure(error));
                        },
                    },
                );
            }}
        />
    );
}

/**
 * The same section on a form that has no record yet: the codes wait in the editor's state and are
 * written against the record its first save creates. Nothing is checked here — the server reads a
 * code's digits, and says so on that save.
 */
export function PendingIngredientBarcodesSection({
    pending,
    onChange,
    defaultUnit,
    variant = 'card',
}: {
    readonly pending: readonly PendingIngredientBarcode[];
    readonly onChange: (next: readonly PendingIngredientBarcode[]) => void;
    readonly defaultUnit: MeasureUnit;
    readonly variant?: 'card' | 'ruled' | 'panel' | undefined;
}) {
    const { t } = useTranslation();

    return (
        <BarcodesFrame
            variant={variant}
            defaultUnit={defaultUnit}
            canManage
            canGenerate={!pending.some((entry) => entry.origin === 'system')}
            adding={false}
            removing={false}
            failure={null}
            ingredientId={null}
            rows={pending.map((entry, index) => ({
                key: `pending-${String(index)}`,
                code: entry.origin === 'system' ? null : (entry.code ?? ''),
                origin: entry.origin,
                pack:
                    entry.packQuantity == null
                        ? null
                        : `${String(entry.packQuantity)} ${t(unitShortKey(defaultUnit))}`,
                onRemove: () => {
                    onChange(pending.filter((_, at) => at !== index));
                },
            }))}
            onAdd={(request, done) => {
                // The same code twice is one code: the second would only be refused on save.
                if (!pending.some((entry) => entry.code === request.code)) {
                    onChange([...pending, request]);
                }
                done();
            }}
        />
    );
}

function BarcodesFrame({
    ingredientId,
    variant,
    defaultUnit,
    canManage,
    canGenerate,
    adding,
    removing,
    failure,
    rows,
    onAdd,
}: {
    /** The record the codes belong to; `null` on a form not saved yet. */
    readonly ingredientId: IngredientId | null;
    readonly variant: 'card' | 'ruled' | 'panel';
    readonly defaultUnit: MeasureUnit;
    readonly canManage: boolean;
    /** No kitchen code yet, and the list is read. */
    readonly canGenerate: boolean;
    readonly adding: boolean;
    readonly removing: boolean;
    readonly failure: ApiFailure | null;
    readonly rows: readonly BarcodeRow[];
    /** `done` empties the two fields: called once the code is taken. */
    readonly onAdd: (request: PendingIngredientBarcode, done: () => void) => void;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();

    const [code, setCode] = useState('');
    const [packQuantity, setPackQuantity] = useState('');
    const resolve = useResolveBarcodeScan();

    /*
     * Checked while it is typed (boards, 2026-12-06): the digits here, and — once they are right —
     * whether another ingredient already carries the code, asked of the server after a short rest.
     */
    const typed = code.trim();
    const check = checkBarcode(typed);
    const typedTwice = typed !== '' && rows.some((row) => row.code === typed);
    const [elsewhere, setElsewhere] = useState<{
        readonly code: string;
        readonly name: string | null;
    } | null>(null);
    useEffect(() => {
        if (check.kind !== 'ok' || typedTwice) return;
        let current = true;
        const timer = setTimeout(() => {
            resolve({ data: typed, symbology: null })
                .then((scan) => {
                    if (!current) return;
                    const link = scan.link;
                    const other =
                        link !== null &&
                        (ingredientId === null ||
                            String(link.ingredientId) !== String(ingredientId));
                    setElsewhere({
                        code: typed,
                        name: other
                            ? ((locale === 'ar' ? link.nameAr : link.nameEn) ?? link.nameEn ?? '')
                            : null,
                    });
                })
                .catch(() => {
                    if (current) setElsewhere(null);
                });
        }, 400);
        return () => {
            current = false;
            clearTimeout(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed code asks
    }, [typed, check.kind, typedTwice]);
    const lookedUp = elsewhere !== null && elsewhere.code === typed ? elsewhere : null;
    const usedElsewhere = lookedUp !== null && lookedUp.name !== null;
    const message: { readonly tone: 'danger' | 'success'; readonly text: string } | null =
        typedTwice
            ? {
                  tone: 'danger',
                  text: t('kitchen:newIngredient.barcodes.typedTwice', { code: typed }),
              }
            : check.kind === 'wrong-digit'
              ? {
                    tone: 'danger',
                    text: t('kitchen:newIngredient.barcodes.wrongDigit', { code: typed }),
                }
              : check.kind === 'scale'
                ? { tone: 'danger', text: t('kitchen:newIngredient.barcodes.scaleLabel') }
                : check.kind === 'kitchen-range'
                  ? { tone: 'danger', text: t('kitchen:barcodes.refused.reserved') }
                  : check.kind !== 'ok'
                    ? null
                    : usedElsewhere
                      ? {
                            tone: 'danger',
                            text: t('kitchen:newIngredient.barcodes.usedElsewhere', {
                                code: typed,
                                name: lookedUp.name,
                            }),
                        }
                      : lookedUp === null
                        ? null
                        : {
                              tone: 'success',
                              text: t('kitchen:newIngredient.barcodes.valid', {
                                  digits: check.digits,
                                  type: check.symbology,
                              }),
                          };
    const addable = check.kind === 'ok' && !typedTwice && !usedElsewhere;

    const quantity = Number(packQuantity);
    const pack =
        packQuantity.trim() === '' || !Number.isFinite(quantity) ? {} : { packQuantity: quantity };
    const done = () => {
        setCode('');
        setPackQuantity('');
    };

    const link = (scan: BarcodeScan) => {
        if (scan.data.trim() === '') return;
        // A scan from the camera carries its own symbology; a typed code must pass the checks.
        if (scan.symbology === null && !addable) return;
        onAdd(
            { origin: 'supplier', code: scan.data.trim(), symbology: scan.symbology, ...pack },
            done,
        );
    };

    return (
        <FormSection
            variant={variant}
            testID="kitchen-ingredient-barcodes"
            title={t('kitchen:barcodes.title')}
            description={t('kitchen:barcodes.description')}
            actions={
                canManage && canGenerate ? (
                    <Button
                        testID="kitchen-ingredient-barcode-generate"
                        variant="secondary"
                        size="sm"
                        label={t('kitchen:barcodes.generate')}
                        disabled={adding}
                        onPress={() => {
                            // The Pack size box counts for the kitchen code too: a label on a
                            // 5 kg tub scans as 5 kg. A typed code waiting in its box stays.
                            onAdd({ origin: 'system', ...pack }, () => {
                                setPackQuantity('');
                            });
                        }}
                    />
                ) : undefined
            }
        >
            <Stack space="sm">
                {rows.length === 0 ? (
                    <View className="flex-row items-center gap-2.5 rounded-[14px] border border-dashed border-stroke p-3">
                        <View
                            aria-hidden
                            className="h-10 w-10 items-center justify-center rounded-xl bg-surface-sunken"
                        >
                            <Icon name="scanBarcode" className="text-content-secondary" />
                        </View>
                        <Text
                            testID="kitchen-ingredient-barcodes-empty"
                            variant="strong"
                            tone="secondary"
                        >
                            {t('kitchen:barcodes.empty')}
                        </Text>
                    </View>
                ) : (
                    // Two field tracks and their gap: a card's actions stay beside its code.
                    <View className="max-w-[576px] flex-col gap-2">
                        {rows.map((row) => (
                            <BarcodeCard
                                key={row.key}
                                testID={`kitchen-ingredient-barcode-${row.key}`}
                                code={row.code}
                                placeholder={t('kitchen:newIngredient.barcodes.madeOnSave')}
                                kind={t(
                                    row.origin === 'system'
                                        ? 'kitchen:newIngredient.barcodes.kitchenLabel'
                                        : 'kitchen:newIngredient.barcodes.supplierPack',
                                )}
                                kindTone={row.origin === 'system' ? 'kitchen' : 'supplier'}
                                {...(row.code === null
                                    ? { note: t('kitchen:newIngredient.barcodes.madeOnSaveNote') }
                                    : {})}
                                {...(row.code !== null || row.pack !== null
                                    ? {
                                          scanLabel: t('kitchen:newIngredient.barcodes.oneScan'),
                                          scanValue:
                                              row.pack ??
                                              t('kitchen:newIngredient.barcodes.oneStockUnit'),
                                      }
                                    : {})}
                                {...(row.code === null || barcodeSymbology(row.code) === undefined
                                    ? {}
                                    : { symbology: barcodeSymbology(row.code) })}
                                actions={
                                    <>
                                        {row.onPrint === undefined ? null : (
                                            <Button
                                                testID={`kitchen-ingredient-barcode-${row.key}-print`}
                                                variant="quiet"
                                                size="sm"
                                                label={t('kitchen:barcodes.printLabel')}
                                                onPress={row.onPrint}
                                            />
                                        )}
                                        {canManage ? (
                                            <IconButton
                                                testID={`kitchen-ingredient-barcode-${row.key}-remove`}
                                                variant="ghost"
                                                size="sm"
                                                label={t('kitchen:barcodes.remove')}
                                                icon={<Icon name="close" size="sm" />}
                                                disabled={removing}
                                                onPress={row.onRemove}
                                            />
                                        ) : null}
                                    </>
                                }
                            />
                        ))}
                    </View>
                )}

                {canManage ? (
                    <View className="z-auto flex-row flex-wrap items-end gap-tight">
                        <TextInputField
                            testID="kitchen-ingredient-barcode-code"
                            id="kitchen-ingredient-barcode-code"
                            size="sm"
                            className="w-field"
                            label={t('kitchen:barcodes.codeLabel')}
                            placeholder={t('kitchen:barcodes.codePlaceholder')}
                            value={code}
                            autoCorrect={false}
                            autoCapitalize="none"
                            blurOnSubmit={false}
                            onChangeText={setCode}
                            onSubmitEditing={() => {
                                link({ data: code, symbology: null });
                            }}
                            trailing={
                                <CameraScanButton
                                    testID="kitchen-ingredient-barcode-camera"
                                    onScan={link}
                                />
                            }
                        />
                        <QuantityInput
                            testID="kitchen-ingredient-barcode-pack"
                            id="kitchen-ingredient-barcode-pack"
                            size="sm"
                            label={t('kitchen:barcodes.packLabel')}
                            placeholder={t('kitchen:barcodes.packPlaceholder')}
                            unit={t(unitShortKey(defaultUnit))}
                            value={packQuantity}
                            onChangeText={setPackQuantity}
                        />
                        {/* Wrapped: `Button` pins itself `self-start`, which beats the row's
                            `items-end` and left it level with the labels, not the inputs. */}
                        <View>
                            <Button
                                testID="kitchen-ingredient-barcode-add"
                                size="sm"
                                label={t('kitchen:barcodes.add')}
                                loading={adding}
                                disabled={adding || !addable}
                                onPress={() => {
                                    link({ data: code, symbology: null });
                                }}
                            />
                        </View>
                    </View>
                ) : null}
                {canManage && message !== null ? (
                    <Text
                        testID="kitchen-ingredient-barcode-check"
                        variant="caption"
                        tone={message.tone}
                    >
                        {message.text}
                    </Text>
                ) : null}

                <FailureToast
                    failure={failure}
                    testID="kitchen-ingredient-barcode-error"
                    title={t('kitchen:barcodes.refusedTitle')}
                    body={barcodeFailureText(t, failure, locale) ?? ''}
                />
            </Stack>
        </FormSection>
    );
}
