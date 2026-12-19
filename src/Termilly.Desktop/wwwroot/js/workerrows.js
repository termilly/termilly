// @ts-check
// Workers in the sidebar (research/mockups/worker-children, A): right under the agent that started them, joined to it
// by a line, each with a line saying where it stands once its own agent is quiet. "N workers" folds them away; folded,
// it keeps a dot while one of them needs the user.

import { state } from './store.js';
import { escapeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { CHEVRON_DOWN } from './popups.js';
import { agentKind } from './agentkinds.js';
import { foldOf, workerLine } from './workerrules.js';

/** What a fold row says it folds: the agent's terminal. */
const FOLD = 'data-worker-fold';

/**
 * An agent's row with its workers under it; just the row when it has none.
 * @param {{ tab: Tab, workers: Tab[] }} family
 * @param {(tab: Tab, child: boolean) => string} rowHtml
 */
export function familyHtml({ tab, workers }, rowHtml) {
  if (!workers.length) return rowHtml(tab, false);
  const { count, needsYou } = foldOf(workers);
  const tree = `<div class="worker-tree">${workers.map(w => rowHtml(w, true)).join('')}</div>`;
  // Only a reviewer for its done card (Review first): no workers to fold, but the reviewer stays under it.
  if (!count) return `${rowHtml(tab, false)}${tree}`;
  const folded = !!tab.workersFolded;
  const word = `${count} worker${count === 1 ? '' : 's'}`;
  const fold = `<button class="worker-fold${folded ? ' folded' : ''}" ${FOLD}="${escapeHtml(tab.id)}" aria-expanded="${!folded}" title="${folded ? 'Show' : 'Hide'} its workers">`
    + `${CHEVRON_DOWN}<span>${word}</span>${folded && needsYou ? '<span class="worker-fold-need" title="A worker needs you"></span>' : ''}</button>`;
  return `${rowHtml(tab, false)}${fold}${folded ? '' : tree}`;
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
