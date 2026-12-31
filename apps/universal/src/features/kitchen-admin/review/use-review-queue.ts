import type { UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useReviewQueueQuery } from '../../../data/kitchen-admin-hooks.ts';
import type { ReviewQueueSources } from '../../../data/kitchen-admin-hooks.ts';
import { useCanOpen } from '../kitchen-page-guard.tsx';
import { buildReviewQueue } from '../review-queue.ts';
import type { ReviewQueue } from '../review-queue.ts';

/**
 * The review queue as this reader has it: the page, the Overview's card and the menu's badge all
 * read it here, so they count the same records. `null` until the lists have answered.
 */
export function useReviewQueue(enabled = true): {
    readonly sources: UseQueryResult<ReviewQueueSources>;
    readonly queue: ReviewQueue | null;
} {
    const sources = useReviewQueueQuery(enabled);
    const canOpen = useCanOpen();
    const { data } = sources;
    const queue = useMemo(
        () => (data === undefined ? null : buildReviewQueue(data, canOpen)),
        [data, canOpen],
    );
    return { sources, queue };
}
