// @ts-check
// What a workspace shows while all its terminals are away, in windows of their own or hidden (design C,
// research/mockups/detached-empty): its layout as outlines, each where its terminal goes back to. A click on one brings
// the terminal's window to the front, or shows a hidden one; its arrow puts it back.

import { state, on, tabTitle, EVENTS, NODE } from './store.js';
import { ICONS, tabBadgeHtml } from './ui.js';

/**
 * What the outlines need from the layout (js/panes.js).
 * @typedef {object} AwayParts
 * @property {(node: SplitNode, a: HTMLElement, b: HTMLElement) => HTMLElement} split two parts with a divider
 * @property {(tab: Tab) => void} toFront its window to the front
 * @property {(tab: Tab) => void} putBack into the layout again
 * @property {string} backLabel what putting a detached one back is called
 */

const WHERE = Object.freeze({ window: 'In its own window', hidden: 'Hidden' });
const TO_FRONT_LABEL = 'Bring its window to the front';
const SHOW_LABEL = 'Show';
/** The places drawn now, by terminal: a new name or badge goes straight into its own. @type {Map<string, WeakRef<HTMLElement>>} */
const places = new Map();

/** Its badge and name as they are now. @param {Tab} tab @param {HTMLElement} place */
function fill(tab, place) {
  const [go] = /** @type {HTMLElement[]} */ ([...place.children]);
  const [badge, name] = /** @type {HTMLElement[]} */ ([...go.children]);
  const html = tabBadgeHtml(tab);
  if (badge.dataset.html !== html) { badge.dataset.html = html; badge.innerHTML = html; }
  name.textContent = tabTitle(tab);
}

/**
 * One terminal's place: a button with its badge, name and where it is, and the arrow that puts it back.
 * @param {Tab} tab
 * @param {AwayParts} parts
 */
function placeOf(tab, parts) {
  const place = document.createElement('div'), go = document.createElement('button'), back = document.createElement('button');
  const [badge, name, where] = ['away-badge', 'away-name', 'away-where'].map(className => Object.assign(document.createElement('span'), { className }));
  const hidden = !!tab.setAside;
  place.className = 'away-place';
  go.className = 'away-go';
  go.title = hidden ? SHOW_LABEL : TO_FRONT_LABEL;
  go.addEventListener('click', () => (hidden ? parts.putBack : parts.toFront)(tab));
  where.textContent = hidden ? WHERE.hidden : WHERE.window;
  go.append(badge, name, where);
  back.className = 'pane-btn away-back';
  back.title = hidden ? SHOW_LABEL : parts.backLabel;
  back.setAttribute('aria-label', back.title);
  back.innerHTML = ICONS.attach;
  back.addEventListener('click', () => parts.putBack(tab));
  place.append(go, back);
  fill(tab, place);
  places.set(tab.id, new WeakRef(place));
  return place;
}

/**
 * An outline with the terminals that go back there: one, or a tab group's.
 * @param {string[]} ids
 * @param {AwayParts} parts
 */
function outline(ids, parts) {
  const tabs = ids.map(id => state.tabs.get(id)).filter(tab => !!tab);
  if (!tabs.length) return null;
  const el = document.createElement('div');
  el.className = tabs.length > 1 ? 'away-slot several' : 'away-slot';
  el.append(...tabs.map(tab => placeOf(tab, parts)));
  return el;
}

/**
 * A layout as outlines, its dividers where they are; null for a part with no terminal in it.
 * @param {LayoutNode} node
 * @param {AwayParts} parts
 * @returns {HTMLElement | null}
 */
export function awayLayout(node, parts) {
  if (node.kind === NODE.leaf) return outline([node.tabId], parts);
  if (node.kind === NODE.tabs) return outline(node.items.map(item => item.tabId), parts);
  if (node.kind === NODE.preview) return null;
  const a = awayLayout(node.a, parts), b = awayLayout(node.b, parts);
  return a && b ? parts.split(node, a, b) : a ?? b;
}

on(EVENTS.tab, (/** @type {Tab} */ tab) => {
  const place = places.get(tab.id)?.deref();
  if (place?.isConnected) fill(tab, place); else places.delete(tab.id);
});
// Settings can change what the badges show.
on(EVENTS.settings, () => {
  for (const [id, ref] of places) {
    const tab = state.tabs.get(id), place = ref.deref();
    if (tab && place?.isConnected) fill(tab, place); else places.delete(id);
  }
});
