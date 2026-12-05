// @ts-check
// Discovered: the places Termilly found to open a terminal on (SSH hosts, WSL distros, containers, pods, serial ports).
// What they are, which are pinned, and what can be done with one: open a terminal on it (in the workspace you're in,
// another one, or a new one), go to its terminals, pin it. The Quick bar's Discovered button lists them
// (js/discoveredmenu.js).

import { state, on, PROFILE_SOURCES, REMOTE_SOURCES, isRemoteProfile, profileOf, GROUPS, EVENTS } from './store.js';
import { ICONS } from './ui.js';
import { newTab, focusTab, switchWorkspace } from './panes.js';
import { SEPARATOR } from './popups.js';
import { createWorkspace, freeName } from './workspaces.js';
import { environmentOf } from './environments.js';
import { updateSettings } from './preferences.js';
import { workspaceSwatch } from './workspacelist.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */

/** Where places come from, in the New terminal menu's order: [source, heading]. */
export const PLACE_KINDS = PROFILE_SOURCES.filter(([source]) => REMOTE_SOURCES.includes(source));
/** How many places opened lately are remembered (the phone's list shows them first, js/phonemanage.js). */
const RECENT_KEPT = 30;

/** A pin on the 16px grid (straight lines on .5, centred on 8.5), drawn at 16px. */
export const PIN_ICON = '<svg viewBox="0 0 16 16"><path d="M6 2.5h5M7 2.5v4l-2 3h7l-2-3v-4M8.5 9.5v4"/></svg>';
/** What the button and its list are called. */
export const DISCOVERED = 'Discovered';
/** A globe, Discovered's icon, on the same grid. */
export const DISCOVERED_ICON = '<svg viewBox="0 0 16 16"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M3 8.5h11M8.5 3c-1.6 1.6-2.4 3.4-2.4 5.5s.8 3.9 2.4 5.5c1.6-1.6 2.4-3.4 2.4-5.5S10.1 4.6 8.5 3"/></svg>';

/** @param {SessionProfile} a @param {SessionProfile} b */
const byName = (a, b) => a.name.localeCompare(b.name);
/** Every place found, by name. */
export const places = () => state.profiles.filter(isRemoteProfile).sort(byName);
const pins = () => new Set(state.settings.uiState.remotePinned ?? []);
/** @param {string} id */
export const isPinned = id => pins().has(id);
const used = () => state.settings.uiState.remoteRecent ?? {};

/** How many places were found, for the button's tooltip. */
export const discoveredCount = () => places().length;

/**
 * The open terminals on a place, in workspace order.
 * @param {string} id
 */
export const sessionsOf = id => state.workspaces.flatMap(ws => [...state.tabs.values()].filter(t => t.wsId === ws.id && t.profile === id && !t.exited));

/**
 * The environment a place is on (prod, staging), as a terminal on it would be.
 * @param {SessionProfile} p
 */
export const environmentOfPlace = p => environmentOf(/** @type {Tab} */ ({ profile: p.id, tags: p.tags ?? [] }));

// ---- Actions ----

/**
 * Opens a terminal on a place: in a workspace (the one you're in by default), or in a new workspace named after it.
 * @param {SessionProfile} p
 * @param {{ newWorkspace?: boolean, wsId?: string }} [options]
 */
export function openOn(p, { newWorkspace = false, wsId } = {}) {
  if (newWorkspace) return createWorkspace({ name: freeName(p.name), profile: p.id });
  if (wsId && wsId !== state.activeId) switchWorkspace(wsId);
  newTab({ profile: p.id, wsId: wsId ?? state.activeId });
}

/** Pins a place to the top of the list, or unpins it. @param {string} id */
export function togglePin(id) {
  const pinned = pins();
  pinned.has(id) ? pinned.delete(id) : pinned.add(id);
  updateSettings(GROUPS.uiState, { remotePinned: [...pinned] });
}

/**
 * Goes to the next open terminal on a place, after the focused one, round the workspaces.
 * @param {string} id
 */
function goToSession(id) {
  const open = sessionsOf(id);
  if (!open.length) return;
  const focused = state.workspaces.find(w => w.id === state.activeId)?.focusId;
  const at = open.findIndex(t => t.id === focused);
  focusTab(open[(at + 1) % open.length]);
}

/**
 * What a place's right-click offers: a workspace to open it in, a new one, its terminals, its pin.
 * @param {SessionProfile} p
 * @param {() => void} done after any of them (the list closes)
 * @returns {MenuEntry[]}
 */
export function placeMenu(p, done) {
  const open = sessionsOf(p.id);
  /** @param {() => unknown} act */
  const then = act => () => { done(); act(); };
  return [
    {
      label: 'Open in', icon: ICONS.workspaces, submenu: () => state.workspaces.map(w => ({
        label: w.name, icon: workspaceSwatch(w.color), picked: w.id === state.activeId, action: then(() => openOn(p, { wsId: w.id })),
      })),
    },
    { label: 'Open in a new workspace', icon: ICONS.plus, action: then(() => openOn(p, { newWorkspace: true })) },
    ...(open.length ? [{ label: open.length === 1 ? 'Go to its terminal' : `Go to its terminals (${open.length})`, icon: ICONS.terminal, action: then(() => goToSession(p.id)) }] : []),
    SEPARATOR,
    { label: isPinned(p.id) ? 'Unpin' : 'Pin to the top', icon: PIN_ICON, action: () => togglePin(p.id) },
  ];
}

// A terminal opened on a place (from Discovered, the New terminal menu, a Quick bar button or the API) is remembered as
// used lately, for the phone's list.
on(EVENTS.opened, tab => {
  if (!isRemoteProfile(profileOf(tab))) return;
  const last = Object.entries({ ...used(), [tab.profile]: Date.now() }).sort((a, b) => b[1] - a[1]).slice(0, RECENT_KEPT);
  updateSettings(GROUPS.uiState, { remoteRecent: Object.fromEntries(last) });
});
