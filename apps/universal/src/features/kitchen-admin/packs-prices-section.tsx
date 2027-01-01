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
    Button,
    Checkbox,
    DataTable,
    Dialog,
    ErrorState,
    FailureToast,
    FormSection,
    Icon,
    InfoTip,
    MultiSelect,
    PriceInput,
    QuantityInput,
    RowMenu,
    SearchInput,
    Select,
    Stack,
    Switch,
    Text,
    UNDROPPABLE_PRIORITY,
    hoverTextProps,
} from '@healthy360/design-system';
import type { DataListColumn, SelectOption } from '@healthy360/design-system';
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
import {
    CATALOGUE_MANAGE_PERMISSION,
    PRICE_LIST_MANAGE_PERMISSION,
    PRICE_LIST_VIEW_PERMISSION,
} from './entity-registry.ts';
import { displayName, formatMoney, parseAmount, parseQuantity, unitShortKey } from './format.ts';
import { useHostSave } from './host-save.ts';
import type { HostSave, RegisterHostSave } from './host-save.ts';

/**
 * The recipe editor's **Packs & prices** tab — what a sold recipe is sold in, where, and for how
 * much (the recipe editor canvas, boards PO-3 to PO-3d).
 *
 * ```
 * Packs                                                 ( o ) Only used in other recipes
 *  ┌ ▣ Dessert cup 200 g         ⋯ ┐ ┌ ▣ Catering tray 2 kg        ⋯ ┐ ┌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┐
 *  │   [0.20 Kg]  47 per batch     │ │ …                             │ ╎  ＋ Add packs   ╎
 *  │ ☑ Marketplace  78% [2.50 $|%] │ │                               │ └╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┘
 *  │ ☑ Counter    $2.33 [  76 $|%] │ │                               │
 *  │ ☐ Business                    │ │                               │
 *  │ ───────────────────────────── │ │                               │
 *  │ Cost $0.56      (Packaging ⌄) │ │                               │
 *  └───────────────────────────────┘ └───────────────────────────────┘
 * ```
 *
 * The card is small on purpose — three to a row at a desk (the Packs & prices canvas, board PO-17):
 * a place and its price are one line, and everything that only explains is on hover.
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
 * Marketplace, Counter and Business are three prices. Ticking Counter starts it at the Marketplace's
 * figure, and from there the two are typed apart. On a new recipe there is no item yet, so the
 * draft is held and written once the item exists (`useWritePacksDraft`).
 */

/* ── the draft ───────────────────────────────────────────────────────────────────────────────── */

/** Every place carries a price of its own. */
export type PricedPlace = PackPlace;
const PLACES: readonly PackPlace[] = ['home', 'counter', 'business'];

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
    /**
     * The price shown stands in for the pack's own: the item's, or at the counter the Marketplace's.
     * Cleared once it is typed over.
     */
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
        packs: data.packs.map((pack) => {
            // A counter that still charges the Marketplace's price is set the way that one is, so a
            // margin kept there is not frozen into an amount by the first save.
            const marginOf = (place: PricedPlace): number | null =>
                place === 'counter' && pack.prices.counter?.inherited === true
                    ? pack.margins.home
                    : pack.margins[place];
            const each = <T,>(read: (place: PricedPlace) => T): Record<PricedPlace, T> => ({
                home: read('home'),
                counter: read('counter'),
                business: read('business'),
            });
            return {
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
                pricing: each((place) => (marginOf(place) === null ? 'fixed' : 'margin')),
                margins: each((place) => String(marginOf(place) ?? '')),
                prices: each((place) => text(place, pack.prices[place]?.amountMinor)),
                inherited: each((place) => pack.prices[place]?.inherited ?? false),
            };
        }),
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

/** The prices a pack needs: one for each place it sells. */
export function pricedPlacesOf(pack: Pick<PackDraft, 'sellsIn'>): readonly PricedPlace[] {
    return PLACES.filter((place) => pack.sellsIn.includes(place));
}

/**
 * Ticks or unticks a place. A counter with no price of its own starts at the Marketplace's, set the
 * same way; one already priced keeps what it had.
 */
export function withPlace(pack: PackDraft, place: PackPlace, on: boolean): Partial<PackDraft> {
    const sellsIn = PLACES.filter((entry) => (entry === place ? on : pack.sellsIn.includes(entry)));
    const hasOwn =
        !pack.inherited.counter && (pack.prices.counter !== '' || pack.margins.counter !== '');
    if (place !== 'counter' || !on || hasOwn) return { sellsIn };
    return {
        sellsIn,
        pricing: { ...pack.pricing, counter: pack.pricing.home },
        prices: { ...pack.prices, counter: pack.prices.home },
        margins: { ...pack.margins, counter: pack.margins.home },
        inherited: { ...pack.inherited, counter: false },
    };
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

/** A pack's cost as far as it is known: an ingredient with no price is in it as zero. */
function statedCostOf(computed: readonly RecipePackCost[] | null, key: string): CostAmount | null {
    const cost = computed?.find((entry) => entry.key === key);
    return cost != null && cost.withheldReason === null ? cost.cost : null;
}

/** The cost a price may be worked out from: a margin over one short of a price sells too low. */
function completeCostOf(
    computed: readonly RecipePackCost[] | null,
    key: string,
): CostAmount | null {
    return computed?.find((entry) => entry.key === key)?.hasMissingPrices === true
        ? null
        : statedCostOf(computed, key);
}

function priceFieldInvalid(pack: PackDraft, place: PricedPlace): boolean {
    return pack.pricing[place] === 'margin'
        ? pack.margins[place].trim() !== '' && parseMargin(pack.margins[place]) === null
        : priceInvalid(pack.prices[place]);
}

function draftValid(draft: PacksDraft): boolean {
    return draft.packs.every(
        (pack) =>
            !fillInvalid(pack) &&
            pricedPlacesOf(pack).every((place) => !priceFieldInvalid(pack, place)),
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
    const sells = (pack: PackDraft, place: PricedPlace): boolean =>
        current.places[place] !== null && pricedPlacesOf(pack).includes(place);
    const minor = (pack: PackDraft, place: PricedPlace): number | null => {
        const amount = packPrice(pack, place, completeCostOf(computed, pack.key));
        const offer = current.places[place];
        if (amount === null || offer?.currency == null || !sells(pack, place)) return null;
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
            prices: {
                home: minor(pack, 'home'),
                counter: minor(pack, 'counter'),
                business: minor(pack, 'business'),
            },
            margins: {
                home: margin(pack, 'home'),
                counter: margin(pack, 'counter'),
                business: margin(pack, 'business'),
            },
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
    /** `undefined` for a reader who may not see the packs: left out of the costing, not costed as none. */
    readonly rollup: readonly RecipeRollupPack[] | undefined;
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
        ...PLACES.flatMap((place): readonly PacksIssue[] => {
            const unpriced = draft.packs.find(
                (pack) =>
                    pricedPlacesOf(pack).includes(place) &&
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
        const priced = PLACES.find((entry) => entry === place);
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
                place: t(PLACE_NAME[issue.place ?? 'home']),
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

    // The packs carry their prices, so the server asks the price-list code to read them. Without it
    // the card keeps only its switch, which is the recipe's: an empty list here would be a lie.
    const canView = useCan(PRICE_LIST_VIEW_PERMISSION);
    const query = useItemPacksQuery(canView ? itemId : null);
    const mutation = useSetItemPacksMutation();
    const packaging = usePackagingWholeSetQuery(undefined);
    const library: readonly IngredientAdmin[] = useMemo(
        () => (packaging.data ?? []).filter((entry) => entry.meta.status !== 'retired'),
        [packaging.data],
    );
    const data = query.data;
    // A saved item's packs have to be read before any is added: Save writes the whole set, and a
    // pack left out of it is archived. A new item has none to read.
    const ready = itemId === null || data !== undefined;
    const loadFailure = toFailure(query.error);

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
    const currency = currencyOf('home') ?? currencyOf('counter') ?? currencyOf('business');

    /* ── the report ────────────────────────────────────────────────────────────────────────── */

    const report = useMemo<PacksReport>(
        () => ({
            dirty,
            draft,
            rollup: canView ? rollupPacksFrom(draft) : undefined,
            computed: facts.computed,
            issues: canView ? packsIssuesOf(draft, facts.computed) : [],
            summary: draft.packs.map((pack) => {
                const fill = parseQuantity(pack.fill);
                const price = (place: PricedPlace): number | null =>
                    pricedPlacesOf(pack).includes(place)
                        ? packPrice(pack, place, completeCostOf(facts.computed, pack.key))
                        : null;
                return {
                    key: pack.key,
                    name: packName(pack),
                    fill: fill === null ? '' : amountText(fill, pack.fillUnit),
                    sellsIn: pack.sellsIn,
                    prices: {
                        home: price('home'),
                        counter: price('counter'),
                        business: price('business'),
                    },
                    pricing: pack.pricing,
                };
            }),
            currency,
        }),
        [canView, dirty, draft, facts.computed, packName, amountText, currency],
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
        if (data === undefined || !draftValid(draft)) return false;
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

    /** One pack for each container ticked, in the order they were listed. */
    const addPacks = (entries: readonly IngredientAdmin[]) => {
        const added = entries.flatMap((entry): PackDraft[] => {
            if (entry.capacity === null) return [];
            const fill = fillFromCapacity(entry.capacity);
            const key = `new-${String(nextKey.current)}`;
            nextKey.current += 1;
            return [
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
                    pricing: { home: 'fixed', counter: 'fixed', business: 'fixed' },
                    prices: { home: '', counter: '', business: '' },
                    margins: { home: '', counter: '', business: '' },
                    inherited: { home: false, counter: false, business: false },
                },
            ];
        });
        setDraft((current) => ({ ...current, packs: [...current.packs, ...added] }));
    };

    /* ── drawing ───────────────────────────────────────────────────────────────────────────── */

    /** A place the kitchen has nowhere to sell on is not offered — except on a new item, unread. */
    const places = PLACES.filter((place) => itemId === null || data?.places[place] != null);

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
                ) : !canView ? null : !ready ? (
                    loadFailure !== null ? (
                        <ErrorState
                            testID={`${testID}-error`}
                            failure={loadFailure}
                            onRetry={() => {
                                void query.refetch();
                            }}
                        />
                    ) : null
                ) : (
                    <Stack space="sm">
                        {serverError('places') === undefined ? null : (
                            <Text testID={`${testID}-places-error`} variant="caption" tone="danger">
                                {serverError('places')}
                            </Text>
                        )}
                        {/* As many to a row as keep 330px, three at most; adding is the last cell. */}
                        <View className={PACK_GRID}>
                            {draft.packs.map((pack, index) => {
                                const component = containerOf(pack);
                                return (
                                    <View key={pack.key} className="min-w-0">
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
                                            places={places}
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
                            {canManage ? (
                                <Pressable
                                    testID={packsTargets.add}
                                    nativeID={packsTargets.add}
                                    role="button"
                                    accessibilityRole="button"
                                    accessibilityLabel={t('kitchen:packs.addPacks')}
                                    onPress={() => {
                                        setPicking(true);
                                    }}
                                    className="min-h-24 flex-row items-center justify-center gap-2.5 rounded-2xl border border-dashed border-stroke-strong web:transition-colors web:hover:bg-surface-brand-subtle"
                                >
                                    <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-brand-subtle">
                                        <Icon
                                            name="plus"
                                            className="text-content-on-brand-subtle"
                                        />
                                    </View>
                                    <Text
                                        variant="bodyStrong"
                                        className="!text-content-on-brand-subtle"
                                    >
                                        {t('kitchen:packs.addPacks')}
                                    </Text>
                                </Pressable>
                            ) : null}
                        </View>
                        {!canManage && draft.packs.length === 0 ? (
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
                onAdd={(entries) => {
                    setPicking(false);
                    addPacks(entries);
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

/** The short names, for the card's narrow lines and the issue tray. */
const PLACE_NAME = {
    home: 'kitchen:packs.placeHome',
    business: 'kitchen:packs.placeBusiness',
    counter: 'kitchen:packs.placeCounter',
} as const satisfies Readonly<Record<PackPlace, string>>;

const PLACE_PRICE = {
    home: 'kitchen:packs.priceHome',
    business: 'kitchen:packs.priceBusiness',
    counter: 'kitchen:packs.priceCounter',
} as const satisfies Readonly<Record<PackPlace, string>>;

const PACK_GRID =
    'flex-col gap-3 web:grid web:grid-cols-[repeat(auto-fill,minmax(min(100%,max(330px,calc((100%-24px)/3))),1fr))]';

/** The currency's own sign — `$` — or its code where it has none. */
function currencySign(currency: CurrencyCode): string {
    return (
        new Intl.NumberFormat('en', {
            style: 'currency',
            currency,
            currencyDisplay: 'narrowSymbol',
        })
            .formatToParts(0)
            .find((part) => part.type === 'currency')?.value ?? currency
    );
}

/** A container's own photo, or the box glyph on the brand's subtle fill. */
function ContainerPicture({
    entry,
    name,
    className,
    testID,
}: {
    readonly entry: IngredientAdmin | undefined;
    readonly name: string;
    readonly className: string;
    readonly testID?: string | undefined;
}) {
    return (
        <View
            {...(testID === undefined ? {} : { testID, accessibilityLabel: name })}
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
 * "Add packs": every container no pack uses yet, three to a row with its picture, what it holds and
 * what one costs. A press ticks it, any number of them, and the button adds a pack for each.
 */
function ContainerPicker({
    open,
    loading,
    containers,
    factsOf,
    onClose,
    onAdd,
    testID,
}: {
    readonly open: boolean;
    readonly loading: boolean;
    readonly containers: readonly IngredientAdmin[];
    readonly factsOf: (entry: IngredientAdmin) => string;
    readonly onClose: () => void;
    readonly onAdd: (entries: readonly IngredientAdmin[]) => void;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const [search, setSearch] = useState('');
    const [ticked, setTicked] = useState<readonly string[]>([]);
    const needle = search.trim().toLocaleLowerCase();
    const found = containers.filter((entry) =>
        `${entry.name.en} ${entry.name.ar ?? ''} ${entry.reference ?? ''}`
            .toLocaleLowerCase()
            .includes(needle),
    );
    const forget = () => {
        setSearch('');
        setTicked([]);
    };
    const close = () => {
        forget();
        onClose();
    };
    return (
        <Dialog
            testID={testID}
            look="card"
            size="wide"
            open={open}
            onClose={close}
            title={t('kitchen:packs.addPacks')}
            actions={
                <>
                    <Button
                        testID={`${testID}-cancel`}
                        variant="secondary"
                        label={t('common:action.cancel')}
                        onPress={close}
                    />
                    <Button
                        testID={`${testID}-add`}
                        disabled={ticked.length === 0}
                        label={
                            ticked.length === 0
                                ? t('kitchen:packs.addPacks')
                                : t('kitchen:packs.addPacksCount', { count: ticked.length })
                        }
                        onPress={() => {
                            const chosen = containers.filter((entry) =>
                                ticked.includes(String(entry.id)),
                            );
                            forget();
                            onAdd(chosen);
                        }}
                    />
                </>
            }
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
                        const id = String(entry.id);
                        const name = displayName(entry.name, locale).value;
                        const on = ticked.includes(id);
                        return (
                            <View key={id} className="w-1/2 p-[5px] md:w-1/3">
                                <Pressable
                                    testID={`${testID}-${id}`}
                                    role="checkbox"
                                    accessibilityRole="checkbox"
                                    aria-checked={on}
                                    accessibilityState={{ checked: on }}
                                    accessibilityLabel={`${name}, ${factsOf(entry)}`}
                                    onPress={() => {
                                        setTicked((current) =>
                                            on
                                                ? current.filter((value) => value !== id)
                                                : [...current, id],
                                        );
                                    }}
                                    className={`flex-1 gap-2.5 rounded-2xl border p-3.5 web:transition-colors web:hover:border-surface-brand ${
                                        on
                                            ? 'border-surface-brand bg-surface-raised'
                                            : 'border-stroke-subtle bg-surface-raised'
                                    }`}
                                >
                                    <View
                                        aria-hidden
                                        className={`absolute end-2.5 top-2.5 z-10 h-5 w-5 items-center justify-center rounded-md border-[1.5px] ${
                                            on
                                                ? 'border-surface-brand bg-surface-brand'
                                                : 'border-stroke bg-surface-raised'
                                        }`}
                                    >
                                        {on ? (
                                            <Icon
                                                name="check"
                                                size="sm"
                                                className="text-content-on-brand"
                                            />
                                        ) : null}
                                    </View>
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
    /** Every packaging item, for the Packaging list. */
    readonly library: readonly IngredientAdmin[];
    /** The containers no other pack uses, for "Choose container". */
    readonly containerOptions: readonly SelectOption[];
    /** The places the kitchen can sell in, one line each. */
    readonly places: readonly PackPlace[];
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
 * One pack, small: its picture, name and fill; a line for each place with its tick and price; and
 * what it costs beside the packaging it is made of. What only explains — the profit in money, the
 * two halves of the cost, why it is not costed — is on hover.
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
    places,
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
    const extraOptions = library
        .filter((entry) => String(entry.id) !== containerPart?.ingredientId)
        .map((entry) => ({
            value: String(entry.id),
            label: displayName(entry.name, locale).value,
        }));

    const capacity = container?.capacity == null ? null : fillFromCapacity(container.capacity);
    const fillChanged = capacity !== null && parseQuantity(pack.fill) !== capacity.quantity;
    const fillError =
        serverError('fill') ??
        (attempted && fillInvalid(pack) ? t('kitchen:packs.fillInvalid') : undefined);

    const statedCost = cost != null && cost.withheldReason === null ? cost.cost : null;
    const completeCost = cost?.hasMissingPrices === true ? null : statedCost;
    const homeless = pack.sellsIn.length === 0;
    const sellsInId = packsTargets.sellsIn(pack.key);

    return (
        <View
            testID={testID}
            className="h-full gap-2.5 rounded-2xl border border-stroke-subtle bg-surface-raised p-3.5"
        >
            <View className="flex-row items-start gap-2.5">
                <ContainerPicture
                    {...(containerPart === undefined ? {} : { testID: `${testID}-container` })}
                    entry={container}
                    name={containerPart === undefined ? name : nameOf(containerPart.ingredientId)}
                    className="h-12 w-12"
                />
                <View className="min-w-0 flex-1 gap-1">
                    <Text testID={`${testID}-name`} variant="section" numberOfLines={1}>
                        {name}
                    </Text>
                    <View className="flex-row items-center gap-2">
                        {/* A message needs the line's width; the box itself never grows. */}
                        <QuantityInput
                            className={fillError === undefined ? 'w-[84px]' : 'flex-1'}
                            size="xs"
                            testID={`${testID}-fill`}
                            id={`${testID}-fill`}
                            labelHidden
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
                        {perBatch === null ? null : (
                            <Text
                                testID={`${testID}-per-batch`}
                                variant="caption"
                                tone="secondary"
                                numberOfLines={1}
                                className="min-w-0 shrink"
                            >
                                {t('kitchen:packs.perBatch', { count: perBatch })}
                            </Text>
                        )}
                    </View>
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

            <View
                testID={sellsInId}
                role="group"
                aria-label={t('kitchen:packs.sellsIn')}
                className="gap-1"
            >
                {places.map((place, index) => {
                    const sold = pack.sellsIn.includes(place);
                    return (
                        <PackPlaceRow
                            key={place}
                            pack={pack}
                            place={place}
                            tick={
                                <Checkbox
                                    className="min-w-0 flex-1"
                                    testID={`${sellsInId}-${place}`}
                                    {...(index === 0 ? { id: sellsInId } : {})}
                                    label={t(PLACE_NAME[place])}
                                    checked={sold}
                                    caution={homeless}
                                    disabled={!canManage}
                                    onChange={(on) => {
                                        onChange(withPlace(pack, place, on));
                                    }}
                                />
                            }
                            sold={sold}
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
                    );
                })}
                {serverError('sells_in') === undefined ? null : (
                    <Text testID={`${sellsInId}-error`} variant="caption" tone="danger">
                        {serverError('sells_in')}
                    </Text>
                )}
            </View>

            <View className="mt-auto flex-row items-center gap-2 border-t border-stroke-subtle pt-2">
                {containerPart === undefined && canManage ? (
                    <Select
                        trigger="pill"
                        tone="warning"
                        value={null}
                        testID={`${testID}-choose-container`}
                        label={t('kitchen:packs.chooseContainer')}
                        placeholder={t('kitchen:packs.chooseContainer')}
                        options={containerOptions}
                        onChange={(ingredientId) => {
                            onChange({
                                components: [
                                    { ingredientId, quantity: 1, isContainer: true },
                                    ...pack.components.filter(
                                        (component) => component.ingredientId !== ingredientId,
                                    ),
                                ],
                            });
                        }}
                    />
                ) : cost === undefined ? null : (
                    <PackCost testID={`${testID}-cost`} cost={cost} />
                )}
                <MultiSelect
                    className="ms-auto"
                    trigger="pill"
                    align="end"
                    testID={`${testID}-parts`}
                    label={t('kitchen:packs.packaging')}
                    options={extraOptions}
                    value={extras.map((part) => part.ingredientId)}
                    disabled={!canManage}
                    onChange={(ingredientIds) => {
                        onChange({
                            components: [
                                ...(containerPart === undefined ? [] : [containerPart]),
                                // One already there keeps how many of it a pack takes, listed or not.
                                ...extras.filter(
                                    (part) =>
                                        ingredientIds.includes(part.ingredientId) ||
                                        !extraOptions.some(
                                            (option) => option.value === part.ingredientId,
                                        ),
                                ),
                                ...ingredientIds
                                    .filter(
                                        (id) => !extras.some((part) => part.ingredientId === id),
                                    )
                                    .map((ingredientId) => ({
                                        ingredientId,
                                        quantity: 1,
                                        isContainer: false,
                                    })),
                            ],
                        });
                    }}
                />
            </View>
            {serverError('components') === undefined ? null : (
                <Text testID={`${testID}-components-error`} variant="caption" tone="danger">
                    {serverError('components')}
                </Text>
            )}
        </View>
    );
}

/**
 * One place of a pack: its tick and, once it is on, what its price comes to and the box to set it
 * in. The figure before the box is the half the box does not hold — the margin of a typed price, the
 * price of a typed margin — with the profit on hover.
 *
 * Turning the switch carries the figure over — a $2.50 price that keeps 78% becomes a 78% margin,
 * and a 40% margin that sells at $8.00 becomes an $8.00 price — so a press never moves the price.
 */
function PackPlaceRow({
    pack,
    place,
    tick,
    sold,
    cost,
    costHidden,
    currency,
    disabled,
    error,
    onChange,
}: {
    readonly pack: PackDraft;
    readonly place: PricedPlace;
    readonly tick: ReactNode;
    readonly sold: boolean;
    readonly cost: CostAmount | null;
    readonly costHidden: boolean;
    readonly currency: CurrencyCode | null;
    readonly disabled: boolean;
    readonly error: string | undefined;
    readonly onChange: (next: Partial<PackDraft>) => void;
}) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    if (!sold) return <View className="h-9 flex-row items-center">{tick}</View>;

    const fieldId = packsTargets.price(pack.key, place);
    const mode = pack.pricing[place];
    const price = packPrice(pack, place, cost);
    const margin = cost === null ? null : packMargin(price, cost.amount);
    const shownIn = currency ?? cost?.currency ?? null;
    const money = (amount: number) =>
        formatMoney(formatter, amount, cost?.currency ?? currency, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });

    const turn = (next: PackPricing) => {
        onChange({
            pricing: { ...pack.pricing, [place]: next },
            inherited: { ...pack.inherited, [place]: false },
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
                  : {
                        prices: { ...pack.prices, [place]: price.toFixed(exponentOf(shownIn)) },
                    }),
        });
    };

    const detail =
        margin === null || price === null
            ? null
            : mode === 'fixed'
              ? t('kitchen:packs.margin', {
                    percent: margin.percent,
                    amount: money(margin.amount),
                })
              : t('kitchen:packs.sellsAt', {
                    price: money(price),
                    amount: money(margin.amount),
                });

    return (
        <View className="gap-1">
            <View className="h-9 flex-row items-center gap-2">
                {tick}
                {mode === 'margin' && parseMargin(pack.margins[place]) !== null && cost === null ? (
                    <InfoTip
                        testID={`${fieldId}-waiting`}
                        icon="clock"
                        label={t(PLACE_PRICE[place])}
                        text={t('kitchen:packs.marginWaiting')}
                    />
                ) : detail === null || margin === null || price === null ? null : (
                    <View {...hoverTextProps(detail)}>
                        <Text
                            testID={`${fieldId}-result`}
                            variant="bodyStrong"
                            accessibilityLabel={detail}
                            tone={margin.amount < 0 ? 'danger' : undefined}
                            className={
                                margin.amount < 0
                                    ? 'tabular-nums'
                                    : 'tabular-nums !text-content-on-brand-subtle'
                            }
                        >
                            {mode === 'fixed' ? `${String(margin.percent)}%` : money(price)}
                        </Text>
                    </View>
                )}
                <PriceInput
                    className="w-[132px]"
                    testID={fieldId}
                    id={fieldId}
                    labelHidden
                    label={t(PLACE_PRICE[place])}
                    mode={mode}
                    currencySign={shownIn === null ? '$' : currencySign(shownIn)}
                    value={mode === 'margin' ? pack.margins[place] : pack.prices[place]}
                    placeholder={mode === 'margin' ? '0' : '0.00'}
                    // Without the cost a margin could only be guessed at, so it is read, not typed.
                    disabled={disabled || (costHidden && mode === 'margin')}
                    invalid={error !== undefined}
                    {...(costHidden ? {} : { onModeChange: turn })}
                    onChangeText={(next) => {
                        onChange({
                            ...(mode === 'margin'
                                ? { margins: { ...pack.margins, [place]: next } }
                                : { prices: { ...pack.prices, [place]: next } }),
                            inherited: { ...pack.inherited, [place]: false },
                        });
                    }}
                />
            </View>
            {error === undefined ? null : (
                <Text testID={`${fieldId}-error`} variant="caption" tone="danger" role="alert">
                    {error}
                </Text>
            )}
        </View>
    );
}

/** "Cost $0.56", its two halves on hover; or a dash and why it cannot be said yet. */
function PackCost({
    cost,
    testID,
}: {
    readonly cost: RecipePackCost | null;
    readonly testID: string;
}) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const money = (amount: CostAmount | null | undefined) =>
        amount == null
            ? t('kitchen:list.noValue')
            : formatMoney(formatter, amount.amount, amount.currency, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
              });
    const withheld = cost?.withheldReason ?? null;
    const halves =
        cost === null || withheld !== null
            ? undefined
            : t('kitchen:packs.costHalves', {
                  contents: money(cost.contents),
                  packaging: money(cost.packaging),
              });
    return (
        <View
            testID={testID}
            className="flex-row items-center gap-1.5"
            {...(halves === undefined ? {} : { accessibilityHint: halves })}
            {...hoverTextProps(halves)}
        >
            <Text variant="caption" tone="secondary">
                {t('kitchen:packs.columnCost')}
            </Text>
            <Text variant="bodyStrong" className="tabular-nums">
                {money(withheld === null ? cost?.cost : null)}
            </Text>
            {withheld === null && cost?.hasMissingPrices === true ? (
                <InfoTip
                    testID={`${testID}-missing-prices`}
                    icon="alert"
                    label={t('kitchen:packs.columnCost')}
                    text={t('kitchen:packs.missingPrices')}
                />
            ) : null}
            {withheld === null ? null : (
                <InfoTip
                    testID={`${testID}-withheld`}
                    icon="alert"
                    label={t('kitchen:packs.columnCost')}
                    text={t(`kitchen:packs.withheld.${withheld}`)}
                />
            )}
        </View>
    );
}

/* ── the Costing tab's table ─────────────────────────────────────────────────────────────────── */

/** One price of one pack: a row for each place it sells, and one for a pack sold nowhere. */
interface PackPriceRow {
    readonly key: string;
    readonly pack: PackSummary;
    readonly place: PricedPlace | null;
}

/**
 * Costing's "Each pack": what one costs, half by half, what it sells at and what that leaves.
 *
 * A row is a pack at one of its prices, because the price, how it is set and the margin are all the
 * price's, not the pack's.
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
        const priced = pack.sellsIn.map((place) => ({ key: `${pack.key}-${place}`, pack, place }));
        return priced.length > 0 ? priced : [{ key: pack.key, pack, place: null }];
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
                    {row.place === null ? dash : t(PLACE_LABEL[row.place])}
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
                    statedCostOf(computed, row.pack.key)?.amount ?? null,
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
