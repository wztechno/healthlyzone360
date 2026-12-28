import type {
    ItemLatestPurchase,
    MeasurementUnitOption,
    ReceivableOrder,
} from '@healthy360/api-client/contracts';
import {
    Badge,
    Button,
    Callout,
    Cascade,
    Checkbox,
    DatePicker,
    FormIssueScope,
    FormSkeleton,
    Icon,
    InfoTip,
    IssueTrayFrame,
    LeaveDialog,
    RecordSummaryAside,
    Select,
    Stack,
    StepNav,
    Tabs,
    Text,
    TextInputField,
    useIssueTrayController,
    useToast,
} from '@healthy360/design-system';
import type {
    FormIssueItem,
    IssueCardItem,
    IssueTrayContent,
    SelectOption,
    TabItem,
} from '@healthy360/design-system';
import { StockItemId, SupplierId } from '@healthy360/domain-types';
import { useFormatter, useLocale } from '@healthy360/i18n';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Gate, useCan } from '../../../access/gate.tsx';
import { toFailure } from '../../../data/hooks.ts';
import { useProcessStep } from '../../../navigation/active-process.ts';
import { pathnameOf, withQuery, withReturnTo } from '../../../navigation/return-to.ts';
import { useReturnTo } from '../../../navigation/use-return-to.ts';
import {
    useItemLatestPurchasesQuery,
    usePostGoodsReceiptMutation,
    useProcurementReferenceQuery,
    useReceivableOrdersQuery,
    useStockItemsQuery,
    useSuppliersQuery,
} from '../../../data/kitchen-ops-hooks.ts';
import { useKitchenServiceSettingsQuery } from '../../../data/staff-alerts-hooks.ts';
import {
    applyScan,
    exceedsOutstanding,
    lineTva,
    lotCheckPending,
    lotIsReadable,
    receiptTva,
} from '../receive-delivery-model.ts';
import type { ScannedPack } from '../receive-delivery-model.ts';
import { ReceiveLineTrace } from '../receive-line-trace.tsx';
import { ReceiveScanBar, placedScanNotice } from '../receive-scan-bar.tsx';
import type { PlacedScan } from '../receive-scan-bar.tsx';
import { useAccessState, useSession } from '../../../session/session-provider.tsx';
import {
    INVENTORY_MANAGE_PERMISSION,
    INVENTORY_VIEW_COSTS_PERMISSION,
} from '../entity-registry.ts';
import { focusField } from '../field-focus.ts';
import { displayName } from '../format.ts';
import { ChoiceTiles } from '../choice-tiles.tsx';
import { STOCK_GAPS_PATH } from '../consumption-exceptions/stock-gap-fix.ts';
import { useKitchenTrailLeaf } from '../kitchen-ops-shell.tsx';
import { purchaseOrderStatusKey } from '../ops-format.ts';
import {
    StockItemLineEditor,
    emptyStockItemLine,
    stockItemLineFieldId,
    stockItemLineWellFormed,
    stockItemLineTotal,
    stockItemLinesToReceiptInputs,
    stockItemLinesTotal,
} from '../ops-line-editor.tsx';
import type {
    StockItemLineDraft,
    StockItemLineField,
    StockItemLinePriceNote,
} from '../ops-line-editor.tsx';
import { readAmount, readQuantity, todayIsoDate } from '../receive-delivery-model.ts';
import { RecordFormOpening, focusFirstRefusal } from '../record-form-opening.tsx';
import { NewSupplierDialog } from '../new-supplier-dialog.tsx';
import { serverFieldErrors } from '../server-field-errors.ts';
import type { ServerFieldTarget } from '../server-field-errors.ts';
import { useNudgeOnRefusal } from '../tray-nudge.ts';
import { useUnsavedGuard } from '../use-unsaved-guard.ts';

import { ReviewBox, StepCard } from '../process-parts.tsx';
/**
 * `/kitchen/procurement/new` — post a goods receipt (O2, SUP5, INV1.1), from the Post Receipt design.
 *
 * ```
 * Post a goods receipt  ⚠ Unsaved                                     [ Cancel ] [ Post receipt ]
 * ┌ WHAT ARRIVED ──────────────────────────────────────┐  ┌ THIS RECEIPT ────────────┐
 * │ (•) A market purchase    ( ) A delivery against an order │ Kind      Market purchase │
 * └────────────────────────────────────────────────────┘  │ Supplier  Beqaa Fresh     │
 * ┌ RECEIPT ───────────────────────────────────────────┐  │ Total        318.30 USD   │
 * │ Supplier [ BEQAA — Beqaa Fresh ▾ ]  Delivery note [ ] │ ─────────────────────────  │
 * │ + New supplier                                      │  │ Stock at Beirut rises by │
 * │ Invoice number [ Not arrived yet ]  Date received [ ] │ Chicken breast   +24 Kg  │
 * └────────────────────────────────────────────────────┘  │ ─────────────────────────  │
 * ┌ LINES  3 lines · 1 without a price ─────────────────┐  │                          │
 * │ Stock item   Quantity  Unit  Unit price  Line total │  └──────────────────────────┘
 * └────────────────────────────────────────────────────┘
 * ```
 *
 * What stops the post, a refused post, the variance to declare, the lines without a price and what
 * the last scan had to say are cards in the page's issue tray, beside the page from `lg`.
 *
 * ## One page for both ways goods arrive
 *
 * The first question is **what arrived**, because it decides what the rest of the form asks. A
 * *market purchase* was bought without an order: choose the supplier — or none — and type what
 * came. A *delivery against an order* picks the supply order; its supplier comes with it and is
 * shown locked, and every ordered line with something still to come is filled in with that
 * outstanding quantity (§4) and matched to its order line, item and unit fixed. A line can still be
 * removed (it was not on the van) or added (something nobody ordered), and the quantity can go
 * above what is outstanding — the server allows both, but only once somebody says so and says why
 * (§3.5), so either one opens the confirmation and the variance note under the lines.
 *
 * `/kitchen/procurement/receive` stays the delivery page an order's own detail links to, with the
 * invoice charges and the close-short decision a partial delivery can take. This page asks for
 * neither: a delivery posted here leaves the rest of the order open, which is the safe default.
 *
 * ## Summary beside the form, and what posting will do
 *
 * The aside restates the receipt in five facts and, under them, what the shelves will read after —
 * "Stock at Beirut Central rises by" — because posting is the one irreversible act here and the
 * person pressing the button should see its effect beside it. The quantities are in the unit each
 * line was entered in; a conversion here would be a second answer to the server's.
 *
 * ## Refused on press, not before
 *
 * Post is never disabled for an incomplete form. Pressing it names what stops it in the issue tray
 * — each card's Fix takes the reader to its field — and marks the fields, which a greyed button
 * could not: it only says *no*, never *why*. A price is not one of those things. A line with no
 * price posts and waits in Prices to finish, and the tray says so under "Check" while there is one.
 *
 * What is *incomplete* waits for the press; what is *wrong* does not. A quantity typed as `-5` or a
 * price that does not read is marked the moment it is typed, in the slot under the field, because
 * there is nothing left to wait for — the reader has already said the wrong thing.
 *
 * ## Costs
 *
 * Prices are booked in {@link RECEIPT_CURRENCY} and the form offers no way to change that; the price
 * column sits behind `inventory.view_costs_organisation`, so a chef without that code posts
 * quantities only and is told who will add the prices. With it, each price carries what the item
 * last cost, and turns amber when the typed figure is ten per cent or more away from it — the
 * mistake a receiving clerk makes is a decimal point, and that is what the flag is for.
 */

/**
 * A unit code as this page shows it: `Kg`, `L`, `Piece`. The codes are lower case on the wire
 * (`kg`, `l`), and a lone lower-case `l` beside a figure reads as a `1`.
 */
function unitDisplay(code: string): string {
    return code === '' ? '' : `${code.charAt(0).toLocaleUpperCase()}${code.slice(1)}`;
}

/**
 * The one currency a goods receipt's prices are booked in.
 *
 * Fixed, and deliberately not a control: a receipt currency the receiver could change is a currency
 * they can get wrong, and the server refuses a purchase that would blend a second currency into an
 * ingredient's moving average anyway (`MixedIngredientCostCurrency` — there is no exchange rate in
 * this system). It reaches the reader through the unit-price header rather than a disabled picker.
 */
const RECEIPT_CURRENCY = 'USD';

/** A price this far from the last one paid is flagged — the size of a slipped decimal, and less. */
const PRICE_CHANGE_FLAG = 0.1;

const BOOK_ROUTE = '/kitchen/procurement';
const LINES_ID = 'kitchen-procurement-post-lines';

/**
 * A posted line's server fields, by the row cell that shows them. The unit and the order line come
 * with the item, so a refusal of either lands on the item.
 */
const LINE_SERVER_FIELDS: readonly (readonly [string, StockItemLineField])[] = [
    ['stock_item_id', 'item'],
    ['unit_id', 'item'],
    ['purchase_order_line_id', 'item'],
    ['quantity', 'quantity'],
    ['unit_price_amount', 'unitPrice'],
    ['cost_currency_code', 'unitPrice'],
];

type ArrivalMode = 'market' | 'order';

/**
 * What a page that sent the reader here to add stock already knows — a stock gap's Add stock: the
 * ingredient (or, for finished stock, the catalogue item) whose shelf ran short, and the page to
 * return to once the receipt is posted.
 */
export interface PostReceiptScreenProps {
    /** `?ingredient=` — the first line opens on this ingredient's shelf. */
    readonly ingredient?: string | undefined;
    /** `?item=` — the first line opens on this catalogue item's finished-stock shelf. */
    readonly item?: string | undefined;
    /** `?returnTo=` — where Cancel and a posted receipt go; the procurement book without one. */
    readonly returnTo?: string | undefined;
}

export function PostReceiptScreen(props: PostReceiptScreenProps) {
    return (
        <Gate
            area="kitchen"
            requirement={{ allOf: [INVENTORY_MANAGE_PERMISSION] }}
            testID="kitchen-post-receipt"
        >
            <FormIssueScope>
                <PostReceipt {...props} />
            </FormIssueScope>
        </Gate>
    );
}

/** The four steps the form is walked in (Procurement boards, 2026-11-24). */
type PostStep = 'arrival' | 'receipt' | 'lines' | 'check';

/** Which step an issue's field sits on, by the issue's key. */
function stepOfIssue(key: string): PostStep {
    if (key === 'order') return 'arrival';
    if (key === 'date') return 'receipt';
    return 'lines';
}

/** The server fields on each step; every other refusal is a line's. */
const ARRIVAL_FIELDS: ReadonlySet<string> = new Set(['purchase_order_id']);
const RECEIPT_FIELDS: ReadonlySet<string> = new Set([
    'supplier_id',
    'document_ref',
    'supplier_invoice_ref',
    'received_on',
]);

/** One thing that stops the post, with the field it sits on. */
interface ReceiptIssue {
    readonly key: string;
    readonly label: string;
    readonly fieldId?: string | undefined;
}

function PostReceipt({ ingredient, item, returnTo }: PostReceiptScreenProps) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const { locale } = useLocale();
    const router = useRouter();
    // Cancel steps back to wherever the form was opened from — the book on its filter and page, or
    // the stock gap that sent the reader here to add stock.
    const back = useReturnTo(returnTo, BOOK_ROUTE);
    // Opened from a fix in progress — a stock gap, or an ingredient a recipe sent the reader to — this
    // form is one of its steps, so the top bar does not offer Continue over it.
    useProcessStep(
        withReturnTo(withQuery('/kitchen/procurement/new', { ingredient, item }), back.returnTo),
        back.returnTo,
    );
    const toast = useToast();
    const access = useAccessState();
    const { me } = useSession();
    const canManage = useCan(INVENTORY_MANAGE_PERMISSION);
    const canViewCosts = useCan(INVENTORY_VIEW_COSTS_PERMISSION);
    const branchId = access.branch?.id ?? null;

    const title = t('kitchen:ops.procurement.postTitle');
    useKitchenTrailLeaf(title);

    const [mode, setMode] = useState<ArrivalMode>('market');
    const orderMode = mode === 'order';

    const suppliers = useSuppliersQuery();
    const stockItems = useStockItemsQuery();
    const reference = useProcurementReferenceQuery();
    // The kitchen's TVA rate, for the receipt's TVA figure — never a number of our own.
    const tvaRate = useKitchenServiceSettingsQuery().data?.tvaRatePercent;
    const orders = useReceivableOrdersQuery(branchId);
    const postReceipt = usePostGoodsReceiptMutation();
    const guard = useUnsavedGuard({ message: t('kitchen:unsaved.browserPrompt') });

    // Each way of arriving keeps its own lines, so looking at the other one and coming back loses
    // nothing. A market purchase opens on one empty line — the first thing anybody does is choose
    // what arrived; a delivery opens on its order's.
    const [marketLines, setMarketLines] = useState<readonly StockItemLineDraft[]>(() => [
        emptyStockItemLine('line-first'),
    ]);
    const [orderLines, setOrderLines] = useState<readonly StockItemLineDraft[]>([]);
    const [orderId, setOrderId] = useState<string | null>(null);
    const [supplierId, setSupplierId] = useState<string | null>(null);
    const [documentRef, setDocumentRef] = useState('');
    const [receivedOn, setReceivedOn] = useState(() => todayIsoDate());
    const [invoiceRef, setInvoiceRef] = useState('');
    const [overConfirmed, setOverConfirmed] = useState(false);
    const [varianceNote, setVarianceNote] = useState('');
    // Problems are shown once Post has been pressed, and follow the form live from then on.
    const [submitted, setSubmitted] = useState(false);
    const [step, setStep] = useState<PostStep>('arrival');
    // The rows the last post sent, in order: the server names a refused line by its position.
    const [postedLineKeys, setPostedLineKeys] = useState<readonly string[]>([]);
    const [creatingSupplier, setCreatingSupplier] = useState(false);

    // The page's issue tray; a refused post opens it.
    const issueTray = useIssueTrayController();
    const { nudge: nudgeTray } = issueTray;
    useNudgeOnRefusal(postReceipt.error, nudgeTray);

    /**
     * What the last scan's placement has to say — a lot kept apart, a pack left to type — with the
     * row it landed on and that row's quantity then, so the notice goes once the quantity is typed.
     */
    const [scanPlaced, setScanPlaced] = useState<PlacedScan | null>(null);
    /** Lots and dates: shown once a row has any, until somebody folds them away. */
    const [showTrace, setShowTrace] = useState<boolean | null>(null);

    const lines = orderMode ? orderLines : marketLines;
    const traceOpen =
        showTrace ??
        lines.some((line) => (line.gtin ?? null) !== null || (line.supplierLot ?? '') !== '');
    /** The rows a scan builds on — ahead of the render when two scans answer in one tick. */
    const latestLines = useRef(lines);
    useEffect(() => {
        latestLines.current = lines;
    }, [lines]);
    const setLines = orderMode ? setOrderLines : setMarketLines;
    const referenceData = reference.data ?? null;

    /** Every edit marks the page dirty, so Cancel and a navigation away both ask first. */
    const edited =
        <Value,>(set: (value: Value) => void) =>
        (value: Value) => {
            set(value);
            guard.markDirty();
        };

    // Suppliers are bilingual since SUP1, so the picker labels them in the reader's own language
    // and falls back to the other side rather than showing an empty option.
    const supplierNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const row of suppliers.data ?? []) {
            map.set(String(row.id), displayName(row.name, locale).value);
        }
        return map;
    }, [suppliers.data, locale]);

    const orderRows = useMemo(() => orders.data ?? [], [orders.data]);
    // A delivery typed in here as a market purchase leaves its order open, so say so before it is.
    const waitingOrders = useMemo(
        () =>
            supplierId === null
                ? orderRows
                : orderRows.filter((row) => String(row.supplier?.id) === supplierId),
        [orderRows, supplierId],
    );
    const order = useMemo<ReceivableOrder | null>(
        () => orderRows.find((row) => String(row.id) === orderId) ?? null,
        [orderRows, orderId],
    );
    const orderSupplierId = order?.supplier == null ? null : String(order.supplier.id);

    const supplierOptions = useMemo(() => {
        // Named by name; the code is searched, not drawn — see `SelectOption.keywords`.
        const options: SelectOption<string>[] = (suppliers.data ?? []).map((row) => ({
            value: String(row.id),
            label: displayName(row.name, locale).value,
            keywords: row.code,
        }));
        // An order's supplier is shown even when the book has since archived it.
        if (
            order?.supplier != null &&
            !options.some((option) => option.value === String(order.supplier?.id))
        ) {
            options.push({
                value: String(order.supplier.id),
                label: order.supplier.nameEn,
                keywords: order.supplier.code,
            });
        }
        return options;
    }, [suppliers.data, locale, order]);

    const orderOptions = useMemo(
        () =>
            // The order's number and supplier on the list's one line, its status at the end —
            // as the receiving screen's order picker reads.
            orderRows.map((row) => ({
                value: String(row.id),
                label: `${row.number} — ${
                    row.supplier === null
                        ? t('kitchen:ops.procurement.noSupplier')
                        : (supplierNameById.get(String(row.supplier.id)) ?? row.supplier.nameEn)
                }`,
                description: t(purchaseOrderStatusKey(row.status)),
            })),
        [orderRows, supplierNameById, t],
    );

    // A user without the cost permission carries no currency and posts quantities only.
    const currencyCode = canViewCosts ? RECEIPT_CURRENCY : null;
    const formatAmount = (amount: number) =>
        formatter.formatNumber(amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // Unit reference, indexed so the line editor can resolve a stock item's own unit. A stock item
    // names its unit by code; the reference gives that code an id.
    const unitByCode = useMemo(() => {
        const map = new Map<string, MeasurementUnitOption>();
        for (const unit of referenceData?.measurementUnits ?? []) map.set(unit.code, unit);
        return map;
    }, [referenceData]);

    const unitById = useMemo(() => {
        const map = new Map<string, string>();
        for (const unit of referenceData?.measurementUnits ?? []) map.set(unit.id, unit.code);
        return map;
    }, [referenceData]);

    const itemById = useMemo(() => {
        const map = new Map<
            string,
            { readonly unitCode: string; readonly name: string; readonly tvaApplies: boolean }
        >();
        for (const item of stockItems.data ?? []) {
            map.set(String(item.id), {
                unitCode: item.unitCode,
                name: item.nameEn,
                tvaApplies: item.tvaApplies,
            });
        }
        return map;
    }, [stockItems.data]);

    /** A line's TVA tick until somebody changes it: its ingredient's own switch. */
    const tvaDefault = (stockItemId: string): boolean =>
        itemById.get(stockItemId)?.tvaApplies ?? false;

    function itemOwnUnitCode(stockItemId: string | null): string | null {
        if (stockItemId === null) return null;
        return itemById.get(stockItemId)?.unitCode ?? null;
    }

    function defaultUnitIdForItem(stockItemId: string | null): string | null {
        const code = itemOwnUnitCode(stockItemId);
        if (code === null) return null;
        return unitByCode.get(code)?.id ?? null;
    }

    /*
     * Sent here to add stock to one shelf: the first line opens on it, in its own unit, once the
     * shelves and the units are read. Once, during render rather than in an effect — so clearing
     * the line is not undone, and the form never paints a frame with the empty line first. A shelf
     * the kitchen does not have leaves the empty line, as an unprompted receipt opens.
     */
    const [prefilled, setPrefilled] = useState(false);
    if (!prefilled && stockItems.data !== undefined && referenceData !== null) {
        setPrefilled(true);
        const shelf =
            ingredient === undefined && item === undefined
                ? undefined
                : stockItems.data.find((candidate) =>
                      ingredient !== undefined
                          ? String(candidate.ingredientId) === ingredient
                          : candidate.catalogueItemId === item,
                  );
        if (shelf !== undefined) {
            const shelfId = String(shelf.id);
            setMarketLines([
                {
                    key: 'line-first',
                    stockItemId: shelfId,
                    quantity: '',
                    unitId: defaultUnitIdForItem(shelfId),
                    unitPrice: '',
                },
            ]);
        }
    }

    /*
     * The item's own unit and nothing else. A kilogram shelf is received in kilograms, a litre one in
     * litres: offering grams, millilitres or tablespoons beside them only invited a quantity typed in
     * one unit and read in another. With the one option the picker stays disabled, still reading it.
     */
    function unitOptionsForItem(stockItemId: string | null): readonly SelectOption<string>[] {
        const code = itemOwnUnitCode(stockItemId);
        const own = code === null ? undefined : unitByCode.get(code);
        if (own === undefined) return [];
        return [{ value: own.id, label: unitDisplay(own.code) }];
    }

    /** The resolved unit's code, or the item's own — as the wire spells it, for comparing. */
    function unitCodeFor(stockItemId: string | null, unitId: string | null): string {
        if (unitId !== null) {
            const code = unitById.get(unitId);
            if (code !== undefined) return code;
        }
        return itemOwnUnitCode(stockItemId) ?? '';
    }

    /** The same unit as the reader sees it. */
    function unitLabelFor(stockItemId: string | null, unitId: string | null): string {
        return unitDisplay(unitCodeFor(stockItemId, unitId));
    }

    /*
     * Mapped in the order the server gave them and **never re-sorted** (INV2.0). Every ingredient in
     * the library has a shelf, so this picker is hundreds of rows long, and the server ranks the
     * ones this kitchen actually holds or has ever moved to the top. The type-ahead handles the tail.
     *
     * Labelled by name alone: the code is the name's slug, so `chicken-breast — Chicken breast`
     * said it twice. Two shelves can still share a name, and only those carry the code, on the
     * option's second line, where it tells them apart without doubling everybody else's.
     */
    const stockItemOptions = useMemo(() => {
        const rows = stockItems.data ?? [];
        const nameCount = new Map<string, number>();
        for (const item of rows) {
            nameCount.set(item.nameEn, (nameCount.get(item.nameEn) ?? 0) + 1);
        }
        return rows.map((item) => ({
            value: String(item.id),
            label: item.nameEn,
            ...((nameCount.get(item.nameEn) ?? 0) > 1 ? { description: item.code } : {}),
            keywords: item.code,
        }));
    }, [stockItems.data]);

    /*
     * What each chosen item last cost, for the note under its price. Asked for the picked items
     * only — the picker holds every shelf in the library — and only for somebody who can read
     * money: without the cost code the answer would be all redactions.
     */
    const pickedItemIds = useMemo(
        () =>
            [
                ...new Set(
                    lines.map((line) => line.stockItemId).filter((id): id is string => id !== null),
                ),
            ]
                .sort()
                .map((id) => StockItemId.unsafe(id)),
        [lines],
    );
    const latestPurchases = useItemLatestPurchasesQuery(pickedItemIds, canViewCosts);
    const latestByItem = useMemo(() => {
        const map = new Map<string, ItemLatestPurchase>();
        for (const row of latestPurchases.data ?? []) map.set(String(row.stockItemId), row);
        return map;
    }, [latestPurchases.data]);

    function priceNoteFor(line: StockItemLineDraft): StockItemLinePriceNote | null {
        if (line.stockItemId === null || !latestPurchases.isSuccess) return null;
        const last = latestByItem.get(line.stockItemId);
        // Absent is *never bought here*; present with a null amount is a redaction, shown as nothing.
        if (last === undefined) {
            return { text: t('kitchen:ops.procurement.neverBought'), tone: 'secondary' };
        }
        if (last.unitPriceAmount === null) return null;

        const lastPrice = Number(last.unitPriceAmount);
        const foreign =
            last.costCurrencyCode !== null && last.costCurrencyCode !== RECEIPT_CURRENCY;
        const lastText = `${formatAmount(lastPrice)}${foreign ? ` ${String(last.costCurrencyCode)}` : ''}`;
        const lastUnit = last.unitCode ?? itemOwnUnitCode(line.stockItemId) ?? '';
        const typed = readAmount(line.unitPrice ?? '');

        // Compared only like with like: the same currency, quoted per the same unit.
        const comparable =
            typed !== null &&
            !foreign &&
            lastPrice > 0 &&
            lastUnit === unitCodeFor(line.stockItemId, line.unitId ?? null);
        if (comparable) {
            const change = (typed - lastPrice) / lastPrice;
            if (Math.abs(change) >= PRICE_CHANGE_FLAG) {
                return {
                    text: t('kitchen:ops.procurement.priceChange', {
                        change: formatter.formatNumber(change, {
                            style: 'percent',
                            maximumFractionDigits: 0,
                            signDisplay: 'exceptZero',
                        }),
                        price: lastText,
                    }),
                    tone: 'warning',
                };
            }
        }
        return {
            text: t('kitchen:ops.procurement.lastPaid', {
                price: lastText,
                unit: unitDisplay(lastUnit),
            }),
            tone: 'secondary',
        };
    }

    /**
     * A scan lands on a row by the rules both receive screens share (`applyScan`): against an order
     * it converts the line's untouched prefill, otherwise it counts onto its own row. A pack is
     * added only when its unit is the row's unit.
     */
    function placeScan(pack: ScannedPack) {
        // The blank row a market purchase opens on is a place to type, not a line: a scan that
        // left it behind would leave a row Post refuses as missing its item.
        const filled = latestLines.current.filter(
            (line) => line.stockItemId !== null || line.quantity.trim() !== '',
        );
        const placed = applyScan(filled, pack, {
            orderMode,
            unitOf: (line) => unitCodeFor(line.stockItemId, line.unitId ?? null),
            create: (template) => {
                const key = `${LINES_ID}-scan-${String(filled.length)}-${String(Date.now())}`;
                return template !== null
                    ? { ...template, key }
                    : {
                          key,
                          stockItemId: pack.stockItemId,
                          quantity: '',
                          unitId: defaultUnitIdForItem(pack.stockItemId),
                          unitPrice: '',
                      };
            },
        });
        latestLines.current = placed.drafts;
        edited(setLines)(placed.drafts);
        setScanPlaced(
            placed.keptApart || placed.needsQuantity
                ? {
                      kind: placed.keptApart ? 'keptApart' : 'typeQuantity',
                      key: placed.key,
                      quantity:
                          placed.drafts.find((line) => line.key === placed.key)?.quantity ?? '',
                  }
                : null,
        );
        if (placed.needsQuantity) {
            focusField(stockItemLineFieldId(LINES_ID, placed.key, 'quantity'));
        }
    }

    /** The order's still-to-come lines as rows, each tied to its order line. */
    function linesFromOrder(next: ReceivableOrder): readonly StockItemLineDraft[] {
        return next.lines
            .filter((line) => Number(line.outstandingQuantity) > 0)
            .map((line) => ({
                key: `order-line-${line.purchaseOrderLineId}`,
                stockItemId: String(line.stockItemId),
                quantity: line.outstandingQuantity,
                unitId: line.unitId ?? defaultUnitIdForItem(String(line.stockItemId)),
                unitPrice: '',
                purchaseOrderLineId: line.purchaseOrderLineId,
                outstandingQuantity: line.outstandingQuantity,
                quantitySource: 'prefill' as const,
            }));
    }

    /** To the delivery page, with the order already chosen when there is only one it could be. */
    function receiveWaitingOrder() {
        const only = waitingOrders.length === 1 ? waitingOrders[0] : undefined;
        guard.intercept(() => {
            // Receiving takes the place of this receipt, so it goes back where this was opened from.
            router.push(
                back.carry(
                    withQuery('/kitchen/procurement/receive', {
                        order: only === undefined ? null : String(only.id),
                    }),
                ) as never,
            );
        });
    }

    function chooseOrder(next: string | null) {
        setOrderId(next);
        const chosen = orderRows.find((row) => String(row.id) === next) ?? null;
        // A different order is a different delivery: carrying quantities or a confirmation across
        // would attach one supplier's pallet to another's paperwork.
        setOrderLines(chosen === null ? [] : linesFromOrder(chosen));
        setOverConfirmed(false);
        setVarianceNote('');
        guard.markDirty();
    }

    // What an order delivery has to say out loud (§3.5): more than was outstanding, or an item that
    // was never on the order.
    // Summed per order line: a second lot of one line is a second row, and two lots of 5 against 10
    // outstanding is neither short nor over.
    const overLines = orderMode ? lines.filter((line) => exceedsOutstanding(line, lines)) : [];
    const hasOverReceipt = overLines.length > 0;
    const hasUnplannedLine =
        orderMode &&
        lines.some((line) => line.purchaseOrderLineId == null && line.stockItemId !== null);
    const needsVarianceNote = hasOverReceipt || hasUnplannedLine;

    // ISO dates compare as strings. The goods cannot have arrived tomorrow.
    const receivedInFuture = receivedOn.trim() !== '' && receivedOn > todayIsoDate();

    const lineIssues = new Map<string, Partial<Record<StockItemLineField, string>>>();
    // What is wrong with what has been *typed* — a negative quantity, a price the server would
    // refuse — is marked as it is typed, not on Post: there is nothing to wait for. A field still
    // blank is only incomplete, and waits for Post like the rest of the form.
    const liveLineIssues = new Map<string, Partial<Record<StockItemLineField, string>>>();
    const issues: ReceiptIssue[] = [];
    if (orderMode && order === null) {
        issues.push({
            key: 'order',
            label: t('kitchen:ops.procurement.issueNoOrder'),
            fieldId: 'kitchen-procurement-post-order',
        });
    }
    if (lines.length === 0 && !(orderMode && order === null)) {
        issues.push({ key: 'lines', label: t('kitchen:ops.procurement.issueNoLines') });
    }
    lines.forEach((line, index) => {
        const quantityTyped = line.quantity.trim() !== '';
        const quantityBad = !((readQuantity(line.quantity) ?? 0) > 0);
        // A price is optional — blank posts and waits in Prices — but a typed one has to read.
        const priceBad =
            canViewCosts &&
            (line.unitPrice ?? '').trim() !== '' &&
            readAmount(line.unitPrice ?? '') === null;

        const live: Partial<Record<StockItemLineField, string>> = {
            ...(quantityTyped && quantityBad
                ? { quantity: t('kitchen:ops.procurement.lineQuantityInvalid') }
                : {}),
            ...(priceBad ? { unitPrice: t('kitchen:ops.procurement.lineUnitPriceInvalid') } : {}),
        };
        if (Object.keys(live).length > 0) liveLineIssues.set(line.key, live);

        const wrong: StockItemLineField[] = [];
        if (line.stockItemId === null) wrong.push('item');
        if (quantityBad) wrong.push('quantity');
        if (priceBad) wrong.push('unitPrice');
        if (wrong.length === 0) return;
        lineIssues.set(line.key, {
            ...live,
            ...(wrong.includes('item')
                ? { item: t('kitchen:ops.procurement.lineItemMissing') }
                : {}),
            ...(wrong.includes('quantity') && !quantityTyped
                ? { quantity: t('kitchen:ops.procurement.lineQuantityMissing') }
                : {}),
        });
        // A chip per field rather than per line: a chip stands for one field and takes the reader
        // to it.
        for (const field of wrong) {
            issues.push({
                key: `line-${line.key}-${field}`,
                label: t('kitchen:ops.procurement.issueLine', {
                    line: index + 1,
                    fields: t(
                        field === 'item'
                            ? 'kitchen:ops.procurement.issueFieldItem'
                            : field === 'quantity'
                              ? 'kitchen:ops.procurement.issueFieldQuantity'
                              : 'kitchen:ops.procurement.issueFieldUnitPrice',
                    ),
                }),
                fieldId: stockItemLineFieldId(LINES_ID, line.key, field),
            });
        }
    });
    lines.forEach((line, index) => {
        if (!lotIsReadable(line.supplierLot)) {
            issues.push({
                key: `lot-unreadable-${line.key}`,
                label: t('kitchen:barcodes.issueLotUnreadable', { line: index + 1 }),
                fieldId: `kitchen-procurement-post-trace-${line.key}-lot`,
            });
        }
        if (!lotCheckPending(line)) return;
        issues.push({
            key: `lot-${line.key}`,
            label: t('kitchen:barcodes.issueLotCheck', { line: index + 1 }),
            fieldId: `kitchen-procurement-post-trace-${line.key}-lot-checked`,
        });
    });
    if (receivedInFuture) {
        issues.push({ key: 'date', label: t('kitchen:ops.procurement.issueDateFuture') });
    }
    if (hasOverReceipt && !overConfirmed) {
        issues.push({
            key: 'over',
            label: t('kitchen:ops.procurement.issueOverReceipt'),
            fieldId: 'kitchen-procurement-post-over-confirm',
        });
    }
    if (needsVarianceNote && varianceNote.trim() === '') {
        issues.push({
            key: 'note',
            label: t('kitchen:ops.procurement.issueVarianceNote'),
            fieldId: 'kitchen-procurement-post-variance-note',
        });
    }

    const shownIssues = submitted ? issues : [];
    const postFailure = toFailure(postReceipt.error);

    /*
     * What the server refused, put on the fields it named (BUG-06). The server names a line by its
     * place in what was posted, so the rows are matched through the keys that post sent; each row's
     * fields get a chip of their own.
     */
    const lineChip = (index: number, field: StockItemLineField): string =>
        t('kitchen:ops.procurement.issueLine', {
            line: index + 1,
            fields: t(
                field === 'item'
                    ? 'kitchen:ops.procurement.issueFieldItem'
                    : field === 'quantity'
                      ? 'kitchen:ops.procurement.issueFieldQuantity'
                      : 'kitchen:ops.procurement.issueFieldUnitPrice',
            ),
        });
    /** The fields a post can be refused on, in the order the form draws them. */
    const postTargets = (postedKeys: readonly string[]): Record<string, ServerFieldTarget> => {
        const lineTargets: Record<string, ServerFieldTarget> = {};
        postedKeys.forEach((key, posted) => {
            const row = lines.findIndex((line) => line.key === key);
            if (row === -1) return;
            for (const [name, field] of LINE_SERVER_FIELDS) {
                lineTargets[`lines.${String(posted)}.${name}`] = {
                    label: lineChip(row, field),
                    fieldId: stockItemLineFieldId(LINES_ID, key, field),
                };
            }
        });
        return {
            purchase_order_id: {
                label: t('kitchen:ops.procurement.fieldOrder'),
                fieldId: 'kitchen-procurement-post-order',
            },
            supplier_id: {
                label: t('kitchen:ops.procurement.fieldSupplier'),
                fieldId: 'kitchen-procurement-post-supplier',
            },
            document_ref: {
                label: t('kitchen:ops.procurement.fieldDeliveryNote'),
                fieldId: 'kitchen-procurement-post-document-ref',
            },
            supplier_invoice_ref: {
                label: t('kitchen:ops.procurement.fieldInvoiceRef'),
                fieldId: 'kitchen-procurement-post-invoice-ref',
            },
            received_on: {
                label: t('kitchen:ops.procurement.fieldReceivedOn'),
                fieldId: 'kitchen-procurement-post-received-on',
            },
            ...lineTargets,
            over_receipt_confirmed: {
                label: t('kitchen:ops.receiving.overReceiptConfirm'),
                fieldId: 'kitchen-procurement-post-over-confirm',
            },
            variance_note: {
                label: t('kitchen:ops.receiving.fieldVarianceNote'),
                fieldId: 'kitchen-procurement-post-variance-note',
            },
        };
    };
    const server = serverFieldErrors(postFailure, postTargets(postedLineKeys));

    const baseLineIssues = submitted ? lineIssues : liveLineIssues;
    const shownLineIssues = server.isValidation
        ? new Map(
              lines.map((line) => {
                  const posted = postedLineKeys.indexOf(line.key);
                  const fromServer: Partial<Record<StockItemLineField, string>> = {};
                  for (const [name, field] of LINE_SERVER_FIELDS) {
                      if (posted === -1) break;
                      const message = server.errorFor(`lines.${String(posted)}.${name}`);
                      if (message !== undefined && fromServer[field] === undefined) {
                          fromServer[field] = message;
                      }
                  }
                  return [line.key, { ...baseLineIssues.get(line.key), ...fromServer }] as const;
              }),
          )
        : baseLineIssues;

    // The aside's figures.
    const risingLines = lines.filter(stockItemLineWellFormed);
    const unpricedCount = canViewCosts
        ? risingLines.filter((line) => readAmount(line.unitPrice ?? '') === null).length
        : 0;
    const receiptTotal = stockItemLinesTotal(lines);
    // No discount on this page: the TVA is each ticked priced line's own, at the kitchen's rate.
    const tvaTotal =
        tvaRate === undefined
            ? null
            : receiptTva(
                  lines.map((line) => ({
                      lineTotal: stockItemLineTotal(line),
                      tva: lineTva(line, tvaDefault),
                  })),
                  0,
                  Number(tvaRate),
              ).total;
    // What the supplier is owed: the goods plus the TVA above them.
    const payableTotal = receiptTotal + (tvaTotal ?? 0);
    const branchName = useMemo(() => {
        if (access.branch === undefined) return null;
        for (const membership of me?.memberships ?? []) {
            const found = membership.branches.find(
                (candidate) => String(candidate.id) === String(access.branch?.id),
            );
            if (found !== undefined) return found.name;
        }
        return null;
    }, [me, access.branch]);

    const shownSupplierId = orderMode ? orderSupplierId : supplierId;
    const supplierName =
        shownSupplierId === null
            ? t('kitchen:ops.procurement.summaryNoSupplier')
            : (supplierNameById.get(shownSupplierId) ??
              order?.supplier?.nameEn ??
              t('kitchen:ops.procurement.summaryNoSupplier'));

    const postLabel = orderMode
        ? t('kitchen:ops.procurement.postDelivery')
        : t('kitchen:ops.procurement.postReceipt');

    const kindLabel =
        orderMode && order !== null
            ? t('kitchen:ops.procurement.kindOrder', { number: order.number })
            : orderMode
              ? t('kitchen:ops.procurement.kindOrderUnpicked')
              : t('kitchen:ops.procurement.kindMarket');
    const lineSummary =
        unpricedCount > 0
            ? t('kitchen:ops.procurement.lineCountUnpriced', {
                  lines: t('kitchen:ops.procurement.lineCount', { count: lines.length }),
                  count: unpricedCount,
              })
            : t('kitchen:ops.procurement.lineCount', { count: lines.length });
    // A step's count shows once Post has been pressed, or while Check and post is open.
    const issuesOn = (key: PostStep) =>
        submitted || step === 'check'
            ? issues.filter((issue) => stepOfIssue(issue.key) === key).length
            : 0;
    const walked = (key: PostStep) => {
        const order: readonly PostStep[] = ['arrival', 'receipt', 'lines', 'check'];
        return order.indexOf(key) < order.indexOf(step) && issuesOn(key) === 0;
    };
    const steps: readonly TabItem<PostStep>[] = [
        {
            value: 'arrival',
            testID: 'kitchen-post-receipt-steps-arrival',
            label: t('kitchen:ops.procurement.arrivalSection'),
            detail:
                orderMode && order !== null
                    ? order.number
                    : orderMode
                      ? t('kitchen:ops.procurement.captionAgainstOrder')
                      : t('kitchen:ops.procurement.kindMarket'),
            done: walked('arrival'),
            issues: {
                count: issuesOn('arrival'),
                tone: 'warning',
                label: t('kitchen:ops.receiving.stepIssues', { count: issuesOn('arrival') }),
            },
        },
        {
            value: 'receipt',
            testID: 'kitchen-post-receipt-steps-receipt',
            label: t('kitchen:ops.procurement.receiptSection'),
            detail:
                shownSupplierId === null ? t('kitchen:ops.procurement.noSupplier') : supplierName,
            done: walked('receipt'),
            issues: {
                count: issuesOn('receipt'),
                tone: 'warning',
                label: t('kitchen:ops.receiving.stepIssues', { count: issuesOn('receipt') }),
            },
        },
        {
            value: 'lines',
            testID: 'kitchen-post-receipt-steps-lines',
            label: t('kitchen:ops.procurement.linesSection'),
            detail: t('kitchen:ops.procurement.lineCount', { count: lines.length }),
            done: walked('lines'),
            issues: {
                count: issuesOn('lines'),
                tone: 'warning',
                label: t('kitchen:ops.receiving.stepIssues', { count: issuesOn('lines') }),
            },
        },
        {
            value: 'check',
            testID: 'kitchen-post-receipt-steps-check',
            label: t('kitchen:ops.receiving.stepCheck'),
            detail: canViewCosts ? `${formatAmount(payableTotal)} ${RECEIPT_CURRENCY}` : postLabel,
        },
    ];

    /** Opens a step, then takes the reader to a field on it once it is drawn. */
    function goTo(next: PostStep, fieldId?: string) {
        setStep(next);
        // focusField waits a frame, by which time the step is drawn.
        if (fieldId !== undefined) focusField(fieldId);
    }

    function attemptPost() {
        setSubmitted(true);
        if (issues.length > 0) {
            // The tray names every problem; the first one is where Post takes you.
            const first = issues.find((issue) => issue.fieldId !== undefined) ?? issues[0];
            if (first !== undefined) goTo(stepOfIssue(first.key), first.fieldId);
            nudgeTray();
            return;
        }
        if (branchId === null) return;

        const trimmedOrNull = (value: string) => (value.trim() === '' ? null : value.trim());
        const orderSupplier = order?.supplier == null ? null : String(order.supplier.id);
        const postedSupplier = orderMode ? orderSupplier : supplierId;
        const risen = risingLines.length;

        // Every row posts: a row without its item or quantity has already stopped the post.
        const postedKeys = lines.map((line) => line.key);
        setPostedLineKeys(postedKeys);
        postReceipt.mutate(
            {
                branchId,
                supplierId: postedSupplier === null ? null : SupplierId.unsafe(postedSupplier),
                documentRef: trimmedOrNull(documentRef),
                supplierInvoiceRef: trimmedOrNull(invoiceRef),
                receivedOn: trimmedOrNull(receivedOn),
                purchaseOrderId: orderMode && order !== null ? order.id : null,
                ...(orderMode
                    ? {
                          overReceiptConfirmed: hasOverReceipt && overConfirmed,
                          varianceNote: needsVarianceNote ? trimmedOrNull(varianceNote) : null,
                      }
                    : {}),
                lines: stockItemLinesToReceiptInputs(lines, currencyCode, tvaDefault).map(
                    (line) => ({
                        stockItemId: StockItemId.unsafe(line.stockItemId),
                        quantity: line.quantity,
                        ...(line.unitId === undefined ? {} : { unitId: line.unitId }),
                        ...(line.purchaseOrderLineId === undefined
                            ? {}
                            : { purchaseOrderLineId: line.purchaseOrderLineId }),
                        ...(line.unitPriceAmount === undefined
                            ? {}
                            : {
                                  unitPriceAmount: line.unitPriceAmount,
                                  costCurrencyCode: line.costCurrencyCode,
                              }),
                        // What was scanned or typed off the pack, each only when set.
                        ...(line.gtin === undefined ? {} : { gtin: line.gtin }),
                        ...(line.supplierLot === undefined
                            ? {}
                            : { supplierLot: line.supplierLot }),
                        ...(line.expiresOn === undefined ? {} : { expiresOn: line.expiresOn }),
                        ...(line.bestBeforeOn === undefined
                            ? {}
                            : { bestBeforeOn: line.bestBeforeOn }),
                        tva: line.tva,
                    }),
                ),
            },
            {
                onSuccess: () => {
                    guard.markClean();
                    toast.show({
                        testID: 'kitchen-procurement-posted-toast',
                        tone: 'success',
                        message: t('kitchen:ops.procurement.postedToast', { count: risen }),
                    });
                    // Back to the book, where the receipt now is — or to the stock gap that sent
                    // the reader, with `fixed=1` so the gap retries itself rather than waiting on
                    // a press. `replace`, so Back does not return to a form whose receipt has
                    // already been posted.
                    router.replace(
                        (back.returnTo === null
                            ? BOOK_ROUTE
                            : pathnameOf(back.returnTo) === STOCK_GAPS_PATH
                              ? withQuery(back.returnTo, { fixed: '1' })
                              : back.returnTo) as never,
                    );
                },
                // A refused post takes the reader to the first field the server named, as a
                // blocked one does.
                onError: (error) => {
                    const targets = postTargets(postedKeys);
                    const refused = serverFieldErrors(toFailure(error), targets);
                    const named = Object.keys(targets).find(
                        (field) => refused.errorFor(field) !== undefined,
                    );
                    if (named !== undefined) {
                        setStep(
                            ARRIVAL_FIELDS.has(named)
                                ? 'arrival'
                                : RECEIPT_FIELDS.has(named)
                                  ? 'receipt'
                                  : 'lines',
                        );
                    }
                    focusFirstRefusal(error, targets);
                },
            },
        );
    }

    /*
     * Beside or under. The summary sits beside the form wherever the form keeps its 620px, and
     * under it on anything narrower, where a fixed column would squeeze the lines table.
     */
    const loading = stockItems.isPending || reference.isPending;

    const issueItems: FormIssueItem[] = [
        ...shownIssues.map((issue) => ({
            key: issue.key,
            label: issue.label,
            fieldId: issue.fieldId,
            onPress: () => {
                if (issue.fieldId !== undefined) focusField(issue.fieldId);
            },
        })),
        ...server.items,
    ];

    const scanNotice = placedScanNotice(scanPlaced, lines, t, (key) =>
        stockItemLineFieldId(LINES_ID, key, 'quantity'),
    );

    /*
     * The page's issue tray. What stops the post is the opening's (`RecordFormOpening` registers
     * it under "Blocks save"), and the last scan's word is the scan bar's. A refused post keeps the
     * server's own words — and goes once the opening names every field it refused (BUG-06).
     */
    const failedCards: IssueCardItem[] =
        postFailure === null || (server.unplaced === null && server.items.length > 0)
            ? []
            : [
                  {
                      key: 'post-error',
                      tone: 'danger',
                      label: t('kitchen:ops.procurement.postFailed'),
                      detail: server.unplaced ?? postFailure.message,
                      testID: 'kitchen-procurement-post-error',
                  },
              ];
    // §3.5: a delivery that differs from its order is declared — confirmed and explained — and the
    // card stays until both are given.
    const varianceOpen =
        needsVarianceNote && ((hasOverReceipt && !overConfirmed) || varianceNote.trim() === '');
    const firstUnpriced = canViewCosts
        ? risingLines.find((line) => readAmount(line.unitPrice ?? '') === null)
        : undefined;
    const checkCards: IssueCardItem[] = [
        ...(varianceOpen
            ? [
                  {
                      key: 'variance',
                      tone: 'warning' as const,
                      label: t(
                          hasOverReceipt
                              ? 'kitchen:ops.receiving.overReceiptTitle'
                              : 'kitchen:ops.procurement.unplannedTitle',
                      ),
                      action: {
                          onPress: () => {
                              focusField(
                                  hasOverReceipt && !overConfirmed
                                      ? 'kitchen-procurement-post-over-confirm'
                                      : 'kitchen-procurement-post-variance-note',
                              );
                          },
                      },
                      testID: 'kitchen-procurement-post-variance',
                  },
              ]
            : []),
        // A line with no price still posts; it waits in Prices, so it is a check, not a blocker.
        ...(firstUnpriced === undefined
            ? []
            : [
                  {
                      key: 'unpriced',
                      tone: 'warning' as const,
                      label: t('kitchen:ops.production.uncostedLines', { count: unpricedCount }),
                      action: {
                          onPress: () => {
                              focusField(
                                  stockItemLineFieldId(LINES_ID, firstUnpriced.key, 'unitPrice'),
                              );
                          },
                      },
                      testID: 'kitchen-post-receipt-unpriced-note',
                  },
              ]),
    ];
    const trayContent: IssueTrayContent = {
        title: t('kitchen:tray.title'),
        testID: 'kitchen-post-receipt-tray',
        placement: 'inline',
        groups: [
            { key: 'save', title: t('kitchen:tray.groupSave'), items: [] },
            { key: 'failed', title: t('kitchen:tray.groupFailed'), items: failedCards },
            { key: 'check', title: t('kitchen:tray.groupCheck'), items: checkCards },
        ],
    };

    return (
        <IssueTrayFrame tray={loading ? null : trayContent} controller={issueTray}>
            <Cascade space="md" testID="kitchen-post-receipt-screen">
                <RecordFormOpening
                    testID="kitchen-post-receipt-screen"
                    title={title}
                    dirty={guard.isDirty}
                    errors={{
                        summary: t('kitchen:ops.procurement.issuesSummary', {
                            count: issueItems.length,
                        }),
                        items: issueItems,
                    }}
                    actions={
                        <>
                            <Button
                                testID="kitchen-procurement-post-cancel"
                                variant="secondary"
                                label={t('kitchen:editor.cancel')}
                                onPress={() => {
                                    guard.intercept(back.leave);
                                }}
                            />
                            {/* Post sits up here on every step. Pressed before the receipt is
                                ready it posts nothing and opens the first thing to fix. */}
                            {loading ? null : (
                                <Button
                                    testID="kitchen-procurement-post-confirm"
                                    label={postLabel}
                                    iconStart={<Icon name="check" size="sm" />}
                                    loading={postReceipt.isPending}
                                    disabled={postReceipt.isPending}
                                    onPress={attemptPost}
                                />
                            )}
                        </>
                    }
                />

                {loading ? (
                    <FormSkeleton
                        testID="kitchen-post-receipt-loading"
                        heading={false}
                        sections={3}
                        fields={2}
                    />
                ) : (
                    <View className="z-auto pb-2">
                        <Tabs<PostStep>
                            variant="pills"
                            testID="kitchen-post-receipt-steps"
                            label={t('kitchen:ops.receiving.stepsLabel')}
                            items={steps}
                            value={step}
                            onChange={setStep}
                        />

                        {step === 'arrival' ? (
                            <StepCard
                                testID="kitchen-post-receipt-arrival-section"
                                title={t('kitchen:ops.procurement.arrivalSection')}
                            >
                                <Stack space="md">
                                    <ChoiceTiles<ArrivalMode>
                                        testID="kitchen-post-receipt-arrival"
                                        label={t('kitchen:ops.procurement.arrivalSection')}
                                        tiles={[
                                            {
                                                value: 'market',
                                                title: t('kitchen:ops.procurement.modeMarketTitle'),
                                                body: t('kitchen:ops.procurement.modeMarketBody'),
                                            },
                                            {
                                                value: 'order',
                                                title: t('kitchen:ops.procurement.modeOrderTitle'),
                                                body: t('kitchen:ops.procurement.modeOrderBody'),
                                            },
                                        ]}
                                        value={mode}
                                        onChange={(next) => {
                                            setMode(next);
                                            guard.markDirty();
                                        }}
                                    />
                                    {!orderMode && waitingOrders.length > 0 ? (
                                        <Callout
                                            testID="kitchen-post-receipt-open-orders"
                                            tone="info"
                                            title={t('kitchen:ops.procurement.openOrdersTitle', {
                                                count: waitingOrders.length,
                                            })}
                                            body={t('kitchen:ops.procurement.openOrdersBody')}
                                            actions={
                                                <Button
                                                    testID="kitchen-post-receipt-open-orders-receive"
                                                    variant="secondary"
                                                    label={t(
                                                        'kitchen:ops.procurement.openOrdersAction',
                                                    )}
                                                    onPress={receiveWaitingOrder}
                                                />
                                            }
                                        />
                                    ) : null}
                                    {orderMode ? (
                                        <View className="mt-1 border-t border-stroke-subtle pt-4">
                                            {orders.isPending ? (
                                                <Text variant="caption" tone="secondary">
                                                    {t('kitchen:ops.procurement.ordersLoading')}
                                                </Text>
                                            ) : orderRows.length === 0 ? (
                                                <Callout
                                                    testID="kitchen-procurement-post-orders-empty"
                                                    tone="info"
                                                    title={t('kitchen:ops.receiving.emptyTitle')}
                                                />
                                            ) : (
                                                <View className="max-w-[580px]">
                                                    <Select
                                                        testID="kitchen-procurement-post-order"
                                                        id="kitchen-procurement-post-order"
                                                        label={t(
                                                            'kitchen:ops.procurement.fieldOrder',
                                                        )}
                                                        size="sm"
                                                        options={orderOptions}
                                                        value={orderId}
                                                        onChange={chooseOrder}
                                                        fullWidth
                                                        {...(submitted && order === null
                                                            ? {
                                                                  error: t(
                                                                      'kitchen:ops.procurement.issueNoOrder',
                                                                  ),
                                                              }
                                                            : {})}
                                                        {...server.flag('purchase_order_id')}
                                                        searchable
                                                    />
                                                </View>
                                            )}
                                        </View>
                                    ) : null}
                                </Stack>
                            </StepCard>
                        ) : null}

                        {step === 'receipt' ? (
                            <StepCard
                                testID="kitchen-post-receipt-details"
                                title={t('kitchen:ops.procurement.receiptSection')}
                            >
                                <View
                                    testID="kitchen-post-receipt-details-grid"
                                    className="flex-row flex-wrap items-start gap-3"
                                >
                                    <View className="min-w-[180px] flex-1 gap-1">
                                        <Select
                                            testID="kitchen-procurement-post-supplier"
                                            id="kitchen-procurement-post-supplier"
                                            {...server.flag('supplier_id')}
                                            label={t('kitchen:ops.procurement.fieldSupplier')}
                                            size="sm"
                                            placeholder={t(
                                                'kitchen:ops.procurement.supplierPlaceholder',
                                            )}
                                            options={supplierOptions}
                                            value={shownSupplierId}
                                            onChange={edited(setSupplierId)}
                                            // An order brings its supplier; the paperwork is this
                                            // delivery's.
                                            disabled={orderMode}
                                            fullWidth
                                            searchable
                                        />
                                        {/*
                                         * "New supplier" belongs to the picker above it: a ghost
                                         * button under the control it feeds is the shape of an
                                         * action *about* that field.
                                         */}
                                        {canManage && !orderMode ? (
                                            <View className="flex-row">
                                                <Button
                                                    testID="kitchen-procurement-post-new-supplier"
                                                    size="sm"
                                                    variant="ghost"
                                                    iconStart={<Icon name="plus" size="sm" />}
                                                    label={t('kitchen:ops.procurement.newSupplier')}
                                                    onPress={() => {
                                                        setCreatingSupplier(true);
                                                    }}
                                                />
                                            </View>
                                        ) : null}
                                    </View>
                                    <TextInputField
                                        testID="kitchen-procurement-post-document-ref"
                                        id="kitchen-procurement-post-document-ref"
                                        {...server.flag('document_ref')}
                                        label={t('kitchen:ops.procurement.fieldDeliveryNote')}
                                        placeholder={t(
                                            'kitchen:ops.procurement.deliveryNotePlaceholder',
                                        )}
                                        size="sm"
                                        className="min-w-[180px] flex-1"
                                        value={documentRef}
                                        onChangeText={edited(setDocumentRef)}
                                    />
                                    <TextInputField
                                        testID="kitchen-procurement-post-invoice-ref"
                                        id="kitchen-procurement-post-invoice-ref"
                                        {...server.flag('supplier_invoice_ref')}
                                        label={t('kitchen:ops.procurement.fieldInvoiceRef')}
                                        placeholder={t(
                                            'kitchen:ops.procurement.invoicePlaceholder',
                                        )}
                                        size="sm"
                                        className="min-w-[180px] flex-1"
                                        value={invoiceRef}
                                        onChangeText={edited(setInvoiceRef)}
                                    />
                                    <DatePicker
                                        testID="kitchen-procurement-post-received-on"
                                        id="kitchen-procurement-post-received-on"
                                        label={t('kitchen:ops.procurement.fieldReceivedOn')}
                                        value={receivedOn}
                                        max={todayIsoDate()}
                                        align="end"
                                        className="min-w-[180px] flex-1"
                                        error={
                                            receivedInFuture
                                                ? t('kitchen:ops.procurement.receivedOnFuture')
                                                : server.errorFor('received_on')
                                        }
                                        onChange={(next) => {
                                            setReceivedOn(next);
                                            guard.markDirty();
                                        }}
                                    />
                                </View>
                            </StepCard>
                        ) : null}

                        {step === 'lines' ? (
                            <StepCard
                                testID="kitchen-post-receipt-lines"
                                title={t('kitchen:ops.procurement.linesSection')}
                                count={lineSummary}
                                actions={
                                    <>
                                        {/*
                                         * Without the cost code the prices are somebody else's to
                                         * add — said behind the badge's (i), not as a sentence.
                                         */}
                                        {canViewCosts ? null : (
                                            <View className="flex-row items-center gap-1">
                                                <Badge
                                                    variant="label"
                                                    tone="neutral"
                                                    testID="kitchen-post-receipt-quantities-only"
                                                    label={t(
                                                        'kitchen:ops.procurement.quantitiesOnly',
                                                    )}
                                                />
                                                <InfoTip
                                                    testID="kitchen-post-receipt-quantities-note"
                                                    label={t(
                                                        'kitchen:ops.procurement.quantitiesOnly',
                                                    )}
                                                    text={t(
                                                        'kitchen:ops.procurement.quantitiesOnlyNote',
                                                    )}
                                                />
                                            </View>
                                        )}
                                        <ReceiveScanBar
                                            testID="kitchen-procurement-post-scan"
                                            stockItems={stockItems.data ?? []}
                                            onScanned={placeScan}
                                            notice={scanNotice}
                                            inHeader
                                        />
                                        {/*
                                         * Lots and dates (ingredient barcodes): filled by a scan, or
                                         * typed off the pack, under each row. Folded away until a row
                                         * has any, because most market purchases carry none.
                                         */}
                                        {lines.some((line) => line.stockItemId !== null) ? (
                                            <Button
                                                testID="kitchen-procurement-post-trace-toggle"
                                                variant="secondary"
                                                size="sm"
                                                aria-expanded={traceOpen}
                                                label={t(
                                                    traceOpen
                                                        ? 'kitchen:barcodes.hideLots'
                                                        : 'kitchen:barcodes.showLots',
                                                )}
                                                iconEnd={
                                                    <Icon
                                                        name={
                                                            traceOpen ? 'chevronUp' : 'chevronDown'
                                                        }
                                                        size="sm"
                                                    />
                                                }
                                                onPress={() => {
                                                    setShowTrace(!traceOpen);
                                                }}
                                            />
                                        ) : null}
                                    </>
                                }
                            >
                                <Stack space="md">
                                    <StockItemLineEditor
                                        testID={LINES_ID}
                                        lines={lines}
                                        onChange={edited(setLines)}
                                        stockItemOptions={stockItemOptions}
                                        itemLabel={t('kitchen:ops.procurement.fieldLineItem')}
                                        quantityLabel={t(
                                            'kitchen:ops.procurement.fieldLineQuantity',
                                        )}
                                        addLabel={t('kitchen:ops.procurement.addLine')}
                                        removeLabel={t('kitchen:ops.procurement.removeLine')}
                                        rowFieldLabel={(field, line) =>
                                            t('kitchen:ops.procurement.lineFieldLabel', {
                                                field,
                                                line,
                                            })
                                        }
                                        withUnit
                                        unitLabel={t('kitchen:ops.procurement.fieldLineUnit')}
                                        unitPlaceholder={t('kitchen:list.noValue')}
                                        unitOptionsForItem={unitOptionsForItem}
                                        defaultUnitIdForItem={defaultUnitIdForItem}
                                        unitLabelFor={unitLabelFor}
                                        withCost={canViewCosts}
                                        unitPriceLabel={t(
                                            'kitchen:ops.procurement.fieldLineUnitPrice',
                                            { currency: RECEIPT_CURRENCY },
                                        )}
                                        unitPricePlaceholder={t(
                                            'kitchen:ops.procurement.pricePlaceholder',
                                        )}
                                        lineTotalLabel={t('kitchen:ops.procurement.lineTotal')}
                                        receiptTotalLabel={t(
                                            'kitchen:ops.procurement.receiptTotal',
                                        )}
                                        formatMoney={formatAmount}
                                        priceNoteFor={priceNoteFor}
                                        issues={shownLineIssues}
                                        tvaLabel={t('kitchen:tva.column')}
                                        tvaDefault={tvaDefault}
                                        rowNote={(line) =>
                                            !traceOpen || line.stockItemId === null ? null : (
                                                <View
                                                    testID="kitchen-procurement-post-trace"
                                                    className="pb-1 pt-1"
                                                >
                                                    <ReceiveLineTrace
                                                        testID={`kitchen-procurement-post-trace-${line.key}`}
                                                        trace={line}
                                                        onChange={(patch) => {
                                                            edited(setLines)(
                                                                lines.map((row) =>
                                                                    row.key === line.key
                                                                        ? { ...row, ...patch }
                                                                        : row,
                                                                ),
                                                            );
                                                        }}
                                                    />
                                                </View>
                                            )
                                        }
                                    />

                                    {/*
                                     * §3.5: an over-receipt takes a confirmation *and* a note — one
                                     * records that somebody said so, the other what they knew. An item
                                     * that was never on the order takes the note. What differs is the
                                     * tray's card; the two answers are here, under the lines.
                                     */}
                                    {needsVarianceNote ? (
                                        <View
                                            testID="kitchen-procurement-post-variance-fields"
                                            className="flex-row flex-wrap items-start gap-4 rounded-2xl bg-surface-sunken px-4 py-3.5"
                                        >
                                            <View className="min-w-[240px] flex-1 pt-6">
                                                {hasOverReceipt ? (
                                                    <Checkbox
                                                        testID="kitchen-procurement-post-over-confirm"
                                                        id="kitchen-procurement-post-over-confirm"
                                                        {...server.flag('over_receipt_confirmed')}
                                                        checked={overConfirmed}
                                                        label={t(
                                                            'kitchen:ops.receiving.overReceiptConfirm',
                                                        )}
                                                        onChange={edited(setOverConfirmed)}
                                                    />
                                                ) : (
                                                    <Text className="text-role-body font-semibold text-warning-on-subtle">
                                                        {t(
                                                            'kitchen:ops.procurement.unplannedTitle',
                                                        )}
                                                    </Text>
                                                )}
                                            </View>
                                            <TextInputField
                                                testID="kitchen-procurement-post-variance-note"
                                                id="kitchen-procurement-post-variance-note"
                                                label={t('kitchen:ops.receiving.fieldVarianceNote')}
                                                placeholder={t(
                                                    'kitchen:ops.receiving.varianceNotePlaceholder',
                                                )}
                                                size="sm"
                                                required
                                                className="min-w-[240px] flex-1"
                                                {...server.flag('variance_note')}
                                                value={varianceNote}
                                                onChangeText={edited(setVarianceNote)}
                                            />
                                        </View>
                                    ) : null}
                                </Stack>
                            </StepCard>
                        ) : null}

                        {step === 'check' ? (
                            <StepCard
                                testID="kitchen-post-receipt-check"
                                title={t('kitchen:ops.receiving.stepCheck')}
                            >
                                <View className="flex-row flex-wrap items-start gap-3">
                                    <View className="min-w-[320px] flex-[1.25]">
                                        <RecordSummaryAside
                                            variant="panel"
                                            testID="kitchen-post-receipt-summary"
                                            title={t('kitchen:ops.procurement.summaryTitle')}
                                            width={null}
                                            rows={[
                                                {
                                                    key: 'kind',
                                                    label: t('kitchen:ops.procurement.summaryKind'),
                                                    value: kindLabel,
                                                },
                                                {
                                                    key: 'supplier',
                                                    label: t(
                                                        'kitchen:ops.procurement.fieldSupplier',
                                                    ),
                                                    value: supplierName,
                                                },
                                                {
                                                    key: 'received',
                                                    label: t(
                                                        'kitchen:ops.procurement.columnReceivedAt',
                                                    ),
                                                    value:
                                                        receivedOn.trim() === ''
                                                            ? '—'
                                                            : formatter.formatDate(receivedOn, {
                                                                  dateStyle: 'medium',
                                                              }),
                                                },
                                                {
                                                    key: 'lines',
                                                    label: t('kitchen:ops.procurement.columnLines'),
                                                    value: formatter.formatNumber(lines.length),
                                                },
                                                // Worked out from the ticked lines, never typed.
                                                ...(canViewCosts
                                                    ? [
                                                          {
                                                              key: 'tva',
                                                              label:
                                                                  tvaRate === undefined
                                                                      ? t('kitchen:tva.column')
                                                                      : t('kitchen:tva.row', {
                                                                            rate: formatter.formatNumber(
                                                                                Number(tvaRate),
                                                                            ),
                                                                        }),
                                                              value:
                                                                  tvaTotal === null
                                                                      ? '—'
                                                                      : `${formatAmount(tvaTotal)} ${RECEIPT_CURRENCY}`,
                                                          },
                                                      ]
                                                    : []),
                                            ]}
                                            total={
                                                canViewCosts
                                                    ? {
                                                          label: t(
                                                              'kitchen:ops.procurement.receiptTotal',
                                                          ),
                                                          value: `${formatAmount(payableTotal)} ${RECEIPT_CURRENCY}`,
                                                      }
                                                    : null
                                            }
                                            list={{
                                                title:
                                                    branchName === null
                                                        ? t(
                                                              'kitchen:ops.procurement.risesTitleNoBranch',
                                                          )
                                                        : t('kitchen:ops.procurement.risesTitle', {
                                                              branch: branchName,
                                                          }),
                                                empty: t('kitchen:ops.procurement.risesEmpty'),
                                                testID: 'kitchen-post-receipt-rises',
                                                emptyTestID: 'kitchen-post-receipt-rises-empty',
                                                items: risingLines.map((line) => ({
                                                    key: line.key,
                                                    name:
                                                        itemById.get(line.stockItemId ?? '')
                                                            ?.name ?? '',
                                                    tone: 'success' as const,
                                                    value: t(
                                                        'kitchen:ops.procurement.risesQuantity',
                                                        {
                                                            quantity: formatter.formatNumber(
                                                                readQuantity(line.quantity) ?? 0,
                                                                { maximumFractionDigits: 3 },
                                                            ),
                                                            unit: unitLabelFor(
                                                                line.stockItemId,
                                                                line.unitId ?? null,
                                                            ),
                                                        },
                                                    ),
                                                })),
                                            }}
                                        />
                                    </View>
                                    {issues.length === 0 ? null : (
                                        <View className="min-w-[260px] flex-1">
                                            <ReviewBox
                                                testID="kitchen-post-receipt-fixes"
                                                title={t('kitchen:ops.receiving.toFix')}
                                            >
                                                <View className="gap-1.5">
                                                    {issues.map((issue) => (
                                                        <View
                                                            key={issue.key}
                                                            testID={`kitchen-post-receipt-fix-${issue.key}`}
                                                            className="min-h-11 flex-row items-center gap-2.5 rounded-xl bg-danger-subtle py-1.5 pe-1.5 ps-3"
                                                        >
                                                            <View className="h-2 w-2 rounded-full bg-danger-strong" />
                                                            <Text className="min-w-0 flex-1 text-role-body font-semibold text-danger-on-subtle">
                                                                {issue.label}
                                                            </Text>
                                                            <Button
                                                                testID={`kitchen-post-receipt-fix-${issue.key}-go`}
                                                                size="sm"
                                                                variant="secondary"
                                                                label={t(
                                                                    'kitchen:ops.receiving.fix',
                                                                )}
                                                                onPress={() => {
                                                                    goTo(
                                                                        stepOfIssue(issue.key),
                                                                        issue.fieldId,
                                                                    );
                                                                }}
                                                            />
                                                        </View>
                                                    ))}
                                                </View>
                                            </ReviewBox>
                                        </View>
                                    )}
                                </View>
                            </StepCard>
                        ) : null}

                        <StepNav
                            testID="kitchen-post-receipt-nav"
                            trackTestID="kitchen-post-receipt-steps"
                            items={steps}
                            value={step}
                            onChange={setStep}
                            className="mt-4"
                        />
                    </View>
                )}

                <NewSupplierDialog
                    testID="kitchen-procurement-supplier"
                    open={creatingSupplier}
                    onClose={() => {
                        setCreatingSupplier(false);
                    }}
                    onCreated={(supplier) => {
                        // Chosen on the receipt in progress — the reason it was created here.
                        setSupplierId(String(supplier.id));
                        guard.markDirty();
                        toast.show({
                            testID: 'kitchen-procurement-supplier-created-toast',
                            tone: 'success',
                            message: t('kitchen:ops.procurement.supplierCreatedToast'),
                        });
                    }}
                />

                <LeaveDialog
                    guard={guard}
                    title={t('kitchen:ops.procurement.discardTitle')}
                    body={t('kitchen:ops.procurement.discardBody', { count: lines.length })}
                    testID="kitchen-post-receipt-screen"
                />
            </Cascade>
        </IssueTrayFrame>
    );
}
