import { isConflictFailure, isValidationFailure } from '@healthy360/api-client/contracts';
import type {
    CostAmount,
    IngredientAdmin,
    ItemPacks,
    LocalisedText,
    PackPlace,
    RecipePackCost,
    RecipeRollupPack,
    SetItemPacksRequest,
} from '@healthy360/api-client/contracts';
import {
    Badge,
    DataTable,
    Dialog,
    FailureToast,
    FormSection,
    Icon,
    IconButton,
    InfoTip,
    MultiSelect,
    QuantityInput,
    RowMenu,
    SearchInput,
    SegmentedControl,
    Select,
    Stack,
    Switch,
    Text,
    UNDROPPABLE_PRIORITY,
} from '@healthy360/design-system';
import type { DataListColumn, MultiSelectOption, SelectOption } from '@healthy360/design-system';
import { IngredientId, minorUnitExponent } from '@healthy360/domain-types';
import type { CurrencyCode, MealId, ProductId } from '@healthy360/domain-types';
import { useFormatter, useLocale } from '@healthy360/i18n';
import type { MeasureUnit } from '@healthy360/nutrition';
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { useCan } from '../../access/gate.tsx';
import { toFailure } from '../../data/hooks.ts';
import {
    useItemPacksQuery,
    usePackagingWholeSetQuery,
    useSetItemPacksMutation,
} from '../../data/kitchen-admin-hooks.ts';
import { queryKeys } from '../../data/query-keys.ts';
import { useRepositories } from '../../data/repository-provider.tsx';
import { EntityImage } from '../../media/entity-image.tsx';
import { CATALOGUE_MANAGE_PERMISSION, PRICE_LIST_MANAGE_PERMISSION } from './entity-registry.ts';
import { displayName, formatMoney, parseAmount, parseQuantity, unitShortKey } from './format.ts';
import { useHostSave } from './host-save.ts';
import type { HostSave, RegisterHostSave } from './host-save.ts';

/**
 * The recipe editor's **Packs & prices** tab — what a sold recipe is sold in, where, and for how
 * much (the recipe editor canvas, boards PO-3 to PO-3d).
 *
 * ```
 * Packs                                                 ( o ) Only used in other recipes
 *  ┌ ▣ Dessert cup 200 g                    ⋯ ┐  ┌ ▣ Catering tray 2 kg                ⋯ ┐
 *  │   47 per batch                           │  │ …                                     │
 *  │ Sells in *            Fill per pack      │  │                                       │
 *  │ [Marketplace, Cou… ⌄] [0.20      Kg]     │  │                                       │
 *  │ Packaging (Dessert cup) (Lid ✕) (+ Add)  │  │                                       │
 *  │ Ingredients $0.42 + Packaging $0.14 = …  │  │                                       │
 *  │ ──────────────────────────────────────── │  │                                       │
 *  │ Marketplace price ⓘ [Fixed │ % margin]   │  │                                       │
 *  │ [ 2.50 USD ]  🔒 78% margin · $1.94      │  │ [ 40 % ]  Sells at $8.00 · $3.20      │
 *  └──────────────────────────────────────────┘  └───────────────────────────────────────┘
 *  ┌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌ ＋ Add a pack ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┐
 * ```
 *
 * The packs belong to the **item** that sells the recipe, not to the recipe, so the host that
 * reads the item owns this section and hands it to the editor. It holds its own draft, seeded from
 * the packs query, reports it upward (`onReport`: dirty, the roll-up input, the publish blockers,
 * the Costing tab's rows) and hands its save to the page's one Save (`host-save.ts`).
 *
 * Every figure of cost is the server's (`computed.packs`, by key). A price is one of two things:
 *
 * - **fixed** — an amount somebody typed, which stays when the cost moves. The margin beside it is
 *   read off: `(price − cost) ÷ price`;
 * - **% margin** — a percentage somebody typed, and the price is worked out: `cost ÷ (1 − margin)`.
 *   The server works it out the same way again whenever the cost moves.
 *
 * Either way a cost withheld — a pack with no container yet, an unpriced bottle — shows its reason,
 * and never a margin or a price over half a cost.
 *
 * Counter carries no price of its own: it charges the Marketplace's, so a pack sold at the counter
 * alone still shows that one price. On a new recipe there is no item yet, so the draft is held and
 * written once the item exists (`useWritePacksDraft`).
 */

/* ── the draft ───────────────────────────────────────────────────────────────────────────────── */

export type PricedPlace = 'home' | 'business';
const PRICED_PLACES: readonly PricedPlace[] = ['home', 'business'];
const PLACES: readonly PackPlace[] = ['home', 'business', 'counter'];

export type PackPricing = 'fixed' | 'margin';

export interface PackComponentDraft {
    readonly ingredientId: string;
    readonly quantity: number;
    readonly isContainer: boolean;
}

export interface PackDraft {
    /** The pack's id, or `new-N` for one added here. Also the roll-up key. */
    readonly key: string;
    readonly id: string | null;
    readonly code: string;
    readonly name: LocalisedText | null;
    readonly fill: string;
    readonly fillUnit: MeasureUnit;
    readonly components: readonly PackComponentDraft[];
    /** Where this pack sells. Empty is nobody has said yet, and is a publish blocker. */
    readonly sellsIn: readonly PackPlace[];
    /** Whether each price is typed (`fixed`) or worked out from a margin. */
    readonly pricing: Readonly<Record<PricedPlace, PackPricing>>;
    /** Major units, as typed. On a margin it is the last amount known, used until a cost is. */
    readonly prices: Readonly<Record<PricedPlace, string>>;
    /** The margin to keep, in percent as typed. Read only while `pricing` is `margin`. */
    readonly margins: Readonly<Record<PricedPlace, string>>;
    /** The price shown is the item's own, standing in for the pack's. Cleared once it is typed over. */
    readonly inherited: Readonly<Record<PricedPlace, boolean>>;
}

export interface PacksDraft {
    readonly packs: readonly PackDraft[];
}

export const EMPTY_PACKS_DRAFT: PacksDraft = { packs: [] };

function exponentOf(currency: CurrencyCode | null | undefined): number {
    return currency === null || currency === undefined ? 2 : minorUnitExponent(currency);
}

/** The saved packs as the draft holds them. Deterministic, so a fresh read of the same set is equal. */
export function packsDraftFrom(data: ItemPacks | undefined): PacksDraft {
    if (data === undefined) return EMPTY_PACKS_DRAFT;
    const text = (place: PricedPlace, minor: number | undefined): string => {
        if (minor === undefined) return '';
        const exponent = exponentOf(data.places[place]?.currency);
        return (minor / 10 ** exponent).toFixed(exponent);
    };
    return {
        packs: data.packs.map((pack) => ({
            key: pack.id,
            id: pack.id,
            code: pack.code,
            name: pack.name,
            fill: String(pack.fill.quantity),
            fillUnit: pack.fill.unit,
            components: pack.components.map((component) => ({
                ingredientId: String(component.ingredientId),
                quantity: component.quantity,
                isContainer: component.isContainer,
            })),
            sellsIn: PLACES.filter((place) => pack.sellsIn.includes(place)),
            pricing: {
                home: pack.margins.home === null ? 'fixed' : 'margin',
                business: pack.margins.business === null ? 'fixed' : 'margin',
            },
            margins: {
                home: pack.margins.home === null ? '' : String(pack.margins.home),
                business: pack.margins.business === null ? '' : String(pack.margins.business),
            },
            prices: {
                home: text('home', pack.prices.home?.amountMinor),
                business: text('business', pack.prices.business?.amountMinor),
            },
            inherited: {
                home: pack.prices.home?.inherited ?? false,
                business: pack.prices.business?.inherited ?? false,
            },
        })),
    };
}

/** The fill a container suggests: its Holds, a volume read as the same weight (1 L = 1 kg). */
export function fillFromCapacity(capacity: {
    readonly quantity: number;
    readonly unit: MeasureUnit;
}): { readonly quantity: number; readonly unit: MeasureUnit } {
    const unit: MeasureUnit =
        capacity.unit === 'l' ? 'kg' : capacity.unit === 'ml' ? 'g' : capacity.unit;
    return { quantity: capacity.quantity, unit };
}

/** A fill or a yield in kilograms (1 L = 1 kg), or `null` for a piece or a unit with no weight. */
export function massKg(quantity: number, unit: MeasureUnit): number | null {
    if (unit === 'kg' || unit === 'l') return quantity;
    if (unit === 'g' || unit === 'ml') return quantity / 1000;
    return null;
}

/** How many of a pack one batch fills — whole packs only. `null` when it cannot be said. */
export function packsPerBatch(
    pack: Pick<PackDraft, 'fill' | 'fillUnit'>,
    yieldKg: number | null,
    piecesPerBatch: number | null,
): number | null {
    const fill = parseQuantity(pack.fill);
    if (fill === null || fill <= 0) return null;
    if (pack.fillUnit === 'piece') {
        return piecesPerBatch === null || piecesPerBatch <= 0
            ? null
            : Math.floor(piecesPerBatch / fill + 1e-9);
    }
    const kg = massKg(fill, pack.fillUnit);
    return kg === null || yieldKg === null || yieldKg <= 0 ? null : Math.floor(yieldKg / kg + 1e-9);
}

/** The margin a price earns over a complete cost: a percentage of the price, and the amount. */
export function packMargin(
    price: number | null | undefined,
    cost: number | null | undefined,
): { readonly percent: number; readonly exact: number; readonly amount: number } | null {
    if (typeof price !== 'number' || typeof cost !== 'number' || price <= 0) return null;
    const exact = ((price - cost) / price) * 100;
    return { percent: Math.round(exact), exact, amount: price - cost };
}

function containerOf(pack: PackDraft): PackComponentDraft | undefined {
    return pack.components.find((component) => component.isContainer);
}

function fillInvalid(pack: PackDraft): boolean {
    const fill = parseQuantity(pack.fill);
    return fill === null || fill <= 0;
}

function priceInvalid(text: string): boolean {
    const amount = parseAmount(text);
    return amount === undefined || amount === 0;
}

/** A margin is more than nothing and less than everything: 100% has no price that keeps it. */
export function parseMargin(text: string): number | null {
    const percent = parseQuantity(text);
    return percent === null || percent <= 0 || percent >= 100 ? null : percent;
}

/** The price that keeps a margin over a complete cost, in whole minor units. */
export function priceForMargin(cost: number, percent: number, exponent: number): number {
    const scale = 10 ** exponent;
    return Math.max(1, Math.round((cost * scale) / (1 - percent / 100) - 1e-9)) / scale;
}

/** Whether the counter charges the Marketplace's price. A desk on a list of its own does not. */
export type CounterFollows = boolean;

/** The prices a pack needs: the Marketplace's for itself or for Counter, Business for itself. */
export function pricedPlacesOf(
    pack: Pick<PackDraft, 'sellsIn'>,
    counterFollows: CounterFollows = true,
): readonly PricedPlace[] {
    return PRICED_PLACES.filter(
        (place) =>
            pack.sellsIn.includes(place) ||
            (place === 'home' && counterFollows && pack.sellsIn.includes('counter')),
    );
}

/** What a pack sells at: the typed price, or the one its margin works out to. */
export function packPrice(
    pack: PackDraft,
    place: PricedPlace,
    cost: CostAmount | null,
): number | null {
    if (pack.pricing[place] === 'margin') {
        const percent = parseMargin(pack.margins[place]);
        if (percent === null) return null;
        if (cost !== null) {
            return priceForMargin(cost.amount, percent, exponentOf(cost.currency));
        }
    }
    const amount = parseAmount(pack.prices[place]);
    return typeof amount === 'number' && amount > 0 ? amount : null;
}

/** A pack's cost when it is complete. A withheld one has no margin to read or keep. */
function completeCostOf(
    computed: readonly RecipePackCost[] | null,
    key: string,
): CostAmount | null {
    const cost = computed?.find((entry) => entry.key === key);
    return cost != null && cost.withheldReason === null ? cost.cost : null;
}

function priceFieldInvalid(pack: PackDraft, place: PricedPlace): boolean {
    return pack.pricing[place] === 'margin'
        ? pack.margins[place].trim() !== '' && parseMargin(pack.margins[place]) === null
        : priceInvalid(pack.prices[place]);
}

function draftValid(draft: PacksDraft, counterFollows: CounterFollows): boolean {
    return draft.packs.every(
        (pack) =>
            !fillInvalid(pack) &&
            pricedPlacesOf(pack, counterFollows).every((place) => !priceFieldInvalid(pack, place)),
    );
}

/** The packs as the roll-up preview costs them. A pack whose fill does not parse is left out. */
export function rollupPacksFrom(draft: PacksDraft): readonly RecipeRollupPack[] {
    return draft.packs.flatMap((pack) => {
        const fill = parseQuantity(pack.fill);
        if (fill === null || fill <= 0) return [];
        return [
            {
                key: pack.key,
                fillQuantity: fill,
                fillUnit: pack.fillUnit,
                components: pack.components.map((component) => ({
                    ingredientId: IngredientId.unsafe(component.ingredientId),
                    quantity: component.quantity,
                    isContainer: component.isContainer,
                })),
            },
        ];
    });
}

/** The request for a draft, against what the server says the item has. */
export function packsRequestFrom(
    draft: PacksDraft,
    current: ItemPacks,
    computed: readonly RecipePackCost[] | null = null,
): Omit<SetItemPacksRequest, 'lockVersion'> {
    const counterFollows = current.places.counter?.followsHome ?? true;
    const sells = (pack: PackDraft, place: PricedPlace): boolean =>
        current.places[place] !== null && pricedPlacesOf(pack, counterFollows).includes(place);
    const minor = (pack: PackDraft, place: PricedPlace): number | null => {
        const amount = packPrice(pack, place, completeCostOf(computed, pack.key));
        const offer = current.places[place];
        if (amount === null || offer === null || !sells(pack, place)) return null;
        return Math.round(amount * 10 ** exponentOf(offer.currency));
    };
    const margin = (pack: PackDraft, place: PricedPlace): number | null =>
        pack.pricing[place] === 'margin' && sells(pack, place)
            ? parseMargin(pack.margins[place])
            : null;
    const somewhere = (place: PackPlace): boolean =>
        current.places[place] !== null && draft.packs.some((pack) => pack.sellsIn.includes(place));
    return {
        places: {
            home: somewhere('home'),
            business: somewhere('business'),
            counter: somewhere('counter'),
        },
        packs: draft.packs.map((pack) => ({
            ...(pack.id === null ? {} : { id: pack.id }),
            fill: { quantity: parseQuantity(pack.fill) ?? 0, unit: pack.fillUnit },
            components: pack.components.map((component) => ({
                ingredientId: IngredientId.unsafe(component.ingredientId),
                quantity: component.quantity,
                isContainer: component.isContainer,
            })),
            prices: { home: minor(pack, 'home'), business: minor(pack, 'business') },
            margins: { home: margin(pack, 'home'), business: margin(pack, 'business') },
            sellsIn: pack.sellsIn.filter((place) => current.places[place] !== null),
        })),
    };
}

/* ── what the section tells the page ─────────────────────────────────────────────────────────── */

/** The server's publish reasons for a sold recipe, derived from the draft. */
export type PacksIssueCode = 'no_pack' | 'no_selling_place' | 'place_unpriced';

export interface PacksIssue {
    readonly key: string;
    readonly code: PacksIssueCode;
    readonly place?: PricedPlace | undefined;
    /** The field to focus. */
    readonly targetId: string;
}

/** One Costing-table row: the pack, its fill and its prices. */
export interface PackSummary {
    readonly key: string;
    readonly name: string;
    readonly fill: string;
    readonly sellsIn: readonly PackPlace[];
    /** What each place charges now; `null` where the pack does not sell. */
    readonly prices: Readonly<Record<PricedPlace, number | null>>;
    readonly pricing: Readonly<Record<PricedPlace, PackPricing>>;
}

export interface PacksReport {
    readonly dirty: boolean;
    readonly draft: PacksDraft;
    readonly rollup: readonly RecipeRollupPack[];
    /** The costs the prices were read over — a margin's price needs them at a new item's save. */
    readonly computed: readonly RecipePackCost[] | null;
    readonly issues: readonly PacksIssue[];
    readonly summary: readonly PackSummary[];
    readonly currency: CurrencyCode | null;
}

export const EMPTY_PACKS_REPORT: PacksReport = {
    dirty: false,
    draft: EMPTY_PACKS_DRAFT,
    rollup: [],
    computed: null,
    issues: [],
    summary: [],
    currency: null,
};

export const PACKS_TEST_ID = 'kitchen-packs';

/** The field ids the section draws, so a tray card can focus one. */
export const packsTargets = {
    sellsIn: (key: string) => `${PACKS_TEST_ID}-${key}-sells-in`,
    add: `${PACKS_TEST_ID}-add`,
    price: (key: string, place: PricedPlace) => `${PACKS_TEST_ID}-${key}-price-${place}`,
};

/**
 * The three publish blockers, with the same codes the server's `SellingReadiness` uses. One card a
 * reason, aimed at the first pack it is true of, so five unpriced packs are not five cards.
 */
export function packsIssuesOf(
    draft: PacksDraft,
    computed: readonly RecipePackCost[] | null = null,
    counterFollows: CounterFollows = true,
): readonly PacksIssue[] {
    if (draft.packs.length === 0) {
        return [{ key: 'no_pack', code: 'no_pack', targetId: packsTargets.add }];
    }
    const homeless = draft.packs.find((pack) => pack.sellsIn.length === 0);
    return [
        ...(homeless === undefined
            ? []
            : [
                  {
                      key: 'no_selling_place',
                      code: 'no_selling_place' as const,
                      targetId: packsTargets.sellsIn(homeless.key),
                  },
              ]),
        ...PRICED_PLACES.flatMap((place): readonly PacksIssue[] => {
            const unpriced = draft.packs.find(
                (pack) =>
                    pricedPlacesOf(pack, counterFollows).includes(place) &&
                    packPrice(pack, place, completeCostOf(computed, pack.key)) === null,
            );
            return unpriced === undefined
                ? []
                : [
                      {
                          key: `place_unpriced-${place}`,
                          code: 'place_unpriced',
                          place,
                          targetId: packsTargets.price(unpriced.key, place),
                      },
                  ];
        }),
    ];
}

const ISSUE_CODES: readonly PacksIssueCode[] = ['no_pack', 'no_selling_place', 'place_unpriced'];

/**
 * A publish the server refused for one of the three reasons — on the recipe or on its listing —
 * as the same issues the draft derives. A refusal names its reasons as `reasons.<code>[.<place>]`
 * fields (`failures.ts`); anything else is not a packs reason and is left to its caller.
 */
export function packsIssuesFromRefusal(
    fields: Readonly<Record<string, readonly string[]>>,
    draft: PacksDraft | null,
): readonly PacksIssue[] {
    return Object.keys(fields).flatMap((field): PacksIssue[] => {
        const [head, code, place] = field.split('.');
        if (head !== 'reasons' || !ISSUE_CODES.includes(code as PacksIssueCode)) return [];
        const priced = place === 'home' || place === 'business' ? place : undefined;
        if (code === 'place_unpriced' && priced === undefined) return [];
        const firstPack = draft?.packs[0];
        return [
            {
                key: priced === undefined ? String(code) : `${String(code)}-${priced}`,
                code: code as PacksIssueCode,
                place: priced,
                targetId:
                    firstPack === undefined || code === 'no_pack'
                        ? packsTargets.add
                        : priced !== undefined
                          ? packsTargets.price(firstPack.key, priced)
                          : packsTargets.sellsIn(firstPack.key),
            },
        ];
    });
}

/** What an issue's card says — the tray's wording for the draft's and the server's alike. */
export function packsIssueLabel(issue: PacksIssue, t: TFunction): string {
    return issue.code === 'no_pack'
        ? t('kitchen:packs.issueNoPack')
        : issue.code === 'no_selling_place'
          ? t('kitchen:packs.issueNoPlace')
          : t('kitchen:packs.issuePlaceUnpriced', {
                place: t(
                    issue.place === 'business'
                        ? 'kitchen:packs.placeBusiness'
                        : 'kitchen:packs.placeHome',
                ),
            });
}

/**
 * What the recipe page hands the listing inside its Selling tab: the packs draft, to aim a card,
 * and the way to Packs & prices, which the listing cannot reach itself. `null` outside the page —
 * the stand-alone product editor — where a refusal's card has no Fix.
 */
export interface PacksHost {
    readonly draft: PacksDraft | null;
    readonly open: (issue: PacksIssue) => void;
}

export const PacksHostContext = createContext<PacksHost | null>(null);

/* ── a new item's draft ──────────────────────────────────────────────────────────────────────── */

/**
 * Writes a new item's packs once it exists: reads what the item has (its places, their currency,
 * the lock the create left), then writes the draft. Answers the failure, or `null`. A draft with
 * nothing in it writes nothing.
 */
export function useWritePacksDraft(): (
    itemId: ProductId | MealId,
    draft: PacksDraft,
    computed?: readonly RecipePackCost[] | null,
) => Promise<unknown> {
    const repositories = useRepositories();
    const queryClient = useQueryClient();
    const { mutateAsync } = useSetItemPacksMutation();

    return useCallback(
        async (itemId, draft, computed = null) => {
            if (draft.packs.length === 0) {
                return null;
            }
            try {
                const current = await repositories.kitchenAdmin.getItemPacks(itemId);
                queryClient.setQueryData(queryKeys.kitchenAdmin.itemPacks(itemId), current);
                await mutateAsync({ itemId, request: packsRequestFrom(draft, current, computed) });
                return null;
            } catch (error) {
                return error;
            }
        },
        [repositories, queryClient, mutateAsync],
    );
}

/* ── the host's half ─────────────────────────────────────────────────────────────────────────── */

/** What a host hands the recipe editor as its `packs` prop. */
export interface PacksTab {
    /** The section's latest report — dirty, roll-up input, blockers, Costing rows. */
    readonly report: PacksReport;
    /** The section's save, for the page's one Save (`host-save.ts`). */
    readonly save: () => Promise<boolean>;
    /** Draws the section with what the recipe on screen knows. */
    readonly render: (facts: PacksRecipeFacts) => ReactNode;
}

/**
 * The host's side of the tab: holds what the section reports and the save it registers, the way
 * the cooked-item hosts hold the listing's. `itemId` is the sold item, `null` while it does not
 * exist yet; `key` remounts the section when the item on screen changes.
 */
export function usePacksTab(itemId: ProductId | MealId | null, key: string): PacksTab {
    const [report, setReport] = useState<PacksReport>(EMPTY_PACKS_REPORT);
    const saveRef = useRef<HostSave | null>(null);
    const register = useCallback((save: HostSave | null) => {
        saveRef.current = save;
    }, []);
    const save = useCallback(async () => (saveRef.current === null ? true : saveRef.current()), []);
    const render = useCallback(
        (facts: PacksRecipeFacts) => (
            <PacksPricesSection
                key={key}
                itemId={itemId}
                facts={facts}
                onReport={setReport}
                onRegisterSave={register}
            />
        ),
        [key, itemId, register],
    );
    return useMemo(() => ({ report, save, render }), [report, save, render]);
}

/* ── the section ─────────────────────────────────────────────────────────────────────────────── */

/** What the recipe on screen knows, handed in by the editor. */
export interface PacksRecipeFacts {
    /** The batch yield in kilograms, or `null` while it does not parse. */
    readonly yieldKg: number | null;
    readonly piecesPerBatch: number | null;
    /** `computed.packs` from the roll-up, by key; `null` while there is nothing costed. */
    readonly computed: readonly RecipePackCost[] | null;
    readonly canViewCosts: boolean;
    /** The switch at the card's end: a recipe nothing sells, only used in other recipes. */
    readonly onlyInRecipes?: OnlyInRecipes | undefined;
}

export interface OnlyInRecipes {
    readonly value: boolean;
    readonly disabled: boolean;
    /** Why it cannot be turned now, behind the (i). */
    readonly reason?: string | undefined;
    /** What one unit of the yield costs, waste included; `null` while it is not known. */
    readonly unitCost: CostAmount | null;
    readonly unit: MeasureUnit;
    readonly onChange: (next: boolean) => void;
}

export interface PacksPricesSectionProps {
    /** The item that sells the recipe; `null` while it does not exist yet. */
    readonly itemId: ProductId | MealId | null;
    readonly facts: PacksRecipeFacts;
    readonly onReport: (report: PacksReport) => void;
    readonly onRegisterSave?: RegisterHostSave | undefined;
}

export function PacksPricesSection({
    itemId,
    facts,
    onReport,
    onRegisterSave,
}: PacksPricesSectionProps) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const formatter = useFormatter();
    // Both, as the channel prices ask: the write sizes the item's packs and prices them on the lists.
    const canManageCatalogue = useCan(CATALOGUE_MANAGE_PERMISSION);
    const canManagePrices = useCan(PRICE_LIST_MANAGE_PERMISSION);
    const canManage = canManageCatalogue && canManagePrices;
    const testID = PACKS_TEST_ID;

    const query = useItemPacksQuery(itemId);
    const mutation = useSetItemPacksMutation();
    const packaging = usePackagingWholeSetQuery(undefined);
    const library: readonly IngredientAdmin[] = useMemo(
        () => (packaging.data ?? []).filter((entry) => entry.meta.status !== 'retired'),
        [packaging.data],
    );
    const data = query.data;

    /*
     * The draft and what it was seeded from. A fresh read replaces the draft only while it holds
     * nothing unsaved — the listing's save beside it refetches the item, and that must not throw a
     * half-typed price away. Discard redraws the whole page, which seeds it again from the cache.
     */
    const [base, setBase] = useState<PacksDraft>(() => packsDraftFrom(data));
    const [draft, setDraft] = useState<PacksDraft>(base);
    const [seededFrom, setSeededFrom] = useState<ItemPacks | undefined>(data);
    const dirty = JSON.stringify(draft) !== JSON.stringify(base);
    if (data !== seededFrom) {
        setSeededFrom(data);
        if (!dirty) {
            const next = packsDraftFrom(data);
            setBase(next);
            setDraft(next);
        }
    }

    const [picking, setPicking] = useState(false);
    const [attempted, setAttempted] = useState(false);
    const [failure, setFailure] = useState<unknown>(null);
    const nextKey = useRef(1);

    const nameOf = useCallback(
        (ingredientId: string): string => {
            const entry = library.find((candidate) => String(candidate.id) === ingredientId);
            return entry === undefined
                ? t('kitchen:packs.unnamedItem')
                : displayName(entry.name, locale).value;
        },
        [library, locale, t],
    );
    const packName = useCallback(
        (pack: PackDraft): string => {
            if (pack.name !== null && displayName(pack.name, locale).value !== '') {
                return displayName(pack.name, locale).value;
            }
            const container = containerOf(pack);
            if (container !== undefined) return nameOf(container.ingredientId);
            return pack.code === '' ? t('kitchen:packs.unnamed') : pack.code;
        },
        [locale, nameOf, t],
    );
    const amountText = useCallback(
        (quantity: number, unit: MeasureUnit) =>
            `${formatter.formatNumber(quantity, { maximumFractionDigits: 3 })} ${t(unitShortKey(unit))}`,
        [formatter, t],
    );

    const currencyOf = (place: PricedPlace): CurrencyCode | null =>
        data?.places[place]?.currency ?? null;
    const currency = currencyOf('home') ?? currencyOf('business');

    const counter = data?.places.counter ?? null;
    const counterFollows = counter?.followsHome ?? true;

    /* ── the report ────────────────────────────────────────────────────────────────────────── */

    const report = useMemo<PacksReport>(
        () => ({
            dirty,
            draft,
            rollup: rollupPacksFrom(draft),
            computed: facts.computed,
            issues: packsIssuesOf(draft, facts.computed, counterFollows),
            summary: draft.packs.map((pack) => {
                const fill = parseQuantity(pack.fill);
                const price = (place: PricedPlace): number | null =>
                    pricedPlacesOf(pack, counterFollows).includes(place)
                        ? packPrice(pack, place, completeCostOf(facts.computed, pack.key))
                        : null;
                return {
                    key: pack.key,
                    name: packName(pack),
                    fill: fill === null ? '' : amountText(fill, pack.fillUnit),
                    sellsIn: pack.sellsIn,
                    prices: { home: price('home'), business: price('business') },
                    pricing: pack.pricing,
                };
            }),
            currency,
        }),
        [dirty, draft, facts.computed, counterFollows, packName, amountText, currency],
    );
    // Sent only when it says something new: the host re-renders this section on every report, and
    // a report rebuilt from equal parts must not send it round again.
    const reported = useRef<string | null>(null);
    useEffect(() => {
        const said = JSON.stringify(report);
        if (said === reported.current) return;
        reported.current = said;
        onReport(report);
    }, [report, onReport]);

    /* ── saving ────────────────────────────────────────────────────────────────────────────── */

    useHostSave(onRegisterSave, async () => {
        if (itemId === null || !dirty) return true;
        setAttempted(true);
        if (data === undefined || !draftValid(draft, counterFollows)) return false;
        setFailure(null);
        try {
            const saved = await mutation.mutateAsync({
                itemId,
                request: packsRequestFrom(draft, data, facts.computed),
            });
            const next = packsDraftFrom(saved);
            setSeededFrom(saved);
            setBase(next);
            setDraft(next);
            setAttempted(false);
            return true;
        } catch (error) {
            setFailure(error);
            // Someone else moved the item: read it again under the draft, which stays as typed.
            const refused = toFailure(error);
            if (refused !== null && isConflictFailure(refused)) void query.refetch();
            return false;
        }
    });

    const refusal = toFailure(failure);
    const conflict = refusal !== null && isConflictFailure(refusal);
    const fields = refusal !== null && isValidationFailure(refusal) ? refusal.fields : {};
    const serverError = (prefix: string): string | undefined => {
        const messages = Object.entries(fields)
            .filter(([path]) => path === prefix || path.startsWith(`${prefix}.`))
            .flatMap(([, list]) => list);
        return messages.length === 0 ? undefined : messages.join(' ');
    };

    /* ── edits ─────────────────────────────────────────────────────────────────────────────── */

    const patchPack = (key: string, next: Partial<PackDraft>) => {
        setDraft((current) => ({
            ...current,
            packs: current.packs.map((pack) => (pack.key === key ? { ...pack, ...next } : pack)),
        }));
    };

    const usedContainers = new Set(
        draft.packs.flatMap((pack) => {
            const container = containerOf(pack);
            return container === undefined ? [] : [container.ingredientId];
        }),
    );
    const piecesKnown = facts.piecesPerBatch !== null && facts.piecesPerBatch > 0;
    const containers = library.filter(
        (entry) =>
            entry.capacity !== null &&
            !usedContainers.has(String(entry.id)) &&
            (entry.capacity.unit !== 'piece' || piecesKnown),
    );

    /** What a packaging item costs per item, from its pack price. */
    const pricePerItem = (entry: IngredientAdmin): CostAmount | null => {
        if (entry.purchasePrice === null) return null;
        const items = entry.itemsPerUnit;
        return items === null || items <= 0
            ? entry.purchasePrice
            : { ...entry.purchasePrice, amount: entry.purchasePrice.amount / items };
    };
    const money = (amount: CostAmount, digits = 2) =>
        formatMoney(formatter, amount.amount, amount.currency, {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
        });

    /** "Holds 0.20 Kg · $0.09 each" — what a container card says under its name. */
    const containerFacts = (entry: IngredientAdmin): string => {
        const price = pricePerItem(entry);
        return [
            entry.capacity === null
                ? null
                : t('kitchen:packs.optionHolds', {
                      amount: amountText(entry.capacity.quantity, entry.capacity.unit),
                  }),
            price === null ? null : t('kitchen:packs.optionPrice', { price: money(price) }),
        ]
            .filter((part): part is string => part !== null)
            .join(t('kitchen:packs.optionSeparator'));
    };
    const containerOption = (entry: IngredientAdmin): SelectOption => ({
        value: String(entry.id),
        label: displayName(entry.name, locale).value,
        description: containerFacts(entry),
        ...(entry.reference === null ? {} : { keywords: entry.reference }),
    });

    const addPack = (entry: IngredientAdmin) => {
        if (entry.capacity === null) return;
        const fill = fillFromCapacity(entry.capacity);
        const key = `new-${String(nextKey.current)}`;
        nextKey.current += 1;
        setDraft((current) => ({
            ...current,
            packs: [
                ...current.packs,
                {
                    key,
                    id: null,
                    code: '',
                    name: entry.name,
                    fill: String(fill.quantity),
                    fillUnit: fill.unit,
                    components: [
                        { ingredientId: String(entry.id), quantity: 1, isContainer: true },
                    ],
                    // Asked for every pack: a guess here would put it on sale somewhere unasked.
                    sellsIn: [],
                    pricing: { home: 'fixed', business: 'fixed' },
                    prices: { home: '', business: '' },
                    margins: { home: '', business: '' },
                    inherited: { home: false, business: false },
                },
            ],
        }));
    };

    /* ── drawing ───────────────────────────────────────────────────────────────────────────── */

    /** A place the kitchen has nowhere to sell on is not offered — except on a new item, unread. */
    const offered = (place: PackPlace): boolean => itemId === null || data?.places[place] != null;
    const placeOptions = (pack: PackDraft): readonly MultiSelectOption<PackPlace>[] =>
        PLACES.filter(offered).map((place) => {
            // The desk quotes from a list of its own, so this price would not reach it. A pack
            // already sold there can still be taken off.
            const locked = place === 'counter' && !counterFollows;
            return {
                value: place,
                label: t(PLACE_LABEL[place]),
                disabled: locked && !pack.sellsIn.includes('counter'),
                ...(locked
                    ? {
                          description:
                              counter?.priceListName == null
                                  ? t('kitchen:packs.counterNoList')
                                  : t('kitchen:packs.counterOtherList', {
                                        list: counter.priceListName,
                                    }),
                      }
                    : {}),
            };
        });

    const only = facts.onlyInRecipes;
    const switchedOff = only?.value === true;

    return (
        <Stack space="md" testID={testID}>
            <FailureToast
                testID={`${testID}-failed-toast`}
                failure={failure}
                title={t('kitchen:packs.saveFailed')}
                body={conflict ? t('kitchen:packs.conflict') : (refusal?.message ?? null)}
            />

            <FormSection
                first
                variant="card"
                testID={`${testID}-packs`}
                nativeID={`${testID}-packs`}
                title={t('kitchen:packs.packsTitle')}
                actions={
                    only === undefined ? undefined : (
                        <View className="flex-row items-center gap-2">
                            <Switch
                                testID={`${testID}-only-in-recipes`}
                                label={t('kitchen:packs.onlyInRecipes')}
                                checked={only.value}
                                disabled={only.disabled}
                                onChange={only.onChange}
                            />
                            {only.reason === undefined ? null : (
                                <InfoTip
                                    testID={`${testID}-only-in-recipes-reason`}
                                    label={t('kitchen:packs.onlyInRecipes')}
                                    text={only.reason}
                                />
                            )}
                        </View>
                    )
                }
            >
                {switchedOff ? (
                    <View
                        testID={`${testID}-unit-cost`}
                        className="flex-row flex-wrap items-baseline gap-3 rounded-xl bg-surface-sunken px-4 py-3"
                    >
                        <Text variant="caption" tone="secondary">
                            {t('kitchen:packs.unitCost', { unit: t(unitShortKey(only.unit)) })}
                        </Text>
                        <Text variant="bodyStrong" className="tabular-nums">
                            {only.unitCost === null || !facts.canViewCosts
                                ? t('kitchen:list.noValue')
                                : money(only.unitCost)}
                        </Text>
                    </View>
                ) : (
                    <Stack space="sm">
                        {serverError('places') === undefined ? null : (
                            <Text testID={`${testID}-places-error`} variant="caption" tone="danger">
                                {serverError('places')}
                            </Text>
                        )}
                        {/* Two to a row from a desk's width; the last odd one keeps its half. */}
                        <View className="-m-[7px] flex-row flex-wrap">
                            {draft.packs.map((pack, index) => {
                                const component = containerOf(pack);
                                return (
                                    <View key={pack.key} className="w-full p-[7px] xl:w-1/2">
                                        <PackCard
                                            testID={`${testID}-${pack.key}`}
                                            pack={pack}
                                            name={packName(pack)}
                                            perBatch={packsPerBatch(
                                                pack,
                                                facts.yieldKg,
                                                facts.piecesPerBatch,
                                            )}
                                            container={
                                                component === undefined
                                                    ? undefined
                                                    : library.find(
                                                          (entry) =>
                                                              String(entry.id) ===
                                                              component.ingredientId,
                                                      )
                                            }
                                            nameOf={nameOf}
                                            amountText={amountText}
                                            library={library}
                                            containerOptions={containers.map(containerOption)}
                                            placeOptions={placeOptions(pack)}
                                            counterFollows={counterFollows}
                                            currencyOf={currencyOf}
                                            cost={
                                                facts.canViewCosts
                                                    ? (facts.computed?.find(
                                                          (entry) => entry.key === pack.key,
                                                      ) ?? null)
                                                    : undefined
                                            }
                                            canManage={canManage}
                                            attempted={attempted}
                                            serverError={(field) =>
                                                serverError(`packs.${String(index)}.${field}`)
                                            }
                                            onChange={(next) => {
                                                patchPack(pack.key, next);
                                            }}
                                            onRemove={() => {
                                                setDraft((current) => ({
                                                    ...current,
                                                    packs: current.packs.filter(
                                                        (entry) => entry.key !== pack.key,
                                                    ),
                                                }));
                                            }}
                                        />
                                    </View>
                                );
                            })}
                        </View>
                        {canManage ? (
                            <Pressable
                                testID={packsTargets.add}
                                nativeID={packsTargets.add}
                                role="button"
                                accessibilityRole="button"
                                accessibilityLabel={t('kitchen:packs.addPack')}
                                onPress={() => {
                                    setPicking(true);
                                }}
                                className="h-[76px] flex-row items-center justify-center gap-2.5 rounded-2xl border border-dashed border-stroke-strong web:transition-colors web:hover:bg-surface-brand-subtle"
                            >
                                <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-brand-subtle">
                                    <Icon name="plus" className="text-content-on-brand-subtle" />
                                </View>
                                <Text
                                    variant="bodyStrong"
                                    className="!text-content-on-brand-subtle"
                                >
                                    {t('kitchen:packs.addPack')}
                                </Text>
                            </Pressable>
                        ) : draft.packs.length === 0 ? (
                            <Text testID={`${testID}-empty`} tone="secondary">
                                {t('kitchen:packs.empty')}
                            </Text>
                        ) : null}
                    </Stack>
                )}
            </FormSection>

            <ContainerPicker
                testID={`${testID}-picker`}
                open={picking}
                loading={packaging.isPending}
                containers={containers}
                factsOf={containerFacts}
                onClose={() => {
                    setPicking(false);
                }}
                onPick={(entry) => {
                    setPicking(false);
                    addPack(entry);
                }}
            />
        </Stack>
    );
}

const PLACE_LABEL = {
    home: 'kitchen:packs.placeHome',
    business: 'kitchen:packs.placeBusinessLong',
    counter: 'kitchen:packs.placeCounter',
} as const satisfies Readonly<Record<PackPlace, string>>;

/** A container's own photo, or the box glyph on the brand's subtle fill. */
function ContainerPicture({
    entry,
    name,
    className,
}: {
    readonly entry: IngredientAdmin | undefined;
    readonly name: string;
    readonly className: string;
}) {
    return (
        <View
            className={`items-center justify-center overflow-hidden rounded-xl bg-surface-brand-subtle ${className}`}
        >
            {entry?.photoUrl == null ? (
                <Icon name="package" size="lg" className="text-content-on-brand-subtle" />
            ) : (
                <EntityImage
                    assetId={undefined}
                    photoUrl={entry.photoUrl}
                    seed={String(entry.id)}
                    label={name}
                    decorative
                    className="h-full w-full"
                />
            )}
        </View>
    );
}

/**
 * "Add a pack": every container no pack uses yet, three to a row with its picture, what it holds
 * and what one costs. A press adds it; there is nothing to confirm.
 */
function ContainerPicker({
    open,
    loading,
    containers,
    factsOf,
    onClose,
    onPick,
    testID,
}: {
    readonly open: boolean;
    readonly loading: boolean;
    readonly containers: readonly IngredientAdmin[];
    readonly factsOf: (entry: IngredientAdmin) => string;
    readonly onClose: () => void;
    readonly onPick: (entry: IngredientAdmin) => void;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const [search, setSearch] = useState('');
    const needle = search.trim().toLocaleLowerCase();
    const found = containers.filter((entry) =>
        `${entry.name.en} ${entry.name.ar ?? ''} ${entry.reference ?? ''}`
            .toLocaleLowerCase()
            .includes(needle),
    );
    const close = () => {
        setSearch('');
        onClose();
    };
    return (
        <Dialog
            testID={testID}
            look="card"
            size="wide"
            open={open}
            onClose={close}
            title={t('kitchen:packs.addPack')}
        >
            <SearchInput
                testID={`${testID}-search`}
                label={t('kitchen:packs.searchPackaging')}
                placeholder={t('kitchen:packs.searchPackaging')}
                value={search}
                onChangeText={setSearch}
            />
            {found.length === 0 ? (
                <Text testID={`${testID}-empty`} tone="secondary">
                    {t(
                        loading
                            ? 'kitchen:packs.packagingLoading'
                            : needle === ''
                              ? 'kitchen:packs.noContainers'
                              : 'kitchen:packs.noPackagingFound',
                    )}
                </Text>
            ) : (
                <View className="-m-[5px] flex-row flex-wrap">
                    {found.map((entry) => {
                        const name = displayName(entry.name, locale).value;
                        return (
                            <View key={String(entry.id)} className="w-1/2 p-[5px] md:w-1/3">
                                <Pressable
                                    testID={`${testID}-${String(entry.id)}`}
                                    role="button"
                                    accessibilityRole="button"
                                    accessibilityLabel={`${name}, ${factsOf(entry)}`}
                                    onPress={() => {
                                        setSearch('');
                                        onPick(entry);
                                    }}
                                    className="flex-1 gap-2.5 rounded-2xl border border-stroke-subtle bg-surface-raised p-3.5 web:transition-colors web:hover:border-surface-brand web:hover:bg-surface-brand-subtle"
                                >
                                    <ContainerPicture
                                        entry={entry}
                                        name={name}
                                        className="h-[84px] w-full"
                                    />
                                    <View>
                                        <Text variant="bodyStrong" numberOfLines={2}>
                                            {name}
                                        </Text>
                                        <Text variant="caption" tone="secondary">
                                            {factsOf(entry)}
                                        </Text>
                                    </View>
                                </Pressable>
                            </View>
                        );
                    })}
                </View>
            )}
        </Dialog>
    );
}

/* ── one pack ────────────────────────────────────────────────────────────────────────────────── */

export interface PackCardProps {
    readonly pack: PackDraft;
    readonly name: string;
    readonly perBatch: number | null;
    /** The container's packaging record, when it has one and it resolved. */
    readonly container: IngredientAdmin | undefined;
    readonly nameOf: (ingredientId: string) => string;
    readonly amountText: (quantity: number, unit: MeasureUnit) => string;
    /** Every packaging item, for the "+ Add" picker. */
    readonly library: readonly IngredientAdmin[];
    /** The containers no other pack uses, for "Choose container". */
    readonly containerOptions: readonly SelectOption[];
    /** The places this pack may sell in. */
    readonly placeOptions: readonly MultiSelectOption<PackPlace>[];
    /** Whether Counter charges the Marketplace's price. */
    readonly counterFollows: CounterFollows;
    readonly currencyOf: (place: PricedPlace) => CurrencyCode | null;
    /** The server's cost; `null` while nothing is costed, `undefined` when costs are not shown. */
    readonly cost: RecipePackCost | null | undefined;
    readonly canManage: boolean;
    readonly attempted: boolean;
    readonly serverError: (field: string) => string | undefined;
    readonly onChange: (next: Partial<PackDraft>) => void;
    readonly onRemove: () => void;
    readonly testID: string;
}

/**
 * One pack: its picture, name and how many a batch fills; where it sells and its fill; the packaging
 * it is made of; what one costs; and one price for each of the two lists it sells on.
 */
export function PackCard({
    pack,
    name,
    perBatch,
    container,
    nameOf,
    amountText,
    library,
    containerOptions,
    placeOptions,
    counterFollows,
    currencyOf,
    cost,
    canManage,
    attempted,
    serverError,
    onChange,
    onRemove,
    testID,
}: PackCardProps) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const containerPart = containerOf(pack);
    const extras = pack.components.filter((component) => !component.isContainer);
    const used = new Set(pack.components.map((component) => component.ingredientId));
    const partOptions: readonly SelectOption[] = library
        .filter((entry) => !used.has(String(entry.id)))
        .map((entry) => ({
            value: String(entry.id),
            label: displayName(entry.name, locale).value,
            ...(entry.reference === null ? {} : { keywords: entry.reference }),
        }));

    const capacity = container?.capacity == null ? null : fillFromCapacity(container.capacity);
    const fillChanged =
        container?.capacity != null &&
        capacity !== null &&
        parseQuantity(pack.fill) !== capacity.quantity;
    const fillError =
        serverError('fill') ??
        (attempted && fillInvalid(pack) ? t('kitchen:packs.fillInvalid') : undefined);

    const completeCost = cost != null && cost.withheldReason === null ? cost.cost : null;
    const sellsInError = serverError('sells_in');

    return (
        <View
            testID={testID}
            className="h-full gap-4 rounded-2xl border border-stroke-subtle bg-surface-raised p-4"
        >
            <View className="flex-row items-center gap-3">
                <ContainerPicture entry={container} name={name} className="h-12 w-12" />
                <View className="min-w-0 flex-1">
                    <Text testID={`${testID}-name`} variant="section" numberOfLines={2}>
                        {name}
                    </Text>
                    {perBatch === null ? null : (
                        <Text testID={`${testID}-per-batch`} variant="caption" tone="secondary">
                            {t('kitchen:packs.perBatch', { count: perBatch })}
                        </Text>
                    )}
                </View>
                {canManage ? (
                    <RowMenu
                        testID={`${testID}-menu`}
                        label={t('kitchen:packs.actions', { name })}
                        actions={[
                            {
                                key: 'remove',
                                testID: `${testID}-remove`,
                                label: t('kitchen:packs.removePack'),
                                icon: 'trash',
                                tone: 'danger',
                                onSelect: onRemove,
                            },
                        ]}
                    />
                ) : null}
            </View>

            <View className="flex-row items-start gap-3">
                <MultiSelect<PackPlace>
                    className="min-w-0 flex-[3]"
                    testID={packsTargets.sellsIn(pack.key)}
                    id={packsTargets.sellsIn(pack.key)}
                    label={t('kitchen:packs.sellsIn')}
                    required
                    placeholder={t('kitchen:packs.sellsInPlaceholder')}
                    options={placeOptions}
                    value={pack.sellsIn}
                    disabled={!canManage}
                    {...(sellsInError === undefined ? {} : { error: sellsInError })}
                    onChange={(sellsIn) => {
                        onChange({ sellsIn });
                    }}
                />
                <QuantityInput
                    className="min-w-0 flex-[2]"
                    testID={`${testID}-fill`}
                    id={`${testID}-fill`}
                    label={t('kitchen:packs.fill')}
                    value={pack.fill}
                    unit={t(unitShortKey(pack.fillUnit))}
                    placeholder={capacity === null ? undefined : String(capacity.quantity)}
                    disabled={!canManage}
                    {...(fillError !== undefined
                        ? { error: fillError }
                        : fillChanged && container?.capacity != null
                          ? {
                                hint: t('kitchen:packs.containerHolds', {
                                    amount: amountText(
                                        container.capacity.quantity,
                                        container.capacity.unit,
                                    ),
                                }),
                            }
                          : {})}
                    onChangeText={(next) => {
                        onChange({ fill: next });
                    }}
                />
            </View>

            <View className="gap-1.5">
                <Text variant="caption">{t('kitchen:packs.packaging')}</Text>
                <View className="flex-row flex-wrap items-center gap-1.5">
                    {containerPart === undefined ? (
                        canManage ? (
                            <Select
                                trigger="pill"
                                value={null}
                                testID={`${testID}-choose-container`}
                                label={t('kitchen:packs.chooseContainer')}
                                placeholder={t('kitchen:packs.chooseContainer')}
                                options={containerOptions}
                                onChange={(ingredientId) => {
                                    onChange({
                                        components: [
                                            { ingredientId, quantity: 1, isContainer: true },
                                            ...pack.components,
                                        ],
                                    });
                                }}
                            />
                        ) : null
                    ) : (
                        <Badge
                            testID={`${testID}-container`}
                            tone="brand"
                            size="lg"
                            label={nameOf(containerPart.ingredientId)}
                        />
                    )}
                    {extras.map((part) => (
                        <View
                            key={part.ingredientId}
                            className="flex-row items-center rounded-full bg-surface-sunken"
                        >
                            <Badge
                                testID={`${testID}-part-${part.ingredientId}`}
                                tone="neutral"
                                size="lg"
                                label={nameOf(part.ingredientId)}
                            />
                            {canManage ? (
                                <IconButton
                                    variant="ghost"
                                    size="sm"
                                    testID={`${testID}-part-${part.ingredientId}-remove`}
                                    label={t('kitchen:packs.removePart', {
                                        name: nameOf(part.ingredientId),
                                    })}
                                    icon={<Icon name="close" size="sm" />}
                                    onPress={() => {
                                        onChange({
                                            components: pack.components.filter(
                                                (component) =>
                                                    component.ingredientId !== part.ingredientId,
                                            ),
                                        });
                                    }}
                                />
                            ) : null}
                        </View>
                    ))}
                    {canManage ? (
                        <Select
                            trigger="pill"
                            value={null}
                            testID={`${testID}-add-part`}
                            label={t('kitchen:packs.addPartLabel')}
                            placeholder={t('kitchen:packs.addPart')}
                            options={partOptions}
                            onChange={(ingredientId) => {
                                onChange({
                                    components: [
                                        ...pack.components,
                                        { ingredientId, quantity: 1, isContainer: false },
                                    ],
                                });
                            }}
                        />
                    ) : null}
                </View>
                {containerPart === undefined ? (
                    <Text testID={`${testID}-no-container`} variant="caption" tone="warning">
                        {t('kitchen:packs.noContainer')}
                    </Text>
                ) : null}
                {serverError('components') === undefined ? null : (
                    <Text testID={`${testID}-components-error`} variant="caption" tone="danger">
                        {serverError('components')}
                    </Text>
                )}
            </View>

            {cost === undefined ? null : <PackCostBox testID={`${testID}-cost`} cost={cost} />}

            {pricedPlacesOf(pack, counterFollows).map((place) => (
                <PackPriceRow
                    key={place}
                    pack={pack}
                    place={place}
                    counterFollows={counterFollows}
                    cost={completeCost}
                    // With no cost on screen there is nothing to say a margin about.
                    costHidden={cost === undefined}
                    currency={currencyOf(place)}
                    disabled={!canManage}
                    error={
                        serverError(`prices.${place}`) ??
                        serverError(`margins.${place}`) ??
                        (attempted && priceFieldInvalid(pack, place)
                            ? t(
                                  pack.pricing[place] === 'margin'
                                      ? 'kitchen:packs.marginInvalid'
                                      : 'kitchen:packs.priceInvalid',
                              )
                            : undefined)
                    }
                    onChange={onChange}
                />
            ))}
        </View>
    );
}

/**
 * One price of a pack: how it is set, the box to set it in, and what that comes to.
 *
 * Turning the toggle carries the figure over — a $2.50 price that keeps 78% becomes a 78% margin,
 * and a 40% margin that sells at $8.00 becomes an $8.00 price — so a press never moves the price.
 */
function PackPriceRow({
    pack,
    place,
    counterFollows,
    cost,
    costHidden,
    currency,
    disabled,
    error,
    onChange,
}: {
    readonly pack: PackDraft;
    readonly place: PricedPlace;
    readonly counterFollows: CounterFollows;
    readonly cost: CostAmount | null;
    readonly costHidden: boolean;
    readonly currency: CurrencyCode | null;
    readonly disabled: boolean;
    readonly error: string | undefined;
    readonly onChange: (next: Partial<PackDraft>) => void;
}) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const fieldId = packsTargets.price(pack.key, place);
    const mode = pack.pricing[place];
    const price = packPrice(pack, place, cost);
    const margin = cost === null ? null : packMargin(price, cost.amount);
    const money = (amount: number) =>
        formatMoney(formatter, amount, cost?.currency ?? currency, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    const atCounter = counterFollows && pack.sellsIn.includes('counter');
    const title = t(
        place === 'business'
            ? 'kitchen:packs.priceBusiness'
            : !atCounter
              ? 'kitchen:packs.priceHome'
              : pack.sellsIn.includes('home')
                ? 'kitchen:packs.priceHomeAndCounter'
                : 'kitchen:packs.priceCounter',
    );

    const turn = (next: PackPricing) => {
        if (next === mode) return;
        const exponent = exponentOf(currency ?? cost?.currency);
        onChange({
            pricing: { ...pack.pricing, [place]: next },
            ...(next === 'margin'
                ? margin !== null && margin.exact > 0
                    ? {
                          margins: {
                              ...pack.margins,
                              [place]: String(Math.round(margin.exact * 100) / 100),
                          },
                      }
                    : {}
                : price === null
                  ? {}
                  : { prices: { ...pack.prices, [place]: price.toFixed(exponent) } }),
        });
    };

    return (
        <View className="gap-2.5 border-t border-stroke-subtle pt-3">
            <View className="flex-row flex-wrap items-center justify-between gap-2">
                <View className="flex-row items-center gap-2">
                    <Text variant="bodyStrong">{title}</Text>
                    <InfoTip
                        testID={`${fieldId}-tip`}
                        label={title}
                        text={t('kitchen:packs.marginTip')}
                    />
                </View>
                {costHidden ? null : (
                    <SegmentedControl<PackPricing>
                        testID={`${fieldId}-pricing`}
                        label={title}
                        value={mode}
                        onChange={(next) => {
                            if (!disabled) turn(next);
                        }}
                        items={[
                            {
                                value: 'fixed',
                                testID: `${fieldId}-pricing-fixed`,
                                label: t('kitchen:packs.fixedPrice'),
                            },
                            {
                                value: 'margin',
                                testID: `${fieldId}-pricing-margin`,
                                label: t('kitchen:packs.percentMargin'),
                            },
                        ]}
                    />
                )}
            </View>
            <View className="flex-row flex-wrap items-center gap-3">
                <View className="w-36">
                    {mode === 'margin' ? (
                        <QuantityInput
                            testID={fieldId}
                            id={fieldId}
                            labelHidden
                            label={`${title} · ${t('kitchen:packs.percentMargin')}`}
                            value={pack.margins[place]}
                            unit="%"
                            disabled={disabled || costHidden}
                            {...(error === undefined ? {} : { error })}
                            onChangeText={(next) => {
                                onChange({ margins: { ...pack.margins, [place]: next } });
                            }}
                        />
                    ) : (
                        <QuantityInput
                            testID={fieldId}
                            id={fieldId}
                            labelHidden
                            label={title}
                            placeholder={t('kitchen:packs.noPrice')}
                            value={pack.prices[place]}
                            disabled={disabled}
                            {...(currency === null ? {} : { unit: currency })}
                            {...(error === undefined ? {} : { error })}
                            onChangeText={(next) => {
                                onChange({
                                    prices: { ...pack.prices, [place]: next },
                                    inherited: { ...pack.inherited, [place]: false },
                                });
                            }}
                        />
                    )}
                </View>
                {mode === 'margin' && parseMargin(pack.margins[place]) !== null && cost === null ? (
                    <Text testID={`${fieldId}-waiting`} variant="caption" tone="warning">
                        {t('kitchen:packs.marginWaiting')}
                    </Text>
                ) : margin === null || price === null ? null : (
                    <View className="min-w-0 shrink flex-row items-center gap-2">
                        {mode === 'fixed' ? (
                            <InfoTip
                                testID={`${fieldId}-lock`}
                                icon="lock"
                                label={t('kitchen:packs.fixedPrice')}
                                text={t('kitchen:packs.fixedTip')}
                            />
                        ) : null}
                        <Text
                            testID={`${fieldId}-margin`}
                            variant="bodyStrong"
                            tone={margin.amount < 0 ? 'danger' : undefined}
                            className={
                                margin.amount < 0 ? undefined : '!text-content-on-brand-subtle'
                            }
                        >
                            {mode === 'fixed'
                                ? t('kitchen:packs.margin', {
                                      percent: margin.percent,
                                      amount: money(margin.amount),
                                  })
                                : t('kitchen:packs.sellsAt', {
                                      price: money(price),
                                      amount: money(margin.amount),
                                  })}
                        </Text>
                    </View>
                )}
                {pack.inherited[place] && mode === 'fixed' ? (
                    <InfoTip
                        testID={`${fieldId}-inherited`}
                        label={title}
                        text={t('kitchen:packs.inherited')}
                    />
                ) : null}
            </View>
        </View>
    );
}

/** "Ingredients $0.42 + Packaging $0.14 = Cost per pack $0.56", or what is known and why not more. */
function PackCostBox({
    cost,
    testID,
}: {
    readonly cost: RecipePackCost | null;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const figure = (label: string, amount: CostAmount | null) => (
        <View className="min-w-0 flex-1">
            <Text variant="caption" tone="secondary" numberOfLines={1}>
                {label}
            </Text>
            <Text variant="bodyStrong" className="tabular-nums">
                {amount === null
                    ? t('kitchen:list.noValue')
                    : formatMoney(formatter, amount.amount, amount.currency, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                      })}
            </Text>
        </View>
    );
    const sign = (glyph: string) => (
        <Text aria-hidden tone="secondary">
            {glyph}
        </Text>
    );
    const withheld = cost?.withheldReason ?? null;
    return (
        <View
            testID={testID}
            className="flex-row flex-wrap items-center gap-3 rounded-xl bg-surface-sunken px-3 py-2.5"
        >
            {figure(t('kitchen:packs.costContents'), cost?.contents ?? null)}
            {withheld === null ? (
                <>
                    {sign('+')}
                    {figure(t('kitchen:packs.costPackaging'), cost?.packaging ?? null)}
                    {sign('=')}
                    {figure(t('kitchen:packs.costPerPack'), cost?.cost ?? null)}
                </>
            ) : (
                <Text variant="caption" tone="warning" className="min-w-0 flex-[2]">
                    {t(`kitchen:packs.withheld.${withheld}`)}
                </Text>
            )}
        </View>
    );
}

/* ── the Costing tab's table ─────────────────────────────────────────────────────────────────── */

/** One price of one pack: a pack sold at both prices has two rows, a pack sold nowhere has one. */
interface PackPriceRow {
    readonly key: string;
    readonly pack: PackSummary;
    readonly place: PricedPlace | null;
    readonly sellsIn: readonly PackPlace[];
}

/**
 * Costing's "Each pack": what one costs, half by half, what it sells at and what that leaves.
 *
 * A row is a pack at one of its two prices — Marketplace and Counter share one, Business has its
 * own — because the price, how it is set and the margin are all the price's, not the pack's.
 */
export function PackCostTable({
    report,
    computed,
    testID,
}: {
    readonly report: PacksReport;
    readonly computed: readonly RecipePackCost[] | null;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const dash = t('kitchen:list.noValue');
    const costOf = (key: string) => computed?.find((entry) => entry.key === key) ?? null;
    const money = (amount: number | null | undefined, currency: CurrencyCode | null) =>
        amount == null
            ? dash
            : formatMoney(formatter, amount, currency, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
              });
    const rows = report.summary.flatMap((pack): readonly PackPriceRow[] => {
        const priced = PRICED_PLACES.map((place) => ({
            key: `${pack.key}-${place}`,
            pack,
            place,
            sellsIn: pack.sellsIn.filter(
                (entry) => (entry === 'business') === (place === 'business'),
            ),
        })).filter((row) => row.sellsIn.length > 0);
        return priced.length > 0 ? priced : [{ key: pack.key, pack, place: null, sellsIn: [] }];
    });
    const priceOf = (row: PackPriceRow) => (row.place === null ? null : row.pack.prices[row.place]);
    const figure = (row: PackPriceRow, key: string, text: string) => (
        <Text testID={`${testID}-${row.key}-${key}`} variant="mono" numberOfLines={1}>
            {text}
        </Text>
    );

    const columns: readonly DataListColumn<PackPriceRow>[] = [
        {
            key: 'pack',
            label: t('kitchen:packs.columnPack'),
            width: 170,
            priority: UNDROPPABLE_PRIORITY,
            render: (row) => (
                <Text testID={`${testID}-${row.key}-pack`} variant="bodyStrong" numberOfLines={1}>
                    {row.pack.fill === ''
                        ? row.pack.name
                        : t('kitchen:packs.packWithFill', {
                              name: row.pack.name,
                              fill: row.pack.fill,
                          })}
                </Text>
            ),
        },
        {
            key: 'sellsIn',
            label: t('kitchen:packs.sellsIn'),
            width: 180,
            priority: 2,
            render: (row) => (
                <Text testID={`${testID}-${row.key}-sells-in`} numberOfLines={1}>
                    {row.sellsIn.length === 0
                        ? dash
                        : row.sellsIn
                              .map((place) => t(PLACE_LABEL[place]))
                              .join(t('kitchen:common.listSeparator'))}
                </Text>
            ),
        },
        {
            key: 'ingredients',
            label: t('kitchen:packs.costContents'),
            width: 110,
            priority: 3,
            render: (row) => {
                const contents = costOf(row.pack.key)?.contents;
                return figure(
                    row,
                    'ingredients',
                    money(contents?.amount, contents?.currency ?? null),
                );
            },
        },
        {
            key: 'packaging',
            label: t('kitchen:packs.costPackaging'),
            width: 110,
            priority: 3,
            render: (row) => {
                const packaging = costOf(row.pack.key)?.packaging;
                return figure(
                    row,
                    'packaging',
                    money(packaging?.amount, packaging?.currency ?? null),
                );
            },
        },
        {
            key: 'cost',
            label: t('kitchen:packs.columnCost'),
            width: 96,
            priority: UNDROPPABLE_PRIORITY,
            render: (row) => {
                const cost = costOf(row.pack.key)?.cost;
                return figure(row, 'cost', money(cost?.amount, cost?.currency ?? null));
            },
        },
        {
            key: 'price',
            label: t('kitchen:packs.columnPrice'),
            width: 180,
            priority: UNDROPPABLE_PRIORITY,
            render: (row) => {
                const price = priceOf(row);
                return (
                    <View className="flex-row items-center gap-2">
                        <Text testID={`${testID}-${row.key}-price`} variant="bodyStrong">
                            {money(price, report.currency)}
                        </Text>
                        {price === null || row.place === null ? null : (
                            <Badge
                                size="sm"
                                tone={row.pack.pricing[row.place] === 'margin' ? 'info' : 'neutral'}
                                label={t(
                                    row.pack.pricing[row.place] === 'margin'
                                        ? 'kitchen:packs.percentMargin'
                                        : 'kitchen:packs.fixedPrice',
                                )}
                            />
                        )}
                    </View>
                );
            },
        },
        {
            key: 'margin',
            label: t('kitchen:packs.columnMargin'),
            width: 90,
            priority: UNDROPPABLE_PRIORITY,
            render: (row) => {
                const price = priceOf(row);
                const margin = packMargin(
                    price,
                    completeCostOf(computed, row.pack.key)?.amount ?? null,
                );
                return figure(row, 'margin', margin === null ? dash : `${String(margin.percent)}%`);
            },
        },
    ];

    if (rows.length === 0) {
        return (
            <Text testID={`${testID}-empty`} variant="caption" tone="secondary">
                {t('kitchen:packs.empty')}
            </Text>
        );
    }
    return (
        <DataTable<PackPriceRow>
            lines
            testID={testID}
            label={t('kitchen:packs.costingTitle')}
            columns={columns}
            rows={rows}
            rowKey={(row) => row.key}
            density="md"
        />
    );
}
