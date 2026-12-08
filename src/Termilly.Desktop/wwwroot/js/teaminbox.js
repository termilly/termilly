// @ts-check
// Agent teams in the notification center (js/inboxpanel.js): what waits on the user in a run (a plan, a question, a
// task to accept, a member that stopped without a report) is a Needs you row, answered right there; a run's history
// rows (js/teamevents.js) keep their buttons (Show the summary, Retry, Go on) while their ask is open. A row names its
// run and who in it said it; a click on it opens the run's page, on its Summary for what finished.

import { escapeHtml } from './ui.js';
import { emit, EVENTS } from './store.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_INBOX, TEAM_ACTION } from './constants.js';
import { teamAction, runById, isAnswered } from './teamstate.js';
import { nameOf } from './teamviews.js';
import { showSummary } from './teamrun.js';
import { goalDetailsHtml } from './teamsummary.js';
import { planCardHtml } from './teamplan.js';
import { checkAnswer } from './teamcheck.js';
import { acceptLook, acceptShort, autoAcceptHtml, taskOf, ACCEPT_ACT, VIEW_CHANGES } from './teamaccept.js';
import { viewChanges } from './teamacceptact.js';
import { abortRun } from './teamplanact.js';
import { teamAsks } from './inbox.js';
import { STATUS } from './inboxhistory.js';
import { whoOf, teamAskKey, TEAM_OPEN, TEAM_SUMMARY } from './teamevents.js';
import { ageHtml, teamFromHtml } from './inboxrows.js';
import { DOT } from './inboxgroups.js';

/** Open a run's page, or its Summary: buttons' actions besides TEAM_ACTION. */
const OPEN = TEAM_OPEN;
const SUMMARY = TEAM_SUMMARY;

/** A reply's button, and its field's hint where nothing more is to say. */
const REPLY = 'Reply';
/** The button that reminds a member to report: an answer with no words. */
const REMIND = 'Remind it';
const REMIND_AS = 'data-choice=""';
/** What a reply's field says for mock-ups to pick from, and for a task with no report. */
const HINT = Object.freeze({ design: 'Which one, and why', noReport: 'Or tell it something' });

/** Replies being typed, by item: the notification center draws again often. @type {Map<string, string>} */
const drafts = new Map();

/** Plans whose tasks are unfolded, by item. @type {Set<string>} */
const openPlans = new Set();

/** Folds or unfolds a plan's tasks. @param {string} id the plan's item */
export function togglePlanTasks(id) {
  if (!openPlans.delete(id)) openPlans.add(id);
}

/**
 * Keeps a reply as it's typed.
 * @param {HTMLElement} box
 */
export function keepTeamDraft(box) {
  if (box.dataset.teamText) drafts.set(box.dataset.teamText, /** @type {HTMLInputElement} */ (box).value);
}

/**
 * What you can do about an ask here.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
function toolsHtml(run, item) {
  const at = `data-team-run="${escapeHtml(run.id)}" data-team-item="${escapeHtml(item.id)}"`;
  const act = (/** @type {string} */ action, /** @type {string} */ label, extra = '', primary = false) => `<button class="btn small${primary ? ' primary' : ''}" data-team-act="${action}" ${at} data-f="team-${escapeHtml(action)}-${escapeHtml(item.id)}-${escapeHtml(label)}" ${extra}>${escapeHtml(label)}</button>`;
  const accept = () => {
    const { cls, attrs, inside } = acceptLook(item, 'Accept');
    return `<button class="btn small${cls}" data-team-act="${TEAM_ACTION.land}" ${at} data-f="team-${TEAM_ACTION.land}-${escapeHtml(item.id)}" data-task="${item.task}"${attrs}>${inside}</button>`;
  };
  const open = act(OPEN, item.kind === TEAM_INBOX.plan ? 'Open the plan' : 'Open run');
  const reply = (/** @type {string} */ hint) => `<input class="field inbox-reply" data-team-text="${escapeHtml(item.id)}" data-f="team-reply-${escapeHtml(item.id)}" placeholder="${hint}" value="${escapeHtml(drafts.get(item.id) ?? '')}">${act(TEAM_ACTION.answer, REPLY)}`;
  const choices = () => item.choices.map(c => act(TEAM_ACTION.answer, c, `data-choice="${escapeHtml(c)}"`, c === item.recommended)).join('');
  switch (item.kind) {
    case TEAM_INBOX.land:
      return accept() + act(ACCEPT_ACT.changes, VIEW_CHANGES, `data-task="${item.task}"`) + open
        + autoAcceptHtml(run, { label: 'Auto accept for this run', cls: 'inbox-team-auto', act: action => `data-team-act="${action}" ${at} data-f="team-auto-${escapeHtml(item.id)}"` });
    case TEAM_INBOX.goal: return act(SUMMARY, 'Show the summary', '', true);
    case TEAM_INBOX.cost:
    case TEAM_INBOX.stuck: return act(TEAM_ACTION.unpause, 'Go on', '', true) + open;
    case TEAM_INBOX.failed: return act(TEAM_ACTION.retry, 'Retry', `data-task="${item.task}"`, true) + open;
    // Approve here takes the Orchestrator's suggestions for its questions; Open the plan to answer them yourself.
    case TEAM_INBOX.plan: return act(TEAM_ACTION.approve, 'Approve', '', true) + open + act(TEAM_ACTION.abort, 'Abort', 'data-danger');
    case TEAM_INBOX.question:
      // Each choice in full, one under another: an agent's choices are sentences, read without the terminal.
      return (item.choices.length ? `<div class="team-choices">${choices()}</div>` : '') + reply(REPLY);
    // Mock-ups to pick from, and a task with no report: answered in words here, as on the run's page (js/teamrun.js).
    case TEAM_INBOX.design: return reply(HINT.design) + open;
    case TEAM_INBOX.noReport: return act(TEAM_ACTION.answer, REMIND, REMIND_AS) + reply(HINT.noReport) + open;
    case TEAM_INBOX.check: return choices() + open;
    case TEAM_INBOX.limit: return choices() + act(TEAM_ACTION.closeForNow, 'Close for now') + open;
    default: return open;
  }
}

/**
 * The plan in short under a plan's row (js/teamplan.js).
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
const planHtml = (run, item) => (item.kind === TEAM_INBOX.plan ? `<div class="inbox-team-body">${planCardHtml(run, item, openPlans.has(item.id))}</div>` : '');

/**
 * What an ask says: a task to accept is named, with what Accept does under it; a plan's card says it all;
 * the rest say their own words.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
function detailHtml(run, item) {
  if (item.kind === TEAM_INBOX.plan) return '';
  const task = item.kind === TEAM_INBOX.land ? taskOf(run, item) : null;
  if (!task) return `<span class="inbox-detail">${escapeHtml(item.text)}</span>`;
  return `<span class="inbox-detail"><span class="tm-tnum">#${task.number}</span> ${escapeHtml(task.title)}</span><span class="inbox-team-sub">${escapeHtml(acceptShort(run, task))}</span>`;
}

/**
 * What waits on the user in team runs, as Needs you rows: a click opens the run, its buttons answer it.
 * @returns {import('./inboxgroups.js').Entry[]}
 */
export function teamAskEntries() {
  return teamAsks().map(({ run, item }) => {
    const at = Date.parse(item.at) || 0;
    const key = teamAskKey(run.id, item.id);
    const html = `<div class="inbox-row inbox-team-row${item.kind === TEAM_INBOX.question ? ' inbox-team-question' : ''}" data-key="${escapeHtml(key)}"><button class="inbox-item unread" data-team-act="${OPEN}" data-team-run="${escapeHtml(run.id)}" data-f="${escapeHtml(key)}:i">
      <span class="inbox-text"><span class="inbox-title">${teamFromHtml(run.name, whoOf(run, item, nameOf))}${ageHtml(at)}</span>${detailHtml(run, item)}</span>
    </button>${planHtml(run, item)}<div class="inbox-answer inbox-team-tools">${toolsHtml(run, item)}</div></div>`;
    return { at, html, key, status: STATUS.needs, tabId: null, dot: DOT.ask, unread: true, waiting: true };
  });
}

/**
 * A run's history row's buttons while its ask is still open, and the goal's numbers for a run that looks done.
 * @param {{ run: string, item?: string }} team
 */
export function teamRowExtraHtml(team) {
  const run = runById(team.run);
  const item = run && team.item ? run.inbox.find(i => i.id === team.item && i.forYou && !isAnswered(i)) : null;
  if (!run || !item) return '';
  const goal = item.kind === TEAM_INBOX.goal && run.summary ? goalDetailsHtml(run) : '';
  return `${goal ? `<div class="inbox-team-goal">${goal}</div>` : ''}<div class="inbox-answer inbox-team-tools">${toolsHtml(run, item)}</div>`;
}

/**
 * A click on a team row or one of its buttons.
 * @param {HTMLElement} el
 */
export function teamFeedClick(el) {
  const runId = el.dataset.teamRun ?? '';
  const action = el.dataset.teamAct ?? '';
  const run = runById(runId);
  if (!run) return;
  if (action === SUMMARY) showSummary(runId);
  if (action === TEAM_ACTION.abort) return void abortRun(run);
  if (action === OPEN || action === SUMMARY) return void emit(EVENTS.openRun, runId);
  const item = el.dataset.teamItem;
  const field = /** @type {HTMLInputElement | null} */ (item ? el.parentElement?.querySelector(`[data-team-text="${item}"]`) ?? null : null);
  const plan = action === TEAM_ACTION.approve ? run.inbox.find(i => i.id === item) : null;
  const text = plan ? checkAnswer(run, plan) : el.dataset.choice ?? field?.value.trim() ?? '';
  // Nothing typed: the field takes the keys. A button with a choice of its own answers as it is, even with no words.
  if (action === TEAM_ACTION.answer && !text && el.dataset.choice === undefined) return field?.focus();
  const task = el.dataset.task ? Number(el.dataset.task) : undefined;
  if (action === ACCEPT_ACT.changes && task) return viewChanges(run, task);
  teamAction(runId, action, { item, text, task }).then(() => { if (item) drafts.delete(item); }).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
}
