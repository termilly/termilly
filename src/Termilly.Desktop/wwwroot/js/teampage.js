// @ts-check
// An agent team run's page: it takes the whole terminals' area in place of the active workspace, with everything of
// the run on it (js/teamrun.js), or a new run's start form for a workspace (js/teamstart.js). Runs are listed under
// their workspace in the sidebar (js/teamrows.js); going to a workspace or one of its terminals leaves the page. It
// goes out into a window of its own and back, where what waits on you shows on the page itself.

import { state, on, emit, EVENTS } from './store.js';
import { byId, targetOf, WORKSPACE_ID } from './dom.js';
import { patchHtml } from './patchdom.js';
import { setFront, takeAway, restoreFocus } from './panes.js';
import { addPanel } from './panelplaces.js';
import { detach, closeWindow, focusWindow, isDetached, setWindowTitle } from './windows.js';
import { loadTeams, runById, workspaceOfRun } from './teamstate.js';
import { drawRun, clickRun, keepDraft, pickFinish, runTopHtml, PAGE_ACT } from './teamrun.js';
import { RUN_STATE } from './constants.js';
import { drawStart, clickStart, inputStart, drawPickList, drawStartTop, dropFilesStart, addFrom, reopenGoal, openStart as fillStart } from './teamstart.js';
import { openPickList } from './teamstartpick.js';
import { showMenu, SIDE } from './popups.js';
import { showMember } from './teamterminals.js';
import { focusRunWindow } from './teamrunwindows.js';
import { makeRunPage } from './teamrunview.js';
import { openPlanning, PLANNING_ACT } from './teamplanning.js';

/** Its window, when it's out in one (js/windows.js). */
const WINDOW_KEY = 'teamrun';
const START_TITLE = 'New team run';

/**
 * The page; its bar, in a window of its own that window's title bar, with its buttons added at its end (js/windows.js);
 * what the page itself draws in its bar; and its main part.
 */
const { page, bar, top, main } = makeRunPage(document);
byId(WORKSPACE_ID).append(page);

/**
 * What the page shows: a run (its id), or a new run's form for a workspace (its id); nothing when it shows nothing.
 * @type {{ run?: string, start?: string } | null}
 */
let showing = null;

/** Out in a window of its own. */
const isAway = () => isDetached(WINDOW_KEY);

/** The run on the page, if it shows one. */
const shownRun = () => (showing?.run ? runById(showing.run) : null);
/** The workspace a new run is being started in, if the page shows that. */
const startWorkspace = () => (showing?.start ? state.workspaces.find(w => w.id === showing?.start) ?? null : null);

/**
 * Whether the page shows a run now (the sidebar marks its row; no notice is shown for what's on screen).
 * @param {string} run
 */
export const showsRun = run => showing?.run === run;


/**
 * Draws what the page shows.
 * @param {boolean} [changed] a run or the teams changed on the host (not something done here)
 */
function render(changed = false) {
  state.teamPage = showing ? { ...showing, away: isAway() } : null;
  if (!showing) return;
  const run = shownRun();
  const ws = startWorkspace();
  // The run is gone, or you closed it after finishing it (back to the workspace), or the workspace closed.
  if ((!run || (run.finish && run.state === RUN_STATE.done)) && !ws) return isAway() ? closeOwnWindow() : leave();
  if (run) {
    patchHtml(top, runTopHtml(run, { away: isAway() }));
    drawRun(main, run, { all: isAway() });
    setWindowTitle(WINDOW_KEY, run.name);
    return;
  }
  // A form being typed in isn't drawn again under the caret when a run elsewhere changes.
  const typing = main.ownerDocument.activeElement;
  if (changed && main.querySelector('.tm-start') && (main.contains(typing) || top.contains(typing))) return;
  drawStartTop(top);
  drawStart(main, /** @type {Workspace} */ (ws));
  setWindowTitle(WINDOW_KEY, START_TITLE);
}

/** The page as what's in front of the active workspace: the same each time, so it isn't taken for another page. */
const IN_FRONT = { focus: () => main.focus(), leave: () => leave() };

/** The page in front of the active workspace, with the keys. */
function putInFront() {
  page.hidden = false;
  setFront(IN_FRONT);
}

/**
 * Shows something on the page: in front of the terminals, or in its window when it's out in one.
 * @param {NonNullable<typeof showing>} what
 */
function show(what) {
  loadTeams();
  showing = what;
  if (isAway()) focusWindow(WINDOW_KEY);
  else putInFront();
  render();
  main.focus();
  emit(EVENTS.teamPage);
}

/** Ends the page in its own window: the window closes, and nothing is shown here. */
function closeOwnWindow() {
  showing = null;
  closeWindow(WINDOW_KEY);
}

/** Back to the terminals: the page goes (in its own window it stays, the terminals were never covered). */
function leave() {
  if (isAway() || !showing) return;
  showing = null;
  page.hidden = true;
  setFront(null);
  render();
  emit(EVENTS.teamPage);
}

/**
 * Opens a run's page; a run in a window of its own (js/teamrunwindows.js) has its window brought to the front instead.
 * @param {string} run
 */
export const openRun = run => void (focusRunWindow(run) || show({ run }));

/**
 * Opens the start page for a new run in a workspace.
 * @param {string} workspace
 */
export const openStart = workspace => show({ start: workspace });

/** Back from its window into the terminals' area: showing what it showed, or hidden when its window was closed. */
function backHere() {
  byId(WORKSPACE_ID).append(page);
  if (showing) putInFront();
  else page.hidden = true;
  render();
  emit(EVENTS.teamPage);
}

/** Out into a window of its own: the terminals show again here, and what waits on you is answered on the page there. */
function toOwnWindow() {
  const run = shownRun();
  if (!run) return;
  // Its window's Close (its button, Alt+F4, the taskbar) ends the page, and the run goes on; its Return brings it back
  // here as it is.
  detach(WINDOW_KEY, {
    el: page, title: run.name, header: bar, remember: true, onClosed: backHere, close: closeOwnWindow, askClose: closeOwnWindow,
    onMoved: () => {
      // New workspace may have opened here while the window did.
      takeAway(IN_FRONT);
      render();
      emit(EVENTS.teamPage);
      main.focus();
    },
  });
}

addPanel({ el: page });
page.addEventListener('click', e => {
  const target = targetOf(e);
  const run = shownRun();
  const ws = startWorkspace();
  if (run && clickRun(run, target, render) === PAGE_ACT.ownWindow) toOwnWindow();
  else if (ws) clickStart(target, startThen(ws));
});

/**
 * What the start page's clicks need from this page: drawing it again, opening the run, and the menus the Add button opens.
 * @param {Workspace} ws
 * @returns {Parameters<typeof clickStart>[1]}
 */
const startThen = ws => ({
  redraw: render, openRun, leave, ws,
  // Below the bar, as menus open; above it only when there's no room below.
  openMenu: (items, anchor) => showMenu(items, anchor, { side: SIDE.below }),
  openPick: anchor => openPickList(anchor, ws, startThen(ws)),
});

// Markdown files dropped on the start page join the goal.
page.addEventListener('dragover', e => {
  if (startWorkspace() && e.dataTransfer?.types.includes('Files')) e.preventDefault();
});
page.addEventListener('drop', e => {
  if (!startWorkspace() || !e.dataTransfer?.files.length) return;
  e.preventDefault();
  void dropFilesStart(e.dataTransfer, render);
});

const typed = (/** @type {Event} */ e) => {
  const target = targetOf(e);
  const ws = startWorkspace();
  const run = shownRun();
  if (ws) inputStart(target, () => drawPickList(main));
  else if (run && target.dataset.tmFin) pickFinish(run, target, render);
  else keepDraft(target);
};
page.addEventListener('input', typed);
page.addEventListener('change', typed);
page.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !isAway() && !targetOf(e).closest('input, textarea')) {
    leave();
    restoreFocus();
  }
});

// Going to a member's terminal from elsewhere (a notification, the palette): its run's page, the terminal shown there.
on(EVENTS.teamTab, (/** @type {Tab} */ tab) => {
  if (!tab.team) return;
  if (!showsRun(tab.team.run)) openRun(tab.team.run);
  const run = runById(tab.team.run);
  // While it plans, the page has only the Orchestrator's terminal, open on its own.
  if (run?.state === RUN_STATE.planning) return openPlanning(run, PLANNING_ACT.terminal), render();
  const member = run?.members.find(m => m.id === tab.team?.member);
  if (member && !member.shown) showMember(tab.team.run, member.id, true);
});

on(EVENTS.openRun, (/** @type {string} */ run) => openRun(run));
// A bare workspace id (or none: the one in front) opens the page as it was; { workspace, prefill } opens it filled in, and
// { workspace, add } opens it with the Add menu's file, To do or issue entry done, { workspace, goal } with a saved goal reopened.
on(EVENTS.startRun, (/** @type {string | { workspace?: string, prefill?: import('./teamstartform.js').StartPrefill, add?: string, goal?: import('./savedgoals.js').SavedGoal } | undefined} */ detail) => {
  const { workspace, prefill, add, goal } = typeof detail === 'object' ? detail : { workspace: detail, prefill: undefined, add: undefined, goal: undefined };
  const ws = workspace ?? state.activeId;
  if (!ws) return;
  const target = state.workspaces.find(w => w.id === ws);
  if (goal && target) reopenGoal(goal, target, render);
  else fillStart(ws, prefill, render);
  openStart(ws);
  const started = startWorkspace();
  if (add && started) addFrom(add, main, startThen(started));
});
on(EVENTS.teams, () => render(true));
// A run's workspace was closed, or the one a run is being started in: the page has nothing to show.
on(EVENTS.workspaces, () => {
  const run = shownRun();
  if (showing?.start && !startWorkspace()) leave();
  else if (run && !workspaceOfRun(run)) leave();
});

/** Asks the host for the teams and runs, so the sidebar lists runs from the start (main.js, once the saved state is in). */
export const initTeams = () => loadTeams();
