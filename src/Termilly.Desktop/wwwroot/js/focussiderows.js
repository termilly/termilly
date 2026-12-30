// @ts-check
// The rows of what stands beside a chat in Focus (js/focussides.js, js/focussidesmore.js): only markup, no state.

import { escapeHtml } from './ui.js';

/**
 * What an item is drawn from: the chat's terminal and its workspace, the terminal's family (js/focusviewrules.js), the
 * user's prompts with the one the feed is at and the parts of its answer, that prompt's lines, how the item shows, what it leaves out and what is folded, the
 * Notepad page picked, whether its long list is open, those open (an item's groups
 * have their own), and what draws the sides again once more is known.
 * @typedef {{ tab: Tab, ws: Workspace, family: Tab[], prompts: import('./chatprompts.js').OwnPrompt[], at: number, parts: import('./chatparts.js').ChatPart[],
 *   turn: () => import('./compactsteps.js').CompactLine[], form: string, off?: readonly string[], folded?: readonly string[], page?: string, all: boolean,
 *   open?: ReadonlySet<string>, redraw: () => void }} SideContext
 */

/** Opens or closes a long list: its item, or a group of one. */
export const SHOW_ALL = 'data-beside-all';
/** Folds something, or opens it (js/focussiderules.js). */
export const FOLD = 'data-beside-fold';
/** A list longer than this ends with "Show all": a chat's other items stay in sight. */
export const MAX_ROWS = 6;

/** @param {string} name */
export const nameHtml = name => `<span class="beside-name">${escapeHtml(name)}</span>`;

/**
 * A long list's rows: the first ones, or the last, then a row that shows them all. Only those shown are made.
 * @template T
 * @param {string} item
 * @param {T[]} rows
 * @param {(row: T) => string} rowHtml
 * @param {{ all: boolean, last?: boolean, most?: number }} how
 */
export function limitedHtml(item, rows, rowHtml, { all, last = false, most = MAX_ROWS }) {
  // One more is as short as the row that would hide it.
  if (rows.length <= most + 1) return rows.map(rowHtml).join('');
  const shown = all ? rows : last ? rows.slice(-most) : rows.slice(0, most);
  return shown.map(rowHtml).join('') + showAllHtml(item, rows.length, all);
}

/** The row that shows all of a long list, or fewer. @param {string} item @param {number} count @param {boolean} all */
export const showAllHtml = (item, count, all) => `<button class="beside-row beside-all" ${SHOW_ALL}="${item}">${nameHtml(all ? 'Show fewer' : `Show all ${count}`)}</button>`;
