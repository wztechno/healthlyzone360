import { Stack, Switch, Text, useToast } from '@healthy360/design-system';
import type { GridSpanProps } from '@healthy360/design-system';
import type { IngredientId } from '@healthy360/domain-types';
import { useFormatter } from '@healthy360/i18n';
import { useTranslation } from 'react-i18next';

import { useSetSupplierTvaMutation, useStockItemsQuery } from '../../data/kitchen-ops-hooks.ts';
import { useKitchenServiceSettingsQuery } from '../../data/staff-alerts-hooks.ts';

/**
 * The selling TVA switch every sellable item's form carries (products, cooked items, meals and
 * plans): "Charge TVA (11 %)", with the kitchen's own rate read from its settings — never a
 * number of our own. A reader who may not see the settings gets the label without the rate.
 *
 * The price typed beside it is before TVA (owner ruling, 2026-12-21): the switch adds the rate
 * on top, it never carves it out of the price.
 */
export function TvaSwitch({
    testID,
    checked,
    disabled,
    hint,
    onChange,
}: GridSpanProps & {
    readonly testID: string;
    readonly checked: boolean;
    readonly disabled: boolean;
    /** What the switch does to this kind of item, under it. */
    readonly hint: string;
    readonly onChange: (next: boolean) => void;
}) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const rate = useKitchenServiceSettingsQuery().data?.tvaRatePercent;

    return (
        <Stack space="xs">
            <Switch
                testID={testID}
                id={testID}
                label={
                    rate === undefined
                        ? t('kitchen:tva.chargeLabelNoRate')
                        : t('kitchen:tva.chargeLabel', {
                              rate: formatter.formatNumber(Number(rate)),
                          })
                }
                stateLabel={checked ? t('kitchen:tva.on') : t('kitchen:tva.off')}
                checked={checked}
                disabled={disabled}
                onChange={onChange}
            />
            <Text variant="caption" tone="secondary" testID={`${testID}-hint`}>
                {hint}
            </Text>
        </Stack>
    );
}

/**
 * The purchase TVA switch on an ingredient: "Supplier charges TVA", the default tick on its
 * receipt lines, for this kitchen. It is the kitchen's own setting on its stock items, so a shared
 * library ingredient takes it as well without reaching any other kitchen. TVA paid is reclaimed, so
 * it never reaches the ingredient's cost. A setting that applies where it stands: it saves at once.
 */
export function TvaSupplierSwitch({
    ingredientId,
    disabled,
}: {
    readonly ingredientId: IngredientId;
    readonly disabled: boolean;
}) {
    const { t } = useTranslation();
    const toast = useToast();
    const stockItems = useStockItemsQuery();
    const save = useSetSupplierTvaMutation();
    const shelves = (stockItems.data ?? []).filter(
        (item) => String(item.ingredientId) === String(ingredientId),
    );
    const checked = save.isPending
        ? save.variables.tvaApplies
        : shelves.some((item) => item.tvaApplies);

    return (
        <Stack space="xs">
            <Switch
                testID="kitchen-ingredient-tva"
                id="kitchen-ingredient-tva"
                label={t('kitchen:tva.supplierLabel')}
                stateLabel={checked ? t('kitchen:tva.on') : t('kitchen:tva.off')}
                checked={checked}
                disabled={disabled || shelves.length === 0 || save.isPending}
                onChange={(next) => {
                    save.mutate(
                        { ingredientId, tvaApplies: next },
                        {
                            onError: () => {
                                toast.show({
                                    testID: 'kitchen-ingredient-tva-failed-toast',
                                    tone: 'warning',
                                    message: t('kitchen:tva.supplierNotSaved'),
                                });
                            },
                        },
                    );
                }}
            />
            <Text variant="caption" tone="secondary" testID="kitchen-ingredient-tva-hint">
                {t('kitchen:tva.supplierHint')}
            </Text>
        </Stack>
    );
}
