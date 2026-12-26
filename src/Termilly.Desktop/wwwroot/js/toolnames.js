// @ts-check
// A title bar button's name, read from its tooltip, where it's written once ("Notification center: 2 need you
// (Ctrl+Alt+A)"), and its shortcut as it is now: for the Quick bar, and for the forms that show them beside the icon
// (js/toolbarform.js).

import { keysOf } from './keymap.js';

/** Its tooltip, also once js/tooltips.js has taken it. @param {HTMLElement} el */
const tipOf = el => el.dataset.tip || el.title || '';

/** Its name: without its keys or what it counts. @param {HTMLElement} el */
export const toolName = el => tipOf(el).replace(/\s*\(.*$/, '').replace(/:.*$/, '');

/**
 * Its shortcut's keys now, which Settings › Keyboard may have changed, or nothing. Its button names the shortcut
 * (index.html): data-shortcut, or data-command where a click runs the same command.
 * @param {HTMLElement} el
 */
export const toolKeys = el => keysOf(el.dataset.shortcut ?? el.dataset.command ?? '');

/** Names that are too long under an icon. @type {Readonly<Record<string, string>>} */
const SHORT = Object.freeze({ 'Notification center': 'Notifications', 'Snippets and tasks': 'Snippets', 'File Explorer': 'Files' });

/** Its name as it fits under its icon. @param {HTMLElement} el */
export const shortToolName = el => SHORT[toolName(el)] ?? toolName(el);
