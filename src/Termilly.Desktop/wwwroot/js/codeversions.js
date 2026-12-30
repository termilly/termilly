// @ts-check
// A script an agent wrote again in the same chat: which earlier code block it's a new version of, and what changed
// between the two, line by line. Pure.

/** @typedef {{ id: string, name: string, lines: string[] }} Written a block, by its place in the chat */
/** A line of two texts put together: in both, only before, or only after, with its place in each. */
/** @typedef {{ sign: string, before: number | null, after: number | null }} Change */

export const SIGN = Object.freeze({ same: ' ', added: '+', removed: '-' });
/** Fewer lines say too little to know a block again by. */
const LEAST_LINES = 5;
/** A new version has at least this share of its lines in common with the one before. */
const LEAST_SHARED = 0.6;
/** How many blocks back one is looked for. */
const LOOK_BACK = 12;
/** Past this many pairs of lines to compare, all that differs counts as replaced: the chat would wait for it. */
const MOST_PAIRS = 4_000_000;

/** How much of two blocks is the same, 0 to 1: by their lines, wherever they are. @param {string[]} a @param {string[]} b */
function shared(a, b) {
  /** @type {Map<string, number>} */
  const left = new Map();
  const written = (/** @type {string[]} */ lines) => lines.map(line => line.trim()).filter(Boolean);
  const [before, after] = [written(a), written(b)];
  for (const line of before) left.set(line, (left.get(line) ?? 0) + 1);
  let same = 0;
  for (const line of after) {
    const count = left.get(line) ?? 0;
    if (!count) continue;
    left.set(line, count - 1);
    same++;
  }
  return same / Math.max(before.length, after.length, 1);
}

/**
 * Each block that is a new version of an earlier one, with that one: the newest that is alike.
 * @template {Written} T
 * @param {T[]} blocks oldest first
 * @returns {Map<string, T>}
 */
export function versionsIn(blocks) {
  /** @type {Map<string, T>} */
  const before = new Map();
  const long = blocks.filter(b => b.lines.length >= LEAST_LINES);
  long.forEach((block, i) => {
    const same = long.slice(Math.max(0, i - LOOK_BACK), i).findLast(old => old.name === block.name && shared(old.lines, block.lines) >= LEAST_SHARED);
    if (same) before.set(block.id, same);
  });
  return before;
}

/**
 * The longest runs two lists have in common, as how many lines are the same from each pair of places on.
 * @param {string[]} a
 * @param {string[]} b
 */
function sameFrom(a, b) {
  const wide = b.length + 1, counts = new Uint32Array((a.length + 1) * wide);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) counts[i * wide + j] = a[i] === b[j] ? counts[(i + 1) * wide + j + 1] + 1 : Math.max(counts[(i + 1) * wide + j], counts[i * wide + j + 1]);
  }
  return (/** @type {number} */ i, /** @type {number} */ j) => counts[i * wide + j];
}

/**
 * Two texts' lines as one list, each the same in both, removed or added.
 * @param {string[]} a the one before
 * @param {string[]} b
 * @returns {Change[]}
 */
export function changesOf(a, b) {
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [old, now] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  const longest = old.length * now.length <= MOST_PAIRS ? sameFrom(old, now) : null;
  const same = (/** @type {number} */ before, /** @type {number} */ after) => ({ sign: SIGN.same, before, after });
  /** @type {Change[]} */
  const changes = Array.from({ length: start }, (_, i) => same(i, i));
  let i = 0, j = 0;
  while (i < old.length || j < now.length) {
    if (longest && i < old.length && j < now.length && old[i] === now[j]) changes.push(same(start + i++, start + j++));
    else if (i < old.length && (j >= now.length || !longest || longest(i + 1, j) >= longest(i, j + 1))) changes.push({ sign: SIGN.removed, before: start + i++, after: null });
    else changes.push({ sign: SIGN.added, before: null, after: start + j++ });
  }
  for (let k = end; k > 0; k--) changes.push(same(a.length - k, b.length - k));
  return changes;
}

/** How many lines were added and removed. @param {Change[]} changes */
export const countsOf = changes => ({ added: changes.filter(c => c.sign === SIGN.added).length, removed: changes.filter(c => c.sign === SIGN.removed).length });
