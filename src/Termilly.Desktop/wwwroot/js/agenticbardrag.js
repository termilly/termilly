// @ts-check
// The workspaces' bar in Agentic (js/agenticbar.js) moves by dragging, open or as its small bar: onto the message box, to
// a side of the chat, over it, or anywhere. A line or a frame shows where it lands. Its edges size it. An item's small bar
// goes over the message box, into the chat's title bar, or anywhere over the chat.

import { targetOf, swallowNextClick } from './dom.js';
import { BAR, SIZED, SIZE, EDGE, SMALL } from './agenticbarhtml.js';
import { PLACE, SPACES, DOCK, LEAST, FREE_EDGE_PX, landingAt, smallLandingAt, keptIn, between } from './agenticbarrules.js';

/** @typedef {import('./dom.js').Box} Box */
/** title: the chat's title bar. @typedef {Parameters<typeof landingAt>[1] & { title: Box | null }} Area */
/** @typedef {import('./agenticbarrules.js').Landing} Landing */
/**
 * What the bar is dragged over and what a drag does; isShown: whether the chat it's drawn round is still the one on screen.
 * @typedef {{ isShown: () => boolean, area: () => Area, land: (to: Landing) => void, dock: (id: string, to: string, spot?: { x: number, y: number }) => void, sized: (size: { width?: number, height?: number, x?: number, y?: number }) => void }} Wiring
 */

/** What's open out of a small bar, which may be anywhere (js/agenticbar.js). */
const PEEK = '.ag-peek';
/** Moved less than this, it was a click. */
const DRAG_FROM_PX = 4;
/** How thick the line is that shows where it lands. */
const MARK_PX = 3;
/** The body's class while the bar moves: every pointer over it is the drag's (css/agenticbar.css). */
const MOVING = 'moving-agentic-bar';

let sizing = false;
/** Whether an edge is being dragged: drawn again, the bar would lose the size it has under the pointer. */
export const isSizingBar = () => sizing;

/** Where the mark of a landing is. @param {Landing} to @param {Area} area @returns {Box | null} */
function markOf(to, { view, box, chat, left, right }) {
  if (to.place === PLACE.bottom) return box;
  if (to.place === PLACE.top) return { ...chat, top: view.top + FREE_EDGE_PX, bottom: view.top + FREE_EDGE_PX + MARK_PX };
  if (to.place === PLACE.free) return null;
  const isLeft = to.place === PLACE.left, items = isLeft ? left : right;
  if (items) {
    const y = to.under ? items.bottom : items.top - MARK_PX;
    return { left: items.left, right: items.right, top: y, bottom: y + MARK_PX };
  }
  const x = isLeft ? view.left + FREE_EDGE_PX : view.right - FREE_EDGE_PX - MARK_PX;
  return { left: x, right: x + MARK_PX, top: view.top + FREE_EDGE_PX, bottom: view.bottom - FREE_EDGE_PX };
}

/** @param {HTMLElement} el @param {Box} box */
const putAt = (el, { left, top, right, bottom }) => Object.assign(el.style, { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, width: `${Math.round(right - left)}px`, height: `${Math.round(bottom - top)}px` });

/**
 * Follows the pointer until it's let go: `move` once it went far enough to be a drag, `done` at the end of one; Esc and a
 * cancelled pointer end it with nothing done, as do another chat coming on screen and the window losing the keyboard.
 * @param {PointerEvent} from
 * @param {{ isShown: () => boolean, move: (e: PointerEvent) => void, done: (e: PointerEvent | null) => void }} drag
 */
function follow(from, { isShown, move, done }) {
  const doc = targetOf(from).ownerDocument, stop = new AbortController();
  let on = false;
  const end = (/** @type {PointerEvent | null} */ up) => {
    const e = isShown() ? up : null;
    stop.abort();
    if (!on) return;
    doc.body.classList.remove(MOVING);
    if (e) swallowNextClick();
    done(e);
  };
  doc.addEventListener('pointermove', e => {
    // Let go where the page wasn't told.
    if (!e.buttons || !isShown()) return end(null);
    if (!on && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < DRAG_FROM_PX) return;
    if (!on) doc.body.classList.add(MOVING);
    on = true;
    move(e);
  }, { signal: stop.signal });
  doc.addEventListener('pointerup', e => end(e), { signal: stop.signal });
  doc.addEventListener('pointercancel', () => end(null), { signal: stop.signal });
  doc.defaultView?.addEventListener('blur', () => end(null), { signal: stop.signal });
  doc.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    // The agent isn't stopped by it.
    e.preventDefault();
    e.stopPropagation();
    end(null);
  }, { signal: stop.signal, capture: true });
}

/**
 * Drags a bar's picture under the pointer, with a mark where it would land.
 * @param {PointerEvent} from
 * @param {HTMLElement} bar
 * @param {{ isShown: () => boolean, markAt: (e: PointerEvent) => Box | null, done: (e: PointerEvent, corner: { x: number, y: number }) => void }} drag corner: the picture's when it's let go
 */
function drag(from, bar, { isShown, markAt, done }) {
  const doc = bar.ownerDocument, start = bar.getBoundingClientRect();
  const held = /** @type {HTMLElement} */ (bar.cloneNode(true)), mark = doc.createElement('div');
  held.classList.add('ag-held');
  mark.className = 'ag-mark';
  /** @param {PointerEvent} e */
  const at = e => ({ x: start.left + e.clientX - from.clientX, y: start.top + e.clientY - from.clientY });
  follow(from, {
    isShown,
    move(e) {
      if (!held.isConnected) doc.body.append(mark, held);
      const { x, y } = at(e), where = markAt(e);
      putAt(held, { left: x, top: y, right: x + start.width, bottom: y + start.height });
      mark.hidden = !where;
      if (where) putAt(mark, where);
    },
    done(e) {
      held.remove();
      mark.remove();
      if (e) done(e, at(e));
    },
  });
}

/** @param {PointerEvent} e */
const pointOf = e => ({ x: e.clientX, y: e.clientY });

/** Where something let go with its corner here floats, whole in the chat's view. @param {{ x: number, y: number }} corner @param {HTMLElement} el @param {Box} view */
function spotAt({ x, y }, el, view) {
  const { width, height } = el.getBoundingClientRect();
  return keptIn({ x: x - view.left, y: y - view.top }, { width, height }, { width: view.right - view.left, height: view.bottom - view.top });
}

/** @param {PointerEvent} from @param {HTMLElement} bar @param {Wiring} wiring */
function moveBar(from, bar, { isShown, area, land }) {
  const over = area();
  drag(from, bar, {
    isShown,
    markAt: e => markOf(landingAt(pointOf(e), over), over),
    done(e, corner) {
      const to = landingAt(pointOf(e), over);
      land(to.place === PLACE.free ? { ...to, ...spotAt(corner, bar, over.view) } : to);
    },
  });
}

/** @param {PointerEvent} from @param {HTMLElement} small an item's small bar @param {Wiring} wiring */
function moveSmall(from, small, { isShown, area, dock }) {
  const over = area(), marks = { [DOCK.title]: over.title, [DOCK.box]: over.box, [DOCK.free]: null };
  drag(from, small, {
    isShown,
    markAt: e => marks[smallLandingAt(pointOf(e), over)],
    done(e, corner) {
      const to = smallLandingAt(pointOf(e), over);
      dock(small.getAttribute(SMALL) ?? '', to, to === DOCK.free ? spotAt(corner, small, over.view) : undefined);
    },
  });
}

/** @param {PointerEvent} from @param {HTMLElement} bar @param {string} edge @param {Wiring} wiring */
function sizeBar(from, bar, edge, { isShown, area, sized }) {
  const start = bar.getBoundingClientRect(), { view, box } = area();
  const free = bar.classList.contains(`at-${PLACE.free}`), right = free || bar.closest(PEEK) ? view.right - FREE_EDGE_PX : box.right, bottom = view.bottom - FREE_EDGE_PX;
  // Over the chat or the message box the lines keep most of the room.
  const has = (/** @type {string} */ place) => bar.classList.contains(`at-${place}`);
  const tallest = has(PLACE.bottom) || has(PLACE.top) ? (view.bottom - view.top) / 3 : bottom - start.top;
  /** @type {{ width?: number, height?: number, x?: number, y?: number }} */
  // One that was never moved hangs from its corner: from here on it stands where it is.
  const size = free ? { x: Math.round(start.left - view.left), y: Math.round(start.top - view.top) } : {};
  const { className, style: { cssText } } = bar;
  follow(from, {
    isShown,
    move(e) {
      sizing = true;
      if (free) Object.assign(bar.style, { left: `${size.x}px`, top: `${size.y}px`, right: 'auto', bottom: 'auto' });
      if (edge !== EDGE.low) bar.style.width = `${size.width = between(start.width + e.clientX - from.clientX, LEAST.width, right - start.left)}px`;
      if (edge !== EDGE.wide) bar.style.height = `${size.height = between(start.height + e.clientY - from.clientY, LEAST.height, tallest)}px`;
      bar.classList.add(SIZED);
    },
    done(e) {
      sizing = false;
      // As it was drawn: the same markup isn't drawn again.
      if (!e) Object.assign(bar, { className }).style.cssText = cssText;
      sized(e ? size : {});
    },
  });
}

/** The edge a press is on. @param {Event} e */
const edgeAt = e => targetOf(e).closest(`[${SIZE}]`)?.getAttribute(SIZE);

/** Lets the bar be sized where it's drawn, by an edge; a double-click on one gives back its size as it holds. @param {HTMLElement} place @param {Wiring} wiring */
export function wireBarSize(place, wiring) {
  place.addEventListener('pointerdown', e => {
    const edge = e.button === 0 && e.isPrimary ? edgeAt(e) : null, bar = barAt(targetOf(e));
    if (edge && bar) sizeBar(e, bar, edge, wiring);
  });
  place.addEventListener('dblclick', e => {
    const edge = edgeAt(e);
    if (edge) wiring.sized({ ...(edge === EDGE.low ? {} : { width: undefined }), ...(edge === EDGE.wide ? {} : { height: undefined }) });
  });
}

/** The bar a press is on, or a small bar. @param {Element} target */
const barAt = target => /** @type {HTMLElement | null} */ (target.closest(`.${BAR}, [${SMALL}]`));

/**
 * Lets the bar be moved and sized from the places it's drawn in.
 * @param {HTMLElement[]} places
 * @param {Wiring} wiring
 */
export function wireBarDrag(places, wiring) {
  for (const place of places) {
    wireBarSize(place, wiring);
    place.addEventListener('pointerdown', e => {
      const bar = e.button === 0 && e.isPrimary && !edgeAt(e) ? barAt(targetOf(e)) : null;
      if (!bar) return;
      const small = bar.getAttribute(SMALL);
      if (small && small !== SPACES) moveSmall(e, bar, wiring);
      else moveBar(e, bar, wiring);
    });
  }
}

/** Keeps what floats in its window: the bar and the small bars. @param {HTMLElement} place what they float in */
export function keepBarsIn(place) {
  for (const bar of /** @type {NodeListOf<HTMLElement>} */ (place.querySelectorAll(`.${BAR}, [${SMALL}]`))) keepBarIn(bar, place);
}

/** @param {HTMLElement} bar @param {HTMLElement} place */
function keepBarIn(bar, place) {
  if (!bar.offsetWidth || !bar.style.left) return;
  const { x, y } = keptIn({ x: bar.offsetLeft, y: bar.offsetTop }, { width: bar.offsetWidth, height: bar.offsetHeight }, { width: place.offsetWidth, height: place.offsetHeight });
  bar.style.left = `${x}px`;
  bar.style.top = `${y}px`;
}
