// @ts-check
// Anchored popovers and context menus. One stack: opening a top-level popover closes the others; a
// submenu opens on top of its parent. Clicking outside or pressing Escape closes from the top down. A popover made
// for the moment opens in the window it's for: its anchor's, else the one the user is in (js/windows.js).

import { hereDoc, inEachDocument } from './windows.js';
import { barSideOf, DOCK_SIDE, SIDE, TOOLS_LIST } from './dom.js';
import { SETTING_VALUES } from './constants.js';
import { hasMenuWindow, inMenuWindow, menusClosed, moveToMenuWindow, whenLeft } from './menuwindow.js';
import { followsBar, hangAsTab, onBarMoved, unhangTab, watchMenuSize, WINDOW_EDGE } from './menutab.js';
import { scrollsWithin } from './wheelpass.js';

/**
 * Where a popover shows: next to an element, a rectangle, or a point.
 * @typedef {Element | DOMRect | { x: number, y: number }} Anchor
 */

/**
 * One of a menu's entries, or 'separator'. `checked` makes it a checkbox (on or off); `picked` makes it one of a
 * group that picks one (true on the chosen one), marked as Settings › Appearance › Layout says (MENU_PICK). With
 * ticks, the chosen row's tick takes its icon's place, unless it has a `pickHint`: then it keeps its icon and shows that
 * as its hint. `submenu` opens more entries beside it; `panel` opens a popover of its own there, with the options given. `key` picks it while its menu has the focus (a digit, shown as
 * its hint). `more` is what a right-click on it offers, in a menu of its own over this one. `detail` is a line under its
 * label, in smaller text (up to two lines). `id` names an entry that can be pinned to a title bar (js/titlepins.js), and `pin`
 * is that pin, at the row's end; pinned, its action gets the button it was run from. `heading` makes it a small title over the entries after it, not a choice.
 * `folds` makes it the line that shows or hides the entries after it (true while they're hidden), in a menu given `again`.
 * @typedef {{ label: string, icon?: string, hint?: string, checked?: boolean, picked?: boolean, pickHint?: string, danger?: boolean, disabled?: boolean, heading?: boolean,
 *   title?: string, id?: string, pin?: RowPin, action?: (from?: HTMLElement) => unknown, submenu?: () => MenuEntry[], panel?: (row: HTMLElement, options: BesideOptions) => void, key?: string, more?: () => MenuEntry[], detail?: string, folds?: boolean }} MenuItem
 * @typedef {{ icon: string, isOn: () => boolean, label: () => string, toggle: () => void }} RowPin a row's pin: whether it's on, what it does now, and doing it
 * @typedef {MenuItem | typeof SEPARATOR} MenuEntry
 * @typedef {{ side: 'right' | 'left', nested: true, onClose: () => void }} BesideOptions how a popover opens beside a menu's row (openPopover)
 */

/** @typedef {import('./menuwindow.js').ScreenRoom} ScreenRoom */

/** A menu entry that draws a line between groups of entries. */
export const SEPARATOR = 'separator';
/** A menu row's label, and a dropdown button's. */
const MENU_LABEL = '.menu-label';
const DROPDOWN_LABEL = '.dropdown-label';
/** The class of a menu a dropdown button opens (its items' width follows the button). */
export const DROPDOWN_MENU = 'dropdown-menu';

/** Which side of its anchor a popover opens on (js/dom.js). */
export { SIDE };
/**
 * A popover below one of the title bar's buttons opens away from the edge they're docked on instead.
 * @type {Readonly<Record<string, string>>}
 */
const AWAY_FROM_BAR = Object.freeze({
  [DOCK_SIDE.top]: SIDE.below, [DOCK_SIDE.left]: SIDE.right, [DOCK_SIDE.right]: SIDE.left, [DOCK_SIDE.bottom]: SIDE.above,
});

/** @type {Array<{ el: HTMLElement, anchorEl: Element | null, onClose?: () => void, dynamic: boolean, refocus?: () => void, back?: () => boolean, over?: HTMLElement, side?: string, unwatch?: () => void, room?: ScreenRoom }>} room: the screen's, for a menu in the menus' window */
const stack = [];
let restoreFocus = () => {};
/** @type {(anchor: Element) => void} */
let anchoring = () => {};

/** How far a popover sits from its anchor: beside it, and below it. */
const GAP_BESIDE = 4;
const GAP_BELOW = 6;
/** How close a popover may come to the window's edges. */
const EDGE = WINDOW_EDGE;
/** The edge a rectangle has and a point { x, y } doesn't: how place() tells them apart. */
const RECT_EDGE = 'left';

/**
 * Called when the last popover closes, to give keyboard focus back (normally to the terminal).
 * @param {() => void} fn
 */
export function setFocusRestorer(fn) {
  restoreFocus = fn;
}

/**
 * Called with the element a popover is about to be placed against, so one that's off the screen can come back first.
 * @param {(anchor: Element) => void} fn
 */
export function onAnchoring(fn) {
  anchoring = fn;
}

/**
 * A button clicked through a copy of it elsewhere (the Quick bar's): what it opens next hangs from the copy instead.
 * @type {{ button: Element, by: HTMLElement, side: 'below' | 'right' | 'left' | 'above' } | null}
 */
let standIn = null;

/**
 * Runs `act` (which clicks `button`) so that what the button opens is placed against `by`, on `side`, instead of
 * against the button: a title bar button on the Quick bar opens its menu there. Only the next popover the button
 * anchors is moved; one opened later (after a wait) or by something else is left alone.
 * @param {Element} button
 * @param {HTMLElement} by
 * @param {'below' | 'right' | 'left' | 'above'} side
 * @param {() => void} act
 */
export function openFrom(button, by, side, act) {
  // Clicked again while what it opened is open: that closes, as the button's own second click would.
  if (stack.some(entry => entry.anchorEl === by)) return closeAll();
  standIn = { button, by, side };
  try {
    act();
  } finally {
    standIn = null;
  }
}

/**
 * Shows `el` (position: fixed) next to `anchor`: an element, a DOMRect, or a point { x, y }.
 * Options: side ('below' | 'right'), nested (keep the popovers under it open), onClose, dynamic (remove on close),
 * refocus (where the keyboard focus goes when it closes, instead of the terminal), back (what Escape does first: true
 * when it went a step back in the popover, which then stays open), over (nested, over this one alone: what else is
 * open over it closes, and a pick in a menu leaves it open), clear (it opens above or below all of this, not only its anchor).
 * @param {HTMLElement} el
 * @param {Anchor} anchor
 * @param {{ side?: 'below' | 'right' | 'left' | 'above', nested?: boolean, onClose?: () => void, dynamic?: boolean, refocus?: () => void, back?: () => boolean, over?: HTMLElement, clear?: Element | null }} [options]
 */
export function openPopover(el, anchor, { side = SIDE.below, nested = false, onClose, dynamic = false, refocus, back, over, clear } = {}) {
  if (standIn && anchor === standIn.button) {
    ({ by: anchor, side } = standIn);
    standIn = null;
  }
  if (over && isOpen(over)) closeOver(over);
  else if (!nested) closeAll();
  const anchorEl = elementOf(anchor);
  if (dynamic && !el.isConnected) (anchorEl?.ownerDocument ?? hereDoc()).body.append(el);
  el.hidden = false;
  anchorEl?.classList.add('open');
  if (anchorEl) anchoring(anchorEl);
  keepWheel(el);
  const where = anchorEl && side === SIDE.below ? AWAY_FROM_BAR[barSideOf(anchorEl)] ?? side : side;
  // A title bar button's menu hangs from the bar as its tab (js/menutab.js); any other, or one with no room there, floats.
  if (!hangAsTab(el, anchorEl, where)) place(el, anchorEl ? rectClear(anchorEl, clear) : /** @type {DOMRect | { x: number, y: number }} */ (anchor), where);
  // It stays against its button as what's in it changes size (js/menutab.js).
  const unwatch = followsBar(anchorEl) ? watchMenuSize(el, () => placeAgain(el)) : undefined;
  stack.push({ el, anchorEl, onClose, dynamic, refocus: refocus ?? focusBackIn(el.ownerDocument), side: where, unwatch, back, over });
}

/** An anchor's rectangle, as high as what the popover stays clear of. @param {Element} anchorEl @param {Element | null} [clear] */
function rectClear(anchorEl, clear) {
  const rect = anchorEl.getBoundingClientRect(), high = clear?.getBoundingClientRect();
  return high ? new DOMRect(rect.left, high.top, rect.width, high.height) : rect;
}

/**
 * An anchor's element, if it's one. Not instanceof: an element made in a detached window is of that window's Element.
 * @param {Anchor} anchor
 */
const elementOf = anchor => ('nodeType' in anchor ? /** @type {Element} */ (anchor) : null);

/**
 * In a detached window, where the focus goes back to when a popover there closes: what had it in that window (its
 * terminal), not the main page's terminal. That would take the focus out of the window, and a paste picked from the
 * menu reads the clipboard, which refuses a window without the focus. The main page's popovers are left to restoreFocus.
 * @param {Document} doc
 * @returns {(() => void) | undefined}
 */
function focusBackIn(doc) {
  if (doc === document) return undefined;
  const had = /** @type {HTMLElement | null} */ (doc.activeElement);
  return () => { if (had?.isConnected) had.focus(); };
}

/**
 * Places an open popover against its element again, after what's in it changed size: one that opens upwards would
 * otherwise grow down past the window's edge. One opened at a place, not an element, says it again.
 * @param {HTMLElement} el
 * @param {DOMRect} [at]
 */
export function placeAgain(el, at) {
  const entry = stack.find(e => e.el === el);
  if (entry && at) return place(el, at, entry.side ?? SIDE.below);
  if (!entry?.anchorEl?.isConnected) return;
  const side = entry.side ?? SIDE.below;
  if (!hangAsTab(el, entry.anchorEl, side)) place(el, entry.anchorEl.getBoundingClientRect(), side);
}

/** The popovers whose wheel is kept to them (keepWheel). */
const wheelKept = new WeakSet();

/**
 * The wheel over a popover scrolls only what in it can scroll that way, never what's under it (the Files panel's
 * list under a popover's filter box scrolled). Its own handler also makes the browser find the scroller on the page,
 * not by where the pointer is.
 * @param {HTMLElement} el
 */
function keepWheel(el) {
  if (wheelKept.has(el)) return;
  wheelKept.add(el);
  el.addEventListener('wheel', e => {
    if (e.ctrlKey || !e.deltaY || scrollsWithin(/** @type {Element} */ (e.target), el, e.deltaY)) return;
    e.preventDefault();
  }, { passive: false });
}

/**
 * Closes `el` and anything opened on top of it. Returns true if it was open.
 * @param {HTMLElement} el
 */
export function closePopover(el) {
  const i = stack.findIndex(entry => entry.el === el);
  if (i < 0) return false;
  closeFrom(i);
  return true;
}

/** Closes what's open on top of `el`, which stays. @param {HTMLElement} el */
const closeOver = el => closeFrom(stack.findIndex(entry => entry.el === el) + 1);

export function closeAll() {
  closeFrom(0);
}

/** @param {HTMLElement} el */
export const isOpen = el => stack.some(entry => entry.el === el);
export const anyOpen = () => stack.length > 0;

/**
 * Closes the popovers opened from an element inside this one, and those opened over them: before it's drawn again,
 * which takes their element away.
 * @param {Element} container
 */
export function closeAnchoredIn(container) {
  const lost = stack.findIndex(entry => entry.anchorEl && container.contains(entry.anchorEl));
  if (lost >= 0) closeFrom(lost);
}

/** While the window the last closed menu was over is getting the keys back (js/menuwindow.js). @type {Promise<void> | null} */
let keysBack = null;

/** @param {number} index */
function closeFrom(index) {
  if (index >= stack.length) return;
  const closing = stack.splice(index).reverse();
  for (const entry of closing) {
    entry.el.hidden = true;
    entry.anchorEl?.classList.remove('open');
    entry.unwatch?.();
    unhangTab(entry.el, entry.anchorEl);
    if (entry.dynamic) entry.el.remove();
    entry.onClose?.();
  }
  keysBack = menusClosed();
  // The bottom popover says where the focus goes back to; the terminal unless it says otherwise.
  if (!stack.length) (closing[closing.length - 1].refocus ?? restoreFocus)();
}

/**
 * @param {HTMLElement} el
 * @param {DOMRect | { x: number, y: number }} rect
 * @param {string} side one of SIDE; where there's no room on that side, the opposite one
 * @param {{ innerWidth: number, innerHeight: number }} [view] the room there is
 */
function place(el, rect, side, { innerWidth, innerHeight } = viewOf(el)) {
  const r = RECT_EDGE in rect ? rect : { left: rect.x, right: rect.x, top: rect.y, bottom: rect.y };
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  let left;
  let top;
  if (side === SIDE.right || side === SIDE.left) {
    const after = r.right + GAP_BESIDE;
    const before = r.left - w - GAP_BESIDE;
    if (side === SIDE.right) left = after + w > innerWidth - EDGE ? before : after;
    else left = before < EDGE ? after : before;
    top = r.top - GAP_BELOW;
  } else {
    left = r.left;
    const below = r.bottom + GAP_BELOW;
    const above = r.top - h - GAP_BELOW;
    if (side === SIDE.below) top = below + h > innerHeight - EDGE ? above : below;
    else top = above < EDGE ? below : above;
  }
  // Whole pixels: an anchor at a fractional position would otherwise blur every icon and line in the popover.
  el.style.left = `${Math.round(Math.max(EDGE, Math.min(left, innerWidth - w - EDGE)))}px`;
  el.style.top = `${Math.round(Math.max(EDGE, Math.min(top, innerHeight - h - EDGE)))}px`;
}

/**
 * The window an element is shown in (a detached one's, or the main page's).
 * @param {Element} el
 */
const viewOf = el => /** @type {Window} */ (el.ownerDocument.defaultView ?? window);

/**
 * A title bar button's menu follows the bar when it moves under it (js/menutab.js), a card too: it turns back into a
 * tab where there's room again. From a form's list, which scrolls under it, its submenus go with it.
 * @param {Document} doc the window the bar moved in
 */
function followBar(doc) {
  let inList = false;
  for (const { el, anchorEl } of stack) {
    if (el.ownerDocument !== doc) continue;
    if (inList || followsBar(anchorEl)) placeAgain(el);
    inList ||= !!anchorEl?.closest(TOOLS_LIST);
  }
}

whenLeft(() => { if (stack.some(entry => inMenuWindow(entry.el))) closeAll(); });

inEachDocument(doc => {
  onBarMoved(doc, () => followBar(doc));
  doc.addEventListener('mousedown', e => {
    if (!stack.length) return;
    const target = /** @type {Node | null} */ (e.target);
    // A popover's own button closes it by its click, also with a submenu open over it.
    if (stack.some(entry => entry.el.contains(target) || entry.anchorEl?.contains(target))) return;
    closeAll();
  }, true);

  doc.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !stack.length) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // a dialog under the menu stays open
    if (!stack[stack.length - 1].back?.()) closeFrom(stack.length - 1);
  }, true);
});

// ---- Context menus ----

// Drawn at the size the menu shows them (16px and 12px), so they stay sharp.
const CHECK = '<svg viewBox="0 0 16 16"><path d="M4 8.5l2.5 2.5L12 5.5"/></svg>';
/** The tick a row that keeps its icon shows at its end instead (a hint's size, 12px). */
export const HINT_CHECK = '<svg class="pick-tick" viewBox="0 0 12 12"><path d="M2.5 6.5l2.5 2.5 4.5-5"/></svg>';
export const CHEVRON = '<svg viewBox="0 0 12 12"><path d="M4.5 3L7.5 6 4.5 9"/></svg>';

/**
 * How a pick-one group marks its chosen row (C#'s SettingValues.MenuPick): the root element's data-menu-pick, which
 * js/menulook.js sets from the setting and detached windows copy. Not a tick, the row shows its own icon.
 */
export const MENU_PICK_ATTRIBUTE = 'menuPick';
/** The class of a row that is a pick-one group's choice, and of a menu with no icons to show (its icon column goes). */
const PICKED = 'picked';
const NO_ICONS = 'no-icons';

/** Whether pick-one rows show a tick, as checkboxes do, rather than a background. */
const picksWithTick = () => (document.documentElement.dataset[MENU_PICK_ATTRIBUTE] ?? SETTING_VALUES.menuPick.default) === SETTING_VALUES.menuPick.check;

/**
 * A row's role, whether it's on (checkbox) or the one chosen (pick-one), and what its icon column shows.
 * @param {MenuItem} item
 * @returns {{ role: string, on?: boolean, icon: string, picked: boolean, hint: string }}
 */
function rowKind(item) {
  const hint = item.hint ?? '';
  if (item.checked !== undefined) return { role: 'menuitemcheckbox', on: item.checked, icon: item.checked ? CHECK : '', picked: false, hint };
  if (item.picked === undefined) return { role: 'menuitem', icon: item.icon ?? '', picked: false, hint };
  const radio = { role: 'menuitemradio', on: item.picked };
  if (!picksWithTick()) return { ...radio, icon: item.icon ?? '', picked: item.picked, hint };
  // A row that keeps its icon says it's the chosen one in its hint instead.
  if (item.pickHint !== undefined) return { ...radio, icon: item.icon ?? '', picked: false, hint: item.picked ? item.pickHint : hint };
  return { ...radio, icon: item.picked ? CHECK : '', picked: false, hint };
}

/**
 * A menu that picks one and has no icons at all (a dropdown) has no icon column, whatever marks the chosen row; a tick it
 * shows (the chosen row's, with ticks, or a checkbox's) goes at the row's end.
 * @param {MenuEntry[]} items
 * @returns {{ noIcons: boolean, ticksAtEnd: boolean }}
 */
function menuLayout(items) {
  const rows = /** @type {MenuItem[]} */ (items.filter(i => i !== SEPARATOR));
  const noIcons = rows.some(i => i.picked !== undefined) && rows.every(i => !i.icon);
  return { noIcons, ticksAtEnd: noIcons && (picksWithTick() || rows.some(i => i.checked !== undefined)) };
}

/**
 * Shows a menu at `anchor`. Items: { label, icon (svg markup), hint (markup), checked, danger, action,
 * submenu: () => items }, or 'separator'. Arrow keys move, Enter/Space run, Right opens a submenu. keepFocus leaves the
 * keyboard focus where it is (a text box keeps showing its selection), and refocus says where it goes on closing. alone: picking
 * from it closes only it, not the popover it was opened over (a card it picks for stays put instead of closing and opening again).
 * onClose runs as it closes. footer goes under the rows: a control of its own (the model picker's effort slider);
 * header above them (the agent picker's tabs). beyond: too tall for its window, it runs past that window's edges, where
 * the system has a window for it (js/menuwindow.js). again: its entries as they are now, for one that folds some.
 * @param {MenuEntry[]} items
 * @param {Anchor} anchor
 * @param {{ side?: 'below' | 'right' | 'left' | 'above', nested?: boolean, alone?: boolean, className?: string, keepFocus?: boolean, refocus?: () => void, onClose?: () => void, footer?: HTMLElement, header?: HTMLElement, over?: HTMLElement, clear?: Element | null, beyond?: boolean, again?: () => MenuEntry[] }} [options]
 */
export function showMenu(items, anchor, { side = SIDE.below, nested = false, alone = false, className = '', keepFocus = false, refocus, onClose, footer, header, beyond = false, again, over, clear } = {}) {
  const menu = document.createElement('div');
  if (again) foldingMenus.set(menu, { again, beyond });
  if (alone) menu.dataset.alone = '1';
  const { noIcons, ticksAtEnd } = menuLayout(items);
  menu.className = `popover menu context-menu ${className}${noIcons ? ` ${NO_ICONS}` : ''}`;
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  menu.append(...menuEntries(menu, items, ticksAtEnd));
  menu.classList.toggle('with-pins', items.some(item => item !== SEPARATOR && !!item.pin));
  if (footer) menu.append(footer);
  if (header) menu.prepend(header);

  // Picking from a menu that leaves the focus where it is doesn't take it either: a name being edited would lose it,
  // and end, before the pick (Paste, Select all) could act on it.
  if (keepFocus) menu.addEventListener('mousedown', e => e.preventDefault());

  menu.addEventListener('keydown', e => menuKey(menu, e, nested));

  openPopover(menu, anchor, { side, nested, dynamic: true, refocus, onClose, over, clear });
  const focusFirst = () => { if (!keepFocus) /** @type {HTMLButtonElement | null} */ (menu.querySelector('.menu-row:not(:disabled)'))?.focus(); };
  if (beyond && isTooTall(menu)) {
    const r = elementOf(anchor)?.getBoundingClientRect() ?? /** @type {DOMRect | { x: number, y: number }} */ (anchor);
    leaveWindow(menu, room => place(menu, asSeenIn(room, r), side, sizeOf(room)), focusFirst);
    return menu;
  }
  fitAndScroll(menu);
  focusFirst();
  return menu;
}

/** What the arrow keys stop at in a menu. */
const STOPS = ':scope > :is(.menu-row:not(:disabled), .menu-fold)';

/**
 * The keys in a menu: up and down move, left leaves a submenu, and a row's own key picks it.
 * @param {HTMLElement} menu
 * @param {KeyboardEvent} e
 * @param {boolean} nested
 */
function menuKey(menu, e, nested) {
  const rows = [.../** @type {NodeListOf<HTMLButtonElement>} */ (menu.querySelectorAll(STOPS))];
  const i = rows.indexOf(/** @type {HTMLButtonElement} */ (menu.ownerDocument.activeElement));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    rows[(i + step + rows.length) % rows.length]?.focus();
  } else if (e.key === 'ArrowLeft' && nested) {
    e.preventDefault();
    closePopover(menu);
  } else if (!e.ctrlKey && !e.altKey && !e.metaKey) {
    const keyed = rows.find(r => r.dataset.key === e.key);
    if (keyed) { e.preventDefault(); keyed.click(); }
  }
}

// ---- Past the window's edges ----

/** Whether a menu is taller than its window, and there's a window it can go to. @param {HTMLElement} menu */
const isTooTall = menu => hasMenuWindow() && !inMenuWindow(menu) && menu.offsetHeight > viewOf(menu).innerHeight - 2 * EDGE;

/** @param {ScreenRoom} room */
const sizeOf = room => ({ innerWidth: room.w, innerHeight: room.h });

/**
 * A place in a window's page, as the menus' window over that screen has it.
 * @param {ScreenRoom} room
 * @param {DOMRect | { x: number, y: number }} at
 */
const asSeenIn = (room, at) => (RECT_EDGE in at
  ? new DOMRect(at.x - room.x, at.y - room.y, at.width, at.height)
  : { x: at.x - room.x, y: at.y - room.y });

/**
 * Moves a menu to the menus' window, out of sight until it's there; where that can't be, it stays and scrolls.
 * @param {HTMLElement} menu
 * @param {(room: ScreenRoom) => void} put places it there
 * @param {() => void} done
 */
async function leaveWindow(menu, put, done) {
  menu.style.visibility = 'hidden';
  const room = await moveToMenuWindow(menu, () => isOpen(menu));
  const entry = stack.find(e => e.el === menu);
  if (!entry) return;
  if (room) {
    entry.room = room;
    put(room);
  }
  fitAndScroll(menu);
  menu.style.visibility = '';
  done();
}

// ---- A line that folds ----

/** The menus with a line that folds: their entries as they are now, and whether they may leave their window. @type {WeakMap<HTMLElement, { again: () => MenuEntry[], beyond: boolean }>} */
const foldingMenus = new WeakMap();

/**
 * The line that shows or hides the entries after it. The menu stays open.
 * @param {HTMLElement} menu
 * @param {MenuItem} item
 */
function foldRow(menu, item) {
  const button = document.createElement('button');
  button.className = 'menu-fold';
  button.setAttribute('aria-expanded', String(!item.folds));
  button.innerHTML = `<span><span class="menu-label"></span>${item.icon ?? ''}</span>`;
  /** @type {HTMLElement} */ (button.querySelector(MENU_LABEL)).textContent = item.label;
  button.addEventListener('mouseenter', () => closeAnchoredIn(menu));
  button.addEventListener('click', () => {
    const folding = foldingMenus.get(menu);
    if (!folding) return;
    closeAnchoredIn(menu);
    item.action?.();
    // As wide as it was: its widest row may be one that goes.
    menu.style.minWidth = `${menu.offsetWidth}px`;
    const scrolled = menu.scrollTop;
    noScroll(menu);
    redrawEntries(menu, folding.again(), button);
    fitAgain(menu, folding.beyond);
    menu.scrollTop = scrolled;
  });
  return button;
}

/**
 * A menu whose entries changed keeps its place, moved up as far as its new height needs.
 * @param {HTMLElement} menu
 * @param {boolean} beyond
 */
function fitAgain(menu, beyond) {
  const { x, y } = menu.getBoundingClientRect();
  if (beyond && isTooTall(menu)) {
    const focused = /** @type {HTMLElement | null} */ (menu.ownerDocument.activeElement);
    leaveWindow(menu, room => keepIn(menu, { x: x - room.x, y: y - room.y }, sizeOf(room)), () => focused?.focus({ preventScroll: true }));
    return;
  }
  keepIn(menu, { x, y }, roomOf(menu));
  fitAndScroll(menu);
}

/**
 * @param {HTMLElement} menu
 * @param {{ x: number, y: number }} at
 * @param {{ innerWidth: number, innerHeight: number }} view the room there is
 */
function keepIn(menu, at, { innerWidth, innerHeight }) {
  menu.style.left = `${Math.round(Math.max(EDGE, Math.min(at.x, innerWidth - menu.offsetWidth - EDGE)))}px`;
  menu.style.top = `${Math.round(Math.max(EDGE, Math.min(at.y, innerHeight - menu.offsetHeight - EDGE)))}px`;
}

/** The room a menu has: its window's, or the screen's. @param {HTMLElement} menu */
function roomOf(menu) {
  const room = stack.find(e => e.el === menu)?.room;
  return room ? sizeOf(room) : viewOf(menu);
}

/**
 * The menus that stay open while their rows are picked (showStayingMenu), and what each one's entries are now.
 * @type {WeakMap<HTMLElement, () => MenuEntry[]>}
 */
const stayingMenus = new WeakMap();

/**
 * A menu of things to tick that stays open while they're picked, drawn again after each: a click outside it, Escape or
 * its own button closes it.
 * @param {() => MenuEntry[]} itemsNow
 * @param {Anchor} anchor its button, or where a right-click opened it
 * @param {Parameters<typeof showMenu>[2]} [options]
 */
export function showStayingMenu(itemsNow, anchor, options) {
  const open = stack.find(entry => entry.anchorEl === anchor);
  if (open) closePopover(open.el);
  else stayingMenus.set(showMenu(itemsNow(), anchor, options), itemsNow);
}

/**
 * Draws a staying menu's entries again after a pick, and leaves the keys on the row picked.
 * @param {HTMLElement} menu
 * @param {MenuEntry[]} items
 * @param {HTMLElement} pickedRow
 */
function redrawEntries(menu, items, pickedRow) {
  const before = [...menu.querySelectorAll(ENTRIES)];
  const now = menuEntries(menu, items, menuLayout(items).ticksAtEnd);
  before[0].before(...now);
  now[before.indexOf(pickedRow)]?.focus({ preventScroll: true });
  for (const entry of before) entry.remove();
}

/** How far a scroll arrow moves the menu per step while the mouse rests on it (px), and how often (ms). */
const SCROLL_STEP = Object.freeze({ px: 6, ms: 16 });
export const CHEVRON_DOWN = '<svg viewBox="0 0 12 12"><path d="M3 4.5L6 7.5 9 4.5"/></svg>';
const CHEVRON_UP = '<svg viewBox="0 0 12 12"><path d="M3 7.5L6 4.5 9 7.5"/></svg>';
/** Where a scroll arrow sits, and its icon. */
/** The class of a menu that scrolls (menus.css). */
const SCROLLS = 'scrolls';
/** A scroll arrow at its end (nothing more that way): faded. */
const ARROW_END = 'off';
const SCROLL_ARROW = Object.freeze({ up: { cls: 'up', icon: CHEVRON_UP, dir: -1 }, down: { cls: 'down', icon: CHEVRON_DOWN, dir: 1 } });

/**
 * A menu taller than the window gets the window's height and scrolls: an arrow at its top and one at its bottom
 * scroll it while the mouse rests on them (a click goes a page); the wheel and the arrow keys scroll it too.
 * @param {HTMLElement} menu
 */
function fitAndScroll(menu) {
  const room = roomOf(menu).innerHeight - 2 * EDGE;
  if (menu.offsetHeight <= room) return;
  menu.classList.add(SCROLLS);
  menu.style.maxHeight = `${room}px`;
  menu.style.top = `${EDGE}px`;
  const arrows = [SCROLL_ARROW.up, SCROLL_ARROW.down].map(a => {
    const el = document.createElement('div');
    el.className = `menu-scroll ${a.cls}`;
    el.ariaHidden = String(true);
    el.innerHTML = a.icon;
    let timer = 0;
    const stop = () => clearInterval(timer);
    el.addEventListener('mouseenter', () => { stop(); timer = setInterval(() => menu.scrollBy(0, a.dir * SCROLL_STEP.px), SCROLL_STEP.ms); });
    el.addEventListener('mouseleave', stop);
    el.addEventListener('mousedown', e => { e.preventDefault(); menu.scrollBy({ top: a.dir * (menu.clientHeight - 2 * el.offsetHeight), behavior: 'smooth' }); });
    return el;
  });
  menu.prepend(arrows[0]);
  menu.append(arrows[1]);
  // An arrow fades at its end: nothing more to scroll that way.
  const ends = () => {
    arrows[0].classList.toggle(ARROW_END, menu.scrollTop <= 0);
    arrows[1].classList.toggle(ARROW_END, menu.scrollTop + menu.clientHeight >= menu.scrollHeight - 1);
  };
  menu.onscroll = ends;
  ends();
}

/** Takes a menu's scrolling off again (fitAndScroll). @param {HTMLElement} menu */
function noScroll(menu) {
  menu.classList.remove(SCROLLS);
  menu.style.maxHeight = '';
  menu.onscroll = null;
  for (const arrow of menu.querySelectorAll(':scope > .menu-scroll')) arrow.remove();
}

/** What menuEntries makes, among a menu's other children (its scroll arrows, its footer). */
const ENTRIES = ':scope > :is(.menu-row, .menu-fold, .menu-group, .menu-separator)';

/**
 * A menu's entries, drawn: rows, headings and the lines between groups.
 * @param {HTMLElement} menu
 * @param {MenuEntry[]} items
 * @param {boolean} ticksAtEnd
 * @returns {HTMLElement[]}
 */
const menuEntries = (menu, items, ticksAtEnd) => items.map(item => {
  if (item === SEPARATOR) return separatorLine();
  if (item.folds !== undefined) return foldRow(menu, item);
  return item.heading ? headingRow(item.label) : menuRow(menu, item, ticksAtEnd);
});

/** The line between two groups of entries. */
function separatorLine() {
  const line = document.createElement('div');
  line.className = 'menu-separator';
  return line;
}

/** A heading over the entries after it. @param {string} text */
function headingRow(text) {
  const row = document.createElement('div');
  row.className = 'menu-group';
  row.textContent = text;
  return row;
}

/**
 * One of a menu's rows: its icon (or tick), label and hint (or a submenu's chevron), and what choosing it does.
 * @param {HTMLElement} menu
 * @param {MenuItem} item
 * @param {boolean} ticksAtEnd its tick goes at its end, the menu having no icon column (menuLayout)
 */
function menuRow(menu, item, ticksAtEnd) {
  const button = document.createElement('button');
  const kind = rowKind(item);
  button.className = `menu-row${item.danger ? ' danger' : ''}${kind.picked ? ` ${PICKED}` : ''}`;
  button.setAttribute('role', kind.role);
  if (kind.on !== undefined) button.setAttribute('aria-checked', String(kind.on));
  const tick = kind.icon === CHECK ? ' tick' : '';
  button.innerHTML = `
      <span class="menu-icon${ticksAtEnd ? '' : tick}">${ticksAtEnd ? '' : kind.icon}</span>
      <span class="menu-label"></span>
      <span class="menu-hint">${item.panel ? `${kind.hint}${CHEVRON}` : item.submenu ? CHEVRON : kind.hint}</span>
      ${ticksAtEnd ? `<span class="menu-end${tick}">${tick ? CHECK : ''}</span>` : ''}`;
  /** @type {HTMLElement} */ (button.querySelector(MENU_LABEL)).textContent = item.label;
  if (item.detail) withDetail(button, item.detail);
  // Shown but greyed out and not clickable (a disabled button gets no clicks); title says why.
  if (item.disabled) button.disabled = true;
  if (item.title) button.title = item.title;
  if (item.key) button.dataset.key = item.key;
  const closeSubmenus = () => { for (const other of menu.querySelectorAll('.menu-row.open')) closePopoverAt(other); };
  const { submenu, panel } = item;
  if (submenu || panel) {
    const openSub = () => {
      // Greyed out, it still hears the mouse come over it.
      if (button.disabled || button.classList.contains('open')) return;
      closeSubmenus();
      // A menu opened leftwards (from a dock on the window's right edge) goes on that way, not back over itself.
      const side = stack.find(entry => entry.el === menu)?.side === SIDE.left ? SIDE.left : SIDE.right;
      // Closed on its own, the panel gives its row the keys back, so the menu under it has them.
      if (panel) panel(button, { side, nested: true, onClose: () => { if (isOpen(menu)) button.focus(); } });
      else if (submenu) showMenu(submenu(), button, { side, nested: true });
    };
    button.addEventListener('mouseenter', openSub);
    // Pointing at it opened the panel, which has the keys (its find box): a click on the row leaves them there.
    if (panel) button.addEventListener('mousedown', e => e.preventDefault());
    button.addEventListener('click', openSub);
    button.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); openSub(); }
    });
  } else {
    button.addEventListener('mouseenter', closeSubmenus);
    button.addEventListener('click', () => pickRow(menu, button, item));
  }
  const { pin } = item;
  if (pin) addPin(button, pin);
  const more = item.more ?? (pin && (() => [{ label: pin.label(), icon: pin.icon, action: pin.toggle }]));
  if (more) wireMore(menu, button, more, closeSubmenus);
  return button;
}

/**
 * A row's pin, at its end: a click on it pins or unpins and leaves the menu open. The keys have it in the row's own menu.
 * @param {HTMLElement} row
 * @param {RowPin} pin
 */
function addPin(row, pin) {
  const el = document.createElement('span');
  el.className = 'menu-pin';
  el.innerHTML = pin.icon;
  const show = () => {
    el.classList.toggle('on', pin.isOn());
    el.title = pin.label();
  };
  el.addEventListener('click', e => {
    e.stopPropagation();
    pin.toggle();
    show();
  });
  show();
  row.classList.add('pinnable');
  row.append(el);
}

/**
 * Does what a row is for: its menu closes first, or stays and shows what changed (showStayingMenu).
 * @param {HTMLElement} menu
 * @param {HTMLElement} row
 * @param {MenuItem} item
 */
function pickRow(menu, row, item) {
  const itemsNow = stayingMenus.get(menu);
  if (!itemsNow) {
    const over = stack.find(entry => entry.over)?.over;
    if (over && isOpen(over)) closeOver(over);
    else if (menu.dataset.alone) closePopover(menu);
    else closeAll();
    // The window it was over has the keys again first: a rename or the clipboard needs them.
    if (keysBack) return void keysBack.then(() => item.action?.());
  }
  item.action?.();
  if (itemsNow && isOpen(menu)) redrawEntries(menu, itemsNow(), row);
}

/**
 * A right-click on a menu's row opens what it offers (MenuItem.more) in a menu at the pointer, over this one.
 * @param {HTMLElement} menu
 * @param {HTMLButtonElement} button the row
 * @param {() => MenuEntry[]} more
 * @param {() => void} closeSubmenus
 */
function wireMore(menu, button, more, closeSubmenus) {
  button.addEventListener('contextmenu', e => {
    e.preventDefault();
    e.stopPropagation();
    closeSubmenus();
    // One at a time: another row's, still open, goes first.
    const open = moreMenus.get(menu);
    if (open) closePopover(open);
    // Closed on its own (Escape), its row has the keys again, so the menu under it does too.
    moreMenus.set(menu, showMenu(more(), { x: e.clientX, y: e.clientY }, { nested: true, onClose: () => { if (isOpen(menu)) button.focus(); } }));
  });
}

/**
 * The menu a right-click on a row opened over each menu (MenuItem.more), while it may be open.
 * @type {WeakMap<HTMLElement, HTMLElement>}
 */
const moreMenus = new WeakMap();

/**
 * Closes the submenu that was opened from `row`.
 * @param {Element} row
 */
function closePopoverAt(row) {
  const i = stack.findIndex(entry => entry.anchorEl === row);
  if (i >= 0) closeFrom(i);
}

/**
 * Puts a line under a menu row's label (MenuItem.detail).
 * @param {HTMLElement} button
 * @param {string} detail
 */
function withDetail(button, detail) {
  const label = /** @type {HTMLElement} */ (button.querySelector(MENU_LABEL));
  const name = document.createElement('span');
  name.className = 'menu-name';
  name.textContent = label.textContent;
  const more = document.createElement('span');
  more.className = 'menu-detail';
  more.textContent = detail;
  label.replaceChildren(name, more);
  button.classList.add('two-line');
}

// ---- Dropdowns ----

/**
 * How a dropdown shows one of its options, besides its text: an icon (svg markup), a dimmer line after it (on the
 * button) or under it (in the menu, where `listDetail` takes its place when given: it has two lines there), and a tooltip.
 * @typedef {{ icon?: string, detail?: string, listDetail?: string, title?: string }} OptionLook
 */

/** The dropdowns given a look (dropdown's second argument), and that look. */
const looks = new WeakMap();
/** The dropdowns given extra rows (dropdown's third argument), and those rows. @type {WeakMap<HTMLSelectElement, MenuItem[]>} */
const extras = new WeakMap();


/**
 * Shows `select` as a button that opens the app's own menu instead of Windows' list. The <select> stays in the page,
 * hidden, and keeps the value: picking sets it and fires its change event. Optgroups become separated sections.
 * Safe to call again after the value changed in code; it just refreshes the button's label. `look`, given once, says
 * how each option shows (an icon, a detail, a tooltip); without one an option shows its text alone. `more`, given
 * once, adds rows after the options, under a line: actions (Manage teams) that pick nothing.
 * @param {HTMLSelectElement} select
 * @param {(option: HTMLOptionElement) => OptionLook} [look]
 * @param {MenuItem[]} [more]
 */
export function dropdown(select, look, more) {
  if (look) looks.set(select, look);
  if (more) extras.set(select, more);
  const next = select.nextElementSibling;
  // By tag, not instanceof: a select in a detached window is of that window's elements.
  let button = next?.tagName === 'BUTTON' && next.classList.contains('dropdown') ? /** @type {HTMLButtonElement} */ (next) : null;
  if (!button) {
    const made = document.createElement('button');
    button = made;
    made.type = 'button';
    made.className = `${select.className} dropdown`;
    made.innerHTML = `<span class="dropdown-label"></span><span class="dropdown-chevron">${CHEVRON_DOWN}</span>`;
    const label = select.getAttribute('aria-label');
    if (label) made.setAttribute('aria-label', label);
    made.setAttribute('aria-haspopup', 'menu');
    select.hidden = true;
    select.after(made);
    select.addEventListener('change', () => dropdown(select));
    made.addEventListener('click', () => openDropdown(select, made));
  }
  /** @type {HTMLElement} */ (button.querySelector(DROPDOWN_LABEL)).textContent = select.selectedOptions[0]?.textContent ?? '';
  const lookOf = looks.get(select);
  if (lookOf) showLook(button, select.selectedOptions[0] ? lookOf(select.selectedOptions[0]) : {});
}

/**
 * What a menu row takes of an option's look; a row with an icon keeps it when picked, its tick at its end.
 * @param {OptionLook | undefined} look
 * @returns {Partial<MenuItem>}
 */
const menuLook = look => (look ? { icon: look.icon, detail: look.listDetail ?? look.detail, title: look.title, ...(look.icon ? { pickHint: HINT_CHECK } : {}) } : {});

/**
 * A dropdown button showing its option's look: the icon before the text, the detail after it, the tooltip.
 * @param {HTMLButtonElement} button
 * @param {OptionLook} look
 */
function showLook(button, look) {
  const label = /** @type {HTMLElement} */ (button.querySelector(DROPDOWN_LABEL));
  let icon = button.querySelector('.dropdown-icon');
  if (!icon) {
    icon = document.createElement('span');
    icon.className = 'dropdown-icon';
    button.prepend(icon);
  }
  icon.innerHTML = look.icon ?? '';
  if (look.detail) {
    const detail = document.createElement('span');
    detail.className = 'dropdown-detail';
    detail.textContent = look.detail;
    label.append(' ', detail);
  }
  button.title = look.title ?? '';
}

/**
 * A dropdown's rows: the select's options (a section per optgroup), the chosen one ticked, then its extra rows under a
 * line. Picking an option sets the select and fires its change event; an extra row only does its own action.
 * @param {HTMLSelectElement} select
 * @param {MenuItem[]} [more]
 * @returns {MenuEntry[]}
 */
export function dropdownItems(select, more = []) {
  /** @type {((option: HTMLOptionElement) => OptionLook) | undefined} */
  const lookOf = looks.get(select);
  /** @type {ParentNode[]} */
  const groups = select.querySelector('optgroup') ? [...select.querySelectorAll('optgroup')] : [select];
  const options = groups.filter(g => g.querySelector('option')).flatMap((group, i) => [
    ...(i ? /** @type {MenuEntry[]} */ ([SEPARATOR]) : []),
    .../** @type {HTMLOptionElement[]} */ ([...group.querySelectorAll('option')]).map(option => ({
      ...menuLook(lookOf?.(option)),
      label: option.textContent ?? '',
      picked: option.value === select.value,
      action: () => {
        if (select.value === option.value) return;
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
    })),
  ]);
  return more.length ? [...options, SEPARATOR, ...more] : options;
}

/** Whether something on a page has the keyboard: a menu that closed with it leaves it to the body. @param {Document} doc */
const focusedIn = doc => !!doc.activeElement && doc.activeElement !== doc.body;

/**
 * A dropdown's menu: the select's options (a section per optgroup), the chosen one ticked and in view. In a popover it
 * opens over it, and closes alone.
 * @param {HTMLSelectElement} select
 * @param {HTMLButtonElement} button
 */
function openDropdown(select, button) {
  if (button.classList.contains('open')) return closePopoverAt(button);
  const lookOf = looks.get(select);
  const under = stack.find(entry => entry.el.contains(button))?.el;
  const over = under && { nested: true, alone: true, onClose: () => { if (isOpen(under) && !focusedIn(button.ownerDocument)) button.focus(); } };
  const menu = showMenu(dropdownItems(select, extras.get(select)), button, { className: DROPDOWN_MENU, ...over });
  menu.style.minWidth = `${button.offsetWidth}px`;
  // Details wrap within the button's width; the menu would otherwise widen to fit each on one line.
  if (lookOf) menu.style.width = `${button.offsetWidth}px`;
  /** @type {HTMLElement | null} */
  const current = menu.querySelector('[aria-checked="true"]');
  current?.focus();
  current?.scrollIntoView({ block: 'nearest' });
}
