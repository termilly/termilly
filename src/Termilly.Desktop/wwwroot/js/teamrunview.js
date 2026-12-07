// @ts-check
// What a run's view keeps between draws (js/teamrun.js): the main window's run page has one, which shows one run after
// another; a run in a window of its own (js/teamrunwindows.js) has its own, so windows side by side each show their run
// as picked there.

import { RUN_STATE } from './constants.js';

/** The team page's main part, where a run or the start form is drawn. */
export const MAIN_SELECTOR = '.tm-main';

/** The views: Planning while the Orchestrator plans, Plan while it waits for you; then the bar's switch picks, with Summary once every task is accepted. readPlan: the approved plan, opened from the Map or Line. */
export const RUN_VIEW = Object.freeze({ planning: 'planning', plan: 'plan', map: 'map', line: 'line', summary: 'summary', readPlan: 'readPlan' });

/**
 * What a run view keeps between draws: its parts (the terminals' place stays, with them in it), and what it drew.
 * @typedef {{ run: string | null, parts: Record<string, HTMLElement>, seen: number, mode: string, folded: boolean, reading?: { run: string, back: string } }} RunViewState
 *   folded: Activity folded to its heading; reading: whose plan is open to read, and the view it was opened from
 */

/** @returns {RunViewState} */
const newView = () => ({ run: null, parts: {}, seen: 0, mode: RUN_VIEW.map, folded: false });
/** The main window's run page's view. */
const pageView = newView();
/** The views of runs each in a window of their own, by run: a run there isn't on the page too. */
/** @type {Map<string, RunViewState>} */
const ownViews = new Map();

/** The view a run is drawn in: its own window's, or the page's. @param {string} run */
export const viewOf = run => ownViews.get(run) ?? pageView;

/**
 * A run gets a view of its own, for its own window; or gives it up when that window goes.
 * @param {string} run
 * @param {boolean} own
 */
export function ownView(run, own) {
  if (own) ownViews.set(run, ownViews.get(run) ?? newView());
  else ownViews.delete(run);
}

/**
 * A run's page, for the main window or a window of its own: its bar (with what the page draws in it) and its main part.
 * @typedef {{ page: HTMLElement, bar: HTMLElement, top: HTMLElement, main: HTMLElement }} RunPage
 */

/**
 * Makes a run's page, hidden.
 * @param {Document} doc
 * @returns {RunPage}
 */
export function makeRunPage(doc) {
  const page = doc.createElement('section');
  page.className = 'team-page';
  page.hidden = true;
  page.innerHTML = '<div class="files-head tm-top"><div class="tm-top-own"></div></div><div class="' + MAIN_SELECTOR.slice(1) + '" tabindex="-1"></div>';
  const part = (/** @type {string} */ selector) => /** @type {HTMLElement} */ (page.querySelector(selector));
  return { page, bar: part('.tm-top'), top: part('.tm-top-own'), main: part(MAIN_SELECTOR) };
}

/**
 * The one view a run has before it starts, with no switch: Planning while the Orchestrator plans (js/teamplanning.js),
 * the plan while it waits for you. Null once it has started: Map, Line and Summary.
 * @param {{ state: string }} run
 * @param {boolean} planWaits a plan waits for your approval
 */
export function viewBeforeStart(run, planWaits) {
  if (planWaits) return RUN_VIEW.plan;
  return run.state === RUN_STATE.planning ? RUN_VIEW.planning : null;
}
