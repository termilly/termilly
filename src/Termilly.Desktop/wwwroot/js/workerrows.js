// @ts-check
// Workers in the sidebar (research/mockups/worker-children, A), and the other terminals one started: right under it,
// their icons under its name (research/mockups/sidebar-children-quiet, A), each worker with a line saying where it stands
// once its own agent is quiet. An arrow at the end of its row, there under the pointer, folds them away; folded, it stays
// with how many they are, yellow while one of them needs the user.

import { state, ACTIVITY } from './store.js';
import { listActivityOf } from './listactivity.js';
import { escapeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { agentKind } from './agentkinds.js';
import { foldOf, workerLine } from './workerrules.js';

/** What the arrow calls what it folds: an agent's workers; with an agent that is none among them, its agents; with a shell, its terminals. */
const WORKER_WORDS = Object.freeze({ its: 'its workers', needs: 'A worker needs you' });
const STARTED_WORDS = Object.freeze({ its: 'its agents', needs: 'An agent needs you' });
const TERMINAL_WORDS = Object.freeze({ its: 'its terminals', needs: 'A terminal needs you' });
/** The arrow on a terminal's row, and whose it is. */
export const WORKER_FOLD_ATTR = 'data-worker-fold';

/** @param {Tab[]} started */
function wordsFor(started) {
  if (started.every(t => t.worker)) return WORKER_WORDS;
  return started.every(t => t.worker || t.startedFrom || t.agent) ? STARTED_WORDS : TERMINAL_WORDS;
}

/**
 * A terminal's row with what it started under it; just the row when that's nothing.
 * @param {{ tab: Tab, workers: Tab[] }} family
 * @param {(tab: Tab, child: boolean, folded: Tab[], fold: string) => string} rowHtml folded: what's folded away under the
 *   row; fold: the arrow at its end, if any
 */
export function familyHtml({ tab, workers }, rowHtml) {
  if (!workers.length) return rowHtml(tab, false, [], '');
  const { count, needsYou: asks } = foldOf(workers);
  const tree = `<div class="worker-tree">${workers.map(w => rowHtml(w, true, [], '')).join('')}</div>`;
  // Only a reviewer for its done card (Review first): no workers to fold, but the reviewer stays under it.
  if (!count) return `${rowHtml(tab, false, [], '')}${tree}`;
  const folded = !!tab.workersFolded;
  const { its, needs } = wordsFor(workers);
  // Or its row's mark says it waits: for a look, or for where its worktree's work goes.
  const needsYou = folded && (asks || workers.some(w => listActivityOf(w)?.kind === ACTIVITY.needs));
  const fold = `<span class="worker-fold${needsYou ? ' needs' : ''}" ${WORKER_FOLD_ATTR}="${escapeHtml(tab.id)}" role="button" aria-expanded="${!folded}" title="${needsYou ? `${needs}\n` : ''}${folded ? 'Show' : 'Hide'} ${its}">`
    + `${folded ? `<span>${count}</span>` : ''}${ICONS.rowChevron}</span>`;
  return `${rowHtml(tab, false, folded ? workers : [], fold)}${folded ? '' : tree}`;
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
 * A click on that arrow folds or shows that agent's workers; true when it was one.
 * @param {MouseEvent} e
 * @param {() => void} render draws the list again
 */
export function onWorkerFoldClick(e, render) {
  const fold = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${WORKER_FOLD_ATTR}]`));
  const tab = fold ? state.tabs.get(fold.getAttribute(WORKER_FOLD_ATTR) ?? '') : undefined;
  if (!tab) return false;
  tab.workersFolded = !tab.workersFolded || undefined;
  render();
  return true;
}
