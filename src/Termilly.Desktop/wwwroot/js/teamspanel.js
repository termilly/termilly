// @ts-check
// The Teams window (the title bar's Teams button, the + menu, the palette): teams on the left with the runs, and on the
// right a run (its Map or Line, what waits on you, its terminals), a new run, or a team being made. It docks on an edge
// or goes out into a window of its own, as the Notepad does; it opens in its own window at first.

import { state, on, persist, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { byId, find, targetOf, WORKSPACE_ID, DOCK_GRIP, PANEL_HEAD } from './dom.js';
import { dockPanel } from './dockpanel.js';
import { RUN_STATE, TEAM_TASK_STATE } from './constants.js';
import { teams, loadTeams, runById, needsYou } from './teamstate.js';
import { drawRun, clickRun, keepDraft } from './teamrun.js';
import { drawStart, clickStart, inputStart } from './teamstart.js';
import { editTeam, isEditing, stopEditing, drawForm, inputForm, clickForm } from './teamform.js';
import { agentBadge } from './teamviews.js';
import { showMember } from './teamterminals.js';

const WINDOW_KEY = 'teams';
const NAME = 'Teams';
const HANDLE = '.files-title';
const TEAMS_DOCK = '--teams-dock';
const DETACH_TITLE = 'Detach to a window';
/** The header's buttons. */
const PANEL_ACTION = Object.freeze({ detach: 'detach', close: 'close' });
/** How many ended runs the rail lists. */
const ENDED_SHOWN = 3;

const button = byId('teams-button');
const panel = document.createElement('aside');
panel.className = 'notepad-panel teams-panel';
panel.hidden = true;
panel.innerHTML = `
  <div class="${DOCK_GRIP}" title="Drag to resize"></div>
  <div class="files-head">
    <span class="title-icon tm-icon"></span>
    <span class="files-title">Teams</span>
    <span class="files-tools">
      <button class="pane-btn" data-tm-panel="${PANEL_ACTION.detach}" title="${DETACH_TITLE}">${ICONS.detach}</button>
      <button class="pane-btn" data-tm-panel="${PANEL_ACTION.close}" title="Close">${ICONS.close}</button>
    </span>
  </div>
  <div class="tm-body"><nav class="tm-rail"></nav><section class="tm-main"></section></div>`;
byId(WORKSPACE_ID).append(panel);
const head = find(panel, PANEL_HEAD);
const rail = find(panel, '.tm-rail');
const main = find(panel, '.tm-main');

/** Which run is open on the right; none shows the start view (or the team being edited). @type {string | null} */
let openRunId = null;

/** Runs on the left: live ones, then the last few that ended. */
function railRuns() {
  const live = teams.runs.filter(r => r.state !== RUN_STATE.done);
  const done = teams.runs.filter(r => r.state === RUN_STATE.done).slice(-ENDED_SHOWN).reverse();
  return [...live, ...done].map(r => {
    const asks = r.inbox.filter(i => i.forYou && !i.answer).length;
    const landed = r.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
    return `<div class="tm-run${r.id === openRunId ? ' on' : ''}" data-run="${escapeHtml(r.id)}"><span class="tm-dot st-${r.state}${asks ? ' asks' : ''}"></span>
      <span class="tm-run-name">${escapeHtml(r.name)}</span>${asks ? `<span class="tm-need">${asks}</span>` : `<span class="tm-progress">${landed}/${r.tasks.length}</span>`}
      <span class="tm-run-team">${escapeHtml(r.team.name)}</span></div>`;
  }).join('') || '<div class="tm-none">No runs yet</div>';
}

function drawRail() {
  rail.innerHTML = `<div class="tm-rail-head">Teams<button class="pane-btn" data-tm-edit="" title="New team">${ICONS.plus}</button></div>
    ${teams.list.map(t => `<div class="tm-def" data-tm-edit="${escapeHtml(t.id)}" title="Edit ${escapeHtml(t.name)}">${escapeHtml(t.name)}<span>${t.members.map(m => agentBadge(m.agent)).join('')}</span></div>`).join('')}
    <div class="tm-rail-head">Runs<button class="pane-btn" data-tm-new title="New run">${ICONS.plus}</button></div>${railRuns()}`;
}

/**
 * Draws what the Teams window shows.
 * @param {boolean} [changed] a run or the teams changed on the host (not something done here)
 */
function render(changed = false) {
  if (panel.hidden) return;
  drawRail();
  const run = openRunId ? runById(openRunId) : null;
  // A form being typed in isn't drawn again under the caret when a run elsewhere changes.
  if (changed && (!run || isEditing()) && main.querySelector('.tm-start, .tm-form') && main.contains(main.ownerDocument.activeElement)) return;
  main.classList.toggle('tm-has-run', !!run && !isEditing());
  if (isEditing()) drawForm(main);
  else if (run) drawRun(main, run);
  else drawStart(main);
}

/** The Teams button's count: what waits on you across runs. */
function showCount() {
  const count = find(button, '.tool-count');
  const n = needsYou().length;
  count.hidden = n === 0;
  count.textContent = String(n);
  button.title = n ? `Teams: ${n} need${n === 1 ? 's' : ''} you` : 'Teams';
}

/** @param {{ quiet?: boolean, here?: boolean }} [options] */
function show({ here = false } = {}) {
  loadTeams();
  const reopens = dock.reopensWindowed(here);
  dock.setOpen(true);
  render();
  if (reopens) dock.reopenWindow();
}

const dock = dockPanel({
  panel, head, key: WINDOW_KEY, name: NAME, icon: /** @type {Element} */ (button.firstElementChild).outerHTML, handle: HANDLE,
  dockVar: TEAMS_DOCK, stored: () => state.teamsWindow, button, showCount, show, render: () => render(), focus: () => main.focus(),
});

/**
 * Whether the Teams window is open on a run.
 * @param {string} run
 */
export const showsRun = run => !panel.hidden && openRunId === run;

/** The Teams window on or off (the title bar's button, the palette). */
export const toggleTeams = () => dock.toggle();

/**
 * Opens the Teams window at a run, at a new run (null), or at a new team.
 * @param {{ run?: string | null, newTeam?: boolean }} [at]
 */
export function openTeams({ run = null, newTeam = false } = {}) {
  openRunId = run;
  if (newTeam) editTeam('');
  else stopEditing();
  if (panel.hidden) show();
  else {
    render();
    if (dock.isDetached()) dock.toggle();
  }
}

panel.addEventListener('click', async e => {
  const target = targetOf(e);
  const panelAction = /** @type {HTMLElement | null} */ (target.closest('[data-tm-panel]'))?.dataset.tmPanel;
  if (panelAction === PANEL_ACTION.close) return dock.hide();
  if (panelAction === PANEL_ACTION.detach) return void (dock.isDetached() ? dock.dockBack() : dock.detach());
  const edit = /** @type {HTMLElement | null} */ (target.closest('[data-tm-edit]'));
  const runRow = /** @type {HTMLElement | null} */ (target.closest('.tm-rail [data-run], .tm-endeds [data-run]'));
  if (edit) {
    editTeam(edit.dataset.tmEdit ?? '');
    return render();
  }
  if (runRow) {
    openRunId = runRow.dataset.run ?? null;
    stopEditing();
    return render();
  }
  if (target.closest('[data-tm-new]')) {
    openRunId = null;
    stopEditing();
    return render();
  }
  if (isEditing()) return (await clickForm(target), render());
  const run = openRunId ? runById(openRunId) : null;
  if (run) clickRun(run, target, render);
  else clickStart(target, { redraw: render, openRun: id => { openRunId = id; render(); } });
});

const typed = (/** @type {Event} */ e) => {
  const target = targetOf(e);
  if (isEditing()) inputForm(target);
  else if (!openRunId) inputStart(target);
  else keepDraft(target);
};
panel.addEventListener('input', typed);
panel.addEventListener('change', typed);

// Going to a member's terminal from elsewhere: the Teams window at its run, the terminal shown there.
on(EVENTS.teamTab, (/** @type {Tab} */ tab) => {
  if (!tab.team) return;
  const run = runById(tab.team.run);
  if (openRunId !== tab.team.run || panel.hidden) openTeams({ run: tab.team.run });
  const member = run?.members.find(m => m.id === tab.team?.member);
  if (member && !member.shown) showMember(tab.team.run, member.id, true);
});

on(EVENTS.teams, () => {
  showCount();
  render(true);
});

/** Shows the Teams window as it was left, and its button's count (main.js, once the saved state is in). */
export function initTeams() {
  dock.restorePlace();
  loadTeams();
  if (state.teamsWindow.open) show({ quiet: true });
  persist();
}
button.addEventListener('click', toggleTeams);
