import type { LocalisedText, SuppliedItem, SupplierDetail } from '@healthy360/api-client/contracts';
import {
    Badge,
    BilingualField,
    Button,
    Callout,
    Cascade,
    DataTable,
    Dialog,
    ErrorState,
    FailureToast,
    FormGrid,
    FormSection,
    FormSkeleton,
    Icon,
    Inline,
    RowMenu,
    Select,
    Stack,
    StepNav,
    Text,
    TextInputField,
    useFormSteps,
    useToast,
} from '@healthy360/design-system';
import type { DataListColumn, TabItem } from '@healthy360/design-system';
import { StockItemId, SupplierId } from '@healthy360/domain-types';
import { useFormatter, useLocale } from '@healthy360/i18n';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Gate, useCan } from '../../../access/gate.tsx';
import { toFailure } from '../../../data/hooks.ts';
import {
    useArchiveSupplierMutation,
    useCreateSupplierMutation,
    useDeleteSupplierLinkMutation,
    useReplaceSupplierContactsMutation,
    useRestoreSupplierMutation,
    useStockItemsQuery,
    useSupplierQuery,
    useUpdateSupplierMutation,
    useUpsertSupplierLinkMutation,
} from '../../../data/kitchen-ops-hooks.ts';
import { useCurrentHref, useReturnTo } from '../../../navigation/use-return-to.ts';
import {
    INVENTORY_MANAGE_PERMISSION,
    INVENTORY_VIEW_COSTS_PERMISSION,
    INVENTORY_VIEW_PERMISSION,
} from '../entity-registry.ts';
import { displayName, unitCodeLabel } from '../format.ts';
import { returnCrumbLabel } from '../came-from.ts';
import { useKitchenTrailLeaf } from '../kitchen-ops-shell.tsx';
import { focusField } from '../field-focus.ts';
import { EditorGuardDialogs, RecordFormOpening } from '../record-form-opening.tsx';
import { suppliedItemRowTestId, supplierContactRowTestId } from '../ops-format.ts';
import { serverFieldErrors } from '../server-field-errors.ts';
import type { ServerFieldTarget } from '../server-field-errors.ts';
import {
    SupplierContactRows,
    emptySupplierContact,
    supplierContactDraft,
    supplierContactInputs,
    supplierContactsWellFormed,
} from '../supplier-contact-editor.tsx';
import type {
    SupplierContactDraft,
    SupplierContactWireField,
} from '../supplier-contact-editor.tsx';
import { useUnsavedGuard } from '../use-unsaved-guard.ts';

import { withReturnTo } from '../../../navigation/return-to.ts';
/**
 * `/kitchen/suppliers/{supplier}` and `/kitchen/suppliers/new` — the supplier record (SUP1).
 *
 * ## Two section-level saves, not one page save
 *
 * The record and the contact set are written by two different endpoints, and the screen says so:
 * the frame's Save writes the details, and Contacts carries its own **Save contacts**. That is the
 * plan's rule (§3.2) rather than a layout preference — the contact endpoint is a *set-replace*, so a
 * page-level save that fired it alongside every details edit would delete a contact card the person
 * was halfway through adding. Each section tracks its own dirty flag and the frame's unsaved guard
 * is the union of them, so leaving with either half unsaved still prompts.
 *
 * ## Why no lock version, and so no conflict dialog
 *
 * A supplier carries no `updatedAt`, no `updatedByName`, no status and no lock version. `EditorFrame`
 * renders a `draft` status badge and the words "never saved" for a null meta — on a supplier the
 * kitchen has bought from for two years, that would be a false Draft badge on a live record.
 *
 * ## Archived is read-only, and stays visible
 *
 * An archived supplier is not hidden: a receipt posted last month names it, and the screen
 * explaining that receipt needs the record. So the page renders in full, every field is locked, and
 * the only write offered is **Restore**. Editing an archived record and discovering on save that it
 * was refused would be worse than not offering the edit.
 *
 * ## The third section writes immediately, and that is deliberate
 *
 * Supplied items (SUP2) is a card like the other two, but it has **no Save button**. The other two
 * sections edit a document — a record, a contact set — where a half-typed state is meaningful and
 * a save is the moment it becomes true. A link is not a document: it is one fact about a pair, its
 * endpoint is an idempotent upsert, and there is nothing to be half-way through. So each action
 * writes as it is pressed and the section carries no dirty flag, which is also why the frame's
 * unsaved guard stays the union of the *other two* rather than growing a third member.
 *
 * ## Three price states, kept three
 *
 * **Hidden**, **not bought here yet** and an actual price are three different facts and the table
 * renders three different cells. Collapsing the first two would tell somebody without the cost
 * permission that a supplier they buy from weekly has never sold them anything.
 */

export interface SupplierDetailScreenProps {
    /** The route parameter. `undefined` or `'new'` opens the create form. */
    readonly supplier?: string | undefined;
    /**
     * `?returnTo=` — the page that sent the reader here (the list, on this record's view), as
     * written. Cancel and the trail's crumb above the record go back to it.
     */
    readonly returnTo?: string | undefined;
    /** `?step=` — the step to open on: a new supplier's Save and next lands on Named contacts. */
    readonly step?: string | undefined;
}

export function SupplierDetailScreen({ supplier, returnTo, step }: SupplierDetailScreenProps) {
    return (
        <Gate
            area="kitchen"
            requirement={{ allOf: [INVENTORY_VIEW_PERMISSION] }}
            testID="kitchen-supplier"
        >
            <SupplierDetailEditor supplier={supplier} returnTo={returnTo} step={step} />
        </Gate>
    );
}

interface DetailsDraft {
    readonly name: LocalisedText;
    readonly code: string;
    readonly contactEmail: string;
    readonly contactPhone: string;
    readonly address: string;
    readonly paymentTerms: string;
    readonly leadTimeDays: string;
    readonly paymentDueDays: string;
    readonly notes: string;
}

type SupplierStep = 'details' | 'contacts' | 'items';

const SUPPLIER_STEPS: readonly SupplierStep[] = ['details', 'contacts', 'items'];

/**
 * A supplier being created has nowhere to write contacts or supplied items yet, so the new form is
 * Details alone — one step, which draws no progress row and saves with the frame's own Save.
 */
const SUPPLIER_CREATE_STEPS: readonly SupplierStep[] = ['details'];

/** A contact card's fields: wire name, the card's testID suffix, and the field's label key. */
const CONTACT_FIELDS = [
    ['name', 'name', 'kitchen:ops.suppliers.fieldContactName'],
    ['role_title', 'role', 'kitchen:ops.suppliers.fieldContactRole'],
    ['email', 'email', 'kitchen:ops.suppliers.fieldContactEmail'],
    ['phone', 'phone', 'kitchen:ops.suppliers.fieldContactPhone'],
    ['whatsapp_phone', 'whatsapp', 'kitchen:ops.suppliers.fieldContactWhatsapp'],
] as const satisfies readonly (readonly [SupplierContactWireField, string, string])[];

/**
 * What you buy here's tracks: the item takes the row's slack; the reference, the price and the
 * `⋯` keep their widths.
 */
const SUPPLIED_ITEM_TRACK = 240;
const SUPPLIED_REF_TRACK = 200;
const SUPPLIED_PRICE_TRACK = 240;
const SUPPLIED_MENU_TRACK = 48;

/** A stable empty set, so the memo below does not recompute on every render of a loading page. */
const EMPTY_SUPPLIED_ITEMS: readonly SuppliedItem[] = [];

const EMPTY_DETAILS: DetailsDraft = {
    name: { en: '', ar: '' },
    code: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    paymentTerms: '',
    leadTimeDays: '',
    paymentDueDays: '',
    notes: '',
};

function detailsFrom(record: SupplierDetail): DetailsDraft {
    return {
        name: record.name,
        code: record.code,
        contactEmail: record.contactEmail ?? '',
        contactPhone: record.contactPhone ?? '',
        address: record.address ?? '',
        paymentTerms: record.paymentTerms ?? '',
        leadTimeDays: record.leadTimeDays === null ? '' : String(record.leadTimeDays),
        paymentDueDays: String(record.paymentDueDays ?? ''),
        notes: record.notes ?? '',
    };
}

function blankToNull(value: string): string | null {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
}

/**
 * The lead time as the wire wants it, or `undefined` when it cannot be read as one.
 *
 * A plain `TextInputField` with a numeric keyboard rather than a `NumberStepper`: the stepper's
 * `clampToStep` rounds what it is given, and a lead time typed as `10` becoming something else on
 * blur is the kind of silent correction a purchasing screen must not do. Anything unparseable is
 * `undefined`, which the caller turns into a validation refusal rather than a `null` that would
 * quietly clear a value the person meant to keep.
 */
function parseLeadTime(value: string): number | null | undefined {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    if (!/^\d+$/.test(trimmed)) return undefined;
    const parsed = Number(trimmed);
    return parsed > 365 ? undefined : parsed;
}

function SupplierDetailEditor({ supplier, returnTo, step }: SupplierDetailScreenProps) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const formatter = useFormatter();
    const router = useRouter();
    const here = useCurrentHref();
    const toast = useToast();
    const canManage = useCan(INVENTORY_MANAGE_PERMISSION);
    const canViewCosts = useCan(INVENTORY_VIEW_COSTS_PERMISSION);
    // Cancel and the not-found link step back to wherever the reader came from — the supplier list
    // as they left it — and only open a fresh list when there is no history to return to.
    const back = useReturnTo(returnTo, '/kitchen/suppliers');

    const isCreating = supplier === undefined || supplier === 'new';
    const parsed = isCreating ? null : SupplierId.safeParse(supplier);

    const record = useSupplierQuery(parsed);
    const create = useCreateSupplierMutation();
    const update = useUpdateSupplierMutation();
    const archive = useArchiveSupplierMutation();
    const restore = useRestoreSupplierMutation();
    const saveContacts = useReplaceSupplierContactsMutation();
    const linkItem = useUpsertSupplierLinkMutation();
    const unlinkItem = useDeleteSupplierLinkMutation();

    const guard = useUnsavedGuard({ message: t('kitchen:unsaved.browserPrompt') });
    const form = useFormSteps(isCreating ? SUPPLIER_CREATE_STEPS : SUPPLIER_STEPS, {
        initial: isCreating ? undefined : SUPPLIER_STEPS.find((key) => key === step),
    });

    // The page draws no heading, so the top bar's trail is where the supplier is named. Opened as
    // a detour, the crumb above it is the page it came from.
    useKitchenTrailLeaf(
        isCreating
            ? t('kitchen:ops.suppliers.createTitle')
            : record.data === undefined
              ? null
              : displayName(record.data.name, locale).value,
        back.returnTo === null
            ? undefined
            : () => {
                  guard.intercept(back.leave);
              },
        back.returnTo === null ? undefined : returnCrumbLabel(back.returnTo, t),
    );

    const [details, setDetails] = useState<DetailsDraft>(EMPTY_DETAILS);
    const [detailsKey, setDetailsKey] = useState<string | null>(null);
    const [detailsDirty, setDetailsDirty] = useState(false);

    const [contacts, setContacts] = useState<readonly SupplierContactDraft[]>([]);
    const [contactsKey, setContactsKey] = useState<string | null>(null);
    const [contactsDirty, setContactsDirty] = useState(false);
    const [ordinal, setOrdinal] = useState(1);

    const [showArchive, setShowArchive] = useState(false);
    /** Whether Save has been pressed — what lets an empty required field call itself out. */
    const [attempted, setAttempted] = useState(false);

    // The supplied-items section (SUP2). No dirty flag and no draft of the set: every action is
    // its own idempotent write, so the only local state is what the picker and the two dialogs
    // are holding right now.
    const [pickedItem, setPickedItem] = useState<string | null>(null);
    const [pickedRef, setPickedRef] = useState('');
    const [unlinking, setUnlinking] = useState<SuppliedItem | null>(null);
    const [editingRef, setEditingRef] = useState<SuppliedItem | null>(null);
    const [refDraft, setRefDraft] = useState('');

    const data = record.data;
    // No lock version to key on, so the identifier plus the archive timestamp is what changes when
    // the server hands back a different record — enough to reseed the form after an archive or a
    // restore without stamping over an edit in progress.
    const serverKey = data === undefined ? null : `${String(data.id)}:${data.archivedAt ?? ''}`;

    // Adjusting state during render is React's sanctioned answer to "derive from new props": an
    // effect would render one frame with the previous record's values still in the form.
    if (data !== undefined && serverKey !== detailsKey && !detailsDirty) {
        setDetailsKey(serverKey);
        setDetails(detailsFrom(data));
    }
    if (data !== undefined && serverKey !== contactsKey && !contactsDirty) {
        setContactsKey(serverKey);
        setContacts(data.contacts.map(supplierContactDraft));
    }

    const isArchived = data?.archivedAt != null;
    const editable = canManage && !isArchived;

    const suppliedItems = data?.suppliedItems ?? EMPTY_SUPPLIED_ITEMS;

    // The picker only exists for somebody who can write links, so the whole shelf list is only
    // fetched for them — a read-only visitor to a supplier page has no use for two hundred rows.
    const stockItems = useStockItemsQuery(editable && !isCreating);

    const linkableItems = useMemo(() => {
        const linked = new Set(
            suppliedItems.map((row) => (row.stockItem === null ? '' : String(row.stockItem.id))),
        );
        // Server order preserved — stocked first, then ever-moved, then by name (INV2.0). `filter`
        // keeps it, and nothing here re-sorts: the ranking is what makes a long list usable.
        return (stockItems.data ?? []).filter((item) => !linked.has(String(item.id)));
    }, [stockItems.data, suppliedItems]);

    const takeKey = (): string => {
        const key = `new-${String(ordinal)}`;
        setOrdinal(ordinal + 1);
        return key;
    };

    const settle = (next: { readonly details?: boolean; readonly contacts?: boolean }) => {
        const after = {
            details: next.details ?? detailsDirty,
            contacts: next.contacts ?? contactsDirty,
        };
        setDetailsDirty(after.details);
        setContactsDirty(after.contacts);
        if (!after.details && !after.contacts) guard.markClean();
    };

    const editDetails = (next: DetailsDraft) => {
        setDetails(next);
        setDetailsDirty(true);
        guard.markDirty();
    };

    const editContacts = (next: readonly SupplierContactDraft[]) => {
        setContacts(next);
        setContactsDirty(true);
        guard.markDirty();
    };

    const leadTime = parseLeadTime(details.leadTimeDays);
    const dueDays = parseLeadTime(details.paymentDueDays);
    const nameMissing = details.name.en.trim() === '';
    const detailsBlocked = nameMissing || leadTime === undefined || dueDays === undefined;

    /*
     * What the server may refuse on the record, in the order the Details step draws the fields —
     * so the first one refused is the first one the reader meets.
     */
    const serverTargets: Readonly<Record<string, ServerFieldTarget>> = {
        code: { label: t('kitchen:ops.suppliers.fieldCode'), fieldId: 'kitchen-supplier-code' },
        name_en: {
            label: t('kitchen:bilingual.englishShort', {
                field: t('kitchen:ops.suppliers.fieldName'),
            }),
            fieldId: 'kitchen-supplier-name-en',
        },
        name_ar: {
            label: t('kitchen:bilingual.arabicShort', {
                field: t('kitchen:ops.suppliers.fieldName'),
            }),
            fieldId: 'kitchen-supplier-name-ar',
        },
        contact_email: {
            label: t('kitchen:ops.suppliers.fieldEmail'),
            fieldId: 'kitchen-supplier-email',
        },
        contact_phone: {
            label: t('kitchen:ops.suppliers.fieldPhone'),
            fieldId: 'kitchen-supplier-phone',
        },
        payment_terms: {
            label: t('kitchen:ops.suppliers.fieldPaymentTerms'),
            fieldId: 'kitchen-supplier-payment-terms',
        },
        lead_time_days: {
            label: t('kitchen:ops.suppliers.fieldLeadTime'),
            fieldId: 'kitchen-supplier-lead-time',
        },
        payment_due_days: {
            label: t('kitchen:ops.suppliers.fieldPaymentDueDays'),
            fieldId: 'kitchen-supplier-payment-due-days',
        },
        address: {
            label: t('kitchen:ops.suppliers.fieldAddress'),
            fieldId: 'kitchen-supplier-address',
        },
        notes: {
            label: t('kitchen:ops.suppliers.fieldNotes'),
            fieldId: 'kitchen-supplier-notes',
        },
    };

    /** Row paths name a card by its position in the set that was sent, which is the order drawn. */
    const contactTargetsFor = (
        drafts: readonly SupplierContactDraft[],
    ): Readonly<Record<string, ServerFieldTarget>> =>
        Object.fromEntries(
            drafts.flatMap((draft, index) =>
                CONTACT_FIELDS.map(
                    ([field, suffix, labelKey]): readonly [string, ServerFieldTarget] => [
                        `contacts.${String(index)}.${field}`,
                        {
                            label: t(labelKey),
                            fieldId: `${supplierContactRowTestId(draft.key)}-${suffix}`,
                        },
                    ],
                ),
            ),
        );

    /**
     * Where a refused save takes the reader: the step the save belongs to, with the first field the
     * server named focused. A refusal that names no field is that step's callout.
     */
    const showRefusal = (
        step: SupplierStep,
        targets: Readonly<Record<string, ServerFieldTarget>>,
        error: unknown,
    ) => {
        const refused = serverFieldErrors(toFailure(error), targets);
        const first = Object.entries(targets).find(
            ([field]) => refused.errorFor(field) !== undefined,
        )?.[1];
        form.goTo(step);
        if (first !== undefined) focusField(first.fieldId);
    };

    /** `then` is the step the new supplier's own page opens on — what Save and next asks for. */
    function saveDetails(then?: SupplierStep) {
        if (!editable || detailsBlocked || leadTime === undefined || dueDays === undefined) return;

        const fields = {
            nameEn: details.name.en.trim(),
            nameAr: blankToNull(details.name.ar),
            contactEmail: blankToNull(details.contactEmail),
            contactPhone: blankToNull(details.contactPhone),
            address: blankToNull(details.address),
            paymentTerms: blankToNull(details.paymentTerms),
            leadTimeDays: leadTime,
            paymentDueDays: dueDays,
            notes: blankToNull(details.notes),
        };

        if (isCreating) {
            create.mutate(
                // An omitted code is what asks the server to mint one from the name.
                { ...fields, code: blankToNull(details.code) },
                {
                    onSuccess: (created) => {
                        settle({ details: false });
                        toast.show({
                            testID: 'kitchen-supplier-saved-toast',
                            tone: 'success',
                            message: t('kitchen:ops.suppliers.createdToast'),
                        });
                        router.replace(
                            `/kitchen/suppliers/${String(created.id)}${
                                then === undefined ? '' : `?step=${then}`
                            }` as never,
                        );
                    },
                    onError: (error) => {
                        showRefusal('details', serverTargets, error);
                    },
                },
            );
            return;
        }

        if (parsed === null) return;

        update.mutate(
            // `code` is required on update — the server refuses an empty one — so a cleared box is
            // left alone rather than sent as a blank that would 422.
            {
                supplierId: parsed,
                request: {
                    ...fields,
                    ...(details.code.trim() === '' ? {} : { code: details.code.trim() }),
                },
            },
            {
                onSuccess: () => {
                    settle({ details: false });
                    toast.show({
                        testID: 'kitchen-supplier-saved-toast',
                        tone: 'success',
                        message: t('kitchen:ops.suppliers.savedToast'),
                    });
                },
                onError: (error) => {
                    showRefusal('details', serverTargets, error);
                },
            },
        );
    }

    function submitContacts() {
        if (!editable || parsed === null || !supplierContactsWellFormed(contacts)) return;

        saveContacts.mutate(
            { supplierId: parsed, request: { contacts: supplierContactInputs(contacts) } },
            {
                onSuccess: (saved) => {
                    // Reseeded from the response so freshly created cards pick up their server
                    // identifiers — without it a second save would create duplicates rather than
                    // updating the rows it just wrote.
                    setContacts(saved.map(supplierContactDraft));
                    settle({ contacts: false });
                    toast.show({
                        testID: 'kitchen-supplier-contacts-saved-toast',
                        tone: 'success',
                        message: t('kitchen:ops.suppliers.contactsSavedToast'),
                    });
                },
                onError: (error) => {
                    showRefusal('contacts', contactTargetsFor(contacts), error);
                },
            },
        );
    }

    /* ── supplied items (SUP2) ───────────────────────────────────────────────────────────────── */

    /** One idempotent write. `undefined` fields are left alone by the server, never cleared. */
    function writeLink(
        stockItemId: StockItemId,
        fields: { readonly isPreferred?: boolean; readonly supplierItemRef?: string | null },
        toastMessage: string,
        toastTestID: string,
        onDone?: () => void,
    ) {
        if (parsed === null) return;

        linkItem.mutate(
            { supplierId: parsed, stockItemId, ...fields },
            {
                onSuccess: () => {
                    onDone?.();
                    toast.show({ testID: toastTestID, tone: 'success', message: toastMessage });
                },
            },
        );
    }

    function submitLink() {
        if (!editable || pickedItem === null) return;

        writeLink(
            StockItemId.unsafe(pickedItem),
            { supplierItemRef: blankToNull(pickedRef) },
            t('kitchen:ops.suppliers.linkedToast'),
            'kitchen-supplier-item-linked-toast',
            () => {
                setPickedItem(null);
                setPickedRef('');
            },
        );
    }

    function submitRef() {
        const row = editingRef;
        if (!editable || row === null || row.stockItem === null) return;

        writeLink(
            row.stockItem.id,
            { supplierItemRef: blankToNull(refDraft) },
            t('kitchen:ops.suppliers.refSavedToast'),
            'kitchen-supplier-item-ref-toast',
            () => {
                setEditingRef(null);
                setRefDraft('');
            },
        );
    }

    function submitUnlink() {
        const row = unlinking;
        if (!editable || parsed === null || row === null || row.stockItem === null) return;

        unlinkItem.mutate(
            { supplierId: parsed, stockItemId: row.stockItem.id },
            {
                onSuccess: () => {
                    setUnlinking(null);
                    toast.show({
                        testID: 'kitchen-supplier-item-unlinked-toast',
                        tone: 'success',
                        message: t('kitchen:ops.suppliers.unlinkedToast'),
                    });
                },
            },
        );
    }

    /**
     * The three price states, and why they stay three.
     *
     * `null` means *this supplier has never sold us this at a price*; a present purchase with a
     * null amount means *you may not read the money*. Rendering both as one blank cell would tell
     * somebody without the cost permission that a weekly supplier has never sold them anything.
     * The em dash is reserved for genuinely unknown values and appears in neither case.
     */
    function priceCell(row: SuppliedItem) {
        const testID = suppliedItemRowTestId(String(row.stockItem?.id ?? ''));
        const purchase = row.lastPurchase;

        if (purchase === null) {
            return (
                <Text tone="secondary" testID={`${testID}-never-bought`}>
                    {t('kitchen:ops.suppliers.neverBoughtHere')}
                </Text>
            );
        }

        if (!canViewCosts || purchase.unitPriceAmount === null) {
            return (
                <Stack space="none">
                    <Text tone="secondary" testID={`${testID}-price-hidden`}>
                        {t('kitchen:ops.suppliers.priceHidden')}
                    </Text>
                    <Text variant="caption" tone="secondary">
                        {formatDeliveredOn(purchase.receivedAt)}
                    </Text>
                </Stack>
            );
        }

        return (
            <Stack space="none">
                <Text variant="bodyStrong" testID={`${testID}-price`}>
                    {/*
                     * The currency comes off the wire, never assumed: a kitchen may buy the same
                     * shelf in two currencies, and the unit is what makes 6.90 mean anything.
                     */}
                    {t('kitchen:ops.suppliers.pricePerUnit', {
                        amount: formatter.formatNumber(Number(purchase.unitPriceAmount), {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                        }),
                        currency: purchase.costCurrencyCode ?? '',
                        unit: purchase.unitCode === null ? '' : unitCodeLabel(purchase.unitCode, t),
                    })}
                </Text>
                <Text variant="caption" tone="secondary" testID={`${testID}-price-date`}>
                    {formatDeliveredOn(purchase.receivedAt)}
                </Text>
            </Stack>
        );
    }

    function formatDeliveredOn(receivedAt: string | null): string {
        return receivedAt === null
            ? t('kitchen:ops.suppliers.noPurchaseDate')
            : formatter.formatDate(receivedAt, { dateStyle: 'medium' });
    }

    /*
     * What you buy here, as the canvas draws it (2026-11-15): one table — the item with its code
     * under it and **Preferred** beside its name, their reference, the last price — and the row's
     * three acts behind its `⋯`. Each keeps the id it had as a button, so a suite presses the same
     * act from the menu.
     */
    const suppliedColumns: readonly DataListColumn<SuppliedItem>[] = [
        {
            key: 'item',
            label: t('kitchen:ops.suppliers.columnItem'),
            width: SUPPLIED_ITEM_TRACK,
            priority: 100,
            fill: true,
            render: (row) => {
                const testID = suppliedItemRowTestId(String(row.stockItem?.id ?? ''));
                return (
                    <View className="min-w-0 flex-col py-tight">
                        <Inline space="xs" align="center">
                            <Text variant="bodyStrong" numberOfLines={1} testID={`${testID}-name`}>
                                {row.stockItem?.nameEn ?? ''}
                            </Text>
                            {row.isPreferred ? (
                                <Badge
                                    testID={`${testID}-preferred`}
                                    tone="success"
                                    size="sm"
                                    label={t('kitchen:ops.suppliers.preferredBadge')}
                                />
                            ) : null}
                        </Inline>
                        <Text variant="caption" tone="secondary">
                            {row.stockItem?.code ?? ''}
                        </Text>
                    </View>
                );
            },
        },
        {
            key: 'ref',
            label: t('kitchen:ops.suppliers.columnRef'),
            width: SUPPLIED_REF_TRACK,
            priority: 99,
            grow: false,
            render: (row) => (
                <Text
                    tone={row.supplierItemRef === null ? 'secondary' : 'primary'}
                    testID={`${suppliedItemRowTestId(String(row.stockItem?.id ?? ''))}-ref`}
                >
                    {row.supplierItemRef ?? t('kitchen:ops.suppliers.noItemRef')}
                </Text>
            ),
        },
        {
            key: 'lastPrice',
            label: t('kitchen:ops.suppliers.columnLastPrice'),
            width: SUPPLIED_PRICE_TRACK,
            priority: 98,
            render: (row) => <View className="min-w-0 flex-col py-tight">{priceCell(row)}</View>,
        },
        ...(editable
            ? [
                  {
                      key: 'actions',
                      label: t('kitchen:list.actionHeader'),
                      // The ⋯ needs no visible heading in a 48px track; its name stays for a reader.
                      renderHeader: () => (
                          <View accessibilityLabel={t('kitchen:list.actionHeader')} />
                      ),
                      width: SUPPLIED_MENU_TRACK,
                      priority: 97,
                      grow: false,
                      align: 'end',
                      render: (row: SuppliedItem) => {
                          const testID = suppliedItemRowTestId(String(row.stockItem?.id ?? ''));
                          return (
                              <RowMenu
                                  testID={`${testID}-menu`}
                                  label={t('kitchen:list.rowActions')}
                                  actions={[
                                      ...(row.isPreferred
                                          ? []
                                          : [
                                                {
                                                    key: 'make-preferred',
                                                    label: t('kitchen:ops.suppliers.makePreferred'),
                                                    icon: 'star' as const,
                                                    testID: `${testID}-make-preferred`,
                                                    onSelect: () => {
                                                        if (row.stockItem === null) return;
                                                        writeLink(
                                                            row.stockItem.id,
                                                            { isPreferred: true },
                                                            t(
                                                                'kitchen:ops.suppliers.preferredToast',
                                                            ),
                                                            'kitchen-supplier-item-preferred-toast',
                                                        );
                                                    },
                                                },
                                            ]),
                                      {
                                          key: 'edit-ref',
                                          label: t('kitchen:ops.suppliers.editRef'),
                                          icon: 'pen',
                                          testID: `${testID}-edit-ref`,
                                          onSelect: () => {
                                              setEditingRef(row);
                                              setRefDraft(row.supplierItemRef ?? '');
                                          },
                                      },
                                      {
                                          key: 'unlink',
                                          label: t('kitchen:ops.suppliers.unlink'),
                                          icon: 'close',
                                          tone: 'danger',
                                          testID: `${testID}-unlink`,
                                          onSelect: () => {
                                              setUnlinking(row);
                                          },
                                      },
                                  ]}
                              />
                          );
                      },
                  } satisfies DataListColumn<SuppliedItem>,
              ]
            : []),
    ];

    /* ── not found, loading and load failure ─────────────────────────────────────────────────── */

    if (!isCreating && parsed === null) {
        return (
            <Stack space="lg" testID="kitchen-supplier-screen">
                <Callout
                    testID="kitchen-supplier-not-found"
                    role="alert"
                    tone="warning"
                    title={t('kitchen:ops.suppliers.notFoundTitle')}
                    actions={
                        <Button
                            testID="kitchen-supplier-not-found-back"
                            variant="quiet"
                            label={t('kitchen:ops.suppliers.backToList')}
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
                testID="kitchen-supplier-loading"
                partTestID="kitchen-supplier"
                sections={3}
            />
        );
    }

    const loadFailure = toFailure(record.error);
    if (!isCreating && loadFailure !== null) {
        return (
            <Stack space="lg" testID="kitchen-supplier-screen">
                <ErrorState
                    testID="kitchen-supplier-load-error"
                    failure={loadFailure}
                    title={t('kitchen:ops.suppliers.loadErrorTitle')}
                    onRetry={() => {
                        void record.refetch();
                    }}
                    retrying={record.isFetching}
                />
            </Stack>
        );
    }

    const saveFailure = toFailure(update.error ?? create.error);
    // What the server refused, put on the fields it named (BUG-06).
    const server = serverFieldErrors(saveFailure, serverTargets);

    const contactsFailure = toFailure(saveContacts.error);
    const contactsServer = serverFieldErrors(contactsFailure, contactTargetsFor(contacts));
    const contactsBlocked = !supplierContactsWellFormed(contacts);
    // Each card that cannot be saved says why itself; the step's pill counts them.
    const malformedContacts = contacts.filter(
        (draft) => !supplierContactsWellFormed([draft]),
    ).length;
    // Drawn only for what no card could carry: a refusal placed on its cards is said there.
    const contactsCallout =
        contactsFailure !== null &&
        !(contactsServer.isValidation && contactsServer.unplaced === null);

    const linkFailure = toFailure(linkItem.error ?? unlinkItem.error);
    // The reference is typed in two places; the open dialog is where a refused one was sent from.
    const refFieldId =
        editingRef === null ? 'kitchen-supplier-link-ref' : 'kitchen-supplier-item-ref-value';
    const linkServer = serverFieldErrors(linkFailure, {
        stock_item_id: {
            label: t('kitchen:ops.suppliers.linkItemLabel'),
            fieldId: 'kitchen-supplier-item-picker',
        },
        supplier_item_ref: {
            label: t('kitchen:ops.suppliers.fieldItemRef'),
            fieldId: refFieldId,
        },
    });

    /*
     * What stops the save, each naming the field that fixes it. A blank waits for Save to be
     * pressed; a lead time typed wrong is named at once.
     */
    const issues: readonly {
        readonly key: string;
        readonly label: string;
        readonly fieldId: string;
        readonly required: boolean;
    }[] = [
        ...(nameMissing
            ? [
                  {
                      key: 'name',
                      label: t('kitchen:bilingual.englishShort', {
                          field: t('kitchen:ops.suppliers.fieldName'),
                      }),
                      fieldId: 'kitchen-supplier-name-en',
                      required: true,
                  },
              ]
            : []),
        ...(leadTime === undefined
            ? [
                  {
                      key: 'lead-time',
                      label: t('kitchen:ops.suppliers.fieldLeadTime'),
                      fieldId: 'kitchen-supplier-lead-time',
                      required: false,
                  },
              ]
            : []),
    ];
    const shownIssues = attempted ? issues : issues.filter((entry) => !entry.required);
    const shows = (key: string): boolean => shownIssues.some((entry) => entry.key === key);

    /*
     * Save is pressable over an incomplete form. The press marks the form attempted and takes the
     * reader to the first thing that stops it, on the details step where every one of them lives.
     */
    const attemptSave = (then?: SupplierStep) => {
        if (!editable) return;
        setAttempted(true);
        const first = issues[0];
        if (first !== undefined) {
            form.goTo('details');
            focusField(first.fieldId);
            return;
        }
        saveDetails(then);
    };

    const stepLabels: Readonly<Record<SupplierStep, string>> = {
        details: t('kitchen:ops.suppliers.sectionDetails'),
        contacts: t('kitchen:ops.suppliers.sectionContacts'),
        items: t('kitchen:ops.suppliers.itemsTitle'),
    };
    const detailsIssueCount = shownIssues.length + server.items.length;

    /*
     * The red pill on each step: the details the form or the server turned down, the contact cards
     * that cannot be saved or were refused, and a refused link — each counted where it is drawn.
     */
    const stepIssueCount: Readonly<Record<SupplierStep, number>> = {
        details: detailsIssueCount,
        contacts: malformedContacts + contactsServer.items.length + (contactsCallout ? 1 : 0),
        items: linkFailure === null ? 0 : 1,
    };

    /*
     * All three steps from the first visit (Buying canvas, 2026-11-15): a supplier being created
     * shows Named contacts and What you buy here too, locked until the first save — they hang off a
     * record that does not exist yet — so the reader sees where the form goes next.
     */
    const stepItems: readonly TabItem<SupplierStep>[] = SUPPLIER_STEPS.map((key) => ({
        value: key,
        label: stepLabels[key],
        ...(isCreating && key !== 'details'
            ? { disabled: true, icon: 'lock' as const }
            : key === 'contacts'
              ? { count: contacts.length }
              : key === 'items'
                ? { count: suppliedItems.length }
                : {}),
        ...(stepIssueCount[key] > 0
            ? {
                  issues: {
                      count: stepIssueCount[key],
                      tone: 'danger' as const,
                      label: t('kitchen:forms.toFixCount', {
                          count: stepIssueCount[key],
                      }),
                  },
              }
            : {}),
        testID: `kitchen-supplier-screen-steps-${key}`,
    }));

    return (
        <Cascade space="md" testID="kitchen-supplier-screen">
            <RecordFormOpening<SupplierStep>
                testID="kitchen-supplier-screen"
                title={
                    isCreating
                        ? t('kitchen:ops.suppliers.createTitle')
                        : data === undefined
                          ? t('kitchen:ops.suppliers.editTitle')
                          : displayName(data.name, locale).value
                }
                dirty={guard.isDirty}
                badges={
                    details.code.trim() === '' || isCreating ? null : (
                        <Text
                            testID="kitchen-supplier-screen-reference"
                            variant="mono"
                            tone="secondary"
                        >
                            {details.code}
                        </Text>
                    )
                }
                actions={
                    <>
                        <Button
                            testID="kitchen-supplier-screen-back"
                            variant="secondary"
                            label={t('kitchen:editor.cancel')}
                            onPress={() => {
                                guard.intercept(back.leave);
                            }}
                        />
                        {isCreating || !canManage ? null : isArchived ? (
                            <Button
                                testID="kitchen-supplier-restore"
                                variant="secondary"
                                label={t('kitchen:ops.suppliers.restore')}
                                loading={restore.isPending}
                                onPress={() => {
                                    if (parsed === null) return;
                                    restore.mutate(parsed, {
                                        onSuccess: () => {
                                            toast.show({
                                                testID: 'kitchen-supplier-restored-toast',
                                                tone: 'success',
                                                message: t('kitchen:ops.suppliers.restoredToast'),
                                            });
                                        },
                                    });
                                }}
                            />
                        ) : (
                            <Button
                                testID="kitchen-supplier-archive"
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
                    !canManage || isArchived
                        ? undefined
                        : {
                              testID: 'kitchen-supplier-screen-save',
                              label: t('kitchen:ops.suppliers.saveDetails'),
                              loading: create.isPending || update.isPending,
                              disabled: create.isPending || update.isPending,
                              onPress: () => {
                                  attemptSave();
                              },
                          }
                }
                errors={{
                    summary: t(
                        server.items.length === 0 && shownIssues.every((entry) => entry.required)
                            ? 'kitchen:forms.requiredCount'
                            : 'kitchen:forms.toFixCount',
                        { count: detailsIssueCount },
                    ),
                    items: [
                        // No `fieldId`: the field keeps its own message under it, so the problem
                        // is said where it is fixed and not only in this line.
                        ...shownIssues.map((entry) => ({
                            key: entry.key,
                            label: entry.label,
                            onPress: () => {
                                form.goTo('details');
                                focusField(entry.fieldId);
                            },
                        })),
                        // Save is pressed from any step; the refused field is on Details.
                        ...server.items.map((item) => ({
                            ...item,
                            onPress: () => {
                                form.goTo('details');
                                item.onPress();
                            },
                        })),
                    ],
                }}
                steps={{
                    label: t('kitchen:editor.stepsLabel'),
                    value: form.current,
                    onChange: form.goTo,
                    items: stepItems,
                }}
                // Save sits with Cancel, as on the plan editor, not in a bar at the foot.
                saveInHeader
            />

            {isArchived ? (
                <Callout
                    testID="kitchen-supplier-archived"
                    role="note"
                    tone="info"
                    title={t('kitchen:ops.suppliers.archivedTitle')}
                />
            ) : null}

            {saveFailure === null || (server.isValidation && server.unplaced === null) ? null : (
                <Callout
                    testID="kitchen-supplier-save-error"
                    role="alert"
                    tone="danger"
                    title={t('kitchen:editor.saveError')}
                    body={server.unplaced ?? saveFailure.message}
                />
            )}

            {/* `z-auto` down the column: see `FormSection` on why a View would trap a dropdown. */}
            <View className="z-auto flex-col">
                {/* ── 1. the record ────────────────────────────────────────────────────────── */}
                {form.current !== 'details' ? null : (
                    /*
                     * The supplier in the canvas's four parts (2026-11-15) — who they are, how to
                     * reach them, the terms they sell on, and notes — each its own panel with the
                     * ingredient editor's grid inside: `sm` fields in tracks, the bilingual name
                     * across two, the free-text fields across the full row.
                     */
                    <View testID="kitchen-supplier-details" className="z-auto flex-col gap-loose">
                        <FormSection
                            first
                            variant="panel"
                            testID="kitchen-supplier-identity"
                            title={t('kitchen:ops.suppliers.groupIdentity')}
                        >
                            <FormGrid testID="kitchen-supplier-identity-grid">
                                <TextInputField
                                    testID="kitchen-supplier-code"
                                    id="kitchen-supplier-code"
                                    label={t('kitchen:ops.suppliers.fieldCode')}
                                    placeholder={t('kitchen:ops.suppliers.codePlaceholder')}
                                    hint={
                                        isCreating ? t('kitchen:ops.suppliers.codeHint') : undefined
                                    }
                                    size="sm"
                                    value={details.code}
                                    autoCapitalize="characters"
                                    disabled={!editable}
                                    {...server.flag('code')}
                                    onChangeText={(code) => {
                                        editDetails({ ...details, code });
                                    }}
                                />
                                <BilingualField
                                    span={2}
                                    layout="row"
                                    testID="kitchen-supplier-name"
                                    fieldLabel={t('kitchen:ops.suppliers.fieldName')}
                                    placeholder={{
                                        en: t('kitchen:ops.suppliers.namePlaceholderEn'),
                                        ar: t('kitchen:ops.suppliers.namePlaceholderAr'),
                                    }}
                                    value={details.name}
                                    requiredEnglish
                                    disabled={!editable}
                                    onChange={(name) => {
                                        editDetails({ ...details, name });
                                    }}
                                    {...(shows('name')
                                        ? { englishError: t('kitchen:forms.required') }
                                        : server.errorFor('name_en') === undefined
                                          ? {}
                                          : { englishError: server.errorFor('name_en') })}
                                    {...(server.errorFor('name_ar') === undefined
                                        ? {}
                                        : { arabicError: server.errorFor('name_ar') })}
                                />
                            </FormGrid>
                        </FormSection>
                        <FormSection
                            first
                            variant="panel"
                            testID="kitchen-supplier-reach"
                            title={t('kitchen:ops.suppliers.groupReach')}
                        >
                            <FormGrid testID="kitchen-supplier-reach-grid">
                                <TextInputField
                                    testID="kitchen-supplier-email"
                                    id="kitchen-supplier-email"
                                    label={t('kitchen:ops.suppliers.fieldEmail')}
                                    placeholder={t('kitchen:ops.suppliers.emailPlaceholder')}
                                    size="sm"
                                    value={details.contactEmail}
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    disabled={!editable}
                                    {...server.flag('contact_email')}
                                    onChangeText={(contactEmail) => {
                                        editDetails({ ...details, contactEmail });
                                    }}
                                />
                                <TextInputField
                                    testID="kitchen-supplier-phone"
                                    id="kitchen-supplier-phone"
                                    label={t('kitchen:ops.suppliers.fieldPhone')}
                                    placeholder={t('kitchen:ops.suppliers.phonePlaceholder')}
                                    size="sm"
                                    value={details.contactPhone}
                                    keyboardType="phone-pad"
                                    disabled={!editable}
                                    {...server.flag('contact_phone')}
                                    onChangeText={(contactPhone) => {
                                        editDetails({ ...details, contactPhone });
                                    }}
                                />
                                <TextInputField
                                    testID="kitchen-supplier-address"
                                    id="kitchen-supplier-address"
                                    label={t('kitchen:ops.suppliers.fieldAddress')}
                                    placeholder={t('kitchen:ops.suppliers.addressPlaceholder')}
                                    size="sm"
                                    fullWidth
                                    value={details.address}
                                    multiline
                                    numberOfLines={3}
                                    disabled={!editable}
                                    {...server.flag('address')}
                                    onChangeText={(address) => {
                                        editDetails({ ...details, address });
                                    }}
                                />
                            </FormGrid>
                        </FormSection>
                        <FormSection
                            first
                            variant="panel"
                            testID="kitchen-supplier-terms"
                            title={t('kitchen:ops.suppliers.groupTerms')}
                        >
                            <FormGrid testID="kitchen-supplier-terms-grid">
                                <TextInputField
                                    testID="kitchen-supplier-payment-terms"
                                    id="kitchen-supplier-payment-terms"
                                    label={t('kitchen:ops.suppliers.fieldPaymentTerms')}
                                    placeholder={t('kitchen:ops.suppliers.paymentTermsPlaceholder')}
                                    size="sm"
                                    value={details.paymentTerms}
                                    disabled={!editable}
                                    {...server.flag('payment_terms')}
                                    onChangeText={(paymentTerms) => {
                                        editDetails({ ...details, paymentTerms });
                                    }}
                                />
                                <TextInputField
                                    testID="kitchen-supplier-payment-due-days"
                                    id="kitchen-supplier-payment-due-days"
                                    label={t('kitchen:ops.suppliers.fieldPaymentDueDays')}
                                    placeholder={t(
                                        'kitchen:ops.suppliers.paymentDueDaysPlaceholder',
                                    )}
                                    size="sm"
                                    value={details.paymentDueDays}
                                    keyboardType="number-pad"
                                    disabled={!editable}
                                    onChangeText={(paymentDueDays) => {
                                        editDetails({ ...details, paymentDueDays });
                                    }}
                                    {...(dueDays === undefined
                                        ? { error: t('kitchen:ops.suppliers.leadTimeInvalid') }
                                        : {})}
                                    {...server.flag('payment_due_days')}
                                />
                                <TextInputField
                                    testID="kitchen-supplier-lead-time"
                                    id="kitchen-supplier-lead-time"
                                    label={t('kitchen:ops.suppliers.fieldLeadTime')}
                                    placeholder={t('kitchen:ops.suppliers.leadTimePlaceholder')}
                                    size="sm"
                                    value={details.leadTimeDays}
                                    keyboardType="number-pad"
                                    disabled={!editable}
                                    onChangeText={(leadTimeDays) => {
                                        editDetails({ ...details, leadTimeDays });
                                    }}
                                    {...(shows('lead-time')
                                        ? { error: t('kitchen:ops.suppliers.leadTimeInvalid') }
                                        : {})}
                                    {...server.flag('lead_time_days')}
                                />
                                {/*
                                 * Displayed, never picked. Every price in this system is booked in one
                                 * currency (there is no exchange rate — `MixedIngredientCostCurrency`), so
                                 * a picker here would offer a choice the receipt path then refuses. A
                                 * disabled field rather than a label over a line of text, so it sits in
                                 * the grid the way the ingredient editor's read-only Id does.
                                 */}
                                <TextInputField
                                    testID="kitchen-supplier-currency"
                                    id="kitchen-supplier-currency"
                                    label={t('kitchen:ops.suppliers.fieldCurrency')}
                                    size="sm"
                                    value={
                                        data?.currencyCode ?? t('kitchen:ops.suppliers.noCurrency')
                                    }
                                    disabled
                                    onChangeText={() => undefined}
                                />
                            </FormGrid>
                        </FormSection>
                        <FormSection
                            first
                            variant="panel"
                            testID="kitchen-supplier-notes-section"
                            title={t('kitchen:ops.suppliers.fieldNotes')}
                        >
                            <FormGrid testID="kitchen-supplier-notes-section-grid">
                                <TextInputField
                                    testID="kitchen-supplier-notes"
                                    id="kitchen-supplier-notes"
                                    label={t('kitchen:ops.suppliers.fieldNotes')}
                                    labelHidden
                                    placeholder={t('kitchen:ops.suppliers.notesPlaceholder')}
                                    size="sm"
                                    fullWidth
                                    value={details.notes}
                                    multiline
                                    numberOfLines={3}
                                    disabled={!editable}
                                    {...server.flag('notes')}
                                    onChangeText={(notes) => {
                                        editDetails({ ...details, notes });
                                    }}
                                />
                            </FormGrid>
                        </FormSection>
                    </View>
                )}

                {/* ── 2. named contacts ────────────────────────────────────────────────────── */}
                {isCreating || form.current !== 'contacts' ? null : (
                    <FormSection
                        first
                        variant="panel"
                        testID="kitchen-supplier-contacts"
                        title={t('kitchen:ops.suppliers.sectionContacts')}
                        actions={
                            editable ? (
                                <Button
                                    testID="kitchen-supplier-contacts-add"
                                    size="sm"
                                    variant="secondary"
                                    label={t('kitchen:ops.suppliers.addContact')}
                                    iconStart={<Icon name="plus" size="sm" />}
                                    onPress={() => {
                                        editContacts([
                                            ...contacts,
                                            emptySupplierContact(takeKey()),
                                        ]);
                                    }}
                                />
                            ) : null
                        }
                    >
                        <Stack space="md">
                            {!contactsCallout || contactsFailure === null ? null : (
                                <Callout
                                    testID="kitchen-supplier-contacts-error"
                                    role="alert"
                                    tone="danger"
                                    title={t('kitchen:editor.saveError')}
                                    body={contactsServer.unplaced ?? contactsFailure.message}
                                />
                            )}

                            {contacts.length === 0 ? (
                                <Text testID="kitchen-supplier-contacts-empty" tone="secondary">
                                    {t('kitchen:ops.suppliers.noContacts')}
                                </Text>
                            ) : (
                                <SupplierContactRows
                                    testID="kitchen-supplier-contacts-table"
                                    rows={contacts}
                                    canManage={editable}
                                    serverError={(index, field) =>
                                        contactsServer.errorFor(
                                            `contacts.${String(index)}.${field}`,
                                        )
                                    }
                                    onChange={(next) => {
                                        editContacts(
                                            contacts.map((candidate) =>
                                                candidate.key === next.key ? next : candidate,
                                            ),
                                        );
                                    }}
                                    onRemove={(draft) => {
                                        editContacts(
                                            contacts.filter(
                                                (candidate) => candidate.key !== draft.key,
                                            ),
                                        );
                                    }}
                                    onMakePrimary={(draft) => {
                                        // Cleared everywhere else in the same edit: the server
                                        // refuses a set with two primaries, and the screen must
                                        // not be able to build one.
                                        editContacts(
                                            contacts.map((candidate) => ({
                                                ...candidate,
                                                isPrimary: candidate.key === draft.key,
                                            })),
                                        );
                                    }}
                                />
                            )}

                            {/*
                             * One save for the whole section (§3.2). Deliberately not per card: the
                             * endpoint is a set-replace, so a save fired by one card would delete
                             * the card beside it that is still being typed.
                             */}
                            {editable ? (
                                <Inline space="sm" justify="end" wrap>
                                    <Button
                                        testID="kitchen-supplier-contacts-save"
                                        label={t('kitchen:ops.suppliers.saveContacts')}
                                        loading={saveContacts.isPending}
                                        disabled={contactsBlocked || saveContacts.isPending}
                                        onPress={submitContacts}
                                    />
                                </Inline>
                            ) : null}
                        </Stack>
                    </FormSection>
                )}

                {/* ── 3. what you buy here (SUP2) ──────────────────────────────────────────── */}
                {isCreating || form.current !== 'items' ? null : (
                    <FormSection
                        first
                        variant="panel"
                        testID="kitchen-supplier-supplied-items"
                        title={t('kitchen:ops.suppliers.itemsTitle')}
                        actions={
                            <>
                                {/*
                                 * Behind the cost permission because the ledger it opens is: a
                                 * ghost button leading straight to a forbidden page would be a
                                 * promise the destination refuses.
                                 */}
                                {canViewCosts && parsed !== null ? (
                                    <Button
                                        testID="kitchen-supplier-see-ledger"
                                        size="sm"
                                        variant="ghost"
                                        label={t('kitchen:ops.suppliers.seeLedger')}
                                        onPress={() => {
                                            router.push(
                                                withReturnTo(
                                                    `/kitchen/purchases-ledger?supplier=${String(parsed)}`,
                                                    here,
                                                ) as never,
                                            );
                                        }}
                                    />
                                ) : null}
                            </>
                        }
                    >
                        <Stack space="md">
                            <FailureToast
                                failure={linkFailure}
                                testID="kitchen-supplier-items-error"
                                title={t('kitchen:editor.saveError')}
                                body={linkServer.unplaced ?? linkFailure?.message}
                            />

                            {suppliedItems.length === 0 ? (
                                <Text testID="kitchen-supplier-items-empty" tone="secondary">
                                    {t('kitchen:ops.suppliers.itemsEmptyBody')}
                                </Text>
                            ) : (
                                <DataTable<SuppliedItem>
                                    lines
                                    testID="kitchen-supplier-items-table"
                                    label={t('kitchen:ops.suppliers.itemsTitle')}
                                    columns={suppliedColumns}
                                    rows={suppliedItems}
                                    rowKey={(row) => String(row.stockItem?.id ?? '')}
                                    density="sm"
                                    framed
                                />
                            )}

                            {/*
                             * No Save button, unlike the two sections above. A link is one fact
                             * about a pair rather than a document with a half-typed state, and its
                             * endpoint is an idempotent upsert — so **Link** writes it.
                             */}
                            {editable ? (
                                <Inline space="sm" align="end" wrap>
                                    <Select
                                        testID="kitchen-supplier-item-picker"
                                        id="kitchen-supplier-item-picker"
                                        {...linkServer.flag('stock_item_id')}
                                        label={t('kitchen:ops.suppliers.linkItemLabel')}
                                        options={linkableItems.map((item) => ({
                                            value: String(item.id),
                                            label: item.nameEn,
                                            keywords: item.code,
                                        }))}
                                        value={pickedItem}
                                        onChange={setPickedItem}
                                        placeholder={
                                            linkableItems.length === 0
                                                ? t('kitchen:ops.suppliers.allItemsLinked')
                                                : t('kitchen:ops.suppliers.pickItem')
                                        }
                                        searchable
                                        disabled={linkableItems.length === 0}
                                        className="min-w-[220px] flex-1"
                                    />
                                    {/*
                                     * Its own prefix rather than `…-item-ref`, which the row
                                     * dialog below already owns: both can be on screen at once,
                                     * and a Playwright prefix query matching two nodes silently
                                     * finds the wrong one.
                                     */}
                                    <TextInputField
                                        testID="kitchen-supplier-link-ref"
                                        id="kitchen-supplier-link-ref"
                                        {...(editingRef === null
                                            ? linkServer.flag('supplier_item_ref')
                                            : {})}
                                        label={t('kitchen:ops.suppliers.fieldItemRef')}
                                        placeholder={t('kitchen:ops.suppliers.itemRefPlaceholder')}
                                        value={pickedRef}
                                        autoCapitalize="characters"
                                        onChangeText={setPickedRef}
                                        className="w-48"
                                    />
                                    <Button
                                        testID="kitchen-supplier-item-link"
                                        label={t('kitchen:ops.suppliers.linkItem')}
                                        loading={linkItem.isPending}
                                        disabled={pickedItem === null || linkItem.isPending}
                                        onPress={submitLink}
                                    />
                                </Inline>
                            ) : null}
                        </Stack>
                    </FormSection>
                )}
            </View>

            <StepNav
                testID="kitchen-supplier-nav"
                trackTestID="kitchen-supplier-screen-tabs"
                items={stepItems}
                value={form.current}
                onChange={form.goTo}
                // Contacts and items hang off a saved supplier, so on a new one Next is the save.
                next={
                    isCreating
                        ? {
                              saves: true,
                              loading: create.isPending,
                              onPress: () => {
                                  attemptSave('contacts');
                              },
                          }
                        : undefined
                }
            />

            {/* ── supplier item reference ──────────────────────────────────────────────────── */}
            <Dialog
                look="card"
                testID="kitchen-supplier-item-ref-dialog"
                open={editingRef !== null}
                onClose={() => {
                    setEditingRef(null);
                }}
                title={t('kitchen:ops.suppliers.editRefTitle', {
                    name: editingRef?.stockItem?.nameEn ?? '',
                })}
                description={t('kitchen:ops.suppliers.editRefBody')}
                actions={
                    <>
                        <Button
                            testID="kitchen-supplier-item-ref-cancel"
                            variant="quiet"
                            label={t('kitchen:common.cancel')}
                            onPress={() => {
                                setEditingRef(null);
                            }}
                        />
                        <Button
                            testID="kitchen-supplier-item-ref-save"
                            label={t('kitchen:common.save')}
                            loading={linkItem.isPending}
                            onPress={submitRef}
                        />
                    </>
                }
            >
                <TextInputField
                    testID="kitchen-supplier-item-ref-value"
                    id="kitchen-supplier-item-ref-value"
                    {...linkServer.flag('supplier_item_ref')}
                    label={t('kitchen:ops.suppliers.fieldItemRef')}
                    placeholder={t('kitchen:ops.suppliers.itemRefPlaceholder')}
                    value={refDraft}
                    autoCapitalize="characters"
                    onChangeText={setRefDraft}
                />
            </Dialog>

            {/* ── unlink ───────────────────────────────────────────────────────────────────── */}
            <Dialog
                look="card"
                testID="kitchen-supplier-unlink-dialog"
                open={unlinking !== null}
                onClose={() => {
                    setUnlinking(null);
                }}
                title={t('kitchen:ops.suppliers.unlinkTitle', {
                    name: unlinking?.stockItem?.nameEn ?? '',
                })}
                description={t('kitchen:ops.suppliers.unlinkBody')}
                actions={
                    <>
                        <Button
                            testID="kitchen-supplier-unlink-cancel"
                            variant="quiet"
                            label={t('kitchen:common.cancel')}
                            onPress={() => {
                                setUnlinking(null);
                            }}
                        />
                        <Button
                            testID="kitchen-supplier-unlink-confirm"
                            variant="danger"
                            label={t('kitchen:ops.suppliers.unlinkConfirm')}
                            loading={unlinkItem.isPending}
                            onPress={submitUnlink}
                        />
                    </>
                }
            >
                <Text testID="kitchen-supplier-unlink-consequence">
                    {t('kitchen:ops.suppliers.unlinkConsequence')}
                </Text>
            </Dialog>

            {/* ── archive ──────────────────────────────────────────────────────────────────── */}
            <Dialog
                look="card"
                testID="kitchen-supplier-archive-dialog"
                open={showArchive}
                onClose={() => {
                    setShowArchive(false);
                }}
                title={t('kitchen:ops.suppliers.archiveTitle')}
                description={t('kitchen:ops.suppliers.archiveBody')}
                actions={
                    <>
                        <Button
                            testID="kitchen-supplier-archive-cancel"
                            variant="quiet"
                            label={t('kitchen:common.cancel')}
                            onPress={() => {
                                setShowArchive(false);
                            }}
                        />
                        <Button
                            testID="kitchen-supplier-archive-confirm"
                            variant="danger"
                            label={t('kitchen:ops.suppliers.archiveConfirm')}
                            loading={archive.isPending}
                            onPress={() => {
                                if (parsed === null) return;
                                archive.mutate(parsed, {
                                    onSuccess: () => {
                                        setShowArchive(false);
                                        toast.show({
                                            testID: 'kitchen-supplier-archived-toast',
                                            tone: 'success',
                                            message: t('kitchen:ops.suppliers.archivedToast'),
                                        });
                                    },
                                });
                            }}
                        />
                    </>
                }
            >
                <Text testID="kitchen-supplier-archive-consequence">
                    {t('kitchen:ops.suppliers.archiveConsequence')}
                </Text>
            </Dialog>

            <EditorGuardDialogs testID="kitchen-supplier-screen" guard={guard} />
        </Cascade>
    );
}
