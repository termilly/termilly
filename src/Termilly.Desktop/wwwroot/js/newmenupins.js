// @ts-check
// The + menu's pins (js/newmenu.js): a pinned row stands right under the find box, in the order pinned, in place of where
// it usually is (a host stays among the others in its submenu too). A pin counts for every workspace, and shows while the menu has its row.

import { state, persist } from './store.js';
import { escapeHtml, ICONS } from './ui.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/**
 * A row: a profile, or another entry (make, with its icon). detail: shown after its name; submenu: the entries
 * beside it.
 * @typedef {{ name: string, profile?: SessionProfile, detail?: string, make?: string, icon?: string, submenu?: () => MenuEntry[] }} Row
 * @typedef {{ label: string, rows: Row[] }} Group rows under a heading, or under a line when it has no label
 */

const LABEL = Object.freeze({ group: 'Pinned', pin: 'Pin to the top (Alt+P)', unpin: 'Unpin (Alt+P)' });
/** What a pin is of, before its id: a profile may be called as an entry is. */
const OF = Object.freeze({ profile: 'profile:', entry: 'new:' });

/** What a row is: what its pin is saved as, and how it's found again in a list drawn anew. @param {Row} row */
export const rowId = ({ profile, make }) => (profile ? `${OF.profile}${profile.id}` : `${OF.entry}${make}`);

/** @param {Row} row */
const isPinned = row => state.newMenuPins.includes(rowId(row));

/** Pins a row, or takes it off again. @param {Row} row */
export function togglePin(row) {
  const pin = rowId(row);
  state.newMenuPins = isPinned(row) ? state.newMenuPins.filter(id => id !== pin) : [...state.newMenuPins, pin];
  persist();
}

/** The pin at a row's end, by its data-new-pin. @param {Row} row */
export function pinHtml(row) {
  const on = isPinned(row), title = escapeHtml(on ? LABEL.unpin : LABEL.pin);
  return `<button class="menu-pin${on ? ' on' : ''}" data-new-pin tabindex="-1" title="${title}" aria-label="${title}">${ICONS.pin}</button>`;
}

/**
 * The menu's groups with the pinned rows first, in a group of their own.
 * @param {Group[]} groups
 * @param {Row[]} others rows that can be pinned but are elsewhere in the menu: hosts, found by typing
 * @returns {Group[]}
 */
export function withPinned(groups, others) {
  const all = [...groups.flatMap(g => g.rows), ...others];
  const pinned = state.newMenuPins.map(pin => all.find(row => rowId(row) === pin)).filter(row => !!row);
  if (!pinned.length) return groups;
  return [{ label: LABEL.group, rows: pinned }, ...groups.map(g => ({ ...g, rows: g.rows.filter(row => !isPinned(row)) }))];
}
