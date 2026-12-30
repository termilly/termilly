// @ts-check
// The user's own groups under the workspace list, drawn: an item is its title and its first link, and open also its text,
// to read or change, and all its links; over them the form that adds one by hand. What a click does: js/owngroupclicks.js.

import { escapeHtml, badgeHtml, tabBadgeHtml, ICONS } from './ui.js';
import { state } from './store.js';
import { age } from './inboxrows.js';
import { agentKind } from './agentkinds.js';
import { goneLabel, terminalOf, withNameNow } from './owngrouplinks.js';
import { LINK, LIMIT, itemName, shortLink, editedByHand } from './owngrouprules.js';
import { webIcon } from './webicon.js';

/** @typedef {import('./owngrouprules.js').OwnGroup} OwnGroup */
/** @typedef {import('./owngrouprules.js').OwnItem} OwnItem */
/** @typedef {import('./owngrouprules.js').OwnLink} OwnLink */
/** @typedef {{ group: string, title: string, text: string, link: string, error: string }} Draft what is typed in the form that adds an item */

/** What the parts of a group are found by in a click. */
export const OWN = Object.freeze({
  item: 'data-own-item', fold: 'data-own-fold', link: 'data-own-link', remove: 'data-own-remove', all: 'data-own-all', add: 'data-own-add', form: 'data-own-form', cancel: 'data-own-cancel', field: 'data-own-field',
});
/** The form's fields; an item's text has its id instead. */
export const FIELD = Object.freeze({ title: 'title', text: 'text', link: 'link' });
/** A group lists this many of its items until Show all. */
const MAX_ITEMS = 15;
const EMPTY = 'Nothing here yet';
export const REMOVE_LABEL = 'Remove from the group';

/** The items open to all they hold, and the groups that list every item. For as long as the window is open. */
export const opened = { items: /** @type {Set<string>} */ (new Set()), groups: /** @type {Set<string>} */ (new Set()) };

/** @type {Record<string, string>} */
const LINK_ICON = { [LINK.file]: ICONS.file, [LINK.folder]: ICONS.folder, [LINK.page]: ICONS.note };

/** @param {OwnLink} link */
function linkIcon(link) {
  if (link.kind !== LINK.terminal) return `<span class="sg-icon">${link.kind === LINK.web ? webIcon(link.to) : LINK_ICON[link.kind]}</span>`;
  const tab = terminalOf(link);
  if (tab) return tabBadgeHtml(tab);
  return badgeHtml(link.chat ? { icon: agentKind(link.chat.agentKind).icon } : state.profiles.find(p => p.id === link.profile) ?? null);
}

/** @param {OwnLink} link @param {number} n its place among the item's */
function linkHtml(link, n) {
  const gone = goneLabel(link), now = withNameNow(link), named = link.kind === LINK.page || link.kind === LINK.terminal;
  // A closed terminal is not crossed out: with a conversation in it, a click brings it back.
  const dead = gone && link.kind !== LINK.terminal;
  return `<button type="button" class="own-link${gone ? ' gone' : ''}${dead ? ' dead' : ''}" ${OWN.link}="${n}" title="${escapeHtml(named ? now.name ?? '' : link.to)}">${linkIcon(link)}`
    + `<span class="own-link-text">${escapeHtml(shortLink(now))}</span>${gone ? `<small>${gone}</small>` : ''}</button>`;
}

const FRESH = '<i class="own-fresh" title="New"></i>';

/** @param {OwnItem} item @param {boolean} byHand whether its text can be changed */
function itemHtml(item, byHand) {
  const open = opened.items.has(item.id), id = escapeHtml(item.id);
  return `<div class="own-item${open ? ' open' : ''}${item.fresh ? ' fresh' : ''}" ${OWN.item}="${id}">`
    + `<button type="button" class="ws-chev" ${OWN.fold} tabindex="-1" aria-hidden="true">${ICONS.rowChevron}</button><div class="own-in">`
    + `<div class="own-top"><button type="button" class="own-name" ${OWN.fold} aria-expanded="${open}">${escapeHtml(itemName(item))}</button>${item.fresh ? FRESH : ''}`
    + `<span class="sg-end">${age(item.at)}</span><button type="button" class="win-close" ${OWN.remove} title="${REMOVE_LABEL}" aria-label="${REMOVE_LABEL}">${ICONS.cross}</button></div>`
    + `${open && (item.text || item.edited) ? `<textarea class="field own-text" rows="5" maxlength="${LIMIT.text}" ${OWN.field}="${id}" aria-label="Text" spellcheck="false"${byHand ? '' : ' readonly'}></textarea>` : ''}`
    + `${(open ? item.links : item.links.slice(0, 1)).map(linkHtml).join('')}</div></div>`;
}

/** @param {Draft} draft */
const formHtml = draft => `<form class="own-form" ${OWN.form}="${escapeHtml(draft.group)}"><input class="field" maxlength="${LIMIT.title}" ${OWN.field}="${FIELD.title}" placeholder="Title" aria-label="Title">`
  + `<textarea class="field" rows="2" maxlength="${LIMIT.text}" ${OWN.field}="${FIELD.text}" placeholder="Text" aria-label="Text"></textarea>`
  + `<input class="field" ${OWN.field}="${FIELD.link}" placeholder="Link, path or terminal" aria-label="Link, path or terminal" spellcheck="false">`
  + `${draft.error ? `<p class="own-error" role="alert">${escapeHtml(draft.error)}</p>` : ''}`
  + `<div class="own-acts"><button class="btn small primary">Add</button><button type="button" class="btn small" ${OWN.cancel}>Cancel</button></div></form>`;

/**
 * What goes round a group's heading: the + that adds to it by hand, and while it's folded whether something in it is new.
 * @param {OwnGroup} group
 * @param {string} headHtml
 */
export const ownHeadHtml = (group, headHtml) => `<div class="own-head">${headHtml}${editedByHand(group) ? `<button type="button" class="ws-new" ${OWN.add}="${escapeHtml(group.id)}" title="Add to ${escapeHtml(group.name)}" aria-label="Add to ${escapeHtml(group.name)}">${ICONS.rowPlus}</button>` : ''}</div>`;

/** The dot on a folded group's heading. @param {OwnGroup} group @param {boolean} open */
export const ownFreshHtml = (group, open) => (!open && group.items.some(i => i.fresh) ? FRESH : '');

/** A group's items, under the form while one is being added. @param {OwnGroup} group @param {Draft | null} draft */
export function ownRowsHtml(group, draft) {
  const { id, items } = group, byHand = editedByHand(group);
  const all = items.length <= MAX_ITEMS || opened.groups.has(id);
  const rows = (all ? items : items.slice(0, MAX_ITEMS)).map(i => itemHtml(i, byHand)).join('');
  return (byHand && draft?.group === id ? formHtml(draft) : '') + (rows || `<div class="own-none">${EMPTY}</div>`)
    + (all ? '' : `<button type="button" class="tab-row sg-row sg-all" ${OWN.all}="${escapeHtml(id)}"><span class="name">Show all ${items.length}</span></button>`);
}
