import { Button, FormGrid, Inline, QuantityInput, Stack, Text } from '@healthy360/design-system';
import { useTranslation } from 'react-i18next';

import type { NutritionDraft } from './nutrition-typed.ts';
import { TYPED_NUTRIENTS, typedFigureValid } from './nutrition-typed.ts';

export const NUTRIENT_UNIT_KEYS = {
    kcal: 'kitchen:nutritionFacts.unitKcal',
    g: 'kitchen:nutritionFacts.unitGrams',
    mg: 'kitchen:nutritionFacts.unitMilligrams',
} as const;

/** The first box that stops the save, for a Fix to land on. */
export const TYPED_NUTRITION_FIELD_ID = 'nutrition-typed-energy';

/**
 * An ingredient's eight figures typed by hand, per 100 g — off a packet, or when USDA has no such
 * food. All eight are needed; a zero is an answer.
 */
export function NutritionTypedFields({
    value,
    onChange,
    onSearchInstead,
    attempted = false,
    disabled = false,
}: {
    readonly value: NutritionDraft;
    readonly onChange: (next: NutritionDraft) => void;
    readonly onSearchInstead: () => void;
    /** Save was pressed: blank boxes are marked too. */
    readonly attempted?: boolean | undefined;
    readonly disabled?: boolean | undefined;
}) {
    const { t } = useTranslation();
    return (
        <Stack space="sm" testID="nutrition-typed">
            <Inline space="xs" align="center" justify="between">
                <Text variant="label">{t('kitchen:newIngredient.nutrition.byHand')}</Text>
                <Button
                    testID="nutrition-typed-search-instead"
                    variant="quiet"
                    size="sm"
                    label={t('kitchen:newIngredient.nutrition.searchInstead')}
                    disabled={disabled}
                    onPress={onSearchInstead}
                />
            </Inline>
            <FormGrid maxColumns={4} testID="nutrition-typed-grid">
                {TYPED_NUTRIENTS.map((entry) => (
                    <QuantityInput
                        key={entry.key}
                        testID={`nutrition-typed-${entry.key}`}
                        id={`nutrition-typed-${entry.key}`}
                        label={t(`nutrition:nutrients.${entry.key}`)}
                        unit={t(NUTRIENT_UNIT_KEYS[entry.unit])}
                        required
                        disabled={disabled}
                        value={value[entry.key]}
                        {...((attempted || value[entry.key].trim() !== '') &&
                        !typedFigureValid(entry, value)
                            ? {
                                  error: t(
                                      value[entry.key].trim() === ''
                                          ? 'kitchen:newIngredient.nutrition.blank'
                                          : 'kitchen:newIngredient.nutrition.outOfRange',
                                      { max: entry.max },
                                  ),
                              }
                            : {})}
                        onChangeText={(text) => {
                            onChange({ ...value, [entry.key]: text });
                        }}
                    />
                ))}
            </FormGrid>
        </Stack>
    );
}
