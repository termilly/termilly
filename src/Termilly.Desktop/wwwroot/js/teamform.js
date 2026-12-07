// @ts-check
// A team made or changed in Settings › Teams (js/settings/teams.js): its name, its members (a role, the agent and model,
// when Termilly starts it), what waits for your OK, and its limits. A team isn't part of a workspace: only a run's
// goal, folder and workspace change.

import { escapeHtml, ICONS } from './ui.js';
import { dropdown } from './popups.js';
import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { newId, emit, EVENTS } from './store.js';
import { TEAM_ROLE, TEAM_AGENT, TEAM_STARTS } from './constants.js';
import { teams, saveTeam, deleteTeam, TEAM_ID } from './teamstate.js';
import { noteTeamChange, TEAM_CHANGE } from './teamnotes.js';
import { teamDraft } from './teamdraft.js';
import { sameTeam, copyOfBuiltIn } from './teamcopy.js';
import { CLAUDE_MODELS, CLAUDE_DEFAULT_ALIAS, DEFAULT_MODEL_LABEL, claudeModelName, keptModelChoices } from './agentmodels.js';
import { codexModels } from './codexmodels.js';
import { showInstructionsOf, closeInstructions, moveInstructions, removedRow, isOpen, instructionsCell, editorHtml, typeInstructions, changedRole, clickInstructions } from './teaminstructions.js';
import { TEAM_AGENT_LOOK, splitsIntoTasks } from './teamviews.js';

/** When each role starts by default, when it's added. @type {Readonly<Record<string, string>>} */
const DEFAULT_STARTS = Object.freeze({
  [TEAM_ROLE.orchestrator]: TEAM_STARTS.everyRun, [TEAM_ROLE.builder]: TEAM_STARTS.perTask,
  [TEAM_ROLE.reviewer]: TEAM_STARTS.perCommit, [TEAM_ROLE.designer]: TEAM_STARTS.designTasks,
});
const STARTS_WORD = Object.freeze({
  [TEAM_STARTS.everyRun]: 'Every run', [TEAM_STARTS.perTask]: 'One per task', [TEAM_STARTS.perCommit]: 'Each commit, read-only', [TEAM_STARTS.designTasks]: 'Design tasks only',
});
/** A role's name. @param {string} role */
const roleWord = role => role.charAt(0).toUpperCase() + role.slice(1);
const DEFAULT_LIMIT = 15;
const DEFAULT_SLEEP = 60;
/** "Start from" with no members. */
const EMPTY = 'empty';
/** What "Start from" calls a team with no members. */
const EMPTY_LABEL = 'Empty';
/** What a new team's members come from: a team's id, or EMPTY. */
let startedFrom = '';
/** The three things a team can ask your OK for, in the form's order. @type {readonly ['plan' | 'land' | 'goal', string][]} */
const ASKS = Object.freeze([['plan', 'The plan starts'], ['land', 'Each task is accepted'], ['goal', 'The run is finished']]);

/** How a team's write is reported: the usual note, or a failed one. */
const NOTES = Object.freeze({
  done: (/** @type {string} */ text) => { showToast({ text }); },
  failed: (/** @type {string} */ text) => { showToast({ text, state: TOAST.failed }); },
});

/** The one line under House rules. */
const HOUSE_HINT = 'Sent to every member, before its own instructions.';

/** The team being edited: a copy, saved on Save. @type {import('./teamstate.js').TeamDefinition | null} */
let editing = null;
/** Whether the team shown has changes that aren't saved: a new one always, till it's saved and the host says it's written. */
const draft = teamDraft();
/** Whether the click being handled saved the team. */
let saved = false;

/**
 * Starts editing a team, or a new one (from Full team's members) when there's no id.
 * @param {string} id
 */
export function editTeam(id) {
  const found = teams.list.find(t => t.id === id);
  startedFrom = teams.list[0]?.id ?? EMPTY;
  codexModels(); // asked now, so Codex's models are in by the time a member's list opens
  editing = found ? structuredClone(found) : {
    id: newId(TEAM_ID), name: 'New team', members: structuredClone(teams.list[0]?.members ?? []),
    asks: { plan: true, land: true, goal: true }, buildersAtOnce: 2, costLimit: DEFAULT_LIMIT, sleepAfterMinutes: DEFAULT_SLEEP,
    houseRules: teams.list[0]?.houseRules ?? '',
  };
  showInstructionsOf(editing.id);
  draft.reset(!found);
}

export const isEditing = () => editing !== null;

/** Whether the team shown has changes that aren't saved. */
export const hasChanges = () => draft.hasChanges();

/** Shows no team: what was changed and not saved is dropped. */
export function stopEditing() {
  editing = null;
  draft.reset(false);
}

/** The id of the team being edited, or null. */
export const editedId = () => editing?.id ?? null;

/** A dropdown's options, the picked one selected; values escaped too, so a saved one comes back as it was. */
const optionsHtml = (/** @type {Record<string, string>} */ options, /** @type {string} */ picked) => Object.entries(options).map(([v, w]) => `<option value="${escapeHtml(v)}"${v === picked ? ' selected' : ''}>${escapeHtml(w)}</option>`).join('');
/** @param {Record<string, string>} options @param {string} picked @param {string} cls */
const select = (options, picked, cls) => `<select class="field ${cls}" aria-label="${cls}">${optionsHtml(options, picked)}</select>`;

/**
 * The models a member's agent can run, by the value saved (none for the agent's default), with the one it has kept
 * even when the agent doesn't list it (so opening a team never changes it).
 * @param {import('./teamstate.js').TeamMemberSpec} m
 * @returns {Record<string, string>}
 */
function modelChoices(m) {
  const listed = m.agent === TEAM_AGENT.codex
    ? codexModels().map(x => [x.slug, x.name])
    : CLAUDE_MODELS.filter(x => x.alias !== CLAUDE_DEFAULT_ALIAS).map(x => [x.alias, x.label]);
  const choices = Object.fromEntries([['', DEFAULT_MODEL_LABEL], ...listed]);
  // Named as the status bar names it ("claude-sonnet-4-5-20250929" → "Sonnet 4.5"); the id stays the value saved.
  return keptModelChoices(choices, m.model, m.agent === TEAM_AGENT.claude ? claudeModelName(m.model) : m.model);
}

/** A member as a row of the table. @param {import('./teamstate.js').TeamMemberSpec} m @param {number} i */
function memberRow(m, i) {
  const roles = Object.fromEntries(Object.values(TEAM_ROLE).map(r => [r, roleWord(r)]));
  const agents = Object.fromEntries(Object.entries(TEAM_AGENT_LOOK).map(([agent, look]) => [agent, look.name]));
  return `<div class="tm-mem-row${isOpen(i) ? ' open' : ''}" data-row="${i}">${select(roles, m.role, 'tm-role')}${select(agents, m.agent, 'tm-agent')}
    ${select(modelChoices(m), m.model, 'tm-model')}${select(STARTS_WORD, m.starts, 'tm-starts')}${instructionsCell(m, i)}
    <button class="pane-btn" data-tm-remove="${i}" title="Remove">${ICONS.close}</button></div>${editorHtml(m, i)}`;
}

/** A number field with its unit inside. @param {'buildersAtOnce' | 'costLimit' | 'sleepAfterMinutes'} key @param {string} label @param {string} unit @param {string} title @param {number} min */
const numberField = (key, label, unit, title, min) => `<label class="tm-label" title="${title}">${label}<span class="tm-unit">
  <input class="field" data-tm-num="${key}" type="number" min="${min}" value="${editing?.[key] ?? 0}">${unit ? `<span>${unit}</span>` : ''}</span></label>`;

/** The form itself. */
const FORM = '.tm-form';
/** Builders at once's field. */
const BUILDERS_FIELD = '[data-tm-builders]';

/**
 * Builders at once: off without an Orchestrator, whose split of the goal into tasks is what gives a second builder
 * work. What was set is kept for when one is added.
 * @param {{ members: { role: string }[] }} t
 */
const buildersHtml = t => (splitsIntoTasks(t.members)
  ? numberField('buildersAtOnce', 'Builders at once', '', 'How many builders work at the same time', 1)
  : `<label class="tm-label off" title="Without an Orchestrator the goal is one task">Builders at once<span class="tm-unit">
  <input class="field" type="number" value="1" disabled></span><i class="tm-num-note">Needs an Orchestrator</i></label>`)
  .replace('<label class="tm-label', '<label data-tm-builders class="tm-label');

/** "Start from" for a new team: the teams there are, or none. */
function templatesHtml() {
  const options = [...teams.list.map(t => [t.id, t.name]), [EMPTY, EMPTY_LABEL]];
  return `<div class="tm-label">Start from<div class="seg tm-templates">${options.map(([id, name]) => `<button data-tm-from-team="${escapeHtml(id)}" class="${id === startedFrom ? 'on' : ''}">${escapeHtml(name)}</button>`).join('')}</div></div>`;
}

/**
 * Draws the form in `main`.
 * @param {HTMLElement} main
 */
export function drawForm(main) {
  if (!editing) return;
  const t = editing;
  const saved = teams.list.some(x => x.id === t.id);
  const oks = ASKS.map(([key, words]) => `<button class="tm-check-line" role="switch" aria-checked="${t.asks[key]}" data-tm-ask="${key}"><span class="switch"><span></span></span>${words}</button>`).join('');
  main.innerHTML = `<div class="tm-form"><div class="tm-form-head"><h2>${saved ? escapeHtml(t.name) : 'New team'}</h2>
    <p class="tm-sub">A set of roles, not a fixed crew: each member starts when there's work for it and closes when its task is accepted.</p></div>
    <div class="tm-form-body">${saved ? '' : templatesHtml()}
    <label class="tm-label tm-name-field">Name<input class="field tm-team-name" value="${escapeHtml(t.name)}"></label>
    <label class="tm-label">House rules<span class="tm-hint">${HOUSE_HINT}</span>
      <textarea class="field tm-text tm-house" rows="4" spellcheck="false">
${escapeHtml(t.houseRules ?? '')}</textarea></label>
    <div class="tm-label">Members<div class="tm-mem-table"><div class="tm-mem-row head"><span>Role</span><span>Agent</span><span>Model</span><span>Starts</span><span>Instructions</span><span></span></div>
      ${t.members.map(memberRow).join('')}<button class="tm-add-member" data-tm-add>${ICONS.plus}Add member</button></div></div>
    <div class="tm-label">Ask me before<div class="tm-oks">${oks}</div></div>
    <div class="tm-limits">${buildersHtml(t)}
      ${numberField('costLimit', 'Pause at a cost of', '$', '0 for no limit', 0)}${numberField('sleepAfterMinutes', 'Idle members sleep after', 'min', '0 for never', 0)}</div>
</div>
    <div class="tm-form-foot">${saved ? '<button class="btn" data-tm-duplicate>Duplicate</button><button class="btn" data-tm-delete>Delete</button>' : ''}
      <span class="tm-right"><button class="btn" data-tm-cancel>Cancel</button><button class="btn primary" data-tm-save>Save team</button></span></div></div>`;
  for (const s of main.querySelectorAll('select')) dropdown(/** @type {HTMLSelectElement} */ (s));
}

/**
 * A new team's members, asks and limits from another team, or none (Empty); its name stays.
 * @param {string} id
 */
function startFrom(id) {
  if (!editing) return;
  startedFrom = id;
  const from = teams.list.find(t => t.id === id);
  editing.members = from ? structuredClone(from.members) : [];
  editing.houseRules = from?.houseRules ?? '';
  closeInstructions();
  if (from) Object.assign(editing, { asks: { ...from.asks }, buildersAtOnce: from.buildersAtOnce, costLimit: from.costLimit, sleepAfterMinutes: from.sleepAfterMinutes });
}

/**
 * Shows a row's start as the draft has it, after its role changed it.
 * @param {HTMLElement | null} row
 * @param {string} starts
 */
function showStarts(row, starts) {
  const pick = /** @type {HTMLSelectElement | null} */ (row?.querySelector('select.tm-starts') ?? null);
  if (!pick) return;
  pick.value = starts;
  dropdown(pick);
}

/**
 * Lists a row's models anew in place (its agent changed, or Codex's models came in), so nothing else is drawn again.
 * @param {Element | null} row
 * @param {import('./teamstate.js').TeamMemberSpec} m
 */
function fillModels(row, m) {
  const pick = /** @type {HTMLSelectElement | null} */ (row?.querySelector('select.tm-model') ?? null);
  if (!pick) return;
  pick.innerHTML = optionsHtml(modelChoices(m), m.model);
  dropdown(pick);
}

/**
 * Lists every row's models anew: Codex's models came in after the form was drawn.
 * @param {HTMLElement} main
 */
export function refreshModels(main) {
  if (!editing) return;
  for (const row of main.querySelectorAll('.tm-mem-row[data-row]')) {
    const member = editing.members[Number(/** @type {HTMLElement} */ (row).dataset.row)];
    if (member) fillModels(row, member);
  }
}

/**
 * Shows a row's pen and editor anew, after its role changed them.
 * @param {HTMLElement | null} row
 * @param {import('./teamstate.js').TeamMemberSpec} m
 */
function showInstructions(row, m) {
  const i = Number(row?.dataset.row);
  const cell = row?.querySelector('.tm-instr-cell');
  if (cell) cell.outerHTML = instructionsCell(m, i);
  const editor = row?.nextElementSibling;
  if (editor?.classList.contains('tm-editor')) editor.outerHTML = editorHtml(m, i);
}

/**
 * Keeps what's changed in the form.
 * @param {HTMLElement} target
 */
export function inputForm(target) {
  if (!editing) return;
  draft.edited();
  const row = /** @type {HTMLElement | null} */ (target.closest('[data-row]'));
  const member = row ? editing.members[Number(row.dataset.row)] : null;
  const value = /** @type {HTMLInputElement} */ (target).value;
  if (target.classList.contains('tm-team-name')) editing.name = value;
  else if (target.classList.contains('tm-house')) editing.houseRules = value;
  else if (member && target.classList.contains('tm-instructions')) typeInstructions(member, value, target.closest(FORM));
  else if (member && target.classList.contains('tm-role')) {
    member.role = value;
    member.starts = DEFAULT_STARTS[value] ?? member.starts;
    showStarts(row, member.starts);
    changedRole(member);
    showInstructions(row, member);
    // An Orchestrator added or taken away turns Builders at once on or off, in place so the caret stays put.
    const builders = row?.closest(FORM)?.querySelector(BUILDERS_FIELD);
    if (builders) builders.outerHTML = buildersHtml(editing);
  } else if (member && target.classList.contains('tm-agent')) {
    member.agent = value;
    member.model = ''; // another agent's model means nothing to this one: its default until one is picked
    fillModels(row, member);
  } else if (member && target.classList.contains('tm-model')) member.model = value;
  else if (member && target.classList.contains('tm-starts')) member.starts = value;
  else if (target.dataset.tmNum) editing[/** @type {'buildersAtOnce' | 'costLimit' | 'sleepAfterMinutes'} */ (target.dataset.tmNum)] = Math.max(0, Number(value) || 0);
}

/** Copies of built-in teams being written: their names, by id. @type {Map<string, string>} */
const copying = new Map();

/** Saves the team shown. A changed built-in one is saved as your copy, shown in its place; unchanged, nothing is written (false). */
function save() {
  // A copy still being written isn't sent again: a first write that failed would undo a second that worked.
  if (!editing || copying.has(editing.id)) return false;
  editing.buildersAtOnce = Math.max(1, editing.buildersAtOnce);
  const from = teams.list.find(t => t.id === editing?.id);
  const builtIn = from?.builtIn ? from : null;
  if (builtIn && sameTeam(editing, builtIn)) {
    draft.reset(false);
    return false;
  }
  const typedName = editing.name;
  if (builtIn) {
    editing = copyOfBuiltIn(editing, builtIn, [...teams.list.map(t => t.name), ...copying.values()], newId(TEAM_ID));
    moveInstructions(editing.id);
    copying.set(editing.id, editing.name);
  }
  const { id, name } = editing;
  const change = from && !builtIn ? TEAM_CHANGE.saved : TEAM_CHANGE.added;
  // Not waited for, so the form draws now. Once written, the teams are read again as when nothing is left to save.
  const answered = draft.saving();
  void noteTeamChange(saveTeam({ ...editing, builtIn: false }), change, name, NOTES).then(written => {
    copying.delete(id);
    const reread = answered(written);
    const undone = !written && builtIn !== null;
    if (undone) backToBuiltIn(builtIn, id, name, typedName);
    if (reread || undone) emit(EVENTS.teams);
  });
  saved = true; // it stays shown as it was saved, till the host's teams come back with it
  return true;
}

/**
 * A copy that couldn't be written: the form is the built-in team's again, with your changes, so Save makes the copy anew.
 * @param {import('./teamstate.js').TeamDefinition} builtIn
 * @param {string} copyId
 * @param {string} copyName
 * @param {string} typedName
 */
function backToBuiltIn(builtIn, copyId, copyName, typedName) {
  if (editing?.id !== copyId) return;
  Object.assign(editing, { id: builtIn.id, builtIn: true, name: editing.name === copyName ? typedName : editing.name });
  moveInstructions(builtIn.id);
}

/**
 * A click in the form: a switch, Start from, a member added or removed, Duplicate, Save, Cancel or Delete. Returns
 * whether it changed something to draw (a click into a field doesn't, so its caret stays).
 * @param {HTMLElement} target
 * @returns {Promise<boolean>}
 */
export async function clickForm(target) {
  if (!editing) return true;
  const instructions = clickInstructions(target, editing.members);
  if (instructions) {
    // Opening or folding isn't a change to save.
    if (instructions.changed) draft.edited();
    return instructions.drawn;
  }
  const done = await clickedForm(target);
  if (!done) return false;
  // Saved, it has changes till the host's answer; cancelled or deleted, nothing is left to save; anything else that drew is a change.
  if (saved) saved = false;
  else if (editing) draft.edited();
  else draft.reset(false);
  return true;
}

/**
 * What a click in the form does; true when there's something to draw.
 * @param {HTMLElement} target
 * @returns {Promise<boolean>}
 */
async function clickedForm(target) {
  if (!editing) return true;
  const ask = /** @type {HTMLElement | null} */ (target.closest('[data-tm-ask]'));
  const from = /** @type {HTMLElement | null} */ (target.closest('[data-tm-from-team]'));
  if (ask) {
    const key = /** @type {'plan' | 'land' | 'goal'} */ (ask.dataset.tmAsk);
    editing.asks[key] = !editing.asks[key];
  } else if (from) startFrom(from.dataset.tmFromTeam ?? EMPTY);
  else if (target.closest('[data-tm-duplicate]')) {
    editing = { ...structuredClone(editing), id: newId(TEAM_ID), name: `${editing.name} copy`, builtIn: false };
    startedFrom = ''; // nothing picked, so a click on a team doesn't overwrite what was copied
    showInstructionsOf(editing.id);
  }
  else if (target.closest('[data-tm-add]')) editing.members.push({ role: TEAM_ROLE.builder, agent: TEAM_AGENT.claude, model: '', starts: TEAM_STARTS.perTask });
  else if (target.closest('[data-tm-remove]')) {
    const row = Number(/** @type {HTMLElement} */ (target.closest('[data-tm-remove]')).dataset.tmRemove);
    editing.members.splice(row, 1);
    removedRow(row);
  }
  else if (target.closest('[data-tm-cancel]')) editing = null;
  else if (target.closest('[data-tm-save]')) {
    if (!editing.members.some(m => m.role === TEAM_ROLE.builder)) {
      showToast({ text: 'A team needs a builder', state: TOAST.failed });
      return false;
    }
    return save();
  } else if (target.closest('[data-tm-delete]')) {
    const { id, name } = editing; // the team asked about, whatever is shown once the question is answered
    if (!await confirmDialog({ title: `Delete ${name}?`, body: 'Runs that used it keep going.', confirm: 'Delete team' })) return false;
    void noteTeamChange(deleteTeam(id), TEAM_CHANGE.deleted, name, NOTES);
    editing = null;
  } else return false;
  return true;
}
