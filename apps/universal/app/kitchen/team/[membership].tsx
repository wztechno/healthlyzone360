import { kitchenScreen } from '../../../src/features/kitchen-admin/kitchen-screen.tsx';

/** `/kitchen/team/{membership}` — one person's roles, where they work, and whether they still may. */
const TeamMemberScreen = kitchenScreen(
    'kitchen-team-member-loading',
    async () =>
        (await import('../../../src/features/kitchen-admin/screens/index.ts')).TeamMemberScreen,
);

export default function KitchenTeamMember() {
    return <TeamMemberScreen />;
}
