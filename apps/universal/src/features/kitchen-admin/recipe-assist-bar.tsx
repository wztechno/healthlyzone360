import { AssistBar, Button, Icon } from '@healthy360/design-system';
import { useTranslation } from 'react-i18next';

import type { RecipeAssistHeld } from './recipe-assist.ts';

export type RecipeAssistJump = 'nameAr' | 'category' | 'description';

/**
 * The recipe form's AI bar, under the name (board PO-1): the button that fills the Arabic name, the
 * category and the description from the English name, then what it filled, one chip each. Prices are
 * never its to write, and it says so.
 */
export function RecipeAssistBar({
    name,
    state,
    held,
    onFill,
    onJump,
}: {
    readonly name: string;
    readonly state: 'idle' | 'working' | 'done' | 'down';
    readonly held: RecipeAssistHeld;
    readonly onFill: () => void;
    readonly onJump: (target: RecipeAssistJump) => void;
}) {
    const { t } = useTranslation();
    const testID = 'kitchen-recipe-assist';
    const count = Object.values(held).filter(Boolean).length;
    const done = state === 'done';
    const ready = name.trim().length >= 2;
    const title =
        state === 'working'
            ? t('kitchen:newIngredient.ai.working', { name: name.trim() })
            : state === 'down'
              ? t('kitchen:newIngredient.ai.downTitle')
              : !done
                ? t('kitchen:newIngredient.ai.idleTitle')
                : count === 0
                  ? t('kitchen:recipes.assistNothing')
                  : t('kitchen:newIngredient.ai.doneFields', { count });

    return (
        <AssistBar
            testID={testID}
            tone={state === 'down' ? 'warning' : ready ? 'info' : 'neutral'}
            title={title}
            {...(done && count > 0 ? { detail: t('kitchen:recipes.assistCheck') } : {})}
            working={state === 'working'}
            actions={
                <Button
                    testID={`${testID}-fill`}
                    variant={state === 'idle' ? 'assist' : 'quiet'}
                    size="sm"
                    iconStart={<Icon name={state === 'idle' ? 'sparkle' : 'refresh'} size="sm" />}
                    label={t(
                        state === 'down'
                            ? 'kitchen:newIngredient.ai.retry'
                            : state === 'idle'
                              ? 'kitchen:newIngredient.ai.fill'
                              : 'kitchen:newIngredient.ai.rerun',
                    )}
                    loading={state === 'working'}
                    disabled={!ready || state === 'working'}
                    onPress={onFill}
                />
            }
            chips={
                !done || count === 0
                    ? []
                    : [
                          ...(held.nameAr
                              ? [
                                    {
                                        key: 'name-ar',
                                        label: t('kitchen:newIngredient.ai.chipArabic'),
                                        onPress: () => {
                                            onJump('nameAr');
                                        },
                                    },
                                ]
                              : []),
                          ...(held.category
                              ? [
                                    {
                                        key: 'category',
                                        label: t('kitchen:newIngredient.ai.chipCategory'),
                                        onPress: () => {
                                            onJump('category');
                                        },
                                    },
                                ]
                              : []),
                          ...(held.descriptionEn || held.descriptionAr
                              ? [
                                    {
                                        key: 'description',
                                        label: t('kitchen:products.descriptionLabel'),
                                        onPress: () => {
                                            onJump('description');
                                        },
                                    },
                                ]
                              : []),
                          {
                              key: 'prices',
                              label: t('kitchen:recipes.assistPrices'),
                              state: 'pending' as const,
                          },
                      ]
            }
        />
    );
}
