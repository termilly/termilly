// @ts-check
// A run's page from top to bottom, made here in one place, and what's under the Map or Line: the tasks (Map only), the
// terminals you show, and Activity. Tasks and Activity fold (js/teamfolds.js keeps that per run).

import { ICONS } from './ui.js';
import { iconHtml } from './teamviews.js';
import { tasksHtml, TASKS_FOLD } from './teamtasks.js';
import { shortActivityHtml, newestActivityHtml, toggleActivityLine, ACTIVITY_LINE_CLICK } from './teamactivitylines.js';
import { foldsOf, setOpen, noteTerminals } from './teamfolds.js';
import { TEAM_PART } from './teamsizes.js';
import { EDGES, FOLDED_CLASS, wireResize, fitSizes } from './teamresize.js';
import { memberTab, lendTerminals } from './teamterminals.js';
import { scheduleFit } from './terminals.js';
import { patchHtml } from './patchdom.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */

/** Activity's heading's click, as its data-tm. */
const ACTIVITY_FOLD = 'foldActivity';
/** A list counts as scrolled to its end within this many pixels of it: a new line then stays in view. */
const AT_END_PX = 4;

/** Whether a list is scrolled to its end. @param {Element} list */
export const atEnd = list => list.scrollHeight - list.scrollTop - list.clientHeight < AT_END_PX;

const SHELL = `<div class="tm-asks"></div><div class="tm-viewcard"><div class="tm-goal"></div><div class="tm-view"></div></div>
  ${EDGES.tasksTop}<div class="tm-tasks"></div>${EDGES.tasksLow}<div class="tm-terms" hidden></div>
  <section class="tm-activity">${EDGES.activity}<button class="tm-act-head" data-tm="${ACTIVITY_FOLD}"><span class="tm-act-chevron"></span><b>Activity</b><span class="tm-act-newest"></span></button><div class="tm-acts"></div></section>`;

/**
 * Makes the page's parts in `main`; the terminals' place is made once and kept.
 * @param {HTMLElement} main
 * @returns {Record<string, HTMLElement>}
 */
export function makeParts(main) {
  main.innerHTML = SHELL;
  const pick = (/** @type {string} */ c) => /** @type {HTMLElement} */ (main.querySelector(`.${c}`));
  const parts = { main, card: pick('tm-viewcard'), tasksTop: pick('tm-edge-tasks-top'), tasksLow: pick('tm-edge-tasks-low'), activityEdge: pick('tm-edge-activity'), asks: pick('tm-asks'), goal: pick('tm-goal'), view: pick('tm-view'), tasks: pick('tm-tasks'), terms: pick('tm-terms'), activity: pick('tm-activity'), actHead: pick('tm-act-head'), chevron: pick('tm-act-chevron'), newest: pick('tm-act-newest'), acts: pick('tm-acts') };
  wireResize(parts);
  // Folding a part, or a list growing, changes the terminals' room.
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => scheduleFit()).observe(parts.terms);
  return parts;
}

/**
 * Draws what's under the view. The terminals come first: the first one shown folds Tasks, the last one hidden opens it.
 * @param {Record<string, HTMLElement>} p
 * @param {TeamRun} run
 * @param {{ onMap: boolean, sizing: boolean }} view onMap: the Map is in front, the only view with the tasks under it.
 *   sizing: the view has Tasks or Activity to resize (the Map or Line)
 */
export function drawUnder(p, run, { onMap, sizing }) {
  drawTerminals(p.terms, run);
  drawTasks(p.tasks, run, onMap && run.tasks.length > 0);
  drawActivity(p, run);
  fitSizes(p, sizing);
}

/**
 * The terminals' place, there only while one is shown. The element stays, so the terminals in it do too.
 * @param {HTMLElement} place
 * @param {TeamRun} run
 */
function drawTerminals(place, run) {
  const shown = run.members.some(m => m.shown && memberTab(run.id, m.id));
  const appears = shown && place.hidden;
  place.hidden = !shown;
  noteTerminals(run.id, shown);
  lendTerminals(run.id, place);
  // A terminal can't be sized while its place is hidden.
  if (appears) scheduleFit();
}

/** @param {HTMLElement} el @param {TeamRun} run @param {boolean} there */
function drawTasks(el, run, there) {
  const { tasks: open } = foldsOf(run.id);
  el.classList.toggle('open', there && open);
  patchHtml(el, there ? tasksHtml(run, { folded: !open }) : '');
}

/**
 * Finds a button of Activity's list again: what it does, and the message (Show) or task (View changes, Undo) it's for.
 * @param {DOMStringMap} data
 */
const sameButton = ({ tm, key, task }) => `[data-tm="${tm}"]${key === undefined ? `[data-task="${task}"]` : `[data-key="${key}"]`}`;

/**
 * Activity: folded, one line with the newest event; open, every event in short, the newest last. It stays at its end
 * when it was there. A button with the keyboard keeps it; once it's gone, Activity's heading has it.
 * @param {Record<string, HTMLElement>} p
 * @param {TeamRun} run
 */
function drawActivity(p, run) {
  const { activity: open } = foldsOf(run.id);
  // Not in view (folded until now), it opens at its end.
  const follow = !p.acts.clientHeight || atEnd(p.acts);
  p.activity.classList.toggle(FOLDED_CLASS, !open);
  p.actHead.setAttribute('aria-expanded', String(open));
  patchHtml(p.chevron, iconHtml(open ? ICONS.chevronDown : ICONS.chevronRight));
  patchHtml(p.newest, open ? '' : newestActivityHtml(run));
  const focused = /** @type {HTMLElement | null} */ (p.acts.querySelector(':focus'));
  // Read before the patch, which can make this very button another message's.
  const again = focused && sameButton(focused.dataset);
  patchHtml(p.acts, shortActivityHtml(run));
  // The oldest messages drop off, so the same place can be another message's button now. No scrolling to it: you may
  // be reading elsewhere in the list.
  if (again) /** @type {HTMLElement} */ (p.acts.querySelector(again) ?? p.actHead).focus({ preventScroll: true });
  if (follow) p.acts.scrollTop = p.acts.scrollHeight;
}

/**
 * A click on Tasks' or Activity's heading, or a long message's Show; true when it was one.
 * @param {TeamRun} run
 * @param {HTMLElement} button
 * @param {string} what
 * @param {() => void} redraw
 */
export function clickUnder(run, button, what, redraw) {
  if (what === TASKS_FOLD) setOpen(run.id, TEAM_PART.tasks, !foldsOf(run.id).tasks);
  else if (what === ACTIVITY_FOLD) setOpen(run.id, TEAM_PART.activity, !foldsOf(run.id).activity);
  else if (what === ACTIVITY_LINE_CLICK) {
    showInPlace(run, button, redraw);
    return true;
  } else return false;
  redraw();
  return true;
}

/**
 * Opens or closes a long message where it is: a list at its end would follow it there, past its start.
 * @param {TeamRun} run
 * @param {HTMLElement} button
 * @param {() => void} redraw
 */
function showInPlace(run, button, redraw) {
  const list = button.closest('.tm-acts');
  const at = list?.scrollTop ?? 0;
  toggleActivityLine(run.id, button.dataset.key ?? '');
  redraw();
  if (list) list.scrollTop = at;
}
