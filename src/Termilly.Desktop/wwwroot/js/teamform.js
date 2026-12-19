// @ts-check
// A team made or changed in Settings › Teams (js/settings/teams.js): its name, its members (a role, the agent and model,
// when Termilly starts it), what waits for your OK, and its limits. A team isn't part of a workspace: only a run's
// goal, folder and workspace change.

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
import { optionsHtml, modelChoices, DEFAULT_STARTS } from './teamfields.js';
import { newSpecialist, typeSpecialist, setWorksAs, showNoPlan } from './teamspecialist.js';
import { clickRoleFiles, EDITOR } from './teamrolefiles.js';
import { codexModels } from './codexmodels.js';
import { showInstructionsOf, closeInstructions, moveInstructions, removedRow, openRow, instructionsCell, editorHtml, typeInstructions, changedRole, clickInstructions } from './teaminstructions.js';
import { agentBadge } from './teamviews.js';
import { formHtml, buildersHtml, EMPTY, RULES_OPEN, ROLE_PICK, AGENT_PICK, STARTS_PICK } from './teamformview.js';

const DEFAULT_LIMIT = 15;
const DEFAULT_SLEEP = 60;
/** What a new team's members come from: a team's id, or EMPTY. */
let startedFrom = '';
/** How a team's write is reported: the usual note, or a failed one. */
const NOTES = Object.freeze({
  done: (/** @type {string} */ text) => { showToast({ text }); },
  failed: (/** @type {string} */ text) => { showToast({ text, state: TOAST.failed }); },
});

/** The team being edited: a copy, saved on Save. @type {import('./teamstate.js').TeamDefinition | null} */
let editing = null;
/** A new team as it was first shown: left as it is, there's nothing of yours in it. @type {import('./teamstate.js').TeamDefinition | null} */
let fresh = null;
/** The team whose house rules were opened while it has none. */
let rulesOpenFor = '';
/** The team shown as it's saved; none for a new one. */
const savedTeam = () => teams.list.find(t => t.id === editing?.id);
/** Whether the team shown has changes that aren't saved: a new one always, till it's saved and the host says it's written. */
const draft = teamDraft(() => {
  const kept = savedTeam();
  return editing !== null && !(kept && sameTeam(editing, kept));
});
/** The field a refused save has to show. */
const refusal = refusedField();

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
  fresh = found ? null : structuredClone(editing);
  rulesOpenFor = '';
  showInstructionsOf(editing.id);
  refusal.drop();
  draft.reset(!found);
}

export const isEditing = () => editing !== null;

/** Whether the team shown has changes that aren't saved. */
export const hasChanges = () => draft.hasChanges();

/** The last save sent: whether it was written. */
let lastSave = Promise.resolve(true);

/** Once nothing of the team shown is on its way to the host: false when it couldn't be written. Null when nothing is. */
export const saveUnderWay = () => (draft.isSaving() ? lastSave : null);

/** Whether showing another team would lose something you made: not a new team left as it was. */
export const losesChanges = () => editing !== null && draft.hasChanges() && !(fresh && sameTeam(editing, fresh));

/** What the team being edited is called in a question about it. */
export const editedName = () => editing?.name.trim() || 'this team';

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

/** The form itself. */
const FORM = '.tm-form';
/** Builders at once's field. */
const BUILDERS_FIELD = '[data-tm-builders]';

/**
 * Draws the form in `main`.
 * @param {HTMLElement} main
 */
export function drawForm(main) {
  if (!editing) return;
  main.innerHTML = formHtml(editing, { isSaved: savedTeam() !== undefined, startedFrom, rulesOpen: !!editing.houseRules || rulesOpenFor === editing.id });
  for (const s of /** @type {NodeListOf<HTMLSelectElement>} */ (main.querySelectorAll('select'))) {
    dropdown(s, s.classList.contains(AGENT_PICK) ? option => ({ icon: agentBadge(option.value) }) : undefined);
  }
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
  keepInput(editing, target);
  draft.edited();
}

/** @param {import('./teamstate.js').TeamDefinition} team @param {HTMLElement} target */
function keepInput(team, target) {
  const row = /** @type {HTMLElement | null} */ (target.closest('[data-row]'));
  const member = row ? team.members[Number(row.dataset.row)] : null;
  const value = /** @type {HTMLInputElement} */ (target).value;
  if (target.classList.contains('tm-team-name')) team.name = value;
  else if (target.classList.contains('tm-house')) {
    team.houseRules = value;
    rulesOpenFor = team.id; // emptied, the field stays till another team is shown
  }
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
    if (builders) builders.outerHTML = buildersHtml(team);
    showNoPlan(team.members, row?.closest(FORM) ?? null);
  } else if (member && target.classList.contains(AGENT_PICK)) {
    member.agent = value;
    member.model = ''; // another agent's model means nothing to this one: its default until one is picked
    fillModels(row, member);
    showInstructions(row, member); // the file's model is offered only for an agent that lists it
  } else if (member && target.classList.contains('tm-model')) {
    member.model = value;
    showInstructions(row, member);
  }
  else if (member && target.classList.contains(STARTS_PICK)) member.starts = value;
  else if (target.dataset.tmNum) team[/** @type {import('./teamformview.js').LimitKey} */ (target.dataset.tmNum)] = Math.max(0, Number(value) || 0);
}

/** Copies of built-in teams being written: their names, by id. @type {Map<string, string>} */
const copying = new Map();

/**
 * Saves the team shown; resolves with whether it's saved, once the host answers. A changed built-in one is saved as your
 * copy, shown in its place; unchanged, nothing is written.
 * @returns {Promise<boolean>}
 */
export function saveShown() {
  if (!editing?.members.some(m => m.role === TEAM_ROLE.builder && !m.specialist)) {
    showToast({ text: 'A team needs a builder', state: TOAST.failed });
    return Promise.resolve(false);
  }
  // A copy still being written isn't sent again: a first write that failed would undo a second that worked.
  if (copying.has(editing.id)) return Promise.resolve(false);
  editing.buildersAtOnce = Math.max(1, editing.buildersAtOnce);
  const from = teams.list.find(t => t.id === editing?.id);
  const builtIn = from?.builtIn ? from : null;
  if (builtIn && sameTeam(editing, builtIn)) {
    draft.reset(false);
    return Promise.resolve(true);
  }
  fresh = null;
  const typedName = editing.name;
  if (builtIn) {
    editing = copyOfBuiltIn(editing, builtIn, [...teams.list.map(t => t.name), ...copying.values()], newId(TEAM_ID));
    moveInstructions(editing.id);
    copying.set(editing.id, editing.name);
  }
  const { id, name } = editing;
  const change = from && !builtIn ? TEAM_CHANGE.saved : TEAM_CHANGE.added;
  // Not waited for here, so the form draws now. Once written, the teams are read again as when nothing is left to save.
  const answered = draft.saving();
  const sent = saveTeam({ ...editing, builtIn: false });
  const members = [...editing.members]; // a refusal's row is in this list, which may change before it comes
  /** @type {import('./teamstate.js').SpecialistRefusal | null} */
  let at = null;
  // Heard before the note below, so it's known when the form is shown again.
  sent.catch(e => { at = e instanceof Refused ? e.at : null; });
  lastSave = noteTeamChange(sent, change, name, NOTES).then(written => {
    copying.delete(id);
    const reread = answered(written);
    const undone = !written && builtIn !== null;
    if (undone) backToBuiltIn(builtIn, id, name, typedName);
    const refused = at !== null && showRefused(at, members, builtIn?.id ?? id);
    if (reread || undone || refused) emit(EVENTS.teams);
    return written;
  });
  return lastSave;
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

/** Shows a copy of the team shown, with its changes, as a new team. */
export function duplicateShown() {
  if (!editing) return;
  editing = { ...structuredClone(editing), id: newId(TEAM_ID), name: `${editing.name} copy`, builtIn: false };
  startedFrom = ''; // nothing picked, so a click on a team doesn't overwrite what was copied
  fresh = null;
  showInstructionsOf(editing.id);
  draft.reset(true);
}

/** Asks, then deletes the team shown; resolves with whether it was. */
export async function deleteShown() {
  if (!editing) return false;
  const { id, name } = editing; // the team asked about, whatever is shown once the question is answered
  if (!await confirmDialog({ title: `Delete ${name}?`, body: 'Runs that used it keep going.', confirm: 'Delete team' })) return false;
  void noteTeamChange(deleteTeam(id), TEAM_CHANGE.deleted, name, NOTES);
  stopEditing();
  return true;
}

/** Opens House rules in place, with the caret in it. @param {Element} button */
function openRules(button) {
  rulesOpenFor = editing?.id ?? '';
  const rules = button.closest('.tm-rules');
  rules?.classList.add(RULES_OPEN);
  /** @type {HTMLElement | null} */ (rules?.querySelector('.tm-house') ?? null)?.focus();
}

/**
 * A click in the form or on its Save and Cancel: a switch, Start from, a member added or removed. Returns whether it
 * changed something to draw (a click into a field doesn't, so its caret stays).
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
  const rules = target.closest('[data-tm-open-rules]');
  if (rules) {
    openRules(rules);
    return false;
  }
  if (target.closest('[data-tm-cancel]')) {
    stopEditing();
    return true;
  }
  if (target.closest('[data-tm-save]')) {
    void saveShown(); // it stays shown as it was saved, till the host's teams come back with it
    return true;
  }
  const done = await clickedForm(target);
  if (done) draft.edited();
  return done;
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
  else return false;
  return true;
}
