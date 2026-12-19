// @ts-check
// Team runs each in a window of their own, side by side. Nothing in the app opens these now: To do's many runs open in
// the main window (js/teamtodo.js). Each window is the run's page as the main window's run page has it (js/teamrun.js),
// in its own view, with what waits on you answered there. A run in a window of its own opened from elsewhere (the sidebar,
// a notification) brings that window to the front instead of showing on the main window's page too.

import { on, EVENTS } from './store.js';
import { byId, targetOf, WORKSPACE_ID } from './dom.js';
import { patchHtml } from './patchdom.js';
import { detach, closeWindow, focusWindow, isDetached, setWindowTitle } from './windows.js';
import { runById } from './teamstate.js';
import { drawRun, clickRun, keepDraft, pickFinish, runTopHtml, ownView } from './teamrun.js';
import { makeRunPage } from './teamrunview.js';
import { RUN_STATE } from './constants.js';

/** Each run's window is named by this and the run. */
const KEY_PREFIX = 'teamrun-';
/** How much of the main window a run's window takes. */
const SHARE = 0.8;
/** How far each next window opens from the one before, so all of them can be seen, and after how many it starts over. */
const CASCADE_PX = 32;
const CASCADE_STEPS = 5;

/** @typedef {import('./teamrunview.js').RunPage} RunWindow */
/** The runs in windows of their own, by run. @type {Map<string, RunWindow>} */
const windows = new Map();

/** @param {string} run */
const keyOf = run => KEY_PREFIX + run;

/**
 * Brings a run's own window to the front, drawn as its view is now (a notification's Summary picks it); false when it
 * has none.
 * @param {string} run
 */
export function focusRunWindow(run) {
  if (!windows.has(run) || !isDetached(keyOf(run))) return false;
  draw(run);
  focusWindow(keyOf(run));
  return true;
}

/**
 * Opens a run in a window of its own; false when no window could be opened (or the run is gone).
 * @param {string} run
 */
export function openRunWindow(run) {
  if (focusRunWindow(run)) return true;
  const found = runById(run);
  if (!found) return false;
  const shown = windowOf(run);
  ownView(run, true);
  const w = Math.round(innerWidth * SHARE), h = Math.round(innerHeight * SHARE);
  const step = (openCount() % CASCADE_STEPS) * CASCADE_PX;
  const opened = detach(keyOf(run), {
    el: shown.page, title: found.name, header: shown.bar, returnable: false,
    firstPlace: { x: Math.round(screenX + (innerWidth - w) / 2 + step), y: Math.round(screenY + (innerHeight - h) / 2 + step), w, h },
    close: () => closeWindow(keyOf(run)), askClose: () => closeWindow(keyOf(run)),
    onMoved: () => draw(run),
    onClosed: () => putAway(run),
  });
  if (!opened) putAway(run);
  return opened;
}

/** How many runs have a window of their own open now. */
const openCount = () => [...windows.keys()].filter(run => isDetached(keyOf(run))).length;

/**
 * A run's page for its window: made once, then kept (its terminals stay in it while the window is shut).
 * @param {string} run
 * @returns {RunWindow}
 */
function windowOf(run) {
  const known = windows.get(run);
  if (known) return known;
  const made = makeRunPage(document);
  byId(WORKSPACE_ID).append(made.page);
  wire(run, made);
  windows.set(run, made);
  return made;
}

/**
 * Its window shut: the page goes back into the main window, hidden, and the run is the main window's page's to show.
 * @param {string} run
 */
function putAway(run) {
  const shown = windows.get(run);
  ownView(run, false);
  if (!shown) return;
  shown.page.hidden = true;
  byId(WORKSPACE_ID).append(shown.page);
}

/**
 * Draws a run in its window; one that's gone, or done and closed, shuts its window.
 * @param {string} run
 */
function draw(run) {
  const shown = windows.get(run);
  if (!shown || !isDetached(keyOf(run))) return;
  const found = runById(run);
  if (!found || (found.finish && found.state === RUN_STATE.done)) return void closeWindow(keyOf(run));
  shown.page.hidden = false;
  patchHtml(shown.top, runTopHtml(found, { away: true }));
  drawRun(shown.main, found, { all: true });
  setWindowTitle(keyOf(run), found.name);
}

/**
 * What's clicked and typed in a run's window.
 * @param {string} run
 * @param {RunWindow} shown
 */
function wire(run, { page }) {
  page.addEventListener('click', e => {
    const found = runById(run);
    if (found) clickRun(found, targetOf(e), () => draw(run));
  });
  const typed = (/** @type {Event} */ e) => {
    const target = targetOf(e);
    const found = runById(run);
    if (found && target.dataset.tmFin) pickFinish(found, target, () => draw(run));
    else keepDraft(target);
  };
  page.addEventListener('input', typed);
  page.addEventListener('change', typed);
}

on(EVENTS.teams, () => {
  for (const run of windows.keys()) draw(run);
});
