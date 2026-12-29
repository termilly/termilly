// @ts-check
// The user's own groups in the sidebar and agents: what the MCP tools for them do (Mcp.Groups.cs). An agent
// reads what the user wants in each, adds an item, and makes or deletes a group when the user asks; Termilly's own groups
// are out of its reach. A link that leads nowhere goes back with the reason, and nothing is added.

import { state } from './store.js';
import { addApiMethods } from './api.js';
import { ownGroups, ownGroup, addOwnGroup, deleteOwnGroup, addOwnItem } from './owngroups.js';
import { GROUP_TITLE } from './sidebargrouprules.js';
import { findLink } from './owngrouplinks.js';
import { LIMIT, groupNamed, isEmpty, itemName, hasRoom, nameError, onlyWhenAsked } from './owngrouprules.js';

/** What a list says of when an item is added. */
const WHEN = Object.freeze({ own: 'on your own, as the instructions say', asked: 'only when the user asks' });

const KEPT_TEXT = 'The user changed this item’s text, so theirs stayed.';

const whenOf = (/** @type {import('./owngrouprules.js').OwnGroup} */ group) => (onlyWhenAsked(group) ? WHEN.asked : WHEN.own);

const listGroups = () => ownGroups().map(g => ({ name: g.name, when: whenOf(g), instructions: g.tell, items: g.items.length }));

/** @param {unknown} name */
function groupFor(name) {
  const groups = ownGroups(), group = groupNamed(groups, String(name ?? ''));
  if (group) return group;
  throw new Error(groups.length ? `There’s no group “${name ?? ''}”. The user’s groups: ${groups.map(g => g.name).join(', ')}.`
    : 'The user has no groups of their own yet. They make one with New group, in the menu of the groups button over Termilly’s sidebar, or ask you to.');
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

/** Refuses the name of one of Termilly's groups, unless the user gave a group of theirs the same. @param {string} name */
function refuseBuiltIn(name) {
  const builtIn = Object.values(GROUP_TITLE).find(title => title.toLowerCase() === name.toLowerCase());
  if (builtIn && !groupNamed(ownGroups(), name)) throw new Error(`“${builtIn}” is one of Termilly’s own groups. Only the user’s groups can be made or deleted.`);
}

/** @param {Record<string, any>} args */
function createGroup(args) {
  const name = textOf(args.group, 'group’s name', LIMIT.name).replace(/\s+/g, ' '), tell = textOf(args.instructions, 'text of the instructions', LIMIT.tell);
  refuseBuiltIn(name);
  const wrong = nameError(ownGroups(), name);
  if (wrong) throw new Error(wrong);
  const group = ownGroup(addOwnGroup({ name, tell, asks: args.on_their_own !== true }));
  return { created: name, when: group ? whenOf(group) : WHEN.asked };
}

/** @param {Record<string, any>} args */
function deleteGroup(args) {
  refuseBuiltIn(String(args.group ?? '').trim());
  const { id, name, items } = groupFor(args.group);
  if (items.length && args.with_items !== true) {
    throw new Error(`“${name}” holds ${items.length} item${items.length === 1 ? '' : 's'}, which would go with it. If the user wants that, call it again with with_items true.`);
  }
  deleteOwnGroup(id);
  return { deleted: name, items: items.length };
}

addApiMethods({ groups: listGroups, group_add: addToGroup, group_create: createGroup, group_delete: deleteGroup });
