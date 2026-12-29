import { PACKAGING_CATEGORY_CODE } from '@healthy360/api-client/contracts';
import { isCurrencyCode } from '@healthy360/domain-types';
import type { CurrencyCode } from '@healthy360/domain-types';
import { useMemo } from 'react';

import { useCan } from '../../access/gate.tsx';
import { useIngredientWholeSetQuery } from '../../data/kitchen-admin-hooks.ts';
import { useProcurementReferenceQuery } from '../../data/kitchen-ops-hooks.ts';
import { INVENTORY_VIEW_PERMISSION } from './entity-registry.ts';

/**
 * The currency a price typed on a new ingredient is in: what most of the kitchen's ingredients are
 * priced in, else its default. `null` while neither has answered — a price is then not asked for,
 * because an amount with no currency cannot be saved.
 */
export function useKitchenCurrency(): CurrencyCode | null {
    const catalogue = useIngredientWholeSetQuery({ excludeCategoryCode: PACKAGING_CATEGORY_CODE });
    const reference = useProcurementReferenceQuery(useCan(INVENTORY_VIEW_PERMISSION));
    const standing = reference.data?.defaultCurrencyCode;

    return useMemo(() => {
        const counts = new Map<CurrencyCode, number>();
        for (const { unitPrice } of catalogue.data ?? []) {
            if (unitPrice === null) continue;
            counts.set(unitPrice.currency, (counts.get(unitPrice.currency) ?? 0) + 1);
        }
        const [most] = [...counts].sort((one, other) => other[1] - one[1]);
        return most?.[0] ?? (isCurrencyCode(standing) ? standing : null);
    }, [catalogue.data, standing]);
}
