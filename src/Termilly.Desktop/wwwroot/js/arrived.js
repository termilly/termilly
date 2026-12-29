// @ts-check
// Going to a terminal from news that it needs the user (a desktop notification, the inbox, Minimal's "needs you"):
// its pane flashes once, so the eye finds it in a busy layout, and what the news is about is scrolled to. A terminal's row in the sidebar does it too, and what
// Alt+arrows go to, when the setting is on.

import { focusTab } from './panes.js';
import { state, wsById, emit, EVENTS } from './store.js';
import { isFocusView } from './workspaceview.js';

/** The flash laid over the pane (panes.css). */
const ARRIVED_CLASS = 'pane-arrived';
/** How long the flash stays: a little over its animation. */
const ARRIVED_MS = 300;
/** Each lit pane's timer, so a second go starts a fresh flash rather than having the old timer cut it short. */
const arrivedTimers = new WeakMap();

/**
 * Focuses the terminal, flashes its pane and shows what its news is about (js/newsplace.js).
 * @param {Tab} tab
 * @param {import('./newsplace.js').NewsAbout} [about]
 */
export function arriveAt(tab, about = {}) {
  focusTab(tab);
  flashPane(tab);
  emit(EVENTS.arrived, { tab, about });
}

/**
 * Flashes the pane of a terminal just picked in the sidebar or with Alt+arrows (Settings, "Flash on sidebar click").
 * Not in Focus: the one terminal it shows is the one picked, so there's nothing to find.
 * @param {Tab | undefined} tab
 */
export function flashPickedTab(tab) {
  if (!tab || (!tab.detached && isFocusView(wsById(tab.wsId)))) return;
  flashPicked(tab.view?.el);
}

/**
 * The same for what was picked from the keyboard (js/panelfocus.js): a panel.
 * @param {HTMLElement | undefined} el
 */
export function flashPicked(el) {
  if (el && state.settings.interface.sidebarFlash) flash(el);
}

/** @param {Tab} tab */
function flashPane(tab) {
  const el = tab.view?.el;
  if (el) flash(el);
}

/**
 * Flashes an element, as a pane does when a notification takes the user to it (the notification center's button when
 * something comes in while it's closed, js/inboxalert.js, pulses for longer: a button is too small for one blink). The
 * element has its animation in panes.css; `ms` is a little over it.
 * @param {HTMLElement} el
 * @param {number} [ms]
 */
export function flash(el, ms = ARRIVED_MS) {
  // Its own element, not a pseudo-element: the pane's ::before is the broadcast stripe and its ::after Minimal's edge.
  el.querySelector(`:scope > .${ARRIVED_CLASS}`)?.remove();
  clearTimeout(arrivedTimers.get(el));
  const glow = document.createElement('div');
  glow.className = ARRIVED_CLASS;
  el.append(glow);
  arrivedTimers.set(el, setTimeout(() => glow.remove(), ms));
}
