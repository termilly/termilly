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
/** The classes of a menu hung from its tab, of its button, and of the join between them (menus.css). */
const TAB_MENU = 'tab-menu';
const TAB = 'menu-tab';
const SEAM = 'menu-tab-seam';
/** The CSS variable the tab's reach to the menu is drawn from. */
const TAB_GAP = '--tab-gap';
/** A title bar button whose menu is open (js/popups.js marks it): a tab, or a card where there was no room for one. */
const OPEN_BUTTON = `${TOOL}.open`;
/**
 * The Quick bar's buttons and its bars (the sidebar's row, the rail, Minimal's strip): their menus hang as tabs too.
 */
const QUICK_BUTTON = '.qb-btn, .qb-add';
// Not the rail: it scrolls, and would cut off the tab's reach to the menu.
const QUICK_BAR = '#quick-bar, #title-quick-bar';
/** A menu whose submenus hang from it as its rows' tabs (the Quick bar's + menu), and a row of it. */
export const BLEND_SUBMENUS = 'blend-subs';
/** A menu taller than the window, which scrolls (js/popups.js). */
const SCROLLS = 'scrolls';
const MENU_ROW = '.menu-row';
/** @type {Record<string, string>} */
const OTHER_SIDE = { [SIDE.right]: SIDE.left, [SIDE.left]: SIDE.right };

/** Each tab menu's join (seamBox). */
const seams = new WeakMap();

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
 * What `anchor`'s menu hangs from as its tab: the bar, for a title bar button or a Quick bar button; the menu, for a
 * row of a menu whose submenus blend with it; null for any other anchor.
 * @param {Element | null} anchor
 * @returns {Element | null}
 */
function barOf(anchor) {
  if (!anchor) return null;
  if (anchor.matches(TOOL) && anchor.closest(TOOLBAR)) return anchor.closest(BAR);
  if (anchor.matches(QUICK_BUTTON)) return anchor.closest(QUICK_BAR);
  // Not from a menu that scrolls: the row would move away from its submenu, and the menu cut off the tab's reach.
  return anchor.matches(MENU_ROW) ? anchor.closest(`.${BLEND_SUBMENUS}:not(.${SCROLLS})`) : null;
}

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
  const box = bar.getBoundingClientRect();
  const size = { width, height };
  const room = { width: view.innerWidth, height: view.innerHeight };
  let placed = tabPlacement(button, box, size, room, side);
  // A submenu with no room on its side goes to the other, still joined to its row, as a card would.
  if (!placed && anchor.matches(MENU_ROW) && OTHER_SIDE[side]) {
    side = OTHER_SIDE[side];
    placed = tabPlacement(button, box, size, room, side);
  }
  if (!placed) return false;
  el.classList.add(TAB_MENU);
  Object.assign(el.dataset, { tabSide: side, tabAlign: placed.align });
  el.style.left = `${placed.left}px`;
  el.style.top = `${placed.top}px`;
  drawSeam(el, seamBox(button, placed, { width, height }, side));
  const tab = /** @type {HTMLElement} */ (anchor);
  tab.classList.add(TAB);
  tab.dataset.tabSide = side;
  tab.style.setProperty(TAB_GAP, `${Math.max(0, placed.reach - OUTLINE)}px`);
  return true;
}

/**
 * Where the join goes: over the menu's outline, as wide as the inside of the tab.
 * @param {DOMRect} button
 * @param {TabPlace} placed
 * @param {Size} menu
 * @param {string} side
 */
function seamBox(button, placed, menu, side) {
  if (side === SIDE.below || side === SIDE.above) {
    const top = side === SIDE.below ? placed.top : placed.top + menu.height - OUTLINE;
    return { left: button.left + OUTLINE, top, width: button.width - 2 * OUTLINE, height: OUTLINE };
  }
  const left = side === SIDE.right ? placed.left : placed.left + menu.width - OUTLINE;
  return { left, top: button.top + OUTLINE, width: OUTLINE, height: button.height - 2 * OUTLINE };
}

/**
 * Draws the join as a piece of its own just over the menu: drawn on the menu, a menu that scrolls or clips would cut
 * it off.
 * @param {HTMLElement} el
 * @param {{ left: number, top: number, width: number, height: number }} box
 */
function drawSeam(el, box) {
  const seam = /** @type {HTMLElement} */ (el.ownerDocument.createElement('div'));
  seam.classList.add(SEAM);
  for (const [key, value] of Object.entries(box)) seam.style[/** @type {'left' | 'top' | 'width' | 'height'} */ (key)] = `${value}px`;
  // On its menu's layer (the Git menu's is higher than other popovers'); after it, so on top.
  const layer = el.ownerDocument.defaultView?.getComputedStyle?.(el).zIndex;
  if (layer) seam.style.zIndex = layer;
  el.after(seam);
  seams.set(el, seam);
}

/**
 * Whether `el` hangs from the bar as a tab now.
 * @param {HTMLElement} el
 */
const isHung = el => el.classList.contains(TAB_MENU);

/** What a bar's slide changes (Minimal's dock, a docked strip): its fades don't move it. */
const MOVING = 'transform';

/**
 * Calls `follow` when a bar may have moved under a title bar button's open menu: the window was resized, or something
 * holding the button finished moving (Minimal's dock sliding in). A menu placed once would otherwise part from its tab.
 * @param {Document} doc
 * @param {() => void} follow
 */
export function onBarMoved(doc, follow) {
  doc.defaultView?.addEventListener('resize', follow);
  doc.addEventListener('transitionend', e => {
    const target = /** @type {Element} */ (e.target);
    if (e.propertyName === MOVING && 'querySelector' in target && target.querySelector(OPEN_BUTTON)) follow();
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
  seams.get(el)?.remove();
  seams.delete(el);
  if (!anchor) return;
  const tab = /** @type {HTMLElement} */ (anchor);
  tab.classList.remove(TAB);
  delete tab.dataset.tabSide;
  tab.style.removeProperty(TAB_GAP);
}
