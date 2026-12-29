// @ts-check
// An agent's workers in its chat (js/compact.js): a card for each one still at it, under the lines. A click opens the
// worker's terminal. One that reported or stopped has no card of its own: what it said is in the chat, typed to the
// agent. One that worked in a worktree has its branch's done card there instead (js/worktreedone.js), once it reported
// and its branch was reviewed (js/workerreview.js). So does the branch of another child terminal, when its card shows here (js/worktreeasks.js chatsOf).

import { state, tabTitle, runningAgent } from './store.js';
import { focusTab } from './panes.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { agentKind } from './agentkinds.js';
import { workersOf } from './workers.js';
import { workerDoneHtml, childCards, WORKER_CARD } from './worktreedone.js';
import { WORKER_STATE, isLive, workerLine } from './workerrules.js';
import { STATE_WORD } from './statewords.js';

const CARD = '[data-worker]';
const OPEN_TITLE = 'Open its terminal';

/** @typedef {Tab & { worker: WorkerInfo }} Worker */

/**
 * What a card says of where its worker stands.
 * @param {WorkerInfo} worker
 * @param {Tab | undefined} parent
 */
function stateText(worker, parent) {
  if (worker.state === WORKER_STATE.needsYou) return 'Needs you';
  const starter = parent && runningAgent(parent);
  if (worker.state === WORKER_STATE.asked) return `Asked ${starter ? agentKind(starter).short : parent ? tabTitle(parent) : 'its agent'}`;
  return workerLine(worker, agentKind(worker.review ?? '').short) ?? STATE_WORD.working;
}

/** @param {Worker} t */
const liveCardHtml = t => `<button class="cv-worker ${escapeHtml(t.worker.state)}" data-worker="${escapeHtml(t.id)}" title="${OPEN_TITLE}">`
  + `<span class="cv-worker-top"><span class="cv-worker-dot"></span><span class="cv-worker-who">${escapeHtml(agentKind(t.worker.agent).short)}</span>`
  + `<span class="cv-worker-job">${escapeHtml(t.worker.job)}</span><span class="cv-worker-state">${escapeHtml(stateText(t.worker, state.tabs.get(t.worker.parent)))}</span></span>`
  + `${t.worker.question ? `<span class="cv-worker-says">${escapeHtml(t.worker.question)}</span>` : ''}</button>`;

/**
 * A worker's branch card, under a line saying whose it is and what its review found.
 * @param {Worker} t
 */
function doneCardHtml(t) {
  const card = workerDoneHtml(t);
  if (!card) return '';
  const from = [agentKind(t.worker.agent).short, t.worker.job, t.worker.reviewed].filter(Boolean).join(' · ');
  return `<div class="cv-worker-done" ${WORKER_CARD}="${escapeHtml(t.id)}"><div class="cv-worker-from">${escapeHtml(from)}</div>${card}</div>`;
}

/**
 * The branch card of another child terminal, under its name, which leads there.
 * @param {{ tab: Tab, html: string }} child
 */
const childCardHtml = ({ tab, html }) => `<div class="cv-worker-done" ${WORKER_CARD}="${escapeHtml(tab.id)}"><button class="cv-worker-from" data-worker="${escapeHtml(tab.id)}" title="${OPEN_TITLE}">${escapeHtml(tabTitle(tab))}</button>${html}</div>`;

/**
 * The cards of an agent's workers: one for each still at it, then the branch of each that reported from a worktree,
 * then those of its other child terminals; nothing when it has none.
 * @param {Tab} tab the agent's terminal
 */
export function workersHtml(tab) {
  const all = workersOf(tab);
  const live = all.filter(t => isLive(t.worker.state)).map(liveCardHtml).join('');
  const done = all.filter(t => !isLive(t.worker.state) && t.worktree).map(doneCardHtml).join('') + childCards(tab).map(childCardHtml).join('');
  return live || done ? `<div class="cv-workers">${live}${done}</div>` : '';
}

/**
 * A click on a card opens its worker's terminal.
 * @param {HTMLElement} el the chat
 */
export function wireWorkers(el) {
  el.addEventListener('click', e => {
    const card = /** @type {HTMLElement | null} */ (targetOf(e).closest(CARD));
    const tab = card && state.tabs.get(/** @type {string} */ (card.dataset.worker));
    if (tab) focusTab(tab);
  });
}
