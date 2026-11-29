// @ts-check
// The Teams window with no run open: what the team should build, which team, where, and the check that must pass before
// anything lands; the teams below to pick or edit; runs that ended. A goal typed here becomes a To do task too, so
// every run has one home, its plan shown there as steps.

import { state, lastFolderOf, saveNow, emit, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { dropdown } from './popups.js';
import { showToast, TOAST } from './toasts.js';
import { addTasks, LIST_KIND, openTodo } from './todo.js';
import { RUN_STATE } from './constants.js';
import { teams, startRun } from './teamstate.js';
import { agentBadge, iconHtml, TEAM_ICON } from './teamviews.js';
import { GIT_TAB } from './gitwindowstate.js';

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

/** A team as a card to pick: its members and when each starts, its limits. @param {import('./teamstate.js').TeamDefinition} t */
const teamCard = t => `<div class="tm-team${t.id === form.team ? ' on' : ''}" data-team="${escapeHtml(t.id)}">
    <div class="tm-team-head">${iconHtml(TEAM_ICON, 'tm-team-ic')}${escapeHtml(t.name)}<button class="pane-btn" data-tm-edit="${escapeHtml(t.id)}" title="Edit ${escapeHtml(t.name)}">${ICONS.rename}</button></div>
    <div class="tm-team-members">${t.members.map(m => `<div class="tm-team-member">${agentBadge(m.agent)}${escapeHtml(roleWord(m.role))}<span>${escapeHtml(startsWord(m.starts))}</span></div>`).join('')}</div>
    <div class="tm-team-foot">${t.costLimit > 0 ? `Pauses at $${t.costLimit}` : 'No cost limit'} · ${t.buildersAtOnce} at once</div></div>`;

/** A field in the goal's bar: an icon and what it holds. @param {string} field @param {string} icon @param {string} value @param {string} hint @param {string} title */
const pill = (field, icon, value, hint, title) => `<label class="tm-pill${field === FIELD.folder ? ' wide' : ''}" title="${title}">${iconHtml(icon)}<input data-tm-field="${field}" value="${escapeHtml(value)}" placeholder="${hint}" spellcheck="false" aria-label="${title}"></label>`;

/**
 * Draws the start view in `main`.
 * @param {HTMLElement} main
 */
export function drawStart(main) {
  form.team ||= teams.list[0]?.id ?? '';
  form.folder ||= folderNow();
  const ended = teams.runs.filter(r => r.state === RUN_STATE.done).slice(-ENDED_SHOWN).reverse()
    .map(r => `<div class="tm-ended" data-run="${escapeHtml(r.id)}">${escapeHtml(r.name)}<span>${escapeHtml(r.team.name)}</span><span>${r.tasks.length} tasks</span></div>`).join('');
  main.innerHTML = `<div class="tm-start tm-card">
    <h2>What should the team build?</h2><p class="tm-sub">The Orchestrator plans it first; nothing changes before you approve the plan.</p>
    <div class="tm-composer"><textarea class="tm-goal-box" rows="3" placeholder="The goal, and how to tell it's done">${escapeHtml(form.goal)}</textarea>
      <div class="tm-bar"><select class="field tm-team-pick" aria-label="Team">${teams.list.map(t => `<option value="${escapeHtml(t.id)}"${t.id === form.team ? ' selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}</select>
        ${pill(FIELD.folder, ICONS.folder, form.folder, 'Folder', 'Folder')}${pill(FIELD.branch, ICONS.git, form.branch, 'Its current branch', 'From branch')}${pill(FIELD.check, ICONS.tick, form.check, 'npm test', 'Check before landing')}
        <button class="btn primary tm-start-button">Start</button></div></div>
    <div class="tm-from">Or start from <button class="btn" data-tm-from="todo">${ICONS.todo}A To do item</button><button class="btn" data-tm-from="issue">${ICONS.git}A GitHub issue</button>
      <button class="tm-check-line" role="switch" aria-checked="${form.show}" data-tm-field="${FIELD.show}"><span class="switch"><span></span></span>Show the members' terminals from the start</button></div>
    <div class="tm-section">Teams<button class="pane-btn" data-tm-edit="" title="New team">${ICONS.plus}</button></div><div class="tm-teams">${teams.list.map(teamCard).join('')}</div>
    ${ended ? `<div class="tm-section">Recent runs</div><div class="tm-endeds">${ended}</div>` : ''}</div>`;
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
  if (field === FIELD.folder || field === FIELD.branch || field === FIELD.check) form[field] = /** @type {HTMLInputElement} */ (target).value;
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
  } else if (target.closest(`[data-tm-field="${FIELD.show}"]`)) {
    form.show = !form.show;
    then.redraw();
  } else if (target.closest('.tm-start-button')) start(then.openRun);
  else if (target.closest('[data-tm-from="issue"]')) emit(EVENTS.openGit, { folder: form.folder.trim() || null, show: GIT_TAB.issues });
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
