// @ts-check
// The workspace list's filter in use: the one saved with the sidebar, which of this PC's and the paired computers'
// terminals it keeps, its menu (the funnel in the Workspaces bar) and the chip under the bar that names it. The rules
// are js/sidebarfilterrules.js; the list is js/sidebar.js.

import { state, runningAgent, tabsOf, persist, emit, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { SEPARATOR } from './popups.js';
import { AGENTS } from './agentkinds.js';
import { remoteTerminals } from './remotepc.js';
import { listActivityOf } from './listactivity.js';
import { SHOW, KIND, FILTER_LABEL, cleanedFilter, keeps, isFiltering, filterLabel, countsOf, picked } from './sidebarfilterrules.js';

/** @typedef {import('./sidebarfilterrules.js').SidebarFilter} SidebarFilter */
/** @typedef {import('./sidebarfilterrules.js').Listed} Listed */
/** @typedef {import('./remotepc.js').RemoteTerminal} RemoteTerminal */

/** The chip's cross, by which a click clears the filter. */
export const CLEAR_FILTER = 'data-clear-filter';

/** The filter in use. */
export const sidebarFilter = () => cleanedFilter(state.sidebar.filter);

/** @param {Tab} tab @returns {Listed} */
const listedTab = tab => ({ activity: listActivityOf(tab)?.kind ?? null, agent: !!runningAgent(tab) });
/** A paired computer's terminal: an agent's has the agent's icon. @param {RemoteTerminal} t @returns {Listed} */
const listedRemote = t => ({ activity: t.activity ?? null, agent: Object.hasOwn(AGENTS, t.icon ?? '') });

/** Whether the list keeps one of this PC's terminals. @param {Tab} tab */
export const keepsTab = tab => keeps(sidebarFilter(), listedTab(tab));
/** Whether it keeps a paired computer's. @param {RemoteTerminal} t */
export const keepsRemote = t => keeps(sidebarFilter(), listedRemote(t));

/** Every terminal the unfiltered list has, here and on the paired computers. */
const everyListed = () => [...state.workspaces.flatMap(ws => tabsOf(ws)).map(listedTab), ...remoteTerminals().map(listedRemote)];

/** @param {SidebarFilter} filter */
export function setFilter(filter) {
  state.sidebar.filter = isFiltering(filter) ? filter : undefined;
  persist();
  emit(EVENTS.sidebar);
}

/**
 * The funnel's menu: a state, then a kind, each with how many terminals it would keep. The one that is on is ticked,
 * and picking it again turns it off.
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function filterMenuItems() {
  const filter = sidebarFilter(), n = countsOf(everyListed());
  /** @param {Partial<SidebarFilter>} choice @param {number} count */
  const row = (choice, count) => ({
    label: FILTER_LABEL[/** @type {string} */ (choice.show ?? choice.kind)], hint: String(count),
    checked: choice.show ? filter.show === choice.show : filter.kind === choice.kind,
    action: () => setFilter(picked(sidebarFilter(), choice)),
  });
  return [
    { label: 'Show only', heading: true },
    row({ show: SHOW.needs }, n.needs), row({ show: SHOW.working }, n.working), row({ show: SHOW.done }, n.done),
    SEPARATOR,
    row({ kind: KIND.agents }, n.agents), row({ kind: KIND.shells }, n.shells),
  ];
}

/**
 * The line under the bar while a filter is on: its name on a chip with a cross, then how many terminals it hides, or
 * with one workspace at a time (js/sidebarslider.js) that it looks in every workspace.
 * @param {boolean} everyWorkspace
 */
export function filterLineHtml(everyWorkspace) {
  const filter = sidebarFilter();
  if (!isFiltering(filter)) return '';
  const all = everyListed(), hidden = all.length - all.filter(t => keeps(filter, t)).length;
  return `<span class="side-chip">${escapeHtml(filterLabel(filter))}<button ${CLEAR_FILTER} title="Show every terminal" aria-label="Clear the filter">${ICONS.cross}</button></span>`
    + `<span class="side-hidden">${everyWorkspace ? 'in every workspace' : `${hidden} hidden`}</span>`;
}
