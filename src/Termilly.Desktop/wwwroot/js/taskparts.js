// @ts-check
// The task viewer's parts (js/taskviewer.js): it shows one subagent or background task, or is split in halves, each
// showing one, which can be split again. A part shows one; a split holds two, side by side or one above the other,
// with a divider between them that drags.

import { dragPointer } from './dom.js';

/** Which way a part splits: its new half goes to the right, or below. */
export const SPLIT = Object.freeze({ right: 'right', down: 'down' });

/** A new split's halves are even; a dragged one keeps at least this much of it. */
const HALF = 0.5;
const MIN_RATIO = 0.15;
const MAX_RATIO = 0.85;

/**
 * A part: its element, bar and body, the key it shows, what shows it, its list while open, and the split it's in.
 * @typedef {{ el: HTMLElement, bar: HTMLElement, bodyEl: HTMLElement, key: string,
 *   body: import('./taskbody.js').TaskBody | null, list: HTMLElement | null, parent: Split | null }} Part
 */
/**
 * Two halves: which way, the first (left or top) and second, how much the first takes, and the split it's in.
 * @typedef {{ el: HTMLElement, dir: string, first: PartNode, second: PartNode, ratio: number, parent: Split | null }} Split
 */
/** @typedef {Part | Split} PartNode */

/**
 * @param {string} tag
 * @param {string} className
 */
function element(tag, className) {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}

/** A part showing nothing yet. @returns {Part} */
export function newPart() {
  const el = element('div', 'task-part');
  const bar = element('div', 'task-bar');
  const bodyEl = element('div', 'task-viewer-body');
  el.append(bar, bodyEl);
  return { el, bar, bodyEl, key: '', body: null, list: null, parent: null };
}

/** @param {PartNode} node @returns {node is Split} */
const isSplit = node => 'dir' in node;

/**
 * Every part, in order: left to right, top to bottom.
 * @param {PartNode} node
 * @returns {Part[]}
 */
export const partsOf = node => (isSplit(node) ? [...partsOf(node.first), ...partsOf(node.second)] : [node]);

/**
 * Puts `now` where `old` was in old's split.
 * @param {PartNode} old
 * @param {PartNode} now
 */
function takePlace(old, now) {
  const split = old.parent;
  now.parent = split;
  if (!split) return;
  if (split.first === old) split.first = now;
  else split.second = now;
}

/**
 * @param {Split} split
 * @param {number} ratio
 */
function setRatio(split, ratio) {
  split.ratio = ratio;
  split.first.el.style.flex = `${ratio} 1 0`;
  split.second.el.style.flex = `${1 - ratio} 1 0`;
}

/**
 * Splits a part in half: a new part to its right or under it.
 * @param {PartNode} root
 * @param {Part} part
 * @param {string} dir one of SPLIT
 * @returns {{ added: Part, root: PartNode }}
 */
export function splitPart(root, part, dir) {
  const added = newPart();
  const el = element('div', 'task-split');
  el.dataset.dir = dir;
  // The split takes the part's place, and its share of the split it was in.
  el.style.flex = part.el.style.flex;
  const handle = element('div', 'task-split-handle');
  /** @type {Split} */
  const split = { el, dir, first: part, second: added, ratio: HALF, parent: null };
  takePlace(part, split);
  part.el.replaceWith(el);
  el.append(part.el, handle, added.el);
  part.parent = split;
  added.parent = split;
  setRatio(split, HALF);
  wireHandle(split, handle);
  return { added, root: root === part ? split : root };
}

/**
 * Takes a part away: the other half of its split takes the split's place. The new root, or null when it was the last.
 * @param {PartNode} root
 * @param {Part} part
 * @returns {PartNode | null}
 */
export function removePart(root, part) {
  const split = part.parent;
  part.el.remove();
  if (!split) return null;
  const other = split.first === part ? split.second : split.first;
  takePlace(split, other);
  other.el.style.flex = split.el.style.flex;
  split.el.replaceWith(other.el);
  return root === split ? other : root;
}

/**
 * The divider between two halves sizes them.
 * @param {Split} split
 * @param {HTMLElement} handle
 */
function wireHandle(split, handle) {
  handle.addEventListener('pointerdown', down => {
    down.preventDefault();
    dragPointer(handle, down, e => {
      const r = split.el.getBoundingClientRect();
      const taken = split.dir === SPLIT.right ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
      setRatio(split, Math.min(MAX_RATIO, Math.max(MIN_RATIO, taken)));
    });
  });
}
