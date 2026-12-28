// @ts-check
// Alt+arrows select what's on that side: a terminal (its prompt has the keys then), a panel, from the sidebar to the
// notification center, or past the main window's edge a window of its own, and past the last one round to the other end. Tab goes into a selected panel, to the control
// last used there.

import { mac } from './host.js';
import { state, activeWs, isAway, tabsOf } from './store.js';
import { focusTab, focusedTab, isCovered, restoreFocus, emptyPlace, TAB_HIDDEN } from './panes.js';
import { DIRECTION, nearestOn, windowOn, farWindow, edgeBox } from './focusrules.js';
import { flashPicked, flashPickedTab } from './arrived.js';
import { panelsShown, panelOf, selectPanel, enterPanel, noteUsed, usesKey } from './panelplaces.js';
import { inEachDocument, windowsOnScreen, focusWindow, focusMainWindow } from './windows.js';

/**
 * A place the focus can go to; focus says whether it took it.
 * @typedef {{ box: DOMRect, preferred?: boolean, focus: () => boolean }} Place
 */

/** @type {Readonly<Record<string, string>>} */
const ARROWS = Object.freeze({ ArrowLeft: DIRECTION.left, ArrowRight: DIRECTION.right, ArrowUp: DIRECTION.up, ArrowDown: DIRECTION.down });

/**
 * Which way a key moves the focus, or null: Alt+arrows. On macOS Option+Left/Right move a word (as in any text there),
 * so Cmd+Option+Left/Right move the focus; Option+Up/Down still do too.
 * @param {KeyboardEvent} e
 */
export function focusDirection(e) {
  if (!ARROWS[e.key] || !e.altKey || e.ctrlKey || e.shiftKey) return null;
  return !mac || e.metaKey || e.key === 'ArrowUp' || e.key === 'ArrowDown' ? ARROWS[e.key] : null;
}

/** @param {Tab} tab */
const paneOf = tab => /** @type {TabView} */ (tab.view).el;

/**
 * To a terminal. Always taken: it's the workspace's focused one from then on (focusTab opens one still waiting to), so
 * going on to another place would leave the wrong one in front.
 * @param {Tab} tab
 */
function goTo(tab) {
  focusTab(tab);
  flashPickedTab(tab);
  return true;
}

/**
 * Selects a panel, flashing it.
 * @param {HTMLElement} el
 */
function pickPanel(el) {
  const taken = selectPanel(el);
  if (taken) flashPicked(el);
  return taken;
}

/** The focus to what the workspace shows with no terminal on screen: the first one's place, when they're hidden or in other windows. */
function focusEmpty() {
  const ws = activeWs();
  if (ws && tabsOf(ws).length) /** @type {HTMLElement | null} */ (emptyPlace().querySelector('button'))?.focus();
  else restoreFocus();
  return emptyPlace().contains(document.activeElement);
}

/**
 * The terminals on screen; with none, what the workspace shows instead. None under a page that covers them.
 * @returns {Place[]}
 */
function workspacePlaces() {
  if (isCovered()) return [];
  const ws = activeWs();
  const shown = ws ? tabsOf(ws).filter(t => t.view && !isAway(t) && !paneOf(t).classList.contains(TAB_HIDDEN)) : [];
  if (!shown.length) return [{ box: emptyPlace().getBoundingClientRect(), focus: focusEmpty }];
  const last = focusedTab();
  return shown.map(t => ({ box: paneOf(t).getBoundingClientRect(), preferred: t === last, focus: () => goTo(t) }));
}

/**
 * Where the focus is now: the panel the key was pressed in, else the focused terminal.
 * @param {EventTarget | null} keysIn
 * @returns {{ panel: import('./panelplaces.js').PanelPlace | null, box: DOMRect }}
 */
function placeOf(keysIn) {
  const panel = panelOf(keysIn);
  const tab = focusedTab();
  const el = panel?.el ?? (tab?.view && !isAway(tab) ? paneOf(tab) : emptyPlace());
  return { panel, box: el.getBoundingClientRect() };
}

/**
 * The terminals and panels of the main window, without the one the focus is in.
 * @param {{ panel: import('./panelplaces.js').PanelPlace | null } | null} from null when it's in another window
 * @returns {Place[]}
 */
function mainPlaces(from) {
  const panels = panelsShown().filter(p => p !== from?.panel).map(({ el }) => ({ box: el.getBoundingClientRect(), focus: () => pickPanel(el) }));
  return [...workspacePlaces().filter(p => !from || from.panel || !p.preferred), ...panels];
}

/**
 * Selects the nearest place on that side, past one that doesn't take it. False when there's none.
 * @param {import('./focusrules.js').Box} box
 * @param {Place[]} places
 * @param {string} direction
 */
function pickNearest(box, places, direction) {
  for (let to = nearestOn(box, places, direction); to; to = nearestOn(box, places, direction)) {
    if (to.focus()) return true;
    const tried = to;
    places = places.filter(p => p !== tried);
  }
  return false;
}

/**
 * Selects the nearest terminal or panel on that side in the main window.
 * @param {string} direction
 * @param {EventTarget | null} keysIn where the key was pressed
 */
function moveInside(direction, keysIn) {
  const from = placeOf(keysIn);
  return pickNearest(from.box, mainPlaces(from), direction);
}

/** Into the main window from another: to the terminal last in use there, or what covers it. */
function enterMain() {
  focusMainWindow();
  const places = workspacePlaces();
  const to = places.find(p => p.preferred) ?? places[0];
  if (to) return void to.focus();
  // A page over the terminals (a team run's): selected, as from the panel beside it.
  restoreFocus();
  const page = panelOf(document.activeElement);
  if (page) pickPanel(page.el);
}

/**
 * To the nearest window on that side: a terminal's has the keys at its prompt, another is selected as a panel is. False
 * when there's none.
 * @param {string} direction
 * @param {Document} doc the window the key was pressed in
 */
function moveToWindow(direction, doc) {
  const windows = windowsOnScreen();
  const from = windows.find(w => w.doc === doc);
  const to = from && windowOn(from, windows, direction);
  if (!to) return false;
  if (!to.key || !to.el) enterMain();
  else enterWindow(to.key, to.el);
  return true;
}

/**
 * Into a window of its own.
 * @param {string} key
 * @param {HTMLElement} el what it shows
 */
function enterWindow(key, el) {
  const tab = [...state.tabs.values()].find(t => t.detached && t.view?.el === el);
  if (tab) goTo(tab);
  else {
    focusWindow(key);
    pickPanel(el);
  }
}

/**
 * Nothing further on that side: round to the far end, the other side of the windows. False when there's nowhere else.
 * @param {string} direction
 * @param {EventTarget | null} keysIn
 * @param {Document} doc the window the key was pressed in
 */
function comeRound(direction, keysIn, doc) {
  const windows = windowsOnScreen();
  const from = windows.find(w => w.doc === doc);
  if (!from) return false;
  const far = farWindow(from, windows, direction);
  if (far.key && far.el) {
    if (far === from) return false;
    enterWindow(far.key, far.el);
    return true;
  }
  const here = doc === document ? placeOf(keysIn) : null;
  if (!here) focusMainWindow();
  const bounds = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  return pickNearest(edgeBox(here?.box ?? bounds, bounds, direction), mainPlaces(here), direction);
}

/**
 * Moves the focus to the nearest terminal or panel on that side, past the last one to the window there, and past the
 * last window round to the other end. False when there's nowhere else to go.
 * @param {string} direction
 * @param {EventTarget | null} keysIn where the key was pressed
 */
export function moveFocus(direction, keysIn) {
  const doc = /** @type {Document} */ (/** @type {Node | null} */ (keysIn)?.ownerDocument ?? keysIn ?? document);
  return (doc === document && moveInside(direction, keysIn)) || moveToWindow(direction, doc) || comeRound(direction, keysIn, doc);
}

/**
 * Whether the key opens a drop-down list: Alt+Up and Alt+Down do, in any browser. Left and Right still leave it.
 * @param {HTMLElement} target
 * @param {string} direction
 */
const opensList = (target, direction) => target.matches('select') && (direction === DIRECTION.up || direction === DIRECTION.down);

/**
 * The panel an element is in, or what its window of its own shows; undefined in a menu or dialog over it.
 * @param {HTMLElement} target
 */
const placeAround = target => panelOf(target)?.el ?? windowsOnScreen().find(w => w.el?.contains(target))?.el;

/**
 * The keys of a panel or window, before its own (its lists take the arrows) and in its text boxes too. With nowhere else to
 * go the key is the panel's.
 * @param {KeyboardEvent} e
 */
function onKey(e) {
  const target = /** @type {HTMLElement} */ (e.target);
  if (e.isComposing || !target.matches) return;
  const direction = focusDirection(e);
  const taken = direction ? !!placeAround(target) && !opensList(target, direction) && !usesKey(e) && moveFocus(direction, target)
    : e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && enterPanel(target);
  if (!taken) return;
  e.preventDefault();
  e.stopPropagation();
}

/** @param {FocusEvent} e */
function onFocus(e) {
  const target = /** @type {HTMLElement} */ (e.target);
  const place = placeAround(target);
  if (place) noteUsed(place, target);
}

inEachDocument(doc => {
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('focusin', onFocus);
});
