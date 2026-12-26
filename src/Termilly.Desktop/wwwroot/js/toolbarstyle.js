// @ts-check
// How the title bar shows as the settings are now (Settings › Appearance › Layout): whether it hides itself, in which
// style, and which logo opens it in the style Workspace icon: the one on the window's status bar, or while that is off,
// one in the sidebar's Workspaces bar.

import { state } from './store.js';
import { isMinimal } from './panebar.js';
import { windowBarShown } from './statusbarrules.js';
import { SETTING_VALUES } from './constants.js';

const { toolbarStyle } = SETTING_VALUES;

/** How it shows while it hides itself: SETTING_VALUES.toolbarStyle. */
export const styleNow = () => state.settings.interface.toolbarStyle ?? toolbarStyle.default;

/** Normal only: Minimal's strip stays. */
export const titleBarHides = () => !isMinimal() && !!state.settings.interface.hideTitleBar;

/** Whether a click on a logo opens it. */
export const opensFromLogo = () => titleBarHides() && styleNow() === toolbarStyle.icon;

/** Whether that logo is the status bar's. */
export const opensFromStatusBar = () => opensFromLogo() && windowBarShown(state.settings);
