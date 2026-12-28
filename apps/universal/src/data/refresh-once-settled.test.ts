import { QueryClient } from '@tanstack/react-query';

import { refreshOnceSettled } from './kitchen-admin-hooks.ts';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('refreshOnceSettled', () => {
    it('reads the lists again once, after the last write of a save', async () => {
        const client = new QueryClient();
        const invalidate = jest.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
        const write = () =>
            client
                .getMutationCache()
                .build(client, {
                    mutationFn: () => pause(80),
                    onSuccess: () => {
                        refreshOnceSettled(client);
                    },
                })
                .execute(undefined);

        await write();
        await write();
        await write();
        expect(invalidate).not.toHaveBeenCalled();

        await pause(150);
        expect(invalidate).toHaveBeenCalledTimes(1);
        client.clear();
    });
});
