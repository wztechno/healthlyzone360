<?php

declare(strict_types=1);

use Healthy360\AccessAdministration\Http\Controllers\MembershipRoleReplaceController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationMembershipEndController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationMembershipIndexController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationMembershipReactivateController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationMembershipScopeUpdateController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationMembershipShowController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationMembershipSuspendController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationRoleDeleteController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationRoleIndexController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationRoleShowController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationRoleStoreController;
use Healthy360\AccessAdministration\Http\Controllers\OrganisationRoleUpdateController;
use Healthy360\AccessAdministration\Http\Controllers\PermissionCatalogueIndexController;
use Healthy360\AccessAdministration\Http\Controllers\StaffAccountStoreController;
use Healthy360\Allergens\Http\Controllers\AllergenClassDeactivateController;
use Healthy360\Allergens\Http\Controllers\AllergenClassStoreController;
use Healthy360\Allergens\Http\Controllers\AllergenClassUpdateController;
use Healthy360\Allergens\Http\Controllers\PublicAllergenClassIndexController;
use Healthy360\Audit\Http\Controllers\AuditActivityIndexController;
use Healthy360\B2b\Http\Controllers\B2bAgreementIndexController;
use Healthy360\B2b\Http\Controllers\B2bAgreementShowController;
use Healthy360\B2b\Http\Controllers\B2bAgreementSignatureChallengeController;
use Healthy360\B2b\Http\Controllers\B2bAgreementSignController;
use Healthy360\B2b\Http\Controllers\B2bApplicationContactReplaceController;
use Healthy360\B2b\Http\Controllers\B2bApplicationIndexController;
use Healthy360\B2b\Http\Controllers\B2bApplicationLocationReplaceController;
use Healthy360\B2b\Http\Controllers\B2bApplicationSectionUpdateController;
use Healthy360\B2b\Http\Controllers\B2bApplicationShowController;
use Healthy360\B2b\Http\Controllers\B2bApplicationStoreController;
use Healthy360\B2b\Http\Controllers\B2bApplicationSubmitController;
use Healthy360\B2b\Http\Controllers\B2bApplicationWithdrawController;
use Healthy360\B2b\Http\Controllers\B2bCatalogueItemIndexController;
use Healthy360\B2b\Http\Controllers\B2bCatalogueItemShowController;
use Healthy360\B2b\Http\Controllers\CorporateProgrammeIndexController;
use Healthy360\B2b\Http\Controllers\CorporateProgrammeShowController;
use Healthy360\B2b\Http\Controllers\InvitationAcceptController;
use Healthy360\B2b\Http\Controllers\InvitationShowController;
use Healthy360\B2b\Http\Controllers\KitchenQuotationIndexController;
use Healthy360\B2b\Http\Controllers\KitchenQuotationQuoteController;
use Healthy360\B2b\Http\Controllers\KitchenQuotationShowController;
use Healthy360\B2b\Http\Controllers\KycDocumentDownloadController;
use Healthy360\B2b\Http\Controllers\KycDocumentIndexController;
use Healthy360\B2b\Http\Controllers\KycDocumentStoreController;
use Healthy360\B2b\Http\Controllers\OffboardingArchiveController;
use Healthy360\B2b\Http\Controllers\OffboardingCancelController;
use Healthy360\B2b\Http\Controllers\OffboardingRevokeAccessController;
use Healthy360\B2b\Http\Controllers\OffboardingSettlementCheckController;
use Healthy360\B2b\Http\Controllers\OffboardingSettlementWaiverController;
use Healthy360\B2b\Http\Controllers\OffboardingShowController;
use Healthy360\B2b\Http\Controllers\OffboardingSignoffChallengeController;
use Healthy360\B2b\Http\Controllers\OffboardingSignoffController;
use Healthy360\B2b\Http\Controllers\OffboardingStoreController;
use Healthy360\B2b\Http\Controllers\OrganisationInvitationIndexController;
use Healthy360\B2b\Http\Controllers\OrganisationInvitationRevokeController;
use Healthy360\B2b\Http\Controllers\OrganisationInvitationStoreController;
use Healthy360\B2b\Http\Controllers\PlatformB2bAgreementIndexController;
use Healthy360\B2b\Http\Controllers\PlatformB2bAgreementReviseController;
use Healthy360\B2b\Http\Controllers\PlatformB2bAgreementSendController;
use Healthy360\B2b\Http\Controllers\PlatformB2bAgreementStoreController;
use Healthy360\B2b\Http\Controllers\PlatformB2bAgreementUpdateController;
use Healthy360\B2b\Http\Controllers\PlatformB2bApplicationApproveController;
use Healthy360\B2b\Http\Controllers\PlatformB2bApplicationClaimController;
use Healthy360\B2b\Http\Controllers\PlatformB2bApplicationDeclineController;
use Healthy360\B2b\Http\Controllers\PlatformB2bApplicationIndexController;
use Healthy360\B2b\Http\Controllers\PlatformB2bApplicationProvisionController;
use Healthy360\B2b\Http\Controllers\PlatformB2bApplicationRequestInformationController;
use Healthy360\B2b\Http\Controllers\PlatformB2bApplicationShowController;
use Healthy360\B2b\Http\Controllers\PlatformB2bInvitationIndexController;
use Healthy360\B2b\Http\Controllers\PlatformB2bInvitationResendController;
use Healthy360\B2b\Http\Controllers\PlatformKycDocumentDownloadController;
use Healthy360\B2b\Http\Controllers\PlatformKycDocumentReviewController;
use Healthy360\B2b\Http\Controllers\PlatformSellerPriceListIndexController;
use Healthy360\B2b\Http\Controllers\QuotationAcceptController;
use Healthy360\B2b\Http\Controllers\QuotationDeclineController;
use Healthy360\B2b\Http\Controllers\QuotationIndexController;
use Healthy360\B2b\Http\Controllers\QuotationShowController;
use Healthy360\B2b\Http\Controllers\QuotationStoreController;
use Healthy360\B2b\Http\Controllers\QuotationSubmitController;
use Healthy360\B2b\Http\Controllers\QuotationUpdateController;
use Healthy360\B2b\Http\Controllers\RecordExportShowController;
use Healthy360\B2b\Http\Controllers\RecordExportStoreController;
use Healthy360\Cart\Http\Controllers\CartItemDestroyController;
use Healthy360\Cart\Http\Controllers\CartItemStoreController;
use Healthy360\Cart\Http\Controllers\CartItemUpdateController;
use Healthy360\Cart\Http\Controllers\CartStoreController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemAllergenIndexController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemAllergensAssessedController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemAvailabilityReplaceController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemChannelReplaceController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemDietClassificationReplaceController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemIndexController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemIngredientReplaceController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemOffTodayController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemOptionController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemPublishController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemReadinessController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemRetireController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemShowController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemStoreController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemUpdateController;
use Healthy360\Catalogues\Http\Controllers\CatalogueItemVariantReplaceController;
use Healthy360\Catalogues\Http\Controllers\CatalogueReferenceNextController;
use Healthy360\Catalogues\Http\Controllers\DishMarginIndexController;
use Healthy360\Catalogues\Http\Controllers\PlanCombinationIndexController;
use Healthy360\Catalogues\Http\Controllers\PlanCombinationStoreController;
use Healthy360\Catalogues\Http\Controllers\PlanCombinationUpdateController;
use Healthy360\Catalogues\Http\Controllers\PlanDurationIndexController;
use Healthy360\Catalogues\Http\Controllers\PlanDurationStoreController;
use Healthy360\Catalogues\Http\Controllers\PlanDurationUpdateController;
use Healthy360\Catalogues\Http\Controllers\PlanEnergyBandIndexController;
use Healthy360\Catalogues\Http\Controllers\PlanEnergyBandStoreController;
use Healthy360\Catalogues\Http\Controllers\PlanEnergyBandUpdateController;
use Healthy360\Catalogues\Http\Controllers\PlanProfileShowController;
use Healthy360\Catalogues\Http\Controllers\PlanProfileUpdateController;
use Healthy360\Catalogues\Http\Controllers\PlanVariantDurationIndexController;
use Healthy360\Catalogues\Http\Controllers\PlanVariantDurationReplaceController;
use Healthy360\Catalogues\Http\Controllers\PlanVariantIndexController;
use Healthy360\Catalogues\Http\Controllers\PlanVariantReplaceController;
use Healthy360\Catalogues\Http\Controllers\PublicDietClassificationIndexController;
use Healthy360\Catalogues\Http\Controllers\RecipeStepPhotoStoreController;
use Healthy360\Catalogues\Http\Controllers\RecordPhotoDestroyController;
use Healthy360\Catalogues\Http\Controllers\RecordPhotoShowController;
use Healthy360\Catalogues\Http\Controllers\RecordPhotoStoreController;
use Healthy360\Catalogues\Http\Controllers\SalesChannelIndexController;
use Healthy360\Catalogues\Http\Controllers\SalesChannelShowController;
use Healthy360\Catalogues\Http\Controllers\SalesChannelStoreController;
use Healthy360\Catalogues\Http\Controllers\SalesChannelUpdateController;
use Healthy360\Customers\Closure\Http\Controllers\ClosureRequestCancelController;
use Healthy360\Customers\Closure\Http\Controllers\ClosureRequestLiveController;
use Healthy360\Customers\Closure\Http\Controllers\ClosureRequestStoreController;
use Healthy360\Customers\Closure\Http\Controllers\ClosureRequestVerifyController;
use Healthy360\Customers\Closure\Http\Controllers\PlatformClosureRequestStoreController;
use Healthy360\Customers\Guest\Http\Controllers\GuestContactStoreController;
use Healthy360\Customers\Guest\Http\Controllers\GuestContactVerifyController;
use Healthy360\Customers\Guest\Http\Controllers\GuestConvertController;
use Healthy360\Customers\Guest\Http\Controllers\GuestDeletionRequestStoreController;
use Healthy360\Customers\Guest\Http\Controllers\GuestDeletionVerifyController;
use Healthy360\Customers\Guest\Http\Controllers\GuestSessionShowController;
use Healthy360\Customers\Guest\Http\Controllers\GuestSessionStoreController;
use Healthy360\Customers\Http\Controllers\AddressDefaultController;
use Healthy360\Customers\Http\Controllers\AddressDestroyController;
use Healthy360\Customers\Http\Controllers\AddressIndexController;
use Healthy360\Customers\Http\Controllers\AddressStoreController;
use Healthy360\Customers\Http\Controllers\AddressUpdateController;
use Healthy360\Customers\Http\Controllers\ConsentDestroyController;
use Healthy360\Customers\Http\Controllers\ConsentIndexController;
use Healthy360\Customers\Http\Controllers\ConsentStoreController;
use Healthy360\Customers\Http\Controllers\ContactDestroyController;
use Healthy360\Customers\Http\Controllers\ContactIndexController;
use Healthy360\Customers\Http\Controllers\ContactPrimaryController;
use Healthy360\Customers\Http\Controllers\ContactStoreController;
use Healthy360\Customers\Http\Controllers\CustomerAccountShowController;
use Healthy360\Customers\Http\Controllers\CustomerAccountStoreController;
use Healthy360\Customers\Http\Controllers\DietaryIngredientSearchController;
use Healthy360\Customers\Http\Controllers\DietaryProfileReplaceController;
use Healthy360\Customers\Http\Controllers\DietaryProfileShowController;
use Healthy360\Delivery\Http\Controllers\DeliveryJobAssignController;
use Healthy360\Delivery\Http\Controllers\DeliveryJobIndexController;
use Healthy360\Delivery\Http\Controllers\DeliveryWindowArchiveController;
use Healthy360\Delivery\Http\Controllers\DeliveryWindowIndexController;
use Healthy360\Delivery\Http\Controllers\DeliveryWindowStoreController;
use Healthy360\Delivery\Http\Controllers\DeliveryWindowUpdateController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneArchiveController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneAreaIndexController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneAreaReplaceController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneIndexController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneShowController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneStoreController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneUpdateController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneWindowIndexController;
use Healthy360\Delivery\Http\Controllers\DeliveryZoneWindowReplaceController;
use Healthy360\Delivery\Http\Controllers\DriverJobClaimController;
use Healthy360\Delivery\Http\Controllers\DriverJobCountController;
use Healthy360\Delivery\Http\Controllers\DriverJobDeliverController;
use Healthy360\Delivery\Http\Controllers\DriverJobFailController;
use Healthy360\Delivery\Http\Controllers\DriverJobIndexController;
use Healthy360\Delivery\Http\Controllers\DriverJobPickUpController;
use Healthy360\Delivery\Http\Controllers\PublicDeliveryAreaIndexController;
use Healthy360\Identity\Http\Controllers\ContextController;
use Healthy360\Identity\Http\Controllers\DeviceController;
use Healthy360\Identity\Http\Controllers\MeController;
use Healthy360\Identity\Http\Controllers\MembershipController;
use Healthy360\Ingredients\Http\Controllers\AllergenReferenceImportController;
use Healthy360\Ingredients\Http\Controllers\AllergenReferenceSearchController;
use Healthy360\Ingredients\Http\Controllers\IngredientAliasDestroyController;
use Healthy360\Ingredients\Http\Controllers\IngredientAliasIndexController;
use Healthy360\Ingredients\Http\Controllers\IngredientAliasStoreController;
use Healthy360\Ingredients\Http\Controllers\IngredientAllergenConfirmController;
use Healthy360\Ingredients\Http\Controllers\IngredientAllergenIndexController;
use Healthy360\Ingredients\Http\Controllers\IngredientAllergenReplaceController;
use Healthy360\Ingredients\Http\Controllers\IngredientArchiveController;
use Healthy360\Ingredients\Http\Controllers\IngredientAssistController;
use Healthy360\Ingredients\Http\Controllers\IngredientBarcodeDestroyController;
use Healthy360\Ingredients\Http\Controllers\IngredientBarcodeIndexController;
use Healthy360\Ingredients\Http\Controllers\IngredientBarcodeScanController;
use Healthy360\Ingredients\Http\Controllers\IngredientBarcodeStoreController;
use Healthy360\Ingredients\Http\Controllers\IngredientCategoryIndexController;
use Healthy360\Ingredients\Http\Controllers\IngredientCategoryStoreController;
use Healthy360\Ingredients\Http\Controllers\IngredientCategoryUpdateController;
use Healthy360\Ingredients\Http\Controllers\IngredientDietAssistController;
use Healthy360\Ingredients\Http\Controllers\IngredientExportController;
use Healthy360\Ingredients\Http\Controllers\IngredientForkController;
use Healthy360\Ingredients\Http\Controllers\IngredientGapFillController;
use Healthy360\Ingredients\Http\Controllers\IngredientImportController;
use Healthy360\Ingredients\Http\Controllers\IngredientIndexController;
use Healthy360\Ingredients\Http\Controllers\IngredientPriceController;
use Healthy360\Ingredients\Http\Controllers\IngredientShowController;
use Healthy360\Ingredients\Http\Controllers\IngredientStoreController;
use Healthy360\Ingredients\Http\Controllers\IngredientSuggestionConfirmController;
use Healthy360\Ingredients\Http\Controllers\IngredientUpdateController;
use Healthy360\Ingredients\Http\Controllers\NutritionReferenceSearchController;
use Healthy360\Inventory\Http\Controllers\ConsumptionExceptionCountController;
use Healthy360\Inventory\Http\Controllers\ConsumptionExceptionIndexController;
use Healthy360\Inventory\Http\Controllers\ConsumptionExceptionResolveController;
use Healthy360\Inventory\Http\Controllers\ConsumptionExceptionRetryController;
use Healthy360\Inventory\Http\Controllers\DuplicateStockIndexController;
use Healthy360\Inventory\Http\Controllers\DuplicateStockResolveController;
use Healthy360\Inventory\Http\Controllers\OrderDeskRequirementsController;
use Healthy360\Inventory\Http\Controllers\OrderDeskShortfallCountController;
use Healthy360\Inventory\Http\Controllers\OrderDeskWeeklyCheckController;
use Healthy360\Inventory\Http\Controllers\StockActivityIndexController;
use Healthy360\Inventory\Http\Controllers\StockAdjustController;
use Healthy360\Inventory\Http\Controllers\StockCountController;
use Healthy360\Inventory\Http\Controllers\StockCountImportController;
use Healthy360\Inventory\Http\Controllers\StockItemIndexController;
use Healthy360\Inventory\Http\Controllers\StockItemTvaController;
use Healthy360\Inventory\Http\Controllers\StockLevelExportController;
use Healthy360\Inventory\Http\Controllers\StockLevelIndexController;
use Healthy360\Inventory\Http\Controllers\StockLowStockCountController;
use Healthy360\Inventory\Http\Controllers\StockThresholdController;
use Healthy360\Inventory\Http\Controllers\StockWasteController;
use Healthy360\Kitchens\Http\Controllers\BranchClosureController;
use Healthy360\Kitchens\Http\Controllers\BranchOperatingReplaceController;
use Healthy360\Kitchens\Http\Controllers\BranchOperatingShowController;
use Healthy360\Kitchens\Http\Controllers\BranchStoreController;
use Healthy360\Kitchens\Http\Controllers\KitchenPauseController;
use Healthy360\Kitchens\Http\Controllers\KitchenServiceSettingsShowController;
use Healthy360\Kitchens\Http\Controllers\KitchenServiceSettingsUpdateController;
use Healthy360\Kitchens\Http\Controllers\KitchenSetupController;
use Healthy360\Kitchens\Http\Controllers\PublicKitchenIndexController;
use Healthy360\Kitchens\Http\Controllers\PublicKitchenShowController;
use Healthy360\Kitchens\Http\Controllers\PublicMealIndexController;
use Healthy360\Kitchens\Http\Controllers\PublicMealPlanIndexController;
use Healthy360\Kitchens\Http\Controllers\PublicMealPlanShowController;
use Healthy360\Kitchens\Http\Controllers\PublicMealShowController;
use Healthy360\Kitchens\Http\Controllers\StorefrontProfileController;
use Healthy360\Orders\Http\Controllers\CheckoutPreviewController;
use Healthy360\Orders\Http\Controllers\GuestOrderShowController;
use Healthy360\Orders\Http\Controllers\GuestOrderStoreController;
use Healthy360\Orders\Http\Controllers\KitchenAnalyticsReportController;
use Healthy360\Orders\Http\Controllers\KitchenDisplayController;
use Healthy360\Orders\Http\Controllers\KitchenOrderCancelController;
use Healthy360\Orders\Http\Controllers\KitchenOrderConfirmController;
use Healthy360\Orders\Http\Controllers\KitchenOrderDeliveryController;
use Healthy360\Orders\Http\Controllers\KitchenOrderFulfilController;
use Healthy360\Orders\Http\Controllers\KitchenOrderIndexController;
use Healthy360\Orders\Http\Controllers\KitchenOrderReadyController;
use Healthy360\Orders\Http\Controllers\KitchenOrderShowController;
use Healthy360\Orders\Http\Controllers\KitchenOrderStartController;
use Healthy360\Orders\Http\Controllers\MyOrderCancelController;
use Healthy360\Orders\Http\Controllers\MyOrderIndexController;
use Healthy360\Orders\Http\Controllers\MyOrderShowController;
use Healthy360\Orders\Http\Controllers\OrderComplaintController;
use Healthy360\Orders\Http\Controllers\OrderPaymentReceiptStoreController;
use Healthy360\Orders\Http\Controllers\OrderRefundController;
use Healthy360\Orders\Http\Controllers\OrderStoreController;
use Healthy360\Orders\OrderDesk\Http\Controllers\KitchenCustomerIndexController;
use Healthy360\Orders\OrderDesk\Http\Controllers\KitchenCustomerShowController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskAmendmentController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCalendarController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCashReportController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCloseController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCustomerAddressStoreController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCustomerAllergyController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCustomerIndexController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCustomerStoreController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskCustomerUpdateController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskDeliveryAreaIndexController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskDeliveryWindowIndexController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskDishChoicesController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskDriverIndexController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskPlacementController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskPlanMealsController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskQueueController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskQuoteController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskSettlementController;
use Healthy360\Orders\OrderDesk\Http\Controllers\OrderDeskTodayController;
use Healthy360\Organisations\Http\Controllers\CurrentOrganisationController;
use Healthy360\Payments\Http\Controllers\PaymentIntentCaptureController;
use Healthy360\Payments\Http\Controllers\PaymentIntentStoreController;
use Healthy360\Payments\Http\Controllers\PaymentRefundStoreController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenHideController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenIndexController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenOwnerInvitationController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenOwnerRevokeController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenReactivateController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenRenameController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenShowController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenStoreController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenSuspendController;
use Healthy360\PlatformAdministration\Http\Controllers\PlatformKitchenUnhideController;
use Healthy360\Pricing\Http\Controllers\ItemChannelPricesSetController;
use Healthy360\Pricing\Http\Controllers\ItemChannelPricesShowController;
use Healthy360\Pricing\Http\Controllers\ItemPacksSetController;
use Healthy360\Pricing\Http\Controllers\ItemPacksShowController;
use Healthy360\Pricing\Http\Controllers\PriceListArchiveController;
use Healthy360\Pricing\Http\Controllers\PriceListChannelReplaceController;
use Healthy360\Pricing\Http\Controllers\PriceListEntryIndexController;
use Healthy360\Pricing\Http\Controllers\PriceListEntryReplaceController;
use Healthy360\Pricing\Http\Controllers\PriceListIndexController;
use Healthy360\Pricing\Http\Controllers\PriceListPublishController;
use Healthy360\Pricing\Http\Controllers\PriceListShowController;
use Healthy360\Pricing\Http\Controllers\PriceListStoreController;
use Healthy360\Pricing\Http\Controllers\PriceListUpdateController;
use Healthy360\Procurement\Http\Controllers\GoodsReceiptIndexController;
use Healthy360\Procurement\Http\Controllers\GoodsReceiptShowController;
use Healthy360\Procurement\Http\Controllers\GoodsReceiptStoreController;
use Healthy360\Procurement\Http\Controllers\InventoryValueReportController;
use Healthy360\Procurement\Http\Controllers\ItemLatestPurchaseIndexController;
use Healthy360\Procurement\Http\Controllers\MonthlyCostReportController;
use Healthy360\Procurement\Http\Controllers\OrderProposalController;
use Healthy360\Procurement\Http\Controllers\PayableController;
use Healthy360\Procurement\Http\Controllers\ProcurementReferenceController;
use Healthy360\Procurement\Http\Controllers\ProcurementSpendSummaryController;
use Healthy360\Procurement\Http\Controllers\PurchaseOrderCancelController;
use Healthy360\Procurement\Http\Controllers\PurchaseOrderIndexController;
use Healthy360\Procurement\Http\Controllers\PurchaseOrderIssueController;
use Healthy360\Procurement\Http\Controllers\PurchaseOrderShowController;
use Healthy360\Procurement\Http\Controllers\PurchaseOrderStoreController;
use Healthy360\Procurement\Http\Controllers\PurchaseOrderUpdateController;
use Healthy360\Procurement\Http\Controllers\PurchasesLedgerIndexController;
use Healthy360\Procurement\Http\Controllers\ReceiptPriceCompletionController;
use Healthy360\Procurement\Http\Controllers\ReceivableOrderIndexController;
use Healthy360\Procurement\Http\Controllers\SupplierArchiveController;
use Healthy360\Procurement\Http\Controllers\SupplierContactsReplaceController;
use Healthy360\Procurement\Http\Controllers\SupplierIndexController;
use Healthy360\Procurement\Http\Controllers\SupplierLinkDeleteController;
use Healthy360\Procurement\Http\Controllers\SupplierLinkUpsertController;
use Healthy360\Procurement\Http\Controllers\SupplierRestoreController;
use Healthy360\Procurement\Http\Controllers\SupplierShowController;
use Healthy360\Procurement\Http\Controllers\SupplierStoreController;
use Healthy360\Procurement\Http\Controllers\SupplierUpdateController;
use Healthy360\Procurement\Http\Controllers\SupplyNeedsCountController;
use Healthy360\Procurement\Http\Controllers\UnpricedReceiptIndexController;
use Healthy360\Procurement\Http\Controllers\WeeklyPriceIndexController;
use Healthy360\Procurement\Http\Controllers\WeeklyPricePublicationIndexController;
use Healthy360\Production\Http\Controllers\ProductionOrderBulkStoreController;
use Healthy360\Production\Http\Controllers\ProductionOrderIndexController;
use Healthy360\Production\Http\Controllers\ProductionOrderPlanController;
use Healthy360\Production\Http\Controllers\ProductionOrderShowController;
use Healthy360\Production\Http\Controllers\ProductionOrderStoreController;
use Healthy360\Production\Http\Controllers\ProductionOrderTransitionController;
use Healthy360\Production\Http\Controllers\ProductionRequirementsController;
use Healthy360\Production\Http\Controllers\ProductionTechnicalSheetController;
use Healthy360\Production\Http\Controllers\ProductionValuationQueueController;
use Healthy360\QualityControl\Http\Controllers\QualityCheckHoldController;
use Healthy360\QualityControl\Http\Controllers\QualityCheckIndexController;
use Healthy360\QualityControl\Http\Controllers\QualityCheckReleaseController;
use Healthy360\QualityControl\Http\Controllers\QualityCheckStoreController;
use Healthy360\QualityControl\Http\Controllers\TemperatureLogController;
use Healthy360\Recipes\Http\Controllers\RecipeArchiveController;
use Healthy360\Recipes\Http\Controllers\RecipeAssistController;
use Healthy360\Recipes\Http\Controllers\RecipeCostSnapshotIndexController;
use Healthy360\Recipes\Http\Controllers\RecipeCostSnapshotStoreController;
use Healthy360\Recipes\Http\Controllers\RecipeExportController;
use Healthy360\Recipes\Http\Controllers\RecipeImportController;
use Healthy360\Recipes\Http\Controllers\RecipeIndexController;
use Healthy360\Recipes\Http\Controllers\RecipeLineReplaceController;
use Healthy360\Recipes\Http\Controllers\RecipeOutputReplaceController;
use Healthy360\Recipes\Http\Controllers\RecipePackagingReplaceController;
use Healthy360\Recipes\Http\Controllers\RecipeRollupPreviewController;
use Healthy360\Recipes\Http\Controllers\RecipeShowController;
use Healthy360\Recipes\Http\Controllers\RecipeStepReplaceController;
use Healthy360\Recipes\Http\Controllers\RecipeStepTranslateController;
use Healthy360\Recipes\Http\Controllers\RecipeStoreController;
use Healthy360\Recipes\Http\Controllers\RecipeTechnicalSheetController;
use Healthy360\Recipes\Http\Controllers\RecipeTechnicalSheetsController;
use Healthy360\Recipes\Http\Controllers\RecipeTextReadController;
use Healthy360\Recipes\Http\Controllers\RecipeUpdateController;
use Healthy360\Recipes\Http\Controllers\RecipeUsualShareIndexController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionAllergenIndexController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionIndexController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionPublishController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionReadinessController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionReleaseController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionRetireController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionShowController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionStoreController;
use Healthy360\Recipes\Http\Controllers\RecipeVersionUpdateController;
use Healthy360\Subscriptions\Http\Controllers\AllergenConflictIndexController;
use Healthy360\Subscriptions\Http\Controllers\KitchenSubscriptionScheduleController;
use Healthy360\Subscriptions\Http\Controllers\MySubscriptionDayIndexController;
use Healthy360\Subscriptions\Http\Controllers\MySubscriptionDeliveryIndexController;
use Healthy360\Subscriptions\Http\Controllers\MySubscriptionIndexController;
use Healthy360\Subscriptions\Http\Controllers\MySubscriptionShowController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionAddressUpdateController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionCancelController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionChoiceReplaceController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionPauseController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionQuoteController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionResumeController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionSkipStoreController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionStoreController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionWeekdaysUpdateController;
use Healthy360\Subscriptions\Http\Controllers\SubscriptionWindowUpdateController;
use Healthy360\Support\Http\Controllers\StaffNotificationIndexController;
use Healthy360\Support\Http\Controllers\StaffNotificationReadAllController;
use Healthy360\Support\Http\Controllers\StaffNotificationReadController;
use Healthy360\Verification\Http\Controllers\ChallengeResendController;
use Healthy360\Verification\Http\Controllers\ChallengeShowController;
use Healthy360\Verification\Http\Controllers\ChallengeVerifyController;
use Healthy360\Verification\Http\Controllers\EmailChallengeStoreController;
use Healthy360\Verification\Http\Controllers\EmailVerifyController;
use Healthy360\Verification\Http\Controllers\StepUpChallengeStoreController;
use Healthy360\Verification\Http\Controllers\StepUpConfirmController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Healthy360 API — version 1
|--------------------------------------------------------------------------
|
| Registered by bootstrap/app.php with the `api` middleware group and the
| /api/v1 prefix. Authentication endpoints live in routes/api-v1-auth.php,
| under the prefix declared by config/fortify.php.
|
| Every route here answers in the Healthy360 envelope
| (docs/api/conventions.md) and appears in openapi/healthy360.v1.yaml — a
| Pest test asserts that correspondence in both directions.
|
| `auth:sanctum` covers both credentials: a first-party cookie session (the
| Sanctum guard falls back to the `web` guard) and a bearer personal access
| token. `verified` is Healthy360's JSON email-verification guard.
|
| `db.context` publishes the authenticated identity to the PostgreSQL session
| variables the row-level security policies read, and resets them once the
| response has been sent (plan §11, ADR-0007).
|
*/

Route::middleware(['auth:sanctum', 'db.context', 'device.touch'])->group(function (): void {
    // Deliberately reachable before email verification: the client needs
    // this payload to render the "verify your email" state.
    Route::get('/me', MeController::class)->name('me.show');
    Route::get('/me/memberships', MembershipController::class)->name('me.memberships');

    // ============================================================================
    // BLOCK A — reachable before the email is verified
    // ============================================================================
    //
    // Middleware: auth:sanctum, db.context, device.touch (from the enclosing group).
    // Explicitly NOT `verified`.
    //
    // This is the one part of the API where the absence of `verified` is the whole
    // point rather than a concession: a caller behind that gate could never reach
    // the endpoints that make them verified. Everything here operates on the
    // caller's own challenges, and a challenge belonging to somebody else is
    // answered `resource.not_found` rather than 403 — a denial would confirm that a
    // stolen identifier names something real.

    Route::prefix('/verification')->group(function (): void {
        // Issue a passcode to the caller's own login address. No body: an endpoint
        // that accepted a destination would send codes to addresses the caller does
        // not hold, and would answer "does this address have an account here" one
        // attempt at a time.
        Route::post('/email/challenges', EmailChallengeStoreController::class)
            ->name('verification.email.challenges.store');

        // The inline-OTP twin of the signed link (D-036). Finds the caller's live
        // contact-verification challenge itself — there is at most one, by index —
        // and settles both halves of the fact: the contact point and
        // users.email_verified_at, in one transaction.
        Route::post('/email/verify', EmailVerifyController::class)
            ->name('verification.email.verify');

        // Generic challenge surface. Read and resend serve every purpose in the
        // table; verify is the contact-verification meaning, which is why it goes
        // through ContactVerificationService while resend goes through OtpService.
        Route::get('/challenges/{challenge}', ChallengeShowController::class)
            ->name('verification.challenges.show');

        Route::post('/challenges/{challenge}/verify', ChallengeVerifyController::class)
            ->name('verification.challenges.verify');

        Route::post('/challenges/{challenge}/resend', ChallengeResendController::class)
            ->name('verification.challenges.resend');
    });

    Route::middleware('verified')->group(function (): void {
        Route::put('/me/context', ContextController::class)->name('me.context.update');

        Route::get('/me/devices', [DeviceController::class, 'index'])->name('me.devices.index');

        // Step-up: cutting off a stolen phone must not be possible from a
        // hijacked session (plan §13 — 403 auth.step_up_required).
        Route::delete('/me/devices/{device}', [DeviceController::class, 'destroy'])
            ->middleware('step-up')
            ->name('me.devices.destroy');

        /*
        |--------------------------------------------------------------------------
        | Step-up by passcode (J1)
        |--------------------------------------------------------------------------
        |
        | Middleware: auth:sanctum, db.context, device.touch, verified.
        |
        | Behind `verified`, unlike the rest of the verification module, and for the
        | opposite reason: a step-up is sent to a destination the account has already
        | proven, so a caller who has proven nothing has nowhere to receive one. The
        | purpose is confined to those `OtpPurpose::grantsStepUp()` admits — the form
        | request refuses an unlisted one at the door and the confirm endpoint refuses
        | to honour a challenge whose purpose does not grant a step-up, because a code
        | obtained for a harmless purpose must never be replayable against a dangerous
        | one.
        |
        | Confirming stamps the `otp` method that `step-up:otp` reads. It is bound to
        | the calling credential — the token, or the session when there is none — so a
        | confirmation in a browser cannot unlock a sensitive action for a phone
        | holding a stolen token.
        |
        */
        Route::prefix('/verification/step-up')->group(function (): void {
            Route::post('/challenges', StepUpChallengeStoreController::class)
                ->name('verification.step-up.challenges.store');

            Route::post('/confirm', StepUpConfirmController::class)
                ->name('verification.step-up.confirm');
        });

        /*
        |--------------------------------------------------------------------------
        | Customer account and consumer self-service (J1)
        |--------------------------------------------------------------------------
        |
        | Middleware: auth:sanctum, db.context, device.touch, verified.
        |
        | A verified email is the first activation requirement, so gating the whole
        | surface on it costs nothing a caller could otherwise have had — and it keeps
        | the onboarding order honest: prove the address, open the account, then fill
        | it in.
        |
        | There is no account identifier in any path. A consumer surface that took one
        | would need a rule about whose accounts a caller may name, the only correct
        | rule is "their own", and the first bug in that rule would be somebody else's
        | address book. Sub-resources are located by id *and* scoped to the caller's
        | account; anything else is `resource.not_found`.
        |
        | `POST /customer-account` is idempotent and answers 201 the first time, 200
        | every time after. An unmet activation requirement is not an error there: the
        | account comes back with its outstanding list, because onboarding is
        | interruptible by design and a 422 would turn a checklist into a form that must
        | be completed in one sitting.
        |
        */
        Route::get('/customer-account', CustomerAccountShowController::class)
            ->name('customer-account.show');

        Route::post('/customer-account', CustomerAccountStoreController::class)
            ->name('customer-account.store');

        Route::prefix('/me')->group(function (): void {
            Route::get('/contacts', ContactIndexController::class)->name('me.contacts.index');
            Route::post('/contacts', ContactStoreController::class)->name('me.contacts.store');

            // Step-up: changing the primary destination is how an attacker holding a
            // hijacked session redirects the codes that would otherwise stop them. The
            // same class of act as revoking a device, guarded the same way.
            //
            // `step-up` means `step-up:password` — the original behaviour and the
            // default. `step-up:otp` is available and would be the stronger choice once
            // the passcode confirmation surface is in every client, because the code
            // goes to the *current* primary and therefore cannot be received by whoever
            // is trying to move it.
            Route::post('/contacts/{contact}/primary', ContactPrimaryController::class)
                ->middleware('step-up')
                ->name('me.contacts.primary');

            // Retires rather than deletes (D-042), and refuses the login mirror with
            // `resource.conflict`: an account whose only route back in has been
            // withdrawn is an account nobody can recover.
            Route::delete('/contacts/{contact}', ContactDestroyController::class)
                ->name('me.contacts.destroy');

            Route::get('/addresses', AddressIndexController::class)->name('me.addresses.index');
            Route::post('/addresses', AddressStoreController::class)->name('me.addresses.store');
            Route::patch('/addresses/{address}', AddressUpdateController::class)->name('me.addresses.update');
            Route::delete('/addresses/{address}', AddressDestroyController::class)->name('me.addresses.destroy');

            // A POST sub-resource action, never a `PATCH is_default` (master plan v2
            // §4.15): promoting means demoting the incumbent, the partial unique index
            // refuses a second default per type, and a client doing it as two field
            // writes would collide with itself between them.
            Route::post('/addresses/{address}/default', AddressDefaultController::class)
                ->name('me.addresses.default');

            // PUT, not PATCH. The declaration is replaced whole because a person
            // removing an allergy means they no longer have it, and a merge would make
            // removal impossible through the ordinary path.
            Route::get('/dietary-profile', DietaryProfileShowController::class)->name('me.dietary-profile.show');
            Route::put('/dietary-profile', DietaryProfileReplaceController::class)->name('me.dietary-profile.replace');

            // The foods a person can name as "leave this out": the platform library
            // and the kitchens' ingredients a meal on sale lists — nothing else a
            // kitchen keeps. Read-only, by name, a page for a dropdown.
            Route::get('/dietary-profile/ingredients', DietaryIngredientSearchController::class)
                ->name('me.dietary-profile.ingredients');

            // Consent is keyed by the definition's own code rather than by a grant id.
            // The person is withdrawing "marketing", not row 4f3a…; and the grant they
            // are withdrawing is whichever version they hold, which only the ledger
            // knows.
            Route::get('/consents', ConsentIndexController::class)->name('me.consents.index');
            Route::post('/consents', ConsentStoreController::class)->name('me.consents.store');
            Route::delete('/consents/{code}', ConsentDestroyController::class)->name('me.consents.destroy');
        });

        // The organisation-scoped probe of the vertical slice: headers,
        // membership and permission proven end to end.
        Route::get('/organisations/current', CurrentOrganisationController::class)
            ->middleware(['org.context', 'branch.context', 'permission:organisation.view_current'])
            ->name('organisations.current');

        /*
        |------------------------------------------------------------------
        | Baskets and checkout (C1)
        |------------------------------------------------------------------
        |
        | **No permission codes anywhere in this family**, and that is the
        | design rather than an omission. Every other authenticated surface on
        | the platform is a member of an organisation acting inside it, and
        | `permission:` is how the platform asks whether they may. A customer
        | is a member of nothing: there is no membership to hang a role on, no
        | organisation to scope one to, and a permission code would have to be
        | granted to every account at sign-up — which is a code that answers
        | "yes" for everybody and therefore answers nothing. The authority
        | here is **ownership**, and it is enforced where ownership lives:
        | `CartLocator` and `OrderLocator` scope every row to the caller's own
        | `CustomerAccount` and answer `resource.not_found` otherwise. This is
        | the foundation `/me/*` pattern, applied to the two resources a
        | customer actually owns.
        |
        | `verified` rather than bare `auth:sanctum`: a basket leads to an
        | order, an order is a promise that somebody will be told when it is
        | late, and a promise made to an unproven address is a promise made to
        | a typo. The account *activation* gate is a separate and later
        | question — `CheckoutEligibility`, answered inside placement — because
        | filling a basket before finishing onboarding is exactly how somebody
        | is persuaded to finish onboarding.
        |
        | **`/carts` is not under `/me`, and `/me/orders` is.** Not an
        | inconsistency: a cart is addressed by identifier because a customer
        | may hold one per channel and the client always knows which one it
        | means, while order history is a *collection of mine* — the same
        | shape as `/me/devices`. The route names follow the resource, not the
        | prefix.
        |
        | There is no `DELETE /carts/{cart}`. A basket expires on its own
        | after a TTL and its lines are kept, because an expired cart is the
        | record of what somebody nearly ordered and is what "resume my
        | basket" restores from. Emptying one is removing its lines.
        |
        | No `precondition` on the cart writes, though `carts` carries
        | `lock_version` and the responses serve it as an `ETag`. The header
        | prevents a *lost update*, and a basket has exactly one author — the
        | race would have to be run by a customer against themselves. The
        | validator is there so a client can tell a stale render from a
        | current one, not to arbitrate.
        |
        */
        Route::post('/carts', CartStoreController::class)->name('carts.store');

        Route::post('/carts/{cart}/items', CartItemStoreController::class)->name('carts.items.store');
        Route::patch('/carts/{cart}/items/{item}', CartItemUpdateController::class)->name('carts.items.update');
        Route::delete('/carts/{cart}/items/{item}', CartItemDestroyController::class)->name('carts.items.destroy');

        /*
        | A query, not a command — no `idempotency` middleware, because the
        | same proposal always has the same answer and there is nothing here
        | for a replay to protect against.
        |
        | **`customer_address_id` is optional here and required at
        | `/orders`.** A shopper previews a total before choosing where it
        | goes — the cart screen has no address at all — and an absent one is
        | reported as the `address_missing` warning rather than refused,
        | because a preview has no transaction to abort. `CheckoutPreviewService`
        | runs the identical `LineProbe` and `ZoneResolver` paths
        | `OrderPlacementService` runs at placement, so this and `POST /orders`
        | never quote two different numbers for a basket nothing has changed
        | about.
        */
        Route::post('/checkouts/preview', CheckoutPreviewController::class)->name('checkouts.preview');

        /*
        | The platform's **first genuinely non-idempotent command**, and the
        | first consumer of the `idempotency` alias that has existed since the
        | foundation. A double tap on a slow connection, a mobile client
        | retrying a request whose response was lost, or a proxy replaying a
        | POST all produce two orders for one intention, and the customer
        | finds out when two couriers arrive.
        |
        | **Two guards, and neither is redundant.** The middleware answers a
        | replay with the stored response *envelope*, which a service cannot
        | do — by the time it runs, the response is gone.
        | `OrderIdempotency`, inside the placement service, claims the key
        | before the order row exists, which is what makes a genuine race an
        | insert conflict rather than a check-then-act two requests can both
        | pass — and it also protects a placement made by a queued job or a
        | console command, which never passes through a middleware at all.
        |
        | The key is optional. A client that sends none gets no replay
        | protection and is told so by its absence rather than by a 400: an
        | endpoint that refused unkeyed requests would break every caller that
        | has ever worked, to protect them from a risk they may not have.
        */
        Route::post('/orders', OrderStoreController::class)
            ->middleware('idempotency')
            ->name('orders.store');

        /*
        | Newest first, and the direction is a property of the endpoint rather
        | than a query parameter: a collection walkable both ways from one
        | cursor would need the direction inside the cursor to stay coherent.
        |
        | **No filters**, unlike the kitchen list below. A person has tens of
        | orders and the whole history fits in a page or two; a parameter to
        | document, version and test in exchange for saving a client one array
        | filter is a bad trade. The kitchen reads a book that grows for as
        | long as the kitchen trades, which is why that list has four.
        */
        Route::get('/me/orders', MyOrderIndexController::class)->name('me.orders.index');
        Route::get('/me/orders/{order}', MyOrderShowController::class)->name('me.orders.show');
        Route::post('/me/orders/{order}/cancel', MyOrderCancelController::class)->name('me.orders.cancel');

        /*
        |------------------------------------------------------------------
        | Payments (C1)
        |------------------------------------------------------------------
        |
        | **The create is the buyer's and the other two are the seller's, and
        | the split in the middleware is the split in the act.** Opening an
        | intent is part of checking out: it names an order, `OrderLocator`
        | scopes that order to the caller's own customer account, and a
        | customer is a member of no organisation, so `org.context` here would
        | ask for a header nobody shopping has. Capturing takes the money and
        | refunding gives it back — both are the kitchen's decisions about the
        | kitchen's money, and `payment_intents.organisation_id` has always
        | held the kitchen (it is copied from the order).
        |
        | Before this the pair had neither the header nor a scope on the model,
        | so `whereKey()` resolved *any* tenant's intent for any verified
        | caller — capture and refund on somebody else's payment, by
        | identifier alone. `PaymentIntent` is now `OrganisationScoped`, which
        | makes a foreign intent **absent** rather than forbidden: a `404`,
        | never a `403`, because a `403` would confirm that the identifier
        | names something real.
        */
        Route::post('/payments/intents', PaymentIntentStoreController::class)->name('payments.intents.store');

        // Any membership reached these until the permission was added: taking
        // and returning money is the same decision as confirming the order.
        Route::middleware(['org.context', 'permission:order.manage_organisation'])->group(function (): void {
            Route::post('/payments/intents/{paymentIntent}/capture', PaymentIntentCaptureController::class)->name('payments.intents.capture');
            Route::post('/payments/intents/{paymentIntent}/refunds', PaymentRefundStoreController::class)->name('payments.intents.refunds.store');
        });

        /*
        |------------------------------------------------------------------
        | Delivery jobs (F1)
        |------------------------------------------------------------------
        |
        | `org.context` on **all three**, including the two driver routes.
        | `DeliveryJob` is `OrganisationScoped` and `OrganisationScope` fails
        | closed — it throws when no organisation is published — so the driver
        | pair without it did not read the wrong rows, it raised
        | `MissingTenantContext` on every call and rendered as `500`. The
        | header was always required in substance; it is now required in the
        | routing table, which is where a reader can see it.
        |
        | No permission code on the three **reads**. A driver is staff of the
        | kitchen whose jobs these are, and the narrowing that matters is
        | `driver_user_id` — the caller's own assignments — which is ownership
        | rather than authority and is enforced in the controllers.
        | `/delivery/jobs` is the dispatcher's view of the same table and is
        | scoped by the organisation alone.
        |
        | `claim` is the exception on the driver's side: the unassigned pool that
        | `/driver/jobs` serves as `available` is nobody's yet, so seeing it and
        | taking from it ask `delivery.take_unassigned_organisation`.
        | `branch.context` sits first on both, or a driver bound to one branch
        | would be refused before their branch is resolved. The controller's
        | conditional UPDATE (`driver_user_id IS NULL AND status = pending`) is the guard,
        | and a run somebody else took first is `409`.
        |
        | **`assign` carries the desk's code** (C3). Deciding whose run this is
        | *is* authority — it commits a person's evening — so it carries
        | `order.manage_organisation`, the same code that confirms the order
        | the run came from, rather than a new `delivery.*` one: a manager who
        | may accept a sale and cancel it should not need a second grant to say
        | who takes it out. `delivery_zone.manage_organisation` governs the
        | *map* and is deliberately not reused for tonight's rota.
        |
        | `precondition` because two dispatchers share one board and can see
        | the same free driver; the validator is folded into the conditional
        | UPDATE inside the controller.
        */
        Route::middleware('org.context')->group(function (): void {
            Route::get('/driver/jobs', DriverJobIndexController::class)
                ->middleware('branch.context')->name('driver.jobs.index');
            Route::get('/driver/jobs/count', DriverJobCountController::class)->name('driver.jobs.count');
            Route::post('/driver/jobs/{job}/pick-up', DriverJobPickUpController::class)->name('driver.jobs.pick-up');
            Route::post('/driver/jobs/{job}/deliver', DriverJobDeliverController::class)->name('driver.jobs.deliver');
            Route::post('/driver/jobs/{job}/fail', DriverJobFailController::class)->name('driver.jobs.fail');
            Route::post('/driver/jobs/{job}/claim', DriverJobClaimController::class)
                ->middleware(['branch.context', 'permission:delivery.take_unassigned_organisation'])->name('driver.jobs.claim');

            Route::get('/delivery/jobs', DeliveryJobIndexController::class)->name('delivery.jobs.index');

            Route::post('/delivery/jobs/{job}/assign', DeliveryJobAssignController::class)
                ->middleware(['permission:order.manage_organisation', 'precondition'])
                ->name('delivery.jobs.assign');
        });

        /*
        |------------------------------------------------------------------
        | Corporate buyer catalogue (B2B checkout phase 1)
        |------------------------------------------------------------------
        |
        | Requires `org.context`: prices are resolved through the buyer's own
        | agreement and must never be served on a marketplace surface.
        */
        Route::middleware('org.context')->prefix('/b2b/catalogue')->group(function (): void {
            Route::get('/items', B2bCatalogueItemIndexController::class)->name('b2b.catalogue.items.index');
            Route::get('/items/{item}', B2bCatalogueItemShowController::class)->name('b2b.catalogue.items.show');
        });

        /*
        |------------------------------------------------------------------
        | Corporate programmes & quotations (B1-B12)
        |------------------------------------------------------------------
        |
        | `org.context` throughout: a programme belongs to a provisioned
        | buyer organisation (B12), so there is nothing here for an
        | applicant that has not yet been provisioned — that flow is the
        | unscoped `/b2b/applications` block below.
        |
        | The buyer side carries **no permission code**. Reading the
        | programme list, drafting a quotation's lines, submitting it, and
        | deciding on a kitchen's prices are things any member of the buyer
        | organisation may do (B7: org-shared server drafts) — membership,
        | already proven by `org.context`, is the only gate. This mirrors
        | the B2B catalogue block immediately above, for the same reason.
        |
        | The kitchen side is permission-gated because it looks the other
        | way across the same relationship: `b2b_quotation.view_organisation`
        | for reading what buyers submitted, `b2b_quotation.quote_organisation`
        | for naming a price. Both are organisation-scoped roles, granted to
        | `kitchen_manager` and `commercial_manager` in
        | `PermissionRegistry::organisationPermissions()`.
        */
        Route::middleware('org.context')->prefix('/b2b')->group(function (): void {
            Route::get('/programmes', CorporateProgrammeIndexController::class)->name('b2b.programmes.index');
            Route::get('/programmes/{programme}', CorporateProgrammeShowController::class)->name('b2b.programmes.show');

            Route::get('/programmes/{programme}/quotations', QuotationIndexController::class)->name('b2b.programmes.quotations.index');
            Route::post('/programmes/{programme}/quotations', QuotationStoreController::class)->name('b2b.programmes.quotations.store');

            Route::get('/quotations/{quotation}', QuotationShowController::class)->name('b2b.quotations.show');

            Route::patch('/quotations/{quotation}', QuotationUpdateController::class)
                ->middleware('precondition')
                ->name('b2b.quotations.update');

            Route::post('/quotations/{quotation}/submit', QuotationSubmitController::class)
                ->middleware('precondition')
                ->name('b2b.quotations.submit');

            Route::post('/quotations/{quotation}/accept', QuotationAcceptController::class)
                ->middleware('precondition')
                ->name('b2b.quotations.accept');

            Route::post('/quotations/{quotation}/decline', QuotationDeclineController::class)
                ->middleware('precondition')
                ->name('b2b.quotations.decline');

            Route::middleware('permission:b2b_quotation.view_organisation')->group(function (): void {
                Route::get('/kitchen/quotations', KitchenQuotationIndexController::class)->name('b2b.kitchen.quotations.index');
                Route::get('/kitchen/quotations/{quotation}', KitchenQuotationShowController::class)->name('b2b.kitchen.quotations.show');
            });

            Route::post('/kitchen/quotations/{quotation}/quote', KitchenQuotationQuoteController::class)
                ->middleware(['permission:b2b_quotation.quote_organisation', 'precondition'])
                ->name('b2b.kitchen.quotations.quote');
        });

        /*
        |------------------------------------------------------------------
        | Subscriptions — the customer's own standing arrangements (S1)
        |------------------------------------------------------------------
        |
        | Middleware: auth:sanctum, db.context, device.touch, verified.
        |
        | **No permission codes, for the C1 reason restated.** A customer is a
        | member of no organisation: there is no membership to hang a role on,
        | no organisation to scope one to, and a code granted to every account
        | at sign-up answers "yes" for everybody and therefore answers nothing.
        | The authority here is **ownership**, enforced where ownership lives —
        | `SubscriptionLocator` scopes every row to the caller's own
        | `CustomerAccount` and answers `resource.not_found` otherwise.
        |
        | **`POST /subscriptions` is not under `/me` and the rest is**, the same
        | split `/carts` and `/me/orders` already draw: a creation names no
        | existing resource of the caller's, while a list of somebody's standing
        | arrangements is a *collection of mine*. `GET /subscriptions/quote`
        | sits with the creation because it is the price of a thing that does
        | not exist yet.
        |
        | **`idempotency` on the creation, and nowhere else in the family.** A
        | replayed POST produces a second twenty-day arrangement and the
        | customer finds out when twice the food arrives every morning. Every
        | other write here is a change to a row that already exists, guarded by
        | the state machine and the change window; a replayed pause pauses an
        | already-paused subscription and is refused as an invalid transition.
        |
        | **No `precondition` anywhere, though `subscriptions` carries
        | `lock_version` and every response serves it as an `ETag`.** The
        | `/carts` argument: the header prevents a *lost update*, a lost update
        | needs two authors, and a subscription has one — the race would have to
        | be run by a customer against themselves in two tabs. `If-Match` is
        | honoured when sent (see `ReadsOptionalPrecondition`) so a careful
        | client can protect itself; a 428 on every pause would break every
        | caller that has ever worked to protect them from a race they are not
        | in. Contrast the kitchen's order actions, where two staff confirming
        | the same order at once is an ordinary Tuesday and `precondition` is
        | mandatory.
        |
        | **Pause, resume, cancel and skip are POST sub-resources; address,
        | window, weekdays and choices are PUT replacements.** Never a `PATCH
        | status` and never one `PATCH` accepting all four fields (master plan
        | v2 §4.15): the lifecycle actions have separate consequences,
        | timestamps and journal events, and the three settings ask different
        | questions of the world — an address change re-runs the delivery map,
        | a window change asks nothing of it, and a client changing a slot
        | should not be refused because it also moved house.
        |
        | `…/skips` is a sub-**collection** because a skip is a row that exists
        | afterwards, and it is keyed by date rather than by delivery id: the
        | day a customer wants to skip usually has no row yet, which is the
        | whole point of one-day-ahead generation.
        |
        | There is no DELETE. A cancelled subscription keeps its captured price,
        | its balance and its history, because the credit memo multiplies the
        | price it actually paid and a deleted row could not explain the number.
        |
        */
        Route::post('/subscriptions', SubscriptionStoreController::class)
            ->middleware('idempotency')
            ->name('subscriptions.store');

        Route::get('/subscriptions/quote', SubscriptionQuoteController::class)
            ->name('subscriptions.quote');

        Route::get('/me/allergen-conflicts', AllergenConflictIndexController::class)->name('me.allergen-conflicts.index');

        Route::get('/me/subscriptions', MySubscriptionIndexController::class)->name('me.subscriptions.index');
        Route::get('/me/subscriptions/{subscription}', MySubscriptionShowController::class)->name('me.subscriptions.show');

        Route::post('/me/subscriptions/{subscription}/pause', SubscriptionPauseController::class)->name('me.subscriptions.pause');
        Route::post('/me/subscriptions/{subscription}/resume', SubscriptionResumeController::class)->name('me.subscriptions.resume');
        Route::post('/me/subscriptions/{subscription}/cancel', SubscriptionCancelController::class)->name('me.subscriptions.cancel');

        Route::post('/me/subscriptions/{subscription}/skips', SubscriptionSkipStoreController::class)->name('me.subscriptions.skips.store');

        Route::put('/me/subscriptions/{subscription}/address', SubscriptionAddressUpdateController::class)->name('me.subscriptions.address.update');
        Route::put('/me/subscriptions/{subscription}/window', SubscriptionWindowUpdateController::class)->name('me.subscriptions.window.update');
        Route::put('/me/subscriptions/{subscription}/weekdays', SubscriptionWeekdaysUpdateController::class)->name('me.subscriptions.weekdays.update');

        // Free Selection choose-ahead (§7). One day per call, named in the body
        // rather than in the path: a date is not an identifier of anything, and
        // the delivery row usually does not exist yet.
        Route::put('/me/subscriptions/{subscription}/choices', SubscriptionChoiceReplaceController::class)->name('me.subscriptions.choices.replace');

        // The rows that exist, newest first — never the projection. What is
        // *coming* is `next_delivery_date` plus the weekday pattern the client
        // already holds; serving projections into somebody's ledger would put
        // days there that nothing has committed to.
        Route::get('/me/subscriptions/{subscription}/deliveries', MySubscriptionDeliveryIndexController::class)->name('me.subscriptions.deliveries.index');

        // The customer's own meals, day by day, to the end of the balance —
        // the projection, labelled as one, because these are the days they
        // chose for and can still change.
        Route::get('/me/subscriptions/{subscription}/days', MySubscriptionDayIndexController::class)->name('me.subscriptions.days.index');

        /*
        |------------------------------------------------------------------
        | Account closure — the customer's own (J2)
        |------------------------------------------------------------------
        |
        | Middleware: auth:sanctum, db.context, device.touch, verified.
        |
        | **No permission codes, and no `step-up` middleware either.** The first
        | is ownership again. The second is the interesting one: this is the
        | most destructive act a customer can perform and it is deliberately
        | *not* behind `step-up`, because the journey carries its own stronger
        | proof — a passcode sent to the account's verified destination and
        | bound to this specific request on the row
        | (`account_closure_requests.otp_challenge_id`). A purpose-scoped
        | step-up flag would be enough to stop a contact-verification code
        | unlocking a closure, and not enough to stop *a* closure code
        | finalising *another* closure, including one support opened moments
        | earlier that the customer never agreed to. Stacking `step-up` on top
        | would add a password prompt that proves less than what is already
        | there.
        |
        | **`/live` rather than an index.** There is at most one request in
        | flight — the table's partial unique index says so and the service
        | refuses a second — and a collection endpoint would be a list that is
        | always empty or a singleton. Completed and cancelled requests are not
        | listed at all: a history of somebody's previous attempts to leave is
        | not something the platform has a reason to hand back.
        |
        | **There is no `…/challenges` endpoint.** `ClosureService::request()`
        | issues the passcode as part of opening the request and binds it to the
        | row, which is what stops a code obtained for one closure finalising
        | another. A client that needs a fresh code uses the generic
        | `POST /verification/challenges/{challenge}/resend`, which already
        | serves every purpose in the table; a second issuing surface here would
        | be a second place for the binding to be got wrong.
        |
        | `DELETE` stamps `cancelled` and removes nothing. Who asked to leave
        | and then changed their mind is exactly the trail a data-protection
        | enquiry reads.
        |
        */
        Route::post('/me/closure-requests', ClosureRequestStoreController::class)
            ->name('me.closure-requests.store');

        Route::get('/me/closure-requests/live', ClosureRequestLiveController::class)
            ->name('me.closure-requests.live');

        Route::post('/me/closure-requests/{closureRequest}/verify', ClosureRequestVerifyController::class)
            ->name('me.closure-requests.verify');

        Route::delete('/me/closure-requests/{closureRequest}', ClosureRequestCancelController::class)
            ->name('me.closure-requests.cancel');

        /*
        |------------------------------------------------------------------
        | Kitchen catalogue — ingredients & allergen mappings (K1.1)
        |------------------------------------------------------------------
        |
        | Organisation-scoped, not branch-scoped: an ingredient master is
        | owned by the kitchen, not by one of its branches.
        |
        | Reads return the caller's own rows *and* the platform library;
        | writes touch the caller's own rows only. A tenant that tries to
        | edit a platform row is refused with authz.permission_denied and
        | reason policy_denied — never a 404, because it can see the row.
        |
        | `precondition` guards the writes on `ingredients`, the one resource
        | here that carries `lock_version` (master plan v2 §4.13).
        |
        | `org.trading` sits on every catalogue, recipe, pricing, plan and
        | delivery-zone *write* group below and on none of the read groups
        | (PA1). A kitchen the platform has suspended keeps its workspace —
        | it can still read what it built and see the banner saying why the
        | publish button refuses — but it may not change what it is selling.
        | The operations writes further down (inventory, receipts, production,
        | quality control) are deliberately left open: suspension stops a
        | kitchen selling, not finishing the food it already owes people.
        |
        */
        Route::middleware('org.context')->prefix('/catalogue')->group(function (): void {
            /*
            | The bell, under `/catalogue` because `/me` routes carry no tenant
            | context. The permission decides who has a bell at all; each
            | controller filters on `user_id`, because the organisation policy
            | would otherwise show a colleague's alerts.
            */
            Route::middleware('permission:order.supervise_organisation')->group(function (): void {
                Route::get('/staff-notifications', StaffNotificationIndexController::class)->name('catalogue.staff-notifications.index');
                Route::post('/staff-notifications/read-all', StaffNotificationReadAllController::class)->name('catalogue.staff-notifications.read-all');
                Route::post('/staff-notifications/{notification}/read', StaffNotificationReadController::class)
                    ->whereUuid('notification')->name('catalogue.staff-notifications.read');
            });

            /*
            | A kitchen's service timings. Reading checks its own two permissions
            | (see the controller). No `org.trading` and no `precondition`: a
            | suspended kitchen still has orders to finish, and the row carries
            | no `lock_version`.
            */
            // The Activity page: read-only, for an owner investigating a number.
            Route::middleware('permission:audit.view_organisation')->group(function (): void {
                Route::get('/activity', AuditActivityIndexController::class)->name('catalogue.activity.index');
                Route::get('/stock-activity', StockActivityIndexController::class)->name('catalogue.stock-activity.index');
            });

            Route::get('/kitchen-service-settings', KitchenServiceSettingsShowController::class)->name('catalogue.kitchen-service-settings.show');
            Route::put('/kitchen-service-settings', KitchenServiceSettingsUpdateController::class)
                ->middleware('permission:catalogue.manage_organisation')->name('catalogue.kitchen-service-settings.update');
            // The kitchen's marketplace copy, read by the anonymous marketplace off `organisations`.
            // A suspended kitchen may still read it; only the write needs `org.trading`.
            Route::get('/storefront-profile', [StorefrontProfileController::class, 'show'])
                ->middleware('permission:catalogue.manage_organisation')->name('catalogue.storefront-profile.show');
            Route::put('/storefront-profile', [StorefrontProfileController::class, 'update'])
                ->middleware(['org.trading', 'permission:catalogue.manage_organisation'])->name('catalogue.storefront-profile.update');
            Route::post('/kitchen-pause', [KitchenPauseController::class, 'store'])
                ->middleware('permission:order.supervise_organisation')->name('catalogue.kitchen-pause.store');
            Route::delete('/kitchen-pause', [KitchenPauseController::class, 'destroy'])
                ->middleware('permission:order.supervise_organisation')->name('catalogue.kitchen-pause.destroy');

            Route::get('/ingredients/nutrition-references', NutritionReferenceSearchController::class)
                ->middleware('permission:catalogue.manage_organisation')->name('catalogue.ingredients.nutrition-references');
            Route::get('/ingredients/allergen-references', AllergenReferenceSearchController::class)
                ->middleware('permission:catalogue.manage_organisation')->name('catalogue.ingredients.allergen-references');
            Route::post('/ingredients/assist', IngredientAssistController::class)
                ->middleware(['permission:catalogue.manage_organisation', 'throttle:ingredient-assist'])->name('catalogue.ingredients.assist');
            Route::post('/ingredients/fill-gaps', IngredientGapFillController::class)
                ->middleware(['org.trading', 'permission:catalogue.manage_organisation', 'throttle:ingredient-assist'])->name('catalogue.ingredients.fill-gaps');
            Route::post('/ingredients/confirm-suggestions', IngredientSuggestionConfirmController::class)
                ->middleware(['org.trading', 'permission:catalogue.manage_organisation'])->name('catalogue.ingredients.confirm-suggestions');
            Route::post('/ingredients/{ingredient}/assist-diets', IngredientDietAssistController::class)
                ->middleware(['permission:catalogue.manage_organisation', 'throttle:ingredient-assist'])->name('catalogue.ingredients.assist-diets');
            Route::middleware('permission:catalogue.view_organisation')->group(function (): void {
                Route::get('/ingredients', IngredientIndexController::class)->name('catalogue.ingredients.index');
                // Static segments before `{ingredient}` — nothing here constrains the parameter to a
                // uuid, so `export` would otherwise bind as a record and 404.
                Route::get('/ingredients/export', IngredientExportController::class)->name('catalogue.ingredients.export');
                Route::get('/ingredients/import-template', IngredientExportController::class)
                    ->defaults('template', true)->name('catalogue.ingredients.import-template');
                Route::get('/ingredients/{ingredient}', IngredientShowController::class)->name('catalogue.ingredients.show');
                Route::get('/ingredients/{ingredient}/allergens', IngredientAllergenIndexController::class)->name('catalogue.ingredients.allergens.index');
                Route::get('/ingredients/{ingredient}/aliases', IngredientAliasIndexController::class)->name('catalogue.ingredients.aliases.index');
                Route::get('/ingredients/{ingredient}/barcodes', IngredientBarcodeIndexController::class)->name('catalogue.ingredients.barcodes.index');
                Route::get('/ingredient-categories', IngredientCategoryIndexController::class)->name('catalogue.ingredient-categories.index');

                /*
                 * Packaging has no routes of its own any more.
                 *
                 * It is back in `ingredients`, filed under `packaging-disposables`, so the
                 * packaging list is `/ingredients?category=<that branch>` and the ingredient
                 * list is the same endpoint with `exclude_category` pointed at it. Two screens
                 * reading one collection from opposite ends, which is what
                 * `IngredientAdminFilter`'s `categoryCode` / `excludeCategoryCode` pair has
                 * always documented itself as being for.
                 */
            });

            Route::middleware(['org.trading', 'permission:catalogue.manage_organisation'])->group(function (): void {
                Route::post('/ingredients', IngredientStoreController::class)->name('catalogue.ingredients.store');
                Route::post('/ingredients/imports', IngredientImportController::class)
                    ->middleware('throttle:catalogue-import')->name('catalogue.ingredients.imports.store');

                // The kitchen's own price, on a library row too: it never writes the ingredient, so no If-Match.
                Route::put('/ingredients/{ingredient}/price', IngredientPriceController::class)->name('catalogue.ingredients.price.update');
                Route::patch('/ingredients/{ingredient}', IngredientUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.ingredients.update');

                Route::post('/ingredients/{ingredient}/archive', IngredientArchiveController::class)
                    ->middleware('precondition')
                    ->name('catalogue.ingredients.archive');

                // No `precondition`: this creates a row rather than changing
                // one, so there is no version to be stale against, and the
                // service returns an existing fork rather than a second copy
                // — which is what makes a retry safe without an If-Match.
                Route::post('/ingredients/{ingredient}/fork', IngredientForkController::class)
                    ->name('catalogue.ingredients.fork');

                Route::put('/ingredients/{ingredient}/allergens', IngredientAllergenReplaceController::class)->name('catalogue.ingredients.allergens.replace');
                Route::post('/ingredients/{ingredient}/allergens/confirm', IngredientAllergenConfirmController::class)->name('catalogue.ingredients.allergens.confirm');
                Route::post('/ingredients/{ingredient}/allergens/import-reference', AllergenReferenceImportController::class)->name('catalogue.ingredients.allergens.import-reference');

                Route::post('/ingredients/{ingredient}/aliases', IngredientAliasStoreController::class)->name('catalogue.ingredients.aliases.store');

                // A kitchen's own photo of the ingredient (BUG-14).
                Route::post('/ingredients/{record}/photo', RecordPhotoStoreController::class)
                    ->defaults('subject', 'ingredient')
                    ->name('catalogue.ingredients.photo.store');
                Route::delete('/ingredients/{record}/photo', RecordPhotoDestroyController::class)
                    ->defaults('subject', 'ingredient')
                    ->name('catalogue.ingredients.photo.destroy');
                Route::delete('/ingredients/{ingredient}/aliases/{alias}', IngredientAliasDestroyController::class)->name('catalogue.ingredients.aliases.destroy');

                // Barcodes (2026-10-21). The row is the kitchen's own, so these work on a
                // platform ingredient too. The dock's link is a second route to the same
                // store controller, under the inventory code below.
                Route::post('/ingredients/{ingredient}/barcodes', IngredientBarcodeStoreController::class)->name('catalogue.ingredients.barcodes.store');
                Route::delete('/ingredients/{ingredient}/barcodes/{barcode}', IngredientBarcodeDestroyController::class)->name('catalogue.ingredients.barcodes.destroy');

                Route::post('/ingredient-categories', IngredientCategoryStoreController::class)->name('catalogue.ingredient-categories.store');
                Route::patch('/ingredient-categories/{category}', IngredientCategoryUpdateController::class)->name('catalogue.ingredient-categories.update');
            });

            /*
            |--------------------------------------------------------------
            | Recipes & versions (K1.2)
            |--------------------------------------------------------------
            |
            | Three permissions, not two. `recipe.view_organisation` and
            | `recipe.manage_organisation` are the familiar pair; publication
            | has its own, because freezing an allergen label that reaches a
            | diner and withdrawing whatever was live before is a different
            | authority from editing a draft. A chef holds manage; deciding
            | what the kitchen sells is somebody else's decision.
            |
            | `precondition` guards every write to a lock-versioned resource.
            | On the version sub-resources — lines, outputs, steps — the
            | validator is the **version's**, because the set is the unit of
            | change and a per-row validator would let two editors replace
            | different halves of one formulation.
            |
            | Publish and retire are POST sub-resource actions, never a
            | `PATCH status` (master plan v2 §4.15).
            |
            */
            Route::post('/recipes/roll-up-preview', RecipeRollupPreviewController::class)
                ->name('catalogue.recipes.roll-up-preview');

            Route::middleware('permission:recipe.view_organisation')->group(function (): void {
                Route::get('/recipes', RecipeIndexController::class)->name('catalogue.recipes.index');
                // Static segments before `{recipe}`, for the same reason as the ingredient routes.
                Route::get('/recipes/export', RecipeExportController::class)->name('catalogue.recipes.export');
                Route::get('/recipes/import-template', RecipeExportController::class)
                    ->defaults('template', true)->name('catalogue.recipes.import-template');
                Route::get('/recipes/technical-sheets', RecipeTechnicalSheetsController::class)->name('catalogue.recipes.technical-sheets');
                Route::get('/recipes/usual-shares', RecipeUsualShareIndexController::class)->name('catalogue.recipes.usual-shares');
                Route::get('/recipes/{recipe}', RecipeShowController::class)->name('catalogue.recipes.show');
                Route::get('/recipes/{recipe}/versions', RecipeVersionIndexController::class)->name('catalogue.recipes.versions.index');
                Route::get('/recipes/{recipe}/versions/{version}', RecipeVersionShowController::class)->name('catalogue.recipes.versions.show');
                Route::get('/recipes/{recipe}/versions/{version}/allergens', RecipeVersionAllergenIndexController::class)->name('catalogue.recipes.versions.allergens.index');

                // K1.8. A read of the publish gate, behind the *read*
                // permission on purpose: the chef who has to fix a formulation
                // must be able to see what is wrong with it, and guarding the
                // diagnosis behind the authority to publish would leave the
                // only person who can see the problem unable to fix it.
                Route::get('/recipes/{recipe}/versions/{version}/readiness', RecipeVersionReadinessController::class)->name('catalogue.recipes.versions.readiness');
            });

            Route::middleware(['org.trading', 'permission:recipe.manage_organisation'])->group(function (): void {
                Route::post('/recipes', RecipeStoreController::class)->name('catalogue.recipes.store');
                // The words of a new recipe, from its English name. Writes nothing.
                Route::post('/recipes/assist', RecipeAssistController::class)
                    ->middleware('throttle:ingredient-assist')->name('catalogue.recipes.assist');
                // A pasted recipe's ingredients, and the steps' missing language. Neither writes.
                Route::post('/recipes/read-text', RecipeTextReadController::class)
                    ->middleware('throttle:ingredient-assist')->name('catalogue.recipes.read-text');
                Route::post('/recipes/translate-steps', RecipeStepTranslateController::class)
                    ->middleware('throttle:ingredient-assist')->name('catalogue.recipes.translate-steps');
                Route::post('/recipes/imports', RecipeImportController::class)
                    ->middleware('throttle:catalogue-import')->name('catalogue.recipes.imports.store');

                // A kitchen's own photo of the recipe (BUG-14).
                Route::post('/recipes/{record}/photo', RecordPhotoStoreController::class)
                    ->defaults('subject', 'recipe')
                    ->name('catalogue.recipes.photo.store');
                Route::delete('/recipes/{record}/photo', RecordPhotoDestroyController::class)
                    ->defaults('subject', 'recipe')
                    ->name('catalogue.recipes.photo.destroy');

                // A cooking step's photo; the step names it when the method is saved.
                Route::post('/recipe-step-photos', RecipeStepPhotoStoreController::class)
                    ->name('catalogue.recipe-step-photos.store');

                Route::patch('/recipes/{recipe}', RecipeUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.update');

                Route::post('/recipes/{recipe}/archive', RecipeArchiveController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.archive');

                Route::post('/recipes/{recipe}/versions', RecipeVersionStoreController::class)->name('catalogue.recipes.versions.store');

                Route::patch('/recipes/{recipe}/versions/{version}', RecipeVersionUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.update');

                Route::put('/recipes/{recipe}/versions/{version}/lines', RecipeLineReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.lines.replace');

                // The formulation's other half. Wholesale like `lines`, and behind the same
                // precondition: the set is the unit of change, so a partial send and a deletion
                // must stay different requests.
                Route::put('/recipes/{recipe}/versions/{version}/packaging', RecipePackagingReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.packaging.replace');

                Route::put('/recipes/{recipe}/versions/{version}/outputs', RecipeOutputReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.outputs.replace');

                Route::put('/recipes/{recipe}/versions/{version}/steps', RecipeStepReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.steps.replace');
            });

            Route::middleware(['org.trading', 'permission:recipe.publish_organisation'])->group(function (): void {
                Route::post('/recipes/{recipe}/versions/{version}/publish', RecipeVersionPublishController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.publish');

                Route::post('/recipes/{recipe}/versions/{version}/retire', RecipeVersionRetireController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.retire');

                Route::post('/recipes/{recipe}/versions/{version}/release', RecipeVersionReleaseController::class)
                    ->middleware('precondition')
                    ->name('catalogue.recipes.versions.release');
            });

            /*
            |--------------------------------------------------------------
            | Recipe costs (K1.3)
            |--------------------------------------------------------------
            |
            | A fourth recipe permission, and the only one that is about
            | money. `recipe.view_organisation` gets a line cook the method
            | and the allergen label — everything needed to make the dish —
            | while `recipe.view_costs_organisation` is what it takes to see
            | what the dish costs (appendix C). Nothing here is reachable
            | with the ordinary recipe read permission, and nothing outside
            | here serialises a cost.
            |
            | The POST stacks **both** codes: writing is
            | `recipe.manage_organisation`, and what it writes is money.
            | Middleware groups compose, so the inner declaration is an
            | additional gate rather than a replacement.
            |
            | No `precondition` on the POST: a snapshot appends to a ledger
            | beside the version rather than mutating it, so there is no lost
            | update for an `If-Match` to prevent.
            |
            */
            Route::middleware('permission:recipe.view_costs_organisation')->group(function (): void {
                Route::get('/reports/dish-margins', DishMarginIndexController::class)
                    ->name('catalogue.reports.dish-margins');

                Route::get('/recipes/{recipe}/versions/{version}/technical-sheet', RecipeTechnicalSheetController::class)
                    ->name('catalogue.recipes.versions.technical-sheet');

                Route::get('/recipes/{recipe}/versions/{version}/cost-snapshots', RecipeCostSnapshotIndexController::class)
                    ->name('catalogue.recipes.versions.cost-snapshots.index');

                Route::post('/recipes/{recipe}/versions/{version}/cost-snapshots', RecipeCostSnapshotStoreController::class)
                    ->middleware(['org.trading', 'permission:recipe.manage_organisation'])
                    ->name('catalogue.recipes.versions.cost-snapshots.store');
            });

            /*
            |--------------------------------------------------------------
            | Sellable catalogue — items, variants and channels (K1.4)
            |--------------------------------------------------------------
            |
            | Reads and edits reuse the K1.1 catalogue pair: ingredients,
            | categories and items are one catalogue, and a fifth pair of
            | codes over the same screens would be bookkeeping rather than
            | authority. Publication is the exception —
            | `catalogue.publish_organisation` is the authority to decide
            | what a customer can buy, held by the kitchen manager and the
            | commercial manager and by neither the chef nor the staff.
            |
            | `precondition` guards every write to a lock-versioned
            | resource. On the item sub-resources — variants, ingredients,
            | diet tags, channels — the validator is the **item's**, because
            | each set is the unit of change and a per-row validator would
            | let two editors replace different halves of one listing.
            |
            | `{item}` and `{channel}` accept an identifier or the row's own
            | stable key (slug, code): a client that walked the list holds
            | one, a marketplace integration or a human holds the other.
            |
            | The allergen endpoint has no writer, deliberately. An item's
            | allergens are derived — from a published recipe version's
            | frozen label, or from the item's own ingredient list — and an
            | endpoint that let a merchandiser type one in would be an
            | endpoint that lets a merchandiser overrule a chef.
            |
            */
            Route::middleware('permission:catalogue.view_organisation')->group(function (): void {
                Route::get('/sales-channels', SalesChannelIndexController::class)->name('catalogue.sales-channels.index');
                Route::get('/sales-channels/{channel}', SalesChannelShowController::class)->name('catalogue.sales-channels.show');

                // The handle the next record of a kind will take, so a create form can
                // draw it before there is a record to read it from. A preview and never
                // a reservation — see the controller.
                Route::get('/references/next', CatalogueReferenceNextController::class)->name('catalogue.references.next');

                Route::get('/items', CatalogueItemIndexController::class)->name('catalogue.items.index');
                Route::get('/items/{item}', CatalogueItemShowController::class)->name('catalogue.items.show');
                Route::get('/items/{item}/allergens', CatalogueItemAllergenIndexController::class)->name('catalogue.items.allergens.index');
                Route::get('/items/{item}/options', [CatalogueItemOptionController::class, 'index'])->name('catalogue.items.options.index');

                // K1.8, and the same argument as its recipe twin: whoever has
                // to complete a listing must be able to see what it is still
                // missing, which is the read permission's business rather than
                // the publisher's.
                Route::get('/items/{item}/readiness', CatalogueItemReadinessController::class)->name('catalogue.items.readiness');
            });

            Route::middleware(['org.trading', 'permission:catalogue.manage_organisation'])->group(function (): void {
                Route::post('/sales-channels', SalesChannelStoreController::class)->name('catalogue.sales-channels.store');

                Route::patch('/sales-channels/{channel}', SalesChannelUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.sales-channels.update');

                Route::post('/items', CatalogueItemStoreController::class)->name('catalogue.items.store');

                // A kitchen's own photo of the product or meal (BUG-14).
                Route::post('/items/{record}/photo', RecordPhotoStoreController::class)
                    ->defaults('subject', 'catalogue_item')
                    ->name('catalogue.items.photo.store');
                Route::delete('/items/{record}/photo', RecordPhotoDestroyController::class)
                    ->defaults('subject', 'catalogue_item')
                    ->name('catalogue.items.photo.destroy');

                Route::post('/items/{item}/allergens-assessed', CatalogueItemAllergensAssessedController::class)
                    ->name('catalogue.items.allergens-assessed');

                Route::patch('/items/{item}', CatalogueItemUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.update');

                Route::put('/items/{item}/options', [CatalogueItemOptionController::class, 'replace'])
                    ->name('catalogue.items.options.replace');

                Route::put('/items/{item}/variants', CatalogueItemVariantReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.variants.replace');

                Route::put('/items/{item}/ingredients', CatalogueItemIngredientReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.ingredients.replace');

                Route::put('/items/{item}/diet-classifications', CatalogueItemDietClassificationReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.diet-classifications.replace');

                Route::put('/items/{item}/channels', CatalogueItemChannelReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.channels.replace');

                Route::put('/items/{item}/availability', CatalogueItemAvailabilityReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.availability.replace');

                // One press, today only, and no lock version: see the controller.
                Route::put('/items/{item}/off-today', [CatalogueItemOffTodayController::class, 'store'])
                    ->name('catalogue.items.off-today.store');
                Route::delete('/items/{item}/off-today', [CatalogueItemOffTodayController::class, 'destroy'])
                    ->name('catalogue.items.off-today.destroy');
            });

            Route::middleware(['org.trading', 'permission:catalogue.publish_organisation'])->group(function (): void {
                Route::post('/items/{item}/publish', CatalogueItemPublishController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.publish');

                Route::post('/items/{item}/retire', CatalogueItemRetireController::class)
                    ->middleware('precondition')
                    ->name('catalogue.items.retire');
            });

            /*
            |--------------------------------------------------------------
            | Pricing — lists, entries and channel assignments (K1.5)
            |--------------------------------------------------------------
            |
            | The one kitchen family with **its own permission pair**. Every
            | other surface here reuses `catalogue.view_organisation` /
            | `catalogue.manage_organisation`, because ingredients, recipes
            | and listings are one catalogue and a second pair of codes over
            | the same screens would be bookkeeping. Prices are different:
            | price visibility is commercial, not culinary. A chef writes
            | formulations and a kitchen hand reads them; neither needs to
            | know what the dish sells for, and on an `agreement` list the
            | number is one customer's negotiated position. Folding it into
            | `catalogue.view_organisation` would have handed the most
            | commercially sensitive figure in the system to everybody who
            | can read an ingredient — and quietly undone K1.3's cost split,
            | since a margin is reconstructable from a cost and a price.
            |
            | Activation and archiving reuse `catalogue.publish_organisation`
            | rather than adding a third publish code: deciding that a tariff
            | goes live is the same authority as deciding what is on sale,
            | held by the same two roles.
            |
            | `precondition` guards every write, and on the sub-resources the
            | validator is the **list's**. A tariff's rows are one document
            | even though they live in three tables: two merchandisers
            | repricing at once is the race this catches, and per-row
            | validators would let both succeed and leave a tariff that is
            | half of each.
            |
            | `{priceList}` accepts an identifier or the list's `code`.
            |
            | There is no DELETE anywhere in this family, and there never
            | will be. A price is evidence of what a customer was charged;
            | withdrawing one closes its interval, and withdrawing a tariff
            | detaches it from its channels and archives it. Nothing is
            | erased, because an order taken last March has to stay
            | explainable.
            |
            */
            Route::middleware('permission:price_list.view_organisation')->group(function (): void {
                Route::get('/price-lists', PriceListIndexController::class)->name('catalogue.price-lists.index');
                Route::get('/price-lists/{priceList}', PriceListShowController::class)->name('catalogue.price-lists.show');
                Route::get('/price-lists/{priceList}/entries', PriceListEntryIndexController::class)->name('catalogue.price-lists.entries.index');

                // An article's B2B and B2C weight and price, read as one pair.
                Route::get('/items/{item}/channel-prices', ItemChannelPricesShowController::class)->name('catalogue.items.channel-prices.show');

                // A cooked item's packs, their packaging and prices, and where it sells.
                Route::get('/items/{item}/packs', ItemPacksShowController::class)->name('catalogue.items.packs.show');
            });

            Route::middleware(['org.trading', 'permission:price_list.manage_organisation'])->group(function (): void {
                Route::post('/price-lists', PriceListStoreController::class)->name('catalogue.price-lists.store');

                Route::patch('/price-lists/{priceList}', PriceListUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.price-lists.update');

                Route::put('/price-lists/{priceList}/entries', PriceListEntryReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.price-lists.entries.replace');

                Route::put('/price-lists/{priceList}/channels', PriceListChannelReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.price-lists.channels.replace');

                // The packs are the item's and the prices are the lists', so
                // this write needs both permissions.
                Route::put('/items/{item}/channel-prices', ItemChannelPricesSetController::class)
                    ->middleware(['precondition', 'permission:catalogue.manage_organisation'])
                    ->name('catalogue.items.channel-prices.set');

                Route::put('/items/{item}/packs', ItemPacksSetController::class)
                    ->middleware(['precondition', 'permission:catalogue.manage_organisation'])
                    ->name('catalogue.items.packs.set');
            });

            Route::middleware(['org.trading', 'permission:catalogue.publish_organisation'])->group(function (): void {
                Route::post('/price-lists/{priceList}/publish', PriceListPublishController::class)
                    ->middleware('precondition')
                    ->name('catalogue.price-lists.publish');

                Route::post('/price-lists/{priceList}/archive', PriceListArchiveController::class)
                    ->middleware('precondition')
                    ->name('catalogue.price-lists.archive');
            });

            /*
            |--------------------------------------------------------------
            | Commercial plan definitions (K1.6)
            |--------------------------------------------------------------
            |
            | A third permission domain, `plan.*`, on the K1.5 argument taken
            | one step further: a subscription is a **commercial instrument**
            | before it is a menu. Its profile decides how late a subscriber
            | may change a delivery and whether they may pause at all; its
            | matrix decides what a recurring charge is levied for; its
            | durations carry the discounts a longer commitment earns. Those
            | are the commercial manager's decisions, and folding them into
            | `catalogue.manage_organisation` would have handed them to
            | everybody who can rename a product.
            |
            | There is deliberately **no `plan.view_organisation`**. Reading a
            | plan's configuration is reading the catalogue — a chef needs to
            | know the kitchen produces two lunches a day for the premium tier
            | — and a read code no screen could sensibly withhold would be
            | bookkeeping rather than authority. What is genuinely commercial
            | is the *discount*, and it sits behind
            | `plan.manage_organisation` along with the writes.
            |
            | The vocabulary PATCHes are **precondition-free**: these rows
            | carry no `lock_version` (appendix D), and the concurrency
            | contract applies only to resources that do. The plan
            | sub-resources all take `If-Match` carrying the **item's**
            | validator, because a profile, a matrix and a set of duration
            | assignments are three faces of one listing.
            |
            | `{item}` accepts an identifier or the plan's slug, and a
            | catalogue item that is not a subscription plan is a `422` rather
            | than a `404`: the caller can see the row perfectly well through
            | `/catalogue/items/{item}`, and a 404 would send them hunting for
            | a typo.
            |
            | Publication is **not** here. It stays
            | `POST /catalogue/items/{item}/publish` — one action, one URL, one
            | audit trail — and `plan.publish_organisation` is checked inside
            | the action service, which is the only layer that has loaded the
            | row and can therefore know it is a plan.
            |
            | There is no DELETE anywhere in this family. Vocabulary rows
            | deactivate, matrix cells archive, and both because a price row
            | and eventually an order point at what they describe.
            |
            */
            Route::middleware(['org.trading', 'permission:plan.manage_organisation'])->group(function (): void {
                Route::get('/plan-vocabulary/combinations', PlanCombinationIndexController::class)->name('catalogue.plan-vocabulary.combinations.index');
                Route::post('/plan-vocabulary/combinations', PlanCombinationStoreController::class)->name('catalogue.plan-vocabulary.combinations.store');
                Route::patch('/plan-vocabulary/combinations/{combination}', PlanCombinationUpdateController::class)->name('catalogue.plan-vocabulary.combinations.update');

                Route::get('/plan-vocabulary/energy-bands', PlanEnergyBandIndexController::class)->name('catalogue.plan-vocabulary.energy-bands.index');
                Route::post('/plan-vocabulary/energy-bands', PlanEnergyBandStoreController::class)->name('catalogue.plan-vocabulary.energy-bands.store');
                Route::patch('/plan-vocabulary/energy-bands/{band}', PlanEnergyBandUpdateController::class)->name('catalogue.plan-vocabulary.energy-bands.update');

                Route::get('/plan-vocabulary/durations', PlanDurationIndexController::class)->name('catalogue.plan-vocabulary.durations.index');
                Route::post('/plan-vocabulary/durations', PlanDurationStoreController::class)->name('catalogue.plan-vocabulary.durations.store');
                Route::patch('/plan-vocabulary/durations/{duration}', PlanDurationUpdateController::class)->name('catalogue.plan-vocabulary.durations.update');

                Route::put('/plans/{item}/profile', PlanProfileUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.plans.profile.update');

                Route::get('/plans/{item}/variants', PlanVariantIndexController::class)->name('catalogue.plans.variants.index');

                Route::put('/plans/{item}/variants', PlanVariantReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.plans.variants.replace');

                Route::get('/plans/{item}/variant-durations', PlanVariantDurationIndexController::class)->name('catalogue.plans.variant-durations.index');

                Route::put('/plans/{item}/variant-durations', PlanVariantDurationReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.plans.variant-durations.replace');
            });

            /*
            | The one plan read that is **not** commercial. A plan's terms —
            | how it is sold, on what basis it is priced, whether a subscriber
            | may skip or pause, and how late a delivery may be changed — are
            | what a customer will be shown on the plan page in M1, and what a
            | chef needs to know to produce against. So the read sits with the
            | rest of the catalogue rather than behind
            | `plan.manage_organisation`, which every holder of also holds.
            |
            | The discounts do not, and that is the whole boundary: they live
            | on `…/variant-durations` above.
            */
            Route::middleware('permission:catalogue.view_organisation')->group(function (): void {
                Route::get('/plans/{item}/profile', PlanProfileShowController::class)->name('catalogue.plans.profile.show');
            });

            /*
            |--------------------------------------------------------------
            | Delivery configuration — zones, areas and windows (K1.7)
            |--------------------------------------------------------------
            |
            | A fourth permission domain, `delivery_zone.*`, and **one code
            | rather than a pair**. The K1.6 argument decides it: there is no
            | screen that could sensibly show a kitchen where it delivers while
            | withholding the ability to change it, and a read code no screen
            | could withhold is bookkeeping rather than authority.
            |
            | Its own domain rather than more `catalogue.*` because where a
            | kitchen delivers, what it charges to get there and what it will
            | not go below are decisions about *logistics*. A merchandiser who
            | can rename a product has no business redrawing the delivery map.
            | Held by the kitchen manager and the commercial manager — the fee
            | and the minimum order are prices, which is the commercial role's
            | whole job — and by neither the chef nor kitchen staff.
            |
            | **Windows ride the same code.** When the van goes is the same
            | kind of decision as where it goes, and a second code for the
            | other half of one screen would be ceremony.
            |
            | `precondition` guards the zone writes, and on `…/areas` the
            | validator is the **zone's**: a zone and its map are one document,
            | and two operators redrawing at once is the race it catches. The
            | window PATCH is precondition-free because those rows carry no
            | `lock_version` — the rule the K1.6 vocabularies follow.
            |
            | `{zone}` and `{window}` accept an identifier or the row's own
            | `code`: a client that walked the list holds one, an operator or
            | an importer holds the other.
            |
            | There is no DELETE anywhere in this family. A zone archives —
            | releasing its area claims — and a window deactivates, because an
            | order taken for the evening slot has to stay explainable.
            |
            */
            Route::middleware(['org.trading', 'permission:delivery_zone.manage_organisation'])->group(function (): void {
                Route::get('/delivery-zones', DeliveryZoneIndexController::class)->name('catalogue.delivery-zones.index');
                Route::post('/delivery-zones', DeliveryZoneStoreController::class)->name('catalogue.delivery-zones.store');
                Route::get('/delivery-zones/{zone}', DeliveryZoneShowController::class)->name('catalogue.delivery-zones.show');

                Route::patch('/delivery-zones/{zone}', DeliveryZoneUpdateController::class)
                    ->middleware('precondition')
                    ->name('catalogue.delivery-zones.update');

                Route::post('/delivery-zones/{zone}/archive', DeliveryZoneArchiveController::class)
                    ->middleware('precondition')
                    ->name('catalogue.delivery-zones.archive');

                Route::get('/delivery-zones/{zone}/areas', DeliveryZoneAreaIndexController::class)->name('catalogue.delivery-zones.areas.index');

                Route::put('/delivery-zones/{zone}/areas', DeliveryZoneAreaReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.delivery-zones.areas.replace');

                // Which windows the zone offers, versioned against the zone
                // exactly as its areas are.
                Route::get('/delivery-zones/{zone}/windows', DeliveryZoneWindowIndexController::class)->name('catalogue.delivery-zones.windows.index');

                Route::put('/delivery-zones/{zone}/windows', DeliveryZoneWindowReplaceController::class)
                    ->middleware('precondition')
                    ->name('catalogue.delivery-zones.windows.replace');

                Route::get('/delivery-windows', DeliveryWindowIndexController::class)->name('catalogue.delivery-windows.index');
                Route::post('/delivery-windows', DeliveryWindowStoreController::class)->name('catalogue.delivery-windows.store');
                Route::patch('/delivery-windows/{window}', DeliveryWindowUpdateController::class)->name('catalogue.delivery-windows.update');
                Route::post('/delivery-windows/{window}/archive', DeliveryWindowArchiveController::class)->name('catalogue.delivery-windows.archive');
            });

            /*
            |--------------------------------------------------------------
            | Kitchen operations — stock, procurement, production, QC, rail
            |--------------------------------------------------------------
            |
            | Re-pointed to the `inventory.*` domain by INV1.0. The whole ops
            | surface used to piggyback `catalogue.view_organisation` /
            | `catalogue.manage_organisation`, which meant everyone who could
            | read the catalogue could read the shelves and everyone who could
            | edit a listing could move stock. Counting stock and writing a
            | product listing are different jobs, so they are now different
            | codes: reads take `inventory.view_organisation`, writes take
            | `inventory.manage_organisation`. A third code,
            | `inventory.view_costs_organisation`, gates the money INV1.1/INV1.2
            | add and is wired into the registry now; nothing in this slice is
            | cost-bearing yet, so no route checks it.
            */
            /*
            | Levels and the low-stock count are per branch: `branch.context`
            | resolves `X-Branch-Id` (or the membership's own branch, or a sole
            | branch) so the controllers' `TenantContext::branchId()` narrowing
            | actually happens. It resolves, never requires — no branch still
            | reads org-wide, as documented. It runs before `permission`, so a
            | branch-scoped member passes PermissionChecker's branch-scope step.
            */
            Route::middleware(['branch.context', 'permission:inventory.view_organisation'])->group(function (): void {
                Route::get('/inventory/levels/export', StockLevelExportController::class)->name('catalogue.inventory.levels.export');
                Route::get('/inventory/levels', StockLevelIndexController::class)->name('catalogue.inventory.levels.index');
                Route::get('/inventory/low-stock-count', StockLowStockCountController::class)->name('catalogue.inventory.low-stock-count');
            });

            Route::middleware('permission:inventory.view_organisation')->group(function (): void {
                Route::get('/inventory/items', StockItemIndexController::class)->name('catalogue.inventory.items.index');
                // The count-sheet template names no branch, so it needs no branch context.
                Route::get('/inventory/counts/import-template', StockLevelExportController::class)
                    ->defaults('template', true)->name('catalogue.inventory.counts.import-template');
                Route::get('/inventory/duplicates', DuplicateStockIndexController::class)->name('catalogue.inventory.duplicates.index');
                Route::get('/inventory/consumption-exceptions', ConsumptionExceptionIndexController::class)->name('catalogue.inventory.consumption-exceptions.index');
                Route::get('/inventory/consumption-exceptions/unresolved-count', ConsumptionExceptionCountController::class)->name('catalogue.inventory.consumption-exceptions.count');

                // What a scan says and which ingredient holds it — for the people
                // receiving and counting stock. A sibling of `/ingredients`, so it can
                // never be read as `{ingredient}`.
                Route::get('/ingredient-barcodes/scan', IngredientBarcodeScanController::class)->name('catalogue.ingredient-barcodes.scan');
                Route::get('/procurement/suppliers', SupplierIndexController::class)->name('catalogue.procurement.suppliers.index');

                /*
                | The supplier record and its named contacts read on the plain
                | view code (SUP1). A supplier carries no money — the currency
                | it invoices in is a hint the receipt form pre-selects, not an
                | amount — so there is nothing here for the cost permission to
                | gate, and a kitchen hand looking up who to phone about a late
                | delivery should not need the code that opens the ledger.
                */
                Route::get('/procurement/suppliers/{supplierId}', SupplierShowController::class)->name('catalogue.procurement.suppliers.show');

                /*
                | The item-level last purchase (SUP2) reads on the plain view
                | code, with the *money* redacted inside the response without
                | the cost code — the same split the goods-receipts index draws.
                | A 403 here would blank the stock screen's whole column for a
                | person entitled to know that something was last bought on
                | Tuesday, and would make "hidden" and "never bought"
                | indistinguishable on screen, which §3.4 keeps apart.
                |
                | It lives in Procurement rather than beside the stock list
                | because Inventory may not import Procurement; the client joins
                | the two lists on `stock_item_id`.
                */
                Route::get('/procurement/item-purchases/latest', ItemLatestPurchaseIndexController::class)->name('catalogue.procurement.item-purchases.latest');
                Route::get('/procurement/reference', ProcurementReferenceController::class)->name('catalogue.procurement.reference.index');
                Route::get('/procurement/goods-receipts', GoodsReceiptIndexController::class)->name('catalogue.procurement.goods-receipts.index');
                Route::get('/quality-control/checks', QualityCheckIndexController::class)->name('catalogue.quality-control.checks.index');
            });

            /*
            | The count-sheet import writes one branch's shelves. `branch.context` sits
            | first in the group for the same reason as the levels read above: appended
            | route middleware would run after `permission`, and a branch-scoped member
            | is refused there until the branch is resolved. The controller then requires
            | the branch by hand — the middleware only resolves one.
            */
            /*
            | The temperature log. Read by whoever reads stock. A reading is taken
            | by whoever stands at the fridge, so the cook's code writes it beside
            | the storekeeper's; which fridges exist is the storekeeper's.
            */
            Route::middleware(['branch.context', 'permission:inventory.view_organisation'])->group(function (): void {
                Route::get('/quality-control/temperature-log', [TemperatureLogController::class, 'log'])->name('catalogue.quality-control.temperature-log');
            });
            Route::middleware(['branch.context', 'permission:order.prepare_organisation,inventory.manage_organisation'])->group(function (): void {
                Route::post('/quality-control/temperature-readings', [TemperatureLogController::class, 'storeReading'])->name('catalogue.quality-control.temperature-readings.store');
                Route::post('/quality-control/cooking-temperatures', [TemperatureLogController::class, 'storeCooking'])->name('catalogue.quality-control.cooking-temperatures.store');
            });
            Route::middleware(['branch.context', 'permission:inventory.manage_organisation'])->group(function (): void {
                Route::post('/quality-control/temperature-units', [TemperatureLogController::class, 'storeUnit'])->name('catalogue.quality-control.temperature-units.store');
                Route::patch('/quality-control/temperature-units/{unit}', [TemperatureLogController::class, 'updateUnit'])->name('catalogue.quality-control.temperature-units.update');
            });

            Route::middleware(['branch.context', 'permission:inventory.manage_organisation', 'throttle:catalogue-import'])->group(function (): void {
                Route::post('/inventory/counts/imports', StockCountImportController::class)->name('catalogue.inventory.counts.imports.store');
            });

            Route::middleware('permission:inventory.manage_organisation')->group(function (): void {
                /*
                | No `POST /inventory/items` (INV2.0). A stock item is derived
                | from an ingredient or a bought-in product, so declaring one by
                | hand would create a shelf that no recipe explodes into and no
                | sale deducts from — the exact orphan the derivation exists to
                | abolish. A kitchen adds an ingredient or a product; the shelf
                | follows.
                */
                Route::post('/inventory/adjustments', StockAdjustController::class)->name('catalogue.inventory.adjustments.store');
                Route::post('/inventory/waste', StockWasteController::class)->name('catalogue.inventory.waste.store');
                Route::post('/inventory/counts', StockCountController::class)->name('catalogue.inventory.counts.store');

                // The review list's two answers: merge an emptied shelf with history
                // into its twin, or keep both. Writes, so the manage code, not the
                // list's view code.
                Route::post('/inventory/duplicates/merge', [DuplicateStockResolveController::class, 'merge'])->name('catalogue.inventory.duplicates.merge');
                Route::post('/inventory/duplicates/dismiss', [DuplicateStockResolveController::class, 'dismiss'])->name('catalogue.inventory.duplicates.dismiss');

                // A receiver links a code nobody has linked yet, at the dock (owner,
                // 2026-10-21): producer's codes only, no removal, audited. `org.trading`
                // because it changes the catalogue's identifiers, like the route it mirrors.
                Route::post('/inventory/ingredient-barcodes', IngredientBarcodeStoreController::class)
                    ->middleware('org.trading')
                    ->name('catalogue.inventory.ingredient-barcodes.store');
                Route::patch('/inventory/threshold', StockThresholdController::class)->name('catalogue.inventory.threshold.update');
                Route::patch('/inventory/tva', StockItemTvaController::class)->name('catalogue.inventory.tva.update');
                Route::post('/inventory/consumption-exceptions/{exception}/resolve', ConsumptionExceptionResolveController::class)->name('catalogue.inventory.consumption-exceptions.resolve');
                Route::post('/inventory/consumption-exceptions/{exception}/retry', ConsumptionExceptionRetryController::class)->name('catalogue.inventory.consumption-exceptions.retry');
                Route::post('/procurement/suppliers', SupplierStoreController::class)->name('catalogue.procurement.suppliers.store');

                /*
                | Supplier administration (SUP1) sits on the same manage code as
                | the receipt post beside it: naming who stock is bought from is
                | the same warehouse job as recording that it arrived.
                |
                | Archive and restore are POST actions rather than a writable
                | `archived_at`, so retiring a supplier is one deliberate request
                | with its own audit event instead of something a form save can
                | do by accident. Contacts are a PUT set-replace — the body is
                | the whole desired set, and sending it twice leaves the same
                | set rather than a doubled one.
                */
                Route::patch('/procurement/suppliers/{supplierId}', SupplierUpdateController::class)->name('catalogue.procurement.suppliers.update');
                Route::post('/procurement/suppliers/{supplierId}/archive', SupplierArchiveController::class)->name('catalogue.procurement.suppliers.archive');
                Route::post('/procurement/suppliers/{supplierId}/restore', SupplierRestoreController::class)->name('catalogue.procurement.suppliers.restore');
                Route::put('/procurement/suppliers/{supplierId}/contacts', SupplierContactsReplaceController::class)->name('catalogue.procurement.suppliers.contacts.replace');

                /*
                | Supplier↔item links (SUP2) take the same manage code and no
                | new one: naming who sells the kitchen its flour is the same
                | configuration job as writing the supplier record itself.
                |
                | One idempotent upsert and one idempotent delete over a *pair*,
                | rather than two mirrored set-replaces — the supplier page and
                | (later) the item page read one table from two ends, and a
                | replace at either end would silently undo the other's work.
                | The delete carries its pair in query parameters because that
                | is where every other delete in this API names its subject.
                */
                Route::put('/procurement/supplier-links', SupplierLinkUpsertController::class)->name('catalogue.procurement.supplier-links.upsert');
                Route::delete('/procurement/supplier-links', SupplierLinkDeleteController::class)->name('catalogue.procurement.supplier-links.delete');
                Route::post('/procurement/goods-receipts', GoodsReceiptStoreController::class)->name('catalogue.procurement.goods-receipts.store');

                /*
                | Receiving (SUP5) sits on the manage code, and §5 grants the two
                | reads beside it in as many words: "the receiving endpoint may
                | expose an issued order's supplier, outstanding items and
                | quantities to a receiver holding `inventory.manage_organisation`
                | without granting the full supply-order book". The person
                | unloading the van is rarely the person who decided to order it,
                | and making a receiver hold the chequebook to book in a delivery
                | would be a control that had made itself unusable.
                |
                | So `receivable-orders` is a **deliberate manage-scoped subset**
                | — number, supplier, outstanding lines — and not the order book,
                | which stays on `inventory.order_supplies_organisation` below.
                | The receipt detail is the same record the clerk just posted,
                | with its money redacted inside the response rather than refused
                | at the door: quantities, delivery note and cost status are
                | theirs to read, prices are not.
                |
                | Completing prices afterwards is **not** here. That is the cost
                | holder's job and lives in the cost group. The receipt detail is
                | below this group, because both of them open it.
                */
                Route::get('/procurement/receivable-orders', ReceivableOrderIndexController::class)->name('catalogue.procurement.receivable-orders.index');
                Route::post('/quality-control/checks', QualityCheckStoreController::class)->name('catalogue.quality-control.checks.store');
                Route::post('/quality-control/checks/{qualityCheck}/hold', QualityCheckHoldController::class)->name('catalogue.quality-control.checks.hold');
                Route::post('/quality-control/checks/{qualityCheck}/release', QualityCheckReleaseController::class)->name('catalogue.quality-control.checks.release');
            });

            // One receipt, for either of the two people who open it: the one who booked it
            // in, and the one who completes its prices. Its money is redacted without the
            // cost code, and the order behind it without the manage one.
            Route::get('/procurement/goods-receipts/{goodsReceipt}', GoodsReceiptShowController::class)
                ->middleware('permission:inventory.manage_organisation,inventory.view_costs_organisation')
                ->name('catalogue.procurement.goods-receipts.show');

            /*
            |------------------------------------------------------------------
            | Internal production — the batch desk (PROD1)
            |------------------------------------------------------------------
            |
            | Off `inventory.*` and onto a `production` domain of its own. The two
            | routes that used to live above were written when a production order
            | was a row with a status; a batch now claims stock in advance,
            | carries an estimated cost and blends a finished valuation into the
            | basis every sale is costed against. Whoever may count a shelf is not
            | thereby whoever may commit next Thursday's oil to a batch.
            |
            | **The old free-form `complete` is gone rather than aliased.** It took
            | arbitrary consume and yield lines and wrote them straight into the
            | ledger, with no reservation, no duplicate guard, no valuation and no
            | idea what the batch was supposed to make. Keeping it as a second way
            | in would keep every one of those holes open beside the door that
            | closes them.
            |
            | `precondition` on all five writes: two people share a production desk
            | and can both see the same batch, so every edge carries the version
            | the caller last read. The service is idempotent underneath that as
            | well — a redelivered request is a different failure from a stale
            | screen, and both have to be safe.
            |
            | `idempotency` on the three edges that **move stock or money**:
            | confirm, complete and abandon. Not on start or cancel, which carry
            | no payload and whose second delivery the state machine already
            | answers. The key is optional, as everywhere else it is offered: a
            | client that sends none gets no replay protection and is told so by
            | its absence rather than by a 400.
            |
            | Three guards rather than one, and each catches something the others
            | do not. `If-Match` catches a **stale screen** — somebody else moved
            | the batch. `Idempotency-Key` catches a **redelivered request** —
            | the same call arriving twice. The service's own movement-existence
            | check catches a **partial failure** — a completion that got half
            | its lines through before something threw. A retry after that third
            | case is a *different* request with a *different* key and a fresh
            | lock version, so neither header would save it.
            |
            | Money is redacted **inside** the payload by
            | `production.view_costs_organisation` rather than at the door. A chef
            | holds view and manage and not costs; a 403 here would blank the whole
            | desk for somebody entitled to every quantity on it.
            */
            Route::middleware('permission:production.view_organisation')->group(function (): void {
                Route::get('/production/orders', ProductionOrderIndexController::class)->name('catalogue.production.orders.index');
                Route::get('/production/orders/{productionOrder}', ProductionOrderShowController::class)->name('catalogue.production.orders.show');
                Route::get('/production/orders/{productionOrder}/plan', ProductionOrderPlanController::class)->name('catalogue.production.orders.plan');
                Route::get('/production/orders/{productionOrder}/technical-sheet', ProductionTechnicalSheetController::class)->name('catalogue.production.orders.technical-sheet');
                Route::get('/production/requirements', ProductionRequirementsController::class)->name('catalogue.production.requirements');
            });

            Route::middleware('permission:production.manage_organisation')->group(function (): void {
                Route::post('/production/orders', ProductionOrderStoreController::class)->name('catalogue.production.orders.store');

                // A day's drafts in one call, all or none. `idempotency` because a
                // double-pressed button must not open the day twice.
                Route::post('/production/orders/bulk', ProductionOrderBulkStoreController::class)
                    ->middleware('idempotency')
                    ->name('catalogue.production.orders.bulk-store');

                Route::post('/production/orders/{productionOrder}/confirm', [ProductionOrderTransitionController::class, 'confirm'])
                    ->middleware(['precondition', 'idempotency'])
                    ->name('catalogue.production.orders.confirm');

                Route::post('/production/orders/{productionOrder}/start', [ProductionOrderTransitionController::class, 'start'])
                    ->middleware('precondition')
                    ->name('catalogue.production.orders.start');

                Route::post('/production/orders/{productionOrder}/complete', [ProductionOrderTransitionController::class, 'complete'])
                    ->middleware(['precondition', 'idempotency'])
                    ->name('catalogue.production.orders.complete');

                Route::post('/production/orders/{productionOrder}/abandon', [ProductionOrderTransitionController::class, 'abandon'])
                    ->middleware(['precondition', 'idempotency'])
                    ->name('catalogue.production.orders.abandon');

                Route::post('/production/orders/{productionOrder}/cancel', [ProductionOrderTransitionController::class, 'cancel'])
                    ->middleware('precondition')
                    ->name('catalogue.production.orders.cancel');
            });

            /*
            | The purchases ledger (INV1.1) reads the money on every receipt
            | line, so it sits behind `inventory.view_costs_organisation` rather
            | than the plain view code the rest of this surface takes. A person
            | who may count stock and post receipts but not read their valuation
            | gets a 403 here — the redacted goods-receipts index is their read.
            */
            Route::middleware('permission:inventory.view_costs_organisation')->group(function (): void {
                Route::get('/procurement/purchases-ledger', PurchasesLedgerIndexController::class)->name('catalogue.procurement.purchases-ledger.index');

                /*
                | The unpriced work queue and the price completion behind it
                | (SUP5, §3.6). The boundary against the receipt post is the one
                | §5 draws, and it is not the obvious one: entering a price off
                | the delivery note **at the door** is a warehouse job under the
                | manage code, and going back over the money afterwards — when
                | the invoice is late, or disagrees — is the cost holder's.
                |
                | The completion is a POST sub-resource rather than a writable
                | price field on the receipt, for the reason supplier archive and
                | order issue are: it is one deliberate act with its own audit
                | event, and it must never be something a form save can do by
                | accident to a figure already booked.
                */
                Route::get('/procurement/unpriced-receipts', UnpricedReceiptIndexController::class)->name('catalogue.procurement.unpriced-receipts.index');
                Route::post('/procurement/goods-receipts/{goodsReceipt}/complete-prices', ReceiptPriceCompletionController::class)->name('catalogue.procurement.goods-receipts.complete-prices');

                // What is owed for deliveries. Reading is the money code; acting on
                // a row is the code the owner and finance hold.
                Route::get('/procurement/payables', [PayableController::class, 'index'])->name('catalogue.procurement.payables.index');
                Route::middleware('permission:inventory.approve_payables_organisation')->group(function (): void {
                    Route::post('/procurement/payables/{goodsReceipt}/approve-price', [PayableController::class, 'approvePrice'])
                        ->whereUuid('goodsReceipt')->name('catalogue.procurement.payables.approve-price');
                    Route::post('/procurement/payables/{goodsReceipt}/pay', [PayableController::class, 'pay'])
                        ->whereUuid('goodsReceipt')->name('catalogue.procurement.payables.pay');
                    Route::put('/procurement/payables/{goodsReceipt}/due-date', [PayableController::class, 'setDueDate'])
                        ->whereUuid('goodsReceipt')->name('catalogue.procurement.payables.due-date');
                });

                /*
                | The weekly and monthly purchase check (SUP6, §3.7) — the same
                | ledger rolled up into the periods a manager reconciles in. §5
                | lists "weekly/monthly purchase financials" beside price history
                | and the unpriced queue under the cost code, so it sits in this
                | group rather than beside the receiving endpoints: a clerk who
                | posts deliveries may not read what the kitchen spent.
                |
                | It reads `ProcurementSpendQuery`, which the monthly cost report
                | below now also reads — §3.7's own instruction, so the two
                | surfaces cannot disagree about a month's spend.
                */
                Route::get('/procurement/spend-summary', ProcurementSpendSummaryController::class)->name('catalogue.procurement.spend-summary.index');

                /*
                | What a week's purchases averaged to, and the runs that
                | published them (PROD1). The basis every batch estimate stands
                | on, so it sits with the ledger it is computed from rather than
                | with the production desk that consumes it — every row is a
                | price, and there is nothing a redaction could usefully leave
                | behind.
                |
                | The publications route is declared **before** the collection
                | one so `/weekly-prices/publications` is never read as a price
                | identifier.
                */
                Route::get('/procurement/weekly-prices/publications', WeeklyPricePublicationIndexController::class)->name('catalogue.procurement.weekly-prices.publications.index');
                Route::get('/procurement/weekly-prices', WeeklyPriceIndexController::class)->name('catalogue.procurement.weekly-prices.index');

                /*
                | The monthly cost report (INV1.4) sits beside the ledger on the
                | same cost permission: it exposes spend, COGS and the margin
                | reconstructable from cost and revenue, so it takes the code that
                | gates money everywhere in this domain, not the plain view code.
                */
                Route::get('/reports/monthly-cost', MonthlyCostReportController::class)->name('catalogue.reports.monthly-cost.index');

                /*
                | What the shelves are worth right now (PROD1). The one figure the
                | finance requirement names that had nowhere to live: the monthly
                | report says what a month bought, sold, wasted and made, and
                | nothing said what is *left*.
                |
                | A **current** valuation, not a period-end one, and `meta.as_of`
                | says so — there is no period close in this system and this does
                | not invent one.
                */
                Route::get('/reports/inventory-value', InventoryValueReportController::class)->name('catalogue.reports.inventory-value.index');

                /*
                | Batches that finished without a cost (PROD1) — the work queue
                | behind the monthly report's third completeness flag, on the
                | money code rather than the production desk's view code because
                | the queue is entirely about money.
                |
                | A read, and deliberately no companion write: re-valuing a batch
                | later needs to know how much of it is still on the shelf, which
                | nothing records. See the controller.
                */
                Route::get('/production/valuations-pending', ProductionValuationQueueController::class)->name('catalogue.production.valuations-pending.index');
            });

            /*
            | Supply ordering (SUP3) — a fourth inventory code, and its own
            | group, because the boundary is not the one either group above
            | draws.
            |
            | **Reads sit here, not on `inventory.view_organisation`**, and that
            | is the deliberate part (§5). The rest of this surface publishes
            | quantities: how much flour is on the shelf is operational, and
            | every kitchen hand who counts it may read it. The order book is
            | different in kind — it names who the kitchen buys from, in what
            | quantity and how often — and a kitchen hand with the plain view
            | code has no business reading the purchasing relationship. So the
            | supply-needs count and the proposal take
            | `inventory.order_supplies_organisation` for their *reads*, which is
            | the same code slice 4's writes will take.
            |
            | Nor is it the cost code. There is no money anywhere in either
            | response, on purpose: deciding what to buy and being entitled to
            | the valuation ledger are different authorities, and a proposal
            | carrying "last price, for reference" would hand the second to
            | whoever held the first. A cost-authorised screen fetches prices
            | from the endpoint that already gates them.
            |
            | Receiving is **not** here, and SUP5 kept it that way: it took
            | `inventory.manage_organisation` in the group above, because the
            | person unloading the van is rarely the person who decided to order
            | it, and making a receiver hold the chequebook to book in a delivery
            | would be a control that had made itself unusable.
            |
            | Both take `branch_id` as a required query parameter rather than
            | reading `X-Branch-Id`. A proposal is always *for one branch* (§4),
            | and a manager holding an organisation-wide membership has no header
            | branch at all — making the site part of the question is what lets
            | them prepare an order for one.
            */
            Route::middleware('permission:inventory.order_supplies_organisation')->group(function (): void {
                Route::get('/procurement/supply-needs/count', SupplyNeedsCountController::class)->name('catalogue.procurement.supply-needs.count');
                Route::get('/procurement/order-proposal', OrderProposalController::class)->name('catalogue.procurement.order-proposal.index');

                /*
                | The order book itself (SUP4). Reads and writes on the one code,
                | for the reason the group's header gives: there is no view-only
                | reading of what a kitchen buys and from whom.
                |
                | The list carries an `ids[]` batch filter beside the ordinary
                | `status`/`supplier_id` narrowing, and that is not decoration —
                | slice 7's print preview lays several orders out as one document
                | and would otherwise fetch them one round trip at a time.
                |
                | `issue` and `cancel` are POST actions rather than a writable
                | `status` field, exactly as supplier archive/restore are:
                | freezing a document a supplier will hold, or calling one off,
                | is one deliberate request with its own audit event instead of
                | something a form save can do by accident. There is no `send` —
                | phase 1 dispatches nothing, and §2 refuses to name an event
                | that did not happen.
                |
                | Receiving against these orders is not here: SUP5 posts
                | receipts, and reads the outstanding quantities that prefill
                | them, under `inventory.manage_organisation` in the group above.
                */
                Route::get('/procurement/purchase-orders', PurchaseOrderIndexController::class)->name('catalogue.procurement.purchase-orders.index');
                Route::post('/procurement/purchase-orders', PurchaseOrderStoreController::class)->name('catalogue.procurement.purchase-orders.store');
                Route::get('/procurement/purchase-orders/{purchaseOrder}', PurchaseOrderShowController::class)->name('catalogue.procurement.purchase-orders.show');
                Route::patch('/procurement/purchase-orders/{purchaseOrder}', PurchaseOrderUpdateController::class)->name('catalogue.procurement.purchase-orders.update');
                Route::post('/procurement/purchase-orders/{purchaseOrder}/issue', PurchaseOrderIssueController::class)->name('catalogue.procurement.purchase-orders.issue');
                Route::post('/procurement/purchase-orders/{purchaseOrder}/cancel', PurchaseOrderCancelController::class)->name('catalogue.procurement.purchase-orders.cancel');
            });

            /*
            |--------------------------------------------------------------
            | Orders — the kitchen's book (C1)
            |--------------------------------------------------------------
            |
            | A fifth permission domain, `order.*`, and **a genuine pair** rather
            | than K1.7's single code. The two halves are held by different people
            | for a reason no other family here has: reading the book is what a
            | kitchen hand does all shift, and confirming an order commits the
            | kitchen to cook it while cancelling one takes a customer's dinner
            | away. Both codes already exist in the permission registry, granted to
            | the kitchen-manager template; the read alone goes to kitchen staff.
            |
            | **Under `/catalogue` rather than a new prefix**, because the prefix
            | means "the kitchen's own operating surface, reached with an
            | organisation context" — everything a member of one organisation
            | manages about what it sells. An order is what a listing became.
            |
            | Organisation-scoped, **not** branch-scoped, and deliberately so. A
            | kitchen manager holding an organisation-wide membership selects no
            | branch, and an endpoint reading `X-Branch-Id` would show them
            | nothing until they picked one. Narrowing to one production site is
            | the `branch_id` *query* filter on the index — a narrowing of a book
            | the caller can already see, never a widening of one they cannot.
            |
            | The three lifecycle actions are **POST sub-resources, never a
            | `PATCH status`** (master plan v2 §4.15). Three decisions, three
            | consequences, three separate timestamps and three audit events; a
            | status field would collapse them into one write a client could aim
            | anywhere, and `placed → fulfilled` would become expressible by
            | typing.
            |
            | `precondition` guards all three. It matters more here than anywhere
            | else it is used on the platform: a kitchen screen showing an order
            | list is stale the moment it renders, and two staff members
            | confirming the same order at once is an ordinary Tuesday. The
            | validator is checked inside the same conditional `UPDATE` that
            | performs the transition, so there is no window between the read and
            | the write.
            |
            | There is no DELETE and there never will be. A cancelled order keeps
            | its number, its lines and the prices they were sold at, because a
            | kitchen reconciling a week needs to know what it did not sell as
            | much as what it did.
            |
            | `{order}` is an identifier only — no slug, no order number. The
            | number *is* human-readable and it is tempting, but it is printed on
            | a receipt that passes through a courier's hands, and a URL that
            | accepted it would turn a scrap of paper into an address. It is
            | searchable through the index's `query` filter, behind the read
            | permission, which is the same convenience without the guessable
            | path.
            |
            */
            // The wall board: every open order, unpaged. A cook holds the wall's
            // own code and not the book's, and gets it with the money off.
            Route::get('/kitchen-display', KitchenDisplayController::class)
                ->middleware('permission:order.view_organisation,order.prepare_organisation')
                ->name('catalogue.kitchen-display.index');

            Route::middleware('permission:order.view_organisation')->group(function (): void {
                Route::get('/orders', KitchenOrderIndexController::class)->name('catalogue.orders.index');
                Route::get('/orders/{order}', KitchenOrderShowController::class)->name('catalogue.orders.show');

                // What the order book did over a range of days, against the
                // range before it. Counts and units only — no money — so the
                // order book's own read code, not the cost one.
                Route::get('/reports/kitchen-analytics', KitchenAnalyticsReportController::class)->name('catalogue.reports.kitchen-analytics.index');
            });

            Route::middleware('permission:order.manage_organisation,order.prepare_organisation')->group(function (): void {
                // "Start" on the kitchen display: cooking has begun (HA-24).
                // Stamps `preparing_at`; a placed order is confirmed first.
                Route::post('/orders/{order}/start', KitchenOrderStartController::class)
                    ->middleware('precondition')
                    ->name('catalogue.orders.start');

                // "Ready" on the kitchen display: cooked, not yet handed over.
                // Stamps `ready_at` and leaves the order confirmed.
                Route::post('/orders/{order}/ready', KitchenOrderReadyController::class)
                    ->middleware('precondition')
                    ->name('catalogue.orders.ready');
            });

            Route::middleware('permission:order.manage_organisation')->group(function (): void {
                Route::post('/orders/{order}/confirm', KitchenOrderConfirmController::class)
                    ->middleware('precondition')
                    ->name('catalogue.orders.confirm');

                // `fulfil`, not `fulfill`. The platform is British throughout —
                // `fulfilled_at`, `OrderStatus::Fulfilled`, `OrderLifecycle::fulfil()` —
                // and a path disagreeing with the column, the enum and the method it
                // drives would be one spelling nobody could predict from the other three.
                Route::post('/orders/{order}/fulfil', KitchenOrderFulfilController::class)
                    ->middleware('precondition')
                    ->name('catalogue.orders.fulfil');

                Route::post('/orders/{order}/cancel', KitchenOrderCancelController::class)
                    ->middleware('precondition')
                    ->name('catalogue.orders.cancel');

                // A fourth sub-resource, and the only one that is not a
                // transition: it writes a row in another table and leaves the
                // order exactly as it found it, `lock_version` included. The
                // `If-Match` is still required — it guards against acting on a
                // stale view, which is how cash gets keyed against an order
                // somebody cancelled a minute ago — and `idempotency` is what
                // stops a desk tablet on a bad connection paying twice, since
                // two genuine receipts for one amount are exactly what a deposit
                // and a balance look like.
                Route::post('/orders/{order}/payments', OrderPaymentReceiptStoreController::class)
                    ->middleware(['precondition', 'idempotency'])
                    ->name('catalogue.orders.payments.store');

                // A run leaving with a courier, and the same run coming back.
                // Both write the run alone, so its state is the guard.
                Route::post('/orders/{order}/delivery/courier', [KitchenOrderDeliveryController::class, 'courier'])
                    ->name('catalogue.orders.delivery.courier');
                Route::post('/orders/{order}/delivery/fail', [KitchenOrderDeliveryController::class, 'fail'])
                    ->name('catalogue.orders.delivery.fail');
            });

            // What happens to a failed delivery is a manager's decision.
            Route::middleware('permission:order.supervise_organisation')->group(function (): void {
                Route::post('/orders/{order}/delivery/redeliver', [KitchenOrderDeliveryController::class, 'redeliver'])
                    ->middleware('precondition')
                    ->name('catalogue.orders.delivery.redeliver');
                Route::post('/orders/{order}/delivery/close-failed', [KitchenOrderDeliveryController::class, 'closeFailed'])
                    ->middleware('precondition')
                    ->name('catalogue.orders.delivery.close-failed');

                // What went wrong with an order, and putting it right.
                Route::get('/complaints', [OrderComplaintController::class, 'index'])
                    ->name('catalogue.complaints.index');
                Route::post('/orders/{order}/complaints', [OrderComplaintController::class, 'store'])
                    ->name('catalogue.orders.complaints.store');
                Route::patch('/complaints/{complaint}', [OrderComplaintController::class, 'update'])
                    ->name('catalogue.complaints.update');
                Route::post('/complaints/{complaint}/remake', [OrderComplaintController::class, 'remake'])
                    ->name('catalogue.complaints.remake');

                // Money going back. A manager's act, and above the kitchen's
                // limit it waits for the owner.
                Route::get('/orders/{order}/refunds', [OrderRefundController::class, 'index'])
                    ->name('catalogue.orders.refunds.index');
                Route::post('/orders/{order}/refunds', [OrderRefundController::class, 'store'])
                    ->middleware('idempotency')
                    ->name('catalogue.orders.refunds.store');
            });

            Route::middleware('permission:order.approve_refund_organisation')->group(function (): void {
                Route::post('/orders/{order}/refunds/{refund}/approve', [OrderRefundController::class, 'approve'])
                    ->whereUuid('refund')->name('catalogue.orders.refunds.approve');
                Route::post('/orders/{order}/refunds/{refund}/reject', [OrderRefundController::class, 'reject'])
                    ->whereUuid('refund')->name('catalogue.orders.refunds.reject');
            });

            /*
            |--------------------------------------------------------------
            | The order desk (C2)
            |--------------------------------------------------------------
            |
            | The same book as `/orders`, asked a different question. That one
            | is a ledger — newest first, cursor-walked, every status — and it
            | answers "what did we do last Tuesday". This one is a **queue**:
            | what is still open, in the order it has to be worked, which is not
            | a column but a computed instant across three tables. The two
            | cannot be one endpoint, because `CursorPage` re-sorts every query
            | it constrains, so a cursor and this ordering are mutually
            | exclusive by construction rather than by preference.
            |
            | **Bounded, not paginated**, and the response says so: two hundred
            | rows with `meta.truncated`. A desk queue is a list somebody works
            | through, and a kitchen with more open orders than that has a
            | problem the screen should state rather than hide behind a page
            | two nobody would click.
            |
            | `order.view_organisation`, the same read as the book beside it —
            | seeing the day's work in a useful order is not a greater authority
            | than seeing it in a useless one. What *is* greater sits inside the
            | row: the customer's name and the number to ring them on are gated
            | by `order.view_customer_contact_organisation`, checked by the
            | controller rather than by a second route, because it withholds two
            | fields rather than the endpoint. Every other kitchen-facing
            | projection on the platform withholds the pair outright; the desk
            | is the one surface where somebody has to make the call.
            |
            */
            Route::middleware('permission:order.view_organisation')->group(function (): void {
                Route::get('/order-desk/queue', OrderDeskQueueController::class)->name('catalogue.order-desk.queue');

                /*
                | **A POST that writes nothing.** The question has a basket in
                | it, and a basket does not fit in a query string — the same
                | argument `POST /catalogue/checkout/preview` is a POST on.
                | Nothing is created, nothing is reserved, and asking twice is
                | asking once.
                |
                | It sits behind `order.view_organisation` rather than beside
                | the sale below, and that is the split the desk role is built
                | around: working out what a basket comes to commits the kitchen
                | to nothing, and a trainee at the counter pricing something for
                | a caller needs no greater authority than reading the day's
                | book. Selling is the other route.
                |
                | **It answers 200 with the problems in the body.** A withdrawn
                | article, an address nobody delivers to, a cut-off that passed
                | at three — each is a `reason` beside the lines that did price,
                | because a quote's job is to *explain*. A 422 would hand the
                | agent one problem per round trip and lose the total, which is
                | the number the customer is standing there waiting for.
                */
                Route::post('/order-desk/quote', OrderDeskQuoteController::class)
                    ->name('catalogue.order-desk.quote');
                Route::get('/order-desk/items/{item}/choices', OrderDeskDishChoicesController::class)
                    ->name('catalogue.order-desk.items.choices');
            });

            /*
            |--------------------------------------------------------------
            | Selling across the counter (C2)
            |--------------------------------------------------------------
            |
            | The other side of `POST /orders`. That one is a customer
            | converting their own basket; this is a member of staff placing an
            | order **for** somebody, and the whole of what makes it different
            | is that whoever pressed the button is not whoever is going to eat.
            |
            | `order.create_on_behalf_organisation`, its own code and not
            | `order.manage_organisation`. Confirming and cancelling change what
            | a customer is already owed; placing decides they are owed anything
            | at all, and it is the one order action with nobody on the other
            | side to have agreed to it. It also carries the eligibility bypass
            | — naming `placed_on_behalf_by` skips the activation checklist,
            | because the member of staff in front of the customer is the
            | verification the checklist was asking for.
            |
            | `idempotency`, and the controller additionally **requires** the
            | key. The middleware only enforces semantics when a key is present,
            | which is right where a key is optional and wrong here: a customer
            | checkout that is double-tapped finds its cart already converted
            | and refuses, and a desk sale has no cart — and may have no
            | customer — so nothing in the schema would notice a second
            | identical counter sale. The key is the only guard there is.
            |
            | No `precondition`. Nothing existing is written, so there is no
            | validator a screen could have been holding.
            |
            */
            Route::middleware('permission:order.create_on_behalf_organisation')->group(function (): void {
                Route::post('/order-desk/orders', OrderDeskPlacementController::class)
                    ->middleware('idempotency')
                    ->name('catalogue.order-desk.orders.store');

                // Editing what was sold (a customer rang back). `If-Match` is the
                // replay guard, so no idempotency key; see the controller.
                Route::patch('/order-desk/orders/{order}', OrderDeskAmendmentController::class)
                    ->middleware('precondition')
                    ->name('catalogue.order-desk.orders.update');
            });

            // The slots a sale can be booked into, for the agent booking it and
            // the supervisor re-delivering it. The admin list needs `delivery_zone.
            // manage_organisation`, which neither need hold.
            Route::get('/order-desk/delivery-windows', OrderDeskDeliveryWindowIndexController::class)
                ->middleware('permission:order.create_on_behalf_organisation,order.supervise_organisation')
                ->name('catalogue.order-desk.delivery-windows.index');

            /*
            |--------------------------------------------------------------
            | The shape of the week (C4)
            |--------------------------------------------------------------
            |
            | The queue is the open book in the order it has to be worked; this
            | is how much is committed on each day and in each slot, so that
            | somebody deciding whether to take one more delivery for Thursday
            | can see Thursday. Three bases — real orders, subscription days the
            | generator has claimed, and days a weekday pattern forecasts — and
            | they are **never summed**. There is no total key anywhere in the
            | response, because the three overlap in ways no arithmetic
            | expresses and a kitchen buying ingredients off a total would buy
            | too much.
            |
            | **Two permission codes**, `order.view_organisation` and
            | `subscription.view_organisation`, because the response unions two
            | books the platform deliberately keeps apart: a subscription is a
            | standing commercial arrangement carrying a captured price, and
            | `KitchenSubscriptionScheduleController` exists to say that reading
            | today's order list is not by itself a reason to see who is
            | committed to what and for how long. A calendar that aggregated
            | around that distinction would make it ornamental. Refused from
            | either side, and the first code to deny is the one the 403 names.
            |
            | Written the way `POST /catalogue/recipes/{recipe}/versions/
            | {version}/cost-snapshots` and the platform's B2B offboarding
            | routes write it: the group states the code the family shares and
            | the route adds the one only it needs. The aliases stack because
            | gathered middleware is deduplicated on the **resolved string** and
            | the two differ by their parameter — this is the desk's first
            | two-code route, not the platform's.
            |
            | The sixty-day cap is enforced **by this controller**, not
            | inherited. The cap on the subscription-schedule endpoint is a
            | private constant on another controller in another module; it
            | protects nothing here, and the projection behind the third basis
            | is the same O(subscriptions × days) cost with a query per
            | subscription. `from` and `to` are both required, unlike that
            | endpoint's defaults: a calendar screen always knows which weeks it
            | is showing, and a server-invented fortnight would be a different
            | fortnight from the one on the grid.
            |
            | `branch_id` is a query parameter, the desk convention. It narrows
            | an organisation-wide book to one production site and nothing more
            | — unlike on the queue it names no clock, because a calendar's days
            | are dates the customer asked for rather than instants.
            |
            */
            Route::middleware('permission:order.view_organisation')->group(function (): void {
                Route::get('/order-desk/calendar', OrderDeskCalendarController::class)
                    ->middleware('permission:subscription.view_organisation')
                    ->name('catalogue.order-desk.calendar');
                // The calendar's plan meals for one day, by subscriber and dish:
                // the same two codes, for the same union of two books.
                Route::get('/order-desk/plan-meals', OrderDeskPlanMealsController::class)
                    ->middleware('permission:subscription.view_organisation')
                    ->name('catalogue.order-desk.plan-meals');
            });

            /*
            |--------------------------------------------------------------
            | What to buy for it (C5)
            |--------------------------------------------------------------
            |
            | The desk family's third read, and the only one whose controllers
            | live in another module. The URL is a desk URL because a buyer
            | looks for it beside the calendar; the code is in Inventory
            | because that is where the arithmetic and the shelves are, and
            | because it could not be anywhere else — the registry edge runs
            | Inventory → Orders, so an orders-module forecast reaching in for
            | `MealExplosion` would close the cycle the architecture test
            | rejects. `RequirementForecast` states the whole argument.
            |
            | `inventory.view_organisation`, not an order code: the response is
            | quantities on shelves, and a desk agent who may not see the
            | stock room has no business with a buy list. Not
            | `inventory.view_costs_organisation` either — there is no money
            | anywhere in it, deliberately.
            |
            | **`branch_id` breaks the desk convention on purpose, and only on
            | the list.** Every other endpoint in this family takes it as an
            | optional narrowing because an organisation-wide agent selects no
            | branch. Half of this response is `available`, and there is no
            | honest organisation-wide value for that — summing three shelves
            | would tell a buyer they have flour while the kitchen that needs
            | it has none — so the list requires it and refuses `422` without.
            | The badge beside it does not: a hub tile that errored because
            | nobody had chosen a branch would be an error where there is no
            | mistake, so it answers `shortfall_count: null` and the surface
            | renders nothing rather than a zero it did not earn.
            |
            */
            Route::middleware('permission:inventory.view_organisation')->group(function (): void {
                Route::get('/order-desk/requirements', OrderDeskRequirementsController::class)
                    ->name('catalogue.order-desk.requirements');
                Route::get('/order-desk/requirements/shortfall-count', OrderDeskShortfallCountController::class)
                    ->name('catalogue.order-desk.requirements.shortfall-count');
                Route::get('/order-desk/requirements/weekly-check', OrderDeskWeeklyCheckController::class)
                    ->name('catalogue.order-desk.requirements.weekly-check');
            });

            /*
            |--------------------------------------------------------------
            | Who can take the run (C4)
            |--------------------------------------------------------------
            |
            | The picker behind `POST /delivery/jobs/{job}/assign`. That
            | endpoint takes a `driver_user_id` and refuses anybody who is not
            | an **active** member of this organisation; this is where a
            | dispatcher legitimately obtains one, and the two apply the same
            | predicate to the same table so that a list cannot offer somebody
            | the assign endpoint would then refuse.
            |
            | It lists **every** active member, and that is not an oversight.
            | The Driver role names a job and opens nothing — the driver's
            | own run-sheet routes (`/driver/jobs`, further up this file) narrow
            | by `driver_user_id` rather than by a permission code, because
            | *a driver is staff of the kitchen whose jobs these are* —
            | and narrowing to it here would mean a kitchen could not hand
            | tonight's late delivery to the chef who offered to drop it off on
            | the way home. The endpoint answers a question of fact, who works
            | here; the picker is where a kitchen's operating judgement lives.
            |
            | Names are why it exists at all. `organisation_memberships` carries
            | a `user_id` and nothing a human reads, `users` deliberately
            | carries no name, and the invitations surface serves email
            | addresses — so without this a dispatcher would be picking a driver
            | out of a column of addresses.
            |
            | `order.manage_organisation`, the same code the assign endpoint
            | carries and the same audience. A separate code for reading the
            | list of candidates would be an authority nobody could usefully
            | hold on its own.
            |
            */
            Route::middleware('permission:order.manage_organisation')->group(function (): void {
                Route::get('/order-desk/drivers', OrderDeskDriverIndexController::class)
                    ->name('catalogue.order-desk.drivers.index');

                /*
                | **The till-shift mitigation.** The desk takes cash and this
                | platform has no shift table — nothing opens a drawer with a
                | float, nothing closes it against a count. That gap was accepted
                | knowingly when `order_payment_receipts` landed, on the
                | condition that the money at least be attributable: a manager
                | must be able to ask "what did each agent take yesterday?".
                | This is that answer and deliberately not more; a real drawer
                | reconciliation is a later table, and when it lands this reads
                | from the same ledger rather than being replaced by it.
                |
                | The drivers endpoint's code, and the same seat. This is a
                | statement about *people* — who took how much — which is a
                | different disclosure from the order book, and
                | `order.view_organisation` is held by everybody who works a
                | queue. A new code was considered and rejected: an authority to
                | read the day's cash that could be held without the authority to
                | move an order is not a seat anybody occupies.
                */
                Route::get('/order-desk/cash-report', OrderDeskCashReportController::class)
                    ->name('catalogue.order-desk.cash-report');

                // The kitchen home's Today card: the day's sales, cash, late
                // orders and cancellations, on the cash report's local day.
                Route::get('/order-desk/today', OrderDeskTodayController::class)
                    ->name('catalogue.order-desk.today');
            });

            // Cash coming back from the road. The cashier counts it; a short
            // hand-in is a manager's to accept.
            Route::middleware('permission:order.settle_cash_organisation')->group(function (): void {
                Route::get('/order-desk/settlements', [OrderDeskSettlementController::class, 'index'])
                    ->name('catalogue.order-desk.settlements.index');
                Route::post('/order-desk/settlements', [OrderDeskSettlementController::class, 'store'])
                    ->middleware('idempotency')
                    ->name('catalogue.order-desk.settlements.store');
                Route::get('/order-desk/closes', [OrderDeskCloseController::class, 'index'])
                    ->name('catalogue.order-desk.closes.index');
                Route::post('/order-desk/closes', [OrderDeskCloseController::class, 'store'])
                    ->middleware('idempotency')
                    ->name('catalogue.order-desk.closes.store');
            });

            Route::post('/order-desk/closes/{close}/sign-off', [OrderDeskCloseController::class, 'signOff'])
                ->middleware('permission:order.supervise_organisation')
                ->whereUuid('close')
                ->name('catalogue.order-desk.closes.sign-off');

            Route::post('/order-desk/settlements/{settlement}/sign-off', [OrderDeskSettlementController::class, 'signOff'])
                ->middleware('permission:order.supervise_organisation')
                ->whereUuid('settlement')
                ->name('catalogue.order-desk.settlements.sign-off');

            /*
            |--------------------------------------------------------------
            | The people on the other end of the telephone (C2)
            |--------------------------------------------------------------
            |
            | Two authorities, deliberately not one, and the split is the
            | reason the search sits behind the *reading* code.
            |
            | Searching reads back the **name and telephone number of people
            | who never spoke to you**, one query at a time — which is
            | exactly the disclosure `order.view_customer_contact_
            | organisation` was minted for, and the same pair the queue row
            | carries behind the same code. A search that revealed more than
            | the queue would make the queue's gating pointless.
            |
            | Creating is the other code. `customer.create_on_behalf_
            | organisation` writes down a member of the public who is not at
            | a keyboard, and the account it opens outlives the sale; a
            | kitchen may reasonably want an agent who can take an order for
            | somebody already on file without being able to add people to
            | the file. The address endpoint is behind the creation code
            | rather than the reading one for the plainest of reasons: it
            | writes a street somebody lives on.
            |
            | **What scopes them is the application, not the database.** A
            | `customer_accounts` row carries no organisation — the same
            | person orders from four kitchens with one account — and the
            | row-level-security policy admits every ownerless row, which is
            | every staff-provisioned one, to every kitchen session. The rule
            | is `DeskCustomerDirectory`'s: an order with this kitchen, or
            | provisioned by somebody holding an active membership of it.
            | Migration 2026_08_16_003006 states the concession rather than
            | implying otherwise.
            |
            | `idempotency` on the customer create and **not** on the address.
            | Nothing in the schema would notice a second identical
            | customer — the `b2c` unique index is partial on `user_id` and a
            | staff-provisioned row has none — so a double tap is two legal
            | people and no row says which was the mistake. A double-tapped
            | address is a visible duplicate on the screen the agent is
            | already looking at, and `POST /me/addresses` carries no key
            | either.
            |
            */
            Route::middleware('permission:order.view_customer_contact_organisation')->group(function (): void {
                Route::get('/order-desk/customers', OrderDeskCustomerIndexController::class)
                    ->name('catalogue.order-desk.customers.index');

                // What the chosen customer declared, read for the order being
                // taken: audited, codes and severities only.
                Route::get('/order-desk/customers/{account}/allergies', OrderDeskCustomerAllergyController::class)
                    ->name('catalogue.order-desk.customers.allergies');

                // The kitchen's customer book: a read-only reference list and
                // record, wider than the desk search (see the controllers).
                Route::get('/customers', KitchenCustomerIndexController::class)
                    ->name('catalogue.customers.index');
                Route::get('/customers/{account}', KitchenCustomerShowController::class)
                    ->name('catalogue.customers.show');
            });

            Route::middleware('permission:customer.create_on_behalf_organisation')->group(function (): void {
                Route::post('/order-desk/customers', OrderDeskCustomerStoreController::class)
                    ->middleware('idempotency')
                    ->name('catalogue.order-desk.customers.store');

                Route::post('/order-desk/customers/{account}/addresses', OrderDeskCustomerAddressStoreController::class)
                    ->name('catalogue.order-desk.customers.addresses.store');

                // The areas that address may be in: only the ones this
                // kitchen's own map delivers to, so a refusal is not the
                // first thing an agent learns about a place.
                Route::get('/order-desk/delivery-areas', OrderDeskDeliveryAreaIndexController::class)
                    ->name('catalogue.order-desk.delivery-areas.index');

                // Correcting a misheard name or a mistyped number, instead of
                // writing the same person down a second time.
                Route::patch('/order-desk/customers/{account}', OrderDeskCustomerUpdateController::class)
                    ->name('catalogue.order-desk.customers.update');
            });

            /*
            |--------------------------------------------------------------
            | The forward book of standing arrangements (S1)
            |--------------------------------------------------------------
            |
            | **The endpoint that makes one-day-ahead generation affordable.**
            | §4 generates a single delivery ahead so the order book stays
            | truthful, and the obvious objection is that a kitchen then cannot
            | see next week. It sees next week here: `ScheduleProjection` lays
            | the delivery rows that exist over the weekday patterns of every
            | active subscription, bounded by each one's remaining balance.
            | Nothing on that path writes anything, which is the whole
            | guarantee — a projection that materialised rows would be the
            | phantom orders the design exists to avoid, and would have to be
            | un-materialised on every skip, pause and cancellation.
            |
            | **A sixth permission domain gets its first endpoint.**
            | `subscription.view_organisation` has been in the registry since
            | the foundation as a proposal with nothing behind it; K1.6 and C1
            | both declined to spend it. It is not `order.view_organisation`: a
            | subscription is a standing commercial arrangement carrying a
            | captured price, and reading today's order list is not by itself a
            | reason to see who is committed to what and for how long. It is not
            | `plan.manage_organisation` either — that is the authority to
            | *design* plans, and a production planner needs to read the
            | schedule without being able to change what the kitchen sells.
            | Granted to the kitchen manager and the commercial manager.
            |
            | Organisation-scoped, not branch-scoped, exactly as the order book
            | is: a manager with an organisation-wide membership selects no
            | branch, and an endpoint reading `X-Branch-Id` would show them
            | nothing until they picked one. `branch_id` is a query filter — a
            | narrowing of a view the caller already has.
            |
            | Read-only, and structurally so. There is no writer here and there
            | will not be one: what a *customer* does to a subscription is the
            | `/me/subscriptions` family, against their own ownership.
            |
            */
            Route::middleware('permission:subscription.view_organisation')->group(function (): void {
                Route::get('/subscription-schedule', KitchenSubscriptionScheduleController::class)
                    ->name('catalogue.subscription-schedule.index');
            });
        });

        /*
        |------------------------------------------------------------------
        | Kitchen operating data (K1.7)
        |------------------------------------------------------------------
        |
        | The one family in the kitchen programme that is **branch-scoped**.
        | Opening hours are a fact about a place, so `branch.context` is
        | required rather than optional here, and the branch comes from
        | `X-Branch-Id` — never from the body, which would be a second and
        | unvalidated way to name a branch. The middleware permits an absent
        | header (an organisation-wide membership may select no branch), so the
        | service refuses that case explicitly with
        | `400 context.branch_required` rather than guessing.
        |
        | The permissions are the **foundation `branch.*` pair**, not a new
        | code. When a branch is open is a fact about the branch, and
        | `branch.view_current` / `branch.manage_current` already exist for
        | exactly that subject — a branch manager who can open and close a
        | branch can plainly state when it trades. K1.7 adds
        | `branch.manage_current` to the kitchen-manager template, which
        | previously held only the read.
        |
        | No `If-Match`: the week is replaced whole in one transaction, so
        | there is no half-week for a validator to protect and the rows carry
        | no `lock_version`.
        |
        */
        Route::middleware(['org.context', 'branch.context'])->prefix('/kitchen')->group(function (): void {
            Route::get('/branch-operating', BranchOperatingShowController::class)
                ->middleware('permission:branch.view_current')
                ->name('kitchen.branch-operating.show');

            Route::put('/branch-operating', BranchOperatingReplaceController::class)
                ->middleware('permission:branch.manage_current')
                ->name('kitchen.branch-operating.replace');

            // The dates a branch is shut on top of its week, and a new branch.
            Route::get('/branch-closures', [BranchClosureController::class, 'index'])
                ->middleware('permission:branch.view_current')
                ->name('kitchen.branch-closures.index');
            Route::post('/branch-closures', [BranchClosureController::class, 'store'])
                ->middleware('permission:branch.manage_current')
                ->name('kitchen.branch-closures.store');
            Route::delete('/branch-closures/{closure}', [BranchClosureController::class, 'destroy'])
                ->whereUuid('closure')
                ->middleware('permission:branch.manage_current')
                ->name('kitchen.branch-closures.destroy');
            Route::get('/setup', [KitchenSetupController::class, 'show'])
                ->middleware('permission:branch.view_current')
                ->name('kitchen.setup.show');
            Route::post('/setup/go-live', [KitchenSetupController::class, 'goLive'])
                ->middleware('permission:organisation.update_current')
                ->name('kitchen.setup.go-live');
            Route::post('/branches', BranchStoreController::class)
                ->middleware('permission:branch.manage_current')
                ->name('kitchen.branches.store');
        });

        /*
        |------------------------------------------------------------------
        | Platform reference governance (K1.1)
        |------------------------------------------------------------------
        |
        | Two gates, not one. `platform.context` asserts the selected
        | organisation is the platform operator; `permission` asserts the
        | member holds the platform code. A tenant that somehow acquired the
        | permission still cannot reach these routes, because the
        | organisation type is not something a tenant can grant itself.
        |
        | There is no DELETE: allergen classes are deactivated, never
        | removed (master plan v2 §4.6).
        |
        */
        Route::middleware(['org.context', 'platform.context', 'permission:reference.manage_platform'])
            ->prefix('/reference')
            ->group(function (): void {
                Route::post('/allergen-classes', AllergenClassStoreController::class)->name('reference.allergen-classes.store');
                Route::patch('/allergen-classes/{code}', AllergenClassUpdateController::class)->name('reference.allergen-classes.update');
                Route::post('/allergen-classes/{code}/deactivate', AllergenClassDeactivateController::class)->name('reference.allergen-classes.deactivate');
            });

        /*
        |--------------------------------------------------------------------------
        | B2B applications — the applicant's own surface (B1)
        |--------------------------------------------------------------------------
        |
        | Middleware: auth:sanctum + db.context + device.touch + verified.
        | **No permission code, and none is missing.** An applicant is not a member
        | of anything — the whole point of this journey is that they have no
        | organisation — so there is nothing for an organisation-scoped permission
        | to be scoped to, and no platform authority they could plausibly hold.
        | What stands in for authorisation is *ownership*: `applicant_user_id` is
        | stamped at creation and `ApplicationService` checks it on every write.
        |
        | A non-owner gets **404**, never 403, and that is deliberate rather than
        | sloppy: telling a stranger "that application exists but is not yours"
        | turns an identifier into a probe for which companies have applied.
        |
        | No `org.context` anywhere in this block. `b2b_applications` is the one
        | business table in the platform that is not tenant-scoped, because it
        | exists so that a tenant may.
        |
        | `precondition` guards the three writes that move state — the section
        | PATCH, submit and withdraw. The set-replace endpoints carry no `If-Match`:
        | each set is replaced whole in one transaction, so there is no half-list
        | for a validator to protect, and the rows carry no `lock_version` of their
        | own because a per-row validator would let two editors replace different
        | halves of one roster.
        |
        | Submit and withdraw are POST sub-resource actions, never a `PATCH status`
        | (master plan v2 §4.15).
        |
        */
        Route::prefix('/b2b')->group(function (): void {
            Route::post('/applications', B2bApplicationStoreController::class)
                ->name('b2b.applications.store');

            Route::get('/applications', B2bApplicationIndexController::class)
                ->name('b2b.applications.index');

            Route::get('/applications/{application}', B2bApplicationShowController::class)
                ->name('b2b.applications.show');

            // The section is in the path rather than the body, so the server can
            // refuse a payload that wandered outside the step the client said it was
            // saving. A key the section does not own is refused — never ignored — and
            // the refusal names the section that does own it.
            Route::patch('/applications/{application}/sections/{section}', B2bApplicationSectionUpdateController::class)
                ->middleware('precondition')
                ->name('b2b.applications.sections.update');

            // Set-replace. `{"contacts": []}` and `{"locations": []}` are the payloads
            // that express a deletion, which a merge-shaped PATCH cannot.
            Route::put('/applications/{application}/contacts', B2bApplicationContactReplaceController::class)
                ->name('b2b.applications.contacts.replace');

            Route::put('/applications/{application}/locations', B2bApplicationLocationReplaceController::class)
                ->name('b2b.applications.locations.replace');

            // The one multipart endpoint in the family. Base64 in a JSON body would
            // inflate every upload by a third and put ten megabytes through the
            // request pipeline as a PHP value rather than as a file on disk.
            Route::post('/applications/{application}/documents', KycDocumentStoreController::class)
                ->name('b2b.applications.documents.store');

            Route::get('/applications/{application}/documents', KycDocumentIndexController::class)
                ->name('b2b.applications.documents.index');

            // Answers with a signed URL *in the envelope*, never a 302. A redirect
            // would put an expiring credential into browser history, the referrer
            // chain and every proxy log on the way to the bucket. `?purpose=` is
            // required and is written onto the access audit event.
            Route::get('/applications/{application}/documents/{document}/download', KycDocumentDownloadController::class)
                ->name('b2b.applications.documents.download');

            Route::post('/applications/{application}/submit', B2bApplicationSubmitController::class)
                ->middleware('precondition')
                ->name('b2b.applications.submit');

            Route::post('/applications/{application}/withdraw', B2bApplicationWithdrawController::class)
                ->middleware('precondition')
                ->name('b2b.applications.withdraw');

            /*
            |----------------------------------------------------------------------
            | Agreements and the signatory's passcode
            |----------------------------------------------------------------------
            |
            | Same middleware as the rest of the applicant surface. Two things are
            | worth reading before the routes.
            |
            | **Signing requires a passcode the named signatory spent themselves.**
            | The challenge endpoint records the application's `signatory_email` as
            | an application-owned contact point — evidence of who was named — and
            | then refuses unless the authenticated caller holds that same address
            | as one of their own contacts. Failing that is 403
            | `b2b.signatory_required`: an office manager who can reach the mailbox
            | is not the person the company bound itself through.
            |
            | **No `precondition` on `/sign`.** `AgreementService::sign()` refuses on
            | the agreement's *state* — only `pending_signature` may be signed — which
            | is a stronger guarantee than "only if nobody edited it since you
            | looked", and an active agreement is immutable anyway.
            |
            */
            Route::get('/applications/{application}/agreements', B2bAgreementIndexController::class)
                ->name('b2b.applications.agreements.index');

            Route::get('/applications/{application}/agreements/{agreement}', B2bAgreementShowController::class)
                ->name('b2b.applications.agreements.show');

            Route::post('/applications/{application}/agreements/{agreement}/signature-challenges', B2bAgreementSignatureChallengeController::class)
                ->name('b2b.applications.agreements.signature-challenges.store');

            Route::post('/applications/{application}/agreements/{agreement}/sign', B2bAgreementSignController::class)
                ->name('b2b.applications.agreements.sign');
        });

        /*
        |--------------------------------------------------------------------------
        | B2B platform review (B1)
        |--------------------------------------------------------------------------
        |
        | Middleware: auth:sanctum + db.context + device.touch + verified +
        | org.context + platform.context + permission, plus `precondition` or
        | `idempotency` where noted.
        |
        | Two gates, not one — the same shape K1.1 used for reference governance.
        | `platform.context` asserts the selected organisation *is* the platform
        | operator; `permission` asserts the member holds the code. A tenant that
        | somehow acquired the permission still cannot reach these routes, because
        | an organisation type is not something a tenant can grant itself.
        |
        | **Four codes rather than one**, because reviewing a B2B application is a
        | workflow with genuinely separable authorities and a single `b2b.manage`
        | would have made the separation unexpressible:
        |
        |   * `b2b_application.view_platform`      — read the queue and one file.
        |   * `b2b_application.review_platform`    — claim one, ask for more.
        |   * `b2b_application.decide_platform`    — approve or decline.
        |   * `b2b_application.provision_platform` — turn an approval into a tenant.
        |
        | `kyc_document.view_platform` is deliberately narrower than the application
        | read: a KYC pack is identity documents belonging to a named person, and
        | being able to work a queue is not by itself a reason to open one.
        |
        | `precondition` guards every state move, and on the claim it is what makes
        | the claim exclusive: two reviewers who both opened the queue hold the same
        | validator, and the second write loses with a 409 naming the current state.
        |
        | Provisioning takes `idempotency` **and** refuses a missing `Idempotency-Key`
        | in the controller, because the middleware only enforces semantics when a
        | key is present — which is the right default everywhere else and the wrong
        | one for a command that creates an organisation, a trading account and a
        | set of invitations. No `precondition`: there is no lost update to prevent,
        | and a validator would only stop a reviewer who had re-read the file in
        | another tab.
        |
        */
        Route::middleware(['org.context', 'platform.context'])->prefix('/platform/b2b')->group(function (): void {
            Route::middleware('permission:b2b_application.view_platform')->group(function (): void {
                // Oldest first, unlike every other list in the platform: this is a
                // queue, and the fair order to work applications in is the order they
                // arrived. Drafts are excluded unless `status=draft` asks for them —
                // a half-typed form nobody has sent is not a reviewer's business.
                Route::get('/applications', PlatformB2bApplicationIndexController::class)
                    ->name('platform.b2b.applications.index');

                Route::get('/applications/{application}', PlatformB2bApplicationShowController::class)
                    ->name('platform.b2b.applications.show');
            });

            Route::middleware('permission:b2b_application.review_platform')->group(function (): void {
                Route::post('/applications/{application}/claim', PlatformB2bApplicationClaimController::class)
                    ->middleware('precondition')
                    ->name('platform.b2b.applications.claim');

                // Hands editing rights back for *named sections only*, while the
                // application keeps its place in the queue. Naming no sections means
                // "we need documents, not answers".
                Route::post('/applications/{application}/request-information', PlatformB2bApplicationRequestInformationController::class)
                    ->middleware('precondition')
                    ->name('platform.b2b.applications.request-information');
            });

            Route::middleware('permission:b2b_application.decide_platform')->group(function (): void {
                Route::post('/applications/{application}/approve', PlatformB2bApplicationApproveController::class)
                    ->middleware('precondition')
                    ->name('platform.b2b.applications.approve');

                Route::post('/applications/{application}/decline', PlatformB2bApplicationDeclineController::class)
                    ->middleware('precondition')
                    ->name('platform.b2b.applications.decline');

                // The terms are the commercial half of the decision, so the
                // authority that approves is the one that writes them. The
                // applicant never sees a draft; `send` is what puts it in front
                // of them, and `revise` takes back one they have not signed.
                Route::post('/applications/{application}/agreements', PlatformB2bAgreementStoreController::class)
                    ->name('platform.b2b.agreements.store');

                Route::patch('/agreements/{agreement}', PlatformB2bAgreementUpdateController::class)
                    ->middleware('precondition')
                    ->name('platform.b2b.agreements.update');

                Route::post('/agreements/{agreement}/send', PlatformB2bAgreementSendController::class)
                    ->middleware('precondition')
                    ->name('platform.b2b.agreements.send');

                Route::post('/agreements/{agreement}/revise', PlatformB2bAgreementReviseController::class)
                    ->middleware('precondition')
                    ->name('platform.b2b.agreements.revise');

                // Every kitchen's negotiated lists, read across tenancy, for the
                // agreement editor's seller picker.
                Route::get('/seller-price-lists', PlatformSellerPriceListIndexController::class)
                    ->name('platform.b2b.seller-price-lists.index');
            });

            Route::middleware('permission:b2b_application.view_platform')->group(function (): void {
                Route::get('/applications/{application}/agreements', PlatformB2bAgreementIndexController::class)
                    ->name('platform.b2b.agreements.index');

                Route::get('/applications/{application}/invitations', PlatformB2bInvitationIndexController::class)
                    ->name('platform.b2b.invitations.index');
            });

            // A fresh link is access to the company, the same authority as
            // creating it.
            Route::post('/applications/{application}/invitations/{invitation}/resend', PlatformB2bInvitationResendController::class)
                ->middleware('permission:b2b_application.provision_platform')
                ->name('platform.b2b.invitations.resend');

            // The irreversible half. Separate from deciding because an approval can be
            // revisited and a provisioned tenant cannot be un-provisioned.
            Route::post('/applications/{application}/provision', PlatformB2bApplicationProvisionController::class)
                ->middleware(['permission:b2b_application.provision_platform', 'idempotency'])
                ->name('platform.b2b.applications.provision');

            Route::middleware('permission:kyc_document.view_platform')->group(function (): void {
                Route::get('/applications/{application}/documents/{document}/download', PlatformKycDocumentDownloadController::class)
                    ->name('platform.b2b.applications.documents.download');

                // Both codes stack. Deciding whether a passport scan is acceptable
                // needs the authority to look at it *and* the authority to work the
                // case; either alone is the wrong answer. Middleware groups compose,
                // so the inner declaration is an additional gate, not a replacement.
                Route::post('/documents/{document}/review', PlatformKycDocumentReviewController::class)
                    ->middleware('permission:b2b_application.review_platform')
                    ->name('platform.b2b.documents.review');
            });

            /*
            |----------------------------------------------------------------------
            | Offboarding — ending a corporate relationship (B2)
            |----------------------------------------------------------------------
            |
            | **Under `/platform/b2b`, not the applicant's `/b2b`.** The two gates
            | this block inherits — `platform.context` and a platform permission —
            | cannot exist in the applicant prefix, which has no organisation
            | context at all because an applicant is a member of nothing. Ending a
            | relationship is the other end of admitting one, and it lives beside
            | it.
            |
            | **Platform-driven, with no organisation-side variant.** A tenant does
            | not decide that its own trading relationship ends. An organisation
            | *request* to be offboarded is a real future need and is deferred
            | rather than approximated: it needs a state before `notice_served` and
            | a human decision at the platform, and an endpoint that let a company
            | put itself straight into `notice_served` would look like the same
            | thing while ending its own trading with nobody in the loop.
            |
            | **Nothing here cascades, and the route table is where that is
            | visible.** Nine states and eight separate commands: it would be
            | shorter to have sign-off revoke and archive in one transaction and it
            | would be wrong, because revocation ends people's access to a system
            | they use for work and the platform should have to be told to do it
            | rather than doing it as a side effect of a signature.
            |
            | **Three codes, not one.**
            |
            |   * `b2b_offboarding.manage_platform` — drive the wind-up. The
            |     operational job.
            |   * `b2b_offboarding.waive_settlement_platform` — stacked on the
            |     waiver alone. Letting a company stop owing money and leave anyway
            |     is a commercial concession, not an operational step; a waiver
            |     reachable by everybody who can click through the other eight steps
            |     would be the escape hatch quietly becoming the path.
            |   * `record_export.create_platform` — stacked on the two export
            |     routes. Taking a complete copy of everything a company gave the
            |     platform is a different act with a different risk, the same
            |     argument that makes `kyc_document.view_platform` narrower than
            |     reading an application.
            |
            | **`idempotency` on `revoke-access` and nowhere else.** It is the
            | irreversible step: everything before it can be cancelled, and from
            | there it cannot, because "cancelling" a revocation would mean silently
            | re-granting access somebody deliberately removed. `archive` is
            | deliberately *without* it — `archiving → archiving` is legal so a
            | partial purge is retried, and a replay guard would refuse the retry
            | that step is designed to accept.
            |
            | **No `precondition` anywhere.** The transitions are guarded by the
            | state machine, which is a stronger guarantee than "only if nobody
            | touched it since you looked": `signed_off → signed_off` is illegal
            | whatever validator a caller holds. The `ETag` is served so a client
            | can tell a stale render from a current one.
            |
            | Sign-off is **not** reachable by whoever is driving the wind-up.
            | `OffboardingService::signOff()` demands a consumed `b2b_signatory`
            | challenge belonging to the caller, and the challenge endpoint sends it
            | to the *agreement's* signatory. The permission is necessary and
            | nowhere near sufficient.
            |
            | There is no DELETE. `cancel` stamps a status and a reason, because why
            | a wind-up stopped is the question somebody asks when the company is
            | still trading eighteen months later.
            |
            */
            Route::middleware('permission:b2b_offboarding.manage_platform')->prefix('/offboardings')->group(function (): void {
                Route::post('/', OffboardingStoreController::class)
                    ->name('platform.b2b.offboardings.store');

                Route::get('/{offboarding}', OffboardingShowController::class)
                    ->name('platform.b2b.offboardings.show');

                Route::post('/{offboarding}/settlement-checks', OffboardingSettlementCheckController::class)
                    ->name('platform.b2b.offboardings.settlement-checks.store');

                Route::post('/{offboarding}/settlement-waiver', OffboardingSettlementWaiverController::class)
                    ->middleware('permission:b2b_offboarding.waive_settlement_platform')
                    ->name('platform.b2b.offboardings.settlement-waiver');

                Route::post('/{offboarding}/signoff-challenges', OffboardingSignoffChallengeController::class)
                    ->name('platform.b2b.offboardings.signoff-challenges.store');

                Route::post('/{offboarding}/signoff', OffboardingSignoffController::class)
                    ->name('platform.b2b.offboardings.signoff');

                Route::post('/{offboarding}/revoke-access', OffboardingRevokeAccessController::class)
                    ->middleware('idempotency')
                    ->name('platform.b2b.offboardings.revoke-access');

                Route::post('/{offboarding}/archive', OffboardingArchiveController::class)
                    ->name('platform.b2b.offboardings.archive');

                Route::post('/{offboarding}/cancel', OffboardingCancelController::class)
                    ->name('platform.b2b.offboardings.cancel');

                Route::middleware('permission:record_export.create_platform')->group(function (): void {
                    Route::post('/{offboarding}/exports', RecordExportStoreController::class)
                        ->name('platform.b2b.offboardings.exports.store');

                    // One endpoint for the status and the download; `?purpose=`
                    // is what separates them. Without it this is a read of the
                    // manifest; with it, a fifteen-minute signed URL is minted
                    // *in the envelope* — never a 302, which would put an
                    // expiring credential into browser history, the referrer
                    // chain and every proxy log on the way to the bucket — and
                    // the access is audited as a Confidential read with the
                    // stated reason.
                    Route::get('/{offboarding}/exports/{export}', RecordExportShowController::class)
                        ->name('platform.b2b.offboardings.exports.show');
                });
            });
        });

        /*
        |--------------------------------------------------------------------------
        | Closure opened on a customer's behalf (J2)
        |--------------------------------------------------------------------------
        |
        | Middleware: auth:sanctum + db.context + device.touch + verified +
        | org.context + platform.context + permission:customer_account.close_platform.
        |
        | **The one endpoint on the platform that starts the deletion of a named
        | person's data**, so it takes the two-gate shape K1.1 and B1 use rather
        | than a permission alone: `platform.context` asserts the selected
        | organisation *is* the platform operator, and a tenant that somehow
        | acquired the code still cannot reach it, because an organisation type is
        | not something a tenant can grant itself.
        |
        | **There is no platform `verify` route, and there never will be.**
        | `ClosureService::verify()` refuses when the caller is the support actor;
        | the passcode goes to the *customer's* verified destination and is entered
        | by the customer. Support may open a closure and may never finish one,
        | because staff who could do both would be staff who can erase anybody —
        | the customer's inbox is the second factor and the only one they have.
        |
        | Keyed on the customer account rather than the user: an agent is looking at
        | an account, and an endpoint taking a `users` identifier would make "which
        | person is this login" a lookup against a table they have no other reason
        | to read. `b2c` only — a corporate account belongs to the company and is
        | B2's to offboard.
        |
        */
        Route::middleware(['org.context', 'platform.context', 'permission:customer_account.close_platform'])
            ->post('/platform/customer-accounts/{account}/closure-requests', PlatformClosureRequestStoreController::class)
            ->name('platform.customer-accounts.closure-requests.store');

        /*
        |--------------------------------------------------------------------------
        | Organisation invitations (B1)
        |--------------------------------------------------------------------------
        |
        | Middleware: auth:sanctum + db.context + device.touch + verified +
        | org.context + permission. No `platform.context`: inviting a colleague is a
        | tenant's own business.
        |
        | The `{organisation}` in the path is checked against the organisation
        | `org.context` validated a membership against, and a mismatch is **404** —
        | "no such organisation, as far as you are concerned" rather than a hint
        | that another tenant exists.
        |
        | **The token never appears in a response body or a log.** `issue()` returns
        | the plaintext once, for the mail; only its SHA-256 reaches the database.
        | That is what makes a database read, a backup and a replica all useless for
        | accepting an invitation — and it is why re-inviting issues a new token and
        | revokes the old rather than resending the original.
        |
        | RLS NOTE — recorded here because it is a decision, not an omission.
        | `organisation_invitations` carries **no PostgreSQL policy**. The accept
        | path resolves a row by hashed token *before* the acceptor is a member of
        | anything, so an org-match policy would fail closed on exactly the request
        | the table exists to serve; and publishing the token hash into a session
        | variable so a policy could match on it would be strictly worse than the
        | token itself — it would put the credential onto the database connection,
        | visible to every statement on it, to protect a row whose only secret is
        | that credential. Isolation is the token plus the `organisation_id`
        | predicate the locator and the list controller apply.
        |
        | DELETE stamps `revoked_at`; nothing is removed. Who was invited and who
        | withdrew it is exactly the trail an access review reads.
        |
        | `branch.context` resolves (never requires) a branch, so a branch-bound
        | administrator passes `PermissionChecker`'s branch-scope step and then
        | manages invitations to their own branch only.
        |
        */
        Route::middleware(['org.context', 'branch.context'])->prefix('/organisations/{organisation}')->group(function (): void {
            Route::post('/invitations', OrganisationInvitationStoreController::class)
                ->middleware('permission:membership.invite_organisation')
                ->name('organisations.invitations.store');

            Route::get('/invitations', OrganisationInvitationIndexController::class)
                ->middleware('permission:membership.view_organisation')
                ->name('organisations.invitations.index');

            // The same authority as ending a membership: withdrawing an offer somebody
            // has not yet accepted and removing somebody who has are the same decision
            // taken at two moments.
            Route::delete('/invitations/{invitation}', OrganisationInvitationRevokeController::class)
                ->middleware('permission:membership.end_organisation')
                ->name('organisations.invitations.revoke');
        });

        /*
        |--------------------------------------------------------------------------
        | Access administration — roles, memberships and staff (AA1)
        |--------------------------------------------------------------------------
        |
        | The other half of the screen the invitation block above serves. That one
        | offers somebody a place; this one says what a place *is* — which roles a
        | kitchen has defined, what each one may reach, who holds which, and how a
        | person comes to have a login at all. They are adjacent here because they
        | are adjacent in the product: one console, two tabs.
        |
        | Middleware: auth:sanctum + db.context + device.touch + verified +
        | org.context + permission. The `{organisation}` in the path is checked
        | against the organisation `org.context` validated a membership against,
        | and a mismatch is **404** — "no such organisation, as far as you are
        | concerned", the same answer and the same reason as next door.
        |
        | **`branch.context` resolves, it never requires.** A membership's
        | `branch_id` is data these endpoints *write* — it is how a kitchen says
        | "this person works the airport branch". The middleware is here so that a
        | branch-bound administrator passes `PermissionChecker`'s branch-scope step
        | (without it, the context branch is null and they are refused
        | everywhere); `AccessAdministrationLocator` then confines them to their
        | own branch's people and keeps role definitions, which every branch
        | shares, with whole-kitchen administrators.
        |
        | **No `org.trading`, anywhere in this block, and that is deliberate.**
        | A suspended kitchen may not sell: `org.trading` guards every catalogue
        | and publication write for exactly that reason. It must still be able to
        | take somebody's access away. A suspension is often the moment a kitchen
        | most needs to remove a login, and a gate that switched this console off
        | precisely then would be the one control that stops working when it is
        | needed.
        |
        | Reads are gated on `role.view_organisation` and
        | `membership.view_organisation`; writes on `role.manage_organisation`,
        | `membership.update_organisation`, `membership.end_organisation` and
        | `user.manage_organisation`. Every one of those codes has been registered
        | since the foundation and granted to `organisation_owner` since P0; AA1 is
        | the phase that gives them endpoints, which is why the registry needed no
        | new code for any of this.
        |
        | `GET /permissions` is gated on `role.view_organisation` rather than a
        | code of its own: reading the vocabulary a role is written in is reading
        | roles, and a `permission.view_organisation` nobody could hold separately
        | would be bookkeeping. It serves organisation codes only — the registry is
        | split so that no organisation role can acquire a platform code, and a
        | catalogue that offered one would be a form with a trap in it.
        |
        */
        Route::middleware(['org.context', 'branch.context'])->prefix('/organisations/{organisation}')->group(function (): void {
            Route::middleware('permission:role.view_organisation')->group(function (): void {
                Route::get('/permissions', PermissionCatalogueIndexController::class)
                    ->name('organisations.permissions.index');

                Route::get('/roles', OrganisationRoleIndexController::class)
                    ->name('organisations.roles.index');

                // `visibleRole`, not `ownRole`: a platform template has to be
                // readable, because Copy is the only supported way for a kitchen
                // to change what one of them means inside its own walls.
                Route::get('/roles/{role}', OrganisationRoleShowController::class)
                    ->name('organisations.roles.show');
            });

            /*
             * Role writes.
             *
             * No `idempotency` on the create, unlike the platform console's:
             * a role has a natural key, and
             * `roles_organisation_id_code_unique NULLS NOT DISTINCT` already
             * turns a replayed create into a `resource.conflict` naming the
             * field. Idempotency here would be machinery for a race the
             * database settles with a better message.
             *
             * `precondition` on both writes, and it is not optional on this
             * resource. Two administrators editing one role — one removing
             * `order.manage_organisation` while the other adds a cost code — is
             * the ordinary case on a console two people share, and
             * last-write-wins would silently restore a permission somebody
             * believes they revoked. DELETE carries it for the sharper version
             * of the same problem: somebody may have granted the role to a new
             * starter since the list was read.
             *
             * A platform template answers **404** here rather than 403 — from
             * the writing side there is no role at that identifier belonging to
             * you — and `RolePolicy` plus the `roles` RLS policy refuse it
             * twice more behind that.
             */
            Route::middleware('permission:role.manage_organisation')->group(function (): void {
                Route::post('/roles', OrganisationRoleStoreController::class)
                    ->name('organisations.roles.store');

                Route::patch('/roles/{role}', OrganisationRoleUpdateController::class)
                    ->middleware('precondition')
                    ->name('organisations.roles.update');

                Route::delete('/roles/{role}', OrganisationRoleDeleteController::class)
                    ->middleware('precondition')
                    ->name('organisations.roles.destroy');
            });

            Route::middleware('permission:membership.view_organisation')->group(function (): void {
                Route::get('/memberships', OrganisationMembershipIndexController::class)
                    ->name('organisations.memberships.index');

                Route::get('/memberships/{membership}', OrganisationMembershipShowController::class)
                    ->name('organisations.memberships.show');
            });

            /*
             * Membership writes.
             *
             * **Lifecycle is verbs, never `PATCH {status}`.** One call taking a
             * string would let a console ship a dropdown in which `ended` — the
             * one irreversible act — sits beside three reversible ones, and
             * would need a state machine in a validator to stop it. `PATCH`
             * carries branch scope alone, because where somebody works is an
             * ordinary attribute that moves both ways.
             *
             * Role assignment is gated on `role.manage_organisation`, not
             * `membership.update_organisation`, because that code's own
             * description reads "roles **and role assignments**". Changing
             * where somebody works and changing what they may do are different
             * authorities, and a kitchen may reasonably grant the first alone.
             *
             * `precondition` everywhere, reading `organisation_memberships.
             * lock_version`, which has existed since the foundation. Two
             * administrators on one console is the ordinary case, and one
             * reactivating while the other suspends is a coin flip that
             * last-write-wins would settle silently — on the question of
             * whether somebody may sign in.
             *
             * Ending a membership shares `membership.end_organisation` with
             * revoking an invitation next door: withdrawing an offer somebody
             * has not yet accepted and removing somebody who has are the same
             * decision taken at two moments.
             */
            Route::middleware(['permission:membership.update_organisation', 'precondition'])->group(function (): void {
                Route::patch('/memberships/{membership}', OrganisationMembershipScopeUpdateController::class)
                    ->name('organisations.memberships.update');

                Route::post('/memberships/{membership}/suspend', OrganisationMembershipSuspendController::class)
                    ->name('organisations.memberships.suspend');

                Route::post('/memberships/{membership}/reactivate', OrganisationMembershipReactivateController::class)
                    ->name('organisations.memberships.reactivate');
            });

            Route::post('/memberships/{membership}/end', OrganisationMembershipEndController::class)
                ->middleware(['permission:membership.end_organisation', 'precondition'])
                ->name('organisations.memberships.end');

            Route::put('/memberships/{membership}/roles', MembershipRoleReplaceController::class)
                ->middleware(['permission:role.manage_organisation', 'precondition'])
                ->name('organisations.memberships.roles.replace');

            /*
             * Opening an account for somebody who cannot open one themselves.
             *
             * The invitation flow's sibling, not its replacement: a colleague
             * with a mailbox should still be invited, because they choose a
             * password nobody else ever knows. This is for the kitchen hand who
             * has no mailbox, and whose alternative is no account at all.
             *
             * **Two authorities, stacked.** The route gate is
             * `user.manage_organisation`; the controller additionally demands
             * `membership.invite_organisation`, because minting a login and
             * granting it a seat are two decisions and a kitchen may want
             * somebody who can do the second without the first. The shape
             * `PlatformKycDocumentReviewController` uses.
             *
             * `idempotency`, unlike the role create. A role has a natural key
             * and a person does not, and an administrator who does not know
             * whether a password was issued must either create a second account
             * or leave somebody unable to sign in — both discovered by whoever
             * is standing at the counter.
             *
             * `step-up`, joining device revocation and the primary-contact
             * change as the third act of its kind on this platform: a hijacked
             * session minting itself a second, permanently-privileged account
             * is exactly what password re-confirmation exists for.
             *
             * The initial password is in the response **once**, on the
             * `InvitationService::issue()` model — never stored readable, never
             * audited, never in a log. `users.must_change_password` is what
             * makes that defensible.
             */
            Route::post('/staff', StaffAccountStoreController::class)
                ->middleware(['permission:user.manage_organisation', 'idempotency', 'step-up'])
                ->name('organisations.staff.store');
        });

        /*
        |--------------------------------------------------------------------------
        | Accepting an invitation (B1)
        |--------------------------------------------------------------------------
        |
        | Middleware: auth:sanctum + db.context + device.touch + verified. **No
        | `org.context`, and that absence is the entire point** — the acceptor is
        | not a member of anything yet, so requiring an organisation context would
        | mean requiring the membership this request exists to create. They must be
        | signed in, so acceptance is attributable, and email-verified, so the
        | identity is reachable.
        |
        | Every failure — wrong token, expired, revoked, already accepted — is the
        | same 404 with the same message. Distinguishing them would tell somebody
        | holding a guessed token that they guessed right.
        |
        | B1 acceptance was a **shell**: the row was marked accepted and the
        | membership write was not performed. PA1 published
        | `InvitationMembershipGranter` and bound it in the platform administration
        | module, so acceptance now creates the membership and its role, and
        | `membership_created` reports what actually happened rather than a
        | permanent `false`. One thing did tighten: the signed-in user's own email
        | must be the address the invitation was sent to, which answers 403 — the
        | one failure here that cannot confirm a guessed token, because the caller
        | already holds a valid one.
        |
        */
        Route::post('/invitations/{token}/accept', InvitationAcceptController::class)
            ->name('invitations.accept');

        /*
        |------------------------------------------------------------------
        | Platform administration — kitchen tenants (PA1)
        |------------------------------------------------------------------
        |
        | Two gates, as everywhere else on `/platform`: `platform.context`
        | asserts the selected organisation is the platform operator, and
        | `permission` asserts the member holds the platform code. A tenant
        | that somehow acquired `organisation.manage_platform` still cannot
        | reach these routes, because organisation type is not something a
        | tenant can grant itself.
        |
        | **One code for the whole console**, unlike B1's four. A B2B
        | application is a case file several people work in turn, so reading
        | the queue, moving the file and settling it are separable
        | authorities. Tenant lifecycle is not a workflow: whoever may see the
        | list of kitchens is the same person trusted to create one and to
        | suspend one. Splitting it would produce a "viewer" role nobody would
        | ever be given.
        |
        | **Lifecycle is sub-resource actions, never `PATCH status`.** A PATCH
        | would accept `closed` from a console with no business offboarding
        | anybody, would need a state machine in a validator, and would make
        | suspend and reactivate the same request with a different string in
        | it. Both carry `precondition`: two operators sharing a console is the
        | ordinary case, and last-write-wins on "may this business trade" is
        | not a defensible way to settle it.
        |
        | Creating a kitchen carries `idempotency` for the reason provisioning
        | does — a tenant cannot be un-created, and a retry that produced a
        | second one would be discovered by whoever went looking for the first.
        |
        | Revoking an owner is `POST .../revoke`, not `DELETE`, because nothing
        | is deleted: the membership becomes `ended` and stays as the record
        | that this person was an owner. The **last** owner may be revoked —
        | the platform acts deliberately — and `remaining_owners` comes back so
        | the console can warn rather than the API refusing.
        |
        */
        Route::middleware(['org.context', 'platform.context', 'permission:organisation.manage_platform'])
            ->prefix('/platform/organisations/kitchens')
            ->group(function (): void {
                Route::get('/', PlatformKitchenIndexController::class)
                    ->name('platform.organisations.kitchens.index');

                Route::post('/', PlatformKitchenStoreController::class)
                    ->middleware('idempotency')
                    ->name('platform.organisations.kitchens.store');

                Route::get('/{organisation}', PlatformKitchenShowController::class)
                    ->name('platform.organisations.kitchens.show');

                Route::post('/{organisation}/suspend', PlatformKitchenSuspendController::class)
                    ->middleware('precondition')
                    ->name('platform.organisations.kitchens.suspend');

                Route::post('/{organisation}/reactivate', PlatformKitchenReactivateController::class)
                    ->middleware('precondition')
                    ->name('platform.organisations.kitchens.reactivate');

                Route::post('/{organisation}/rename', PlatformKitchenRenameController::class)
                    ->middleware('precondition')
                    ->name('platform.organisations.kitchens.rename');

                // Off the marketplace, still trading at the desk and with businesses.
                Route::post('/{organisation}/hide', PlatformKitchenHideController::class)
                    ->middleware('precondition')
                    ->name('platform.organisations.kitchens.hide');

                Route::post('/{organisation}/unhide', PlatformKitchenUnhideController::class)
                    ->middleware('precondition')
                    ->name('platform.organisations.kitchens.unhide');

                Route::post('/{organisation}/owners/invitations', PlatformKitchenOwnerInvitationController::class)
                    ->name('platform.organisations.kitchens.owners.invitations.store');

                Route::post('/{organisation}/owners/{membership}/revoke', PlatformKitchenOwnerRevokeController::class)
                    ->name('platform.organisations.kitchens.owners.revoke');
            });
    });
});

/*
|--------------------------------------------------------------------------
| Reading an invitation (PA1)
|--------------------------------------------------------------------------
|
| **Anonymous, and outside the authenticated group on purpose.** The mailed
| link lands somebody on a screen that has to render *before* it can ask them
| to sign in: "join Cedar Kitchen as an owner" is the reason to sign in, and
| putting `auth:sanctum` in front of it would be asking a person to
| authenticate into something nobody has told them the name of. The token is
| the capability, exactly as `X-Guest-Token` is for the guest family above.
|
| It reads and nothing else. The token is not consumed, no state moves, and
| acceptance keeps every gate it had — `POST /invitations/{token}/accept` is
| still signed-in, email-verified, and address-matched.
|
| `throttle:invitation-lookup` replaces the `api` group's limiter for this one
| route: twenty a minute per address rather than sixty, because this is the
| only anonymous read on the platform where a *wrong* answer is still an
| answer. Unknown tokens and purged ones share the same 404.
|
*/
Route::get('/invitations/{token}', InvitationShowController::class)
    ->middleware('throttle:invitation-lookup')
    ->name('invitations.show');

/*
|--------------------------------------------------------------------------
| Public reference data
|--------------------------------------------------------------------------
|
| Anonymous by design: an allergy filter that only works after sign-in is not
| an allergy filter. Rate limiting is the `api` group's (60/min, keyed by IP
| for an anonymous caller), applied by bootstrap/app.php's throttleApi().
|
| Served through the public projection — one server-localised name, chosen
| from Accept-Language, never both language columns (master plan v2 §4.8).
|
*/
Route::get('/reference/allergen-classes', PublicAllergenClassIndexController::class)
    ->name('reference.allergen-classes.index');

// Anonymous for the same reason (K1.4): a diet filter that only works after
// sign-in is not a diet filter. A classification is a preference, never a
// medical restriction — what a dish contains is the allergen list above.
Route::get('/reference/diet-classifications', PublicDietClassificationIndexController::class)
    ->name('reference.diet-classifications.index');

// Anonymous for a sharper version of the same reason (K1.7): J1's onboarding
// asks a customer for their delivery area *before* an account exists, so an
// address form that only works after sign-in cannot be part of sign-up.
//
// The one public list here that is **cursor-paginated**. Fourteen allergen
// classes and twelve diet classifications are constants; the gazetteer is 125
// rows for one country and grows with every market. `country_code` is required
// — area codes are unique within a country, not across the platform.
Route::get('/reference/delivery-areas', PublicDeliveryAreaIndexController::class)
    ->name('reference.delivery-areas.index');

// Anonymous because a customer's shop shows these and an `<img>` carries no
// token (BUG-14). Named by an unguessable id, cached as immutable.
Route::get('/media/photos/{photo}', RecordPhotoShowController::class)
    ->name('media.photos.show');

/*
|--------------------------------------------------------------------------
| Guest journey (G1)
|--------------------------------------------------------------------------
|
| Buying without an account, and asking to be forgotten afterwards.
|
| **Three credential regimes in one family, and the routing table is where they
| are visible.** Two routes are anonymous because they must be — a session has
| to be obtainable by somebody holding nothing, and an erasure request arrives
| from somebody with no account to sign into. Six carry `guest.session`, the
| capability-token counterpart to `auth:sanctum`: `X-Guest-Token` resolved into
| a live session, with one indistinguishable `401 guest.session_invalid` for
| unknown, expired, revoked and under-graded. One carries
| `guest.session:place_order`, the grade a proven contact point buys.
|
| The grade is a middleware parameter rather than a check inside the controller
| so that "this endpoint needs a verified contact" is readable beside the path.
| An order is a promise that somebody will be told when it is late, and a
| destination nobody proved is a promise made to a typo.
|
| **No `auth:sanctum`, no `db.context`, no `org.context` anywhere in this
| family.** A guest is a member of no organisation and holds no user, so there
| is no identity for the database session variables to carry and no membership
| for an organisation context to validate. `OrderPlacementService` runs the
| placement inside `SellerContext::during()`, which is where the seller's
| tenancy is established — by the service, from the cart, rather than by a
| header the caller chose.
|
| **`idempotency` runs after `guest.session`, and the order matters.**
| `EnforceIdempotency` keys a replay on the authenticated user or, failing that,
| on the guest customer account published by `guest.session`. Declared the other
| way round it would find neither and pass every guest checkout straight
| through, silently.
|
| `POST /guest/sessions` deliberately does **not** carry `idempotency`: a
| replayed session start would have to return the original plaintext token,
| which is not stored and cannot be reproduced. `POST /guest/convert` does not
| either — a repeated registration is refused by the unique email, which is a
| better answer than a replayed envelope claiming an account was made twice.
|
| Rate limiting is the `api` group's throttle (60/min per IP for an anonymous
| caller), tightened where a request costs something real: `guest-session` on
| opening a session, and `guest-passcode` (per IP and per destination) on the
| two routes that send a passcode (AppServiceProvider).
|
*/

// ANONYMOUS. The only response in the platform that carries a plaintext guest
// token, and the only place it will ever exist — the row stores a digest. The
// IP and User-Agent are hashed in the controller from what the connection
// carried; neither is accepted in the body, because a caller who can choose
// their own fingerprint does not have one.
Route::post('/guest/sessions', GuestSessionStoreController::class)
    ->middleware('throttle:guest-session')
    ->name('guest.sessions.store');

// `guest.session`. The session's own state, never the token. A dead token is
// answered by the middleware's 401, which is the useful answer: the client
// starts a new session rather than parsing a body that describes a session it
// may not use.
Route::get('/guest/session', GuestSessionShowController::class)
    ->middleware('guest.session')
    ->name('guest.session.show');

// `guest.session`. Issues the `guest_order` passcode against a destination the
// guest supplied. 202: a challenge is a message in flight, not a resource the
// caller may then read.
Route::post('/guest/contacts', GuestContactStoreController::class)
    ->middleware(['guest.session', 'throttle:guest-passcode'])
    ->name('guest.contacts.store');

// `guest.session`. The passcode comes back and the session is promoted to
// `place_order`. The challenge is resolved scoped to the session's own customer
// account — anything else is a 404, because "that challenge exists but is not
// yours" only ever helps somebody it should not help.
Route::post('/guest/contacts/verify', GuestContactVerifyController::class)
    ->middleware('guest.session')
    ->name('guest.contacts.verify');

// `guest.session:place_order` then `idempotency`, in that order. The same body,
// the same `OrderPlacementService` and the same refusals as the authenticated
// `POST /orders`; what differs is only which credential got the caller here.
// The cart and the address are loaded scoped to the session's account.
Route::post('/guest/orders', GuestOrderStoreController::class)
    ->middleware(['guest.session:place_order', 'idempotency'])
    ->name('guest.orders.store');

// `guest.session`. Scoped to the session's account; every miss is a 404. A
// signed-URL alternative is deferred to the phase that owns customer messaging
// — see the controller docblock for why a second credential with a longer life
// and no revocation story is not worth minting in advance of the surface that
// needs it.
Route::get('/guest/orders/{order}', GuestOrderShowController::class)
    ->middleware('guest.session')
    ->name('guest.orders.show');

// `guest.session`. Registration and conversion in one transaction: a registered
// user whose guest account never converted, or a guest account pointed at a
// user that was rolled back, are both states nobody can repair. Validation is
// delegated wholesale to `CreateNewUser` rather than restated in a form
// request. The guest token is revoked by the conversion and stops working with
// this response.
Route::post('/guest/convert', GuestConvertController::class)
    ->middleware('guest.session')
    ->name('guest.convert');

// ANONYMOUS, necessarily. Always 202, always the same body, whether or not the
// address is known: `GuestDeletionAcknowledgement` is built entirely from the
// submitted value and from configuration, and `GuestDeletionEnumerationTest`
// asserts that on the whole serialised result.
Route::post('/guest/deletion-requests', GuestDeletionRequestStoreController::class)
    ->middleware('throttle:guest-passcode')
    ->name('guest.deletion-requests.store');

// ANONYMOUS. Also always 202, with one indistinguishable refusal shape covering
// a wrong code, any code against an unknown address, an expired challenge and a
// locked-out contact. Enumeration resistance survives the second step or it was
// never there.
Route::post('/guest/deletion-requests/verify', GuestDeletionVerifyController::class)
    ->name('guest.deletion-requests.verify');

/*
|--------------------------------------------------------------------------
| Public marketplace (M1)
|--------------------------------------------------------------------------
|
| The consumer's read-only view of the catalogue: kitchens with their branches,
| delivery zones and operating weeks; published meals with their allergens,
| price and ordering calendar; published subscription plans.
|
| Anonymous, for the reason the public vocabularies above are: a marketplace a
| person has to sign in to browse is not a marketplace. Rate limiting is the
| `api` group's (60/min per IP for an anonymous caller).
|
| **Read-only, and structurally so.** There is no writer here and there will not
| be one: what a customer *does* — a cart, an order, a subscription — is C1 and
| S1, against their own tables and their own permissions. This family serves
| projections of rows other surfaces own.
|
| Every response goes through a PublicProjection presenter (master plan v2
| §4.8). No cost, margin, supplier, recipe line, cost snapshot, data-quality
| note, review reason or internal price-list identifier is representable in any
| shape these routes can return, and a Pest sweep asserts that across the whole
| anonymous surface with a seeded distinctive cost literal.
|
| `{kitchen}`, `{meal}` and `{plan}` accept an identifier or the row's own
| stable slug, the same convention the kitchen-admin routes use: a client that
| walked the list holds one, a human holding a link holds the other.
|
*/
Route::get('/marketplace/kitchens', PublicKitchenIndexController::class)
    ->name('marketplace.kitchens.index');
Route::get('/marketplace/kitchens/{kitchen}', PublicKitchenShowController::class)
    ->name('marketplace.kitchens.show');

Route::get('/marketplace/meals', PublicMealIndexController::class)
    ->name('marketplace.meals.index');
Route::get('/marketplace/meals/{meal}', PublicMealShowController::class)
    ->name('marketplace.meals.show');

// `meal-plans`, not `plans`: the consumer contract's path, and the one word that
// keeps a subscription plan distinguishable from a meal plan a dietitian writes
// (the planner's `/meal-plans` under an authenticated prefix is N1's, and the
// two never share a route because they never share a table).
Route::get('/marketplace/meal-plans', PublicMealPlanIndexController::class)
    ->name('marketplace.meal-plans.index');
Route::get('/marketplace/meal-plans/{plan}', PublicMealPlanShowController::class)
    ->name('marketplace.meal-plans.show');
