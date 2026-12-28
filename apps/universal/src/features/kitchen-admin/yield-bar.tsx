import { Text } from '@healthy360/design-system';
import { useFormatter } from '@healthy360/i18n';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

const TWO: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

/**
 * Where the batch went: what comes out in green, what is lost in amber, each with its weight under
 * it. Nothing lost is all green. Read as one sentence by a screen reader.
 */
export function YieldBar({
    inKg,
    outKg,
    testID,
}: {
    readonly inKg: number;
    readonly outKg: number;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const lost = Math.max(0, inKg - outKg);
    const out = t('kitchen:recipes.comesOut', { weight: formatter.formatNumber(outKg, TWO) });
    const gone = t('kitchen:recipes.lost', { weight: formatter.formatNumber(lost, TWO) });

    return (
        <View testID={testID} className="flex-col gap-1.5">
            <View
                aria-hidden
                accessibilityElementsHidden
                className="h-3 flex-row gap-0.5 overflow-hidden rounded-sm"
            >
                <View
                    testID={`${testID}-out`}
                    style={{ flexGrow: Math.max(outKg, 0.0001), flexBasis: 0 }}
                    className="bg-surface-brand"
                />
                {lost <= 0 ? null : (
                    <View
                        testID={`${testID}-lost`}
                        style={{ flexGrow: lost, flexBasis: 0 }}
                        className="bg-warning"
                    />
                )}
            </View>
            <View className="flex-row justify-between gap-tight">
                <Text variant="label" className="!text-content-on-brand-subtle">
                    {out}
                </Text>
                {lost <= 0 ? null : (
                    <Text variant="label" className="!text-warning-on-subtle">
                        {gone}
                    </Text>
                )}
            </View>
        </View>
    );
}
