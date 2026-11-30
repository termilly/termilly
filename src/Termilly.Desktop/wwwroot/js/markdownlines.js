// @ts-check
// Lines and runs of characters in a Notepad page's text, for its Markdown formatting (js/markdownedit.js,
// js/markdowncode.js).

/** @typedef {{ text: string, selectionStart: number, selectionEnd: number }} Edit a page's text and selection after a command */

export const LF = '\n';

/** Where the line holding `at` starts. @param {string} text @param {number} at */
export const lineStart = (text, at) => (at > 0 ? text.lastIndexOf(LF, at - 1) + 1 : 0);

/** Where the line holding `at` ends (its line feed, or the text's end). @param {string} text @param {number} at */
export function lineEnd(text, at) {
  const end = text.indexOf(LF, at);
  return end < 0 ? text.length : end;
}

/**
 * The whole lines a selection touches: a selection that ends at a line's very start leaves that line out.
 * @param {string} text @param {number} start @param {number} end
 */
export function linesOf(text, start, end) {
  const last = end > start && text[end - 1] === LF ? end - 1 : end;
  const from = lineStart(text, start);
  const to = lineEnd(text, last);
  return { from, to, lines: text.slice(from, to).split(LF) };
}

export const isBlank = (/** @type {string} */ line) => line.trim() === '';

/**
 * How many of a character run back from `at` (dir -1) or on from it (dir 1).
 * @param {string} text @param {number} at @param {string} ch @param {-1|1} dir
 */
export function runOf(text, at, ch, dir) {
  let n = 0;
  for (let i = dir < 0 ? at - 1 : at; i >= 0 && i < text.length && text[i] === ch; i += dir) n++;
  return n;
}

const BACKSLASH = '\\';
const PARAGRAPH_BREAK = LF + LF;

/**
 * The paragraph holding `at`: from the blank line before it to the one after (a code span can run over its lines).
 * @param {string} text @param {number} at
 */
export function paragraphOf(text, at) {
  const before = text.lastIndexOf(PARAGRAPH_BREAK, at - 1);
  const after = text.indexOf(PARAGRAPH_BREAK, at);
  return { from: before < 0 ? 0 : before + PARAGRAPH_BREAK.length, to: after < 0 ? text.length : after };
}

/** @typedef {{ start: number, length: number, escaped: number }} Run a run of a character; escaped: 1 when a backslash is before it */

/**
 * The runs of a character from..to, in order, as typed: where each starts, how long it is and whether a backslash is
 * before it.
 * @param {string} text @param {number} from @param {number} to @param {string} ch
 * @returns {Run[]}
 */
export function runsIn(text, from, to, ch) {
  const runs = [];
  for (let i = from; i < to; i++) {
    if (text[i] !== ch) continue;
    const length = runOf(text, i, ch, 1);
    runs.push({ start: i, length, escaped: runOf(text, i, BACKSLASH, -1) % 2 });
    i += length - 1;
  }
  return runs;
}

/**
 * A run as marks outside code: a backslash makes its first character plain text (\* is a star, not a mark), so it
 * starts one later; null when that leaves nothing.
 * @param {Run} run
 * @returns {Run | null}
 */
export const unescaped = run => (run.length > run.escaped
  ? { start: run.start + run.escaped, length: run.length - run.escaped, escaped: 0 } : null);

/**
 * The runs of a character on the line holding `at` that can be marks: escaped characters left out.
 * @param {string} text @param {number} at @param {string} ch
 * @returns {Run[]}
 */
export const marksOnLine = (text, at, ch) => runsIn(text, lineStart(text, at), lineEnd(text, at), ch)
  .map(unescaped).filter(run => run !== null);

/**
 * A selection's ends moved in past the spaces at its edges (a mark around a space isn't Markdown).
 * @param {string} text @param {number} start @param {number} end
 */
export function trimmed(text, start, end) {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { start, end };
}

/**
 * Each selected line's part (spaces at its edges left out), blank ones skipped.
 * @param {string} text @param {number} start @param {number} end
 */
export function partsOf(text, start, end) {
  const { from, lines } = linesOf(text, start, end);
  /** @type {{ start: number, end: number }[]} */
  const parts = [];
  let at = from;
  for (const line of lines) {
    const t = trimmed(text, Math.max(at, start), Math.min(at + line.length, end));
    if (t.start < t.end) parts.push(t);
    at += line.length + 1;
  }
  return parts;
}

// ---- Lists and blocks ----

/**
 * A line's indent and list mark: a task (- [ ] or - [x]), a bullet (- * +) or a number (1. or 1)), each followed
 * by one to four spaces, as Markdown allows.
 */
const LIST_LINE = /^(?<indent>\s*)(?:(?<task>[-*+] {1,4}\[[ xX]\] {1,4})|(?<bullet>[-*+] {1,4})|\d+[.)] {1,4})/;
export const LIST_KIND = Object.freeze({ tasks: 'tasks', bullets: 'bullets', numbered: 'numbered' });

/** A line's list kind and the length of its indent and mark, or null. @param {string} line */
export function listOf(line) {
  const m = LIST_LINE.exec(line);
  if (!m) return null;
  const { indent = '', task, bullet } = m.groups ?? {};
  const kind = task ? LIST_KIND.tasks : bullet ? LIST_KIND.bullets : LIST_KIND.numbered;
  return { kind, indent, mark: m[0].slice(indent.length), length: m[0].length };
}

/**
 * A block put in place of the selection on lines of its own, a blank line from the text around it.
 * @param {string} text @param {number} start @param {number} end @param {string} block
 * @param {number} pickFrom where in the block to select from @param {number} pickTo
 * @returns {Edit}
 */
export function insertBlock(text, start, end, block, pickFrom, pickTo) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before === '' || before.endsWith(LF + LF) ? '' : before.endsWith(LF) ? LF : LF + LF;
  const tail = after === '' ? LF : after.startsWith(LF + LF) ? '' : after.startsWith(LF) ? LF : LF + LF;
  const at = start + lead.length;
  return { text: before + lead + block + tail + after, selectionStart: at + pickFrom, selectionEnd: at + pickTo };
}
