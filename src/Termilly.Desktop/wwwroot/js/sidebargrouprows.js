// @ts-check
// What each group under the workspace list has in it (js/sidebargrouprules.js names the groups): the terminals and
// team runs that wait for you (and the questions agents asked), the next schedules, the team runs, the pull requests, the ports terminals listen on, the repositories with
// changes, the terminals closed lately. A row says what a click on it does by an attribute; js/sidebargroups.js draws them.

import { state, tabsOf, ACTIVITY, DEFAULT_TAB_TITLE } from './store.js';
import { tabBadgeHtml, badgeHtml, escapeHtml, activityHtml, formatWhen, ICONS, MINI_ACTIVITY } from './ui.js';
import { BRANCH_ICON, branchIcon } from './branchicon.js';
import { shownName } from './rename.js';
import { schedules } from './schedules.js';
import { describeAt } from './schedulerules.js';
import { liveRuns, workspaceOfRun, asksOf } from './teamstate.js';
import { runProgressHtml } from './teamrows.js';
import { TEAM_ICON } from './teamviews.js';
import { portsOf, workspaceRepo, DETACHED_LABEL } from './gitstatus.js';
import { remoteTerminalsByComputer } from './remotepc.js';
import { closedTerminals } from './closedterminals.js';
import { isAgentEntry } from './closedagents.js';
import { waitingQuestions } from './questions.js';
import { GROUP } from './sidebargrouprules.js';
import { listedPulls } from './pullstatus.js';
import { PULL_ATTR, groupSignHtml, rootAttribute } from './pullstatusrows.js';
import { listActivityOf } from './listactivity.js';

/**
 * A group's row: what a click does (an attribute and its value, more of them in `more`), its icon, its name, what it
 * belongs to in grey, and what stands at its end.
 * @typedef {{ go: string, id: string, more?: string, icon: string, name: string, what?: string, end?: string }} GroupRow
 */

/** What a click on a row does, by the attribute it carries. Some are the list's own: its handlers take those rows. */
export const GO = Object.freeze({
  tab: 'data-group-tab', question: 'data-group-question', closedAll: 'data-group-closed-all', schedule: 'data-group-schedule', repo: 'data-group-repo', closed: 'data-group-closed',
  /** The list's own: a team run's row, a paired computer's terminal, a port. */
  run: 'data-run', remote: 'data-pc-terminal', port: 'data-port',
  /** A pull request: its card (js/pullcard.js). */
  pull: PULL_ATTR,
});

const NEEDS_HTML = activityHtml({ kind: ACTIVITY.needs, title: 'Needs you' }, MINI_ACTIVITY);
const iconHtml = (/** @type {string} */ svg) => `<span class="sg-icon">${svg}</span>`;
const endHtml = (/** @type {string} */ text) => `<span class="sg-end">${escapeHtml(text)}</span>`;

/** This PC's terminals with their workspace, in the list's order. */
const listedTabs = () => state.workspaces.flatMap(ws => tabsOf(ws).map(tab => ({ ws, tab })));

/** @returns {GroupRow[]} */
function waitingRows() {
  const here = listedTabs().filter(({ tab }) => listActivityOf(tab)?.kind === ACTIVITY.needs)
    .map(({ ws, tab }) => ({ go: GO.tab, id: tab.id, icon: tabBadgeHtml(tab), name: shownName(tab), what: ws.name, end: NEEDS_HTML }));
  const runs = liveRuns().filter(run => asksOf(run).length)
    .map(run => ({ go: GO.run, id: run.id, icon: iconHtml(TEAM_ICON), name: run.name, what: workspaceOfRun(run)?.name ?? '', end: runProgressHtml(run) }));
  const there = remoteTerminalsByComputer().filter(r => r.t.activity === ACTIVITY.needs)
    .map(r => ({ go: GO.remote, id: r.pc.id, more: `data-pane="${escapeHtml(r.t.id)}"`, icon: badgeHtml({ icon: r.t.icon ?? '' }), name: r.t.title, what: `${r.pc.name} · ${r.workspace}`, end: NEEDS_HTML }));
  return [...here, ...questionRows(), ...runs, ...there];
}

/** The questions agents asked through Termilly that wait for an answer (js/questions.js): a click opens the notification center on one. @returns {GroupRow[]} */
function questionRows() {
  return waitingQuestions().map(q => {
    const tab = q.tabId ? state.tabs.get(q.tabId) : null;
    return { go: GO.question, id: q.id, icon: tab ? tabBadgeHtml(tab) : iconHtml(ICONS.ask), name: q.title, what: state.workspaces.find(w => w.id === tab?.wsId)?.name ?? '', end: NEEDS_HTML };
  });
}

/** The schedules that are on, by when they run next. @returns {GroupRow[]} */
const comingRows = () => schedules().filter(s => s.on && s.nextAt)
  .sort((a, b) => /** @type {number} */ (a.nextAt) - /** @type {number} */ (b.nextAt))
  .map(s => ({ go: GO.schedule, id: s.id, icon: iconHtml(ICONS.clock), name: s.name, end: endHtml(describeAt(s.nextAt, Date.now())) }));

/** @returns {GroupRow[]} */
const runRows = () => liveRuns()
  .map(run => ({ go: GO.run, id: run.id, icon: iconHtml(TEAM_ICON), name: run.name, what: workspaceOfRun(run)?.name ?? '', end: runProgressHtml(run) }));

/** @returns {GroupRow[]} */
const pullRows = () => listedPulls().map(p => ({ go: GO.pull, id: p.key, more: rootAttribute(p), icon: groupSignHtml(p), name: p.title, end: endHtml(`#${p.number}`) }));

/** Each port once, with the workspace of the terminal that listens on it. @returns {GroupRow[]} */
function portRows() {
  const seen = new Set();
  return listedTabs().flatMap(({ ws, tab }) => portsOf(tab).filter(port => !seen.has(port) && seen.add(port))
    .map(port => ({ go: GO.port, id: String(port), icon: iconHtml(ICONS.port), name: `localhost:${port}`, what: ws.name, end: `<span class="sg-end sg-open">${ICONS.launch}</span>` })));
}

/** Each repository with changes once, under the first workspace in it. @returns {GroupRow[]} */
function changeRows() {
  const seen = new Set();
  return state.workspaces.flatMap(ws => {
    const repo = workspaceRepo(ws);
    if (!repo?.changed || seen.has(repo.root)) return [];
    seen.add(repo.root);
    return [{ go: GO.repo, id: /** @type {string} */ (ws.cwd), icon: iconHtml(branchIcon(BRANCH_ICON.menu)), name: ws.name, what: repo.detached ? DETACHED_LABEL : repo.branch ?? '',
      end: endHtml(`${repo.changed} file${repo.changed === 1 ? '' : 's'}`) }];
  });
}

/** @returns {GroupRow[]} */
const closedRows = () => closedTerminals().filter(isAgentEntry).map(e => ({
  go: GO.closed, id: e.id, icon: badgeHtml(state.profiles.find(p => p.id === e.profile) ?? null),
  name: e.customName ?? e.name ?? DEFAULT_TAB_TITLE, what: e.wsName ?? '', end: endHtml(formatWhen(e.closedAt)),
}));

/** @type {Record<string, () => GroupRow[]>} */
const ROWS = {
  [GROUP.waiting]: waitingRows, [GROUP.coming]: comingRows, [GROUP.runs]: runRows, [GROUP.pulls]: pullRows,
  [GROUP.ports]: portRows, [GROUP.changes]: changeRows, [GROUP.closed]: closedRows,
};

/** A group's rows, all of them. @param {string} group */
export const rowsOf = group => ROWS[group]();
