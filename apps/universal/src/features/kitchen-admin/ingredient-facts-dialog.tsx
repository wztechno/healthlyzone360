import type { CostAmount, IngredientAdmin } from '@healthy360/api-client/contracts';
import { Button, Dialog, SheetFacts, Stack, Text } from '@healthy360/design-system';
import { useFormatter, useLocale } from '@healthy360/i18n';
import { useTranslation } from 'react-i18next';
import type { MeasureUnit } from '@healthy360/nutrition';
import { View } from 'react-native';

import { useAllergenClassesQuery } from '../../data/kitchen-admin-hooks.ts';
import { displayName, formatMoney, unitShortKey } from './format.ts';
import { TYPED_NUTRIENTS } from './nutrition-typed.ts';
import { NUTRIENT_UNIT_KEYS } from './nutrition-typed-fields.tsx';

const UNIT_COST = { minimumFractionDigits: 2, maximumFractionDigits: 4 } as const;

/**
 * An ingredient's facts, opened from its name on a recipe line (board PO-12): what it costs and
 * cost last week, what it contains, and its eight figures — read without leaving the recipe. The
 * way to change any of them is the ingredient's own form.
 */
export function IngredientFactsDialog({
    ingredient,
    unitCost,
    unit,
    previousUnitCost,
    onOpen,
    onClose,
    testID,
}: {
    readonly ingredient: IngredientAdmin;
    /** What the recipe line pays for one {@link unit} — the figure its row shows. */
    readonly unitCost: CostAmount | null;
    readonly unit: MeasureUnit;
    readonly previousUnitCost: CostAmount | null;
    readonly onOpen: () => void;
    readonly onClose: () => void;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const formatter = useFormatter();
    const classes = useAllergenClassesQuery();
    const none = t('kitchen:list.noValue');
    const money = (amount: CostAmount) =>
        formatMoney(formatter, amount.amount, amount.currency, UNIT_COST);
    const amounts = new Map(
        (ingredient.per100g?.amounts ?? []).map((entry) => [String(entry.nutrientId), entry.value]),
    );
    const allergens = ingredient.allergens.map((entry) => {
        const known = classes.data?.find((candidate) => candidate.code === entry.allergenCode);
        const name =
            known === undefined
                ? String(entry.allergenCode)
                : displayName(known.name, locale).value;
        return entry.containment === 'contains'
            ? name
            : t('kitchen:publish.allergenTag', {
                  code: name,
                  containment: t('kitchen:containment.mayContain'),
              });
    });

    return (
        <Dialog
            look="card"
            size="wide"
            testID={testID}
            open
            onClose={onClose}
            title={displayName(ingredient.name, locale).value}
            actions={
                <Button
                    testID={`${testID}-open`}
                    variant="secondary"
                    label={t('kitchen:recipes.factsOpen')}
                    onPress={onOpen}
                />
            }
        >
            <Stack space="sm">
                <SheetFacts
                    testID={`${testID}-facts`}
                    facts={[
                        {
                            key: 'price',
                            label: t('kitchen:fields.unitPrice'),
                            value:
                                unitCost === null
                                    ? none
                                    : `${money(unitCost)} / ${t(unitShortKey(unit))}`,
                            empty: unitCost === null,
                        },
                        ...(previousUnitCost === null
                            ? []
                            : [
                                  {
                                      key: 'last-week',
                                      label: t('kitchen:recipes.factsLastWeek'),
                                      value: money(previousUnitCost),
                                  },
                              ]),
                        {
                            key: 'allergens',
                            label: t('kitchen:forms.allergensTitle'),
                            value:
                                allergens.length > 0
                                    ? allergens.join(t('kitchen:common.listSeparator'))
                                    : ingredient.allergensAssessedClear === true
                                      ? t('kitchen:recipes.factsNoAllergens')
                                      : none,
                            empty: allergens.length === 0,
                        },
                    ]}
                />
                <Text variant="caption">{t('kitchen:recipes.factsNutrition')}</Text>
                <View testID={`${testID}-nutrition`} className="flex-row flex-wrap gap-2.5">
                    {TYPED_NUTRIENTS.map((entry) => {
                        const value = amounts.get(entry.wire) ?? amounts.get(entry.key);
                        return (
                            <View
                                key={entry.key}
                                testID={`${testID}-${entry.key}`}
                                className="min-w-[120px] flex-1 flex-col gap-0.5 rounded-xl bg-surface-sunken px-3 py-2"
                            >
                                <Text variant="caption" tone="secondary">
                                    {t(`nutrition:nutrients.${entry.key}`)}
                                </Text>
                                <Text variant="section">
                                    {value === undefined
                                        ? none
                                        : `${formatter.formatNumber(value, { maximumFractionDigits: 1 })} ${t(NUTRIENT_UNIT_KEYS[entry.unit])}`}
                                </Text>
                            </View>
                        );
                    })}
                </View>
            </Stack>
        </Dialog>
    );
}
