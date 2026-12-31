import type {
    DeliveryWindow,
    DeliveryZoneAdmin,
    LocalisedText,
} from '@healthy360/api-client/contracts';
import {
    Badge,
    BilingualField,
    Button,
    Callout,
    Cascade,
    Checkbox,
    Dialog,
    ErrorState,
    FormGrid,
    FormSection,
    FormSkeleton,
    IssueTrayFrame,
    Select,
    Skeleton,
    Stack,
    StepNav,
    TagRow,
    Text,
    TextInputField,
    useFormSteps,
    useIssueTrayController,
    useToast,
} from '@healthy360/design-system';
import type { IssueCardItem, IssueTrayContent, TabItem } from '@healthy360/design-system';
import { CURRENCY_CODES, DeliveryZoneId } from '@healthy360/domain-types';
import type { CurrencyCode, DeliveryWindowId, ServiceAreaId } from '@healthy360/domain-types';
import { useLocale } from '@healthy360/i18n';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Gate, useCan } from '../../../access/gate.tsx';
import { toFailure } from '../../../data/hooks.ts';
import {
    priceListsFromPages,
    useAdminZoneQuery,
    useAdminZonesQuery,
    useArchiveZoneMutation,
    useCreateZoneMutation,
    useDeliveryWindowsQuery,
    usePriceListsQuery,
    useServiceAreasQuery,
    useSetZoneAreasMutation,
    useSetZoneWindowsMutation,
    useUpdateZoneMutation,
    zonesFromPages,
} from '../../../data/kitchen-admin-hooks.ts';
import { useCurrentHref, useReturnTo } from '../../../navigation/use-return-to.ts';
import { useAccessState, useSession } from '../../../session/session-provider.tsx';
import { weekdayKey } from '../../marketplace/format.ts';
import {
    moneyInputState,
    moneyInputValue,
    normaliseWeekdays,
    zoneAreaIds,
} from '../delivery-model.ts';
import { ServiceAreaPicker } from '../delivery-row-editors.tsx';
import {
    DELIVERY_ZONE_MANAGE_PERMISSION,
    PRICE_LIST_VIEW_PERMISSION,
    pageRequirement,
} from '../entity-registry.ts';
import { focusField, focusSection } from '../field-focus.ts';
import { ISO_WEEKDAYS, displayName, minorAmountToInput, statusKey, statusTone } from '../format.ts';
import { returnCrumbLabel } from '../came-from.ts';
import { useKitchenTrailLeaf } from '../kitchen-ops-shell.tsx';
import { EditorGuardDialogs, RecordFormOpening } from '../record-form-opening.tsx';
import { serverFieldErrors } from '../server-field-errors.ts';
import type { ServerFieldTarget } from '../server-field-errors.ts';
import { useNudgeOnRefusal } from '../tray-nudge.ts';
import { useOptimisticConcurrency } from '../use-optimistic-concurrency.ts';
import { useUnsavedGuard } from '../use-unsaved-guard.ts';
import { BackPill } from '../../../ui/back-pill.tsx';

import { withReturnTo } from '../../../navigation/return-to.ts';
/**
 * `/kitchen/delivery-zones/{zone}` — one delivery zone: where it reaches, what it charges, and when.
 *
 * ## Three writes, three save controls
 *
 * `updateZone`, `setZoneAreas` and `setZoneWindows` are three separate lock-versioned methods,
 * so each section saves itself — the same shape the plan editor's four sections take, for the same
 * reason: folding them into one button would mean chaining three writes and inventing an answer to
 * "the second one failed, is the first still applied?".
 *
 * ## `null` and `0` are kept apart at every step
 *
 * A delivery fee has three states and the form shows all three. Empty is **not recorded**; `0` is
 * **free**, decided; anything else is an amount. The caption under each field says which one is
 * currently held, because two of the three look identical on a consumer surface and only this screen
 * can tell them apart. `moneyInputState` in `../delivery-model.ts` is that rule, pure and asserted
 * directly.
 *
 * ## The currency is chosen once and then stated
 *
 * `CreateDeliveryZoneRequest.currency` is required and `UpdateDeliveryZoneRequest` has no currency
 * field at all, so a zone's currency is immutable after creation — the editor offers a picker on the
 * create form and a fact afterwards, rather than a control that would silently do nothing. The
 * default is derived from the currencies this kitchen already trades in (its zones first, then its
 * price lists) because nothing on the session or the contract publishes an organisational currency
 * (`data/kitchen-admin-hooks.ts`, gap 17).
 *
 * ## Branches are shown and not edited
 *
 * `DeliveryZoneAdmin.branchIds` is a list of identifiers and this contract publishes no branch
 * listing, so a picker here would have to invent its own vocabulary — and a picker missing an option
 * would drop a branch from the zone on the next save, silently, because `branchIds` is replaced
 * wholesale. The branches are therefore a read-only fact, named from the session where it can, and
 * the update request never carries the field.
 */

/* ------------------------------------------------------------------------------------------------
 * Working copy
 * ---------------------------------------------------------------------------------------------- */

interface DetailsDraft {
    readonly name: LocalisedText;
    /** Major-unit strings. Empty means `null` — see the note on the screen. */
    readonly deliveryFee: string;
    readonly minimumOrder: string;
    readonly estimatedMinutes: number | null;
}

const EMPTY_DETAILS: DetailsDraft = {
    name: { en: '', ar: '' },
    deliveryFee: '',
    minimumOrder: '',
    estimatedMinutes: null,
};

function detailsFrom(zone: DeliveryZoneAdmin): DetailsDraft {
    return {
        name: zone.name,
        deliveryFee:
            zone.deliveryFeeMinor === null
                ? ''
                : minorAmountToInput(zone.deliveryFeeMinor, zone.currency),
        minimumOrder:
            zone.minimumOrderMinor === null
                ? ''
                : minorAmountToInput(zone.minimumOrderMinor, zone.currency),
        estimatedMinutes: zone.estimatedMinutes,
    };
}

/* ------------------------------------------------------------------------------------------------
 * Screen
 * ---------------------------------------------------------------------------------------------- */

export interface DeliveryZoneEditScreenProps {
    /** The route parameter. `'new'` opens the create form; anything else is an identifier. */
    readonly zone: string | undefined;
    /**
     * `?returnTo=` — the page that sent the reader here (the list, on this record's view), as
     * written. Cancel and the trail's crumb above the record go back to it.
     */
    readonly returnTo?: string | undefined;
}

const ZONE_STEPS = ['zone', 'areas', 'windows'] as const;
type ZoneStep = (typeof ZONE_STEPS)[number];

/** The window ids a new zone starts with: every active kitchen window, in display order. */
function activeWindowIds(windows: readonly DeliveryWindow[]): readonly DeliveryWindowId[] {
    return windows.filter((window) => window.isActive).map((window) => window.id);
}

export function DeliveryZoneEditScreen({ zone, returnTo }: DeliveryZoneEditScreenProps) {
    return (
        <Gate
            area="kitchen"
            requirement={pageRequirement('delivery-zones')}
            testID="kitchen-zone-editor"
        >
            <DeliveryZoneEditor zone={zone} returnTo={returnTo} />
        </Gate>
    );
}

/**
 * The country the organisation in context operates in, from the session rather than a request.
 *
 * The area picker must offer that country's gazetteer and no other: the platform table spans every
 * market — the committed rows are Lebanese, the demo tenant's Emirati — and `setZoneAreas` refuses
 * an area outside the organisation's own country. `me()` already carries the organisation on every
 * membership, so naming the country costs nothing, exactly as the branch editor names its branch.
 *
 * `null` when no membership answers the context, which the surrounding organisation gate makes
 * unreachable here; the picker then reads nothing rather than reading every country.
 */
function useOrganisationCountry(): string | null {
    const access = useAccessState();
    const { me } = useSession();
    const membershipId = access.organisation?.membershipId;

    return useMemo(() => {
        if (membershipId === undefined) return null;
        const membership = me?.memberships.find((candidate) => candidate.id === membershipId);
        return membership?.organisation.countryCode ?? null;
    }, [me, membershipId]);
}

/**
 * The zone's branches, named from the membership in context. An identifier the session cannot name
 * is kept and shown as itself: dropping it would under-state who serves the zone.
 */
function useZoneBranches(
    branchIds: readonly string[] | undefined,
): readonly { readonly id: string; readonly name: string }[] {
    const access = useAccessState();
    const { me } = useSession();
    const membershipId = access.organisation?.membershipId;

    return useMemo(() => {
        const known = me?.memberships.find((candidate) => candidate.id === membershipId)?.branches;
        return (branchIds ?? []).map((id) => ({
            id,
            name: known?.find((branch) => String(branch.id) === id)?.name ?? id,
        }));
    }, [branchIds, me, membershipId]);
}

/** A field this editor states but does not write: a label above a sunken well. */
function ReadOnlyCell({
    label,
    children,
    testID,
}: {
    readonly label: string;
    readonly children: ReactNode;
    readonly testID: string;
}) {
    return (
        <Stack space="xs" testID={testID}>
            <Text variant="label">{label}</Text>
            <View className="min-h-control-sm flex-row flex-wrap items-center gap-tight rounded-sm border border-stroke-subtle bg-surface-sunken px-control-sm py-1">
                {children}
            </View>
        </Stack>
    );
}

function DeliveryZoneEditor({ zone, returnTo }: DeliveryZoneEditScreenProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const here = useCurrentHref();
    const { locale } = useLocale();
    const toast = useToast();
    const canManage = useCan(DELIVERY_ZONE_MANAGE_PERMISSION);
    const organisationCountry = useOrganisationCountry();
    // Cancel, the not-found link and a finished save all step back to wherever the reader came
    // from — the list as they left it — and only open a fresh list when there is no history.
    const back = useReturnTo(returnTo, '/kitchen/delivery-zones');

    const isCreating = zone === undefined || zone === 'new';
    const parsed = isCreating ? null : DeliveryZoneId.safeParse(zone);

    const record = useAdminZoneQuery(parsed);
    const allZones = useAdminZonesQuery({ limit: 100 });
    // Only to suggest a currency, so a reader who may not see prices does without.
    const priceLists = usePriceListsQuery({ limit: 100 }, useCan(PRICE_LIST_VIEW_PERMISSION));
    const gazetteer = useServiceAreasQuery(organisationCountry);
    const kitchenWindows = useDeliveryWindowsQuery();

    const create = useCreateZoneMutation();
    const update = useUpdateZoneMutation();
    const saveAreasMutation = useSetZoneAreasMutation();
    const saveWindowsMutation = useSetZoneWindowsMutation();
    const archive = useArchiveZoneMutation();

    const guard = useUnsavedGuard({ message: t('kitchen:unsaved.browserPrompt') });

    // The page's issue tray; a refused write of any of the three opens it.
    const issueTray = useIssueTrayController();
    const { nudge: nudgeTray } = issueTray;
    useNudgeOnRefusal(
        update.error ?? create.error ?? saveAreasMutation.error ?? saveWindowsMutation.error,
        nudgeTray,
    );

    const form = useFormSteps(ZONE_STEPS);
    const [details, setDetails] = useState<DetailsDraft>(EMPTY_DETAILS);
    const [detailsKey, setDetailsKey] = useState<string | null>(null);
    const [detailsDirty, setDetailsDirty] = useState(false);
    const [chosenCurrency, setChosenCurrency] = useState<CurrencyCode | null>(null);

    const [areas, setAreas] = useState<readonly ServiceAreaId[]>([]);
    const [areasDirty, setAreasDirty] = useState(false);

    /** The kitchen windows this zone offers. The windows themselves are edited on their own page. */
    const [windowIds, setWindowIds] = useState<readonly DeliveryWindowId[]>([]);
    const [windowsDirty, setWindowsDirty] = useState(false);
    const [createSeeded, setCreateSeeded] = useState(false);
    const [sectionsKey, setSectionsKey] = useState<string | null>(null);

    const [showArchive, setShowArchive] = useState(false);
    /** Whether Save has been pressed — what lets an empty required field call itself out. */
    const [attempted, setAttempted] = useState(false);

    const data = record.data;

    const title = isCreating
        ? t('kitchen:zones.createTitle')
        : data === undefined
          ? t('kitchen:zones.editTitle')
          : displayName(data.name, locale).value;
    // The trail's last crumb. A saved zone waits for its record rather than naming a placeholder.
    // Opened as a detour, the crumb above it is the page it came from.
    useKitchenTrailLeaf(
        isCreating || data !== undefined ? title : null,
        back.returnTo === null
            ? undefined
            : () => {
                  guard.intercept(back.leave);
              },
        back.returnTo === null ? undefined : returnCrumbLabel(back.returnTo, t),
    );
    const branchNames = useZoneBranches(data?.branchIds);
    const serverKey =
        data === undefined ? null : `${String(data.id)}:${String(data.meta.lockVersion)}`;

    // Adjusting state during render is React's sanctioned answer to "derive from new props": an
    // effect would render one frame with the previous record's values still in the form.
    if (data !== undefined && serverKey !== detailsKey && !detailsDirty) {
        setDetailsKey(serverKey);
        setDetails(detailsFrom(data));
    }
    if (data !== undefined && serverKey !== sectionsKey && !areasDirty && !windowsDirty) {
        setSectionsKey(serverKey);
        setAreas(zoneAreaIds(data));
        setWindowIds(data.windowIds);
    }
    /*
     * A new zone starts offering every active window (the owner's rule; the server's create
     * answers with none, so `finish` writes this set right after the zone exists).
     */
    if (isCreating && !createSeeded && kitchenWindows.data !== undefined) {
        setCreateSeeded(true);
        setWindowIds(activeWindowIds(kitchenWindows.data));
    }

    const markDirty = (mark: () => void) => {
        mark();
        guard.markDirty();
    };

    const settle = (next: {
        readonly details?: boolean;
        readonly areas?: boolean;
        readonly windows?: boolean;
    }) => {
        const after = {
            details: next.details ?? detailsDirty,
            areas: next.areas ?? areasDirty,
            windows: next.windows ?? windowsDirty,
        };
        setDetailsDirty(after.details);
        setAreasDirty(after.areas);
        setWindowsDirty(after.windows);
        if (!after.details && !after.areas && !after.windows) guard.markClean();
    };

    const reload = useCallback(() => {
        setDetailsDirty(false);
        setAreasDirty(false);
        setWindowsDirty(false);
        setDetailsKey(null);
        setSectionsKey(null);
        guard.markClean();
        void record.refetch();
    }, [guard, record]);

    const concurrency = useOptimisticConcurrency({ onReload: reload });

    /* ── the currency ────────────────────────────────────────────────────────────────────────── */

    /**
     * What this kitchen already trades in, most-used first.
     *
     * Zones before price lists, because a zone's currency is what a *delivery fee* is quoted in and
     * a kitchen that has priced anything in a currency almost certainly delivers in it too.
     */
    const currenciesInUse = useMemo(() => {
        const counts = new Map<CurrencyCode, number>();
        const bump = (currency: CurrencyCode) => {
            counts.set(currency, (counts.get(currency) ?? 0) + 1);
        };
        for (const row of zonesFromPages(allZones.data?.pages)) bump(row.currency);
        for (const list of priceListsFromPages(priceLists.data?.pages)) bump(list.currency);
        return [...counts.entries()]
            .sort((left, right) => right[1] - left[1])
            .map(([currency]) => currency);
    }, [allZones.data, priceLists.data]);

    const currency: CurrencyCode | null =
        data?.currency ?? chosenCurrency ?? currenciesInUse[0] ?? null;

    /* ── validation ──────────────────────────────────────────────────────────────────────────── */

    const nameMissing = details.name.en.trim() === '';
    const feeState = currency === null ? 'unset' : moneyInputState(details.deliveryFee, currency);
    const minimumState =
        currency === null ? 'unset' : moneyInputState(details.minimumOrder, currency);
    const detailsBlocked =
        nameMissing ||
        currency === null ||
        feeState === 'invalid' ||
        minimumState === 'invalid' ||
        (details.estimatedMinutes !== null && details.estimatedMinutes < 0);

    /*
     * Everything that stops the save, in step order, each naming the step and the field that fixes
     * it — the ingredient editor's list on the zone's three steps. A blank waits for Save to be
     * pressed; a value typed wrong is named at once.
     */
    const issues: readonly {
        readonly key: string;
        readonly label: string;
        readonly step: ZoneStep;
        readonly fieldId: string | null;
        readonly required: boolean;
    }[] = [
        ...(nameMissing
            ? [
                  {
                      key: 'name',
                      label: t('kitchen:bilingual.englishShort', {
                          field: t('kitchen:fields.name'),
                      }),
                      step: 'zone' as const,
                      fieldId: 'kitchen-zone-name-en',
                      required: true,
                  },
              ]
            : []),
        ...(currency === null
            ? [
                  {
                      key: 'currency',
                      label: t('kitchen:zones.currencyLabel'),
                      step: 'zone' as const,
                      fieldId: 'kitchen-zone-currency-select',
                      required: true,
                  },
              ]
            : []),
        ...(feeState === 'invalid'
            ? [
                  {
                      key: 'fee',
                      label: t('kitchen:zones.feeLabel', { currency: currency ?? '' }),
                      step: 'zone' as const,
                      fieldId: 'kitchen-zone-fee',
                      required: false,
                  },
              ]
            : []),
        ...(minimumState === 'invalid'
            ? [
                  {
                      key: 'minimum',
                      label: t('kitchen:zones.minimumLabel', { currency: currency ?? '' }),
                      step: 'zone' as const,
                      fieldId: 'kitchen-zone-minimum',
                      required: false,
                  },
              ]
            : []),
    ];
    const shownIssues = attempted ? issues : issues.filter((entry) => !entry.required);
    const shows = (key: string): boolean => shownIssues.some((entry) => entry.key === key);

    /* ── the step ladder ─────────────────────────────────────────────────────────────────────── */

    /**
     * Whether the later steps can be opened.
     *
     * Details that would be refused on save are not a state to walk away from, so step one has to
     * hold a valid record first. Nothing else gates it: the walk writes at the end, so Areas and
     * Delivery windows are editable on a zone that does not exist yet.
     */
    const stepsUnlocked = !detailsBlocked;

    const goTo = (step: ZoneStep, fieldId: string | null) => {
        form.goTo(step);
        if (fieldId !== null) focusField(fieldId);
    };

    /*
     * What the server may refuse on the record, in the order the Details step draws the fields —
     * so the first one refused is the first one the reader meets. All of them are on that step.
     */
    const serverTargets: Readonly<Record<string, ServerFieldTarget>> = {
        name_en: {
            label: t('kitchen:bilingual.englishShort', { field: t('kitchen:fields.name') }),
            fieldId: 'kitchen-zone-name-en',
        },
        name_ar: {
            label: t('kitchen:bilingual.arabicShort', { field: t('kitchen:fields.name') }),
            fieldId: 'kitchen-zone-name-ar',
        },
        currency_code: {
            label: t('kitchen:zones.currencyLabel'),
            fieldId: 'kitchen-zone-currency-select',
        },
        estimated_minutes: {
            label: t('kitchen:zones.estimatedLabel'),
            fieldId: 'kitchen-zone-estimated',
        },
        delivery_fee_minor: {
            label: t('kitchen:zones.feeLabel', { currency: currency ?? '' }),
            fieldId: 'kitchen-zone-fee',
        },
        minimum_order_minor: {
            label: t('kitchen:zones.minimumLabel', { currency: currency ?? '' }),
            fieldId: 'kitchen-zone-minimum',
        },
    };

    /**
     * Where a refused save takes the reader: the step whose write failed, and on Details the first
     * field the server named. A lost race is the conflict dialog's, and moves nothing.
     */
    const showRefusal = (step: ZoneStep, error: unknown) => {
        if (concurrency.capture(error)) return;
        if (step !== 'zone') {
            goTo(step, null);
            return;
        }
        const refused = serverFieldErrors(toFailure(error), serverTargets);
        const first = Object.entries(serverTargets).find(
            ([field]) => refused.errorFor(field) !== undefined,
        )?.[1];
        goTo('zone', first?.fieldId ?? null);
    };

    /**
     * The one save, from the header on every step: the record, then its areas, then its windows.
     *
     * Three lock-versioned methods still, so this is three writes chained on each other's echo —
     * each one carries the `lockVersion` the previous one returned. **A later write can fail with
     * the earlier ones already applied**, which is the price of one button: the step that failed
     * opens and says so, its section stays dirty, and pressing Save again re-sends only what is
     * still unsaved. Sections that have nothing to write are skipped, so a second press is not a
     * second write of the same rows.
     */
    const finish = () => {
        if (detailsBlocked || currency === null) return;

        void (async () => {
            let stage: ZoneStep = 'zone';
            let saved: DeliveryZoneAdmin | undefined;
            try {
                let record = data;

                if (isCreating) {
                    record = await create.mutateAsync({
                        name: details.name,
                        currency,
                        deliveryFeeMinor: moneyInputValue(details.deliveryFee, currency),
                        minimumOrderMinor: moneyInputValue(details.minimumOrder, currency),
                        estimatedMinutes: details.estimatedMinutes,
                    });
                    settle({ details: false });
                } else if (record !== undefined && detailsDirty) {
                    record = await update.mutateAsync({
                        zoneId: record.id,
                        request: {
                            lockVersion: record.meta.lockVersion,
                            name: details.name,
                            deliveryFeeMinor: moneyInputValue(details.deliveryFee, currency),
                            minimumOrderMinor: moneyInputValue(details.minimumOrder, currency),
                            estimatedMinutes: details.estimatedMinutes,
                        },
                    });
                    settle({ details: false });
                }

                if (record === undefined) return;

                if (areasDirty) {
                    stage = 'areas';
                    record = await saveAreasMutation.mutateAsync({
                        zoneId: record.id,
                        request: {
                            lockVersion: record.meta.lockVersion,
                            serviceAreaIds: areas,
                        },
                    });
                    setAreas(zoneAreaIds(record));
                    settle({ areas: false });
                }

                // A new zone always writes its pre-ticked set: the server creates it with none.
                if (windowsDirty || (isCreating && windowIds.length > 0)) {
                    stage = 'windows';
                    record = await saveWindowsMutation.mutateAsync({
                        zoneId: record.id,
                        request: { lockVersion: record.meta.lockVersion, windowIds },
                    });
                    setWindowIds(record.windowIds);
                    settle({ windows: false });
                }
                saved = record;
            } catch (error) {
                showRefusal(stage, error);
                return;
            }
            if (saved === undefined) return;

            toast.show({
                testID: isCreating ? 'kitchen-zone-created-toast' : 'kitchen-zone-saved-toast',
                tone: 'success',
                message: isCreating
                    ? t('kitchen:zones.createdToast', {
                          name: displayName(saved.name, locale).value,
                      })
                    : t('kitchen:editor.savedToast'),
            });
            // Back to the list the reader came from, on the filter and page they left it at.
            back.leave();
        })();
    };

    /** Marks the form attempted and opens the first thing that stops it. `false` when nothing does. */
    const showFirstIssue = (): boolean => {
        setAttempted(true);
        const first = issues[0];
        if (first === undefined) return false;
        goTo(first.step, first.fieldId);
        nudgeTray();
        return true;
    };

    /*
     * Save the zone is pressable over an incomplete form, from any step. The press marks the form
     * attempted and takes the reader to the first thing that stops it — every client check is on
     * Details — and only a clean form reaches `finish`.
     */
    const attemptSave = () => {
        if (!canManage) return;
        if (!showFirstIssue()) finish();
    };

    const saving =
        create.isPending ||
        update.isPending ||
        saveAreasMutation.isPending ||
        saveWindowsMutation.isPending;

    /* ── loading, refusal and not-found ──────────────────────────────────────────────────────── */

    if (!isCreating && parsed === null) {
        return (
            <Stack space="lg" testID="kitchen-zone-editor-screen">
                <Callout
                    testID="kitchen-zone-not-found"
                    role="alert"
                    tone="warning"
                    title={t('kitchen:zones.notFoundTitle')}
                    actions={
                        <BackPill
                            testID="kitchen-zone-not-found-back"
                            label={t('kitchen:zones.backToList')}
                            onPress={back.leave}
                        />
                    }
                />
            </Stack>
        );
    }

    if (!isCreating && record.isPending) {
        return (
            <FormSkeleton
                testID="kitchen-zone-editor-loading"
                partTestID="kitchen-zone"
                sections={3}
            />
        );
    }

    const loadFailure = toFailure(record.error);
    if (!isCreating && loadFailure !== null) {
        return (
            <Stack space="lg" testID="kitchen-zone-editor-screen">
                <ErrorState
                    testID="kitchen-zone-load-error"
                    failure={loadFailure}
                    title={t('kitchen:zones.loadErrorTitle')}
                    onRetry={() => {
                        void record.refetch();
                    }}
                    retrying={record.isFetching}
                />
            </Stack>
        );
    }

    const saveFailure = toFailure(update.error ?? create.error);
    // What the server refused, put on the fields it named (BUG-06). All of them are on step one.
    const server = serverFieldErrors(saveFailure, serverTargets);
    // The chip opens step one first: Save is pressed from whichever step the reader is on.
    const serverItems = server.items.map((item) => ({
        ...item,
        onPress: () => {
            form.goTo('zone');
            item.onPress();
        },
    }));
    const areasFailure = toFailure(saveAreasMutation.error);
    const windowsFailure = toFailure(saveWindowsMutation.error);
    // Neither picker has a field of its own to mark, so a refusal's own words go on its card.
    const areasServer = serverFieldErrors(areasFailure);
    const windowsServer = serverFieldErrors(windowsFailure);
    const gazetteerFailure = toFailure(gazetteer.error);
    const isRetired = data?.meta.status === 'retired';

    const status = data?.meta.status ?? 'draft';
    /*
     * The red pill on each step: what is wrong on it, from the form's own checks and the server's.
     * A refused area or window set has no field to mark, so its card in the tray is the one thing
     * wrong on that step — and the pill is what says which step it is about.
     */
    const refusedOn: Readonly<Record<ZoneStep, number>> = {
        zone: serverItems.length,
        areas: areasFailure === null ? 0 : 1,
        windows: windowsFailure === null ? 0 : 1,
    };
    const stepIssues = (step: ZoneStep) => {
        const count = shownIssues.filter((entry) => entry.step === step).length + refusedOn[step];
        return count === 0
            ? undefined
            : {
                  count,
                  tone: 'danger' as const,
                  label: t('kitchen:forms.toFixCount', { count }),
              };
    };

    const stepItems: readonly TabItem<ZoneStep>[] = [
        {
            value: 'zone',
            label: t('kitchen:zones.sectionDetails'),
            issues: stepIssues('zone'),
            testID: 'kitchen-zone-editor-screen-steps-zone',
        },
        {
            value: 'areas',
            label: t('kitchen:zones.sectionAreas'),
            count: areas.length,
            issues: stepIssues('areas'),
            disabled: !stepsUnlocked,
            testID: 'kitchen-zone-editor-screen-steps-areas',
        },
        {
            value: 'windows',
            label: t('kitchen:zones.sectionWindows'),
            count: windowIds.length,
            issues: stepIssues('windows'),
            disabled: !stepsUnlocked,
            testID: 'kitchen-zone-editor-screen-steps-windows',
        },
    ];

    /*
     * The page's problems, in its issue tray rather than in callouts over the sections. What stops
     * the save is the opening's (`RecordFormOpening` registers it); each refused write keeps the
     * server's own words under its title, and Fix opens the step whose write it was.
     */
    const saveCards: IssueCardItem[] = [
        ...(saveFailure === null || (server.isValidation && server.unplaced === null)
            ? []
            : [
                  {
                      key: 'save-error',
                      tone: 'danger' as const,
                      label: t('kitchen:editor.saveError'),
                      detail: server.unplaced ?? saveFailure.message,
                      testID: 'kitchen-zone-save-error',
                  },
              ]),
        ...(areasFailure === null
            ? []
            : [
                  {
                      key: 'areas-error',
                      tone: 'danger' as const,
                      label: t('kitchen:areas.saveError'),
                      detail: areasServer.unplaced ?? areasFailure.message,
                      action: {
                          onPress: () => {
                              form.goTo('areas');
                              focusSection('kitchen-zone-areas');
                          },
                      },
                      testID: 'kitchen-zone-areas-save-error',
                  },
              ]),
        ...(windowsFailure === null
            ? []
            : [
                  {
                      key: 'windows-error',
                      tone: 'danger' as const,
                      label: t('kitchen:windows.saveError'),
                      detail: windowsServer.unplaced ?? windowsFailure.message,
                      action: {
                          onPress: () => {
                              form.goTo('windows');
                              focusSection('kitchen-zone-windows');
                          },
                      },
                      testID: 'kitchen-zone-windows-save-error',
                  },
              ]),
    ];
    const trayContent: IssueTrayContent = {
        title: t('kitchen:tray.title'),
        testID: 'kitchen-zone-tray',
        placement: 'inline',
        groups: [{ key: 'save', title: t('kitchen:tray.groupSave'), items: saveCards }],
    };

    return (
        <IssueTrayFrame tray={trayContent} controller={issueTray}>
            <Cascade space="md" testID="kitchen-zone-editor-screen">
                <RecordFormOpening<ZoneStep>
                    testID="kitchen-zone-editor-screen"
                    title={title}
                    dirty={guard.isDirty}
                    badges={
                        <Badge
                            variant="caps"
                            testID={
                                isRetired
                                    ? 'kitchen-zone-archived'
                                    : 'kitchen-zone-editor-screen-status'
                            }
                            tone={statusTone(status)}
                            label={t(statusKey(status))}
                        />
                    }
                    actions={
                        <>
                            <Button
                                testID="kitchen-zone-editor-screen-back"
                                variant="secondary"
                                label={t('kitchen:editor.cancel')}
                                onPress={() => {
                                    guard.intercept(back.leave);
                                }}
                            />
                            {isCreating || !canManage || isRetired ? null : (
                                <Button
                                    testID="kitchen-zone-archive"
                                    variant="quiet"
                                    label={t('kitchen:list.archive')}
                                    onPress={() => {
                                        setShowArchive(true);
                                    }}
                                />
                            )}
                        </>
                    }
                    creating={isCreating}
                    save={
                        canManage
                            ? {
                                  testID: 'kitchen-zone-editor-screen-save',
                                  label: t('kitchen:zones.saveZone'),
                                  loading: saving,
                                  disabled: saving,
                                  onPress: attemptSave,
                              }
                            : undefined
                    }
                    errors={{
                        summary: t(
                            serverItems.length === 0 && shownIssues.every((entry) => entry.required)
                                ? 'kitchen:forms.requiredCount'
                                : 'kitchen:forms.toFixCount',
                            { count: shownIssues.length + serverItems.length },
                        ),
                        items: [
                            // No `fieldId`: the field keeps its own message under it, so the problem
                            // is said where it is fixed and not only in this line.
                            ...shownIssues.map((entry) => ({
                                key: entry.key,
                                label: entry.label,
                                onPress: () => {
                                    goTo(entry.step, entry.fieldId);
                                },
                            })),
                            ...serverItems,
                        ],
                    }}
                    steps={{
                        label: t('kitchen:editor.stepsLabel'),
                        value: form.current,
                        onChange: form.goTo,
                        /*
                         * Areas and windows wait for a record that would save: details the server would
                         * refuse are not a state to walk away from. Nothing else gates them — the walk
                         * writes at the end, so both are editable before the zone exists.
                         */
                        items: stepItems,
                    }}
                />

                {/* ── the record ───────────────────────────────────────────────────────────────── */}
                {form.current !== 'zone' ? null : (
                    <FormSection
                        first
                        variant="panel"
                        testID="kitchen-zone-details"
                        title={t('kitchen:zones.sectionDetails')}
                    >
                        {/*
                         * The design's 280px tracks. The name pair takes two of them, so the Arabic
                         * name sits beside the English one rather than under it.
                         */}
                        <FormGrid testID="kitchen-zone-details-grid">
                            <BilingualField
                                span={2}
                                layout="row"
                                testID="kitchen-zone-name"
                                fieldLabel={t('kitchen:fields.name')}
                                placeholder={{
                                    en: t('kitchen:fields.zoneNamePlaceholderEn'),
                                    ar: t('kitchen:fields.zoneNamePlaceholderAr'),
                                }}
                                value={details.name}
                                requiredEnglish
                                {...(shows('name')
                                    ? { englishError: t('kitchen:forms.required') }
                                    : server.errorFor('name_en') === undefined
                                      ? {}
                                      : { englishError: server.errorFor('name_en') })}
                                {...(server.errorFor('name_ar') === undefined
                                    ? {}
                                    : { arabicError: server.errorFor('name_ar') })}
                                onChange={(next) => {
                                    markDirty(() => {
                                        setDetails({ ...details, name: next });
                                        setDetailsDirty(true);
                                    });
                                }}
                            />

                            {isCreating ? (
                                <Select
                                    testID="kitchen-zone-currency-select"
                                    id="kitchen-zone-currency-select"
                                    label={t('kitchen:zones.currencyLabel')}
                                    searchable
                                    required
                                    {...(shows('currency')
                                        ? { error: t('kitchen:forms.required') }
                                        : {})}
                                    {...server.flag('currency_code')}
                                    value={currency}
                                    options={CURRENCY_CODES.map((code) => ({
                                        value: code,
                                        label: code,
                                    }))}
                                    onChange={(next) => {
                                        markDirty(() => {
                                            setChosenCurrency(next);
                                            setDetailsDirty(true);
                                        });
                                    }}
                                />
                            ) : (
                                <ReadOnlyCell
                                    testID="kitchen-zone-currency"
                                    label={t('kitchen:zones.currencyLabel')}
                                >
                                    <Text testID="kitchen-zone-currency-value" variant="caption">
                                        {currency ?? t('kitchen:common.notRecorded')}
                                    </Text>
                                </ReadOnlyCell>
                            )}

                            <TextInputField
                                testID="kitchen-zone-estimated"
                                id="kitchen-zone-estimated"
                                label={t('kitchen:zones.estimatedLabel')}
                                placeholder={t('kitchen:zones.estimatedPlaceholder')}
                                size="sm"
                                value={
                                    details.estimatedMinutes === null
                                        ? ''
                                        : String(details.estimatedMinutes)
                                }
                                inputMode="numeric"
                                autoCorrect={false}
                                disabled={!canManage}
                                {...server.flag('estimated_minutes')}
                                onChangeText={(next) => {
                                    // Empty is "not advertised" (null), never zero minutes.
                                    const digits = next.replace(/[^0-9]/gu, '');
                                    markDirty(() => {
                                        setDetails({
                                            ...details,
                                            estimatedMinutes: digits === '' ? null : Number(digits),
                                        });
                                        setDetailsDirty(true);
                                    });
                                }}
                            />

                            <TextInputField
                                testID="kitchen-zone-fee"
                                id="kitchen-zone-fee"
                                label={t('kitchen:zones.feeLabel', {
                                    currency: currency ?? t('kitchen:common.notRecorded'),
                                })}
                                placeholder={t('kitchen:zones.feePlaceholder')}
                                size="sm"
                                value={details.deliveryFee}
                                inputMode="decimal"
                                autoCorrect={false}
                                disabled={!canManage}
                                {...(feeState === 'invalid'
                                    ? { error: t('kitchen:zones.amountInvalid') }
                                    : {})}
                                {...server.flag('delivery_fee_minor')}
                                onChangeText={(next) => {
                                    markDirty(() => {
                                        setDetails({ ...details, deliveryFee: next });
                                        setDetailsDirty(true);
                                    });
                                }}
                            />
                            <TextInputField
                                testID="kitchen-zone-minimum"
                                id="kitchen-zone-minimum"
                                label={t('kitchen:zones.minimumLabel', {
                                    currency: currency ?? t('kitchen:common.notRecorded'),
                                })}
                                placeholder={t('kitchen:zones.minimumPlaceholder')}
                                size="sm"
                                value={details.minimumOrder}
                                inputMode="decimal"
                                autoCorrect={false}
                                disabled={!canManage}
                                {...(minimumState === 'invalid'
                                    ? { error: t('kitchen:zones.amountInvalid') }
                                    : {})}
                                {...server.flag('minimum_order_minor')}
                                onChangeText={(next) => {
                                    markDirty(() => {
                                        setDetails({ ...details, minimumOrder: next });
                                        setDetailsDirty(true);
                                    });
                                }}
                            />

                            {/*
                             * Named from the session's own branches where it knows them; an identifier
                             * this membership cannot name is shown as itself rather than dropped.
                             */}
                            <ReadOnlyCell
                                testID="kitchen-zone-branches"
                                label={t('kitchen:zones.branchesLabel')}
                            >
                                {branchNames.length === 0 ? (
                                    <Text
                                        testID="kitchen-zone-branch-count"
                                        variant="caption"
                                        tone="secondary"
                                    >
                                        {t('kitchen:zones.noBranches')}
                                    </Text>
                                ) : (
                                    <TagRow
                                        testID="kitchen-zone-branch-tags"
                                        items={branchNames.map((branch) => ({
                                            key: branch.id,
                                            label: branch.name,
                                        }))}
                                    />
                                )}
                            </ReadOnlyCell>
                        </FormGrid>
                    </FormSection>
                )}

                {/* ── areas ────────────────────────────────────────────────────────────────────── */}
                {form.current !== 'areas' ? null : (
                    <FormSection
                        first
                        variant="panel"
                        testID="kitchen-zone-areas"
                        nativeID="kitchen-zone-areas"
                        title={t('kitchen:zones.sectionAreas')}
                    >
                        <Stack space="md">
                            {gazetteer.isPending ? (
                                <Skeleton
                                    testID="kitchen-zone-areas-loading"
                                    heightClassName="h-24"
                                />
                            ) : gazetteerFailure !== null ? (
                                <ErrorState
                                    testID="kitchen-zone-areas-error"
                                    failure={gazetteerFailure}
                                    onRetry={() => {
                                        void gazetteer.refetch();
                                    }}
                                    retrying={gazetteer.isFetching}
                                />
                            ) : (
                                <ServiceAreaPicker
                                    testID="kitchen-zone-area-picker"
                                    gazetteer={gazetteer.data?.areas ?? []}
                                    selected={areas}
                                    canManage={canManage}
                                    locale={locale}
                                    truncated={gazetteer.data?.truncated ?? false}
                                    onChange={(next) => {
                                        markDirty(() => {
                                            setAreas(next);
                                            setAreasDirty(true);
                                        });
                                    }}
                                />
                            )}
                        </Stack>
                    </FormSection>
                )}

                {/* ── delivery windows ─────────────────────────────────────────────────────────── */}
                {form.current !== 'windows' ? null : (
                    <FormSection
                        first
                        variant="panel"
                        testID="kitchen-zone-windows"
                        nativeID="kitchen-zone-windows"
                        title={t('kitchen:zones.sectionWindows')}
                    >
                        <Stack space="md">
                            <ZoneWindowAssignment
                                windows={kitchenWindows}
                                selected={windowIds}
                                canManage={canManage}
                                onManage={() => {
                                    guard.intercept(() => {
                                        router.push(
                                            withReturnTo(
                                                '/kitchen/delivery-windows',
                                                here,
                                            ) as never,
                                        );
                                    });
                                }}
                                onChange={(next) => {
                                    markDirty(() => {
                                        setWindowIds(next);
                                        setWindowsDirty(true);
                                    });
                                }}
                            />
                        </Stack>
                    </FormSection>
                )}

                <StepNav
                    testID="kitchen-zone-nav"
                    trackTestID="kitchen-zone-editor-screen-tabs"
                    items={stepItems}
                    value={form.current}
                    onChange={form.goTo}
                    next={
                        // Areas and windows wait for details that would save, so Next says what is missing.
                        form.current === 'zone' && !stepsUnlocked
                            ? { onPress: showFirstIssue }
                            : undefined
                    }
                />

                {/* ── archive ──────────────────────────────────────────────────────────────────── */}
                <Dialog
                    look="card"
                    testID="kitchen-zone-archive-dialog"
                    open={showArchive}
                    onClose={() => {
                        setShowArchive(false);
                    }}
                    title={t('kitchen:zones.archiveTitle')}
                    description={t('kitchen:zones.archiveBody')}
                    actions={
                        <>
                            <Button
                                testID="kitchen-zone-archive-cancel"
                                variant="quiet"
                                label={t('kitchen:common.cancel')}
                                onPress={() => {
                                    setShowArchive(false);
                                }}
                            />
                            <Button
                                testID="kitchen-zone-archive-confirm"
                                variant="danger"
                                label={t('kitchen:zones.archiveConfirm')}
                                loading={archive.isPending}
                                onPress={() => {
                                    if (data === undefined) return;
                                    archive.mutate(
                                        {
                                            zoneId: data.id,
                                            request: { lockVersion: data.meta.lockVersion },
                                        },
                                        {
                                            onSuccess: () => {
                                                setShowArchive(false);
                                                toast.show({
                                                    testID: 'kitchen-zone-archived-toast',
                                                    tone: 'success',
                                                    message: t('kitchen:zones.archivedToast', {
                                                        name: displayName(data.name, locale).value,
                                                    }),
                                                });
                                            },
                                            onError: (error) => {
                                                setShowArchive(false);
                                                concurrency.capture(error);
                                            },
                                        },
                                    );
                                }}
                            />
                        </>
                    }
                >
                    {/*
                     * What archiving actually costs, counted from the record rather than described in
                     * the abstract. A zone is only projected onto a branch while it is published, so
                     * retiring one takes it off every branch that serves it — which is the consequence
                     * a person needs before they agree, not afterwards.
                     */}
                    <Stack space="xs">
                        <Text testID="kitchen-zone-archive-consequence">
                            {t('kitchen:zones.archiveConsequence')}
                        </Text>
                        {data === undefined ? null : (
                            <Stack space="none">
                                <Text testID="kitchen-zone-archive-branches" variant="caption">
                                    {t('kitchen:zones.archiveBranchCount', {
                                        count: data.branchIds.length,
                                    })}
                                </Text>
                                <Text testID="kitchen-zone-archive-areas" variant="caption">
                                    {t('kitchen:zones.archiveAreaCount', {
                                        count: data.areas.length,
                                    })}
                                </Text>
                                <Text testID="kitchen-zone-archive-windows" variant="caption">
                                    {t('kitchen:zones.archiveWindowCount', {
                                        count: data.windowIds.length,
                                    })}
                                </Text>
                            </Stack>
                        )}
                    </Stack>
                </Dialog>

                <EditorGuardDialogs
                    testID="kitchen-zone-editor-screen"
                    guard={guard}
                    concurrency={concurrency}
                />
            </Cascade>
        </IssueTrayFrame>
    );
}

/**
 * The zone's windows step: every kitchen window, each ticked when this zone offers it. Names, days
 * and hours are read-only here — they belong to the kitchen and are edited on their own page.
 */
function ZoneWindowAssignment({
    windows,
    selected,
    canManage,
    onChange,
    onManage,
}: {
    readonly windows: ReturnType<typeof useDeliveryWindowsQuery>;
    readonly selected: readonly DeliveryWindowId[];
    readonly canManage: boolean;
    readonly onChange: (next: readonly DeliveryWindowId[]) => void;
    readonly onManage: () => void;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const failure = toFailure(windows.error);
    const chosen = new Set(selected.map(String));

    if (windows.isPending) {
        return <Skeleton testID="kitchen-zone-windows-loading" heightClassName="h-24" />;
    }
    if (failure !== null) {
        return (
            <ErrorState
                testID="kitchen-zone-windows-error"
                failure={failure}
                onRetry={() => {
                    void windows.refetch();
                }}
                retrying={windows.isFetching}
            />
        );
    }

    // An archived window is in no zone and cannot be put back in one, so it is not offered here.
    const all = (windows.data ?? []).filter((window) => window.archivedAt === null);
    const days = (weekdays: readonly number[]): string => {
        const normalised = normaliseWeekdays(weekdays);
        return normalised.length === ISO_WEEKDAYS.length
            ? t('kitchen:zoneWindows.everyDay')
            : normalised.map((day) => t(weekdayKey(day))).join(t('kitchen:common.listSeparator'));
    };

    return (
        <Stack space="sm">
            {all.length === 0 ? (
                <Text testID="kitchen-zone-windows-none" tone="secondary">
                    {t('kitchen:zoneWindows.none')}
                </Text>
            ) : (
                <View
                    role="group"
                    aria-label={t('kitchen:zoneWindows.groupLabel')}
                    className="flex-col border-t border-stroke"
                >
                    {all.map((window) => {
                        const testID = `kitchen-zone-window-${String(window.id)}`;
                        return (
                            <View
                                key={String(window.id)}
                                className="min-h-control-sm flex-row items-center gap-tight border-b border-stroke-subtle px-tight py-1"
                            >
                                <Checkbox
                                    testID={testID}
                                    id={testID}
                                    className="min-w-0 flex-1"
                                    label={displayName(window.label, locale).value}
                                    description={`${days(window.weekdays)} · ${window.startsAt}–${window.endsAt}`}
                                    checked={chosen.has(String(window.id))}
                                    disabled={!canManage}
                                    onChange={(checked) => {
                                        // Rebuilt in the kitchen's display order, not toggle order.
                                        onChange(
                                            all
                                                .filter((candidate) =>
                                                    candidate.id === window.id
                                                        ? checked
                                                        : chosen.has(String(candidate.id)),
                                                )
                                                .map((candidate) => candidate.id),
                                        );
                                    }}
                                />
                                {window.isActive ? null : (
                                    <Badge
                                        testID={`${testID}-inactive`}
                                        tone="neutral"
                                        label={t('kitchen:zoneWindows.inactiveBadge')}
                                    />
                                )}
                            </View>
                        );
                    })}
                </View>
            )}
            <View className="flex-row">
                <Button
                    testID="kitchen-zone-windows-manage"
                    size="sm"
                    variant="secondary"
                    label={t('kitchen:zoneWindows.manage')}
                    onPress={onManage}
                />
            </View>
        </Stack>
    );
}
