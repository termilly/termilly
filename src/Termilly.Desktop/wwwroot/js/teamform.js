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
import { teams, saveTeam, deleteTeam, TEAM_ID, Refused } from './teamstate.js';
import { noteTeamChange, TEAM_CHANGE } from './teamnotes.js';
import { teamDraft } from './teamdraft.js';
import { refusedField } from './teamrefusal.js';
import { sameTeam, copyOfBuiltIn } from './teamcopy.js';
import { optionsHtml, select, modelChoices, DEFAULT_STARTS, STARTS_WORD } from './teamfields.js';
import { newSpecialist, specialistRole, specialistStarts, typeSpecialist, setWorksAs, noPlanHtml, showNoPlan } from './teamspecialist.js';
import { clickRoleFiles, EDITOR } from './teamrolefiles.js';
import { codexModels } from './codexmodels.js';
import { showInstructionsOf, closeInstructions, moveInstructions, removedRow, isOpen, openRow, instructionsCell, editorHtml, typeInstructions, changedRole, clickInstructions } from './teaminstructions.js';
import { TEAM_AGENT_LOOK, splitsIntoTasks } from './teamviews.js';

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
/** The field a refused save has to show. */
const refusal = refusedField();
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
  refusal.drop();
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

/**
 * Whether the form may be drawn again when the teams come: not over a field you're in with changes, unless a refused
 * save has a field to show.
 * @param {boolean} focusInside
 */
export const mayRedraw = focusInside => refusal.waits() || !(focusInside && draft.hasChanges());

/** The id of the team being edited, or null. */
export const editedId = () => editing?.id ?? null;

/** A member as a row of the table. @param {import('./teamstate.js').TeamMemberSpec} m @param {number} i */
function memberRow(m, i) {
  const roles = Object.fromEntries(Object.values(TEAM_ROLE).map(r => [r, roleWord(r)]));
  const agents = Object.fromEntries(Object.entries(TEAM_AGENT_LOOK).map(([agent, look]) => [agent, look.name]));
  const { specialist } = m;
  const role = specialist ? specialistRole({ ...m, specialist }) : select(roles, m.role, ROLE_PICK);
  const starts = specialist ? specialistStarts(m) : select(STARTS_WORD, m.starts, STARTS_PICK);
  return `<div class="tm-mem-row${isOpen(i) ? ' open' : ''}" data-row="${i}">${role}${select(agents, m.agent, 'tm-agent')}
    ${select(modelChoices(m), m.model, 'tm-model')}${starts}${instructionsCell(m, i)}
    <button class="pane-btn" data-tm-remove="${i}" title="Remove">${ICONS.close}</button></div>${editorHtml(m, i)}`;
}

/** A number field with its unit inside. @param {'buildersAtOnce' | 'costLimit' | 'sleepAfterMinutes'} key @param {string} label @param {string} unit @param {string} title @param {number} min */
const numberField = (key, label, unit, title, min) => `<label class="tm-label" title="${title}">${label}<span class="tm-unit">
  <input class="field" data-tm-num="${key}" type="number" min="${min}" value="${editing?.[key] ?? 0}">${unit ? `<span>${unit}</span>` : ''}</span></label>`;

/** A member's role and start pickers, by class. */
const ROLE_PICK = 'tm-role';
const STARTS_PICK = 'tm-starts';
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
      ${t.members.map(memberRow).join('')}<div class="tm-adds"><button class="tm-add-member" data-tm-add>${ICONS.plus}Add member</button><button class="tm-add-member" data-tm-add-specialist>${ICONS.plus}Add specialist</button></div></div>
      ${noPlanHtml(t.members)}</div>
    <div class="tm-label">Ask me before<div class="tm-oks">${oks}</div></div>
    <div class="tm-limits">${buildersHtml(t)}
      ${numberField('costLimit', 'Pause at a cost of', '$', '0 for no limit', 0)}${numberField('sleepAfterMinutes', 'Idle members sleep after', 'min', '0 for never', 0)}</div>
</div>
    <div class="tm-form-foot">${saved ? '<button class="btn" data-tm-duplicate>Duplicate</button><button class="btn" data-tm-delete>Delete</button>' : ''}
      <span class="tm-right"><button class="btn" data-tm-cancel>Cancel</button><button class="btn primary" data-tm-save>Save team</button></span></div></div>`;
  for (const s of main.querySelectorAll('select')) dropdown(/** @type {HTMLSelectElement} */ (s));
  refusal.focus(main);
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
  else if (member && typeSpecialist(member, target, target.closest(FORM))) return;
  else if (member && target.classList.contains('tm-instructions')) typeInstructions(member, value, target.closest(FORM));
  else if (member && target.classList.contains(ROLE_PICK)) {
    member.role = value;
    member.starts = DEFAULT_STARTS[value] ?? member.starts;
    showStarts(row, member.starts);
    changedRole(member);
    showInstructions(row, member);
    // An Orchestrator added or taken away turns Builders at once on or off, in place so the caret stays put.
    const builders = row?.closest(FORM)?.querySelector(BUILDERS_FIELD);
    if (builders) builders.outerHTML = buildersHtml(editing);
    showNoPlan(editing.members, row?.closest(FORM) ?? null);
  } else if (member && target.classList.contains('tm-agent')) {
    member.agent = value;
    member.model = ''; // another agent's model means nothing to this one: its default until one is picked
    fillModels(row, member);
    showInstructions(row, member); // the file's model is offered only for an agent that lists it
  } else if (member && target.classList.contains('tm-model')) {
    member.model = value;
    showInstructions(row, member);
  }
  else if (member && target.classList.contains(STARTS_PICK)) member.starts = value;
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
  const sent = saveTeam({ ...editing, builtIn: false });
  const members = [...editing.members]; // a refusal's row is in this list, which may change before it comes
  /** @type {import('./teamstate.js').SpecialistRefusal | null} */
  let at = null;
  // Heard before the note below, so it's known when the form is shown again.
  sent.catch(e => { at = e instanceof Refused ? e.at : null; });
  void noteTeamChange(sent, change, name, NOTES).then(written => {
    copying.delete(id);
    const reread = answered(written);
    const undone = !written && builtIn !== null;
    if (undone) backToBuiltIn(builtIn, id, name, typedName);
    const refused = at !== null && showRefused(at, members, builtIn?.id ?? id);
    if (reread || undone || refused) emit(EVENTS.teams);
  });
  saved = true; // it stays shown as it was saved, till the host's teams come back with it
  return true;
}

/**
 * Opens the editor of the specialist a save was refused for, when its team is still shown and it's still in it.
 * @param {import('./teamstate.js').SpecialistRefusal} at
 * @param {import('./teamstate.js').TeamMemberSpec[]} members the members as they were sent
 * @param {string} teamId
 */
function showRefused(at, members, teamId) {
  const row = editing?.id === teamId ? editing.members.indexOf(members[at.row]) : -1;
  if (row < 0) return false;
  openRow(row);
  refusal.keep({ row, field: at.field });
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
  const team = editing;
  const roleFile = clickRoleFiles(target, team, typeInstructions);
  // Answered late: a team no longer shown isn't drawn or marked as changed.
  if (roleFile) return await roleFile && editing === team;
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
  else if (target.closest('[data-tm-add-specialist]')) openRow(editing.members.push(newSpecialist()) - 1);
  else if (target.closest('[data-tm-works]')) {
    const button = /** @type {HTMLElement} */ (target.closest('[data-tm-works]'));
    const member = editing.members[Number(/** @type {HTMLElement} */ (button.closest(EDITOR)).dataset.row)];
    if (member.role === button.dataset.tmWorks) return false;
    setWorksAs(member, button.dataset.tmWorks ?? TEAM_ROLE.builder);
  }
  else if (target.closest('[data-tm-add]')) editing.members.push({ role: TEAM_ROLE.builder, agent: TEAM_AGENT.claude, model: '', starts: TEAM_STARTS.perTask });
  else if (target.closest('[data-tm-remove]')) {
    const row = Number(/** @type {HTMLElement} */ (target.closest('[data-tm-remove]')).dataset.tmRemove);
    editing.members.splice(row, 1);
    removedRow(row);
  }
  else if (target.closest('[data-tm-cancel]')) editing = null;
  else if (target.closest('[data-tm-save]')) {
    if (!editing.members.some(m => m.role === TEAM_ROLE.builder && !m.specialist)) {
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
