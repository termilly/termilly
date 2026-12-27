// @ts-check
// Workers in the sidebar (research/mockups/worker-children, A), and the other terminals one started: right under it,
// joined to it by a line, each worker with a line saying where it stands once its own agent is quiet. "N workers" folds
// them away; folded, it keeps a dot while one of them needs the user.

import { state, ACTIVITY } from './store.js';
import { listActivityOf } from './listactivity.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { CHEVRON_DOWN } from './popups.js';
import { agentKind } from './agentkinds.js';
import { foldOf, workerLine } from './workerrules.js';

/** What a fold row calls what it folds: an agent's workers; with an agent that is none among them, its agents; with a shell, its terminals. */
const WORKER_WORDS = Object.freeze({ word: 'worker', its: 'its workers', needs: 'A worker needs you' });
const STARTED_WORDS = Object.freeze({ word: 'agent', its: 'its agents', needs: 'An agent needs you' });
const TERMINAL_WORDS = Object.freeze({ word: 'terminal', its: 'its terminals', needs: 'A terminal needs you' });
/** What a fold row says it folds: the agent's terminal. */
const FOLD = 'data-worker-fold';

/** @param {Tab[]} started */
function wordsFor(started) {
  if (started.every(t => t.worker)) return WORKER_WORDS;
  return started.every(t => t.worker || t.startedFrom || t.agent) ? STARTED_WORDS : TERMINAL_WORDS;
}

/**
 * A terminal's row with what it started under it; just the row when that's nothing.
 * @param {{ tab: Tab, workers: Tab[] }} family
 * @param {(tab: Tab, child: boolean, folded: Tab[]) => string} rowHtml folded: what's folded away under the row
 */
export function familyHtml({ tab, workers }, rowHtml) {
  if (!workers.length) return rowHtml(tab, false, []);
  const { count, needsYou: asks } = foldOf(workers);
  const tree = `<div class="worker-tree">${workers.map(w => rowHtml(w, true, [])).join('')}</div>`;
  // Only a reviewer for its done card (Review first): no workers to fold, but the reviewer stays under it.
  if (!count) return `${rowHtml(tab, false, [])}${tree}`;
  const folded = !!tab.workersFolded;
  const { word, its, needs } = wordsFor(workers);
  // Or its row's mark says it waits: for a look, or for where its worktree's work goes.
  const needsYou = asks || workers.some(w => listActivityOf(w)?.kind === ACTIVITY.needs);
  const fold = `<button class="worker-fold${folded ? ' folded' : ''}" ${FOLD}="${escapeHtml(tab.id)}" aria-expanded="${!folded}" title="${folded ? 'Show' : 'Hide'} ${its}">`
    + `${CHEVRON_DOWN}<span>${count} ${word}${count === 1 ? '' : 's'}</span>${folded && needsYou ? `<span class="worker-fold-need" title="${needs}"></span>` : ''}</button>`;
  return `${rowHtml(tab, false, folded ? workers : [])}${fold}${folded ? '' : tree}`;
}

/**
 * A worker's line under its row, when it says more than its agent's: in review, fixing notes, reported, stopped.
 * @param {Tab} tab
 */
export function workerLineHtml(tab) {
  const worker = tab.worker;
  if (!worker || worker.toCard) return '';
  const line = workerLine(worker, agentKind(worker.review ?? '').short);
  return line ? `<div class="agent-line worker-line ${escapeHtml(worker.state)}" data-tab="${escapeHtml(tab.id)}">${escapeHtml(line)}</div>` : '';
}

/**
 * A click on a fold row folds or shows that agent's workers; true when it was one.
 * @param {MouseEvent} e
 * @param {() => void} render draws the list again
 */
export function onWorkerFoldClick(e, render) {
  const fold = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${FOLD}]`));
  const tab = fold ? state.tabs.get(fold.getAttribute(FOLD) ?? '') : undefined;
  if (!tab) return false;
  tab.workersFolded = !tab.workersFolded || undefined;
  render();
  return true;
}
