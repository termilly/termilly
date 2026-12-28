// @ts-check
// The rows of what stands beside a chat in Focus (js/focussides.js, js/focussidesmore.js): only markup, no state.

import { escapeHtml } from './ui.js';

/**
 * What an item is drawn from: the chat's terminal and its workspace, the terminal's family (js/focusviewrules.js), the
 * user's prompts with the one the feed is at and the parts of its answer, that prompt's lines, how the item shows, the
 * Notepad page picked, whether its long list is open, those open (an item's groups
 * have their own), and what draws the sides again once more is known.
 * @typedef {{ tab: Tab, ws: Workspace, family: Tab[], prompts: import('./chatprompts.js').OwnPrompt[], at: number, parts: import('./chatparts.js').ChatPart[],
 *   turn: () => import('./compactsteps.js').CompactLine[], form: string, page?: string, all: boolean,
 *   open?: ReadonlySet<string>, redraw: () => void }} SideContext
 */

/** Opens or closes a long list: its item, or a group of one. */
export const SHOW_ALL = 'data-beside-all';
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
 * @param {{ all: boolean, last?: boolean }} how
 */
export function limitedHtml(item, rows, rowHtml, { all, last = false }) {
  // One more is as short as the row that would hide it.
  if (rows.length <= MAX_ROWS + 1) return rows.map(rowHtml).join('');
  const shown = all ? rows : last ? rows.slice(-MAX_ROWS) : rows.slice(0, MAX_ROWS);
  return `${shown.map(rowHtml).join('')}<button class="beside-row beside-all" ${SHOW_ALL}="${item}">${nameHtml(all ? 'Show fewer' : `Show all ${rows.length}`)}</button>`;
}
