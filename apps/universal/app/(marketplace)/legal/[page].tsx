import { useLocalSearchParams } from 'expo-router';

import { LegalScreen } from '../../../src/features/legal/legal-pages.tsx';

/** `/legal/<slug>` — a published legal page. The list is in `legal-pages.tsx`. */
export default function Legal() {
    const { page } = useLocalSearchParams<{ page?: string }>();
    return <LegalScreen slug={page} />;
}
