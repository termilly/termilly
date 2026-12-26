// @ts-check
// Agent team runs in the sidebar's list (js/sidebar.js): each run is a row of the workspace it was started in, after
// that workspace's terminals, with its progress or how much waits on you. Unfolded, its members that have started are
// listed under it with what each does now, so several runs can be watched without opening them. A click opens the run's
// page (js/teampage.js).

import { state, on, emit, persist, newWorkspaceInFront, EVENTS, ACTIVITY } from './store.js';
import { escapeHtml, activityHtml, ICONS, MINI_ACTIVITY } from './ui.js';
import { showMenu, SEPARATOR } from './popups.js';
import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { targetOf } from './dom.js';
import { TEAM_TASK_STATE, MEMBER_STATE, RUN_STATE, TEAM_ACTION, AGENT_STATE } from './constants.js';
import { teams, runsOf, asksOf, runById, teamAction } from './teamstate.js';
import { agentBadge, runIconHtml, TEAM_ICON, DOING } from './teamviews.js';
import { showsLine, fileLine } from './agentline.js';
import { memberDoing } from './teamrun.js';
import { runDoneHtml, runMembersHtml } from './teamrundone.js';
import { memberTab, showMember } from './teamterminals.js';
import { runLockHtml } from './teamallow.js';
import { countCircleHtml, COUNT_KIND } from './countcircles.js';
import { limitClockHtml, waitingText, waitsText } from './teamlimits.js';
import { draftName, draftWorkspace, discardDraft } from './teamstartform.js';

const PERCENT = 100;
/** A run's row in the list, and the row of a run being started. */
const RUN_ROW = '.run-row';
/** A run being started's row: it opens its start page again; its x puts the draft away. */
const DRAFT_ROW = '[data-run-draft]';
const DRAFT_CLOSE = '[data-run-draft-close]';
/** A draft's name in the list before it has a caption or a goal. */
const NEW_RUN = 'New team run';
const CHEVRON = '<svg viewBox="0 0 12 12"><path d="M4.5 3L7.5 6 4.5 9"/></svg>';

/** Whether the team page covers the terminals now (not while it's out in a window of its own). */
const teamPageInFront = () => !!state.teamPage && !state.teamPage.away;

/** Whether a page covers the terminals now: the team page or New workspace. */
export const pageInFront = () => teamPageInFront() || newWorkspaceInFront();

/** The run whose page covers the terminals now, if one does: Minimal names it where it names the workspace. */
export const runInFront = () => (teamPageInFront() && state.teamPage?.run ? runById(state.teamPage.run) : null);

/**
 * How much waits on you in a workspace's runs: shown on its row while it's folded.
 * @param {Workspace} ws
 */
export const waitingIn = ws => runsOf(ws).reduce((n, run) => n + asksOf(run).length, 0);

/** @param {string} run */
const isUnfolded = run => state.teamRows.unfolded.includes(run);

/**
 * What a run's row shows on its right: how much waits on you, else until when it waits for a usage limit, else how many of its tasks are accepted.
 * @param {import('./teamstate.js').TeamRun} run
 */
export function runProgressHtml(run) {
  const asks = asksOf(run).length;
  if (asks) return countCircleHtml(COUNT_KIND.needs, asks, `${asks} need${asks === 1 ? 's' : ''} you`);
  const clock = limitClockHtml(run);
  if (clock || !run.tasks.length) return clock;
  const landed = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
  return `<span class="tm-progress" title="${landed} of ${run.tasks.length} tasks accepted"><i><b style="width:${Math.round((landed / run.tasks.length) * PERCENT)}%"></b></i>${landed}/${run.tasks.length}</span>`;
}

/**
 * What a working member's agent does now, as its terminal's activity line says it; null when there's none to show.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunMember} m
 */
function liveLine(run, m) {
  const tab = m.state === MEMBER_STATE.working ? memberTab(run.id, m.id) : null;
  return tab?.agent?.state === AGENT_STATE.working && showsLine(tab) ? tab.agent.line ?? null : null;
}

/**
 * A member's mark: it works (unless Settings turned the spinner off), or needs you.
 * @param {import('./teamstate.js').RunMember} m
 */
function memberMarkHtml(m) {
  if (m.state === MEMBER_STATE.asking) return activityHtml({ kind: ACTIVITY.needs, title: DOING.needsYou }, MINI_ACTIVITY);
  const spins = m.state === MEMBER_STATE.working && state.settings.interface.showActivity !== false;
  return spins ? activityHtml({ kind: ACTIVITY.spin, title: DOING.working }, MINI_ACTIVITY) : '';
}

/**
 * A member under its run: who, its task's number and what it does now or that it needs you, else what it's at. The
 * tooltip has the task's name and state, and the whole line.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').RunMember} m
 */
export function memberRowHtml(run, m) {
  const at = waitsText(run, m) || m.doing || memberDoing(run, m);
  const line = liveLine(run, m);
  const now = m.state === MEMBER_STATE.asking ? DOING.needsYou : line && fileLine(line);
  const task = run.tasks.find(t => t.number === m.task);
  const title = [`${m.name}: ${at}`, task?.title, line].filter(Boolean).join('\n');
  return `<button class="tab-row run-member st-${m.state}" data-run-member="${escapeHtml(m.id)}" data-run="${escapeHtml(run.id)}" title="${escapeHtml(title)}">
    ${agentBadge(m.agent)}<span class="name">${escapeHtml(m.name)}</span>${now && task ? `<span class="run-num">#${task.number}</span>` : ''}<span class="run-doing${line ? ' live' : ''}">${escapeHtml(now || at)}</span>${memberMarkHtml(m)}</button>`;
}

/**
 * A run's row, and its started members under it when it's unfolded.
 * @param {import('./teamstate.js').TeamRun} run
 */
function runRowHtml(run) {
  const open = isUnfolded(run.id);
  const shown = state.teamPage?.run === run.id;
  const started = run.members.filter(m => m.state !== MEMBER_STATE.off && memberTab(run.id, m.id));
  const id = escapeHtml(run.id);
  const asks = asksOf(run).length > 0;
  const members = open ? runMembersHtml(run, started.map(m => memberRowHtml(run, m)).join('')) : '';
  return `<div class="tab-row run-row${shown ? ' focused' : ''}${open ? ' open' : ''}${asks ? ' asks' : ''}" data-run="${id}" role="button" tabindex="-1" title="${escapeHtml(`${run.name}: ${run.team.name}, in ${run.folder}`)}">
      <button class="ws-chev run-chev" data-run-fold="${id}" title="${open ? 'Hide its members' : 'Show its members'}" tabindex="-1">${CHEVRON}</button>
      ${runIconHtml(run, asks)}<span class="name">${escapeHtml(run.name)}</span>${runLockHtml(run)}<span class="chips">${runProgressHtml(run)}${runDoneHtml(run)}</span></div>
    ${members ? `<div class="run-members">${members}</div>` : ''}`;
}

/**
 * A workspace's runs as rows, after its terminals; a new run being started in it shows as a row too.
 * @param {Workspace} ws
 */
export function runRowsHtml(ws) {
  return `${draftRowHtml(ws)}${runsOf(ws).map(runRowHtml).join('')}`;
}

/**
 * The row of a run being started in a workspace: while its page shows, and after the page moves on, until the draft is
 * started or put away by its x. It's named by its caption, else the goal's first words.
 * @param {Workspace} ws
 */
function draftRowHtml(ws) {
  const shown = state.teamPage?.start === ws.id;
  if (!shown && draftWorkspace() !== ws.id) return '';
  const id = escapeHtml(ws.id);
  const close = shown ? '' : `<span class="chips"><button class="ws-new" data-run-draft-close="${id}" title="Put this draft away" tabindex="-1">${ICONS.close}</button></span>`;
  return `<div class="tab-row run-row new${shown ? ' focused' : ''}" data-run-draft="${id}" role="button" tabindex="-1">${runIconHtml(null)}<span class="name">${escapeHtml(draftName() || NEW_RUN)}</span>${close}</div>`;
}

/**
 * A click in the list on a run's row, its chevron or one of its members; true when it was one.
 * @param {MouseEvent} e
 */
export function onRunClick(e) {
  const target = targetOf(e);
  const closeDraft = /** @type {HTMLElement | null} */ (target.closest(DRAFT_CLOSE))?.dataset.runDraftClose;
  if (closeDraft) return discardDraft(closeDraft), true;
  const draft = /** @type {HTMLElement | null} */ (target.closest(DRAFT_ROW))?.dataset.runDraft;
  if (draft) return emit(EVENTS.startRun, draft), true;
  const fold = /** @type {HTMLElement | null} */ (target.closest('[data-run-fold]'))?.dataset.runFold;
  if (fold) {
    state.teamRows.unfolded = isUnfolded(fold) ? state.teamRows.unfolded.filter(r => r !== fold) : [...state.teamRows.unfolded, fold];
    persist();
    emit(EVENTS.teamPage);
    return true;
  }
  const row = /** @type {HTMLElement | null} */ (target.closest('[data-run]'));
  if (!row?.dataset.run) return !!target.closest(RUN_ROW);
  emit(EVENTS.openRun, row.dataset.run);
  const member = runById(row.dataset.run)?.members.find(m => m.id === row.dataset.runMember);
  if (member && !member.shown) showMember(row.dataset.run, member.id, true);
  return true;
}

/**
 * Does something in a run from its row's menu, and says why not when the host refuses.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {string} action
 */
const act = (run, action) => teamAction(run.id, action).catch(e => showToast({ text: /** @type {Error} */ (e).message, state: TOAST.failed }));

/**
 * Deletes a run once you've said so: its terminals close and it leaves the list.
 * @param {import('./teamstate.js').TeamRun} run
 */
async function deleteRun(run) {
  if (await confirmDialog({ title: `Delete ${run.name}?`, body: 'Its terminals close. The team branch and its worktrees stay.', confirm: DELETE_RUN_LABEL })) act(run, TEAM_ACTION.delete);
}

const DELETE_RUN_LABEL = 'Delete run';

/**
 * A right-click in the list on a run's row or one of its members: the run's own menu; true when it was one.
 * @param {MouseEvent} e
 */
export function onRunMenu(e) {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-run]'));
  const run = row?.dataset.run ? runById(row.dataset.run) : null;
  if (!run) return !!targetOf(e).closest(RUN_ROW);
  const closed = run.state === RUN_STATE.closed;
  showMenu([
    { label: 'Open run', icon: TEAM_ICON, action: () => emit(EVENTS.openRun, run.id) },
    closed ? { label: 'Resume', icon: ICONS.play, action: () => act(run, TEAM_ACTION.resume) }
      : { label: 'Close for now', icon: ICONS.close, action: () => act(run, TEAM_ACTION.closeForNow) },
    SEPARATOR,
    { label: DELETE_RUN_LABEL, icon: ICONS.trash, danger: true, action: () => deleteRun(run) },
  ], { x: e.clientX, y: e.clientY });
  return true;
}

/**
 * A workspace's runs as rows of a menu (Minimal's workspace list, js/dock.js, where there's no sidebar): each opens
 * its page, and says how much waits on you, else how far it is.
 * @param {Workspace} ws
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const runMenuRows = ws => runsOf(ws).map(run => {
  const asks = asksOf(run).length;
  const landed = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
  return {
    label: run.name, icon: TEAM_ICON, picked: teamPageInFront() && state.teamPage?.run === run.id,
    hint: asks ? `${asks} need${asks === 1 ? 's' : ''} you` : waitingText(run) || (run.tasks.length ? `${landed}/${run.tasks.length}` : ''),
    title: `Team run in ${ws.name}`, action: () => emit(EVENTS.openRun, run.id),
  };
});

// Runs that are gone from the host are forgotten as unfolded, once the host's runs are in.
on(EVENTS.teams, () => {
  const kept = state.teamRows.unfolded.filter(id => runById(id));
  if (!teams.loaded || kept.length === state.teamRows.unfolded.length) return;
  state.teamRows.unfolded = kept;
  persist();
});
