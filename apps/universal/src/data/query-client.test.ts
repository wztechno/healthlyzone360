import { ApiError, apiFailure, permissionDeniedFailure } from '@healthy360/api-client';
import type { ApiFailure } from '@healthy360/api-client';

import { createQueryClient } from './query-client.ts';
import { queryKeys } from './query-keys.ts';

/** A role changed while its holder was signed in: the server refuses first, the screen follows. */
describe('a failed read', () => {
    async function sessionIsStaleAfter(failure: ApiFailure) {
        const client = createQueryClient();
        client.setQueryData(queryKeys.me(), {});
        await client
            .fetchQuery({
                queryKey: ['page'],
                retry: false,
                queryFn: async () => {
                    throw new ApiError(failure);
                },
            })
            .catch(() => undefined);
        const stale = client.getQueryState(queryKeys.me())?.isInvalidated;
        client.clear();
        return stale;
    }

    it('asks for the session again when it was refused', async () => {
        await expect(
            sessionIsStaleAfter(
                permissionDeniedFailure('order.view_organisation', 'permission_not_granted'),
            ),
        ).resolves.toBe(true);
    });

    it('leaves the session alone when it failed for another reason', async () => {
        await expect(sessionIsStaleAfter(apiFailure('server'))).resolves.toBe(false);
    });
});
