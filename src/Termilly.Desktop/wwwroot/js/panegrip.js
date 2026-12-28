// @ts-check
// What of a terminal's title bar drags the terminal (js/panes.js): the whole bar, or only its title. With only the
// title, the rest of the bar moves the main window, as the title bar does. One choice for every terminal, in its menu.

import { state, persist } from './store.js';
import { ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { pressOnGrip } from './windowgrip.js';

/** A pane's title bar (js/header.js). */
export const PANE_HEADER = '.pane-header';
/** Its icon and name: what drags a terminal in a window of its own back (Linux), and the grip when it's only the title. */
export const DRAG_HANDLE = '.pane-title';
/** The class of a title bar whose title alone drags the terminal (css/panes.css). */
const TITLE_GRIP = 'title-grip';
/** What in a title bar keeps its own clicks. */
const CONTROLS = 'button, input';

const isTitleOnly = () => !!state.paneBar.titleGrip;

/**
 * Whether a press there is on a title bar but off its grip: it moves the window, not the terminal.
 * @param {Element} at
 */
export const isOffGrip = at => isTitleOnly() && !!at.closest(PANE_HEADER) && !at.closest(DRAG_HANDLE);

/**
 * Marks the choice on one title bar, for its pointer.
 * @param {HTMLElement} header
 */
export const markGrip = header => { header.classList.toggle(TITLE_GRIP, isTitleOnly()); };

/**
 * Makes the part of a terminal's title bar that's off its grip move the main window; a double-click there maximizes it.
 * @param {Tab} tab
 * @param {HTMLElement} header
 * @param {() => void} focus puts the terminal in use, as any press on its title bar does
 */
export function wireOffGrip(tab, header, focus) {
  // A team member's terminal is never dragged; one in a window of its own has that window's title bar (js/windows.js).
  if (tab.team) return;
  header.addEventListener('mousedown', e => {
    const at = targetOf(e);
    if (e.button !== 0 || tab.detached || at.closest(CONTROLS) || !isOffGrip(at)) return;
    e.preventDefault(); // the keyboard stays in the terminal
    focus();
    pressOnGrip(e);
  });
}

/** @param {boolean} titleOnly */
function setGrip(titleOnly) {
  state.paneBar = { ...state.paneBar, titleGrip: titleOnly || undefined };
  persist();
  for (const header of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(PANE_HEADER))) markGrip(header);
}

/**
 * The terminal menu's entry that picks the grip.
 * @returns {import('./popups.js').MenuItem}
 */
export const gripItem = () => ({
  id: 'grip', label: 'Terminal grip', icon: ICONS.titleBar,
  submenu: () => [
    { label: 'Whole title bar', picked: !isTitleOnly(), action: () => setGrip(false) },
    { label: 'Only the title', title: 'The rest of the title bar moves the Termilly window', picked: isTitleOnly(), action: () => setGrip(true) },
  ],
});
