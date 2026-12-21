import { PlanVariantId, SubscriptionPlanId } from '@healthy360/domain-types';
import { describe, expect, it } from 'vitest';

import type { SubscriptionConfiguration, SubscriptionQuote } from '../contracts/commerce.ts';
import { previewFromQuote } from './subscription-repository.ts';

/**
 * The plan preview from the quote's own figures (TVA slice 3): the quote's `total` is after the
 * duration discount and **before** TVA, so the discount line is still `gross − total`, the TVA
 * line follows it with the quote's rate, and the grand total and the weekly figure add the TVA.
 */
const configuration: SubscriptionConfiguration = {
    planId: SubscriptionPlanId.unsafe('plan-1'),
    variantId: PlanVariantId.unsafe('variant-1'),
    duration: '20d' as SubscriptionConfiguration['duration'],
    startDate: '2026-12-28',
    deliveryWeekdays: [1, 3, 5],
    slotCode: 'midday',
    address: {
        label: 'Home',
        line1: 'Hamra Street',
        line2: null,
        area: 'Hamra',
        city: 'Beirut',
        countryCode: 'LB',
        instructions: null,
    },
    days: [],
};

function quote(overrides: Partial<SubscriptionQuote> = {}): SubscriptionQuote {
    return {
        planId: configuration.planId,
        variantId: configuration.variantId,
        duration: configuration.duration,
        available: true,
        availableWeekdays: [1, 2, 3, 4, 5, 6, 7],
        days: 20,
        listPrice: { amount: 2000, currency: 'USD' },
        discountPercent: 10,
        perDayPrice: { amount: 1800, currency: 'USD' },
        total: { amount: 36000, currency: 'USD' },
        perDayTva: { amount: 198, currency: 'USD' },
        tva: { amount: 3960, currency: 'USD' },
        tvaRatePercent: '11.00',
        allowsFreeSelection: true,
        changeCutoffHours: 24,
        earliestStartDate: '2026-12-28',
        refusals: [],
        ...overrides,
    };
}

describe('previewFromQuote', () => {
    it('takes the discount before TVA, then adds the TVA with its rate', () => {
        const preview = previewFromQuote(configuration, quote());

        expect(preview.lines.map((line) => [line.code, line.amount.amount])).toEqual([
            ['gross', 40000],
            // 40 000 listed less the 36 000 quoted: the TVA never reads as a negative discount.
            ['discount', -4000],
            ['tva', 3960],
        ]);
        expect(preview.lines[2]?.ratePercent).toBe('11.00');
        expect(preview.total).toEqual({ amount: 39960, currency: 'USD' });
        // (1 800 + 198) a day × three weekdays.
        expect(preview.weeklyPrice).toEqual({ amount: 5994, currency: 'USD' });
        expect(preview.perDayPrice).toEqual({ amount: 1800, currency: 'USD' });
    });

    it('reads exactly as before when the plan carries no TVA', () => {
        const preview = previewFromQuote(
            configuration,
            quote({
                perDayTva: { amount: 0, currency: 'USD' },
                tva: { amount: 0, currency: 'USD' },
                tvaRatePercent: '0.00',
            }),
        );

        expect(preview.lines.map((line) => line.code)).toEqual(['gross', 'discount']);
        expect(preview.total).toEqual({ amount: 36000, currency: 'USD' });
        expect(preview.weeklyPrice).toEqual({ amount: 5400, currency: 'USD' });
    });
});
