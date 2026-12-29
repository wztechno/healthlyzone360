import type {
    IngredientAdmin,
    IngredientAssistReference,
    IngredientAssistSuggestion,
} from '@healthy360/api-client/contracts';
import { Button, Callout, Icon, Inline, Stack, Text } from '@healthy360/design-system';
import { useLocale } from '@healthy360/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useIngredientAssist } from '../../data/kitchen-admin-hooks.ts';
import { queryKeys } from '../../data/query-keys.ts';
import { useRepositories } from '../../data/repository-provider.tsx';
import { displayName } from './format.ts';
import { NewIngredientDialog } from './new-ingredient-dialog.tsx';

type QuickAddState =
    | { readonly kind: 'idle' }
    | { readonly kind: 'checking'; readonly name: string }
    | {
          readonly kind: 'form';
          readonly name: string;
          readonly result: IngredientAssistSuggestion | null;
      }
    | {
          readonly kind: 'matches' | 'duplicates';
          readonly name: string;
          readonly result: IngredientAssistSuggestion;
      }
    | { readonly kind: 'failed'; readonly name: string };

/**
 * The recipe line picker's **Add**: a typed name the library does not have becomes an ingredient
 * and lands on the line, without leaving the recipe.
 *
 * The assistant runs first. An exact match is never created again — the cook is offered the
 * existing row instead — and the assistant's possible duplicates are shown before anything is
 * written. Otherwise {@link NewIngredientDialog} opens with what the assistant found, and the cook
 * completes it: no food is saved without its nutrition and an allergen answer.
 *
 * A hook rather than a component because the trigger and the answer live in different places: the
 * **Add** is drawn inside the picker's panel when its search matches nothing (`noResultsAction`),
 * and the panel closes as it is pressed — so `start` is handed out, and `view` (the in-flight
 * button and whatever the cook has to choose) is drawn under the picker by the caller. `view` is
 * `notice` and `form` together; a caller that is itself a window draws the two apart, because it
 * steps aside while the form is open.
 */
export function useIngredientQuickAdd({
    onPick,
    onCreated,
    createLabel,
    testID,
}: {
    /** An existing row the cook chose instead — fetched, so the line takes its unit. */
    readonly onPick: (ingredient: IngredientAdmin) => void;
    readonly onCreated: (ingredient: IngredientAdmin) => void;
    /** What the form's button says it does; "Create and add" when omitted. */
    readonly createLabel?: string | undefined;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const repositories = useRepositories();
    const queryClient = useQueryClient();
    const assist = useIngredientAssist();
    const [state, setState] = useState<QuickAddState>({ kind: 'idle' });
    /** The Arabic name, when the caller already has it. */
    const [arabic, setArabic] = useState<string | null>(null);

    const busy = state.kind === 'checking';
    const shown = state.kind === 'idle' ? null : state;

    // Shown even when the assistant is down: the cook fills what it could not.
    const openForm = (name: string, result: IngredientAssistSuggestion | null) => {
        setState({ kind: 'form', name, result });
    };

    const start = (typed: string, nameAr: string | null = null) => {
        if (typed === '' || busy) return;
        setArabic(nameAr);
        setState({ kind: 'checking', name: typed });
        assist.mutate(typed, {
            onSuccess: (result) => {
                if (result.existingMatches.length > 0) {
                    setState({ kind: 'matches', name: typed, result });
                } else if (result.possibleDuplicates.length > 0) {
                    setState({ kind: 'duplicates', name: typed, result });
                } else {
                    openForm(typed, result);
                }
            },
            // No answer at all is the assistant being down.
            onError: () => {
                openForm(typed, null);
            },
        });
    };

    const use = (entry: IngredientAssistReference) => {
        setState({ kind: 'idle' });
        void queryClient
            .fetchQuery({
                queryKey: queryKeys.kitchenAdmin.ingredient(entry.id),
                queryFn: () => repositories.kitchenAdmin.getIngredient(entry.id),
            })
            .then(onPick, () => {
                setState({ kind: 'failed', name: shown?.name ?? '' });
            });
    };

    const row = (entry: IngredientAssistReference) => (
        <Inline key={String(entry.id)} space="xs" align="center" wrap>
            <Text variant="body">{displayName(entry.name, locale).value}</Text>
            {entry.reason === null ? null : (
                <Text variant="caption" tone="secondary">
                    {entry.reason}
                </Text>
            )}
            <Button
                testID={`${testID}-use-${String(entry.id)}`}
                size="sm"
                variant="ghost"
                label={t('kitchen:recipes.quickAddUse')}
                onPress={() => {
                    use(entry);
                }}
            />
        </Inline>
    );

    const cancel = (
        <Button
            testID={`${testID}-cancel`}
            size="sm"
            variant="ghost"
            label={t('kitchen:recipes.quickAddCancel')}
            onPress={() => {
                setState({ kind: 'idle' });
            }}
        />
    );

    const notice = (
        <>
            {busy ? (
                <View>
                    <Button
                        testID={`${testID}-busy`}
                        size="sm"
                        variant="secondary"
                        label={t('kitchen:recipes.quickAddChecking', { name: shown?.name ?? '' })}
                        iconStart={<Icon name="plus" size="sm" />}
                        loading
                        disabled
                    />
                </View>
            ) : null}

            {shown?.kind === 'matches' ? (
                <View className="w-full">
                    <Callout
                        testID={`${testID}-existing`}
                        tone="warning"
                        role="alert"
                        title={t('kitchen:recipes.quickAddExistingTitle', { name: shown.name })}
                        actions={cancel}
                    >
                        <Stack space="xs">{shown.result.existingMatches.map(row)}</Stack>
                    </Callout>
                </View>
            ) : null}

            {shown?.kind === 'duplicates' ? (
                <View className="w-full">
                    <Callout
                        testID={`${testID}-duplicates`}
                        tone="info"
                        icon="sparkle"
                        role="status"
                        title={t('kitchen:recipes.quickAddDuplicatesTitle', { name: shown.name })}
                        actions={
                            <Inline space="xs">
                                <Button
                                    testID={`${testID}-anyway`}
                                    size="sm"
                                    variant="secondary"
                                    label={t('kitchen:recipes.quickAddAnyway')}
                                    onPress={() => {
                                        openForm(shown.name, shown.result);
                                    }}
                                />
                                {cancel}
                            </Inline>
                        }
                    >
                        <Stack space="xs">{shown.result.possibleDuplicates.map(row)}</Stack>
                    </Callout>
                </View>
            ) : null}

            {shown?.kind === 'failed' ? (
                <View className="w-full">
                    <Text testID={`${testID}-${shown.kind}`} variant="caption" tone="danger">
                        {t('kitchen:recipes.quickAddFailed', { name: shown.name })}
                    </Text>
                </View>
            ) : null}
        </>
    );

    const form =
        shown?.kind === 'form' ? (
            <NewIngredientDialog
                testID={testID}
                name={shown.name}
                nameAr={arabic}
                result={shown.result}
                createLabel={createLabel}
                onClose={() => {
                    setState({ kind: 'idle' });
                }}
                onCreated={(ingredient) => {
                    setState({ kind: 'idle' });
                    onCreated(ingredient);
                }}
            />
        ) : null;

    const view = (
        <>
            {notice}
            {form}
        </>
    );

    return { start, busy, view, notice, form };
}
