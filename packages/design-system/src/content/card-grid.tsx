import type { ReactNode } from 'react';
import { View } from 'react-native';

/**
 * The card grid.
 *
 * A wrapping row of flexible cards rather than the horizontally scrolling rail the reference
 * research suggests (doc 17, MKT-09). Deliberate: a rail puts half the collection behind a gesture
 * that keyboard users reach last and screen-reader users reach by accident, and the wrap already
 * delivers the property MKT-09 actually cares about — no page-level horizontal scroll at any
 * viewport. Recorded as a divergence rather than an omission.
 */
export interface CardGridProps {
    readonly children: ReactNode;
    readonly testID?: string | undefined;
}

export function CardGrid({ children, testID }: CardGridProps) {
    return (
        <View testID={testID} className="flex-row flex-wrap gap-4">
            {children}
        </View>
    );
}

/**
 * One cell of {@link CardGrid}: at least 260 units wide, sharing the row otherwise, and never
 * wider than a cell in a full row.
 *
 * That last clause is the `max-w`. A wrapping row gives its free space to whatever is on the line,
 * so a collection whose count is not a multiple of the column count ended with a card blown up to
 * the whole width — a billboard with an enormous image under a tidy grid. The cap is not a taste:
 * 1184 is the shell's content width and the grid's gap is 16, so `(1184 - 3 × 16) ÷ 4` is exactly
 * what a cell gets when a four-column row is full. Capping there can never change a full row — it
 * only stops a short one from stretching.
 *
 * **Four across, not three.** The cell was 260–373 wide, which fits three, and at 373 a 4:3 image
 * is 280 units tall — so each card opened with a photograph the height of a small poster and the
 * price fell below the fold of the grid. The design sets these at four across; the card narrows to
 * ~284, the same image lands at ~213, and the whole card becomes something you can compare against
 * its neighbour without scrolling. Nothing about the card had to change to fix its height: the
 * width was the problem.
 */
export function CardGridItem({ children, testID }: CardGridProps) {
    return (
        <View testID={testID} className="min-w-[250px] max-w-[284px] flex-1 grow basis-[250px]">
            {children}
        </View>
    );
}
