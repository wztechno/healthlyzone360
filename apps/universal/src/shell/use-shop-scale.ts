import { useEffect } from 'react';
import { Platform } from 'react-native';

/** How many shop pages are mounted: moving to sign-in and back can overlap for a frame. */
let shopPages = 0;

/**
 * On the web, `<html data-scale="shop">` while a shop page is open, so `global.css` can draw the
 * whole page bigger on a large monitor. On `<html>` rather than the page, because dialogs and menus
 * are drawn outside it. The admin never sets it: its pages fill the window instead.
 */
export function useShopScale(): void {
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
        shopPages += 1;
        document.documentElement.dataset['scale'] = 'shop';
        return () => {
            shopPages -= 1;
            if (shopPages === 0) delete document.documentElement.dataset['scale'];
        };
    }, []);
}
