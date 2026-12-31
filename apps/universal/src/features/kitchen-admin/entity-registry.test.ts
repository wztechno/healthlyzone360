import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { makeAccessState } from '@healthy360/testing';

import {
    ENTITY_FAMILIES,
    ENTITY_GROUPS,
    PAGE_EXTRAS,
    canOpenKitchen,
    canOpenPath,
    familiesInGroup,
    pageAccess,
    permittedFamilies,
} from './entity-registry.ts';

/*
 * The file three consumers treat as the single source of truth — the hub grid, the rail and every
 * screen's `<Gate>` — and until AA1 it had no test of its own.
 *
 * The last block is the one worth having. It walks `app/kitchen/**` and asserts that every route on
 * disk is a family `href`, a path nested under one, or a declared `PAGE_EXTRAS` row. That is what
 * stops a new screen arriving with a permission gate and no registry entry: a page nobody can find
 * from the rail, and — now — a page the role editor cannot offer.
 */

const KITCHEN_ROUTES = join(__dirname, '..', '..', '..', 'app', 'kitchen');

/** Every route path under `app/kitchen`, as expo-router would address it. */
function routePaths(directory: string = KITCHEN_ROUTES, prefix = '/kitchen'): readonly string[] {
    const paths: string[] = [];

    for (const entry of readdirSync(directory).sort()) {
        const full = join(directory, entry);

        if (statSync(full).isDirectory()) {
            paths.push(...routePaths(full, `${prefix}/${entry}`));
            continue;
        }

        if (!entry.endsWith('.tsx')) continue;
        // `_layout` is chrome, not a destination.
        if (entry.startsWith('_')) continue;
        // Nor is a redirect. A route that only forwards somewhere else has no gate, no registry
        // family and nothing to permit — it exists so an old bookmark still lands. Counting it as
        // a page would demand a card for a path nobody should arrive at twice.
        if (isRedirectOnly(full)) continue;

        const name = entry.replace(/\.tsx$/, '');
        paths.push(name === 'index' ? prefix : `${prefix}/${name}`);
    }

    return paths;
}

/** Every page file under `app/kitchen`, layouts aside. */
function routeFiles(directory: string = KITCHEN_ROUTES): readonly string[] {
    return readdirSync(directory).flatMap((entry) => {
        const full = join(directory, entry);
        if (statSync(full).isDirectory()) return routeFiles(full);
        return entry.endsWith('.tsx') && !entry.startsWith('_') ? [full] : [];
    });
}

/** A route file whose whole body is `<Redirect />` — see the walk above. */
function isRedirectOnly(file: string): boolean {
    const source = readFileSync(file, 'utf8');

    return source.includes('<Redirect ') && !source.includes('kitchenScreen(');
}

describe('the permission vocabulary', () => {
    it('gates every family on an organisation-scoped code', () => {
        // The registry is split so no organisation role can hold a platform code. A family gated on
        // one would be a card nobody in a kitchen could ever see.
        for (const family of ENTITY_FAMILIES) {
            expect(family.permission).toMatch(/_(current|organisation|own)$/);
            if (family.managePermission !== null) {
                expect(family.managePermission).toMatch(/_(current|organisation|own)$/);
            }
        }
    });

    it('gates every extra on an organisation-scoped code', () => {
        for (const extra of PAGE_EXTRAS) {
            expect(extra.permission).toMatch(/_(current|organisation|own)$/);
        }
    });

    it('keys every family and extra uniquely', () => {
        const familyKeys = ENTITY_FAMILIES.map((family) => family.key);
        const extraKeys = PAGE_EXTRAS.map((extra) => extra.key);

        expect(new Set(familyKeys).size).toBe(familyKeys.length);
        expect(new Set(extraKeys).size).toBe(extraKeys.length);
    });

    it('draws every extra under a family that exists', () => {
        const keys = new Set(ENTITY_FAMILIES.map((family) => family.key));

        for (const extra of PAGE_EXTRAS) {
            expect(keys.has(extra.familyKey)).toBe(true);
        }
    });

    it('puts every family in a declared group, and leaves no group empty', () => {
        for (const family of ENTITY_FAMILIES) {
            expect(ENTITY_GROUPS).toContain(family.group);
        }
        for (const group of ENTITY_GROUPS) {
            expect(familiesInGroup(group).length).toBeGreaterThan(0);
        }
    });

    it('names i18n keys rather than literals', () => {
        for (const family of ENTITY_FAMILIES) {
            expect(family.nameKey).toMatch(/^[a-zA-Z]+:/);
            expect(family.descriptionKey).toMatch(/^[a-zA-Z]+:/);
        }
        for (const extra of PAGE_EXTRAS) {
            expect(extra.nameKey).toMatch(/^[a-zA-Z]+:/);
        }
    });
});

describe('the workspace gate', () => {
    const holding = (...permissions: string[]) => makeAccessState({ permissions });

    it('refuses somebody holding one code of a page that needs three', () => {
        expect(canOpenKitchen(holding('price_list.view_organisation'))).toBe(false);
        expect(
            canOpenKitchen(holding('price_list.view_organisation', 'catalogue.view_organisation')),
        ).toBe(true);
    });

    it('opens for a role that holds only the sale wizard, which is under no family', () => {
        expect(canOpenKitchen(holding('order.create_on_behalf_organisation'))).toBe(true);
    });

    it('lets a role holding only settle-cash into the workspace', () => {
        // Ruling 2: the Cash family carries the manage code, so this code reaches the hub only
        // through its extra row.
        expect(canOpenKitchen(holding('order.settle_cash_organisation'))).toBe(true);
        expect(
            canOpenPath(holding('order.settle_cash_organisation'), '/kitchen/order-desk/cash'),
        ).toBe(true);
    });

    it('lets an access administrator into a workspace rather than a forbidden page', () => {
        // What `canOpenKitchen`'s own docblock promises, and what the AA1 families are the
        // first to make testable: holding *one* of these opens the hub, and the grid then shows
        // exactly the cards that code reaches.
        const state = makeAccessState({ permissions: ['role.view_organisation'] });

        expect(canOpenKitchen(state)).toBe(true);
        expect(permittedFamilies(state).map((family) => family.key)).toEqual(['roles']);
    });

    it('shows nothing at all to somebody holding none of them', () => {
        expect(permittedFamilies(makeAccessState({ permissions: ['profile.view_own'] }))).toEqual(
            [],
        );
    });
});

describe('an address', () => {
    const holding = (...permissions: string[]) => makeAccessState({ permissions });

    it('opens a record for a reader and its new form only for an editor', () => {
        const reader = holding('inventory.view_organisation');
        const editor = holding('inventory.view_organisation', 'inventory.manage_organisation');

        expect(canOpenPath(reader, '/kitchen/suppliers/abc')).toBe(true);
        expect(canOpenPath(reader, '/kitchen/suppliers/new')).toBe(false);
        expect(canOpenPath(editor, '/kitchen/suppliers/new')).toBe(true);
    });

    it('asks the invite codes, not the update one, for a new member of staff', () => {
        expect(canOpenPath(holding('membership.invite_organisation'), '/kitchen/team/new')).toBe(
            true,
        );
        expect(canOpenPath(holding('membership.update_organisation'), '/kitchen/team/new')).toBe(
            false,
        );
    });

    it('refuses the pages whose reads the catalogue code does not cover', () => {
        const cook = holding('catalogue.view_organisation', 'recipe.view_organisation');
        for (const path of [
            '/kitchen/plans',
            '/kitchen/plans/abc',
            '/kitchen/delivery-zones',
            '/kitchen/delivery-windows',
            '/kitchen/branch-operating',
            '/kitchen/review',
            '/kitchen/price-lists/abc',
        ]) {
            expect(canOpenPath(cook, path)).toBe(false);
        }
    });

    it('opens every route on disk for somebody holding every code', () => {
        const everything = holding(
            ...ENTITY_FAMILIES.flatMap((family) => [
                family.permission,
                ...(family.managePermission === null ? [] : [family.managePermission]),
                ...(family.alsoRequires ?? []),
                ...(family.createAnyOf ?? []),
            ]),
            ...PAGE_EXTRAS.map((extra) => extra.permission),
        );
        expect(routePaths().filter((path) => !canOpenPath(everything, path))).toEqual([]);
    });
});

describe('a page a role hides', () => {
    const INVENTORY = 'inventory.view_organisation';
    const person = (...roles: { permissions: string[]; hides?: string[] }[]) => ({
        ...makeAccessState({ permissions: roles.flatMap((role) => role.permissions) }),
        rolePages: roles.map((role) => ({
            permissions: new Set(role.permissions),
            hiddenPages: new Set(role.hides ?? []),
        })),
    });
    const opens = (state: ReturnType<typeof person>, key: string) =>
        permittedFamilies(state).some((family) => family.key === key);

    it('is gone from the list, its records and its new form, and nothing else is', () => {
        const cook = person({
            permissions: [INVENTORY, 'inventory.manage_organisation'],
            hides: ['suppliers'],
        });

        expect(opens(cook, 'suppliers')).toBe(false);
        for (const path of ['', '/abc', '/new']) {
            expect(canOpenPath(cook, `/kitchen/suppliers${path}`)).toBe(false);
        }
        expect(canOpenPath(cook, '/kitchen/stock')).toBe(true);
        expect(cook.permissions.has(INVENTORY)).toBe(true);
    });

    it('is not brought back by a role that has nothing to do with it', () => {
        const cookWhoDrives = person(
            { permissions: [INVENTORY], hides: ['suppliers'] },
            { permissions: ['delivery.take_unassigned_organisation'] },
        );
        expect(opens(cookWhoDrives, 'suppliers')).toBe(false);
    });

    it('stays while one role both reaches it and shows it', () => {
        expect(
            opens(
                person(
                    { permissions: [INVENTORY], hides: ['suppliers'] },
                    { permissions: [INVENTORY] },
                ),
                'suppliers',
            ),
        ).toBe(true);
        expect(
            opens(
                person(
                    { permissions: [INVENTORY], hides: ['suppliers'] },
                    { permissions: [INVENTORY], hides: ['suppliers', 'stock'] },
                ),
                'suppliers',
            ),
        ).toBe(false);
    });

    it('never opens a page the permissions do not', () => {
        expect(opens(person({ permissions: ['order.view_organisation'] }), 'stock')).toBe(false);
    });

    it('takes the new-member form with the Team page, whoever may invite', () => {
        const state = person({
            permissions: ['membership.view_organisation', 'membership.invite_organisation'],
            hides: ['team'],
        });
        expect(canOpenPath(state, '/kitchen/team/new')).toBe(false);
    });

    it('closes Cash to settle-cash too, and the workspace when nothing is left', () => {
        const state = person({ permissions: ['order.settle_cash_organisation'], hides: ['cash'] });
        const cash = ENTITY_FAMILIES.find((family) => family.key === 'cash')!;

        expect(pageAccess(state, cash)).toBe('none');
        expect(canOpenKitchen(state)).toBe(false);
    });

    it('is stored by a key that may be added to and never renamed', () => {
        // Renaming one silently shows the page again to everybody it was hidden from. If this
        // fails on a rename, write a migration for `roles.hidden_pages` with it.
        expect(ENTITY_FAMILIES.map((family) => family.key).sort()).toEqual([
            'activity',
            'allergen-classes',
            'analytics',
            'batch',
            'branch-operating',
            'cash',
            'complaints',
            'consumption-exceptions',
            'cost-report',
            'customers',
            'delivery-windows',
            'delivery-zones',
            'dish-margins',
            'ingredients',
            'order-requirements',
            'orders',
            'packaging',
            'plans',
            'price-lists',
            'procurement',
            'production',
            'production-batches',
            'products',
            'purchases',
            'qc',
            'quotations',
            'recipes',
            'review',
            'roles',
            'setup',
            'stock',
            'stock-duplicates',
            'storefront',
            'supplier-bills',
            'suppliers',
            'supplyOrders',
            'team',
            'temperatureLogs',
            'wholesale',
        ]);
    });
});

describe('every kitchen route is accounted for', () => {
    it('finds the routes on disk', () => {
        // A guard on the guard: if the walk ever returns nothing, the assertion below would pass
        // vacuously and stop protecting anything.
        expect(routePaths().length).toBeGreaterThan(30);
    });

    it('builds every page with `kitchenScreen`, so none escapes the address guard', () => {
        const unguarded = routeFiles().filter((file) => {
            const source = readFileSync(file, 'utf8');
            return !source.includes('kitchenScreen(') && !source.includes('<Redirect ');
        });
        expect(unguarded).toEqual([]);
    });

    it('maps each one to a family, a path nested under one, or a declared extra', () => {
        const hrefs = ENTITY_FAMILIES.map((family) => family.href);
        const extras = new Set(PAGE_EXTRAS.map((extra) => extra.href));

        const orphans = routePaths().filter((path) => {
            // The hub itself, which is the workspace rather than a family.
            if (path === '/kitchen') return false;
            if (extras.has(path)) return false;
            return !hrefs.some((href) => path === href || path.startsWith(`${href}/`));
        });

        expect(orphans).toEqual([]);
    });

    it('gives every family a route that exists', () => {
        // The other direction, and the one that catches a card linking nowhere. A family is a rail
        // entry and a hub card as well as a gate, so an href with no file behind it is a dead link
        // in the one place a person looks to find a screen.
        const routes = new Set(routePaths());

        expect(ENTITY_FAMILIES.filter((family) => !routes.has(family.href))).toEqual([]);
    });

    it('gives every extra a route that exists', () => {
        const routes = new Set(routePaths());

        expect(PAGE_EXTRAS.filter((extra) => !routes.has(extra.href))).toEqual([]);
    });
});
