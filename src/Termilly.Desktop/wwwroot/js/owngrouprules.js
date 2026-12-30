// @ts-check
// The user's own groups in the sidebar (research/mockups/sidebar-panels): a name, what agents do with it in the user's
// own words, and its items. An item is a title, a text and links; any of them will do. Rules only: they are kept by
// js/owngroups.js, drawn by js/owngrouprows.js and filled by agents through js/owngroupsagent.js.

import { keysOut } from './guiderules.js';
import { gitHubName } from './githubaddress.js';

/** The MCP tools agents have for the groups (Mcp.Groups.cs). */
const TOOL = Object.freeze({ add: 'add_to_sidebar_group', list: 'list_sidebar_groups' });

/** What a link leads to. */
export const LINK = Object.freeze({ web: 'web', file: 'file', folder: 'folder', page: 'page', terminal: 'terminal' });
/** @type {Set<unknown>} */
const LINK_KINDS = new Set(Object.values(LINK));

/** What an own group's id starts with, so it's never taken for one of Termilly's groups (js/sidebargrouprules.js). */
export const OWN_PREFIX = 'own:';
/** @param {unknown} id @returns {id is string} */
export const isOwnId = id => typeof id === 'string' && id.startsWith(OWN_PREFIX);

/**
 * A link: its address (a terminal's or a Notepad page's id), the name it had, and for a terminal the conversation in it,
 * so a click brings that back once the terminal is closed.
 * @typedef {{ kind: string, to: string, name?: string, chat?: import('./agentsession.js').KeptAgentSession | null, profile?: string | null }} OwnLink
 */
/** @typedef {{ title: string, text: string, links: OwnLink[] }} OwnContent */
/** @typedef {OwnContent & { id: string, at: number, fresh: boolean, edited?: boolean }} OwnItem fresh: an agent added it and it wasn't looked at yet; edited: the user changed its text */
/** @typedef {{ id: string, name: string, tell: string, asks: boolean, byHand?: boolean, items: OwnItem[] }} OwnGroup asks: agents add to it only when the user asks; byHand: false when only agents add and change items */

/** The most each may hold: the state file is written whole at each change, and the list is for a look, not for reading. */
export const LIMIT = Object.freeze({ name: 40, tell: 4000, title: 300, text: 8000, links: 10, items: 300 });

const text = (/** @type {unknown} */ value) => (typeof value === 'string' ? value : '');
const list = (/** @type {unknown} */ value) => (Array.isArray(value) ? value : []);

/** @param {any} item @returns {OwnItem} */
const cleanedItem = item => ({
  id: item.id, title: text(item.title), text: text(item.text), at: Number(item.at) || 0, fresh: item.fresh === true, ...(item.edited === true ? { edited: true } : {}),
  links: list(item.links).filter(l => LINK_KINDS.has(l?.kind) && typeof l.to === 'string'),
});

/**
 * The groups as saved, with only whole ones and whole items.
 * @param {unknown} saved
 * @returns {OwnGroup[]}
 */
export const cleanedOwn = saved => list(saved).filter(g => isOwnId(g?.id) && text(g.name)).map(g => ({
  id: g.id, name: g.name, tell: text(g.tell), asks: g.asks === true, ...(g.byHand === false ? { byHand: false } : {}), items: list(g.items).filter(i => typeof i?.id === 'string').map(cleanedItem),
}));

/** A name as it's compared: groups are told apart by it, in any case. @param {string} name */
const nameKey = name => name.trim().toLowerCase();

/** @param {readonly OwnGroup[]} groups @param {string} name */
export const groupNamed = (groups, name) => groups.find(g => nameKey(g.name) === nameKey(name)) ?? null;

/**
 * What's wrong with a group's name; null when it's fine.
 * @param {readonly OwnGroup[]} others the other groups
 * @param {string} name
 */
export function nameError(others, name) {
  if (!name.trim()) return 'Give it a name.';
  return groupNamed(others, name) ? 'There’s a group with this name already.' : null;
}

/** The last parts of a path a row shows. */
const PATH_PARTS = 2;

/** A web address's computer when it's the user's own or on their network: only another site has to be named, so a link can't pass for one elsewhere. */
const NEARBY = /^(?:localhost|[^.:]+|[^:]+\.local|127(?:\.\d+){3}|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|\[::1\])$/i;

/** @param {string} to */
function shortWeb(to) {
  const { host, hostname, pathname, search, hash } = new URL(to);
  const path = `${pathname}${search}${hash}`.slice(1).replace(/\/$/, '');
  if (!path) return host;
  return NEARBY.test(hostname) ? path : `${host}/${path}`;
}

/** An address as a row shows it: a web page on the user's network without its computer, a commit's or an issue's name on GitHub, a path's last parts, a page's or terminal's name. @param {OwnLink} link */
export function shortLink({ kind, to, name }) {
  if (kind === LINK.web) return gitHubName(to) ?? (URL.canParse(to) ? shortWeb(to) : to);
  if (kind === LINK.file || kind === LINK.folder) return to.split(/[\\/]/).filter(Boolean).slice(-PATH_PARTS).join('/') || to;
  return name || to;
}

/** A row with nothing left to name it by: its text was emptied. */
const UNTITLED = 'Untitled';

/** What a row is called: its title, else its text's first line, else its first link. @param {OwnContent} item */
export const itemName = ({ title, text: body, links }) => title || body.trim().split('\n')[0] || (links[0] ? shortLink(links[0]) : UNTITLED);

/** Whether what was given holds nothing. @param {OwnContent} given */
export const isEmpty = ({ title, text: body, links }) => !title.trim() && !body.trim() && !links.length;

/** @param {OwnLink | undefined} a @param {OwnLink | undefined} b */
const sameLink = (a, b) => !!a && !!b && a.kind === b.kind && a.to === b.to;

/**
 * A group with an item added at its top. One with the same first link is that item again: it takes over what's given,
 * keeps the rest, and moves up. A text the user changed stays theirs.
 * @param {OwnGroup} group
 * @param {OwnContent} given
 * @param {{ id: string, at: number, fresh: boolean }} as the new item's id, when it is, and whether to mark it new
 * @returns {{ group: OwnGroup, item: OwnItem, updated: boolean }}
 */
export function withItem(group, given, as) {
  const before = group.items.find(i => sameLink(i.links[0], given.links[0]));
  /** @type {OwnItem} */
  const item = { ...as, id: before?.id ?? as.id, title: given.title.trim() || (before?.title ?? ''), text: before?.edited ? before.text : given.text.trim() || (before?.text ?? ''), links: given.links, ...(before?.edited ? { edited: true } : {}) };
  return { group: { ...group, items: [item, ...group.items.filter(i => i !== before)] }, item, updated: !!before };
}

/** @param {OwnGroup} group @param {OwnContent} given */
export const hasRoom = (group, given) => group.items.length < LIMIT.items || group.items.some(i => sameLink(i.links[0], given.links[0]));

/** Whether the user adds and changes a group’s items by hand; removing them always works. @param {OwnGroup} group */
export const editedByHand = group => group.byHand !== false;

/** Whether agents add to a group only when asked: the user chose so, or said nothing of what goes in. @param {OwnGroup} group */
export const onlyWhenAsked = ({ asks, tell }) => asks || !tell.trim();

/**
 * What an agent is told of the groups as it starts: the user's own words, or for a group it adds to only when asked its
 * name; empty without groups.
 * @param {readonly OwnGroup[]} groups
 */
export function groupsGuide(groups) {
  if (!groups.length) return '';
  const own = groups.filter(g => !onlyWhenAsked(g)), asked = groups.filter(onlyWhenAsked);
  return [
    `The user keeps groups of their own in Termilly’s sidebar. Add an item to one with Termilly’s ${TOOL.add} tool.`,
    ...own.map(g => `What the user wants in the group “${g.name}”:\n${keysOut(g.tell).trim()}`),
    ...(asked.length ? [`Only when the user asks for it: ${asked.map(g => `“${g.name}”`).join(', ')}. ${TOOL.list} says what goes in.`] : []),
  ].join('\n\n');
}
