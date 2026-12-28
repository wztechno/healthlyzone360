import { apiFailure, isRecipeKind } from '@healthy360/api-client/contracts';
import type {
    MealAdmin,
    ProductAdmin,
    RecipeAdmin,
    RecipeKind,
    RecipeSellerKind,
} from '@healthy360/api-client/contracts';
import {
    Callout,
    ErrorState,
    FormSkeleton,
    SegmentedControl,
    Stack,
    useToast,
} from '@healthy360/design-system';
import { MealId, ProductId, RecipeId } from '@healthy360/domain-types';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Gate, useCan } from '../../../access/gate.tsx';
import { toFailure } from '../../../data/hooks.ts';
import { safeReturnTo, withQuery } from '../../../navigation/return-to.ts';
import { useReturnTo } from '../../../navigation/use-return-to.ts';
import {
    useAdminMealQuery,
    useArchiveProductMutation,
    useCreateMealMutation,
    useCreateProductMutation,
    useProductQuery,
    useRecipeQuery,
    useRetireMealMutation,
    useUpdateMealMutation,
    useUpdateProductMutation,
} from '../../../data/kitchen-admin-hooks.ts';
import { useRepositories } from '../../../data/repository-provider.tsx';
import {
    CATALOGUE_MANAGE_PERMISSION,
    CATALOGUE_VIEW_PERMISSION,
    RECIPE_VIEW_PERMISSION,
} from '../entity-registry.ts';
import { usePacksTab, useWritePacksDraft } from '../packs-prices-section.tsx';
import { ITEM_CATEGORY } from '../recipe-filing.ts';
import { useRecipeListingSync } from '../recipe-listing-sync.ts';
import { parseStockGapFix } from '../recipe-stock-gap-fix.ts';
import { RecipeEditScreen } from './recipe-edit-screen.tsx';
import type { NewListing } from './recipe-edit-screen.tsx';
import { BackPill } from '../../../ui/back-pill.tsx';

/**
 * `/kitchen/recipes/{recipe}` and `/kitchen/recipes/new?kind=…` — one page for everything a kitchen
 * cooks, whatever sells it — and `/kitchen/recipes/item/{item}?kind=…`, the address an item is
 * known by before it is known by its recipe.
 *
 * ```
 * Kitchen workspace › Recipes › Garlic sauce
 * Garlic sauce  Draft  Restricted          [ Discard ] [ Save draft ] [ Publish ]
 * ── Description │ Production 4 │ Packs & prices 1 │ Costing │ Selling │ Technical sheet ──
 * ```
 *
 * Packs & prices is the sold item's too — its packs, their prices and where they sell — so each
 * host owns that section beside the listing (`usePacksTab`) and hands it over as `packs`; the
 * recipe's one Save writes the recipe, then the listing, then the packs.
 *
 * ## The page is the recipe; what sells it is a tab on it
 *
 * A meal, a sauce, a dressing and a frozen meal are each cooked from a recipe and sold as a
 * catalogue item, and a preparation is a recipe nothing sells. So every one of them is this page:
 * the recipe editor, and — when something sells the recipe — a Selling tab holding that item's own
 * listing. A meal's listing is its portion, its service days and its publication (`MealListing`); a
 * packaged kind's is its packs, its channels and its publication (`ProductEditScreen` with
 * `embedded`). The recipe is read first and names its sellers (`soldAs`); each listing then reads
 * its own record, so this host reads no item at all.
 *
 * One recipe can back several articles, so a recipe sold twice draws a switch above the listing,
 * one seller at a time. Switching unmounts the listing on screen, which is why the others are
 * disabled while it holds an unsaved edit.
 *
 * Two records, each written against its own lock version — but one Save draft writes both: the
 * recipe's writes, then the listing's, which hands its save over (`host-save.ts`).
 *
 * ## The kind files the page
 *
 * A saved recipe is filed by the first kind the server lists for it — a recipe sold as a meal and as
 * a sauce is filed as a meal and returns to the Meals tab — and `?kind=` is not consulted, because
 * the recipe already answers the question. While creating, `?kind=` is the only answer there is, so
 * it is validated: a cooked kind needs `catalogue.manage` as well, because saving one writes an item
 * too, and anything else creates a plain recipe.
 *
 * ## The whole form works before the first save
 *
 * That is the recipe editor's own property and the reason this page renders it rather than a form of
 * its own: yield, raw materials, the cost cascade and the technical sheet are all live on a record
 * that does not exist yet. The listing has nothing to hang from until then, so creating a cooked
 * kind writes the recipe, then the item that sells it, and lands on the recipe's own address; the
 * Selling tab appears there once the book has read the new seller back.
 *
 * ## Category, and "Only used in other recipes"
 *
 * The category is picked on Description and is what the recipe is sold as; an item cannot change
 * what it is, so once one sells the recipe the category is fixed (`recipe-filing.ts`). The switch on
 * Packs says whether anything sells it: off on Save writes the item, on takes its drafts away. A
 * recipe something on sale sells cannot be switched on.
 *
 * ## An item with no recipe
 *
 * The old item addresses redirect to `/kitchen/recipes/item/{item}`, and the review queue sends a
 * meal there when it has no recipe to be addressed by. An item with a recipe is replaced by the
 * recipe's page at once. One without opens as the recipe page it is about to become — every tab,
 * the item's name already on the recipe, and its listing on Selling, editable before there is a
 * formulation, because an imported item already has its name, its packs or its service days. The
 * first Save writes the listing, the recipe and the link between them, and lands on the recipe.
 *
 * For a sauce or a dressing the server writes a third record with the item: its ingredient twin,
 * carrying the same `SAC-` handle, which is what a meal's lines name when they use the sauce and the
 * shelf a batch of it lands on. Nothing here asks for it, because there is nothing to decide.
 */

/** The cooked kind a value names, or `null` — for a preparation, and for anything unrecognised. */
function sellerKind(value: unknown): RecipeSellerKind | null {
    return isRecipeKind(value) && value !== 'preparation' ? value : null;
}

/* ------------------------------------------------------------------------------------------------
 * The recipe book's editor
 * ---------------------------------------------------------------------------------------------- */

/**
 * What a stock gap hands the recipe it is fixed in (`recipe-stock-gap-fix.ts`): the exact Stock gaps
 * view to return to, the gap's reason and the ingredient it is about. All three as the route reads
 * them; the editor validates each.
 */
export interface StockGapFixParams {
    readonly returnTo?: string | undefined;
    readonly fix?: string | undefined;
    readonly ingredient?: string | undefined;
}

export interface RecipeBookEditScreenProps extends StockGapFixParams {
    /** The route parameter — a recipe id, or `new` for the create form. */
    readonly recipe?: string | undefined;
    /** `?kind=` — what a new recipe is created as. Ignored once the recipe exists. */
    readonly kind?: string | undefined;
    /** `?tab=` — the tab to open on, so a detour comes back where it left. */
    readonly tab?: string | undefined;
    /** `?swapFrom=&swapTo=` — a library ingredient the detour replaced with this kitchen's copy. */
    readonly swapFrom?: string | undefined;
    readonly swapTo?: string | undefined;
}

export function RecipeBookEditScreen(props: RecipeBookEditScreenProps) {
    return (
        /*
         * The recipe code alone. A preparation is a recipe and nothing else, so a role that may read
         * recipes and not the catalogue still opens it; what such a reader cannot see is what sells
         * a recipe, and the server leaves that out of the answer rather than this page hiding it.
         */
        <Gate
            area="kitchen"
            requirement={{ allOf: [RECIPE_VIEW_PERMISSION] }}
            testID="kitchen-recipe-book-editor"
        >
            <RecipeBookEditor {...props} />
        </Gate>
    );
}

function RecipeBookEditor({
    recipe,
    kind: requested,
    returnTo,
    fix,
    ingredient,
    tab,
    swapFrom,
    swapTo,
}: RecipeBookEditScreenProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const toast = useToast();
    const canManageItems = useCan(CATALOGUE_MANAGE_PERMISSION);
    // Memoised on the two strings, so the editor is handed the same fix on every render.
    const stockGapFix = useMemo(() => parseStockGapFix(fix, ingredient), [fix, ingredient]);

    const isCreating = recipe === undefined || recipe === 'new';
    // The cache entry the editor below reads, so naming the sellers costs no request of its own.
    const record = useRecipeQuery(isCreating ? null : RecipeId.safeParse(recipe));
    const soldAs = record.data?.soldAs ?? [];

    const kind: RecipeKind | null = isCreating
        ? isRecipeKind(requested)
            ? requested
            : null
        : (record.data?.kinds?.[0] ?? null);

    const [chosenSeller, setChosenSeller] = useState<string | null>(null);

    const createMeal = useCreateMealMutation();
    const createItem = useCreateProductMutation();
    const repositories = useRepositories();
    const unlinkMeal = useUpdateMealMutation();
    const unlinkItem = useUpdateProductMutation();
    const retireMeal = useRetireMealMutation();
    const retireItem = useArchiveProductMutation();

    const seller = soldAs.find((entry) => entry.id === chosenSeller) ?? soldAs[0];

    // The item's own description and diets, drawn on the recipe's Description tab.
    const sellerMeal = useAdminMealQuery(
        seller?.itemType === 'meal' ? MealId.unsafe(seller.id) : null,
    );
    const sellerProduct = useProductQuery(
        seller === undefined || seller.itemType === 'meal' ? null : ProductId.unsafe(seller.id),
    );
    const sellerRecord: MealAdmin | ProductAdmin | undefined =
        seller?.itemType === 'meal' ? sellerMeal.data : sellerProduct.data;
    const listingSync = useRecipeListingSync();

    /*
     * Packs & prices — the seller's packs, owned here beside its listing because they are the
     * item's. A new cooked recipe has no item yet: the section holds a draft, written once the
     * create below has made one (`useWritePacksDraft`).
     */
    const packsTab = usePacksTab(
        seller === undefined
            ? null
            : seller.itemType === 'meal'
              ? MealId.unsafe(seller.id)
              : ProductId.unsafe(seller.id),
        seller?.id ?? 'new',
    );
    const writePacksDraft = useWritePacksDraft();
    // Shown to whoever can see what sells a recipe: the switch that puts it on sale is on it.
    const filing =
        isCreating || record.data?.soldAs !== undefined
            ? {
                  initial: isCreating ? sellerKind(kind) : null,
                  fixed: false,
                  canSell: canManageItems,
                  onSale: soldAs.some((entry) => entry.status !== 'draft'),
              }
            : undefined;

    /*
     * The recipe is written; this writes the thing that sells it, and then the packs the form held.
     * `listing` is the item's half of the form: its category, and the name and description a
     * customer reads. Answers `false` when there is no item; a refused packs write is a toast, for
     * the item stands without it.
     */
    const createListing = async (created: RecipeAdmin, listing: NewListing): Promise<boolean> => {
        let itemId: MealId | ProductId;
        try {
            const shared = {
                name: listing.name,
                description: listing.description,
                recipeId: created.id,
            };
            itemId =
                listing.category === 'meal'
                    ? (await createMeal.mutateAsync(shared)).id
                    : (
                          await createItem.mutateAsync({
                              ...shared,
                              categoryCode: ITEM_CATEGORY[listing.category],
                              itemType: listing.category,
                          })
                      ).id;
        } catch {
            toast.show({
                testID: 'kitchen-cooked-item-listing-failed-toast',
                tone: 'warning',
                message: t('kitchen:recipes.listingFailedToast'),
            });
            return false;
        }
        if (
            (await writePacksDraft(itemId, packsTab.report.draft, packsTab.report.computed)) !==
            null
        ) {
            toast.show({
                testID: 'kitchen-cooked-item-packs-failed-toast',
                tone: 'warning',
                message: t('kitchen:packs.draftNotSaved'),
            });
        }
        return true;
    };

    /*
     * "Only used in other recipes" turned on a saved recipe. Off makes its item. On lets go of the
     * drafts that would have sold it: each is unlinked, then retired, so none waits in the book
     * looking for a recipe. The recipe is read again either way � what sells it is on its record.
     */
    const changeSelling = async (
        saved: RecipeAdmin,
        listing: NewListing | null,
    ): Promise<boolean> => {
        let done = true;
        if (listing !== null) {
            done = await createListing(saved, listing);
        } else {
            try {
                for (const entry of soldAs) {
                    if (entry.itemType === 'meal') {
                        const mealId = MealId.unsafe(entry.id);
                        const fresh = await repositories.kitchenAdmin.getMeal(mealId);
                        const loose = await unlinkMeal.mutateAsync({
                            mealId,
                            request: { lockVersion: fresh.meta.lockVersion, recipeId: null },
                        });
                        await retireMeal.mutateAsync({
                            mealId,
                            request: { lockVersion: loose.meta.lockVersion },
                        });
                    } else {
                        const productId = ProductId.unsafe(entry.id);
                        const fresh = await repositories.kitchenAdmin.getProduct(productId);
                        const loose = await unlinkItem.mutateAsync({
                            productId,
                            request: { lockVersion: fresh.meta.lockVersion, recipeId: null },
                        });
                        await retireItem.mutateAsync({
                            productId,
                            request: { lockVersion: loose.meta.lockVersion },
                        });
                    }
                }
            } catch {
                toast.show({
                    testID: 'kitchen-recipe-unsell-failed-toast',
                    tone: 'warning',
                    message: t('kitchen:packs.onlyInRecipesFailed'),
                });
                done = false;
            }
        }
        await record.refetch();
        return done;
    };

    return (
        <RecipeEditScreen
            recipe={recipe}
            initialTab={tab}
            kind={requested}
            swapFrom={swapFrom}
            swapTo={swapTo}
            backTo={kind === null ? '/kitchen/recipes' : `/kitchen/recipes?kind=${kind}`}
            returnTo={returnTo}
            stockGapFix={stockGapFix}
            filing={filing}
            packs={filing === undefined ? undefined : packsTab}
            onCreated={(created, listing) => {
                void createListing(created, listing).then(() => {
                    // Landed on whether or not the item was made: the recipe exists.
                    router.replace(`/kitchen/recipes/${String(created.id)}` as never);
                });
            }}
            onSellingChange={changeSelling}
            sellsAs={
                seller === undefined
                    ? undefined
                    : {
                          reference: seller.reference,
                          listing:
                              sellerRecord === undefined
                                  ? null
                                  : {
                                        description: sellerRecord.description,
                                        diets: sellerRecord.dietClassifications,
                                        tvaApplies: sellerRecord.tvaApplies ?? false,
                                    },
                          write: (text) => listingSync.write(soldAs, text),
                          publish: () => listingSync.publish(soldAs),
                          // Sold twice: Packs & prices edits one seller's packs at a time.
                          sellerSwitch:
                              soldAs.length < 2 ? undefined : (
                                  <SegmentedControl
                                      testID="kitchen-recipe-packs-seller"
                                      label={t('kitchen:recipes.sellerLabel')}
                                      items={soldAs.map((entry) => ({
                                          value: entry.id,
                                          label: entry.reference ?? entry.slug,
                                          testID: `kitchen-recipe-packs-seller-${entry.id}`,
                                          disabled: packsTab.report.dirty && entry.id !== seller.id,
                                      }))}
                                      value={seller.id}
                                      onChange={setChosenSeller}
                                  />
                              ),
                      }
            }
        />
    );
}

/* ------------------------------------------------------------------------------------------------
 * An item, before it is known by its recipe
 * ---------------------------------------------------------------------------------------------- */

export interface CookedItemEditScreenProps extends StockGapFixParams {
    /** The route parameter — a catalogue item id. */
    readonly item?: string | undefined;
    /** `?kind=` — which cooked kind the id names; a meal and a packaged kind are read apart. */
    readonly kind?: string | undefined;
    /** `?tab=` — the tab to open on, carried to the recipe once it exists. */
    readonly tab?: string | undefined;
}

export function CookedItemEditScreen(props: CookedItemEditScreenProps) {
    return (
        /*
         * Both codes, because this page writes both records.
         *
         * A cooked item is a catalogue item *and* a recipe, and the two halves are gated separately
         * on the server: `GET/POST /catalogue/recipes` wants `recipe.*`, the item wants `catalogue.*`.
         * Asking for only one of them let somebody through a form whose save was always going to 403
         * on the half they lacked — and it 403s after the recipe has already been written, which is
         * the worst place to discover it.
         */
        <Gate
            area="kitchen"
            requirement={{ allOf: [CATALOGUE_VIEW_PERMISSION, RECIPE_VIEW_PERMISSION] }}
            testID="kitchen-cooked-item-editor"
        >
            <CookedItemEditor {...props} />
        </Gate>
    );
}

function CookedItemEditor({
    item: routeItem,
    kind,
    returnTo,
    fix,
    ingredient,
    tab,
}: CookedItemEditScreenProps) {
    const { t } = useTranslation();
    const router = useRouter();
    const toast = useToast();

    const itemType = sellerKind(kind);
    const isMeal = itemType === 'meal';
    // The not-found notice steps back the way the reader came, or to the book's tab for the kind.
    const back = useReturnTo(
        returnTo,
        itemType === null ? '/kitchen/recipes' : `/kitchen/recipes?kind=${itemType}`,
    );

    /*
     * Both reads, always, with the one this kind does not use given no id — hooks are called in the
     * same order on every render, and a query with no id never runs.
     */
    const mealId = isMeal ? MealId.safeParse(routeItem) : null;
    const productId = itemType === null || isMeal ? null : ProductId.safeParse(routeItem);
    const mealRecord = useAdminMealQuery(mealId);
    const productRecord = useProductQuery(productId);
    const record = isMeal ? mealRecord : productRecord;
    const parsed = isMeal ? mealId : productId;

    const linkMeal = useUpdateMealMutation();
    const linkProduct = useUpdateProductMutation();

    const listingSync = useRecipeListingSync();
    // Packs & prices: the item exists, so the section writes it directly, after the listing.
    const packsTab = usePacksTab(parsed, String(parsed ?? 'none'));

    /*
     * An item with a recipe is edited on the recipe's page, so this one hands over at once — and
     * again the moment the first Save below links one, because the link's write effect puts the
     * item back in the cache carrying its `recipeId`. Once: the ref keeps StrictMode's second
     * effect and every later render from replacing again.
     */
    const recipeId = record.data?.recipeId ?? null;
    /*
     * A stock gap or the review queue that sent the reader to the item still means the recipe:
     * the fix, the line, the tab and the way back travel with the hand-over. Nothing to carry
     * leaves the address exactly as it was.
     */
    const carried = useMemo(() => {
        const parsedFix = parseStockGapFix(fix, ingredient);
        return {
            fix: parsedFix?.reason,
            ingredient: parsedFix?.ingredientId,
            tab,
            returnTo: safeReturnTo(returnTo),
        };
    }, [fix, ingredient, tab, returnTo]);
    const replaced = useRef(false);
    useEffect(() => {
        if (recipeId === null || replaced.current) return;
        replaced.current = true;
        router.replace(withQuery(`/kitchen/recipes/${String(recipeId)}`, carried) as never);
    }, [recipeId, router, carried]);

    if (itemType === null || parsed === null) {
        return (
            <Stack space="lg" testID="kitchen-cooked-item-screen">
                <Callout
                    testID="kitchen-cooked-item-not-found"
                    role="alert"
                    tone="warning"
                    title={t('kitchen:products.notFoundTitle')}
                    actions={
                        <BackPill
                            testID="kitchen-cooked-item-not-found-back"
                            label={t('kitchen:recipes.backToList')}
                            onPress={back.leave}
                        />
                    }
                />
            </Stack>
        );
    }

    // Still reading, or already on the way to the recipe: the skeleton is the honest frame for both.
    if (record.isPending || recipeId !== null) {
        return (
            <FormSkeleton
                testID="kitchen-cooked-item-loading"
                partTestID="kitchen-cooked-item"
                sections={3}
            />
        );
    }

    const loadFailure = toFailure(record.error);
    const item: MealAdmin | ProductAdmin | undefined = record.data;
    if (loadFailure !== null || item === undefined) {
        return (
            <Stack space="lg" testID="kitchen-cooked-item-screen">
                <ErrorState
                    testID="kitchen-cooked-item-load-error"
                    failure={loadFailure ?? apiFailure('server', { retryable: true })}
                    title={t('kitchen:products.loadErrorTitle')}
                    onRetry={() => {
                        void record.refetch();
                    }}
                    retrying={record.isFetching}
                />
            </Stack>
        );
    }

    /*
     * Write the recipe's link onto *this* item — not a new one — then land on the recipe, carrying
     * the way back. The lock version is read fresh: the listing may have been saved a moment ago
     * by the same press, and its version moved with it. The link carries `recipeId` and the lock
     * version alone, so nothing else on the item can be cleared by it.
     */
    const linkToItem = (created: RecipeAdmin) => {
        const open = () => {
            router.replace(withQuery(`/kitchen/recipes/${String(created.id)}`, carried) as never);
        };
        const keepRecipe = () => {
            toast.show({
                testID: 'kitchen-cooked-item-listing-failed-toast',
                tone: 'warning',
                message: t('kitchen:recipes.listingFailedToast'),
            });
            open();
        };
        void record.refetch().then((fresh) => {
            const request = {
                lockVersion: (fresh.data ?? item).meta.lockVersion,
                recipeId: created.id,
            };
            if (isMeal) {
                linkMeal.mutate(
                    { mealId: MealId.unsafe(String(item.id)), request },
                    { onSuccess: open, onError: keepRecipe },
                );
            } else {
                linkProduct.mutate(
                    { productId: ProductId.unsafe(String(item.id)), request },
                    { onSuccess: open, onError: keepRecipe },
                );
            }
        }, keepRecipe);
    };

    /*
     * Saved as an item, with nothing made yet — every row the v6 import wrote, and any meal the
     * review queue finds with no recipe. It opens as the recipe page it is about to become: every
     * tab, the item's name already on the recipe, and its listing on Selling. The first Save
     * writes the listing, then the recipe, then the link between them, and lands on the recipe's
     * own address.
     */
    return (
        <RecipeEditScreen
            recipe="new"
            initialName={item.name}
            selfHref={`/kitchen/recipes/item/${String(item.id)}?kind=${itemType}`}
            initialTab={tab}
            backTo={`/kitchen/recipes?kind=${itemType}`}
            returnTo={returnTo}
            filing={{ initial: itemType, fixed: true, canSell: true, onSale: false }}
            packs={packsTab}
            onCreated={(created) => {
                linkToItem(created);
            }}
            sellsAs={{
                listing: {
                    description: item.description,
                    diets: item.dietClassifications,
                    tvaApplies: item.tvaApplies ?? false,
                },
                write: (text) =>
                    listingSync.write(
                        [
                            {
                                id: String(item.id),
                                itemType,
                                status: item.meta.status,
                                name: item.name,
                            },
                        ],
                        text,
                    ),
                publish: () => Promise.resolve(true),
            }}
        />
    );
}
