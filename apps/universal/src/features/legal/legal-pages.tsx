import { useLocale } from '@healthy360/i18n';
import { cx } from '@healthy360/design-system';
import { Redirect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text as RNText, View } from 'react-native';

import { ExtraCard, ExtraPage } from '../account/account-extra.tsx';
import { PRIVACY, TERMS, readLegalDocument } from './legal-text.ts';
import type { LegalBlock, LegalDocument } from './legal-text.ts';

/**
 * Terms and privacy, from the owner's documents (`terms.en.ts`, `privacy.en.ts`).
 *
 * To publish another, add its title to `marketplace.legal` in every catalogue and a row here; the
 * footer link and `/legal/<slug>` follow from the row. A typed address that is not listed goes to
 * the shop. The Arabic text goes on the document in `legal-text.ts`.
 */
export interface LegalPage {
    readonly slug: string;
    readonly titleKey: string;
    readonly document: LegalDocument;
}

export const LEGAL_PAGES = [
    { slug: 'terms', titleKey: 'marketplace:legal.terms', document: TERMS },
    { slug: 'privacy', titleKey: 'marketplace:legal.privacy', document: PRIVACY },
] as const satisfies readonly LegalPage[];

export function LegalScreen({ slug }: { readonly slug: string | undefined }) {
    const { t } = useTranslation();
    const { locale } = useLocale();
    const router = useRouter();
    const page = LEGAL_PAGES.find((candidate) => candidate.slug === slug);

    if (page === undefined) return <Redirect href="/discover" />;

    const { language, blocks } = readLegalDocument(page.document, locale);

    return (
        <ExtraPage
            testID="legal-screen"
            backTestID="legal-back"
            backLabel={t('auth:frame.backToShop')}
            onBack={() => {
                router.push('/discover');
            }}
            icon={page.slug === 'privacy' ? 'shield' : 'fileText'}
            title={t(page.titleKey)}
            titleTestID="legal-title"
        >
            <ExtraCard>
                {/* The document's own direction: English stays left to right on an Arabic page. */}
                <View
                    testID="legal-text"
                    // Web attributes React Native's types leave out.
                    {...({ lang: language, dir: language === 'ar' ? 'rtl' : 'ltr' } as object)}
                    className="max-w-[720px] flex-col gap-3"
                >
                    {blocks.map((block, index) => (
                        <Block key={index} block={block} first={index === 0} />
                    ))}
                </View>
            </ExtraCard>
        </ExtraPage>
    );
}

const BODY = 'text-base leading-7 text-content-secondary text-start';

function Block({ block, first }: { readonly block: LegalBlock; readonly first: boolean }) {
    if (block.kind === 'list') {
        return (
            <View role="list" className="flex-col gap-2">
                {block.items.map((item) => (
                    <View key={item} role="listitem" className="flex-row gap-3">
                        <View
                            aria-hidden
                            className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-surface-brand"
                        />
                        <RNText className={cx('min-w-0 flex-1', BODY)}>{item}</RNText>
                    </View>
                ))}
            </View>
        );
    }
    if (block.kind === 'heading' || block.kind === 'subheading') {
        const main = block.kind === 'heading';
        return (
            <RNText
                accessibilityRole="header"
                aria-level={main ? 2 : 3}
                className={cx(
                    'font-bold text-content-primary text-start',
                    main ? 'font-display text-xl' : 'text-base',
                    first ? null : main ? 'mt-5' : 'mt-2',
                )}
            >
                {block.text}
            </RNText>
        );
    }
    return (
        <RNText
            className={
                block.kind === 'strong'
                    ? 'text-base font-semibold leading-7 text-content-primary text-start'
                    : BODY
            }
        >
            {block.text}
        </RNText>
    );
}
