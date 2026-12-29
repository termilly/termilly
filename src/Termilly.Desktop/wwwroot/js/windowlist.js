// @ts-check
// Termilly's windows that the sidebar's Windows group lists (js/sidebarwindows.js): the Notepad, Git, To do and
// Schedules, docked or in a window of their own, and the Settings page. Each registers how it's opened and closed, so the list imports none.

/** The windows, in the list's order. Those a workspace can have on a page have that tool's name (js/workspacetoolrules.js TOOL). */
export const WINDOW = Object.freeze({ notepad: 'notepad', git: 'git', todo: 'todo', schedules: 'schedules', settings: 'settings' });
/** What the Settings page is called where the page in front is named. */
export const SETTINGS_NAME = 'Settings';
const ORDER = Object.values(WINDOW);

/**
 * A window: its name, icon (markup, 16px), and how it's opened (or brought to the front) and closed. A workspace's page
 * of the same tool isn't it: that stays as it is. One that is a page over the terminals says whether it's in front, and
 * what: the part of it that's open.
 * @typedef {{ label: string, icon: string, isOpen: () => boolean, open: () => unknown, close: () => unknown, count?: () => number, inFront?: () => boolean, what?: () => string }} AppWindow
 */

/** @type {Map<string, AppWindow>} */
const registered = new Map();

/** @param {string} kind @param {AppWindow} window */
export const registerWindow = (kind, window) => void registered.set(kind, window);

/** @param {string | null} kind */
export const windowOf = kind => registered.get(kind ?? '') ?? null;

/** Those there are, in order. */
export const appWindows = () => ORDER.flatMap(kind => {
  const window = registered.get(kind);
  return window ? [{ kind, window }] : [];
});
