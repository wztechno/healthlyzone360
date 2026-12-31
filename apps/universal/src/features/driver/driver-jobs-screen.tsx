import { DELIVERY_FAILURE_REASONS } from '@healthy360/api-client/contracts';
import type {
    DeliveryFailureReason,
    DriverJob,
    DriverJobDelivery,
} from '@healthy360/api-client/contracts';
import {
    Badge,
    Button,
    Callout,
    Card,
    Dialog,
    Drawer,
    EmptyState,
    ErrorState,
    FilterChip,
    Heading,
    Icon,
    InfoTip,
    Inline,
    Skeleton,
    Stack,
    Text,
    TextInputField,
    useBreakpoint,
    useToast,
} from '@healthy360/design-system';
import type { BadgeTone, IconName } from '@healthy360/design-system';
import { minorAmountToInput, minorUnitExponent, parseMinorAmount } from '@healthy360/domain-types';
import { useFormatter, useLocale } from '@healthy360/i18n';
import type { Formatter } from '@healthy360/i18n';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';

import { Gate, useCan } from '../../access/gate.tsx';
import {
    toFailure,
    useClaimDriverJobMutation,
    useDeliverDriverJobMutation,
    useFailDriverJobMutation,
    usePickUpDriverJobMutation,
    useDriverJobsQuery,
} from '../../data/driver-jobs-hooks.ts';
import { DELIVERY_TAKE_UNASSIGNED_PERMISSION } from '../kitchen-admin/entity-registry.ts';
import { useOnlineStatus } from '../../online/online-status.tsx';
// The customer surfaces' inline link: role link, a 44px target, accent ink (a phone surface too).
import { TextLink } from '../catalogue/plan-controls.tsx';

/**
 * `/driver` — one driver's run sheet, and the stamp that closes a job.
 *
 * ## Whose jobs these are is not a question this screen asks
 *
 * `GET /driver/jobs` answers the signed-in driver's own live work, plus the unassigned pool below
 * it (see "The pool"). The narrowing
 * is `where driver_user_id = me`, which is ownership rather than authority, and it is why the two
 * driver routes carry no permission code at all. So there is no filter here, no branch picker and
 * no driver selector — not as a simplification, but because the endpoint has no parameter that
 * could express one. The area gate (auth, verified, an organisation) is the whole guard, and
 * `AreaShell` already applies it; the `Gate` below repeats it so the screen refuses on its own
 * terms when it is rendered outside the shell.
 *
 * ## What a row says
 *
 * The number printed on the bag, both status axes, where the food is going in enough detail to find
 * a door, when the run was handed over, who to ask for and the number to ring when the building
 * still cannot be found, and the cash to collect. That is what somebody standing next to a van needs
 * and it is the whole of what the wire carries. The amount is the order's total less what has
 * already been received, drawn on a cash order that still owes something; a WISH order has nothing
 * to collect at the door. `driverUserId` is absent, because it would say "you" on every row.
 *
 * **The allergens on the order are named, with the order's own note.** Whoever takes the bag at the
 * door may need to hear it. A saved profile's notes and severity stay with the kitchen, and the wire
 * does not carry them, so this banner is one tone for every order. The order's free note does reach
 * it: a walk-in has no profile, and the note is all the allergy record it has (owner, 3 Nov 2026).
 *
 * **The heading falls back visibly.** `orderNumber` is nullable on the wire, so a job without one
 * shows the order identifier — which is what this screen showed on every row before the number
 * existed. The fallback is made here rather than in the mapper on purpose: "this job carries no
 * number" is a fact worth keeping, and a mapper that substituted the identifier would hand every
 * screen a UUID wearing the name of a reference somebody could read aloud.
 *
 * **The address is drawn from what was recorded and nothing else.** Every part of the snapshot is
 * nullable and the nulls are ordinary — an order placed before the snapshot was widened has no
 * floor, a kitchen that has not named its slots has no window — so an absent part is simply not
 * drawn. A labelled empty line for a floor nobody wrote down is noise on a phone held one-handed in
 * a stairwell. It is also the address **as the order recorded it**, never the customer's address
 * book as it stands now: a customer who moved at eight o'clock has not changed where tonight's food
 * is going.
 *
 * Both statuses are shown because they are two different facts. `status` is where dispatch thinks
 * the job is; `trackingStatus` is what the customer has already been told. "Assigned but not yet
 * collected" and "collected" are one dispatch state and two promises, and a driver deciding what to
 * do next needs the second as much as the first.
 *
 * ## Delivering says what was collected, and the dialog is why it is not a single tap
 *
 * The write is irreversible and there is no undo. A bare button on a phone in a pocket would close
 * jobs by accident, so the action opens a confirmation, which is also where the driver says what
 * they took. The field opens on the amount due and they change it if the customer paid less; what
 * they say becomes a receipt against them. Zero needs a note, because it tells a manager something
 * went wrong at the door. A paid order asks nothing, and a WISH order hides the field.
 *
 * After a successful stamp the run sheet re-reads and the job leaves the list, because the endpoint
 * excludes terminal jobs, and a toast says so — once the server has answered, never before.
 *
 * ## A run that could not be delivered
 *
 * Beside Mark delivered sits **Could not deliver**, with a reason and an optional note. The order
 * stays open for a manager to send out again or close, nothing is collected, and the job leaves the
 * sheet.
 *
 * ## Picked up comes first (HA-19)
 *
 * A run the driver holds but has not collected offers **Picked up**, not Mark delivered: pressing it
 * is what tells the customer their food is on the road. Only a run that is `in_transit` offers
 * Mark delivered. Picked up is a single tap, and it waits for the kitchen: until the order is marked
 * ready the card says so instead of offering it (HA-28), because a run can be given to a driver days
 * ahead of a scheduled order.
 *
 * ## Phone first
 *
 * One column below `lg`. This is the only screen in the application whose device is known: it
 * is used one-handed, outdoors, while somebody is holding a bag. From `lg` the same cards sit in a
 * board instead — figures on top, then Waiting for the kitchen, Ready to pick up, On the road and
 * the pool as four lanes (option A of the "Deliveries — to design" canvas, 23 Nov 2026), because a
 * desk or tablet left the phone column floating in empty space. So every row is a card with a
 * full-width action rather than a table with a row menu, and the card itself is **not** pressable —
 * a card that takes `onPress` around a button is an axe `nested-interactive` violation and, worse,
 * a target that closes a delivery when a thumb misses the button.
 *
 * ## The pool, and claiming from it
 *
 * Under the caller's own runs sits **Available runs**: confirmed deliveries nobody has been given
 * yet. There is no driver role, so anybody on this screen may claim one; the first tap wins and the
 * second is told somebody else got there (`resource.conflict`). Either way the sheet re-reads, so a
 * claimed run moves up into the caller's list and a lost one simply leaves the pool. Claiming is
 * not a confirmation dialog: it is reversible by the dispatcher, and it is the one action here a
 * driver should be able to take with a thumb while walking to the van.
 *
 * ## Live-ness
 *
 * The list polls every {@link DRIVER_POLL_MS} while the screen is mounted and the device is online,
 * so a job assigned to a driver who is already out appears without them thinking to pull it down.
 * The interval stops while offline for the reason the kitchen display's does — an interval firing
 * into a dead network is retries nobody asked for — and this is the surface that meets a dead
 * network most.
 */

/**
 * Poll cadence for the run sheet.
 *
 * The same fifteen seconds as `features/kds/kds-tickets-screen.tsx`'s `KDS_POLL_MS`, and the same
 * argument: short enough that new work reaches the person before anybody wonders, long enough that
 * a device left on all day is not making six requests a minute.
 *
 * Declared here rather than imported from that module on purpose. The `driver` build family
 * compiles the driver area alone (`MODE_ROUTE_AREAS.driver`), and importing a constant out of the
 * kitchen display's screen file would pull that screen — and the order book, formatters and
 * entity registry behind it — into a phone bundle that has no use for any of it.
 */
export const DRIVER_POLL_MS = 15_000;

/**
 * The area's name in the reader's own language, or the other one, or nothing.
 *
 * Four lines here rather than `kitchen-admin/format.ts`'s `displayName` for the reason the poll
 * cadence is declared here rather than imported: the `driver` build family compiles this area alone,
 * and that module pulls the catalogue's contracts, the nutrition package and the design system's
 * badge vocabulary in behind it — a large amount of kitchen for one string on a phone.
 *
 * It also answers a different question. `displayName` takes a `LocalisedText` whose two sides are
 * non-null strings and reports whether it fell back, because an admin editing a catalogue row needs
 * to know a translation is missing. Both sides are nullable here and a driver can do nothing about
 * either, so the fallback is silent and `null` means the order recorded no area at all.
 */
function areaNameFor(delivery: DriverJobDelivery, locale: string): string | null {
    const arabic = locale.toLowerCase().startsWith('ar');
    const preferred = arabic ? delivery.areaNameAr : delivery.areaNameEn;
    const other = arabic ? delivery.areaNameEn : delivery.areaNameAr;
    return preferred ?? other;
}

/** The cash a job asks for, or nothing to collect: paid already, or a WISH transfer. */
function amountToCollect(job: DriverJob): number {
    return job.paymentMethod === 'wish' ? 0 : job.amountDueMinor;
}

/**
 * Money in the reader's format. Inline rather than `marketplace/format.ts`'s `formatMoney` for the
 * reason {@link areaNameFor} is: that module pulls the nutrition package into a phone bundle.
 */
function moneyText(formatter: Formatter, amountMinor: number, currency: DriverJob['currencyCode']) {
    return formatter.formatCurrency(amountMinor / 10 ** minorUnitExponent(currency), currency);
}

export function DriverJobsScreen() {
    return (
        <Gate area="driver" testID="driver-jobs">
            <DriverJobs />
        </Gate>
    );
}

/**
 * The four lanes of the wide run sheet, in the order a run moves through them.
 *
 * Only a run the driver holds is split by stage; the pool keeps its own lane, last and dashed,
 * because claiming is a different act from working a run. `readyAt` decides waiting from ready —
 * the same test the card uses to swap Picked up for "Waiting for the kitchen".
 */
export function laneOf(job: DriverJob): 'waiting' | 'ready' | 'road' {
    if (job.status === 'in_transit') return 'road';
    return job.readyAt === null ? 'waiting' : 'ready';
}

/**
 * Cash on the caller's runs, or `null` when there is no one total to show.
 *
 * Runs in two currencies have no honest single sum, so the figure is left out rather than mixing
 * them. A sheet with nothing to collect shows zero in the first run's currency.
 */
function cashTotal(
    rows: readonly DriverJob[],
): { minor: number; currency: DriverJob['currencyCode'] } | null {
    const first = rows[0];
    if (first === undefined) return null;
    if (rows.some((job) => job.currencyCode !== first.currencyCode)) return null;
    return {
        minor: rows.reduce((sum, job) => sum + amountToCollect(job), 0),
        currency: first.currencyCode,
    };
}

function DriverJobs() {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const formatter = useFormatter();
    const { online } = useOnlineStatus();
    /**
     * From `lg` the run sheet is a board (canvas "Deliveries — to design", option A): a row of
     * figures and four lanes. Below it stays the one phone column — the device this screen was
     * written for, and still the one most drivers hold.
     */
    const { atLeast } = useBreakpoint();
    const board = atLeast('lg');

    const jobs = useDriverJobsQuery(true, { refetchInterval: online ? DRIVER_POLL_MS : false });
    const deliver = useDeliverDriverJobMutation();
    const claim = useClaimDriverJobMutation();
    const pickUp = usePickUpDriverJobMutation();
    const fail = useFailDriverJobMutation();
    const toast = useToast();

    /** The job the confirmation is open for. `null` closes the dialog. */
    const [delivering, setDelivering] = useState<DriverJob | null>(null);
    const [notes, setNotes] = useState('');
    const [collected, setCollected] = useState('');

    /** The job the could-not-deliver dialog is open for. `null` closes it. */
    const [failing, setFailing] = useState<DriverJob | null>(null);
    const [failReason, setFailReason] = useState<DeliveryFailureReason | null>(null);
    const [failNote, setFailNote] = useState('');

    const owed = delivering === null ? 0 : amountToCollect(delivering);
    const collectedMinor =
        delivering === null || owed === 0
            ? 0
            : parseMinorAmount(collected, delivering.currencyCode);
    const tooMuch = collectedMinor !== null && collectedMinor > owed;
    const noCash = owed > 0 && collectedMinor === 0;
    const canDeliver = collectedMinor !== null && !tooMuch && !(noCash && notes.trim() === '');

    const listFailure = toFailure(jobs.error);
    const actionFailure = toFailure(deliver.error);
    const claimFailure = toFailure(claim.error);
    const pickUpFailure = toFailure(pickUp.error);
    const failFailure = toFailure(fail.error);
    const rows = jobs.data?.jobs ?? [];
    const available = jobs.data?.available ?? [];
    // A colleague handed one delivery sees their own; the pool is for whoever may take from it.
    const canTake = useCan(DELIVERY_TAKE_UNASSIGNED_PERMISSION);
    const busy = deliver.isPending || claim.isPending || pickUp.isPending || fail.isPending;

    function openDeliver(job: DriverJob) {
        deliver.reset();
        setNotes('');
        setCollected(minorAmountToInput(amountToCollect(job), job.currencyCode));
        setDelivering(job);
    }

    function closeDeliver() {
        setDelivering(null);
        setNotes('');
    }

    function submitDeliver() {
        if (delivering === null) return;
        const reference = delivering.orderNumber ?? String(delivering.orderId);
        deliver.mutate(
            {
                jobId: delivering.id,
                // Never asked of a WISH order; zero on a cash order with nothing left to pay.
                collectedMinor:
                    delivering.paymentMethod === 'wish' ? undefined : (collectedMinor ?? undefined),
                note: notes.trim() === '' ? undefined : notes,
            },
            {
                onSuccess: () => {
                    closeDeliver();
                    toast.show({
                        testID: 'driver-jobs-delivered',
                        tone: 'success',
                        message: t('kitchen:driver.deliveredToast', { reference }),
                    });
                },
            },
        );
    }

    function openFail(job: DriverJob) {
        fail.reset();
        setFailReason(null);
        setFailNote('');
        setFailing(job);
    }

    function submitFail() {
        if (failing === null || failReason === null) return;
        const reference = failing.orderNumber ?? String(failing.orderId);
        fail.mutate(
            { jobId: failing.id, reason: failReason, note: failNote },
            {
                onSuccess: () => {
                    setFailing(null);
                    toast.show({
                        testID: 'driver-jobs-failed',
                        tone: 'warning',
                        message: t('kitchen:driver.failedToast', { reference }),
                    });
                },
            },
        );
    }

    /** One of the caller's own runs, as a card: collect it, or deliver it once on the road. */
    function ownCard(job: DriverJob) {
        return (
            <JobCard
                key={job.id}
                job={job}
                locale={locale}
                disabled={busy}
                compact={board}
                action={job.status === 'assigned' ? 'pickUp' : 'deliver'}
                onAction={(picked) => {
                    if (picked.status === 'assigned') {
                        pickUp.mutate(picked.id);
                    } else {
                        openDeliver(picked);
                    }
                }}
                onFail={job.status === 'in_transit' ? openFail : undefined}
            />
        );
    }

    /** A run from the pool, as a card whose one action is Claim. */
    function poolCard(job: DriverJob) {
        return (
            <JobCard
                key={job.id}
                job={job}
                locale={locale}
                disabled={busy}
                compact={board}
                action="claim"
                onAction={(picked) => {
                    claim.mutate(picked.id);
                }}
            />
        );
    }

    const cash = cashTotal(rows);
    const onRoad = rows.filter((job) => laneOf(job) === 'road');

    return (
        <Stack
            space="md"
            className={
                board
                    ? 'w-full max-w-[1400px] flex-1 self-center px-7 py-4'
                    : 'w-full max-w-[600px] flex-1 self-center p-4'
            }
            testID="driver-jobs"
        >
            <Inline space="md" align="end" justify="between">
                <Heading level={1}>{t('kitchen:driver.title')}</Heading>
                {board &&
                !jobs.isPending &&
                listFailure === null &&
                (rows.length > 0 || available.length > 0) ? (
                    <Inline space="sm" testID="driver-jobs-figures">
                        <BoardFigure
                            testID="driver-jobs-figure-mine"
                            label={t('kitchen:driver.figure.mine')}
                            value={formatter.formatNumber(rows.length)}
                        />
                        <BoardFigure
                            testID="driver-jobs-figure-road"
                            label={t('kitchen:driver.figure.road')}
                            value={formatter.formatNumber(onRoad.length)}
                        />
                        {canTake ? (
                            <BoardFigure
                                testID="driver-jobs-figure-available"
                                label={t('kitchen:driver.figure.available')}
                                value={formatter.formatNumber(available.length)}
                            />
                        ) : null}
                        {cash === null ? null : (
                            <BoardFigure
                                testID="driver-jobs-figure-cash"
                                brand
                                label={t('kitchen:driver.figure.cash')}
                                value={moneyText(formatter, cash.minor, cash.currency)}
                            />
                        )}
                    </Inline>
                ) : null}
            </Inline>

            {/*
             * A failed stamp is reported in exactly one place at a time: inside the dialog while it
             * is open, and out here once it is dismissed. Both at once would be the same sentence
             * twice, and dropping it on dismissal would let somebody walk away from a delivery they
             * think they closed. `openDeliver` resets it, so a new job never inherits it.
             */}
            {actionFailure === null || delivering !== null ? null : (
                <Text testID="driver-jobs-action-error" tone="danger">
                    {actionFailure.message}
                </Text>
            )}

            {/*
             * Out here rather than inside the pool, because the usual failure — somebody else took
             * the run — re-reads the sheet and can empty the pool the message would have lived in.
             */}
            {pickUpFailure === null ? null : (
                <Text testID="driver-jobs-pick-up-error" tone="danger">
                    {pickUpFailure.message}
                </Text>
            )}

            {claimFailure === null ? null : (
                <Text testID="driver-jobs-claim-error" tone="danger">
                    {claimFailure.code === 'resource.conflict'
                        ? t('kitchen:driver.claimTaken')
                        : claimFailure.message}
                </Text>
            )}

            {jobs.isPending ? (
                <Stack space="sm" testID="driver-jobs-loading">
                    {Array.from({ length: 3 }, (_, index) => (
                        <Skeleton key={index} heightClassName="h-28" />
                    ))}
                </Stack>
            ) : listFailure !== null ? (
                <ErrorState
                    testID="driver-jobs-error"
                    title={t('kitchen:driver.loadErrorTitle')}
                    failure={listFailure}
                    onRetry={() => {
                        void jobs.refetch();
                    }}
                    retrying={jobs.isFetching}
                />
            ) : board && (rows.length > 0 || available.length > 0) ? (
                <View className="flex-row items-start gap-4" testID="driver-jobs-board">
                    {(['waiting', 'ready', 'road'] as const).map((lane) => {
                        const inLane = rows.filter((job) => laneOf(job) === lane);
                        return (
                            <BoardLane
                                key={lane}
                                testID={`driver-jobs-lane-${lane}`}
                                title={t(`kitchen:driver.lane.${lane}`)}
                                count={formatter.formatNumber(inLane.length)}
                                dotClassName={LANE_DOT[lane]}
                                emptyLabel={t('kitchen:driver.lane.empty')}
                            >
                                {inLane.map(ownCard)}
                            </BoardLane>
                        );
                    })}
                    <BoardLane
                        pool
                        testID="driver-jobs-available"
                        title={t('kitchen:driver.availableTitle')}
                        hint={t('kitchen:driver.availableHint')}
                        count={formatter.formatNumber(available.length)}
                        emptyLabel={t('kitchen:driver.lane.empty')}
                    >
                        {available.map(poolCard)}
                    </BoardLane>
                </View>
            ) : (
                <>
                    <Heading level={2}>{t('kitchen:driver.mineTitle')}</Heading>
                    {rows.length === 0 ? (
                        <EmptyState
                            testID="driver-jobs-empty"
                            icon="truck"
                            title={t('kitchen:driver.emptyTitle')}
                        />
                    ) : (
                        <Stack space="sm" testID="driver-jobs-list">
                            {rows.map(ownCard)}
                        </Stack>
                    )}

                    {available.length === 0 ? null : (
                        <Stack space="sm" testID="driver-jobs-available">
                            <Inline space="xs" align="center">
                                <Heading level={2}>{t('kitchen:driver.availableTitle')}</Heading>
                                <InfoTip
                                    label={t('kitchen:driver.availableTitle')}
                                    text={t('kitchen:driver.availableHint')}
                                />
                            </Inline>
                            {available.map(poolCard)}
                        </Stack>
                    )}
                </>
            )}

            <DriverSheet
                testID="driver-jobs-deliver-dialog"
                open={delivering !== null}
                onClose={closeDeliver}
                title={t('kitchen:driver.deliverTitle')}
                description={t('kitchen:driver.deliverBody')}
                actions={
                    <>
                        <Button
                            testID="driver-jobs-deliver-dismiss"
                            variant="quiet"
                            label={t('kitchen:driver.deliverDismiss')}
                            onPress={closeDeliver}
                        />
                        <Button
                            testID="driver-jobs-deliver-confirm"
                            label={t('kitchen:driver.deliverConfirm')}
                            loading={deliver.isPending}
                            disabled={!canDeliver || deliver.isPending}
                            onPress={submitDeliver}
                        />
                    </>
                }
            >
                <Stack space="sm">
                    {delivering === null ? null : (
                        <Text variant="caption" tone="secondary" testID="driver-jobs-deliver-order">
                            {t('kitchen:driver.orderReference', {
                                // The same fallback the card heading makes, so the dialog names the
                                // job in the words the driver just read.
                                reference: delivering.orderNumber ?? String(delivering.orderId),
                            })}
                        </Text>
                    )}
                    {delivering === null || owed === 0 ? null : (
                        <Text variant="bodyStrong" testID="driver-jobs-deliver-due">
                            {t('kitchen:driver.amountDue', {
                                amount: moneyText(formatter, owed, delivering.currencyCode),
                            })}
                        </Text>
                    )}
                    {delivering === null || owed === 0 ? null : (
                        <TextInputField
                            testID="driver-jobs-deliver-amount"
                            id="driver-jobs-deliver-amount"
                            label={t('kitchen:driver.collectedLabel', {
                                currency: delivering.currencyCode,
                            })}
                            hint={t('kitchen:driver.collectedHint', {
                                amount: moneyText(formatter, owed, delivering.currencyCode),
                            })}
                            placeholder={t('kitchen:fields.amountPlaceholder')}
                            {...(collected.trim() !== '' && collectedMinor === null
                                ? { error: t('kitchen:driver.collectedInvalid') }
                                : tooMuch
                                  ? { error: t('kitchen:driver.collectedTooMuch') }
                                  : {})}
                            value={collected}
                            onChangeText={setCollected}
                            inputMode="decimal"
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                    )}
                    <TextInputField
                        testID="driver-jobs-deliver-notes"
                        id="driver-jobs-deliver-notes"
                        label={t('kitchen:driver.notesLabel')}
                        placeholder={t('kitchen:driver.notesPlaceholder')}
                        hint={t('kitchen:driver.notesHint')}
                        {...(noCash && notes.trim() === ''
                            ? { error: t('kitchen:driver.noCashNote') }
                            : {})}
                        value={notes}
                        onChangeText={setNotes}
                        multiline
                        maxLength={1000}
                        autoCapitalize="sentences"
                    />
                    {actionFailure === null ? null : (
                        <Text testID="driver-jobs-deliver-error" tone="danger">
                            {actionFailure.message}
                        </Text>
                    )}
                </Stack>
            </DriverSheet>

            <DriverSheet
                testID="driver-jobs-fail-dialog"
                open={failing !== null}
                onClose={() => {
                    setFailing(null);
                }}
                title={t('kitchen:driver.failTitle')}
                description={t('kitchen:driver.failBody')}
                actions={
                    <>
                        <Button
                            testID="driver-jobs-fail-dismiss"
                            variant="quiet"
                            label={t('kitchen:driver.deliverDismiss')}
                            onPress={() => {
                                setFailing(null);
                            }}
                        />
                        <Button
                            testID="driver-jobs-fail-confirm"
                            variant="danger"
                            label={t('kitchen:driver.failConfirm')}
                            loading={fail.isPending}
                            disabled={failReason === null || fail.isPending}
                            onPress={submitFail}
                        />
                    </>
                }
            >
                <Stack space="sm">
                    <Text variant="strong">{t('kitchen:driver.failReasonLabel')}</Text>
                    <Inline space="xs" wrap testID="driver-jobs-fail-reasons">
                        {DELIVERY_FAILURE_REASONS.map((candidate) => (
                            <FilterChip
                                key={candidate}
                                testID={`driver-jobs-fail-reason-${candidate}`}
                                label={t(`kitchen:driver.failReason.${candidate}`)}
                                selected={failReason === candidate}
                                onChange={() => {
                                    setFailReason(candidate);
                                }}
                            />
                        ))}
                    </Inline>
                    <TextInputField
                        testID="driver-jobs-fail-note"
                        id="driver-jobs-fail-note"
                        label={t('kitchen:driver.failNoteLabel')}
                        value={failNote}
                        onChangeText={setFailNote}
                        multiline
                        maxLength={1000}
                        autoCapitalize="sentences"
                    />
                    {failFailure === null ? null : (
                        <Text testID="driver-jobs-fail-error" tone="danger">
                            {failFailure.message}
                        </Text>
                    )}
                </Stack>
            </DriverSheet>
        </Stack>
    );
}

/** Each lane's dot, in the order's own tones: amber waits, green is ready, blue is moving. */
const LANE_DOT = {
    waiting: 'bg-warning-border',
    ready: 'bg-success',
    road: 'bg-info',
} as const;

/** One figure in the board's top row. `brand` is the cash figure, the one a driver acts on. */
function BoardFigure({
    label,
    value,
    brand = false,
    testID,
}: {
    readonly label: string;
    readonly value: string;
    readonly brand?: boolean;
    readonly testID: string;
}) {
    return (
        <View
            testID={testID}
            className={
                brand
                    ? 'min-w-[150px] rounded-2xl bg-surface-brand-subtle px-4 py-2.5'
                    : 'min-w-[150px] rounded-2xl border border-stroke bg-surface-raised px-4 py-2.5'
            }
        >
            <Text
                variant="caption"
                className={brand ? 'text-content-on-brand-subtle' : 'text-content-secondary'}
            >
                {label}
            </Text>
            <Text
                variant="bodyStrong"
                className={`font-display text-2xl tabular-nums ${brand ? 'text-content-on-brand-subtle' : ''}`}
                testID={`${testID}-value`}
            >
                {value}
            </Text>
        </View>
    );
}

/**
 * One lane of the board: a heading with its count, then its cards, or a quiet line when empty.
 *
 * The pool lane is drawn dashed on the page rather than filled, because nothing in it is the
 * driver's yet. Empty lanes stay on screen so the four stages keep their places.
 */
function BoardLane({
    title,
    count,
    hint,
    dotClassName,
    emptyLabel,
    pool = false,
    testID,
    children,
}: {
    readonly title: string;
    readonly count: string;
    readonly hint?: string | undefined;
    readonly dotClassName?: string | undefined;
    readonly emptyLabel: string;
    readonly pool?: boolean;
    readonly testID: string;
    readonly children: ReactNode[];
}) {
    return (
        <View
            testID={testID}
            className={
                pool
                    ? 'min-w-0 flex-1 gap-2.5 rounded-3xl border border-dashed border-stroke-strong p-3'
                    : 'min-w-0 flex-1 gap-2.5 rounded-3xl bg-surface-sunken p-3'
            }
        >
            <Inline space="xs" align="center" wrap={false}>
                {dotClassName === undefined ? null : (
                    <View aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${dotClassName}`} />
                )}
                <Heading level={2} className="text-base">
                    {title}
                </Heading>
                {hint === undefined ? null : <InfoTip label={title} text={hint} />}
                <View className="rounded-full border border-stroke bg-surface-raised px-2">
                    <Text
                        variant="caption"
                        className="font-semibold tabular-nums"
                        testID={`${testID}-count`}
                    >
                        {count}
                    </Text>
                </View>
            </Inline>
            {children.length === 0 ? (
                <Text
                    variant="caption"
                    tone="secondary"
                    className="px-1 py-2"
                    testID={`${testID}-empty`}
                >
                    {emptyLabel}
                </Text>
            ) : (
                children
            )}
        </View>
    );
}

interface DriverSheetProps {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly title: string;
    readonly description: string;
    readonly actions: ReactNode;
    readonly children: ReactNode;
    readonly testID: string;
}

/** A sheet in the thumb's reach on a phone, the ordinary dialog on anything wider. */
function DriverSheet({
    open,
    onClose,
    title,
    description,
    actions,
    children,
    testID,
}: DriverSheetProps) {
    const { atLeast } = useBreakpoint();

    if (atLeast('md')) {
        return (
            <Dialog
                testID={testID}
                open={open}
                onClose={onClose}
                title={title}
                description={description}
                actions={actions}
            >
                {children}
            </Dialog>
        );
    }

    return (
        <Drawer
            testID={testID}
            placement="bottom"
            open={open}
            onClose={onClose}
            title={title}
            footer={
                <Inline space="sm" align="center" justify="end">
                    {actions}
                </Inline>
            }
        >
            <Stack space="sm" className="p-2">
                <Text variant="caption" tone="secondary">
                    {description}
                </Text>
                {children}
            </Stack>
        </Drawer>
    );
}

/** One fact on a card: a small tile for what it is, then the lines themselves. */
function CardRow({ icon, children }: { readonly icon: IconName; readonly children: ReactNode }) {
    return (
        <Inline space="sm" align="start" wrap={false}>
            <View className="h-8 w-8 items-center justify-center rounded-lg bg-surface-sunken">
                <Icon name={icon} size="sm" className="text-content-secondary" />
            </View>
            <View className="min-w-0 flex-1">{children}</View>
        </Inline>
    );
}

/**
 * How far along the job is, as a tone.
 *
 * Only the three states a run sheet can actually show are given a colour of their own — the
 * endpoint excludes `delivered` and `cancelled`, and `failed` is a job somebody has to do something
 * about. Everything else is neutral rather than guessed at.
 */
function statusTone(status: DriverJob['status']): BadgeTone {
    switch (status) {
        case 'in_transit':
            return 'info';
        case 'failed':
            return 'danger';
        case 'delivered':
            return 'success';
        default:
            return 'neutral';
    }
}

const ACTION_LABEL = {
    pickUp: 'kitchen:driver.pickUp',
    deliver: 'kitchen:driver.deliver',
    claim: 'kitchen:driver.claim',
} as const;

interface JobCardProps {
    readonly job: DriverJob;
    /** The reader's locale, for the area name. Passed down rather than read again per card. */
    readonly locale: string;
    /** A stamp or a claim is in flight — every action button waits for it. */
    readonly disabled: boolean;
    /** Collect or deliver one of the caller's own runs, or claim one from the pool. */
    readonly action: 'pickUp' | 'deliver' | 'claim';
    readonly onAction: (job: DriverJob) => void;
    /** Offered only on a run that is on the road. */
    readonly onFail?: ((job: DriverJob) => void) | undefined;
    /**
     * Drawn inside a board lane, a quarter of the page wide: a smaller number, and the status
     * badge drops under it rather than breaking a long order number in two. The buttons stay
     * stacked — side by side, a quarter-width lane cut both labels short.
     */
    readonly compact?: boolean;
}

/** A maps search for the parts of an address that were recorded, in the order given. */
function driverMapUrl(parts: readonly (string | null)[]): string {
    const query = parts.filter((part): part is string => part !== null && part !== '').join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * One job.
 *
 * The card takes no `onPress`. It holds a button, and a pressable card around a button is both an
 * axe `nested-interactive` violation and a way to deliver an order with a mistimed thumb.
 */
function JobCard({
    job,
    locale,
    disabled,
    action,
    onAction,
    onFail,
    compact = false,
}: JobCardProps) {
    const { t } = useTranslation();
    const formatter = useFormatter();
    const testID = `driver-job-${job.id}`;

    const { delivery } = job;
    const areaName = areaNameFor(delivery, locale);
    /**
     * Building, floor and apartment on one line, in that order.
     *
     * Coarse to fine, which is the order somebody walking up to a block reads them in, and joined
     * with the locale's own list separator so the line does not hard-code a comma into Arabic.
     * Empty when the order recorded none of the three, and the line is then not drawn at all.
     */
    const unitParts = [delivery.building, delivery.floor, delivery.apartment].filter(
        (part): part is string => part !== null && part !== '',
    );
    /** The address in the phone's maps app: the street, the building and the area are a search. */
    const openMap = () => {
        void Linking.openURL(driverMapUrl([delivery.lineOne, delivery.building, areaName]));
    };

    return (
        <Card padding="md" testID={testID}>
            <Stack space="sm">
                <Inline
                    space="sm"
                    align="start"
                    justify="between"
                    wrap={compact}
                    testID={`${testID}-statuses`}
                >
                    <Stack space="none" className={compact ? 'shrink-0 grow' : 'min-w-0 flex-1'}>
                        <Text variant="caption" tone="secondary">
                            {t('kitchen:driver.orderLabel')}
                        </Text>
                        {/*
                         * The number printed on the bag, falling back to the identifier when the job
                         * carries none — see the file header on why the fallback is here.
                         */}
                        <Heading
                            level={2}
                            className={compact ? 'text-lg tabular-nums' : 'text-xl tabular-nums'}
                            testID={`${testID}-order`}
                        >
                            {job.orderNumber ?? String(job.orderId)}
                        </Heading>
                    </Stack>
                    <Badge
                        testID={`${testID}-status`}
                        tone={statusTone(job.status)}
                        label={t(`kitchen:driver.status.${job.status}`)}
                    />
                </Inline>
                <Text variant="caption" tone="secondary" testID={`${testID}-tracking`}>
                    {t(`kitchen:driver.tracking.${job.trackingStatus}`)}
                </Text>

                {amountToCollect(job) === 0 ? null : (
                    <View className="rounded-xl bg-surface-brand-subtle px-3 py-2.5">
                        <Text
                            variant="bodyStrong"
                            className="font-display text-xl tabular-nums text-content-on-brand-subtle"
                            testID={`${testID}-amount-due`}
                        >
                            {t('kitchen:driver.amountDue', {
                                amount: moneyText(
                                    formatter,
                                    amountToCollect(job),
                                    job.currencyCode,
                                ),
                            })}
                        </Text>
                    </View>
                )}

                {job.allergyAllergenCodes.length === 0 && job.allergyNote === null ? null : (
                    <Callout
                        testID={`${testID}-allergy`}
                        tone="warning"
                        icon="warning"
                        title={t('kitchen:driver.allergyTitle')}
                        // A walk-in's note is the whole record, so it rides in the same banner
                        // as a saved profile's allergens (owner, 3 Nov 2026).
                        body={[
                            job.allergyAllergenCodes
                                .map((code) =>
                                    t(`marketplace:allergens.${code}`, { defaultValue: code }),
                                )
                                .join(t('kitchen:common.listSeparator')),
                            job.allergyNote === null
                                ? ''
                                : t('kitchen:driver.allergyNote', { note: job.allergyNote }),
                        ]
                            .filter((part) => part !== '')
                            .join('\n')}
                    />
                )}

                {/*
                 * Where it is going. Every part is nullable and an absent one is simply not drawn —
                 * a labelled blank for a floor nobody recorded is noise in a stairwell.
                 */}
                {delivery.lineOne === null && areaName === null ? (
                    <Text variant="caption" tone="secondary" testID={`${testID}-no-address`}>
                        {t('kitchen:driver.noAddress')}
                    </Text>
                ) : (
                    <CardRow icon="mapPin">
                        <Stack space="none" testID={`${testID}-address`}>
                            {/* The first line drawn is the link to the map, never a second target beside it. */}
                            {delivery.lineOne === null ? null : (
                                <TextLink
                                    testID={`${testID}-address-line-one`}
                                    label={delivery.lineOne}
                                    accessibilityHint={t('kitchen:driver.openMap')}
                                    onPress={openMap}
                                />
                            )}
                            {unitParts.length === 0 ? null : (
                                <Text
                                    variant="caption"
                                    tone="secondary"
                                    testID={`${testID}-address-unit`}
                                >
                                    {unitParts.join(t('kitchen:common.listSeparator'))}
                                </Text>
                            )}
                            {areaName === null ? null : delivery.lineOne === null ? (
                                <TextLink
                                    testID={`${testID}-address-area`}
                                    label={areaName}
                                    accessibilityHint={t('kitchen:driver.openMap')}
                                    onPress={openMap}
                                />
                            ) : (
                                <Text
                                    variant="caption"
                                    tone="secondary"
                                    testID={`${testID}-address-area`}
                                >
                                    {areaName}
                                </Text>
                            )}
                            {delivery.directions === null ? null : (
                                <Text
                                    variant="caption"
                                    tone="secondary"
                                    testID={`${testID}-directions`}
                                >
                                    {t('kitchen:driver.directions', {
                                        directions: delivery.directions,
                                    })}
                                </Text>
                            )}
                        </Stack>
                    </CardRow>
                )}

                {/*
                 * Who to ask for and the number to ring — the order's own contact, else the
                 * customer's best phone — so a driver who cannot find the building reaches the
                 * person expecting them. Text rather than a dialling link: a tappable number inside
                 * a card that also holds the delivery button is a second target for a thumb that is
                 * already in a hurry.
                 */}
                {delivery.customerName === null && delivery.phone === null ? null : (
                    <CardRow icon="person">
                        <Stack space="none" testID={`${testID}-contact`}>
                            {delivery.customerName === null ? null : (
                                <Text variant="bodyStrong" testID={`${testID}-customer`}>
                                    {t('kitchen:driver.customer', { name: delivery.customerName })}
                                </Text>
                            )}
                            {delivery.phone === null ? null : (
                                <Text testID={`${testID}-phone`}>
                                    {t('kitchen:driver.phone', { phone: delivery.phone })}
                                </Text>
                            )}
                        </Stack>
                    </CardRow>
                )}

                <Inline space="sm" wrap>
                    {job.assignedAt === null ? null : (
                        <Text variant="caption" tone="secondary" testID={`${testID}-assigned-at`}>
                            {t('kitchen:driver.assignedAt', {
                                at: formatter.formatDate(job.assignedAt, { timeStyle: 'short' }),
                            })}
                        </Text>
                    )}
                    {job.pickedUpAt === null ? null : (
                        <Text variant="caption" tone="secondary" testID={`${testID}-picked-up-at`}>
                            {t('kitchen:driver.pickedUpAt', {
                                at: formatter.formatDate(job.pickedUpAt, { timeStyle: 'short' }),
                            })}
                        </Text>
                    )}
                </Inline>

                {action === 'pickUp' && job.readyAt === null ? (
                    <Inline
                        space="xs"
                        align="center"
                        justify="center"
                        wrap={false}
                        className="min-h-touch rounded-full bg-surface-sunken px-3"
                    >
                        <Icon name="clock" size="sm" className="text-content-secondary" />
                        <Text tone="secondary" testID={`${testID}-waiting-for-kitchen`}>
                            {t('kitchen:driver.waitingForKitchen')}
                        </Text>
                    </Inline>
                ) : (
                    <Button
                        testID={`${testID}-${action === 'pickUp' ? 'pick-up' : action}`}
                        block
                        label={t(ACTION_LABEL[action])}
                        disabled={disabled}
                        onPress={() => {
                            onAction(job);
                        }}
                    />
                )}
                {onFail === undefined ? null : (
                    <Button
                        testID={`${testID}-fail`}
                        block
                        variant="secondary"
                        label={t('kitchen:driver.fail')}
                        disabled={disabled}
                        onPress={() => {
                            onFail(job);
                        }}
                    />
                )}
            </Stack>
        </Card>
    );
}
