import type {
    AllergenCode,
    DeliveryZoneId,
    DietClassification,
    DietitianId,
    IsoDateTime,
    KitchenBranchId,
    KitchenId,
    Locale,
    MealId,
    MealType,
    Money,
    PlanDuration,
    PlanVariantId,
    SalesChannel,
    SubscriptionPlanId,
} from '@healthy360/domain-types';
import type { MeasureUnit, NutritionFacts, Serving } from '@healthy360/nutrition';

import type { DishOption, DishPortion } from './dish-options.ts';

import type {
    CursorPage,
    CursorPageRequest,
    NumericRangeFilter,
    SortDirection,
} from './pagination.ts';

/**
 * The public marketplace contract (Prompt 2, "Public marketplace").
 *
 * **Proposed, not implemented.** No backend endpoint behind this exists yet; the drafts in
 * `docs/api/proposed/marketplace.v1.draft.yaml` are the wire counterpart. A screen depends on this
 * interface, gets the mock world today and the API repository later, and does not change.
 *
 * One rule runs through the whole module: **consumer-facing shapes carry consumer prices only.**
 * There is no field here for a negotiated contract price, a volume tier or a minimum order — those
 * live in `./business.ts`, behind a contract the consumer screens never import. Privacy by absence
 * is the only version of this that survives a refactor.
 */

export interface DeliveryZone {
    readonly id: DeliveryZoneId;
    readonly name: string;
    /** Free-form area label, e.g. `Jumeirah 1`. Geometry is a backend concern. */
    readonly area: string;
    readonly countryCode: string;
    readonly deliveryFee: Money | null;
    readonly minimumOrder: Money | null;
    /** Minutes from order to delivery, as advertised. */
    readonly estimatedMinutes: number | null;
    /**
     * Codes of the kitchen's `deliveryWindows` this zone offers (assigned and active), in display
     * order. Guest checkout offers only these once the guest's area matches the zone.
     */
    readonly windowCodes: readonly string[];
}

export interface OpeningHours {
    /** `1` is Monday, per ISO 8601. */
    readonly weekday: number;
    /** `HH:mm`, kitchen-local. `null`/`null` means closed that day. */
    readonly opensAt: string | null;
    readonly closesAt: string | null;
    /** Last time an order for the same day is accepted, `HH:mm`. */
    readonly orderCutOffAt: string | null;
}

export interface KitchenBranch {
    readonly id: KitchenBranchId;
    readonly kitchenId: KitchenId;
    readonly name: string;
    readonly area: string;
    readonly countryCode: string;
    readonly timeZone: string;
    readonly deliveryZones: readonly DeliveryZone[];
    readonly openingHours: readonly OpeningHours[];
    readonly supportsPickup: boolean;
    readonly isActive: boolean;
}

/** A named delivery slot the kitchen publishes for checkout. */
export interface KitchenDeliveryWindow {
    readonly code: string;
    /** Localised label from the server (`Accept-Language`). */
    readonly label: string;
    /** `HH:mm`, kitchen-local. */
    readonly startsAt: string;
    readonly endsAt: string;
    /**
     * ISO weekdays the window runs on (1 = Monday … 7 = Sunday).
     * Empty means every day.
     */
    readonly weekdays: readonly number[];
}

/**
 * Which channels a kitchen is configured for. Eight independent switches rather than a single
 * "type", because a kitchen that delivers to consumers and also fulfils corporate contracts is the
 * normal case, not an exception.
 */
export type KitchenSalesChannels = Readonly<Record<SalesChannel, boolean>>;

export interface Kitchen {
    readonly id: KitchenId;
    readonly name: string;
    readonly slug: string;
    readonly tagline: string;
    readonly description: string;
    readonly countryCode: string;
    readonly cuisines: readonly string[];
    readonly dietClassifications: readonly DietClassification[];
    readonly channels: KitchenSalesChannels;
    readonly branches: readonly KitchenBranch[];
    /** Active delivery slots published by the kitchen for checkout pickers. */
    readonly deliveryWindows: readonly KitchenDeliveryWindow[];
    /** Average of published ratings, 0–5, or `null` when too few have been left. */
    readonly rating: number | null;
    readonly ratingCount: number;
    /** Generated placeholder identifier — never a remote image URL. */
    readonly imagePlaceholderId: string;
    readonly isVerified: boolean;
    /** When a timed pause on new orders ends. Only the single kitchen read carries it. */
    readonly pausedUntil?: string | null | undefined;
    /**
     * The platform has hidden this kitchen: read by id for a business buyer or a subscriber, and
     * drawn as not found by the storefront. Only the single kitchen read carries it.
     */
    readonly marketplaceHidden?: boolean | undefined;
}

export interface MealAvailability {
    /** `YYYY-MM-DD`. */
    readonly date: string;
    readonly available: boolean;
    /** `null` when the kitchen does not publish remaining stock. */
    readonly remaining: number | null;
    readonly orderCutOffAt: IsoDateTime | null;
}

/**
 * The size a price buys: `{ quantity: 0.3, unit: 'kg' }` is a 300 g bottle. Carried beside a price so
 * a sauce's 3.00 is never read as a price per kilo.
 */
export interface PackSize {
    readonly quantity: number;
    readonly unit: MeasureUnit;
}

export interface MarketplaceMeal {
    readonly id: MealId;
    /**
     * The kitchen's own photo of this record (BUG-14), served same-origin from
     * `/api/v1/media/photos/{id}`; `null` (or absent) shows the stock picture.
     */
    readonly photoUrl?: string | null | undefined;
    readonly kitchenId: KitchenId;
    readonly kitchenName: string;
    /** Prepared meal, resold product, kitchen-made sauce, dressing, or frozen meal. */
    readonly itemType: 'meal' | 'product' | 'sauce' | 'dressing' | 'frozen_meal' | 'dessert';
    /**
     * The customer-facing shelf this listing is published under, from the
     * platform product taxonomy. `null` when the kitchen has not filed it
     * anywhere. Filter with {@link MealFilter.categorySlug}.
     */
    readonly publishedCategory: { readonly code: string; readonly name: string } | null;
    readonly name: string;
    readonly slug: string;
    readonly description: string;
    readonly mealTypes: readonly MealType[];
    readonly dietClassifications: readonly DietClassification[];
    readonly cuisines: readonly string[];
    readonly allergens: readonly AllergenCode[];
    readonly serving: Serving;
    /** Per-serving facts. Always carries its own source and calculation timestamp. */
    readonly nutrition: NutritionFacts;
    /** The consumer price. B2B pricing is deliberately not representable here. */
    readonly price: Money;
    /** What `price` buys — the B2C pack's size. `null` for a dish priced as itself. */
    readonly pack: PackSize | null;
    /** The dish's free options. Empty on a listing, which does not read them. */
    readonly options?: readonly DishOption[] | undefined;
    /** The portions to pick between, on the detail. Empty unless there are two. */
    readonly portions?: readonly DishPortion[] | undefined;
    readonly preparationMinutes: number | null;
    readonly imagePlaceholderId: string;
    readonly availability: readonly MealAvailability[];
    readonly channels: KitchenSalesChannels;
    readonly rating: number | null;
    readonly ratingCount: number;
}

/** The four sittings a plan day is made of. */
export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

/**
 * One place a dish goes on a plan day. A configuration with a fourth meal has a second lunch:
 * `{ slot: 'lunch', sequence: 2 }`.
 */
export interface PlanSitting {
    readonly slot: MealSlot;
    readonly sequence: number;
}

export interface PlanVariant {
    readonly id: PlanVariantId;
    readonly planId: SubscriptionPlanId;
    readonly name: string;
    /** Advertised energy band, kcal per day. */
    readonly energyRange: { readonly min: number; readonly max: number };
    readonly proteinRange: { readonly min: number; readonly max: number } | null;
    readonly carbohydrateRange: { readonly min: number; readonly max: number } | null;
    readonly fatRange: { readonly min: number; readonly max: number } | null;
    readonly mealsPerDay: number;
    readonly snacksPerDay: number;
    /**
     * The sittings the customer fills with a dish on every delivery day, in the order of the day.
     * The server's rule, served rather than re-derived from the two counts.
     */
    readonly sittings: readonly PlanSitting[];
    readonly pricePerWeek: Money;
}

export interface PlanDurationOption {
    readonly duration: PlanDuration;
    /** How many delivery days the run buys — the balance a purchase creates. */
    readonly days: number;
    /** Whole percent off the per-day price, `0` when none is offered. */
    readonly discountPercent: number;
    /**
     * The whole-run price, when the platform can state one figure for the plan.
     *
     * `null` for a plan with more than one active configuration: its variants carry different
     * prices, so a single plan-level total would be a figure no kitchen quoted. A consumer of this
     * shape derives the total for the variant actually in front of the person — the discounted
     * per-day price × days, rounded the way the server rounds — which is what the configurator
     * and the catalogue both do (`plan-balance.ts`).
     */
    readonly totalPrice: Money | null;
}

export interface SubscriptionPlan {
    readonly id: SubscriptionPlanId;
    readonly kitchenId: KitchenId;
    readonly name: string;
    readonly slug: string;
    readonly summary: string;
    readonly description: string;
    readonly categorySlugs: readonly string[];
    readonly dietClassifications: readonly DietClassification[];
    readonly variants: readonly PlanVariant[];
    readonly durations: readonly PlanDurationOption[];
    readonly imagePlaceholderId: string;
    readonly rating: number | null;
    readonly ratingCount: number;
}

export interface DietCategory {
    readonly slug: string;
    readonly name: string;
    readonly description: string;
    readonly classification: DietClassification | null;
    readonly planCount: number;
    readonly mealCount: number;
    readonly imagePlaceholderId: string;
}

export interface Dietitian {
    readonly id: DietitianId;
    readonly displayName: string;
    readonly headline: string;
    readonly biography: string;
    /** Registration body and number as published by the professional; never inferred. */
    readonly credentials: readonly string[];
    readonly specialisms: readonly string[];
    readonly locales: readonly Locale[];
    readonly countryCode: string;
    readonly kitchenIds: readonly KitchenId[];
    readonly acceptingClients: boolean;
    readonly imagePlaceholderId: string;
    readonly rating: number | null;
    readonly ratingCount: number;
}

/* ------------------------------------------------------------------------------------------------
 * Filters
 * ---------------------------------------------------------------------------------------------- */

export const MEAL_SORTS = [
    'relevance',
    'price',
    'energy',
    'protein',
    'rating',
    'preparation_time',
] as const;
export type MealSort = (typeof MEAL_SORTS)[number];

export interface KitchenFilter extends CursorPageRequest {
    readonly query?: string | undefined;
    readonly countryCode?: string | undefined;
    readonly area?: string | undefined;
    readonly cuisines?: readonly string[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    /** Only kitchens configured for these channels. Consumer screens pass `marketplace`/`b2c`. */
    readonly channels?: readonly SalesChannel[] | undefined;
    readonly deliversToZoneId?: DeliveryZoneId | undefined;
}

export interface MealFilter extends CursorPageRequest {
    readonly query?: string | undefined;
    readonly kitchenIds?: readonly KitchenId[] | undefined;
    /** Restrict to any of `meal`, `product`, `sauce`, `dressing`. Omit for all. */
    readonly itemTypes?:
        | readonly ('meal' | 'product' | 'sauce' | 'dressing' | 'frozen_meal' | 'dessert')[]
        | undefined;
    /** One published-category code; an unknown code matches nothing. */
    readonly categorySlug?: string | undefined;
    readonly mealTypes?: readonly MealType[] | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    readonly cuisines?: readonly string[] | undefined;
    /** Meals containing any of these allergens are excluded. */
    readonly excludeAllergens?: readonly AllergenCode[] | undefined;
    readonly energy?: NumericRangeFilter | undefined;
    readonly protein?: NumericRangeFilter | undefined;
    readonly carbohydrate?: NumericRangeFilter | undefined;
    readonly fat?: NumericRangeFilter | undefined;
    /** Price in minor units of the caller's currency. */
    readonly price?: NumericRangeFilter | undefined;
    readonly preparationMinutes?: NumericRangeFilter | undefined;
    /** `YYYY-MM-DD` — only meals orderable that day. */
    readonly availableOn?: string | undefined;
    readonly sort?: MealSort | undefined;
    readonly direction?: SortDirection | undefined;
}

export interface PlanFilter extends CursorPageRequest {
    readonly query?: string | undefined;
    readonly kitchenIds?: readonly KitchenId[] | undefined;
    readonly categorySlug?: string | undefined;
    readonly dietClassifications?: readonly DietClassification[] | undefined;
    readonly energy?: NumericRangeFilter | undefined;
    readonly duration?: PlanDuration | undefined;
    readonly mealsPerDay?: number | undefined;
}

export interface DietitianFilter extends CursorPageRequest {
    readonly query?: string | undefined;
    readonly specialism?: string | undefined;
    readonly locale?: Locale | undefined;
    readonly countryCode?: string | undefined;
    readonly acceptingClients?: boolean | undefined;
}

/**
 * Everything the anonymous marketplace can read. Nothing here needs a session, which is why it is
 * the one contract whose data may be cached across a sign-out.
 */
export interface MarketplaceRepository {
    listKitchens(filter?: KitchenFilter): Promise<CursorPage<Kitchen>>;
    /** Rejects with `resource.not_found` for an unknown or unpublished kitchen. */
    getKitchen(kitchenId: KitchenId): Promise<Kitchen>;

    listMeals(filter?: MealFilter): Promise<CursorPage<MarketplaceMeal>>;
    getMeal(mealId: MealId): Promise<MarketplaceMeal>;

    listPlans(filter?: PlanFilter): Promise<CursorPage<SubscriptionPlan>>;
    getPlan(planId: SubscriptionPlanId): Promise<SubscriptionPlan>;

    listDietitians(filter?: DietitianFilter): Promise<CursorPage<Dietitian>>;
    getDietitian(dietitianId: DietitianId): Promise<Dietitian>;

    /** The diet-category navigation. Small and stable, so it is not paginated. */
    listDietCategories(): Promise<readonly DietCategory[]>;
}
