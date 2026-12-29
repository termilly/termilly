// @ts-check
// What the search window's results are listed under (js/searchgroups.js draws it): their workspace, status, agent or
// shell, or day. Rules only: no page.

import { state, wsById, profileOf, runningAgent, DEFAULT_TAB_TITLE } from './store.js';
import { KIND, KIND_TITLES } from './searchkinds.js';
import { SETTING_VALUES } from './constants.js';
import { agentKind } from './agentkinds.js';
import { savedAgentSession } from './agentsession.js';
import { dayLabel, DAY_NAME } from './inboxhistory.js';
import { isInside } from './statusplace.js';

/** @typedef {import('./searchresults.js').PaletteResult} PaletteResult */
/** @typedef {import('./searchresults.js').OpenResult | import('./searchresults.js').ClosedResult | import('./palettefiles.js').FileResult | import('./paletteconversations.js').ConversationResult} Placed a result that has a workspace, an agent and a day */
/** @typedef {{ key: string, title: string, color?: string, current?: boolean }} Place what a result is under */
/** @typedef {Place & { rows: PaletteResult[], count: number, open: number, kind?: string }} Group count: how many it has in all; kind: the one kind it lists */

const { searchGroups } = SETTING_VALUES;

/** The kinds a workspace, an agent or a day can be said of, in the order a group lists them; any other has a group of its own. */
const PLACED = Object.freeze(/** @type {string[]} */ ([KIND.open, KIND.closed, KIND.conversations, KIND.files]));
const NO_WORKSPACE = 'No workspace';
const FILES = 'Files';
const EARLIER = 'Earlier';
/** Where a repository's worktrees are, beside it: "<repo>.worktrees" (Worktrees.cs). */
const WORKTREES = '.worktrees';
/** More than any rank within a kind (js/palette.js RANK), so a better kind comes first whatever its rank. */
const KIND_STEP = 10;

/** @param {Workspace} ws @returns {Place} */
const placeOf = ws => ({ key: `ws:${ws.id}`, title: ws.name, color: ws.color, current: ws.id === state.activeId });
/** @type {Place} */
const NOWHERE = { key: 'ws', title: NO_WORKSPACE };

/** A closed terminal's workspace: one that is gone is known by its name. @param {string | null | undefined} id @param {string | null | undefined} name @returns {Place} */
function workspaceKept(id, name) {
  const ws = id ? wsById(id) : null;
  return ws ? placeOf(ws) : name ? { key: `gone:${name}`, title: name } : NOWHERE;
}

/** The workspace whose folder, or its repository's worktrees, a folder is in; the innermost of several. @param {string | null} folder @returns {Place} */
function workspaceAt(folder) {
  if (!folder) return NOWHERE;
  const around = state.workspaces.filter(ws => ws.cwd && (isInside(folder, ws.cwd) || isInside(folder, ws.cwd.replace(/[\\/]+$/, '') + WORKTREES)));
  const [ws] = around.sort((a, b) => /** @type {string} */ (b.cwd).length - /** @type {string} */ (a.cwd).length || Number(b.id === state.activeId) - Number(a.id === state.activeId));
  return ws ? placeOf(ws) : NOWHERE;
}

/** @param {Placed} r @returns {Place} */
function workspaceOf(r) {
  switch (r.kind) {
    case KIND.open: return placeOf(r.ws);
    case KIND.closed: return workspaceKept(r.entry.wsId, r.entry.wsName);
    case KIND.files: return workspaceKept(r.tab.wsId, r.entry?.wsName);
    default: return workspaceAt(r.info.folder);
  }
}

/** @param {Placed} r */
function agentOf(r) {
  switch (r.kind) {
    case KIND.open: {
      const agent = runningAgent(r.tab);
      return agent ? agentKind(agent).name : profileOf(r.tab)?.name;
    }
    case KIND.closed: {
      const agent = savedAgentSession(r.entry);
      return agent ? agentKind(agent.kind).name : r.profile?.name;
    }
    case KIND.files: return FILES;
    default: return agentKind(r.info.agent).name;
  }
}

/** @param {Placed} r @param {number} now */
function dayOf(r, now) {
  const at = r.kind === KIND.closed ? r.entry.closedAt : r.kind === KIND.files ? r.entry?.closedAt ?? now : r.kind === KIND.conversations ? r.info.lastAt ?? 0 : now;
  const day = dayLabel(at, now);
  return day === DAY_NAME.today || day === DAY_NAME.yesterday ? day : EARLIER;
}

/** @param {Placed} r @param {string} by @param {number} now @returns {Place} */
function under(r, by, now) {
  if (by === searchGroups.workspace) return workspaceOf(r);
  const title = by === searchGroups.agent ? agentOf(r) ?? DEFAULT_TAB_TITLE : by === searchGroups.day ? dayOf(r, now) : '';
  return { key: `${by}:${title}`, title };
}

/** A group's place in the list before any text is typed: the workspaces as in the sidebar, the current one first; the days, newest first. @param {Group} group */
function naturalOrder(group) {
  if (group.current) return -1;
  const at = state.workspaces.findIndex(ws => `ws:${ws.id}` === group.key);
  if (at >= 0) return at;
  const day = [DAY_NAME.today, DAY_NAME.yesterday, EARLIER].indexOf(group.title);
  return group.key === NOWHERE.key ? Infinity : day >= 0 && group.key.startsWith(searchGroups.day) ? day : state.workspaces.length;
}

/** How well a group's best result matched (lower is better). @param {Group} group */
const best = group => Math.min(...group.rows.map(r => PLACED.indexOf(r.kind) * KIND_STEP + ('rank' in r ? r.rank : 0)));

/**
 * The results in their groups. With text typed the group with the best match is first, so Enter opens that one.
 * @param {Record<string, PaletteResult[]>} found by kind, best first
 * @param {{ by: string, kinds: string[], searching?: boolean, countOf?: (kind: string, list: PaletteResult[]) => number, now?: number }} how kinds: in the order they're listed by status
 * @returns {Group[]}
 */
export function groupsOf(found, { by, kinds, searching = false, countOf = (_, list) => list.length, now = Date.now() }) {
  const ofKind = (/** @type {string} */ kind) => ({ key: `kind:${kind}`, kind, title: KIND_TITLES[kind], rows: found[kind], count: countOf(kind, found[kind]), open: 0 });
  const some = kinds.filter(kind => found[kind]?.length);
  if (by === searchGroups.status) return some.map(ofKind);
  /** @type {Map<string, Group>} */
  const groups = new Map();
  for (const kind of PLACED) {
    for (const r of /** @type {Placed[]} */ (found[kind] ?? [])) {
      const place = under(r, by, now);
      const group = groups.get(place.key) ?? { ...place, rows: [], count: 0, open: 0 };
      groups.set(place.key, group);
      group.rows.push(r);
      group.count++;
      if (kind === KIND.open) group.open++;
    }
  }
  const order = searching ? best : naturalOrder;
  const sorted = [...groups.values()].map(group => ({ group, at: order(group), natural: naturalOrder(group) }))
    .sort((a, b) => compare(a.at, b.at) || compare(a.natural, b.natural)).map(({ group }) => group);
  return [...sorted, ...some.filter(kind => !PLACED.includes(kind)).map(ofKind)];
}

/** Two places, either of which may be last of all (Infinity). @param {number} a @param {number} b */
const compare = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
