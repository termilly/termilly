// @ts-check
// How the title bar shows as the settings are now (Settings › Appearance › Layout): whether it hides itself, in which
// style, and whether Termilly's logo in the sidebar opens it (the style Workspace icon).

import { state } from './store.js';
import { isMinimal } from './panebar.js';
import { SETTING_VALUES } from './constants.js';

const { toolbarStyle } = SETTING_VALUES;

/** How it shows while it hides itself: SETTING_VALUES.toolbarStyle. */
export const styleNow = () => state.settings.interface.toolbarStyle ?? toolbarStyle.default;

/** Normal only: Minimal's strip stays. */
export const titleBarHides = () => !isMinimal() && !!state.settings.interface.hideTitleBar;

/** Whether a click on that logo opens it. The status bar has no logo then (js/windowbar.js). */
export const opensFromLogo = () => titleBarHides() && styleNow() === toolbarStyle.icon;
