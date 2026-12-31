import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
    makeAccessBranch,
    makeAccessOrganisation,
    makeAccessState,
} from '@healthy360/permissions/testing';

import {
    ENTITY_FAMILIES,
    canOpenPath,
    pageAccess,
} from '../features/kitchen-admin/entity-registry.ts';
import { kitchenNavSections } from '../features/kitchen-admin/kitchen-nav.ts';
import { ORGANISATION_OWNER_PERMISSIONS } from '../testing/session-fixtures.ts';
import { availableWorkspaceAreas, isDriverOnly } from './items.ts';

/*
 * The owner's two tables, "Pages by role" and "Tiles by role", against the rules the app really
 * runs. The same file drives `KitchenRolePagesTest.php`, which holds the roles to these permissions
 * and sends the server every read of every page a role is shown. Together they are what stops the
 * menu and the server drifting apart again.
 */
interface RolePages {
    readonly permissions: readonly string[];
    readonly pages: Readonly<Record<string, 'view' | 'manage'>>;
    readonly tiles: readonly string[];
}
const MATRIX = JSON.parse(
    readFileSync(
        join(__dirname, '../../../../packages/permissions/src/testing/kitchen-role-pages.json'),
        'utf8',
    ),
) as { readonly roles: Record<string, RolePages>; readonly reads: Record<string, unknown> };

const at = (permissions: readonly string[], type = 'kitchen') =>
    makeAccessState({
        mode: 'all-dev',
        session: 'authenticated',
        emailVerified: true,
        hasActiveMembership: true,
        organisation: makeAccessOrganisation({ type }),
        branch: makeAccessBranch(),
        permissions,
    });
const tilesOf = (...given: Parameters<typeof availableWorkspaceAreas>) =>
    availableWorkspaceAreas(...given).map((option) => option.area);

describe.each(Object.entries(MATRIX.roles))('%s', (_role, expected) => {
    const state = at(expected.permissions);

    it('is shown exactly its pages, at its level', () => {
        const shown = Object.fromEntries(
            ENTITY_FAMILIES.map(
                (family) => [family.key, pageAccess(state, family)] as const,
            ).filter(([, access]) => access !== 'none'),
        );
        expect(shown).toEqual(expected.pages);
    });

    it('is refused every other page by its address, and its new form unless it may edit', () => {
        for (const family of ENTITY_FAMILIES) {
            const access = expected.pages[family.key];
            expect([family.key, canOpenPath(state, family.href)]).toEqual([
                family.key,
                access !== undefined,
            ]);
            expect([family.key, canOpenPath(state, `${family.href}/some-record`)]).toEqual([
                family.key,
                access !== undefined,
            ]);
            if (family.createAnyOf === undefined) {
                expect([family.key, canOpenPath(state, `${family.href}/new`)]).toEqual([
                    family.key,
                    access === 'manage',
                ]);
            }
        }
    });

    it('has the same pages in the menu', () => {
        const listed = kitchenNavSections(state).flatMap((section) =>
            section.items.map((item) => item.key),
        );
        expect([...listed].sort()).toEqual(Object.keys(expected.pages).sort());
    });

    it('is offered its tiles, and Deliveries besides while it holds one', () => {
        expect(tilesOf(state)).toEqual(expected.tiles);
        expect(tilesOf(state, { hasAssignedDelivery: true })).toContain('driver');
    });
});

describe('the roles the tables do not list', () => {
    it('shows the owner every page, and every tile but Corporate', () => {
        const state = at(ORGANISATION_OWNER_PERMISSIONS);
        expect(ENTITY_FAMILIES.filter((family) => pageAccess(state, family) === 'none')).toEqual(
            [],
        );
        expect(tilesOf(state)).toEqual(['customer', 'kitchen', 'kds', 'driver']);
    });

    it('offers a corporate customer’s owner Corporate, and none of the kitchen’s', () => {
        const state = at(ORGANISATION_OWNER_PERMISSIONS, 'corporate_customer');
        expect(tilesOf(state, { hasAssignedDelivery: true })).toEqual(['customer', 'corporate']);
    });

    it('adds up the roles of somebody who holds two', () => {
        const { kitchen_staff: cook, kitchen_driver: driver } = MATRIX.roles;
        const state = at([...cook!.permissions, ...driver!.permissions]);

        expect(tilesOf(state)).toEqual(['customer', 'kitchen', 'kds', 'driver']);
        expect(isDriverOnly(state)).toBe(false);
    });

    it('keeps the kitchen for a driver role a kitchen gave a page to', () => {
        const state = at([
            ...MATRIX.roles.kitchen_driver!.permissions,
            'inventory.view_organisation',
        ]);
        expect(tilesOf(state)).toEqual(['customer', 'kitchen', 'driver']);
    });
});

it('has the server reads of every page', () => {
    expect(Object.keys(MATRIX.reads).sort()).toEqual(ENTITY_FAMILIES.map((f) => f.key).sort());
});
