// @ts-check
// Where "Allow everything" on a terminal shows (alloweverything.js keeps the flag): a checkbox in its menu for Claude Code
// and Codex, the "Allows everything" mark in its header (a click turns it off) and an open lock on its sidebar row.

import { runningAgent } from './store.js';
import { agentKind } from './agentkinds.js';
import { ICONS } from './ui.js';
import { find } from './dom.js';
import { allowsEverything, setAllowEverything } from './alloweverything.js';
import { ALLOW_LOCK_HTML, LOCK_CLASS, MARK_TEXT } from './allowallbutton.js';

const MENU_LABEL = 'Allow everything';

/** The header's mark while it's on (header.js has ALLOW_MARK_HTML). */
export const ALLOW_MARK = '.allow-mark';
export const ALLOW_MARK_HTML = `<button class="access-mark allow-mark" title="It runs every command without asking. Click to turn off." hidden>${ICONS.unlock}${MARK_TEXT}</button>`;

/**
 * The menu has it for a terminal running an agent whose permission prompts can be answered for it (agentkinds.js
 * allowsAll), and for one that has it on, so it can be turned off. A team member's is turned on for its whole run, on the run bar.
 * @param {Tab} tab
 */
function offersAllowEverything(tab) {
  const agent = runningAgent(tab);
  return allowsEverything(tab) || (!tab.team && !!agent && agentKind(agent).allowsAll);
}

/**
 * The terminal menu's checkbox, right after Always send notifications (tabmenu.js).
 * @param {Tab} tab
 * @returns {import('./popups.js').MenuItem[]}
 */
export const allowEverythingItems = tab => (offersAllowEverything(tab)
  ? [{ label: MENU_LABEL, icon: ICONS.unlock, checked: allowsEverything(tab), action: () => setAllowEverything(tab, !allowsEverything(tab)) }]
  : []);

/**
 * Shows or hides the header's mark.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
export const showAllowMark = (tab, header) => { find(header, ALLOW_MARK).hidden = !allowsEverything(tab); };

/**
 * A click on the header's mark turns it off.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
export const wireAllowMark = (tab, header) => find(header, ALLOW_MARK).addEventListener('click', () => setAllowEverything(tab, false));

/**
 * The open lock on the terminal's sidebar row while it's on, nothing otherwise.
 * @param {Tab} tab
 */
export const allowLockHtml = tab => (allowsEverything(tab) ? ALLOW_LOCK_HTML : '');

/** The lock's class where it stands in for the row's activity mark, at the row's end (css/sidebar.css). */
const AT_END = 'at-end';

/**
 * Where the lock goes on the terminal's sidebar row: in the activity mark's place at the row's end while the row
 * shows none, after the name while it shows one.
 * @param {Tab} tab
 * @param {boolean} hasActivity whether the row shows an activity mark (a spinner, a tick)
 * @returns {{ afterName: string, atEnd: string }}
 */
export function lockOnRow(tab, hasActivity) {
  const lock = allowLockHtml(tab);
  if (hasActivity) return { afterName: lock, atEnd: '' };
  return { afterName: '', atEnd: lock.replace(`class="${LOCK_CLASS}"`, `class="${LOCK_CLASS} ${AT_END}"`) };
}
