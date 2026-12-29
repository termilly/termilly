// @ts-check
// The search window's groups (research/mockups/search-with-menu, A): a heading over each that folds it, its first results
// and a button for more, the menu that picks what they're by, and, while the window is joined to the logo's tiles
// (css/searchgroups.css), the list of them under the tiles, where a click shows only one.

import { state } from './store.js';
import { setSetting } from './preferences.js';
import { SETTING_VALUES } from './constants.js';
import { showMenu } from './popups.js';
import { escapeHtml, cssColor, ICONS } from './ui.js';
import { byId, targetOf, TITLEBAR_ID } from './dom.js';
import { searchesInBar } from './searchfield.js';

/** @typedef {import('./searchgrouprules.js').Group} Group */

const { searchGroups, toolbarForm } = SETTING_VALUES;
const SETTING = 'interface.searchGroups';
/** What a group is picked by, folded by and asked for more by. */
const ONLY = 'data-only-group';
const FOLD = 'data-fold-group';
const MORE = 'data-more-group';
export const BY_BUTTON = 'data-groups-by';
/** What stands for all of them in the list under the tiles. */
const ALL = 'all';
/** A group's results at first, and how many more a click brings. One result more than the first isn't worth a button. */
const FIRST = 4;
const STEP = 40;
/** The narrowest window with room for the results beside the tiles, as css/searchgroups.css has it. */
const JOINED = '(min-width: 1001px)';

const CHOICES = [[searchGroups.workspace, 'Workspace'], [searchGroups.status, 'Status'], [searchGroups.agent, 'Agent or shell'], [searchGroups.day, 'Day'], [searchGroups.none, 'None']];

/** The list under the tiles. */
export const SEARCH_SIDE = '.search-side';
const side = Object.assign(document.createElement('div'), { className: SEARCH_SIDE.slice(1) });
byId(TITLEBAR_ID).append(side);

/** The one group shown; null for all. @type {string | null} */
let only = null;
/** @type {Set<string>} */
const folded = new Set();
/** How many results a group lists since more were asked for. @type {Map<string, number>} */
const asked = new Map();
/** How many each group listed last. @type {Map<string, number>} */
const listed = new Map();

/** As a search opens, or what it lists is by something else: all groups, unfolded, with their first results. */
export function resetGroups() {
  only = null;
  folded.clear();
  asked.clear();
}

/** Whether the open search and the logo's tiles are one window. */
export const joinedToTiles = () => searchesInBar() && document.body.dataset.toolbarForm === toolbarForm.tiles && matchMedia(JOINED).matches;

export const groupedBy = () => state.settings.interface.searchGroups ?? searchGroups.default;

/** The one group to show; null for all, as wherever the list that picks one isn't there. */
const onlyShown = () => (joinedToTiles() ? only : null);

/** @param {Group[]} groups */
export const groupsShown = groups => { const one = onlyShown(); return one === null ? groups : groups.filter(g => g.key === one); };

/**
 * The results of a group that are listed.
 * @param {Group} group
 * @param {{ first?: number, keeps?: (r: import('./searchresults.js').PaletteResult) => boolean }} [how] first: how many at first, the
 *   group's few unless said; keeps: the row picked, listed however far newer ones pushed it
 */
export function rowsShown(group, { first = onlyShown() === null && group.title ? FIRST : STEP, keeps } = {}) {
  if (folded.has(group.key) && onlyShown() === null) return [];
  const most = Math.max(first, asked.get(group.key) ?? 0, keeps ? group.rows.findIndex(keeps) + 1 : 0);
  const rows = group.rows.length <= most + 1 ? group.rows : group.rows.slice(0, most);
  listed.set(group.key, rows.length);
  return rows;
}

/** @param {{ color?: string }} group */
const dotHtml = ({ color }) => (color ? `<span class="ws-dot" style="background:${cssColor(color)}"></span>` : '');

/** @param {Group} group */
export function headHtml(group) {
  if (!group.title) return '';
  return `<button class="res-head" ${FOLD}="${escapeHtml(group.key)}" aria-expanded="${!folded.has(group.key) || onlyShown() !== null}"><span class="res-fold">${ICONS.chevronDown}</span>${dotHtml(group)}`
    + `<span class="res-head-name">${escapeHtml(group.title)}</span>${group.current ? '<span class="res-current">current</span>' : ''}<span class="res-count">${group.open ? `${group.open} open, ` : ''}${group.count}</span></button>`;
}

/** The button for more of a group's results, while some are left. @param {Group} group @param {number} shown */
export function moreHtml(group, shown) {
  const left = group.rows.length - shown;
  return left && (!folded.has(group.key) || onlyShown() !== null) ? `<button class="res-show-more" ${MORE}="${escapeHtml(group.key)}">Show ${Math.min(left, STEP)} more</button>` : '';
}

/** The button that picks what they're by. */
export const byButtonHtml = () => `<button class="fchip res-by" ${BY_BUTTON} aria-haspopup="menu">${groupedBy() === searchGroups.none ? 'No categories' : `By ${nameOf(groupedBy()).toLowerCase()}`}${ICONS.chevronDown}</button>`;
const nameOf = (/** @type {string} */ by) => CHOICES.find(([id]) => id === by)?.[1] ?? '';

/** The list under the tiles: all of them, then each. None when what's listed has no groups. @param {Group[] | null} groups */
export function drawSide(groups) {
  const named = groups?.filter(g => g.title) ?? [];
  const row = (/** @type {string} */ key, /** @type {string} */ inner, /** @type {number} */ count) =>
    `<button class="search-side-row${key === (only ?? ALL) ? ' on' : ''}" ${ONLY}="${escapeHtml(key)}">${inner}<span class="res-count">${count}</span></button>`;
  // The one picked stays in the list when nothing in it matches any more, so it can be left.
  side.innerHTML = named.length || only !== null
    ? `<div class="search-side-title">${nameOf(groupedBy())}</div>${row(ALL, '<span class="res-head-name">Everything</span>', named.reduce((n, g) => n + g.count, 0))}`
      + named.map(g => row(g.key, `${dotHtml(g)}<span class="res-head-name">${escapeHtml(g.title)}</span>`, g.count)).join('')
    : '';
}

/** What the button pressed has under a name in its dataset. @param {MouseEvent} e @param {string} attribute @param {string} name */
const valueOf = (e, attribute, name) => /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${attribute}]`))?.dataset[name] ?? null;

/** A click in the results on a heading or on more; true when it was one. @param {MouseEvent} e */
export function onGroupClick(e) {
  const fold = valueOf(e, FOLD, 'foldGroup'), more = valueOf(e, MORE, 'moreGroup');
  if (more !== null) asked.set(more, (listed.get(more) ?? 0) + STEP);
  else if (fold === null) return false;
  // Alone in the list, its heading leads back to all of them.
  else if (onlyShown() !== null) only = null;
  else if (!folded.delete(fold)) folded.add(fold);
  return true;
}

/**
 * The menu that picks what they're by.
 * @param {HTMLElement} button
 * @param {() => void} picked
 * @param {() => void} refocus
 */
export function showByMenu(button, picked, refocus) {
  showMenu(CHOICES.map(([id, label]) => ({ label, picked: id === groupedBy(), action: () => {
    setSetting(SETTING, id);
    resetGroups();
    picked();
  } })), button, { refocus });
}

/** Runs when the window gets room for the results beside the tiles, or loses it. @param {() => void} fn */
export const onJoinedChange = fn => matchMedia(JOINED).addEventListener('change', fn);

/** Has a click in the list under the tiles show one group, or all. @param {() => void} picked */
export function onSidePick(picked) {
  side.addEventListener('click', e => {
    const key = valueOf(e, ONLY, 'onlyGroup');
    if (key === null) return;
    only = key === ALL ? null : key;
    picked();
  });
}
