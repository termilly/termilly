// @ts-check
// What each group under the workspace list has in it (js/sidebargrouprules.js names the groups): the terminals and
// team runs that wait for you (and the questions agents asked), the terminals that work or are done, the agents, the
// shells, the next schedules, the team runs, the pull requests, the ports terminals listen on, the repositories with
// changes, the terminals closed lately. A row says what a click on it does by an attribute; js/sidebargroups.js draws them.

import { state, tabsOf, runningAgent, activityOf, wsById, ACTIVITY, DEFAULT_TAB_TITLE } from './store.js';
import { tabBadgeHtml, badgeHtml, escapeHtml, activityHtml, formatWhen, ICONS, MINI_ACTIVITY } from './ui.js';
import { timeAgo } from './util.js';
import { shownName } from './rename.js';
import { schedules } from './schedules.js';
import { describeAt } from './schedulerules.js';
import { liveRuns, workspaceOfRun, asksOf } from './teamstate.js';
import { runProgressHtml } from './teamrows.js';
import { TEAM_ICON } from './teamviews.js';
import { portsOf, workspaceRepo, DETACHED_LABEL } from './gitstatus.js';
import { AGENTS } from './agentkinds.js';
import { remoteTerminalsByComputer, activityOfRemote } from './remotepc.js';
import { closedTerminals } from './closedterminals.js';
import { isAgentEntry } from './closedagents.js';
import { stepsShown, stepsFoldAttributes, stepsHtml, CLOSED_ROW } from './closedsteps.js';
import { previewIconHtml, previewShown } from './closedpreview.js';
import { waitingQuestions } from './questions.js';
import { GROUP } from './sidebargrouprules.js';
import { listedPulls, workspaceOfPull } from './pullstatus.js';
import { PULL_ATTR, groupSignHtml, rootAttribute } from './pullstatusrows.js';
import { listActivityOf } from './listactivity.js';
import { waitingCards } from './waitingcards.js';
import { placeOfClosed, placeOfSchedule, placeOfWorkspace } from './sidebargroupplaces.js';

/**
 * A group's row: what a click does (an attribute and its value, more of them in `more`), its icon, its name, what it
 * belongs to in grey, and what stands at its end. By workspace it stands under `place` instead, by the name `under` when
 * its own is the workspace's. steps: a closed agent's, which a click on its row shows; it's open while they do, and
 * previewed while its popup is open. works: a terminal that's working.
 * @typedef {{ go: string, id: string, more?: string, icon: string, name: string, what?: string, end?: string,
 *   place?: import('./sidebargrouprules.js').Place | null, under?: string, works?: boolean, steps?: { open: boolean, previewed: boolean, html: string } }} GroupRow
 */

/** What a click on a row does, by the attribute it carries. Some are the list's own: its handlers take those rows. */
export const GO = Object.freeze({
  tab: 'data-group-tab', question: 'data-group-question', closedAll: 'data-group-closed-all', schedule: 'data-group-schedule', repo: 'data-group-repo', closed: CLOSED_ROW,
  /** The list's own: a team run's row, a paired computer's terminal, a port. */
  run: 'data-run', remote: 'data-pc-terminal', port: 'data-port',
  /** A pull request: its card (js/pullcard.js). */
  pull: PULL_ATTR,
});

/** On a terminal's row that stands for its done card: a click opens the chat the card is in, at the card. */
export const CARD_ROW = 'data-group-card';

/** A terminal as a group sees it: its activity mark, or none, and whether an agent runs in it. @typedef {{ activity: string | null, agent: boolean }} Listed */

const NEEDS_HTML = activityHtml({ kind: ACTIVITY.needs, title: 'Needs you' }, MINI_ACTIVITY);
const iconHtml = (/** @type {string} */ svg) => `<span class="sg-icon">${svg}</span>`;
const endHtml = (/** @type {string} */ text, title = '') => `<span class="sg-end"${title ? ` title="${escapeHtml(title)}"` : ''}>${escapeHtml(text)}</span>`;

/** Whether a terminal works: a spinner and a progress ring both do. @param {string | null | undefined} activity */
const isWorking = activity => activity === ACTIVITY.spin || activity === ACTIVITY.percent;

/** This PC's terminals with their workspace, in the list's order. */
const listedTabs = () => state.workspaces.flatMap(ws => tabsOf(ws).map(tab => ({ ws, tab })));

/** What a paired computer's terminal belongs to: that computer, and its workspace there. @param {ReturnType<typeof remoteTerminalsByComputer>[number]} remote */
function remotePlace({ pc, t, workspace }) {
  const what = `${pc.name} · ${workspace}`;
  return { what, place: { id: `${pc.id}:${t.ws}`, name: what } };
}

/** A team run's row. @param {ReturnType<typeof liveRuns>[number]} run @returns {GroupRow} */
function runRow(run) {
  const ws = workspaceOfRun(run);
  return { go: GO.run, id: run.id, icon: iconHtml(TEAM_ICON), name: run.name, what: ws?.name ?? '', end: runProgressHtml(run), place: placeOfWorkspace(ws) };
}

/**
 * This PC's terminals that a group takes, then the paired computers', each with the mark its row in the list has.
 * @param {(t: Listed) => boolean} takes
 * @param {typeof listActivityOf} [activityIn] what a terminal here is doing
 * @returns {{ here: GroupRow[], there: GroupRow[] }}
 */
function terminalRows(takes, activityIn = listActivityOf) {
  const here = listedTabs().map(at => ({ ...at, activity: activityIn(at.tab) }))
    .filter(({ tab, activity }) => takes({ activity: activity?.kind ?? null, agent: !!runningAgent(tab) }))
    .map(({ ws, tab, activity }) => ({ go: GO.tab, id: tab.id, icon: tabBadgeHtml(tab), name: shownName(tab), what: ws.name, end: activityHtml(activity, MINI_ACTIVITY), place: placeOfWorkspace(ws), works: isWorking(activity?.kind) }));
  // A paired computer's terminal with an agent has the agent's icon.
  const there = remoteTerminalsByComputer().filter(({ t }) => takes({ activity: t.activity ?? null, agent: Object.hasOwn(AGENTS, t.icon ?? '') }))
    .map(r => ({ go: GO.remote, id: r.pc.id, more: `data-pane="${escapeHtml(r.t.id)}"`, icon: badgeHtml({ icon: r.t.icon ?? '' }), name: r.t.title, ...remotePlace(r), end: activityOfRemote(r.t), works: isWorking(r.t.activity) }));
  return { here, there };
}

/** The terminals a group takes, all of them. @param {(t: Listed) => boolean} takes @returns {() => GroupRow[]} */
const rowsOfTerminals = takes => () => {
  const { here, there } = terminalRows(takes);
  return [...here, ...there];
};

/** The done cards that wait, but for one in the chat of a terminal that is listed for itself: its row leads there. @param {GroupRow[]} listed @returns {GroupRow[]} */
function cardRows(listed) {
  return waitingCards().filter(({ tab, chat }) => chat !== tab || !listed.some(row => row.id === tab.id)).map(({ tab, says }) => {
    const ws = wsById(tab.wsId);
    return { go: GO.tab, id: tab.id, more: `${CARD_ROW}="${escapeHtml(tab.id)}"`, icon: tabBadgeHtml(tab), name: shownName(tab), what: ws?.name ?? '',
      end: activityHtml({ kind: ACTIVITY.needs, title: says }, MINI_ACTIVITY), place: placeOfWorkspace(ws) };
  });
}

/** @returns {GroupRow[]} */
function waitingRows() {
  // By what the agents themselves ask: the cards have rows of their own.
  const { here, there } = terminalRows(t => t.activity === ACTIVITY.needs, activityOf);
  const runs = liveRuns().filter(run => asksOf(run).length).map(runRow);
  return [...here, ...cardRows(here), ...questionRows(), ...runs, ...there];
}

/** The questions agents asked through Termilly that wait for an answer (js/questions.js): a click opens the notification center on one. @returns {GroupRow[]} */
function questionRows() {
  return waitingQuestions().map(q => {
    const tab = q.tabId ? state.tabs.get(q.tabId) : null, ws = state.workspaces.find(w => w.id === tab?.wsId);
    return { go: GO.question, id: q.id, icon: tab ? tabBadgeHtml(tab) : iconHtml(ICONS.ask), name: q.title, what: ws?.name ?? '', end: NEEDS_HTML, place: placeOfWorkspace(ws) };
  });
}

/** The schedules that are on, by when they run next. @returns {GroupRow[]} */
const comingRows = () => schedules().filter(s => s.on && s.nextAt)
  .sort((a, b) => /** @type {number} */ (a.nextAt) - /** @type {number} */ (b.nextAt))
  .map(s => ({ go: GO.schedule, id: s.id, icon: iconHtml(ICONS.clock), name: s.name, end: endHtml(describeAt(s.nextAt, Date.now())), place: placeOfSchedule(s) }));

/** @returns {GroupRow[]} */
const runRows = () => liveRuns().map(runRow);

/** @returns {GroupRow[]} */
const pullRows = () => listedPulls().map(p => ({ go: GO.pull, id: p.key, more: rootAttribute(p), icon: groupSignHtml(p), name: p.title, end: endHtml(`#${p.number}`), place: placeOfWorkspace(workspaceOfPull(p)) }));

/** Each port once, with the workspace of the terminal that listens on it. @returns {GroupRow[]} */
function portRows() {
  const seen = new Set();
  return listedTabs().flatMap(({ ws, tab }) => portsOf(tab).filter(port => !seen.has(port) && seen.add(port))
    .map(port => ({ go: GO.port, id: String(port), icon: iconHtml(ICONS.port), name: `localhost:${port}`, what: ws.name, end: `<span class="sg-end sg-open">${ICONS.launch}</span>`, place: placeOfWorkspace(ws) })));
}

/** Each repository with changes once, under the first workspace in it. @returns {GroupRow[]} */
function changeRows() {
  const seen = new Set();
  return state.workspaces.flatMap(ws => {
    const repo = workspaceRepo(ws);
    if (!repo?.changed || seen.has(repo.root)) return [];
    seen.add(repo.root);
    const branch = repo.detached ? DETACHED_LABEL : repo.branch ?? '';
    return [{ go: GO.repo, id: /** @type {string} */ (ws.cwd), icon: iconHtml(ICONS.git), name: ws.name, what: branch, place: placeOfWorkspace(ws), under: branch || ws.name,
      end: endHtml(`${repo.changed} file${repo.changed === 1 ? '' : 's'}`) }];
  });
}

/** @returns {GroupRow[]} */
const closedRows = () => closedTerminals().filter(isAgentEntry).map(e => ({
  go: GO.closed, id: e.id, more: stepsFoldAttributes(e), icon: badgeHtml(state.profiles.find(p => p.id === e.profile) ?? null),
  name: e.customName ?? e.name ?? DEFAULT_TAB_TITLE, what: stepsShown(e) ? '' : e.wsName ?? '', end: endHtml(timeAgo(e.closedAt, { dates: false }), formatWhen(e.closedAt)) + previewIconHtml(e), place: placeOfClosed(e),
  steps: { open: stepsShown(e), previewed: previewShown(e), html: stepsHtml(e) },
}));

/** @type {Record<string, () => GroupRow[]>} */
const ROWS = {
  [GROUP.waiting]: waitingRows,
  [GROUP.working]: rowsOfTerminals(t => isWorking(t.activity)), [GROUP.done]: rowsOfTerminals(t => t.activity === ACTIVITY.done),
  [GROUP.agents]: rowsOfTerminals(t => t.agent), [GROUP.shells]: rowsOfTerminals(t => !t.agent),
  [GROUP.coming]: comingRows, [GROUP.runs]: runRows, [GROUP.pulls]: pullRows,
  [GROUP.ports]: portRows, [GROUP.changes]: changeRows, [GROUP.closed]: closedRows,
};

/** A group's rows, all of them. @param {string} group */
export const rowsOf = group => ROWS[group]();
