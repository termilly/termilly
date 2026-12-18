// @ts-check
// Where an agent that lists its "/" commands on its own screen (Copilot) draws the list, so the Chat view's drawer
// (compactdrawer.js) opens on it: "/" typed into its input line lists them beside it, one a row ("❯ /add-dir  Allow
// file access…"), each command parted from what it does by two spaces or more. Rules only, no page.

/** A row of the list: what may stand before it (a box's edge, the pointer), the command, a gap, what it does. */
const COMMAND_ROW = /^[\s┃│╻╹▕▏]*[❯›>]?\s*\/[a-z][\w:-]*\s{2,}\S/i;
/** The rows between the list and the input line, at most: its box's edge. */
const NEAR_INPUT_ROWS = 2;
/** The rows a list has at least: a command or two alone may be words the agent printed. */
const LEAST_ROWS = 2;

/**
 * The screen row the drawer opens from to show the list, the row above its first, or -1 when there's none by the input
 * line. A list the agent printed further up (its /help) is part of the feed, not this.
 * @param {string[]} rows the screen's rows
 * @param {number} cursor the input line's row
 */
export function commandListRow(rows, cursor) {
  const isCommand = (/** @type {number} */ y) => COMMAND_ROW.test(rows[y] ?? '');
  // Above the input line: from the row over it up to the list's end, then up to its start.
  let end = cursor - 1;
  while (end >= 0 && end >= cursor - NEAR_INPUT_ROWS && !isCommand(end)) end--;
  if (end >= 0 && isCommand(end)) {
    let start = end;
    while (start > 0 && isCommand(start - 1)) start--;
    if (end - start + 1 >= LEAST_ROWS) return Math.max(0, start - 1);
  }
  // Below it: the input line stays in view above the list.
  let below = cursor + 1;
  while (below < rows.length && below <= cursor + NEAR_INPUT_ROWS && !isCommand(below)) below++;
  let last = below;
  while (last < rows.length && isCommand(last)) last++;
  return last - below >= LEAST_ROWS ? Math.max(0, cursor - 1) : -1;
}
