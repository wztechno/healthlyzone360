import { missingPermissions } from '@healthy360/permissions';
import { usePathname } from 'expo-router';
import { useCallback } from 'react';
import type { ReactNode } from 'react';

import { pathnameOf } from '../../navigation/return-to.ts';
import { ForbiddenScreen } from '../../screens/forbidden-screen.tsx';
import { useAccessState } from '../../session/session-provider.tsx';
import { canOpenPath, familyForPath, pageAccess, pageRequirement } from './entity-registry.ts';

/**
 * The address guard: one check around every page of the kitchen (`kitchenScreen`).
 *
 * It reads the page from the address and asks the registry, the same row the menu reads, so a typed
 * address or an old bookmark opens exactly what the menu offers. It refuses **before** the page
 * mounts, so none of the page's reads are sent. Inside the shell, so the menu stays and the way out
 * is one press.
 *
 * Around the page and not around the layout's `<Slot>`: a layout that does not render its slot has
 * no child route, so the router drops the address back to `/kitchen` and the person lands on the
 * Overview with nothing said.
 *
 * A page with a stricter rule of its own keeps its `<Gate>`; the server decides either way.
 */
export function KitchenPageGuard({ children }: { readonly children: ReactNode }) {
    const pathname = usePathname();
    const state = useAccessState();
    const family = familyForPath(pathname);

    if (family === undefined || canOpenPath(state, pathname)) return <>{children}</>;

    const creating = pathname.endsWith('/new') ? family.managePermission : null;
    return (
        <ForbiddenScreen
            testID="kitchen-page-forbidden"
            reason="permission_missing"
            missing={missingPermissions(state, [
                ...pageRequirement(family.key).allOf,
                ...(creating === null || creating === family.permission ? [] : [creating]),
            ])}
        />
    );
}

/** For a link into another page: whether it would open. Drop the link where it would not. */
export function useCanOpen(): (href: string) => boolean {
    const state = useAccessState();
    return useCallback((href: string) => canOpenPath(state, pathnameOf(href)), [state]);
}

/** For an Edit into another page: whether this person may change anything on it. */
export function useCanEditPage(): (href: string) => boolean {
    const state = useAccessState();
    return useCallback(
        (href: string) => {
            const family = familyForPath(pathnameOf(href));
            return family !== undefined && pageAccess(state, family) === 'manage';
        },
        [state],
    );
}
