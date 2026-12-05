// @ts-check
// Discovered: the places Termilly found to open a terminal on (SSH hosts, WSL distros, containers, pods, serial ports),
// as a menu from the Quick bar's button (js/quickbar.js). Pinned and recently used ones come first, then every place by
// where it comes from. A click opens a terminal on it in the workspace you're in, so a project's remote terminals stay
// in its workspace; its right-click opens it in another workspace, goes to its terminals, or pins it.

import { state, on, PROFILE_SOURCES, REMOTE_SOURCES, isRemoteProfile, profileOf, GROUPS, EVENTS } from './store.js';
import { badgeHtml, escapeHtml, ICONS } from './ui.js';
import { newTab, focusTab, switchWorkspace } from './panes.js';
import { SEPARATOR } from './popups.js';
import { createWorkspace, freeName } from './workspaces.js';
import { environmentOf } from './environments.js';
import { updateSettings } from './preferences.js';
import { workspaceSwatch } from './workspacelist.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./popups.js').MenuItem} MenuItem */

/** Where places come from, in the New terminal menu's order. */
const SOURCES = PROFILE_SOURCES.filter(([source]) => REMOTE_SOURCES.includes(source));
const RECENT_SHOWN = 6;
const RECENT_KEPT = 30;

/** A pin on the 16px grid (straight lines on .5, centred on 8.5), drawn at 16px. */
const PIN = '<svg viewBox="0 0 16 16"><path d="M6 2.5h5M7 2.5v4l-2 3h7l-2-3v-4M8.5 9.5v4"/></svg>';
/** A globe, Discovered's icon, on the same grid. */
export const DISCOVERED_ICON = '<svg viewBox="0 0 16 16"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M3 8.5h11M8.5 3c-1.6 1.6-2.4 3.4-2.4 5.5s.8 3.9 2.4 5.5c1.6-1.6 2.4-3.4 2.4-5.5S10.1 4.6 8.5 3"/></svg>';

const places = () => state.profiles.filter(isRemoteProfile);
const pins = () => new Set(state.settings.uiState.remotePinned ?? []);
const used = () => state.settings.uiState.remoteRecent ?? {};
/**
 * The open terminals on a place, in workspace order.
 * @param {string} id
 */
const sessionsOf = id => state.workspaces.flatMap(ws => [...state.tabs.values()].filter(t => t.wsId === ws.id && t.profile === id && !t.exited));
/**
 * The environment a place is on (prod, staging), as a terminal on it would be.
 * @param {SessionProfile} p
 */
const environmentOfPlace = p => environmentOf(/** @type {Tab} */ ({ profile: p.id, tags: p.tags ?? [] }));
/**
 * @param {SessionProfile} a
 * @param {SessionProfile} b
 */
const byName = (a, b) => a.name.localeCompare(b.name);

/** How many places were found, for the button's tooltip. */
export const discoveredCount = () => places().length;

/**
 * The menu's first part: pinned, the recently used, then any other with a terminal open, each by name, so opening a
 * place doesn't move the row under the mouse.
 */
function shortList() {
  const pinned = pins();
  const last = used();
  const all = places();
  const first = all.filter(p => pinned.has(p.id)).sort(byName);
  const recent = all.filter(p => !pinned.has(p.id) && last[p.id]).sort((a, b) => last[b.id] - last[a.id]).slice(0, RECENT_SHOWN).sort(byName);
  const open = all.filter(p => !pinned.has(p.id) && !recent.includes(p) && sessionsOf(p.id).length).sort(byName);
  return [...first, ...recent, ...open];
}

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

/** @param {string} id */
function togglePin(id) {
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

// ---- The menu ----

/**
 * What a place's right-click offers: another workspace to open it in, a new one, its terminals, its pin.
 * @param {SessionProfile} p
 * @returns {MenuEntry[]}
 */
function placeMore(p) {
  const open = sessionsOf(p.id);
  return [
    {
      label: 'Open in', icon: ICONS.workspaces, submenu: () => state.workspaces.map(w => ({
        label: w.name, icon: workspaceSwatch(w.color), picked: w.id === state.activeId, action: () => openOn(p, { wsId: w.id }),
      })),
    },
    { label: 'Open in a new workspace', icon: ICONS.plus, action: () => openOn(p, { newWorkspace: true }) },
    ...(open.length ? [{ label: open.length === 1 ? 'Go to its terminal' : `Go to its terminals (${open.length})`, icon: ICONS.terminal, action: () => goToSession(p.id) }] : []),
    SEPARATOR,
    { label: pins().has(p.id) ? 'Unpin' : 'Pin to the top', icon: PIN, action: () => togglePin(p.id) },
  ];
}

/**
 * A place's row: a click opens a terminal on it here; its environment and open terminals are its hint.
 * @param {SessionProfile} p
 * @returns {MenuItem}
 */
function placeItem(p) {
  const env = environmentOfPlace(p);
  const open = sessionsOf(p.id).length;
  return {
    label: p.name, icon: badgeHtml(p), title: `${p.description ? `${p.description}\n` : ''}Click to open a terminal on it here. Right-click for more`,
    hint: [env ? `<span class="rm-env" style="--env:${env.color}">${escapeHtml(env.label.toLowerCase())}</span>` : '', open ? `<span class="menu-current">${open} open</span>` : ''].join(''),
    action: () => openOn(p), more: () => placeMore(p),
  };
}

/** Every place, a submenu for each kind (SSH hosts, WSL, Containers…). @returns {MenuEntry[]} */
const bySource = () => SOURCES
  .map(([source, label]) => /** @type {[string, SessionProfile[]]} */ ([label, places().filter(p => p.source === source).sort(byName)]))
  .filter(([, group]) => group.length)
  .map(([label, group]) => ({ label, hint: String(group.length), submenu: () => group.map(placeItem) }));

/**
 * Discovered's menu: the short list, every place by kind, then what's added after (Add a computer, js/quickbar.js).
 * @param {MenuEntry[]} [after]
 * @returns {MenuEntry[]}
 */
export function discoveredItems(after = []) {
  const short = shortList();
  const kinds = bySource();
  /** @type {MenuEntry[]} */
  const line = [SEPARATOR];
  return [
    ...short.map(placeItem),
    ...(short.length && kinds.length ? line : []),
    ...kinds,
    ...(!kinds.length ? [{ label: 'Nothing found yet', disabled: true }] : []),
    ...(after.length ? [...line, ...after] : []),
  ];
}

// A terminal opened on a place (from here, the New terminal menu, a Quick bar button or the API) makes it recently used.
on(EVENTS.opened, tab => {
  if (!isRemoteProfile(profileOf(tab))) return;
  const last = Object.entries({ ...used(), [tab.profile]: Date.now() }).sort((a, b) => b[1] - a[1]).slice(0, RECENT_KEPT);
  updateSettings(GROUPS.uiState, { remoteRecent: Object.fromEntries(last) });
});
