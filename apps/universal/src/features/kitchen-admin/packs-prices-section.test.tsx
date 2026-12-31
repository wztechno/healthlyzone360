import { conflictFailure, throwFailure, validationFailure } from '@healthy360/api-client/contracts';
import type {
    IngredientAdmin,
    ItemPack,
    ItemPacks,
    RecipePackCost,
    SetItemPacksRequest,
} from '@healthy360/api-client/contracts';
import { IngredientId, PriceListId, ProductId } from '@healthy360/domain-types';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import {
    TEST_ORGANISATION_ID,
    kitchenManagerSession,
    kitchenManagerSessionWithout,
} from '../../testing/session-fixtures.ts';
import { page } from '../../testing/stub-repositories.ts';
import { renderStubScreen } from '../../testing/stub-screen.tsx';
import type { HostSave } from './host-save.ts';
import {
    PacksPricesSection,
    massKg,
    packMargin,
    packsPerBatch,
    parseMargin,
    priceForMargin,
} from './packs-prices-section.tsx';
import type { PacksRecipeFacts, PacksReport } from './packs-prices-section.tsx';

/**
 * Packs & prices, the section on its own — as the recipe editor draws it for a sold recipe.
 *
 * What is proven: the draft opens on the saved packs (an inherited price marked as such); a pack is
 * added from a container, its fill starting at what the container holds (a litre read as a kilo);
 * packaging is ticked and unticked by hand; a legacy pack with no container offers Choose container
 * and shows no margin while its packaging is unknown; each place ticked has a price of its own, and
 * Counter's starts at the Marketplace's; the margin is (price − cost) ÷
 * price over the server's cost; the request the save sends; and what a refused save and a lock
 * conflict leave behind — the draft, still dirty, and a toast.
 */

const ITEM = ProductId.unsafe('01935f6d-0000-7000-8000-0000000d0101');
const SAVED_PACK = '01935f6d-0000-7000-8000-0000000c0101';
const BOTTLE_ID = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a0101');
const JAR_ID = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a0102');
const TUB_ID = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a0104');
const CAP_ID = IngredientId.unsafe('01935f6d-0000-7000-8000-0000000a0103');

function packaging(
    id: IngredientId,
    name: string,
    overrides: Partial<IngredientAdmin> = {},
): IngredientAdmin {
    return {
        id,
        meta: {
            lockVersion: 1,
            status: 'published',
            updatedAt: '2026-08-01T09:00:00.000Z',
            updatedByName: 'Rana Haddad',
        },
        name: { en: name, ar: name },
        slug: name.toLowerCase().replace(/\s+/gu, '-'),
        reference: null,
        subcategoryCode: null,
        categoryCode: 'packaging-disposables',
        measurementUnit: 'piece',
        purchaseUnit: 'pack',
        composition: null,
        itemsPerUnit: 24,
        gramsPerUnit: null,
        purchasePrice: { amount: 12, currency: 'USD' },
        wastePercent: 2,
        capacity: null,
        b2bPrice: null,
        b2cPrice: null,
        unitPrice: null,
        isSellable: false,
        costPer100g: null,
        per100g: null,
        nutritionDerivedFromVersionId: null,
        nutritionEstimated: null,
        nutritionNote: null,
        allergens: [],
        dietClassifications: [],
        dietsAssessed: false,
        aliases: [],
        organisationId: TEST_ORGANISATION_ID,
        forkedFromId: null,
        isEditable: true,
        notes: null,
        ...overrides,
    };
}

/** A 0.5 L bottle — the container the saved pack is filled into. */
const BOTTLE = packaging(BOTTLE_ID, 'Bottle 0.5 L', { capacity: { quantity: 0.5, unit: 'l' } });
/** A 1 L jar nobody uses yet: a container "Add packs" offers. */
const JAR = packaging(JAR_ID, 'Jar 1 L', { capacity: { quantity: 1, unit: 'l' } });
/** And a tub, so two can be added at once. */
const TUB = packaging(TUB_ID, 'Tub 250 g', { capacity: { quantity: 0.25, unit: 'kg' } });
/** A cap holds nothing: an extra, never a container. */
const CAP = packaging(CAP_ID, 'Cap 38 mm');
const LIBRARY = [BOTTLE, JAR, TUB, CAP];

function savedPack(overrides: Partial<ItemPack> = {}): ItemPack {
    return {
        id: SAVED_PACK,
        code: 'BTL05',
        name: { en: 'Bottle 0.5 L', ar: 'زجاجة' },
        isDefault: true,
        fill: { quantity: 0.46, unit: 'kg' },
        components: [{ ingredientId: BOTTLE_ID, quantity: 1, isContainer: true }],
        prices: { home: { amountMinor: 450, inherited: true }, business: null, counter: null },
        margins: { home: null, business: null, counter: null },
        sellsIn: ['home'],
        ...overrides,
    };
}

function itemPacks(overrides: Partial<ItemPacks> = {}): ItemPacks {
    return {
        lockVersion: 4,
        places: {
            home: {
                salesChannelId: 'web-shop',
                priceListId: PriceListId.unsafe('retail-usd'),
                currency: 'USD',
                offered: true,
            },
            business: {
                salesChannelId: 'wholesale',
                priceListId: PriceListId.unsafe('trade-usd'),
                currency: 'USD',
                offered: false,
            },
            counter: {
                salesChannelId: 'desk',
                offered: false,
                followsHome: true,
                currency: 'USD',
                priceListName: 'Retail',
            },
        },
        packs: [savedPack()],
        ...overrides,
    };
}

const COMPLETE: RecipePackCost = {
    key: SAVED_PACK,
    contents: { amount: 0.95, currency: 'USD' },
    packaging: { amount: 0.35, currency: 'USD' },
    cost: { amount: 1.3, currency: 'USD' },
    withheldReason: null,
};

function facts(overrides: Partial<PacksRecipeFacts> = {}): PacksRecipeFacts {
    return {
        yieldKg: 2,
        piecesPerBatch: null,
        computed: [COMPLETE],
        canViewCosts: true,
        ...overrides,
    };
}

function untilVisible(testID: string) {
    return waitFor(
        () => {
            expect(screen.getByTestId(testID)).toBeTruthy();
        },
        { timeout: 10_000 },
    );
}

async function press(testID: string) {
    await act(async () => {
        fireEvent.press(screen.getByTestId(testID));
    });
}

async function type(testID: string, text: string) {
    await act(async () => {
        fireEvent.changeText(screen.getByTestId(testID), text);
    });
}

/** Ticks or unticks one place on a pack's card. */
async function toggle(pack: string, place: string) {
    await press(`${pack}-sells-in-${place}-control`);
}

function ticked(testID: string): unknown {
    return screen.getByTestId(testID).props.accessibilityState.checked;
}

async function pick(select: string, value: string) {
    await press(`${select}-trigger`);
    await untilVisible(`${select}-option-${value}`);
    await press(`${select}-option-${value}`);
}

const PACK = `kitchen-packs-${SAVED_PACK}`;

/** The section, with what it reports and the save it hands the page. */
async function renderSection(
    kitchenAdmin: Record<string, unknown>,
    given: Partial<PacksRecipeFacts> = {},
    session = kitchenManagerSession(),
) {
    const reports: PacksReport[] = [];
    let save: HostSave | null = null;
    const rendered = await renderStubScreen(
        <PacksPricesSection
            itemId={ITEM}
            facts={facts(given)}
            onReport={(report) => {
                reports.push(report);
            }}
            onRegisterSave={(registered) => {
                save = registered;
            }}
        />,
        {
            session,
            repositories: {
                kitchenAdmin: {
                    listIngredients: async () => page(LIBRARY),
                    getItemPacks: async () => itemPacks(),
                    ...kitchenAdmin,
                },
            },
        },
    );
    const runSave = async (): Promise<boolean> => {
        let answer = false;
        await act(async () => {
            answer = save === null ? true : await save();
        });
        return answer;
    };
    return { ...rendered, reports, runSave };
}

describe('the arithmetic', () => {
    it('reads a margin off the price, and how many packs one batch fills', () => {
        // (4.50 − 1.30) ÷ 4.50 = 71 %, and $3.20 a pack.
        expect(packMargin(4.5, 1.3)).toEqual({
            percent: 71,
            exact: expect.closeTo(71.11, 2),
            amount: expect.closeTo(3.2, 5),
        });
        // And the price that keeps one: 4.80 ÷ (1 − 40%) = 8.00, to the cent.
        expect(priceForMargin(4.8, 40, 2)).toBe(8);
        expect(priceForMargin(4.79, 40, 2)).toBe(7.98);
        expect(parseMargin('100')).toBeNull();
        expect(parseMargin('0')).toBeNull();
        expect(packMargin(null, 1.3)).toBeNull();
        expect(packMargin(0, 1.3)).toBeNull();
        // 2 kg fills four 0.46 kg packs; a litre is read as a kilogram; pieces need a count.
        expect(packsPerBatch({ fill: '0.46', fillUnit: 'kg' }, 2, null)).toBe(4);
        expect(packsPerBatch({ fill: '1', fillUnit: 'l' }, 2, null)).toBe(2);
        expect(packsPerBatch({ fill: '500', fillUnit: 'g' }, 2, null)).toBe(4);
        expect(packsPerBatch({ fill: '2', fillUnit: 'piece' }, 2, null)).toBeNull();
        expect(packsPerBatch({ fill: '2', fillUnit: 'piece' }, null, 12)).toBe(6);
        // A yield typed in grams is that many thousandths of a kilo; a piece has no weight.
        expect(massKg(500, 'g')).toBe(0.5);
        expect(massKg(2, 'l')).toBe(2);
        expect(massKg(4, 'piece')).toBeNull();
    });
});

describe('Packs & prices', () => {
    it('opens on the saved packs, an inherited price in the box', async () => {
        await renderSection({});

        await untilVisible(`${PACK}-price-home-input`);
        expect(screen.getByTestId(`${PACK}-price-home-input`).props.value).toBe('4.50');
        expect(screen.getByTestId(`${PACK}-fill-input`).props.value).toBe('0.46');
        expect(screen.getByTestId(`${PACK}-per-batch`)).toHaveTextContent('4 per batch');
        expect(ticked(`${PACK}-sells-in-home-control`)).toBe(true);
        expect(ticked(`${PACK}-sells-in-counter-control`)).toBe(false);
        // A place that is not ticked asks for no price.
        expect(screen.queryByTestId(`${PACK}-price-counter-input`)).toBeNull();
    });

    it('adds a pack from a container, its fill starting at what the container holds', async () => {
        const { reports } = await renderSection({});

        await untilVisible('kitchen-packs-add');
        await press('kitchen-packs-add');
        // The jar is offered; the bottle (already a pack's) and the cap (holds nothing) are not.
        await untilVisible(`kitchen-packs-picker-${String(JAR_ID)}`);
        expect(screen.queryByTestId(`kitchen-packs-picker-${String(BOTTLE_ID)}`)).toBeNull();
        expect(screen.queryByTestId(`kitchen-packs-picker-${String(CAP_ID)}`)).toBeNull();
        // Each says what it holds, and the search narrows them.
        expect(screen.getByTestId(`kitchen-packs-picker-${String(JAR_ID)}`)).toHaveTextContent(
            /Holds 1 L/,
        );
        await type('kitchen-packs-picker-search-input', 'bucket');
        expect(screen.queryByTestId(`kitchen-packs-picker-${String(JAR_ID)}`)).toBeNull();
        await type('kitchen-packs-picker-search-input', 'jar');
        await press(`kitchen-packs-picker-${String(JAR_ID)}`);
        await press('kitchen-packs-picker-add');

        // A litre is read as a kilogram (owner's ruling 4): the fill opens at 1 Kg.
        await untilVisible('kitchen-packs-new-1-fill-input');
        expect(screen.getByTestId('kitchen-packs-new-1-fill-input').props.value).toBe('1');
        // The suffix is decorative to assistive technology (the label names the unit).
        expect(
            screen.getByTestId('kitchen-packs-new-1-fill-unit', { includeHiddenElements: true }),
        ).toHaveTextContent('Kg');
        expect(screen.getByTestId('kitchen-packs-new-1-name')).toHaveTextContent('Jar 1 L');
        // Scoped to the new pack: the fixture's own pack (0.46 Kg in a 0.5 L bottle) carries its hint.
        expect(screen.queryByTestId('kitchen-packs-new-1-fill-hint')).toBeNull();

        // Where it sells is asked, never guessed: no place, so no price yet.
        for (const place of ['home', 'counter', 'business']) {
            expect(ticked(`kitchen-packs-new-1-sells-in-${place}-control`)).toBe(false);
        }
        expect(screen.queryByTestId('kitchen-packs-new-1-price-home-input')).toBeNull();

        // Changed, the field says what the container holds.
        await type('kitchen-packs-new-1-fill-input', '0.92');
        expect(screen.getByTestId('kitchen-packs-new-1-fill-hint')).toHaveTextContent(
            'Container holds 1 L',
        );

        // The draft goes up as roll-up input, keyed by the row.
        await waitFor(() => {
            expect(reports.at(-1)?.rollup).toEqual(
                expect.arrayContaining([
                    {
                        key: 'new-1',
                        fillQuantity: 0.92,
                        fillUnit: 'kg',
                        components: [{ ingredientId: JAR_ID, quantity: 1, isContainer: true }],
                    },
                ]),
            );
        });
        expect(reports.at(-1)?.dirty).toBe(true);
    });

    it('offers Add packs only once the saved packs are read, so a save never leaves them out', async () => {
        let release: (packs: ItemPacks) => void = () => undefined;
        const read = new Promise<ItemPacks>((resolve) => {
            release = resolve;
        });
        await renderSection({ getItemPacks: () => read });

        await untilVisible('kitchen-packs-packs');
        expect(screen.queryByTestId('kitchen-packs-add')).toBeNull();

        await act(async () => {
            release(itemPacks());
        });
        await untilVisible('kitchen-packs-add');
        expect(screen.getByTestId(`${PACK}-fill-input`)).toBeTruthy();
    });

    it('says so when the saved packs cannot be read, and offers no pack to add', async () => {
        await renderSection({
            getItemPacks: async () => throwFailure(conflictFailure({ currentLockVersion: 6 })),
        });

        await untilVisible('kitchen-packs-error');
        expect(screen.queryByTestId('kitchen-packs-add')).toBeNull();
    });

    it('adds a pack for each container ticked, all at once', async () => {
        const { reports } = await renderSection({});

        await untilVisible('kitchen-packs-add');
        await press('kitchen-packs-add');
        await untilVisible(`kitchen-packs-picker-${String(JAR_ID)}`);
        expect(
            screen.getByTestId('kitchen-packs-picker-add').props.accessibilityState.disabled,
        ).toBe(true);

        await press(`kitchen-packs-picker-${String(TUB_ID)}`);
        await press(`kitchen-packs-picker-${String(JAR_ID)}`);
        expect(ticked(`kitchen-packs-picker-${String(JAR_ID)}`)).toBe(true);
        expect(screen.getByTestId('kitchen-packs-picker-add')).toHaveTextContent('Add 2 packs');
        // A press on a ticked one takes it off again.
        await press(`kitchen-packs-picker-${String(TUB_ID)}`);
        expect(screen.getByTestId('kitchen-packs-picker-add')).toHaveTextContent('Add 1 pack');
        await press(`kitchen-packs-picker-${String(TUB_ID)}`);
        await press('kitchen-packs-picker-add');

        // In the list's order, each its own pack.
        await untilVisible('kitchen-packs-new-2-fill-input');
        expect(screen.getByTestId('kitchen-packs-new-1-name')).toHaveTextContent('Jar 1 L');
        expect(screen.getByTestId('kitchen-packs-new-2-name')).toHaveTextContent('Tub 250 g');
        expect(reports.at(-1)?.draft.packs).toHaveLength(3);
    });

    it('ticks a packaging item onto a pack and off again', async () => {
        const { reports } = await renderSection({});
        const parts = () =>
            reports.at(-1)?.draft.packs[0]?.components.map((part) => part.ingredientId);

        await untilVisible(`${PACK}-parts-trigger`);
        await press(`${PACK}-parts-trigger`);
        await untilVisible(`${PACK}-parts-option-${String(CAP_ID)}`);
        // The container is fixed: it is not in the list to untick.
        expect(screen.queryByTestId(`${PACK}-parts-option-${String(BOTTLE_ID)}`)).toBeNull();

        await press(`${PACK}-parts-option-${String(CAP_ID)}`);
        expect(screen.getByTestId(`${PACK}-parts-count`)).toHaveTextContent('1');
        expect(parts()).toEqual([String(BOTTLE_ID), String(CAP_ID)]);

        await press(`${PACK}-parts-option-${String(CAP_ID)}`);
        expect(screen.queryByTestId(`${PACK}-parts-count`)).toBeNull();
        expect(parts()).toEqual([String(BOTTLE_ID)]);
    });

    it('offers Choose container on a pack with none, and shows no margin while packaging is unknown', async () => {
        await renderSection(
            {
                getItemPacks: async () => itemPacks({ packs: [savedPack({ components: [] })] }),
            },
            {
                computed: [
                    {
                        key: SAVED_PACK,
                        contents: { amount: 0.95, currency: 'USD' },
                        packaging: null,
                        cost: null,
                        withheldReason: 'packaging_unknown',
                    },
                ],
            },
        );

        await untilVisible(`${PACK}-choose-container-trigger`);
        // Never a margin over half a cost.
        expect(screen.queryByTestId(`${PACK}-price-home-result`)).toBeNull();

        await pick(`${PACK}-choose-container`, String(JAR_ID));
        await untilVisible(`${PACK}-container`);
        expect(screen.getByTestId(`${PACK}-container`).props.accessibilityLabel).toBe('Jar 1 L');
        expect(screen.queryByTestId(`${PACK}-choose-container-trigger`)).toBeNull();
        // Until the server costs it, the cost is a dash with its reason, not half a figure.
        expect(screen.getByTestId(`${PACK}-cost`)).not.toHaveTextContent(/\$/);
        expect(screen.getByTestId(`${PACK}-cost-withheld`)).toHaveTextContent(
            /Packaging not known yet/,
        );
    });

    it('prices Marketplace, Counter and Business apart, Counter starting at Marketplace’s', async () => {
        const sent: SetItemPacksRequest[] = [];
        const { runSave } = await renderSection({
            setItemPacks: async (_item: ProductId, request: SetItemPacksRequest) => {
                sent.push(request);
                return itemPacks({ lockVersion: 5 });
            },
        });

        await untilVisible(`${PACK}-price-home-input`);
        await toggle(PACK, 'counter');
        expect(screen.getByTestId(`${PACK}-price-counter-input`).props.value).toBe('4.50');
        expect(screen.queryByTestId(`${PACK}-price-business-input`)).toBeNull();

        // One moves, the other stays.
        await type(`${PACK}-price-counter-input`, '4');
        expect(screen.getByTestId(`${PACK}-price-home-input`).props.value).toBe('4.50');
        // Unticked and ticked again, it keeps what was typed.
        await toggle(PACK, 'counter');
        await toggle(PACK, 'counter');
        expect(screen.getByTestId(`${PACK}-price-counter-input`).props.value).toBe('4');

        await expect(runSave()).resolves.toBe(true);
        expect(sent[0]?.packs[0]).toMatchObject({
            prices: { home: 450, counter: 400, business: null },
            sellsIn: ['home', 'counter'],
        });
    });

    it('opens a counter with no price of its own the way the Marketplace is set', async () => {
        await renderSection({
            getItemPacks: async () =>
                itemPacks({
                    packs: [
                        savedPack({
                            prices: {
                                home: { amountMinor: 200, inherited: false },
                                counter: { amountMinor: 200, inherited: true },
                                business: null,
                            },
                            margins: { home: 35, business: null, counter: null },
                            sellsIn: ['home', 'counter'],
                        }),
                    ],
                }),
        });

        // A margin kept on the Marketplace is not frozen into an amount at the counter.
        await untilVisible(`${PACK}-price-counter-input`);
        expect(screen.getByTestId(`${PACK}-price-counter-input`).props.value).toBe('35');
        expect(ticked(`${PACK}-price-counter-margin`)).toBe(true);
    });

    it('works a price out from a margin, and carries the figure over when the toggle turns', async () => {
        const sent: SetItemPacksRequest[] = [];
        const { runSave } = await renderSection({
            setItemPacks: async (_item: ProductId, request: SetItemPacksRequest) => {
                sent.push(request);
                return itemPacks({ lockVersion: 5 });
            },
        });

        // 4.50 over a 1.30 cost keeps 71.11%, so turning to a margin sells at 4.50 still.
        await untilVisible(`${PACK}-price-home-margin`);
        await press(`${PACK}-price-home-margin`);
        expect(screen.getByTestId(`${PACK}-price-home-input`).props.value).toBe('71.11');
        expect(screen.getByTestId(`${PACK}-price-home-result`)).toHaveTextContent('$4.50');

        // 1.30 ÷ (1 − 35%) = 2.00.
        await type(`${PACK}-price-home-input`, '35');
        expect(screen.getByTestId(`${PACK}-price-home-result`)).toHaveTextContent('$2.00');
        await expect(runSave()).resolves.toBe(true);
        expect(sent[0]?.packs[0]).toMatchObject({
            prices: { home: 200, business: null, counter: null },
            margins: { home: 35, business: null, counter: null },
        });
    });

    it('refuses a margin of 100%, and waits for a cost before it prices', async () => {
        const waiting = await renderSection(
            {
                getItemPacks: async () =>
                    itemPacks({
                        packs: [
                            savedPack({
                                prices: { home: null, business: null, counter: null },
                                margins: { home: 40, business: null, counter: null },
                            }),
                        ],
                    }),
            },
            { computed: [{ ...COMPLETE, cost: null, withheldReason: 'packaging_unpriced' }] },
        );

        await untilVisible(`${PACK}-price-home-waiting`);
        expect(waiting.reports.at(-1)?.issues.map((issue) => issue.key)).toEqual([
            'place_unpriced-home',
        ]);
        await type(`${PACK}-price-home-input`, '100');
        await expect(waiting.runSave()).resolves.toBe(false);
        expect(screen.getByText('A margin is between 0 and 100.')).toBeTruthy();
    });

    it('states a cost short of a price and marks it, but works no price out from it', async () => {
        await renderSection(
            {
                getItemPacks: async () =>
                    itemPacks({
                        packs: [
                            savedPack({
                                prices: { home: null, business: null, counter: null },
                                margins: { home: 40, business: null, counter: null },
                            }),
                        ],
                    }),
            },
            { computed: [{ ...COMPLETE, hasMissingPrices: true }] },
        );

        await untilVisible(`${PACK}-price-home-waiting`);
        expect(screen.queryByTestId(`${PACK}-price-home-result`)).toBeNull();
        expect(screen.getByTestId(`${PACK}-cost`)).toHaveTextContent(/\$1\.30/);
        expect(screen.getByTestId(`${PACK}-cost-missing-prices`)).toBeTruthy();
    });

    it('puts the packs away and states the cost of one unit when only recipes use it', async () => {
        const turned = jest.fn();
        await renderSection(
            {},
            {
                onlyInRecipes: {
                    value: true,
                    disabled: false,
                    unitCost: { amount: 2.08, currency: 'USD' },
                    unit: 'kg',
                    onChange: turned,
                },
            },
        );

        await untilVisible('kitchen-packs-unit-cost');
        expect(screen.getByTestId('kitchen-packs-unit-cost')).toHaveTextContent(
            /Cost of 1 Kg\s*\$2\.08/,
        );
        expect(screen.queryByTestId('kitchen-packs-add')).toBeNull();
        await press('kitchen-packs-only-in-recipes-control');
        expect(turned).toHaveBeenCalledWith(false);
    });

    it('states the margin over a complete cost: (price − cost) ÷ price, and the amount', async () => {
        await renderSection({});

        await untilVisible(`${PACK}-price-home-result`);
        expect(screen.getByTestId(`${PACK}-price-home-result`)).toHaveTextContent('71%');
        // The profit in money is on hover, and read out with the figure.
        expect(screen.getByTestId(`${PACK}-price-home-result`).props.accessibilityLabel).toBe(
            '71% margin · $3.20 a pack',
        );
        expect(screen.getByTestId(`${PACK}-cost`)).toHaveTextContent(/\$1\.30/);

        await type(`${PACK}-price-home-input`, '2.60');
        expect(screen.getByTestId(`${PACK}-price-home-result`)).toHaveTextContent('50%');
    });

    it('saves the whole set in minor units, on the item’s lock', async () => {
        const sent: SetItemPacksRequest[] = [];
        const { runSave } = await renderSection({
            setItemPacks: async (_item: ProductId, request: SetItemPacksRequest) => {
                sent.push(request);
                return itemPacks({ lockVersion: 5 });
            },
        });

        await untilVisible(`${PACK}-price-home-input`);
        await toggle(PACK, 'business');
        await untilVisible(`${PACK}-price-business-input`);
        await type(`${PACK}-price-business-input`, '9.5');
        await press(`${PACK}-parts-trigger`);
        await untilVisible(`${PACK}-parts-option-${String(CAP_ID)}`);
        await press(`${PACK}-parts-option-${String(CAP_ID)}`);

        await expect(runSave()).resolves.toBe(true);
        expect(sent).toEqual([
            {
                lockVersion: 4,
                places: { home: true, business: true, counter: false },
                packs: [
                    {
                        id: SAVED_PACK,
                        fill: { quantity: 0.46, unit: 'kg' },
                        components: [
                            { ingredientId: BOTTLE_ID, quantity: 1, isContainer: true },
                            { ingredientId: CAP_ID, quantity: 1, isContainer: false },
                        ],
                        // The inherited price is written as the pack's own (S1).
                        prices: { home: 450, business: 950, counter: null },
                        margins: { home: null, business: null, counter: null },
                        sellsIn: ['home', 'business'],
                    },
                ],
            },
        ]);
    });

    it('keeps the draft and says so when the packs are refused after the listing saved', async () => {
        const { runSave, reports } = await renderSection({
            setItemPacks: async () =>
                throwFailure(
                    validationFailure({
                        'packs.0.prices.home': ['A price needs a pack the Marketplace can sell.'],
                    }),
                ),
        });

        await untilVisible(`${PACK}-price-home-input`);
        await type(`${PACK}-price-home-input`, '5.00');

        await expect(runSave()).resolves.toBe(false);
        await untilVisible('kitchen-packs-failed-toast');
        expect(screen.getByTestId(`${PACK}-price-home-input`).props.value).toBe('5.00');
        expect(screen.getByText('A price needs a pack the Marketplace can sell.')).toBeTruthy();
        // Still unsaved, so the next Save writes it again.
        expect(reports.at(-1)?.dirty).toBe(true);
    });

    it('reads the item again on a lock conflict, keeps the draft, and says so', async () => {
        const { runSave, repositories, reports } = await renderSection({
            setItemPacks: async () => throwFailure(conflictFailure({ currentLockVersion: 6 })),
        });

        await untilVisible(`${PACK}-price-home-input`);
        await type(`${PACK}-price-home-input`, '5.00');
        const reads = (repositories.kitchenAdmin.getItemPacks as jest.Mock).mock.calls.length;

        await expect(runSave()).resolves.toBe(false);
        await untilVisible('kitchen-packs-failed-toast');
        expect(screen.getByTestId('kitchen-packs-failed-toast')).toHaveTextContent(
            /Someone changed this item/,
        );
        await waitFor(() => {
            expect(
                (repositories.kitchenAdmin.getItemPacks as jest.Mock).mock.calls.length,
            ).toBeGreaterThan(reads);
        });
        expect(screen.getByTestId(`${PACK}-price-home-input`).props.value).toBe('5.00');
        expect(reports.at(-1)?.dirty).toBe(true);
    });

    it('reports the publish blockers off the draft', async () => {
        const { reports } = await renderSection({
            getItemPacks: async () =>
                itemPacks({
                    packs: [savedPack({ prices: { home: null, business: null, counter: null } })],
                }),
        });

        await waitFor(() => {
            expect(reports.at(-1)?.issues.map((issue) => issue.key)).toEqual([
                'place_unpriced-home',
            ]);
        });
        await toggle(PACK, 'home');
        await waitFor(() => {
            expect(reports.at(-1)?.issues.map((issue) => issue.code)).toEqual(['no_selling_place']);
        });
        await press(`${PACK}-remove`);
        await waitFor(() => {
            expect(reports.at(-1)?.issues.map((issue) => issue.code)).toEqual(['no_pack']);
        });
    });
});

describe('a chef, who may not see prices', () => {
    it('keeps the switch, reads no packs, and does not call the recipe unpacked', async () => {
        const onChange = jest.fn();
        const { repositories, reports } = await renderSection(
            {},
            {
                onlyInRecipes: {
                    value: false,
                    disabled: false,
                    unitCost: null,
                    unit: 'kg',
                    onChange,
                },
            },
            kitchenManagerSessionWithout(
                'price_list.view_organisation',
                'price_list.manage_organisation',
            ),
        );

        await untilVisible('kitchen-packs-only-in-recipes-control');
        await press('kitchen-packs-only-in-recipes-control');
        expect(onChange).toHaveBeenCalledWith(true);
        expect(screen.queryByTestId('kitchen-packs-empty')).toBeNull();
        expect(repositories.kitchenAdmin.getItemPacks).not.toHaveBeenCalled();
        // Left out of the costing rather than sent as none, and no problem named they cannot see.
        expect(reports.at(-1)).toMatchObject({ rollup: undefined, issues: [] });
    });
});
