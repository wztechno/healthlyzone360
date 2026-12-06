import type {
    AllergenClass,
    IngredientAdmin,
    IngredientAllergenMapping,
} from '@healthy360/api-client/contracts';
import {
    Button,
    Callout,
    FailureToast,
    Inline,
    Stack,
    Text,
    TextInputField,
    useToast,
} from '@healthy360/design-system';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { toFailure } from '../../data/hooks.ts';
import {
    useSetIngredientAllergensMutation,
    useImportIngredientAllergenReference,
    useConfirmIngredientAllergensMutation,
} from '../../data/kitchen-admin-hooks.ts';
import type { AllergenAnswer } from './allergen-answer.ts';
import { answerComplete, answerMappings } from './allergen-answer.ts';
import { AllergenAnswerPanel } from './allergen-answer-panel.tsx';
import type { AllergenChoice } from './allergen-choice-row.tsx';
import { AllergenMappingList } from './allergen-mapping-list.tsx';
import { AllergenReferenceSource } from './allergen-reference-source.tsx';
import { serverFieldErrors } from './server-field-errors.ts';

/** The answer the stored set reads as: the classes by hand, "no allergens", or none yet. */
function storedAnswer(ingredient: IngredientAdmin): AllergenAnswer | null {
    if (ingredient.allergens.length > 0) {
        return {
            kind: 'hand',
            none: false,
            choices: new Map<string, AllergenChoice>(
                ingredient.allergens.map((m) => [String(m.allergenCode), m.containment]),
            ),
            from: null,
        };
    }
    if (ingredient.allergensAssessedClear === true) {
        return { kind: 'hand', none: true, choices: new Map(), from: null };
    }
    return null;
}

/** One answer's set as a comparable key. */
function answerKey(answer: AllergenAnswer | null): string {
    if (answer?.kind === 'product') return `product:${answer.candidate.ref}`;
    const mappings = answerMappings(answer);
    if (mappings === null) return answer === null ? 'none-yet' : 'open';
    return mappings
        .map((entry) => `${entry.code}:${entry.containment}`)
        .sort()
        .join(',');
}

export interface IngredientAllergenEditorProps {
    readonly ingredient: IngredientAdmin;
    readonly classes: readonly AllergenClass[];
    /**
     * Told whenever the draft gains or loses unsaved choices. The page's own Save does not write
     * this set, and its save remounts this editor, so without it a change here was lost (HA-39).
     */
    readonly onDirtyChange?: ((dirty: boolean) => void) | undefined;
    /**
     * Leave "not assessed" unsaid here: the ingredient editor says it once, in its issue tray, with
     * the way to this section.
     */
    readonly hideUnassessed?: boolean | undefined;
}

/**
 * The ingredient's allergen determination, editable: one choice per active class, saved as the
 * whole set (`PUT …/allergens` is wholesale).
 *
 * An empty set is a claim — "assessed, carries nothing" — so its button says so rather than
 * "save", and the server records it on the ingredient for the publish gate. A mapping the server
 * already holds keeps its verification and evidence; only the containment is chosen here. The
 * upgrade-only refusal on a platform baseline comes back as an error and is shown as one.
 *
 * Mount it keyed by the stored set so a successful save re-reads the server's answer.
 */
export function IngredientAllergenEditor({
    ingredient,
    classes,
    onDirtyChange,
    hideUnassessed = false,
}: IngredientAllergenEditorProps) {
    const { t } = useTranslation();
    const toast = useToast();
    const save = useSetIngredientAllergensMutation();
    const importReference = useImportIngredientAllergenReference();
    const confirm = useConfirmIngredientAllergensMutation();
    const [evidence, setEvidence] = useState('');
    const [supplierEvidence, setSupplierEvidence] = useState('');
    // The classes the last save sent, in order: `mappings.2.…` in a refusal is the third of these.
    const [sentCodes, setSentCodes] = useState<readonly string[]>([]);
    const needsSupplier = ingredient.allergens.some(
        (mapping) =>
            mapping.verification === 'requires_supplier_confirmation' &&
            (mapping.layer !== 'platform_baseline' ||
                (ingredient.organisationId === null && ingredient.isEditable)),
    );

    const stored = new Map(ingredient.allergens.map((m) => [String(m.allergenCode), m]));
    const initial = useMemo(() => storedAnswer(ingredient), [ingredient]);
    const [answer, setAnswer] = useState<AllergenAnswer | null>(initial);
    const dirty = answerKey(answer) !== answerKey(initial);
    const assessed = ingredient.allergens.length > 0 || ingredient.allergensAssessedClear === true;

    useEffect(() => {
        onDirtyChange?.(dirty);
    }, [dirty, onDirtyChange]);
    // A remount (the record moved on) starts clean; say so as this one goes.
    useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

    const onSave = () => {
        if (answer?.kind === 'product') {
            const token = answer.candidate.selection_token;
            if (token === null || ingredient.allergenReviewToken == null) return;
            importReference.mutate({
                ingredientId: ingredient.id,
                request: {
                    selectionToken: token,
                    reviewToken: ingredient.allergenReviewToken,
                    confirmed: true,
                },
            });
            return;
        }
        const answered = answerMappings(answer);
        if (answered === null) return;
        const mappings: IngredientAllergenMapping[] = [];
        for (const entry of classes) {
            const code = String(entry.code);
            const found = answered.find((item) => item.code === code);
            if (found === undefined) continue;
            const previous = stored.get(code);
            mappings.push({
                allergenCode: entry.code,
                containment: found.containment,
                marketScope: previous?.marketScope ?? [],
                verification: previous?.verification ?? 'operator_confirmed',
                sourceNote: previous?.sourceNote ?? null,
            });
        }
        setSentCodes(mappings.map((mapping) => String(mapping.allergenCode)));
        save.mutate(
            {
                ingredientId: ingredient.id,
                request: { lockVersion: ingredient.meta.lockVersion, mappings },
            },
            {
                onSuccess: () => {
                    toast.show({
                        testID: 'kitchen-ingredient-mapping-saved-toast',
                        tone: 'success',
                        message: t('kitchen:allergens.savedToast'),
                    });
                },
            },
        );
    };

    const failure = toFailure(save.error ?? confirm.error ?? importReference.error);
    // What the server refused, put on the fields it named (BUG-06). No issue banner here, so the
    // callout stays and carries only what no field shows.
    const server = serverFieldErrors(failure, {
        'mappings.*.allergen_code': {
            label: t('kitchen:allergens.classLabel'),
            fieldId: 'kitchen-ingredient-mapping-grid',
        },
        'mappings.*.containment': {
            label: t('kitchen:allergens.classLabel'),
            fieldId: 'kitchen-ingredient-mapping-grid',
        },
        evidence: {
            label: t('kitchen:nutritionLookup.reviewEvidence'),
            fieldId: 'allergen-review-evidence',
        },
        supplier_evidence: {
            label: t('kitchen:nutritionLookup.supplierEvidence'),
            fieldId: 'allergen-supplier-evidence',
        },
    });
    // A class the server refused, named in the strip under the panel.
    const refusedClass = sentCodes
        .map(
            (_, index) =>
                server.errorFor(`mappings.${String(index)}.containment`) ??
                server.errorFor(`mappings.${String(index)}.allergen_code`),
        )
        .find((message) => message !== undefined);

    return (
        <Stack space="sm" testID="kitchen-ingredient-mapping">
            {ingredient.allergenReviewRequired ? (
                <Callout tone="warning" title={t('kitchen:nutritionLookup.reviewChanged')} />
            ) : null}
            {assessed || hideUnassessed ? null : (
                <Callout
                    testID="kitchen-ingredient-mapping-unassessed"
                    tone="warning"
                    title={t('kitchen:allergens.notAssessed')}
                />
            )}
            {/* Checked and empty is a claim, so it is said plainly rather than left as fourteen
                "Not present" boxes for the reader to add up. */}
            {ingredient.allergens.length === 0 && ingredient.allergensAssessedClear === true ? (
                <Callout
                    testID="kitchen-ingredient-mapping-clear"
                    tone="success"
                    title={t('kitchen:allergens.assessedClear')}
                />
            ) : null}

            {[
                ...new Map(
                    ingredient.allergens
                        .filter((mapping) => mapping.lookupSource != null)
                        .map((mapping) => [
                            String(mapping.lookupSource?.['source_hash']),
                            mapping.lookupSource,
                        ]),
                ).entries(),
            ].map(([hash, source]) =>
                source == null ? null : <AllergenReferenceSource key={hash} source={source} />,
            )}
            {ingredient.allergens.length === 0 ? null : (
                <AllergenMappingList
                    testID="ingredient-allergen-recorded"
                    mappings={ingredient.allergens}
                    classes={classes}
                    footer={
                        /*
                         * The review with evidence is for mappings someone has to stand behind. An
                         * empty set has none: "Confirm no allergens" is its whole confirmation, and a
                         * second checkbox saying the same thing was a second way to answer one
                         * question.
                         */
                        ingredient.allergenReviewToken == null ? undefined : (
                            <Stack space="sm" testID="ingredient-allergen-confirmation">
                                {needsSupplier ? (
                                    <TextInputField
                                        testID="allergen-supplier-evidence"
                                        id="allergen-supplier-evidence"
                                        label={t('kitchen:nutritionLookup.supplierEvidence')}
                                        value={supplierEvidence}
                                        onChangeText={setSupplierEvidence}
                                        maxLength={2000}
                                        {...server.flag('supplier_evidence')}
                                    />
                                ) : null}
                                <Inline space="xs" align="end">
                                    <View className="min-w-0 flex-1">
                                        <TextInputField
                                            testID="allergen-review-evidence"
                                            id="allergen-review-evidence"
                                            label={t('kitchen:nutritionLookup.reviewEvidence')}
                                            value={evidence}
                                            onChangeText={setEvidence}
                                            maxLength={2000}
                                            {...server.flag('evidence')}
                                        />
                                    </View>
                                    {/* `Button` holds itself to the top; the wrapper lines it up
                                        with the input box. */}
                                    <View>
                                        <Button
                                            testID="allergen-review-confirm"
                                            variant="primary"
                                            label={t('kitchen:nutritionLookup.confirmReview')}
                                            loading={confirm.isPending}
                                            disabled={
                                                dirty ||
                                                save.isPending ||
                                                importReference.isPending ||
                                                confirm.isPending ||
                                                evidence.trim() === '' ||
                                                (needsSupplier && supplierEvidence.trim() === '')
                                            }
                                            onPress={() =>
                                                confirm.mutate({
                                                    ingredientId: ingredient.id,
                                                    request: {
                                                        reviewToken:
                                                            ingredient.allergenReviewToken!,
                                                        evidence: evidence.trim(),
                                                        ...(needsSupplier
                                                            ? {
                                                                  supplierEvidence:
                                                                      supplierEvidence.trim(),
                                                              }
                                                            : {}),
                                                        confirmNoAllergens: false,
                                                    },
                                                })
                                            }
                                        />
                                    </View>
                                </Inline>
                                {dirty ? (
                                    <Text tone="secondary">
                                        {t('kitchen:nutritionLookup.saveMappingsFirst')}
                                    </Text>
                                ) : null}
                            </Stack>
                        )
                    }
                />
            )}
            <AllergenAnswerPanel
                name={ingredient.name.en}
                classes={classes}
                value={answer}
                onChange={setAnswer}
                autoSearch={
                    assessed || ingredient.nutritionDerivedFromVersionId !== null
                        ? null
                        : ingredient.name.en
                }
                disabled={save.isPending || confirm.isPending || importReference.isPending}
                {...(refusedClass === undefined ? {} : { error: refusedClass })}
            />

            <FailureToast
                failure={failure}
                testID="kitchen-ingredient-mapping-error"
                title={t('kitchen:allergens.saveError')}
                body={server.unplaced ?? failure?.message}
            />

            {dirty && answerComplete(answer) ? (
                <Inline justify="end">
                    <Button
                        testID="kitchen-ingredient-mapping-save"
                        variant="primary"
                        size="sm"
                        loading={save.isPending || importReference.isPending}
                        disabled={save.isPending || importReference.isPending || confirm.isPending}
                        label={t('kitchen:newIngredient.allergens.save')}
                        onPress={onSave}
                    />
                </Inline>
            ) : null}
        </Stack>
    );
}
