// @ts-check
// An agent's workers in its chat (js/compact.js): a card for each one still at it, under the lines. A click opens the
// worker's terminal. One that reported or stopped has no card: what it said is in the chat, typed to the agent.

import { state, tabTitle, runningAgent } from './store.js';
import { focusTab } from './panes.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { agentKind } from './agentkinds.js';
import { workersOf } from './workers.js';
import { WORKER_STATE, isLive } from './workerrules.js';

const CARD = '[data-worker]';
const OPEN_TITLE = 'Open its terminal';

/**
 * What a card says of where its worker stands.
 * @param {WorkerInfo} worker
 * @param {Tab | undefined} parent
 */
function stateText(worker, parent) {
  if (worker.state === WORKER_STATE.needsYou) return 'Needs you';
  const starter = parent && runningAgent(parent);
  if (worker.state === WORKER_STATE.asked) return `Asked ${starter ? agentKind(starter).short : parent ? tabTitle(parent) : 'its agent'}`;
  return 'Working';
}

/**
 * The cards of an agent's workers that are still at it; nothing when it has none.
 * @param {Tab} tab the agent's terminal
 */
export function workersHtml(tab) {
  const live = workersOf(tab).filter(t => isLive(t.worker.state));
  if (!live.length) return '';
  return `<div class="cv-workers">${live.map(t => `<button class="cv-worker ${escapeHtml(t.worker.state)}" data-worker="${escapeHtml(t.id)}" title="${OPEN_TITLE}">`
    + `<span class="cv-worker-top"><span class="cv-worker-dot"></span><span class="cv-worker-who">${escapeHtml(agentKind(t.worker.agent).short)}</span>`
    + `<span class="cv-worker-job">${escapeHtml(t.worker.job)}</span><span class="cv-worker-state">${escapeHtml(stateText(t.worker, tab))}</span></span>`
    + `${t.worker.question ? `<span class="cv-worker-says">${escapeHtml(t.worker.question)}</span>` : ''}</button>`).join('')}</div>`;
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
