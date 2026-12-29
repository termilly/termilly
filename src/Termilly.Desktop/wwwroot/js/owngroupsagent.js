// @ts-check
// The user's own groups in the sidebar and agents: what the MCP tools list_sidebar_groups and add_to_sidebar_group do. An
// agent reads what the user wants in each and adds an item; it never removes one or changes a group. A link that leads
// nowhere goes back with the reason, and nothing is added.

import { state } from './store.js';
import { addApiMethods } from './api.js';
import { ownGroups, ownGroup, addOwnItem } from './owngroups.js';
import { findLink } from './owngrouplinks.js';
import { LIMIT, groupNamed, isEmpty, itemName, hasRoom, onlyWhenAsked } from './owngrouprules.js';

/** What a list says of when an item is added. */
const WHEN = Object.freeze({ own: 'on your own, as the instructions say', asked: 'only when the user asks' });

const KEPT_TEXT = 'The user changed this item’s text, so theirs stayed.';

const listGroups = () => ownGroups().map(g => ({ name: g.name, when: onlyWhenAsked(g) ? WHEN.asked : WHEN.own, instructions: g.tell, items: g.items.length }));

/** @param {unknown} name */
function groupFor(name) {
  const groups = ownGroups(), group = groupNamed(groups, String(name ?? ''));
  if (group) return group;
  throw new Error(groups.length ? `There’s no group “${name ?? ''}”. The user’s groups: ${groups.map(g => g.name).join(', ')}.`
    : 'The user has no groups of their own yet. They make one with New group, in the menu of the groups button over Termilly’s sidebar.');
}

/** A text an agent gave, no longer than it may be. @param {unknown} given @param {string} what @param {number} most */
function textOf(given, what, most) {
  const text = typeof given === 'string' ? given.trim() : '';
  if (text.length > most) throw new Error(`The ${what} is ${text.length} characters long; ${most} is the most.`);
  return text;
}

/** @param {unknown} given @param {Tab | null} from */
function linksOf(given, from) {
  const links = (Array.isArray(given) ? given : [given]).filter(l => typeof l === 'string' && l.trim());
  if (links.length > LIMIT.links) throw new Error(`An item holds ${LIMIT.links} links at most.`);
  return Promise.all(links.map(l => findLink(l, from)));
}

/** @param {Record<string, any>} args */
async function addToGroup(args) {
  const { id } = groupFor(args.group);
  const title = textOf(args.title, 'title', LIMIT.title).replace(/\s+/g, ' '), text = textOf(args.text, 'text', LIMIT.text);
  const given = { title, text, links: await linksOf(args.links, state.tabs.get(args.from ?? '') ?? null) };
  if (isEmpty(given)) throw new Error('Give it a title, a text or a link.');
  // As it is now: the links took a moment to look for, and others add to it too.
  const group = ownGroup(id) ?? groupFor(args.group);
  if (!hasRoom(group, given)) throw new Error(`“${group.name}” holds ${LIMIT.items} items, the most it can. Ask the user to remove some.`);
  const { item, updated } = addOwnItem(group, given, true);
  return { group: group.name, [updated ? 'updated' : 'added']: itemName(item), ...(item.edited && text ? { note: KEPT_TEXT } : {}) };
}

addApiMethods({ groups: listGroups, group_add: addToGroup });
