// @ts-check
// Keep row numbers for scrolling to a hit. Only snapshots and search reuse a full read.
import { continuesOnNextRow } from './buffer.js';

/** @typedef {string[] & {rows?: number[]}} Lines */
/** @typedef {{marker: any, buffer: any, end: number, boundary: number}} History */
/** @typedef {{lines?: Lines, max?: number, revision: number, dirty?: boolean, history?: History}} ReadState */
/** @type {WeakMap<object, ReadState>} */
const reads = new WeakMap();
const ROWS_PER_SLICE = 1024;

/** @param {any} term */
export function invalidateLines(term) {
  const read = reads.get(term);
  if (read) {
    read.revision++;
    read.lines = undefined;
    read.history?.marker.dispose();
    read.history = undefined;
  }
}

// Programs can rewrite the screen but cannot move the cursor into scrollback. A marker on
// row zero tells us if the history shifted or was erased. Resizes invalidate it separately.
/** @param {any} term @returns {History | undefined} */
function historyOf(term) {
  const buffer = term.buffer.active;
  if (buffer !== term.buffer.normal || !buffer.baseY) return;
  const marker = term.registerMarker?.(-buffer.baseY - buffer.cursorY);
  if (marker) return { marker, buffer, end: buffer.length, boundary: buffer.baseY - 1 };
}

/** @param {any} term @param {History | undefined} history */
function stable(term, history) {
  return history && !history.marker.isDisposed && history.marker.line === 0 &&
    term.buffer.active === history.buffer && history.buffer.length === history.end && history.buffer.baseY > history.boundary;
}

/** @param {any} term @param {number} max @param {Lines} [previous] @param {number} [boundary] */
function* readRows(term, max, previous, boundary = 0) {
  const buffer = term.buffer.active;
  const end = buffer.length;
  // Re-read the last logical line touching history: a wrap across the screen edge can change.
  const reuse = Math.max(0, previous?.rows?.findLastIndex(row => row <= boundary) ?? 0);
  /** @type {Lines} */
  const lines = previous?.slice(0, reuse) ?? [];
  const starts = previous?.rows?.slice(0, reuse) ?? [];
  let join = false;
  for (let i = previous?.rows?.[reuse] ?? Math.max(0, end - max); i < end; i++) {
    // A space at the wrap point survives the join.
    const text = buffer.getLine(i)?.translateToString(false) ?? '';
    if (join) lines[lines.length - 1] += text;
    else {
      starts.push(i);
      lines.push(text);
    }
    join = continuesOnNextRow(buffer, i, term.cols);
    if (!join) lines[lines.length - 1] = lines[lines.length - 1].trimEnd();
    if ((end - i - 1) % ROWS_PER_SLICE === 0 && i + 1 < end) yield i;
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
  return read?.max === max && !read.dirty && read.lines ? read.lines : readLines(term, max);
}

/** @param {any} term @param {number} max @returns {Lines} */
export function readLines(term, max) {
  if (!term?.buffer?.active) return [];
  const iter = readRows(term, max);
  let step = iter.next();
  while (!step.done) step = iter.next();
  return step.value;
}

/** Read in slices. Screen updates can continue while reading the history above them.
 * @param {any} term @param {number} max @param {()=>boolean} cancelled
 * @param {boolean} retry
 * @returns {Promise<Lines>}
 */
export async function sharedLines(term, max, cancelled, retry = true) {
  if (!term?.buffer?.active) return [];
  let read = reads.get(term);
  if (!read) {
    read = { revision: 0 };
    reads.set(term, read);
    term.onWriteParsed?.(() => {
      const current = reads.get(term);
      if (!current || !stable(term, current.history)) return invalidateLines(term);
      current.revision++;
      current.dirty = true;
    });
    term.onResize?.(() => invalidateLines(term));
  }
  if (read.lines && !read.dirty && read.max === max) return read.lines;
  if (read.history && !stable(term, read.history)) invalidateLines(term);
  const history = read.history ??= historyOf(term);
  const previous = history && read.max === max ? read.lines : undefined;
  const revision = read.revision;
  const iter = readRows(term, max, previous, history?.boundary);
  let step = iter.next();
  while (!step.done) {
    // Chromium's scheduler avoids the nested timer clamp while yielding to input.
    const scheduler = /** @type {any} */ (globalThis).scheduler;
    if (scheduler?.yield) await scheduler.yield();
    else await new Promise(resolve => setTimeout(resolve, 0));
    if (cancelled()) return [];
    if (revision !== read.revision && !(history && read.history === history && step.value < history.boundary)) {
      // Retry a trim or a reflow in slices. A continuous flood still needs a coherent snapshot.
      return retry ? sharedLines(term, max, cancelled, false) : readLines(term, max);
    }
    step = iter.next();
  }
  read.max = max;
  read.dirty = false;
  const next = step.value;
  // Preserve the snapshot signature for colour/cursor updates with no textual change.
  read.lines = previous && next.length === previous.length &&
    next.every((line, i) => line === previous[i] && next.rows?.[i] === previous.rows?.[i]) ? previous : next;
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
