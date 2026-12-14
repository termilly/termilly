// @ts-check
// Whole lines in the Notepad's text (js/notepadview.js): where the caret's line mark shows inside the box, and the
// line under a point on the box's left margin, so a click there selects that line (all its rows when it wraps) and a
// drag from there selects every line it passes, as in code editors.

const LF = '\n';

/** What the pointer is over in the box, each with its own pointer (css/panels.css: .np-text[data-spot]). */
export const SPOT = Object.freeze({ text: 'text', margin: 'margin', scrollbar: 'scrollbar' });

/**
 * What a point in the box is over: its scroll bars (an arrow, not the text beam), its left margin (where a click
 * selects lines), or the text.
 * @param {{ width: number, height: number, margin: number }} box its size inside the scroll bars, and its left margin
 * @param {number} x from the box's left
 * @param {number} y from the box's top
 */
export function spotAt(box, x, y) {
  if (x >= box.width || y >= box.height) return SPOT.scrollbar;
  return x < box.margin ? SPOT.margin : SPOT.text;
}

/**
 * The caret's line mark kept inside the box: cut where the line goes past its top or bottom, none when the line is out
 * of sight (scrolled above the box, it showed over the toolbar).
 * @param {number} top where the line starts, from the box's top
 * @param {number} height
 * @param {number} view the box's height inside its scroll bars
 * @returns {{ top: number, height: number } | null}
 */
export function bandInView(top, height, view) {
  const from = Math.max(top, 0);
  const to = Math.min(top + height, view);
  return to > from ? { top: from, height: to - from } : null;
}

/**
 * The line at a height in the text: the one whose rows take it in; above the first, the first; below the last, the last.
 * @param {readonly number[]} tops where each line starts
 * @param {readonly number[]} heights
 * @param {number} y from the text's top (scrolling counted)
 */
export function lineAtY(tops, heights, y) {
  for (let i = 0; i < tops.length; i++) if (y < tops[i] + heights[i]) return i;
  return Math.max(tops.length - 1, 0);
}

/**
 * Where lines `first` to `last` (from 0, either way round) start and end in the text: up to the next line's start,
 * so the line break comes with them, as an editor selects a whole line.
 * @param {string} text
 * @param {number} first
 * @param {number} last
 */
export function linesSpan(text, first, last) {
  const [a, b] = first <= last ? [first, last] : [last, first];
  let start = 0;
  for (let i = 0; i < a; i++) {
    const next = text.indexOf(LF, start);
    if (next < 0) break;
    start = next + 1;
  }
  let end = start;
  for (let i = a; i <= b; i++) {
    const next = text.indexOf(LF, end);
    if (next < 0) return { start, end: text.length };
    end = next + 1;
  }
  return { start, end };
}
