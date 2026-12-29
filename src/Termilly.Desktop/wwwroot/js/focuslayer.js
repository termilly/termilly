// @ts-check
// Focus: a workspace shows one terminal at a time, with the agent it started from and all that agent started in a strip
// over it. Its terminals lie on top of each other at one size, as a tab group's do, so going to another never resizes
// one; the workspace's own layout (ws.root) stays as it was, for Tiles.

import { state, on, emit, tabsOf, wsById, isAway, tabTitle, activityOf, EVENTS, ACTIVITY } from './store.js';
import { escapeHtml, tabBadgeHtml, activityHtml, ICONS } from './ui.js';
import { patchHtml } from './patchdom.js';
import { scheduleFit } from './terminals.js';
import { TAB_HIDDEN, TAB_LIST } from './workspacelayer.js';
import { isFocusView, isAgenticView } from './workspaceview.js';
import { draftMarkHtml } from './draftmark.js';
import { familyOf, familyInFront, shownInFocus } from './focusviewrules.js';

/** A terminal's button in the strip: its id. */
export const FOCUS_TAB = 'data-focus-tab';

/** Each workspace's strip, while it's drawn in Focus. @type {WeakMap<Workspace, HTMLElement>} */
const strips = new WeakMap();
/** Each workspace's element, while it's drawn in Focus, and its width as last measured. @type {WeakMap<Workspace, { el: HTMLElement, width: number }>} */
const rooms = new WeakMap();

/** A workspace's element in Focus and its width; null until it has one. @param {Workspace} ws */
export const focusRoom = ws => rooms.get(ws) ?? null;

/** Notes a workspace's width as it changes, so nothing has to measure it. @param {Workspace} ws @param {HTMLElement} el */
function followWidth(ws, el) {
  // Drawn anew, it's as wide as it was.
  const room = { el, width: rooms.get(ws)?.width ?? 0 };
  rooms.set(ws, room);
  new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    // Taken off the page (drawn anew, or its workspace closed) it has none.
    if (!width || rooms.get(ws) !== room || room.width === width) return;
    room.width = width;
    emit(EVENTS.focusShown, ws);
  }).observe(el);
}

/** @param {Tab} tab @param {boolean} shown */
function stripTabHtml(tab, shown) {
  const activity = activityOf(tab), needs = activity?.kind === ACTIVITY.needs;
  return `<button class="focus-tab${shown ? ' active' : ''}${needs ? ' needs' : ''}" role="tab" aria-selected="${shown}" ${FOCUS_TAB}="${escapeHtml(tab.id)}" title="${escapeHtml(tabTitle(tab))}">`
    + `${tabBadgeHtml(tab)}<span class="focus-name">${escapeHtml(tabTitle(tab))}</span>${draftMarkHtml(tab)}${tab.attention ? '<span class="attn"></span>' : ''}${activityHtml(activity)}</button>`;
}

/**
 * In Agentic its agents are in the sidebar: over one of them, the way back to the chat and whose terminal this is.
 * @param {Tab[]} tabs @param {Tab | null} shown
 */
function backHtml(tabs, shown) {
  const chat = familyInFront(tabs, shown?.id)?.tab;
  if (!shown || !chat || chat === shown) return '';
  return `<button class="btn small focus-back" ${FOCUS_TAB}="${escapeHtml(chat.id)}">${ICONS.back}Back to the chat</button>${stripTabHtml(shown, true)}`;
}

/**
 * The strip as its terminals are now; none while the one shown started nothing and nobody started it.
 * @param {Workspace} ws
 */
function drawStrip(ws) {
  const strip = strips.get(ws);
  if (!strip) return;
  const tabs = tabsOf(ws), shown = shownInFocus(tabs, ws.focusId);
  const was = strip.hidden;
  const html = isAgenticView(ws) ? backHtml(tabs, shown) : familyOf(tabs, shown?.id).map(tab => stripTabHtml(tab, tab === shown)).join('');
  strip.hidden = !html;
  patchHtml(strip, html);
  // The strip takes its height from the terminal, or gives it back.
  if (was !== strip.hidden) scheduleFit();
}

/**
 * A workspace drawn in Focus; null when none of its terminals is in the layout now (all hidden or in windows of their own).
 * @param {Workspace} ws
 * @returns {HTMLElement | null}
 */
export function focusLayer(ws) {
  const here = tabsOf(ws).filter(tab => tab.view && !isAway(tab));
  if (!here.length) return null;
  const el = document.createElement('div'), strip = document.createElement('div'), body = document.createElement('div');
  el.className = 'focus-view';
  strip.className = 'focus-strip';
  strip.setAttribute('role', TAB_LIST);
  strip.hidden = true;
  // A click on it leaves the keyboard to the terminal it goes to.
  strip.addEventListener('mousedown', e => e.preventDefault());
  strip.addEventListener('wheel', e => { if (!e.deltaX) strip.scrollLeft += e.deltaY; }, { passive: true });
  body.className = 'focus-body';
  body.append(...here.map(tab => /** @type {TabView} */ (tab.view).el));
  el.append(strip, body);
  strips.set(ws, strip);
  followWidth(ws, el);
  showInFocus(ws);
  return el;
}

/**
 * Shows the workspace's focused terminal, in place, and marks it in the strip.
 * @param {Workspace} ws
 */
export function showInFocus(ws) {
  const tabs = tabsOf(ws), shown = shownInFocus(tabs, ws.focusId);
  for (const tab of tabs) if (!isAway(tab)) tab.view?.el.classList.toggle(TAB_HIDDEN, tab !== shown);
  drawStrip(ws);
  strips.get(ws)?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  emit(EVENTS.focusShown, ws);
}

for (const event of [EVENTS.tab, EVENTS.draft]) on(event, (/** @type {Tab} */ tab) => {
  const ws = wsById(tab.wsId);
  if (ws && isFocusView(ws)) drawStrip(ws);
});
// Settings can change what the badges and the activity show.
on(EVENTS.settings, () => { for (const ws of state.workspaces) if (isFocusView(ws)) drawStrip(ws); });
