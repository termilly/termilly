// @ts-check
// The user's own groups in the sidebar, kept and changed (rules: js/owngrouprules.js). They're saved with the sidebar,
// and shown, folded and ordered as the other groups under the list are (js/sidebargrouprules.js).

import { state, persist, emit, newId, EVENTS } from './store.js';
import { cleanedOwn, withItem, hasRoom, editedByHand, OWN_PREFIX } from './owngrouprules.js';
import { cleanedGroups, withShown } from './sidebargrouprules.js';

/** @typedef {import('./owngrouprules.js').OwnGroup} OwnGroup */
/** @typedef {import('./owngrouprules.js').OwnItem} OwnItem */
/** @typedef {import('./owngrouprules.js').OwnContent} OwnContent */

const ITEM_ID = 'item';

/** What was last read of the saved list, so it's cleaned once and not at each draw. @type {{ from: unknown, groups: OwnGroup[] }} */
let read = { from: undefined, groups: [] };

/** The user's groups. @returns {OwnGroup[]} */
export function ownGroups() {
  const from = state.sidebar.own;
  if (read.from !== from) read = { from, groups: cleanedOwn(from) };
  return read.groups;
}

/** @param {string | null | undefined} id */
export const ownGroup = id => ownGroups().find(g => g.id === id) ?? null;

/** Every group under the list as it's set, the user's own among them. */
export const sidebarGroups = () => cleanedGroups(state.sidebar.groups, ownGroups().map(g => g.id));

/** @param {OwnGroup[]} next */
function keep(next) {
  read = { from: next, groups: next };
  state.sidebar.own = next;
  persist();
  emit(EVENTS.sidebar);
}

/** @param {OwnGroup} group */
const keepGroup = group => keep(ownGroups().map(g => (g.id === group.id ? group : g)));

/**
 * A new group, shown under the list.
 * @param {{ name: string, tell: string, asks: boolean, byHand?: boolean }} set
 */
export function addOwnGroup(set) {
  const id = newId(OWN_PREFIX);
  const next = [...ownGroups(), { ...set, id, items: [] }];
  state.sidebar.groups = withShown(cleanedGroups(state.sidebar.groups, next.map(g => g.id)), id);
  keep(next);
  return id;
}

/** @param {string} id @param {Partial<Pick<OwnGroup, 'name' | 'tell' | 'asks' | 'byHand'>>} change */
export function changeOwnGroup(id, change) {
  const group = ownGroup(id);
  if (group) keepGroup({ ...group, ...change });
}

/** @param {string} id */
export const deleteOwnGroup = id => keep(ownGroups().filter(g => g.id !== id));

/**
 * Adds an item to a group, or updates the one with the same first link.
 * @param {OwnGroup} group
 * @param {OwnContent} given
 * @param {boolean} fresh marked as new until the user looks at it
 */
export function addOwnItem(group, given, fresh) {
  const put = withItem(group, given, { id: newId(ITEM_ID), at: Date.now(), fresh });
  keepGroup(put.group);
  return put;
}

/** The group an item is in, and the item. @param {string} id */
export function ownItem(id) {
  for (const group of ownGroups()) {
    const item = group.items.find(i => i.id === id);
    if (item) return { group, item };
  }
  return null;
}

/** @param {string} id @param {Partial<OwnItem>} change */
export function changeOwnItem(id, change) {
  const at = ownItem(id);
  if (at) keepGroup({ ...at.group, items: at.group.items.map(i => (i.id === id ? { ...i, ...change } : i)) });
}

/** An item's text as it's typed: kept without drawing the list again at each key. @param {string} id @param {string} text */
export function typeOwnText(id, text) {
  const at = ownItem(id);
  if (!at || !editedByHand(at.group)) return;
  // In place: a copy of every group at each key would be work for nothing.
  Object.assign(at.item, { text, edited: true });
  state.sidebar.own = read.from = read.groups;
  persist();
}

/** @param {string} id */
export function removeOwnItem(id) {
  const at = ownItem(id);
  if (at) keepGroup({ ...at.group, items: at.group.items.filter(i => i.id !== id) });
}

/** Whether an item can be moved to a group by hand. @param {OwnGroup} to @param {OwnItem} item */
export const canMoveTo = (to, item) => editedByHand(to) && hasRoom(to, item);

/** Moves an item to the top of another group, unless that takes none. @param {string} id @param {string} groupId */
export function moveOwnItem(id, groupId) {
  const at = ownItem(id), to = ownGroup(groupId);
  if (!at || !to || at.group === to || !canMoveTo(to, at.item)) return;
  keep(ownGroups().map(g => (g === at.group ? { ...g, items: g.items.filter(i => i !== at.item) } : g === to ? { ...g, items: [at.item, ...g.items] } : g)));
}
