import { Text } from '@healthy360/design-system';
import type { LocalisedText } from '@healthy360/api-client/contracts';
import { useLocale } from '@healthy360/i18n';
import { useTranslation } from 'react-i18next';
import { Image, View } from 'react-native';

import { displayName } from './format.ts';

/** A recipe's method, to read: its number, its photo when it has one, what to do, and how long. */
export function StepsRead({
    steps,
    testID,
}: {
    readonly steps: readonly {
        readonly instruction: LocalisedText;
        readonly minutes: number | null;
        readonly photoUrl?: string | null | undefined;
    }[];
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    return (
        <View testID={testID} className="flex-col">
            {steps.map((step, index) => (
                <View
                    key={String(index)}
                    testID={`${testID}-${String(index + 1)}`}
                    className="min-h-11 flex-row items-center gap-tight border-b border-stroke-subtle py-snug"
                >
                    <View className="h-7 w-7 items-center justify-center rounded-full bg-surface-brand-subtle">
                        <Text variant="label" className="!text-content-on-brand-subtle">
                            {String(index + 1)}
                        </Text>
                    </View>
                    {step.photoUrl == null ? null : (
                        <Image
                            source={{ uri: step.photoUrl }}
                            resizeMode="cover"
                            accessibilityIgnoresInvertColors
                            alt=""
                            className="h-12 w-12 rounded-field"
                        />
                    )}
                    <View className="min-w-0 flex-1">
                        <Text>{displayName(step.instruction, locale).value}</Text>
                    </View>
                    {step.minutes === null ? null : (
                        <Text variant="label" tone="secondary">
                            {t('kitchen:recipes.minutesCount', { count: step.minutes })}
                        </Text>
                    )}
                </View>
            ))}
        </View>
    );
}
