// @ts-check
// Keep row numbers for scrolling to a hit. Only snapshots and search reuse a full read.
import { continuesOnNextRow } from './buffer.js';

/** @typedef {string[] & {rows?: number[]}} Lines */
/** @typedef {{lines?: Lines, max?: number, revision: number}} ReadState */
/** @type {WeakMap<object, ReadState>} */
const reads = new WeakMap();
const ROWS_PER_SLICE = 1024;

/** @param {any} term */
export function invalidateLines(term) {
  const read = reads.get(term);
  if (read) {
    read.revision++;
    read.lines = undefined;
  }
}

/** @param {any} term @param {number} max */
function* readRows(term, max) {
  const buffer = term.buffer.active;
  const end = buffer.length;
  /** @type {Lines} */
  const lines = [];
  const starts = [];
  let join = false;
  for (let i = Math.max(0, end - max); i < end; i++) {
    // A space at the wrap point survives the join.
    const text = buffer.getLine(i)?.translateToString(false) ?? '';
    if (join) lines[lines.length - 1] += text;
    else {
      starts.push(i);
      lines.push(text);
    }
    join = continuesOnNextRow(buffer, i, term.cols);
    if (!join) lines[lines.length - 1] = lines[lines.length - 1].trimEnd();
    if ((end - i - 1) % ROWS_PER_SLICE === 0 && i + 1 < end) yield;
  }
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  starts.length = lines.length;
  lines.rows = starts;
  return lines;
}

/** Reuse the last complete read when closing an unchanged terminal.
 * @param {any} term @param {number} max
 */
export function closingLines(term, max) {
  const read = reads.get(term);
  return read?.max === max && read.lines ? read.lines : readLines(term, max);
}

/** @param {any} term @param {number} max @returns {Lines} */
export function readLines(term, max) {
  if (!term?.buffer?.active) return [];
  const iter = readRows(term, max);
  let step = iter.next();
  while (!step.done) step = iter.next();
  return step.value;
}

/** Read in slices. A terminal that changed mid-read needs a single consistent pass.
 * @param {any} term @param {number} max @param {()=>boolean} cancelled
 * @returns {Promise<Lines>}
 */
export async function sharedLines(term, max, cancelled) {
  if (!term?.buffer?.active) return [];
  let read = reads.get(term);
  if (!read) {
    read = { revision: 0 };
    reads.set(term, read);
    term.onWriteParsed?.(() => invalidateLines(term));
    term.onResize?.(() => invalidateLines(term));
  }
  if (read.lines && read.max === max) return read.lines;
  const revision = read.revision;
  const iter = readRows(term, max);
  let step = iter.next();
  while (!step.done) {
    // Chromium's scheduler avoids the nested timer clamp while yielding to input.
    const scheduler = /** @type {any} */ (globalThis).scheduler;
    if (scheduler?.yield) await scheduler.yield();
    else await new Promise(resolve => setTimeout(resolve, 0));
    if (cancelled()) return [];
    if (revision !== read.revision) return readLines(term, max);
    step = iter.next();
  }
  read.max = max;
  read.lines = step.value;
  return read.lines;
}

/** Last complete logical lines, ignoring trailing empty rows as a full read does.
 * @param {any} term @param {number} max @param {number} count
 */
export function tailLines(term, max, count) {
  const buffer = term?.buffer?.active;
  if (!buffer || count <= 0) return [];
  const first = Math.max(0, buffer.length - max);
  const lines = [];
  for (let i = buffer.length - 1; i >= first && lines.length < count; i--) {
    const parts = [buffer.getLine(i)?.translateToString(false) ?? ''];
    while (i > first && continuesOnNextRow(buffer, i - 1, term.cols)) {
      parts.push(buffer.getLine(--i)?.translateToString(false) ?? '');
    }
    const line = parts.reverse().join('').trimEnd();
    if (line || lines.length) lines.push(line);
  }
  return lines.reverse();
}
