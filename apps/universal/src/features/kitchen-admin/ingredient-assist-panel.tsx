import { AssistBar, Button, Icon } from '@healthy360/design-system';
import type { AssistBarChip } from '@healthy360/design-system';
import { useTranslation } from 'react-i18next';

/** Where the assistant stands for the name in the box. */
export type IngredientAssistState =
    | { readonly kind: 'idle' }
    | { readonly kind: 'working' }
    | {
          readonly kind: 'done';
          /** Which of the three it wrote and still holds. */
          readonly filled: {
              readonly arabic: boolean;
              readonly category: boolean;
              readonly units: boolean;
          };
          readonly nutrition: boolean;
          /** `answer` — products were found but the reader must answer. */
          readonly allergens: 'found' | 'answer' | 'none';
      }
    | { readonly kind: 'unknown' }
    | { readonly kind: 'down' }
    | {
          readonly kind: 'exists';
          readonly reference: string;
          readonly library: boolean;
          readonly onOpen: () => void;
      };

export type IngredientAssistJump = 'arabic' | 'category' | 'units' | 'nutrition' | 'allergens';

/**
 * The new-ingredient form's AI bar, under the name fields (New ingredient boards, 2026-12-06): what
 * the assistant is doing or did for the English name, the button that starts it, and a chip that
 * jumps to each place it filled. Drawn by the design system's `AssistBar`.
 */
export function IngredientAssistPanel({
    name,
    state,
    onFill,
    onStop,
    onJump,
}: {
    readonly name: string;
    readonly state: IngredientAssistState;
    readonly onFill: () => void;
    readonly onStop: () => void;
    readonly onJump: (target: IngredientAssistJump) => void;
}) {
    const { t } = useTranslation();
    const trimmed = name.trim();
    const typed = trimmed.length >= 2;

    const fillButton = (label: string, testID: string, variant: 'assist' | 'quiet') => (
        <Button
            testID={testID}
            variant={variant}
            size="sm"
            iconStart={<Icon name={variant === 'assist' ? 'sparkle' : 'refresh'} size="sm" />}
            label={label}
            disabled={!typed}
            onPress={onFill}
        />
    );

    switch (state.kind) {
        case 'idle':
            return (
                <AssistBar
                    testID="kitchen-ingredient-assist"
                    tone={typed ? 'info' : 'neutral'}
                    title={t('kitchen:newIngredient.ai.idleTitle')}
                    detail={t(
                        typed
                            ? 'kitchen:newIngredient.ai.idleTyped'
                            : 'kitchen:newIngredient.ai.idleEmpty',
                    )}
                    actions={fillButton(
                        t('kitchen:newIngredient.ai.fill'),
                        'kitchen-ingredient-assist-fill',
                        'assist',
                    )}
                />
            );
        case 'working':
            return (
                <AssistBar
                    testID="kitchen-ingredient-assist"
                    title={t('kitchen:newIngredient.ai.working', { name: trimmed })}
                    detail={t('kitchen:newIngredient.ai.workingDetail')}
                    working
                    actions={
                        <Button
                            testID="kitchen-ingredient-assist-stop"
                            variant="quiet"
                            size="sm"
                            label={t('kitchen:newIngredient.ai.stop')}
                            onPress={onStop}
                        />
                    }
                    chips={[
                        {
                            key: 'arabic',
                            label: t('kitchen:newIngredient.ai.chipArabic'),
                            state: 'pending',
                        },
                        {
                            key: 'category',
                            label: t('kitchen:newIngredient.ai.chipCategory'),
                            state: 'pending',
                        },
                        {
                            key: 'units',
                            label: t('kitchen:newIngredient.ai.chipUnits'),
                            state: 'pending',
                        },
                        {
                            key: 'nutrition',
                            label: t('kitchen:newIngredient.ai.chipSearchingUsda'),
                            state: 'pending',
                        },
                        {
                            key: 'allergens',
                            label: t('kitchen:newIngredient.ai.chipSearchingProducts'),
                            state: 'pending',
                        },
                    ]}
                />
            );
        case 'unknown':
        case 'down':
            return (
                <AssistBar
                    testID="kitchen-ingredient-assist"
                    tone="warning"
                    title={
                        state.kind === 'down'
                            ? t('kitchen:newIngredient.ai.downTitle')
                            : t('kitchen:newIngredient.ai.unknownTitle', { name: trimmed })
                    }
                    detail={t(
                        state.kind === 'down'
                            ? 'kitchen:newIngredient.ai.downDetail'
                            : 'kitchen:newIngredient.ai.unknownDetail',
                    )}
                    actions={fillButton(
                        t('kitchen:newIngredient.ai.retry'),
                        'kitchen-ingredient-assist-retry',
                        'quiet',
                    )}
                />
            );
        case 'exists':
            return (
                <AssistBar
                    testID="kitchen-ingredient-assist"
                    tone="danger"
                    title={
                        state.library
                            ? t('kitchen:newIngredient.ai.libraryTitle', { name: trimmed })
                            : t('kitchen:newIngredient.ai.existsTitle', {
                                  name: trimmed,
                                  reference: state.reference,
                              })
                    }
                    detail={t(
                        state.library
                            ? 'kitchen:newIngredient.ai.libraryDetail'
                            : 'kitchen:newIngredient.ai.existsDetail',
                    )}
                    actions={
                        <Button
                            testID="kitchen-ingredient-assist-open"
                            variant="secondary"
                            size="sm"
                            label={
                                state.library
                                    ? t('kitchen:newIngredient.ai.openLibrary')
                                    : t('kitchen:newIngredient.ai.open', {
                                          reference: state.reference,
                                      })
                            }
                            onPress={state.onOpen}
                        />
                    }
                />
            );
        case 'done': {
            const count = [state.filled.arabic, state.filled.category, state.filled.units].filter(
                Boolean,
            ).length;
            const found = state.allergens === 'found';
            const title = state.nutrition
                ? found
                    ? 'kitchen:newIngredient.ai.doneBoth'
                    : 'kitchen:newIngredient.ai.doneNutrition'
                : found
                  ? 'kitchen:newIngredient.ai.doneAllergens'
                  : 'kitchen:newIngredient.ai.doneFields';
            const chip = (
                key: IngredientAssistJump,
                label: string,
                chipState: AssistBarChip['state'] = 'done',
            ): AssistBarChip => ({
                key,
                label,
                state: chipState,
                onPress: () => {
                    onJump(key);
                },
            });
            const chips: AssistBarChip[] = [
                ...(state.filled.arabic
                    ? [chip('arabic', t('kitchen:newIngredient.ai.chipArabic'))]
                    : []),
                ...(state.filled.category
                    ? [chip('category', t('kitchen:newIngredient.ai.chipCategory'))]
                    : []),
                ...(state.filled.units
                    ? [chip('units', t('kitchen:newIngredient.ai.chipUnits'))]
                    : []),
                ...(state.nutrition
                    ? [chip('nutrition', t('kitchen:newIngredient.ai.chipNutrition'))]
                    : []),
                ...(found
                    ? [chip('allergens', t('kitchen:newIngredient.ai.chipAllergens'))]
                    : state.allergens === 'answer'
                      ? [
                            chip(
                                'allergens',
                                t('kitchen:newIngredient.ai.chipAllergensAnswer'),
                                'attention',
                            ),
                        ]
                      : []),
            ];
            return (
                <AssistBar
                    testID="kitchen-ingredient-assist"
                    title={t(title, { count })}
                    detail={t(
                        state.allergens === 'answer'
                            ? 'kitchen:newIngredient.ai.fromNameAllergens'
                            : 'kitchen:newIngredient.ai.fromName',
                        { name: trimmed },
                    )}
                    actions={fillButton(
                        t('kitchen:newIngredient.ai.rerun'),
                        'kitchen-ingredient-assist-rerun',
                        'quiet',
                    )}
                    chips={chips}
                />
            );
        }
    }
}
