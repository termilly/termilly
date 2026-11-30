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
import { drawRun, clickRun, keepDraft, membersHtml } from './teamrun.js';
import { drawStart, clickStart, inputStart } from './teamstart.js';
import { editTeam, isEditing, editedId, stopEditing, drawForm, inputForm, clickForm, refreshModels } from './teamform.js';
import { agentBadge, iconHtml, TEAM_ICON } from './teamviews.js';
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
const PERCENT = 100;

const button = byId('teams-button');
const panel = document.createElement('aside');
panel.className = 'notepad-panel teams-panel';
panel.hidden = true;
panel.innerHTML = `
  <div class="${DOCK_GRIP}" title="Drag to resize"></div>
  <div class="files-head tm-top">
    <span class="title-icon">${TEAM_ICON}</span>
    <span class="files-title">Teams</span>
    <span class="tm-tag"></span>
    <span class="files-tools">
      <button class="pane-btn" data-tm-panel="${PANEL_ACTION.detach}" title="${DETACH_TITLE}">${ICONS.detach}</button>
      <button class="pane-btn" data-tm-panel="${PANEL_ACTION.close}" title="Close">${ICONS.close}</button>
    </span>
  </div>
  <div class="tm-body"><nav class="tm-rail"></nav><section class="tm-main" tabindex="-1"></section></div>`;
byId(WORKSPACE_ID).append(panel);
const head = find(panel, PANEL_HEAD);
const rail = find(panel, '.tm-rail');
const main = find(panel, '.tm-main');
const tag = find(panel, '.tm-tag');

/** Which run is open on the right; none shows the start view (or the team being edited). @type {string | null} */
let openRunId = null;

/** Runs on the left: live ones, then the last few that ended. */
function railRuns() {
  const live = teams.runs.filter(r => r.state !== RUN_STATE.done);
  const done = teams.runs.filter(r => r.state === RUN_STATE.done).slice(-ENDED_SHOWN).reverse();
  return [...live, ...done].map(r => {
    const asks = r.inbox.filter(i => i.forYou && !i.answer).length;
    const landed = r.tasks.filter(t => t.state === TEAM_TASK_STATE.landed).length;
    const share = r.tasks.length ? Math.round((landed / r.tasks.length) * PERCENT) : 0;
    const right = asks ? `<span class="tm-need">${asks}</span>`
      : r.tasks.length ? `<span class="tm-progress"><i><b style="width:${share}%"></b></i>${landed}/${r.tasks.length}</span>` : '';
    const open = r.id === openRunId;
    return `<div class="tm-run${open ? ' on' : ''}" data-run="${escapeHtml(r.id)}"><div class="tm-run-l1"><span class="tm-dot st-${r.state}${asks ? ' asks' : ''}"></span>
      <span class="tm-run-name">${escapeHtml(r.name)}</span>${right}</div>
      <div class="tm-run-l2">${escapeHtml(r.team.name)} · ${escapeHtml(folderName(r.folder))}</div></div>${open ? membersHtml(r) : ''}`;
  }).join('') || '<div class="tm-no-runs">No runs yet</div>';
}

/** @param {string} folder */
const folderName = folder => folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || folder;

function drawRail() {
  const editing = editedId();
  rail.innerHTML = `<div class="tm-rail-head">Teams<button class="pane-btn" data-tm-edit="" title="New team">${ICONS.plus}</button></div>
    ${teams.list.map(t => `<div class="tm-def${t.id === editing ? ' on' : ''}" data-tm-edit="${escapeHtml(t.id)}" title="Edit ${escapeHtml(t.name)}">${iconHtml(TEAM_ICON, 'tm-team-ic')}<span class="tm-def-name">${escapeHtml(t.name)}</span><span class="tm-sqs">${t.members.map(m => agentBadge(m.agent)).join('')}</span></div>`).join('')}
    <div class="tm-rail-head">Runs<button class="pane-btn" data-tm-new title="New run">${ICONS.plus}</button></div>${railRuns()}`;
}

/** Run states that count as going in the bar's line. */
const GOING = /** @type {readonly string[]} */ (Object.freeze([RUN_STATE.planning, RUN_STATE.planReady, RUN_STATE.running]));

/** The bar's line: how many runs are going and how many things wait on you. */
function drawTag() {
  const going = teams.runs.filter(r => GOING.includes(r.state)).length;
  const waiting = needsYou().length;
  const wait = waiting ? `${going ? ', ' : ''}${waiting} need${waiting === 1 ? 's' : ''} you` : '';
  tag.innerHTML = `${going ? `<b>${going} running</b>` : ''}${wait}`;
}

/**
 * Draws what the Teams window shows.
 * @param {boolean} [changed] a run or the teams changed on the host (not something done here)
 */
function render(changed = false) {
  if (panel.hidden) return;
  drawRail();
  drawTag();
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

/**
 * The switch a click toggled, as a selector to find it again once the form is drawn anew; null when it wasn't one.
 * @param {HTMLElement} target
 */
function switchKey(target) {
  const toggle = /** @type {HTMLElement | null} */ (target.closest('[role="switch"]'));
  const ask = toggle?.dataset.tmAsk;
  return ask ? `[data-tm-ask="${ask}"]` : toggle?.dataset.tmField ? `[data-tm-field="${toggle.dataset.tmField}"]` : null;
}

/** Keeps the keyboard on a switch that was drawn anew. @param {string | null} key */
function refocus(key) {
  if (key) /** @type {HTMLElement | null} */ (main.querySelector(key))?.focus();
}

panel.addEventListener('click', async e => {
  const target = targetOf(e);
  const panelAction = /** @type {HTMLElement | null} */ (target.closest('[data-tm-panel]'))?.dataset.tmPanel;
  if (panelAction === PANEL_ACTION.close) return dock.hide();
  if (panelAction === PANEL_ACTION.detach) return void dock.detach(); // in its window, the window's own Return docks it back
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
  const toggled = switchKey(target);
  if (isEditing()) {
    if (await clickForm(target)) render();
    return refocus(toggled);
  }
  const run = openRunId ? runById(openRunId) : null;
  if (run) clickRun(run, target, render);
  else {
    clickStart(target, { redraw: render, openRun: id => { openRunId = id; render(); } });
    refocus(toggled);
  }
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

// Codex's models came in: a team being edited lists them in place, so nothing typed or open is drawn over.
on(EVENTS.planChanged, () => { if (isEditing()) refreshModels(main); });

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
