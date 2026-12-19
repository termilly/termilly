// @ts-check
// A run's page while the Orchestrator plans (research/mockups/team-pages, part 1 B): only a spinner, what the
// Orchestrator does now in one line, and two links: the whole goal, and the Orchestrator's terminal, which then fills the
// page. One is open at a time; what's open is kept per run until the plan comes.

import { escapeHtml } from './ui.js';
import { AGENT_STATE, TEAM_ROLE } from './constants.js';
import { on, EVENTS } from './store.js';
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

/** The pages showing a run being planned, each with its body and the run. @type {Map<HTMLElement, { el: HTMLElement, run: TeamRun }>} */
const drawn = new Map();

/** The line with what the Orchestrator does now. */
const LINE_CLASS = 'tm-wait-line';
/** The agent's states that say something now: the line an ended turn left is past. @type {string[]} */
const SAYS_NOW = [AGENT_STATE.working, AGENT_STATE.needsInput];

/** @param {TeamRun} run */
const orchestratorOf = run => run.members.find(m => m.role === TEAM_ROLE.orchestrator) ?? null;

/** What the Orchestrator does now, as its terminal's activity line says it; empty when there's none. @param {TeamRun} run */
function doingNow(run) {
  const orchestrator = orchestratorOf(run);
  const agent = orchestrator ? memberTab(run.id, orchestrator.id)?.agent : null;
  return (agent && SAYS_NOW.includes(agent.state) && agent.line) || '';
}

/** @param {string | null} open */
const linksHtml = open => `<div class="tm-wait-links"><button class="link-btn" data-tm="${PLANNING_ACT.goal}" aria-expanded="${open === PLANNING_ACT.goal}">${open === PLANNING_ACT.goal ? 'Hide the goal' : 'Show the whole goal'}</button>`
  + `<button class="link-btn" data-tm="${PLANNING_ACT.terminal}" aria-expanded="${open === PLANNING_ACT.terminal}">${open === PLANNING_ACT.terminal ? 'Hide the terminal' : "Show the Orchestrator's terminal"}</button></div>`;

/**
 * The page's body while the run is planned.
 * @param {{ goal: string }} run
 * @param {string | null} open
 * @param {string} [doing] what the Orchestrator does now
 */
export function planningHtml(run, open, doing = '') {
  if (open === PLANNING_ACT.terminal) {
    return `<div class="tm-wait-row" role="status"><span class="busy-spin"></span><b>${PLANNING}</b>${linksHtml(open)}</div>`;
  }
  const goal = open === PLANNING_ACT.goal;
  return `<div class="tm-wait-page"><div class="tm-wait${goal ? ' with-goal' : ''}"><div class="tm-wait-head" role="status"><span class="tm-wait-spin"></span><div class="tm-wait-text">${PLANNING}</div><div class="tm-wait-sub">${PLANNING_SUB}</div></div>
    <p class="${LINE_CLASS}" title="${escapeHtml(doing)}">${escapeHtml(doing)}</p>${linksHtml(open)}${goal ? `<div class="tm-wait-goal gh-md" tabindex="0">${markdownHtml(run.goal)}</div>` : ''}</div></div>`;
}

/**
 * Opens one of the two, closing the other; null closes both. The terminal is the one its card shows: shown for this, it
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
  patchHtml(el, planningHtml(run, open, doingNow(run)));
  drawn.set(main, { el, run });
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
  drawn.delete(main);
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

// Each step of the Orchestrator's agent: only the line changes.
on(EVENTS.agent, (/** @type {Tab | undefined} */ tab) => {
  for (const [main, { el, run }] of drawn) {
    if (!el.isConnected) {
      drawn.delete(main);
      continue;
    }
    const line = tab?.team?.run === run.id ? /** @type {HTMLElement | null} */ (el.querySelector(`.${LINE_CLASS}`)) : null;
    if (!line) continue;
    line.textContent = doingNow(run);
    line.title = line.textContent;
  }
});
