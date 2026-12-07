// @ts-check
// A run's page while the Orchestrator plans (research/mockups/team-pages, part 1 B): only a spinner, what the team
// builds in one line once the Orchestrator has said it, and two links: the whole goal, and the Orchestrator's terminal,
// which then fills the page. One is open at a time; what's open is kept per run until the plan comes.

import { escapeHtml } from './ui.js';
import { TEAM_ROLE } from './constants.js';
import { markdownHtml } from './markdown.js';
import { patchHtml } from './patchdom.js';
import { memberTab, showMember, teamSpace } from './teamterminals.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */

/** The two links: what each opens. */
export const PLANNING_ACT = Object.freeze({ goal: 'planningGoal', terminal: 'planningTerminal' });
const PLANNING = 'The Orchestrator is planning the run';
const PLANNING_SUB = 'Reading the goal and the code. The plan shows here for you to approve.';
/** The run page's looks: while it plans, and with the terminal open. */
const MODE = Object.freeze({ planning: 'tm-planning-mode', terminal: 'with-terminal' });

/**
 * What's open on each planning run's page, and whether its terminal was shown only for this: it's hidden again after.
 * @type {Map<string, { open: string | null, lent: boolean }>}
 */
const views = new Map();

/** @param {TeamRun} run */
const orchestratorOf = run => run.members.find(m => m.role === TEAM_ROLE.orchestrator) ?? null;

/** @param {string | null} open */
const linksHtml = open => `<div class="tm-wait-links"><button class="link-btn" data-tm="${PLANNING_ACT.goal}" aria-expanded="${open === PLANNING_ACT.goal}">${open === PLANNING_ACT.goal ? 'Hide the goal' : 'Show the whole goal'}</button>`
  + `<button class="link-btn" data-tm="${PLANNING_ACT.terminal}" aria-expanded="${open === PLANNING_ACT.terminal}">${open === PLANNING_ACT.terminal ? 'Hide the terminal' : "Show the Orchestrator's terminal"}</button></div>`;

/**
 * The page's body while the run is planned.
 * @param {{ goal: string, goalLine?: string }} run
 * @param {string | null} open
 */
export function planningHtml(run, open) {
  if (open === PLANNING_ACT.terminal) {
    return `<div class="tm-wait-row" role="status"><span class="busy-spin"></span><b>${PLANNING}</b>${linksHtml(open)}</div>`;
  }
  const goal = open === PLANNING_ACT.goal;
  const line = run.goalLine && !goal ? `<p class="tm-wait-line">${escapeHtml(run.goalLine)}</p>` : '';
  return `<div class="tm-wait-page"><div class="tm-wait${goal ? ' with-goal' : ''}"><div class="tm-wait-head" role="status"><span class="tm-wait-spin"></span><div class="tm-wait-text">${PLANNING}</div><div class="tm-wait-sub">${PLANNING_SUB}</div></div>
    ${line}${linksHtml(open)}${goal ? `<div class="tm-wait-goal gh-md" tabindex="0">${markdownHtml(run.goal)}</div>` : ''}</div></div>`;
}

/**
 * Opens one of the two, closing the other; null closes both. The terminal is the one its eye shows: shown for this, it
 * is hidden again after.
 * @param {TeamRun} run
 * @param {string | null} open
 */
export function openPlanning(run, open) {
  const was = views.get(run.id) ?? { open: null, lent: false };
  const orchestrator = orchestratorOf(run);
  const terminal = open === PLANNING_ACT.terminal;
  const lend = terminal && !was.lent && !orchestrator?.shown;
  // Kept before the terminal moves: moving it draws the page again.
  views.set(run.id, { open, lent: terminal && (was.lent || lend) });
  if (orchestrator && lend) showMember(run.id, orchestrator.id, true);
  else if (orchestrator && was.lent && !terminal) showMember(run.id, orchestrator.id, false);
}

/**
 * Draws the planning page.
 * @param {HTMLElement} main
 * @param {HTMLElement} el
 * @param {TeamRun} run
 */
export function drawPlanning(main, el, run) {
  const open = views.get(run.id)?.open ?? null;
  const terminal = open === PLANNING_ACT.terminal;
  main.classList.add(MODE.planning);
  main.classList.toggle(MODE.terminal, terminal);
  patchHtml(el, planningHtml(run, open));
  // Asked for before its terminal was there (the run just started): shown once it is.
  const orchestrator = orchestratorOf(run);
  const tab = terminal && orchestrator ? memberTab(run.id, orchestrator.id) : null;
  if (tab && orchestrator && tab.wsId !== teamSpace(run.id, true).id) showMember(run.id, orchestrator.id, true);
}

/**
 * The run isn't being planned: the page is as it was, and the terminal goes back to where it lives.
 * @param {HTMLElement} main
 * @param {TeamRun} run
 */
export function leavePlanning(main, run) {
  main.classList.remove(MODE.planning, MODE.terminal);
  if (!views.has(run.id)) return;
  openPlanning(run, null);
  views.delete(run.id);
}

/**
 * A click on one of the two links; true when it was one.
 * @param {TeamRun} run
 * @param {string} what
 * @param {() => void} redraw
 */
export function clickPlanning(run, what, redraw) {
  if (what !== PLANNING_ACT.goal && what !== PLANNING_ACT.terminal) return false;
  openPlanning(run, views.get(run.id)?.open === what ? null : what);
  redraw();
  return true;
}
