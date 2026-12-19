// @ts-check
// The Chat view's lines as they were last drawn (js/compactlines.js). A session holds up to 2,000 of them and is drawn
// again several times a second while its agent works, mostly for one line: the others' HTML is kept, not made again.

/** @typedef {import('./compactsteps.js').CompactLine} CompactLine */
/** @typedef {{ line: Record<string, unknown>, from: unknown[], html: string }} Made */
/** @typedef {ReturnType<typeof lineCache>} LineCache */

/**
 * Whether two lines say the same. Compared by their fields: Reads folded into one are a new object at each draw.
 * @param {Record<string, unknown>} a
 * @param {Record<string, unknown>} b
 */
function sameLine(a, b) {
  if (a === b) return true;
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every(name => a[name] === b[name]);
}

/** Keeps one feed's lines from one draw to the next. */
export function lineCache() {
  /** @type {Map<string, Made>} */
  let before = new Map();
  /** @type {Map<string, Made>} */
  let now = new Map();
  return {
    /**
     * A line's HTML: as it was made before, when nothing it's made from changed.
     * @param {CompactLine & { more?: number }} line
     * @param {unknown[]} from what else it's made from
     * @param {() => string} make
     */
    html(line, from, make) {
      const had = before.get(line.key);
      const same = had && sameLine(had.line, line) && from.every((value, i) => value === had.from[i]);
      const made = same ? had : { line, from, html: make() };
      now.set(line.key, made);
      return made.html;
    },
    /** A draw is done: the lines it didn't show are forgotten. */
    drawn() {
      before = now;
      now = new Map();
    },
  };
}
