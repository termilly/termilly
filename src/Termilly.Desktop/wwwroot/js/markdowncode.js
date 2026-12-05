// @ts-check
// Inline code on and off in a Notepad page (js/markdownedit.js). Its mark is a run of backticks longer than any run in
// the code, with a space inside each end when the code starts or ends with a backtick; taking it off takes the whole
// run, and those spaces.

import { LF, runOf, trimmed, partsOf, runsIn, unescaped, paragraphOf } from './markdownlines.js';

/** @typedef {import('./markdownlines.js').Edit} Edit */
/** @typedef {{ start: number, end: number }} Part */
/** @typedef {{ start: number, end: number, codeStart: number, codeEnd: number }} Span a code span's outer ends and its code's */

const BACKTICK = '`';
const SPACE = ' ';
const BACKTICKS = /`+/g;

/**
 * Whether a run of n backticks ending at `from` is closed by the run starting at `at`: the first run of the same length
 * after it closes it, as Markdown pairs them.
 * @param {string} text @param {number} from @param {number} n @param {number} at
 */
function closedAt(text, from, n, at) {
  // Its own copy: a shared global pattern keeps where it stopped.
  const runs = new RegExp(BACKTICKS);
  runs.lastIndex = from;
  for (let m = runs.exec(text); m; m = runs.exec(text)) {
    if (m[0].length === n) return m.index === at;
  }
  return false;
}

/**
 * Whether the run of n backticks at `at` opens a span: read from the line's start, each run opens unless a span is open,
 * which only a run of its own length closes. So in `a` and `b` the run after a closes, it doesn't open. A backslash
 * escapes a backtick only outside a span: inside one it's code like the rest.
 * @param {string} text @param {number} at @param {number} n
 */
function opens(text, at, n) {
  const { from, to } = paragraphOf(text, at);
  const runs = runsIn(text, from, to, BACKTICK);
  let open = 0;
  for (const [i, typed] of runs.entries()) {
    if (open > 0) {
      if (typed.start === at) return false;
      if (typed.length === open) open = 0;
      continue;
    }
    const run = unescaped(typed);
    if (!run) continue;
    // A run with no run of its length after it closes nothing: its backticks are plain text.
    const closes = runs.slice(i + 1).some(later => later.length === run.length);
    if (run.start === at) return closes && run.length === n;
    if (closes) open = run.length;
  }
  return false;
}

/**
 * The code span a part is, or is in: its backticks just outside the part, outside past a space each side, or just
 * inside it. Null when it isn't code.
 * @param {string} text @param {Part} p
 * @returns {Span | null}
 */
function spanOf(text, { start, end }) {
  // The caret in an empty pair (`|`): one run, half each side.
  const back = runOf(text, start, BACKTICK, -1);
  if (start === end && back > 0 && back === runOf(text, end, BACKTICK, 1)) {
    return { start: start - back, end: end + back, codeStart: start, codeEnd: end };
  }
  for (const pad of [0, 1]) {
    const padded = !pad || (text[start - 1] === SPACE && text[end] === SPACE);
    const n = runOf(text, start - pad, BACKTICK, -1);
    if (padded && n > 0 && n === runOf(text, end + pad, BACKTICK, 1) && opens(text, start - pad - n, n) && closedAt(text, start - pad, n, end + pad)) {
      return { start: start - pad - n, end: end + pad + n, codeStart: start, codeEnd: end };
    }
  }
  const n = runOf(text, start, BACKTICK, 1);
  if (n === 0 || n !== runOf(text, end, BACKTICK, -1) || end - start <= 2 * n || !opens(text, start, n) || !closedAt(text, start + n, n, end - n)) return null;
  const pad = end - start - 2 * n >= 2 && text[start + n] === SPACE && text[end - n - 1] === SPACE ? 1 : 0;
  return { start, end, codeStart: start + n + pad, codeEnd: end - n - pad };
}

/**
 * The code spans of the paragraph holding `at`, as Markdown pairs their backticks (see opens).
 * @param {string} text @param {number} at
 * @returns {Span[]}
 */
export function spansIn(text, at) {
  const { from, to } = paragraphOf(text, at);
  const runs = runsIn(text, from, to, BACKTICK);
  /** @type {Span[]} */
  const spans = [];
  for (let i = 0; i < runs.length; i++) {
    const run = unescaped(runs[i]);
    if (!run) continue;
    let close = i + 1;
    while (close < runs.length && runs[close].length !== run.length) close++;
    if (close === runs.length) continue;
    const n = run.length;
    const end = runs[close].start + n;
    const pad = runs[close].start - run.start - n >= 2 && text[run.start + n] === SPACE && text[end - n - 1] === SPACE ? 1 : 0;
    spans.push({ start: run.start, end, codeStart: run.start + n + pad, codeEnd: end - n - pad });
    i = close;
  }
  return spans;
}

/**
 * The code span a part lies in, past its backticks, or null.
 * @param {string} text @param {Part} p
 */
const spanAround = (text, { start, end }) => spansIn(text, start).find(span => span.start < start && end < span.end) ?? null;

/**
 * The code span a selection on one line is, or is in; null over several lines or outside code.
 * @param {string} text @param {number} start @param {number} end
 */
function codeOf(text, start, end) {
  if (text.slice(start, end).includes(LF)) return null;
  const part = start === end ? { start, end } : trimmed(text, start, end);
  // The span around it first: backticks the caret is next to may be code inside a longer span.
  return spanAround(text, part) ?? spanOf(text, part);
}

/** Whether a selection on one line is inline code (Inline code shows pressed). @param {string} text @param {number} start @param {number} end */
export const inCode = (text, start, end) => codeOf(text, start, end) !== null;

/**
 * A part made code: backticks one longer than the longest run in it.
 * @param {string} text @param {Part} p
 * @returns {Edit}
 */
function addCode(text, { start, end }) {
  const code = text.slice(start, end);
  const longest = Math.max(0, ...[...code.matchAll(BACKTICKS)].map(m => m[0].length));
  const mark = BACKTICK.repeat(longest + 1);
  const pad = code.startsWith(BACKTICK) || code.endsWith(BACKTICK) ? SPACE : '';
  const at = start + mark.length + pad.length;
  return { text: text.slice(0, start) + mark + pad + code + pad + mark + text.slice(end), selectionStart: at, selectionEnd: at + code.length };
}

/** A code span back to its code, selected. @param {string} text @param {Span} span @returns {Edit} */
function removeCode(text, span) {
  const code = text.slice(span.codeStart, span.codeEnd);
  return { text: text.slice(0, span.start) + code + text.slice(span.end), selectionStart: span.start, selectionEnd: span.start + code.length };
}

/**
 * Inline code on or off. Over several lines each line's part is done on its own: on for the lines without it unless
 * every one has it already, then off for all.
 * @param {string} text @param {number} start @param {number} end
 * @returns {Edit}
 */
export function toggleCode(text, start, end) {
  if (!text.slice(start, end).includes(LF)) {
    // The caret anywhere in code takes the code off, as it shows Inline code pressed.
    const span = codeOf(text, start, end);
    return span ? removeCode(text, span) : addCode(text, start === end ? { start, end } : trimmed(text, start, end));
  }
  // One code span over the lines (`one↵two`): its backticks come off as a whole.
  const whole = spanOf(text, trimmed(text, start, end));
  if (whole) return removeCode(text, whole);
  const parts = partsOf(text, start, end);
  if (!parts.length) return { text, selectionStart: start, selectionEnd: end };
  const spans = parts.map(p => spanOf(text, p));
  const allOn = spans.every(Boolean);
  let out = text;
  // From the last line up, so each change leaves the lines above where they were.
  for (let i = parts.length - 1; i >= 0; i--) {
    const span = spans[i];
    if (allOn && span) out = removeCode(out, span).text;
    else if (!span) out = addCode(out, parts[i]).text;
  }
  // The selection over the lines' parts with their marks.
  const first = allOn && spans[0] ? spans[0].start : parts[0].start;
  const lastSpan = spans.at(-1);
  const last = allOn && lastSpan ? lastSpan.end : /** @type {Part} */ (parts.at(-1)).end;
  return { text: out, selectionStart: first, selectionEnd: last + out.length - text.length };
}
