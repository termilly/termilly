// @ts-check
// Termilly's own menu (js/appmenurules.js: Settings, the website's pages, the update check). The logo on the window's
// status bar opens it (js/windowbar.js); while the logo is in the sidebar and opens the toolbar, a button of the toolbar's own does, last in it.

import { emit, EVENTS } from './store.js';
import { APP_MARK, APP_NAME } from './applogo.js';
import { APP_MENU, APP_COMMAND } from './appmenurules.js';
import { showMenu } from './popups.js';
import { openToolbarMenu } from './toolbarmenu.js';
import { checkForUpdatesAloud } from './update.js';
import { giftStar } from './giftstar.js';
import { send } from './host.js';
import { PAGE } from './protocol.js';
import { ICONS } from './ui.js';
import { APP_TOOLS, TOOLBAR } from './dom.js';

/** What a row of the menu does in the app. @type {Record<string, () => void>} */
const APP_RUNS = {
  [APP_COMMAND.settings]: () => emit(EVENTS.openSettings),
  [APP_COMMAND.star]: giftStar,
  [APP_COMMAND.update]: checkForUpdatesAloud,
};

/**
 * A row of the menu as showMenu takes it: a submenu, what it does in the app, or the page it opens.
 * @param {import('./appmenurules.js').AppMenuRow} row
 * @returns {import('./popups.js').MenuItem}
 */
const appMenuItem = row => ({
  label: row.label,
  icon: /** @type {Record<string, string>} */ (ICONS)[row.icon],
  ...(row.rows
    ? { submenu: () => (row.rows ?? []).map(appMenuItem) }
    : { action: row.command ? APP_RUNS[row.command] : () => send(PAGE.openUrl, { url: row.url }) }),
});

/** @param {HTMLElement} anchor the button it opens from @param {'below' | 'above'} [side] */
export function openAppMenu(anchor, side) {
  showMenu(APP_MENU.map(appMenuItem), anchor, { side });
}

/** The toolbar's group with its one button, in the page only while the sidebar's logo opens the toolbar. */
export const appTools = document.createElement('div');
appTools.className = `${TOOLBAR.slice(1)} ${APP_TOOLS}`;
const button = document.createElement('button');
button.className = 'tool';
button.title = APP_NAME;
button.innerHTML = APP_MARK + ICONS.rowChevron;
// The keyboard stays in the terminal, as with the other buttons.
button.addEventListener('mousedown', e => e.preventDefault());
button.addEventListener('click', () => openAppMenu(button));
button.addEventListener('contextmenu', e => openToolbarMenu(e));
appTools.append(button);
