// @ts-check
// The two status bars' switches: the window's, along its bottom (Settings › Appearance › Layout, js/windowbar.js), and
// the one under each terminal (Settings › Terminal, js/statusbar.js). Each is on until switched off.

/** @typedef {{ interface?: { windowStatusBar?: boolean }, terminal?: { statusBar?: boolean } }} BarSettings */

/** @param {BarSettings} s */
export const windowBarShown = s => s.interface?.windowStatusBar !== false;

/** @param {BarSettings} s */
export const terminalBarsShown = s => s.terminal?.statusBar !== false;

/** The plan's limits show on both bars: they are worth reading while either does. @param {BarSettings} s */
export const limitsShown = s => windowBarShown(s) || terminalBarsShown(s);

/**
 * No window bar speaks for this terminal: it is in a window of its own, or the window's bar is off. Its own bar then
 * says the branch and the plan's limits itself.
 * @param {{ detached?: unknown }} tab
 * @param {BarSettings} s
 */
export const noWindowBarFor = (tab, s) => !!tab.detached || !windowBarShown(s);
