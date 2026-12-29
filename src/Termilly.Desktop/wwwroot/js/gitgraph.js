// @ts-check
// The commit graph beside History's rows (js/gitwindow.js): each commit on a lane, lines down to its parents, merges
// and new branches as curves between lanes. Commits come newest first, children before parents (git log
// --date-order), as the host sends them; the lanes are worked out here, again each time more commits are loaded.
// A lane keeps its place while it runs, so a line never jumps sideways; a freed lane is taken by the next new one.

/** How many colours the lanes take turns with (git.css: .gw-lane-0 to .gw-lane-7). */
export const LANE_COLOURS = 8;
/** Pixels between two lanes, and from the column's edge to the first. */
const LANE_PX = 12;
/** A commit's dot. */
const DOT_RADIUS = 3.5;
/**
 * Lanes shown at most: a busier history's further lanes run on past the column's edge (cut off there, never drawn
 * on top of another lane), and a commit on one of them shows as a hollow dot at the edge.
 */
const MOST_LANES = 14;

/**
 * One commit's place in the graph: its lane, the lanes running into its row from above (each the hash it waits
 * for, or null where free), those leaving below, and which lanes below start at this commit (its parents).
 * @typedef {{ lane: number, above: (string | null)[], below: (string | null)[], toParents: number[] }} GraphRow
 */

/**
 * The first free lane, or a new one at the end.
 * @param {(string | null)[]} lanes
 */
function freeLane(lanes) {
  const at = lanes.indexOf(null);
  return at >= 0 ? at : lanes.length;
}

/**
 * The graph's rows, one per commit, in the commits' order.
 * @param {{ hash: string, parents?: string[] | null }[]} commits
 * @returns {GraphRow[]}
 */
export function graphRows(commits) {
  /** @type {(string | null)[]} */
  let lanes = [];
  return commits.map(({ hash, parents: given }) => {
    const parents = given ?? [];
    const above = lanes.slice();
    let lane = lanes.indexOf(hash);
    if (lane < 0) lane = freeLane(lanes);
    // Other lanes waiting for this commit end here (it's where their branches came from).
    const below = lanes.map(h => (h === hash ? null : h));
    while (below.length <= lane) below.push(null);
    below[lane] = parents[0] ?? null;
    const toParents = parents.length ? [lane] : [];
    for (const parent of parents.slice(1)) {
      let to = below.indexOf(parent);
      if (to < 0) {
        to = freeLane(below);
        below[to] = parent;
      }
      toParents.push(to);
    }
    while (below.length && below[below.length - 1] === null) below.pop();
    lanes = below;
    return { lane, above, below, toParents };
  });
}

/** @param {{ parents?: string[] | null }} commit */
export const isMerge = ({ parents }) => (parents?.length ?? 0) > 1;

/**
 * The commits that aren't merges, for a graph without them: a commit whose parent was a merge has the merge's parents
 * instead, so no line ends at a row that isn't there. One of them that another leads to is left out.
 * @param {{ hash: string, parents?: string[] | null }[]} commits newest first, children before parents
 * @returns {{ hash: string, parents: string[] }[]}
 */
export function withoutMerges(commits) {
  const placeOf = new Map(commits.map((c, at) => [c.hash, at]));
  /** @type {Map<string, string[]>} */
  const shownParents = new Map();
  /** @param {string} hash whether it's a merge that's loaded */
  const isHidden = hash => {
    const at = placeOf.get(hash);
    return at !== undefined && isMerge(commits[at]);
  };
  // Oldest first, and a merge before what follows it: clocks that differ can put a commit under its own parent.
  const waiting = commits.slice();
  for (let commit = waiting.at(-1); commit; commit = waiting.at(-1)) {
    const parents = commit.parents ?? [];
    const first = shownParents.has(commit.hash) ? [] : parents.filter(p => isHidden(p) && !shownParents.has(p));
    if (first.length) {
      waiting.push(...first.map(p => commits[/** @type {number} */ (placeOf.get(p))]));
      continue;
    }
    waiting.pop();
    if (shownParents.has(commit.hash)) continue;
    const through = parents.flatMap(p => (isHidden(p) ? shownParents.get(p) ?? [] : [p]));
    shownParents.set(commit.hash, withoutAncestors([...new Set(through)], shownParents, placeOf));
  }
  return commits.filter(c => !isMerge(c)).map(({ hash }) => ({ hash, parents: shownParents.get(hash) ?? [] }));
}

/**
 * These commits without the ones another of them already leads to.
 * @param {string[]} hashes
 * @param {Map<string, string[]>} parentsOf
 * @param {Map<string, number>} placeOf each loaded commit's place: an ancestor's is always further on
 */
function withoutAncestors(hashes, parentsOf, placeOf) {
  if (hashes.length < 2) return hashes;
  const last = Math.max(...hashes.map(h => placeOf.get(h) ?? Infinity));
  /** @type {Set<string>} */
  const reached = new Set();
  const next = hashes.flatMap(h => parentsOf.get(h) ?? []);
  for (let hash = next.pop(); hash !== undefined; hash = next.pop()) {
    if (reached.has(hash)) continue;
    reached.add(hash);
    if ((placeOf.get(hash) ?? Infinity) < last) next.push(...parentsOf.get(hash) ?? []);
  }
  return hashes.filter(h => !reached.has(h));
}

/** @param {number} lane */
const xOf = lane => LANE_PX / 2 + lane * LANE_PX;

/**
 * A line from one point to another, bending halfway when it changes lanes.
 * @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 @param {number} lane its colour's lane
 */
function line(x1, y1, x2, y2, lane) {
  const mid = (y1 + y2) / 2;
  const d = x1 === x2 ? `M${x1} ${y1}V${y2}` : `M${x1} ${y1}C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`;
  return `<path class="gw-lane-${lane % LANE_COLOURS}" d="${d}"/>`;
}

/**
 * How wide the graph's column is for these rows: their busiest one.
 * @param {GraphRow[]} rows
 */
export const graphWidth = rows => xOf(Math.min(MOST_LANES, Math.max(1, ...rows.map(r => Math.max(r.above.length, r.below.length, r.lane + 1)))) - 1) + LANE_PX / 2;

/**
 * One row's piece of the graph, as SVG: lanes passing by, those ending at the commit, its dot and the lines to its
 * parents. A merge's lines take its parents' lanes' colours, so a branch keeps its colour into the merge.
 * @param {GraphRow} row
 * @param {string} hash the row's commit
 * @param {number} width the column's (graphWidth)
 * @param {number} height the row's, in pixels
 * @param {boolean} head whether it's the checked-out commit (a ring rather than a dot)
 */
export function graphSvg(row, hash, width, height, head) {
  const mid = height / 2;
  const x = xOf(row.lane);
  const parts = [];
  row.above.forEach((h, i) => {
    if (!h) return;
    if (h === hash) parts.push(line(xOf(i), 0, x, mid, i));
    else if (row.below[i] === h) parts.push(line(xOf(i), 0, xOf(i), height, i));
  });
  for (const to of row.toParents) parts.push(line(x, mid, xOf(to), height, to));
  const far = row.lane >= MOST_LANES;
  const dot = `<circle class="gw-lane-${row.lane % LANE_COLOURS}${head || far ? ' head' : ''}" cx="${far ? width - DOT_RADIUS : x}" cy="${mid}" r="${DOT_RADIUS}"/>`;
  return `<svg class="gw-graph" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${parts.join('')}${dot}</svg>`;
}
