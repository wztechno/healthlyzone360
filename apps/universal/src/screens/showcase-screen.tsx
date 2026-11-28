import { apiFailure, rateLimitFailure, validationFailure } from '@healthy360/api-client';
import {
    Accordion,
    ActionSheet,
    AppShell,
    RailAccount,
    Avatar,
    Badge,
    BADGE_TONES,
    Breadcrumbs,
    Button,
    BUTTON_SIZES,
    BUTTON_VARIANTS,
    CalendarGrid,
    CardGridSkeleton,
    Callout,
    CALLOUT_TONES,
    Card,
    Cascade,
    CommandPalette,
    CARD_TONES,
    CARD_PADDINGS,
    Checkbox,
    Chip,
    Collapse,
    DataList,
    DateField,
    DatePickerButton,
    DerivedChipPanel,
    ListSummaryCards,
    PickerField,
    TimeField,
    RecordSkeleton,
    RecordWindow,
    RecordWindowFieldGrid,
    DensityProvider,
    Dialog,
    Drawer,
    Dropdown,
    EmptyState,
    ErrorState,
    FadeIn,
    FileUploadField,
    FilterChip,
    FormField,
    FormGrid,
    FormIssueBanner,
    FormNavigation,
    FormSection,
    FormSkeleton,
    Heading,
    Icon,
    DRAWN_ICON_FALLBACKS,
    ICON_GLYPHS,
    IconButton,
    ImagePlaceholder,
    Inline,
    INPUT_SIZES,
    ListItem,
    Menu,
    MeterBar,
    NumberStepper,
    NUTRITION_LEVELS,
    OfflineIndicator,
    OtpInput,
    PageTransition,
    Pagination,
    PasswordInput,
    InfoTip,
    Popover,
    ProgressRing,
    QuantityInput,
    RangeFilter,
    Rating,
    RECORD_STATUSES,
    SegmentedControl,
    Select,
    SearchInput,
    Separator,
    Skeleton,
    StatTilesSkeleton,
    TableSkeleton,
    SlideIn,
    SliderField,
    Spinner,
    Stack,
    StatusBadge,
    StepProgress,
    Stepper,
    Switch,
    Table,
    Tabs,
    TABS_VARIANTS,
    TAG_TONES,
    Tag,
    TagRow,
    Text,
    TEXT_ALIGNMENTS,
    TEXT_TONES,
    TEXT_VARIANTS,
    TextInputField,
    UNDROPPABLE_PRIORITY,
    useAnimatedNumber,
    useFormSteps,
    useToast,
} from '@healthy360/design-system';
import type {
    CommandPaletteItem,
    DataListColumn,
    IconName,
    RangeValue,
    RecordStatus,
    TableColumn,
} from '@healthy360/design-system';
import { palette, typefaces } from '@healthy360/design-tokens';
import { useLocale } from '@healthy360/i18n';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'nativewind';
import { Text as RNText, View } from 'react-native';
import type { ScrollView } from 'react-native';

import { EntityImage, MediaChip } from '../media/entity-image.tsx';
import type {
    PlacedOrder,
    PublishableStatus,
    RecipeAdminSummary,
    RecipeSoldAs,
} from '@healthy360/api-client/contracts';
import { AllergenCode, KitchenId, OrderId, RecipeId } from '@healthy360/domain-types';
import { MealReceipt } from '../features/commerce/order-receipt.tsx';
import { ReceiptPrinter } from '../features/commerce/receipt-printer.tsx';
import type {
    ReceiptFeedMotion,
    ReceiptPrinterStage,
} from '../features/commerce/receipt-printer.tsx';
import { BilingualField } from '../features/kitchen-admin/bilingual-field.tsx';
import { DerivedPanel } from '../features/kitchen-admin/catalogue/derived-panel.tsx';
import type { DerivedFigure } from '../features/kitchen-admin/catalogue/derived-panel.tsx';
import { CatalogueList } from '../features/kitchen-admin/catalogue/catalogue-list.tsx';
import { CatalogueListItem } from '../features/kitchen-admin/catalogue/catalogue-list-item.tsx';
import type { CatalogueColumn } from '../features/kitchen-admin/catalogue/catalogue-column-spec.ts';
import { CatalogueListBody } from '../features/kitchen-admin/catalogue/catalogue-list-body.tsx';
import { RecordPhoto } from '../features/kitchen-admin/catalogue/record-photo.tsx';
import { RowThumbnail } from '../features/kitchen-admin/catalogue/row-thumbnail.tsx';
import type { CatalogueListBodyState } from '../features/kitchen-admin/catalogue/catalogue-list-body.tsx';
import { CataloguePager } from '../features/kitchen-admin/catalogue/catalogue-pager.tsx';
import { CatalogueStatCards } from '../features/kitchen-admin/catalogue/catalogue-stat-cards.tsx';
import type { CatalogueStatCard } from '../features/kitchen-admin/catalogue/catalogue-stat-cards.tsx';
import { CatalogueToolbar } from '../features/kitchen-admin/catalogue/catalogue-toolbar.tsx';
import { CatalogueColumnHeader } from '../features/kitchen-admin/catalogue/catalogue-column-header.tsx';
import { RecipeCardGrid } from '../features/kitchen-admin/catalogue/recipe-card-grid.tsx';
import {
    ColumnPicker,
    useColumnVisibility,
} from '../features/kitchen-admin/catalogue/column-picker.tsx';
import { RecordViewPage } from '../features/kitchen-admin/catalogue/record-view-page.tsx';
import { GateRailCard } from '../features/kitchen-admin/gate-rail-card.tsx';
import { RecordSummaryAside } from '../features/kitchen-admin/record-summary-aside.tsx';
import { KitchenPageHeader } from '../features/kitchen-admin/kitchen-page-header.tsx';
import { KpiTile } from '../features/kitchen-admin/kpi-tile.tsx';
import { PackCard } from '../features/kitchen-admin/packs-prices-section.tsx';
import { ListToolbar } from '../features/kitchen-admin/list-toolbar.tsx';
import { ToolbarRow } from '../features/marketplace/toolbar-row.tsx';
import { AiBand, AiRailCard } from '../ui/ai-surface.tsx';
import { BrowseCard } from '../ui/browse-card.tsx';
import { BrowsePanel } from '../ui/browse-panel.tsx';
import { ListingHeader } from '../ui/listing-header.tsx';
import { PageHero } from '../ui/page-hero.tsx';
import { PillChip } from '../ui/pill-chip.tsx';
import { AccountSetupPanel, AccountSetupSteps } from '../features/account/account-setup-steps.tsx';

interface SectionProps {
    readonly id: string;
    readonly title: string;
    readonly children: React.ReactNode;
}

function Section({ id, title, children }: SectionProps) {
    return (
        <Card testID={`showcase-${id}`} padding="lg" tone="raised">
            <Heading level={2}>{title}</Heading>
            <Stack space="md">{children}</Stack>
        </Card>
    );
}

/**
 * The customer pages' `chip()` pill in its three readings. What to check: a lit pill changes fill
 * *and* stroke; the toggles each light on their own while the radios hold exactly one; the tab
 * shape; a disabled pill; and the delivery-window pill with no press at all.
 */
function PillChipDemo() {
    const [toggles, setToggles] = useState<readonly string[]>(['Vegan']);
    const [choice, setChoice] = useState('Delivery');

    return (
        <Stack space="sm">
            <Inline space="xs" wrap>
                {['Vegan', 'High protein', 'Under 30 min'].map((label) => {
                    const on = toggles.includes(label);
                    return (
                        <PillChip
                            key={label}
                            testID={`showcase-pill-chip-${label}`}
                            label={label}
                            selected={on}
                            onPress={() => {
                                setToggles(
                                    on
                                        ? toggles.filter((entry) => entry !== label)
                                        : [...toggles, label],
                                );
                            }}
                        />
                    );
                })}
                <PillChip
                    testID="showcase-pill-chip-disabled"
                    label="Halal"
                    disabled
                    onPress={() => undefined}
                />
            </Inline>
            <View role="radiogroup" aria-label="Order mode" className="flex-row gap-2">
                {['Delivery', 'Pickup'].map((label) => (
                    <PillChip
                        key={label}
                        testID={`showcase-pill-chip-radio-${label}`}
                        mode="radio"
                        shape="tab"
                        size="sm"
                        floor="coarse"
                        label={label}
                        selected={choice === label}
                        onPress={() => {
                            setChoice(label);
                        }}
                    />
                ))}
            </View>
            <Inline space="xs" wrap>
                <PillChip
                    testID="showcase-pill-chip-static"
                    size="sm"
                    label="11:30–13:00"
                    selected
                />
                <PillChip testID="showcase-pill-chip-static-off" size="sm" label="18:00–20:00" />
            </Inline>
        </Stack>
    );
}

interface NutrientRow {
    readonly key: string;
    readonly name: string;
    readonly amount: string;
    readonly target: string;
}

const NUTRIENT_ROWS: readonly NutrientRow[] = [
    { key: 'protein', name: 'Protein', amount: '96 g', target: '120 g' },
    { key: 'carbohydrate', name: 'Carbohydrate', amount: '210 g', target: '240 g' },
    { key: 'fibre', name: 'Fibre', amount: '22 g', target: '30 g' },
];

/**
 * The sortable table story sorts its own rows, because {@link Table} deliberately does not: it
 * reports the intent and the owner of the data decides what "sorted" means.
 */
const NUTRIENT_SORT_KEYS = ['name', 'amount', 'target'] as const;
type NutrientSortKey = (typeof NUTRIENT_SORT_KEYS)[number];

function isNutrientSortKey(value: string): value is NutrientSortKey {
    return (NUTRIENT_SORT_KEYS as readonly string[]).includes(value);
}

/** Rendered inside the motion section so the animated figure has something to travel towards. */
function AnimatedFigure({ value }: { readonly value: number }) {
    const shown = useAnimatedNumber(value);
    return (
        <Text testID="showcase-animated-number" variant="bodyStrong">
            {String(shown)}
        </Text>
    );
}

interface CatalogueRow {
    readonly key: string;
    readonly designation: string;
    readonly reference: string;
    readonly kind: string;
    readonly cost: string;
    readonly status: RecordStatus;
    readonly statusLabel: string;
    readonly updated: string;
}

/** The design's own four figures, so the panel's story is the panel's real content. */
const SHOWCASE_NUTRIENTS: readonly DerivedFigure[] = [
    { key: 'energy', label: 'Energy', value: '680', unit: 'kcal / 100 g' },
    { key: 'fat', label: 'Fat', value: '74.8', unit: 'g / 100 g' },
    { key: 'carbohydrate', label: 'Carbohydrate', value: '1.4', unit: 'g / 100 g' },
    { key: 'protein', label: 'Protein', value: '1.1', unit: 'g / 100 g' },
];

/** The four figures a Catalogue list opens with, in all four tones. Two are filters. */
const SHOWCASE_STAT_CARDS: readonly CatalogueStatCard[] = [
    {
        key: 'shown',
        label: 'Shown',
        value: '18',
        unit: 'of 306',
        caption: 'Filtered — clear',
        mark: 'list',
        tone: 'brand',
        onPress: () => undefined,
        accessibilityLabel: 'Clear every filter',
    },
    {
        key: 'draft',
        label: 'Draft',
        value: '2',
        unit: 'records',
        caption: 'not published yet',
        mark: 'fileDraft',
        tone: 'warning',
        onPress: () => undefined,
        accessibilityLabel: 'Show only draft records',
    },
    {
        key: 'missing',
        label: 'Missing Arabic',
        value: '3',
        unit: 'records',
        caption: 'blocked from publishing',
        mark: 'languages',
        tone: 'danger',
    },
    {
        key: 'uncosted',
        label: 'Uncosted',
        value: '0',
        unit: 'records',
        caption: 'no unit price on file',
        mark: 'coins',
    },
];

/** How long the arrival story holds its pending frame — long enough to look at, not to wait on. */
const ARRIVAL_HOLD_MS = 900;

const CATALOGUE_ROWS: readonly CatalogueRow[] = [
    {
        key: 'tahini',
        designation: 'Tahini paste',
        reference: 'ING-0142',
        kind: 'paste',
        cost: '4.5700',
        status: 'live',
        statusLabel: 'Live',
        updated: '3 Sep',
    },
    {
        key: 'zaatar',
        designation: 'Zaatar blend',
        reference: 'ING-0207',
        kind: 'spice',
        cost: '9.2400',
        status: 'draft',
        statusLabel: 'Draft',
        updated: '1 Sep',
    },
    {
        key: 'labneh',
        designation: 'Labneh',
        reference: 'ING-0088',
        kind: 'dairy',
        cost: '2.1050',
        status: 'review',
        statusLabel: 'Review',
        updated: '28 Aug',
    },
    // Longer than any column it can get: one line, an ellipsis, the whole name on hover.
    {
        key: 'pomegranate',
        designation:
            'Pomegranate molasses, cold-pressed, unsweetened — from the Beqaa co-operative, 5 L tin',
        reference: 'ING-0311',
        kind: 'condiment',
        cost: '11.8000',
        status: 'live',
        statusLabel: 'Live',
        updated: '27 Aug',
    },
];

const CATALOGUE_KINDS = ['paste', 'spice', 'dairy'] as const;

/**
 * The smallest spec that shows a row photograph: a title column naming it through `thumbnail`,
 * which `CatalogueList` draws at 20px in the title cell. The three ingredients are real records
 * with bundled photographs, so the block shows the shipped files rather than a pattern.
 */
const CATALOGUE_PHOTO_COLUMNS: readonly CatalogueColumn<CatalogueRow>[] = [
    {
        key: 'designation',
        label: 'Item',
        width: 200,
        priority: 100,
        role: 'title',
        value: (row) => row.designation,
        thumbnail: (row) => `ingredient-${row.key}`,
    },
    {
        key: 'reference',
        label: 'Reference',
        width: 110,
        priority: 70,
        role: 'meta',
        mono: true,
        value: (row) => row.reference,
    },
    {
        key: 'status',
        label: 'Status',
        width: 110,
        priority: 80,
        role: 'status',
        value: (row) => row.statusLabel,
        render: (row) => <StatusBadge status={row.status} label={row.statusLabel} />,
    },
];

/**
 * The recipe editor's five, with the counts the two line tabs carry.
 *
 * `count` is drawn on Production and Packaging and absent from the other three, which is the whole
 * of its contract: a tab whose content is a list says how long the list is, and a tab whose content
 * is a form has nothing to count. `0` still draws — an empty Packaging tab saying so is the point.
 */
const RECIPE_TABS = [
    {
        value: 'description',
        label: 'Description',
        // Drawn by the `steps` variant only; the other two ignore it.
        issues: { count: 1, tone: 'danger', label: '1 required' },
    },
    { value: 'production', label: 'Production', count: 9 },
    {
        value: 'packaging',
        label: 'Packaging',
        count: 3,
        issues: { count: 1, tone: 'warning', label: '1 warning' },
    },
    { value: 'costing', label: 'Costing' },
    { value: 'sheet', label: 'Technical sheet' },
] as const;

/** `rowHeight` from `control.ts`, which is what `DataList` switches on. */
const ROW_DENSITIES = ['sm', 'md', 'lg'] as const;
const TABLE_ROW_SIZES = ['sm', 'md', 'lg'] as const;

const PASS_TABLE_COLUMNS: readonly TableColumn<NutrientRow>[] = [
    {
        key: 'name',
        header: 'Nutrient',
        rowHeader: true,
        flex: 2,
        render: (row) => <Text variant="label">{row.name}</Text>,
    },
    {
        key: 'amount',
        header: 'Amount',
        numeric: true,
        render: (row) => (
            <Text variant="mono" align="end">
                {row.amount}
            </Text>
        ),
    },
    {
        key: 'target',
        header: 'Target',
        numeric: true,
        render: (row) => (
            <Text variant="mono" align="end">
                {row.target}
            </Text>
        ),
    },
];

/**
 * Every component the two Catalogue passes produced — the layout, overlay and field components
 * built on `control.ts`, and the primitives rebuilt on the role ramp.
 *
 * It is one component rendered twice, once bare and once inside `DensityProvider value="compact"`,
 * because the whole point of the pass is that the same call site resolves differently under the
 * two densities: a `sm` button carries the 44px floor on the customer surfaces and `controlHeight`
 * in the admin, and `body` is the shipped 14px against the ramp's 12px. Two hand-written copies
 * would drift; one component taking a `prefix` for its testIDs cannot.
 */
function BilingualStory({ prefix }: { readonly prefix: string }) {
    const [row, setRow] = useState({ en: 'Mayonnaise', ar: 'مايونيز' });
    const [stacked, setStacked] = useState({ en: 'Mayonnaise', ar: '' });
    const id = (suffix: string) => `${prefix}-${suffix}`;

    return (
        <Stack space="sm">
            <FormGrid testID={id('bilingual-row-grid')}>
                <BilingualField
                    span={2}
                    layout="row"
                    testID={id('bilingual-row')}
                    fieldLabel="Item"
                    value={row}
                    requiredEnglish
                    onChange={setRow}
                    placeholder={{ en: 'Tahini paste', ar: 'طحينة' }}
                />
            </FormGrid>
            <BilingualField
                testID={id('bilingual-stacked')}
                fieldLabel="Name"
                value={stacked}
                requiredEnglish
                onChange={setStacked}
                placeholder={{ en: 'Garlic sauce', ar: 'صلصة الثوم' }}
            />
        </Stack>
    );
}

function SwitchStory({ prefix }: { readonly prefix: string }) {
    const [sellable, setSellable] = useState(true);
    const id = (suffix: string) => `${prefix}-${suffix}`;

    return (
        <Stack space="xs">
            <Switch
                testID={id('switch-on')}
                id={id('switch-on')}
                label="Available for sale"
                stateLabel={sellable ? 'On — pricing required' : 'Off — used in recipes only'}
                checked={sellable}
                onChange={setSellable}
            />
            <Switch
                testID={id('switch-off')}
                id={id('switch-off')}
                label="Restricted"
                stateLabel="Off — visible to every station"
                checked={false}
                onChange={() => undefined}
            />
            <Switch
                testID={id('switch-disabled')}
                id={id('switch-disabled')}
                label="Available for sale"
                stateLabel="Locked on a platform library row"
                checked
                disabled
                onChange={() => undefined}
            />
        </Stack>
    );
}

const LIST_BODY_BASE: CatalogueListBodyState = {
    isPending: false,
    isFetching: false,
    failure: null,
    refetch: () => undefined,
    rows: [],
    isUnfiltered: false,
    clearFilters: () => undefined,
    shown: 0,
    total: 0,
    page: 1,
    totalPages: 1,
    setPage: () => undefined,
};

/**
 * The multi-step form's three parts — `useFormSteps` for the state, `StepProgress` in its states, then
 * `FormNavigation`. The interactive pair at the bottom is the reference wiring for any "New …" form.
 *
 * What to check: the track runs dot-centre to dot-centre and fills to the current dot; a completed
 * dot carries a check, the current one a brand ring, a future one a neutral ring; labels drop below
 * `sm`; in Arabic the fill grows from the right. The interactive row walks the same five steps the
 * recipe editor draws, with Previous disabled on the first and Next swapped out on the last.
 */
const STORY_STEPS = [
    { key: 'description', label: 'Description' },
    { key: 'production', label: 'Production' },
    { key: 'packaging', label: 'Packaging' },
    { key: 'costing', label: 'Costing' },
    { key: 'sheet', label: 'Technical sheet' },
] as const;
const STORY_STEP_KEYS = STORY_STEPS.map((step) => step.key);

function StepsStory({ prefix }: { readonly prefix: string }) {
    const form = useFormSteps(STORY_STEP_KEYS, { initial: 'production' });
    const id = (suffix: string) => `${prefix}-${suffix}`;
    const steps = STORY_STEPS;

    return (
        <Stack space="sm">
            <StepProgress
                testID={id('step-progress-first')}
                label="First step"
                steps={steps}
                current={0}
                completed={new Set()}
            />
            <StepProgress
                testID={id('step-progress-middle')}
                label="Middle step"
                steps={steps}
                current={2}
                completed={new Set([0, 1])}
            />
            <StepProgress
                testID={id('step-progress-last')}
                label="Last step"
                steps={steps}
                current={4}
                completed={new Set([0, 1, 2, 3])}
            />
            {/* A step ahead of an unpassed check: drawn, not reachable — the New sale's rule. */}
            <StepProgress
                testID={id('step-progress-gated')}
                label="Gated"
                steps={steps.map((step, index) => ({ ...step, disabled: index > 2 }))}
                current={2}
                completed={new Set([0, 1])}
                onSelect={() => undefined}
            />
            <StepProgress
                testID={id('step-progress-live')}
                label="Interactive"
                steps={steps}
                current={form.index}
                completed={form.completed}
                onSelect={form.goToIndex}
                divided
            />
            <FormNavigation
                testID={id('form-navigation')}
                previousTestID={id('form-navigation-previous')}
                previousLabel="Previous"
                previousDisabled={form.isFirst}
                onPrevious={form.previous}
                counter={`Step ${String(form.index + 1)} of ${String(form.total)} · ${steps[form.index]?.label ?? ''}`}
                actions={
                    <>
                        <Button
                            testID={id('form-navigation-draft')}
                            variant="secondary"
                            label="Save draft"
                            onPress={() => undefined}
                        />
                        <Button
                            testID={id('form-navigation-next')}
                            label={form.isLast ? 'Save and publish' : 'Next'}
                            {...(form.isLast
                                ? {}
                                : { iconEnd: <Icon name="chevronEnd" size="sm" /> })}
                            onPress={form.next}
                        />
                    </>
                }
            />
        </Stack>
    );
}

/** What sells the sauce below — the item the book reads its Kind, handle and photo from. */
const SHOWCASE_SAUCE_SELLER: RecipeSoldAs = {
    id: '00000000-0000-4000-8000-0000000000b1',
    itemType: 'sauce',
    status: 'published',
    lockVersion: 4,
    reference: 'SAC-031',
    slug: 'bbq-sauce-dip',
    name: { en: 'BBQ sauce dip', ar: 'صلصة باربكيو' },
    imagePlaceholderId: 'sauce-bbq-sauce-dip',
    kitchenCategory: null,
    kitchenSubcategory: null,
    isMarketPriced: false,
    isAssorted: false,
    dataQualityFlags: [],
    portionFactor: 1,
    composition: null,
    channels: ['b2c', 'b2b'],
    packCount: 2,
    defaultPack: { label: { en: 'Tub 500 g', ar: 'علبة 500 غ' }, netQuantity: 500, netUnit: 'g' },
};

/**
 * The recipe list's Cards layout: one recipe the bundled photo set covers, one it does not (the
 * generated pattern), one draft with no Arabic name and no allergens. The second is sold as a sauce,
 * so its card carries the Kind; the other two are preparations nothing sells.
 */
const SHOWCASE_RECIPES: readonly RecipeAdminSummary[] = [
    {
        slug: 'lemon-tahini-salmon',
        name: { en: 'Lemon tahini salmon', ar: 'سلمون بالطحينة والليمون' },
        reference: 'RC-0012',
        status: 'published',
        category: 'main_course',
        allergens: ['fish', 'sesame'],
        version: 3,
        kinds: ['preparation'] as const,
        soldAs: [],
    },
    {
        slug: 'bbq-sauce-dip',
        name: { en: 'BBQ sauce dip', ar: 'صلصة باربكيو' },
        reference: 'RC-0031',
        status: 'review_required',
        category: 'cooking_sauce',
        allergens: ['mustard', 'celery', 'soy', 'gluten', 'sulphites'],
        version: 2,
        kinds: ['sauce'] as const,
        soldAs: [SHOWCASE_SAUCE_SELLER],
    },
    {
        slug: 'green-herb-dressing',
        name: { en: 'Green herb dressing', ar: '' },
        reference: 'RC-0044',
        status: 'draft',
        category: null,
        allergens: [],
        version: 1,
        kinds: ['preparation'] as const,
        soldAs: [],
    },
].map((seed, index) => ({
    id: RecipeId.unsafe('00000000-0000-4000-8000-00000000000' + String(index + 1)),
    meta: {
        status: seed.status as PublishableStatus,
        lockVersion: 1,
        updatedAt: '2026-09-01T08:00:00Z',
        updatedByName: null,
    },
    name: seed.name,
    slug: seed.slug,
    reference: seed.reference,
    kitchenId: KitchenId.unsafe('00000000-0000-4000-8000-0000000000aa'),
    sourceKind: null,
    recipeCategory: seed.category,
    currentVersionNumber: seed.version,
    versionCount: seed.version,
    currentVersionStatus: seed.status as PublishableStatus,
    allergenCodes: seed.allergens.map((code) => AllergenCode.unsafe(code)),
    lineCount: seed.allergens.length,
    kinds: seed.kinds,
    soldAs: seed.soldAs,
}));

/** The ingredient table's eighteen columns, for the column picker story. */
const SHOWCASE_PICKABLE_COLUMNS = [
    { key: 'reference', label: 'Id' },
    { key: 'name', label: 'Item' },
    { key: 'category', label: 'Category' },
    { key: 'subCategory', label: 'Sub-category' },
    { key: 'unit', label: 'Unit' },
    { key: 'allergens', label: 'Allergens' },
    { key: 'price', label: 'Unit price' },
    { key: 'purchaseUnit', label: 'Purchase unit' },
    { key: 'itemsPerPack', label: 'Items / pack' },
    { key: 'gramsPerUnit', label: 'Grams / unit' },
    { key: 'costPer100g', label: 'Cost / 100 g' },
    { key: 'b2bPrice', label: 'B2B price' },
    { key: 'b2cPrice', label: 'B2C price' },
    { key: 'composition', label: 'Composition' },
    { key: 'updated', label: 'Last changed' },
    { key: 'status', label: 'Status' },
] as const;

/**
 * The marketplace shell's content port, handed to its caller (browse-04, CHROME-15).
 *
 * Framed shorter than its page so the port scrolls. What to check: the destinations switch the
 * framed "page" and tell the shell its `pathname`, and each new page opens at its top because the
 * story holds the port's ref and resets it — the product's chrome does the same through
 * `shell/use-scroll-place.ts`, and restores a page returned to. Below `md` the destinations are a
 * menu drawer, and a change of `pathname` closes it, as browser Back now does in the product.
 */
const SHELL_STORY_PAGES = ['Menu', 'Kitchens', 'Plans'] as const;

function MarketplaceShellStory() {
    const [page, setPage] = useState<(typeof SHELL_STORY_PAGES)[number]>('Menu');
    const port = useRef<ScrollView>(null);
    const [offset, setOffset] = useState(0);

    const open = (next: (typeof SHELL_STORY_PAGES)[number]) => {
        setPage(next);
        port.current?.scrollTo({ y: 0, animated: false });
    };

    return (
        <Stack space="xs">
            <Text variant="section" tone="secondary">
                Marketplace shell — content port
            </Text>
            <View
                className="overflow-hidden rounded border border-stroke-subtle"
                style={{ height: 360 }}
            >
                <AppShell
                    testID="showcase-marketplace-shell"
                    variant="marketplace"
                    pathname={`/${page.toLowerCase()}`}
                    contentRef={port}
                    onContentScroll={(event) => {
                        setOffset(Math.round(event.nativeEvent.contentOffset.y));
                    }}
                    topbarStart={<Text variant="bodyStrong">Healthy360</Text>}
                    navigation={SHELL_STORY_PAGES.map((name) => ({
                        key: name,
                        label: name,
                        active: name === page,
                        onPress: () => {
                            open(name);
                        },
                    }))}
                >
                    <Text testID="showcase-marketplace-shell-offset" tone="secondary">
                        {`${page} — offset ${String(offset)}px`}
                    </Text>
                    {[1, 2, 3, 4, 5, 6].map((row) => (
                        <Card key={row} padding="md">
                            <Text variant="bodyStrong">{`${page} row ${String(row)}`}</Text>
                        </Card>
                    ))}
                    <Button
                        testID="showcase-marketplace-shell-top"
                        variant="secondary"
                        label="Back to top"
                        onPress={() => {
                            port.current?.scrollTo({ y: 0, animated: false });
                        }}
                    />
                </AppShell>
            </View>
        </Stack>
    );
}

function ColumnPickerStory({ prefix }: { readonly prefix: string }) {
    const { picker } = useColumnVisibility(`${prefix}-picker`, SHOWCASE_PICKABLE_COLUMNS, {
        defaults: ['reference', 'name', 'category', 'allergens', 'status'],
        locked: ['name'],
    });
    return (
        <Stack space="xs">
            <Text variant="section" tone="secondary">
                Column picker
            </Text>
            <View className="flex-row justify-end">
                <ColumnPicker {...picker} />
            </View>
        </Stack>
    );
}

/**
 * The kitchen's page search, on a handful of its own pages. Recipes carries the registry's own
 * keywords, so typing "sauces" finds the book the sauce pages went into.
 */
function CommandPaletteStory({ prefix }: { readonly prefix: string }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const close = () => {
        setOpen(false);
    };
    const pages: readonly CommandPaletteItem[] = [
        { key: 'overview', label: 'Overview', icon: 'dashboard', onSelect: close },
        {
            key: 'ingredients',
            label: 'Ingredients',
            icon: 'wheat',
            group: 'Catalogue',
            onSelect: close,
        },
        {
            key: 'recipes',
            label: 'Recipes',
            icon: 'bookOpen',
            group: 'Catalogue',
            keywords: [t('kitchen:families.recipes.keywords')],
            onSelect: close,
        },
        { key: 'orders', label: 'Orders', icon: 'receipt', group: 'Operations', onSelect: close },
        { key: 'stock', label: 'Stock', icon: 'boxes', group: 'Operations', onSelect: close },
        {
            key: 'suppliers',
            label: 'Suppliers',
            icon: 'truck',
            group: 'Operations',
            onSelect: close,
        },
        { key: 'team', label: 'Team', icon: 'users', group: 'Access', onSelect: close },
    ];
    return (
        <Stack space="xs">
            <Text variant="section" tone="secondary">
                Page search
            </Text>
            <Button
                testID={`${prefix}-page-search-open`}
                variant="secondary"
                label="Search pages…"
                iconStart={<Icon name="searchLens" size="sm" className="text-content-primary" />}
                onPress={() => {
                    setOpen(true);
                }}
            />
            <CommandPalette
                testID={`${prefix}-page-search`}
                open={open}
                onClose={close}
                items={pages}
                label="Search pages"
                placeholder="Type to search pages…"
                emptyText={(query) => `No page matches “${query}”.`}
                ungroupedLabel="General"
                hints={{ move: 'to move', open: 'to open', close: 'to close' }}
            />
        </Stack>
    );
}

function RecipeCardsStory({ prefix }: { readonly prefix: string }) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    return (
        <Stack space="xs">
            <Text variant="section" tone="secondary">
                Recipe cards
            </Text>
            <RecipeCardGrid
                testID={`${prefix}-recipe-cards`}
                rows={SHOWCASE_RECIPES}
                t={t}
                locale={locale}
                kitchenName={() => 'Test Kitchen'}
                onOpen={() => undefined}
                rowActionsLabel={t('kitchen:list.rowActions')}
                rowActions={(row) => [
                    {
                        key: 'view',
                        label: 'View',
                        icon: 'eye',
                        onSelect: () => undefined,
                        testID: `${prefix}-recipe-${String(row.id)}-view`,
                    },
                    {
                        key: 'edit',
                        label: 'Edit',
                        icon: 'pen',
                        onSelect: () => undefined,
                        testID: `${prefix}-recipe-${String(row.id)}-edit`,
                    },
                    {
                        key: 'archive',
                        label: 'Archive',
                        icon: 'archive',
                        tone: 'danger',
                        onSelect: () => undefined,
                        testID: `${prefix}-recipe-${String(row.id)}-archive`,
                    },
                ]}
            />
        </Stack>
    );
}

/**
 * A list page arriving, replayable, as every admin page does: the bands rise in as a `Cascade`,
 * the stat cards drawn in full with their figures pending and the table's skeleton in its frame;
 * then the figures fade in and the rows cascade into the frame. Nothing above or below the list
 * moves between the two halves — that is what the story is for. Under reduced motion both halves
 * are still there and the second is simply drawn in place.
 */
function ArrivalStory({
    prefix,
    columns,
}: {
    readonly prefix: string;
    readonly columns: readonly DataListColumn<CatalogueRow>[];
}) {
    const [pending, setPending] = useState(true);
    const [round, setRound] = useState(0);

    useEffect(() => {
        if (!pending) return undefined;
        const timer = setTimeout(() => {
            setPending(false);
        }, ARRIVAL_HOLD_MS);
        return () => {
            clearTimeout(timer);
        };
    }, [pending, round]);

    return (
        <Stack space="xs">
            <Text variant="section" tone="secondary">
                Page arrival
            </Text>
            <Inline space="xs" align="center">
                <Button
                    testID={`${prefix}-arrival-replay`}
                    variant="secondary"
                    label="Replay"
                    onPress={() => {
                        setPending(true);
                        setRound((previous) => previous + 1);
                    }}
                />
                <Text variant="caption" tone="secondary">
                    {pending ? 'pending' : 'landed'}
                </Text>
            </Inline>
            {/* Keyed by the round, so Replay is a fresh page: the bands rise in again. */}
            <Cascade key={round} space="xs" testID={`${prefix}-arrival-page`}>
                <CatalogueStatCards
                    testID={`${prefix}-arrival-stats`}
                    cards={SHOWCASE_STAT_CARDS}
                    pending={pending}
                />
                {pending ? (
                    <TableSkeleton
                        testID={`${prefix}-arrival-loading`}
                        rows={CATALOGUE_ROWS.length}
                    />
                ) : (
                    <View className="flex-col rounded-panel border border-brand-100 bg-surface-raised shadow-elevation-card">
                        <DataList
                            testID={`${prefix}-arrival-list`}
                            label="Ingredients, arriving"
                            framed
                            rowEntrance
                            columns={columns}
                            rows={CATALOGUE_ROWS}
                            rowKey={(row) => row.key}
                        />
                    </View>
                )}
            </Cascade>
        </Stack>
    );
}

/** How long the story's pretend placement stays "Processing" before the receipt prints. */
const RECEIPT_PROCESSING_MS = 1200;

const SHOWCASE_PLACED_ORDER: PlacedOrder = {
    id: OrderId.unsafe('00000000-0000-4000-8000-000000000042'),
    reference: 'H360-1042',
    state: 'placed',
    lines: [
        {
            id: 'line-1',
            name: 'Grilled halloumi bowl',
            quantity: 2,
            unitPrice: { amount: 4200, currency: 'AED' },
            lineTotal: { amount: 8400, currency: 'AED' },
        },
        {
            id: 'line-2',
            name: 'Lentil soup',
            quantity: 1,
            unitPrice: { amount: 1800, currency: 'AED' },
            lineTotal: { amount: 1800, currency: 'AED' },
        },
    ],
    priceLines: [
        { code: 'subtotal', label: 'Subtotal', amount: { amount: 10200, currency: 'AED' } },
        { code: 'delivery', label: 'Delivery', amount: { amount: 800, currency: 'AED' } },
    ],
    total: { amount: 11000, currency: 'AED' },
    address: {
        label: 'Home',
        line1: '12 Sunset Street',
        line2: null,
        area: 'Jumeirah',
        city: 'Dubai',
        countryCode: 'AE',
        instructions: null,
    },
    slotCode: 'midday',
    deliveryDate: '2026-10-28',
    placedAt: '2026-10-26T09:30:00Z',
};

/**
 * The checkout's printer, walked through its stages: idle beside the button, "Processing" for a
 * moment as if the order were out, then the receipt feeds and the screen reads "Order complete".
 * What to check: the paper leaves from the slot a line at a time (or in one push, `Smooth`), the
 * glyph and label swap without a jump, and under reduced motion the receipt is simply there.
 */
function ReceiptPrinterStory({ prefix }: { readonly prefix: string }) {
    const [stage, setStage] = useState<ReceiptPrinterStage>('idle');
    const [feed, setFeed] = useState<ReceiptFeedMotion>('stepped');

    useEffect(() => {
        if (stage !== 'processing') return undefined;
        const timer = setTimeout(() => {
            setStage('printing');
        }, RECEIPT_PROCESSING_MS);
        return () => {
            clearTimeout(timer);
        };
    }, [stage]);

    return (
        <Stack space="sm">
            <Inline space="xs" align="center" wrap>
                <Button
                    testID={`${prefix}-place`}
                    label={stage === 'idle' ? 'Place order' : 'Reset'}
                    onPress={() => {
                        setStage(stage === 'idle' ? 'processing' : 'idle');
                    }}
                />
                <Button
                    testID={`${prefix}-feed`}
                    variant="secondary"
                    label={feed === 'stepped' ? 'Stepped feed' : 'Smooth feed'}
                    onPress={() => {
                        setFeed(feed === 'stepped' ? 'smooth' : 'stepped');
                    }}
                />
                <Text variant="caption" tone="secondary">
                    {stage}
                </Text>
            </Inline>
            {/* On the page colour, as the checkout rail sits: on a raised card the paper vanishes. */}
            <View className="w-[368px] max-w-full rounded-xl bg-surface-base p-6">
                <ReceiptPrinter.Root
                    testID={`${prefix}-printer`}
                    stage={stage}
                    feedMotion={feed}
                    onPrinted={() => {
                        setStage('complete');
                    }}
                >
                    <ReceiptPrinter.Machine>
                        <ReceiptPrinter.Screen>
                            <ReceiptPrinter.Status />
                        </ReceiptPrinter.Screen>
                    </ReceiptPrinter.Machine>
                    <ReceiptPrinter.Output>
                        <ReceiptPrinter.Paper>
                            <MealReceipt
                                testID={`${prefix}-receipt`}
                                order={SHOWCASE_PLACED_ORDER}
                                kitchenName="Green Fork Kitchen"
                                arriving="Midday on 28 Oct 2026"
                            />
                        </ReceiptPrinter.Paper>
                    </ReceiptPrinter.Output>
                </ReceiptPrinter.Root>
            </View>
        </Stack>
    );
}

function CataloguePassStories({ prefix }: { readonly prefix: string }) {
    const [search, setSearch] = useState('zaatar');
    const [quantity, setQuantity] = useState('1.750');
    const [designation, setDesignation] = useState('');
    const [restricted, setRestricted] = useState(false);
    const [tab, setTab] = useState<string>('description');
    const [segment, setSegment] = useState('all');
    const [toolbarSearch, setToolbarSearch] = useState('');
    const [toolbarStatus, setToolbarStatus] = useState('all');
    const [recordOpen, setRecordOpen] = useState(false);
    const [pickerMonth, setPickerMonth] = useState('2026-08');
    const [pickerDate, setPickerDate] = useState('2026-08-01');
    const [pickerTime, setPickerTime] = useState('08:30');
    const [pressedRow, setPressedRow] = useState<string | null>(null);
    const [kinds, setKinds] = useState<readonly string[]>(['paste']);
    const [kindSort, setKindSort] = useState<'asc' | 'desc' | null>(null);

    const id = (name: string) => `${prefix}-${name}`;

    const toggleKind = (kind: string) => {
        setKinds((current) =>
            current.includes(kind) ? current.filter((k) => k !== kind) : [...current, kind],
        );
    };

    /*
     * The §4.3 column header: sort commands, then the column's distinct values as toggleable rows,
     * then `Clear` in the footer only while a filter is on. `scope` keeps the testIDs unique across
     * the three density copies of the list below — the menu is the same menu in each.
     */
    /*
     * A column header that filters and sorts, in the shape every Catalogue list now draws: the
     * label opens the values, the arrow beside it flips the order. `kinds` is the filter, so
     * pressing a value adds the filter mark beside the label.
     */
    const columnMenu = (scope: string) => (
        <CatalogueColumnHeader
            label="Kind"
            sortDirection={kindSort}
            onToggleSort={() => {
                setKindSort((current) => (current === 'asc' ? 'desc' : 'asc'));
            }}
            filtered={kinds.length > 0}
            testID={id(`${scope}-column-menu`)}
            sections={[
                {
                    label: 'Kind',
                    items: [
                        ...CATALOGUE_KINDS.map((kind) => ({
                            key: kind,
                            label: kind,
                            onSelect: () => toggleKind(kind),
                            selected: kinds.includes(kind),
                        })),
                        ...(kinds.length === 0
                            ? []
                            : [
                                  {
                                      key: 'clear',
                                      label: 'Clear',
                                      testID: id(`${scope}-column-menu-clear`),
                                      onSelect: () => {
                                          setKinds([]);
                                      },
                                  },
                              ]),
                    ],
                },
            ]}
        />
    );

    /*
     * Edit and Archive carry no icon: `pen` and `archive` are the two glyphs §10 records as
     * missing from `ICON_GLYPHS`, and that decision is still open. View takes `eye`, which exists.
     * When the two entries land, they belong here.
     */
    const catalogueColumns = (scope: string): readonly DataListColumn<CatalogueRow>[] => [
        {
            key: 'designation',
            label: 'Item',
            width: 180,
            priority: 100,
            sortable: true,
            value: (row) => row.designation,
        },
        {
            key: 'reference',
            label: 'Reference',
            width: 110,
            priority: 70,
            mono: true,
            sortable: true,
            value: (row) => row.reference,
        },
        {
            key: 'kind',
            label: 'Kind',
            width: 130,
            priority: 60,
            sortable: true,
            filterable: true,
            value: (row) => row.kind,
            renderHeader: () => columnMenu(scope),
        },
        {
            key: 'cost',
            label: 'Cost / kg',
            width: 100,
            priority: 85,
            mono: true,
            sortable: true,
            value: (row) => row.cost,
        },
        {
            key: 'status',
            label: 'Status',
            width: 110,
            priority: 80,
            render: (row) => <StatusBadge status={row.status} label={row.statusLabel} />,
        },
        {
            key: 'updated',
            label: 'Updated',
            width: 90,
            priority: 20,
            // Start-aligned, like every other Catalogue column including the numeric ones. `end`
            // and `center` both exist and both were spent here, on the argument that a short track
            // reads as pushed against its neighbour — but the tracks are no longer short: they
            // grow to fill the port, and a figure read down a ragged inner edge is harder to scan
            // than one that starts under its own label.
            value: (row) => row.updated,
        },
        {
            key: 'actions',
            label: 'Actions',
            width: 72,
            priority: UNDROPPABLE_PRIORITY,
            align: 'end',
            // Sized to its control, so it takes no share of the port's leftover width.
            grow: false,
            render: (row) => (
                <Menu
                    testID={id(`${scope}-row-menu-${row.key}`)}
                    label={`Actions for ${row.designation}`}
                    align="end"
                    sections={[
                        {
                            items: [
                                {
                                    key: 'view',
                                    label: 'View',
                                    icon: 'eye',
                                    onSelect: () => undefined,
                                },
                                {
                                    key: 'edit',
                                    label: 'Edit',
                                    onSelect: () => undefined,
                                },
                                {
                                    key: 'archive',
                                    label: 'Archive',
                                    tone: 'danger',
                                    onSelect: () => undefined,
                                },
                            ],
                        },
                    ]}
                    trigger={({ triggerProps, toggle }) => (
                        <IconButton
                            {...triggerProps}
                            testID={id(`${scope}-row-menu-trigger-${row.key}`)}
                            size="sm"
                            variant="ghost"
                            label="More"
                            icon={<Icon name="more" size="sm" />}
                            onPress={toggle}
                        />
                    )}
                />
            ),
        },
    ];

    return (
        <Stack space="lg">
            {/* The type ramp: eight role steps plus mono, then every tone and alignment. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Type ramp
                </Text>
                {TEXT_VARIANTS.map((variant) => (
                    <Text key={variant} testID={id(`text-${variant}`)} variant={variant}>
                        {variant} — 1,750 g · 4.5700
                    </Text>
                ))}
                <Inline space="sm">
                    {TEXT_TONES.filter((tone) => tone !== 'inverse').map((tone) => (
                        <Text
                            key={tone}
                            testID={id(`text-tone-${tone}`)}
                            variant="body"
                            tone={tone}
                        >
                            {tone}
                        </Text>
                    ))}
                </Inline>
                {/* `inverse` is only legible on a dark ground, so it gets one. */}
                <View className="rounded-md bg-surface-canopy p-3">
                    <Text testID={id('text-tone-inverse')} variant="body" tone="inverse">
                        inverse
                    </Text>
                </View>
                <Stack space="none">
                    {TEXT_ALIGNMENTS.map((align) => (
                        <Text
                            key={align}
                            testID={id(`text-align-${align}`)}
                            variant="caption"
                            align={align}
                        >
                            {align}
                        </Text>
                    ))}
                </Stack>
            </Stack>

            {/* Button: every variant at every size, then the states that are not variants. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Button
                </Text>
                {BUTTON_SIZES.map((size) => (
                    <Inline key={size} space="sm" align="center">
                        {BUTTON_VARIANTS.map((variant) => (
                            <Button
                                key={variant}
                                testID={id(`button-${variant}-${size}`)}
                                size={size}
                                variant={variant}
                                label={`${variant} ${size}`}
                                onPress={() => undefined}
                            />
                        ))}
                    </Inline>
                ))}
                <Inline space="sm" align="center">
                    <Button
                        testID={id('button-icon-start')}
                        size="sm"
                        label="New ingredient"
                        iconStart={<Icon name="plus" size="sm" />}
                        onPress={() => undefined}
                    />
                    <Button
                        testID={id('button-icon-end')}
                        size="sm"
                        variant="secondary"
                        label="Fields"
                        iconEnd={<Icon name="filter" size="sm" />}
                        onPress={() => undefined}
                    />
                    <Button
                        testID={id('button-loading')}
                        size="sm"
                        loading
                        label="Saving"
                        onPress={() => undefined}
                    />
                    <Button
                        testID={id('button-disabled')}
                        size="sm"
                        disabled
                        label="Publish"
                        onPress={() => undefined}
                    />
                </Inline>
                <Button
                    testID={id('button-block')}
                    size="sm"
                    variant="secondary"
                    block
                    label="block"
                    onPress={() => undefined}
                />
            </Stack>

            {/* IconButton: the same ladder, square, plus disabled. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Icon button
                </Text>
                {BUTTON_SIZES.map((size) => (
                    <Inline key={size} space="sm" align="center">
                        {BUTTON_VARIANTS.map((variant) => (
                            <IconButton
                                key={variant}
                                testID={id(`icon-button-${variant}-${size}`)}
                                size={size}
                                variant={variant}
                                label={`${variant} ${size}`}
                                icon={<Icon name="more" size="sm" />}
                                onPress={() => undefined}
                            />
                        ))}
                        <IconButton
                            testID={id(`icon-button-disabled-${size}`)}
                            size={size}
                            disabled
                            label={`disabled ${size}`}
                            icon={<Icon name="close" size="sm" />}
                            onPress={() => undefined}
                        />
                    </Inline>
                ))}
                {/*
                 * `tone="danger"` recolours the glyph and leaves the container alone — the flat
                 * destructive control, as opposed to `variant="danger"`'s filled one beside it.
                 * The Catalogue's row actions are the reason it exists: View, Edit and Archive
                 * drawn directly on the row, where a filled red square repeated down twenty-five
                 * rows would read as an error state.
                 */}
                <Inline space="xs" align="center">
                    <IconButton
                        testID={id('icon-button-row-view')}
                        size="sm"
                        label="View"
                        icon={<Icon name="eye" size="sm" />}
                        onPress={() => undefined}
                    />
                    <IconButton
                        testID={id('icon-button-row-edit')}
                        size="sm"
                        label="Edit"
                        icon={<Icon name="pen" size="sm" />}
                        onPress={() => undefined}
                    />
                    <IconButton
                        testID={id('icon-button-row-archive')}
                        size="sm"
                        tone="danger"
                        label="Archive"
                        icon={<Icon name="archive" size="sm" />}
                        onPress={() => undefined}
                    />
                </Inline>
            </Stack>

            {/* Breadcrumbs, both tones — `canopy` needs the band under it to be judged. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Breadcrumbs
                </Text>
                <Breadcrumbs
                    testID={id('trail')}
                    items={[
                        { key: 'catalogue', label: 'Catalogue', onPress: () => undefined },
                        { key: 'ingredients', label: 'Ingredients', onPress: () => undefined },
                        { key: 'tahini', label: 'Tahini paste' },
                    ]}
                />
                {/* In a bar shared with other controls: one line, shortened rather than wrapped. */}
                <View className="w-64">
                    <Breadcrumbs
                        testID={id('trail-truncated')}
                        truncate
                        items={[
                            { key: 'hub', label: 'Kitchen workspace', onPress: () => undefined },
                            { key: 'ingredients', label: 'Ingredients', onPress: () => undefined },
                            { key: 'vermicelli', label: 'Vermicelli rice noodles, thin' },
                        ]}
                    />
                </View>
                <View className="rounded-md bg-surface-canopy p-3">
                    <Breadcrumbs
                        testID={id('trail-canopy')}
                        tone="canopy"
                        items={[
                            { key: 'catalogue', label: 'Catalogue', onPress: () => undefined },
                            { key: 'recipes', label: 'Recipes' },
                        ]}
                    />
                </View>
            </Stack>

            {/* Tabs: both variants, block, and the segmented control on the same ladder. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Tabs
                </Text>
                {TABS_VARIANTS.map((variant) => (
                    <Tabs
                        key={variant}
                        testID={id(`tabs-${variant}`)}
                        variant={variant}
                        label={`Recipe, ${variant}`}
                        items={RECIPE_TABS}
                        value={tab}
                        onChange={setTab}
                    />
                ))}
                <Tabs
                    testID={id('tabs-block')}
                    variant="segmented"
                    block
                    label="Recipe, block"
                    items={RECIPE_TABS}
                    value={tab}
                    onChange={setTab}
                />
                <SegmentedControl
                    testID={id('segments')}
                    label="Status"
                    items={[
                        { value: 'all', label: 'All' },
                        { value: 'draft', label: 'Draft' },
                        { value: 'live', label: 'Live' },
                    ]}
                    value={segment}
                    onChange={setSegment}
                />
                {/* Counts on a filter; the last one is work waiting, so it takes the warning ink. */}
                <SegmentedControl
                    testID={id('segments-counted')}
                    label="Filter entries"
                    items={[
                        { value: 'all', label: 'All', count: 14 },
                        { value: 'draft', label: 'Pending', count: 1 },
                        { value: 'live', label: 'Changed', count: 3, countTone: 'warning' },
                    ]}
                    value={segment}
                    onChange={setSegment}
                />
            </Stack>

            {/* Badge and StatusBadge. Both are closed sets, so both are iterated. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Badges
                </Text>
                <Inline space="sm">
                    {BADGE_TONES.map((tone) => (
                        <Badge key={tone} testID={id(`badge-${tone}`)} tone={tone} label={tone} />
                    ))}
                </Inline>
                {/*
                 * The Catalogue Forms labels: `label` beside a section title, `caps` beside a page
                 * title — square corners, the subtle fill, no border.
                 */}
                <Inline space="sm">
                    {BADGE_TONES.map((tone) => (
                        <Badge
                            key={tone}
                            testID={id(`badge-label-${tone}`)}
                            variant="label"
                            tone={tone}
                            label={tone}
                        />
                    ))}
                </Inline>
                <Inline space="sm">
                    {BADGE_TONES.map((tone) => (
                        <Badge
                            key={tone}
                            testID={id(`badge-caps-${tone}`)}
                            variant="caps"
                            tone={tone}
                            label={tone}
                        />
                    ))}
                </Inline>
                <Inline space="sm">
                    {RECORD_STATUSES.map((status) => (
                        <StatusBadge
                            key={status}
                            testID={id(`status-${status}`)}
                            status={status}
                            label={status}
                        />
                    ))}
                </Inline>
            </Stack>

            {/* Card: every tone, every padding, then the footer and interactive shapes. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Card
                </Text>
                <View className="flex-row flex-wrap gap-3">
                    {CARD_TONES.map((tone) => (
                        <View key={tone} className="w-[200px]">
                            <Card testID={id(`card-${tone}`)} tone={tone} title={tone}>
                                <Text variant="caption" tone="secondary">
                                    Flat panel, 8px corner.
                                </Text>
                            </Card>
                        </View>
                    ))}
                </View>
                <View className="flex-row flex-wrap gap-3">
                    {CARD_PADDINGS.map((padding) => (
                        <View key={padding} className="w-[200px]">
                            <Card
                                testID={id(`card-padding-${padding}`)}
                                tone="raised"
                                padding={padding}
                            >
                                <Text variant="caption">padding {padding}</Text>
                            </Card>
                        </View>
                    ))}
                </View>
                <View className="flex-row flex-wrap gap-3">
                    <View className="w-[240px]">
                        <Card
                            testID={id('card-footer')}
                            tone="raised"
                            title="Tahini paste"
                            subtitle="Sauces · kg"
                            footer={
                                <Inline space="sm">
                                    <Text variant="mono">4.5700</Text>
                                    <StatusBadge status="live" label="Live" />
                                </Inline>
                            }
                        >
                            <Text variant="caption" tone="secondary">
                                The footer pins to the baseline.
                            </Text>
                        </Card>
                    </View>
                    <View className="w-[240px]">
                        <Card
                            testID={id('card-interactive')}
                            tone="raised"
                            interactive
                            title="Interactive"
                            accessibilityLabel="Open Tahini paste"
                            onPress={() => undefined}
                        >
                            <Text variant="caption" tone="secondary">
                                One target, so it lifts on hover.
                            </Text>
                        </Card>
                    </View>
                </View>
            </Stack>

            {/* Separator — the only border-drawing component. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Separator
                </Text>
                <Separator testID={id('separator-horizontal')} />
                <Separator testID={id('separator-semantic')} semantic />
                <View className="h-8 flex-row items-center gap-3">
                    <Text variant="caption">before</Text>
                    <Separator testID={id('separator-vertical')} orientation="vertical" />
                    <Text variant="caption">after</Text>
                </View>
            </Stack>

            {/*
             * Grid: the no-stretch rule. A field is 280px at every breakpoint and a breakpoint
             * moves the column count, so `span` and `fullWidth` are the only routes to wider.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Grid and form field
                </Text>
                <FormGrid testID={id('form-grid-responsive')}>
                    <FormField
                        testID={id('field-designation')}
                        id={id('field-designation')}
                        label="Item"
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Item"
                                size="sm"
                                value={designation}
                                onChangeText={setDesignation}
                                placeholder="Tahini paste"
                            />
                        )}
                    </FormField>
                    <FormField
                        testID={id('field-hint')}
                        id={id('field-hint')}
                        label="Reference"
                        hint="Generated when the record is first saved."
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Reference"
                                size="sm"
                                value="ING-0142"
                                placeholder="ING-0000"
                                disabled
                            />
                        )}
                    </FormField>
                    <FormField
                        testID={id('field-error')}
                        id={id('field-error')}
                        label="Yield"
                        required
                        error="Enter a yield above zero."
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Yield"
                                size="sm"
                                value="0"
                                onChangeText={() => undefined}
                                placeholder="0"
                            />
                        )}
                    </FormField>
                    <FormField
                        testID={id('field-disabled')}
                        id={id('field-disabled')}
                        label="Category"
                        disabled
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Category"
                                size="sm"
                                value="Sauces"
                                placeholder="Dips"
                                disabled
                            />
                        )}
                    </FormField>
                    <FormField
                        testID={id('field-span')}
                        id={id('field-span')}
                        label="Method"
                        span={2}
                        hint="span={2} — 280px twice, plus the gap."
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Method"
                                size="sm"
                                multiline
                                value="Blend, then rest."
                                onChangeText={() => undefined}
                                placeholder="Soak, blend, season"
                            />
                        )}
                    </FormField>
                    <FormField
                        testID={id('field-full')}
                        id={id('field-full')}
                        label="Storage"
                        fullWidth
                        hint="fullWidth — the declared column count, clamped on a phone."
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Storage"
                                size="sm"
                                value="Chilled, 4 °C"
                                onChangeText={() => undefined}
                                placeholder="Dry, room temperature"
                            />
                        )}
                    </FormField>
                    {/*
                     * `TextInputField` states its own span, with no `FormField` wrapper above it.
                     * That is §4.4's "textareas are the intended `span={2}` users" written the
                     * short way — the field is already a `FormField` inside, so wrapping it in a
                     * second one to reach the grid was two labels for one control. `FormGrid` reads
                     * the prop off the element it places; the component destructures it so it never
                     * reaches the DOM as an attribute.
                     */}
                    <TextInputField
                        span={2}
                        testID={id('field-span-direct')}
                        id={id('field-span-direct')}
                        label="Notes"
                        size="sm"
                        hint="span={2}, stated by the field itself."
                        multiline
                        numberOfLines={3}
                        value="Arrives in 10 kg pails."
                        onChangeText={() => undefined}
                        placeholder="A few words"
                    />
                </FormGrid>
                {/* Stated column count: deliberately not responsive. */}
                <FormGrid testID={id('form-grid-two')} columns={2}>
                    <FormField
                        testID={id('field-two-a')}
                        id={id('field-two-a')}
                        label="Fixed at two"
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Fixed at two"
                                size="sm"
                                value="A"
                                placeholder="Column one"
                            />
                        )}
                    </FormField>
                    <FormField
                        testID={id('field-two-b')}
                        id={id('field-two-b')}
                        label="Not responsive"
                    >
                        {(control) => (
                            <TextInputField
                                {...control}
                                label="Not responsive"
                                size="sm"
                                value="B"
                                placeholder="Column two"
                            />
                        )}
                    </FormField>
                </FormGrid>
                {/*
                 * The input ladder, including the `xs` step the recipe editor's line table added:
                 * 24px, and the only place a field is smaller than the page's ordinary control.
                 */}
                <FormGrid testID={id('form-grid-input-sizes')} columns={3}>
                    <TextInputField
                        testID={id('field-size-xs')}
                        id={id('field-size-xs')}
                        label="xs — a line-table cell"
                        size="xs"
                        value="1"
                        placeholder="0"
                    />
                    <TextInputField
                        testID={id('field-size-sm')}
                        id={id('field-size-sm')}
                        label="sm — the Catalogue default"
                        size="sm"
                        value="250"
                        placeholder="0"
                    />
                    <TextInputField
                        testID={id('field-size-md')}
                        id={id('field-size-md')}
                        label="md"
                        size="md"
                        value="250"
                        placeholder="0"
                    />
                    {/* The same `xs` step on a picker, for a line-table cell beside `xs` inputs. */}
                    <Select
                        testID={id('select-size-xs')}
                        id={id('select-size-xs')}
                        label="xs select — a line-table cell"
                        size="xs"
                        options={[
                            { value: 'kg', label: 'kg' },
                            { value: 'g', label: 'g' },
                        ]}
                        value="kg"
                        onChange={() => undefined}
                    />
                </FormGrid>
            </Stack>

            {/* FormSection: `first` has no leading hairline; the second carries both slots. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Form section
                </Text>
                <FormSection testID={id('form-section-first')} first title="Description">
                    <Text variant="caption" tone="secondary">
                        First section — no leading hairline.
                    </Text>
                </FormSection>
                <FormSection
                    testID={id('form-section-aside')}
                    title="Sale"
                    aside={
                        <Text variant="caption" tone="secondary">
                            Sold as-is, outside recipes
                        </Text>
                    }
                >
                    <Text variant="caption" tone="secondary">
                        `aside` sits on the title&apos;s baseline; `actions` goes to the far end.
                    </Text>
                </FormSection>
                <FormSection
                    testID={id('form-section-actions')}
                    title="Raw materials"
                    description="Lines resolve their cost from the ingredient database."
                    aside={<Badge tone="info" icon={null} label="From database" />}
                    actions={
                        <Button
                            testID={id('form-section-add')}
                            size="sm"
                            variant="secondary"
                            label="Add line"
                            iconStart={<Icon name="plus" size="sm" />}
                            onPress={() => undefined}
                        />
                    }
                >
                    <Text variant="caption" tone="secondary">
                        Section title, hairline, no card.
                    </Text>
                </FormSection>
                <FormSection
                    testID={id('form-section-card')}
                    variant="card"
                    title="Purchase"
                    description="The `card` variant: the underlined heading inside a raised panel."
                >
                    <Text variant="caption" tone="secondary">
                        How every kitchen record editor draws its sections.
                    </Text>
                </FormSection>
            </Stack>

            {/*
             * Catalogue Forms: the issue banners, a field in each tone, the half track and the
             * underlined heading — the four pieces the one-page editors are built from.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Form issues and field tones
                </Text>
                {/* Each strip takes the form's full width, one under the other. */}
                <Stack space="xs">
                    <FormIssueBanner
                        testID={id('issues-danger')}
                        tone="danger"
                        summary="3 required"
                        items={[
                            { key: 'name', label: 'Item (EN)', onPress: () => undefined },
                            { key: 'category', label: 'Category', onPress: () => undefined },
                            { key: 'price', label: 'Unit price', onPress: () => undefined },
                        ]}
                    />
                    <FormIssueBanner
                        testID={id('issues-warning')}
                        tone="warning"
                        summary="1 at zero"
                        items={[{ key: 'label', label: 'Sleeve label', onPress: () => undefined }]}
                    />
                    <FormIssueBanner
                        testID={id('issues-info')}
                        tone="info"
                        summary="Synced"
                        items={[{ key: 'ref', label: 'ING-307', onPress: () => undefined }]}
                    />
                </Stack>
                {/* Untitled: the page's own title already names the one section on it. */}
                <FormSection
                    testID={id('form-section-untitled')}
                    first
                    variant="panel"
                    description="Each window is a day and a time range a delivery can arrive in."
                    printDescription
                >
                    <Text variant="caption" tone="secondary">
                        Mon–Fri · 10:00–14:00
                    </Text>
                </FormSection>
                <FormSection
                    testID={id('form-section-underlined')}
                    first
                    variant="underlined"
                    title="Cost"
                    aside={<Badge tone="info" icon={null} label="From database" />}
                >
                    {/* The half track: a figure at one 132px track, a name at two. */}
                    <FormGrid track="half" testID={id('half-grid')}>
                        <TextInputField
                            testID={id('half-name')}
                            id={id('half-name')}
                            span={2}
                            size="sm"
                            label="Item (EN)"
                            value="Bottle 500 ml"
                            placeholder="Jar 250 g"
                        />
                        <QuantityInput
                            testID={id('half-error')}
                            id={id('half-error')}
                            label="Pack price"
                            unit="SAR"
                            value=""
                            placeholder="0.00"
                            error="Required"
                            onChangeText={() => undefined}
                        />
                        <QuantityInput
                            testID={id('half-warning')}
                            id={id('half-warning')}
                            label="Waste"
                            unit="%"
                            value="12"
                            placeholder="0"
                            warning="Above 10%"
                            onChangeText={() => undefined}
                        />
                        {/* `caution`: the edge alone, when the row says why in a line of its own. */}
                        <TextInputField
                            testID={id('caution-only')}
                            id={id('caution-only')}
                            size="sm"
                            label="Received (Kg)"
                            value="5"
                            caution
                        />
                        <QuantityInput
                            testID={id('half-readonly')}
                            id={id('half-readonly')}
                            label="Cost per item"
                            unit="SAR"
                            value="0.0833"
                            placeholder="—"
                            readOnly
                            onChangeText={() => undefined}
                        />
                    </FormGrid>
                </FormSection>
                {/*
                 * A chip with a `fieldId` names a field; the field still says what is wrong under
                 * its own control. The banner is never the only place a problem is written.
                 */}
                <FormIssueBanner
                    testID={id('issues-named')}
                    tone="danger"
                    summary="1 required"
                    items={[
                        {
                            key: 'unit-price',
                            label: 'Unit price',
                            fieldId: id('named-price'),
                            onPress: () => undefined,
                        },
                    ]}
                />
                <FormGrid track="half" testID={id('named-grid')}>
                    <QuantityInput
                        testID={id('named-price')}
                        id={id('named-price')}
                        label="Unit price"
                        unit="SAR"
                        value=""
                        placeholder="0.00"
                        required
                        error="Required"
                        onChangeText={() => undefined}
                    />
                </FormGrid>
            </Stack>

            {/* The multi-step form: step progress in four states, and the footer that walks it. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Step progress
                </Text>
                <StepsStory prefix={prefix} />
            </Stack>

            {/*
             * Select at the Catalogue's density — 28px trigger, 28px rows, the panel anchored under
             * the field rather than a modal over the form. The searchable one is the same control
             * with the filter above its list.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Select
                </Text>
                <FormGrid testID={id('select-grid')}>
                    <Select
                        testID={id('select-plain')}
                        id={id('select-plain')}
                        label="Category"
                        placeholder="Choose a category"
                        options={[
                            { value: 'condiments', label: 'Condiments' },
                            { value: 'produce', label: 'Produce' },
                            { value: 'spices', label: 'Spices' },
                            { value: 'dairy', label: 'Dairy' },
                        ]}
                        value="condiments"
                        onChange={() => undefined}
                    />
                    <Select
                        testID={id('select-searchable')}
                        id={id('select-searchable')}
                        label="Stock unit"
                        searchable
                        options={[
                            { value: 'kg', label: 'Kilograms (kg)', description: 'Mass' },
                            { value: 'g', label: 'Grams (g)', description: 'Mass' },
                            { value: 'l', label: 'Litres (L)', description: 'Volume' },
                        ]}
                        value="kg"
                        onChange={() => undefined}
                    />
                    {/* Section headings — the recipe line picker's Raw materials / Preparations. */}
                    <Select
                        testID={id('select-sections')}
                        id={id('select-sections')}
                        label="Ingredient"
                        placeholder="Add an ingredient…"
                        searchable
                        options={[
                            {
                                value: 'burghul',
                                label: 'Burghul',
                                description: 'Grains · 1.20 USD',
                                section: 'Raw materials',
                            },
                            {
                                value: 'sumac',
                                label: 'Sumac',
                                description: 'Spices · 9.00 USD',
                                section: 'Raw materials',
                            },
                            {
                                value: 'tahini-sauce',
                                label: 'Tahini sauce',
                                description: 'Preparation · 4.10 USD',
                                section: 'Preparations',
                            },
                        ]}
                        value={null}
                        onChange={() => undefined}
                    />
                    <Select
                        testID={id('select-disabled')}
                        id={id('select-disabled')}
                        label="Sub-category"
                        hint="No sub-category has been used under this category yet."
                        placeholder="Choose a sub-category"
                        disabled
                        options={[]}
                        value={null}
                        onChange={() => undefined}
                    />
                    {/* Options still arriving: the open list says so, never "No option matches". */}
                    <Select
                        testID={id('select-loading')}
                        id={id('select-loading')}
                        label="Recipe"
                        placeholder="Choose a recipe"
                        searchable
                        loading
                        options={[]}
                        value={null}
                        onChange={() => undefined}
                    />
                    {/*
                     * An action-picker: no value, the placeholder always showing, and an action
                     * under "No option matches" — the recipe line table's "Add “…” as new".
                     */}
                    <Select
                        testID={id('select-no-results-action')}
                        id={id('select-no-results-action')}
                        label="Add an ingredient"
                        labelHidden
                        placeholder="Add an ingredient…"
                        searchable
                        options={[
                            { value: 'burghul', label: 'Burghul', description: 'Grains · kg' },
                            { value: 'sumac', label: 'Sumac', description: 'Spices · g' },
                        ]}
                        value={null}
                        onChange={() => undefined}
                        noResultsAction={(typed, close) => (
                            <Button
                                testID={id('select-no-results-action-add')}
                                size="sm"
                                variant="secondary"
                                label={`Add “${typed}” as new`}
                                onPress={close}
                            />
                        )}
                    />
                </FormGrid>
            </Stack>

            {/*
             * BilingualField's two layouts. `row` is the Catalogue's — two 280px fields and
             * nothing else; `stacked` keeps the hints, the missing-Arabic badge and copy-across
             * that every other editor relies on.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Bilingual field
                </Text>
                <BilingualStory prefix={prefix} />
            </Stack>

            {/* Switch: both states, and the disabled one. `role="switch"`, not a checkbox. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Switch
                </Text>
                <SwitchStory prefix={prefix} />
            </Stack>

            {/*
             * DerivedPanel — handoff §6.2's read-only confirmation surface.
             *
             * Both states of the panel are drawn, because the empty one is the one that matters: a
             * nutrient set nobody has recorded must read as absent, never as four zeroes.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Derived, never typed
                </Text>
                <FormSection
                    testID={id('derived-section')}
                    first
                    title="Composition &amp; allergens"
                    aside={<Badge tone="info" icon={null} label="From database" />}
                >
                    <DerivedPanel
                        testID={id('derived-panel')}
                        description="Nutrients and allergen classes resolve from the reference food database on save. They are shown for confirmation and cannot be typed in."
                        figures={SHOWCASE_NUTRIENTS}
                        emptyValue="—"
                        chips={[
                            <Tag key="egg" tone="danger" label="Egg" />,
                            <Tag key="mustard" tone="warning" label="Mustard" />,
                        ]}
                    />
                </FormSection>
                {/*
                 * The outline tile — the recipe's technical sheet and the ingredient's nutrition, a
                 * surface opened *to read* the figures: as wide as its content, primary ink, the
                 * unit right beside the figure, an absent figure dropping back to secondary.
                 */}
                <DerivedPanel
                    testID={id('derived-panel-outline')}
                    variant="outline"
                    figures={SHOWCASE_NUTRIENTS.map((figure, index) =>
                        index === 3 ? { ...figure, value: null } : figure,
                    )}
                    emptyValue="—"
                />
                {/* The same four tiles with nothing behind them — em dashes, never zeroes. */}
                <DerivedPanel
                    testID={id('derived-panel-empty')}
                    description="The same panel on a record with no reference facts."
                    figures={SHOWCASE_NUTRIENTS.map((figure) => ({ ...figure, value: null }))}
                    emptyValue="—"
                    chips={[]}
                />
                {/*
                 * The margin readout is a `QuantityInput readOnly` — the same control the cost
                 * cascade's `Total per kg` already uses two stories down. A derived figure on the
                 * sunken fill is what that variant exists for; a second component for it would have
                 * been the same field with a different name.
                 */}
                <FormGrid testID={id('derived-readout-grid')}>
                    <QuantityInput
                        testID={id('derived-margin')}
                        id={id('derived-margin')}
                        size="sm"
                        readOnly
                        label="Margin on cost"
                        unit="%"
                        hint="B2B against unit price 3.50"
                        value="+20.0"
                        placeholder="—"
                        onChangeText={() => undefined}
                    />
                    <QuantityInput
                        testID={id('derived-margin-empty')}
                        id={id('derived-margin-empty')}
                        size="sm"
                        readOnly
                        label="Margin on cost"
                        unit="%"
                        hint="Needs a B2B price and a unit price"
                        value=""
                        placeholder="—"
                        onChangeText={() => undefined}
                    />
                </FormGrid>
            </Stack>

            {/* SearchInput and QuantityInput at all three sizes, and in every state each has. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Search and quantity
                </Text>
                {/*
                 * Each variant is captioned. `SearchInput`'s own `label` is an accessible name
                 * only — it renders `aria-label` and draws nothing — so a ladder of it is four
                 * boxes a reader cannot tell apart, unlike the `QuantityInput` grid below, whose
                 * labels come from `FormField` and are visible. The caption is what makes this
                 * read as a ladder rather than as the same control four times.
                 */}
                <View className="flex-row flex-wrap gap-3">
                    {INPUT_SIZES.map((size) => (
                        <Stack key={size} space="xs" className="w-[240px]">
                            <Text variant="caption" tone="secondary">
                                size {size}
                            </Text>
                            <SearchInput
                                testID={id(`search-${size}`)}
                                size={size}
                                label={`Search ${size}`}
                                value={search}
                                onChangeText={setSearch}
                                placeholder="Search ingredients"
                            />
                        </Stack>
                    ))}
                    <Stack space="xs" className="w-[240px]">
                        <Text variant="caption" tone="secondary">
                            empty
                        </Text>
                        <SearchInput
                            testID={id('search-empty')}
                            size="sm"
                            label="Search, empty"
                            value=""
                            onChangeText={() => undefined}
                            placeholder="Search ingredients"
                        />
                    </Stack>
                    <Stack space="xs" className="w-[240px]">
                        <Text variant="caption" tone="secondary">
                            disabled
                        </Text>
                        <SearchInput
                            testID={id('search-disabled')}
                            size="sm"
                            label="Search, disabled"
                            value=""
                            onChangeText={() => undefined}
                            placeholder="Search ingredients"
                            disabled
                        />
                    </Stack>
                </View>
                <FormGrid testID={id('quantity-grid')}>
                    {INPUT_SIZES.map((size) => (
                        <QuantityInput
                            key={size}
                            testID={id(`quantity-${size}`)}
                            id={id(`quantity-${size}`)}
                            size={size}
                            label={`Quantity ${size}`}
                            unit="kg"
                            value={quantity}
                            onChangeText={setQuantity}
                            placeholder="0"
                        />
                    ))}
                    <QuantityInput
                        testID={id('quantity-required')}
                        id={id('quantity-required')}
                        size="sm"
                        required
                        label="Unit price"
                        unit="KWD"
                        hint="Two decimal places."
                        value="4.22"
                        placeholder="0.00"
                        onChangeText={() => undefined}
                    />
                    <QuantityInput
                        testID={id('quantity-error')}
                        id={id('quantity-error')}
                        size="sm"
                        label="Waste"
                        unit="%"
                        error="Enter a percentage between 0 and 100."
                        value="140"
                        placeholder="0"
                        onChangeText={() => undefined}
                    />
                    <QuantityInput
                        testID={id('quantity-readonly')}
                        id={id('quantity-readonly')}
                        size="sm"
                        readOnly
                        label="Total per kg"
                        unit="KWD"
                        hint="Derived — read-only on the sunken fill."
                        value="4.5700"
                        placeholder="—"
                        onChangeText={() => undefined}
                    />
                    <QuantityInput
                        testID={id('quantity-disabled')}
                        id={id('quantity-disabled')}
                        size="sm"
                        disabled
                        label="Portions"
                        value="8"
                        placeholder="0"
                        onChangeText={() => undefined}
                    />
                    <QuantityInput
                        testID={id('quantity-empty')}
                        id={id('quantity-empty')}
                        size="sm"
                        label="Shelf life"
                        unit="days"
                        placeholder="0"
                        value=""
                        onChangeText={() => undefined}
                    />
                </FormGrid>
            </Stack>

            {/* The two rebuilt controls that are not a field: the input frame and the checkbox. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Text input and checkbox
                </Text>
                <View className="flex-row flex-wrap gap-3">
                    {INPUT_SIZES.map((size) => (
                        <View key={size} className="w-[240px]">
                            <TextInputField
                                testID={id(`text-input-${size}`)}
                                id={id(`text-input-${size}`)}
                                size={size}
                                label={`Input ${size}`}
                                value="Tahini paste"
                                placeholder="Sumac"
                                onChangeText={() => undefined}
                            />
                        </View>
                    ))}
                    <View className="w-[240px]">
                        <TextInputField
                            testID={id('text-input-error')}
                            id={id('text-input-error')}
                            size="sm"
                            required
                            label="Item"
                            error="Enter an item name."
                            value=""
                            placeholder="Tahini paste"
                            onChangeText={() => undefined}
                        />
                    </View>
                    <View className="w-[240px]">
                        <TextInputField
                            testID={id('text-input-trailing')}
                            id={id('text-input-trailing')}
                            size="sm"
                            label="Yield"
                            hint="The trailing slot sits inside the frame."
                            value="1.700"
                            placeholder="0.000"
                            onChangeText={() => undefined}
                            trailing={
                                <Text variant="mono" tone="secondary">
                                    kg
                                </Text>
                            }
                        />
                    </View>
                    <View className="w-[240px]">
                        <TextInputField
                            testID={id('text-input-disabled')}
                            id={id('text-input-disabled')}
                            size="sm"
                            disabled
                            label="Reference"
                            value="ING-0142"
                            placeholder="ING-0000"
                        />
                    </View>
                </View>
                <Inline space="sm" align="center">
                    <Checkbox
                        testID={id('checkbox')}
                        checked={restricted}
                        onChange={setRestricted}
                        label="Restricted"
                    />
                    <Checkbox
                        testID={id('checkbox-disabled')}
                        checked
                        disabled
                        onChange={() => undefined}
                        label="Disabled"
                    />
                    {/* A table row's selection: the name is spoken, not drawn. */}
                    <Checkbox
                        testID={id('checkbox-label-hidden')}
                        checked={restricted}
                        onChange={setRestricted}
                        label="Select Aioli Sauce 250 g"
                        labelHidden
                    />
                    {/* Select-all over a partly selected list. */}
                    <Checkbox
                        testID={id('checkbox-mixed')}
                        checked={false}
                        mixed
                        onChange={() => undefined}
                        label="Select every entry shown"
                        labelHidden
                    />
                </Inline>
                <Checkbox
                    testID={id('checkbox-error')}
                    checked={false}
                    required
                    error="This must be acknowledged."
                    onChange={() => undefined}
                    label="Required"
                    description="Extra copy under the label."
                />
            </Stack>

            {/*
             * Catalogue stat cards: the four figures a list page opens with, in all four tones.
             * Two are filters and take the hover tint; two are read-only.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Catalogue stat cards
                </Text>
                <CatalogueStatCards testID={id('stat-cards')} cards={SHOWCASE_STAT_CARDS} />
                <Text variant="caption" tone="secondary">
                    pending
                </Text>
                <CatalogueStatCards
                    testID={id('stat-cards-pending')}
                    cards={SHOWCASE_STAT_CARDS}
                    pending
                />
            </Stack>

            <ArrivalStory prefix={prefix} columns={catalogueColumns('list-arrival')} />

            <RecipeCardsStory prefix={prefix} />

            <ColumnPickerStory prefix={prefix} />

            <CommandPaletteStory prefix={prefix} />

            {/*
             * The Catalogue's toolbar, drawn on a full-width ground so its centring is visible.
             * The row holds a 240px search and the status set and nothing else, and it is centred
             * because the stat-card row above it is — a left-hung control row under a centred band
             * reads as the start of a column that never arrives.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Catalogue toolbar
                </Text>
                <CatalogueToolbar
                    testID={id('toolbar')}
                    search={toolbarSearch}
                    onSearchChange={setToolbarSearch}
                    searchLabel="Search the catalogue"
                    searchPlaceholder="Search ingredients"
                    statusLabel="Status"
                    statusSegments={[
                        { value: 'all', label: 'All' },
                        { value: 'live', label: 'Live' },
                        { value: 'draft', label: 'Draft' },
                        { value: 'review', label: 'Review' },
                    ]}
                    status={toolbarStatus}
                    onStatusChange={setToolbarStatus}
                />
            </Stack>

            {/*
             * The same toolbar on a laptop's page, with a filter of the entity's own and the row's
             * actions. Narrowed to 640px so the break is visible: the search and the filters wrap
             * inside their zone, and New keeps the end of the first line — it is never the control
             * left on a line of its own. `onScan` adds the camera button beside the search
             * (ingredient barcodes).
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Catalogue toolbar — filters and actions, 640px
                </Text>
                <View style={{ maxWidth: 640 }}>
                    <CatalogueToolbar
                        testID={id('toolbar-narrow')}
                        search={toolbarSearch}
                        onSearchChange={setToolbarSearch}
                        onScan={(scan) => {
                            setToolbarSearch(scan.data);
                        }}
                        searchLabel="Search the catalogue"
                        searchPlaceholder="Search ingredients"
                        statusLabel="Status"
                        statusSegments={[
                            { value: 'all', label: 'All' },
                            { value: 'live', label: 'Live' },
                            { value: 'draft', label: 'Draft' },
                            { value: 'review', label: 'Review' },
                        ]}
                        status={toolbarStatus}
                        onStatusChange={setToolbarStatus}
                        filters={
                            <SegmentedControl
                                testID={id('toolbar-narrow-layout')}
                                label="Layout"
                                value="table"
                                onChange={() => undefined}
                                items={[
                                    { value: 'table', label: 'Table' },
                                    { value: 'cards', label: 'Cards' },
                                ]}
                            />
                        }
                    >
                        <Button
                            testID={id('toolbar-narrow-create')}
                            label="New"
                            iconStart={<Icon name="plus" size="sm" />}
                            onPress={() => undefined}
                        />
                    </CatalogueToolbar>
                </View>
            </Stack>

            {/*
             * What every list draws under that toolbar: loading, a filter that matched nothing (with
             * the create action a manager gets), a failed listing, and the table with its pager.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Catalogue list body
                </Text>
                {(
                    [
                        ['loading', { isPending: true }],
                        ['filtered', {}],
                        [
                            'failed',
                            { failure: apiFailure('network', { correlationId: 'showcase-0002' }) },
                        ],
                        ['rows', { rows: [1], shown: 25, total: 306, totalPages: 13 }],
                        // Page seven of seventeen: the range counts the walk, not the page, so it
                        // reads 126 rather than 18 for the eleventh time.
                        ['paged', { rows: [1], shown: 18, total: 306, page: 7, totalPages: 17 }],
                    ] as const
                ).map(([state, over]) => (
                    <CatalogueListBody
                        key={state}
                        testID={id(`list-body-${state}`)}
                        list={{ ...LIST_BODY_BASE, ...over }}
                        empty={{ title: 'No ingredients yet', body: 'Add the first one.' }}
                        filteredEmpty={{
                            title: 'Nothing matches',
                            body: 'Clear the filters to see every record.',
                        }}
                        create={{ label: 'New ingredient', onPress: () => undefined }}
                    >
                        <Text tone="secondary">The table goes here.</Text>
                    </CatalogueListBody>
                ))}
            </Stack>

            {/*
             * The workspace frame: the floating green module rail with an amber count on a module
             * holding a queue, the floating white page panel, and the pill top bar. Framed at a fixed height so the shell
             * sits inside the page rather than taking it over; the sidebar itself appears from
             * `lg` up, as it does in the product. The modules and their rail marks are the kitchen's
             * own (`kitchen-chrome.tsx`), so the drawn Lucide set is reviewed here as it ships.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Workspace sidebar
                </Text>
                <View
                    className="overflow-hidden rounded border border-stroke-subtle"
                    style={{ height: 480 }}
                >
                    <AppShell
                        testID={id('sidebar-shell')}
                        variant="workspace"
                        title="Kitchen workspace"
                        sidebarWidth={240}
                        // The rail's foot, as the staff areas fill it: the avatar alone.
                        // The whole frame has its own page, `/showcase-admin-frame`.
                        railEnd={
                            <>
                                <RailAccount
                                    name="Hala"
                                    detail="Owner · Main kitchen"
                                    label="Hala, account"
                                    menuLabel="Account"
                                    signOutLabel="Sign out"
                                    onSignOut={() => undefined}
                                    testID={id('sidebar-account')}
                                />
                            </>
                        }
                        // The workspace switcher: the bottom bar under the page, not a rail module.
                        bottomNavigation={[
                            {
                                key: 'area-customer',
                                label: 'Home',
                                icon: 'store',
                                onPress: () => undefined,
                            },
                            {
                                key: 'area-kitchen',
                                label: 'Kitchen',
                                icon: 'utensils',
                                active: true,
                                onPress: () => undefined,
                            },
                            {
                                key: 'area-kds',
                                label: 'Kitchen display',
                                icon: 'monitor',
                                onPress: () => undefined,
                            },
                            {
                                key: 'profile',
                                label: 'Profile',
                                icon: 'userCircle',
                                onPress: () => undefined,
                            },
                        ]}
                        navigation={[
                            {
                                key: 'home',
                                label: 'Overview',
                                icon: 'dashboard',
                                active: true,
                                onPress: () => undefined,
                            },
                            {
                                key: 'orderDesk',
                                label: 'Order desk',
                                group: 'Order desk',
                                groupIcon: 'receipt',
                                onPress: () => undefined,
                            },
                            {
                                key: 'review',
                                label: 'Review',
                                group: 'Workbench',
                                groupIcon: 'clipboardCheck',
                                count: 3,
                                onPress: () => undefined,
                            },
                            {
                                key: 'ingredients',
                                label: 'Ingredients',
                                group: 'Catalogue',
                                groupIcon: 'chefHat',
                                onPress: () => undefined,
                            },
                            {
                                key: 'recipes',
                                label: 'Recipes',
                                group: 'Catalogue',
                                groupIcon: 'chefHat',
                                onPress: () => undefined,
                            },
                            {
                                key: 'price-lists',
                                label: 'Price lists',
                                group: 'Commercial',
                                groupIcon: 'tag',
                                onPress: () => undefined,
                            },
                            {
                                key: 'batch',
                                label: 'Batch planner',
                                group: 'Operations',
                                groupIcon: 'package',
                                onPress: () => undefined,
                            },
                            {
                                key: 'team',
                                label: 'Team',
                                group: 'Access',
                                groupIcon: 'shield',
                                onPress: () => undefined,
                            },
                        ]}
                    >
                        <Text tone="secondary">Page content</Text>
                    </AppShell>
                </View>
            </Stack>

            {/*
             * The driver shell: the run sheet scrolls above the thumb-reachable tabs (HA-25). Framed
             * shorter than its content on purpose — the last row must be reachable by scrolling,
             * and never sit under the tab bar.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Driver shell
                </Text>
                <View
                    className="overflow-hidden rounded border border-stroke-subtle"
                    style={{ height: 320 }}
                >
                    <AppShell
                        testID={id('driver-shell')}
                        variant="driver"
                        navigation={[
                            {
                                key: 'runs',
                                label: 'Deliveries',
                                icon: 'bike',
                                active: true,
                                onPress: () => undefined,
                            },
                            {
                                key: 'profile',
                                label: 'Profile',
                                icon: 'user',
                                onPress: () => undefined,
                            },
                        ]}
                    >
                        <Stack space="sm" className="p-4">
                            {['Run 1', 'Run 2', 'Run 3', 'Run 4', 'Run 5'].map((run) => (
                                <Card key={run} padding="md">
                                    <Text variant="bodyStrong">{run}</Text>
                                </Card>
                            ))}
                        </Stack>
                    </AppShell>
                </View>
            </Stack>

            {/*
             * The read-only record page behind every kitchen-admin row's View
             * (`IngredientView.dc.html`): a main column of cards beside a status rail, which drops
             * under the main column below `xl`. It opens as a pop-up over its list, as every View
             * does, so here it opens from a press; its actions are inert.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Record view page
                </Text>
                <OpenOnPress label="Open the record view" testID={id('record-view-open')}>
                    {(close) => (
                        <RecordViewPage
                            testID={id('record-view')}
                            media={
                                // Public domain, so the card carries no credit; the credited case is below.
                                <RecordPhoto
                                    assetId="ingredient-tahini"
                                    label="Tahini paste"
                                    shape="square"
                                    testID={id('record-view-photo')}
                                />
                            }
                            onBack={close}
                            kind="Ingredient"
                            reference="ING-0142"
                            title="Tahini paste"
                            status={{ label: 'Live', tone: 'success' }}
                            fieldsTitle="Identification"
                            fieldsSubtitle="Catalogue record and costing"
                            fields={[
                                // The table's own column names — a view names a field what its column does.
                                { key: 'reference', label: 'Id', value: 'ING-0142', mono: true },
                                { key: 'name', label: 'Item', value: 'Tahini paste' },
                                { key: 'category', label: 'Category', value: 'Sauces' },
                                { key: 'unit', label: 'Unit', value: 'kg' },
                                { key: 'cost', label: 'Unit price', value: 'AED 4.57', mono: true },
                                { key: 'sellable', label: 'Available for sale', value: 'No' },
                            ]}
                            sections={[
                                {
                                    key: 'nutrition',
                                    title: 'Nutrition per 100 g',
                                    subtitle: 'Share of the adult reference intake, 2,000 kcal',
                                    content: (
                                        <Stack space="sm">
                                            <MeterBar
                                                label="Energy"
                                                value={595}
                                                target={2000}
                                                unit="kcal"
                                            />
                                            <MeterBar
                                                label="Protein"
                                                value={17}
                                                target={50}
                                                unit="g"
                                            />
                                            <MeterBar label="Fat" value={54} target={70} unit="g" />
                                        </Stack>
                                    ),
                                },
                            ]}
                            statusLines={['Updated 3 days ago by Dina Haddad', 'Version 7']}
                            // `statusContent` — a node above the action, as the order desk draws its
                            // driver's word beside Fulfil.
                            statusContent={
                                <Text variant="caption" tone="primary">
                                    Two open recipes use this ingredient.
                                </Text>
                            }
                            chipsLabel="Allergens & diets"
                            chipsSourceBadge="From database"
                            chipsCaption="Resolved from the ingredient database. Correct it on the record itself, not here."
                            chips={[
                                { key: 'sesame', label: 'Sesame', tone: 'danger' },
                                { key: 'vegan', label: 'Vegan', tone: 'brand' },
                            ]}
                            rail={[
                                {
                                    key: 'sourcing',
                                    title: 'Pack & sourcing',
                                    content: (
                                        <RecordWindowFieldGrid
                                            fields={[
                                                {
                                                    key: 'purchase',
                                                    label: 'Purchase unit',
                                                    value: 'Tub',
                                                },
                                                {
                                                    key: 'pack',
                                                    label: 'Pack contents',
                                                    value: '5 kg',
                                                    mono: true,
                                                },
                                            ]}
                                        />
                                    ),
                                },
                            ]}
                            primaryAction={{ label: 'Edit ingredient', onPress: () => undefined }}
                        />
                    )}
                </OpenOnPress>
            </Stack>

            {/*
             * The Workbench pass (design_handoff_workbench): the centred record window that retired
             * the side drawer, the header count strip, the derived chip panel, the drawn icons and
             * the picker fields whose drawn button is the OS picker's trigger.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Record window
                </Text>
                <Inline space="sm" align="center">
                    <Button
                        testID={id('record-window-open')}
                        size="sm"
                        variant="secondary"
                        label="Open the record window"
                        onPress={() => setRecordOpen(true)}
                    />
                    <Icon name="eye" size="sm" className="text-content-secondary" />
                    <Icon name="pen" size="sm" className="text-content-secondary" />
                    <Icon name="archive" size="sm" className="text-content-secondary" />
                    <Icon name="calendar" size="sm" className="text-content-secondary" />
                    <Icon name="clock" size="sm" className="text-content-secondary" />
                    <Icon name="more" size="sm" className="text-content-secondary" />
                </Inline>
                <RecordWindow
                    testID={id('record-window')}
                    open={recordOpen}
                    onClose={() => setRecordOpen(false)}
                    title="Zaatar blend, house"
                    kind="Ingredient"
                    status={{ label: 'Blocked', tone: 'danger' }}
                    note="Nothing is resolved from this window."
                    fields={[
                        { key: 'reference', label: 'Reference', value: 'ING-0412', mono: true },
                        { key: 'family', label: 'Family', value: 'Ingredients' },
                        { key: 'updated', label: 'Last changed', value: '2 days ago' },
                        { key: 'publication', label: 'Publication', value: 'Blocked' },
                    ]}
                    chipsLabel="Why it is here"
                    chipsCaption="A reason clears when the record itself is corrected."
                    chips={[
                        { key: 'q', label: 'Quarantined — publication refused' },
                        { key: 'a', label: '2 allergen mappings are unverified' },
                    ]}
                    primaryAction={{
                        label: 'Open the record',
                        onPress: () => setRecordOpen(false),
                    }}
                />
                <Text variant="section" tone="secondary">
                    List summary cards
                </Text>
                <ListSummaryCards
                    testID={id('summary-cards')}
                    cards={[
                        {
                            key: 'shown',
                            label: 'Shown',
                            count: 6,
                            value: '6',
                            unit: 'of 6',
                            caption: '3 families',
                        },
                        {
                            key: 'blocked',
                            label: 'Blocked',
                            count: 2,
                            value: '2',
                            unit: 'records',
                            caption: 'publication refused',
                            tone: 'danger',
                        },
                        {
                            key: 'zero',
                            label: 'Blocked (zero)',
                            count: 0,
                            value: '0',
                            unit: 'records',
                            caption: 'a zero is never red',
                            tone: 'danger',
                        },
                    ]}
                />
                <DerivedChipPanel
                    testID={id('derived-chips')}
                    label="Allergens"
                    badge="From database"
                    chips={[
                        { key: 'sesame', label: 'Sesame' },
                        { key: 'milk', label: 'Milk' },
                    ]}
                    caption="Resolved from the ingredient database."
                />
                <Inline space="sm" align="end" wrap>
                    <PickerField
                        kind="month"
                        testID={id('picker-month')}
                        label="From month"
                        value={pickerMonth}
                        onChange={setPickerMonth}
                    />
                    <PickerField
                        kind="date"
                        testID={id('picker-date')}
                        label="Raised from"
                        value={pickerDate}
                        onChange={setPickerDate}
                    />
                    {/* Time: typed (930 → 09:30) or picked from its panel; a bound greys the rest. */}
                    <TimeField
                        testID={id('picker-time')}
                        label="Opens"
                        value={pickerTime}
                        onChange={setPickerTime}
                    />
                    <TimeField
                        testID={id('time-min')}
                        label="Closes (after opening)"
                        value=""
                        min={pickerTime === '' ? undefined : pickerTime}
                        onChange={() => undefined}
                    />
                    <TimeField
                        testID={id('time-error')}
                        label="Cut-off"
                        value="25:00"
                        error="Enter a time as HH:mm, for example 09:30."
                        onChange={() => undefined}
                    />
                    <TimeField
                        testID={id('time-disabled')}
                        label="Closed"
                        value="09:00"
                        disabled
                        onChange={() => undefined}
                    />
                    {/* The page words the value, and an empty date says what it means. */}
                    <View className="w-[132px]">
                        <PickerField
                            kind="date"
                            testID={id('picker-date-display')}
                            label="Until"
                            value={pickerDate}
                            onChange={setPickerDate}
                            displayValue={pickerDate === '' ? 'Open-ended' : pickerDate}
                            fullWidth
                        />
                    </View>
                </Inline>
            </Stack>

            {/*
             * Pagination on this ladder: the design's 24px pill, not the customer 44px pager. The
             * comfortable one is in the navigation section above; the difference is the whole point.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Pagination
                </Text>
                <Pagination
                    testID={id('pagination')}
                    page={3}
                    totalPages={10}
                    onPageChange={() => undefined}
                    label="Pages"
                />
                {/* The list footer: the range in the pager's own box, its figures picked out. */}
                <CataloguePager
                    testID={id('catalogue-pager')}
                    page={1}
                    totalPages={2}
                    onPageChange={() => undefined}
                    label="Pages"
                />
            </Stack>

            {/* DataList: the three row heights, a header slot per §4.3, and the empty state. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Data list
                </Text>
                {/*
                 * Captioned for the same reason as the search ladder: `DataList`'s `label` is the
                 * list's accessible name, not a caption, so three densities over identical rows
                 * render as the same table three times to anyone looking rather than measuring.
                 */}
                {ROW_DENSITIES.map((density) => (
                    <Stack key={density} space="xs">
                        <Text variant="caption" tone="secondary">
                            density {density}
                        </Text>
                        <DataList
                            testID={id(`data-list-${density}`)}
                            label={`Ingredients, ${density}`}
                            density={density}
                            columns={catalogueColumns(`list-${density}`)}
                            rows={CATALOGUE_ROWS}
                            rowKey={(row) => row.key}
                            onRowPress={(row) => setPressedRow(row.key)}
                        />
                    </Stack>
                ))}
                <Text variant="caption" tone="secondary">
                    framed
                </Text>
                {/*
                 * The Catalogue's frame, as `CatalogueList` draws it: the header takes the top
                 * corners and the last row the bottom ones; no row draws a rule of its own.
                 */}
                <View className="flex-col rounded-panel border border-brand-100 bg-surface-raised shadow-elevation-card">
                    <DataList
                        testID={id('data-list-framed')}
                        label="Ingredients, framed"
                        framed
                        columns={catalogueColumns('list-framed')}
                        rows={CATALOGUE_ROWS}
                        rowKey={(row) => row.key}
                        onRowPress={(row) => setPressedRow(row.key)}
                        // A pick list: the pressed row stays tinted as the choice.
                        isRowSelected={(row) => row.key === pressedRow}
                    />
                </View>
                <Text testID={id('data-list-pressed')} variant="caption" tone="secondary">
                    Last row pressed: {pressedRow ?? 'none'}
                </Text>
                <Text variant="caption" tone="secondary">
                    framed, with a row note
                </Text>
                {/*
                 * `rowNote`: a line under one row — an editable row's problem said for the row, so
                 * no field grows taller and none of the row's fields move out of line.
                 */}
                <View className="flex-col rounded-panel border border-brand-100 bg-surface-raised shadow-elevation-card">
                    <DataList
                        testID={id('data-list-noted')}
                        label="Ingredients, with a row note"
                        framed
                        columns={catalogueColumns('list-noted')}
                        rows={CATALOGUE_ROWS}
                        rowKey={(row) => row.key}
                        rowNote={(row) =>
                            row.key === CATALOGUE_ROWS[0]?.key ? (
                                <Text variant="caption" tone="danger" role="alert">
                                    Give both ends of the energy band.
                                </Text>
                            ) : null
                        }
                    />
                </View>
                <DataList
                    testID={id('data-list-empty')}
                    label="Ingredients, empty"
                    columns={catalogueColumns('list-empty')}
                    rows={[]}
                    rowKey={(row) => row.key}
                    emptyState={
                        <Text variant="caption" tone="secondary">
                            No ingredient matches “zaatar”.
                        </Text>
                    }
                />
            </Stack>

            {/* ListItem: the row the list collapses to below `md`. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    List item
                </Text>
                <ListItem
                    testID={id('list-item')}
                    title="Tahini paste"
                    description="Blended sesame, chilled."
                    meta={
                        <Inline space="xs">
                            <Text variant="caption" tone="secondary">
                                Sauces
                            </Text>
                            <Text variant="caption" tone="secondary">
                                ·
                            </Text>
                            <Text variant="caption" tone="secondary">
                                kg
                            </Text>
                        </Inline>
                    }
                    metric={<Text variant="mono">4.5700</Text>}
                    leading={<Icon name="eye" size="sm" />}
                    trailing={<StatusBadge status="live" label="Live" />}
                    chevron
                    onPress={() => undefined}
                />
                <ListItem
                    testID={id('list-item-selected')}
                    title="Selected"
                    description="Carries the selected tint."
                    selected
                    onPress={() => undefined}
                />
                <ListItem
                    testID={id('list-item-disabled')}
                    title="Disabled"
                    description="Not pressable."
                    disabled
                    onPress={() => undefined}
                />
                <ListItem
                    testID={id('list-item-static')}
                    title="Static"
                    description="No onPress, so no chevron and no target."
                />
            </Stack>

            {/*
             * Row photographs. The spec names each row's picture once (`thumbnail`) and
             * `CatalogueList` draws it: 20px inside the wide table's title cell, 32px on the
             * narrow row's leading edge beside the status badge. Both shapes are drawn here,
             * because the showcase is wide enough that `CatalogueList` alone would only ever
             * show the first.
             */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Catalogue row photographs
                </Text>
                <CatalogueList
                    testID={id('catalogue-photos')}
                    label="Ingredients, with photographs"
                    columns={CATALOGUE_PHOTO_COLUMNS}
                    rows={CATALOGUE_ROWS}
                    rowKey={(row) => row.key}
                    rowActionsLabel="Row actions"
                />
                <View className="flex-col rounded-panel border border-brand-100 bg-surface-raised">
                    <CatalogueListItem
                        testID={id('catalogue-photos-narrow')}
                        title="Zaatar blend"
                        media={
                            <RowThumbnail
                                assetId="ingredient-zaatar"
                                seed="zaatar"
                                label="Zaatar blend"
                                size="narrow"
                                testID={id('catalogue-photos-narrow-image')}
                            />
                        }
                        status={<StatusBadge status="draft" label="Draft" />}
                        meta={['ING-0207', 'spice']}
                        actionsLabel="Row actions"
                    />
                </View>
                {/* A dish's rail card: the wide shape, and a CC BY photograph, so its credit. */}
                <View className="max-w-[400px]">
                    <RecordPhoto
                        assetId="recipe-marinated-chicken-breast"
                        label="Marinated chicken breast"
                        shape="wide"
                        testID={id('record-photo-wide')}
                    />
                </View>
            </Stack>

            {/* Overlays. Dropdown is the mechanism; Menu is Dropdown plus a list. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Dropdown and menu
                </Text>
                <Inline space="sm" align="center">
                    <Dropdown
                        testID={id('dropdown')}
                        label="Fields"
                        role="dialog"
                        trigger={({ triggerProps, toggle }) => (
                            <Button
                                {...triggerProps}
                                testID={id('dropdown-trigger')}
                                size="sm"
                                variant="secondary"
                                label="Fields"
                                iconEnd={<Icon name="filter" size="sm" />}
                                onPress={toggle}
                            />
                        )}
                    >
                        {({ close }) => (
                            <Stack space="xs">
                                <Text variant="micro" tone="secondary">
                                    Visible fields
                                </Text>
                                <Checkbox
                                    testID={id('dropdown-checkbox')}
                                    checked
                                    onChange={() => undefined}
                                    label="Reference"
                                />
                                <Button
                                    testID={id('dropdown-close')}
                                    size="sm"
                                    variant="ghost"
                                    label="Done"
                                    onPress={close}
                                />
                            </Stack>
                        )}
                    </Dropdown>
                    <Dropdown
                        testID={id('dropdown-end')}
                        label="Results"
                        role="listbox"
                        align="end"
                        trigger={({ triggerProps, toggle }) => (
                            <Button
                                {...triggerProps}
                                testID={id('dropdown-end-trigger')}
                                size="sm"
                                variant="secondary"
                                label="align end"
                                onPress={toggle}
                            />
                        )}
                    >
                        <Text variant="caption">Anchored to the trailing edge.</Text>
                    </Dropdown>
                    {columnMenu('standalone')}
                    <Menu
                        testID={id('menu-commands')}
                        label="Row actions"
                        align="end"
                        sections={[
                            {
                                label: 'Record',
                                items: [
                                    {
                                        key: 'view',
                                        label: 'View',
                                        icon: 'eye',
                                        onSelect: () => undefined,
                                    },
                                    {
                                        key: 'edit',
                                        label: 'Edit',
                                        onSelect: () => undefined,
                                    },
                                    {
                                        key: 'refresh',
                                        label: 'Disabled',
                                        icon: 'refresh',
                                        disabled: true,
                                        onSelect: () => undefined,
                                    },
                                ],
                            },
                            {
                                items: [
                                    {
                                        key: 'archive',
                                        label: 'Archive',
                                        tone: 'danger',
                                        onSelect: () => undefined,
                                    },
                                ],
                            },
                        ]}
                        trigger={({ triggerProps, toggle }) => (
                            <IconButton
                                {...triggerProps}
                                testID={id('menu-commands-trigger')}
                                size="sm"
                                variant="ghost"
                                label="More"
                                icon={<Icon name="more" size="sm" />}
                                onPress={toggle}
                            />
                        )}
                    />
                </Inline>
            </Stack>

            {/* Table's row ladder, which the Catalogue's density control drives. */}
            <Stack space="xs">
                <Text variant="section" tone="secondary">
                    Table density
                </Text>
                {TABLE_ROW_SIZES.map((rowSize) => (
                    <Table
                        key={rowSize}
                        testID={id(`table-${rowSize}`)}
                        rowSize={rowSize}
                        caption={`Nutrients, ${rowSize}`}
                        columns={PASS_TABLE_COLUMNS}
                        rows={NUTRIENT_ROWS}
                        rowKey={(row) => row.key}
                    />
                ))}
            </Stack>
        </Stack>
    );
}

/**
 * The design-system showcase.
 *
 * This page is the Playwright and axe target: every component appears at least once, in every
 * variant that changes its markup, and the locale and theme toggles let one browser session cover
 * English/Arabic × light/dark. If a component cannot be reached from here it is not covered, which
 * is why the variant lists are iterated from the exported constants rather than hand-written.
 */
export function ShowcaseScreen() {
    const { t } = useTranslation();
    const { locale, setLocale } = useLocale();
    const { colorScheme, toggleColorScheme } = useColorScheme();
    const toast = useToast();

    const [dialogOpen, setDialogOpen] = useState(false);
    const [squareDialogOpen, setSquareDialogOpen] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [endDrawerOpen, setEndDrawerOpen] = useState(false);
    const [sheetOpen, setSheetOpen] = useState(false);
    const [checked, setChecked] = useState(false);
    const [densityTab, setDensityTab] = useState('description');
    const [densityRestricted, setDensityRestricted] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const [filtered, setFiltered] = useState<string | null>(null);
    const [sortKey, setSortKey] = useState<NutrientSortKey>('name');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [text, setText] = useState('');
    const [otp, setOtp] = useState('');
    const [tab, setTab] = useState('overview');
    const [showcasePage, setShowcasePage] = useState(18);
    const [segment, setSegment] = useState('overview');
    const [portion, setPortion] = useState<number | null>(2);
    const [range, setRange] = useState<RangeValue>({ min: 300, max: 700 });
    const [ceiling, setCeiling] = useState<number | null>(700);
    const [floor, setFloor] = useState<number | null>(null);
    const [filterOn, setFilterOn] = useState(true);
    const [startDate, setStartDate] = useState<string | null>('2026-08-03');
    const [boundDate, setBoundDate] = useState('');
    const [replays, setReplays] = useState(0);
    const [kitchenQuery, setKitchenQuery] = useState('');
    const [kitchenStatuses, setKitchenStatuses] = useState<readonly PublishableStatus[]>(['draft']);

    const options = [1, 2, 3].map((index) => ({
        value: `option-${index}`,
        label: t('designSystem:showcase.sampleOption', { index }),
    }));

    /** Long enough that filtering it is worth doing, which is the point of the story. */
    const manyOptions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((index) => ({
        value: `filtered-option-${index}`,
        label: t('designSystem:showcase.sampleOption', { index }),
        description: t('designSystem:showcase.sampleHint'),
    }));

    const tabs = [
        {
            value: 'overview',
            label: t('designSystem:showcase.tabOverview'),
            testID: 'showcase-tab-overview',
        },
        {
            value: 'nutrition',
            label: t('designSystem:showcase.tabNutrition'),
            testID: 'showcase-tab-nutrition',
        },
        {
            value: 'delivery',
            label: t('designSystem:showcase.tabDelivery'),
            testID: 'showcase-tab-delivery',
        },
    ];

    const columns: readonly TableColumn<NutrientRow>[] = [
        {
            key: 'name',
            header: t('designSystem:showcase.tableColumnName'),
            rowHeader: true,
            flex: 2,
            render: (row) => <Text variant="label">{row.name}</Text>,
        },
        {
            key: 'amount',
            header: t('designSystem:showcase.tableColumnAmount'),
            numeric: true,
            // The one figure a reader compares down the column, so it carries the display face.
            primary: true,
            render: (row) => <Text align="end">{row.amount}</Text>,
        },
        {
            key: 'target',
            header: t('designSystem:showcase.tableColumnTarget'),
            numeric: true,
            render: (row) => <Text align="end">{row.target}</Text>,
        },
    ];

    const sortableColumns: readonly TableColumn<NutrientRow>[] = columns.map((column) => ({
        ...column,
        sortable: true,
    }));

    const sortedNutrientRows = [...NUTRIENT_ROWS].sort((left, right) => {
        const comparison = left[sortKey].localeCompare(right[sortKey], locale, { numeric: true });
        return sortDirection === 'asc' ? comparison : -comparison;
    });

    return (
        <PageTransition testID="showcase-page">
            <Stack testID="showcase-screen" space="lg">
                <Stack space="xs">
                    <Heading level={1} testID="showcase-title">
                        {t('designSystem:showcase.title')}
                    </Heading>
                    <Text tone="secondary">{t('designSystem:showcase.subtitle')}</Text>
                    <Inline space="sm">
                        <Button
                            testID="showcase-toggle-locale"
                            size="sm"
                            variant="secondary"
                            label={t('designSystem:controls.toggleLocale')}
                            onPress={() => {
                                void setLocale(locale.startsWith('ar') ? 'en' : 'ar');
                            }}
                        />
                        <Button
                            testID="showcase-toggle-theme"
                            size="sm"
                            variant="secondary"
                            label={t('designSystem:controls.toggleTheme')}
                            onPress={toggleColorScheme}
                        />
                        <Badge
                            testID="showcase-theme"
                            tone="info"
                            label={t('designSystem:controls.currentTheme', {
                                theme: colorScheme ?? 'light',
                            })}
                        />
                    </Inline>
                </Stack>

                <Section id="typography" title={t('designSystem:showcase.sections.typography')}>
                    <Heading level={1}>Heading 1</Heading>
                    <Heading level={2}>Heading 2</Heading>
                    <Heading level={3}>Heading 3</Heading>
                    <Heading level={4}>Heading 4</Heading>
                    <Text variant="body">{t('designSystem:spike.sample.latin')}</Text>
                    <Text variant="bodyStrong">{t('designSystem:spike.sample.arabic')}</Text>
                    <Text variant="caption" tone="secondary">
                        {t('designSystem:spike.sample.digits')}
                    </Text>
                    {/* `display` is the one variant that names a face — the KPI figure. */}
                    <Text testID="showcase-display-figure" variant="display">
                        96%
                    </Text>
                    <Text variant="caption" tone="secondary">
                        {`Body ${typefaces.body.family} · display ${typefaces.display.family} · Arabic ${typefaces.arabic.family}`}
                    </Text>
                    <Inline space="sm">
                        <Badge label="Inline" tone="neutral" icon={null} />
                        <Badge label="items" tone="neutral" icon={null} />
                        <Badge label="wrap" tone="neutral" icon={null} />
                    </Inline>
                </Section>

                {/* Read from `palette` itself, so this is what the one place currently says. */}
                <Section id="palette" title="Palette — mood board Option 02">
                    <Inline space="md">
                        {Object.entries(palette).map(([name, value]) => (
                            <View
                                key={name}
                                testID={`showcase-palette-${name}`}
                                className="w-32 gap-1"
                            >
                                <View
                                    className="h-12 rounded-lg border border-stroke-subtle"
                                    style={{ backgroundColor: value }}
                                />
                                <Text variant="label">{name}</Text>
                                <Text variant="caption" tone="secondary">
                                    {value}
                                </Text>
                            </View>
                        ))}
                    </Inline>
                </Section>

                <Section id="density" title="Density — the admin ladder">
                    {/*
                     * The two ladders, one above the other, because the only way to review this
                     * change is to compare them. Above: `comfortable`, the customer surfaces, with
                     * the 44px touch floor intact and Inter throughout. Below: `compact`, wrapped
                     * in `DensityProvider`, where every control resolves its height from
                     * `controlHeight` (28 / 32 / 36), corners are 4px on controls and 8px on the
                     * panel, cards are flat, and the type is the role ramp in Schibsted Grotesk
                     * with IBM Plex Mono on the figure.
                     *
                     * What to check: the compact row's three buttons step 28/32/36 and nothing in
                     * it is 44; the admin faces appear *only* below the divider; the flat card
                     * still reads as a panel without a shadow.
                     */}
                    <Stack space="sm">
                        <Text variant="caption" tone="secondary">
                            Comfortable — customer surfaces, 44px floor
                        </Text>
                        <Inline space="sm">
                            {BUTTON_SIZES.map((size) => (
                                <Button
                                    key={size}
                                    testID={`showcase-density-comfortable-${size}`}
                                    size={size}
                                    variant="secondary"
                                    label={size}
                                    onPress={() => undefined}
                                />
                            ))}
                            <Badge label="Draft" tone="warning" />
                        </Inline>
                    </Stack>

                    <DensityProvider value="compact">
                        <Stack space="sm">
                            <Text variant="caption" tone="secondary">
                                Compact — kitchen admin, controlHeight
                            </Text>
                            <Breadcrumbs
                                testID="showcase-density-trail"
                                items={[
                                    {
                                        key: 'catalogue',
                                        label: 'Catalogue',
                                        onPress: () => undefined,
                                    },
                                    { key: 'ingredients', label: 'Ingredients' },
                                ]}
                            />
                            <Inline space="sm">
                                {BUTTON_SIZES.map((size) => (
                                    <Button
                                        key={size}
                                        testID={`showcase-density-compact-${size}`}
                                        size={size}
                                        variant="secondary"
                                        label={size}
                                        onPress={() => undefined}
                                    />
                                ))}
                                <Button
                                    testID="showcase-density-primary"
                                    label="New ingredient"
                                    iconStart={<Icon name="plus" size="sm" />}
                                    onPress={() => undefined}
                                />
                                <IconButton
                                    testID="showcase-density-more"
                                    label="More"
                                    variant="secondary"
                                    size="sm"
                                    icon={<Icon name="more" size="sm" />}
                                    onPress={() => undefined}
                                />
                                <Badge label="Draft" tone="warning" />
                                <Badge label="From database" tone="info" />
                            </Inline>
                            <Tabs
                                testID="showcase-density-tabs"
                                label="Recipe"
                                items={[
                                    { value: 'description', label: 'Description' },
                                    { value: 'production', label: 'Production' },
                                    { value: 'costing', label: 'Costing' },
                                ]}
                                value={densityTab}
                                onChange={setDensityTab}
                            />
                            {/*
                             * `Table` on the admin, because its header is density-aware now and
                             * nothing on this page showed that. It used to draw 12px bold Inter
                             * capitals while `DataList` — three sections down, often on the same
                             * Catalogue screen — drew the `micro` step in Schibsted. Compare this
                             * header row with the §data table's: one shape, two densities.
                             */}
                            <Table
                                testID="showcase-density-table"
                                rowSize="sm"
                                caption={t('designSystem:showcase.tableAdminCaption')}
                                columns={columns}
                                rows={NUTRIENT_ROWS}
                                rowKey={(row) => row.key}
                            />
                            <Card testID="showcase-density-card" tone="raised" padding="md">
                                {/*
                                 * One face for words, one for figures, and nothing in capitals.
                                 *
                                 * This trio is what the pass collapsed. The eyebrow used to be one
                                 * of five shapes for the same job: `micro`; `label` or `caption`
                                 * with open capitals; a hand-written bold-capitals class. And the
                                 * field label under it was 14px Inter beside a 13px Schibsted
                                 * section title. Read down the card: the eyebrow, the label and
                                 * the checkbox are one family at three steps, and only the figure
                                 * states another.
                                 */}
                                <Text variant="micro" tone="secondary">
                                    Unit price
                                </Text>
                                <Text variant="mono">12.500</Text>
                                <Text variant="caption" tone="secondary">
                                    Flat panel, 8px corner, no elevation.
                                </Text>
                                <TextInputField
                                    testID="showcase-density-input"
                                    size="sm"
                                    label="Item"
                                    placeholder="Zaatar"
                                />
                                <Checkbox
                                    testID="showcase-density-checkbox"
                                    checked={densityRestricted}
                                    onChange={setDensityRestricted}
                                    label="Restricted"
                                />
                            </Card>
                            {/*
                             * The empty table on a desk page. What to check: the block is the
                             * panel radius and a 16px inset with a 16px title — the size of the
                             * toolbar above it — where the comfortable one under "States" is a
                             * 32px-inset, 20px-title hero.
                             */}
                            <EmptyState
                                testID="showcase-density-empty"
                                title={t('auth:devices.empty')}
                                body={t('auth:devices.emptyBody')}
                                actions={
                                    <Button
                                        testID="showcase-density-empty-clear"
                                        size="sm"
                                        variant="secondary"
                                        label="Clear the filters"
                                        onPress={() => undefined}
                                    />
                                }
                            />
                        </Stack>
                    </DensityProvider>
                </Section>

                <Section id="catalogue-comfortable" title="Catalogue components — comfortable">
                    {/*
                     * The same stories twice. This copy takes the default density, which is what
                     * the customer surfaces render: the 44px floor still applies, and the ramp's
                     * shared variant names resolve to the shipped 12/14/16px scale.
                     */}
                    <CataloguePassStories prefix="showcase-pass-comfortable" />
                </Section>

                <Section id="catalogue-compact" title="Catalogue components — compact">
                    {/*
                     * And under `DensityProvider`, which is the kitchen admin: every control
                     * resolves its height from `controlHeight` (28 / 32 / 36) and nothing in here
                     * is 44px, corners are 4px on controls and 8px on panels, and the type is the
                     * role ramp. Compare the two blocks side by side — that comparison is the
                     * review gate this section exists for.
                     */}
                    <DensityProvider value="compact">
                        <CataloguePassStories prefix="showcase-pass-compact" />
                    </DensityProvider>
                </Section>

                <Section id="actions" title={t('designSystem:showcase.sections.actions')}>
                    <Inline space="sm">
                        {BUTTON_VARIANTS.map((variant) => (
                            <Button
                                key={variant}
                                testID={`showcase-button-${variant}`}
                                variant={variant}
                                label={variant}
                                onPress={() => undefined}
                            />
                        ))}
                    </Inline>
                    <Inline space="sm">
                        {BUTTON_SIZES.map((size) => (
                            <Button
                                key={size}
                                testID={`showcase-button-size-${size}`}
                                size={size}
                                label={size}
                                iconEnd={<Icon name="chevronEnd" />}
                                onPress={() => undefined}
                            />
                        ))}
                    </Inline>
                    <Inline space="sm">
                        <Button
                            testID="showcase-button-loading"
                            loading
                            label="loading"
                            onPress={() => undefined}
                        />
                        <Button
                            testID="showcase-button-loading-secondary"
                            variant="secondary"
                            loading
                            label="loading"
                            onPress={() => undefined}
                        />
                        <Button
                            testID="showcase-button-disabled"
                            disabled
                            label="disabled"
                            onPress={() => undefined}
                        />
                        {/*
                         * Disabled with a reason: the hint still floats under it on hover (web),
                         * which is how the resale editor's Archive says why it cannot be pressed.
                         */}
                        <Button
                            testID="showcase-button-disabled-hint"
                            variant="quiet"
                            disabled
                            label="disabled + hint"
                            hint="Save the item first. Only a saved item can be archived."
                            onPress={() => undefined}
                        />
                        <IconButton
                            testID="showcase-icon-button"
                            label={t('common:action.close')}
                            icon={<Icon name="close" />}
                            onPress={() => undefined}
                        />
                    </Inline>
                    {/*
                     * The emphasis order the shells now use, shown as a row so it can be judged as
                     * one. The thing to check is that the eye lands on Basket and not on Sign out
                     * — the inversion is the point, and it is only visible in company.
                     *
                     * Account and Basket lead, and the utilities follow them rather than opening
                     * the row: what a person came to do sits before what they occasionally need to
                     * change. The account control carries the person's own `displayName`, so this
                     * sample uses a name rather than "My home" — a generic label here would show
                     * the wrong shape, since a name is usually the longest item in the row.
                     */}
                    <Inline space="xs" align="center">
                        <Button
                            testID="showcase-emphasis-my-home"
                            size="sm"
                            variant="ghost"
                            label="Sam Kovacs"
                            onPress={() => undefined}
                        />
                        <Button
                            testID="showcase-emphasis-basket"
                            size="sm"
                            variant="primary"
                            label="Basket"
                            iconEnd={
                                <View className="rounded-full bg-surface-raised px-2 py-0.5">
                                    <RNText className="text-xs font-bold text-surface-brand">
                                        3
                                    </RNText>
                                </View>
                            }
                            onPress={() => undefined}
                        />
                        <Button
                            testID="showcase-emphasis-locale"
                            size="sm"
                            variant="ghost"
                            label="العربية"
                            onPress={() => undefined}
                        />
                        <Button
                            testID="showcase-emphasis-sign-out"
                            size="sm"
                            variant="quiet"
                            label="Sign out"
                            onPress={() => undefined}
                        />
                    </Inline>
                </Section>

                <Section id="forms" title={t('designSystem:showcase.sections.forms')}>
                    <TextInputField
                        testID="showcase-text-input"
                        id="showcase-text-input"
                        label={t('designSystem:showcase.sampleLabel')}
                        hint={t('designSystem:showcase.sampleHint')}
                        required
                        value={text}
                        onChangeText={setText}
                        placeholder="A few words"
                    />
                    <TextInputField
                        testID="showcase-text-input-error"
                        id="showcase-text-input-error"
                        label={t('designSystem:showcase.sampleLabel')}
                        error={t('designSystem:showcase.sampleError')}
                        value=""
                        placeholder="A few words"
                        onChangeText={() => undefined}
                    />
                    <PasswordInput
                        testID="showcase-password"
                        id="showcase-password"
                        label={t('auth:login.passwordLabel')}
                        value=""
                        placeholder="Enter your password"
                        onChangeText={() => undefined}
                    />
                    {/*
                     * One field, not six boxes: platform autofill hands a one-time code to a single
                     * control, and six labelled controls read as six things to do. Shown live so
                     * the Arabic pass proves an Arabic-Indic code arrives as ASCII digits.
                     */}
                    <OtpInput
                        testID="showcase-otp"
                        id="showcase-otp"
                        label={t('auth:otp.codeLabel')}
                        hint={t('auth:otp.codeHint')}
                        value={otp}
                        length={6}
                        onChangeText={setOtp}
                    />
                    {/*
                     * One picker on both platforms, an indeterminate spinner rather than a fake
                     * progress bar, and the size cap quoted from the component's own constant.
                     * Shown attached so the summary row and its remove control are in the visual
                     * baseline; the picker itself opens a system dialog, which is why the showcase
                     * does not press it.
                     */}
                    <FileUploadField
                        testID="showcase-file-upload"
                        id="showcase-file-upload"
                        label={t('b2bApplication:documents.kinds.commercial_registration')}
                        hint={t('b2bApplication:documents.description')}
                        required
                        attachment={{ name: 'commercial-registration.pdf', size: 248310 }}
                        onPick={() => undefined}
                        onRemove={() => undefined}
                    />
                    {/*
                     * Under a heading that already names it (a document slot's title), the field
                     * draws no second label; the name stays for a screen reader.
                     */}
                    <Text variant="bodyStrong">
                        {t('b2bApplication:documents.kinds.trade_licence')}
                    </Text>
                    <FileUploadField
                        testID="showcase-file-upload-label-hidden"
                        id="showcase-file-upload-label-hidden"
                        label={t('b2bApplication:documents.kinds.trade_licence')}
                        labelHidden
                        onPick={() => undefined}
                    />
                    <Checkbox
                        testID="showcase-checkbox"
                        id="showcase-checkbox"
                        label={t('auth:register.acceptTerms')}
                        checked={checked}
                        onChange={setChecked}
                    />
                    <Select
                        testID="showcase-select"
                        id="showcase-select"
                        label={t('designSystem:showcase.sampleLabel')}
                        options={options}
                        value={selected}
                        onChange={setSelected}
                    />
                    <Select
                        testID="showcase-select-searchable"
                        id="showcase-select-searchable"
                        label={t('designSystem:showcase.searchableSelectLabel')}
                        hint={t('designSystem:showcase.sampleHint')}
                        options={manyOptions}
                        value={filtered}
                        onChange={setFiltered}
                        searchable
                    />
                </Section>

                <Section id="navigation" title={t('designSystem:showcase.sections.navigation')}>
                    <Breadcrumbs
                        testID="showcase-breadcrumbs"
                        items={[
                            {
                                key: 'home',
                                label: t('designSystem:showcase.breadcrumbHome'),
                                onPress: () => undefined,
                                testID: 'showcase-crumb-home',
                            },
                            {
                                key: 'meals',
                                label: t('designSystem:showcase.breadcrumbSection'),
                                onPress: () => undefined,
                                testID: 'showcase-crumb-meals',
                            },
                            {
                                key: 'meal',
                                label: t('designSystem:showcase.breadcrumbCurrent'),
                                testID: 'showcase-crumb-current',
                            },
                        ]}
                    />
                    {/*
                     * Thirty-six pages, so the window and both gaps are visible at once — a
                     * five-page example would render every page and show none of the behaviour
                     * that makes this component worth having.
                     */}
                    <Pagination
                        testID="showcase-pagination"
                        page={showcasePage}
                        totalPages={36}
                        onPageChange={setShowcasePage}
                    />
                    <Tabs
                        testID="showcase-tabs"
                        label={t('designSystem:showcase.tabsLabel')}
                        items={tabs}
                        value={tab}
                        onChange={setTab}
                    />
                    <SegmentedControl
                        testID="showcase-segments"
                        label={t('designSystem:showcase.tabsLabel')}
                        items={tabs}
                        value={segment}
                        onChange={setSegment}
                        block
                    />
                    <Stepper
                        testID="showcase-stepper"
                        label={t('designSystem:showcase.stepperLabel')}
                        current={8}
                        total={22}
                        stepLabel={t('designSystem:showcase.stepperStep')}
                    />
                    <MarketplaceShellStory />
                </Section>

                <Section id="filters" title={t('designSystem:showcase.sections.filters')}>
                    {/*
                     * The one-row toolbar. What to check: every control shares a baseline, the
                     * count states a total rather than just a shown-count, and each active chip
                     * removes the filter it names without opening the panel.
                     */}
                    <ToolbarRow
                        testID="showcase-toolbar"
                        filtersLabel="Filters (2)"
                        filtersActive={2}
                        filtersExpanded={filterOn}
                        filtersPanelId="showcase-toolbar-panel"
                        onToggleFilters={() => {
                            setFilterOn((open) => !open);
                        }}
                        activeFilters={[
                            {
                                key: 'vegan',
                                label: 'Vegan',
                                removeLabel: 'Remove filter: Vegan',
                                onRemove: () => undefined,
                            },
                            {
                                key: 'kitchen',
                                label: 'Verdant Kitchen',
                                removeLabel: 'Remove filter: Verdant Kitchen',
                                onRemove: () => undefined,
                            },
                        ]}
                        onClearAll={() => undefined}
                        clearAllLabel="Clear filters"
                        resultSummary="Showing 6 of 40 matching meals"
                        sort={
                            <Select
                                testID="showcase-toolbar-sort"
                                id="showcase-toolbar-sort"
                                label="Order by"
                                value={selected ?? 'option-1'}
                                options={options}
                                onChange={setSelected}
                                className="min-w-[200px]"
                            />
                        }
                    />
                    {/*
                     * A real panel, not just a toggle. `aria-controls` has to name an element that
                     * exists — axe reports a dangling reference as critical — and a disclosure
                     * demo that discloses nothing is not demonstrating the disclosure anyway.
                     */}
                    <Collapse
                        open={filterOn}
                        nativeID="showcase-toolbar-panel"
                        testID="showcase-toolbar-panel"
                    >
                        <Inline space="xs" wrap>
                            {['Vegan', 'High protein', 'Under 500 kcal'].map((label) => (
                                <FilterChip
                                    key={label}
                                    testID={`showcase-toolbar-panel-${label}`}
                                    label={label}
                                    selected={label !== 'Under 500 kcal'}
                                    onChange={() => undefined}
                                />
                            ))}
                        </Inline>
                    </Collapse>
                    <Inline space="sm">
                        <Chip
                            testID="showcase-chip"
                            label={t('designSystem:showcase.chipFilter')}
                        />
                        <Chip
                            testID="showcase-chip-brand"
                            tone="brand"
                            icon="check"
                            label={t('designSystem:showcase.chipFilter')}
                            onPress={() => undefined}
                        />
                        <Chip
                            testID="showcase-chip-removable"
                            tone="warning"
                            label={t('designSystem:showcase.chipRemovable')}
                            onRemove={() => undefined}
                        />
                        <FilterChip
                            testID="showcase-filter-chip"
                            label={t('designSystem:showcase.chipFilter')}
                            selected={filterOn}
                            count={18}
                            onChange={setFilterOn}
                        />
                    </Inline>
                    <PillChipDemo />
                    <NumberStepper
                        testID="showcase-number-stepper"
                        id="showcase-number-stepper"
                        label={t('designSystem:showcase.amountLabel')}
                        value={portion}
                        min={1}
                        max={6}
                        onChange={setPortion}
                    />
                    <RangeFilter
                        testID="showcase-range"
                        id="showcase-range"
                        label={t('designSystem:showcase.rangeLabel')}
                        value={range}
                        bounds={{ min: 100, max: 1500 }}
                        step={50}
                        unit="kcal"
                        onChange={setRange}
                    />
                    {/*
                     * Both single-ended slider directions, side by side. What to check: the readout
                     * says which side of the figure is being filtered rather than printing a bare
                     * number, dragging the thumb back to the floor reads "Any" (which is how a
                     * person lifts the limit without Clear all), and on iOS or Android this same
                     * markup renders a NumberStepper instead — the platform split is the point.
                     */}
                    <SliderField
                        testID="showcase-slider-at-most"
                        id="showcase-slider-at-most"
                        label={t('designSystem:showcase.sliderAtMostLabel')}
                        direction="atMost"
                        value={ceiling}
                        min={0}
                        max={1200}
                        step={50}
                        unit="kcal"
                        readout={
                            ceiling === null
                                ? t('catalogue:filters.anyValue')
                                : t('catalogue:filters.atMost', {
                                      value: String(ceiling),
                                      unit: 'kcal',
                                  })
                        }
                        onChange={setCeiling}
                    />
                    <SliderField
                        testID="showcase-slider-at-least"
                        id="showcase-slider-at-least"
                        label={t('designSystem:showcase.sliderAtLeastLabel')}
                        direction="atLeast"
                        value={floor}
                        min={0}
                        max={100}
                        step={5}
                        unit="g"
                        readout={
                            floor === null
                                ? t('catalogue:filters.anyValue')
                                : t('catalogue:filters.atLeast', {
                                      value: String(floor),
                                      unit: 'g',
                                  })
                        }
                        onChange={setFloor}
                    />
                </Section>

                <Section id="dates" title={t('designSystem:showcase.sections.dates')}>
                    <DateField
                        testID="showcase-date"
                        id="showcase-date"
                        label={t('designSystem:showcase.dateLabel')}
                        value={startDate}
                        min="2026-01-01"
                        max="2027-12-31"
                        onChange={setStartDate}
                    />
                    {/* The kitchen desk's field: the `sm` control rung its inputs and selects use. */}
                    <DensityProvider value="compact">
                        <DateField
                            testID="showcase-date-compact"
                            id="showcase-date-compact"
                            label={t('designSystem:showcase.dateLabel')}
                            value={startDate}
                            min="2026-01-01"
                            max="2027-12-31"
                            onChange={setStartDate}
                        />
                    </DensityProvider>
                    <DatePickerButton
                        testID="showcase-date-picker"
                        label={t('designSystem:showcase.dateLabel')}
                        value={startDate ?? '2026-08-03'}
                        min="2026-01-01"
                        max="2027-12-31"
                        onChange={setStartDate}
                    />
                    {/* An optional bound: labelled like a field, empty until picked, clearable. */}
                    <DatePickerButton
                        testID="showcase-date-picker-optional"
                        label="From"
                        labelVisible
                        value={boundDate}
                        placeholder="Any date"
                        onChange={setBoundDate}
                        onClear={() => {
                            setBoundDate('');
                        }}
                    />
                    {/* Near the foot of a card: the month opens upward, clear of the frame. */}
                    <DatePickerButton
                        testID="showcase-date-picker-above"
                        label={t('designSystem:showcase.dateLabel')}
                        labelVisible
                        side="above"
                        value={startDate ?? '2026-08-03'}
                        onChange={setStartDate}
                    />
                    <CalendarGrid
                        testID="showcase-calendar"
                        label={t('designSystem:showcase.calendarLabel')}
                        days={[
                            { key: 'mon', label: 'Monday', shortLabel: 'Mon', sublabel: '3' },
                            { key: 'tue', label: 'Tuesday', shortLabel: 'Tue', sublabel: '4' },
                            {
                                key: 'wed',
                                label: 'Wednesday',
                                shortLabel: 'Wed',
                                sublabel: '5',
                                today: true,
                            },
                        ]}
                        slots={[
                            { key: 'breakfast', label: 'Breakfast' },
                            { key: 'lunch', label: 'Lunch' },
                        ]}
                        renderCell={({ day, slot }) => (
                            <Card
                                testID={`showcase-calendar-${day.key}-${slot?.key ?? 'all'}`}
                                tone="sunken"
                                padding="sm"
                            >
                                <Text variant="caption">{slot?.label ?? day.label}</Text>
                            </Card>
                        )}
                    />
                </Section>

                <Section id="hero" title="Page hero">
                    {/*
                     * The canopy band, with the scrim that makes it legible. What to check: the
                     * title and subtitle stay readable all the way across, including over the
                     * bright end of the sweep on the trailing side, where the bare 0.62 alpha
                     * floor does not hold on its own.
                     */}
                    <PageHero
                        testID="showcase-page-hero"
                        breadcrumbs={[
                            { key: 'home', label: 'Home', onPress: () => undefined },
                            { key: 'meals', label: 'Meals' },
                        ]}
                        title="Meals"
                        subtitle="Every dish on the marketplace, filterable by kitchen, diet, allergen and six numeric axes."
                        chips={['40 meals', '6 kitchens', 'Nutrition on every card']}
                        trailing={
                            <View className="flex-row items-center gap-2 rounded-xl bg-surface-raised p-1.5 ps-4 shadow-elevation-3">
                                <Text tone="secondary" className="flex-1">
                                    Search meals
                                </Text>
                                <Button
                                    testID="showcase-hero-search"
                                    size="sm"
                                    label="Search"
                                    onPress={() => undefined}
                                />
                            </View>
                        }
                    />
                </Section>

                <Section id="listing-header" title="Listing header">
                    {/*
                     * The flat opening HealthZone gives a catalogue: a trail, a large title, the
                     * live result count where a description usually goes, and one control on the
                     * title's baseline. What to check: the trailing control sits level with the
                     * foot of the title rather than floating against its cap, and narrowing the
                     * window drops it below the title block whole rather than squeezing the
                     * heading into one word per line.
                     */}
                    <ListingHeader
                        testID="showcase-listing-header"
                        breadcrumbs={[
                            { key: 'home', label: 'Home', onPress: () => undefined },
                            { key: 'meals', label: 'Meals' },
                        ]}
                        title="Every meal on the marketplace"
                        meta="Showing 20 of 40 matching meals"
                        trailing={
                            <Select
                                testID="showcase-listing-header-sort"
                                id="showcase-listing-header-sort"
                                label="Order by"
                                value="relevance"
                                options={[
                                    { value: 'relevance', label: 'Best match' },
                                    { value: 'price', label: 'Price' },
                                    { value: 'rating', label: 'Rating' },
                                ]}
                                onChange={() => undefined}
                                className="min-w-[200px]"
                            />
                        }
                    />
                </Section>

                <Section id="browse-panel" title="Browse panel">
                    {/*
                     * HealthZone's browse opening: a live fact, a claim, and the chips that narrow
                     * the grid, all inside one card. What to check: the chip row wraps inside the
                     * panel rather than overflowing it, the headline breaks over two lines rather
                     * than running the full width of the page, and the eyebrow reads as a fact
                     * rather than as a label for the heading below it.
                     */}
                    <BrowsePanel
                        testID="showcase-browse-panel"
                        eyebrow="6 kitchens delivering right now"
                        title="Find a kitchen that cooks the way you eat."
                    >
                        <FilterChip
                            testID="showcase-browse-panel-all"
                            label="All kitchens"
                            selected
                            onChange={() => undefined}
                        />
                        {['Delivery', 'Collection', 'High protein', 'Vegan'].map((label) => (
                            <FilterChip
                                key={label}
                                testID={`showcase-browse-panel-${label.toLowerCase()}`}
                                label={label}
                                selected={false}
                                onChange={() => undefined}
                            />
                        ))}
                    </BrowsePanel>
                </Section>

                <Section id="ai" title="AI surfaces">
                    {/*
                     * The only two places violet means something. What to check: both say "AI
                     * dietitian" in words as well as in colour — origin is never carried by
                     * colour alone — and white stays legible across both sweeps without the
                     * scrim the canopy band needs, because violet is the lightest stop either
                     * gradient passes through.
                     */}
                    <AiBand
                        testID="showcase-ai-band"
                        title="Ask the AI dietitian"
                        body="Describe how you eat and it will suggest a target and a week, with every step of the arithmetic shown."
                        actionLabel="Start a session"
                        onAction={() => undefined}
                    />
                    <View className="w-full max-w-[340px]">
                        <AiRailCard
                            testID="showcase-ai-rail"
                            title="Ask the AI dietitian"
                            body="A suggestion, labelled as one. A registered dietitian can review it and override anything."
                            actionLabel="Start a session"
                            onAction={() => undefined}
                        />
                    </View>
                </Section>

                <Section id="content" title={t('designSystem:showcase.sections.content')}>
                    <Inline space="sm">
                        {CARD_TONES.map((tone) => (
                            <Card
                                key={tone}
                                testID={`showcase-card-${tone}`}
                                tone={tone}
                                padding="sm"
                            >
                                <Text variant="caption">{tone}</Text>
                            </Card>
                        ))}
                    </Inline>
                    {/*
                     * The pinned footer, shown the only way it can be judged: a row of cards whose
                     * bodies are deliberately different lengths. The three prices must sit on one
                     * line. If they go ragged, the card is not filling its cell — the classes on
                     * the cells below mirror `CardGridItem` so this behaves as the real grid does.
                     */}
                    <View className="flex-row flex-wrap gap-4">
                        {[
                            {
                                key: 'short',
                                name: 'Garden Bowl',
                                body: 'Two lines of description.',
                                price: '$14',
                                tags: [
                                    { key: 'vegan', label: 'Vegan' },
                                    { key: 'gf', label: 'Gluten free' },
                                    { key: 'raw', label: 'Raw' },
                                ],
                            },
                            {
                                key: 'long',
                                name: 'Slow-Braised Lamb',
                                body: 'A much longer description that wraps onto several lines, so this card would otherwise be the tallest in the row and drag its price down with it.',
                                price: '$26',
                                tags: [{ key: 'halal', label: 'Halal friendly' }],
                            },
                            {
                                key: 'none',
                                name: 'Sparkling Water',
                                body: '',
                                price: '$3',
                                tags: [],
                            },
                        ].map((item) => (
                            <View
                                key={item.key}
                                className="min-w-[200px] flex-1 grow basis-[220px]"
                            >
                                <BrowseCard
                                    testID={`showcase-card-baseline-${item.key}`}
                                    onPress={() => undefined}
                                    accessibilityLabel={item.name}
                                    media={
                                        <EntityImage
                                            testID={`showcase-card-baseline-${item.key}-media`}
                                            seed={`showcase-card-${item.key}`}
                                            label={item.name}
                                            aspect="card"
                                            flush
                                            overlayStart={<MediaChip label="Verdant Kitchen" />}
                                        />
                                    }
                                    title={item.name}
                                    trailing={
                                        <Rating
                                            testID={`showcase-card-baseline-${item.key}-rating`}
                                            label={`Average rating for ${item.name}`}
                                            value={4.7}
                                            size="sm"
                                            compact
                                        />
                                    }
                                    meta={item.body}
                                    tags={item.tags}
                                    maxTags={2}
                                    footer={
                                        <RNText
                                            testID={`showcase-card-baseline-${item.key}-price`}
                                            className="text-2xl text-surface-brand text-start"
                                        >
                                            {item.price}
                                        </RNText>
                                    }
                                />
                            </View>
                        ))}
                    </View>

                    {/*
                     * The tag row on its own, because a card is not the only place it lands. What to
                     * check: the pills are label-sized rather than button-sized, they carry no
                     * border, and the `+N` counter names what it hides to a screen reader rather
                     * than only to the eye.
                     */}
                    <TagRow
                        testID="showcase-tags"
                        items={TAG_TONES.map((tone) => ({ key: tone, label: tone, tone }))}
                    />
                    <TagRow
                        testID="showcase-tags-capped"
                        items={[
                            { key: 'vegan', label: 'Vegan' },
                            { key: 'halal', label: 'Halal friendly' },
                            { key: 'keto', label: 'Keto' },
                            { key: 'nut-free', label: 'Nut free' },
                        ]}
                        max={2}
                    />
                    <ListItem
                        testID="showcase-list-item"
                        title="Cedar Clinic"
                        description="Hamra · Jounieh"
                        leading={<Icon name="organisation" />}
                        trailing={<Badge label="Active" tone="success" />}
                        chevron
                        onPress={() => undefined}
                    />
                    <Inline space="sm">
                        {BADGE_TONES.map((tone) => (
                            <Badge
                                key={tone}
                                testID={`showcase-badge-${tone}`}
                                tone={tone}
                                label={tone}
                            />
                        ))}
                    </Inline>
                    <Inline space="sm">
                        {NUTRITION_LEVELS.map((level) => (
                            <Badge
                                key={level}
                                testID={`showcase-nutrition-${level}`}
                                nutrition={level}
                                label={level}
                            />
                        ))}
                    </Inline>
                    <Inline space="md">
                        <Avatar
                            testID="showcase-avatar"
                            name={t('designSystem:showcase.avatarName')}
                            size="lg"
                        />
                        <Avatar testID="showcase-avatar-sm" name="Verdant Kitchen" size="sm" />
                    </Inline>
                    <ImagePlaceholder
                        testID="showcase-image-placeholder"
                        seed="showcase-meal-01"
                        label={t('designSystem:showcase.placeholderLabel')}
                    />
                    {/*
                     * A decorative placeholder filling a fixed slot, as a mosaic tile or a photo
                     * band uses one: the frame takes the slot's height, not its own aspect ratio.
                     */}
                    <View className="h-24 w-40">
                        <ImagePlaceholder
                            testID="showcase-image-placeholder-decorative"
                            seed="showcase-meal-02"
                            label={t('designSystem:showcase.placeholderLabel')}
                            decorative
                            className="h-full"
                        />
                    </View>
                    {/*
                     * The three families that carry a record's own photograph, side by side, so the
                     * square ingredient thumbnail can be compared against the 4:3 dish crop rather
                     * than reviewed on its own. The third is deliberately an id with no bundled
                     * file: the generated pattern beside two real photographs is what a blocked
                     * record looks like on screen, and reviewing that here is the point.
                     */}
                    <Inline space="md" testID="showcase-entity-images">
                        <View className="w-16">
                            <EntityImage
                                testID="showcase-entity-image-ingredient"
                                assetId="ingredient-black-pepper"
                                seed="showcase-ingredient"
                                label={t('designSystem:showcase.placeholderLabel')}
                                aspect="square"
                            />
                        </View>
                        <View className="w-40">
                            <EntityImage
                                testID="showcase-entity-image-dish"
                                assetId="recipe-herbed-chicken-freekeh"
                                seed="showcase-dish"
                                label={t('designSystem:showcase.placeholderLabel')}
                                aspect="card"
                            />
                        </View>
                        <View className="w-16">
                            <EntityImage
                                testID="showcase-entity-image-unmapped"
                                assetId="ingredient-not-sourced"
                                seed="showcase-unmapped"
                                label={t('designSystem:showcase.placeholderLabel')}
                                aspect="square"
                            />
                        </View>
                    </Inline>
                    {CALLOUT_TONES.map((tone) => (
                        <Callout
                            key={tone}
                            testID={`showcase-callout-${tone}`}
                            tone={tone}
                            title={t('designSystem:showcase.calloutTitle')}
                            body={t('designSystem:showcase.calloutBody')}
                        />
                    ))}
                    {/*
                     * The same notices at the kitchen admin's density: the one-line strip, the
                     * title and body as one run, actions at the end of the row and anything
                     * structured on a full-width row under it.
                     */}
                    <DensityProvider value="compact">
                        <Stack space="xs" testID="showcase-callout-compact">
                            {CALLOUT_TONES.map((tone) => (
                                <Callout
                                    key={tone}
                                    testID={`showcase-callout-compact-${tone}`}
                                    tone={tone}
                                    title={t('designSystem:showcase.calloutTitle')}
                                    body={t('designSystem:showcase.calloutBody')}
                                />
                            ))}
                            <Callout
                                testID="showcase-callout-compact-actions"
                                tone="warning"
                                title={t('designSystem:showcase.calloutTitle')}
                                body={t('designSystem:showcase.calloutBody')}
                                actions={
                                    <Button
                                        testID="showcase-callout-compact-action"
                                        size="sm"
                                        variant="secondary"
                                        label={t('designSystem:showcase.toastAction')}
                                        onPress={() => undefined}
                                    />
                                }
                            />
                            <Callout
                                testID="showcase-callout-compact-children"
                                tone="info"
                                title={t('designSystem:showcase.calloutTitle')}
                            >
                                <Text variant="caption">
                                    {t('designSystem:showcase.accordionOne')}
                                </Text>
                                <Text variant="caption">
                                    {t('designSystem:showcase.accordionTwo')}
                                </Text>
                            </Callout>
                        </Stack>
                    </DensityProvider>
                    {/*
                     * Every glyph in the vocabulary, iterated from the exported constant so a new
                     * one cannot be added without appearing here. Names are shown beside the marks
                     * because the point of review is whether the glyph reads as its name — a
                     * basket that reads as a bin is a defect this page is supposed to catch. The
                     * drawn-only names (the workspace rail's marks) follow the glyphs.
                     */}
                    <Inline space="sm" wrap testID="showcase-icons">
                        {[...Object.keys(ICON_GLYPHS), ...Object.keys(DRAWN_ICON_FALLBACKS)].map(
                            (name) => (
                                <View
                                    key={name}
                                    testID={`showcase-icon-${name}`}
                                    className="min-w-[92px] flex-row items-center gap-2 rounded-lg border border-stroke-subtle px-3 py-2"
                                >
                                    <Icon name={name as IconName} />
                                    <Text variant="caption" tone="secondary">
                                        {name}
                                    </Text>
                                </View>
                            ),
                        )}
                    </Inline>
                    <Accordion
                        testID="showcase-accordion"
                        defaultExpandedKeys={['one']}
                        items={[
                            {
                                key: 'one',
                                title: t('designSystem:showcase.accordionOne'),
                                children: <Text>{t('designSystem:showcase.accordionBody')}</Text>,
                            },
                            {
                                key: 'two',
                                title: t('designSystem:showcase.accordionTwo'),
                                children: <Text>{t('designSystem:showcase.accordionBody')}</Text>,
                            },
                        ]}
                    />
                </Section>

                <Section id="data" title={t('designSystem:showcase.sections.data')}>
                    <Table
                        testID="showcase-table"
                        caption={t('designSystem:showcase.tableCaption')}
                        columns={columns}
                        rows={NUTRIENT_ROWS}
                        rowKey={(row) => row.key}
                    />
                    {/* The density ladder the Catalogue's S/M/L switch drives. */}
                    <Table
                        testID="showcase-table-compact"
                        rowSize="sm"
                        caption={t('designSystem:showcase.tableCompactCaption')}
                        columns={columns}
                        rows={NUTRIENT_ROWS}
                        rowKey={(row) => row.key}
                    />
                    <Table
                        testID="showcase-table-sortable"
                        caption={t('designSystem:showcase.tableSortableCaption')}
                        columns={sortableColumns}
                        rows={sortedNutrientRows}
                        rowKey={(row) => row.key}
                        sortKey={sortKey}
                        sortDirection={sortDirection}
                        onSortChange={(key, direction) => {
                            if (isNutrientSortKey(key)) setSortKey(key);
                            setSortDirection(direction);
                        }}
                        rowAction={{
                            header: t('designSystem:showcase.tableActionHeader'),
                            render: (row) => (
                                <Button
                                    testID={`showcase-table-action-${row.key}`}
                                    size="sm"
                                    variant="ghost"
                                    label={t('designSystem:showcase.tableActionLabel')}
                                    onPress={() => undefined}
                                />
                            ),
                        }}
                    />
                    <Inline space="lg">
                        <ProgressRing
                            testID="showcase-ring"
                            label={t('designSystem:showcase.ringLabel')}
                            value={1650}
                            target={2100}
                            unit="kcal"
                            level="good"
                            caption={t('designSystem:showcase.ringCaption')}
                        />
                        <ProgressRing
                            testID="showcase-ring-excessive"
                            label={t('designSystem:showcase.ringLabel')}
                            value={2600}
                            target={2100}
                            unit="kcal"
                            level="excessive"
                            size="sm"
                        />
                    </Inline>
                    {NUTRITION_LEVELS.map((level, index) => (
                        <MeterBar
                            key={level}
                            testID={`showcase-meter-${level}`}
                            label={`${t('designSystem:showcase.meterLabel')} ${String(index + 1)}`}
                            value={20 * (index + 1)}
                            target={120}
                            unit="g"
                            level={level}
                            levelLabel={level}
                        />
                    ))}
                    <Rating
                        testID="showcase-rating"
                        label={t('designSystem:showcase.ratingLabel')}
                        value={4.6}
                        count={128}
                    />
                    <Rating
                        testID="showcase-rating-dots"
                        label={t('designSystem:showcase.ratingLabel')}
                        value={3}
                        variant="dots"
                        size="sm"
                    />
                    {/*
                     * Compact: one glyph and the figure, for a rating sharing a line with a card
                     * title. What to check: the figure is still visible text rather than something
                     * only the glyph implies, and the accessible name still announces the scale.
                     */}
                    <Rating
                        testID="showcase-rating-compact"
                        label={t('designSystem:showcase.ratingLabel')}
                        value={4.8}
                        size="sm"
                        compact
                    />
                </Section>

                <Section id="status" title={t('designSystem:showcase.sections.status')}>
                    <Inline space="md">
                        <Spinner testID="showcase-spinner" showLabel />
                        <Spinner testID="showcase-spinner-large" size="large" />
                    </Inline>
                    <Skeleton testID="showcase-skeleton" heightClassName="h-6" />
                    <Skeleton
                        testID="showcase-skeleton-shimmer"
                        variant="shimmer"
                        heightClassName="h-16"
                        rounded="md"
                    />
                    {/*
                     * The loading states shaped like their screens. What to check: each matches the
                     * loaded layout it stands in for — the list panel's header rule and 32px rows,
                     * the editor's tab strip and 280px fields — so nothing moves when data lands.
                     */}
                    <StatTilesSkeleton testID="showcase-skeleton-tiles" count={4} />
                    <TableSkeleton testID="showcase-skeleton-table" rows={4} columns={5} />
                    <FormSkeleton testID="showcase-skeleton-form" sections={1} />
                    <RecordSkeleton testID="showcase-skeleton-record" rows={3} />
                    <CardGridSkeleton testID="showcase-skeleton-cards" count={3} />
                    <EmptyState
                        testID="showcase-empty"
                        title={t('auth:devices.empty')}
                        body={t('auth:devices.emptyBody')}
                    />
                    <EmptyState
                        testID="showcase-prototype"
                        variant="prototype"
                        title={t('access:area.kitchen')}
                    />
                    <ErrorState
                        testID="showcase-error-retryable"
                        failure={apiFailure('network', { correlationId: 'showcase-0001' })}
                        onRetry={() => undefined}
                    />
                    <ErrorState
                        testID="showcase-error-terminal"
                        failure={validationFailure({ email: ['Already registered.'] })}
                        onRetry={() => undefined}
                    />
                    <ErrorState testID="showcase-error-rate-limit" failure={rateLimitFailure(30)} />
                    <OfflineIndicator testID="showcase-offline" state="offline" />
                    <OfflineIndicator testID="showcase-reconnecting" state="reconnecting" />
                    <OfflineIndicator testID="showcase-restored" state="restored" />
                </Section>

                {/*
                 * The account-setup steps a refused checkout, a refused plan and the account page
                 * all draw. What to check: each card is one press target that opens its step, the
                 * numbers run in order, the action words appear from `md` (the chevron alone below
                 * it), and the blocked step is inert and says why.
                 */}
                <Section id="account-setup-steps" title="Account setup steps">
                    <AccountSetupPanel
                        testID="showcase-account-setup"
                        role="status"
                        title={t('commerce:checkout.setupTitle')}
                        body={t('commerce:checkout.setupBody', { count: 3 })}
                        steps={[
                            { step: 'add_address', hasAddress: false },
                            { step: 'dietary_profile' },
                            { step: 'consents' },
                        ]}
                        stepsTestID="showcase-account-setup-step"
                    />
                    <AccountSetupSteps
                        testID="showcase-account-setup-blocked"
                        steps={[
                            { step: 'add_address', hasAddress: true },
                            { step: 'consents', blockedReason: 'Waiting for the new terms' },
                        ]}
                    />
                </Section>

                <Section id="overlays" title={t('designSystem:showcase.sections.overlays')}>
                    <Inline space="sm">
                        <Button
                            testID="showcase-open-dialog"
                            label={t('designSystem:showcase.openDialog')}
                            onPress={() => {
                                setDialogOpen(true);
                            }}
                        />
                        <Button
                            testID="showcase-open-square-dialog"
                            variant="secondary"
                            label={t('designSystem:showcase.openSquareDialog')}
                            onPress={() => {
                                setSquareDialogOpen(true);
                            }}
                        />
                        <Button
                            testID="showcase-open-drawer"
                            variant="secondary"
                            label={t('designSystem:showcase.openDrawer')}
                            onPress={() => {
                                setDrawerOpen(true);
                            }}
                        />
                        <Button
                            testID="showcase-open-drawer-end"
                            variant="secondary"
                            label={t('designSystem:showcase.openDrawerEnd')}
                            onPress={() => {
                                setEndDrawerOpen(true);
                            }}
                        />
                        <Button
                            testID="showcase-open-action-sheet"
                            variant="secondary"
                            label={t('designSystem:showcase.openActionSheet')}
                            onPress={() => {
                                setSheetOpen(true);
                            }}
                        />
                        <Button
                            testID="showcase-show-toast"
                            variant="ghost"
                            label={t('designSystem:showcase.showToast')}
                            onPress={() => {
                                toast.show({
                                    message: t('designSystem:showcase.toastMessage'),
                                    tone: 'success',
                                    testID: 'showcase-toast',
                                    action: {
                                        label: t('designSystem:showcase.toastAction'),
                                        onPress: () => {
                                            setSheetOpen(true);
                                        },
                                    },
                                });
                            }}
                        />
                    </Inline>

                    <Popover
                        testID="showcase-popover"
                        triggerLabel={t('designSystem:showcase.popoverTrigger')}
                        triggerText={t('designSystem:showcase.popoverTrigger')}
                        title={t('designSystem:showcase.popoverTitle')}
                    >
                        <Text variant="caption">{t('designSystem:showcase.popoverBody')}</Text>
                    </Popover>
                    <Popover
                        testID="showcase-popover-menu"
                        triggerVariant="button"
                        triggerIcon="chevronDown"
                        triggerIconPosition="end"
                        triggerLabel={t('designSystem:showcase.popoverTrigger')}
                        triggerText={t('designSystem:showcase.popoverTrigger')}
                        title={t('designSystem:showcase.popoverTitle')}
                    >
                        <Text variant="caption">{t('designSystem:showcase.popoverBody')}</Text>
                    </Popover>

                    {/* A sentence of guidance beside a label: hover, focus or press. */}
                    <Inline space="xs" align="center">
                        <Text variant="label">{t('designSystem:showcase.popoverTitle')}</Text>
                        <InfoTip
                            testID="showcase-info-tip"
                            label={t('designSystem:showcase.popoverTitle')}
                            text={t('designSystem:showcase.popoverBody')}
                        />
                        {/* A mark that is itself the fact — the recipe editor's "kitchen only". */}
                        <InfoTip
                            testID="showcase-info-tip-lock"
                            icon="lock"
                            label={t('kitchen:recipes.kitchenOnly')}
                            text={t('kitchen:recipes.kitchenOnlyHint')}
                        />
                    </Inline>

                    <Dialog
                        testID="showcase-dialog"
                        open={dialogOpen}
                        onClose={() => {
                            setDialogOpen(false);
                        }}
                        title={t('designSystem:showcase.dialogTitle')}
                        description={t('designSystem:showcase.dialogBody')}
                        actions={
                            <>
                                <Button
                                    testID="showcase-dialog-cancel"
                                    variant="quiet"
                                    label={t('common:action.cancel')}
                                    onPress={() => {
                                        setDialogOpen(false);
                                    }}
                                />
                                <Button
                                    testID="showcase-dialog-confirm"
                                    variant="danger"
                                    label={t('common:action.confirm')}
                                    onPress={() => {
                                        setDialogOpen(false);
                                    }}
                                />
                            </>
                        }
                    />

                    {/* A form with a table in it: the record window's square, pinned ends. */}
                    <Dialog
                        testID="showcase-square-dialog"
                        size="square"
                        open={squareDialogOpen}
                        onClose={() => {
                            setSquareDialogOpen(false);
                        }}
                        title={t('designSystem:showcase.squareDialogTitle')}
                        titleAside={
                            <InfoTip
                                testID="showcase-square-dialog-info"
                                label={t('designSystem:showcase.squareDialogTitle')}
                                text={t('designSystem:showcase.popoverBody')}
                            />
                        }
                        actions={
                            <>
                                <Button
                                    testID="showcase-square-dialog-cancel"
                                    variant="quiet"
                                    size="sm"
                                    label={t('common:action.cancel')}
                                    onPress={() => {
                                        setSquareDialogOpen(false);
                                    }}
                                />
                                <Button
                                    testID="showcase-square-dialog-confirm"
                                    size="sm"
                                    label={t('common:action.confirm')}
                                    onPress={() => {
                                        setSquareDialogOpen(false);
                                    }}
                                />
                            </>
                        }
                    >
                        <Text>{t('designSystem:showcase.dialogBody')}</Text>
                    </Dialog>

                    <Drawer
                        testID="showcase-drawer"
                        open={drawerOpen}
                        onClose={() => {
                            setDrawerOpen(false);
                        }}
                        title={t('designSystem:showcase.drawerTitle')}
                    >
                        <ListItem
                            title={t('common:nav.workspace')}
                            chevron
                            onPress={() => undefined}
                        />
                        <ListItem
                            title={t('common:nav.profile')}
                            chevron
                            onPress={() => undefined}
                        />
                    </Drawer>

                    <Drawer
                        testID="showcase-drawer-end"
                        placement="end"
                        open={endDrawerOpen}
                        onClose={() => {
                            setEndDrawerOpen(false);
                        }}
                        title={t('designSystem:showcase.drawerTitle')}
                    >
                        <Text>{t('designSystem:showcase.calloutBody')}</Text>
                    </Drawer>

                    <ActionSheet
                        testID="showcase-action-sheet"
                        open={sheetOpen}
                        onClose={() => {
                            setSheetOpen(false);
                        }}
                        title={t('designSystem:showcase.actionSheetTitle')}
                        actions={[
                            {
                                key: 'duplicate',
                                label: t('designSystem:showcase.actionSheetPrimary'),
                                icon: 'prototype',
                                onPress: () => undefined,
                            },
                            {
                                key: 'share',
                                label: t('designSystem:showcase.actionSheetSecondary'),
                                icon: 'signOut',
                                onPress: () => undefined,
                            },
                            {
                                key: 'delete',
                                label: t('designSystem:showcase.actionSheetDestructive'),
                                tone: 'destructive',
                                onPress: () => undefined,
                            },
                        ]}
                    />
                </Section>

                <Section id="motion" title={t('designSystem:showcase.sections.motion')}>
                    <Button
                        testID="showcase-replay-motion"
                        size="sm"
                        variant="secondary"
                        label={t('designSystem:showcase.replay')}
                        onPress={() => {
                            setReplays((current) => current + 1);
                        }}
                    />
                    <FadeIn key={`fade-${String(replays)}`} testID="showcase-fade-in">
                        <Text>{t('designSystem:showcase.motionFade')}</Text>
                    </FadeIn>
                    <SlideIn
                        key={`slide-start-${String(replays)}`}
                        testID="showcase-slide-start"
                        edge="start"
                    >
                        <Text>{t('designSystem:showcase.motionSlideStart')}</Text>
                    </SlideIn>
                    <SlideIn
                        key={`slide-bottom-${String(replays)}`}
                        testID="showcase-slide-bottom"
                        edge="bottom"
                    >
                        <Text>{t('designSystem:showcase.motionSlideBottom')}</Text>
                    </SlideIn>
                    <Inline space="sm">
                        <Text tone="secondary">{t('designSystem:showcase.motionNumber')}</Text>
                        <AnimatedFigure value={1650 + replays * 125} />
                    </Inline>
                </Section>

                <Section id="receipt-printer" title="Receipt printer">
                    <ReceiptPrinterStory prefix="showcase-receipt" />
                </Section>

                {/* English literals, like `hero` and `ai` above: the section demonstrates one
                    feature-level composition rather than a translated design-system primitive. */}
                <Section id="kitchen" title="Kitchen templates">
                    <KitchenPageHeader
                        testID="showcase-kitchen-header"
                        title="Stock"
                        subtitle="What is on hand, what the minimum is, and how tomorrow reads."
                        statusChip={<Badge tone="danger" label="1 item short" />}
                        actions={
                            <Button
                                testID="showcase-kitchen-header-action"
                                size="sm"
                                label="Receive a delivery"
                            />
                        }
                    />
                    <KitchenPageHeader
                        testID="showcase-kitchen-header-band"
                        variant="band"
                        title="Grilled Halloumi & Rocket Plate"
                        subtitle="Creating and editing share this form — leaving with unsaved changes asks first."
                        statusChip={<Badge tone="warning" label="Draft" />}
                    />
                    <View className="flex-row flex-wrap gap-3">
                        <KpiTile
                            testID="showcase-kitchen-kpi"
                            label="Spend"
                            value="$18,240"
                            size="lg"
                            hint="what arrived this month"
                        />
                        <KpiTile
                            testID="showcase-kitchen-kpi-pending"
                            label="Cost of goods"
                            value={null}
                            pending
                        />
                        <KpiTile
                            testID="showcase-kitchen-kpi-null"
                            label="Margin"
                            value={null}
                            nullCaption="The count could not be read."
                        />
                    </View>
                    {/* Packs & prices — one pack, costed, priced on both places, Counter ticked. */}
                    <PackCard
                        testID="showcase-kitchen-pack-card"
                        pack={{
                            key: 'showcase-pack',
                            id: 'showcase-pack',
                            code: 'PK-05',
                            name: { en: 'Bottle 0.5 L', ar: 'زجاجة 0.5 لتر' },
                            fill: '0.46',
                            fillUnit: 'kg',
                            components: [
                                { ingredientId: 'showcase-bottle', quantity: 1, isContainer: true },
                                { ingredientId: 'showcase-cap', quantity: 1, isContainer: false },
                            ],
                            prices: { home: '4.50', business: '' },
                            inherited: { home: false, business: false },
                        }}
                        name="Bottle 0.5 L"
                        perBatch={4}
                        container={undefined}
                        nameOf={(id) => (id === 'showcase-cap' ? 'Cap 38 mm' : 'Bottle 0.5 L')}
                        amountText={(quantity, unit) => `${String(quantity)} ${unit}`}
                        library={[]}
                        containerOptions={[]}
                        places={{ home: true, business: true, counter: true }}
                        currencyOf={() => 'USD'}
                        cost={{
                            key: 'showcase-pack',
                            contents: { amount: 1.35, currency: 'USD' },
                            packaging: { amount: 0.35, currency: 'USD' },
                            cost: { amount: 1.7, currency: 'USD' },
                            withheldReason: null,
                        }}
                        canManage
                        attempted={false}
                        serverError={() => undefined}
                        onChange={() => undefined}
                        onRemove={() => undefined}
                    />
                    <ListToolbar
                        testID="showcase-kitchen-toolbar"
                        query={kitchenQuery}
                        onQueryChange={setKitchenQuery}
                        statuses={kitchenStatuses}
                        onStatusesChange={setKitchenStatuses}
                        statusOptions={['draft', 'review_required', 'published', 'retired']}
                        resultSummary="Showing 8 of 24"
                    />
                    <View className="max-w-[360px]">
                        <GateRailCard
                            testID="showcase-kitchen-gate"
                            title="Publication gate"
                            checks={[
                                { key: 'name', label: 'Name in both languages', passed: true },
                                {
                                    key: 'description',
                                    label: 'Description in both languages',
                                    passed: false,
                                    note: 'The description is missing one of its two languages.',
                                },
                                { key: 'saved', label: 'Changes saved', passed: true },
                            ]}
                            explainer="A check is failing. The meal stays off the marketplace until every check passes."
                            action={
                                <Button
                                    testID="showcase-kitchen-gate-publish"
                                    label="Publish"
                                    disabled
                                />
                            }
                        />
                    </View>
                    {/*
                     * The record form's aside — Post receipt's, shared with the supply-order builder
                     * and the supply order page. No commit inside it: that lives in the opening.
                     */}
                    <RecordSummaryAside
                        testID="showcase-kitchen-summary"
                        title="Ready to order"
                        width={300}
                        rows={[
                            { key: 'out', label: 'Out of stock', value: '2' },
                            { key: 'lines', label: 'Lines to order', value: '5' },
                        ]}
                        total={{ label: 'Draft orders', value: '2' }}
                        list={{
                            title: 'One draft per supplier',
                            empty: 'Nothing is ready yet.',
                            testID: 'showcase-kitchen-summary-list',
                            emptyTestID: 'showcase-kitchen-summary-empty',
                            items: [
                                { key: 'beqaa', name: 'Beqaa Fresh Produce', value: '3 items' },
                                {
                                    key: 'wadi',
                                    name: 'Al Wadi Dairy',
                                    value: '+24 kg',
                                    tone: 'success',
                                },
                            ],
                        }}
                        note={<Callout tone="warning" title="1 item won't be ordered" />}
                    />
                </Section>
            </Stack>
        </PageTransition>
    );
}

/** A demo that opens as a modal is drawn on a press, never on the page's arrival. */
function OpenOnPress({
    label,
    testID,
    children,
}: {
    readonly label: string;
    readonly testID: string;
    readonly children: (close: () => void) => React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <View className="flex-row">
                <Button
                    testID={testID}
                    variant="secondary"
                    size="sm"
                    label={label}
                    onPress={() => {
                        setOpen(true);
                    }}
                />
            </View>
            {open
                ? children(() => {
                      setOpen(false);
                  })
                : null}
        </>
    );
}
