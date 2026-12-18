// @ts-check
// A panel an agent draws in a frame of its own in its input box's place (Copilot's /tasks, and the screens its menus
// open: ╭─╮ on top, │ down each side, ╰─╯ under it), read off the screen for the Chat view's drawer (compactdrawer.js).
// Rules only, no page.

/** The frame's top edge, its sides, and its bottom edge. */
const TOP_EDGE = /^\s*╭─/;
const BOTTOM_EDGE = /^\s*╰─+.*╯\s*$/;
const SIDES = /^\s*│ ?|\s*│\s*$/g;

/**
 * The frame the screen ends with, the last row with anything in it its bottom edge: the row of its top edge (the
 * screen's top when that's above it) and the rows inside, without its sides. Null when the screen doesn't end so.
 * @param {string[]} rows the screen's rows
 * @returns {{ top: number, inner: string[] } | null}
 */
export function bottomFrame(rows) {
  const bottom = rows.findLastIndex(row => row.trim());
  if (bottom < 0 || !BOTTOM_EDGE.test(rows[bottom])) return null;
  const top = rows.slice(0, bottom).findLastIndex(row => TOP_EDGE.test(row));
  return { top: Math.max(0, top), inner: rows.slice(top + 1, bottom).map(row => row.replace(SIDES, '')) };
}
