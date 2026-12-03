// @ts-check
// A title bar button's menu (research/mockups/menu-blend, B): the open button becomes a tab that runs into the menu,
// which hangs from the bar's edge, one outline around both. It works on whichever edge the bar is docked; where the menu
// has no room against the bar, it stays the floating card js/popups.js places.

import { SIDE, TOOLBAR } from './dom.js';

/** How close a popover may come to the window's edges. */
export const WINDOW_EDGE = 8;
/** Which end of its button a tab's menu lines up with: the start, else (no room that way) the end. */
export const TAB_ALIGN = Object.freeze({ start: 'start', end: 'end' });

/** The outline's width: the menu's edge lies over the bar's last pixel, and the tab reaches over the menu's outline. */
const OUTLINE = 1;
/** A title bar button, and the bars it can sit on: the title bar, a docked strip, Minimal's dock. */
const TOOL = '.tool';
const BAR = '.dock, .bar-dock, #titlebar';
/** The classes of a menu hung from its tab, and of its button (menus.css). */
const TAB_MENU = 'tab-menu';
const TAB = 'menu-tab';
/** The CSS variables the tab and the join are drawn from. */
const TAB_GAP = '--tab-gap';
const TAB_OFFSET = '--tab-offset';
const TAB_SIZE = '--tab-size';

/**
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Box
 * @typedef {{ width: number, height: number }} Size
 * @typedef {{ left: number, top: number, reach: number, align: string }} TabPlace where the menu goes, how far the tab
 *   reaches from its button to the menu, and which end of the button the menu lines up with
 */

/**
 * Where a menu hangs from the bar, as its button's tab, opening to `side` of it; null where it has no room.
 * @param {Box} button
 * @param {Box} bar
 * @param {Size} menu
 * @param {Size} view
 * @param {string} side one of SIDE
 * @returns {TabPlace | null}
 */
export function tabPlacement(button, bar, menu, view, side) {
  const across = side === SIDE.below || side === SIDE.above;
  const length = across ? menu.height : menu.width;
  // Whole pixels for the menu, so its lines stay sharp; the tab's reach is measured to where it really is.
  const start = Math.round(fromBar(bar, length, side));
  if (!fits(start, length, across ? view.height : view.width)) return null;
  const along = alongButton(across ? [button.left, button.right] : [button.top, button.bottom], across ? menu.width : menu.height,
    across ? view.width : view.height);
  if (!along) return null;
  const [left, top] = across ? [along.start, start] : [start, along.start];
  return { left, top, reach: reachOf(button, start, length, side), align: along.align };
}

/**
 * Where the menu starts away from the bar (its top, or its left): over the bar's last pixel.
 * @param {Box} bar
 * @param {number} length the menu's size away from the bar
 * @param {string} side
 */
function fromBar(bar, length, side) {
  switch (side) {
    case SIDE.above: return bar.top + OUTLINE - length;
    case SIDE.right: return bar.right - OUTLINE;
    case SIDE.left: return bar.left + OUTLINE - length;
    default: return bar.bottom - OUTLINE;
  }
}

/**
 * How far the tab reaches from its button's edge to the menu's outline, past it by the outline's width.
 * @param {Box} button
 * @param {number} start the menu's top, or its left
 * @param {number} length the menu's size away from the bar
 * @param {string} side
 */
function reachOf(button, start, length, side) {
  switch (side) {
    case SIDE.above: return button.top - (start + length) + OUTLINE;
    case SIDE.right: return start - button.right + OUTLINE;
    case SIDE.left: return button.left - (start + length) + OUTLINE;
    default: return start - button.bottom + OUTLINE;
  }
}

/**
 * Whether something from `start`, `size` long, stays inside the window's margin, in a window `room` long that way.
 * @param {number} start
 * @param {number} size
 * @param {number} room
 */
const fits = (start, size, room) => start >= WINDOW_EDGE && start + size <= room - WINDOW_EDGE;

/**
 * Where the menu starts along the bar: level with the button's start, else with its end; null where neither fits.
 * @param {[number, number]} ends the button's start and end along the bar
 * @param {number} size the menu's size along the bar
 * @param {number} room the window's size along the bar
 */
function alongButton([first, last], size, room) {
  // On the button's side the menu goes as near the window's edge as the button (a docked bar's first one sits nearer
  // than the margin), never past it; on the other it keeps the margin.
  const level = Math.round(first);
  if (level >= 0 && level + size <= room - WINDOW_EDGE) return { start: level, align: TAB_ALIGN.start };
  const end = Math.round(last - size);
  if (end >= WINDOW_EDGE && end + size <= room) return { start: end, align: TAB_ALIGN.end };
  return null;
}

/**
 * The bar `anchor` is a button on, when it's one of the title bar's; null for any other anchor.
 * @param {Element | null} anchor
 * @returns {Element | null}
 */
const barOf = anchor => (anchor?.matches(TOOL) && anchor.closest(TOOLBAR) ? anchor.closest(BAR) : null);

/**
 * Whether a popover from `anchor` goes with the bar: a title bar button's menu, a tab or (no room for one) a card.
 * @param {Element | null} anchor
 */
export const followsBar = anchor => barOf(anchor) !== null;

/**
 * Hangs `el` from the bar as `anchor`'s tab. False where `anchor` isn't a title bar button or the menu has no room
 * there: the caller places it as a card.
 * @param {HTMLElement} el
 * @param {Element | null} anchor
 * @param {string} side one of SIDE
 */
export function hangAsTab(el, anchor, side) {
  unhangTab(el, anchor);
  const bar = barOf(anchor);
  const view = el.ownerDocument.defaultView;
  if (!anchor || !bar || !view) return false;
  const button = anchor.getBoundingClientRect();
  // Its size as drawn, between pixels too: offsetWidth and offsetHeight round it, which leaves a seam at the join.
  const { width, height } = el.getBoundingClientRect();
  const placed = tabPlacement(button, bar.getBoundingClientRect(), { width, height }, { width: view.innerWidth, height: view.innerHeight }, side);
  if (!placed) return false;
  const across = side === SIDE.below || side === SIDE.above;
  el.classList.add(TAB_MENU);
  Object.assign(el.dataset, { tabSide: side, tabAlign: placed.align });
  el.style.left = `${placed.left}px`;
  el.style.top = `${placed.top}px`;
  el.style.setProperty(TAB_OFFSET, `${across ? button.left - placed.left : button.top - placed.top}px`);
  el.style.setProperty(TAB_SIZE, `${across ? button.width : button.height}px`);
  const tab = /** @type {HTMLElement} */ (anchor);
  tab.classList.add(TAB);
  tab.dataset.tabSide = side;
  tab.style.setProperty(TAB_GAP, `${Math.max(0, placed.reach - OUTLINE)}px`);
  return true;
}

/**
 * Whether `el` hangs from the bar as a tab now.
 * @param {HTMLElement} el
 */
const isHung = el => el.classList.contains(TAB_MENU);

/** What a bar's slide changes (Minimal's dock, a docked strip): its fades don't move it. */
const MOVING = 'transform';

/**
 * Calls `follow` when a bar may have moved under an open tab menu: the window was resized, or something holding a tab
 * finished moving (Minimal's dock sliding in). A menu placed once would otherwise part from its tab.
 * @param {Document} doc
 * @param {() => void} follow
 */
export function onBarMoved(doc, follow) {
  doc.defaultView?.addEventListener('resize', follow);
  doc.addEventListener('transitionend', e => {
    const target = /** @type {Element} */ (e.target);
    if (e.propertyName === MOVING && 'querySelector' in target && target.querySelector(`.${TAB}`)) follow();
  });
}

/**
 * Calls `follow` whenever `el`'s size changes (what's in it changed: one opening upwards would part from its tab).
 * Returns what stops it, for when it closes.
 * @param {HTMLElement} el
 * @param {() => void} follow
 * @returns {() => void}
 */
export function watchMenuSize(el, follow) {
  // The menu's own window's observer: a detached window's menu is of that window.
  const Observer = el.ownerDocument.defaultView?.ResizeObserver;
  if (!Observer) return () => {};
  const observer = new Observer(() => follow());
  observer.observe(el);
  return () => observer.disconnect();
}

/**
 * Takes the tab look off a menu and its button (it closed, or it's placed as a card now).
 * @param {HTMLElement} el
 * @param {Element | null} anchor
 */
export function unhangTab(el, anchor) {
  if (!isHung(el)) return;
  el.classList.remove(TAB_MENU);
  delete el.dataset.tabSide;
  delete el.dataset.tabAlign;
  el.style.removeProperty(TAB_OFFSET);
  el.style.removeProperty(TAB_SIZE);
  if (!anchor) return;
  const tab = /** @type {HTMLElement} */ (anchor);
  tab.classList.remove(TAB);
  delete tab.dataset.tabSide;
  tab.style.removeProperty(TAB_GAP);
}
