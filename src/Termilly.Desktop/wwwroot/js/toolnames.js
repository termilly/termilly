// @ts-check
// A title bar button's name and shortcut, read from its tooltip, where they're written once ("Notification center: 2
// need you (Ctrl+Alt+A)"): for the Quick bar, and for the forms that show them beside the icon (js/toolbarform.js).

/** Its tooltip, also once js/tooltips.js has taken it. @param {HTMLElement} el */
const tipOf = el => el.dataset.tip || el.title || '';

/** Its name: without its keys or what it counts. @param {HTMLElement} el */
export const toolName = el => tipOf(el).replace(/\s*\(.*$/, '').replace(/:.*$/, '');

/** Its shortcut, or nothing. @param {HTMLElement} el */
export const toolKeys = el => /\(([^()]*)\)\s*$/.exec(tipOf(el))?.[1] ?? '';

/** Names that are too long under an icon. @type {Readonly<Record<string, string>>} */
const SHORT = Object.freeze({ 'Notification center': 'Notifications', 'Snippets and tasks': 'Snippets', 'File Explorer': 'Files' });

/** Its name as it fits under its icon. @param {HTMLElement} el */
export const shortToolName = el => SHORT[toolName(el)] ?? toolName(el);
