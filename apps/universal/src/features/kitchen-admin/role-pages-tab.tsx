import { Badge, Callout, Inline, Text } from '@healthy360/design-system';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { pageSections, setExtra, setPage, unmappedCodes } from './page-permissions.ts';
import type { PageLevel, RoleAccess } from './page-permissions.ts';
import {
    MatrixBand,
    MatrixCell,
    MatrixFrame,
    MatrixHeader,
    MatrixNone,
    MatrixRow,
    MatrixSlot,
    useMatrixFloor,
} from './role-matrix.tsx';

/**
 * The Pages step — what a role can reach, said in screens rather than in codes, as a matrix.
 *
 * ```
 * Page                    View   Edit   Also allowed
 * ──────────────────────────────────────────────────────
 * Orders                                         <- band
 * Order book              [✓]    [✓]    [✓ New sale]
 * Edit is shared with: Cash
 * ```
 *
 * A row per page under its sidebar section, a tick for View and a tick for Edit. No access is
 * neither ticked — it has no column of its own. The ticks still set one level through
 * `setPage`: Edit on brings View with it, View off takes Edit with it, Edit off leaves View.
 * A page that has no Edit level draws a dash in that column rather than a box that could never be
 * ticked; the supply-order book, whose one code opens and writes it, draws its dash under View. The
 * three extras (New sale, New customer, Unpriced receipts) are chips in the last column of the page
 * they belong to.
 *
 * It holds no state of its own. The whole matrix is derived from the role's access on every render.
 * View moves one page alone; Edit moves every shown page on the same code, which the row names. A
 * page hidden while others still read its data says so: the screen is gone, the data is not.
 *
 * The callout at the foot is the other half of that honesty. Twenty-odd codes — the publish three,
 * the customer-contact one, the own-scope six — are on no page and cannot be changed here. They are
 * listed rather than hidden, because a role editor that silently held something back would be
 * exactly as untrustworthy as one that silently dropped it.
 */

export interface RolePagesTabProps {
    readonly access: RoleAccess;
    readonly onChange: (access: RoleAccess) => void;
    readonly disabled?: boolean | undefined;
    readonly testID: string;
}

/** The two ticked levels. None is no tick at all, so it has no column. */
type TickLevel = Exclude<PageLevel, 'none'>;

const TICK_COLUMNS: readonly TickLevel[] = ['view', 'manage'];

/** Also allowed holds named chips — up to two on one page — so it takes two tracks. */
const EXTRAS_WEIGHT = 2;

export function RolePagesTab({ access, onChange, disabled = false, testID }: RolePagesTabProps) {
    const { t } = useTranslation();

    const sections = pageSections(access);
    const unmapped = unmappedCodes(access.codes);

    const columns = [
        ...TICK_COLUMNS.map((level) => ({
            key: level,
            label: t(`accessAdmin:pages.levels.${level}` as never),
        })),
        { key: 'extras', label: t('accessAdmin:pages.columns.extras'), weight: EXTRAS_WEIGHT },
    ];

    const floor = useMatrixFloor([...TICK_COLUMNS.map(() => 1), EXTRAS_WEIGHT]);

    return (
        <View testID={testID} className="z-auto flex-col gap-base">
            <MatrixFrame
                testID={`${testID}-matrix`}
                label={t('accessAdmin:pages.tableLabel')}
                floor={floor}
            >
                <MatrixHeader rowHeader={t('accessAdmin:pages.columns.page')} columns={columns} />

                {sections.map((section) => (
                    <Fragment key={section.group}>
                        <MatrixBand
                            testID={`${testID}-group-${section.group}`}
                            label={t(`kitchen:nav.groups.${section.group}` as never)}
                        />

                        {section.rows.map((row) => {
                            const rowTestID = `${testID}-${row.family.key}`;
                            const pageName = t(row.family.nameKey as never);
                            const hasView = row.levels.includes('view');
                            const hasEdit = row.levels.includes('manage');
                            const viewOn = hasView && row.level !== 'none';
                            const editOn = row.level === 'manage';
                            const cellLabel = (level: TickLevel) =>
                                t('accessAdmin:pages.cellLabel', {
                                    page: pageName,
                                    level: t(`accessAdmin:pages.levels.${level}` as never),
                                });
                            const names = (pages: typeof row.dataUsedBy) =>
                                pages.map((page) => t(page.nameKey as never)).join(', ');
                            const setLevel = (level: PageLevel) => {
                                onChange(setPage(access, row.family, level));
                            };

                            return (
                                <MatrixRow
                                    key={row.family.key}
                                    testID={rowTestID}
                                    title={pageName}
                                    caption={
                                        row.dataUsedBy.length > 0 ? (
                                            <Text
                                                variant="caption"
                                                tone="secondary"
                                                testID={`${rowTestID}-data-used-by`}
                                            >
                                                {t('accessAdmin:pages.dataUsedBy', {
                                                    pages: names(row.dataUsedBy),
                                                })}
                                            </Text>
                                        ) : row.sharesEditWith.length > 0 ? (
                                            <Text
                                                variant="caption"
                                                tone="secondary"
                                                testID={`${rowTestID}-shares-edit`}
                                            >
                                                {t('accessAdmin:pages.sharesEditWith', {
                                                    pages: names(row.sharesEditWith),
                                                })}
                                            </Text>
                                        ) : null
                                    }
                                >
                                    <MatrixSlot>
                                        {hasView ? (
                                            <MatrixCell
                                                testID={`${rowTestID}-view`}
                                                on={viewOn}
                                                label={cellLabel('view')}
                                                disabled={disabled}
                                                onPress={() => {
                                                    setLevel(viewOn ? 'none' : 'view');
                                                }}
                                            />
                                        ) : (
                                            <MatrixNone />
                                        )}
                                    </MatrixSlot>

                                    <MatrixSlot>
                                        {hasEdit ? (
                                            <MatrixCell
                                                testID={`${rowTestID}-edit`}
                                                on={editOn}
                                                label={cellLabel('manage')}
                                                disabled={disabled}
                                                onPress={() => {
                                                    // Off again drops to View where the page has
                                                    // one, and to nothing where it does not.
                                                    setLevel(
                                                        editOn
                                                            ? hasView
                                                                ? 'view'
                                                                : 'none'
                                                            : 'manage',
                                                    );
                                                }}
                                            />
                                        ) : (
                                            <MatrixNone />
                                        )}
                                    </MatrixSlot>

                                    <MatrixSlot
                                        testID={`${rowTestID}-extras`}
                                        weight={EXTRAS_WEIGHT}
                                    >
                                        {row.extras.length === 0 ? (
                                            <MatrixNone />
                                        ) : (
                                            row.extras.map(({ extra, enabled }) => (
                                                <MatrixCell
                                                    key={extra.key}
                                                    testID={`${rowTestID}-extra-${extra.key}`}
                                                    on={enabled}
                                                    word={t(extra.nameKey as never)}
                                                    label={t(extra.nameKey as never)}
                                                    disabled={disabled}
                                                    onPress={() => {
                                                        onChange(setExtra(access, extra, !enabled));
                                                    }}
                                                />
                                            ))
                                        )}
                                    </MatrixSlot>
                                </MatrixRow>
                            );
                        })}
                    </Fragment>
                ))}
            </MatrixFrame>

            {unmapped.length === 0 ? null : (
                <Callout
                    testID={`${testID}-unmapped`}
                    tone="info"
                    title={t('accessAdmin:pages.unmappedHeading')}
                    body={t('accessAdmin:pages.unmappedHint')}
                >
                    <Inline space="xs" align="center" wrap>
                        <Text variant="caption" testID={`${testID}-unmapped-count`}>
                            {t('accessAdmin:pages.unmappedCount', { count: unmapped.length })}
                        </Text>
                        {unmapped.map((code) => (
                            <Badge
                                key={code}
                                variant="label"
                                tone="neutral"
                                testID={`${testID}-unmapped-${code}`}
                                label={t(`accessAdmin:codes.${code}.name` as never, {
                                    defaultValue: code,
                                })}
                            />
                        ))}
                    </Inline>
                </Callout>
            )}
        </View>
    );
}
