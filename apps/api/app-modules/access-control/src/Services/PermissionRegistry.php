<?php

declare(strict_types=1);

namespace Healthy360\AccessControl\Services;

/**
 * The seeded permission catalogue and platform template roles.
 *
 * The catalogue is split in two (master plan v2 §4.16). Organisation
 * permissions are the ones a tenant may hold: everything scoped to the current
 * organisation or to the caller's own records. Platform permissions are the
 * ones only a platform operator may hold — tenant lifecycle, cross-tenant
 * review, reference-data governance. Template roles for organisations are built
 * exclusively from the organisation set, so no organisation role, not even
 * `organisation_owner`, can ever acquire a platform code by inheriting "all
 * permissions". `PermissionRegistryTest` is the regression proof.
 *
 * Kitchen and commercial permissions remain registry proposals until those
 * modules are implemented (plan §10); each phase introduces only the codes its
 * own endpoints raise.
 */
final class PermissionRegistry
{
    /**
     * Permission code format: domain.action_scope.
     */
    public const string CODE_FORMAT = '/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/';

    /**
     * Template roles no job on the owner's list maps to (roles for real jobs,
     * 2 November 2026). {@see self::isHiddenRole()} says what happens to them.
     */
    public const array RETIRED_TEMPLATE_CODES = ['organisation_admin', 'branch_manager', 'member', 'commercial_manager'];

    /**
     * The registered permission set — organisation codes then platform codes,
     * keyed by code. This is what the seeder writes and what a Gate ability is
     * matched against.
     *
     * @return array<string, array{domain: string, description: string}>
     */
    public static function foundationPermissions(): array
    {
        return [...self::organisationPermissions(), ...self::platformPermissions()];
    }

    /**
     * Permissions an organisation may hold: organisation-scoped or own-scoped.
     * Organisation template roles are assembled from this set and nothing else.
     *
     * @return array<string, array{domain: string, description: string}>
     */
    public static function organisationPermissions(): array
    {
        return [
            'organisation.view_current' => ['domain' => 'organisation', 'description' => 'View the current organisation'],
            'organisation.update_current' => ['domain' => 'organisation', 'description' => 'Update the current organisation'],
            'branch.view_current' => ['domain' => 'branch', 'description' => 'View branches of the current organisation'],
            'branch.manage_current' => ['domain' => 'branch', 'description' => 'Create, update and close branches of the current organisation'],
            'membership.view_organisation' => ['domain' => 'membership', 'description' => 'View memberships of the organisation'],
            'membership.invite_organisation' => ['domain' => 'membership', 'description' => 'Invite users into the organisation'],
            'membership.update_organisation' => ['domain' => 'membership', 'description' => 'Update memberships of the organisation'],
            'membership.end_organisation' => ['domain' => 'membership', 'description' => 'End memberships of the organisation'],
            'role.view_organisation' => ['domain' => 'role', 'description' => 'View roles of the organisation'],
            'role.manage_organisation' => ['domain' => 'role', 'description' => 'Manage roles and role assignments of the organisation'],
            'user.manage_organisation' => ['domain' => 'user', 'description' => 'Manage user accounts within the organisation'],
            'session.revoke_own' => ['domain' => 'session', 'description' => 'Revoke own sessions'],
            'device.manage_own' => ['domain' => 'device', 'description' => 'Register and revoke own devices'],
            'profile.view_own' => ['domain' => 'profile', 'description' => 'View own profile'],
            'profile.update_own' => ['domain' => 'profile', 'description' => 'Update own profile'],
            'consent.view_own' => ['domain' => 'consent', 'description' => 'View own consent records'],
            'consent.manage_own' => ['domain' => 'consent', 'description' => 'Grant and withdraw own consents'],
            'entitlement.view_organisation' => ['domain' => 'entitlement', 'description' => 'View feature entitlements of the organisation'],
            'subscription.view_organisation' => ['domain' => 'subscription', 'description' => 'View subscriptions of the organisation'],
            'audit.view_organisation' => ['domain' => 'audit', 'description' => 'View the audit trail of the organisation'],

            // Phase K1.1 — the kitchen catalogue. Only the codes this slice's
            // endpoints raise; recipes, plans, prices and delivery zones
            // arrive with the slices that serve them.
            'catalogue.view_organisation' => ['domain' => 'catalogue', 'description' => 'View the ingredient catalogue of the organisation'],
            'catalogue.manage_organisation' => ['domain' => 'catalogue', 'description' => 'Create and update ingredients, categories, aliases and allergen mappings of the organisation'],

            // Phase K1.2 — recipes and their versions. Publication is a third
            // code, not a corner of `manage`: publishing freezes an allergen
            // label that reaches a diner and withdraws whatever was live
            // before, which is a different kind of authority from editing a
            // draft. A chef writes the formulation; deciding it is what the
            // kitchen sells is a separate decision, and the permission
            // registry is where that separation has to be real.
            //
            'recipe.view_organisation' => ['domain' => 'recipe', 'description' => 'View recipes and their versions, lines, outputs, steps and allergen labels'],
            'recipe.manage_organisation' => ['domain' => 'recipe', 'description' => 'Create and edit recipes and draft versions of the organisation'],
            'recipe.publish_organisation' => ['domain' => 'recipe', 'description' => 'Publish and retire recipe versions of the organisation'],

            // Phase K1.3 — a fourth code, and the split that motivates it is
            // the whole reason costs are a separate slice. Reading a
            // formulation and reading its margin are different needs:
            // `recipe.view_organisation` lets a line cook read the method to
            // make the dish, and this code is what it takes to see what the
            // dish costs. Splitting them is the only way that separation is
            // real rather than a convention nobody enforces (appendix C).
            //
            // It gates the read *and* the write: writing a unit cost blind is
            // how a decimal point moves three places, and erasing one blind is
            // worse, because positional line identity means it cannot be put
            // back.
            'recipe.view_costs_organisation' => ['domain' => 'recipe', 'description' => 'View and write recipe costs: technical sheets, cost snapshots and line unit costs'],

            // Phase K1.4 — the sellable catalogue. Reads and edits reuse
            // `catalogue.view_organisation` / `catalogue.manage_organisation`:
            // ingredients, categories and items are one catalogue, and a
            // fifth pair of codes over the same screens would be bookkeeping
            // rather than authority.
            //
            // Publication is not. `catalogue.publish_organisation` is the
            // authority to decide what a customer can buy — it makes a listing
            // visible, freezes what its allergen label will say, and withdraws
            // whatever was live before. That is the same separation
            // `recipe.publish_organisation` draws one level down, and it stays
            // separate here for the same reason: a chef writes the
            // formulation, a merchandiser writes the listing, and neither of
            // them decides the range.
            'catalogue.publish_organisation' => ['domain' => 'catalogue', 'description' => 'Publish and retire catalogue items of the organisation'],

            // Phase K1.5 — pricing. Its own pair of codes rather than a reuse
            // of `catalogue.*`, and this is the one place in the kitchen where
            // that separation is worth the extra vocabulary.
            //
            // **Price visibility is commercial, not culinary.** A chef writes
            // formulations and a kitchen hand reads them; neither needs to
            // know what the dish sells for, and on an `agreement` list the
            // number is one customer's negotiated position — the most
            // commercially sensitive figure this system holds. Folding it into
            // `catalogue.view_organisation` would have handed it to everybody
            // who can read an ingredient, which is the opposite of the
            // K1.3 cost split and would have quietly undone it: costs behind
            // their own permission, margins reconstructable from prices
            // anybody can see.
            //
            // So the kitchen manager and the commercial manager hold both
            // codes, and the chef and kitchen staff hold **neither**.
            // Publication reuses `catalogue.publish_organisation`: activating
            // a tariff is the same kind of decision as putting an item on
            // sale, made by the same people, and a third publish code would be
            // bookkeeping rather than authority.
            'price_list.view_organisation' => ['domain' => 'price_list', 'description' => 'View price lists, their entries and their channel assignments'],
            'price_list.manage_organisation' => ['domain' => 'price_list', 'description' => 'Create and update price lists, their entries and their channel assignments'],

            // Phase K1.6 — commercial plan definitions. A third domain rather
            // than more `catalogue.*`, and the argument is the K1.5 one applied
            // one step further: a subscription is a **commercial instrument**,
            // not a listing. Its profile states how late a subscriber may
            // change a delivery and whether they may pause at all; its matrix
            // decides what a recurring charge is levied for; its durations
            // carry the discounts a longer commitment earns. Those are the
            // commercial manager's decisions, and folding them into
            // `catalogue.manage_organisation` would have handed them to
            // everybody who can rename a product.
            //
            // There is no separate `plan.view_organisation`. Reading a plan's
            // configuration is reading the catalogue — a chef needs to know the
            // kitchen produces two lunches a day for the premium tier — and a
            // read code that no screen could sensibly withhold would be
            // bookkeeping. What is genuinely commercial about a plan is the
            // *discount*, and that is `plan.manage_organisation`, which the
            // vocabulary and matrix reads sit behind alongside their writes.
            'plan.manage_organisation' => ['domain' => 'plan', 'description' => 'Manage subscription plan vocabularies, profiles, configuration matrices and duration assignments'],

            // Publication gets its own code for the reason
            // `catalogue.publish_organisation` and `recipe.publish_organisation`
            // do, sharpened: putting a subscription on sale commits the kitchen
            // to producing it every day for as long as somebody keeps paying.
            // It is checked *in addition to* `catalogue.publish_organisation`
            // on the shared publish route, because one action should not have
            // two URLs — see `PublishCatalogueItem::assertMayPublish()`.
            'plan.publish_organisation' => ['domain' => 'plan', 'description' => 'Publish subscription plans of the organisation'],

            // Phase K1.7 — delivery configuration. One code, not a pair, and
            // the K1.6 argument decides it: there is no screen that could
            // sensibly show a kitchen where it delivers while withholding the
            // ability to change it. Everyone who reads a zone map is
            // configuring one.
            //
            // It is its own domain rather than more `catalogue.*` because
            // where a kitchen delivers, what it charges to get there and what
            // it will not go below are operational and commercial decisions
            // about *logistics*, not about food. A merchandiser who can rename
            // a product has no business redrawing the delivery map, and a
            // dispatcher who redraws the map has no business renaming
            // products.
            //
            // Delivery **windows** ride this code too. A slot is the same kind
            // of decision as a zone — when the van goes, versus where it goes —
            // and a separate code for the other half of one screen would be
            // bookkeeping rather than authority.
            //
            // Branch opening hours deliberately do **not**: they are a fact
            // about a *place*, they already have `branch.view_current` /
            // `branch.manage_current` in the foundation registry, and a branch
            // manager who can open and close a branch can plainly state when it
            // is open.
            'delivery_zone.manage_organisation' => ['domain' => 'delivery_zone', 'description' => 'Manage delivery zones, the areas they serve and the delivery windows of the organisation'],

            // Role clean-up, 31 Dec 2026. The run sheet stays codeless: a driver's
            // own runs are theirs by ownership. The unassigned pool beside it is
            // not anybody's yet, and each row is a customer's name, number, door,
            // allergens and what they owe, which every member of a kitchen used to
            // read. This code opens the pool and takes a run from it, so a kitchen
            // decides in the role editor who may.
            'delivery.take_unassigned_organisation' => ['domain' => 'delivery', 'description' => 'See deliveries nobody has been given yet, and take one'],

            // C1. A fifth domain, and a genuine pair rather than the single
            // code the delivery map got, because reading orders and acting on
            // them are different authorities held by different people. Anyone
            // who can see the day's list can see what customers have asked
            // for, which is commercially interesting and personally sensitive
            // — names, addresses, allergen declarations. Confirming, fulfilling
            // and cancelling changes what a customer is owed, and a mistaken
            // cancellation is not recoverable by editing a row.
            //
            // Not `catalogue.*`: an order is not part of the catalogue. The
            // catalogue is what the kitchen offers; an order is what somebody
            // asked for, and a merchandiser who can rename a product has no
            // business cancelling somebody's dinner.
            'order.view_organisation' => ['domain' => 'order', 'description' => 'View the orders placed with the organisation'],
            'order.manage_organisation' => ['domain' => 'order', 'description' => 'Confirm, fulfil and cancel the orders placed with the organisation'],

            // C2 (order desk). A third order code, and the narrowest thing in
            // this registry: it opens no screen and permits no action. It adds
            // **two fields** to one row — the customer's name and the number
            // somebody can ring them on — and that is the whole of it.
            //
            // Its own code rather than a corner of `order.view_organisation`,
            // for the reason the K1.3 cost split exists one domain over.
            // Reading the day's work and reading the people behind it are
            // different needs: a kitchen hand working the queue needs to know
            // that four bowls go out at six, and does not thereby need a
            // directory of everybody the kitchen has ever fed. Every other
            // kitchen-facing projection on the platform already draws that line
            // — `SubscriptionPresenter::schedule()` carries no name and no
            // address, and `KitchenOrderIndexController` refuses to *search* on
            // either — and the desk queue is the one surface where the number
            // has a job: somebody is phoning a caller back about tonight's
            // delivery, and a desk that cannot see the number cannot make the
            // call.
            //
            // `view_customer_contact`, not `view_customer`. There is no
            // address behind this code, no allergen declaration, no order
            // history and no account: a name and a telephone number, which is
            // the least somebody can be called back on. Widening it later would
            // be a new code, not a quiet extension of this one.
            'order.view_customer_contact_organisation' => ['domain' => 'order', 'description' => "View customers' names, contact details, saved addresses, account numbers and company records — the order desk queue and search, and the kitchen's customer book"],

            // C2 (order desk). A fourth order code, and the only one in the
            // domain that brings an order into existence. `order.manage_
            // organisation` confirms, fulfils and cancels what somebody else
            // asked for; this is the authority to *be* the person who asked —
            // to stand at a counter or answer a telephone and commit the
            // kitchen to cooking something nobody placed themselves.
            //
            // Its own code rather than a corner of `order.manage_organisation`,
            // for the C1 split's argument taken one step further. Confirming an
            // order changes what a customer is already owed; placing one decides
            // they are owed anything at all, and it is the single order action
            // with nobody on the other side to have agreed to it. It is also the
            // code that carries a real bypass: a staff placement skips the
            // activation checklist entirely (`ComposedPlacement::
            // $placedOnBehalfBy`), because the member of staff standing in front
            // of the customer *is* the verification the checklist was asking
            // for. Whoever holds this is that verification, and an authority
            // that substitutes for a gate deserves to be named rather than
            // inherited.
            'order.create_on_behalf_organisation' => ['domain' => 'order', 'description' => "Place an order on a customer's behalf at the order desk"],

            // C2 (order desk). The platform's first `customer.*` organisation
            // code, and the reason it has to exist is the cold caller: somebody
            // rings a kitchen having never used the platform, and there is no
            // account for the order to be placed against. Every other way a
            // customer account comes into being is the customer doing it —
            // registering, checking out as a guest, being provisioned with a
            // corporate buyer. This is the one path where a member of staff
            // creates a record *about a member of the public* who is not sitting
            // at a keyboard.
            //
            // Which is exactly why it is separate from placing the order.
            // `order.create_on_behalf_organisation` sells somebody lunch;
            // this one writes down who they are and where they live, and the
            // account it opens outlives the sale. A desk that can take a
            // telephone order for a caller already on file is a smaller
            // authority than a desk that can add people to the file, and a
            // kitchen may reasonably want the first without the second.
            'customer.create_on_behalf_organisation' => ['domain' => 'customer', 'description' => 'Open a customer account at the order desk and record its contact details and delivery addresses'],

            // P0 Stage 3. Counting what a driver or courier hands in is the
            // cashier's job as much as a manager's, and a code of its own
            // because the cash report's manage code is about moving orders.
            'order.settle_cash_organisation' => ['domain' => 'order', 'description' => 'Record cash handed in by drivers and couriers'],

            // P0 Stage 3. A manager refunds; above the kitchen's limit the owner
            // decides, and the owner alone, so this code stops short of the
            // administrator too.
            'order.approve_refund_organisation' => ['domain' => 'order', 'description' => "Approve or reject a refund above the kitchen's limit"],

            // P0 Stage 1. A fifth order code, and the one that sits above the
            // others. `order.manage_organisation` is the desk's: it moves an
            // order nobody has started on. Once food is being cooked, cancelling
            // spends real ingredients and asks whether they came back or were
            // wasted, which is a manager's call. The same people are who an
            // ignored or failed order reaches, so holding this code is also what
            // makes someone a recipient of staff alerts.
            'order.supervise_organisation' => ['domain' => 'order', 'description' => 'Cancel orders once cooking has started and receive order alerts'],

            // P1 Wave A. A sixth order code, and the one the cook's job needed.
            // The display used to sit on the order book's read code and its
            // Start and Ready buttons on `order.manage_organisation`, so a chef
            // or a cook could either not see the wall, or also take cash and
            // cancel dinners. This is the wall alone: read the open tickets with
            // the money and the address taken off, press Start, press Ready.
            'order.prepare_organisation' => ['domain' => 'order', 'description' => 'Read the kitchen display, start cooking and mark orders ready'],

            // B1 (quotations). The buyer side of a quotation — drafting
            // lines, submitting, accepting, declining — needs no permission
            // beyond organisation membership (B7: org-shared server drafts).
            // These two codes gate the *kitchen's* side of the same
            // relationship: reading what a corporate buyer has submitted
            // against one of this kitchen's programmes, and naming a price
            // against it. Split for the K1.5 reason `price_list.*` was split:
            // seeing a submitted request and deciding what to charge for it
            // are different authorities, and `kitchen_staff` holds neither.
            'b2b_quotation.view_organisation' => ['domain' => 'b2b_quotation', 'description' => 'View quotations submitted against programmes this kitchen supplies'],
            'b2b_quotation.quote_organisation' => ['domain' => 'b2b_quotation', 'description' => 'Set prices on a submitted quotation against a programme this kitchen supplies'],

            // INV1.0 — the kitchen's own operating surface (stock, procurement,
            // production, quality control and the display rail) gets its own
            // domain rather than the `catalogue.*` piggyback it inherited. An
            // order clerk counting stock is doing a different job from a
            // merchandiser writing a listing, and folding the two into one code
            // meant a kitchen hand who could read the catalogue could also read
            // and write inventory. Reads and writes split for the ordinary
            // reason a pair does — seeing the shelves and moving what is on them
            // are different authorities.
            'inventory.view_organisation' => ['domain' => 'inventory', 'description' => 'View stock items, levels, procurement, production, quality checks and the kitchen display'],
            'inventory.manage_organisation' => ['domain' => 'inventory', 'description' => 'Record stock movements and manage procurement, production and quality-control operations'],

            // A third code, and the one INV1 exists for. The quantity of flour
            // on a shelf is operational; what that flour *cost* and what a dish
            // made from it is worth are commercial, and this code gates every
            // money-bearing inventory surface exactly as
            // `recipe.view_costs_organisation` gates recipe costs. Kitchen staff
            // count stock without ever seeing its value; the purchase cost,
            // valuation and COGS that INV1.1 and INV1.2 add all sit behind this.
            'inventory.view_costs_organisation' => ['domain' => 'inventory', 'description' => 'View inventory costs: purchase prices, stock valuation and cost of goods sold'],

            // P1 Wave C. Receiving and pricing a delivery stay where they were; agreeing
            // to a price rise and saying an invoice was paid are the money side's.
            'inventory.approve_payables_organisation' => ['domain' => 'inventory', 'description' => 'Approve a delivery price above the limit and mark supplier invoices paid'],

            // SUP3. A fourth inventory code, and the split is between recording
            // what arrived and deciding what to spend. `manage` is the receiving
            // clerk's authority — stock came off a van, book it — and every
            // kitchen hand who counts a shelf needs it. Preparing a supply order
            // is the opposite direction: it commits the kitchen's money to a
            // supplier before anything exists to count. Folding the two into
            // `manage` would mean whoever may log a delivery may also order
            // twelve crates of saffron, and the plain view code would put the
            // whole order book — who the kitchen buys from and how much of what
            // — in front of every role that can read a shelf. So the order book
            // reads on this code too, not just its writes (§5): the proposal and
            // the purchase orders behind it are the same authority as issuing
            // one. Receiving stays on `manage` in a later slice, deliberately —
            // the person unloading the van is rarely the person who ordered it.
            'inventory.order_supplies_organisation' => ['domain' => 'inventory', 'description' => 'Prepare, issue, print and cancel supplier purchase orders'],

            // PROD1. A domain of its own rather than a fifth inventory code, and
            // the reason is what a production order *is*: the two legacy routes
            // sat on `inventory.*` when a production order was a row with a
            // status, and it is now a commitment that claims stock in advance,
            // carries an estimated cost, and blends a finished valuation into the
            // basis every sale is costed against. Whoever may count a shelf is
            // not thereby whoever may commit next Thursday's oil to a batch.
            //
            // Split three ways on the lines the rest of the system already draws.
            // Reading the desk is one authority; running a batch — confirm, start,
            // complete, abandon, cancel — is another, because each of those moves
            // real stock or real claims. And money is a third, exactly as
            // `inventory.view_costs_organisation` and
            // `recipe.view_costs_organisation` split it: a chef who runs the line
            // has no business seeing what the line cost.
            'production.view_organisation' => ['domain' => 'production', 'description' => 'View the production desk, batch details and the batch register'],
            'production.manage_organisation' => ['domain' => 'production', 'description' => 'Plan, confirm, start, complete, abandon and cancel production batches'],
            'production.view_costs_organisation' => ['domain' => 'production', 'description' => 'View estimated and actual batch costs, and the money on a production technical sheet'],
        ];
    }

    /**
     * Permissions only a platform operator may hold. Every phase adds only the
     * codes its own endpoints raise, and a code added here is unreachable from
     * any organisation template role by construction — `templateRoles()` is
     * built from `organisationPermissions()` alone.
     *
     * K1.1 introduces the first two: the regulatory allergen vocabulary is
     * shared by every tenant, so nobody inside a tenant may edit it. Granting
     * these is a deliberate act on a bespoke organisation role inside the
     * platform-operator organisation, never an inheritance.
     *
     * @return array<string, array{domain: string, description: string}>
     */
    public static function platformPermissions(): array
    {
        return [
            'reference.view_platform' => ['domain' => 'reference', 'description' => 'View platform reference vocabularies, including inactive entries'],
            'reference.manage_platform' => ['domain' => 'reference', 'description' => 'Create, update and deactivate platform reference vocabularies'],

            // PA1. Tenant lifecycle for kitchen organisations — the console
            // that brings a kitchen onto the platform, hands it to an owner
            // and, when it must, withdraws it.
            //
            // One code, not the four B1 uses, and the difference is real. A
            // B2B application is a case file several people work in turn, so
            // reading the queue, moving the file and settling it are separable
            // authorities. Tenant lifecycle is not a workflow: whoever may see
            // the list of kitchens is the same person trusted to create one
            // and to suspend one, because all three are the same job. Splitting
            // it would produce a "viewer" role nobody would ever be given.
            'organisation.manage_platform' => ['domain' => 'organisation', 'description' => 'Create kitchen organisations, invite and revoke their owners, and suspend or reactivate them'],

            // B1. Admitting a company to trade on the platform is a platform
            // decision by construction: there is no organisation to scope it
            // to until the decision has been made. Four codes rather than one,
            // because the review of a B2B application is a workflow with
            // genuinely separable authorities and a single `b2b.manage` would
            // have made the separation unexpressible.
            //
            //  * `view_platform`   — read the queue and one application.
            //  * `review_platform` — claim one and ask the applicant for more.
            //    Moves the file along without settling anything.
            //  * `decide_platform` — approve or decline. The judgement.
            //  * `provision_platform` — turn an approval into a real
            //    organisation, a trading account and a set of invitations.
            //    Separate from deciding because it is the irreversible half:
            //    an approval can be revisited, a provisioned tenant cannot be
            //    un-provisioned, and the person who signs off commercially is
            //    not necessarily the person trusted to create tenants.
            'b2b_application.view_platform' => ['domain' => 'b2b_application', 'description' => 'View B2B applications submitted to the platform'],
            'b2b_application.review_platform' => ['domain' => 'b2b_application', 'description' => 'Claim a B2B application for review and request further information'],
            'b2b_application.decide_platform' => ['domain' => 'b2b_application', 'description' => 'Approve or decline a B2B application'],
            'b2b_application.provision_platform' => ['domain' => 'b2b_application', 'description' => 'Provision the organisation and trading account an approved application earns'],

            // B2. The other end of the same relationship, and a platform
            // decision for the same structural reason admission is: a tenant
            // does not decide that its own trading relationship ends, and there
            // is no organisation the authority could be scoped to that is not
            // the one being wound up.
            //
            // **Two codes, not one, and the split is the whole point.**
            // `manage_platform` drives the nine-state wind-up — serve notice,
            // run the settlement checks, take the sign-off, revoke, archive,
            // cancel. That is an operational job. Waiving an outstanding
            // settlement position is not: it is a commercial concession that
            // lets a company stop owing money and leave anyway, it is the
            // escape hatch around the only settlement check that can actually
            // refuse, and it is written into its own audit action precisely so
            // it can never be mistaken for a clearance. A waiver reachable by
            // everybody who can click through the other eight steps would be
            // the escape hatch quietly becoming the path, so it stacks on top —
            // the shape `PlatformKycDocumentReviewController` uses when it
            // demands the authority to look at a passport *and* to work the
            // case.
            //
            // `OffboardingService::waiveSettlement()` takes a required
            // authorisation callback rather than reading a code itself, so that
            // a caller cannot default it to true by omission; the controller
            // supplies a `Gate::allows()` against the code below.
            'b2b_offboarding.manage_platform' => ['domain' => 'b2b_offboarding', 'description' => 'Serve notice on a corporate relationship and drive the wind-up: settlement checks, sign-off, revocation, archiving and cancellation'],
            'b2b_offboarding.waive_settlement_platform' => ['domain' => 'b2b_offboarding', 'description' => 'Set aside an outstanding settlement position so an offboarding may proceed to sign-off'],

            // B2. Its own code, deliberately narrower than driving a wind-up,
            // on the same argument that makes `kyc_document.view_platform`
            // narrower than reading an application: this is the authority to
            // take a *complete copy* of everything a company gave the platform.
            // Every issued download is audited as a `Confidential` access with a
            // stated purpose, and the bundle is a bearer credential for fifteen
            // minutes once minted.
            'record_export.create_platform' => ['domain' => 'record_export', 'description' => 'Request and download the packaged records of a corporate customer'],

            // J2. Support opening an account closure on a customer's behalf — a
            // phone call, an accessibility need. It is a platform code because
            // the subject is a consumer who belongs to no organisation, so
            // there is nothing for an organisation-scoped permission to be
            // scoped to.
            //
            // **It is deliberately not paired with a `verify` authority, and
            // there is no endpoint one could be spent on.**
            // `ClosureService::verify()` refuses when the caller is the support
            // actor: the passcode goes to the customer's own verified
            // destination and is entered by the customer. Staff who could both
            // start and finish an erasure would be staff who can erase anybody,
            // and the customer's inbox is the second factor — the only one they
            // have.
            'customer_account.close_platform' => ['domain' => 'customer_account', 'description' => "Open an account closure request on a customer's behalf; the customer still proves it themselves"],

            // Its own code, deliberately narrower than the application read.
            // A KYC pack is identity documents belonging to a named person —
            // a passport photograph, a registration certificate — and being
            // able to work a review queue is not by itself a reason to open
            // one. Every download is audited with a stated purpose.
            'kyc_document.view_platform' => ['domain' => 'kyc_document', 'description' => 'Open and download the identity documents attached to a B2B application'],
        ];
    }

    /**
     * @return list<string>
     */
    public static function codes(): array
    {
        return array_keys(self::foundationPermissions());
    }

    /**
     * Whether a Gate ability string is a registered permission code (used to
     * route those abilities through the PermissionChecker).
     */
    public static function isPermissionCode(string $ability): bool
    {
        return array_key_exists($ability, self::foundationPermissions());
    }

    /**
     * Platform-defined template roles for organisations (organisation_id NULL,
     * is_system true), keyed by role code.
     *
     * Every role here is organisation-scoped and is therefore built from
     * `organisationPermissions()`, never from the full catalogue: the owner of
     * an organisation holds every permission an organisation has, which is not
     * the same thing as every permission that exists.
     *
     * @return array<string, array{name_en: string, name_ar: string, description_en: string, description_ar: string, permissions: list<string>}>
     */
    public static function templateRoles(): array
    {
        $all = array_keys(self::organisationPermissions());

        $ownScope = [
            'session.revoke_own',
            'device.manage_own',
            'profile.view_own',
            'profile.update_own',
            'consent.view_own',
            'consent.manage_own',
        ];

        return [
            'organisation_owner' => [
                'name_en' => 'Owner',
                'name_ar' => 'المالك',
                'description_en' => 'Owns the business. Sees and decides everything, including who works here.',
                'description_ar' => 'يملك النشاط التجاري. يرى كل شيء ويقرّر كل شيء، بما في ذلك من يعمل هنا.',
                'permissions' => $all,
            ],
            /**
             * The permissions administrator, and the swap that makes the name
             * true.
             *
             * This role used to be "the owner minus `role.manage_organisation`",
             * which described an administrator who could do everything except
             * administer. That was defensible while a kitchen's staff list was
             * a seeder and its roles were nine fixed templates nobody could
             * edit: there was nothing to administer, so withholding the code
             * cost nothing. It stopped being defensible the moment roles and
             * memberships became a console — an administrator who cannot open
             * the one screen the job is named after is a role that sends every
             * staffing change to the owner.
             *
             * **What leaves in its place is `organisation.update_current`, and
             * the two are not swapped arbitrarily.** That code writes the legal
             * identity of the business: its name, its country, its default
             * currency, the facts on an invoice and in a contract. An
             * administrator runs the organisation; the owner decides what the
             * organisation *is*. Every other organisation code stays, so the
             * practical reach of the role is unchanged in the direction anybody
             * uses it.
             *
             * The substitution is also what keeps the role *distinguishable*.
             * Granting `role.manage_organisation` without taking something back
             * would make this list byte-identical to `organisation_owner` — two
             * template roles that the seeder writes, the console offers and
             * nobody can tell apart. `PermissionRegistryTest` pins the
             * difference so it cannot drift back unnoticed.
             */
            'organisation_admin' => [
                'name_en' => 'Organisation administrator',
                'name_ar' => 'مدير المنشأة',
                'description_en' => 'Runs everything for the owner, except the legal details of the business.',
                'description_ar' => 'يدير كل شيء نيابة عن المالك، باستثناء البيانات القانونية للنشاط التجاري.',
                'permissions' => array_values(array_diff($all, ['organisation.update_current', 'order.approve_refund_organisation'])),
            ],
            'branch_manager' => [
                'name_en' => 'Branch manager',
                'name_ar' => 'مدير الفرع',
                'description_en' => 'Runs one branch day to day: its orders, the kitchen display and the counter.',
                'description_ar' => 'يدير فرعاً واحداً يوماً بيوم: طلباته وشاشة المطبخ والكاونتر.',
                'permissions' => [
                    'branch.view_current',
                    'branch.manage_current',
                    'membership.view_organisation',

                    // P1 Wave A. A manager who could not open the kitchen display
                    // was the audit's finding. A branch manager runs the service,
                    // so the wall, the order book, the counter and the decisions
                    // about an order already being cooked are theirs, as are the
                    // reads those screens stand on. The kitchen's range, prices and
                    // recipes stay with `kitchen_manager`.
                    'organisation.view_current',
                    'order.view_organisation',
                    'order.manage_organisation',
                    'order.prepare_organisation',
                    'order.supervise_organisation',
                    'order.settle_cash_organisation',
                    'order.view_customer_contact_organisation',
                    'order.create_on_behalf_organisation',
                    'customer.create_on_behalf_organisation',
                    'catalogue.view_organisation',
                    'inventory.view_organisation',
                    'production.view_organisation',
                ],
            ],
            'member' => [
                'name_en' => 'Member',
                'name_ar' => 'عضو',
                'description_en' => 'Can sign in and see this organisation. Nothing else.',
                'description_ar' => 'يمكنه تسجيل الدخول ورؤية هذه المنشأة فقط.',
                'permissions' => array_merge([
                    'organisation.view_current',
                ], $ownScope),
            ],

            // ── Kitchen roles (phase K1) ─────────────────────────────────
            //
            // Introduced with K1.1 holding only the codes that exist today.
            // Later K1 slices widen them as they introduce recipe, plan,
            // price and delivery permissions; TemplateRoleSeeder reconciles
            // grants on every run, so widening a role here is enough and a
            // code removed from a role is removed from the database too.
            //
            // No platform template role exists, and none ever will: an
            // organisation template must never carry a platform code, so the
            // platform-operator organisation grants `reference.*_platform`
            // through a bespoke organisation-scoped role instead
            // (PlatformOperatorSeeder writes it).
            'kitchen_manager' => [
                'name_en' => 'Manager',
                'name_ar' => 'المدير',
                'description_en' => 'Runs the kitchen: orders, recipes, prices, stock, production and delivery. Decides about orders already being cooked.',
                'description_ar' => 'يدير المطبخ: الطلبات والوصفات والأسعار والمخزون والإنتاج والتوصيل. ويقرّر بشأن الطلبات التي بدأ طهيها.',
                'permissions' => [
                    'catalogue.view_organisation',
                    'catalogue.manage_organisation',
                    'catalogue.publish_organisation',
                    'recipe.view_organisation',
                    'recipe.manage_organisation',
                    'recipe.publish_organisation',
                    'recipe.view_costs_organisation',
                    'price_list.view_organisation',
                    'price_list.manage_organisation',

                    // K1.6. A kitchen manager designs the plans the kitchen
                    // produces and decides they go on sale; the commercial
                    // manager below holds the same pair, because a subscription
                    // is the one product both of them own.
                    'plan.manage_organisation',
                    'plan.publish_organisation',

                    // K1.7. The delivery map is the kitchen manager's, and so
                    // — newly — are the branch's opening hours and order
                    // cut-offs. `branch.manage_current` was previously the
                    // branch manager's alone, which was right while the code
                    // only opened and closed branches; it is wrong now that it
                    // also states when a kitchen trades, because a kitchen
                    // manager who cannot say "we close at six on Fridays"
                    // cannot run the kitchen. The branch manager keeps it.
                    'delivery_zone.manage_organisation',
                    'branch.manage_current',

                    // C1. Both order codes. Running the kitchen is what this
                    // role is for, and an order nobody may confirm is an order
                    // that never gets cooked.
                    'order.view_organisation',
                    'order.manage_organisation',

                    // C2. The desk, in full. A kitchen manager is the person a
                    // desk agent escalates to, and an escalation the manager
                    // cannot act on is a queue with nobody above it: the caller
                    // who has to be rung back, the walk-in the agent could not
                    // finish serving, the regular whose account was never
                    // opened. Holding strictly more than the role it supervises
                    // is the point — every one of these three is already
                    // reachable by the owner and the administrator, and a
                    // manager who had to borrow an agent's login to take one
                    // order would be a control that had made itself unusable.
                    'order.create_on_behalf_organisation',
                    'customer.create_on_behalf_organisation',
                    'order.view_customer_contact_organisation',

                    // P0 Stage 1. The person the desk escalates to is the person
                    // who decides about an order already being cooked, and who
                    // hears about one nobody accepted.
                    'order.supervise_organisation',

                    // P0 Stage 3. The cash the cashier counts, for when no cashier is on.
                    'order.settle_cash_organisation',

                    // P1 Wave A. The wall's own code, beside the manage code that
                    // already passes it, so a manager's role reads what it does.
                    'order.prepare_organisation',

                    // B1 (quotations). The kitchen manager reads and prices
                    // what corporate buyers submit against this kitchen's
                    // programmes — the same pairing `price_list.*` gave them
                    // in K1.5, one relationship later.
                    'b2b_quotation.view_organisation',
                    'b2b_quotation.quote_organisation',

                    // INV1.0. The kitchen manager runs the ops surface — stock,
                    // procurement, production, QC, the rail — and, alone among
                    // the operating roles alongside the commercial manager, sees
                    // what it all costs. Managing a kitchen is knowing both what
                    // is on the shelf and what it is worth.
                    'inventory.view_organisation',
                    'inventory.manage_organisation',
                    'inventory.view_costs_organisation',

                    // SUP3. And the fourth: the kitchen manager is the stock-
                    // responsible person by construction, so the authority to
                    // decide what the kitchen buys lands here and nowhere else
                    // among the operating roles. Recording that a delivery
                    // arrived and deciding to spend money on the next one are
                    // different authorities — the chef and the kitchen staff
                    // keep the shelf codes they had and gain nothing, and the
                    // commercial manager reads the costs without being handed
                    // the chequebook.
                    'inventory.order_supplies_organisation',

                    // PROD1. All three production codes. The kitchen manager is
                    // the person who decides what gets made and is already the
                    // one who sees what the shelf is worth, so the costs code
                    // lands here for the same reason
                    // `inventory.view_costs_organisation` did.
                    'production.view_organisation',
                    'production.manage_organisation',
                    'production.view_costs_organisation',

                    // S1. `subscription.view_organisation` has existed in the
                    // registry since the foundation as a proposal and had no
                    // endpoint until the schedule projection; it is granted here
                    // for the first time. A kitchen manager plans production,
                    // and one-day-ahead generation is only affordable because
                    // the forward view is a projection they can read.
                    //
                    // Not folded into `order.view_organisation`: a subscription
                    // is a standing commercial arrangement with a captured
                    // price, and reading today's order list is not by itself a
                    // reason to see who is committed to what and for how long.
                    'subscription.view_organisation',

                    'organisation.view_current',
                    'branch.view_current',
                    'membership.view_organisation',
                ],
            ],

            // A chef writes formulations and does not decide what the kitchen
            // sells: `recipe.publish_organisation` stops here deliberately.
            // Costs do not: a chef who cannot see what a substitution does to
            // the cost of a dish is a chef who cannot cost a dish, and the
            // lines endpoint is where unit costs are keyed in.
            'kitchen_chef' => [
                'name_en' => 'Chef',
                'name_ar' => 'رئيس الطهاة',
                'description_en' => 'Writes recipes and their costs, runs production and stock, and works the kitchen display.',
                'description_ar' => 'يكتب الوصفات وتكاليفها، ويدير الإنتاج والمخزون، ويعمل على شاشة المطبخ.',
                'permissions' => [
                    'catalogue.view_organisation',
                    'catalogue.manage_organisation',
                    'recipe.view_organisation',
                    'recipe.manage_organisation',
                    'recipe.view_costs_organisation',

                    // INV1.0. A chef runs the line — receiving, producing,
                    // consuming, wasting — so both inventory operating codes are
                    // theirs. Inventory *costs* are not: a chef sees what a
                    // substitution does to a recipe's cost (they hold
                    // `recipe.view_costs_organisation`), but purchase prices,
                    // valuation and COGS are the commercial side's, so
                    // `inventory.view_costs_organisation` stops here — the same
                    // line the plan draws.
                    'inventory.view_organisation',
                    'inventory.manage_organisation',

                    // PROD1. A chef runs batches — that is the job — so view and
                    // manage are theirs. Costs are not, on exactly the line drawn
                    // two comments up: a chef sees what a substitution does to a
                    // recipe's cost and does not see what the kitchen paid or what
                    // a batch was worth.
                    'production.view_organisation',
                    'production.manage_organisation',

                    // P1 Wave A. The wall, not the order book: the chef starts and
                    // finishes tickets and still reads no customer and no total.
                    'order.prepare_organisation',
                ],
            ],

            // The role the cost split exists for. Kitchen staff read the
            // method and the allergen label — everything needed to make the
            // dish — and no money at all: neither costs (K1.3) nor prices
            // (K1.5) reach this role.
            'kitchen_staff' => [
                'name_en' => 'Cook',
                'name_ar' => 'الطاهي',
                'description_en' => 'Reads recipes, stock and production batches, and starts and finishes orders on the kitchen display. Sees no money.',
                'description_ar' => 'يقرأ الوصفات والمخزون ودفعات الإنتاج، ويبدأ الطلبات وينهيها على شاشة المطبخ. لا يرى أي مبالغ.',
                'permissions' => [
                    'catalogue.view_organisation',
                    'recipe.view_organisation',

                    // INV1.0. Kitchen staff read stock quantities — the whole
                    // point of the cost split is that they can count the shelf
                    // without ever seeing what is on it in money. They hold the
                    // view code and neither `inventory.manage_organisation` nor
                    // `inventory.view_costs_organisation`.
                    'inventory.view_organisation',

                    // P1 Wave A. A cook works the wall. `order.prepare_organisation`
                    // serves it with the money taken off, so this role still reads
                    // no price, which is what the comment above promises.
                    'order.prepare_organisation',

                    // Owner, 8 Nov 2026. A cook opens the batch they are
                    // cooking and records its core temperature. The view code
                    // only: money on a batch needs `production.view_costs_organisation`.
                    'production.view_organisation',
                ],
            ],

            // The mirror image: margins are this role's whole job, and
            // `recipe.manage_organisation` is deliberately absent so that
            // reading a cost never comes with the ability to change the
            // formulation behind it.
            //
            // It *does* hold `catalogue.publish_organisation` (K1.4). Deciding
            // what the kitchen sells and at what price is exactly this role's
            // authority, and it is the one place where the commercial side
            // outranks the kitchen: a commercial manager may put a dish on
            // sale without being able to change a single line of how it is
            // made. `catalogue.manage_organisation` stays absent for the same
            // reason `recipe.manage_organisation` does.
            //
            // K1.5 gives it the pricing pair in full, including the write.
            // This is the one surface where the commercial role authors rather
            // than reads: a tariff is its instrument, and a commercial manager
            // who could see prices but not set them would have to ask a chef
            // to type them in.
            //
            // K1.6 adds the plan pair on the same argument. A subscription is a
            // commercial instrument before it is a menu: its cut-off, its
            // pause rights and its long-run discounts are this role's decisions
            // even though the food is somebody else's. `catalogue.manage` and
            // `recipe.manage` stay absent, so the commercial manager can design
            // and publish a plan without being able to change a single line of
            // how any dish in it is made.
            'commercial_manager' => [
                'name_en' => 'Commercial manager',
                'name_ar' => 'المدير التجاري',
                'description_en' => 'Decides what is sold and at what price, and reads what it costs.',
                'description_ar' => 'يقرّر ما يُباع وبأي سعر، ويطّلع على التكلفة.',
                'permissions' => [
                    'catalogue.view_organisation',
                    'catalogue.publish_organisation',
                    'recipe.view_organisation',
                    'recipe.view_costs_organisation',
                    'price_list.view_organisation',
                    'price_list.manage_organisation',
                    'plan.manage_organisation',
                    'plan.publish_organisation',

                    // K1.7. A delivery fee and a minimum order are prices, and
                    // pricing is this role's whole job — the same argument that
                    // gave it the tariff pair in K1.5. It does **not** gain
                    // `branch.manage_current`: what a branch's opening hours
                    // are is an operational fact about a place, and a
                    // commercial manager who could rewrite them could close a
                    // kitchen from a spreadsheet.
                    'delivery_zone.manage_organisation',

                    // C1. The read, and not the write, on the same argument.
                    // What customers are buying is commercial intelligence and
                    // this role's business; whether tonight's order gets
                    // cooked, delayed or cancelled is an operational call
                    // belonging to whoever is standing in the kitchen.
                    'order.view_organisation',

                    // C2. The contact pair, and *only* the contact pair. Who is
                    // buying is commercial intelligence of the most ordinary
                    // kind — a commercial manager reading the order book without
                    // being able to tell a regular from a stranger is reading a
                    // list of totals — and the number is what turns "this
                    // account orders every Thursday" into a conversation. The
                    // two desk *write* codes stay absent for the reason
                    // `catalogue.manage_organisation` and
                    // `inventory.manage_organisation` do: this role reads the
                    // trade and owns the numbers; it does not work the counter.
                    'order.view_customer_contact_organisation',

                    // S1. The forward book of standing arrangements is
                    // commercial intelligence of the sharpest kind — how much
                    // of next month is already sold, and at prices captured
                    // when. This role designs and publishes the plans; a
                    // commercial manager who could not see what they had sold
                    // would be designing in the dark.
                    'subscription.view_organisation',

                    // B1 (quotations). Pricing a corporate buyer's submitted
                    // lines is a commercial decision before it is a kitchen
                    // one — the same argument that gave this role the tariff
                    // pair — so it holds both quotation codes alongside the
                    // kitchen manager rather than deferring to them.
                    'b2b_quotation.view_organisation',
                    'b2b_quotation.quote_organisation',

                    // INV1.0. The commercial manager reads the ops surface and
                    // its money — purchase spend, valuation, COGS are this
                    // role's whole reason to exist — but does not run it:
                    // `inventory.manage_organisation` stays absent for the same
                    // reason `catalogue.manage_organisation` and
                    // `recipe.manage_organisation` do. It reads the shelves and
                    // owns the numbers; it does not move the stock.
                    'inventory.view_organisation',
                    'inventory.view_costs_organisation',
                ],
            ],

            // ── Purchasing and finance (AA1) ─────────────────────────────
            //
            // The tenth and eleventh template roles, and the two the kitchen
            // console needed that nobody had written. Both are assembled
            // entirely from codes that already existed: neither introduces a
            // permission, because neither introduces an authority — they name
            // two jobs the registry had already split the codes for and then
            // handed, for want of a role, to `kitchen_manager`.

            /**
             * The role SUP3 wrote the chequebook comment for.
             *
             * `inventory.order_supplies_organisation` landed on
             * `kitchen_manager` "and nowhere else among the operating roles"
             * because there was no operating role whose job it was. This is
             * that role, and the note stops being a note. Nothing is taken from
             * the kitchen manager, who remains the stock-responsible person by
             * construction; this is a second holder, not a transfer.
             *
             * **`inventory.view_costs_organisation` is where this role crosses
             * the money line, and it is not optional.** Every other operating
             * role — chef, kitchen staff, desk agent — sits on the quantity
             * side of INV1's split, and the split exists so somebody can count
             * a shelf without seeing it in money. A buyer is on the other side
             * by definition: somebody who may commit the kitchen's money to a
             * supplier and may not see what the last crate cost is not buying,
             * they are guessing. It is the one crossing this role makes.
             *
             * `inventory.manage_organisation` is here, and SUP3's own comment
             * is the argument for it rather than against. That comment says
             * "the person unloading the van is rarely the person who ordered
             * it", which is a reason for receiving and ordering to be
             * *separable* codes — not a reason to withhold receiving from the
             * person who owns the order book and has to close it against a
             * delivery.
             *
             * `catalogue.view_organisation` and not its partner: a supply order
             * names ingredients and packaging, so without the read the order
             * builder's picker is a 403 on every line. A buyer does not rename
             * the food.
             *
             * `recipe.view_organisation`, because of where the food now lives.
             * The meal, sauce, dressing and frozen-meal lists this role read
             * under the catalogue code became one recipe book behind this one,
             * and a merge that quietly took four pages away from a role is a
             * regression, not a tidy-up. It reads a formulation, never its cost
             * — `recipe.view_costs_organisation` stays absent, below — and
             * writes neither.
             *
             * **`price_list.*` stops here, and it is the sharpest line the role
             * draws.** K1.5's whole argument is that price visibility is
             * commercial rather than operational. A buyer names what the
             * kitchen *pays*; what it *charges* is somebody else's, and a role
             * holding both sides could reconstruct the margin on every dish
             * from the purchase ledger — which is the K1.3 cost split quietly
             * undone from the other direction. `recipe.view_costs_organisation`
             * is absent for the neighbouring reason: that is a *dish's* cost,
             * and a buyer costs a crate.
             *
             * No `order.*` and no `membership.*`. The buy list is derived from
             * demand, so a buyer reads the shortage rather than the customers
             * behind it, and has no business reading the staff list.
             */
            'procurement_manager' => [
                'name_en' => 'Storekeeper or buyer',
                'name_ar' => 'أمين المخزن أو المشتري',
                'description_en' => 'Keeps the stock, receives deliveries and orders from suppliers.',
                'description_ar' => 'يحفظ المخزون ويستلم البضائع ويطلب من الموردين.',
                'permissions' => [
                    'organisation.view_current',

                    // `branch.view_current` rather than the desk agent's
                    // silence, because a goods receipt is posted at a branch
                    // and an order is raised for one.
                    'branch.view_current',

                    'catalogue.view_organisation',

                    // The recipe book, where the meal, sauce, dressing and
                    // frozen-meal lists went. A formulation, never its cost.
                    'recipe.view_organisation',

                    'inventory.view_organisation',
                    'inventory.manage_organisation',
                    'inventory.view_costs_organisation',
                    'inventory.order_supplies_organisation',
                ],
            ],

            /**
             * The mirror image of `kitchen_staff`, and the only role on the
             * platform that is almost entirely reads.
             *
             * Every code below is a read but one, and the exception is named
             * rather than inherited: `recipe.view_costs_organisation` gates the
             * read *and* the write of line unit costs by design (K1.3 —
             * "writing a unit cost blind is how a decimal point moves three
             * places"). Finance is who knows what a thing cost, so this is the
             * one surface where this role authors, exactly as K1.5 lets the
             * commercial manager author a tariff.
             *
             * `price_list.view_organisation` without its partner. Revenue is
             * prices, and a finance manager who cannot see the tariff cannot
             * reconcile a total; but deciding a price is the commercial
             * manager's, and K1.5 split the pair for precisely this reason.
             * `recipe.view_organisation` is the price of the cost — a technical
             * sheet is unreachable without it, which is why
             * `commercial_manager` holds it too — and reading the formulation
             * is not deciding it, so `recipe.manage_organisation` and every
             * publish code stay absent.
             *
             * `audit.view_organisation` is the one code no other operating role
             * holds, and it opens the Activity page: a finance function that
             * cannot read who changed what is not a finance function.
             *
             * **`order.manage_organisation` stops here, and it costs something
             * real.** Granting it would let finance cancel somebody's dinner,
             * which is the line C1 draws for `commercial_manager` and for the
             * same reason: whether tonight's order gets cooked is an
             * operational call belonging to whoever is standing in the kitchen.
             * The price of holding the line is that `/kitchen/order-desk/
             * cash-report` is gated on the manage code, so this role cannot see
             * it. That is recorded rather than worked around: finance reads the
             * ledger, not the till, and re-gating that screen on a code about
             * money rather than about moving orders is its own decision.
             *
             * No `membership.*`, no `role.*`, no `user.manage_organisation`.
             * Money is not access.
             */
            'finance_manager' => [
                'name_en' => 'Finance',
                'name_ar' => 'المالية',
                'description_en' => 'Reads every number: costs, prices, orders and stock. Changes none of them except recipe unit costs.',
                'description_ar' => 'يطّلع على كل الأرقام: التكاليف والأسعار والطلبات والمخزون. ولا يغيّر منها إلا تكاليف وحدات الوصفات.',
                'permissions' => [
                    'organisation.view_current',
                    'branch.view_current',

                    'catalogue.view_organisation',
                    'recipe.view_organisation',
                    'recipe.view_costs_organisation',
                    'price_list.view_organisation',

                    'order.view_organisation',
                    'subscription.view_organisation',
                    'b2b_quotation.view_organisation',

                    'inventory.view_organisation',
                    'inventory.view_costs_organisation',
                    'inventory.approve_payables_organisation',

                    'audit.view_organisation',
                ],
            ],

            // ── The order desk (C2) ──────────────────────────────────────
            //
            // The ninth template role, and the first one that describes a
            // *shift* rather than a discipline. The eight above are answers to
            // "what is this person responsible for"; this one is an answer to
            // "who is standing at the counter between eleven and three".
            //
            // A desk agent works one screen all day. The queue tells them what
            // is still open and in what order it has to go out, and they read
            // the caller's name and number off it because the job is largely
            // telephones: ringing somebody about tonight's delivery, taking a
            // repeat order from a regular, opening an account for a cold caller
            // who has never used the platform and has no way to open one
            // themselves. Then they sell — a walk-in at the counter, a phone
            // order for collection, a delivery to an address they have just
            // written down — and they confirm and close out what they sold,
            // because a desk that could take an order but not tell the kitchen
            // to cook it would need somebody standing behind it all afternoon.
            //
            // **What they deliberately cannot do is decide what the kitchen
            // sells or what it charges.** No `catalogue.manage_organisation`,
            // no `catalogue.publish_organisation`, no `price_list.*`, no
            // `plan.*`, no `recipe.*`. An agent sells the range at the tariff,
            // and the codes that would let them change either are the ones
            // that would turn a busy counter into an unpriced one.
            //
            // `catalogue.view_organisation` **is** here, and it was missing
            // when the role was first written. The sale wizard's item picker
            // reads the kitchen's own catalogue to find out what there is to
            // sell; without the view code that screen is a 403 and the role is
            // a counter agent who cannot see the menu. The pair splits exactly
            // where every other role in this table splits it — reading the
            // range is not deciding it — and this is the same line
            // `kitchen_staff` sits on, who read the catalogue and change
            // nothing.
            //
            // `inventory.view_organisation` and **not**
            // `inventory.view_costs_organisation`: an agent needs to know
            // whether there are eight portions of the soup left before promising
            // the ninth, which is a quantity on a shelf. What that soup cost the
            // kitchen is the commercial side's, exactly as it is for
            // `kitchen_staff` — the whole point of INV1's cost split is that
            // somebody can count the shelf without ever seeing it in money, and
            // a desk agent counts more than most.
            //
            // `subscription.view_organisation` is here for a smaller reason and
            // a real one: a subscriber ringing to ask when Thursday's box
            // arrives is the commonest call a desk takes, and an agent who
            // cannot see the forward schedule can only say they will find out.
            'order_desk_agent' => [
                'name_en' => 'Cashier',
                'name_ar' => 'أمين الصندوق',
                'description_en' => 'Works the counter and the phone: takes orders and cash, opens customer accounts.',
                'description_ar' => 'يعمل على الكاونتر والهاتف: يأخذ الطلبات والنقد ويفتح حسابات الزبائن.',
                'permissions' => [
                    'catalogue.view_organisation',
                    'order.view_organisation',
                    'order.manage_organisation',
                    'order.create_on_behalf_organisation',
                    'customer.create_on_behalf_organisation',
                    'order.view_customer_contact_organisation',
                    'subscription.view_organisation',
                    'inventory.view_organisation',
                    'order.settle_cash_organisation',
                ],
            ],

            // ── Own drivers (P1 Wave A) ──────────────────────────────────
            //
            // The driver's run sheet narrows by `driver_user_id`, so holding a run is
            // what opens it and this role grants no order code at all. Its one code
            // of its own is the unassigned pool. Anybody active can still be handed
            // a delivery.
            'kitchen_driver' => [
                'name_en' => 'Driver',
                'name_ar' => 'السائق',
                'description_en' => 'Delivers the orders given to them and records the outcome. Sees nothing else.',
                'description_ar' => 'يوصل الطلبات المسندة إليه ويسجّل النتيجة. ولا يرى شيئاً آخر.',
                'permissions' => array_merge([
                    'organisation.view_current',
                    'delivery.take_unassigned_organisation',
                ], $ownScope),
            ],
        ];
    }

    /**
     * Whether an organisation's role row is a retired template's copy that
     * nobody uses, and so drops out of the role list. Hidden, never deleted: a
     * copy somebody holds, or one an administrator made or changed, stays.
     */
    public static function isHiddenRole(string $code, ?string $createdBy, ?string $updatedBy, int $holders): bool
    {
        return $holders === 0
            && $createdBy === null
            && $updatedBy === null
            && in_array($code, self::RETIRED_TEMPLATE_CODES, true);
    }
}
