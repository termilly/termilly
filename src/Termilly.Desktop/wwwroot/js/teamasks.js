// @ts-check
// What waits on you in a run, as the cards over its page (js/teamrun.js), and what's being typed in answer: the plan's
// field for a change reads the same drafts.

import { escapeHtml } from './ui.js';
import { TEAM_INBOX, TEAM_ACTION } from './constants.js';
import { goalDetailsHtml } from './teamsummary.js';
import { hasOrchestrator, changeFieldHtml, planRowsHtml } from './teamplan.js';
import { nameOf } from './teamviews.js';
import { RUN_VIEW } from './teamrunview.js';
import { acceptCardHtml } from './teamaccept.js';
import { isWritingBack } from './teamacceptact.js';
import { checkSaidHtml } from './teamcheck.js';

/** Replies being typed, by the item they answer: a redraw puts them back. @type {Map<string, string>} */
const drafts = new Map();

/** What's typed in a field on the page, by its key. @param {string} key */
export const draftOf = key => drafts.get(key) ?? '';

/** Forgets what was typed: it's sent. @param {string} key */
export const dropDraft = key => void drafts.delete(key);

/**
 * Keeps a reply as it's typed.
 * @param {HTMLElement} target
 */
export function keepDraft(target) {
  const item = target.dataset.tmText;
  if (item) drafts.set(item, /** @type {HTMLInputElement} */ (target).value);
}

/**
 * Something waiting on you, as a card: what it is, and what you can do.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').InboxItem} item
 */
export function askHtml(run, item) {
  if (item.kind === TEAM_INBOX.land) return acceptCardHtml(run, item, isWritingBack(item.id) ? draftOf(item.id) : null);
  const id = escapeHtml(item.id);
  const draft = escapeHtml(draftOf(item.id));
  const reply = (/** @type {string} */ hint) => `<span class="tm-reply"><input class="field" data-tm-text="${id}" placeholder="${hint}" value="${draft}"><button class="btn" data-tm="${TEAM_ACTION.answer}" data-item="${id}">Send</button></span>`;
  const choices = () => item.choices.map(c => `<button class="btn${c === item.recommended ? ' primary' : ''}" data-tm="${TEAM_ACTION.answer}" data-item="${id}" data-choice="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('');
  const body = (() => {
    switch (item.kind) {
      case TEAM_INBOX.plan:
        return `${planRowsHtml(run)}
          ${run.planNote ? `<div class="tm-plan-note">${escapeHtml(run.planNote)}</div>` : ''}
          <div class="tm-ask-tools">${hasOrchestrator(run) ? changeFieldHtml(id, draft, 'A change, or a question about it') : ''}
          <button class="btn primary" data-tm="${TEAM_ACTION.approve}">Approve the plan</button></div>`;
      case TEAM_INBOX.question:
        return `<div class="tm-ask-tools">${item.choices.length ? `<div class="team-choices">${choices()}</div>` : ''}${reply('Your answer')}</div>`;
      case TEAM_INBOX.goal:
        return `${goalDetailsHtml(run)}<div class="tm-ask-tools"><button class="btn primary" data-tm="${RUN_VIEW.summary}">Show the summary</button></div>`;
      case TEAM_INBOX.cost:
      case TEAM_INBOX.stuck:
        return `<div class="tm-ask-tools"><button class="btn primary" data-tm="${TEAM_ACTION.unpause}">Go on</button></div>`;
      case TEAM_INBOX.failed:
        return `<div class="tm-ask-tools"><button class="btn primary" data-tm="${TEAM_ACTION.retry}" data-task="${item.task}">Retry</button></div>`;
      case TEAM_INBOX.check:
        return `<div class="tm-check-out">${checkSaidHtml(run)}</div><div class="tm-ask-tools">${choices()}</div>`;
      case TEAM_INBOX.limit:
        return `<div class="tm-ask-tools">${choices()}<button class="btn" data-tm="${TEAM_ACTION.closeForNow}">Close for now</button></div>`;
      case TEAM_INBOX.noReport:
        return `<div class="tm-ask-tools"><button class="btn" data-tm="${TEAM_ACTION.answer}" data-item="${id}" data-choice="">Remind it</button>${reply('Or tell it something')}</div>`;
      default:
        return `<div class="tm-ask-tools">${reply('Which one, and why')}</div>`;
    }
  })();
  return `<div class="tm-ask"><div class="tm-ask-head">${escapeHtml(nameOf(run, item.from))}${item.task ? ` <span class="tm-tnum">#${item.task}</span>` : ''}${item.kind === TEAM_INBOX.goal ? '<span class="tm-needs done">Done</span>' : '<span class="tm-needs">Needs you</span>'}</div>
    ${item.kind === TEAM_INBOX.goal && run.summary ? '' : `<div class="tm-ask-text">${escapeHtml(item.text)}</div>`}${body}</div>`;
}
