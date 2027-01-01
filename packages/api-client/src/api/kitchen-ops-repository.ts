import {
    BranchId,
    GoodsReceiptId,
    IngredientId,
    OrderId,
    ProductionOrderId,
    PurchaseOrderId,
    QualityCheckId,
    RecipeVersionId,
    StockItemId,
    SupplierContactId,
    SupplierId,
    UserId,
} from '@healthy360/domain-types';
import type {
    CookingTemperature,
    RecordCookingTemperatureRequest,
    RecordTemperatureRequest,
    TemperatureLog,
    TemperatureUnitDraft,
} from '../contracts/temperature-logs.ts';
import type {
    CookingTemperature as WireCookingTemperature,
    TemperatureLog as WireTemperatureLog,
} from '../generated/types.ts';
import type { CurrencyCode, IsoDateTime } from '@healthy360/domain-types';

import type { CursorPage } from '../contracts/pagination.ts';
import type {
    ActivityPage,
    ActivityWindow,
    CompleteProductionOrderRequest,
    ConsumptionException,
    ConsumptionExceptionFilter,
    ConsumptionExceptionRetry,
    ConsumptionExceptionReasonCode,
    CreateProductionOrderRequest,
    CreateProductionOrdersRequest,
    ProductionRequirements,
    CreatePurchaseOrdersRequest,
    CreateQualityCheckRequest,
    CompleteReceiptPricesRequest,
    CreateSupplierRequest,
    DeleteSupplierLinkRequest,
    GoodsReceipt,
    GoodsReceiptDetail,
    GoodsReceiptLine,
    GoodsReceiptResult,
    ReceiptPurchaseOrderMatch,
    ReceiptPurchaseOrderMatchLine,
    ReceivableOrder,
    ReceivableOrderFilter,
    ReceivableOrderLine,
    ItemLatestPurchase,
    KitchenAnalyticsFilter,
    KitchenAnalyticsReport,
    KitchenAnalyticsTotals,
    KitchenOpsRepository,
    AddIngredientBarcodeRequest,
    BarcodeScan,
    GoodsReceiptFilter,
    IngredientBarcode,
    IngredientBarcodeScan,
    LinkIngredientBarcodeRequest,
    LastPurchase,
    MonthlyCostReportFilter,
    MonthlyCostReportRow,
    OrderProposal,
    OrderProposalItem,
    OrderProposalOrigin,
    PostGoodsReceiptRequest,
    ProcurementReference,
    AbandonProductionOrderRequest,
    ProductionOrder,
    ProductionOrderDetail,
    ProductionOrderFilters,
    ProductionOrderLine,
    ProductionPlan,
    ProductionPlanLine,
    ProductionTechnicalSheet,
    PurchaseLedgerFilter,
    PurchaseLedgerLine,
    PurchaseOrder,
    PurchaseOrderFilter,
    PurchaseOrderLine,
    PurchaseOrderLineInput,
    PurchaseOrderReceiptRef,
    QualityCheck,
    QualityCheckResult,
    RecipientSnapshot,
    RecipientSnapshotContact,
    ResolveConsumptionExceptionRequest,
    ConsumptionExceptionTotals,
    AddBranchClosureRequest,
    BranchClosure,
    CreateBranchRequest,
    KitchenSetup,
    KitchenSetupStep,
    DuplicateStockGroup,
    SetStockThresholdRequest,
    SpendSummary,
    SpendSummaryCurrencyTotals,
    SpendSummaryFilter,
    SpendSummaryPeriod,
    StockAdjustmentRequest,
    StockItem,
    StockLevel,
    StockMovement,
    StockWasteRequest,
    StockCountRequest,
    ReplaceSupplierContactsRequest,
    SuppliedItem,
    Supplier,
    SupplierContact,
    SupplierDetail,
    SupplierFilter,
    SupplierLink,
    SupplierOption,
    SupplierRef,
    SupplyNeedsCount,
    UnassignedReason,
    UnpricedReceipt,
    UnpricedReceiptFilter,
    UpdatePurchaseOrderRequest,
    UpdateSupplierRequest,
    UpsertSupplierLinkRequest,
    StockActivity,
    DishMargin,
    DishMargins,
    Payable,
    Payables,
} from '../contracts/kitchen-ops.ts';
import type {
    KitchenActivityEnvelope,
    StockActivityEnvelope,
    ConsumptionException as WireConsumptionException,
    GoodsReceipt as WireGoodsReceipt,
    GoodsReceiptDetail as WireGoodsReceiptDetail,
    GoodsReceiptLine as WireGoodsReceiptLine,
    IngredientBarcode as WireIngredientBarcode,
    IngredientBarcodeScan as WireIngredientBarcodeScan,
    ItemLatestPurchase as WireItemLatestPurchase,
    KitchenAnalyticsReport as WireKitchenAnalyticsReport,
    KitchenAnalyticsTotals as WireKitchenAnalyticsTotals,
    LastPurchase as WireLastPurchase,
    MonthlyCostReportRow as WireMonthlyCostReportRow,
    OrderProposalItem as WireOrderProposalItem,
    ProcurementReference as WireProcurementReference,
    ProductionOrder as WireProductionOrder,
    ProductionOrderLine as WireProductionOrderLine,
    ProductionPlan as WireProductionPlan,
    ProductionPlanLine as WireProductionPlanLine,
    PurchaseOrder as WirePurchaseOrder,
    PurchaseOrderLine as WirePurchaseOrderLine,
    PurchaseOrderReceiptRef as WirePurchaseOrderReceiptRef,
    PurchasesLedgerLine as WirePurchaseLedgerLine,
    QualityCheck as WireQualityCheck,
    ReceiptPurchaseOrderMatch as WireReceiptPurchaseOrderMatch,
    ReceiptPurchaseOrderMatchLine as WireReceiptPurchaseOrderMatchLine,
    ReceivableOrder as WireReceivableOrder,
    ReceivableOrderLine as WireReceivableOrderLine,
    RecipientSnapshot as WireRecipientSnapshot,
    RecipientSnapshotContact as WireRecipientSnapshotContact,
    SpendSummaryCurrencyTotals as WireSpendSummaryCurrencyTotals,
    SpendSummaryPeriod as WireSpendSummaryPeriod,
    StockItem as WireStockItem,
    StockLevel as WireStockLevel,
    StockMovement as WireStockMovement,
    SuppliedItem as WireSuppliedItem,
    Supplier as WireSupplier,
    SupplierContact as WireSupplierContact,
    SupplierDetail as WireSupplierDetail,
    SupplierLink as WireSupplierLink,
    SupplierOption as WireSupplierOption,
    SupplierRef as WireSupplierRef,
    UnpricedReceipt as WireUnpricedReceipt,
    DishMarginsEnvelope,
    Payable as WirePayable,
    PayablesEnvelope,
} from '../generated/types.ts';
import type { OrderDeskRequirementsFilters } from '../contracts/order-desk.ts';
import type { ProductionRequirementsEnvelope } from '../generated/types.ts';
import { generateRequestId } from './config.ts';
import {
    mapOrderDeskNotComputable,
    mapOrderDeskRequirement,
    mapOrderDeskRequirementsMeta,
} from './order-desk-mappers.ts';
import type { Transport } from './transport.ts';

/**
 * Kitchen ops (O1–O4), backed by the real Laravel routes under `/catalogue/{inventory,
 * procurement, production, quality-control}`.
 *
 * None of these rows is lock-versioned, so unlike `kitchen-admin-writes.ts` no write here carries
 * an `If-Match`. And none of the mutation responses hands back a full record — the Laravel
 * controllers answer an id (and, for production orders and quality checks, the new status) rather
 * than the row itself — so every write here returns exactly what the wire promises rather than
 * inventing a follow-up read the contract does not ask for. A screen that needs the fresh row
 * re-reads the list, which is also how it discovers a row another kitchen tablet just created.
 */

interface WireKitchenSetup {
    readonly is_live: boolean;
    readonly steps: readonly KitchenSetupStep[];
}

interface WireBranchClosure {
    readonly id: string;
    readonly closed_from: string;
    readonly closed_to: string;
    readonly note: string | null;
}

function mapBranchClosure(wire: WireBranchClosure): BranchClosure {
    return {
        id: wire.id,
        closedFrom: wire.closed_from,
        closedTo: wire.closed_to,
        note: wire.note,
    };
}

function mapStockItem(wire: WireStockItem): StockItem {
    return {
        id: StockItemId.unsafe(wire.id),
        code: wire.code,
        nameEn: wire.name_en,
        unitCode: wire.unit_code,
        ingredientId: wire.ingredient_id === null ? null : IngredientId.unsafe(wire.ingredient_id),
        catalogueItemId: wire.catalogue_item_id,
        backing: wire.backing,
        isStocked: wire.is_stocked,
        hasHistory: wire.has_history,
        tvaApplies: wire.tva_applies,
    };
}

function mapStockLevel(wire: WireStockLevel): StockLevel {
    return {
        id: wire.id,
        branchId: BranchId.unsafe(wire.branch_id),
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        quantity: wire.quantity,
        reorderThreshold: wire.reorder_threshold,
        parLevel: wire.par_level,
        isLow: wire.is_low,
        itemCode: wire.item_code,
        itemNameEn: wire.item_name_en,
        ingredientId: wire.ingredient_id === null ? null : IngredientId.unsafe(wire.ingredient_id),
    };
}

function mapStockMovement(wire: WireStockMovement): StockMovement {
    return {
        id: wire.id,
        quantityDelta: wire.quantity_delta,
        reason: wire.reason as StockMovement['reason'],
    };
}

/**
 * The wire's flat `name_en`/`name_ar` composed into the bilingual name the screens edit (SUP1).
 *
 * `ar` falls back to `''` rather than staying null, because `LocalisedText` promises two strings
 * and a form bound to `null` would render "null" in the Arabic box the first time somebody typed
 * into it. Empty is what "not translated yet" looks like everywhere else in this workspace.
 */
function mapPayable(wire: WirePayable): Payable {
    return {
        id: wire.id,
        supplierName: { en: wire.supplier_name_en ?? '', ar: wire.supplier_name_ar ?? '' },
        documentRef: wire.document_ref,
        supplierInvoiceRef: wire.supplier_invoice_ref,
        receivedOn: wire.received_on,
        dueOn: wire.due_on,
        isOverdue: wire.is_overdue,
        paymentStatus: wire.payment_status,
        paidAt: wire.paid_at as IsoDateTime | null,
        paidReference: wire.paid_reference,
        priceApprovalStatus: wire.price_approval_status as Payable['priceApprovalStatus'],
        amount: wire.amount,
        currencyCode: wire.currency_code,
        priceRises: wire.price_rises.map((rise) => ({
            nameEn: rise.name_en,
            lastUnitPriceAmount: rise.last_unit_price_amount,
            unitPriceAmount: rise.unit_price_amount,
            priceVariancePercent: rise.price_variance_percent,
        })),
    };
}

function mapPayables(wire: PayablesEnvelope['data']): Payables {
    return {
        today: wire.today,
        totals: wire.totals.map((total) => ({
            currencyCode: total.currency_code,
            amount: total.amount,
        })),
        unpaid: wire.unpaid.map(mapPayable),
        paid: wire.paid.map(mapPayable),
    };
}

function mapSupplier(wire: WireSupplier): Supplier {
    return {
        id: SupplierId.unsafe(wire.id),
        code: wire.code,
        name: { en: wire.name_en, ar: wire.name_ar ?? '' },
        currencyCode: wire.currency_code,
        contactEmail: wire.contact_email,
        contactPhone: wire.contact_phone,
        address: wire.address,
        paymentTerms: wire.payment_terms,
        leadTimeDays: wire.lead_time_days,
        paymentDueDays: wire.payment_due_days,
        notes: wire.notes,
        archivedAt: wire.archived_at,
        contactCount: wire.contact_count,
        suppliedItemCount: wire.supplied_item_count,
        primaryContact:
            wire.primary_contact === null
                ? null
                : { name: wire.primary_contact.name, phone: wire.primary_contact.phone },
    };
}

function mapSupplierContact(wire: WireSupplierContact): SupplierContact {
    return {
        id: SupplierContactId.unsafe(wire.id),
        name: wire.name,
        roleTitle: wire.role_title,
        email: wire.email,
        phone: wire.phone,
        whatsappPhone: wire.whatsapp_phone,
        isPrimary: wire.is_primary,
        displayOrder: wire.display_order,
    };
}

function mapLastPurchase(wire: WireLastPurchase): LastPurchase {
    return {
        goodsReceiptId: GoodsReceiptId.unsafe(wire.goods_receipt_id),
        documentRef: wire.document_ref,
        receivedAt: wire.received_at,
        quantity: wire.quantity,
        unitId: wire.unit_id,
        unitCode: wire.unit_code,
        // Money stays a string all the way through: the wire's decimals are the precision
        // guarantee, and `Number()` here would round a real price before anything formatted it.
        unitPriceAmount: wire.unit_price_amount,
        costCurrencyCode: wire.cost_currency_code,
    };
}

function mapSuppliedItem(wire: WireSuppliedItem): SuppliedItem {
    return {
        stockItem:
            wire.stock_item === null
                ? null
                : {
                      id: StockItemId.unsafe(wire.stock_item.id),
                      code: wire.stock_item.code,
                      nameEn: wire.stock_item.name_en,
                      unitCode: wire.stock_item.unit_code,
                      backing: wire.stock_item.backing,
                  },
        isPreferred: wire.is_preferred,
        supplierItemRef: wire.supplier_item_ref,
        // Null here is "never bought here yet" and is never conflated with a redacted amount —
        // the two are different facts and the screen renders them differently.
        lastPurchase: wire.last_purchase === null ? null : mapLastPurchase(wire.last_purchase),
    };
}

function mapItemLatestPurchase(wire: WireItemLatestPurchase): ItemLatestPurchase {
    return {
        ...mapLastPurchase(wire),
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        supplier: mapSupplierRef(wire.supplier),
    };
}

function mapSupplierDetail(wire: WireSupplierDetail): SupplierDetail {
    return {
        ...mapSupplier(wire),
        contacts: wire.contacts.map(mapSupplierContact),
        suppliedItems: wire.supplied_items.map(mapSuppliedItem),
        costsRedacted: wire.costs_redacted,
    };
}

function mapSupplierLink(wire: WireSupplierLink): SupplierLink {
    return {
        supplierId: SupplierId.unsafe(wire.supplier_id),
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        isPreferred: wire.is_preferred,
        supplierItemRef: wire.supplier_item_ref,
    };
}

/**
 * The wire's snake-cased enums, in the workspace's camelCase (SUP3).
 *
 * Mapped rather than passed through so a screen never writes `'out_of_stock'` in a comparison: the
 * contract's union is the vocabulary, and a typo in it is a typecheck failure rather than a branch
 * that silently never runs.
 */
const PROPOSAL_ORIGINS: Readonly<Record<WireOrderProposalItem['origin'], OrderProposalOrigin>> = {
    out_of_stock: 'outOfStock',
    low_stock: 'lowStock',
    requested: 'requested',
};

/**
 * Keyed on the wire's own union rather than on `string`, so a reason the server starts sending and
 * this map has never heard of is a typecheck failure here instead of an `undefined` reaching a
 * screen that would render the row as if it had a supplier.
 */
const UNASSIGNED_REASONS: Readonly<
    Record<Exclude<WireOrderProposalItem['unassigned_reason'], null>, UnassignedReason>
> = {
    no_supplier: 'noSupplier',
    suppliers_archived: 'suppliersArchived',
};

function mapSupplierOption(wire: WireSupplierOption): SupplierOption {
    return {
        id: SupplierId.unsafe(wire.id),
        code: wire.code,
        nameEn: wire.name_en,
        nameAr: wire.name_ar,
        isPreferred: wire.is_preferred,
        leadTimeDays: wire.lead_time_days,
    };
}

function mapOrderProposalItem(wire: WireOrderProposalItem): OrderProposalItem {
    return {
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        itemCode: wire.item_code,
        itemNameEn: wire.item_name_en,
        unitId: wire.unit_id,
        unitCode: wire.unit_code,
        branchId: BranchId.unsafe(wire.branch_id),
        // Quantities stay strings the whole way through, on the same terms as a price: the wire's
        // decimals are the precision guarantee, and `Number()` here would round a par calculation
        // before anything got the chance to render it.
        quantityOnHand: wire.quantity_on_hand,
        reorderThreshold: wire.reorder_threshold,
        parLevel: wire.par_level,
        isOutOfStock: wire.is_out_of_stock,
        isLow: wire.is_low,
        origin: PROPOSAL_ORIGINS[wire.origin],
        suggestedQuantity: wire.suggested_quantity,
        suggestedQuantityBasis: wire.suggested_quantity_basis,
        supplierOptions: wire.supplier_options.map(mapSupplierOption),
        suggestedSupplierId:
            wire.suggested_supplier_id === null
                ? null
                : SupplierId.unsafe(wire.suggested_supplier_id),
        unassignedReason:
            wire.unassigned_reason === null ? null : UNASSIGNED_REASONS[wire.unassigned_reason],
        onOrderQuantity: wire.on_order_quantity,
        openOrders: wire.open_orders.map((order) => ({
            id: PurchaseOrderId.unsafe(order.id),
            number: order.number,
            status: order.status,
        })),
    };
}

/* ── purchase orders (SUP4) ──────────────────────────────────────────────────────────────────── */

function mapPurchaseOrderLine(wire: WirePurchaseOrderLine): PurchaseOrderLine {
    return {
        id: wire.id,
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        itemCode: wire.item_code,
        itemNameEn: wire.item_name_en,
        itemNameAr: wire.item_name_ar,
        // A string the whole way through, like every other quantity here: the wire's decimal is the
        // precision guarantee, and a kitchen ordering 0.125 kg of saffron means it.
        quantity: wire.quantity,
        receivedQuantity: wire.received_quantity,
        outstandingQuantity: wire.outstanding_quantity,
        unitCode: wire.unit_code,
        supplierItemRef: wire.supplier_item_ref,
        notes: wire.notes,
        displayOrder: wire.display_order,
    };
}

function mapRecipientSnapshotContact(wire: WireRecipientSnapshotContact): RecipientSnapshotContact {
    return {
        name: wire.name,
        roleTitle: wire.role_title,
        email: wire.email,
        phone: wire.phone,
        whatsappPhone: wire.whatsapp_phone,
        isPrimary: wire.is_primary,
    };
}

function mapRecipientSnapshot(wire: WireRecipientSnapshot): RecipientSnapshot {
    return {
        supplierId: SupplierId.unsafe(wire.supplier_id),
        code: wire.code,
        nameEn: wire.name_en,
        nameAr: wire.name_ar,
        address: wire.address,
        paymentTerms: wire.payment_terms,
        leadTimeDays: wire.lead_time_days,
        contactEmail: wire.contact_email,
        contactPhone: wire.contact_phone,
        contacts: wire.contacts.map(mapRecipientSnapshotContact),
    };
}

/**
 * The live supplier and the frozen snapshot are mapped separately and stay separate.
 *
 * Composing them into one "supplier" would lose the whole point of carrying both: a draft renders
 * the live record because it is still being addressed, and an issued order renders the snapshot
 * because that is what the supplier is holding a copy of.
 */
function mapPurchaseOrder(wire: WirePurchaseOrder): PurchaseOrder {
    return {
        id: PurchaseOrderId.unsafe(wire.id),
        number: wire.number,
        status: wire.status,
        branch:
            wire.branch === null
                ? null
                : { id: BranchId.unsafe(wire.branch.id), name: wire.branch.name },
        supplier:
            wire.supplier === null
                ? null
                : {
                      id: SupplierId.unsafe(wire.supplier.id),
                      code: wire.supplier.code,
                      nameEn: wire.supplier.name_en,
                      nameAr: wire.supplier.name_ar,
                      archivedAt: wire.supplier.archived_at,
                  },
        recipientSnapshot:
            wire.recipient_snapshot === null ? null : mapRecipientSnapshot(wire.recipient_snapshot),
        notes: wire.notes,
        lineCount: wire.line_count,
        issuedAt: wire.issued_at,
        receivedAt: wire.received_at,
        closedAt: wire.closed_at,
        closeShortReason: wire.close_short_reason,
        cancelledAt: wire.cancelled_at,
        createdAt: wire.created_at,
        // Never re-sorted: the server's `display_order` is the sequence the person building the
        // order chose, and the printed sheet has to be recognisably that list.
        lines: wire.lines.map(mapPurchaseOrderLine),
        // Oldest first, as the server ordered them: an order's detail tells the story of what
        // happened in the sequence it happened, which is the opposite of the book's newest-first list.
        receipts: wire.receipts.map(mapPurchaseOrderReceiptRef),
    };
}

function mapPurchaseOrderReceiptRef(wire: WirePurchaseOrderReceiptRef): PurchaseOrderReceiptRef {
    return {
        id: GoodsReceiptId.unsafe(wire.id),
        receivedOn: wire.received_on,
        documentRef: wire.document_ref,
        lineCount: wire.line_count,
    };
}

/** One line as the create and replace endpoints want it — two fields, and the server fills the rest. */
function wirePurchaseOrderLine(line: PurchaseOrderLineInput): Record<string, unknown> {
    return { stock_item_id: String(line.stockItemId), quantity: line.quantity };
}

/**
 * One contact as the replace endpoint wants it.
 *
 * `id` is sent only when the caller named one — a contact without it is a create, and an explicit
 * `id: null` would say the same thing more noisily.
 */
function wireSupplierContact(
    contact: ReplaceSupplierContactsRequest['contacts'][number],
): Record<string, unknown> {
    return {
        ...(contact.id === undefined || contact.id === null ? {} : { id: String(contact.id) }),
        name: contact.name,
        ...(contact.roleTitle === undefined ? {} : { role_title: contact.roleTitle }),
        ...(contact.email === undefined ? {} : { email: contact.email }),
        ...(contact.phone === undefined ? {} : { phone: contact.phone }),
        ...(contact.whatsappPhone === undefined ? {} : { whatsapp_phone: contact.whatsappPhone }),
        ...(contact.isPrimary === undefined ? {} : { is_primary: contact.isPrimary }),
        ...(contact.displayOrder === undefined ? {} : { display_order: contact.displayOrder }),
    };
}

/**
 * The writable half of a supplier, in wire spelling.
 *
 * Shared by create and update because the field list is the same one; the two differ only in which
 * fields are required, and that is the contract's job rather than this function's. The
 * `undefined → omit` idiom is what keeps "leave this alone" distinct from "clear this" on a PATCH.
 */
function wireSupplierFields(
    request: CreateSupplierRequest | UpdateSupplierRequest,
): Record<string, unknown> {
    return {
        ...(request.nameAr === undefined ? {} : { name_ar: request.nameAr }),
        ...(request.code === undefined ? {} : { code: request.code }),
        ...(request.currencyCode === undefined ? {} : { currency_code: request.currencyCode }),
        ...(request.contactEmail === undefined ? {} : { contact_email: request.contactEmail }),
        ...(request.contactPhone === undefined ? {} : { contact_phone: request.contactPhone }),
        ...(request.address === undefined ? {} : { address: request.address }),
        ...(request.paymentTerms === undefined ? {} : { payment_terms: request.paymentTerms }),
        ...(request.leadTimeDays === undefined ? {} : { lead_time_days: request.leadTimeDays }),
        ...(request.paymentDueDays === undefined
            ? {}
            : { payment_due_days: request.paymentDueDays }),
        ...(request.notes === undefined ? {} : { notes: request.notes }),
    };
}

function mapProcurementReference(wire: WireProcurementReference): ProcurementReference {
    return {
        currencies: wire.currencies.map((currency) => ({
            code: currency.code,
            nameEn: currency.name_en,
        })),
        defaultCurrencyCode: wire.default_currency_code,
        measurementUnits: wire.measurement_units.map((unit) => ({
            id: unit.id,
            code: unit.code,
            dimension: unit.dimension,
            nameEn: unit.name_en,
        })),
        tvaRatePercent: wire.tva_rate_percent,
    };
}

function mapSupplierRef(wire: WireSupplierRef | null): SupplierRef | null {
    return wire === null
        ? null
        : { id: SupplierId.unsafe(wire.id), code: wire.code, nameEn: wire.name_en };
}

function mapGoodsReceiptLine(line: WireGoodsReceiptLine): GoodsReceiptLine {
    return {
        id: line.id,
        stockItemId: StockItemId.unsafe(line.stock_item_id),
        purchaseOrderLineId: line.purchase_order_line_id,
        quantity: line.quantity,
        unitId: line.unit_id,
        unitPriceAmount: line.unit_price_amount,
        lineTotalAmount: line.line_total_amount,
        costCurrencyCode: line.cost_currency_code,
        lastUnitPriceAmount: line.last_unit_price_amount,
        priceVariancePercent: line.price_variance_percent,
        // Work states, not money: they survive the cost redaction because whether a line still needs
        // somebody's attention is not the same question as what it cost.
        costedAt: line.costed_at,
        valuationPendingFx: line.valuation_pending_fx,
        tvaApplies: line.tva_applies,
        tvaAmount: line.tva_amount,
        gtin: line.gtin,
        supplierLot: line.supplier_lot,
        expiresOn: line.expires_on,
        bestBeforeOn: line.best_before_on,
    };
}

function mapIngredientBarcode(wire: WireIngredientBarcode): IngredientBarcode {
    return {
        id: wire.id,
        ingredientId: IngredientId.unsafe(wire.ingredient_id),
        gtin: wire.gtin,
        origin: wire.origin,
        packQuantity: wire.pack_quantity,
        packUnitCode: wire.pack_unit_code,
        createdAt: wire.created_at,
    };
}

function mapIngredientBarcodeScan(wire: WireIngredientBarcodeScan): IngredientBarcodeScan {
    const link = wire.link;
    return {
        gtin: wire.gtin,
        supplierLot: wire.supplier_lot,
        expiresOn: wire.expires_on,
        bestBeforeOn: wire.best_before_on,
        boundaryVerified: wire.boundary_verified,
        originHint: wire.origin_hint,
        link:
            link === null
                ? null
                : {
                      id: link.id,
                      ingredientId: IngredientId.unsafe(link.ingredient_id),
                      nameEn: link.name_en,
                      nameAr: link.name_ar,
                      origin: link.origin,
                      packQuantity: link.pack_quantity,
                      packUnitCode: link.pack_unit_code,
                  },
    };
}

/** The symbology and pack size of a barcode write, in the wire's names, absent keys left absent. */
function barcodePackBody(request: {
    readonly symbology?: string | null | undefined;
    readonly packQuantity?: number | null | undefined;
    readonly packUnitCode?: string | null | undefined;
}): Record<string, unknown> {
    return {
        ...(request.symbology === undefined || request.symbology === null
            ? {}
            : { symbology: request.symbology }),
        ...(request.packQuantity === undefined || request.packQuantity === null
            ? {}
            : { pack_quantity: request.packQuantity }),
        ...(request.packUnitCode === undefined || request.packUnitCode === null
            ? {}
            : { pack_unit_code: request.packUnitCode }),
    };
}

function mapGoodsReceipt(wire: WireGoodsReceipt): GoodsReceipt {
    return {
        id: GoodsReceiptId.unsafe(wire.id),
        branchId: BranchId.unsafe(wire.branch_id),
        supplier: mapSupplierRef(wire.supplier),
        documentRef: wire.document_ref,
        supplierInvoiceRef: wire.supplier_invoice_ref,
        invoiceDate: wire.invoice_date,
        varianceNote: wire.variance_note,
        purchaseOrderId:
            wire.purchase_order_id === null ? null : PurchaseOrderId.unsafe(wire.purchase_order_id),
        purchaseOrderNumber: wire.purchase_order_number,
        receivedAt: wire.received_at,
        receivedOn: wire.received_on,
        costStatus: wire.cost_status,
        unpricedLineCount: wire.unpriced_line_count,
        valuationPendingCount: wire.valuation_pending_count,
        currencyCode: wire.currency_code,
        receiptTotalAmount: wire.receipt_total_amount,
        discountAmount: wire.discount_amount,
        taxAmount: wire.tax_amount,
        tvaRatePercent: wire.tva_rate_percent,
        deliveryAmount: wire.delivery_amount,
        otherChargesAmount: wire.other_charges_amount,
        invoiceTotalAmount: wire.invoice_total_amount,
        costsRedacted: wire.costs_redacted,
        lines: wire.lines.map(mapGoodsReceiptLine),
    };
}

function mapReceiptPurchaseOrderMatchLine(
    wire: WireReceiptPurchaseOrderMatchLine,
): ReceiptPurchaseOrderMatchLine {
    return {
        purchaseOrderLineId: wire.purchase_order_line_id,
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        itemCode: wire.item_code,
        itemNameEn: wire.item_name_en,
        unitCode: wire.unit_code,
        orderedQuantity: wire.ordered_quantity,
        receivedQuantity: wire.received_quantity,
        outstandingQuantity: wire.outstanding_quantity,
    };
}

function mapReceiptPurchaseOrderMatch(
    wire: WireReceiptPurchaseOrderMatch,
): ReceiptPurchaseOrderMatch {
    return {
        id: PurchaseOrderId.unsafe(wire.id),
        number: wire.number,
        status: wire.status,
        lines: wire.lines.map(mapReceiptPurchaseOrderMatchLine),
    };
}

function mapGoodsReceiptDetail(wire: WireGoodsReceiptDetail): GoodsReceiptDetail {
    return {
        ...mapGoodsReceipt(wire),
        purchaseOrder:
            wire.purchase_order === null || wire.purchase_order === undefined
                ? null
                : mapReceiptPurchaseOrderMatch(wire.purchase_order),
    };
}

function mapReceivableOrderLine(wire: WireReceivableOrderLine): ReceivableOrderLine {
    return {
        purchaseOrderLineId: wire.purchase_order_line_id,
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        itemCode: wire.item_code,
        itemNameEn: wire.item_name_en,
        itemNameAr: wire.item_name_ar,
        unitCode: wire.unit_code,
        unitId: wire.unit_id,
        orderedQuantity: wire.ordered_quantity,
        receivedQuantity: wire.received_quantity,
        outstandingQuantity: wire.outstanding_quantity,
    };
}

function mapReceivableOrder(wire: WireReceivableOrder): ReceivableOrder {
    return {
        id: PurchaseOrderId.unsafe(wire.id),
        number: wire.number,
        status: wire.status,
        branchId: BranchId.unsafe(wire.branch_id),
        supplier: mapSupplierRef(wire.supplier),
        issuedAt: wire.issued_at,
        lineCount: wire.line_count,
        outstandingLineCount: wire.outstanding_line_count,
        lines: wire.lines.map(mapReceivableOrderLine),
    };
}

function mapUnpricedReceipt(wire: WireUnpricedReceipt): UnpricedReceipt {
    return {
        id: GoodsReceiptId.unsafe(wire.id),
        receivedOn: wire.received_on,
        supplier: mapSupplierRef(wire.supplier),
        documentRef: wire.document_ref,
        supplierInvoiceRef: wire.supplier_invoice_ref,
        purchaseOrderId:
            wire.purchase_order_id === null ? null : PurchaseOrderId.unsafe(wire.purchase_order_id),
        costStatus: wire.cost_status,
        lineCount: wire.line_count,
        unpricedLineCount: wire.unpriced_line_count,
        valuationPendingCount: wire.valuation_pending_count,
    };
}

function mapPurchaseLedgerLine(wire: WirePurchaseLedgerLine): PurchaseLedgerLine {
    return {
        id: wire.id,
        goodsReceiptId: GoodsReceiptId.unsafe(wire.goods_receipt_id),
        receivedAt: wire.received_at,
        receivedOn: wire.received_on,
        supplier: mapSupplierRef(wire.supplier),
        documentRef: wire.document_ref,
        purchaseOrderId:
            wire.purchase_order_id === null ? null : PurchaseOrderId.unsafe(wire.purchase_order_id),
        purchaseOrderNumber: wire.purchase_order_number,
        costStatus: wire.cost_status,
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        itemCode: wire.item_code,
        itemNameEn: wire.item_name_en,
        ingredientId: wire.ingredient_id === null ? null : IngredientId.unsafe(wire.ingredient_id),
        quantity: wire.quantity,
        unitId: wire.unit_id,
        unitPriceAmount: wire.unit_price_amount,
        lineTotalAmount: wire.line_total_amount,
        costCurrencyCode: wire.cost_currency_code,
        lastUnitPriceAmount: wire.last_unit_price_amount,
        priceVariancePercent: wire.price_variance_percent,
        valuationPendingFx: wire.valuation_pending_fx,
        costsRedacted: wire.costs_redacted,
        gtin: wire.gtin,
        supplierLot: wire.supplier_lot,
        expiresOn: wire.expires_on,
        bestBeforeOn: wire.best_before_on,
    };
}

function mapKitchenAnalyticsTotals(wire: WireKitchenAnalyticsTotals): KitchenAnalyticsTotals {
    return {
        orders: wire.orders,
        units: wire.units,
        cancelled: wire.cancelled,
        fulfilled: wire.fulfilled,
        open: wire.open,
        fulfilledWithDue: wire.fulfilled_with_due,
        onTime: wire.on_time,
        avgLeadMinutes: wire.avg_lead_minutes,
    };
}

function mapKitchenAnalyticsReport(wire: WireKitchenAnalyticsReport): KitchenAnalyticsReport {
    return {
        from: wire.from,
        to: wire.to,
        current: mapKitchenAnalyticsTotals(wire.current),
        previous: mapKitchenAnalyticsTotals(wire.previous),
        days: wire.days,
        channels: wire.channels,
        items: wire.items.map((item) => ({
            catalogueItemId: item.catalogue_item_id,
            nameEn: item.name_en,
            nameAr: item.name_ar,
            itemType: item.item_type,
            orders: item.orders,
            units: item.units,
            lastOrderedAt: item.last_ordered_at,
        })),
    };
}

function mapMonthlyCostReportRow(wire: WireMonthlyCostReportRow): MonthlyCostReportRow {
    return {
        month: wire.month,
        currencyCode: wire.currency_code,
        spendAmount: wire.spend_amount,
        cogsAmount: wire.cogs_amount,
        wasteAmount: wire.waste_amount,
        wasteQuantity: wire.waste_quantity,
        revenueAmount: wire.revenue_amount,
        refundsAmount: wire.refunds_amount,
        courierExpenseAmount: wire.courier_expense_amount,
        salesTvaAmount: wire.sales_tva_amount,
        purchaseTvaAmount: wire.purchase_tva_amount,
        netTvaAmount: wire.net_tva_amount,
        grossMarginAmount: wire.gross_margin_amount,
        grossMarginPercent: wire.gross_margin_percent,
        isMarginWithheld: wire.is_margin_withheld,
        isMarginMissingPrices: wire.is_margin_missing_prices,
        uncostedLineCount: wire.uncosted_line_count,
        mealRevenueAmount: wire.meal_revenue_amount,
        productRevenueAmount: wire.product_revenue_amount,
        otherRevenueAmount: wire.other_revenue_amount,
        mealCogsAmount: wire.meal_cogs_amount,
        productCogsAmount: wire.product_cogs_amount,
        otherCogsAmount: wire.other_cogs_amount,
        hasDataQualityFlag: wire.has_data_quality_flag,
        exceptionCount: wire.exception_count,
        isSpendComplete: wire.is_spend_complete,
        unpricedLineCount: wire.unpriced_line_count,
        valuationPendingLineCount: wire.valuation_pending_line_count,
        productionConsumptionAmount: wire.production_consumption_amount,
        productionWasteAmount: wire.production_waste_amount,
        productionYieldValueAmount: wire.production_yield_value_amount,
        estimatedCogsAmount: wire.estimated_cogs_amount,
        estimatedMarginAmount: wire.estimated_margin_amount,
        estimatedMarginPercent: wire.estimated_margin_percent,
        unestimatedLineCount: wire.unestimated_line_count,
        isEstimateComplete: wire.is_estimate_complete,
        isProductionValuationComplete: wire.is_production_valuation_complete,
        unvaluedBatchCount: wire.unvalued_batch_count,
    };
}

function mapSpendSummaryPeriod(wire: WireSpendSummaryPeriod): SpendSummaryPeriod {
    return {
        period: wire.period,
        periodStart: wire.period_start,
        periodEnd: wire.period_end,
        receiptCount: wire.receipt_count,
        unpricedReceiptCount: wire.unpriced_receipt_count,
        unpricedLineCount: wire.unpriced_line_count,
        valuationPendingLineCount: wire.valuation_pending_line_count,
        isComplete: wire.is_complete,
        totalsByCurrency: wire.totals_by_currency.map(mapSpendSummaryCurrencyTotals),
    };
}

function mapSpendSummaryCurrencyTotals(
    wire: WireSpendSummaryCurrencyTotals,
): SpendSummaryCurrencyTotals {
    return {
        currencyCode: wire.currency_code,
        receiptCount: wire.receipt_count,
        receivedLineCount: wire.received_line_count,
        itemSubtotal: wire.item_subtotal,
        discountTotal: wire.discount_total,
        taxTotal: wire.tax_total,
        deliveryTotal: wire.delivery_total,
        otherChargesTotal: wire.other_charges_total,
        invoiceTotal: wire.invoice_total,
        invoicedReceiptCount: wire.invoiced_receipt_count,
        // Null and empty mean different things here — "not requested" against
        // "requested, and nothing in this bucket" — so neither is normalised away.
        bySupplier:
            wire.by_supplier === null
                ? null
                : wire.by_supplier.map((row) => ({
                      supplier: mapSupplierRef(row.supplier),
                      receivedLineCount: row.received_line_count,
                      itemSubtotal: row.item_subtotal,
                  })),
        byStockItem:
            wire.by_stock_item === null
                ? null
                : wire.by_stock_item.map((row) => ({
                      stockItemId: StockItemId.unsafe(row.stock_item_id),
                      itemCode: row.item_code,
                      itemNameEn: row.item_name_en,
                      receivedLineCount: row.received_line_count,
                      itemSubtotal: row.item_subtotal,
                  })),
    };
}

function mapConsumptionException(wire: WireConsumptionException): ConsumptionException {
    return {
        id: wire.id,
        orderId: wire.order_id === null ? null : OrderId.unsafe(wire.order_id),
        orderNumber: wire.order_number,
        orderLineId: wire.order_line_id,
        catalogueItemId: wire.catalogue_item_id,
        itemNameEn: wire.item_name_en,
        itemType: wire.item_type,
        recipeId: wire.recipe_id,
        ingredientId: wire.ingredient_id,
        ingredientNameEn: wire.ingredient_name_en,
        branchId: wire.branch_id === null ? null : BranchId.unsafe(wire.branch_id),
        branchName: wire.branch_name,
        reasonCode: wire.reason_code as ConsumptionExceptionReasonCode,
        detail: wire.detail,
        resolved: wire.resolved,
        resolvedAt: wire.resolved_at,
        resolvedBy: wire.resolved_by === null ? null : UserId.unsafe(wire.resolved_by),
        resolutionNote: wire.resolution_note,
        createdAt: wire.created_at,
    };
}

/**
 * A batch off the wire.
 *
 * **The money keys are copied only when the server sent them**, and that is the whole redaction
 * model rather than a micro-optimisation: a reader without `production.view_costs_organisation`
 * gets no cost keys at all, and a `null` here therefore means "nobody could compute it" rather than
 * "you may not see it". Defaulting them to null would collapse the two and tell a kitchen manager a
 * batch was free.
 *
 * Every quantity crosses as the decimal string the server computed. A `Number()` here would be the
 * client quietly disagreeing with the server about how much dressing is on the shelf.
 */
function mapProductionOrder(wire: WireProductionOrder): ProductionOrder {
    const order: ProductionOrder = {
        id: ProductionOrderId.unsafe(wire.id),
        reference: wire.reference,
        lotNumber: wire.lot_number ?? null,
        barcode: wire.barcode ?? null,
        branchId: BranchId.unsafe(wire.branch_id),
        branchName: wire.branch_name ?? null,
        recipeVersionId: RecipeVersionId.unsafe(wire.recipe_version_id),
        productionItemIngredientId: wire.production_item_ingredient_id,
        productionItemNameEn: wire.production_item_name_en,
        productionItemNameAr: wire.production_item_name_ar ?? null,
        plannedYieldUnitCode: wire.planned_yield_unit_code,
        status: wire.status,
        batchFactor: wire.batch_factor,
        plannedYield: wire.planned_yield,
        plannedYieldUnitId: wire.planned_yield_unit_id,
        plannedFor: wire.planned_for,
        producedQuantity: wire.produced_quantity,
        rejectedQuantity: wire.rejected_quantity,
        usableYieldQuantity: wire.usable_yield_quantity,
        yieldVarianceQuantity: wire.yield_variance_quantity,
        productionDate: wire.production_date,
        batchReference: wire.batch_reference,
        storageLocation: wire.storage_location,
        expiryDate: wire.expiry_date,
        recipeShelfLifeDays: wire.recipe_shelf_life_days ?? null,
        isExpired: wire.is_expired,
        confirmedAt: wire.confirmed_at,
        startedAt: wire.started_at,
        completedAt: wire.completed_at,
        cancelledAt: wire.cancelled_at,
        abandonedAt: wire.abandoned_at,
        abandonReason: wire.abandon_reason,
        lockVersion: wire.lock_version,
        notes: wire.notes,
    };

    if (!('estimated_cost_amount' in wire)) return order;

    return {
        ...order,
        estimatedCostAmount: wire.estimated_cost_amount ?? null,
        estimatedCostCurrencyCode: wire.estimated_cost_currency_code ?? null,
        weeklyPricePublicationId: wire.weekly_price_publication_id ?? null,
        actualCostAmount: wire.actual_cost_amount ?? null,
        actualCostCurrencyCode: wire.actual_cost_currency_code ?? null,
        actualUnitCostAmount: wire.actual_unit_cost_amount ?? null,
        actualCostStatus: wire.actual_cost_status ?? null,
        valuationNote: wire.valuation_note ?? null,
    };
}

function mapProductionOrderLine(wire: WireProductionOrderLine): ProductionOrderLine {
    const line: ProductionOrderLine = {
        id: wire.id,
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        ingredientId: wire.ingredient_id,
        lineKind: wire.line_kind,
        unitId: wire.unit_id,
        stockItemCode: wire.stock_item_code,
        stockItemNameEn: wire.stock_item_name_en,
        unitCode: wire.unit_code,
        requiredQuantity: wire.required_quantity,
        reservedQuantity: wire.reserved_quantity,
        consumedQuantity: wire.consumed_quantity,
        wasteQuantity: wire.waste_quantity,
        sourceRecipeVersionId: wire.source_recipe_version_id,
        displayOrder: wire.display_order,
    };

    if (!('estimated_unit_cost_amount' in wire)) return line;

    return {
        ...line,
        estimatedUnitCostAmount: wire.estimated_unit_cost_amount ?? null,
        costSource: wire.cost_source ?? null,
        fallbackUnitCostAmount: wire.fallback_unit_cost_amount ?? null,
        actualUnitCostAmount: wire.actual_unit_cost_amount ?? null,
        costCurrencyCode: wire.cost_currency_code ?? null,
    };
}

function mapProductionPlanLine(wire: WireProductionPlanLine): ProductionPlanLine {
    const line: ProductionPlanLine = {
        stockItemId: StockItemId.unsafe(wire.stock_item_id),
        ingredientId: wire.ingredient_id,
        lineKind: wire.line_kind,
        unitId: wire.unit_id,
        stockItemCode: wire.stock_item_code,
        stockItemNameEn: wire.stock_item_name_en,
        unitCode: wire.unit_code,
        required: wire.required,
        onHand: wire.on_hand,
        reserved: wire.reserved,
        available: wire.available,
        missing: wire.missing,
    };

    if (!('cost_source' in wire)) return line;

    return {
        ...line,
        estimatedUnitCostAmount: wire.estimated_unit_cost_amount ?? null,
        estimatedLineCostAmount: wire.estimated_line_cost_amount ?? null,
        currencyCode: wire.currency_code ?? null,
        costSource: wire.cost_source,
        effectiveFrom: wire.effective_from ?? null,
    };
}

function mapProductionPlan(wire: WireProductionPlan): ProductionPlan {
    const plan: ProductionPlan = {
        batchFactor: wire.batch_factor,
        ingredients: wire.ingredients.map(mapProductionPlanLine),
        packaging: wire.packaging.map(mapProductionPlanLine),
        // Passed through in the server's own casing: the reason codes are a
        // vocabulary rather than a shape, looked up for a label and never
        // destructured, and camel-casing them here would invent client-side
        // names for codes the server owns and may extend.
        notComputable: wire.not_computable.map((hole) => ({
            reasonCode: hole.reason_code,
            detail: hole.detail,
        })),
        shortLineCount: wire.short_line_count,
        isConfirmable: wire.is_confirmable,
    };

    if (!('estimated_cost_amount' in wire)) return plan;

    return {
        ...plan,
        estimatedCostAmount: wire.estimated_cost_amount ?? null,
        currencyCode: wire.currency_code ?? null,
        uncostedLineCount: wire.uncosted_line_count ?? 0,
        currencyConflict: wire.currency_conflict ?? false,
        weeklyPricePublicationId: wire.weekly_price_publication_id ?? null,
    };
}

/**
 * A batch detail envelope: the order, its lines, and the plan when it has none.
 *
 * `plan` is null once lines exist, and that is the server's decision rather than this mapper's — a
 * confirmed batch's lines are what the kitchen agreed to, and a live plan beside them would be a
 * second answer to the same question.
 */
/**
 * The five batch edges, which differ only in a path segment and a body.
 *
 * `If-Match` is mandatory on every one of them: two people share a production desk and can both see
 * the same batch, so confirming something somebody else has already started is not hypothetical. A
 * stale validator comes back `409 resource.conflict` carrying the current version, which is what
 * lets a screen offer "reload" without a second round trip.
 */
async function transitionProductionOrder(
    transport: Transport,
    productionOrderId: ProductionOrderId,
    edge: 'confirm' | 'start' | 'complete' | 'abandon' | 'cancel',
    lockVersion: number,
    body?: Record<string, unknown>,
): Promise<ProductionOrderDetail> {
    const envelope = await transport.requestEnvelope<{
        readonly production_order: WireProductionOrder;
        readonly lines: readonly WireProductionOrderLine[];
    }>({
        method: 'POST',
        path: `/catalogue/production/orders/${encodeURIComponent(String(productionOrderId))}/${edge}`,
        headers: { 'If-Match': `"${lockVersion}"` },
        ...(body === undefined ? {} : { body }),
    });

    return mapProductionOrderDetail(envelope.data);
}

/**
 * The completion report, with every optional field omitted rather than nulled.
 *
 * Omission is meaningful on two of them: a shelf absent from `consumed` means "as planned" rather
 * than "nothing", and one absent from `waste` means none. Sending nulls would make the server
 * choose between reading them as zero and rejecting them, and neither is what a cook meant.
 */
function batchReportBody(request: CompleteProductionOrderRequest): Record<string, unknown> {
    return {
        produced_quantity: request.producedQuantity,
        ...(request.rejectedQuantity == null
            ? {}
            : { rejected_quantity: request.rejectedQuantity }),
        ...(request.consumed === undefined ? {} : { consumed: request.consumed }),
        ...(request.waste === undefined ? {} : { waste: request.waste }),
        ...(request.productionDate == null ? {} : { production_date: request.productionDate }),
        ...(request.storageLocation == null ? {} : { storage_location: request.storageLocation }),
        ...(request.expiryDate == null ? {} : { expiry_date: request.expiryDate }),
        ...(request.notes == null ? {} : { notes: request.notes }),
    };
}

function mapCookingTemperature(row: WireCookingTemperature): CookingTemperature {
    return {
        id: row.id,
        batchLabel: row.batch_label,
        recipe: row.recipe,
        celsius: row.celsius,
        note: row.note,
        recordedByName: row.recorded_by_name,
        recordedAt: row.recorded_at as IsoDateTime,
    };
}

function mapProductionOrderDetail(data: {
    readonly production_order: WireProductionOrder;
    readonly lines?: readonly WireProductionOrderLine[];
    readonly plan?: WireProductionPlan;
    readonly cooking_temperatures?: readonly WireCookingTemperature[];
    readonly costs_visible?: boolean;
}): ProductionOrderDetail {
    return {
        order: mapProductionOrder(data.production_order),
        lines: (data.lines ?? []).map(mapProductionOrderLine),
        plan: data.plan === undefined ? null : mapProductionPlan(data.plan),
        coreTemperatures: (data.cooking_temperatures ?? []).map(mapCookingTemperature),
        costsVisible: 'estimated_cost_amount' in data.production_order,
    };
}

function mapQualityCheck(wire: WireQualityCheck): QualityCheck {
    return {
        id: QualityCheckId.unsafe(wire.id),
        subjectType: wire.subject_type,
        subjectId: wire.subject_id,
        subjectLabel: wire.subject_label ?? null,
        subjectDetail: wire.subject_detail ?? null,
        status: wire.status,
    };
}

/**
 * Ids per `item-purchases/latest` request.
 *
 * The endpoint takes 200 — but 200 uuids as `stock_item_ids[]` is an ~11.7 KB request line, and
 * nginx refuses anything past 8 KB with a `414` before the application sees it. So the page's ids
 * travel in URL-sized batches and the caller still gets one list. Raising a proxy buffer would fix
 * one deployment; this fixes every one.
 */
const LATEST_PURCHASE_BATCH = 50;

export function createApiKitchenOpsRepository(transport: Transport): KitchenOpsRepository {
    return {
        async listIngredientBarcodes(ingredientId): Promise<readonly IngredientBarcode[]> {
            const envelope = await transport.requestEnvelope<readonly WireIngredientBarcode[]>({
                method: 'GET',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/barcodes`,
            });
            return envelope.data.map(mapIngredientBarcode);
        },

        async addIngredientBarcode(
            ingredientId,
            request: AddIngredientBarcodeRequest,
        ): Promise<IngredientBarcode> {
            const envelope = await transport.requestEnvelope<{
                readonly barcode: WireIngredientBarcode;
            }>({
                method: 'POST',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/barcodes`,
                body: {
                    origin: request.origin,
                    ...(request.code === undefined ? {} : { code: request.code }),
                    ...barcodePackBody(request),
                },
            });
            return mapIngredientBarcode(envelope.data.barcode);
        },

        async removeIngredientBarcode(ingredientId, barcodeId): Promise<void> {
            await transport.requestVoid({
                method: 'DELETE',
                path: `/catalogue/ingredients/${encodeURIComponent(String(ingredientId))}/barcodes/${encodeURIComponent(barcodeId)}`,
            });
        },

        async linkIngredientBarcodeAtReceiving(
            request: LinkIngredientBarcodeRequest,
        ): Promise<IngredientBarcode> {
            const envelope = await transport.requestEnvelope<{
                readonly barcode: WireIngredientBarcode;
            }>({
                method: 'POST',
                path: '/catalogue/inventory/ingredient-barcodes',
                body: {
                    ingredient_id: String(request.ingredientId),
                    code: request.code,
                    ...barcodePackBody(request),
                },
            });
            return mapIngredientBarcode(envelope.data.barcode);
        },

        async scanIngredientBarcode(scan: BarcodeScan): Promise<IngredientBarcodeScan> {
            const params = new URLSearchParams({ code: scan.data });
            if (scan.symbology !== null) params.set('symbology', scan.symbology);
            const envelope = await transport.requestEnvelope<{
                readonly scan: WireIngredientBarcodeScan;
            }>({ method: 'GET', path: `/catalogue/ingredient-barcodes/scan?${params.toString()}` });
            return mapIngredientBarcodeScan(envelope.data.scan);
        },

        async listStockItems(): Promise<readonly StockItem[]> {
            const envelope = await transport.requestEnvelope<{
                readonly stock_items: readonly WireStockItem[];
            }>({ method: 'GET', path: '/catalogue/inventory/items' });
            return envelope.data.stock_items.map(mapStockItem);
        },

        async listStockLevels(): Promise<readonly StockLevel[]> {
            const envelope = await transport.requestEnvelope<{
                readonly levels: readonly WireStockLevel[];
            }>({ method: 'GET', path: '/catalogue/inventory/levels' });
            return envelope.data.levels.map(mapStockLevel);
        },

        async recordStockAdjustment(request: StockAdjustmentRequest): Promise<StockMovement> {
            const envelope = await transport.requestEnvelope<{
                readonly movement: WireStockMovement;
            }>({
                method: 'POST',
                path: '/catalogue/inventory/adjustments',
                body: {
                    branch_id: String(request.branchId),
                    stock_item_id: String(request.stockItemId),
                    quantity_delta: request.quantityDelta,
                    ...(request.notes === undefined ? {} : { notes: request.notes }),
                },
            });
            return mapStockMovement(envelope.data.movement);
        },

        async getStockActivity(window: ActivityWindow): Promise<StockActivity> {
            const envelope = await transport.requestEnvelope<StockActivityEnvelope['data']>({
                method: 'GET',
                path: `/catalogue/stock-activity?from=${window.from}&to=${window.to}`,
            });
            const { movements, waste, unvalued_waste_count: unvaluedWasteCount } = envelope.data;

            return {
                movements: movements.map((row) => ({
                    id: row.id,
                    at: row.at as IsoDateTime,
                    itemName: row.item_name,
                    unit: row.unit,
                    reason: row.reason,
                    quantityDelta: row.quantity_delta,
                    costMinor: row.cost_minor,
                    currencyCode: row.currency_code as CurrencyCode | null,
                    notes: row.notes,
                    wasteReason: row.waste_reason,
                    orderId: row.order_id,
                    orderNumber: row.order_number,
                    wastedOrder: row.wasted_order,
                    attributed: row.attributed,
                    actorName: row.actor_name,
                })),
                waste: waste.map((total) => ({
                    currencyCode: total.currency_code as CurrencyCode,
                    amountMinor: total.amount_minor,
                })),
                unvaluedWasteCount,
                truncated: (envelope.meta as StockActivityEnvelope['meta']).truncated,
            };
        },

        async getActivity(window: ActivityWindow): Promise<ActivityPage> {
            const envelope = await transport.requestEnvelope<KitchenActivityEnvelope['data']>({
                method: 'GET',
                path: `/catalogue/activity?from=${window.from}&to=${window.to}`,
            });

            return {
                entries: envelope.data.map((row) => ({
                    id: row.id,
                    at: row.at as IsoDateTime,
                    action: row.action,
                    actorName: row.actor_name,
                    subjectType: row.subject_type,
                    orderId: row.order_id,
                    orderNumber: row.order_number,
                    metadata: row.metadata,
                })),
                truncated: (envelope.meta as KitchenActivityEnvelope['meta']).truncated,
            };
        },

        async recordStockWaste(request: StockWasteRequest): Promise<StockMovement> {
            const envelope = await transport.requestEnvelope<{
                readonly movement: WireStockMovement;
            }>({
                method: 'POST',
                path: '/catalogue/inventory/waste',
                body: {
                    branch_id: String(request.branchId),
                    stock_item_id: String(request.stockItemId),
                    quantity: request.quantity,
                    reason: request.reason,
                    notes: request.notes,
                },
            });
            return mapStockMovement(envelope.data.movement);
        },

        async recordStockCount(request: StockCountRequest): Promise<StockMovement> {
            const envelope = await transport.requestEnvelope<{
                readonly movement: WireStockMovement;
            }>({
                method: 'POST',
                path: '/catalogue/inventory/counts',
                body: {
                    branch_id: String(request.branchId),
                    stock_item_id: String(request.stockItemId),
                    counted_quantity: request.countedQuantity,
                    ...(request.notes === undefined ? {} : { notes: request.notes }),
                },
            });
            return mapStockMovement(envelope.data.movement);
        },

        async setStockThreshold(request: SetStockThresholdRequest): Promise<StockLevel> {
            const envelope = await transport.requestEnvelope<{
                readonly level: WireStockLevel;
            }>({
                method: 'PATCH',
                path: '/catalogue/inventory/threshold',
                body: {
                    branch_id: String(request.branchId),
                    stock_item_id: String(request.stockItemId),
                    reorder_threshold: request.reorderThreshold,
                    ...(request.parLevel === undefined ? {} : { par_level: request.parLevel }),
                },
            });
            return mapStockLevel(envelope.data.level);
        },

        async setSupplierTva(ingredientId: IngredientId, tvaApplies: boolean): Promise<void> {
            await transport.requestEnvelope<{ readonly tva_applies: boolean }>({
                method: 'PATCH',
                path: '/catalogue/inventory/tva',
                body: { ingredient_id: String(ingredientId), tva_applies: tvaApplies },
            });
        },

        async countLowStockLevels(): Promise<number> {
            const envelope = await transport.requestEnvelope<{
                readonly count: number;
            }>({ method: 'GET', path: '/catalogue/inventory/low-stock-count' });
            return envelope.data.count;
        },

        async listSuppliers(filter: SupplierFilter = {}): Promise<readonly Supplier[]> {
            const params = new URLSearchParams();
            if (filter.includeArchived === true) params.set('include_archived', 'true');

            const query = params.toString();
            const envelope = await transport.requestEnvelope<{
                readonly suppliers: readonly WireSupplier[];
            }>({
                method: 'GET',
                path: `/catalogue/procurement/suppliers${query === '' ? '' : `?${query}`}`,
            });
            return envelope.data.suppliers.map(mapSupplier);
        },

        async getSupplier(supplierId): Promise<SupplierDetail> {
            const envelope = await transport.requestEnvelope<{
                readonly supplier: WireSupplierDetail;
            }>({
                method: 'GET',
                path: `/catalogue/procurement/suppliers/${encodeURIComponent(String(supplierId))}`,
            });
            return mapSupplierDetail(envelope.data.supplier);
        },

        async createSupplier(request: CreateSupplierRequest): Promise<Supplier> {
            const envelope = await transport.requestEnvelope<{
                readonly supplier: WireSupplier;
            }>({
                method: 'POST',
                path: '/catalogue/procurement/suppliers',
                body: { name_en: request.nameEn, ...wireSupplierFields(request) },
            });
            return mapSupplier(envelope.data.supplier);
        },

        async updateSupplier(supplierId, request: UpdateSupplierRequest): Promise<Supplier> {
            const envelope = await transport.requestEnvelope<{
                readonly supplier: WireSupplier;
            }>({
                method: 'PATCH',
                path: `/catalogue/procurement/suppliers/${encodeURIComponent(String(supplierId))}`,
                body: {
                    ...(request.nameEn === undefined ? {} : { name_en: request.nameEn }),
                    ...wireSupplierFields(request),
                },
            });
            return mapSupplier(envelope.data.supplier);
        },

        async archiveSupplier(supplierId): Promise<Supplier> {
            const envelope = await transport.requestEnvelope<{
                readonly supplier: WireSupplier;
            }>({
                method: 'POST',
                path: `/catalogue/procurement/suppliers/${encodeURIComponent(String(supplierId))}/archive`,
            });
            return mapSupplier(envelope.data.supplier);
        },

        async restoreSupplier(supplierId): Promise<Supplier> {
            const envelope = await transport.requestEnvelope<{
                readonly supplier: WireSupplier;
            }>({
                method: 'POST',
                path: `/catalogue/procurement/suppliers/${encodeURIComponent(String(supplierId))}/restore`,
            });
            return mapSupplier(envelope.data.supplier);
        },

        async replaceSupplierContacts(
            supplierId,
            request: ReplaceSupplierContactsRequest,
        ): Promise<readonly SupplierContact[]> {
            const envelope = await transport.requestEnvelope<{
                readonly contacts: readonly WireSupplierContact[];
            }>({
                method: 'PUT',
                path: `/catalogue/procurement/suppliers/${encodeURIComponent(String(supplierId))}/contacts`,
                body: { contacts: request.contacts.map(wireSupplierContact) },
            });
            return envelope.data.contacts.map(mapSupplierContact);
        },

        async upsertSupplierLink(request: UpsertSupplierLinkRequest): Promise<SupplierLink> {
            const envelope = await transport.requestEnvelope<{
                readonly supplier_link: WireSupplierLink;
            }>({
                method: 'PUT',
                path: '/catalogue/procurement/supplier-links',
                body: {
                    supplier_id: String(request.supplierId),
                    stock_item_id: String(request.stockItemId),
                    // `undefined → omit` is what keeps "leave this alone" distinct from "clear
                    // this": the server keys both fields on presence, not on null.
                    ...(request.isPreferred === undefined
                        ? {}
                        : { is_preferred: request.isPreferred }),
                    ...(request.supplierItemRef === undefined
                        ? {}
                        : { supplier_item_ref: request.supplierItemRef }),
                },
            });
            return mapSupplierLink(envelope.data.supplier_link);
        },

        async deleteSupplierLink(request: DeleteSupplierLinkRequest): Promise<void> {
            // The identifying pair travels in the query string, where every other delete in this
            // API names its subject — a `DELETE` body is the one shape the platform never uses.
            const params = new URLSearchParams({
                supplier_id: String(request.supplierId),
                stock_item_id: String(request.stockItemId),
            });

            await transport.requestVoid({
                method: 'DELETE',
                path: `/catalogue/procurement/supplier-links?${params.toString()}`,
            });
        },

        async listItemLatestPurchases(
            stockItemIds: readonly StockItemId[],
        ): Promise<readonly ItemLatestPurchase[]> {
            const batches: Promise<readonly ItemLatestPurchase[]>[] = [];

            for (let from = 0; from < stockItemIds.length; from += LATEST_PURCHASE_BATCH) {
                const params = new URLSearchParams();
                for (const stockItemId of stockItemIds.slice(from, from + LATEST_PURCHASE_BATCH)) {
                    params.append('stock_item_ids[]', String(stockItemId));
                }

                batches.push(
                    transport
                        .requestEnvelope<{
                            readonly purchases: readonly WireItemLatestPurchase[];
                        }>({
                            method: 'GET',
                            path: `/catalogue/procurement/item-purchases/latest?${params.toString()}`,
                        })
                        .then((envelope) => envelope.data.purchases.map(mapItemLatestPurchase)),
                );
            }

            return (await Promise.all(batches)).flat();
        },

        async countSupplyNeeds(branchId: BranchId): Promise<SupplyNeedsCount> {
            // The branch travels in the query string rather than the `X-Branch-Id` header every
            // other level read narrows by: this is the branch being *asked about*, and a manager
            // holding an organisation-wide membership has no header branch to ask with.
            const params = new URLSearchParams({ branch_id: String(branchId) });

            const envelope = await transport.requestEnvelope<{
                readonly count: number;
                readonly out_of_stock_count: number;
                readonly low_stock_count: number;
            }>({
                method: 'GET',
                path: `/catalogue/procurement/supply-needs/count?${params.toString()}`,
            });

            return {
                count: envelope.data.count,
                outOfStockCount: envelope.data.out_of_stock_count,
                lowStockCount: envelope.data.low_stock_count,
            };
        },

        async getOrderProposal(
            branchId: BranchId,
            stockItemIds: readonly StockItemId[] = [],
        ): Promise<OrderProposal> {
            const params = new URLSearchParams({ branch_id: String(branchId) });
            for (const stockItemId of stockItemIds) {
                params.append('stock_item_ids[]', String(stockItemId));
            }

            const envelope = await transport.requestEnvelope<{
                readonly items: readonly WireOrderProposalItem[];
            }>({
                method: 'GET',
                path: `/catalogue/procurement/order-proposal?${params.toString()}`,
            });

            const meta = envelope.meta as Partial<{
                readonly branch_id: string;
                readonly out_of_stock_count: number;
                readonly low_stock_count: number;
                readonly unassigned_count: number;
                readonly requested_item_count: number;
            }>;

            return {
                // Never re-sorted. The server's order — out of stock, then low, then requested — is
                // the answer the builder renders, and a client sort would silently rewrite it.
                items: envelope.data.items.map(mapOrderProposalItem),
                branchId,
                outOfStockCount: meta.out_of_stock_count ?? 0,
                lowStockCount: meta.low_stock_count ?? 0,
                unassignedCount: meta.unassigned_count ?? 0,
                requestedItemCount: meta.requested_item_count ?? 0,
            };
        },

        async listPurchaseOrders(
            filter: PurchaseOrderFilter = {},
        ): Promise<CursorPage<PurchaseOrder>> {
            const params = new URLSearchParams();
            if (filter.status !== undefined) params.set('status', filter.status);
            if (filter.supplierId !== undefined) {
                params.set('supplier_id', String(filter.supplierId));
            }
            // A batch read rather than a filter: several orders as one request, which is what a
            // print preview of four issued orders needs.
            for (const id of filter.ids ?? []) {
                params.append('ids[]', String(id));
            }
            if (filter.cursor !== undefined) params.set('cursor', filter.cursor);
            if (filter.limit !== undefined) params.set('limit', String(filter.limit));

            const query = params.toString();
            const envelope = await transport.requestEnvelope<{
                readonly purchase_orders: readonly WirePurchaseOrder[];
            }>({
                method: 'GET',
                path: `/catalogue/procurement/purchase-orders${query === '' ? '' : `?${query}`}`,
            });

            // Keyset meta only. A keyset never counts its total, so `totalCount` stays null — and a
            // screen that wants to say "12 orders" has to say "12 on this page" or say nothing.
            const meta = (envelope.meta ?? {}) as {
                readonly next_cursor?: string | null;
                readonly has_more?: boolean;
            };

            return {
                items: envelope.data.purchase_orders.map(mapPurchaseOrder),
                nextCursor: meta.next_cursor ?? null,
                hasMore: meta.has_more ?? false,
                totalCount: null,
            };
        },

        async getPurchaseOrder(purchaseOrderId): Promise<PurchaseOrder> {
            const envelope = await transport.requestEnvelope<{
                readonly purchase_order: WirePurchaseOrder;
            }>({
                method: 'GET',
                path: `/catalogue/procurement/purchase-orders/${encodeURIComponent(String(purchaseOrderId))}`,
            });
            return mapPurchaseOrder(envelope.data.purchase_order);
        },

        async createPurchaseOrders(
            request: CreatePurchaseOrdersRequest,
        ): Promise<readonly PurchaseOrder[]> {
            const envelope = await transport.requestEnvelope<{
                readonly purchase_orders: readonly WirePurchaseOrder[];
            }>({
                method: 'POST',
                path: '/catalogue/procurement/purchase-orders',
                body: {
                    orders: request.orders.map((order) => ({
                        supplier_id: String(order.supplierId),
                        branch_id: String(order.branchId),
                        lines: order.lines.map(wirePurchaseOrderLine),
                    })),
                },
            });
            // In request order, which is why this is a plain array rather than a page: the caller
            // confirmed a grouping preview and the answer lines up with it row for row.
            return envelope.data.purchase_orders.map(mapPurchaseOrder);
        },

        async updatePurchaseOrder(
            purchaseOrderId,
            request: UpdatePurchaseOrderRequest,
        ): Promise<PurchaseOrder> {
            const envelope = await transport.requestEnvelope<{
                readonly purchase_order: WirePurchaseOrder;
            }>({
                method: 'PATCH',
                path: `/catalogue/procurement/purchase-orders/${encodeURIComponent(String(purchaseOrderId))}`,
                body: {
                    // `undefined → omit` is what keeps "leave this alone" distinct from "clear
                    // this": the server keys both fields on presence, not on null.
                    ...(request.notes === undefined ? {} : { notes: request.notes }),
                    ...(request.lines === undefined
                        ? {}
                        : { lines: request.lines.map(wirePurchaseOrderLine) }),
                },
            });
            return mapPurchaseOrder(envelope.data.purchase_order);
        },

        async issuePurchaseOrder(purchaseOrderId): Promise<PurchaseOrder> {
            const envelope = await transport.requestEnvelope<{
                readonly purchase_order: WirePurchaseOrder;
            }>({
                method: 'POST',
                path: `/catalogue/procurement/purchase-orders/${encodeURIComponent(String(purchaseOrderId))}/issue`,
            });
            return mapPurchaseOrder(envelope.data.purchase_order);
        },

        async cancelPurchaseOrder(purchaseOrderId): Promise<PurchaseOrder> {
            const envelope = await transport.requestEnvelope<{
                readonly purchase_order: WirePurchaseOrder;
            }>({
                method: 'POST',
                path: `/catalogue/procurement/purchase-orders/${encodeURIComponent(String(purchaseOrderId))}/cancel`,
            });
            return mapPurchaseOrder(envelope.data.purchase_order);
        },

        async getProcurementReference(): Promise<ProcurementReference> {
            const envelope = await transport.requestEnvelope<WireProcurementReference>({
                method: 'GET',
                path: '/catalogue/procurement/reference',
            });
            return mapProcurementReference(envelope.data);
        },

        async listGoodsReceipts(filter: GoodsReceiptFilter = {}): Promise<readonly GoodsReceipt[]> {
            const params = new URLSearchParams();
            if (filter.supplierLot !== undefined && filter.supplierLot !== '') {
                params.set('supplier_lot', filter.supplierLot);
            }
            if (filter.from !== undefined && filter.from !== '') params.set('from', filter.from);
            if (filter.to !== undefined && filter.to !== '') params.set('to', filter.to);
            const encoded = params.toString();
            const query = encoded === '' ? '' : `?${encoded}`;
            const envelope = await transport.requestEnvelope<{
                readonly goods_receipts: readonly WireGoodsReceipt[];
            }>({ method: 'GET', path: `/catalogue/procurement/goods-receipts${query}` });
            return envelope.data.goods_receipts.map(mapGoodsReceipt);
        },

        async getGoodsReceipt(goodsReceiptId: GoodsReceiptId): Promise<GoodsReceiptDetail> {
            const envelope = await transport.requestEnvelope<{
                readonly goods_receipt: WireGoodsReceiptDetail;
            }>({
                method: 'GET',
                path: `/catalogue/procurement/goods-receipts/${encodeURIComponent(String(goodsReceiptId))}`,
            });
            return mapGoodsReceiptDetail(envelope.data.goods_receipt);
        },

        async postGoodsReceipt(request: PostGoodsReceiptRequest): Promise<GoodsReceiptResult> {
            const envelope = await transport.requestEnvelope<{
                readonly goods_receipt: {
                    readonly id: string;
                    readonly received_on: string | null;
                    readonly cost_status: GoodsReceiptResult['costStatus'];
                };
            }>({
                method: 'POST',
                path: '/catalogue/procurement/goods-receipts',
                body: {
                    branch_id: String(request.branchId),
                    ...(request.supplierId === undefined
                        ? {}
                        : {
                              supplier_id:
                                  request.supplierId === null ? null : String(request.supplierId),
                          }),
                    ...(request.documentRef === undefined
                        ? {}
                        : { document_ref: request.documentRef }),
                    ...(request.supplierInvoiceRef === undefined
                        ? {}
                        : { supplier_invoice_ref: request.supplierInvoiceRef }),
                    ...(request.invoiceDate === undefined
                        ? {}
                        : { invoice_date: request.invoiceDate }),
                    ...(request.receivedOn === undefined
                        ? {}
                        : { received_on: request.receivedOn }),
                    ...(request.varianceNote === undefined
                        ? {}
                        : { variance_note: request.varianceNote }),
                    ...(request.purchaseOrderId === undefined
                        ? {}
                        : {
                              purchase_order_id:
                                  request.purchaseOrderId === null
                                      ? null
                                      : String(request.purchaseOrderId),
                          }),
                    ...(request.discountAmount === undefined
                        ? {}
                        : { discount_amount: request.discountAmount }),
                    ...(request.deliveryAmount === undefined
                        ? {}
                        : { delivery_amount: request.deliveryAmount }),
                    ...(request.otherChargesAmount === undefined
                        ? {}
                        : { other_charges_amount: request.otherChargesAmount }),
                    ...(request.invoiceTotalAmount === undefined
                        ? {}
                        : { invoice_total_amount: request.invoiceTotalAmount }),
                    ...(request.overReceiptConfirmed === undefined
                        ? {}
                        : { over_receipt_confirmed: request.overReceiptConfirmed }),
                    ...(request.closeShort === undefined
                        ? {}
                        : { close_short: request.closeShort }),
                    ...(request.closeShortReason === undefined
                        ? {}
                        : { close_short_reason: request.closeShortReason }),
                    lines: request.lines.map((line) => ({
                        stock_item_id: String(line.stockItemId),
                        ...(line.purchaseOrderLineId === undefined ||
                        line.purchaseOrderLineId === null
                            ? {}
                            : { purchase_order_line_id: line.purchaseOrderLineId }),
                        quantity: line.quantity,
                        ...(line.unitId === undefined || line.unitId === null
                            ? {}
                            : { unit_id: String(line.unitId) }),
                        ...(line.unitPriceAmount === undefined || line.unitPriceAmount === null
                            ? {}
                            : { unit_price_amount: line.unitPriceAmount }),
                        ...(line.costCurrencyCode === undefined || line.costCurrencyCode === null
                            ? {}
                            : { cost_currency_code: line.costCurrencyCode }),
                        ...(line.gtin === undefined || line.gtin === null
                            ? {}
                            : { gtin: line.gtin }),
                        ...(line.supplierLot === undefined || line.supplierLot === null
                            ? {}
                            : { supplier_lot: line.supplierLot }),
                        ...(line.expiresOn === undefined || line.expiresOn === null
                            ? {}
                            : { expires_on: line.expiresOn }),
                        ...(line.bestBeforeOn === undefined || line.bestBeforeOn === null
                            ? {}
                            : { best_before_on: line.bestBeforeOn }),
                        // Always a boolean: an explicit `false` is a line bought without TVA.
                        tva: line.tva,
                    })),
                },
            });
            return {
                id: GoodsReceiptId.unsafe(envelope.data.goods_receipt.id),
                receivedOn: envelope.data.goods_receipt.received_on,
                costStatus: envelope.data.goods_receipt.cost_status,
            };
        },

        async listReceivableOrders(
            filter: ReceivableOrderFilter,
        ): Promise<readonly ReceivableOrder[]> {
            const params = new URLSearchParams({ branch_id: String(filter.branchId) });
            if (filter.supplierId !== undefined) {
                params.set('supplier_id', String(filter.supplierId));
            }

            const envelope = await transport.requestEnvelope<{
                readonly receivable_orders: readonly WireReceivableOrder[];
            }>({
                method: 'GET',
                path: `/catalogue/procurement/receivable-orders?${params.toString()}`,
            });
            return envelope.data.receivable_orders.map(mapReceivableOrder);
        },

        async listUnpricedReceipts(
            filter: UnpricedReceiptFilter = {},
        ): Promise<CursorPage<UnpricedReceipt>> {
            const params = new URLSearchParams();
            if (filter.branchId !== undefined) params.set('branch_id', String(filter.branchId));
            if (filter.supplierId !== undefined) {
                params.set('supplier_id', String(filter.supplierId));
            }
            if (filter.cursor !== undefined) params.set('cursor', filter.cursor);
            if (filter.limit !== undefined) params.set('limit', String(filter.limit));

            const query = params.toString();
            const envelope = await transport.requestEnvelope<{
                readonly unpriced_receipts: readonly WireUnpricedReceipt[];
            }>({
                method: 'GET',
                path: `/catalogue/procurement/unpriced-receipts${query === '' ? '' : `?${query}`}`,
            });

            const meta = (envelope.meta ?? {}) as {
                readonly next_cursor?: string | null;
                readonly has_more?: boolean;
            };

            return {
                items: envelope.data.unpriced_receipts.map(mapUnpricedReceipt),
                nextCursor: meta.next_cursor ?? null,
                hasMore: meta.has_more ?? false,
                totalCount: null,
            };
        },

        async completeReceiptPrices(
            goodsReceiptId: GoodsReceiptId,
            request: CompleteReceiptPricesRequest,
        ): Promise<GoodsReceiptDetail> {
            const envelope = await transport.requestEnvelope<{
                readonly goods_receipt: WireGoodsReceiptDetail;
            }>({
                method: 'POST',
                path: `/catalogue/procurement/goods-receipts/${encodeURIComponent(String(goodsReceiptId))}/complete-prices`,
                body: {
                    lines: request.lines.map((line) => ({
                        goods_receipt_line_id: line.goodsReceiptLineId,
                        unit_price_amount: line.unitPriceAmount,
                        ...(line.lineTotalAmount === undefined || line.lineTotalAmount === null
                            ? {}
                            : { line_total_amount: line.lineTotalAmount }),
                        cost_currency_code: line.costCurrencyCode,
                    })),
                },
            });
            return mapGoodsReceiptDetail(envelope.data.goods_receipt);
        },

        async listPurchasesLedger(
            filter: PurchaseLedgerFilter = {},
        ): Promise<CursorPage<PurchaseLedgerLine>> {
            const params = new URLSearchParams();
            if (filter.from !== undefined) params.set('from', filter.from);
            if (filter.to !== undefined) params.set('to', filter.to);
            if (filter.supplierId !== undefined)
                params.set('supplier_id', String(filter.supplierId));
            if (filter.ingredientId !== undefined) {
                params.set('ingredient_id', String(filter.ingredientId));
            }
            if (filter.stockItemId !== undefined) {
                params.set('stock_item_id', String(filter.stockItemId));
            }
            if (filter.branchId !== undefined) params.set('branch_id', String(filter.branchId));
            if (filter.purchaseOrderId !== undefined) {
                params.set('purchase_order_id', String(filter.purchaseOrderId));
            }
            if (filter.costStatus !== undefined) params.set('cost_status', filter.costStatus);
            if (filter.cursor !== undefined) params.set('cursor', filter.cursor);
            if (filter.limit !== undefined) params.set('limit', String(filter.limit));

            const query = params.toString();
            const envelope = await transport.requestEnvelope<{
                readonly purchases: readonly WirePurchaseLedgerLine[];
            }>({
                method: 'GET',
                path: `/catalogue/procurement/purchases-ledger${query === '' ? '' : `?${query}`}`,
            });

            // Keyset meta only — `next_cursor`/`has_more`; a keyset never counts
            // its total, so `totalCount` is null, which the contract reserves.
            const meta = (envelope.meta ?? {}) as {
                readonly next_cursor?: string | null;
                readonly has_more?: boolean;
            };

            return {
                items: envelope.data.purchases.map(mapPurchaseLedgerLine),
                nextCursor: meta.next_cursor ?? null,
                hasMore: meta.has_more ?? false,
                totalCount: null,
            };
        },

        async getSpendSummary(filter: SpendSummaryFilter): Promise<SpendSummary> {
            const params = new URLSearchParams();
            params.set('group_by', filter.groupBy);
            if (filter.from !== undefined) params.set('from', filter.from);
            if (filter.to !== undefined) params.set('to', filter.to);
            if (filter.branchId !== undefined) params.set('branch_id', String(filter.branchId));
            if (filter.supplierId !== undefined) {
                params.set('supplier_id', String(filter.supplierId));
            }
            if (filter.stockItemId !== undefined) {
                params.set('stock_item_id', String(filter.stockItemId));
            }
            // One comma-separated parameter rather than a repeated one, matching the
            // endpoint: an unrecognised token is refused there, so a typo cannot
            // arrive as an empty breakdown that reads like a real answer.
            if (filter.include !== undefined && filter.include.length > 0) {
                params.set('include', filter.include.join(','));
            }

            const envelope = await transport.requestEnvelope<{
                readonly group_by: 'week' | 'month';
                readonly from: string;
                readonly to: string;
                readonly periods: readonly WireSpendSummaryPeriod[];
            }>({
                method: 'GET',
                path: `/catalogue/procurement/spend-summary?${params.toString()}`,
            });

            return {
                groupBy: envelope.data.group_by,
                from: envelope.data.from,
                to: envelope.data.to,
                periods: envelope.data.periods.map(mapSpendSummaryPeriod),
            };
        },

        async getDishMargins(): Promise<DishMargins> {
            const wire = await transport.request<DishMarginsEnvelope['data']>({
                method: 'GET',
                path: '/catalogue/reports/dish-margins',
            });

            return {
                targetPercent: wire.target_percent,
                computedAt: wire.computed_at as IsoDateTime | null,
                dishes: wire.dishes.map((dish) => ({
                    id: dish.id,
                    catalogueItemId: dish.catalogue_item_id,
                    name: { en: dish.name_en, ar: dish.name_ar ?? '' },
                    itemType: dish.item_type,
                    place: dish.place,
                    pack:
                        dish.pack === null
                            ? null
                            : {
                                  variantId: dish.pack.catalogue_item_variant_id,
                                  label: dish.pack.label,
                                  fill: dish.pack.fill,
                              },
                    priceAmount: dish.price_amount,
                    contentsAmount: dish.contents_amount,
                    costAmount: dish.cost_amount,
                    currencyCode: dish.currency_code,
                    marginPercent: dish.margin_percent,
                    withheldReason: dish.withheld_reason as DishMargin['withheldReason'],
                    hasMissingPrices: dish.has_missing_prices,
                    isBelowTarget: dish.is_below_target,
                })),
            };
        },

        async getPayables(): Promise<Payables> {
            return mapPayables(
                await transport.request<PayablesEnvelope['data']>({
                    method: 'GET',
                    path: '/catalogue/procurement/payables',
                }),
            );
        },

        async approvePayablePrice(receiptId: string): Promise<Payables> {
            return mapPayables(
                await transport.request<PayablesEnvelope['data']>({
                    method: 'POST',
                    path: `/catalogue/procurement/payables/${encodeURIComponent(receiptId)}/approve-price`,
                }),
            );
        },

        async payPayable(receiptId: string, reference: string | null): Promise<Payables> {
            return mapPayables(
                await transport.request<PayablesEnvelope['data']>({
                    method: 'POST',
                    path: `/catalogue/procurement/payables/${encodeURIComponent(receiptId)}/pay`,
                    body: { reference },
                }),
            );
        },

        async setPayableDueDate(receiptId: string, dueOn: string | null): Promise<Payables> {
            return mapPayables(
                await transport.request<PayablesEnvelope['data']>({
                    method: 'PUT',
                    path: `/catalogue/procurement/payables/${encodeURIComponent(receiptId)}/due-date`,
                    body: { due_on: dueOn },
                }),
            );
        },

        async listCostReport(
            filter: MonthlyCostReportFilter = {},
        ): Promise<readonly MonthlyCostReportRow[]> {
            const params = new URLSearchParams();
            if (filter.from !== undefined) params.set('from', filter.from);
            if (filter.to !== undefined) params.set('to', filter.to);

            const query = params.toString();
            const envelope = await transport.requestEnvelope<{
                readonly report: readonly WireMonthlyCostReportRow[];
            }>({
                method: 'GET',
                path: `/catalogue/reports/monthly-cost${query === '' ? '' : `?${query}`}`,
            });

            return envelope.data.report.map(mapMonthlyCostReportRow);
        },

        async getKitchenAnalytics(filter: KitchenAnalyticsFilter): Promise<KitchenAnalyticsReport> {
            const params = new URLSearchParams({ from: filter.from, to: filter.to });
            const envelope = await transport.requestEnvelope<WireKitchenAnalyticsReport>({
                method: 'GET',
                path: `/catalogue/reports/kitchen-analytics?${params.toString()}`,
            });

            return mapKitchenAnalyticsReport(envelope.data);
        },

        async listConsumptionExceptions(
            filter: ConsumptionExceptionFilter = {},
        ): Promise<CursorPage<ConsumptionException>> {
            const params = new URLSearchParams();
            if (filter.resolved !== undefined) params.set('resolved', String(filter.resolved));
            if (filter.from !== undefined) params.set('from', filter.from);
            if (filter.to !== undefined) params.set('to', filter.to);
            if (filter.cursor !== undefined) params.set('cursor', filter.cursor);
            if (filter.limit !== undefined) params.set('limit', String(filter.limit));
            if (filter.page !== undefined) params.set('page', String(filter.page));
            if (filter.perPage !== undefined) params.set('per_page', String(filter.perPage));

            const query = params.toString();
            const envelope = await transport.requestEnvelope<{
                readonly exceptions: readonly WireConsumptionException[];
            }>({
                method: 'GET',
                path: `/catalogue/inventory/consumption-exceptions${query === '' ? '' : `?${query}`}`,
            });

            const meta = (envelope.meta ?? {}) as {
                readonly next_cursor?: string | null;
                readonly has_more?: boolean;
                readonly page?: number;
                readonly total_pages?: number;
                readonly total_count?: number;
            };
            const items = envelope.data.exceptions.map(mapConsumptionException);

            // A numbered page (`page` sent) carries its totals and no cursor.
            if (meta.total_count !== undefined) {
                return {
                    items,
                    nextCursor: null,
                    hasMore: (meta.page ?? 1) < (meta.total_pages ?? 1),
                    totalCount: meta.total_count,
                };
            }

            return {
                items,
                nextCursor: meta.next_cursor ?? null,
                hasMore: meta.has_more ?? false,
                totalCount: null,
            };
        },

        async getKitchenSetup(): Promise<KitchenSetup> {
            const envelope = await transport.requestEnvelope<WireKitchenSetup>({
                method: 'GET',
                path: '/kitchen/setup',
            });
            return { isLive: envelope.data.is_live, steps: envelope.data.steps };
        },

        async goLive(): Promise<KitchenSetup> {
            const envelope = await transport.requestEnvelope<WireKitchenSetup>({
                method: 'POST',
                path: '/kitchen/setup/go-live',
            });
            return { isLive: envelope.data.is_live, steps: envelope.data.steps };
        },

        async listBranchClosures(): Promise<readonly BranchClosure[]> {
            const envelope = await transport.requestEnvelope<readonly WireBranchClosure[]>({
                method: 'GET',
                path: '/kitchen/branch-closures',
            });
            return envelope.data.map(mapBranchClosure);
        },

        async addBranchClosure(request: AddBranchClosureRequest): Promise<BranchClosure> {
            const envelope = await transport.requestEnvelope<WireBranchClosure>({
                method: 'POST',
                path: '/kitchen/branch-closures',
                body: {
                    closed_from: request.closedFrom,
                    closed_to: request.closedTo,
                    note: request.note,
                },
            });
            return mapBranchClosure(envelope.data);
        },

        async removeBranchClosure(closureId: string): Promise<void> {
            await transport.request({
                method: 'DELETE',
                path: `/kitchen/branch-closures/${encodeURIComponent(closureId)}`,
            });
        },

        async createBranch(request: CreateBranchRequest): Promise<void> {
            await transport.request({
                method: 'POST',
                path: '/kitchen/branches',
                body: { name: request.name, city: request.city },
            });
        },

        async listDuplicateStock(): Promise<readonly DuplicateStockGroup[]> {
            const envelope = await transport.requestEnvelope<
                readonly {
                    readonly name: string;
                    readonly reason: DuplicateStockGroup['reason'];
                    readonly shelves: readonly {
                        readonly id: string;
                        readonly code: string;
                        readonly unit_code: string;
                        readonly quantity: string;
                        readonly has_history: boolean;
                    }[];
                }[]
            >({ method: 'GET', path: '/catalogue/inventory/duplicates' });

            return envelope.data.map((group) => ({
                name: group.name,
                reason: group.reason,
                shelves: group.shelves.map((shelf) => ({
                    id: shelf.id,
                    code: shelf.code,
                    unitCode: shelf.unit_code,
                    quantity: shelf.quantity,
                    hasHistory: shelf.has_history,
                })),
            }));
        },

        async mergeDuplicateStock(keepId: string, dropId: string): Promise<void> {
            await transport.request({
                method: 'POST',
                path: '/catalogue/inventory/duplicates/merge',
                body: { keep_id: keepId, drop_id: dropId },
            });
        },

        async dismissDuplicateStock(stockItemIds: readonly string[]): Promise<void> {
            await transport.request({
                method: 'POST',
                path: '/catalogue/inventory/duplicates/dismiss',
                body: { stock_item_ids: stockItemIds },
            });
        },

        async countUnresolvedConsumptionExceptions(): Promise<number> {
            const envelope = await transport.requestEnvelope<{
                readonly count: number;
            }>({
                method: 'GET',
                path: '/catalogue/inventory/consumption-exceptions/unresolved-count',
            });
            return envelope.data.count;
        },

        async countConsumptionExceptions(): Promise<ConsumptionExceptionTotals> {
            const envelope = await transport.requestEnvelope<{
                readonly count: number;
                readonly resolved_count: number;
            }>({
                method: 'GET',
                path: '/catalogue/inventory/consumption-exceptions/unresolved-count',
            });
            return { unresolved: envelope.data.count, resolved: envelope.data.resolved_count };
        },

        async resolveConsumptionException(
            exceptionId: string,
            request: ResolveConsumptionExceptionRequest = {},
        ): Promise<ConsumptionException> {
            const envelope = await transport.requestEnvelope<{
                readonly exception: WireConsumptionException;
            }>({
                method: 'POST',
                path: `/catalogue/inventory/consumption-exceptions/${encodeURIComponent(exceptionId)}/resolve`,
                body: {
                    ...(request.note === undefined ? {} : { note: request.note }),
                },
            });
            return mapConsumptionException(envelope.data.exception);
        },

        async retryConsumptionException(exceptionId: string): Promise<ConsumptionExceptionRetry> {
            const envelope = await transport.requestEnvelope<{
                readonly exception: WireConsumptionException;
                readonly still_open?: readonly WireConsumptionException[];
            }>({
                method: 'POST',
                path: `/catalogue/inventory/consumption-exceptions/${encodeURIComponent(exceptionId)}/retry`,
            });
            return {
                exception: mapConsumptionException(envelope.data.exception),
                // Optional on the wire so an API from before the field reads as "nothing else open".
                stillOpen: (envelope.data.still_open ?? []).map(mapConsumptionException),
            };
        },

        async listProductionOrders(filters: ProductionOrderFilters = {}) {
            const query = new URLSearchParams();
            if (filters.status !== undefined) query.set('status', filters.status);
            if (filters.branchId !== undefined) query.set('branch_id', String(filters.branchId));
            if (filters.page !== undefined) query.set('page', String(filters.page));
            if (filters.code !== undefined) query.set('code', filters.code);

            const suffix = query.size === 0 ? '' : `?${query.toString()}`;

            const envelope = await transport.requestEnvelope<{
                readonly production_orders: readonly WireProductionOrder[];
            }>({ method: 'GET', path: `/catalogue/production/orders${suffix}` });

            const meta = (envelope.meta ?? {}) as {
                readonly page?: number;
                readonly per_page?: number;
                readonly has_more?: boolean;
                readonly costs_visible?: boolean;
            };

            return {
                orders: envelope.data.production_orders.map(mapProductionOrder),
                page: meta.page ?? 1,
                perPage: meta.per_page ?? envelope.data.production_orders.length,
                // Defaulted to false rather than to "maybe": a pager that offers a
                // next page it cannot fetch is worse than one that stops.
                hasMore: meta.has_more ?? false,
                costsVisible: meta.costs_visible ?? false,
            };
        },

        async getProductionOrder(productionOrderId: ProductionOrderId) {
            const envelope = await transport.requestEnvelope<{
                readonly production_order: WireProductionOrder;
                readonly lines: readonly WireProductionOrderLine[];
                readonly plan?: WireProductionPlan;
            }>({
                method: 'GET',
                path: `/catalogue/production/orders/${encodeURIComponent(String(productionOrderId))}`,
            });
            return mapProductionOrderDetail(envelope.data);
        },

        async getProductionOrderPlan(productionOrderId: ProductionOrderId) {
            const envelope = await transport.requestEnvelope<{
                readonly plan: WireProductionPlan;
            }>({
                method: 'GET',
                path: `/catalogue/production/orders/${encodeURIComponent(String(productionOrderId))}/plan`,
            });
            return mapProductionPlan(envelope.data.plan);
        },

        async getInventoryValue() {
            const envelope = await transport.requestEnvelope<{
                readonly inventory_value: readonly {
                    readonly currency_code: string;
                    readonly value_amount: string;
                    readonly valued_item_count: number;
                }[];
            }>({ method: 'GET', path: '/catalogue/reports/inventory-value' });

            const meta = (envelope.meta ?? {}) as {
                readonly as_of?: string;
                readonly unvalued_item_count?: number;
                readonly is_complete?: boolean;
            };

            return {
                rows: envelope.data.inventory_value.map((row) => ({
                    currencyCode: row.currency_code,
                    valueAmount: row.value_amount,
                    valuedItemCount: row.valued_item_count,
                })),
                asOf: meta.as_of ?? '',
                unvaluedItemCount: meta.unvalued_item_count ?? 0,
                // Defaulted to false rather than true: a valuation whose
                // completeness the server did not state is one to distrust, not
                // one to present as whole.
                isComplete: meta.is_complete ?? false,
            };
        },

        async listPendingProductionValuations() {
            const envelope = await transport.requestEnvelope<{
                readonly production_orders: readonly WireProductionOrder[];
            }>({ method: 'GET', path: '/catalogue/production/valuations-pending' });

            return envelope.data.production_orders.map(mapProductionOrder);
        },

        async getProductionTechnicalSheet(productionOrderId: ProductionOrderId) {
            const envelope = await transport.requestEnvelope<{
                readonly technical_sheet: {
                    readonly production_order: WireProductionOrder;
                    readonly lines: readonly WireProductionOrderLine[];
                    readonly yield: {
                        readonly planned_quantity: string | null;
                        readonly produced_quantity: string | null;
                        readonly rejected_quantity: string | null;
                        readonly usable_quantity: string | null;
                        readonly variance_quantity: string | null;
                        readonly unit_id: string | null;
                    };
                    readonly nutrition_facts: Readonly<Record<string, unknown>> | null;
                    readonly basis: {
                        readonly recipe_version_id: string;
                        readonly confirmed_at: string | null;
                        readonly weekly_price_publication_id: string | null;
                    };
                };
            }>({
                method: 'GET',
                path: `/catalogue/production/orders/${encodeURIComponent(String(productionOrderId))}/technical-sheet`,
            });

            const sheet = envelope.data.technical_sheet;

            return {
                order: mapProductionOrder(sheet.production_order),
                lines: sheet.lines.map(mapProductionOrderLine),
                yield: {
                    plannedQuantity: sheet.yield.planned_quantity,
                    producedQuantity: sheet.yield.produced_quantity,
                    rejectedQuantity: sheet.yield.rejected_quantity,
                    usableQuantity: sheet.yield.usable_quantity,
                    varianceQuantity: sheet.yield.variance_quantity,
                    unitId: sheet.yield.unit_id,
                },
                // Passed through whole. The server's own block is per 100 g by
                // construction, and a nutrient it withheld must stay withheld
                // rather than be defaulted into a total that looks complete.
                nutritionFacts: sheet.nutrition_facts,
                basis: {
                    recipeVersionId: RecipeVersionId.unsafe(sheet.basis.recipe_version_id),
                    confirmedAt: sheet.basis.confirmed_at,
                    weeklyPricePublicationId: sheet.basis.weekly_price_publication_id,
                },
                costsVisible: 'estimated_cost_amount' in sheet.production_order,
            } satisfies ProductionTechnicalSheet;
        },

        async createProductionOrder(request: CreateProductionOrderRequest) {
            const envelope = await transport.requestEnvelope<{
                readonly production_order: WireProductionOrder;
            }>({
                method: 'POST',
                path: '/catalogue/production/orders',
                body: {
                    branch_id: String(request.branchId),
                    recipe_version_id: String(request.recipeVersionId),
                    ...(request.plannedYield == null
                        ? {}
                        : { planned_yield: request.plannedYield }),
                    ...(request.batchFactor == null ? {} : { batch_factor: request.batchFactor }),
                    ...(request.notes == null ? {} : { notes: request.notes }),
                    ...(request.plannedFor == null ? {} : { planned_for: request.plannedFor }),
                },
            });
            return mapProductionOrderDetail(envelope.data);
        },

        async listProductionRequirements(
            filters: OrderDeskRequirementsFilters,
        ): Promise<ProductionRequirements> {
            const query = new URLSearchParams({
                from: filters.from,
                to: filters.to,
                branch_id: String(filters.branchId),
            });

            const envelope = await transport.requestEnvelope<
                ProductionRequirementsEnvelope['data']
            >({
                method: 'GET',
                path: `/catalogue/production/requirements?${query.toString()}`,
            });
            const meta = envelope.meta as ProductionRequirementsEnvelope['meta'];

            return {
                requirements: envelope.data.requirements.map(mapOrderDeskRequirement),
                notComputable: mapOrderDeskNotComputable(envelope.data.not_computable),
                meta: mapOrderDeskRequirementsMeta(meta),
                batchCount: meta.batch_count,
            };
        },

        async createProductionOrders(
            request: CreateProductionOrdersRequest,
        ): Promise<readonly ProductionOrder[]> {
            const envelope = await transport.requestEnvelope<{
                readonly production_orders: readonly WireProductionOrder[];
            }>({
                method: 'POST',
                path: '/catalogue/production/orders/bulk',
                // A fresh key per press: a request the network delivers twice opens the day once.
                headers: { 'Idempotency-Key': generateRequestId() },
                body: {
                    branch_id: String(request.branchId),
                    ...(request.plannedFor == null ? {} : { planned_for: request.plannedFor }),
                    items: request.items.map((item) => ({
                        recipe_version_id: String(item.recipeVersionId),
                        ...(item.plannedYield == null ? {} : { planned_yield: item.plannedYield }),
                        ...(item.batchFactor == null ? {} : { batch_factor: item.batchFactor }),
                        ...(item.notes == null ? {} : { notes: item.notes }),
                    })),
                },
            });
            // In request order: the caller's rows and the answer line up one for one.
            return envelope.data.production_orders.map(mapProductionOrder);
        },

        async confirmProductionOrder(productionOrderId: ProductionOrderId, lockVersion: number) {
            return transitionProductionOrder(transport, productionOrderId, 'confirm', lockVersion);
        },

        async startProductionOrder(productionOrderId: ProductionOrderId, lockVersion: number) {
            return transitionProductionOrder(transport, productionOrderId, 'start', lockVersion);
        },

        async completeProductionOrder(
            productionOrderId: ProductionOrderId,
            lockVersion: number,
            request: CompleteProductionOrderRequest,
        ) {
            return transitionProductionOrder(
                transport,
                productionOrderId,
                'complete',
                lockVersion,
                batchReportBody(request),
            );
        },

        async abandonProductionOrder(
            productionOrderId: ProductionOrderId,
            lockVersion: number,
            request: AbandonProductionOrderRequest,
        ) {
            return transitionProductionOrder(transport, productionOrderId, 'abandon', lockVersion, {
                ...batchReportBody(request),
                reason: request.reason,
            });
        },

        async cancelProductionOrder(productionOrderId: ProductionOrderId, lockVersion: number) {
            return transitionProductionOrder(transport, productionOrderId, 'cancel', lockVersion);
        },

        async getTemperatureLog(month: string): Promise<TemperatureLog> {
            const log = await transport.request<WireTemperatureLog>({
                method: 'GET',
                path: `/catalogue/quality-control/temperature-log?month=${encodeURIComponent(month)}`,
            });
            return {
                units: log.units.map((unit) => ({
                    id: unit.id,
                    name: unit.name,
                    kind: unit.kind,
                    minC: unit.min_c,
                    maxC: unit.max_c,
                    active: unit.active,
                })),
                readings: log.readings.map((row) => ({
                    id: row.id,
                    unitId: row.temperature_unit_id,
                    unitName: row.unit_name,
                    readingDate: row.reading_date,
                    slot: row.slot,
                    celsius: row.celsius,
                    outOfRange: row.out_of_range,
                    note: row.note,
                    recordedByName: row.recorded_by_name,
                })),
                cooking: log.cooking.map(mapCookingTemperature),
            };
        },

        async recordTemperature(request: RecordTemperatureRequest) {
            const payload = await transport.request<{
                readonly reading: { readonly out_of_range: boolean };
            }>({
                method: 'POST',
                path: '/catalogue/quality-control/temperature-readings',
                body: {
                    temperature_unit_id: request.unitId,
                    slot: request.slot,
                    celsius: request.celsius,
                    note: request.note,
                },
            });
            return { outOfRange: payload.reading.out_of_range };
        },

        async recordCookingTemperature(request: RecordCookingTemperatureRequest): Promise<void> {
            await transport.request({
                method: 'POST',
                path: '/catalogue/quality-control/cooking-temperatures',
                body: { production_order_id: request.productionOrderId, celsius: request.celsius },
            });
        },

        async saveTemperatureUnit(draft: TemperatureUnitDraft): Promise<void> {
            await transport.request({
                method: draft.id === null ? 'POST' : 'PATCH',
                path:
                    draft.id === null
                        ? '/catalogue/quality-control/temperature-units'
                        : `/catalogue/quality-control/temperature-units/${encodeURIComponent(draft.id)}`,
                body: {
                    name: draft.name,
                    kind: draft.kind,
                    min_c: draft.minC,
                    max_c: draft.maxC,
                    active: draft.active,
                },
            });
        },

        async listQualityChecks(): Promise<readonly QualityCheck[]> {
            const envelope = await transport.requestEnvelope<{
                readonly quality_checks: readonly WireQualityCheck[];
            }>({ method: 'GET', path: '/catalogue/quality-control/checks' });
            return envelope.data.quality_checks.map(mapQualityCheck);
        },

        async createQualityCheck(request: CreateQualityCheckRequest): Promise<QualityCheckResult> {
            const envelope = await transport.requestEnvelope<{
                readonly quality_check: { readonly id: string; readonly status: string };
            }>({
                method: 'POST',
                path: '/catalogue/quality-control/checks',
                body: {
                    subject_type: request.subjectType,
                    subject_id: request.subjectId,
                    ...(request.notes === undefined ? {} : { notes: request.notes }),
                },
            });
            return {
                id: QualityCheckId.unsafe(envelope.data.quality_check.id),
                status: envelope.data.quality_check.status as QualityCheckResult['status'],
            };
        },

        async holdQualityCheck(qualityCheckId): Promise<QualityCheckResult> {
            const envelope = await transport.requestEnvelope<{
                readonly quality_check: { readonly id: string; readonly status: string };
            }>({
                method: 'POST',
                path: `/catalogue/quality-control/checks/${encodeURIComponent(String(qualityCheckId))}/hold`,
            });
            return {
                id: QualityCheckId.unsafe(envelope.data.quality_check.id),
                status: envelope.data.quality_check.status as QualityCheckResult['status'],
            };
        },

        async releaseQualityCheck(qualityCheckId): Promise<QualityCheckResult> {
            const envelope = await transport.requestEnvelope<{
                readonly quality_check: { readonly id: string; readonly status: string };
            }>({
                method: 'POST',
                path: `/catalogue/quality-control/checks/${encodeURIComponent(String(qualityCheckId))}/release`,
            });
            return {
                id: QualityCheckId.unsafe(envelope.data.quality_check.id),
                status: envelope.data.quality_check.status as QualityCheckResult['status'],
            };
        },
    };
}
