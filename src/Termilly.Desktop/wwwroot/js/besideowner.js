// @ts-check
// Whose widgets stand round a chat in Focus and Agentic: a terminal another one started shows those of the terminal its
// family started from. They are the very same elements, moved into its pane as they are, so going from one to the other
// draws nothing again.

import { tabsOf, wsById } from './store.js';
import { isCompact } from './compact.js';
import { focusTab } from './panes.js';
import { familyOf, shownInFocus } from './focusviewrules.js';

/** Whether a terminal is a chat with something in it, so there are widgets to share. @param {Tab} tab */
const isChat = tab => !!tab.view && !!tab.compact?.el && !!tab.compact.lines.length && isCompact(tab);

/** The terminal whose widgets a chat shows: the one its family started from, else its own. @param {Workspace} ws @param {Tab} tab */
export function besideOwner(ws, tab) {
  const [lead] = familyOf(tabsOf(ws), tab.id);
  return lead && lead !== tab && isChat(lead) ? lead : tab;
}

/** Does something in a terminal's chat, once that's the one shown: its widgets can stand beside a terminal it started. @param {Tab} tab @param {() => void} act */
export function inItsChat(tab, act) {
  const ws = wsById(tab.wsId);
  if (!ws || shownInFocus(tabsOf(ws), ws.focusId) === tab) return act();
  focusTab(tab);
  requestAnimationFrame(act);
}

/**
 * Moves an element with all it holds. Where the browser can, its scroll, focus and animations go on; elsewhere its
 * scrolled lists are scrolled back.
 * @param {HTMLElement} parent
 * @param {HTMLElement} el
 * @param {Element | null} [before] none: last
 */
export function moveTo(parent, el, before = null) {
  const into = /** @type {HTMLElement & { moveBefore?: (el: Element, before: Element | null) => void }} */ (parent);
  // Only within one document, and only what is on the page, can move without leaving it.
  if (into.moveBefore && el.isConnected && into.isConnected && el.ownerDocument === into.ownerDocument) return into.moveBefore(el, before);
  const scrolled = el.isConnected ? [el, ...el.querySelectorAll('*')].filter(one => one.scrollTop || one.scrollLeft).map(one => ({ one, top: one.scrollTop, left: one.scrollLeft })) : [];
  parent.insertBefore(el, before);
  for (const { one, top, left } of scrolled) one.scrollTo({ top, left, behavior: 'instant' });
}

/** Widgets and the pane they stand in now. @typedef {{ pane: object | null }} Standing */

/**
 * Keeps which widgets stand in each pane, one set in one: another set there is taken off.
 * @template {Standing} T
 * @param {(widgets: T) => void} takeOff
 */
export function standings(takeOff) {
  /** @type {WeakMap<object, T>} */
  const inPane = new WeakMap();
  /** Notes that they stand in a pane; false when they did already. @param {T} widgets @param {object} pane */
  return (widgets, pane) => {
    if (widgets.pane === pane) return false;
    const there = inPane.get(pane);
    if (there && there !== widgets && there.pane === pane) {
      takeOff(there);
      there.pane = null;
    }
    // The pane they leave keeps nothing of them: it can outlive their chat.
    if (widgets.pane && inPane.get(widgets.pane) === widgets) inPane.delete(widgets.pane);
    widgets.pane = pane;
    inPane.set(pane, widgets);
    return true;
  };
}
