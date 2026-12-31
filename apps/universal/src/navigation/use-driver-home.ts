import { selectableMemberships } from '../session/machine.ts';
import { useAccessState, useSession } from '../session/session-provider.tsx';
import { isDriverOnly } from './items.ts';

/**
 * Whether Deliveries is this person's home: they only drive, and for one organisation. The
 * workspace page has nothing to offer them, so it sends them to Deliveries and the top bar stops
 * leading back to it. A driver for two kitchens keeps the page, which is where they change kitchen.
 */
export function useDriverHome(): boolean {
    const state = useAccessState();
    const { me } = useSession();
    return isDriverOnly(state) && selectableMemberships(me?.memberships ?? []).length === 1;
}
