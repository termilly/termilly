// @ts-check
// The row over a run's Map and Line (js/teamrun.js): how you look at it, then the goal in one line and Show the plan.

import { escapeHtml } from './ui.js';
import { goalLineOf } from './teamshort.js';
import { hasOrchestrator } from './teamplan.js';
import { planAsk } from './teamstate.js';
import { RUN_VIEW, viewOf, viewBeforeStart } from './teamrunview.js';

/**
 * Map, Line and Summary. On its Summary only finishing the run is left: no switch to how it ran. Before it starts
 * there's one view: no switch.
 * @param {import('./teamstate.js').TeamRun} run
 */
function viewsHtml(run) {
  const { mode } = viewOf(run.id);
  if ((run.summary && mode === RUN_VIEW.summary) || viewBeforeStart(run, !!planAsk(run))) return '';
  const seg = (/** @type {string} */ view, /** @type {string} */ label) => `<button data-tm="${view}" class="${mode === view ? 'on' : ''}">${label}</button>`;
  return `<span class="seg tm-switch">${seg(RUN_VIEW.map, 'Map')}${seg(RUN_VIEW.line, 'Line')}${run.summary ? seg(RUN_VIEW.summary, 'Summary') : ''}</span>`;
}

/**
 * The row; only the views where something covers the Map and the Line. A team without an Orchestrator has no plan to
 * show, nor has a run stopped before one came.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ covered: boolean }} view covered: the plan or the Summary is in front, which has the goal itself
 */
export function goalRowHtml(run, { covered }) {
  const views = viewsHtml(run);
  if (covered) return views;
  const line = escapeHtml(goalLineOf(run));
  const link = hasOrchestrator(run) && run.tasks.length ? `<button class="link-btn" data-tm="${RUN_VIEW.readPlan}">Show the plan</button>` : '';
  return `${views}<span class="tm-goal-text" title="${line}">${line}</span>${link}`;
}
