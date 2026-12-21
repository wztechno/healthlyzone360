import { Stack, Switch, Text } from '@healthy360/design-system';
import { useFormatter } from '@healthy360/i18n';
import { useTranslation } from 'react-i18next';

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
}: {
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
 * receipt lines. TVA paid is reclaimed, so it never reaches the ingredient's cost. A shared
 * library row carries no switch of its own — it would be every kitchen's default — so the
 * switch is off and fixed there, and its receipt lines are ticked one by one.
 */
export function TvaSupplierSwitch({
    checked,
    library,
    disabled,
    onChange,
}: {
    readonly checked: boolean;
    readonly library: boolean;
    readonly disabled: boolean;
    readonly onChange: (next: boolean) => void;
}) {
    const { t } = useTranslation();
    const on = checked && !library;

    return (
        <Stack space="xs">
            <Switch
                testID="kitchen-ingredient-tva"
                id="kitchen-ingredient-tva"
                label={t('kitchen:tva.supplierLabel')}
                stateLabel={on ? t('kitchen:tva.on') : t('kitchen:tva.off')}
                checked={on}
                disabled={disabled || library}
                onChange={onChange}
            />
            <Text variant="caption" tone="secondary" testID="kitchen-ingredient-tva-hint">
                {library ? t('kitchen:tva.libraryHint') : t('kitchen:tva.supplierHint')}
            </Text>
        </Stack>
    );
}
