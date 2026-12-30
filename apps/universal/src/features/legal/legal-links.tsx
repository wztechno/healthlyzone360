import { cx } from '@healthy360/design-system';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, Text as RNText, View } from 'react-native';

import { LEGAL_PAGES } from './legal-pages.tsx';

export type LegalSlug = (typeof LEGAL_PAGES)[number]['slug'];

/**
 * Opens a legal page without losing the one being filled in: a new tab on the web, a page over this
 * one in the app.
 */
function useOpenLegal(): (slug: LegalSlug) => void {
    const router = useRouter();
    return (slug) => {
        if (Platform.OS === 'web') void Linking.openURL(`/legal/${slug}`);
        else router.push(`/legal/${slug}`);
    };
}

/** One legal page, by its title or by `label` ("Read") where the title already stands beside it. */
export function LegalLink({
    slug,
    label,
    testID,
    className,
}: {
    readonly slug: LegalSlug;
    readonly label?: string | undefined;
    readonly testID: string;
    readonly className?: string | undefined;
}) {
    const { t } = useTranslation();
    const open = useOpenLegal();
    const title = t(`marketplace:legal.${slug}`);
    return (
        <RNText
            testID={testID}
            role="link"
            accessibilityRole="link"
            accessibilityLabel={label === undefined ? title : `${label}: ${title}`}
            onPress={() => {
                open(slug);
            }}
            className={cx(
                'py-3 text-sm font-semibold text-content-on-brand-subtle hover:underline',
                className,
            )}
        >
            {label ?? title}
        </RNText>
    );
}

/** Every legal page in a row, under the button that commits to something. */
export function LegalLinks({ testID }: { readonly testID: string }) {
    return (
        <View testID={testID} className="flex-row flex-wrap items-center justify-center gap-x-5">
            {LEGAL_PAGES.map((page) => (
                <LegalLink key={page.slug} slug={page.slug} testID={`${testID}-${page.slug}`} />
            ))}
        </View>
    );
}
