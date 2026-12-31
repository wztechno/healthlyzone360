import type { ReactNode } from 'react';

import { Gate } from '../../access/gate.tsx';
import { useAccessState } from '../../session/session-provider.tsx';
import { ORDER_PREPARE_PERMISSION, canOpenDisplay } from '../kitchen-admin/entity-registry.ts';

/**
 * The display's gate, asking what its workspace tile asks (`canOpenDisplay`), so the address opens
 * exactly for whoever is offered it. A refusal names the display's own code.
 */
export function DisplayGate({
    testID,
    children,
}: {
    readonly testID: string;
    readonly children: ReactNode;
}) {
    const allowed = canOpenDisplay(useAccessState());
    return (
        <Gate
            area="kds"
            {...(allowed ? {} : { requirement: { allOf: [ORDER_PREPARE_PERMISSION] } })}
            testID={testID}
        >
            {children}
        </Gate>
    );
}
