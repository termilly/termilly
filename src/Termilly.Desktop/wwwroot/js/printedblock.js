// @ts-check
// What a command of the agent's own printed on its screen (Copilot's /changelog: "● Changelog for v1.0.128" and its
// list), which its session's events never hold, read off the screen for the Chat view's feed (printedcommands.js).
// Rules only, no page.

/** What starts a block the agent printed. */
const BLOCK_START = /^● /;
/** The gutter Copilot draws down the left of its feed, and down its right. */
const LEFT_GUTTER = /^\s*┃ ?/;
const RIGHT_GUTTER = /\s*┃\s*$/;
/** What ends the feed: an input box's edge (▄▄▄, ▀▀▀, the bar's ends ╻ ╹), or the status row (" ~   Session: …"). */
const FEED_END = /^\s*([╻╹]|[▄▀]{4}|~\s{2,})/;
/** The button Copilot draws over its feed when it's scrolled up, in the middle of a row. */
const JUMP_BUTTON = /\s*Jump to latest ↓\s*/;

/** A row as the agent wrote it: without the gutters and the button over it. @param {string} row */
const plain = row => row.replace(JUMP_BUTTON, '  ').replace(LEFT_GUTTER, '').replace(RIGHT_GUTTER, '');

/**
 * The last block the agent printed in its feed, from its "●" row down to the input box: its first row's words, then
 * its rows with their common indent taken off. Null when there's none.
 * @param {string[]} rows the screen's rows (and the scrollback's above them)
 * @returns {string | null}
 */
export function lastPrintedBlock(rows) {
  const lines = rows.map(plain);
  const start = lines.findLastIndex(line => BLOCK_START.test(line));
  if (start < 0) return null;
  const after = rows.slice(start + 1).findIndex(row => FEED_END.test(row));
  const end = after < 0 ? rows.length : start + 1 + after;
  const body = lines.slice(start + 1, end).map(line => line.trimEnd());
  while (body.length && !body.at(-1)) body.pop();
  const indent = Math.min(...body.filter(Boolean).map(line => line.length - line.trimStart().length));
  const title = lines[start].replace(BLOCK_START, '').trim();
  return [title, ...body.map(line => line.slice(Number.isFinite(indent) ? indent : 0))].join('\n').trim();
}
