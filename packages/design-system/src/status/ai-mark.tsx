import { useTranslation } from 'react-i18next';
import { Text as RNText, View } from 'react-native';

import { Icon } from '../icons/icon.tsx';

/**
 * "✧ AI", beside the label of a field the assistant filled (New ingredient boards, 2026-12-06).
 *
 * A page shows it only while the field still holds what the assistant wrote; once the reader edits
 * the field the value is theirs and the mark goes. It says where a value came from and nothing
 * else, so it is a small pill in the AI blue (the `blue` tint) rather than a `Badge` a reader might take for a
 * status.
 */
export function AiMark({ testID }: { readonly testID?: string | undefined }) {
    const { t } = useTranslation();
    return (
        <View
            testID={testID}
            accessible
            accessibilityLabel={t('designSystem:aiMark.hint')}
            className="h-5 flex-row items-center gap-0.5 rounded-full bg-tint-blue px-1.5"
        >
            <Icon name="sparkle" size="sm" className="text-tint-blue-on" />
            <RNText aria-hidden className="text-role-micro font-bold text-tint-blue-on">
                {t('designSystem:aiMark.label')}
            </RNText>
        </View>
    );
}
