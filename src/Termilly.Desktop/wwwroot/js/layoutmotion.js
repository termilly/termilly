// @ts-check
// Animated resizing (Settings › Appearance › Layout › Animations › Panel animations): when a terminal closes, a new one opens, one is
// set aside or brought back, or a panel docks on an edge, the terminals in front slide and grow into their new places
// instead of jumping there. Only their boxes move: each terminal keeps the size its text was fitted to until the move
// ends, clipped or with room at its edge, and is fitted once then (js/terminalfit.js holds it), as fitting a terminal
// on every frame would make it stutter. A box moves from its old place to its new one positioned over its cell, which
// already has its new size, and goes back into the cell when it gets there.

import { state } from './store.js';
import { WS_LAYER, ACTIVE_LAYER, PAGE_IN_FRONT } from './workspacelayer.js';
import { WORKSPACE_ID, onDockChange } from './dom.js';

/** How long a move takes, as long as the move into another workspace (css/panes.css). */
export const MOVE_MS = 200;
/** Closer than this, a box hasn't moved. */
const STILL_PX = 0.5;
/** A split only holds the boxes; its cells' boxes move, not it. */
const SPLIT = 'split';
/** A terminal's box; a tab group is known by its first, as it's made anew each time the layout is drawn. */
const PANE = 'pane';
/** The inline style a box has while it moves over its cell. */
const MOVING_STYLE = /** @type {const} */ (['position', 'left', 'top', 'width', 'height']);
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
/** The page's easing (css/base.css), so a move eases like everything else. */
const EASE_VAR = '--ease';
const FALLBACK_EASE = 'ease-out';
/** An animation's events: got to its end, or called off. */
const ANIMATION_DONE = /** @type {const} */ (['finish', 'cancel']);
/** Where a panel sliding in ends, and a closed terminal starts: in its place. */
export const IN_PLACE = 'none';
/** The class of a panel sliding out: closed already, but still drawn (css/inbox.css). */
export const PANEL_LEAVING = 'leaving';

/** A box on the page. @typedef {{ left: number, top: number, width: number, height: number }} Rect */

/** The boxes moving now. @type {Set<HTMLElement>} */
const moving = new Set();
/** Each animation running and what ends it, at once when a new change calls it off. @type {Map<Animation, () => void>} */
const running = new Map();
let settled = () => {};
/** What waits for every box to get to its place: a panel's redraw, once each. @type {Set<() => void>} */
const waiting = new Set();

/** Whether layout changes are animated: the setting, and nothing moves when the system asks for less motion. */
export const animatesLayout = () => state.settings.interface.layoutAnimation !== false && !matchMedia(REDUCED_MOTION).matches;

/** What runs once every box has got to its place: fitting the terminals (js/terminals.js). @param {() => void} fn */
export function onLayoutSettled(fn) {
  settled = fn;
}

/**
 * Runs `draw` once the boxes have got to their places, or now when none are moving. The boxes move on the page's main
 * thread, so a long redraw during the move (a panel's list coming in as it opens) would stall them and they'd jump.
 * @param {() => void} draw
 */
export function afterMoves(draw) {
  if (moving.size) waiting.add(draw);
  else draw();
}

/** Whether an element is in a box that's moving: its terminal waits to be fitted. @param {Element} el */
export const isMoving = el => [...moving].some(box => box.contains(el));

/**
 * Ends every move at once, as a new change starts from where the boxes really are: each box is back in its cell before
 * this returns (an animation's own finish event would come a moment later, after the next change was measured).
 */
export function finishMoves() {
  for (const [animation, end] of [...running]) {
    end();
    animation.cancel();
  }
}

/**
 * Which boxes slide from where to where, and which are new and fade in; those that didn't move stay as they are.
 * @template T
 * @param {Map<T, Rect>} before
 * @param {Map<T, Rect>} after
 */
export function planMoves(before, after) {
  const slides = /** @type {{ box: T, from: Rect, to: Rect }[]} */ ([]);
  const fresh = /** @type {T[]} */ ([]);
  for (const [box, to] of after) {
    const from = before.get(box);
    if (!from) fresh.push(box);
    else if (!same(from, to)) slides.push({ box, from, to });
  }
  return { slides, fresh };
}

/** @param {Rect} a @param {Rect} b */
const same = (a, b) => Math.abs(a.left - b.left) < STILL_PX && Math.abs(a.top - b.top) < STILL_PX
  && Math.abs(a.width - b.width) < STILL_PX && Math.abs(a.height - b.height) < STILL_PX;

/**
 * The keyframes of a box moving over the element it's positioned in.
 * @param {Rect} from @param {Rect} to on the page
 * @param {{ left: number, top: number }} origin where the element it's positioned in starts, inside its border
 */
export function slideFrames(from, to, origin) {
  /** @param {Rect} r */
  const at = r => ({ left: `${r.left - origin.left}px`, top: `${r.top - origin.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  return [at(from), at(to)];
}

/**
 * The boxes a layer's layout is made of: the panes and tab groups in its cells, or the one that fills it.
 * @param {HTMLElement} layer
 */
function boxesIn(layer) {
  return /** @type {HTMLElement[]} */ ([...layer.querySelectorAll(':scope > *, .cell > *')])
    .filter(el => !el.classList.contains(SPLIT) && el.closest(`.${WS_LAYER}`) === layer);
}

/** The terminals a box holds: itself, or a tab group's, by which it's known from one drawing to the next. @param {HTMLElement} box */
const panesOf = box => (box.classList.contains(PANE) ? [box] : /** @type {HTMLElement[]} */ ([...box.querySelectorAll(`.${PANE}`)]));

/**
 * Where each box of a layer is, under each terminal it holds, so a tab group drawn anew, or one that lost its first
 * terminal, is still known by the others.
 * @param {HTMLElement} layer
 */
function placesBefore(layer) {
  const rects = /** @type {Map<HTMLElement, Rect>} */ (new Map());
  for (const box of boxesIn(layer)) {
    const rect = box.getBoundingClientRect();
    for (const key of [box, ...panesOf(box)]) rects.set(key, rect);
  }
  return rects;
}

/**
 * Where each box of a layer is now, under a terminal it held before (or itself, when it's new), and the box by that key.
 * @param {HTMLElement} layer
 * @param {Map<HTMLElement, Rect>} before
 */
function placesAfter(layer, before) {
  const boxes = /** @type {Map<HTMLElement, HTMLElement>} */ (new Map());
  const rects = /** @type {Map<HTMLElement, Rect>} */ (new Map());
  for (const box of boxesIn(layer)) {
    const key = [box, ...panesOf(box)].find(k => before.has(k)) ?? box;
    boxes.set(key, box);
    rects.set(key, box.getBoundingClientRect());
  }
  return { boxes, rects };
}

/**
 * Whether a change to this layer moves its boxes: the workspace in front, not covered by a page (a team run's), not in
 * the middle of coming in (its zoom would bend every measurement), and the setting on.
 * @param {HTMLElement | undefined} layer
 */
export const movesIn = layer => !!layer && layer.classList.contains(ACTIVE_LAYER) && !layer.parentElement?.classList.contains(PAGE_IN_FRONT)
  && !layer.getAnimations().length && animatesLayout();

/**
 * Makes a change to a workspace's layout (`change` draws it anew), moving its boxes into their new places when it's the
 * one in front and the setting is on.
 * @param {HTMLElement | undefined} layer the workspace's layer
 * @param {() => void} change
 * @param {number} [wait] how long the boxes stay where they were first (a closed terminal's way out, js/terminalleaving.js)
 */
export function moveLayout(layer, change, wait = 0) {
  // Only the workspace in front has boxes moving: a change behind it leaves them be.
  if (layer?.classList.contains(ACTIVE_LAYER)) finishMoves();
  if (!movesIn(layer)) {
    change();
    return;
  }
  const before = placesBefore(/** @type {HTMLElement} */ (layer));
  change();
  const after = placesAfter(/** @type {HTMLElement} */ (layer), before);
  const plan = planMoves(before, after.rects);
  const slides = plan.slides.map(s => ({ ...s, box: /** @type {HTMLElement} */ (after.boxes.get(s.box)) }));
  const fresh = plan.fresh.map(key => /** @type {HTMLElement} */ (after.boxes.get(key)));
  const easing = easingNow();
  // Every box is lifted over its cell before any is measured there, so the page is laid out once, not once a box.
  for (const { box } of slides) box.style.position = 'absolute';
  const origins = slides.map(({ box }) => originOf(box));
  slides.forEach(({ box, from, to }, i) => slide(box, slideFrames(from, to, origins[i]), { easing, delay: wait }));
  for (const box of fresh) track(box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOVE_MS, easing }));
}

/** Where the element a lifted box is positioned in starts, inside its border. @param {HTMLElement} box */
function originOf(box) {
  const parent = /** @type {HTMLElement} */ (box.offsetParent ?? box.parentElement);
  const r = parent.getBoundingClientRect();
  return { left: r.left + parent.clientLeft, top: r.top + parent.clientTop };
}

/**
 * Moves a lifted box, and puts it back in its cell when it gets there.
 * @param {HTMLElement} box @param {Keyframe[]} frames
 * @param {{ easing: string, delay: number }} timing
 */
function slide(box, frames, timing) {
  Object.assign(box.style, frames[1]);
  moving.add(box);
  // Backwards: it stays at its old place until its delay is over.
  track(box.animate(frames, { ...timing, duration: MOVE_MS, fill: 'backwards' }), () => putBack(box));
}

/** A lifted box goes back into its cell; the last one to get there has the terminals fitted. @param {HTMLElement} box */
function putBack(box) {
  for (const name of MOVING_STYLE) box.style.removeProperty(name);
  moving.delete(box);
  if (moving.size) return;
  settled();
  const draws = [...waiting];
  waiting.clear();
  for (const draw of draws) draw();
}

/**
 * Follows an animation of the layout: a new change ends it at once (finishMoves).
 * @param {Animation} animation
 * @param {() => void} [over] what to do when it's over
 */
export function track(animation, over) {
  // Once only: called off by finishMoves, its own cancel event comes after, when the box may be moving again.
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    running.delete(animation);
    over?.();
  };
  running.set(animation, end);
  for (const event of ANIMATION_DONE) animation.addEventListener(event, end);
}

/** The page's easing now. */
const easingNow = () => getComputedStyle(document.documentElement).getPropertyValue(EASE_VAR).trim() || FALLBACK_EASE;

/**
 * Where a panel docked on an edge is when it's just past that edge.
 * @param {{ across: boolean, fromStart: boolean }} edge across: on the top or bottom; fromStart: on the left or top
 */
const pastEdge = ({ across, fromStart }) => `translate${across ? 'Y' : 'X'}(${fromStart ? '-' : ''}100%)`;

/**
 * Slides a panel that docks on an edge in from that edge, as the terminals make room for it.
 * @param {HTMLElement} panel
 * @param {{ across: boolean, fromStart: boolean }} edge
 */
function slidePanelIn(panel, edge) {
  track(panel.animate([{ transform: pastEdge(edge) }, { transform: IN_PLACE }], { duration: MOVE_MS, easing: easingNow() }));
}

/**
 * Slides a panel that was just closed out over its edge, as the terminals take its room back. With layout changes not
 * animated it's gone already.
 * @param {HTMLElement} panel
 * @param {{ across: boolean, fromStart: boolean }} edge
 * @param {() => void} giveRoom what gives the terminals its room (dom.js dockRight's refresh): still drawn, its size
 *   doesn't change, which would have told
 */
export function slidePanelOut(panel, edge, giveRoom) {
  if (!animatesLayout()) return;
  panel.classList.add(PANEL_LEAVING);
  // First, as it ends the moves going on, this one too.
  giveRoom();
  track(panel.animate([{ transform: IN_PLACE }, { transform: pastEdge(edge) }], { duration: MOVE_MS, easing: easingNow() }),
    () => panel.classList.remove(PANEL_LEAVING));
}

/** The layer of the workspace in front. */
const layerInFront = () => /** @type {HTMLElement | undefined} */ (document.querySelector(`#${WORKSPACE_ID} > .${WS_LAYER}.${ACTIVE_LAYER}`) ?? undefined);

// A panel docking or leaving an edge: the terminals make room, or take it back, and one docking slides in.
onDockChange((change, docking) => {
  const layer = layerInFront();
  const animated = movesIn(layer);
  moveLayout(layer, change);
  if (docking && animated) slidePanelIn(docking.panel, docking);
});
