import { createContext, useContext } from 'react';

/**
 * Whether the workspace sidebar is showing its labels. Read by what a caller hands the sidebar —
 * the account at its foot — which cannot know otherwise.
 */
export const SidebarExpandedContext = createContext(false);

export function useSidebarExpanded(): boolean {
    return useContext(SidebarExpandedContext);
}
