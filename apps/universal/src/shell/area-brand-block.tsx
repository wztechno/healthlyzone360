import { Icon } from '@healthy360/design-system';
import { useTranslation } from 'react-i18next';
import { Text as RNText, View } from 'react-native';

/**
 * The top of the staff sidebar: the brand's leaf in a white tile, with the product's name and the
 * area under it. `compact` is the leaf alone, for the sidebar shrunk to its icons.
 */
export function AreaBrand({
    area,
    compact = false,
    testID,
}: {
    readonly area: string;
    readonly compact?: boolean | undefined;
    readonly testID?: string | undefined;
}) {
    const { t } = useTranslation();
    const name = t('marketplace:brand.name');
    const mark = (
        <View
            role="img"
            aria-label={name}
            className="h-10 w-10 items-center justify-center rounded-xl bg-surface-sidebar-active"
        >
            <Icon name="leaf" size="lg" className="text-content-on-sidebar-active" />
        </View>
    );
    return (
        <View
            testID={testID}
            className="mx-3 flex-row items-center gap-3 border-b border-content-on-sidebar/15 px-1 pb-4 pt-4"
        >
            {mark}
            {compact ? null : (
                // `items-start`: a Latin name in an Arabic page would otherwise start at the far edge.
                <View className="min-w-0 flex-1 items-start">
                    <RNText
                        aria-hidden
                        numberOfLines={1}
                        className="max-w-full text-role-section font-bold text-content-on-sidebar text-start"
                    >
                        {name}
                    </RNText>
                    <RNText
                        numberOfLines={1}
                        className="max-w-full text-role-micro font-medium text-content-on-sidebar-muted text-start"
                    >
                        {area}
                    </RNText>
                </View>
            )}
        </View>
    );
}

/** The staff sidebar's width with its labels — shared by every desk area. */
export const DESK_SIDEBAR_WIDTH = 256;
