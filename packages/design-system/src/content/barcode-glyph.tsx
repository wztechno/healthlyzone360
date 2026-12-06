import { Text as RNText, View } from 'react-native';

import { cx } from '../internal/class-names.ts';

/*
 * EAN digit patterns as bar widths (L-code), one module per unit: enough to draw a code that reads
 * as the number under it. It is a picture of the code for a person, never a scannable symbol — the
 * label sheet prints the real one.
 */
const DIGIT_WIDTHS: readonly (readonly number[])[] = [
    [3, 2, 1, 1],
    [2, 2, 2, 1],
    [2, 1, 2, 2],
    [1, 4, 1, 1],
    [1, 1, 3, 2],
    [1, 2, 3, 1],
    [1, 1, 1, 4],
    [1, 3, 1, 2],
    [1, 2, 1, 3],
    [3, 1, 1, 2],
];

/** The bars of `code`: guard, one group of four per digit, guard. Odd entries are dark. */
export function barcodeBars(code: string): number[] {
    const digits = [...code].filter((char) => char >= '0' && char <= '9').map(Number);
    const bars: number[] = [1, 1, 1];
    digits.forEach((digit, index) => {
        if (index === Math.ceil(digits.length / 2)) bars.push(1, 1, 1, 1, 1);
        bars.push(...(DIGIT_WIDTHS[digit] ?? DIGIT_WIDTHS[0]!));
    });
    bars.push(1, 1, 1);
    return bars;
}

export interface BarcodeGlyphProps {
    /** The digits to draw; `null` draws the faded stand-in for a code not made yet. */
    readonly code: string | null;
    /** Under the bars when there is no code: "Made on save". */
    readonly placeholder?: string | undefined;
    readonly testID?: string | undefined;
}

/**
 * A barcode drawn for the eye, with its digits under it (New ingredient boards, 2026-12-06) — the
 * leading picture of a `ProductCard` and a `BarcodeCard`.
 */
export function BarcodeGlyph({ code, placeholder, testID }: BarcodeGlyphProps) {
    const bars = barcodeBars(code ?? '0400000000000');
    return (
        <View
            testID={testID}
            className="shrink-0 items-center gap-1 rounded-lg border border-stroke-subtle bg-surface-raised px-2 py-1.5"
        >
            {/* The bars are a picture; the digits under them are what is read out. */}
            <View aria-hidden className={cx('h-7 flex-row', code === null ? 'opacity-30' : '')}>
                {bars.map((width, index) => (
                    <View
                        // The bars never reorder; their place is their identity.
                        key={index}
                        style={{ width: width * 0.8 }}
                        className={index % 2 === 0 ? 'h-full bg-content-primary' : 'h-full'}
                    />
                ))}
            </View>
            <RNText
                numberOfLines={1}
                className={cx(
                    'text-role-micro tabular-nums',
                    code === null ? 'text-content-secondary' : 'text-content-primary',
                )}
            >
                {code === null ? (placeholder ?? '') : `⁦${code}⁩`}
            </RNText>
        </View>
    );
}
