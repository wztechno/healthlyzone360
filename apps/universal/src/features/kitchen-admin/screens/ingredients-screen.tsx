import {
    Button,
    Cascade,
    ColumnPicker,
    DATA_TABLE_ROW_ICONS,
    DataTable,
    DataTableBody,
    Dialog,
    Icon,
    Inline,
    LayoutSwitch,
    LensBar,
    Select,
    Text,
    useColumnControls,
    useToast,
} from '@healthy360/design-system';
import type {
    ColumnControl,
    DataTableColumn,
    LensFigure,
    LensToken,
    MenuItem,
} from '@healthy360/design-system';
import type { IngredientAdmin, PublishableStatus } from '@healthy360/api-client/contracts';
import { INGREDIENT_DIETS } from '@healthy360/domain-types';
import { useFormatter, useLocale } from '@healthy360/i18n';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { CameraScanButton } from '../../../ui/camera-scan-button.tsx';
import { Gate, useCan } from '../../../access/gate.tsx';
import { pathnameOf } from '../../../navigation/return-to.ts';
import { useReturnTo } from '../../../navigation/use-return-to.ts';
import { PageBackPill } from '../../../shell/area-trail.tsx';
import {
    CATALOGUE_MANAGE_PERMISSION,
    CATALOGUE_VIEW_PERMISSION,
    INVENTORY_VIEW_COSTS_PERMISSION,
} from '../entity-registry.ts';
import { IngredientDetail } from '../catalogue/ingredient-detail.tsx';
import { CatalogueTransferActions } from '../catalogue/catalogue-transfer-actions.tsx';
import { ingredientImportGuide } from '../catalogue/import-guides.ts';
import { statusLensFigures, statusLensMix, statusLensTokens } from '../catalogue/lens-status.ts';
import { ingredientCard } from '../catalogue/list-cards.tsx';
import { listPrintJob, useListPrint } from '../catalogue/list-print.ts';
import {
    INGREDIENT_DEFAULT_COLUMNS,
    INGREDIENT_LOCKED_COLUMNS,
    ingredientColumns,
} from '../catalogue/ingredient-columns.tsx';
import type { IngredientListState, IngredientSortKey } from '../catalogue/use-ingredient-list.ts';
import { useIngredientList } from '../catalogue/use-ingredient-list.ts';
import {
    INGREDIENT_STATUS_FILTERS,
    dietClassificationKey,
    displayName,
    humaniseCode,
    ingredientRowTestId,
    statusShortKey,
} from '../format.ts';
import { useListLayout } from '../list-memory.ts';

/**
 * `/kitchen/ingredients` — the ingredient list, as `Catalogue.dc.html` draws it.
 *
 * ```
 * Kitchen workspace › Ingredients                 <- drawn by the shell, not here
 * ┌ All │ ● Published ● Draft │ ● Missing Arabic ● Uncosted      Import Export [+ New] ┐
 * ├▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆▆┤
 * └ [Category All ▾] [ ⌕ Search ingredients ] [Status: Draft ×]   18 of 306  Clear │ ⫴ ┘
 * REF.   DESIGNATION   CATEGORY  UNIT  UNIT PRICE  ALLERGENS  STATUS  UPDATED   ⋯
 * Showing 1–25 of 306                                              [ ‹ 1 2 3 › ]
 * ```
 *
 * Four parts, in this order, and nothing else. Every control on the page is `sm` — the smallest the
 * ladder offers — except the one primary, which is the `md` the design gives it. Those numbers are
 * only real under `DensityProvider value="compact"`, which `KitchenOpsShell` supplies; on the
 * customer ladder `sm` is the 44px touch floor and the whole page renders half again too tall.
 *
 * ## What is deliberately absent
 *
 * **No page title and no trail of its own.** The shell's trail already ends in "Ingredients" and
 * the nav rail has it highlighted; a 16px heading between them is the third time the word appears
 * in 40px of screen, and a second trail is two answers to "where am I".
 *
 * **No summary line.** Its four figures are the four cards. Drawing both would state "2 draft"
 * twice, sixteen pixels apart.
 *
 * **No density switch and no field chooser.** The list is fixed at `sm`, so the S/M/L set had
 * nothing to switch; every column the spec declares is drawn and the fitter drops the low-priority
 * ones by itself, so the `▽` had nothing to hide. `CatalogueToolbar` records the reasoning.
 *
 * ## Where each control lives
 *
 * **Sorting and filtering are on the column header** (§4.3): each header opens Sort ascending /
 * Sort descending, and Status and Category add their value list with a Clear. Those two filter
 * because those two are what the request carries — filtering the loaded page by unit or allergen
 * would narrow one page and misreport every page after it, which is a worse answer than no filter.
 *
 * **The status figures are filters.** All, Published and Draft set the status; Missing Arabic and
 * Uncosted are read-only because `IngredientAdminFilter` carries no parameter for either.
 *
 * **Import is drawn and disabled.** There is no import route and no import endpoint — the library
 * arrives through the seeder — so the button holds its place with the reason on it rather than
 * shipping one that 404s.
 *
 * ## How the page arrives
 *
 * The way every admin page arrives, and the page it was worked out on.
 *
 * 1. **The page enters.** The root is a `Cascade`: the three bands — cards, toolbar, list — each
 *    rise 8dp and fade in, 40ms apart, so the eye reads down the page the way it will be used.
 * 2. **Nothing moves while it loads.** The cards are drawn in full with a placeholder where each
 *    figure goes, and the list is `TableSkeleton` in the table's own frame. Both are their loaded
 *    height, so the data landing moves nothing on the page.
 * 3. **The data lands.** The figures fade in inside their cards and the rows cascade into the
 *    frame (`DataTable` does this for every list). A later page of the pager cascades the same
 *    way; a re-sort does not, because a row that is already on the page has already arrived.
 *
 * Every step is `useMotion`'s: under reduced motion the page is drawn in its final place on the
 * first frame, and no step can leave a band invisible.
 */
export function IngredientsScreen({ view }: { readonly view?: string | undefined }) {
    return (
        <Gate
            area="kitchen"
            requirement={{ allOf: [CATALOGUE_VIEW_PERMISSION] }}
            testID="kitchen-ingredients"
        >
            <IngredientsList view={view} />
        </Gate>
    );
}

function IngredientsList({ view }: { readonly view?: string | undefined }) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const { locale } = useLocale();
    const toast = useToast();
    const canManage = useCan(CATALOGUE_MANAGE_PERMISSION);
    const canViewCosts = useCan(INVENTORY_VIEW_COSTS_PERMISSION);
    const list = useIngredientList(view);
    const [layout, setLayout] = useListLayout('kitchen.ingredients');
    const print = useListPrint();
    const router = useRouter();
    /*
     * Opened from another page — Requirements' "View ingredient" — the way back is a Back pill, in
     * the record's bar while it is open and above the list once it is closed. Nothing is drawn for
     * the list reached from the rail.
     */
    const asked = useLocalSearchParams<{ returnTo?: string }>();
    const back = useReturnTo(asked.returnTo, '/kitchen/ingredients');
    const backLabel =
        back.returnTo === null
            ? null
            : pathnameOf(back.returnTo) === '/kitchen/order-desk/requirements'
              ? t('kitchen:ops.supplyOrders.backToRequirements')
              : t('common:returnTo.previous');
    const backPill = (testID: string) =>
        backLabel === null ? undefined : (
            <PageBackPill testID={testID} label={backLabel} onPress={back.leave} />
        );
    // The table closes the toolbar's card only when it is drawn: loading, empty and failed lists
    // bring their own frames.
    const joined =
        layout === 'table' && !list.isPending && list.failure === null && list.rows.length > 0;

    /**
     * Code → the catalogue's own name for it, for both levels of the tree.
     *
     * The row carries codes; a reader wants names. `humaniseCode` was standing in for this and is
     * only convincing at the top level — it renders `baking-starch` as "Baking Starch" where the
     * category is called "Baking & Starch", and a leaf code like `sauce-cold-sauce-dip` as "Sauce
     * Cold Sauce Dip", which is not the name of anything. It stays as the fallback for a code the
     * tree does not know.
     */
    const categoryName = useMemo(() => {
        const names = new Map(
            list.categoryTree.map((entry) => [entry.code, displayName(entry.name, locale).value]),
        );
        return (code: string): string => names.get(code) ?? humaniseCode(code);
    }, [list.categoryTree, locale]);

    const columns = useMemo(
        () => ingredientColumns({ t, locale, formatter, categoryName }),
        [t, locale, formatter, categoryName],
    );

    const controls = useColumnControls<IngredientAdmin, DataTableColumn<IngredientAdmin>>(
        list.rows,
        columns.map((column) => ({
            ...column,
            ...columnControl(column.key, list, t, locale),
        })),
        'kitchen-ingredients',
        {
            sort: {
                key: list.sortKey,
                direction: list.sortDirection,
                onChange: (key, direction) => {
                    if (isIngredientSortKey(key)) list.setSort(key, direction);
                },
            },
            // Every field is a column; the reader keeps up to seven of them — the six the board
            // draws, plus Diets, which a recipe's own diets are worked out from.
            picker: {
                defaults: INGREDIENT_DEFAULT_COLUMNS,
                locked: INGREDIENT_LOCKED_COLUMNS,
                max: INGREDIENT_DEFAULT_COLUMNS.length,
            },
        },
    );

    /*
     * View opens as a pop-up over the list (`View as a pop-up`, 2026-11-07). `list.viewing` already
     * holds the full `IngredientAdmin` the row was drawn from, so this costs no second fetch, and
     * closing it leaves the list's page, sort and filters as they were. It is still an address —
     * `?view=` names it, so the editor it opens comes back to it (`use-viewed-record.ts`).
     */
    const openIncomplete = () => {
        router.push('/kitchen/ingredients/incomplete');
    };
    const viewing = list.viewing;
    const viewPopup =
        viewing === null ? null : (
            <IngredientDetail
                testID="kitchen-ingredients-detail"
                ingredient={viewing}
                categoryName={categoryName}
                onBack={list.closeView}
                leading={backPill('kitchen-ingredients-detail-back')}
                onPrintLabel={() => {
                    router.push(`/kitchen/ingredients/${String(viewing.id)}/label`);
                }}
                {...(canManage ? { onEdit: () => list.openEditor(String(viewing.id)) } : {})}
            />
        );

    return (
        <Cascade space="md" testID="kitchen-ingredients-screen">
            {backLabel === null ? null : (
                <View className="flex-row">{backPill('kitchen-ingredients-back')}</View>
            )}
            {/*
             * One block, so the toolbar card runs straight on into the table: the figures and the
             * actions stand on the page, and the query row is the top of the list's card
             * (`LensBar`), as the Ingredients board draws it.
             */}
            <View className={joined ? 'z-10' : 'z-10 gap-4'}>
                <LensBar
                    testID="kitchen-ingredients-toolbar"
                    joined={joined}
                    label={t('kitchen:lens.label')}
                    figures={lensFigures(list, canViewCosts, t)}
                    {...statusLensMix(list, t)}
                    scope={
                        <Select<string>
                            trigger="pill"
                            testID="kitchen-ingredients-category"
                            label={t('kitchen:toolbar.categoryLabel')}
                            value={list.category ?? ALL_SCOPE}
                            onChange={(next) => {
                                list.setCategory(next === ALL_SCOPE ? null : next);
                            }}
                            options={[
                                { value: ALL_SCOPE, label: t('kitchen:toolbar.statusAll') },
                                ...list.categories.map((entry) => ({
                                    value: entry.code,
                                    label: categoryName(entry.code),
                                })),
                            ]}
                        />
                    }
                    search={list.query}
                    onSearchChange={list.setQuery}
                    // A camera read goes into the search box: the server matches a code there as well
                    // as a name, which is also how a keyboard-wedge scan already works.
                    scanAction={
                        <CameraScanButton
                            testID="kitchen-ingredients-toolbar-camera"
                            onScan={(scan) => {
                                list.setQuery(scan.data);
                            }}
                        />
                    }
                    searchLabel={t('kitchen:toolbar.searchLabel')}
                    searchPlaceholder={t('kitchen:toolbar.searchIngredients')}
                    tokens={lensTokens(list, t, locale)}
                    result={
                        list.total === null
                            ? null
                            : t('kitchen:lens.result', { shown: list.shown, total: list.total })
                    }
                    clearLabel={t('kitchen:lens.clear')}
                    // A chosen category counts too: Clear takes it back to All, as Quality
                    // control and Supply orders reset their own scope.
                    {...(list.trimmed === '' &&
                    list.statuses.length === 0 &&
                    list.allergen === null &&
                    list.diet === null &&
                    !list.incomplete &&
                    !list.uncosted &&
                    list.category === null
                        ? {}
                        : {
                              onClear: () => {
                                  list.setQuery('');
                                  list.setStatuses([]);
                                  list.setAllergen(null);
                                  list.setDiet(null);
                                  list.setIncomplete(false);
                                  list.setUncosted(false);
                                  list.setCategory(null);
                              },
                          })}
                    trailing={(narrow) => (
                        <LayoutSwitch
                            testID="kitchen-ingredients-layout"
                            value={layout}
                            onChange={setLayout}
                            picker={<ColumnPicker {...controls.picker} compact={narrow} />}
                        />
                    )}
                    actions={
                        <Inline space="xs" align="center">
                            {canManage && list.incomplete && list.incompleteCount > 0 ? (
                                <Button
                                    testID="kitchen-ingredients-review-incomplete"
                                    variant="secondary"
                                    label={t('kitchen:incomplete.open', {
                                        count: list.incompleteCount,
                                    })}
                                    onPress={openIncomplete}
                                />
                            ) : null}
                            {canManage ? (
                                <CatalogueTransferActions
                                    testID="kitchen-ingredients-toolbar"
                                    importGuide={ingredientImportGuide(
                                        list.categoryTree.map((entry) => entry.code),
                                        list.allergenClasses.map((entry) => String(entry.code)),
                                    )}
                                    onReviewIncomplete={openIncomplete}
                                    exportMenu={{
                                        excel: {
                                            load: (repositories) =>
                                                repositories.kitchenAdmin.exportIngredients(
                                                    list.filter,
                                                ),
                                            fallbackName: 'ingredients.xlsx',
                                        },
                                        pdf: [
                                            {
                                                key: 'pdf',
                                                label: t('kitchen:transfer.export.pdf'),
                                                disabled: list.countsPending,
                                                onSelect: () => {
                                                    print.start(
                                                        listPrintJob({
                                                            resource: 'ingredients',
                                                            title: t(
                                                                'kitchen:transfer.ingredients.printTitle',
                                                            ),
                                                            columns: controls.columns,
                                                            rows: list.everyRow,
                                                            // The whole-set read drops the sort, so it is
                                                            // put back here, by every column the header
                                                            // could have sorted on.
                                                            sort: {
                                                                key: list.sortKey,
                                                                direction: list.sortDirection,
                                                                from: columns,
                                                            },
                                                        }),
                                                    );
                                                },
                                            },
                                        ],
                                    }}
                                />
                            ) : null}
                            {canManage ? (
                                <Button
                                    testID="kitchen-ingredients-toolbar-create"
                                    label={t('kitchen:toolbar.create')}
                                    iconStart={<Icon name="plus" size="sm" />}
                                    onPress={list.createNew}
                                />
                            ) : null}
                        </Inline>
                    }
                />

                <DataTableBody
                    testID="kitchen-ingredients"
                    list={list}
                    empty={{
                        title: t('kitchen:list.emptyTitle'),
                        body: t('kitchen:list.emptyBody'),
                    }}
                    filteredEmpty={{
                        title: t('kitchen:list.filteredEmptyTitle'),
                        body: t('kitchen:list.filteredEmptyBody'),
                    }}
                    create={
                        canManage
                            ? { label: t('kitchen:toolbar.create'), onPress: list.createNew }
                            : undefined
                    }
                >
                    <DataTable
                        testID="kitchen-ingredients-table"
                        joined
                        cards={
                            layout === 'cards'
                                ? {
                                      testID: 'kitchen-ingredients-cards',
                                      card: (row) =>
                                          ingredientCard(row, { t, locale, columns, categoryName }),
                                  }
                                : undefined
                        }
                        label={t('kitchen:list.caption')}
                        columns={controls.columns}
                        rows={list.rows}
                        rowKey={(row) => String(row.id)}
                        // Fixed, not switchable: the S/M/L control is gone.
                        density="sm"
                        highlightedId={list.lastOpenedId}
                        onRowPress={(row) => {
                            list.openView(row);
                        }}
                        rowActionsLabel={t('kitchen:list.rowActions')}
                        // View, Edit, Archive, in the design's order, behind the row's ⋯.
                        rowActions={(row): readonly MenuItem[] => [
                            {
                                key: 'view',
                                label: t('kitchen:list.view'),
                                icon: DATA_TABLE_ROW_ICONS.view,
                                testID: `${ingredientRowTestId(row.id)}-view`,
                                onSelect: () => {
                                    list.openView(row);
                                },
                            },
                            ...(canManage
                                ? [
                                      {
                                          key: 'edit',
                                          label: t('kitchen:catalogue.edit'),
                                          icon: DATA_TABLE_ROW_ICONS.edit,
                                          testID: `${ingredientRowTestId(row.id)}-open`,
                                          onSelect: () => {
                                              list.openEditor(String(row.id));
                                          },
                                      },
                                  ]
                                : []),
                            // The label page says for itself when there is no kitchen code to print.
                            {
                                key: 'print-label',
                                label: t('kitchen:barcodes.printLabel'),
                                icon: 'tag',
                                testID: `${ingredientRowTestId(row.id)}-print-label`,
                                onSelect: () => {
                                    router.push(`/kitchen/ingredients/${String(row.id)}/label`);
                                },
                            },
                            /*
                             * Archive is *drawn* wherever the reader could plausibly want it and
                             * *enabled* only where the server would accept it.
                             *
                             * It used to be omitted entirely on a row the server would refuse —
                             * every platform-library row, which is most of the 306 — so the action
                             * column held two buttons on some rows and three on others and a reader
                             * had no way to tell whether Archive was missing because this row
                             * cannot be archived or because the feature was not there. Rendering it
                             * disabled answers that: the control is where it always is, and it does
                             * not fire a request the server will 403.
                             *
                             * The permission is still a hard gate, because an action a role cannot
                             * perform at all is not a disabled control, it is somebody else's
                             * button.
                             */
                            ...(canManage
                                ? [
                                      {
                                          key: 'archive',
                                          label: t('kitchen:list.archive'),
                                          icon: DATA_TABLE_ROW_ICONS.archive,
                                          tone: 'danger' as const,
                                          disabled:
                                              !row.isEditable || row.meta.status === 'retired',
                                          testID: `${ingredientRowTestId(row.id)}-archive`,
                                          onSelect: () => {
                                              list.askToArchive(row);
                                          },
                                      },
                                  ]
                                : []),
                        ]}
                    />
                </DataTableBody>
            </View>

            <Dialog
                look="card"
                testID="kitchen-ingredients-archive-dialog"
                open={list.archiving !== null}
                onClose={list.cancelArchive}
                title={t('kitchen:editor.archiveTitle')}
                description={t('kitchen:editor.archiveBody')}
                actions={
                    <>
                        <Button
                            testID="kitchen-ingredients-archive-cancel"
                            variant="quiet"
                            label={t('kitchen:common.cancel')}
                            onPress={list.cancelArchive}
                        />
                        <Button
                            testID="kitchen-ingredients-archive-confirm"
                            variant="danger"
                            label={t('kitchen:editor.archiveConfirm')}
                            loading={list.isArchivePending}
                            onPress={() => {
                                list.confirmArchive((name) => {
                                    toast.show({
                                        testID: 'kitchen-ingredients-archived-toast',
                                        tone: 'success',
                                        message: t('kitchen:list.archivedToast', { name }),
                                    });
                                });
                            }}
                        />
                    </>
                }
            >
                {list.archiveFailure === null ? null : (
                    <Text testID="kitchen-ingredients-archive-error" tone="danger">
                        {list.archiveFailure.message ?? t('kitchen:list.archiveFailed')}
                    </Text>
                )}
            </Dialog>

            {viewPopup}
        </Cascade>
    );
}

/** The Category picker's "every category" — a value no category code can take. */
const ALL_SCOPE = '*';

/**
 * The Lens bar's figures: All · Published · Draft, then Uncosted. Uncosted narrows the list on
 * the client (`useIngredientList`), and pressing it again lets go; it counts the rows the list
 * shows — the status included — like the cards did.
 */
function lensFigures(
    list: IngredientListState,
    canViewCosts: boolean,
    t: TFunction,
): readonly LensFigure[] {
    const counted = (count: number) => (list.countsPending ? null : count);
    return [
        ...statusLensFigures(list, t, {
            allLabel: t('kitchen:lens.allIngredients'),
        }),
        // A member who may not see costs is served no price at all, which is not "none has one".
        ...(canViewCosts
            ? [
                  {
                      key: 'uncosted',
                      separated: true,
                      label: t('kitchen:list.statUnpriced'),
                      value: counted(list.uncostedCount),
                      tone: 'warning' as const,
                      active: list.uncosted,
                      onPress: () => {
                          list.setUncosted(!list.uncosted);
                      },
                      accessibilityLabel: t('kitchen:lens.uncostedAction'),
                  },
              ]
            : []),
        // Only while there is one: a chip that reads 0 on most days costs the actions their line.
        ...(list.incomplete || list.incompleteCount > 0
            ? [
                  {
                      key: 'incomplete',
                      label: t('kitchen:list.statIncomplete'),
                      value: counted(list.incompleteCount),
                      tone: 'warning' as const,
                      active: list.incomplete,
                      onPress: () => {
                          list.setIncomplete(!list.incomplete);
                      },
                      accessibilityLabel: t('kitchen:lens.incompleteAction'),
                  },
              ]
            : []),
    ];
}

/** The filters in force besides the search and the category — each one removable on its own. */
function lensTokens(list: IngredientListState, t: TFunction, locale: string): readonly LensToken[] {
    const allergen =
        list.allergen === null
            ? undefined
            : list.allergenClasses.find((entry) => entry.code === list.allergen);
    const allergenLabel =
        list.allergen === null
            ? null
            : t('kitchen:lens.token', {
                  label: t('kitchen:recipes.columnAllergens'),
                  value:
                      allergen === undefined
                          ? list.allergen
                          : displayName(allergen.name, locale).value,
              });

    const uncostedLabel = t('kitchen:list.statUnpriced');
    const dietLabel =
        list.diet === null
            ? null
            : t('kitchen:lens.token', {
                  label: t('kitchen:list.columnDiets'),
                  value: t(dietClassificationKey(list.diet)),
              });

    const incompleteLabel = t('kitchen:list.statIncomplete');

    return [
        ...statusLensTokens(list, t),
        ...(list.incomplete
            ? [
                  {
                      key: 'incomplete',
                      label: incompleteLabel,
                      removeLabel: t('kitchen:toolbar.removeFilter', { filter: incompleteLabel }),
                      onRemove: () => {
                          list.setIncomplete(false);
                      },
                  },
              ]
            : []),
        ...(list.uncosted
            ? [
                  {
                      key: 'uncosted',
                      label: uncostedLabel,
                      removeLabel: t('kitchen:toolbar.removeFilter', { filter: uncostedLabel }),
                      onRemove: () => {
                          list.setUncosted(false);
                      },
                  },
              ]
            : []),
        ...(allergenLabel === null
            ? []
            : [
                  {
                      key: 'allergen',
                      label: allergenLabel,
                      removeLabel: t('kitchen:toolbar.removeFilter', { filter: allergenLabel }),
                      onRemove: () => {
                          list.setAllergen(null);
                      },
                  },
              ]),
        ...(dietLabel === null
            ? []
            : [
                  {
                      key: 'diet',
                      label: dietLabel,
                      removeLabel: t('kitchen:toolbar.removeFilter', { filter: dietLabel }),
                      onRemove: () => {
                          list.setDiet(null);
                      },
                  },
              ]),
    ];
}

/**
 * The record, as the read-only panel lists it.
 *
 * The same values the row already carries plus the three the row has no track for — the purchase
 * unit, the composition note and who last touched it. `updatedByName` in particular is here rather
 * than in the list because it is a fact about *a* record, and a 72px Updated column that tried to
 * hold "by Farah Haddad" either truncated a person's name or doubled every row's height.
 *
 * Absent values render the dash rather than being dropped: a panel whose rows change position
 * depending on what is filled in cannot be scanned twice the same way.
 */

/**
 * What one column's header does — handed to `useColumnControls`, which draws it.
 *
 * Sorting and every filter stay on the list hook, and so on the request: `IngredientAdminFilter` is
 * paged, and narrowing the loaded page by unit or price would misreport every page after it. That is
 * why only Status, Category and Allergens filter, and why their state is `external`.
 *
 * Status offers all four, including Archived, which is what makes it fine for the toolbar's segments
 * to name only three. Allergens offers every class the platform declares, not only the ones on the
 * loaded page — the eighteen rows in front of you carry four classes between them, and a menu that
 * offered four would make the other ten look as though nothing declares them.
 */
function columnControl(
    key: string,
    list: IngredientListState,
    t: TFunction,
    locale: string,
): ColumnControl<IngredientAdmin> {
    if (key === 'status') {
        return {
            sort: 'external',
            filter: {
                values: () =>
                    INGREDIENT_STATUS_FILTERS.map((status: PublishableStatus) => ({
                        key: status,
                        label: t(statusShortKey(status)),
                    })),
                external: {
                    value: list.statuses[0] ?? null,
                    onChange: (next) => {
                        list.setStatuses(next === null ? [] : [next as PublishableStatus]);
                    },
                },
            },
        };
    }

    if (key === 'allergens') {
        return {
            filter: {
                values: () =>
                    list.allergenClasses.map((entry) => ({
                        key: entry.code,
                        label: displayName(entry.name, locale).value,
                    })),
                external: {
                    value: list.allergen,
                    onChange: (next) => {
                        list.setAllergen(
                            next === null
                                ? null
                                : (list.allergenClasses.find((entry) => entry.code === next)
                                      ?.code ?? null),
                        );
                    },
                },
            },
        };
    }

    if (key === 'diets') {
        return {
            filter: {
                values: () =>
                    INGREDIENT_DIETS.map((diet) => ({
                        key: diet,
                        label: t(dietClassificationKey(diet)),
                    })),
                external: {
                    value: list.diet,
                    onChange: (next) => {
                        list.setDiet(INGREDIENT_DIETS.find((diet) => diet === next) ?? null);
                    },
                },
            },
        };
    }

    if (key === 'category') {
        return {
            sort: 'external',
            filter: {
                // The catalogue's own names now that the tree is on the contract — `humaniseCode`
                // renders `baking-starch` as "Baking Starch" where the category is "Baking & Starch".
                values: () =>
                    list.categories.map((entry) => ({
                        key: entry.code,
                        label: displayName(entry.name, locale).value,
                    })),
                external: {
                    value: list.category,
                    onChange: (next) => {
                        list.setCategory(next);
                    },
                },
            },
        };
    }

    return isIngredientSortKey(key) ? { sort: 'external' } : {};
}

function isIngredientSortKey(key: string): key is IngredientSortKey {
    return (
        key === 'reference' ||
        key === 'name' ||
        key === 'category' ||
        key === 'unit' ||
        key === 'unitPrice' ||
        key === 'status' ||
        key === 'updatedAt'
    );
}
