import {
    ENTITY_FAMILIES,
    PAGE_EXTRAS,
    extrasForFamily,
    familiesInGroup,
} from './entity-registry.ts';
import type { EntityFamily } from './entity-registry.ts';
import {
    applyExtra,
    applyPageLevel,
    codesNamedByPages,
    levelsFor,
    pageLevelFor,
    pageSections,
    setExtra,
    setPage,
    shownLevel,
    toSavedCodes,
    toSavedPages,
    unmappedCodes,
} from './page-permissions.ts';
import type { PageRow, RoleAccess } from './page-permissions.ts';

/*
 * The Pages tab is a lossless projection over a role's permission codes, and these are the four
 * claims that makes true. The last one is the load-bearing one: a save from this tab must never
 * drop a code no page can show, because a role edited on Pages would otherwise silently lose its
 * publish rights.
 */

function family(key: string): EntityFamily {
    const found = ENTITY_FAMILIES.find((candidate) => candidate.key === key);
    if (found === undefined) throw new Error(`No family ${key}`);
    return found;
}

const EMPTY: RoleAccess = { codes: new Set(), hiddenPages: new Set() };

/** A role on codes alone, as every role was before a page could be hidden. */
const holding = (...codes: string[]): RoleAccess => ({
    codes: new Set(codes),
    hiddenPages: new Set(),
});

function row(access: RoleAccess, key: string): PageRow {
    const found = pageSections(access)
        .flatMap((section) => section.rows)
        .find((candidate) => candidate.family.key === key);
    if (found === undefined) throw new Error(`No row ${key}`);
    return found;
}

const shownKeys = (access: RoleAccess) =>
    ENTITY_FAMILIES.filter((f) => shownLevel(f, access) !== 'none').map((f) => f.key);

/** What a saved role reopens as. */
const reopened = (access: RoleAccess): RoleAccess => ({
    codes: new Set(toSavedCodes(access.codes)),
    hiddenPages: new Set(toSavedPages(access)),
});

describe('levels a family offers', () => {
    it('offers None and View where nobody can write from this workspace', () => {
        // Nine families have no manage code. A Manage option there would be an offer the backend
        // cannot honour.
        const readOnly = ENTITY_FAMILIES.filter((f) => f.managePermission === null);

        expect(readOnly.length).toBeGreaterThan(0);
        for (const f of readOnly) {
            expect(levelsFor(f)).toEqual(['none', 'view']);
        }
    });

    it('offers None and Manage where the reading code is the writing code', () => {
        // The supply-order book: the registry is explicit that there is no view-only reading of who
        // this kitchen buys from, so a middle option would be a lie.
        expect(levelsFor(family('supplyOrders'))).toEqual(['none', 'manage']);
    });

    it('offers all three where the pair genuinely splits', () => {
        expect(levelsFor(family('ingredients'))).toEqual(['none', 'view', 'manage']);
    });
});

describe('reading a level off a code set', () => {
    it('reads None, View and Manage from the codes the backend would check', () => {
        const ingredients = family('ingredients');

        expect(pageLevelFor(ingredients, new Set())).toBe('none');
        expect(pageLevelFor(ingredients, new Set(['catalogue.view_organisation']))).toBe('view');
        expect(
            pageLevelFor(
                ingredients,
                new Set(['catalogue.view_organisation', 'catalogue.manage_organisation']),
            ),
        ).toBe('manage');
    });

    it('reads Manage from one code where the family has only one', () => {
        expect(
            pageLevelFor(
                family('supplyOrders'),
                new Set(['inventory.order_supplies_organisation']),
            ),
        ).toBe('manage');
    });

    it('reads a level for every family without throwing', () => {
        // The table-driven sweep the registry's shape is meant to make possible.
        const everything = new Set(
            ENTITY_FAMILIES.flatMap((f) =>
                f.managePermission === null ? [f.permission] : [f.permission, f.managePermission],
            ),
        );

        for (const f of ENTITY_FAMILIES) {
            expect(levelsFor(f)).toContain(pageLevelFor(f, everything));
            expect(pageLevelFor(f, new Set())).toBe('none');
        }
    });
});

describe('the grid', () => {
    it('names the shown pages whose Edit is the same code, and only while this one is shown', () => {
        const stock = setPage(
            setPage(EMPTY, family('stock'), 'view'),
            family('suppliers'),
            'manage',
        );

        expect(row(stock, 'suppliers').sharesEditWith.map((page) => page.key)).toEqual(['stock']);
        expect(row(stock, 'stock').sharesEditWith.map((page) => page.key)).toEqual(['suppliers']);
        expect(row(stock, 'qc').sharesEditWith).toEqual([]);
        // Cash opens with the code that edits Orders, so each names the other.
        const desk = setPage(setPage(EMPTY, family('orders'), 'manage'), family('cash'), 'view');
        expect(row(desk, 'orders').sharesEditWith.map((page) => page.key)).toEqual(['cash']);
        expect(row(desk, 'cash').sharesEditWith.map((page) => page.key)).toEqual(['orders']);
    });

    it('covers every family exactly once, in group order', () => {
        const rows = pageSections(EMPTY).flatMap((section) => section.rows);

        expect(rows).toHaveLength(ENTITY_FAMILIES.length);
        expect(rows.map((row) => row.family.key).sort()).toEqual(
            ENTITY_FAMILIES.map((f) => f.key).sort(),
        );
    });

    it('draws every extra under the family that owns it', () => {
        const rows = pageSections(EMPTY).flatMap((section) => section.rows);

        for (const extra of PAGE_EXTRAS) {
            const parent = rows.find((row) => row.family.key === extra.familyKey);
            expect(parent).toBeDefined();
            expect(parent?.extras.map((entry) => entry.extra.key)).toContain(extra.key);
        }
    });

    it('draws the access group last', () => {
        // Not decoration: the group order is "how immediate is this", and nobody is waiting on
        // access administration.
        const sections = pageSections(EMPTY);

        expect(sections.at(-1)?.group).toBe('access');
        expect(familiesInGroup('access').map((f) => f.key)).toEqual(['team', 'roles', 'customers']);
    });
});

describe('writing back', () => {
    it('makes Manage imply View', () => {
        // The registry's pairs are cumulative: a manage code without its partner is a state no
        // screen reaches and no backend role holds.
        const next = applyPageLevel(new Set(), family('ingredients'), 'manage');

        expect(next.has('catalogue.view_organisation')).toBe(true);
        expect(next.has('catalogue.manage_organisation')).toBe(true);
    });

    it('drops the manage code when a row falls back to View', () => {
        const manage = applyPageLevel(new Set(), family('ingredients'), 'manage');
        const view = applyPageLevel(manage, family('ingredients'), 'view');

        expect(view.has('catalogue.view_organisation')).toBe(true);
        expect(view.has('catalogue.manage_organisation')).toBe(false);
    });

    it('drops both when a row falls to None', () => {
        const manage = applyPageLevel(new Set(), family('ingredients'), 'manage');
        const none = applyPageLevel(manage, family('ingredients'), 'none');

        expect(none.has('catalogue.view_organisation')).toBe(false);
        expect(none.has('catalogue.manage_organisation')).toBe(false);
    });

    it('round-trips every family through every level it offers', () => {
        for (const f of ENTITY_FAMILIES) {
            for (const level of levelsFor(f)) {
                expect(pageLevelFor(f, applyPageLevel(new Set(), f, level))).toBe(level);
            }
        }
    });

    it('adds every code a page reads through, so the level picked is a page that opens', () => {
        const next = applyPageLevel(new Set(), family('review'), 'view');

        expect([...next].sort()).toEqual([
            'catalogue.view_organisation',
            'price_list.view_organisation',
            'recipe.view_organisation',
        ]);
        expect(pageLevelFor(family('review'), new Set(['price_list.view_organisation']))).toBe(
            'none',
        );
    });

    it('reads a commercial manager as a reader of plans, not an editor', () => {
        const commercial = new Set([
            'plan.manage_organisation',
            'catalogue.view_organisation',
            'price_list.view_organisation',
        ]);
        expect(pageLevelFor(family('plans'), commercial)).toBe('view');
        expect(
            pageLevelFor(
                family('plans'),
                new Set([...commercial, 'catalogue.manage_organisation']),
            ),
        ).toBe('manage');
    });

    it('leaves Ingredients editable when Plans falls to None', () => {
        const manager = applyPageLevel(
            applyPageLevel(new Set(), family('ingredients'), 'manage'),
            family('plans'),
            'manage',
        );
        const next = applyPageLevel(manager, family('plans'), 'none');

        expect(pageLevelFor(family('plans'), next)).toBe('none');
        expect(pageLevelFor(family('ingredients'), next)).toBe('manage');
    });

    it('toggles an extra without touching its parent', () => {
        const extra = extrasForFamily('orders')[0];
        expect(extra).toBeDefined();

        const on = applyExtra(new Set(['order.view_organisation']), extra!, true);
        expect(on.has(extra!.permission)).toBe(true);
        expect(on.has('order.view_organisation')).toBe(true);

        const off = applyExtra(on, extra!, false);
        expect(off.has(extra!.permission)).toBe(false);
        expect(off.has('order.view_organisation')).toBe(true);
    });
});

describe('moving one page', () => {
    it('hides one page of nine and leaves the code and the other eight', () => {
        const before = holding('inventory.view_organisation');
        const after = setPage(before, family('suppliers'), 'none');

        expect(shownKeys(after)).toEqual(shownKeys(before).filter((key) => key !== 'suppliers'));
        expect(after.codes).toEqual(before.codes);
        expect(toSavedPages(after)).toEqual(['suppliers']);
        expect(row(after, 'suppliers').dataUsedBy.map((page) => page.key)).toContain('stock');
        expect(row(after, 'stock').dataUsedBy).toEqual([]);
    });

    it('takes the code out with the last page using it, and leaves no switch behind', () => {
        let access = holding('inventory.view_organisation', 'inventory.manage_organisation');
        for (const key of shownKeys(access)) access = setPage(access, family(key), 'none');

        expect(toSavedCodes(access.codes)).toEqual([]);
        expect(toSavedPages(access)).toEqual([]);
    });

    it('keeps a code another page only reads through', () => {
        // Plans and Needs review read price lists without being the price list page.
        const access = setPage(EMPTY, family('plans'), 'view');
        const shown = setPage(access, family('price-lists'), 'view');
        const hidden = setPage(shown, family('price-lists'), 'none');

        expect(shownLevel(family('plans'), hidden)).toBe('view');
        expect(shownLevel(family('price-lists'), hidden)).toBe('none');
    });

    it('opens the page asked for and not the others on its code', () => {
        const access = setPage(EMPTY, family('stock'), 'view');

        expect(shownKeys(access)).toEqual(['stock']);
        expect(shownKeys(setPage(access, family('suppliers'), 'view'))).toEqual(
            ENTITY_FAMILIES.map((f) => f.key).filter(
                (key) => key === 'stock' || key === 'suppliers',
            ),
        );
    });

    it('moves no other page between shown and hidden, from any start, and saves what it shows', () => {
        const everything = holding(
            ...ENTITY_FAMILIES.flatMap((f) => [
                f.permission,
                ...(f.managePermission === null ? [] : [f.managePermission]),
            ]),
        );
        for (const start of [EMPTY, everything, holding('inventory.view_organisation')]) {
            for (const f of ENTITY_FAMILIES) {
                for (const level of levelsFor(f)) {
                    const next = setPage(start, f, level);
                    // View takes the edit code away, and Cash and Storefront open with one. It is
                    // the same code on the server, and the row names them under "shared with".
                    const others = (access: RoleAccess) =>
                        shownKeys(access).filter(
                            (key) =>
                                key !== f.key &&
                                !(
                                    level === 'view' &&
                                    family(key).permission === f.managePermission
                                ),
                        );

                    expect([f.key, level, others(next)]).toEqual([f.key, level, others(start)]);
                    expect(shownLevel(f, next)).toBe(level);
                    expect(shownKeys(reopened(next))).toEqual(shownKeys(next));
                    // The server refuses it: nobody can hide the page that shows pages again.
                    expect(toSavedPages(next)).not.toContain('roles');
                }
            }
        }
    });

    it('closes Cash for good, and settle-cash opens it again', () => {
        const settle = extrasForFamily('cash')[0]!;
        const access = holding(
            'order.view_organisation',
            'order.manage_organisation',
            settle.permission,
        );
        const closed = setPage(access, family('cash'), 'none');

        expect(shownLevel(family('cash'), closed)).toBe('none');
        expect(closed.codes.has(settle.permission)).toBe(false);
        expect(shownLevel(family('orders'), closed)).toBe('manage');
        expect(toSavedPages(setExtra(closed, settle, true))).toEqual([]);
    });

    it('keeps the key of a page this build does not know', () => {
        expect(toSavedPages({ codes: new Set(), hiddenPages: new Set(['a-later-page']) })).toEqual([
            'a-later-page',
        ]);
    });
});

describe('the codes no page can show', () => {
    it('never removes one', () => {
        // **The invariant.** A role edited entirely on the Pages tab keeps its publish rights, its
        // own-scope six — none of which any row names. (The customer-contact code used to be one;
        // the customer book now names it, so a None on that row is meant to remove it.)
        const held = new Set([
            'catalogue.view_organisation',
            'recipe.publish_organisation',
            'plan.publish_organisation',
            'profile.update_own',
        ]);

        let next: ReadonlySet<string> = held;
        for (const f of ENTITY_FAMILIES) {
            next = applyPageLevel(next, f, 'none');
        }

        expect(next.has('recipe.publish_organisation')).toBe(true);
        expect(next.has('plan.publish_organisation')).toBe(true);
        expect(next.has('profile.update_own')).toBe(true);
        // And the one a page *does* name is gone, which is the other half of the claim.
        expect(next.has('catalogue.view_organisation')).toBe(false);
    });

    it('lists exactly what the grid could not express', () => {
        const held = new Set([
            'catalogue.view_organisation',
            'recipe.publish_organisation',
            'profile.update_own',
        ]);

        expect(unmappedCodes(held)).toEqual(['profile.update_own', 'recipe.publish_organisation']);
    });

    it('names every registry code and no more', () => {
        const named = codesNamedByPages();

        for (const f of ENTITY_FAMILIES) {
            expect(named.has(f.permission)).toBe(true);
            if (f.managePermission !== null) expect(named.has(f.managePermission)).toBe(true);
        }
        for (const extra of PAGE_EXTRAS) {
            expect(named.has(extra.permission)).toBe(true);
        }
        expect(named.has('recipe.publish_organisation')).toBe(false);
        expect(named.has('role.manage_organisation')).toBe(true);
    });
});

describe('saving', () => {
    it('sorts, so two saves that changed nothing produce the same array', () => {
        expect(toSavedCodes(new Set(['b.view_organisation', 'a.view_organisation']))).toEqual([
            'a.view_organisation',
            'b.view_organisation',
        ]);
    });
});
