/**
 * `@healthy360/design-system` — the 23 Phase 1 components (plan §19,
 * `docs/architecture/05-universal-frontend.md` §7).
 *
 * Two standing rules, both enforced by tests in this package:
 *
 * 1. **Logical utilities only.** Direction-sensitive spacing, padding, borders and alignment are
 *    expressed as `ms`/`me`, `ps`/`pe`, `start`/`end`, `border-s`/`border-e`, `text-start`/
 *    `text-end`. Physical utilities and NativeWind's `rtl:`/`ltr:` variants are banned by the root
 *    ESLint config; inline React Native start/end style props do not re-mirror on a live web
 *    direction change (`docs/architecture/notes/nativewind-spike.md` §4).
 * 2. **Meaning is never carried by colour alone.** Every semantic tone pairs its colour with an
 *    icon or a pattern.
 */

export { cx } from './internal/class-names.ts';
export { describedBy, descriptionProps, slotId } from './internal/a11y.ts';
export type { DescriptionProps } from './internal/a11y.ts';

export { DENSITIES, DensityProvider, byDensity, useDensity } from './hooks/use-density.tsx';
export type { Density, DensityProviderProps } from './hooks/use-density.tsx';

export { useTheme } from './hooks/use-theme.ts';
export type { UseThemeResult } from './hooks/use-theme.ts';
export { BREAKPOINT_ORDER, useBreakpoint } from './hooks/use-breakpoint.ts';
export { useHydrated } from './hooks/use-hydrated.ts';
export { layoutScale } from './hooks/layout-scale.ts';
export {
    ContentWidthProvider,
    contentWidthFor,
    useContentWidth,
} from './hooks/use-content-width.tsx';
export type {
    ContentInset,
    ContentWidth,
    ContentWidthProviderProps,
} from './hooks/use-content-width.tsx';
export type { Breakpoint, UseBreakpointResult } from './hooks/use-breakpoint.ts';
export { useReducedMotion } from './hooks/use-reduced-motion.ts';
export { POINTER_KINDS, useIsCoarsePointer, usePointerKind } from './hooks/use-pointer.ts';
export type { PointerKind } from './hooks/use-pointer.ts';

export {
    DIRECTIONAL_ICON_NAMES,
    DRAWN_ICON_FALLBACKS,
    ICON_GLYPHS,
    ICON_SIZES,
    Icon,
    resolveIconGlyph,
} from './icons/icon.tsx';
export type {
    DirectionalIconName,
    DrawnIconName,
    IconGlyphName,
    IconName,
    IconProps,
    IconSize,
} from './icons/icon.tsx';

export {
    ADMIN_FONT_CLASS,
    densityFontClass,
    HEADING_LEVELS,
    Heading,
    TEXT_ALIGNMENTS,
    TEXT_TONES,
    TEXT_VARIANTS,
    TableCellTextContext,
    Text,
} from './primitives/text.tsx';
export type {
    HeadingLevel,
    HeadingProps,
    TableCellText,
    TextAlignment,
    TextProps,
    TextTone,
    TextVariant,
} from './primitives/text.tsx';

export { ALIGNMENTS, Inline, JUSTIFICATIONS, SPACE_STEPS, Stack } from './primitives/stack.tsx';
export type {
    Alignment,
    InlineProps,
    Justification,
    SpaceStep,
    StackProps,
} from './primitives/stack.tsx';

/**
 * Extensionless for the same reason `date-field` and `slider-field` are: Metro resolves
 * `grid.web.tsx` on the web and `grid.native.tsx` on iOS and Android, and the two are genuinely
 * different mechanisms — a CSS grid against a wrapping flex row with fixed-width children.
 * `grid-shared.ts` carries the geometry both halves agree on.
 */
export { FormGrid } from './primitives/grid';
export { GRID_TRACKS, HALF_TRACK_WIDTH } from './primitives/grid-shared.ts';
export type {
    GridColumnCount,
    GridProps,
    GridSpanProps,
    GridTrack,
} from './primitives/grid-shared.ts';
export {
    GRID_COLUMNS,
    GRID_GAP,
    RESPONSIVE_COLUMNS,
    fieldWidth,
    resolveSpan,
    spanWidth,
} from './primitives/grid-shared.ts';

export { SEPARATOR_ORIENTATIONS, Separator } from './primitives/separator.tsx';
export type { SeparatorOrientation, SeparatorProps } from './primitives/separator.tsx';

export { BUTTON_SIZES, BUTTON_VARIANTS, Button } from './actions/button.tsx';
export type { ButtonProps, ButtonSize, ButtonVariant } from './actions/button.tsx';
export { AddRow } from './actions/add-row.tsx';
export { IconButton } from './actions/icon-button.tsx';
export type { IconButtonProps } from './actions/icon-button.tsx';

export {
    FormField,
    NUMBER_FIELD_MAX_WIDTH,
    NUMBER_MAX_LENGTH,
    REQUIRED_MARK,
} from './forms/form-field.tsx';
export type { FieldControlProps, FormFieldProps } from './forms/form-field.tsx';
export {
    INPUT_SIZES,
    TextInputField,
    inputControlClass,
    inputControlClassName,
    inputFrameClassName,
    withLeadingZero,
} from './forms/text-input.tsx';
export type { InputSize, TextInputFieldProps } from './forms/text-input.tsx';
export { FormSection, SectionLook, useSectionLook } from './forms/form-section.tsx';
export type { FormSectionProps } from './forms/form-section.tsx';
export {
    FormIssueScope,
    useFieldSummarised,
    useSummariseFields,
} from './forms/form-issue-scope.tsx';
export type { FormIssueScopeProps } from './forms/form-issue-scope.tsx';
export { FORM_ISSUE_TONES, FormIssueBanner } from './forms/form-issue-banner.tsx';
export type {
    FormIssueBannerProps,
    FormIssueItem,
    FormIssueTone,
} from './forms/form-issue-banner.tsx';
export {
    ISSUE_TONES,
    IssueTrayProvider,
    useIssueTrayContext,
    useIssueTrayController,
} from './issues/issue-tray-context.tsx';
export type {
    BlockedPress,
    IssueTone,
    IssueTrayController,
    IssueTraySummary,
} from './issues/issue-tray-context.tsx';
export { IssueTrayFrame } from './issues/issue-tray.tsx';
export { IssueAnchor, IssueUnanchored, useInlineIssues } from './issues/issue-anchor.tsx';
export { IssueRevealScope, useIssueGroup } from './issues/issue-group.tsx';
export type { RegisteredIssues } from './issues/issue-group.tsx';
export type {
    IssueAction,
    IssueCardItem,
    IssueGroup,
    IssueNotes,
    IssuePassedItem,
    IssueTrayContent,
    IssueTrayFrameProps,
} from './issues/issue-tray.tsx';
export { IssueTrayButton } from './issues/issue-tray-button.tsx';
export { SPOTLIGHT_DURATION_MS, spotlightElement } from './issues/spotlight.ts';
export { FormNavigation } from './forms/form-navigation.tsx';
export type { FormNavigationProps } from './forms/form-navigation.tsx';
export { SearchInput } from './forms/search-input.tsx';
export type { SearchInputProps } from './forms/search-input.tsx';
export { QuantityInput, parseQuantity } from './forms/quantity-input.tsx';
export type { QuantityInputProps } from './forms/quantity-input.tsx';
export { PriceInput } from './forms/price-input.tsx';
export type { PriceInputMode, PriceInputProps } from './forms/price-input.tsx';
export { hoverTextProps } from './internal/truncation-hover.ts';
export { PasswordInput } from './forms/password-input.tsx';
export type { PasswordInputProps } from './forms/password-input.tsx';
export { OtpInput, normaliseOtpDigits } from './forms/otp-input.tsx';
export type { OtpInputProps } from './forms/otp-input.tsx';
export {
    FILE_UPLOAD_MAX_BYTES,
    FILE_UPLOAD_MIME_TYPES,
    FILE_UPLOAD_REJECTIONS,
    FileUploadField,
} from './forms/file-upload-field.tsx';
export type {
    FileUploadFieldProps,
    FileUploadRejection,
    PickedFile,
} from './forms/file-upload-field.tsx';
export { Checkbox } from './forms/checkbox.tsx';
export { ChoiceChips } from './forms/choice-chips.tsx';
export type { ChoiceChip } from './forms/choice-chips.tsx';
export { ChoiceRow, initialsOf } from './forms/choice-row.tsx';

export { Switch } from './forms/switch.tsx';
export type { SwitchProps } from './forms/switch.tsx';
export type { CheckboxProps } from './forms/checkbox.tsx';
export { MultiSelect } from './forms/multi-select.tsx';
export type { MultiSelectOption, MultiSelectProps } from './forms/multi-select.tsx';
export { Select } from './forms/select';
export { SEARCH_THRESHOLD } from './forms/select-shared.ts';
export { AreaLookScope, useAreaLook } from './hooks/area-look.tsx';
export type { AreaLook } from './hooks/area-look.tsx';
export type { SelectOption, SelectProps } from './forms/select-shared.ts';
export { NumberStepper, clampToStep } from './forms/number-stepper.tsx';
export type { NumberStepperProps } from './forms/number-stepper.tsx';
export { RangeFilter, isInvertedRange } from './forms/range-filter.tsx';
export type { RangeFilterProps, RangeValue } from './forms/range-filter.tsx';
/**
 * Extensionless for the same reason `DateField` is: Metro resolves `slider-field.web.tsx` on the
 * web and `slider-field.native.tsx` on iOS and Android, and the two are deliberately different
 * controls — a real `<input type="range">` against a `NumberStepper`. `slider-field-shared.ts`
 * carries the props and the reasoning.
 */
export { SliderField } from './forms/slider-field';
export type { SliderFieldProps, SliderDirection } from './forms/slider-field';
/**
 * Extensionless on purpose — this is the one import in the package that Metro must resolve per
 * platform (`date-field.web.tsx` / `date-field.native.tsx`). Everything both halves share is
 * exported from `date-field-shared.ts`, which is platform-neutral.
 */
export { DateField } from './forms/date-field';
export type { DateFieldProps } from './forms/date-field';
export {
    daysInMonth,
    isIsoDate,
    isoFromParts,
    monthNames,
    partsFromIso,
    yearRange,
} from './forms/date-field-shared.ts';
export type { DateParts } from './forms/date-field-shared.ts';
/** Extensionless for the same reason `DateField` is — see `forms/picker-field.tsx`. */
export { PickerField } from './forms/picker-field';
export type { PickerFieldProps } from './forms/picker-field';
export { PICKER_FORMAT, PICKER_KINDS, PICKER_WIDTH } from './forms/picker-field-shared.ts';
export type { PickerKind } from './forms/picker-field-shared.ts';
export { DatePicker } from './forms/date-picker.tsx';
export type { DatePickerProps } from './forms/date-picker.tsx';
export { TIME_FIELD_WIDTH, TimeField } from './forms/time-field.tsx';
export type { TimeFieldProps } from './forms/time-field.tsx';
export { parseTypedTime } from './forms/time-field-shared.ts';

export { CARD_PADDINGS, CARD_TONES, Card } from './content/card.tsx';
export type { CardPadding, CardProps, CardTone } from './content/card.tsx';
export { BrowseCard } from './content/browse-card.tsx';
export type { BrowseCardFacts, BrowseCardProps } from './content/browse-card.tsx';
export { CardGrid, CardGridItem } from './content/card-grid.tsx';
export type { CardGridProps } from './content/card-grid.tsx';
export { PageHeader } from './content/page-header.tsx';
export type { PageHeaderProps } from './content/page-header.tsx';
export { DerivedChipPanel } from './content/derived-chip-panel.tsx';
export type { DerivedChipPanelProps } from './content/derived-chip-panel.tsx';
export { ListSummaryCards, SUMMARY_CARD_TONES } from './content/list-summary-cards.tsx';
export type {
    ListSummaryCardsProps,
    SummaryCard,
    SummaryCardTone,
} from './content/list-summary-cards.tsx';
export { ListItem } from './content/list-item.tsx';
export type { ListItemProps } from './content/list-item.tsx';
export {
    DATA_LIST_HEAD_TEXT_CLASS,
    DataList,
    UNDROPPABLE_PRIORITY,
    dataListColumnAlign,
    fitColumns,
    growWeights,
    spreadColumns,
} from './content/data-list.tsx';
export type { DataListColumn, DataListProps, DataListRowTone } from './content/data-list.tsx';
export { RECORD_STATUSES, STATUS_TONE, StatusBadge } from './content/status-badge.tsx';
export type { RecordStatus, StatusBadgeProps } from './content/status-badge.tsx';
export {
    BADGE_SIZES,
    BADGE_TONES,
    BADGE_VARIANTS,
    Badge,
    NUTRITION_LEVELS,
} from './content/badge.tsx';
export type {
    BadgeProps,
    BadgeSize,
    BadgeTone,
    BadgeVariant,
    NutritionLevel,
} from './content/badge.tsx';
export { CHIP_TONES, Chip, FilterChip } from './content/chip.tsx';
export type { ChipProps, ChipTone, FilterChipProps } from './content/chip.tsx';
export { TAG_TONES, Tag, TagRow } from './content/tag.tsx';
export type { TagProps, TagRowItem, TagRowProps, TagTone } from './content/tag.tsx';
export { CALLOUT_ROLES, CALLOUT_TONES, Callout } from './content/callout.tsx';
export { ASSIST_BAR_TONES, AssistBar } from './content/assist-bar.tsx';
export type { AssistBarChip, AssistBarProps, AssistBarTone } from './content/assist-bar.tsx';
export { MatchCard } from './content/match-card.tsx';
export type { MatchCardProps } from './content/match-card.tsx';
export { ResultRow } from './content/result-row.tsx';
export type { ResultRowProps } from './content/result-row.tsx';
export { BarcodeGlyph, barcodeBars } from './content/barcode-glyph.tsx';
export type { BarcodeGlyphProps } from './content/barcode-glyph.tsx';
export { ProductCard } from './content/product-card.tsx';
export type {
    ProductCardGroup,
    ProductCardGroupTone,
    ProductCardProps,
} from './content/product-card.tsx';
export { BarcodeCard } from './content/barcode-card.tsx';
export type { BarcodeCardProps } from './content/barcode-card.tsx';
export type { CalloutProps, CalloutRole, CalloutTone } from './content/callout.tsx';
export { Accordion } from './content/accordion.tsx';
export type { AccordionItem, AccordionProps } from './content/accordion.tsx';
export {
    AVATAR_SIZES,
    Avatar,
    IMAGE_PLACEHOLDER_ASPECTS,
    ImagePlaceholder,
    initialsFrom,
    seedHash,
} from './content/avatar.tsx';
export type {
    AvatarProps,
    AvatarSize,
    ImagePlaceholderAspect,
    ImagePlaceholderProps,
} from './content/avatar.tsx';

export { SegmentedControl, TABS_VARIANTS, Tabs } from './navigation/tabs.tsx';
export { StatusSteps } from './navigation/status-steps.tsx';
export { StepNav } from './navigation/step-nav.tsx';
export type { StepNavProps } from './navigation/step-nav.tsx';
export type { StatusStep, StatusStepState, StatusStepsProps } from './navigation/status-steps.tsx';
export type { SegmentedControlProps, TabItem, TabsProps, TabsVariant } from './navigation/tabs.tsx';
export { Stepper } from './navigation/stepper.tsx';
export { StepProgress } from './navigation/step-progress.tsx';
export type { StepProgressItem, StepProgressProps } from './navigation/step-progress.tsx';
export { useFormSteps } from './navigation/use-form-steps.ts';
export type { FormSteps, FormStepsOptions } from './navigation/use-form-steps.ts';
export type { StepperProps } from './navigation/stepper.tsx';
export { BREADCRUMB_TONES, Breadcrumbs } from './navigation/breadcrumbs.tsx';
export type {
    BreadcrumbItem,
    BreadcrumbTone,
    BreadcrumbsProps,
} from './navigation/breadcrumbs.tsx';
export { Pagination, paginationSlots } from './navigation/pagination.tsx';
export type { PaginationProps } from './navigation/pagination.tsx';

export { DataTable } from './data/data-table.tsx';
export type { DataTableProps } from './data/data-table.tsx';
export { DATA_TABLE_ROW_ICONS, DataTableItem } from './data/data-table-item.tsx';
export type { DataTableItemProps } from './data/data-table-item.tsx';
export {
    DATA_TABLE_COLUMN_ROLES,
    DATA_TABLE_PRIORITY,
    columnFloor,
    columnForRole,
    missingLast,
} from './data/data-table-columns.ts';
export type {
    DataTableColumn,
    DataTableColumnRole,
    DataTableThumbnailShape,
} from './data/data-table-columns.ts';
export { DataTableBody } from './data/data-table-body.tsx';
export type { DataTableBodyProps, DataTableBodyState } from './data/data-table-body.tsx';
export { TABLE_PAGE_SIZE, TablePager } from './data/table-pager.tsx';
export type { TablePagerProps } from './data/table-pager.tsx';
export { useTablePort } from './data/table-port.ts';
export type { TablePort } from './data/table-port.ts';
export { FigureChips, LensBar, LensFigureCell } from './data/lens-bar.tsx';
export type {
    FigureChipsProps,
    LensBarProps,
    LensFigure,
    LensMixPart,
    LensTone,
    LensToken,
} from './data/lens-bar.tsx';
export { PeriodScope, periodOf, periodWindows } from './forms/period-scope.tsx';
export type { Period, PeriodUnit, PeriodWindow } from './forms/period-scope.tsx';
export { RecordCards, columnFigures } from './data/record-cards.tsx';
export type { RecordCard, RecordCardFigure, RecordCardsProps } from './data/record-cards.tsx';
export { LayoutSwitch } from './data/layout-switch.tsx';
export type { LayoutSwitchProps, ListLayout } from './data/layout-switch.tsx';
export { ROW_ACTIONS_WIDTH, RowMenu } from './data/row-menu.tsx';
export {
    ColumnPicker,
    MAX_VISIBLE_COLUMNS,
    WithColumnPicker,
    forgetColumnChoice,
    rememberColumnChoice,
    useColumnVisibility,
} from './data/column-picker.tsx';
export type {
    ColumnPickerOption,
    ColumnPickerProps,
    ColumnVisibility,
    ColumnVisibilityOptions,
} from './data/column-picker.tsx';
export { ColumnHeader } from './data/column-header.tsx';
export type { ColumnHeaderProps } from './data/column-header.tsx';
export {
    compareAmount,
    compareDisplayed,
    compareNumber,
    compareText,
    leadingNumber,
    useColumnControls,
} from './data/use-column-controls.tsx';
export type {
    ColumnComparator,
    ColumnControl,
    ColumnControls,
    ColumnControlsOptions,
    ColumnFilter,
    ColumnFilterValue,
    ControlledColumn,
    ExternalSort,
    SortDirection,
} from './data/use-column-controls.tsx';
export { MENU_MAX_HEIGHT, PillTrigger } from './actions/pill-trigger.tsx';

export { Table } from './data/table.tsx';
export type {
    TableColumn,
    TableProps,
    TableRowAction,
    TableRowSize,
    TableRowTone,
    TableSortDirection,
} from './data/table.tsx';
export { CalendarGrid } from './data/calendar-grid.tsx';
export type {
    CalendarCell,
    CalendarDay,
    CalendarGridProps,
    CalendarSlot,
} from './data/calendar-grid.tsx';
export { MeterBar, PROGRESS_RING_SIZES, ProgressRing } from './data/progress.tsx';
export type { MeterBarProps, ProgressRingProps, ProgressRingSize } from './data/progress.tsx';
export { RATING_SIZES, RATING_VARIANTS, Rating } from './data/rating.tsx';
export type { RatingProps, RatingSize, RatingVariant } from './data/rating.tsx';

export { SPINNER_SIZES, Spinner } from './status/spinner.tsx';
export type { SpinnerProps, SpinnerSize } from './status/spinner.tsx';
export { SKELETON_VARIANTS, Skeleton } from './status/skeleton.tsx';
export type { SkeletonProps, SkeletonVariant } from './status/skeleton.tsx';
export {
    CardGridSkeleton,
    FormSkeleton,
    RecordSkeleton,
    StatTilesSkeleton,
    TableSkeleton,
} from './status/skeleton-layouts.tsx';
export type {
    CardGridSkeletonProps,
    FormSkeletonProps,
    RecordSkeletonProps,
    StatTilesSkeletonProps,
    TableSkeletonProps,
} from './status/skeleton-layouts.tsx';
export { EMPTY_STATE_VARIANTS, EmptyState } from './status/empty-state.tsx';
export type { EmptyStateProps, EmptyStateVariant } from './status/empty-state.tsx';
export { ErrorState, FAILURE_MESSAGE_KEYS } from './status/error-state.tsx';
export type { ErrorStateProps } from './status/error-state.tsx';
export { CONNECTIVITY_STATES, OfflineIndicator } from './status/offline-indicator.tsx';
export type { ConnectivityState, OfflineIndicatorProps } from './status/offline-indicator.tsx';

export {
    ANCHOR_ALIGNS,
    GRID_CONTENT_ATTR,
    anchoredPanelClass,
    resolveFlip,
} from './overlays/anchored-surface.ts';
export type { AnchorAlign, FlipInput } from './overlays/anchored-surface.ts';
/**
 * Extensionless so Metro picks the platform half: on the web the panel is portalled onto `body`
 * (above every RN-Web `z-index: 0` view and every scroll port), on native it stays in place.
 */
export { AnchoredLayer, PANEL_IS_LIFTED } from './overlays/anchored-layer';
export type { AnchoredLayerProps } from './overlays/anchored-layer';
export {
    CommandPalette,
    commandShortcutLabel,
    filterCommandItems,
    useCommandShortcut,
} from './overlays/command-palette.tsx';
export type { CommandPaletteItem, CommandPaletteProps } from './overlays/command-palette.tsx';
export { Dropdown } from './overlays/dropdown.tsx';
export type {
    DropdownProps,
    DropdownRenderState,
    DropdownTriggerProps,
} from './overlays/dropdown.tsx';
export { Menu } from './overlays/menu.tsx';
export type { MenuItem, MenuProps, MenuSection } from './overlays/menu.tsx';
export { Dialog } from './overlays/dialog.tsx';
export type { DialogProps, DialogSize } from './overlays/dialog.tsx';
export { Notice } from './overlays/notice.tsx';
export type { NoticeAction, NoticeProps, NoticeTone } from './overlays/notice.tsx';
export {
    InRecordPopup,
    RECORD_POPUP_SPLIT_MIN,
    RECORD_SPLIT_MIN,
    useRecordSplit,
} from './content/record-split.ts';
export {
    RecordFigures,
    RecordSheetHead,
    SheetCard,
    SheetColumns,
    SheetFacts,
    SheetTagRows,
    SheetText,
} from './content/record-sheet.tsx';
export type {
    RecordSheetHeadProps,
    SheetCardProps,
    SheetChanged,
    SheetChip,
    SheetFact,
    SheetFigure,
    SheetTagRow,
} from './content/record-sheet.tsx';
export { RecordTile, RecordTileRow, TileEmpty, TileFacts } from './content/record-tiles.tsx';
export type {
    RecordTileProps,
    RecordTileRowProps,
    RecordTileTone,
    TileFact,
} from './content/record-tiles.tsx';
export { RecordSummaryAside } from './content/record-summary-aside.tsx';
export type {
    RecordSummaryAsideProps,
    RecordSummaryListItem,
    RecordSummaryRow,
} from './content/record-summary-aside.tsx';
export {
    RecordPopupField,
    RecordPopupSection,
    RecordPopupWindow,
} from './overlays/record-popup-window.tsx';
export type {
    RecordPopupAction,
    RecordPopupFact,
    RecordPopupNav,
    RecordPopupWindowProps,
} from './overlays/record-popup-window.tsx';
export { RecordWindowFieldGrid } from './overlays/record-window.tsx';
export type { RecordWindowField } from './overlays/record-window.tsx';
export { DRAWER_PLACEMENTS, Drawer } from './overlays/drawer.tsx';
export type { DrawerPlacement, DrawerProps } from './overlays/drawer.tsx';
export { ACTION_TONES, ActionSheet } from './overlays/action-sheet.tsx';
export type { ActionSheetAction, ActionSheetProps, ActionTone } from './overlays/action-sheet.tsx';
export { InfoTip } from './overlays/info-tip.tsx';
export { BilingualField } from './forms/bilingual-field.tsx';
export type { BilingualDirection, BilingualFieldProps } from './forms/bilingual-field.tsx';
export { UnsavedMark } from './status/unsaved-mark.tsx';
export { AiMark } from './status/ai-mark.tsx';
export { InlineChecksButton } from './forms/checks-button.tsx';
export { FailureToast } from './overlays/failure-toast.tsx';
export { ConflictDialog, LeaveDialog } from './overlays/guard-dialogs.tsx';
export type { LeaveGuard } from './overlays/guard-dialogs.tsx';
export { UndoBar } from './status/undo-bar.tsx';
export type { UndoBarProps } from './status/undo-bar.tsx';
export type { InfoTipProps } from './overlays/info-tip.tsx';
export {
    POPOVER_ALIGNS,
    POPOVER_TRIGGER_VARIANTS,
    POPOVER_TRIGGERS,
    Popover,
} from './overlays/popover.tsx';
export type {
    PopoverAlign,
    PopoverProps,
    PopoverTrigger,
    PopoverTriggerVariant,
} from './overlays/popover.tsx';
export {
    DEFAULT_TOAST_DURATION_MS,
    TOAST_TONES,
    useToastInset,
    ToastLookScope,
    ToastProvider,
    useToast,
} from './overlays/toast.tsx';
export type {
    Toast,
    ToastAction,
    ToastApi,
    ToastLook,
    ToastOptions,
    ToastProviderProps,
    ToastTone,
} from './overlays/toast.tsx';

export { APP_SHELL_VARIANTS, AppShell } from './shell/app-shell.tsx';
export { RailAccount } from './shell/rail-account.tsx';
export type { RailAccountProps } from './shell/rail-account.tsx';
export { HideShellTopbar, ShellDock } from './shell/shell-dock.tsx';
export type { AppShellProps, AppShellVariant, NavigationItem } from './shell/app-shell.tsx';

export { MAX_STAGGERED_ITEMS, STAGGER_STEP_MS, useMotion } from './motion/use-motion.ts';
export type { MotionTokens } from './motion/use-motion.ts';
export { FadeIn } from './motion/fade-in.tsx';
export type { FadeInProps } from './motion/fade-in.tsx';
export { SLIDE_EDGES, SlideIn } from './motion/slide-in.tsx';
export type { SlideEdge, SlideInProps } from './motion/slide-in.tsx';
export { Collapse } from './motion/collapse.tsx';
export type { CollapseProps } from './motion/collapse.tsx';
export { Shimmer } from './motion/shimmer.tsx';
export type { ShimmerProps } from './motion/shimmer.tsx';
export { LoadingSweep } from './motion/loading-sweep.tsx';
export type { LoadingSweepProps } from './motion/loading-sweep.tsx';
export { useAnimatedNumber } from './motion/use-animated-number.ts';
export type { UseAnimatedNumberOptions } from './motion/use-animated-number.ts';
export { PageTransition } from './motion/page-transition.tsx';
export type { PageTransitionProps } from './motion/page-transition.tsx';
export { Cascade, CascadeItem } from './motion/cascade.tsx';
export type { CascadeItemProps, CascadeProps } from './motion/cascade.tsx';
