import type { ReactNode } from 'react';
import { Text as RNText, View } from 'react-native';

import { Badge } from './badge.tsx';
import { BarcodeGlyph } from './barcode-glyph.tsx';

export interface BarcodeCardProps {
    /** The digits; `null` for a kitchen code the first save will make. */
    readonly code: string | null;
    /** Under the faded bars while `code` is null: "Made on save". */
    readonly placeholder?: string | undefined;
    /** "Supplier pack" or "Kitchen label". */
    readonly kind: string;
    /** `kitchen` draws the kind in the info tone, so the kitchen's own code stands apart. */
    readonly kindTone?: 'supplier' | 'kitchen' | undefined;
    /** "EAN-13"; left out while there is no code. */
    readonly symbology?: string | undefined;
    /** "One scan =", then the amount in bold. */
    readonly scanLabel?: string | undefined;
    readonly scanValue?: string | undefined;
    /** Under the scan line, or alone: "The number is made when you save". */
    readonly note?: string | undefined;
    /** Buttons at the end: Print label, the remove ✕. */
    readonly actions?: ReactNode;
    readonly testID?: string | undefined;
}

/**
 * One barcode of a record, as a card (New ingredient boards, 2026-12-06): the code drawn, what it
 * is (a supplier's pack or the kitchen's own label), its type, and what one scan of it counts.
 */
export function BarcodeCard({
    code,
    placeholder,
    kind,
    kindTone = 'supplier',
    symbology,
    scanLabel,
    scanValue,
    note,
    actions,
    testID,
}: BarcodeCardProps) {
    return (
        <View
            testID={testID}
            className="z-auto flex-row items-center gap-3 rounded-2xl border border-stroke-subtle bg-surface-raised px-3 py-2"
        >
            <BarcodeGlyph code={code} placeholder={placeholder} />
            <View className="min-w-0 flex-1 flex-col gap-1">
                <View className="flex-row flex-wrap items-center gap-1.5">
                    <Badge
                        variant="label"
                        icon={null}
                        tone={kindTone === 'kitchen' ? 'info' : 'neutral'}
                        label={kind}
                    />
                    {symbology === undefined ? null : (
                        <Badge variant="label" icon={null} tone="neutral" label={symbology} />
                    )}
                </View>
                {scanLabel === undefined || scanValue === undefined ? null : (
                    <RNText
                        {...(testID === undefined ? {} : { testID: `${testID}-scan` })}
                        className="text-role-caption text-content-secondary text-start"
                    >
                        {`${scanLabel} `}
                        <RNText className="font-semibold text-content-primary">{scanValue}</RNText>
                    </RNText>
                )}
                {note === undefined ? null : (
                    <RNText
                        {...(testID === undefined ? {} : { testID: `${testID}-note` })}
                        className="text-role-caption text-content-secondary text-start"
                    >
                        {note}
                    </RNText>
                )}
            </View>
            {actions === undefined || actions === null ? null : (
                <View className="flex-row items-center gap-1">{actions}</View>
            )}
        </View>
    );
}
