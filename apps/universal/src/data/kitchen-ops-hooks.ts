import type {
    ActivityPage,
    ActivityWindow,
    AddIngredientBarcodeRequest,
    StockActivity,
    BarcodeScan,
    GoodsReceiptFilter,
    IngredientBarcode,
    IngredientBarcodeScan,
    LinkIngredientBarcodeRequest,
    CompleteProductionOrderRequest,
    CompleteReceiptPricesRequest,
    ConsumptionException,
    ConsumptionExceptionFilter,
    ConsumptionExceptionRetry,
    ConsumptionExceptionTotals,
    AddBranchClosureRequest,
    BranchClosure,
    CreateBranchRequest,
    KitchenSetup,
    DuplicateStockGroup,
    CreateProductionOrderRequest,
    CreateProductionOrdersRequest,
    OrderDeskRequirementsFilters,
    ProductionRequirements,
    CreatePurchaseOrdersRequest,
    CreateQualityCheckRequest,
    CreateSupplierRequest,
    DeleteSupplierLinkRequest,
    GoodsReceipt,
    GoodsReceiptDetail,
    GoodsReceiptResult,
    ItemLatestPurchase,
    KitchenAnalyticsReport,
    MonthlyCostReportFilter,
    MonthlyCostReportRow,
    DishMargins,
    Payables,
    OrderProposal,
    PostGoodsReceiptRequest,
    ProcurementReference,
    AbandonProductionOrderRequest,
    InventoryValue,
    ProductionOrder,
    ProductionOrderDetail,
    ProductionOrderFilters,
    ProductionOrderPage,
    ProductionPlan,
    ProductionTechnicalSheet,
    PurchaseLedgerFilter,
    PurchaseLedgerLine,
    PurchaseOrder,
    PurchaseOrderFilter,
    QualityCheck,
    QualityCheckResult,
    ReceivableOrder,
    ReplaceSupplierContactsRequest,
    ResolveConsumptionExceptionRequest,
    SetStockThresholdRequest,
    SpendSummary,
    SpendSummaryFilter,
    StockAdjustmentRequest,
    StockItem,
    StockLevel,
    StockMovement,
    StockWasteRequest,
    StockCountRequest,
    Supplier,
    SupplierContact,
    SupplierDetail,
    SupplierFilter,
    SupplierLink,
    SupplyNeedsCount,
    UnpricedReceipt,
    UnpricedReceiptFilter,
    UpdatePurchaseOrderRequest,
    UpdateSupplierRequest,
    UpsertSupplierLinkRequest,
    RecordCookingTemperatureRequest,
    RecordTemperatureRequest,
    TemperatureLog,
    TemperatureUnitDraft,
} from '@healthy360/api-client/contracts';
import type { CursorPage } from '@healthy360/api-client/contracts';
import type {
    BranchId,
    GoodsReceiptId,
    IngredientId,
    ProductionOrderId,
    PurchaseOrderId,
    QualityCheckId,
    StockItemId,
    SupplierId,
} from '@healthy360/domain-types';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';

import { useAccessState } from '../session/session-provider.tsx';
import { useMeQuery } from './hooks.ts';
import { queryKeys } from './query-keys.ts';
import { useRepositories, useRepositoryContext } from './repository-provider.tsx';

/**
 * The kitchen ops workspace's data access (O1–O4).
 *
 * One hook per repository operation, same as `./kitchen-admin-hooks.ts` — but simpler throughout,
 * for the reason `contracts/kitchen-ops.ts`'s header gives: nothing here is lock-versioned and
 * every list is either the whole table or the most recent fifty, so there is no lock version to
 * rebase after a write. `useSupplierQuery` is the one per-row detail read — a supplier has a page
 * of its own, which no other ops row does (SUP1).
 *
 * ## Every mutation invalidates the whole root, and nothing writes a detail entry
 *
 * `useIngredientWriteEffects` and its siblings in `kitchen-admin-hooks.ts` write the record they
 * just got back into its own cache entry *and* invalidate the root, because a detail screen reads
 * that entry directly. No screen here does: a mutation form re-reads the list it just changed, so
 * the only cache action a write needs is to make the next read of `queryKeys.kitchenOps.all()`
 * fetch again. That is also the honest answer to the wire's own shape — posting a goods receipt or
 * completing a production order answers an id and a status, not the row, so there is nothing to
 * seed a detail cache with even if one existed.
 *
 * ## `enabled` defaults to `true` here, unlike the summary hooks above
 *
 * The ops screens have no hub card that reads a count before the workspace is open, so there is no
 * caller that needs to hold a query back the way `useIngredientSummaryQuery(enabled)` does. The
 * parameter exists anyway, for the one caller that legitimately needs it: a query gated on a
 * permission the screen has not confirmed yet.
 */

export { toFailure } from './hooks.ts';

/* ── inventory (O1) ──────────────────────────────────────────────────────────────────────────── */

/**
 * Every shelf the organisation holds, in the order the server ranked them — stocked first, then
 * ever-moved, then by name (INV2.0). Not paginated. **Never re-sort this list for a picker**: the
 * ranking is what keeps a two-hundred-row ingredient library usable.
 */
export function useStockItemsQuery(enabled = true): UseQueryResult<readonly StockItem[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.stockItems(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listStockItems();
        },
    });
}

/** Every level the active branch context can see (`X-Branch-Id`, set by `ContextRepository`). */
export function useStockLevelsQuery(enabled = true): UseQueryResult<readonly StockLevel[]> {
    const { repositories } = useRepositoryContext();
    const branchId = useAccessState().branch?.id ?? null;

    return useQuery({
        queryKey: queryKeys.kitchenOps.stockLevels(branchId),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listStockLevels();
        },
    });
}

/**
 * How many levels are low right now (INV1.3), for the hub badge — scoped to the active branch
 * context by the backend, or org-wide when none is set. A dedicated count read so the hub never has
 * to fetch the whole levels list to show one number, matching the other summary queries the hub
 * fires. `enabled` gates it on the permission the hub confirms before firing, like its siblings.
 */
export function useLowStockCountQuery(enabled = true): UseQueryResult<number> {
    const { repositories } = useRepositoryContext();
    const branchId = useAccessState().branch?.id ?? null;

    return useQuery({
        queryKey: queryKeys.kitchenOps.lowStockCount(branchId),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.countLowStockLevels();
        },
    });
}

/** Invalidates every ops list. The one cache action every write in this workspace needs. */
function useKitchenOpsWriteEffects(): () => void {
    const queryClient = useQueryClient();
    return () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.kitchenOps.all() });
    };
}

/**
 * The ops lists, and every recipe's costing: a priced receipt is where a food ingredient's price
 * comes from, so a recipe that read "No price yet" a moment ago must not keep reading it from cache
 * when the receipt form hands the reader back to it. The recipe, its roll-up preview and its
 * technical sheets all sit under `['kitchenAdmin', 'recipe', …]`.
 */
function useReceiptWriteEffects(): () => void {
    const queryClient = useQueryClient();
    const onWritten = useKitchenOpsWriteEffects();
    return () => {
        onWritten();
        void queryClient.invalidateQueries({
            queryKey: [...queryKeys.kitchenAdmin.all(), 'recipe'],
        });
        void queryClient.invalidateQueries({
            queryKey: [...queryKeys.kitchenAdmin.all(), 'recipe-technical-sheets'],
        });
    };
}

/*
 * No stock-item writer (INV2.0). A shelf is derived from an ingredient or from a
 * product the kitchen buys in to resell, so it appears when one of those does.
 */

/** A signed correction to one item's level at one branch. Creates the level row if none exists. */
export function useRecordStockAdjustmentMutation(): UseMutationResult<
    StockMovement,
    unknown,
    StockAdjustmentRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: StockAdjustmentRequest) =>
            repositories.kitchenOps.recordStockAdjustment(request),
        onSuccess: onWritten,
    });
}

/** The Activity page's ledger view. */
export function useStockActivityQuery(window: ActivityWindow): UseQueryResult<StockActivity> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.stockActivity(window),
        enabled: repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getStockActivity(window);
        },
    });
}

/** The Activity page's audit view. */
export function useActivityQuery(window: ActivityWindow): UseQueryResult<ActivityPage> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.activity(window),
        enabled: repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getActivity(window);
        },
    });
}

/** A positive quantity lost to waste; the server signs it negative on the ledger. */
export function useRecordStockWasteMutation(): UseMutationResult<
    StockMovement,
    unknown,
    StockWasteRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: StockWasteRequest) =>
            repositories.kitchenOps.recordStockWaste(request),
        onSuccess: onWritten,
    });
}

/** A stock count: the shelf is set to what was counted, and the movement carries the difference. */
export function useRecordStockCountMutation(): UseMutationResult<
    StockMovement,
    unknown,
    StockCountRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: StockCountRequest) =>
            repositories.kitchenOps.recordStockCount(request),
        onSuccess: onWritten,
    });
}

/** Sets or clears a level's reorder threshold, then re-reads the ops lists (levels and the count). */
export function useSetStockThresholdMutation(): UseMutationResult<
    StockLevel,
    unknown,
    SetStockThresholdRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: SetStockThresholdRequest) =>
            repositories.kitchenOps.setStockThreshold(request),
        onSuccess: onWritten,
    });
}

/** Sets whether the supplier charges TVA on an ingredient, then re-reads the ops lists. */
export function useSetSupplierTvaMutation(): UseMutationResult<
    void,
    unknown,
    { readonly ingredientId: IngredientId; readonly tvaApplies: boolean }
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ ingredientId, tvaApplies }) =>
            repositories.kitchenOps.setSupplierTva(ingredientId, tvaApplies),
        onSuccess: onWritten,
    });
}

/* ── procurement (O2) — receipts-only ────────────────────────────────────────────────────────── */

/**
 * The supplier book, ordered by code.
 *
 * Archived suppliers are excluded unless `filter.includeArchived` asks for them: every other caller
 * is a picker, and a picker offering a supplier the kitchen stopped buying from is how an order gets
 * sent to a shuttered warehouse. The filter is part of the key, so the plain book and the book with
 * its archive are two cache entries rather than one that keeps flipping.
 */
export function useSuppliersQuery(
    filter: SupplierFilter = {},
    enabled = true,
): UseQueryResult<readonly Supplier[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.suppliers(filter),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listSuppliers(filter);
        },
    });
}

/**
 * One supplier and its named contacts — the supplier's own page.
 *
 * Disabled until the route parameter parses as an identifier, so a hand-typed link produces the
 * screen's designed not-found state rather than a repository failure.
 */
export function useSupplierQuery(
    supplierId: SupplierId | null,
    enabled = true,
): UseQueryResult<SupplierDetail> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.supplier(supplierId ?? ('' as SupplierId)),
        enabled: enabled && supplierId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (supplierId === null) throw new Error('A supplier identifier is required.');
            return repositories.kitchenOps.getSupplier(supplierId);
        },
    });
}

/**
 * The goods-receipt form's reference data (INV1.1) — the currencies a price can be booked in, the
 * organisation's default currency, and the measurement units a line can be quoted in. Behind
 * `inventory.view_organisation`, the same code as the rest of the ops read surface.
 */
export function useProcurementReferenceQuery(enabled = true): UseQueryResult<ProcurementReference> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.procurementReference(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getProcurementReference();
        },
    });
}

/** Adds a supplier to the book, then re-reads the ops lists so the new row appears and can be picked. */
export function useCreateSupplierMutation(): UseMutationResult<
    Supplier,
    unknown,
    CreateSupplierRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: CreateSupplierRequest) =>
            repositories.kitchenOps.createSupplier(request),
        onSuccess: onWritten,
    });
}

export interface UpdateSupplierVariables {
    readonly supplierId: SupplierId;
    readonly request: UpdateSupplierRequest;
}

/** Edits the record, then re-reads the ops lists — the detail entry among them. */
export function useUpdateSupplierMutation(): UseMutationResult<
    Supplier,
    unknown,
    UpdateSupplierVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ supplierId, request }: UpdateSupplierVariables) =>
            repositories.kitchenOps.updateSupplier(supplierId, request),
        onSuccess: onWritten,
    });
}

/** Takes a supplier out of every picker. Reversible — see `useRestoreSupplierMutation`. */
export function useArchiveSupplierMutation(): UseMutationResult<Supplier, unknown, SupplierId> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (supplierId: SupplierId) => repositories.kitchenOps.archiveSupplier(supplierId),
        onSuccess: onWritten,
    });
}

/** Puts an archived supplier back in the book. */
export function useRestoreSupplierMutation(): UseMutationResult<Supplier, unknown, SupplierId> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (supplierId: SupplierId) => repositories.kitchenOps.restoreSupplier(supplierId),
        onSuccess: onWritten,
    });
}

export interface ReplaceSupplierContactsVariables {
    readonly supplierId: SupplierId;
    readonly request: ReplaceSupplierContactsRequest;
}

/**
 * Replaces the whole contact set in one call — the screen's single **Save contacts** action.
 *
 * Deliberately not fired per card: a set-replace on a keystroke would delete the card the person
 * was halfway through adding.
 */
export function useReplaceSupplierContactsMutation(): UseMutationResult<
    readonly SupplierContact[],
    unknown,
    ReplaceSupplierContactsVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ supplierId, request }: ReplaceSupplierContactsVariables) =>
            repositories.kitchenOps.replaceSupplierContacts(supplierId, request),
        onSuccess: onWritten,
    });
}

/**
 * Records "we buy this from them", or edits the link already there (SUP2).
 *
 * Idempotent on the `(supplierId, stockItemId)` pair, so the same press twice is the same row.
 * Sending `isPreferred: true` also demotes whichever supplier held the flag for that item, which
 * is why the whole ops root is invalidated afterwards rather than one supplier's entry: the
 * *other* supplier's page changed too.
 */
export function useUpsertSupplierLinkMutation(): UseMutationResult<
    SupplierLink,
    unknown,
    UpsertSupplierLinkRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: UpsertSupplierLinkRequest) =>
            repositories.kitchenOps.upsertSupplierLink(request),
        onSuccess: onWritten,
    });
}

/** Removes one supplier↔item link. Idempotent — unlinking what is not linked is not an error. */
export function useDeleteSupplierLinkMutation(): UseMutationResult<
    void,
    unknown,
    DeleteSupplierLinkRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: DeleteSupplierLinkRequest) =>
            repositories.kitchenOps.deleteSupplierLink(request),
        onSuccess: onWritten,
    });
}

/**
 * The newest purchase of each named shelf, across every supplier (SUP2) — the stock screen's
 * last-price column.
 *
 * A Procurement read joined client-side to the Inventory list, because Inventory may not import
 * Procurement and the price therefore cannot ride on the stock rows themselves. A batch read for
 * the whole visible page, never one per row — the repository splits it into URL-sized requests and
 * answers with one list.
 *
 * Items with no priced receipt are **absent** from the answer rather than present with nulls, so a
 * caller keys the result and treats a miss as *never bought* — which is a different cell from a
 * redacted price, and must stay one.
 *
 * Held back while the id list is empty: an unfiltered request for nothing is a round trip that can
 * only answer nothing.
 */
export function useItemLatestPurchasesQuery(
    stockItemIds: readonly StockItemId[],
    enabled = true,
): UseQueryResult<readonly ItemLatestPurchase[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.itemLatestPurchases(stockItemIds.map(String)),
        enabled: enabled && stockItemIds.length > 0 && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listItemLatestPurchases(stockItemIds);
        },
    });
}

/**
 * How many shelves at one branch need ordering (SUP3) — the hub badge and the landing metrics.
 *
 * Disabled until a branch is resolved, on the same terms as every other branch-shaped read here: a
 * request without one is a `422` the screen has no useful way to render, and the landing page's
 * own branch-required state is the honest answer instead.
 *
 * Wider than {@link useLowStockCountQuery}, and the difference is the point. That one is a stock
 * *warning* and ignores shelves nobody set a threshold on; this one is a *purchasing* prompt and
 * counts an empty shelf whether or not anybody asked to be told about it.
 */
export function useSupplyNeedsCountQuery(
    branchId: BranchId | null,
    enabled = true,
): UseQueryResult<SupplyNeedsCount> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.supplyNeedsCount(String(branchId ?? '')),
        enabled: enabled && branchId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (branchId === null) throw new Error('A branch identifier is required.');
            return repositories.kitchenOps.countSupplyNeeds(branchId);
        },
    });
}

/**
 * What one branch should order, and who from (SUP3) — the supply-order builder's whole read.
 *
 * `stockItemIds` are the **Add another item** picks. Adding one re-queries rather than appending a
 * row client-side, so that one place decides what a proposal row looks like: the shelf somebody
 * typed in comes back the same shape as the shelf that ran out, suppliers resolved and all.
 *
 * `placeholderData: keepPreviousData` is what makes that bearable. Without it the whole table would
 * blank on every addition and the person would lose their place — and the quantities they have
 * typed live in screen state keyed by stock item, so the previous rows staying on screen while the
 * new answer arrives is exactly right rather than a stale-data risk.
 */
export function useOrderProposalQuery(
    branchId: BranchId | null,
    stockItemIds: readonly StockItemId[] = [],
    enabled = true,
): UseQueryResult<OrderProposal> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.orderProposal(
            String(branchId ?? ''),
            stockItemIds.map(String),
        ),
        enabled: enabled && branchId !== null && repositories !== null,
        placeholderData: keepPreviousData,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (branchId === null) throw new Error('A branch identifier is required.');
            return repositories.kitchenOps.getOrderProposal(branchId, stockItemIds);
        },
    });
}

/* ── purchase orders (SUP4) ──────────────────────────────────────────────────────────────────── */

/**
 * The order book, newest first (SUP4).
 *
 * `filter.ids` is a batch read rather than a filter — the shape a print preview needs when several
 * orders are laid out as one document. The filter is part of the key, so "everything" and "just
 * these four" are two cache entries rather than one that keeps flipping.
 *
 * Behind `inventory.order_supplies_organisation` on the server: the **read** is gated, not just the
 * writes, because the book names who the kitchen buys from rather than what is on a shelf. The
 * screens gate their sections on the same code.
 */
export function usePurchaseOrdersQuery(
    filter: PurchaseOrderFilter = {},
    enabled = true,
): UseQueryResult<CursorPage<PurchaseOrder>> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.purchaseOrders(filter),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listPurchaseOrders(filter);
        },
    });
}

/**
 * One order with its lines and its recipient — the order's own page.
 *
 * Disabled until the route parameter parses as an identifier, on the same terms as
 * {@link useSupplierQuery}: a hand-typed link produces the screen's designed not-found state rather
 * than a repository failure.
 */
export function usePurchaseOrderQuery(
    purchaseOrderId: PurchaseOrderId | null,
    enabled = true,
): UseQueryResult<PurchaseOrder> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.purchaseOrder(purchaseOrderId ?? ('' as PurchaseOrderId)),
        enabled: enabled && purchaseOrderId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (purchaseOrderId === null)
                throw new Error('A purchase order identifier is required.');
            return repositories.kitchenOps.getPurchaseOrder(purchaseOrderId);
        },
    });
}

/**
 * One draft per supplier, created together or not at all (SUP4) — the builder's commit.
 *
 * The whole ops root is invalidated afterwards rather than one entry, because a batch touches
 * several: the book gains rows, and the supply-needs count behind the landing metrics is answered
 * by the same shelves the order was built from.
 *
 * No optimistic update. A batch is atomic and the failure mode is *nothing was saved*, so a screen
 * that had already drawn eight orders would have to un-draw all of them.
 */
export function useCreatePurchaseOrdersMutation(): UseMutationResult<
    readonly PurchaseOrder[],
    unknown,
    CreatePurchaseOrdersRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: CreatePurchaseOrdersRequest) =>
            repositories.kitchenOps.createPurchaseOrders(request),
        onSuccess: onWritten,
    });
}

export interface UpdatePurchaseOrderVariables {
    readonly purchaseOrderId: PurchaseOrderId;
    readonly request: UpdatePurchaseOrderRequest;
}

/** Rewrites a draft's notes, its lines, or both. Draft only — an issued order is refused. */
export function useUpdatePurchaseOrderMutation(): UseMutationResult<
    PurchaseOrder,
    unknown,
    UpdatePurchaseOrderVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ purchaseOrderId, request }: UpdatePurchaseOrderVariables) =>
            repositories.kitchenOps.updatePurchaseOrder(purchaseOrderId, request),
        onSuccess: onWritten,
    });
}

/**
 * Freezes the document and captures who it was addressed to.
 *
 * **Issue, not send.** Nothing is dispatched through any channel — the lines stop moving and the
 * person prints the sheet and hands it over.
 */
export function useIssuePurchaseOrderMutation(): UseMutationResult<
    PurchaseOrder,
    unknown,
    PurchaseOrderId
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (purchaseOrderId: PurchaseOrderId) =>
            repositories.kitchenOps.issuePurchaseOrder(purchaseOrderId),
        onSuccess: onWritten,
    });
}

/** Stops a draft or issued order. Deletes nothing — the lines and the snapshot stay. */
export function useCancelPurchaseOrderMutation(): UseMutationResult<
    PurchaseOrder,
    unknown,
    PurchaseOrderId
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (purchaseOrderId: PurchaseOrderId) =>
            repositories.kitchenOps.cancelPurchaseOrder(purchaseOrderId),
        onSuccess: onWritten,
    });
}

/**
 * The most recent fifty goods receipts, newest first. `filter.supplierLot` narrows them to the
 * deliveries that brought one lot — the recall question.
 */
export function useGoodsReceiptsQuery(
    enabled = true,
    filter: GoodsReceiptFilter = {},
): UseQueryResult<readonly GoodsReceipt[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.goodsReceipts(filter),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listGoodsReceipts(filter);
        },
    });
}

/* ── Ingredient barcodes (2026-10-21) ─────────────────────────────────────── */

/** After a barcode write: re-read the ingredient's list and forget every cached scan. */
function useBarcodeWriteEffects(): (ingredientId: IngredientId) => void {
    const queryClient = useQueryClient();
    return (ingredientId) => {
        void queryClient.invalidateQueries({
            queryKey: queryKeys.kitchenOps.ingredientBarcodes(ingredientId),
        });
        queryClient.removeQueries({ queryKey: queryKeys.kitchenOps.ingredientBarcodeScans() });
    };
}

/** An ingredient's barcodes in this kitchen. Disabled until there is an ingredient. */
export function useIngredientBarcodesQuery(
    ingredientId: IngredientId | null,
): UseQueryResult<readonly IngredientBarcode[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.ingredientBarcodes(ingredientId ?? ('' as IngredientId)),
        enabled: ingredientId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (ingredientId === null) throw new Error('An ingredient is required.');
            return repositories.kitchenOps.listIngredientBarcodes(ingredientId);
        },
    });
}

/** Link a producer's code, or make the kitchen code. */
export function useAddIngredientBarcodeMutation(
    ingredientId: IngredientId,
): UseMutationResult<IngredientBarcode, unknown, AddIngredientBarcodeRequest> {
    const repositories = useRepositories();
    const onWritten = useBarcodeWriteEffects();

    return useMutation({
        mutationFn: (request: AddIngredientBarcodeRequest) =>
            repositories.kitchenOps.addIngredientBarcode(ingredientId, request),
        onSuccess: () => onWritten(ingredientId),
    });
}

/**
 * The codes a new ingredient's form collected, written once the ingredient exists. One write each,
 * in order, and a refused code does not stop the next: the answer is the failures, empty when all
 * were taken.
 */
export function useAddIngredientBarcodesMutation(): UseMutationResult<
    readonly unknown[],
    unknown,
    {
        readonly ingredientId: IngredientId;
        readonly requests: readonly AddIngredientBarcodeRequest[];
    }
> {
    const repositories = useRepositories();
    const onWritten = useBarcodeWriteEffects();

    return useMutation({
        mutationFn: async ({ ingredientId, requests }) => {
            const failures: unknown[] = [];
            for (const request of requests) {
                try {
                    await repositories.kitchenOps.addIngredientBarcode(ingredientId, request);
                } catch (error) {
                    failures.push(error);
                }
            }
            return failures;
        },
        onSuccess: (_failures, { ingredientId }) => onWritten(ingredientId),
    });
}

export function useRemoveIngredientBarcodeMutation(
    ingredientId: IngredientId,
): UseMutationResult<void, unknown, string> {
    const repositories = useRepositories();
    const onWritten = useBarcodeWriteEffects();

    return useMutation({
        mutationFn: (barcodeId: string) =>
            repositories.kitchenOps.removeIngredientBarcode(ingredientId, barcodeId),
        onSuccess: () => onWritten(ingredientId),
    });
}

/** The dock's link — a receiver links a code nobody has linked yet. */
export function useLinkIngredientBarcodeMutation(): UseMutationResult<
    IngredientBarcode,
    unknown,
    LinkIngredientBarcodeRequest
> {
    const repositories = useRepositories();
    const onWritten = useBarcodeWriteEffects();

    return useMutation({
        mutationFn: (request: LinkIngredientBarcodeRequest) =>
            repositories.kitchenOps.linkIngredientBarcodeAtReceiving(request),
        onSuccess: (barcode) => onWritten(barcode.ingredientId),
    });
}

/**
 * Resolves a scan, through the cache: a scan is a question asked on Enter, not a view kept on
 * screen, so it is fetched imperatively rather than observed. Repeats of the same raw scan answer
 * from the cache for five minutes, which is what keeps a run of identical cases under the API's
 * throttle. Rejects with `barcode.invalid` for a code that cannot be used.
 */
export function useResolveBarcodeScan(): (scan: BarcodeScan) => Promise<IngredientBarcodeScan> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();
    const organisationId = useMeQuery().data?.activeContext?.organisationId ?? '';

    return (scan) =>
        queryClient.fetchQuery({
            queryKey: queryKeys.kitchenOps.ingredientBarcodeScan(
                String(organisationId),
                scan.data,
                scan.symbology,
            ),
            queryFn: () => repositories.kitchenOps.scanIngredientBarcode(scan),
            staleTime: 5 * 60 * 1000,
        });
}

/**
 * One receipt with the order it settled, its cost status and its variance (SUP5).
 *
 * Disabled until the caller has an identifier, the same way `usePurchaseOrderQuery` waits for its
 * route param: a query keyed on an empty string would be a cache entry for a question nobody asked.
 */
export function useGoodsReceiptQuery(
    goodsReceiptId: GoodsReceiptId | null,
    enabled = true,
): UseQueryResult<GoodsReceiptDetail> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.goodsReceipt(goodsReceiptId ?? ('' as GoodsReceiptId)),
        enabled: enabled && goodsReceiptId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (goodsReceiptId === null) throw new Error('A goods receipt id is required.');
            return repositories.kitchenOps.getGoodsReceipt(goodsReceiptId);
        },
    });
}

/**
 * Orders a delivery could be received against at one branch (SUP5, §4).
 *
 * Behind `inventory.manage_organisation` rather than the ordering code — §5's manage-scoped subset,
 * so a receiver can prefill a delivery without holding the order book. Disabled until a branch is
 * known, because receiving is always at one site.
 */
export function useReceivableOrdersQuery(
    branchId: BranchId | null,
    supplierId: SupplierId | null = null,
    enabled = true,
): UseQueryResult<readonly ReceivableOrder[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.receivableOrders(
            branchId === null ? '' : String(branchId),
            supplierId === null ? null : String(supplierId),
        ),
        enabled: enabled && branchId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (branchId === null) throw new Error('A branch is required to receive a delivery.');
            return repositories.kitchenOps.listReceivableOrders({
                branchId,
                ...(supplierId === null ? {} : { supplierId }),
            });
        },
    });
}

/**
 * The unpriced-receipts work queue, oldest first (SUP5, §3.6). Behind
 * `inventory.view_costs_organisation` on the server; the screen gates itself on the same code.
 */
export function useUnpricedReceiptsQuery(
    filter: UnpricedReceiptFilter = {},
    enabled = true,
): UseQueryResult<CursorPage<UnpricedReceipt>> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.unpricedReceipts(filter),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listUnpricedReceipts(filter);
        },
    });
}

/** Posts every line straight into the inventory ledger. There is no draft to save and return to. */
export function usePostGoodsReceiptMutation(): UseMutationResult<
    GoodsReceiptResult,
    unknown,
    PostGoodsReceiptRequest
> {
    const repositories = useRepositories();
    const onWritten = useReceiptWriteEffects();

    return useMutation({
        mutationFn: (request: PostGoodsReceiptRequest) =>
            repositories.kitchenOps.postGoodsReceipt(request),
        onSuccess: onWritten,
    });
}

/** The variables one price completion needs: which receipt, and the prices for its unpriced lines. */
export interface CompleteReceiptPricesVariables {
    readonly goodsReceiptId: GoodsReceiptId;
    readonly request: CompleteReceiptPricesRequest;
}

/**
 * Fills in the prices a receipt was posted without (SUP5, §3.6).
 *
 * Never moves stock — that guarantee is structural on the server — and prices each line once: a
 * line already costed is refused rather than silently skipped. Shares the workspace's write effects
 * like every other mutation here, so a completed receipt leaves the queue without anyone writing
 * cache surgery by hand.
 */
export function useCompleteReceiptPricesMutation(): UseMutationResult<
    GoodsReceiptDetail,
    unknown,
    CompleteReceiptPricesVariables
> {
    const repositories = useRepositories();
    const onWritten = useReceiptWriteEffects();

    return useMutation({
        mutationFn: (variables: CompleteReceiptPricesVariables) =>
            repositories.kitchenOps.completeReceiptPrices(
                variables.goodsReceiptId,
                variables.request,
            ),
        onSuccess: onWritten,
    });
}

/**
 * The purchases ledger (INV1.1) — every receipt line, filtered and cursor-paginated. Behind
 * `inventory.view_costs_organisation` on the server, so a caller without that code gets a failure
 * rather than a page; the screen gates its card on the same permission.
 */
export function usePurchasesLedgerQuery(
    filter: PurchaseLedgerFilter = {},
    enabled = true,
): UseQueryResult<CursorPage<PurchaseLedgerLine>> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.purchasesLedger(filter),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listPurchasesLedger(filter);
        },
    });
}

/**
 * The weekly or monthly purchase check (SUP6, §3.7) — the same ledger rolled up into periods, per
 * currency, with the unpriced work counted rather than quietly omitted.
 *
 * Behind `inventory.view_costs_organisation` on the server; the ledger screen gates itself on the
 * same code, so both of its modes are already inside one `<Gate>`. `enabled` is what keeps the
 * summary from firing while the screen is in detail mode — two modes of one screen should not cost
 * two requests when only one of them is on screen.
 */
export function useSpendSummaryQuery(
    filter: SpendSummaryFilter,
    enabled = true,
): UseQueryResult<SpendSummary> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.spendSummary(filter),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getSpendSummary(filter);
        },
    });
}

/**
 * The monthly cost report (INV1.4) — spend, COGS, waste, revenue and margin per month and currency.
 * Behind `inventory.view_costs_organisation` on the server, so a caller without that code gets a
 * failure rather than the kitchen's economics; the screen gates its card on the same permission.
 */
export function useDishMarginsQuery(): UseQueryResult<DishMargins> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.dishMargins(),
        enabled: repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getDishMargins();
        },
    });
}

export function usePayablesQuery(): UseQueryResult<Payables> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.payables(),
        enabled: repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getPayables();
        },
    });
}

/** Each act answers with the whole list, which replaces the cached one. */
function usePayablesAct<Input>(
    act: (input: Input) => Promise<Payables>,
): UseMutationResult<Payables, unknown, Input> {
    const queryClient = useQueryClient();

    return useMutation({
        retry: false,
        mutationFn: act,
        onSuccess: (payables) => {
            queryClient.setQueryData(queryKeys.kitchenOps.payables(), payables);
        },
    });
}

export function useApprovePayablePriceMutation(): UseMutationResult<Payables, unknown, string> {
    const repositories = useRepositories();

    return usePayablesAct((receiptId: string) =>
        repositories.kitchenOps.approvePayablePrice(receiptId),
    );
}

export function usePayPayableMutation(): UseMutationResult<
    Payables,
    unknown,
    { readonly receiptId: string; readonly reference: string | null }
> {
    const repositories = useRepositories();

    return usePayablesAct(({ receiptId, reference }) =>
        repositories.kitchenOps.payPayable(receiptId, reference),
    );
}

export function useSetPayableDueDateMutation(): UseMutationResult<
    Payables,
    unknown,
    { readonly receiptId: string; readonly dueOn: string | null }
> {
    const repositories = useRepositories();

    return usePayablesAct(({ receiptId, dueOn }) =>
        repositories.kitchenOps.setPayableDueDate(receiptId, dueOn),
    );
}

export function useCostReportQuery(
    filter: MonthlyCostReportFilter = {},
    enabled = true,
): UseQueryResult<readonly MonthlyCostReportRow[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.costReport(filter),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listCostReport(filter);
        },
    });
}

/**
 * The kitchen analytics report — order volume over `from`..`to` (inclusive `YYYY-MM-DD`) against the
 * equal range before it. Behind `order.view_organisation` on the server.
 */
export function useKitchenAnalyticsQuery(
    from: string,
    to: string,
): UseQueryResult<KitchenAnalyticsReport> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.analytics(from, to),
        enabled: repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getKitchenAnalytics({ from, to });
        },
    });
}

/* ── consumption exceptions (INV1.5) ─────────────────────────────────────────────────────────── */

export interface ConsumptionExceptionQueryOptions {
    /**
     * Re-read on a timer. The API closes stock gaps by itself — when stock rises, and on a five-minute
     * sweep — and this client has no push channel to say so, so the Stock gaps page polls while it is
     * open. Every other caller leaves it off. `false` rather than `undefined` as the default so the
     * option reads the same in the query as at the call site.
     */
    readonly refetchInterval?: number | false | undefined;
}

/**
 * The consumption-exception review list (INV1.5) — what confirmed orders could not deduct honestly,
 * filtered by resolution state and date, cursor-paginated. Behind `inventory.view_organisation` on
 * the server; the screen gates its card on the same code.
 */
export function useConsumptionExceptionsQuery(
    filter: ConsumptionExceptionFilter = {},
    enabled = true,
    options: ConsumptionExceptionQueryOptions = {},
): UseQueryResult<CursorPage<ConsumptionException>> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.consumptionExceptions(filter),
        enabled: enabled && repositories !== null,
        refetchInterval: options.refetchInterval ?? false,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listConsumptionExceptions(filter);
        },
    });
}

/**
 * How many consumption exceptions are unresolved right now (INV1.5), for the hub badge and the
 * review KPI — scoped to the active branch context by the backend, or org-wide when none is set. A
 * dedicated count read so the hub never fetches the whole list to show one number, matching the
 * low-stock count beside it. `enabled` gates it on the permission the hub confirms before firing.
 */
export function useConsumptionExceptionCountQuery(
    enabled = true,
    options: ConsumptionExceptionQueryOptions = {},
): UseQueryResult<number> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.consumptionExceptionCount(),
        enabled: enabled && repositories !== null,
        refetchInterval: options.refetchInterval ?? false,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.countUnresolvedConsumptionExceptions();
        },
    });
}

/** The setup checklist and whether the kitchen is live. */
export function useKitchenSetupQuery(enabled = true): UseQueryResult<KitchenSetup> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.kitchenSetup(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getKitchenSetup();
        },
    });
}

export function useGoLiveMutation(): UseMutationResult<KitchenSetup, unknown, void> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: () => repositories.kitchenOps.goLive(),
        onSuccess: (setup) => {
            queryClient.setQueryData(queryKeys.kitchenOps.kitchenSetup(), setup);
        },
    });
}

/** The active branch's closures that have not ended. */
export function useBranchClosuresQuery(): UseQueryResult<readonly BranchClosure[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.branchClosures(),
        enabled: repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listBranchClosures();
        },
    });
}

export function useAddBranchClosureMutation(): UseMutationResult<
    BranchClosure,
    unknown,
    AddBranchClosureRequest
> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (request) => repositories.kitchenOps.addBranchClosure(request),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: queryKeys.kitchenOps.branchClosures(),
            });
        },
    });
}

export function useRemoveBranchClosureMutation(): UseMutationResult<void, unknown, string> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (closureId) => repositories.kitchenOps.removeBranchClosure(closureId),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: queryKeys.kitchenOps.branchClosures(),
            });
        },
    });
}

export function useCreateBranchMutation(): UseMutationResult<void, unknown, CreateBranchRequest> {
    const repositories = useRepositories();

    return useMutation({
        mutationFn: (request) => repositories.kitchenOps.createBranch(request),
    });
}

/** The shelves repeating a name that need a person. */
export function useDuplicateStockQuery(
    enabled = true,
    staleTime?: number,
): UseQueryResult<readonly DuplicateStockGroup[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.duplicateStock(),
        enabled: enabled && repositories !== null,
        // The home passes its own longer staleTime; the duplicates page keeps the client default.
        ...(staleTime === undefined ? {} : { staleTime }),
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listDuplicateStock();
        },
    });
}

/** Links a counted-out shelf with history into its twin, then re-reads the ops lists. */
export function useMergeDuplicateStockMutation(): UseMutationResult<
    void,
    unknown,
    { readonly keepId: string; readonly dropId: string }
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ keepId, dropId }) =>
            repositories.kitchenOps.mergeDuplicateStock(keepId, dropId),
        onSuccess: onWritten,
    });
}

/** Keeps a group of same-named shelves as different things, then re-reads the ops lists. */
export function useDismissDuplicateStockMutation(): UseMutationResult<
    void,
    unknown,
    readonly string[]
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (stockItemIds) => repositories.kitchenOps.dismissDuplicateStock(stockItemIds),
        onSuccess: onWritten,
    });
}

/**
 * Unresolved and resolved totals for the Stock gaps cards. The list is cursor-paged with no total,
 * so counting its rows counted only the page in hand (25 beside a home tile saying 84).
 */
export function useConsumptionExceptionTotalsQuery(
    enabled = true,
    options: ConsumptionExceptionQueryOptions = {},
): UseQueryResult<ConsumptionExceptionTotals> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.consumptionExceptionTotals(),
        enabled: enabled && repositories !== null,
        refetchInterval: options.refetchInterval ?? false,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.countConsumptionExceptions();
        },
    });
}

export interface ResolveConsumptionExceptionVariables {
    readonly exceptionId: string;
    readonly request?: ResolveConsumptionExceptionRequest | undefined;
}

/** Marks one exception handled, then re-reads the ops lists (the list and the count). */
export function useResolveConsumptionExceptionMutation(): UseMutationResult<
    ConsumptionException,
    unknown,
    ResolveConsumptionExceptionVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ exceptionId, request }: ResolveConsumptionExceptionVariables) =>
            repositories.kitchenOps.resolveConsumptionException(exceptionId, request),
        onSuccess: onWritten,
    });
}

/** Retries a blocked consumption, then re-reads the ops lists. */
export function useRetryConsumptionExceptionMutation(): UseMutationResult<
    ConsumptionExceptionRetry,
    unknown,
    string
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (exceptionId: string) =>
            repositories.kitchenOps.retryConsumptionException(exceptionId),
        onSuccess: onWritten,
    });
}

/**
 * What the stock on hand is worth, per currency (PROD1).
 *
 * Its own key rather than a branch of the cost report's: the report is per month and this is
 * **now**, and a shared key would refetch a month's history every time a shelf moved.
 */
export function useInventoryValueQuery(enabled = true): UseQueryResult<InventoryValue> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.inventoryValue(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getInventoryValue();
        },
    });
}

/**
 * Batches that finished without a cost the report can trust.
 *
 * The same population the monthly report's third completeness flag counts, so the badge and the
 * list can never disagree about which months are understated.
 */
export function usePendingProductionValuationsQuery(
    enabled = true,
): UseQueryResult<readonly ProductionOrder[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.pendingProductionValuations(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listPendingProductionValuations();
        },
    });
}

/* ── internal production — the batch desk (PROD1) ─────────────────────────────────────────────── */

/**
 * The production desk queue.
 *
 * `status` defaults to the four open states server-side, so the plain call is the working surface
 * and the batch register is the same hook with a terminal status.
 */
export function useProductionOrdersQuery(
    filters: ProductionOrderFilters = {},
    enabled = true,
): UseQueryResult<ProductionOrderPage> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.productionOrders(filters),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listProductionOrders(filters);
        },
    });
}

/**
 * What the batches planned for a window need, beside one branch's shelves.
 *
 * `filters` is `null` until there is a branch and a window to ask about, as on the order-desk list.
 */
export function useProductionRequirementsQuery(
    filters: OrderDeskRequirementsFilters | null,
    enabled = true,
): UseQueryResult<ProductionRequirements> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.productionRequirements(filters ?? {}),
        enabled: enabled && filters !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (filters === null) throw new Error('There is no branch to plan for.');
            return repositories.kitchenOps.listProductionRequirements(filters);
        },
    });
}

/**
 * Resolve a scanned or typed code — a GS1 string, a lot, a `PB-` reference — to its batch.
 *
 * A mutation rather than a query: Enter is an event and the answer is a navigation, not a screen's
 * state. It caches nothing, so a miss is never served stale for a lot minted a minute later.
 */
export function useProductionOrderLookupMutation(): UseMutationResult<
    ProductionOrderPage,
    unknown,
    string
> {
    const repositories = useRepositories();

    return useMutation({
        mutationFn: (code: string) => repositories.kitchenOps.listProductionOrders({ code }),
    });
}

/** One batch, with its lines and — while it has none — its live plan. */
export function useProductionOrderQuery(
    productionOrderId: ProductionOrderId | null,
): UseQueryResult<ProductionOrderDetail> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.productionOrder(productionOrderId ?? ''),
        enabled: productionOrderId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (productionOrderId === null) throw new Error('No production order selected.');
            return repositories.kitchenOps.getProductionOrder(productionOrderId);
        },
    });
}

/**
 * What this batch would need against today's shelves.
 *
 * Separate from the batch itself because it answers a **moving** question: a confirmed batch wants
 * both what it committed to and what the shelves say now, and folding them into one query would
 * make one of the two quietly win.
 */
export function useProductionOrderPlanQuery(
    productionOrderId: ProductionOrderId | null,
    enabled = true,
): UseQueryResult<ProductionPlan> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.productionOrderPlan(productionOrderId ?? ''),
        enabled: enabled && productionOrderId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (productionOrderId === null) throw new Error('No production order selected.');
            return repositories.kitchenOps.getProductionOrderPlan(productionOrderId);
        },
    });
}

/**
 * What a batch stood on — the confirm-time snapshot, not the recipe's live sheet.
 *
 * Its own query key rather than a branch of the batch's, because the two go stale on different
 * things: the sheet never moves once the batch is confirmed, while the batch itself moves on every
 * edge. One key would refetch a frozen document every time somebody pressed a button.
 */
export function useProductionTechnicalSheetQuery(
    productionOrderId: ProductionOrderId | null,
    enabled = true,
): UseQueryResult<ProductionTechnicalSheet> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.productionTechnicalSheet(productionOrderId ?? ''),
        enabled: enabled && productionOrderId !== null && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            if (productionOrderId === null) throw new Error('No production order selected.');
            return repositories.kitchenOps.getProductionTechnicalSheet(productionOrderId);
        },
    });
}

export function useCreateProductionOrderMutation(): UseMutationResult<
    ProductionOrderDetail,
    unknown,
    CreateProductionOrderRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: CreateProductionOrderRequest) =>
            repositories.kitchenOps.createProductionOrder(request),
        onSuccess: onWritten,
    });
}

/** A day's draft batches in one call, all or none. Drafts claim nothing. */
export function useCreateProductionOrdersMutation(): UseMutationResult<
    readonly ProductionOrder[],
    unknown,
    CreateProductionOrdersRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: CreateProductionOrdersRequest) =>
            repositories.kitchenOps.createProductionOrders(request),
        onSuccess: onWritten,
    });
}

/**
 * Every batch edge carries the version the caller last read.
 *
 * Two people share a production desk and can both see the same batch, so a stale validator is a
 * `409` that hands back the current version rather than a silent double-confirm.
 */
export interface ProductionOrderEdgeVariables {
    readonly productionOrderId: ProductionOrderId;
    readonly lockVersion: number;
}

export interface CompleteProductionOrderVariables extends ProductionOrderEdgeVariables {
    readonly request: CompleteProductionOrderRequest;
}

export interface AbandonProductionOrderVariables extends ProductionOrderEdgeVariables {
    readonly request: AbandonProductionOrderRequest;
}

/** Commit to the batch: freeze the plan, claim the stock, snapshot the estimate. */
export function useConfirmProductionOrderMutation(): UseMutationResult<
    ProductionOrderDetail,
    unknown,
    ProductionOrderEdgeVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ productionOrderId, lockVersion }: ProductionOrderEdgeVariables) =>
            repositories.kitchenOps.confirmProductionOrder(productionOrderId, lockVersion),
        onSuccess: onWritten,
    });
}

/** Move a confirmed batch to `in_production`. Nothing moves; this is the point after which something may. */
export function useStartProductionOrderMutation(): UseMutationResult<
    ProductionOrderDetail,
    unknown,
    ProductionOrderEdgeVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ productionOrderId, lockVersion }: ProductionOrderEdgeVariables) =>
            repositories.kitchenOps.startProductionOrder(productionOrderId, lockVersion),
        onSuccess: onWritten,
    });
}

/** What the cook says actually happened: produced, rejected, consumed and input waste. */
export function useCompleteProductionOrderMutation(): UseMutationResult<
    ProductionOrderDetail,
    unknown,
    CompleteProductionOrderVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({
            productionOrderId,
            lockVersion,
            request,
        }: CompleteProductionOrderVariables) =>
            repositories.kitchenOps.completeProductionOrder(
                productionOrderId,
                lockVersion,
                request,
            ),
        onSuccess: onWritten,
    });
}

/** Give up on a started batch. `abandoned` carries movements; `cancelled` never does. */
export function useAbandonProductionOrderMutation(): UseMutationResult<
    ProductionOrderDetail,
    unknown,
    AbandonProductionOrderVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({
            productionOrderId,
            lockVersion,
            request,
        }: AbandonProductionOrderVariables) =>
            repositories.kitchenOps.abandonProductionOrder(productionOrderId, lockVersion, request),
        onSuccess: onWritten,
    });
}

/** Call off a batch that took nothing. Refused once stock has moved. */
export function useCancelProductionOrderMutation(): UseMutationResult<
    ProductionOrderDetail,
    unknown,
    ProductionOrderEdgeVariables
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: ({ productionOrderId, lockVersion }: ProductionOrderEdgeVariables) =>
            repositories.kitchenOps.cancelProductionOrder(productionOrderId, lockVersion),
        onSuccess: onWritten,
    });
}

/* ── quality control (O4) — hold/release only ────────────────────────────────────────────────── */

/** The most recent fifty checks, newest first, over both allow-listed subjects. */
export function useQualityChecksQuery(enabled = true): UseQueryResult<readonly QualityCheck[]> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.qualityChecks(),
        enabled: enabled && repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.listQualityChecks();
        },
    });
}

export function useCreateQualityCheckMutation(): UseMutationResult<
    QualityCheckResult,
    unknown,
    CreateQualityCheckRequest
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (request: CreateQualityCheckRequest) =>
            repositories.kitchenOps.createQualityCheck(request),
        onSuccess: onWritten,
    });
}

/**
 * Holds and releases are the entire lifecycle beyond opening a check (see the contract header), so
 * both take nothing but the identifier — there is no hold record distinct from the check's own
 * status for a request body to carry.
 */
export function useHoldQualityCheckMutation(): UseMutationResult<
    QualityCheckResult,
    unknown,
    QualityCheckId
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (qualityCheckId: QualityCheckId) =>
            repositories.kitchenOps.holdQualityCheck(qualityCheckId),
        onSuccess: onWritten,
    });
}

export function useReleaseQualityCheckMutation(): UseMutationResult<
    QualityCheckResult,
    unknown,
    QualityCheckId
> {
    const repositories = useRepositories();
    const onWritten = useKitchenOpsWriteEffects();

    return useMutation({
        mutationFn: (qualityCheckId: QualityCheckId) =>
            repositories.kitchenOps.releaseQualityCheck(qualityCheckId),
        onSuccess: onWritten,
    });
}

/* ------------------------------------------------------------------------------------------------
 * The temperature log
 * ---------------------------------------------------------------------------------------------- */

export function useTemperatureLogQuery(month: string): UseQueryResult<TemperatureLog> {
    const { repositories } = useRepositoryContext();

    return useQuery({
        queryKey: queryKeys.kitchenOps.temperatureLog(month),
        enabled: repositories !== null,
        queryFn: () => {
            if (repositories === null) throw new Error('Repositories are not ready.');
            return repositories.kitchenOps.getTemperatureLog(month);
        },
    });
}

function useTemperatureLogWritten(): () => void {
    const queryClient = useQueryClient();
    return () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.kitchenOps.temperatureLog() });
    };
}

export function useRecordTemperatureMutation(): UseMutationResult<
    { readonly outOfRange: boolean },
    unknown,
    RecordTemperatureRequest
> {
    const repositories = useRepositories();
    const onWritten = useTemperatureLogWritten();

    return useMutation({
        retry: false,
        mutationFn: (request) => repositories.kitchenOps.recordTemperature(request),
        onSuccess: onWritten,
    });
}

export function useRecordCookingTemperatureMutation(): UseMutationResult<
    void,
    unknown,
    RecordCookingTemperatureRequest
> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();
    const onWritten = useTemperatureLogWritten();

    return useMutation({
        retry: false,
        mutationFn: (request) => repositories.kitchenOps.recordCookingTemperature(request),
        onSuccess: (_result, request) => {
            onWritten();
            // The batch page shows its readings too.
            void queryClient.invalidateQueries({
                queryKey: queryKeys.kitchenOps.productionOrder(request.productionOrderId),
            });
        },
    });
}

export function useSaveTemperatureUnitMutation(): UseMutationResult<
    void,
    unknown,
    TemperatureUnitDraft
> {
    const repositories = useRepositories();
    const onWritten = useTemperatureLogWritten();

    return useMutation({
        mutationFn: (draft) => repositories.kitchenOps.saveTemperatureUnit(draft),
        onSuccess: onWritten,
    });
}
