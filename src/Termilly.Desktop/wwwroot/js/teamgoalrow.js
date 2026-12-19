// @ts-check
// The goal in one line over a run's Map and Line (js/teamrun.js), with Show the plan on its right.

import { escapeHtml } from './ui.js';
import { goalLineOf } from './teamshort.js';
import { hasOrchestrator } from './teamplan.js';
import { RUN_VIEW } from './teamrunview.js';

/**
 * A team without an Orchestrator has no plan to show, nor has a run stopped before one came.
 * @param {import('./teamstate.js').TeamRun} run
 */
export function goalRowHtml(run) {
  const line = escapeHtml(goalLineOf(run));
  const link = hasOrchestrator(run) && run.tasks.length ? `<button class="link-btn" data-tm="${RUN_VIEW.readPlan}">Show the plan</button>` : '';
  return `<span class="tm-goal-text" title="${line}">${line}</span>${link}`;
}
