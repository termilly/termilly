// @ts-check
// A run page's bar (js/teampage.js, js/teamrunwindows.js), in two rows: what the run is and what you can do with it
// (name, state and cost, Pause, Close for now), then where it works and how you look at it (team, folder, branch, and
// Map, Line, Plan or Summary). One row held all of it, and the folder and branch shrank to a letter.
import { escapeHtml, ICONS } from './ui.js';
import { TEAM_ACTION, RUN_STATE, START_CHECK } from './constants.js';
import { asksOf } from './teamstate.js';
import { iconHtml, runPlaceHtml, TEAM_ICON } from './teamviews.js';
import { autoAcceptHtml } from './teamaccept.js';
import { allowEverythingHtml } from './teamallow.js';
import { RUN_VIEW, viewOf, viewBeforeStart } from './teamrunview.js';
import { waitingText } from './teamlimits.js';

/** What the page does itself with a click here (besides TEAM_ACTION, which the host does). */
export const PAGE_ACT = Object.freeze({ ownWindow: 'ownWindow', needs: 'needs', cancelRun: 'cancelRun' });
/** Cancel's button, and the confirm button of its question (js/teamcancel.js). */
export const CANCEL_RUN_LABEL = 'Cancel run';
/** How each run state reads in the bar. @type {Readonly<Record<string, string>>} */
const STATE_WORD = Object.freeze({
  [RUN_STATE.planning]: 'Planning', [RUN_STATE.planReady]: 'Plan waits for you', [RUN_STATE.running]: 'Building',
  [RUN_STATE.paused]: 'Paused', [RUN_STATE.closed]: 'Closed for now', [RUN_STATE.finished]: 'Finished', [RUN_STATE.done]: 'Done',
});
/** How a run with its summary in reads in the bar, until it's finished. */
const READY_TO_FINISH = 'Ready to finish';
/** The dot's look while the run only waits: not lit. */
const WAITS = 'waiting';
/** Each row's class; the second only when it has something in it. */
const ROW = 'tm-bar-row';

/** Whether a run that's on has no task started yet, as the check still runs on its starting branch. @param {import('./teamstate.js').TeamRun} run */
const checksFirst = run => run.state === RUN_STATE.running && run.startCheck?.state === START_CHECK.running;

/**
 * The state and cost, together: a dot that's lit while the run works, then how much it has spent of its limit.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {boolean} live
 */
function statusHtml(run, live) {
  const limit = run.team.costLimit > 0 ? ` of $${run.team.costLimit.toFixed(0)}` : '';
  const waits = waitingText(run);
  const word = run.summary && live ? READY_TO_FINISH : waits || (checksFirst(run) ? `Checking ${run.baseBranch} first` : STATE_WORD[run.state] ?? run.state);
  return `<span class="tm-status" data-state="${waits ? WAITS : escapeHtml(run.state)}"><i class="tm-status-dot"></i>${escapeHtml(word)}<span class="tm-status-cost">$${run.cost.toFixed(2)}${limit}</span></span>`;
}

/**
 * What you can do with the run from its bar: what waits on you, Auto accept, Allow everything, Pause or Go on, Abort or Cancel run, Close for now or Resume.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {boolean} away the page is in a window of its own
 * @param {boolean} live
 */
function actionsHtml(run, away, live) {
  const waiting = asksOf(run).length;
  const pause = run.state === RUN_STATE.running ? `<button class="btn" data-tm="${TEAM_ACTION.pause}">Pause</button>`
    : run.state === RUN_STATE.paused ? `<button class="btn" data-tm="${TEAM_ACTION.unpause}">Go on</button>` : '';
  // While the Orchestrator plans there's no plan to Abort beside yet: Abort is in the bar.
  const abort = run.state === RUN_STATE.planning ? `<button class="btn" data-tm="${TEAM_ACTION.abort}">Abort</button>` : '';
  // Once tasks are built Abort is refused: Cancel run stops the run and keeps what it built.
  const building = run.state === RUN_STATE.running || run.state === RUN_STATE.paused;
  const cancel = building ? `<button class="btn" data-tm="${PAGE_ACT.cancelRun}">${CANCEL_RUN_LABEL}</button>` : '';
  const close = run.state === RUN_STATE.closed ? `<button class="btn primary" data-tm="${TEAM_ACTION.resume}">Resume</button>`
    : live ? `<button class="btn" data-tm="${TEAM_ACTION.closeForNow}">Close for now</button>` : '';
  // In its own window what waits on you is on the page; in the main one it's in the notification center.
  const chip = waiting && !away ? `<button class="tm-chip-needs" data-tm="${PAGE_ACT.needs}" title="Answer in the notification center">${iconHtml(ICONS.bell)}${waiting} need${waiting === 1 ? 's' : ''} you</button>` : '';
  const own = away ? '' : `<button class="pane-btn" data-tm="${PAGE_ACT.ownWindow}" title="Move to its own window">${ICONS.detach}</button>`;
  const auto = autoAcceptHtml(run, { label: 'Auto accept', cls: 'tm-bar-auto', act: action => `data-tm="${action}"` });
  return `<span class="files-tools tm-head-tools">${chip}${auto}${allowEverythingHtml(run)}${pause}${abort}${cancel}${close}${own}</span>`;
}

/**
 * Map, Line, Plan and Summary. On its Summary only finishing the run is left: no switch to how it ran. Before it
 * starts there's one view: no switch.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {boolean} plan a plan is in front
 */
function viewsHtml(run, plan) {
  const mode = viewOf(run.id).mode;
  if ((run.summary && mode === RUN_VIEW.summary) || viewBeforeStart(run, plan)) return '';
  const seg = (/** @type {string} */ view, /** @type {string} */ label) => `<button data-tm="${view}" class="${mode === view ? 'on' : ''}">${label}</button>`;
  return `<span class="seg tm-switch">${plan ? seg(RUN_VIEW.plan, 'Plan') : ''}${seg(RUN_VIEW.map, 'Map')}${seg(RUN_VIEW.line, 'Line')}${run.summary ? seg(RUN_VIEW.summary, 'Summary') : ''}</span>`;
}

/**
 * The page's bar for a run.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ away: boolean, plan: boolean }} where away: the page is in a window of its own; plan: a plan is in front
 */
export function runBarHtml(run, { away, plan }) {
  const live = run.state !== RUN_STATE.done && run.state !== RUN_STATE.finished;
  // Over the plan, the plan shows where it works.
  const { mode } = viewOf(run.id);
  const place = runPlaceHtml(run, mode === RUN_VIEW.readPlan || (plan && mode === RUN_VIEW.plan));
  const views = viewsHtml(run, plan);
  const second = place || views ? `<div class="${ROW} tm-bar-sub"><span class="tm-meta">${place}</span>${views}</div>` : '';
  // The whole title when there is one: the name is cut short for branches and folders.
  const title = escapeHtml(run.title?.trim() || run.name);
  return `<div class="${ROW}"><span class="title-icon">${TEAM_ICON}</span><span class="files-title tm-run-name" title="${title}">${title}</span>
    ${statusHtml(run, live)}${actionsHtml(run, away, live)}</div>${second}`;
}
