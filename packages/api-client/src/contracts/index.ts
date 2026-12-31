import type { AccountRepository } from './account.ts';
import type { AuthRepository } from './auth.ts';
import type { B2BApplicationRepository } from './b2b-application.ts';
import type { BusinessRepository } from './business.ts';
import type { DriverJobsRepository } from './driver-jobs.ts';
import type { GuestRepository } from './guest.ts';
import type { InvitationsRepository } from './invitations.ts';
import type { CommerceRepository } from './commerce.ts';
import type { FoodRepository } from './foods.ts';
import type { KitchenAdminRepository } from './kitchen-admin.ts';
import type { KitchenOpsRepository } from './kitchen-ops.ts';
import type { KitchenOrdersRepository } from './kitchen-orders.ts';
import type { KitchenCustomersRepository } from './kitchen-customers.ts';
import type { StaffAlertsRepository } from './staff-alerts.ts';
import type { KitchenQuotationsRepository } from './kitchen-quotations.ts';
import type { MarketplaceRepository } from './marketplace.ts';
import type { NutritionRepository } from './nutrition.ts';
import type { OrderDeskRepository } from './order-desk.ts';
import type { MealPlanRepository } from './planner.ts';
import type { AccessAdminRepository } from './access-admin.ts';
import type { PlatformAdminRepository } from './platform-admin.ts';
import type { PlatformB2bRepository } from './platform-b2b.ts';
import type { ProfessionalRepository } from './professional.ts';
import type { ContextRepository, DeviceRepository, SessionRepository } from './session.ts';
import type { VerificationRepository } from './verification.ts';
import type { VirtualDietitianRepository } from './virtual-dietitian.ts';

export {
    API_FAILURE_CODES,
    ApiError,
    apiFailure,
    asApiFailure,
    barcodeInvalidFailure,
    barcodeTakenFailure,
    conflictFailure,
    defaultRetryable,
    isApiFailure,
    isApiFailureCode,
    isAutoRetryable,
    isConflictFailure,
    isOrderPlacementRefusedFailure,
    isOtpCooldownFailure,
    isOtpFailure,
    isOtpInvalidFailure,
    isOtpLockedFailure,
    isPermissionDeniedFailure,
    isRateLimitFailure,
    isValidationFailure,
    otpCooldownFailure,
    otpInvalidFailure,
    orderPlacementRefusedFailure,
    otpLockedFailure,
    permissionDeniedFailure,
    rateLimitFailure,
    throwFailure,
    validationFailure,
} from './failure.ts';
export type {
    ApiFailure,
    ApiFailureCode,
    ConflictFailureOptions,
    FailureOptions,
    SubscriptionRefusal,
    ValidationFields,
} from './failure.ts';

export type {
    AuthRepository,
    AuthSession,
    EmailVerificationStatus,
    LoginRequest,
    LoginResult,
    PasswordConfirmationResult,
    PasswordResetRequest,
    RegisterRequest,
    RegisterResult,
    ResendVerificationResult,
    TwoFactorChallengeRequest,
    TwoFactorSetup,
    UpdatePasswordRequest,
} from './auth.ts';

export { createMemoryTokenStore, createTokenListeners } from './session.ts';
export type {
    ContextRepository,
    DeviceRepository,
    MeResponse,
    PendingConsent,
    SessionRepository,
    SessionTokenStore,
    SetContextRequest,
} from './session.ts';

export { SORT_DIRECTIONS, emptyPage, pageCount } from './pagination.ts';
export type {
    CursorPage,
    CursorPageRequest,
    NumericRangeFilter,
    OffsetPageRequest,
    SortDirection,
} from './pagination.ts';

export { MEAL_SLOTS, MEAL_SORTS } from './marketplace.ts';
export type {
    DeliveryZone,
    DietCategory,
    Dietitian,
    DietitianFilter,
    Kitchen,
    KitchenBranch,
    KitchenDeliveryWindow,
    KitchenFilter,
    KitchenSalesChannels,
    MarketplaceMeal,
    MarketplaceRepository,
    MealAvailability,
    MealFilter,
    MealSlot,
    MealSort,
    OpeningHours,
    PackSize,
    PlanDurationOption,
    PlanFilter,
    PlanSitting,
    PlanVariant,
    SubscriptionPlan,
} from './marketplace.ts';

export { NUTRITION_REVIEW_STATES, REVIEW_URGENCIES } from './nutrition.ts';
export type {
    NutritionRepository,
    NutritionReview,
    NutritionReviewState,
    RequestNutritionReviewRequest,
    ReviewUrgency,
    StoredNutritionTarget,
    UpdateNutritionTargetRequest,
} from './nutrition.ts';

export {
    MEAL_PLAN_STATES,
    PLAN_ENTRY_KINDS,
    PLAN_HISTORY_ACTIONS,
    PLAN_NOTE_AUTHORS,
    PREPARATION_MODES,
    REPLACEMENT_MODES,
} from './planner.ts';
export type {
    AddEntryRequest,
    AdjustPortionRequest,
    DuplicatePlanRequest,
    GeneratePlanRequest,
    MealPlanDay,
    MealPlanEntry,
    MealPlanRepository,
    MealPlanState,
    MealPlanSummary,
    MealPlanWeek,
    PlanEntryKind,
    PlanHistoryAction,
    PlanHistoryEvent,
    PlanNoteAuthor,
    PlanNotes,
    PreparationMode,
    RegenerateScopeRequest,
    RepeatMealRequest,
    ReplaceEntryRequest,
    ReplacementMode,
    SaveTemplateRequest,
    SetPlanNotesRequest,
} from './planner.ts';

export type {
    Food,
    FoodRepository,
    FoodSearchFilter,
    GroceryList,
    GroceryListItem,
    Pantry,
    PantryItem,
    Recipe,
    RecipeFilter,
    RecipeStep,
} from './foods.ts';

export { VD_MESSAGE_ORIGINS } from './virtual-dietitian.ts';
export type {
    AcceptVdProposalRequest,
    CreateVdSessionRequest,
    GenerateVdDraftRequest,
    OverrideVdProposalRequest,
    RequestVdReviewRequest,
    SendVdMessageRequest,
    VdConstraintConflict,
    VdMealStructureSlot,
    VdMessage,
    VdMessageOrigin,
    VdMissingInformation,
    VdProposal,
    VdSafetyNotice,
    VdSession,
    VdSessionSummary,
    VirtualDietitianRepository,
} from './virtual-dietitian.ts';

export {
    MEAL_CHOICE_SOURCES,
    ORDER_STATES,
    SUBSCRIPTION_DELIVERY_STATUSES,
    SUBSCRIPTION_QUOTE_REFUSALS,
    SUBSCRIPTION_SKIP_REASONS,
} from './commerce.ts';
export type {
    AddCartItemRequest,
    CancelSubscriptionRequest,
    Cart,
    CartItem,
    ChangeAddressRequest,
    ChangeSlotRequest,
    CheckoutPreview,
    ChosenDay,
    ChosenMeal,
    CommerceRepository,
    CreateSubscriptionRequest,
    DeliveryAddress,
    DeliverySlot,
    MealChoiceSource,
    MyOrderFilter,
    OrderReference,
    OrderState,
    OrderStepTimes,
    PauseSubscriptionRequest,
    PlaceOrderRequest,
    PlacedOrder,
    PlacedOrderLine,
    PreviewCheckoutRequest,
    PriceLine,
    SetSubscriptionMealChoicesRequest,
    SetSubscriptionWeekdaysRequest,
    SkipDayRequest,
    Subscription,
    SubscriptionBalance,
    SubscriptionCancellation,
    SubscriptionConfiguration,
    SubscriptionDays,
    SubscriptionDelivery,
    SubscriptionDeliveryFilter,
    SubscriptionDeliveryStatus,
    SubscriptionFilter,
    SubscriptionMealChoice,
    SubscriptionPlanDay,
    SubscriptionPlanDays,
    SubscriptionPreview,
    SubscriptionQuote,
    SubscriptionQuoteRefusal,
    SubscriptionQuoteRequest,
    SubscriptionSkipReason,
} from './commerce.ts';

export { CATALOGUE_ITEM_KINDS, QUOTATION_STATES } from './business.ts';
export type {
    BusinessRepository,
    CatalogueFilter,
    CatalogueItem,
    CatalogueItemKind,
    CorporateProgramme,
    Quotation,
    QuotationFilter,
    QuotationDelivery,
    QuotationPlacedOrder,
    AcceptQuotationRequest,
    DeclineQuotationRequest,
    QuotationLine,
    QuotationState,
    RequestQuotationLine,
    RequestQuotationRequest,
    VolumeTier,
} from './business.ts';

export {
    ALLERGEN_CONTAINMENTS,
    ALLERGEN_DECLARATION_ORIGINS,
    ALLERGEN_VERIFICATIONS,
    CONSUMER_VISIBLE_STATUSES,
    COST_DECIMAL_PLACES,
    PLAN_DURATION_KINDS,
    PACKAGING_CATEGORY_CODE,
    PACKAGING_BASES,
    PRICE_STATUSES,
    PRODUCTION_MODES,
    PRODUCT_FAMILY_CATEGORY_CODES,
    PUBLISHABLE_STATUSES,
    RECIPE_KINDS,
    RECIPE_SELLER_KINDS,
    STOCK_BLOCKERS,
    isConsumerVisible,
    isPlanDurationConsistent,
    isPriceEntryConsistent,
    isRecipeKind,
} from './kitchen-admin.ts';
export type {
    AdminEntityMeta,
    AdminRecordMeta,
    AllergenClass,
    AllergenContainment,
    AllergenDeclarationOrigin,
    AllergenSource,
    AllergenVerification,
    BranchOperating,
    BranchOperatingDay,
    CatalogueItemRef,
    ChannelAvailability,
    CostAmount,
    CreateDeliveryZoneRequest,
    CreateIngredientRequest,
    ConfirmIngredientAllergensRequest,
    AllergenReferenceCandidate,
    AllergenReferenceSelection,
    AllergenReferenceSearchRequest,
    AllergenReferenceSearchResult,
    ImportIngredientAllergenReferenceRequest,
    NutritionReferenceCandidate,
    NutritionReferenceSelection,
    TypedNutrition,
    IngredientAssistReference,
    IngredientAssistSuggestion,
    CreateMealRequest,
    CreatePlanRequest,
    CreateProductRequest,
    CreateRecipeRequest,
    DeliveryWindow,
    CreateDeliveryWindowRequest,
    DeliveryZoneAdmin,
    DeliveryZoneAdminFilter,
    IngredientAdmin,
    RecordPhotoSubject,
    SetRecordPhotoRequest,
    IngredientAdminFilter,
    IngredientAllergenMapping,
    IngredientCategoryAdmin,
    RecipeAssistRequest,
    RecipeAssistSuggestion,
    RecipeStepToTranslate,
    RecipeTextLine,
    RecipeUsualShare,
    IngredientReferenceSeries,
    KitchenAdminRepository,
    PackagingBasis,
    LocalisedText,
    LockedRequest,
    MealAdmin,
    MealAdminFilter,
    MealAvailabilityDay,
    PlanAdmin,
    PlanAdminFilter,
    PlanCombination,
    PlanDurationAdmin,
    PlanDurationKind,
    PlanVariantAdmin,
    PlanVariantInput,
    PriceListAdmin,
    PriceListAdminFilter,
    PriceListEntry,
    PriceListFigures,
    PriceListPage,
    PriceStatus,
    ProductAdmin,
    ProductAdminFilter,
    ProductionMode,
    ProductPackVariant,
    PublishableStatus,
    RecipeAdmin,
    RecipeAdminFilter,
    RecipeAdminSummary,
    RecipeAllergenDeclaration,
    ProductItemType,
    RecipeKind,
    RecipeSellerKind,
    RecipeSoldAs,
    RecipeSoldAsPack,
    RecipeLine,
    RecipePackagingLine,
    RecipePackagingLineInput,
    RecipeLineInput,
    RecipeOutput,
    RecipeOutputInput,
    RecipeRollupDraft,
    RecipeRollupPreview,
    RecipeStepAdmin,
    RecipeStepInput,
    RecipeVersionAdmin,
    RecipeVersionSummary,
    RecipeCostFigures,
    RecipeComputedCost,
    RecipeCostHalf,
    RecipeLineCost,
    RecipeLineCostSource,
    RecipeLineSourceRecipe,
    ProducedByRecipe,
    RecipePackageCost,
    TechnicalSheetAdmin,
    TechnicalSheetLineAdmin,
    TransferResource,
    DownloadedFile,
    ImportUpload,
    ImportRowOutcomeKind,
    ImportRowOutcome,
    ImportReport,
    ImportNoteCode,
    ImportRowNote,
    IngredientSuggestionRef,
    IngredientSuggestionResult,
    RecipeSheetBundle,
    ReferenceSeries,
    RollupWarning,
    ServiceArea,
    ServiceAreaFilter,
    SetBranchOperatingRequest,
    SetChannelAvailabilityRequest,
    SetZoneWindowsRequest,
    UpdateDeliveryWindowRequest,
    SetItemChannelOffer,
    SetItemChannelPricesRequest,
    ItemChannelOffer,
    ItemChannelPrices,
    ItemPack,
    ItemPackComponent,
    ItemPackCounter,
    ItemPackPlace,
    ItemPackPrice,
    ItemPacks,
    PackCostWithheldReason,
    PackPlace,
    RecipePackCost,
    RecipeRollupPack,
    SetItemPack,
    SetItemPacksRequest,
    TradeChannel,
    SetIngredientAllergensRequest,
    SetMealAvailabilityRequest,
    SetPlanCombinationsRequest,
    SetPlanDurationsRequest,
    SetPlanVariantsRequest,
    SetPriceListEntriesRequest,
    SetRecipeLinesRequest,
    SetRecipePackagingRequest,
    SetRecipeOutputsRequest,
    RecipeStepPhoto,
    SetRecipeStepsRequest,
    SetZoneAreasRequest,
    StockBlocker,
    UpdateDeliveryZoneRequest,
    UpdateIngredientRequest,
    UpdateMealRequest,
    UpdatePlanRequest,
    UpdateProductRequest,
    UpdateRecipeRequest,
} from './kitchen-admin.ts';
export {
    SALES_CHANNEL_KINDS,
    WHOLESALE_CHANNEL_KINDS,
    isWholesaleChannelKind,
} from './kitchen-wholesale.ts';
export type {
    CreatePriceListRequest,
    CreateSalesChannelRequest,
    ItemChannelOffering,
    PriceListChannels,
    PriceListCustomerScope,
    SalesChannelKind,
    SalesChannelRecord,
    SetPriceListChannelsRequest,
} from './kitchen-wholesale.ts';

export {
    CONSUMPTION_EXCEPTION_REASON_CODES,
    PRODUCTION_COST_SOURCES,
    PRODUCTION_COST_STATUSES,
    PRODUCTION_LINE_KINDS,
    PRODUCTION_ORDER_STATUSES,
    PURCHASE_ORDER_STATUSES,
    RECEIPT_COST_STATUSES,
    QUALITY_CHECK_STATUSES,
    QUALITY_CHECK_SUBJECT_TYPES,
    SPEND_SUMMARY_GROUPINGS,
    SPEND_SUMMARY_INCLUDES,
    STOCK_MOVEMENT_REASONS,
    STOCK_WASTE_REASONS,
    formatGtin,
} from './kitchen-ops.ts';
export type {
    AbandonProductionOrderRequest,
    AddIngredientBarcodeRequest,
    BarcodeScan,
    GoodsReceiptFilter,
    IngredientBarcode,
    IngredientBarcodeLink,
    IngredientBarcodeOrigin,
    IngredientBarcodeScan,
    LinkIngredientBarcodeRequest,
    ReceiptLineTraceability,
    CompleteProductionOrderRequest,
    CompleteReceiptPriceLine,
    CompleteReceiptPricesRequest,
    ConsumptionException,
    ConsumptionExceptionFilter,
    ConsumptionExceptionRetry,
    ConsumptionExceptionTotals,
    AddBranchClosureRequest,
    BranchClosure,
    CreateBranchRequest,
    DuplicateStockGroup,
    KitchenSetup,
    KitchenSetupStep,
    ConsumptionExceptionReasonCode,
    CreateProductionOrderRequest,
    CreateProductionOrdersItem,
    CreateProductionOrdersRequest,
    ProductionRequirements,
    CreatePurchaseOrderInput,
    CreatePurchaseOrdersRequest,
    CreateQualityCheckRequest,
    CreateSupplierRequest,
    CurrencyOption,
    DeleteSupplierLinkRequest,
    GoodsReceipt,
    GoodsReceiptDetail,
    GoodsReceiptLine,
    GoodsReceiptLineInput,
    GoodsReceiptResult,
    ItemLatestPurchase,
    KitchenOpsRepository,
    InventoryValue,
    InventoryValueRow,
    LastPurchase,
    MeasurementUnitOption,
    KitchenAnalyticsChannel,
    KitchenAnalyticsChannelVolume,
    KitchenAnalyticsDay,
    KitchenAnalyticsFilter,
    KitchenAnalyticsItem,
    KitchenAnalyticsReport,
    KitchenAnalyticsTotals,
    MonthlyCostReportFilter,
    DishMargin,
    DishMarginPack,
    DishMargins,
    MonthlyCostReportRow,
    Payable,
    PayablePriceRise,
    Payables,
    OrderProposal,
    OrderProposalItem,
    OrderProposalOrigin,
    PostGoodsReceiptRequest,
    ProcurementReference,
    ProductionBatchYield,
    ProductionCostSource,
    ProductionCostStatus,
    ProductionLineKind,
    ProductionOrder,
    ProductionOrderDetail,
    ProductionOrderFilters,
    ProductionOrderLine,
    ProductionOrderPage,
    ProductionOrderStatus,
    ProductionPlan,
    ProductionPlanHole,
    ProductionPlanLine,
    ProductionSheetBasis,
    ProductionTechnicalSheet,
    PurchaseLedgerFilter,
    PurchaseLedgerLine,
    PurchaseOrder,
    PurchaseOrderBranch,
    PurchaseOrderFilter,
    PurchaseOrderLine,
    PurchaseOrderLineInput,
    PurchaseOrderReceiptRef,
    PurchaseOrderStatus,
    PurchaseOrderSupplier,
    QualityCheck,
    QualityCheckResult,
    QualityCheckStatus,
    QualityCheckSubjectType,
    ReceiptCostStatus,
    ReceiptPurchaseOrderMatch,
    ReceiptPurchaseOrderMatchLine,
    ReceivableOrder,
    ReceivableOrderFilter,
    ReceivableOrderLine,
    RecipientSnapshot,
    RecipientSnapshotContact,
    ResolveConsumptionExceptionRequest,
    SetStockThresholdRequest,
    SpendSummary,
    SpendSummaryCurrencyTotals,
    SpendSummaryFilter,
    SpendSummaryGrouping,
    SpendSummaryInclude,
    SpendSummaryPeriod,
    SpendSummaryStockItemBreakdown,
    SpendSummarySupplierBreakdown,
    StockAdjustmentRequest,
    StockItem,
    StockItemBacking,
    StockLevel,
    StockMovement,
    StockMovementReason,
    StockWasteReason,
    ActivityEntry,
    ActivityPage,
    ActivityWindow,
    StockActivity,
    StockActivityMovement,
    StockWasteRequest,
    StockCountRequest,
    ReplaceSupplierContactsRequest,
    SuppliedItem,
    SuppliedStockItem,
    Supplier,
    SupplierContact,
    SupplierContactInput,
    SupplierDetail,
    SupplierFilter,
    SupplierLink,
    SupplierOption,
    SupplierPrimaryContact,
    SupplierRef,
    SuggestedQuantityBasis,
    SupplyNeedsCount,
    UnassignedReason,
    UnpricedReceipt,
    UnpricedReceiptFilter,
    UpdatePurchaseOrderRequest,
    UpdateSupplierRequest,
    UpsertSupplierLinkRequest,
} from './kitchen-ops.ts';

export {
    KITCHEN_ORDER_CANCELLATION_DISPOSITIONS,
    KITCHEN_ORDER_CANCELLATION_REASONS,
    KITCHEN_ORDER_PICKABLE_CANCELLATION_REASONS,
    KITCHEN_ORDER_FULFILMENT_TYPES,
    KITCHEN_ORDER_OPEN_STATUSES,
    KITCHEN_ORDER_PAYMENT_METHODS,
    KITCHEN_ORDER_STATUSES,
} from './kitchen-orders.ts';
export type {
    CancelKitchenOrderRequest,
    KitchenOrder,
    KitchenOrderBookRow,
    CloseFailedDeliveryRequest,
    FailKitchenOrderDeliveryRequest,
    HandToCourierRequest,
    KitchenOrderCancellationDisposition,
    KitchenOrderCancellationReason,
    KitchenOrderPickableCancellationReason,
    RedeliverKitchenOrderRequest,
    KitchenOrderAllergy,
    KitchenOrderAllergyItem,
    KitchenOrderDelivery,
    KitchenOrderDeliveryRun,
    KitchenOrderFilters,
    KitchenOrderFulfilmentType,
    KitchenOrderLine,
    KitchenOrderLineAllergen,
    KitchenDisplay,
    KitchenOrderPage,
    KitchenOrderPaymentMethod,
    KitchenOrderPaymentReceipt,
    KitchenOrderPaymentSummary,
    KitchenOrderPlanDay,
    KitchenOrderPlanMeal,
    KitchenOrdersRepository,
    KitchenOrderStatus,
    KitchenOrderTransitionRequest,
    RecordedKitchenOrderPayment,
    DecideOrderRefundRequest,
    OrderRefund,
    OrderRefundKind,
    OrderRefundLedger,
    OrderRefundStatus,
    RecordKitchenOrderPaymentRequest,
    RecordOrderRefundRequest,
} from './kitchen-orders.ts';

export {
    CALENDAR_BASES,
    CALENDAR_FORECAST_BASIS,
    ORDER_DESK_CUSTOMER_ORIGINS,
    ORDER_DESK_FULFILMENT_TYPES,
    ORDER_DESK_QUEUE_STATUSES,
    ORDER_DESK_WINDOWS,
} from './order-desk.ts';
export type {
    AddOrderDeskCustomerAddressRequest,
    AmendOrderDeskOrderRequest,
    AssignDeliveryJobRequest,
    AssignedDeliveryJob,
    CalendarBasis,
    CreateOrderDeskCustomerRequest,
    OrderDeskBasketLine,
    OrderDeskCalendar,
    OrderDeskCalendarCounts,
    OrderDeskCalendarDay,
    OrderDeskCalendarFilters,
    OrderDeskCalendarMeta,
    OrderDeskCalendarWindow,
    CashRun,
    CashSettlementRecord,
    DailyCloseRecord,
    DailyCloseTotal,
    OpenDailyClose,
    OrderDeskCloses,
    TillBranch,
    RecordDailyCloseRequest,
    CourierCashOwed,
    CourierCashRun,
    DriverCashOwed,
    OrderDeskCashReport,
    OrderDeskCashReportAdjustment,
    OrderDeskCashReportFilters,
    OrderDeskCashReportMeta,
    OrderDeskCashReportRow,
    OrderDeskCashReportTotal,
    OrderDeskSettlements,
    RecordCashSettlementRequest,
    OrderDeskCounterPayment,
    OrderDeskCustomer,
    OrderDeskCustomerAddress,
    OrderDeskCustomerContact,
    OrderDeskPlanMeal,
    OrderDeskPlanMealDish,
    OrderDeskCustomerCreated,
    OrderDeskCustomerOrigin,
    OrderDeskCustomerAllergies,
    OrderDeskCustomerSearch,
    OrderDeskDeliveryJob,
    OrderDeskDeliveryWindow,
    OrderDeskDriver,
    OrderDeskDrivers,
    OrderDeskFulfilmentType,
    OrderDeskNotComputable,
    OrderDeskPaymentSummary,
    OrderDeskQueue,
    OrderDeskQueueFilters,
    OrderDeskQueueMeta,
    OrderDeskQueueRow,
    OrderDeskQueueStatus,
    OrderDeskQuote,
    OrderDeskQuoteLine,
    OrderDeskRefusal,
    OrderDeskRepository,
    OrderDeskRequirement,
    OrderDeskRequirements,
    OrderDeskRequirementsFilters,
    OrderDeskRequirementsMeta,
    OrderDeskSaleRequest,
    OrderDeskShortfallCount,
    OrderDeskToday,
    OrderDeskTodayAmount,
    WeeklyStockCheck,
    WeeklyStockShortfall,
    OrderDeskWindow,
    PlaceOrderDeskSaleRequest,
    UpdateOrderDeskCustomerRequest,
} from './order-desk.ts';

export {
    DELIVERY_FAILURE_REASONS,
    DRIVER_JOB_STATUSES,
    DRIVER_JOB_TRACKING_STATUSES,
} from './driver-jobs.ts';
export type {
    DeliverDriverJobRequest,
    DeliveryFailureReason,
    FailDeliveryRequest,
    DriverJob,
    DriverJobDelivery,
    DriverJobStatus,
    DriverJobsRepository,
    DriverRunSheet,
    DriverJobTrackingStatus,
} from './driver-jobs.ts';

export { KITCHEN_CUSTOMER_TYPES } from './kitchen-customers.ts';
export type {
    KitchenCustomer,
    KitchenCustomerAddress,
    KitchenCustomerCompany,
    KitchenCustomerCompanyContact,
    KitchenCustomerContact,
    KitchenCustomerDetail,
    KitchenCustomerFilter,
    KitchenCustomerList,
    KitchenCustomersRepository,
    KitchenCustomerType,
} from './kitchen-customers.ts';

export { STAFF_ALERT_TYPES } from './staff-alerts.ts';
export type {
    KitchenServiceSettings,
    StaffAlert,
    StaffAlertList,
    StaffAlertsRepository,
    StaffAlertType,
    StorefrontProfile,
} from './staff-alerts.ts';

export { KITCHEN_QUOTATION_STATUSES } from './kitchen-quotations.ts';
export type {
    KitchenQuotation,
    KitchenQuotationLine,
    KitchenQuotationPrice,
    KitchenQuotationsRepository,
    KitchenQuotationStatus,
    QuoteKitchenQuotationRequest,
} from './kitchen-quotations.ts';

export { REVIEW_PRIORITIES, REVIEW_QUEUE_STATES, REVIEW_SUBJECTS } from './professional.ts';
export type {
    ApproveReviewRequest,
    DietitianNote,
    ProfessionalRepository,
    RequestChangesRequest,
    ReviewDetail,
    ReviewPriority,
    ReviewQueueFilter,
    ReviewQueueItem,
    ReviewQueueState,
    ReviewSubject,
    SetDietitianNoteRequest,
    SetOverrideRequest,
} from './professional.ts';

/* ------------------------------------------------------------------------------------------------
 * The four journey contracts (J1, G1, B1), registered by the integrator wave.
 *
 * Each was declared standalone and unregistered while its mock world and its screens were built,
 * for the reason each file's header gives: adding a required field to a bundle nothing satisfies
 * breaks every consumer at once. Both implementations now exist — the fixture worlds under
 * `../mock/{account,guest,b2b-application}/` and the HTTP repositories under `../api/` — so the
 * fields are required like the other thirteen and the three application-side shims that probed for
 * them are deleted.
 * ---------------------------------------------------------------------------------------------- */

export { CONTACT_KINDS, OTP_CHANNELS, OTP_PURPOSES } from './verification.ts';
export type {
    AddContactPointRequest,
    ContactKind,
    ContactPoint,
    ContactPointAdded,
    IssueOtpRequest,
    OtpChallenge,
    OtpChannel,
    OtpPurpose,
    OtpVerificationResult,
    ResendOtpRequest,
    VerificationRepository,
    VerifyOtpRequest,
} from './verification.ts';

export {
    ACCOUNT_CHECKLIST_STEPS,
    ACCOUNT_LIFECYCLES,
    ALLERGEN_SEVERITIES,
    CLOSURE_BLOCKER_CODES,
    CLOSURE_BLOCKER_STATUSES,
    CLOSURE_REASON_CODES,
    CLOSURE_REQUEST_STATUSES,
    CLOSURE_SCOPES,
    FOOD_EXCLUSION_KINDS,
} from './account.ts';
export type {
    AccountChecklistItem,
    AccountChecklistStep,
    AccountLifecycle,
    AccountOverview,
    AccountRepository,
    AccountServiceArea,
    AccountSetupChecklist,
    AllergenDeclaration,
    AllergenSeverity,
    ClosureBlocker,
    ClosureBlockerCode,
    ClosureBlockerStatus,
    ClosurePreconditions,
    ClosureReasonCode,
    ClosureRequestStatus,
    ClosureScope,
    ClosureTicket,
    ConsentDefinition,
    ConsentState,
    CustomerAccount,
    CustomerAddress,
    DietaryIngredientMatch,
    DietaryProfile,
    FoodExclusion,
    FoodExclusionKind,
    RequestClosureRequest,
    SaveAddressRequest,
    SaveDietaryProfileRequest,
    SetConsentRequest,
    VerifyClosureRequest,
} from './account.ts';

export {
    GUEST_CAPABILITIES,
    GUEST_ORDER_STATES,
    GUEST_PAYMENT_METHODS,
    GUEST_SESSION_GRADES,
} from './guest.ts';
export type {
    ConfirmGuestContactRequest,
    ConfirmGuestDeletionRequest,
    ConvertGuestRequest,
    GuestCapability,
    GuestCheckoutDraft,
    GuestContact,
    GuestContactChallenge,
    GuestConversionPrefill,
    GuestConversionResult,
    GuestDeletionAcknowledgement,
    GuestDeletionOutcome,
    GuestOrder,
    GuestOrderLine,
    GuestOrderState,
    GuestPaymentMethod,
    GuestRepository,
    GuestSession,
    GuestSessionGrade,
    RequestGuestDeletionRequest,
    StartGuestSessionRequest,
    UpdateGuestContactRequest,
} from './guest.ts';

export {
    AGREEMENT_SIGNATURE_KINDS,
    AGREEMENT_STATUSES,
    B2B_APPLICATION_SECTIONS,
    B2B_APPLICATION_STATES,
    B2B_BUSINESS_TYPES,
    B2B_CONTACT_ROLES,
    B2B_DELIVERY_WINDOWS,
    B2B_DOCUMENT_KINDS,
    B2B_ORDER_FREQUENCIES,
    B2B_PAYMENT_TERMS,
    B2B_PRODUCT_CATEGORIES,
    B2B_VOLUME_BANDS,
    KYC_REJECTION_REASONS,
    KYC_REVIEW_STATUSES,
    OFFBOARDING_STATUSES,
    OFFBOARDING_TRIGGERS,
    PROVISIONING_STEPS,
    SETTLEMENT_CHECK_CODES,
    SETTLEMENT_OUTCOMES,
    SETTLEMENT_STATUSES,
} from './b2b-application.ts';
export type {
    AgreementSeller,
    AgreementSignatureKind,
    AgreementStatus,
    AgreementTerms,
    B2BAgreement,
    B2BApplication,
    B2BApplicationContact,
    B2BApplicationLocation,
    B2BApplicationRepository,
    B2BApplicationSection,
    B2BApplicationSectionState,
    B2BApplicationSections,
    B2BApplicationState,
    B2BBusinessType,
    B2BCompanySection,
    B2BContactRole,
    B2BDeliveryWindow,
    B2BDocumentKind,
    B2BLogisticsSection,
    B2BOffboarding,
    B2BOrderFrequency,
    B2BPaymentTerms,
    B2BProductCategory,
    B2BSectionPayload,
    B2BSignatorySection,
    B2BTradeTermsSection,
    B2BVolumeBand,
    DocumentDownload,
    KycDocument,
    KycRejectionReason,
    KycReviewStatus,
    OffboardingArchive,
    OffboardingRevocation,
    OffboardingSettlement,
    OffboardingSignoff,
    OffboardingStatus,
    OffboardingTrigger,
    ProvisioningProgress,
    ProvisioningStep,
    ProvisioningStepState,
    ReviewerRequest,
    SettlementCheck,
    SettlementCheckCode,
    SettlementOutcome,
    SettlementStatus,
    SignAgreementRequest,
    SignOffOffboardingRequest,
    SignatureEvidence,
    UploadDocumentRequest,
} from './b2b-application.ts';

export { PLATFORM_APPLICATION_STATUSES, PLATFORM_INVITATION_STATUSES } from './platform-b2b.ts';
export type {
    AgreementTermsInput,
    PlatformApplicationFilter,
    PlatformApplicationStatus,
    PlatformB2bApplication,
    PlatformB2bApplicationSummary,
    PlatformB2bRepository,
    PlatformInvitation,
    PlatformInvitationStatus,
    PlatformKycDocument,
    ProvisionOutcome,
    SellerPriceListOption,
} from './platform-b2b.ts';

/* ------------------------------------------------------------------------------------------------
 * PA1 — platform administration of kitchen tenants.
 *
 * Registered in the bundle on the day it was written, unlike the four journey families above. They
 * were declared standalone because their screens were built before their endpoints existed, and a
 * required field on a bundle nothing satisfies breaks every consumer at once. This family had both
 * implementations before it had a screen — the routes shipped with the same phase — so there was
 * never a window in which registering it would have cost anything.
 * ---------------------------------------------------------------------------------------------- */

export { INVITATION_STATUSES, isAcceptable } from './invitations.ts';
export type {
    AcceptedInvitation,
    Invitation,
    InvitationOrganisation,
    InvitationStatus,
    InvitationsRepository,
} from './invitations.ts';

export { KITCHEN_TENANT_STATUSES, isReactivatable, isTradingStatus } from './platform-admin.ts';
export type {
    CreateKitchenRequest,
    InviteOwnerRequest,
    KitchenCatalogueCounts,
    KitchenTenantFilter,
    KitchenTenantStatus,
    LockedPlatformRequest,
    OwnerInvitation,
    OwnerRevocation,
    PlatformAdminRepository,
    PlatformKitchen,
    PlatformKitchenBranch,
    PlatformKitchenOwner,
    PlatformKitchenSummary,
    RenameKitchenRequest,
    SuspendKitchenRequest,
} from './platform-admin.ts';

export {
    STAFF_INVITATION_STATUSES,
    TEAM_MEMBER_STATUSES,
    isDeletableRole,
    isReactivatableMember,
    isWorkingMember,
} from './access-admin.ts';
export type {
    AccessAdminRepository,
    CreateRoleRequest,
    CreateStaffAccountRequest,
    CreatedRole,
    CreatedStaffAccount,
    InviteStaffRequest,
    LockedMemberRequest,
    MembershipRoleAssignment,
    OrganisationRole,
    OrganisationRoleSummary,
    PermissionDefinition,
    PermissionDomain,
    SetMemberRolesRequest,
    SetMemberScopeRequest,
    StaffInvitation,
    StaffInvitationStatus,
    StaffSignInDomain,
    TeamFilter,
    TeamMember,
    TeamMemberBranch,
    TeamMemberResult,
    TeamMemberRole,
    TeamMemberStatus,
    TeamMemberSummary,
    UpdateRoleRequest,
} from './access-admin.ts';

/**
 * The complete data surface a screen may reach. Nothing else is exported to the application: a
 * screen depends on this bundle, never on a transport (plan §18).
 *
 * ## The thirteen fields are all required, and that is the point
 *
 * Wave 1.1 declared the eight Prompt 2 contracts behind a separate `PrototypeRepositories` interface
 * because neither implementation existed yet, and adding required fields to a bundle nothing
 * satisfies breaks every consumer at once. Wave 1.2 built both — the fixture world in
 * `../mock/prototype/` and the written-out rejections in `../api/prototype-repositories.ts` — so the
 * split has been folded away and the extra interface deleted.
 *
 * Required rather than optional is deliberate. An optional repository turns every call site into
 * `repositories.planner?.getWeek(...)`, and the compiler stops being able to prove that both
 * implementations cover the whole surface, which is the entire reason the contracts exist. With them
 * required, adding a method to any contract fails the build in exactly two places — the mock and the
 * API stub — which is where it should fail.
 *
 * The nine are *proposed*, not implemented: against the real API every one of them rejects with
 * `prototype.not_implemented` naming the endpoint it would have called. A screen therefore compiles
 * against the same surface in both modes and differs only in what it renders when the call fails.
 *
 * `kitchenAdmin` joined in K1 as the thirteenth field. It is required like the rest — the kitchen
 * workspace is a route area, not an optional add-on, and an optional repository would put a `?.` in
 * front of every management call and stop the compiler proving the two implementations match.
 *
 * ## Thirteen became seventeen
 *
 * `verification`, `account`, `guest` and `b2bApplication` joined together in the integrator wave.
 * They were declared standalone for two phases while their screens were built against the mock
 * worlds, and the application reached them through three probing shims under
 * `apps/universal/src/features/*` that resolved a field the bundle might or might not carry. That
 * arrangement bought exactly one thing — the ability to ship the screens before the endpoints —
 * and cost the property this bundle exists for: the compiler could not prove the two
 * implementations covered the same surface, and in `api` mode every one of those screens called a
 * `Proxy` that threw. The endpoints exist now, so the fields are required and the shims are gone.
 */
export interface Repositories {
    /**
     * The implementation discriminant.
     *
     * `'api'` is the only value since ADR-0013 deleted the mock implementation. The field survives
     * the narrowing because the api bundle and the test stubs both carry it, and because a future
     * second implementation (an offline cache, say — ADR-0012) would widen it again; nothing may
     * branch on it today, which the closed union now proves at compile time.
     */
    readonly kind: 'api';

    readonly auth: AuthRepository;
    readonly session: SessionRepository;
    readonly context: ContextRepository;
    readonly devices: DeviceRepository;

    readonly verification: VerificationRepository;
    readonly account: AccountRepository;
    readonly guest: GuestRepository;
    readonly b2bApplication: B2BApplicationRepository;

    readonly marketplace: MarketplaceRepository;
    readonly nutrition: NutritionRepository;
    readonly planner: MealPlanRepository;
    readonly foods: FoodRepository;
    readonly virtualDietitian: VirtualDietitianRepository;
    readonly commerce: CommerceRepository;
    readonly business: BusinessRepository;
    readonly professional: ProfessionalRepository;
    readonly kitchenAdmin: KitchenAdminRepository;
    /**
     * Inventory, receipts-only procurement, production and quality control (O1–O4).
     *
     * A sibling of `kitchenAdmin` rather than a branch of it — see `./kitchen-ops.ts`'s header for
     * why the two contracts do not share a shape.
     */
    readonly kitchenOps: KitchenOpsRepository;

    /**
     * The orders placed against this kitchen, and the three actions that move them.
     *
     * A sibling of `commerce` rather than a branch of it. `commerce` is the *buyer's* order — a
     * receipt, with no tariff, no delivery zone and no lock version on it — and this one is the
     * seller's, which carries all three because this is the audience that writes. See
     * `./kitchen-orders.ts`'s header for why the two shapes are built independently rather than one
     * being the other minus some fields.
     */
    readonly kitchenOrders: KitchenOrdersRepository;

    /**
     * The Order Desk's queue — the same open orders as `kitchenOrders`, in the order somebody has
     * to work them, with the day and clock that ordering was computed against.
     *
     * Its own field rather than a method on `kitchenOrders`, and the reason is the sort. The order
     * book is walked with a cursor, newest first; this queue is sorted by a *computed* due instant
     * across three tables, which `CursorPage` cannot page. One contract carrying both would have to
     * publish a cursor that is meaningless on half its methods. It also reads two fields the book
     * does not — a customer's name and phone number, behind their own permission code — so the
     * narrower surface is the one that can state that boundary in a single place.
     *
     * Read-only. Moving an order stays on `kitchenOrders`, where the `lockVersion` and the three
     * `If-Match` writes already live; two modules able to transition the same row would be two
     * ideas of which version they hold.
     */
    readonly orderDesk: OrderDeskRepository;

    /**
     * The B2B quotations submitted against this kitchen, and the one action that answers them.
     *
     * A sibling of `business` rather than a branch of it, for the reason `kitchenOrders` is a
     * sibling of `commerce`: `business` is the **buyer's** quotation — the ask they raised and the
     * decision they take on the answer — and this one is the **seller's**, which carries the line
     * identifiers and the lock version the buyer's shape has no use for and should not be handed.
     * The two are reached through different routes, gated by different permissions, and an
     * invalidation should never cross between them. See `./kitchen-quotations.ts`'s header.
     */
    readonly kitchenQuotations: KitchenQuotationsRepository;

    /**
     * The kitchen's customer book: a read-only reference list and record. Wider than the desk's
     * customer shape on purpose — see `./kitchen-customers.ts`'s header.
     */
    readonly kitchenCustomers: KitchenCustomersRepository;

    /**
     * The top-bar alerts addressed to the caller, and the kitchen's service timings that decide
     * when they fire. See `./staff-alerts.ts`.
     */
    readonly staffAlerts: StaffAlertsRepository;

    /**
     * One driver's run sheet, and the stamp that closes a job.
     *
     * Not a branch of `kitchenOrders` and not a branch of `commerce`. Both of those are *orders* —
     * the seller's ticket and the buyer's receipt — and this is a **delivery job**, a different row
     * in a different module with its own two-axis status. The only field they share is the order
     * identifier, which is exactly the seam a driver reads out loud and nothing more.
     *
     * The narrowest surface on this bundle, and deliberately: two methods, no filters, no cursor,
     * no lock version. See `./driver-jobs.ts` for why each of those absences is the subject's shape
     * rather than a gap. The routes carry no permission code — `where driver_user_id = me` is the
     * whole isolation — so there is no call here that could reach another driver's work.
     */
    readonly driverJobs: DriverJobsRepository;

    /**
     * Platform administration of kitchen tenants (PA1) — the nineteenth field.
     *
     * Not a branch of `kitchenAdmin` and never could be. That contract is a kitchen managing
     * itself; this one is the platform managing kitchens, and the only shape they share is the word
     * "kitchen". Required like the rest: `/platform-admin` is a route area, and an optional
     * repository would put a `?.` in front of every call and stop the compiler proving the mock and
     * the API implementations cover the same surface.
     */
    readonly platformAdmin: PlatformAdminRepository;

    /**
     * The platform reviewer's half of B2B onboarding — queue, file, decision, agreement,
     * provisioning. Not a branch of `b2bApplication`: a reviewer sees internal notes, drafts and
     * duplicate matches an applicant's client must never receive. See `./platform-b2b.ts`.
     */
    readonly platformB2b: PlatformB2bRepository;

    /**
     * Taking up an offer of membership (PA1) — the twentieth field.
     *
     * Required like the rest, and required for a reason the others do not have: `getInvitation` is
     * the one call on this bundle that is answered with **no credential at all**, so the screen
     * behind it renders for a visitor who is not signed in and may have no account. An optional
     * field would put a `?.` in front of the first thing that visitor's browser does.
     *
     * Not a branch of `platformAdmin` — that is the operator issuing invitations from behind two
     * platform gates — and not a branch of `account`, because the acceptor may not have one. See
     * `./invitations.ts` for the full argument.
     */
    readonly invitations: InvitationsRepository;

    /**
     * A kitchen administering itself (AA1) — the twenty-first field.
     *
     * Required like the rest. `/kitchen/team` and `/kitchen/roles` are ordinary screens inside a
     * route area that already exists, and an optional repository would put a `?.` in front of every
     * call and stop the compiler proving that the surface is covered.
     *
     * Not a branch of `platformAdmin`, whose subject is somebody else's tenant behind a platform
     * gate, and not a branch of `kitchenAdmin`, whose records all carry a publication status a role
     * does not have. See `./access-admin.ts` for the full argument.
     *
     * It carries `listStaffSignInDomains`, which is the one call on this repository answered with no
     * credential at all — the sign-in screen reads it before anybody has signed in.
     */
    readonly accessAdmin: AccessAdminRepository;
}
export type * from './dish-options.ts';
export { COMPLAINT_CAUSES, COMPLAINT_OUTCOMES } from './complaints.ts';
export type {
    ComplaintCause,
    ComplaintOutcome,
    OrderComplaint,
    RecordComplaintRequest,
    UpdateComplaintRequest,
} from './complaints.ts';
export type {
    CookingTemperature,
    RecordCookingTemperatureRequest,
    RecordTemperatureRequest,
    TemperatureLog,
    TemperatureReading,
    TemperatureSlot,
    TemperatureUnit,
    TemperatureUnitDraft,
} from './temperature-logs.ts';
