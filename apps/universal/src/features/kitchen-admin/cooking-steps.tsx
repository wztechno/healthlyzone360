import type {
    LocalisedText,
    RecipeStepAdmin,
    RecipeStepInput,
} from '@healthy360/api-client/contracts';
import {
    AddRow,
    AiMark,
    BilingualField,
    QuantityInput,
    RowMenu,
    Text,
} from '@healthy360/design-system';
import type { MenuItem } from '@healthy360/design-system';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { focusField } from './field-focus.ts';
import { parseQuantity } from './format.ts';
import { ImageSlot } from './image-slot.tsx';
import type { StepTranslations } from './step-translation.ts';

/**
 * The recipe's method: a numbered row per step, in the order it is cooked.
 *
 * ```
 *               What to do (EN) *            What to do (AR)  Time
 *  (1) [photo] [ Dissolve the cornstarch… ] [ ذوّب النشاء… ] [ 5   min ]  ⋯
 *  ╌╌╌╌╌ ＋ Add a step ╌╌╌╌╌
 * ```
 *
 * The order of the rows is the order of the steps, so moving one is a menu action and nothing is
 * renumbered by hand. A step's photo is picked here and uploaded when the recipe is saved, because
 * a step has no identity of its own until then.
 */

export interface StepDraft {
    readonly key: string;
    readonly instruction: LocalisedText;
    readonly minutes: string;
    /** The saved photo's id; `null` for none, or for one picked and not uploaded yet. */
    readonly photoId: string | null;
    /** What the slot draws: the saved link, or the picked file's local address. */
    readonly photoUri: string | null;
}

export function stepsFrom(steps: readonly RecipeStepAdmin[]): readonly StepDraft[] {
    return steps.map((step, index) => ({
        key: `step-${String(index)}`,
        instruction: step.instruction,
        minutes: step.minutes === null ? '' : String(step.minutes),
        photoId: step.photoId ?? null,
        photoUri: step.photoUrl ?? null,
    }));
}

/** A row nobody has touched: dropped on save rather than asked about. */
function isBlankStep(step: StepDraft): boolean {
    return (
        step.instruction.en.trim() === '' &&
        step.instruction.ar.trim() === '' &&
        step.minutes.trim() === '' &&
        step.photoUri === null
    );
}

function minutesOf(step: StepDraft): number | null | undefined {
    if (step.minutes.trim() === '') return null;
    const minutes = parseQuantity(step.minutes);
    return minutes !== null && Number.isInteger(minutes) && minutes >= 0 && minutes <= 10_000
        ? minutes
        : undefined;
}

/** The rows that stop a save, and which of their fields does. */
export function stepProblems(
    steps: readonly StepDraft[],
): readonly { readonly key: string; readonly field: 'text' | 'minutes' }[] {
    return steps.flatMap((step) => [
        ...(!isBlankStep(step) && step.instruction.en.trim() === ''
            ? [{ key: step.key, field: 'text' as const }]
            : []),
        ...(minutesOf(step) === undefined ? [{ key: step.key, field: 'minutes' as const }] : []),
    ]);
}

/** The method as the save sends it. Every photo must have its id by now. */
export function stepInputsFrom(steps: readonly StepDraft[]): readonly RecipeStepInput[] {
    return steps
        .filter((step) => !isBlankStep(step))
        .map((step) => ({
            instruction: step.instruction,
            minutes: minutesOf(step) ?? null,
            photoId: step.photoId,
        }));
}

export function totalMinutes(steps: readonly StepDraft[]): number {
    return steps.reduce((sum, step) => sum + (minutesOf(step) ?? 0), 0);
}

export function stepFieldId(testID: string, key: string, field: 'text' | 'minutes'): string {
    return field === 'text' ? `${testID}-${key}-text-en` : `${testID}-${key}-minutes`;
}

const PHOTO_SIZE = 68;

export function CookingSteps({
    steps,
    onChange,
    nextKey,
    canManage,
    problems,
    translated = {},
    testID,
}: {
    readonly steps: readonly StepDraft[];
    readonly onChange: (steps: readonly StepDraft[]) => void;
    /** Mints a stable row key, shared with the raw materials' counter. */
    readonly nextKey: () => string;
    readonly canManage: boolean;
    /** The problems being shown — a blank one only after a save was tried. */
    readonly problems: ReturnType<typeof stepProblems>;
    /** What the assistant wrote: the box is marked while it still holds that. */
    readonly translated?: StepTranslations | undefined;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    /** The row just added: its text takes the cursor once it is on the page. */
    const added = useRef<string | null>(null);
    useEffect(() => {
        if (added.current === null) return;
        const key = added.current;
        added.current = null;
        focusField(stepFieldId(testID, key, 'text'));
    }, [steps, testID]);

    const patch = (key: string, next: Partial<StepDraft>) => {
        onChange(steps.map((step) => (step.key === key ? { ...step, ...next } : step)));
    };
    const move = (index: number, by: -1 | 1) => {
        const next = [...steps];
        const [step] = next.splice(index, 1);
        if (step === undefined) return;
        next.splice(index + by, 0, step);
        onChange(next);
    };
    const flagged = (key: string, field: 'text' | 'minutes') =>
        problems.some((problem) => problem.key === key && problem.field === field);

    return (
        <View testID={testID} className="flex-col gap-tight">
            {steps.length === 0 && !canManage ? (
                <Text testID={`${testID}-empty`} tone="secondary">
                    {t('kitchen:recipes.stepsEmpty')}
                </Text>
            ) : null}
            {steps.map((step, index) => {
                const number = index + 1;
                const id = `${testID}-${step.key}`;
                const given = translated[step.key];
                const aiMark = (language: 'en' | 'ar') =>
                    given?.to === language && step.instruction[language] === given.text ? (
                        <AiMark testID={`${id}-ai-${language}`} />
                    ) : undefined;
                const actions: readonly MenuItem[] = [
                    ...(index === 0
                        ? []
                        : [
                              {
                                  key: 'up',
                                  testID: `${id}-up`,
                                  icon: 'arrowUp' as const,
                                  label: t('kitchen:recipes.stepMoveUp'),
                                  onSelect: () => {
                                      move(index, -1);
                                  },
                              },
                          ]),
                    ...(index === steps.length - 1
                        ? []
                        : [
                              {
                                  key: 'down',
                                  testID: `${id}-down`,
                                  icon: 'chevronDown' as const,
                                  label: t('kitchen:recipes.stepMoveDown'),
                                  onSelect: () => {
                                      move(index, 1);
                                  },
                              },
                          ]),
                    {
                        key: 'remove',
                        testID: `${id}-remove`,
                        icon: 'trash' as const,
                        tone: 'danger' as const,
                        label: t('kitchen:recipes.stepRemove'),
                        onSelect: () => {
                            onChange(steps.filter((entry) => entry.key !== step.key));
                        },
                    },
                ];
                return (
                    <View
                        key={step.key}
                        testID={id}
                        className="flex-row flex-wrap items-start gap-tight border-b border-stroke-subtle pb-tight"
                    >
                        <View className="mt-6 h-7 w-7 items-center justify-center rounded-full bg-surface-brand-subtle">
                            <Text
                                variant="label"
                                className="!text-content-on-brand-subtle"
                                accessibilityLabel={t('kitchen:recipes.stepNumber', { number })}
                            >
                                {String(number)}
                            </Text>
                        </View>
                        <View className="mt-6">
                            <ImageSlot
                                testID={`${id}-photo`}
                                size={PHOTO_SIZE}
                                label={t('kitchen:recipes.stepPhoto')}
                                uri={step.photoUri}
                                disabled={!canManage}
                                onChange={(uri) => {
                                    patch(step.key, { photoUri: uri, photoId: null });
                                }}
                            />
                        </View>
                        <View className="min-w-[280px] flex-1">
                            <BilingualField
                                testID={`${id}-text`}
                                fieldLabel={t('kitchen:recipes.stepInstruction')}
                                requiredEnglish
                                layout="wide"
                                multiline
                                placeholder={{
                                    en: t('kitchen:recipes.stepExampleEn'),
                                    ar: t('kitchen:recipes.stepExampleAr'),
                                }}
                                value={step.instruction}
                                englishAside={aiMark('en')}
                                arabicAside={aiMark('ar')}
                                disabled={!canManage}
                                {...(flagged(step.key, 'text')
                                    ? { englishError: t('kitchen:recipes.stepNeedsText') }
                                    : {})}
                                onChange={(instruction) => {
                                    patch(step.key, { instruction });
                                }}
                            />
                        </View>
                        <QuantityInput
                            testID={`${id}-minutes`}
                            id={`${id}-minutes`}
                            className="w-24"
                            label={t('kitchen:recipes.stepMinutes')}
                            unit={t('kitchen:recipes.minutesUnit')}
                            value={step.minutes}
                            disabled={!canManage}
                            {...(flagged(step.key, 'minutes')
                                ? { error: t('kitchen:recipes.stepMinutesInvalid') }
                                : {})}
                            onChangeText={(minutes) => {
                                patch(step.key, { minutes });
                            }}
                        />
                        {canManage ? (
                            <View className="mt-6">
                                <RowMenu
                                    testID={`${id}-actions`}
                                    label={t('kitchen:recipes.stepActions', { number })}
                                    actions={actions}
                                />
                            </View>
                        ) : null}
                    </View>
                );
            })}
            {canManage ? (
                <AddRow
                    testID={`${testID}-add`}
                    label={t('kitchen:recipes.addStep')}
                    onPress={() => {
                        const key = nextKey();
                        added.current = key;
                        onChange([
                            ...steps,
                            {
                                key,
                                instruction: { en: '', ar: '' },
                                minutes: '',
                                photoId: null,
                                photoUri: null,
                            },
                        ]);
                    }}
                />
            ) : null}
        </View>
    );
}
