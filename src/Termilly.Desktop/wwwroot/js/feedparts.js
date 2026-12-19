// @ts-check
// Draws a Chat feed by its lines (js/compact.js): each line keeps its elements for as long as it shows, found by its
// key, so a new line at the end, or the oldest one leaving a full feed, touches no other line. What's under the lines
// (cards, the working note) is patched as one.

import { fragmentOf, patchNodes } from './patchdom.js';

/** A line, or a chapter of them, by its key. @typedef {{ key: string, html: string }} Part */
/** @typedef {Part & { nodes: Node[] }} DrawnPart */
/** @typedef {{ box: HTMLElement | null, parts: DrawnPart[], rest: string }} DrawnFeed box: the element around the lines */

const LINES_CLASS = 'cv-lines';
/** Lays out every line, also those out of sight (css/agentview.css). */
const LAID_OUT_CLASS = 'laid-out';
/** How long they stay so: longer than a smooth scroll takes. */
const LAID_OUT_MS = 1500;

/** @type {WeakMap<HTMLElement, DrawnFeed>} */
const feeds = new WeakMap();
/** @type {DrawnFeed} */
const NOTHING = Object.freeze({ box: null, parts: [], rest: '' });

/**
 * Whether a feed shows something else than this now.
 * @param {HTMLElement} feed
 * @param {Part[] | null} parts
 * @param {string} rest
 */
export function feedDiffers(feed, parts, rest) {
  const was = feeds.get(feed);
  if (!was || was.rest !== rest || !was.box !== !parts) return true;
  return !!parts && (parts.length !== was.parts.length || parts.some((part, i) => part.key !== was.parts[i].key || part.html !== was.parts[i].html));
}

/**
 * Draws the feed, changing only what differs.
 * @param {HTMLElement} feed
 * @param {Part[] | null} parts its lines, oldest first; null for none, not even their box
 * @param {string} rest the HTML under them
 * @returns {HTMLElement | null} the element around the lines
 */
export function drawFeed(feed, parts, rest) {
  const was = feeds.get(feed) ?? NOTHING;
  const box = parts ? was.box ?? newBox(feed) : null;
  if (!box) was.box?.remove();
  const drawn = parts && box ? patchParts(box, was.parts, parts) : [];
  if (rest !== was.rest) {
    patchNodes(feed, [...feed.childNodes].filter(node => node !== box), [...fragmentOf(feed.ownerDocument, rest).childNodes]);
  }
  feeds.set(feed, { box, parts: drawn, rest });
  return box;
}

/** @param {HTMLElement} feed */
function newBox(feed) {
  const box = feed.ownerDocument.createElement('div');
  box.className = LINES_CLASS;
  feed.prepend(box);
  return box;
}

/**
 * Makes the parts in `box` these: one known by its key is kept, or patched when its HTML changed.
 * @param {HTMLElement} box
 * @param {DrawnPart[]} was what it holds
 * @param {Part[]} parts
 * @returns {DrawnPart[]}
 */
export function patchParts(box, was, parts) {
  /** @type {Map<unknown, DrawnPart>} */
  const known = new Map();
  // A second part with a key already taken stands under itself, so nothing finds it and it's removed below.
  for (const part of was) known.set(known.has(part.key) ? part : part.key, part);
  const drawn = parts.map(part => {
    const old = known.get(part.key);
    known.delete(part.key);
    if (old?.html === part.html) return old;
    const nodes = [...fragmentOf(box.ownerDocument, part.html).childNodes];
    const after = old?.nodes.at(-1)?.nextSibling ?? null;
    return { key: part.key, html: part.html, nodes: old ? patchNodes(box, old.nodes, nodes, after) : nodes };
  });
  for (const gone of known.values()) for (const node of gone.nodes) box.removeChild(node);
  let at = box.firstChild;
  for (const node of drawn.flatMap(part => part.nodes)) {
    if (node === at) at = at.nextSibling;
    else box.insertBefore(node, at);
  }
  return drawn;
}

/** @type {WeakMap<HTMLElement, ReturnType<typeof setTimeout>>} */
const laidOut = new WeakMap();

/**
 * Gives every line its real height for a jump to one of them. Lines not seen yet only have a guessed height, so the
 * jump would land beside its line.
 * @param {HTMLElement} feed
 */
export function layOutForJump(feed) {
  const box = feeds.get(feed)?.box;
  if (!box) return;
  box.classList.add(LAID_OUT_CLASS);
  clearTimeout(laidOut.get(box));
  laidOut.set(box, setTimeout(() => box.classList.remove(LAID_OUT_CLASS), LAID_OUT_MS));
}
