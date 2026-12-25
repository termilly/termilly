// @ts-check
// Alt+arrows: the focus goes to the terminal or panel on that side, from the sidebar to the notification center.

import { mac } from './host.js';
import { activeWs, isAway, tabsOf } from './store.js';
import { focusTab, focusedTab, isCovered, restoreFocus, emptyPlace, TAB_HIDDEN } from './panes.js';
import { DIRECTION, nearestOn } from './focusrules.js';
import { panelsShown, panelOf, focusPanel } from './panelplaces.js';

/**
 * A place the focus can go to.
 * @typedef {{ box: DOMRect, preferred?: boolean, focus: () => void }} Place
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

/** The focus to what the workspace shows with no terminal on screen: Show them, when they're hidden or in other windows. */
function focusEmpty() {
  const ws = activeWs();
  if (ws && tabsOf(ws).length) /** @type {HTMLElement | null} */ (emptyPlace().querySelector('button'))?.focus();
  else restoreFocus();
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
  return shown.map(t => ({ box: paneOf(t).getBoundingClientRect(), preferred: t === last, focus: () => focusTab(t) }));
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
 * Moves the focus to the nearest terminal or panel on that side. False when there's none.
 * @param {string} direction
 * @param {EventTarget | null} keysIn where the key was pressed
 */
export function moveFocus(direction, keysIn) {
  const from = placeOf(keysIn);
  const doc = /** @type {Node | null} */ (keysIn)?.ownerDocument ?? keysIn;
  // From a window of its own the keys go between the main window's terminals only, as its panels aren't beside it.
  const panels = doc === document ? panelsShown().filter(p => p !== from.panel) : [];
  const terminals = workspacePlaces().filter(p => from.panel || !p.preferred);
  const to = nearestOn(from.box, [...terminals, ...panels.map(p => ({ box: p.el.getBoundingClientRect(), focus: () => focusPanel(p) }))], direction);
  to?.focus();
  return !!to;
}

// Pressed in a panel, before the panel's own keys (its lists take the arrows) and in its text boxes too. With nothing on
// that side the key is the panel's.
document.addEventListener('keydown', e => {
  const direction = e.isComposing ? null : focusDirection(e);
  // Alt+Down opens a drop-down list.
  if (!direction || !panelOf(e.target) || e.target instanceof HTMLSelectElement) return;
  if (!moveFocus(direction, e.target)) return;
  e.preventDefault();
  e.stopPropagation();
}, true);
