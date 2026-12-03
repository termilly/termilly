// @ts-check
// The notification center's Teams tab (js/inboxpanel.js): a group per run with what waits on you, answered right there
// (Accept, a question's choices, a reply), what its members said to each other below, and Open for the run's page.

import { escapeHtml } from './ui.js';
import { emit, EVENTS } from './store.js';
import { showToast, TOAST } from './toasts.js';
import { TEAM_INBOX, TEAM_ACTION, TEAM_TASK_STATE } from './constants.js';
import { liveRuns, needsYou, teamAction, runById } from './teamstate.js';
import { nameOf, iconHtml, TEAM_ICON } from './teamviews.js';
import { showSummary } from './teamrun.js';
import { goalDetailsHtml } from './teamsummary.js';
import { planCardHtml } from './teamplan.js';
import { abortRun } from './teamplanact.js';

/** Open a run's page, or its Summary: buttons' actions besides TEAM_ACTION. */
const OPEN = 'open';
const SUMMARY = 'summary';
/** What members said to each other, shown under a run. */
const BETWEEN = 3;

/** A reply's button, and its field's hint where nothing more is to say. */
const REPLY = 'Reply';
/** The button that reminds a member to report: an answer with no words. */
const REMIND = 'Remind it';
const REMIND_AS = 'data-choice=""';
/** What a reply's field says for mock-ups to pick from, and for a task with no report. */
const HINT = Object.freeze({ design: 'Which one, and why', noReport: 'Or tell it something' });

/** Replies being typed, by item: the notification center draws again often. @type {Map<string, string>} */
const drafts = new Map();

/**
 * Keeps a reply as it's typed.
 * @param {HTMLElement} box
 */
export function keepTeamDraft(box) {
  if (box.dataset.teamText) drafts.set(box.dataset.teamText, /** @type {HTMLInputElement} */ (box).value);
}

/** How many things wait on you in teams: the tab's count. */
export const teamsWaiting = () => needsYou().length;

/**
 * One thing waiting on you, with what you can do about it here.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
function rowHtml(run, item) {
  const at = `data-team-run="${escapeHtml(run.id)}" data-team-item="${escapeHtml(item.id)}"`;
  const act = (/** @type {string} */ action, /** @type {string} */ label, extra = '', primary = false) => `<button class="btn${primary ? ' primary' : ''}" data-team-act="${action}" ${at} ${extra}>${escapeHtml(label)}</button>`;
  const open = act(OPEN, item.kind === TEAM_INBOX.plan ? 'Open the plan' : 'Open run');
  const reply = (/** @type {string} */ hint) => `<input class="field" data-team-text="${escapeHtml(item.id)}" data-f="team-reply-${escapeHtml(item.id)}" placeholder="${hint}" value="${escapeHtml(drafts.get(item.id) ?? '')}">${act(TEAM_ACTION.answer, REPLY)}`;
  const tools = (() => {
    switch (item.kind) {
      case TEAM_INBOX.land: return act(TEAM_ACTION.land, 'Accept', `data-task="${item.task}"`, true) + open;
      case TEAM_INBOX.goal: return act(SUMMARY, 'Show the summary', '', true);
      case TEAM_INBOX.cost:
      case TEAM_INBOX.stuck: return act(TEAM_ACTION.unpause, 'Go on', '', true) + open;
      case TEAM_INBOX.failed: return act(TEAM_ACTION.retry, 'Retry', `data-task="${item.task}"`, true) + open;
      // Approve here takes the Orchestrator's suggestions for its questions; Open the plan to answer them yourself.
      case TEAM_INBOX.plan: return act(TEAM_ACTION.approve, 'Approve', '', true) + open + act(TEAM_ACTION.abort, 'Abort', 'data-danger');
      case TEAM_INBOX.question:
        return item.choices.map(c => act(TEAM_ACTION.answer, c, `data-choice="${escapeHtml(c)}"`, c === item.recommended)).join('') + reply(REPLY);
      // Mock-ups to pick from, and a task with no report: answered in words here, as on the run's page (js/teamrun.js).
      case TEAM_INBOX.design: return reply(HINT.design) + open;
      case TEAM_INBOX.noReport: return act(TEAM_ACTION.answer, REMIND, REMIND_AS) + reply(HINT.noReport) + open;
      default: return open;
    }
  })();
  return `<div class="inbox-team-row"><div class="inbox-team-from">${escapeHtml(nameOf(run, item.from))}${item.task ? ` <span class="tm-tnum">#${item.task}</span>` : ''}</div>
    ${bodyHtml(run, item)}<div class="inbox-team-tools">${tools}</div></div>`;
}

/**
 * What a row says: the goal's numbers, the plan in short, or the item's own words.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
function bodyHtml(run, item) {
  if (item.kind === TEAM_INBOX.goal && run.summary) return goalDetailsHtml(run);
  if (item.kind === TEAM_INBOX.plan) return planCardHtml(run);
  return `<div class="inbox-team-text">${escapeHtml(item.text)}</div>`;
}

/**
 * The Teams tab's groups, or a line saying nothing waits.
 * @param {(run: string) => string} memberRows what a run's members need you for in their own terminals (a command to
 *   allow, an error), as the notification center's rows
 */
export function teamsFeedHtml(memberRows = () => '') {
  const runs = liveRuns();
  if (!runs.length) return '<div class="inbox-empty">No team is running</div>';
  return runs.map(run => {
    const items = run.inbox.filter(i => i.forYou && !i.answer);
    const landed = run.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
    const between = run.messages.slice(-BETWEEN).map(m => `<div><b>${escapeHtml(nameOf(run, m.from))}</b> to ${escapeHtml(nameOf(run, m.to))}: ${escapeHtml(m.text)}</div>`).join('');
    return `<div class="inbox-team"><div class="inbox-team-head" data-team-act="${OPEN}" data-team-run="${escapeHtml(run.id)}">${iconHtml(TEAM_ICON)}${escapeHtml(run.name)}
      <span class="inbox-team-meta">${escapeHtml(run.team.name)} · ${landed}/${run.tasks.length}</span>${items.length ? `<span class="tm-need">${items.length}</span>` : ''}</div>
      ${items.map(i => rowHtml(run, i)).join('')}${memberRows(run.id)}${between ? `<div class="inbox-team-between">${between}</div>` : ''}</div>`;
  }).join('');
}

/**
 * A click on one of the Teams tab's buttons.
 * @param {HTMLElement} el
 */
export function teamFeedClick(el) {
  const runId = el.dataset.teamRun ?? '';
  const action = el.dataset.teamAct ?? '';
  if (action === SUMMARY && runById(runId)) showSummary(runId);
  const run = runById(runId);
  if (action === TEAM_ACTION.abort && run) return void abortRun(run);
  if (action === OPEN || action === SUMMARY || !runById(runId)) return void (runById(runId) && emit(EVENTS.openRun, runId));
  const item = el.dataset.teamItem;
  const field = /** @type {HTMLInputElement | null} */ (item ? el.parentElement?.querySelector(`[data-team-text="${item}"]`) ?? null : null);
  const text = el.dataset.choice ?? field?.value.trim() ?? '';
  // Nothing typed: the field takes the keys. A button with a choice of its own answers as it is, even with no words.
  if (action === TEAM_ACTION.answer && !text && el.dataset.choice === undefined) return field?.focus();
  const task = el.dataset.task ? Number(el.dataset.task) : undefined;
  teamAction(runId, action, { item, text, task }).then(() => { if (item) drafts.delete(item); }).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
}
