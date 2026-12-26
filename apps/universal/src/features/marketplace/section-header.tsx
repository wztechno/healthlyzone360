import { Button, Heading, Inline, Stack, Text } from '@healthy360/design-system';
import type { CardGridProps, HeadingLevel } from '@healthy360/design-system';
import { View } from 'react-native';

/**
 * A titled section, with an optional single action on the trailing edge.
 *
 * It exists so that heading *level* is a decision made once per screen rather than per block. A
 * marketplace page is a stack of sections, and the fastest way to a broken heading order — an axe
 * failure and a genuinely disorientating screen-reader experience — is for each block to guess.
 */
export interface SectionHeaderProps {
    readonly title: string;
    readonly description?: string | undefined;
    readonly level?: HeadingLevel | undefined;
    /** A single "see all" style control. More than one belongs in the section body. */
    readonly action?: { readonly label: string; readonly onPress: () => void } | undefined;
    /**
     * A short standing fact on the trailing edge — "Updated daily", a count. Not a control, and
     * ignored when `action` is present: the trailing slot holds one thing, and a button and a
     * label competing for it is how a header stops reading as a header.
     */
    readonly meta?: string | undefined;
    readonly testID?: string | undefined;
}

export function SectionHeader({
    title,
    description,
    level = 2,
    action,
    meta,
    testID,
}: SectionHeaderProps) {
    return (
        <Stack space="xs" testID={testID}>
            {/*
             * A rule under the title, and the trailing item on the title's baseline.
             *
             * The rule is what separates one section from the next on a long browse page. Without
             * it a stack of sections is a stack of headings floating in equal whitespace, and the
             * eye has nothing to tell it where a collection begins — which is the whole job of the
             * line in the design.
             *
             * `baseline`, not `center`: the trailing label is `text-sm` against a `text-2xl`
             * heading, and centring a small item against a large one leaves it visibly adrift.
             * Sitting them on a shared baseline is what makes the pair read as one line.
             */}
            <Inline
                space="sm"
                align="baseline"
                justify="between"
                className="border-b border-stroke-subtle pb-3"
            >
                <Heading
                    level={level}
                    testID={testID === undefined ? undefined : `${testID}-title`}
                >
                    {title}
                </Heading>
                {action === undefined ? (
                    meta === undefined ? null : (
                        <Text
                            testID={testID === undefined ? undefined : `${testID}-meta`}
                            tone="secondary"
                            variant="caption"
                            className="uppercase tracking-widest"
                        >
                            {meta}
                        </Text>
                    )
                ) : (
                    <Button
                        testID={testID === undefined ? undefined : `${testID}-action`}
                        size="sm"
                        variant="ghost"
                        label={action.label}
                        onPress={action.onPress}
                    />
                )}
            </Inline>
            {description === undefined ? null : <Text tone="secondary">{description}</Text>}
        </Stack>
    );
}

/**
 * A tighter grid, for tiles that carry a picture and a label and nothing else.
 *
 * A category tile is not a small product card — it has no description, no figures and no price, so
 * sizing it like one leaves a 260px box holding two lines of text. The design sets these at 170px
 * against the card grid's 260, which fits six across the content width where the card grid fits
 * three, and that difference is the point: a row of categories should read as an index, not as
 * another shelf of products competing with the one below it.
 *
 * The gap closes with it — 12 against the card grid's 16 — because tiles this size sitting on a
 * card-sized gap read as scattered rather than as a set.
 */
export function TileGrid({ children, testID }: CardGridProps) {
    return (
        <View testID={testID} className="flex-row flex-wrap gap-3">
            {children}
        </View>
    );
}

/**
 * One cell of {@link TileGrid}.
 *
 * The cap follows the same reasoning as `CardGridItem`'s and is computed the same way: a
 * wrapping row hands its slack to whatever is on the line, so without one a set of five tiles ends
 * with a lone tile stretched across the full width. At 1184px content, a 12px gap and six columns,
 * `(1184 - 5 × 12) ÷ 6` is 187 — so 187 is exactly what a tile gets in a full row, and capping
 * there can only ever restrain a short one.
 */
export function TileGridItem({ children, testID }: CardGridProps) {
    return (
        <View testID={testID} className="min-w-[170px] max-w-[187px] flex-1 grow basis-[170px]">
            {children}
        </View>
    );
}
