// @ts-check
// The Teams window with no run open: what the team should build, which team, where, and the check that must pass before
// anything lands; the teams below to pick or edit; runs that ended. A goal typed here becomes a To do task too, so
// every run has one home, its plan shown there as steps.

import { state, lastFolderOf, saveNow } from './store.js';
import { escapeHtml } from './ui.js';
import { dropdown } from './popups.js';
import { showToast, TOAST } from './toasts.js';
import { addTasks, LIST_KIND, openTodo } from './todo.js';
import { RUN_STATE } from './constants.js';
import { teams, startRun } from './teamstate.js';
import { agentBadge } from './teamviews.js';

/** How many ended runs it lists, and how long a goal's first line may be as its To do task's title. */
const ENDED_SHOWN = 5;
const TITLE_LENGTH = 120;
/** The start form's fields, by their data-tm-field. */
const FIELD = Object.freeze({ folder: 'folder', branch: 'branch', check: 'check', show: 'show' });
/** What the start form keeps while the window redraws: what was typed and picked. */
const form = { goal: '', team: '', folder: '', branch: '', check: '', show: false };

/** The folder a run starts in by default: the focused terminal's, else its workspace's. */
function folderNow() {
  const ws = state.workspaces.find(w => w.id === state.activeId);
  const tab = ws?.focusId ? state.tabs.get(ws.focusId) : null;
  return (tab ? lastFolderOf(tab) : null) ?? ws?.cwd ?? '';
}

/** What a member's start says, in a line. @param {string} starts */
const startsWord = starts => ({ run: 'Every run', task: 'One per task', commit: 'Each commit, read-only', design: 'Design tasks only' })[starts] ?? starts;

/**
 * Draws the start view in `main`.
 * @param {HTMLElement} main
 */
export function drawStart(main) {
  form.team ||= teams.list[0]?.id ?? '';
  form.folder ||= folderNow();
  const cards = teams.list.map(t => `<div class="tm-team${t.id === form.team ? ' on' : ''}" data-team="${escapeHtml(t.id)}">
    <div class="tm-team-head">${escapeHtml(t.name)}<button class="pane-btn" data-tm-edit="${escapeHtml(t.id)}" title="Edit ${escapeHtml(t.name)}">Edit</button></div>
    ${t.members.map(m => `<div class="tm-team-member">${agentBadge(m.agent)}${escapeHtml(roleWord(m.role))}<span>${escapeHtml(startsWord(m.starts))}</span></div>`).join('')}
    <div class="tm-team-foot">${t.costLimit > 0 ? `Pauses at $${t.costLimit}` : 'No cost limit'} · ${t.buildersAtOnce} at once</div></div>`).join('');
  const ended = teams.runs.filter(r => r.state === RUN_STATE.done).slice(-ENDED_SHOWN).reverse()
    .map(r => `<div class="tm-ended" data-run="${escapeHtml(r.id)}">${escapeHtml(r.name)}<span>${escapeHtml(r.team.name)}</span><span>${r.tasks.length} tasks</span></div>`).join('');
  main.innerHTML = `<div class="tm-start">
    <h2>What should the team build?</h2><p class="tm-sub">The Orchestrator plans it first; nothing changes before you approve the plan.</p>
    <textarea class="input tm-goal-box" rows="3" placeholder="The goal, and how to tell it's done">${escapeHtml(form.goal)}</textarea>
    <div class="tm-start-row">
      <label>Team <select class="tm-team-pick" aria-label="Team">${teams.list.map(t => `<option value="${escapeHtml(t.id)}"${t.id === form.team ? ' selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}</select></label>
      <label>Folder <input class="input" data-tm-field="${FIELD.folder}" value="${escapeHtml(form.folder)}" spellcheck="false"></label>
      <label>From branch <input class="input" data-tm-field="${FIELD.branch}" value="${escapeHtml(form.branch)}" placeholder="Its current branch" spellcheck="false"></label>
      <label>Check before landing <input class="input" data-tm-field="${FIELD.check}" value="${escapeHtml(form.check)}" placeholder="npm test" spellcheck="false"></label>
    </div>
    <div class="tm-start-row"><label class="tm-check"><input type="checkbox" data-tm-field="${FIELD.show}"${form.show ? ' checked' : ''}> Show the members' terminals from the start</label>
      <span class="tm-from">Or start from <button class="btn" data-tm-from="todo">A To do item</button></span>
      <button class="btn primary tm-start-button">Start</button></div>
    <div class="tm-section">Teams<button class="pane-btn" data-tm-edit="" title="New team">New team</button></div><div class="tm-teams">${cards}</div>
    ${ended ? `<div class="tm-section">Ended runs</div><div class="tm-endeds">${ended}</div>` : ''}</div>`;
  dropdown(/** @type {HTMLSelectElement} */ (main.querySelector('.tm-team-pick')));
}

/** A role's name. @param {string} role */
export const roleWord = role => role.charAt(0).toUpperCase() + role.slice(1);

/**
 * Keeps what's typed in the start form as it changes.
 * @param {HTMLElement} target
 */
export function inputStart(target) {
  if (target.classList.contains('tm-goal-box')) form.goal = /** @type {HTMLTextAreaElement} */ (target).value;
  else if (target.classList.contains('tm-team-pick')) form.team = /** @type {HTMLSelectElement} */ (target).value;
  const field = target.dataset.tmField;
  if (field === FIELD.show) form.show = /** @type {HTMLInputElement} */ (target).checked;
  else if (field === FIELD.folder || field === FIELD.branch || field === FIELD.check) form[field] = /** @type {HTMLInputElement} */ (target).value;
}

/**
 * A click in the start view: a team picked, Start, or start from To do.
 * @param {HTMLElement} target
 * @param {{ redraw: () => void, openRun: (id: string) => void }} then
 */
export function clickStart(target, then) {
  const team = /** @type {HTMLElement | null} */ (target.closest('[data-team]'));
  if (team && !target.closest('[data-tm-edit]')) {
    form.team = team.dataset.team ?? form.team;
    then.redraw();
  } else if (target.closest('.tm-start-button')) start(then.openRun);
  else if (target.closest('[data-tm-from="todo"]')) {
    if (state.activeId) openTodo({ kind: LIST_KIND.workspace, id: state.activeId });
    showToast({ text: 'Pick Implement on an item, then a team' });
  }
}

/**
 * Starts the run: a To do task for it in the workspace's list first, then the run on the host.
 * @param {(id: string) => void} openRun
 */
async function start(openRun) {
  const goal = form.goal.trim();
  if (!goal) return showToast({ text: 'Say what the team should build', state: TOAST.failed });
  if (!form.folder.trim()) return showToast({ text: 'Pick the folder it works in', state: TOAST.failed });
  const owner = state.activeId;
  const [todoTask] = owner ? addTasks({ kind: LIST_KIND.workspace, id: owner }, [{ text: goal.split('\n')[0].slice(0, TITLE_LENGTH), details: goal }]) : [];
  saveNow(); // the host keeps To do lists: it needs this task before the plan comes
  try {
    const run = await startRun({ teamId: form.team, goal, folder: form.folder.trim(), baseBranch: form.branch.trim(), check: form.check.trim(), show: form.show, todoTask: todoTask ?? null, todoOwner: owner ?? null });
    form.goal = '';
    if (run) openRun(run);
  } catch (e) {
    showToast({ text: `Not started: ${/** @type {Error} */ (e).message}`, state: TOAST.failed });
  }
}
