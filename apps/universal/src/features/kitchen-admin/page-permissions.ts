import {
    ENTITY_FAMILIES,
    ENTITY_GROUPS,
    PAGE_EXTRAS,
    extrasForFamily,
    familiesInGroup,
    familyAccess,
} from './entity-registry.ts';
import type { EntityFamily, EntityGroup, PageExtra } from './entity-registry.ts';

/**
 * Turning a role's permission codes into a grid of pages, and back.
 *
 * The role editor's Pages tab exists because an administrator thinks in screens and the server
 * thinks in codes. This module is the whole of the translation, kept pure so it is table-testable
 * without rendering anything — the same reason `kitchen-nav.ts` is a pure function of an
 * `AccessState`.
 *
 * ## Two things make a page: its codes, and whether the role hides it
 *
 * `catalogue.view_organisation` is the `permission` of several families, so on codes alone
 * Ingredients → None would close Resale and Packaging too. A role therefore also carries the pages
 * it hides ({@link RoleAccess}), and {@link setPage} moves one row by itself: it hides the page
 * while another shown page still reads the code, and removes the code with the last page using it.
 *
 * Hiding covers the screen and not the data, which the row says. And it covers *opening* a page
 * only. Edit is one code across several pages and the server cannot tell them apart, so those rows
 * still move together and each says which others it takes along.
 *
 * The grid is **recomputed after every change** rather than holding per-row state, so the tab can
 * never show a combination the role does not actually produce.
 *
 * ## The invariant that makes Pages and Advanced safe to mix
 *
 * ```
 * saved = existing − (every code any row or sub-row names) + (the codes the rows now select)
 * ```
 *
 * Pages owns exactly the codes the registry names and **never removes one it cannot express**. The
 * twenty-odd codes no page names — the publish codes, the own-scope six — survive a save made entirely on this tab. {@link unmappedCodes} is what the
 * editor renders in its "not on any page" band so that they are visible rather than merely
 * preserved.
 */

/* ── levels ───────────────────────────────────────────────────────────────────────────────────── */

export const PAGE_LEVELS = ['none', 'view', 'manage'] as const;
export type PageLevel = (typeof PAGE_LEVELS)[number];

/**
 * Which levels a family can actually be set to.
 *
 * Three degenerate shapes, all read from the registry rather than listed by hand:
 *
 *  * `managePermission === null` — nine families nobody can write from this workspace. None / View.
 *  * `permission === managePermission` — the supply-order book, where the registry is explicit that
 *    there is no view-only reading: the code that opens it is the code that writes it. None /
 *    Manage, and the middle option would be a lie.
 *  * everything else — the full three.
 */
export function levelsFor(family: EntityFamily): readonly PageLevel[] {
    if (family.managePermission === null) return ['none', 'view'];
    if (family.managePermission === family.permission) return ['none', 'manage'];
    return PAGE_LEVELS;
}

/** The level a code set puts a family at — the same answer the menu and the address guard get. */
export function pageLevelFor(family: EntityFamily, codes: ReadonlySet<string>): PageLevel {
    return familyAccess(codes, family);
}

/** Whether a sub-row's code is present. Sub-rows are a checkbox, not a level. */
export function extraEnabled(extra: PageExtra, codes: ReadonlySet<string>): boolean {
    return codes.has(extra.permission);
}

/* ── a role's access ──────────────────────────────────────────────────────────────────────────── */

/** What the editor holds for a role: its codes, and the pages it does not show. */
export interface RoleAccess {
    readonly codes: ReadonlySet<string>;
    readonly hiddenPages: ReadonlySet<string>;
}

/** The level a page is really at for this role: its codes', unless the role hides it. */
export function shownLevel(family: EntityFamily, access: RoleAccess): PageLevel {
    return access.hiddenPages.has(family.key) ? 'none' : pageLevelFor(family, access.codes);
}

/* ── the rows ─────────────────────────────────────────────────────────────────────────────────── */

export interface PageRow {
    readonly family: EntityFamily;
    readonly level: PageLevel;
    readonly levels: readonly PageLevel[];
    /**
     * Shown pages whose Edit is the same code as this one's, so ticking or clearing Edit here moves
     * them too. Empty where this page is not shown.
     */
    readonly sharesEditWith: readonly EntityFamily[];
    /** Shown pages that still read what this hidden page reads. Empty where it is not hidden. */
    readonly dataUsedBy: readonly EntityFamily[];
    readonly extras: readonly { readonly extra: PageExtra; readonly enabled: boolean }[];
}

export interface PageSection {
    readonly group: EntityGroup;
    readonly rows: readonly PageRow[];
}

/** Whether a page reads through this code. */
function readsWith(family: EntityFamily, code: string): boolean {
    return family.permission === code || family.alsoRequires?.includes(code) === true;
}

/** The whole grid, derived from a role's access. Recomputed on every change — see the module docblock. */
export function pageSections(
    access: RoleAccess,
    families: readonly EntityFamily[] = ENTITY_FAMILIES,
    extras: readonly PageExtra[] = PAGE_EXTRAS,
): readonly PageSection[] {
    const sections: PageSection[] = [];
    const shown = families.filter((family) => shownLevel(family, access) !== 'none');

    for (const group of ENTITY_GROUPS) {
        const inGroup = familiesInGroup(group, families);
        if (inGroup.length === 0) continue;

        sections.push({
            group,
            rows: inGroup.map((family) => ({
                family,
                level: shownLevel(family, access),
                levels: levelsFor(family),
                sharesEditWith:
                    shownLevel(family, access) === 'none'
                        ? []
                        : shown.filter(
                              (other) =>
                                  other.key !== family.key &&
                                  family.managePermission !== family.permission &&
                                  (other.managePermission ===
                                      (family.managePermission ?? family.permission) ||
                                      other.permission === family.managePermission),
                          ),
                dataUsedBy:
                    access.hiddenPages.has(family.key) && access.codes.has(family.permission)
                        ? shown.filter((other) => readsWith(other, family.permission))
                        : [],
                extras: extrasForFamily(family.key, extras).map((extra) => ({
                    extra,
                    enabled: extraEnabled(extra, access.codes),
                })),
            })),
        });
    }

    return sections;
}

/* ── writing back ─────────────────────────────────────────────────────────────────────────────── */

/**
 * Every code any row or sub-row can express.
 *
 * The left-hand side of the invariant in the module docblock: these are the codes the Pages tab
 * owns, and the only ones a save from it may remove.
 */
export function codesNamedByPages(
    families: readonly EntityFamily[] = ENTITY_FAMILIES,
    extras: readonly PageExtra[] = PAGE_EXTRAS,
): ReadonlySet<string> {
    const named = new Set<string>();

    for (const family of families) {
        named.add(family.permission);
        if (family.managePermission !== null) named.add(family.managePermission);
    }

    for (const extra of extras) named.add(extra.permission);

    return named;
}

/** The codes a role holds that no page can show. Rendered read-only, and never dropped by a save. */
export function unmappedCodes(
    codes: ReadonlySet<string>,
    families: readonly EntityFamily[] = ENTITY_FAMILIES,
    extras: readonly PageExtra[] = PAGE_EXTRAS,
): readonly string[] {
    const named = codesNamedByPages(families, extras);

    return [...codes].filter((code) => !named.has(code)).sort();
}

/**
 * Set one family to a level, and return the new code set.
 *
 * Manage implies View, because the registry's pairs are cumulative — `catalogue.manage_organisation`
 * without its partner is a state no screen can reach. Setting None
 * removes both, unless another page still edits with the second.
 *
 * What it does **not** do is reason about the siblings. Removing `catalogue.view_organisation` takes
 * it away from every family that names it, which is exactly what the server would do, and
 * {@link pageSections} recomputed afterwards is what shows the person that it happened.
 */
export function applyPageLevel(
    codes: ReadonlySet<string>,
    family: EntityFamily,
    level: PageLevel,
): ReadonlySet<string> {
    const next = new Set(codes);

    if (level === 'none') {
        next.delete(family.permission);
        // Plans is edited with the catalogue's code but opened with its own, so None there must not
        // take Edit away from Ingredients. A code goes with the last page that is edited by it.
        const manage = family.managePermission;
        const stillEdits = ENTITY_FAMILIES.some(
            (other) =>
                other.managePermission === manage &&
                other.permission !== manage &&
                familyAccess(next, other) === 'manage',
        );
        if (manage !== null && !stillEdits) next.delete(manage);
        return next;
    }

    next.add(family.permission);
    // A page that reads through several codes needs them all, or the level just picked would not
    // open it. None leaves them: they are other pages' codes.
    for (const code of family.alsoRequires ?? []) next.add(code);

    if (family.managePermission !== null) {
        if (level === 'manage') next.add(family.managePermission);
        else next.delete(family.managePermission);
    }

    return next;
}

/** Turn a sub-row on or off. */
export function applyExtra(
    codes: ReadonlySet<string>,
    extra: PageExtra,
    enabled: boolean,
): ReadonlySet<string> {
    const next = new Set(codes);

    if (enabled) next.add(extra.permission);
    else next.delete(extra.permission);

    return next;
}

/**
 * Set one page to a level and leave every other page where it was, shown or not.
 *
 * None hides the page while another shown page needs its code, and takes each code out with the
 * last shown page using it. View and Edit show it, and hide whatever the added codes would have
 * opened beside it, so asking for Stock gives Stock and not the eight pages on the same code.
 */
export function setPage(access: RoleAccess, family: EntityFamily, level: PageLevel): RoleAccess {
    const others = ENTITY_FAMILIES.filter((other) => other.key !== family.key);

    if (level === 'none') {
        const shown = others.filter((other) => shownLevel(other, access) !== 'none');
        const codes = new Set(access.codes);
        for (const code of [family.permission, family.managePermission]) {
            if (code === null) continue;
            const used = shown.some(
                (other) => readsWith(other, code) || other.managePermission === code,
            );
            if (!used) codes.delete(code);
        }
        // Settle-cash opens the Cash page by itself, so None there has to take it as well.
        for (const extra of PAGE_EXTRAS) {
            if (extra.href === family.href) codes.delete(extra.permission);
        }
        // Only where a code is left to open it: with none, there is nothing to hide.
        const hiddenPages = new Set([...access.hiddenPages, family.key]);
        return { codes, hiddenPages: new Set(toSavedPages({ codes, hiddenPages })) };
    }

    const codes = applyPageLevel(access.codes, family, level);
    const hiddenPages = new Set(access.hiddenPages);
    hiddenPages.delete(family.key);
    for (const other of others) {
        if (pageLevelFor(other, access.codes) === 'none' && pageLevelFor(other, codes) !== 'none') {
            hiddenPages.add(other.key);
        }
    }
    return { codes, hiddenPages };
}

/** Turn an extra on or off. One that lives on a page's own address shows that page with it. */
export function setExtra(access: RoleAccess, extra: PageExtra, enabled: boolean): RoleAccess {
    const page = ENTITY_FAMILIES.find((family) => family.href === extra.href);
    const hiddenPages = new Set(access.hiddenPages);
    if (enabled && page !== undefined) hiddenPages.delete(page.key);
    return { codes: applyExtra(access.codes, extra, enabled), hiddenPages };
}

/**
 * The hidden pages worth saving: the ones this role's codes would otherwise open. A page it cannot
 * open anyway needs no switch, and leaving one behind would keep the page shut after somebody
 * grants its code on purpose. A key this build does not know is kept.
 */
export function toSavedPages(access: RoleAccess): readonly string[] {
    return [...access.hiddenPages]
        .filter((key) => {
            const family = ENTITY_FAMILIES.find((candidate) => candidate.key === key);
            return family === undefined || pageLevelFor(family, access.codes) !== 'none';
        })
        .sort();
}

/** The order a grant list is saved in, so two saves that changed nothing produce the same array. */
export function toSavedCodes(codes: ReadonlySet<string>): readonly string[] {
    return [...codes].sort();
}
