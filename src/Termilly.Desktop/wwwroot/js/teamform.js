// @ts-check
// A team made or changed in the Teams window: its name, its members (a role, the agent and model, when Termilly starts
// it), what waits for your OK, and its limits. A team isn't part of a workspace: only a run's goal and folder change.

import { escapeHtml } from './ui.js';
import { dropdown } from './popups.js';
import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { newId } from './store.js';
import { TEAM_ROLE, TEAM_AGENT, TEAM_STARTS } from './constants.js';
import { teams, saveTeam, deleteTeam, TEAM_ID } from './teamstate.js';
import { roleWord } from './teamstart.js';

/** When each role starts by default, when it's added. @type {Readonly<Record<string, string>>} */
const DEFAULT_STARTS = Object.freeze({
  [TEAM_ROLE.orchestrator]: TEAM_STARTS.everyRun, [TEAM_ROLE.builder]: TEAM_STARTS.perTask,
  [TEAM_ROLE.reviewer]: TEAM_STARTS.perCommit, [TEAM_ROLE.designer]: TEAM_STARTS.designTasks,
});
const STARTS_WORD = Object.freeze({
  [TEAM_STARTS.everyRun]: 'Every run', [TEAM_STARTS.perTask]: 'One per task', [TEAM_STARTS.perCommit]: 'Each commit, read-only', [TEAM_STARTS.designTasks]: 'Design tasks only',
});
const DEFAULT_LIMIT = 15;
const DEFAULT_SLEEP = 60;

/** The team being edited: a copy, saved on Save. @type {import('./teamstate.js').TeamDefinition | null} */
let editing = null;

/**
 * Starts editing a team, or a new one (from Full team's members) when there's no id.
 * @param {string} id
 */
export function editTeam(id) {
  const found = teams.list.find(t => t.id === id);
  editing = found ? structuredClone(found) : {
    id: newId(TEAM_ID), name: 'New team', members: structuredClone(teams.list[0]?.members ?? []),
    asks: { plan: true, land: true, goal: true }, buildersAtOnce: 2, costLimit: DEFAULT_LIMIT, sleepAfterMinutes: DEFAULT_SLEEP,
  };
}

export const isEditing = () => editing !== null;

/** Going somewhere else in the Teams window leaves the team being edited, unsaved. */
export const stopEditing = () => { editing = null; };

/** @param {Record<string, string>} options @param {string} picked @param {string} cls */
const select = (options, picked, cls) => `<select class="${cls}" aria-label="${cls}">${Object.entries(options).map(([v, w]) => `<option value="${v}"${v === picked ? ' selected' : ''}>${escapeHtml(w)}</option>`).join('')}</select>`;

/**
 * Draws the form in `main`.
 * @param {HTMLElement} main
 */
export function drawForm(main) {
  if (!editing) return;
  const t = editing;
  const roles = Object.fromEntries(Object.values(TEAM_ROLE).map(r => [r, roleWord(r)]));
  const agents = { [TEAM_AGENT.claude]: 'Claude Code', [TEAM_AGENT.codex]: 'Codex' };
  const rows = t.members.map((m, i) => `<div class="tm-form-member" data-row="${i}">${select(roles, m.role, 'tm-role')}${select(agents, m.agent, 'tm-agent')}
    <input class="input tm-model" value="${escapeHtml(m.model)}" placeholder="Its default model" spellcheck="false">${select(STARTS_WORD, m.starts, 'tm-starts')}
    <button class="pane-btn" data-tm-remove="${i}" title="Remove">Remove</button></div>`).join('');
  const ask = (/** @type {'plan' | 'land' | 'goal'} */ key, /** @type {string} */ words) => `<label class="tm-check"><input type="checkbox" data-tm-ask="${key}"${t.asks[key] ? ' checked' : ''}> ${words}</label>`;
  main.innerHTML = `<div class="tm-form"><h2>${teams.list.some(x => x.id === t.id) ? `Edit ${escapeHtml(t.name)}` : 'New team'}</h2>
    <p class="tm-sub">A set of roles, not a fixed crew: each member starts when there's work for it and closes when its task lands.</p>
    <label class="tm-field">Name <input class="input tm-name" value="${escapeHtml(t.name)}"></label>
    <div class="tm-field">Members</div><div class="tm-form-members">${rows}<button class="btn" data-tm-add>Add member</button></div>
    <div class="tm-field">Ask me before</div><div class="tm-start-row">${ask('plan', 'The plan starts')}${ask('land', 'Each task lands')}${ask('goal', 'The goal is closed')}</div>
    <div class="tm-start-row"><label>Builders at once <input class="input tm-num" data-tm-num="buildersAtOnce" type="number" min="1" max="4" value="${t.buildersAtOnce}"></label>
      <label>Pause at a cost of ($, 0 for none) <input class="input tm-num" data-tm-num="costLimit" type="number" min="0" value="${t.costLimit}"></label>
      <label>Idle members sleep after (minutes, 0 for never) <input class="input tm-num" data-tm-num="sleepAfterMinutes" type="number" min="0" value="${t.sleepAfterMinutes}"></label></div>
    <p class="tm-sub">Not tied to a workspace: the folder, branch and check are picked when a run starts.</p>
    <div class="tm-form-tools"><button class="btn" data-tm-delete>Delete</button><span></span><button class="btn" data-tm-cancel>Cancel</button><button class="btn primary" data-tm-save>Save team</button></div></div>`;
  for (const s of main.querySelectorAll('select')) dropdown(/** @type {HTMLSelectElement} */ (s));
}

/**
 * Keeps what's changed in the form.
 * @param {HTMLElement} target
 */
export function inputForm(target) {
  if (!editing) return;
  const row = /** @type {HTMLElement | null} */ (target.closest('[data-row]'));
  const member = row ? editing.members[Number(row.dataset.row)] : null;
  const value = /** @type {HTMLInputElement} */ (target).value;
  if (target.classList.contains('tm-name')) editing.name = value;
  else if (member && target.classList.contains('tm-role')) {
    member.role = value;
    member.starts = DEFAULT_STARTS[value] ?? member.starts;
  } else if (member && target.classList.contains('tm-agent')) member.agent = value;
  else if (member && target.classList.contains('tm-model')) member.model = value.trim();
  else if (member && target.classList.contains('tm-starts')) member.starts = value;
  else if (target.dataset.tmAsk) editing.asks[/** @type {'plan' | 'land' | 'goal'} */ (target.dataset.tmAsk)] = /** @type {HTMLInputElement} */ (target).checked;
  else if (target.dataset.tmNum) editing[/** @type {'buildersAtOnce' | 'costLimit' | 'sleepAfterMinutes'} */ (target.dataset.tmNum)] = Math.max(0, Number(value) || 0);
}

/**
 * A click in the form: add or remove a member, save, cancel or delete. Returns true once the form is done with.
 * @param {HTMLElement} target
 * @returns {Promise<boolean>}
 */
export async function clickForm(target) {
  if (!editing) return true;
  if (target.closest('[data-tm-add]')) editing.members.push({ role: TEAM_ROLE.builder, agent: TEAM_AGENT.claude, model: '', starts: TEAM_STARTS.perTask });
  else if (target.closest('[data-tm-remove]')) editing.members.splice(Number(/** @type {HTMLElement} */ (target.closest('[data-tm-remove]')).dataset.tmRemove), 1);
  else if (target.closest('[data-tm-cancel]')) editing = null;
  else if (target.closest('[data-tm-save]')) {
    if (!editing.members.some(m => m.role === TEAM_ROLE.builder)) {
      showToast({ text: 'A team needs a builder', state: TOAST.failed });
      return false;
    }
    editing.buildersAtOnce = Math.max(1, editing.buildersAtOnce);
    saveTeam({ ...editing, builtIn: false });
    editing = null;
  } else if (target.closest('[data-tm-delete]')) {
    if (!await confirmDialog({ title: `Delete ${editing.name}?`, body: 'Runs that used it keep going.', confirm: 'Delete team' })) return false;
    deleteTeam(editing.id);
    editing = null;
  } else return false;
  return editing === null;
}
