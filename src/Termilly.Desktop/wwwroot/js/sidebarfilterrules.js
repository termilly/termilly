// @ts-check
// The workspace list's filter (the funnel in the Workspaces bar): which terminals it keeps, what it's called on the
// chip under the bar, and the numbers its menu shows. Rules only: the list and the menu are js/sidebarfilter.js.

/** The state a filter keeps: every terminal, or those that wait for you, work, or are done. */
export const SHOW = Object.freeze({ all: 'all', needs: 'needs', working: 'working', done: 'done' });
/** The kind a filter keeps: any terminal, agents alone, or shells alone. */
export const KIND = Object.freeze({ any: 'any', agents: 'agents', shells: 'shells' });

/** @typedef {{ show: string, kind: string }} SidebarFilter */
/** A terminal as a filter sees it: its activity mark (store.js ACTIVITY, or none) and whether an agent runs in it. */
/** @typedef {{ activity: string | null | undefined, agent: boolean }} Listed */

/** @type {SidebarFilter} */
export const NO_FILTER = Object.freeze({ show: SHOW.all, kind: KIND.any });

/** The filter state each activity mark is in: a spinner and a progress ring both work. @type {Record<string, string>} */
const STATE_OF = { needs: SHOW.needs, spin: SHOW.working, percent: SHOW.working, done: SHOW.done };

/** @type {Record<string, string>} */
const SHOW_LABEL = { [SHOW.needs]: 'Needs you', [SHOW.working]: 'Working', [SHOW.done]: 'Done' };
/** @type {Record<string, string>} */
const KIND_LABEL = { [KIND.agents]: 'Agents only', [KIND.shells]: 'Shells only' };
/** What each choice is called in the menu. */
export const FILTER_LABEL = Object.freeze({ ...SHOW_LABEL, ...KIND_LABEL });

/** @param {SidebarFilter} filter */
export const isFiltering = filter => filter.show !== SHOW.all || filter.kind !== KIND.any;

/**
 * Whether the list keeps a terminal.
 * @param {SidebarFilter} filter
 * @param {Listed} t
 */
export function keeps(filter, t) {
  if (filter.show !== SHOW.all && STATE_OF[t.activity ?? ''] !== filter.show) return false;
  return filter.kind === KIND.any || (filter.kind === KIND.agents) === t.agent;
}

/** The chip's words: the state, then the kind. @param {SidebarFilter} filter */
export function filterLabel(filter) {
  const show = SHOW_LABEL[filter.show], kind = KIND_LABEL[filter.kind];
  return show && kind ? `${show}, ${kind.toLowerCase()}` : show ?? kind ?? '';
}

/**
 * How many terminals each choice would keep on its own.
 * @param {Listed[]} listed
 */
export function countsOf(listed) {
  const inState = (/** @type {string} */ show) => listed.filter(t => STATE_OF[t.activity ?? ''] === show).length;
  const agents = listed.filter(t => t.agent).length;
  return { needs: inState(SHOW.needs), working: inState(SHOW.working), done: inState(SHOW.done), agents, shells: listed.length - agents };
}

/**
 * The filter after a choice in the menu: the choice that is on already goes off.
 * @param {SidebarFilter} filter
 * @param {Partial<SidebarFilter>} choice
 * @returns {SidebarFilter}
 */
export function picked(filter, choice) {
  const show = choice.show === undefined ? filter.show : choice.show === filter.show ? SHOW.all : choice.show;
  const kind = choice.kind === undefined ? filter.kind : choice.kind === filter.kind ? KIND.any : choice.kind;
  return { show, kind };
}

/**
 * A saved filter, with anything unknown taken as no filter.
 * @param {unknown} saved
 * @returns {SidebarFilter}
 */
export function cleanedFilter(saved) {
  const { show, kind } = /** @type {Partial<SidebarFilter>} */ (saved ?? {});
  return {
    show: Object.values(SHOW).includes(/** @type {any} */ (show)) ? /** @type {string} */ (show) : SHOW.all,
    kind: Object.values(KIND).includes(/** @type {any} */ (kind)) ? /** @type {string} */ (kind) : KIND.any,
  };
}

/**
 * Whether the list keeps a workspace's team runs: always with no filter; never among shells; by state, only those
 * that need you, while any does.
 * @param {SidebarFilter} filter
 * @param {number} waiting how many of the workspace's runs' questions wait for you
 */
export function keepsRuns(filter, waiting) {
  if (filter.kind === KIND.shells) return false;
  return filter.show === SHOW.all || (filter.show === SHOW.needs && waiting > 0);
}
