import { AssistBar, Button, Icon } from '@healthy360/design-system';
import type { AssistBarChip } from '@healthy360/design-system';
import { useTranslation } from 'react-i18next';

import type { RecipeAssistHeld } from './recipe-assist.ts';

export type RecipeAssistJump = 'nameAr' | 'category' | 'subcategory' | 'description';

/**
 * The recipe form's AI bar, under the name (board PO-1): the button that fills the Arabic name, the
 * category, its sub-category and the description from the English name, then what it filled, one chip
 * each. A name another recipe already carries is said first, with the way to that recipe.
 */
export function RecipeAssistBar({
    name,
    state,
    held,
    onFill,
    onJump,
    onOpen,
}: {
    readonly name: string;
    readonly state: 'idle' | 'working' | 'done' | 'down' | 'exists';
    readonly held: RecipeAssistHeld;
    readonly onFill: () => void;
    readonly onJump: (target: RecipeAssistJump) => void;
    /** Opens the recipe already carrying the name, in the `exists` state. */
    readonly onOpen: () => void;
}) {
    const { t } = useTranslation();
    const testID = 'kitchen-recipe-assist';
    if (state === 'exists') {
        return (
            <AssistBar
                testID={testID}
                tone="danger"
                title={t('kitchen:recipes.assistExistsTitle', { name: name.trim() })}
                detail={t('kitchen:recipes.assistExistsDetail')}
                actions={
                    <Button
                        testID={`${testID}-open`}
                        variant="secondary"
                        size="sm"
                        label={t('kitchen:recipes.assistExistsOpen')}
                        onPress={onOpen}
                    />
                }
            />
        );
    }
    const chip = (key: string, label: string, target: RecipeAssistJump): AssistBarChip => ({
        key,
        label,
        onPress: () => {
            onJump(target);
        },
    });
    const chips = [
        ...(held.nameAr
            ? [chip('name-ar', t('kitchen:newIngredient.ai.chipArabic'), 'nameAr')]
            : []),
        ...(held.category
            ? [chip('category', t('kitchen:newIngredient.ai.chipCategory'), 'category')]
            : []),
        ...(held.subcategory
            ? [chip('subcategory', t('kitchen:fields.subcategory'), 'subcategory')]
            : []),
        ...(held.descriptionEn || held.descriptionAr
            ? [chip('description', t('kitchen:products.descriptionLabel'), 'description')]
            : []),
    ];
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
            chips={done ? chips : []}
        />
    );
}
