// @ts-check
// Where "Allow everything" on a terminal shows (alloweverything.js keeps the flag): a checkbox in its menu for Claude Code
// and Codex, the "Allows everything" mark in its header (how many it allowed, and a click lists them) and an open lock on its sidebar row.

import { runningAgent, on, EVENTS } from './store.js';
import { agentKind } from './agentkinds.js';
import { ICONS } from './ui.js';
import { find } from './dom.js';
import { setAllowEverything } from './alloweverything.js';
import { allowsEverything } from './allows.js';
import { allowedOf } from './allowedlist.js';
import { toggleAllowed } from './allowedpop.js';
import { ALLOW_LOCK_HTML, LOCK_CLASS, MARK_TEXT } from './allowallbutton.js';

const MENU_LABEL = 'Allow everything';

/** The header's mark while it's on (header.js has ALLOW_MARK_HTML). */
export const ALLOW_MARK = '.allow-mark';
/** How many it allowed so far, after the mark's words. */
const ALLOW_COUNT = '.allow-count';
export const ALLOW_MARK_HTML = `<button class="access-mark allow-mark" title="It runs every command without asking. Click to see what it ran." aria-haspopup="dialog" hidden>${ICONS.unlock}${MARK_TEXT}<b class="allow-count" hidden></b></button>`;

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
  ? [{ id: 'allowEverything', label: MENU_LABEL, icon: ICONS.unlock, checked: allowsEverything(tab), action: () => setAllowEverything(tab, !allowsEverything(tab)) }]
  : []);

/**
 * Shows or hides the header's mark, with how many it allowed.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
export function showAllowMark(tab, header) {
  const mark = find(header, ALLOW_MARK), counter = find(mark, ALLOW_COUNT);
  const { count } = allowedOf(tab);
  mark.hidden = !allowsEverything(tab);
  counter.hidden = !count;
  counter.textContent = String(count);
}

on(EVENTS.allowed, (/** @type {Tab} */ tab) => { if (tab.view?.header) showAllowMark(tab, tab.view.header); });

/**
 * A click on the header's mark lists what it allowed, where it's turned off too.
 * @param {Tab} tab
 * @param {HTMLElement} header
 */
export function wireAllowMark(tab, header) {
  const mark = find(header, ALLOW_MARK);
  mark.addEventListener('click', () => toggleAllowed(tab, mark));
}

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
