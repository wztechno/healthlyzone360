import type { IconName } from '@healthy360/design-system';
import { can } from '@healthy360/permissions';
import type { AccessState } from '@healthy360/permissions';

/**
 * The kitchen workspace declared as data.
 *
 * Same idea as `navigation/items.ts`, and for the same two reasons. First, "which parts of this
 * workspace may this person see?" becomes a pure function of an `AccessState`, so it is
 * table-testable without rendering anything. Second, the hub cannot drift from the guards behind it:
 * the card grid and each screen's `<Gate>` read the same `permission` field, so a card is only ever
 * offered when the screen behind it would actually open.
 *
 * **This registry grows one entry per K1 slice.** K1.1 lands ingredients and the allergen-class
 * reference, K1.2 recipes, K1.4 products and meals, K1.5 price lists, K1.6 plans, K1.7 delivery
 * zones and branch operating data, K1.8 the review queue — and nothing else about the hub changes
 * when they do.
 *
 * ## Why the review queue is first, and is an entry here at all
 *
 * It is listed before every family because it is the only card that answers "what should I do
 * *now*?" — everything below it answers "where do I go?". And it is a registry entry rather than a
 * banner bolted onto the hub because the hub's grid is data-driven precisely so that a new surface
 * costs one object: the card, its permission gate and its heading all come from this row, exactly as
 * the seven families' do.
 *
 * ## Why the delivery slice is two cards and not one
 *
 * They are two *subjects*, not two views of one. A delivery zone is a record family: many of them,
 * created, edited, archived, each carrying its own areas and its own delivery windows. A branch's
 * operating week is a **single record belonging to the branch already in context** — one per branch,
 * no lifecycle, nothing to create. Folding them into one card would mean a card whose count answered
 * two different questions at once, and an "open" control that had to pick which of the two it meant.
 *
 * Delivery *windows* are a third card beside the zones: the kitchen's slots are org-wide records
 * edited on their own page (`/kitchen/delivery-windows`), and a zone only chooses which of them it
 * offers (`setZoneWindows`).
 */

/**
 * Permission codes the K1 catalogue surfaces are gated on (master plan, phase K1).
 *
 * Fine-grained codes match the backend PermissionRegistry. Mock kitchen_manager
 * (and the real kitchen_manager template role) grant the full set.
 */
export const CATALOGUE_VIEW_PERMISSION = 'catalogue.view_organisation';
export const CATALOGUE_MANAGE_PERMISSION = 'catalogue.manage_organisation';
export const CATALOGUE_PUBLISH_PERMISSION = 'catalogue.publish_organisation';
export const RECIPE_VIEW_PERMISSION = 'recipe.view_organisation';
export const RECIPE_MANAGE_PERMISSION = 'recipe.manage_organisation';
/** Publishing and releasing a recipe version — what a chef holding `manage` alone may not do. */
export const RECIPE_PUBLISH_PERMISSION = 'recipe.publish_organisation';
/**
 * What a recipe costs. The server withholds every recipe cost figure without it — the technical
 * sheet's money, and the editor's `computedCost` — so a screen asks before drawing a cascade of
 * dashes and says why instead.
 */
export const RECIPE_VIEW_COSTS_PERMISSION = 'recipe.view_costs_organisation';
export const PRICE_LIST_VIEW_PERMISSION = 'price_list.view_organisation';
export const PRICE_LIST_MANAGE_PERMISSION = 'price_list.manage_organisation';
export const PLAN_MANAGE_PERMISSION = 'plan.manage_organisation';
/** Putting a plan on sale, which the server asks for beside `catalogue.publish_organisation`. */
export const PLAN_PUBLISH_PERMISSION = 'plan.publish_organisation';
export const DELIVERY_ZONE_MANAGE_PERMISSION = 'delivery_zone.manage_organisation';
/**
 * The order book's own pair (O6). Deliberately *not* the catalogue codes the other operations
 * surfaces borrow: this family reads a named customer's delivery address and writes an order's
 * lifecycle, so "may edit the menu" is the wrong question to ask before opening it.
 */
export const ORDER_VIEW_PERMISSION = 'order.view_organisation';
export const ORDER_MANAGE_PERMISSION = 'order.manage_organisation';
/** Customers' contacts, addresses and company records: the desk's caller details and the customer book. */
export const ORDER_VIEW_CUSTOMER_CONTACT_PERMISSION = 'order.view_customer_contact_organisation';

/**
 * The batch desk's own three (PROD1), and deliberately not the inventory codes it used to borrow.
 *
 * A production order stopped being a row with a status: it claims stock in advance, carries an
 * estimated cost, and blends a finished valuation into the basis every sale is costed against.
 * Whoever may count a shelf is not thereby whoever may commit next Thursday's oil to a batch.
 *
 * Costs split off for the reason they split everywhere else in this product: a chef runs the line
 * and does not see what the line cost. The money is redacted **inside** the payload rather than at
 * the door, so this code gates fields rather than a screen.
 */
export const PRODUCTION_VIEW_PERMISSION = 'production.view_organisation';
export const PRODUCTION_MANAGE_PERMISSION = 'production.manage_organisation';
export const PRODUCTION_VIEW_COSTS_PERMISSION = 'production.view_costs_organisation';

/**
 * Placing an order **for somebody else** — the authority the Order Desk's sale wizard needs, and its
 * own code rather than `order.manage_organisation`.
 *
 * Moving an order that a customer placed and *creating* one in a customer's name are different
 * powers: the first changes the state of an obligation somebody already entered into, the second
 * creates the obligation. The backend grants them separately, and a desk agent holds both while a
 * kitchen chef holds neither.
 */
export const ORDER_CREATE_ON_BEHALF_PERMISSION = 'order.create_on_behalf_organisation';

/**
 * Who decides about an order once cooking has started, and who staff alerts reach. Held by the
 * owner, the administrator and the kitchen manager; the desk agent stays on
 * `order.manage_organisation`.
 */
export const ORDER_SUPERVISE_PERMISSION = 'order.supervise_organisation';

/** The kitchen's audit trail, on the Activity page. */
export const AUDIT_VIEW_PERMISSION = 'audit.view_organisation';

/** Counting what drivers and couriers hand in. The cashier's and the managers' above them. */
export const ORDER_SETTLE_CASH_PERMISSION = 'order.settle_cash_organisation';

/** The owner's answer to a refund above the kitchen's limit. */
export const ORDER_APPROVE_REFUND_PERMISSION = 'order.approve_refund_organisation';

/**
 * The kitchen display alone: read the wall, press Start, press Ready. Held by the chef and the cook,
 * who read no order book, and the server takes the money off what it sends them.
 */
export const ORDER_PREPARE_PERMISSION = 'order.prepare_organisation';

/** Seeing deliveries nobody has been given yet, and taking one: the driver's own code. */
export const DELIVERY_TAKE_UNASSIGNED_PERMISSION = 'delivery.take_unassigned_organisation';

/** Reading the setup checklist, and the owner's call to open the kitchen. */
export const KITCHEN_SETUP_PERMISSION = 'branch.view_current';
/** Stating when a branch trades and the days it is shut. */
export const BRANCH_MANAGE_PERMISSION = 'branch.manage_current';
export const GO_LIVE_PERMISSION = 'organisation.update_current';

/**
 * Writing down a customer the kitchen has never met — a cold caller with no login.
 *
 * Separate from placing on their behalf because the two are refused separately: a desk that may take
 * an order for an existing customer is not automatically a desk that may create account records.
 */
export const CUSTOMER_CREATE_ON_BEHALF_PERMISSION = 'customer.create_on_behalf_organisation';

/**
 * The B2B quotation pair (B4), split for the reason `price_list.*` was split in K1.5: seeing what a
 * corporate buyer submitted and deciding what to charge them for it are different authorities, and
 * the backend grants both only to `kitchen_manager` and `commercial_manager`.
 *
 * Deliberately not the `order.*` codes the family sits beside in this registry. An order is a sale
 * at a price already agreed; a quotation is the negotiation that fixes one, against a named buyer
 * organisation under a signed agreement — "may cancel somebody's dinner" is the wrong question to
 * ask before opening it.
 */
export const B2B_QUOTATION_VIEW_PERMISSION = 'b2b_quotation.view_organisation';
export const B2B_QUOTATION_QUOTE_PERMISSION = 'b2b_quotation.quote_organisation';

/**
 * The cost permission (INV1.1). It gates every money-bearing inventory surface exactly as
 * `recipe.view_costs_organisation` gates recipe costs — here, the purchases ledger. A kitchen hand
 * who counts stock and posts receipts does not thereby see what those receipts cost.
 */
export const INVENTORY_VIEW_COSTS_PERMISSION = 'inventory.view_costs_organisation';

/** Agreeing to a delivery's price rise, and saying a supplier's invoice was paid. */
export const INVENTORY_APPROVE_PAYABLES_PERMISSION = 'inventory.approve_payables_organisation';

/**
 * The plain inventory read/write pair (INV1.0). The consumption-exception review surface (INV1.5)
 * gates on these — reading the queue is `inventory.view_organisation`, and settling or retrying an
 * item is `inventory.manage_organisation` — rather than the cost code, because an exception names a
 * sale and a stock gap, not a valuation. No money passes through the review surface.
 */
/**
 * The access console's own codes (AA1).
 *
 * `role.*` and `membership.*` have been registered since the foundation and granted to
 * `organisation_owner` since P0; until now nothing named them on this side because nothing could
 * reach them. The pairs split the way every other pair here does — reading the staff list and
 * changing somebody's roles are different authorities, and a kitchen may grant the first alone.
 *
 * `MEMBERSHIP_INVITE_PERMISSION`, `MEMBERSHIP_END_PERMISSION` and `USER_MANAGE_PERMISSION` name no
 * family: they gate *controls* inside the two access screens rather than the screens themselves —
 * the invite button, the End control, the create-a-login fork — so they are `useCan()` checks and
 * not `EntityFamily` rows.
 */
export const ROLE_VIEW_PERMISSION = 'role.view_organisation';
export const ROLE_MANAGE_PERMISSION = 'role.manage_organisation';
export const MEMBERSHIP_VIEW_PERMISSION = 'membership.view_organisation';
export const MEMBERSHIP_UPDATE_PERMISSION = 'membership.update_organisation';
export const MEMBERSHIP_INVITE_PERMISSION = 'membership.invite_organisation';
export const MEMBERSHIP_END_PERMISSION = 'membership.end_organisation';
export const USER_MANAGE_PERMISSION = 'user.manage_organisation';

export const INVENTORY_VIEW_PERMISSION = 'inventory.view_organisation';
export const INVENTORY_MANAGE_PERMISSION = 'inventory.manage_organisation';

/**
 * Preparing and issuing supply orders (SUP3) — a fourth inventory code, not implied by the three
 * above.
 *
 * It gates **reads as well as writes**, which is the unusual half. Everywhere else on this surface a
 * read is `inventory.view_organisation`, because how much flour is on the shelf is operational and
 * every kitchen hand who counts it may see it. The order book is different in kind: it names who
 * this kitchen buys from, in what quantity and how often, and that is a purchasing relationship
 * rather than a shelf. So the supply-orders family carries this code for both `permission` and
 * `managePermission` — there is no view-only reading of an order book.
 *
 * Not the cost code either. Deciding what to buy and being entitled to the valuation ledger are
 * different authorities, and no part of the proposal carries money.
 */
export const INVENTORY_ORDER_SUPPLIES_PERMISSION = 'inventory.order_supplies_organisation';

/**
 * Reading this kitchen's subscriptions.
 *
 * No family is gated on it — `EntityFamily.permission` carries one code, and the surface that needs
 * this one needs it *alongside* `order.view_organisation` rather than instead of it. The order-desk
 * calendar counts three books, two of which are subscription arithmetic, and its endpoint demands
 * both codes; the screen's own `<Gate>` therefore asks for both while its hub card is offered on the
 * order code, which is what the group is. The constant lives here so the screen names the same
 * string the backend route does rather than spelling it inline.
 */
export const SUBSCRIPTION_VIEW_PERMISSION = 'subscription.view_organisation';

/**
 * How a family's card reports how much is in it.
 *
 * `managed` families are counted from their own listing and can carry a draft badge; `reference`
 * families are platform data a kitchen only reads, so a draft count would be meaningless and the
 * card says "reference" instead of inventing one.
 *
 * `workbench` is neither, and K1.8 added it for the one entry that needed it. The review queue is
 * not a family of records — it is a **view across six of them**, it has no listing of its own, no
 * create control and no lifecycle. Filing it as `managed` would have promised a draft count it
 * cannot have; filing it as `reference` would have called a work queue read-only reference data.
 * The registry stays the single source of "what is in this workspace" either way, which is the whole
 * reason the third value is cheaper than a special case in the hub.
 */
export const ENTITY_KINDS = ['managed', 'reference', 'workbench'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

/**
 * Hub and kitchen-rail sectioning. Order here is display order for grouped nav and the hub grid.
 *
 * `orderDesk` is the counter — live customer work; `workbench` ("To do") is the "what now?" queue
 * over this workspace's own records; `catalogue` is what goes into a dish; `commercial` is what a
 * customer is charged and where it is delivered; `operations` is orders, stock and the cook line;
 * `buying` is suppliers and what is owed them; `foodSafety` is temperatures and QC; `reports` reads
 * figures back and writes nothing. Within a group, `ENTITY_FAMILIES` order is display order.
 *
 * ## Why the desk is first, above the workbench
 *
 * The ordering of this tuple is "how immediate is it?", which is the same rule that puts the review
 * queue first among the families: everything below the top answers "where do I go?", and the top
 * answers "what should I do *now*?". The workbench held that position while the most immediate thing
 * in the workspace was a blocked record or an unresolved stock exception — all of which are this
 * kitchen's own housekeeping, and none of which has anybody waiting on the phone. The Order Desk is
 * the only group whose contents are somebody *else's* clock: a customer is due food at a named hour,
 * and the queue is sorted by how close that hour is. That belongs above the housekeeping.
 */
export const ENTITY_GROUPS = [
    'orderDesk',
    'workbench',
    'catalogue',
    'commercial',
    'operations',
    'buying',
    'foodSafety',
    'reports',
    // AA1. Last, because this list is ordered by how immediate a thing is and nobody is waiting on
    // access administration. Adding the member forces a `GROUP_LABEL_KEYS` entry at compile time,
    // which is the point of typing that map over this union.
    'access',
] as const;
export type EntityGroup = (typeof ENTITY_GROUPS)[number];

export interface EntityFamily {
    /**
     * Stable across slices — it is the test id suffix and the card key, and what a role that hides
     * this page is stored with. Renaming one shows the page again to everybody it was hidden from.
     */
    readonly key: string;
    readonly kind: EntityKind;
    /** Section this family belongs to in the ops shell and hub. */
    readonly group: EntityGroup;
    /** i18next key roots. Never a literal string. */
    readonly nameKey: string;
    readonly descriptionKey: string;
    readonly icon: IconName;
    readonly href: string;
    /**
     * Other words the page search finds this family by, as one i18next key — matched, never shown.
     * For a page whose name is not the word a reader types: the recipe book is where a kitchen's
     * meals, sauces and dressings went, and "sauces" has to find it.
     */
    readonly keywordsKey?: string | undefined;
    /** Permission required to see the card *and* to open the screen behind it. */
    readonly permission: string;
    /**
     * The other codes the page's own reads ask for. All of them: a page that would open with a part
     * refused is a page that does not open.
     */
    readonly alsoRequires?: readonly string[] | undefined;
    /** Permission required to write. `null` for a family nobody can write from this workspace. */
    readonly managePermission: string | null;
    /** Who may open the family's `/new` page, where that is not `managePermission`. Any one of them. */
    readonly createAnyOf?: readonly string[] | undefined;
    /**
     * Left out of the module rail and the page search (Ctrl K), while the page itself, its gate
     * and its trail stay — reached only by its link. For a page the kitchen should not wander into.
     */
    readonly hiddenFromRail?: true | undefined;
}

export const ENTITY_FAMILIES: readonly EntityFamily[] = [
    {
        key: 'orders',
        kind: 'managed',
        group: 'orderDesk',
        nameKey: 'kitchen:families.orders.name',
        descriptionKey: 'kitchen:families.orders.description',
        // `☰`, three stacked rules — a docket of ordered lines, which is literally what an order
        // ticket is. It is the third card to carry the glyph (price lists and stock are the others)
        // and the compromise those two record applies unchanged: the icon set is a table of
        // typographic characters with no receipt, bag or ticket in it, and every alternative either
        // belongs to another card or says something untrue (`✓` would call a queue of work "done").
        icon: 'receipt',
        href: '/kitchen/orders',
        // First in the Order desk group: one page with three tabs — Today, Calendar and All orders
        // (the Orders redesign, Option A, 2026-11-10) — in place of the Order desk, the order book
        // and the Order calendar, whose addresses now redirect here. The sale wizard and the
        // contact columns keep their own codes, resolved on their own pages and rows.
        permission: ORDER_VIEW_PERMISSION,
        managePermission: ORDER_MANAGE_PERMISSION,
    },
    {
        key: 'order-requirements',
        // A view like its two siblings: it lists ingredients nobody created here, against shelves the
        // stock family owns, and it writes nothing. A buy list is a reading of two books.
        kind: 'workbench',
        group: 'orderDesk',
        nameKey: 'kitchen:families.orderRequirements.name',
        descriptionKey: 'kitchen:families.orderRequirements.description',
        // `▤` again, and for the calendar's reason: this is the same forward book seen a third way —
        // by ingredient rather than by order or by day — and the group plus the label ("Requirements")
        // is what separates the three cards. The icon set is a table of typographic characters.
        icon: 'listChecks',
        // Nested under the desk, like the calendar, with the same deliberate consequence: the
        // breadcrumb reads "Order desk" and leads back to the queue.
        href: '/kitchen/order-desk/requirements',
        // **The inventory code, not the order one** — and this is the group's second asymmetry, the
        // mirror of the calendar's. The calendar sits on `order.view_organisation` while its endpoint
        // also demands `subscription.view_organisation`; this one sits on the *only* code its
        // endpoints ask for, which happens not to be the code the rest of the group carries. A slot
        // holds one code, so the rule is that it holds the code the screen's own `<Gate>` asks — an
        // agent who may take orders but may not see the stock room gets the queue and the calendar
        // and not this, which is exactly right: a buy list is a statement about the store cupboard.
        permission: INVENTORY_VIEW_PERMISSION,
        // Nothing is written from a buy list. Ordering the goods is the purchasing surface's, and
        // counting them is the stock family's.
        managePermission: null,
    },
    {
        key: 'cash',
        // One page for the day's money, with a tab for each way of seeing it: what was taken, what
        // drivers and couriers handed in, and the till count at the end of a shift. It used to be
        // three cards; the three screens are unchanged and sit behind `?tab=`.
        kind: 'workbench',
        group: 'orderDesk',
        nameKey: 'kitchen:families.cash.name',
        descriptionKey: 'kitchen:families.cash.description',
        icon: 'banknote',
        // Nested under the desk, so `isKitchenNavActive` matches it against `/kitchen/order-desk`
        // and the breadcrumb leads back to the queue.
        href: '/kitchen/order-desk/cash',
        // **The manage code**, which the Cash taken tab asks for. The other two tabs ask for
        // `order.settle_cash_organisation`, which every seeded role holding it also holds this one
        // alongside; a custom role holding settle-cash alone still reaches the page through the
        // `cash-settle` extra below, the page's `anyOf` gate, and `canOpenKitchen`.
        permission: ORDER_MANAGE_PERMISSION,
        // Writes are the settle-cash code, checked per tab on the page.
        managePermission: null,
    },
    {
        key: 'review',
        kind: 'workbench',
        group: 'workbench',
        nameKey: 'kitchen:families.review.name',
        descriptionKey: 'kitchen:families.review.description',
        // `⌕`, the magnifier — an inspection, which is literally what this card opens. Every other
        // card in this workspace records the same compromise (the icon set is a table of typographic
        // characters), and this one has a sharper constraint than most: `⚠` would have been the
        // obvious reading, and it is already the allergen-class card's glyph. Two cards wearing the
        // same warning sign, one meaning "the fourteen regulatory classes" and the other meaning
        // "these records are blocked", would be worse than a magnifier.
        icon: 'clipboardCheck',
        href: '/kitchen/review',
        // View codes, not manage ones: whoever may read these records may see what is blocking them.
        // All three, because the queue reads seven lists at once and one refusal fails the whole
        // page. The price-list code is the page's own, so None on this row in the role editor does
        // not take the catalogue away with it.
        permission: PRICE_LIST_VIEW_PERMISSION,
        alsoRequires: [CATALOGUE_VIEW_PERMISSION, RECIPE_VIEW_PERMISSION],
        // Nothing is written from the queue. Every fix happens in the family's own editor, which is
        // where the lock version, the unsaved guard and the publish confirmation already live.
        managePermission: null,
    },
    {
        key: 'consumption-exceptions',
        kind: 'workbench',
        group: 'workbench',
        nameKey: 'kitchen:families.consumptionExceptions.name',
        descriptionKey: 'kitchen:families.consumptionExceptions.description',
        // `⚠`, the warning sign — these are the deductions that could not be made honestly, a work
        // queue of stock gaps. It is the allergen card's glyph too, but the two never share a group
        // and the label beside the card carries the meaning; a real icon set retires the compromise.
        icon: 'alert',
        href: '/kitchen/consumption-exceptions',
        // The review surface reads on `inventory.view_organisation` (the queue) and writes on
        // `inventory.manage_organisation` (resolve/retry). Not the cost code — no money is shown here,
        // only which sale on which line could not be deducted and why.
        permission: INVENTORY_VIEW_PERMISSION,
        managePermission: INVENTORY_MANAGE_PERMISSION,
    },
    {
        // What the duplicate-stock merge could not settle alone. Reads only.
        key: 'stock-duplicates',
        kind: 'workbench',
        group: 'workbench',
        nameKey: 'kitchen:families.stockDuplicates.name',
        descriptionKey: 'kitchen:families.stockDuplicates.description',
        icon: 'alert',
        href: '/kitchen/stock-duplicates',
        permission: INVENTORY_VIEW_PERMISSION,
        managePermission: null,
    },
    {
        key: 'setup',
        kind: 'workbench',
        group: 'workbench',
        nameKey: 'kitchen:families.setup.name',
        descriptionKey: 'kitchen:families.setup.description',
        icon: 'circleCheck',
        href: '/kitchen/setup',
        permission: KITCHEN_SETUP_PERMISSION,
        managePermission: GO_LIVE_PERMISSION,
    },
    {
        key: 'ingredients',
        kind: 'managed',
        group: 'catalogue',
        nameKey: 'kitchen:families.ingredients.name',
        descriptionKey: 'kitchen:families.ingredients.description',
        icon: 'wheat',
        href: '/kitchen/ingredients',
        permission: CATALOGUE_VIEW_PERMISSION,
        managePermission: CATALOGUE_MANAGE_PERMISSION,
    },
    {
        // Its own family rather than a tab on Ingredients: it is a different question. Somebody
        // opens Ingredients to ask what goes *in* a dish and Packaging to ask what it ships in,
        // and the second was unanswerable while thirty-one boxes were scattered through three
        // hundred foods. Same permissions, because it is the same table underneath.
        key: 'packaging',
        kind: 'managed',
        group: 'catalogue',
        nameKey: 'kitchen:families.packaging.name',
        descriptionKey: 'kitchen:families.packaging.description',
        // The closest the set has to a box. There is no packaging glyph, and adding one is a
        // design-system change rather than this slice's.
        icon: 'package',
        href: '/kitchen/packaging',
        permission: CATALOGUE_VIEW_PERMISSION,
        managePermission: CATALOGUE_MANAGE_PERMISSION,
    },
    {
        key: 'recipes',
        kind: 'managed',
        group: 'catalogue',
        nameKey: 'kitchen:families.recipes.name',
        descriptionKey: 'kitchen:families.recipes.description',
        // The book: everything the kitchen cooks, whatever sells it — meals, sauces, dressings,
        // frozen meals and the preparations nothing sells — so the names those pages had find it.
        keywordsKey: 'kitchen:families.recipes.keywords',
        // An open book, which is what this family is now rather than a library of technical sheets.
        icon: 'bookOpen',
        href: '/kitchen/recipes',
        // The recipe code alone, although the book lists what sells each recipe: a role without
        // the catalogue still opens it, and the server leaves the sellers out of what it sends.
        permission: RECIPE_VIEW_PERMISSION,
        managePermission: RECIPE_MANAGE_PERMISSION,
    },
    {
        key: 'products',
        kind: 'managed',
        group: 'catalogue',
        nameKey: 'kitchen:families.products.name',
        descriptionKey: 'kitchen:families.products.description',
        // `▭`, a rectangle — a pack seen face on. The icon set is a table of typographic glyphs
        // with no box, carton or bag in it, so this is the closest honest reading; the glyph is
        // registered under the name `device` because that is the other place a rectangle was
        // wanted first, not because a product is a device. A real icon set retires the compromise.
        icon: 'shoppingBag',
        href: '/kitchen/products',
        // See the note on the permission constants: no `product.*` code exists that this world can
        // grant, so the product surfaces reuse the catalogue pair with the rest of K1.
        permission: CATALOGUE_VIEW_PERMISSION,
        managePermission: CATALOGUE_MANAGE_PERMISSION,
    },
    {
        key: 'allergen-classes',
        kind: 'reference',
        group: 'catalogue',
        nameKey: 'kitchen:families.allergenClasses.name',
        descriptionKey: 'kitchen:families.allergenClasses.description',
        icon: 'wheatOff',
        href: '/kitchen/allergen-classes',
        permission: CATALOGUE_VIEW_PERMISSION,
        managePermission: null,
    },
    {
        key: 'price-lists',
        kind: 'managed',
        group: 'commercial',
        nameKey: 'kitchen:families.priceLists.name',
        descriptionKey: 'kitchen:families.priceLists.description',
        // `☰`, three stacked rules — a schedule of priced rows. The same compromise the product and
        // meal glyphs record, and for a sharper reason here: the icon set is a table of typographic
        // characters with no money glyph in it, and any currency sign that could stand in would name
        // *one* currency on a family whose whole point is that each list carries its own.
        icon: 'tag',
        href: '/kitchen/price-lists',
        permission: PRICE_LIST_VIEW_PERMISSION,
        // The lists read their sales channels and the names of what they price.
        alsoRequires: [CATALOGUE_VIEW_PERMISSION],
        managePermission: PRICE_LIST_MANAGE_PERMISSION,
        // Off the rail at the user's request (2026-11-18); the route still opens it.
        hiddenFromRail: true,
    },
    {
        // A checklist across four records (channel, agreement list, assignment, offered items)
        // rather than a family of its own — the workbench kind. A setup page, so it is gated on
        // the writing code: a reader who can change none of it has nothing to do here.
        key: 'wholesale',
        kind: 'workbench',
        group: 'commercial',
        nameKey: 'kitchen:families.wholesale.name',
        descriptionKey: 'kitchen:families.wholesale.description',
        icon: 'store',
        href: '/kitchen/wholesale',
        permission: PRICE_LIST_MANAGE_PERMISSION,
        alsoRequires: [CATALOGUE_VIEW_PERMISSION, PRICE_LIST_VIEW_PERMISSION],
        managePermission: PRICE_LIST_MANAGE_PERMISSION,
    },
    {
        key: 'quotations',
        kind: 'managed',
        group: 'commercial',
        nameKey: 'kitchen:families.quotations.name',
        descriptionKey: 'kitchen:families.quotations.description',
        // `☰`, three stacked rules — the price-list glyph, deliberately. A quotation *is* a schedule
        // of priced rows; the only difference is that it is addressed to one buyer under one
        // agreement rather than published to a channel. The card sits beside price lists for the
        // same reason, and the compromise that entry records (no money glyph exists in a table of
        // typographic characters, and any currency sign would name one currency on a family whose
        // rows each carry their own) applies here word for word.
        icon: 'fileText',
        href: '/kitchen/quotations',
        permission: B2B_QUOTATION_VIEW_PERMISSION,
        managePermission: B2B_QUOTATION_QUOTE_PERMISSION,
    },
    {
        key: 'plans',
        kind: 'managed',
        group: 'commercial',
        nameKey: 'kitchen:families.plans.name',
        descriptionKey: 'kitchen:families.plans.description',
        // `▤`, the ruled sheet — the same glyph the recipe family carries, and the sharpest
        // instance yet of the compromise those cards already record: the icon set is a table of
        // typographic characters with no grid, calendar-of-deliveries or matrix glyph in it, and
        // every other character in it is either taken by another card or would say something
        // untrue (`⟳` reads as a reload control, `◈` is the organisation switcher's own mark).
        // A plan is a ruled table of configurations and a schedule of deliveries, so this is the
        // closest honest reading; the label beside the card is what separates it from the recipe
        // book, and a real icon set retires the compromise for both.
        icon: 'calendarRange',
        href: '/kitchen/plans',
        // The server asks the plan code even to read a plan's configurations and durations, and a
        // refused read used to draw as an empty plan. Editing also writes the plan's catalogue item,
        // so the edit code is the catalogue's: a commercial manager reads and publishes plans.
        permission: PLAN_MANAGE_PERMISSION,
        alsoRequires: [CATALOGUE_VIEW_PERMISSION, PRICE_LIST_VIEW_PERMISSION],
        managePermission: CATALOGUE_MANAGE_PERMISSION,
    },
    {
        key: 'delivery-zones',
        kind: 'managed',
        group: 'commercial',
        nameKey: 'kitchen:families.deliveryZones.name',
        descriptionKey: 'kitchen:families.deliveryZones.description',
        // `⚟`, a wedge of converging lines — a map pin, read as generously as this icon set allows.
        // The same compromise the product, meal, price-list and plan cards record: there is no map,
        // pin or region glyph in a table of typographic characters, and every alternative either
        // belongs to another card or says something untrue. The character is registered as `filter`
        // because a funnel was wanted first; a delivery zone is not a filter, and the label beside
        // the card is what carries the meaning until a real icon set retires the compromise.
        icon: 'mapPin',
        href: '/kitchen/delivery-zones',
        // The server asks this code even to read.
        permission: DELIVERY_ZONE_MANAGE_PERMISSION,
        managePermission: DELIVERY_ZONE_MANAGE_PERMISSION,
    },
    {
        key: 'delivery-windows',
        kind: 'managed',
        group: 'commercial',
        nameKey: 'kitchen:families.deliveryWindows.name',
        descriptionKey: 'kitchen:families.deliveryWindows.description',
        // The kitchen's delivery slots, beside the zones that choose among them. Same code pair as
        // the zones: the backend gates windows and zones on one permission.
        icon: 'clock',
        href: '/kitchen/delivery-windows',
        // The server asks this code even to read.
        permission: DELIVERY_ZONE_MANAGE_PERMISSION,
        managePermission: DELIVERY_ZONE_MANAGE_PERMISSION,
    },
    {
        key: 'branch-operating',
        kind: 'managed',
        group: 'commercial',
        nameKey: 'kitchen:families.branchOperating.name',
        descriptionKey: 'kitchen:families.branchOperating.description',
        // `▤`, the ruled sheet — a trading week is a timetable, which is the most literal reading
        // this glyph has anywhere in the workspace. It is the third card to carry it (recipes and
        // plans are the others) and the compromise those two record applies unchanged.
        icon: 'clock',
        href: '/kitchen/branch-operating',
        // A fact about the branch, so the branch's own pair. The timings section on the page is
        // the catalogue's and asks its own code.
        permission: KITCHEN_SETUP_PERMISSION,
        managePermission: BRANCH_MANAGE_PERMISSION,
    },
    {
        // The tagline, description and cuisines a customer reads on the kitchen's marketplace page.
        // The same code twice, as the supply-order book: the server refuses the read to anybody who
        // may not write it, so there is no view-only reader to list.
        key: 'storefront',
        kind: 'workbench',
        group: 'commercial',
        nameKey: 'kitchen:families.storefront.name',
        descriptionKey: 'kitchen:families.storefront.description',
        icon: 'store',
        href: '/kitchen/storefront',
        permission: CATALOGUE_MANAGE_PERMISSION,
        managePermission: CATALOGUE_MANAGE_PERMISSION,
    },
    {
        key: 'stock',
        kind: 'managed',
        group: 'operations',
        nameKey: 'kitchen:families.stock.name',
        descriptionKey: 'kitchen:families.stock.description',
        icon: 'boxes',
        href: '/kitchen/stock',
        // INV1.0 gave the ops surface its own domain, but the stock, procurement, production and QC
        // families kept the `catalogue.*` piggyback the routes shed. Re-pointed here so the hub tile
        // and nav gate match the screen's own `<Gate>` and the backend route: an operator counts and
        // moves stock under `inventory.*`, not because they may edit the menu.
        permission: INVENTORY_VIEW_PERMISSION,
        managePermission: INVENTORY_MANAGE_PERMISSION,
    },
    {
        key: 'production',
        // A family of records with a listing, a create control and a six-state lifecycle — the
        // plainest `managed` in the workspace. Its three sibling routes (plan, batch, sheet) are
        // nested under this href rather than families of their own, for the reason the order desk's
        // siblings are: they are the same records seen closer, not a second book.
        kind: 'managed',
        group: 'operations',
        nameKey: 'kitchen:families.production.name',
        descriptionKey: 'kitchen:families.production.description',
        icon: 'cookingPot',
        // `-desk`, and the old `/kitchen/production` redirects here. The suffix is not decoration:
        // this is the internal counterpart of `/kitchen/order-desk`, and the two names being a pair
        // is what tells a manager that one makes food and the other sells it.
        href: '/kitchen/production-desk',
        permission: PRODUCTION_VIEW_PERMISSION,
        managePermission: PRODUCTION_MANAGE_PERMISSION,
    },
    {
        key: 'production-batches',
        // A view, not a family of records — the order calendar's reading exactly. It is the same
        // book narrowed to the batches nobody has to move any more, with the expiry dates flagged,
        // and nothing is created or written from it.
        kind: 'workbench',
        group: 'operations',
        nameKey: 'kitchen:families.productionBatches.name',
        descriptionKey: 'kitchen:families.productionBatches.description',
        // `▤`, the ruled sheet — a register is a ruled book. The workspace-wide compromise applies
        // unchanged: the icon set is a table of typographic characters, and a real icon set retires
        // it.
        icon: 'scrollText',
        // Nested under the desk, with the deliberate consequence the order desk's siblings record:
        // `isKitchenNavActive` matches this against `/kitchen/production-desk` too, and the ops
        // shell takes the **first** matching family — so the breadcrumb reads "Production" and
        // leads back to the queue.
        href: '/kitchen/production-desk/batches',
        permission: PRODUCTION_VIEW_PERMISSION,
        // Nothing is written from a register. Every edge a batch has — confirm, start, complete,
        // abandon, call off — lives on the batch itself, which holds the lock version.
        managePermission: null,
    },
    {
        key: 'batch',
        // A reading of one recipe version, not a family of records: nothing is created, nothing has
        // a lifecycle and nothing is written. The production order this page's arithmetic would
        // feed belongs to the family below it, which is why the two sit together.
        kind: 'workbench',
        group: 'operations',
        nameKey: 'kitchen:families.batch.name',
        descriptionKey: 'kitchen:families.batch.description',
        // `◯`, the plain round — a plate, and the closest honest reading the glyph table has for
        // "how much food this makes". The workspace-wide compromise applies unchanged: the icon set
        // is a table of typographic characters, and a real icon set retires it.
        icon: 'layers',
        // Top-level, not nested under `/kitchen/recipes`: `isKitchenNavActive` matches on
        // `startsWith(href + '/')`, so a nested path would light the recipe book's nav row.
        href: '/kitchen/batch',
        // The recipe code, because a batch sheet is a reading of a recipe, and the catalogue's for
        // the ingredient endpoint behind every name on the page.
        permission: RECIPE_VIEW_PERMISSION,
        alsoRequires: [CATALOGUE_VIEW_PERMISSION],
        // A plan, not an order. Everything this page suggests is committed on the production screen.
        managePermission: null,
    },
    {
        key: 'complaints',
        kind: 'managed',
        group: 'operations',
        nameKey: 'kitchen:families.complaints.name',
        descriptionKey: 'kitchen:families.complaints.description',
        icon: 'alert',
        href: '/kitchen/complaints',
        permission: ORDER_SUPERVISE_PERMISSION,
        managePermission: ORDER_SUPERVISE_PERMISSION,
    },
    {
        key: 'supplyOrders',
        kind: 'managed',
        group: 'buying',
        nameKey: 'kitchen:families.supplyOrders.name',
        descriptionKey: 'kitchen:families.supplyOrders.description',
        // `▣`, a filled container — a basket, which is what this family is: the things the kitchen
        // is about to buy, gathered before anybody commits to buying them. The same compromise the
        // supplier card below records applies to the character.
        icon: 'shoppingCart',
        href: '/kitchen/supply-orders',
        // Between stock and suppliers, and the order is the sentence the operations group reads as:
        // orders come in, stock runs down, so the kitchen orders supplies — from the suppliers it
        // keeps a book of, against whom it posts receipts, which the purchases ledger prices.
        // Ordering sits next to the shortage that provokes it rather than next to the paperwork.
        //
        // The same code twice, unlike every other family here. An order book has no view-only
        // reader: whoever may see what the kitchen is about to buy is the person trusted to decide
        // it, which is exactly why the code exists apart from `inventory.view_organisation`.
        permission: INVENTORY_ORDER_SUPPLIES_PERMISSION,
        managePermission: INVENTORY_ORDER_SUPPLIES_PERMISSION,
    },
    {
        key: 'suppliers',
        kind: 'managed',
        group: 'buying',
        nameKey: 'kitchen:families.suppliers.name',
        descriptionKey: 'kitchen:families.suppliers.description',
        // `◍`, a figure in outline — a person, which is what a supplier record is mostly *about*
        // once it has named contacts on it. The compromise every card in this workspace records
        // applies: the icon set is a table of typographic characters with no van, warehouse or
        // handshake in it, and the character is registered as `user` because a person was wanted
        // first. A real icon set retires it.
        icon: 'truck',
        href: '/kitchen/suppliers',
        // Immediately before procurement, and deliberately: a receipt is posted *against* a
        // supplier, so the book of who this kitchen buys from is the thing procurement points at.
        // Reading the book is `inventory.view_organisation` — a kitchen hand looking up who to
        // phone about a late delivery should not need the code that opens the ledger — and every
        // write to it is `inventory.manage_organisation`, matching the receipt post beside it.
        permission: INVENTORY_VIEW_PERMISSION,
        managePermission: INVENTORY_MANAGE_PERMISSION,
    },
    {
        key: 'procurement',
        kind: 'managed',
        group: 'buying',
        nameKey: 'kitchen:families.procurement.name',
        descriptionKey: 'kitchen:families.procurement.description',
        icon: 'packageOpen',
        href: '/kitchen/procurement',
        permission: INVENTORY_VIEW_PERMISSION,
        managePermission: INVENTORY_MANAGE_PERMISSION,
    },
    {
        key: 'supplier-bills',
        kind: 'workbench',
        group: 'buying',
        nameKey: 'kitchen:families.supplierBills.name',
        descriptionKey: 'kitchen:families.supplierBills.description',
        icon: 'banknote',
        href: '/kitchen/supplier-bills',
        // A delivery's paperwork from price to payment: the receipts still to price, then what is
        // owed. Rows of money, so the cost code reads both tabs. Its acts ask their own code.
        permission: INVENTORY_VIEW_COSTS_PERMISSION,
        managePermission: null,
    },
    {
        key: 'purchases',
        kind: 'managed',
        group: 'buying',
        nameKey: 'kitchen:families.purchases.name',
        descriptionKey: 'kitchen:families.purchases.description',
        // `☰`, three stacked rules — a schedule of priced rows, the same reading the price-list and
        // order cards give it. The purchases ledger is a ledger of lines with a total, so the glyph
        // is honest; the label beside the card separates it, and a real icon set retires the
        // compromise the whole workspace records.
        icon: 'notebookText',
        href: '/kitchen/purchases-ledger',
        // The one card in the workspace gated on the cost permission (INV1.1): the ledger *is* the
        // valuation, so a person without `inventory.view_costs_organisation` never sees the card and
        // the screen behind it refuses. There is nothing to write from a ledger.
        permission: INVENTORY_VIEW_COSTS_PERMISSION,
        managePermission: null,
    },
    {
        key: 'temperatureLogs',
        kind: 'managed',
        group: 'foodSafety',
        nameKey: 'kitchen:families.temperatureLogs.name',
        descriptionKey: 'kitchen:families.temperatureLogs.description',
        icon: 'badgeCheck',
        href: '/kitchen/temperature-logs',
        permission: INVENTORY_VIEW_PERMISSION,
        managePermission: INVENTORY_MANAGE_PERMISSION,
    },
    {
        key: 'qc',
        kind: 'managed',
        group: 'foodSafety',
        nameKey: 'kitchen:families.qc.name',
        descriptionKey: 'kitchen:families.qc.description',
        icon: 'badgeCheck',
        href: '/kitchen/qc',
        permission: INVENTORY_VIEW_PERMISSION,
        managePermission: INVENTORY_MANAGE_PERMISSION,
    },
    {
        key: 'analytics',
        kind: 'workbench',
        group: 'reports',
        nameKey: 'kitchen:families.analytics.name',
        descriptionKey: 'kitchen:families.analytics.description',
        // `▤`, the ruled sheet — closest glyph for a dashboard of figures until a chart icon lands.
        icon: 'chartColumn',
        href: '/kitchen/analytics',
        // Order counts and units read from the order book — no money — so the book's own read code.
        permission: ORDER_VIEW_PERMISSION,
        managePermission: null,
    },
    {
        key: 'cost-report',
        kind: 'workbench',
        group: 'reports',
        nameKey: 'kitchen:families.costReport.name',
        descriptionKey: 'kitchen:families.costReport.description',
        // `☰`, three stacked rules — a ledger of monthly figures, the same reading the purchases and
        // price-list cards give the glyph. A real icon set retires the compromise the whole
        // workspace records.
        icon: 'calculator',
        href: '/kitchen/cost-report',
        // The second card gated on the cost permission (INV1.1), and for the same reason as the
        // purchases ledger: this report exposes spend, COGS and the margin reconstructable from
        // cost and revenue, so a person without `inventory.view_costs_organisation` never sees it.
        // Unlike analytics — counts behind the order book's read code — this is real money, so it
        // takes the money code. Nothing is written from a report.
        permission: INVENTORY_VIEW_COSTS_PERMISSION,
        managePermission: null,
    },
    {
        key: 'dish-margins',
        kind: 'workbench',
        group: 'reports',
        nameKey: 'kitchen:families.dishMargins.name',
        descriptionKey: 'kitchen:families.dishMargins.description',
        icon: 'calculator',
        href: '/kitchen/dish-margins',
        // What a dish costs, so the code that opens a recipe's money. Nothing is written here.
        permission: RECIPE_VIEW_COSTS_PERMISSION,
        managePermission: null,
    },
    {
        key: 'activity',
        kind: 'workbench',
        group: 'reports',
        nameKey: 'kitchen:families.activity.name',
        descriptionKey: 'kitchen:families.activity.description',
        icon: 'scrollText',
        href: '/kitchen/activity',
        permission: AUDIT_VIEW_PERMISSION,
        // Read-only: nothing here writes, by design.
        managePermission: null,
    },

    // ── access (AA1) ────────────────────────────────────────────────────────────────────────────
    //
    // Two families, last in the registry, for the reason `ENTITY_GROUPS` puts their group last:
    // everything above answers "what do I do now" or "where do I go", and these answer "who may".
    //
    // They count towards `canOpenKitchen`, which is what makes a permissions administrator's
    // workspace a workspace rather than a forbidden page — that function's own docblock promises
    // exactly this, and until now there was no family it could keep the promise with.
    {
        key: 'team',
        kind: 'managed',
        group: 'access',
        nameKey: 'kitchen:families.team.name',
        descriptionKey: 'kitchen:families.team.description',
        // `☺`, a person. The one card in this workspace whose records are people rather than
        // things, and the only glyph in the set that says so.
        icon: 'users',
        href: '/kitchen/team',
        permission: MEMBERSHIP_VIEW_PERMISSION,
        // Not `membership.end_organisation`, though the screen offers End. `managePermission` is
        // what the card's edit affordance asks for, and the ordinary edit here is changing where
        // somebody works — ending them is a separate control behind its own `useCan()`.
        managePermission: MEMBERSHIP_UPDATE_PERMISSION,
        createAnyOf: [MEMBERSHIP_INVITE_PERMISSION, USER_MANAGE_PERMISSION],
    },
    {
        key: 'roles',
        kind: 'managed',
        group: 'access',
        nameKey: 'kitchen:families.roles.name',
        descriptionKey: 'kitchen:families.roles.description',
        // `⊗`, the closed mark — the workspace-wide compromise every other card records applies
        // unchanged: the icon set is a table of typographic characters, and this is the one in it
        // that reads as a restriction rather than a thing.
        icon: 'keyRound',
        href: '/kitchen/roles',
        permission: ROLE_VIEW_PERMISSION,
        managePermission: ROLE_MANAGE_PERMISSION,
    },
    {
        key: 'customers',
        // A reference book, not something this workspace writes: who this kitchen sells to, with
        // their contacts and addresses. Editing a caller stays at the order desk.
        kind: 'reference',
        group: 'access',
        nameKey: 'kitchen:families.customers.name',
        descriptionKey: 'kitchen:families.customers.description',
        // The organisations-and-people mark; `users` is the team's.
        icon: 'building',
        href: '/kitchen/customers',
        // The desk's contact code, now naming a page. `null` manage keeps the role editor at
        // None / View — there is nothing here to manage.
        permission: ORDER_VIEW_CUSTOMER_CONTACT_PERMISSION,
        managePermission: null,
    },
];

/**
 * Routes whose `<Gate>` asks for a code their family does not name (AA1).
 *
 * The registry's promise is that the card, the rail entry and the screen's own guard read one row.
 * Six routes under `/kitchen` are not a family `href` — five of them are nested under one and ask
 * for a code that family already names, so the promise holds. Some do not, and this is where they
 * are written down rather than left to be discovered by somebody wondering why a role with Manage
 * on a page still gets a forbidden screen inside it:
 *
 *  * the sale wizard asks for `order.create_on_behalf_organisation`, which **no family names at
 *    all** — placing an order in somebody's name is a different authority from working the queue,
 *    and the order-desk family is gated on reading it;
 *  * the same wizard asks for `customer.create_on_behalf_organisation` before it will open an
 *    account for a cold caller, which until now was an exported constant with no reader anywhere in
 *    this application;
 *  * the Cash page's Hand-ins and Daily close tabs ask for `order.settle_cash_organisation`, while
 *    the family carries the manage code its Cash taken tab asks for.
 *
 * The role editor renders these as indented sub-rows under their parent. With this table in place
 * every route under `app/kitchen/**` is a family `href`, a path nested under one, or a declared
 * extra — which `entity-registry.test.ts` walks the directory to assert, so a new screen cannot
 * arrive with a new gate and no row.
 */
export interface PageExtra {
    /** Stable, and the test id suffix in the role editor. */
    readonly key: string;
    /** The family this sub-row is drawn under. */
    readonly familyKey: string;
    readonly nameKey: string;
    readonly href: string;
    readonly permission: string;
}

export const PAGE_EXTRAS: readonly PageExtra[] = [
    {
        key: 'order-desk-sale',
        familyKey: 'orders',
        nameKey: 'accessAdmin:extras.orderDeskSale',
        href: '/kitchen/order-desk/sale',
        permission: ORDER_CREATE_ON_BEHALF_PERMISSION,
    },
    {
        key: 'order-desk-customer',
        familyKey: 'orders',
        nameKey: 'accessAdmin:extras.orderDeskCustomer',
        // The same screen: opening an account is a step inside the sale wizard, not a page of its
        // own. It is a separate row because it is a separate refusal — a desk that may sell to
        // somebody already on file is a smaller authority than one that may add people to the file.
        href: '/kitchen/order-desk/sale',
        permission: CUSTOMER_CREATE_ON_BEHALF_PERMISSION,
    },
    {
        key: 'cash-settle',
        familyKey: 'cash',
        nameKey: 'accessAdmin:extras.cashSettle',
        // The same page: its Hand-ins and Daily close tabs ask for this code, the family the manage
        // one. Without this row settle-cash could not be granted from the page grid at all.
        href: '/kitchen/order-desk/cash',
        permission: ORDER_SETTLE_CASH_PERMISSION,
    },
];

/** The extras drawn under a family, in registry order. */
export function extrasForFamily(
    familyKey: string,
    extras: readonly PageExtra[] = PAGE_EXTRAS,
): readonly PageExtra[] {
    return extras.filter((extra) => extra.familyKey === familyKey);
}

/** Families in a group, in registry order. */
export function familiesInGroup(
    group: EntityGroup,
    families: readonly EntityFamily[] = ENTITY_FAMILIES,
): readonly EntityFamily[] {
    return families.filter((family) => family.group === group);
}

/* ── who may open what ────────────────────────────────────────────────────────────────────────── */

export type FamilyAccess = 'none' | 'view' | 'manage';

/**
 * What a set of codes lets somebody do with a family. The one rule: the menu, the page search, the
 * address guard, the tiles, the links between pages and the role editor all come through here.
 */
export function familyAccess(codes: ReadonlySet<string>, family: EntityFamily): FamilyAccess {
    if (!codes.has(family.permission)) return 'none';
    if (family.alsoRequires?.some((code) => !codes.has(code)) === true) return 'none';
    return family.managePermission !== null && codes.has(family.managePermission)
        ? 'manage'
        : 'view';
}

/** Whether these codes reach a family's address at all: its own code, or an extra's on that address. */
function reaches(codes: ReadonlySet<string>, family: EntityFamily): boolean {
    return (
        codes.has(family.permission) ||
        PAGE_EXTRAS.some((extra) => extra.href === family.href && codes.has(extra.permission))
    );
}

/**
 * Whether an administrator switched this page off for this person.
 *
 * With several roles the page stays while one of them both reaches it and shows it. A role that
 * does not reach it has no say: a driver's role must not bring back what the cook's role hides.
 */
function isHidden(state: AccessState, family: EntityFamily): boolean {
    const reaching = (state.rolePages ?? []).filter((role) => reaches(role.permissions, family));
    return reaching.length > 0 && reaching.every((role) => role.hiddenPages.has(family.key));
}

/**
 * {@link familyAccess} for a person, less what their roles hide. A family is also open to whoever
 * holds an extra on its own address: the Cash page serves settle-cash holders under the cash
 * report's code.
 */
export function pageAccess(state: AccessState, family: EntityFamily): FamilyAccess {
    if (isHidden(state, family)) return 'none';
    const access = familyAccess(state.permissions, family);
    if (access !== 'none') return access;
    return PAGE_EXTRAS.some((extra) => extra.href === family.href && can(state, extra.permission))
        ? 'view'
        : 'none';
}

/** The deepest family an address is under: `/kitchen/order-desk/cash` is Cash's. */
export function familyForPath(path: string): EntityFamily | undefined {
    return ENTITY_FAMILIES.filter(
        (family) => path === family.href || path.startsWith(`${family.href}/`),
    ).sort((a, b) => b.href.length - a.href.length)[0];
}

/**
 * Whether an address in this workspace opens for this person. The address guard's question and
 * every link's, so a link is never offered to a page that would refuse.
 *
 * `/new` asks for the edit code: a form nobody may save is not a page. An address under no family
 * (the sale wizard, a redirect) answers yes and is left to its own gate.
 */
export function canOpenPath(state: AccessState, path: string): boolean {
    const family = familyForPath(path);
    if (family === undefined) return true;
    if (!path.endsWith('/new')) return pageAccess(state, family) !== 'none';
    return family.createAnyOf === undefined
        ? pageAccess(state, family) === 'manage'
        : !isHidden(state, family) && can(state, family.createAnyOf, 'any');
}

/** The family's codes as a `<Gate>` requirement, so a screen's own gate cannot drift from its row. */
export function pageRequirement(key: string): { readonly allOf: readonly string[] } {
    const family = ENTITY_FAMILIES.find((candidate) => candidate.key === key);
    if (family === undefined) throw new Error(`No kitchen page "${key}"`);
    return { allOf: [family.permission, ...(family.alsoRequires ?? [])] };
}

/**
 * Who the kitchen display is for: whoever works the wall, and the counter, which reads the order
 * book and moves orders on it. The tile and the display's own gate both ask this, so somebody who
 * may only read orders is offered neither.
 */
export function canOpenDisplay(state: AccessState): boolean {
    return (
        can(state, ORDER_PREPARE_PERMISSION) ||
        can(state, [ORDER_VIEW_PERMISSION, ORDER_MANAGE_PERMISSION])
    );
}

/** The families this state may actually reach, in display order. */
export function permittedFamilies(
    state: AccessState,
    families: readonly EntityFamily[] = ENTITY_FAMILIES,
): readonly EntityFamily[] {
    return families.filter((family) => pageAccess(state, family) !== 'none');
}

/**
 * Whether the kitchen workspace holds anything for this person: one page they can open, or one
 * extra (the sale wizard has an address of its own). Holding one code of a page that needs three
 * opens nothing.
 */
export function canOpenKitchen(state: AccessState): boolean {
    return (
        permittedFamilies(state).length > 0 ||
        // The address too: settle-cash opens nothing for somebody whose Cash page is hidden.
        PAGE_EXTRAS.some((extra) => can(state, extra.permission) && canOpenPath(state, extra.href))
    );
}
