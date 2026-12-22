// @ts-check
// A team made or changed in Settings › Teams (js/settings/teams.js): its name, the saved members it has and when each
// starts, what waits for your OK, its limits and house rules. A member's own details are changed once, on the Team
// members tab (js/memberform.js), and reach every team it's in. A team isn't part of a workspace: only a run's goal,
// folder and workspace change.

import { dropdown } from './popups.js';
import { confirmDialog } from './dialogs.js';
import { showToast, TOAST } from './toasts.js';
import { newId, emit, EVENTS } from './store.js';
import { TEAM_ROLE } from './constants.js';
import { teams, saveTeam, deleteTeam, memberById, TEAM_ID } from './teamstate.js';
import { noteTeamChange, TEAM_CHANGE } from './teamnotes.js';
import { TEAM_TOASTS } from './teamtoasts.js';
import { teamDraft } from './teamdraft.js';
import { sameTeam, copyOfBuiltIn } from './teamcopy.js';
import { lineOf, shownLine } from './teamlines.js';
import { formHtml, STARTS_PICK, LIMIT_STEP } from './teamformview.js';

/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */
/** @typedef {import('./teamformview.js').LimitKey} LimitKey */

const DEFAULT_LIMIT = 15;
const DEFAULT_SLEEP = 60;
const DEFAULT_BUILDERS = 2;
/** What a limit can't go under: Builders at once is one at least. @type {Readonly<Record<LimitKey, number>>} */
const LIMIT_MIN = Object.freeze({ buildersAtOnce: 1, costLimit: 0, sleepAfterMinutes: 0 });

/** The team being edited: a copy, saved on Save. @type {TeamDefinition | null} */
let editing = null;
/** The team shown as it's saved; none for a new one. */
const savedTeam = () => teams.list.find(t => t.id === editing?.id);
/** Whether the team shown has changes that aren't saved: a new one always, till it's saved and the host says it's written. */
const draft = teamDraft(() => {
  const kept = savedTeam();
  return editing !== null && !(kept && sameTeam(editing, kept));
});

/** Starts editing a saved team. @param {string} id */
export function editTeam(id) {
  const found = teams.list.find(t => t.id === id);
  editing = found ? structuredClone(found) : null;
  draft.reset(false);
}

/**
 * A new team with these saved members, each starting as it does by default; written at once.
 * @param {string} name
 * @param {string[]} memberIds
 */
export function startNewTeam(name, memberIds) {
  editing = {
    id: newId(TEAM_ID), name, members: linesOf(memberIds), asks: { plan: true, land: true, goal: true },
    buildersAtOnce: DEFAULT_BUILDERS, costLimit: DEFAULT_LIMIT, sleepAfterMinutes: DEFAULT_SLEEP, houseRules: '',
  };
  draft.reset(true);
  return saveShown();
}

/** The lines of saved members, by id. @param {string[]} ids */
const linesOf = ids => ids.flatMap(id => {
  const m = memberById(id);
  return m ? [lineOf(m)] : [];
});

export const isEditing = () => editing !== null;
/** The team shown, as it's being changed. */
export const shownTeam = () => editing;
/** Whether the team shown has changes that aren't saved. */
export const hasChanges = () => draft.hasChanges();

/** The last save sent: whether it was written. */
let lastSave = Promise.resolve(true);

/** Once nothing of the team shown is on its way to the host: false when it couldn't be written. Null when nothing is. */
export const saveUnderWay = () => (draft.isSaving() ? lastSave : null);

/** Whether showing another team would lose something you made. */
export const losesChanges = () => editing !== null && draft.hasChanges();

/** What the team being edited is called in a question about it. */
export const editedName = () => editing?.name.trim() || 'this team';

/** Shows no team: what was changed and not saved is dropped. */
export function stopEditing() {
  editing = null;
  draft.reset(false);
}

/** Whether the form may be drawn again when the teams come: not over a field you're in with changes. @param {boolean} focusInside */
export const mayRedraw = focusInside => !(focusInside && draft.hasChanges());

/** The id of the team being edited, or null. */
export const editedId = () => editing?.id ?? null;

/**
 * Draws the form in `main`.
 * @param {HTMLElement} main
 */
export function drawForm(main) {
  if (!editing) return;
  main.innerHTML = formHtml(editing, { isSaved: savedTeam() !== undefined });
  for (const s of /** @type {NodeListOf<HTMLSelectElement>} */ (main.querySelectorAll('select'))) dropdown(s);
}

/** Changes the team: true, to draw it again. @param {(team: TeamDefinition) => void} change */
function change(change) {
  if (!editing) return false;
  change(editing);
  draft.edited();
  return true;
}

/** Saved members join the team, each starting as it does by default. @param {string[]} ids */
export const addMembers = ids => change(team => { team.members.push(...linesOf(ids)); });

/** A member leaves the team (it stays saved). @param {number} row */
export const removeLine = row => change(team => { team.members.splice(row, 1); });

/** @param {string} name */
export const renameShown = name => change(team => { team.name = name; });

/**
 * Keeps what's changed in the form.
 * @param {HTMLElement} target
 */
export function inputForm(target) {
  if (!editing) return;
  const value = /** @type {HTMLInputElement} */ (target).value;
  const row = /** @type {HTMLElement | null} */ (target.closest('[data-row]'));
  const line = row ? editing.members[Number(row.dataset.row)] : null;
  if (target.classList.contains('tm-house')) editing.houseRules = value;
  else if (line && target.classList.contains(STARTS_PICK)) line.starts = value;
  else if (target.dataset.tmNum) setLimit(/** @type {LimitKey} */ (target.dataset.tmNum), Number(value) || 0);
  else return;
  draft.edited();
}

/** @param {LimitKey} key @param {number} value */
function setLimit(key, value) {
  if (editing) editing[key] = Math.max(LIMIT_MIN[key], Math.round(value));
}

/** Copies of built-in teams being written: their names, by id. @type {Map<string, string>} */
const copying = new Map();

/** Whether the team has a builder, which every run needs; a specialist isn't one. @param {TeamDefinition} team */
const hasBuilder = team => team.members.some(m => shownLine(m).role === TEAM_ROLE.builder && !shownLine(m).specialist);

/**
 * Saves the team shown; resolves with whether it's saved, once the host answers. A changed built-in one is saved as your
 * copy, shown in its place; unchanged, nothing is written.
 * @returns {Promise<boolean>}
 */
export function saveShown() {
  if (!editing || !hasBuilder(editing)) {
    showToast({ text: 'A team needs a builder', state: TOAST.failed });
    return Promise.resolve(false);
  }
  // A copy still being written isn't sent again: a first write that failed would undo a second that worked.
  if (copying.has(editing.id)) return Promise.resolve(false);
  const from = teams.list.find(t => t.id === editing?.id);
  const builtIn = from?.builtIn ? from : null;
  if (builtIn && sameTeam(editing, builtIn)) {
    draft.reset(false);
    return Promise.resolve(true);
  }
  const typedName = editing.name;
  if (builtIn) {
    editing = copyOfBuiltIn(editing, builtIn, [...teams.list.map(t => t.name), ...copying.values()], newId(TEAM_ID));
    copying.set(editing.id, editing.name);
  }
  const { id, name } = editing;
  const kind = from && !builtIn ? TEAM_CHANGE.saved : TEAM_CHANGE.added;
  // Not waited for here, so the form draws now. Once written, the teams are read again as when nothing is left to save.
  const answered = draft.saving();
  const sent = saveTeam({ ...editing, members: editing.members.map(shownLine), builtIn: false });
  lastSave = noteTeamChange(sent, kind, name, TEAM_TOASTS).then(written => {
    copying.delete(id);
    const reread = answered(written);
    const undone = !written && builtIn !== null;
    if (undone) backToBuiltIn(builtIn, id, name, typedName);
    if (reread || undone) emit(EVENTS.teams);
    return written;
  });
  return lastSave;
}

/**
 * A copy that couldn't be written: the form is the built-in team's again, with your changes, so Save makes the copy anew.
 * @param {TeamDefinition} builtIn
 * @param {string} copyId
 * @param {string} copyName
 * @param {string} typedName
 */
function backToBuiltIn(builtIn, copyId, copyName, typedName) {
  if (editing?.id !== copyId) return;
  Object.assign(editing, { id: builtIn.id, builtIn: true, name: editing.name === copyName ? typedName : editing.name });
}

/** Shows a copy of the team shown, with its changes, as a new team. */
export function duplicateShown() {
  if (!editing) return;
  editing = { ...structuredClone(editing), id: newId(TEAM_ID), name: `${editing.name} copy`, builtIn: false };
  draft.reset(true);
}

/** Asks, then deletes the team shown; resolves with whether it was. */
export async function deleteShown() {
  if (!editing) return false;
  const { id, name } = editing; // the team asked about, whatever is shown once the question is answered
  if (!await confirmDialog({ title: `Delete ${name}?`, body: 'Runs that used it keep going. Its members stay saved.', confirm: 'Delete team' })) return false;
  void noteTeamChange(deleteTeam(id), TEAM_CHANGE.deleted, name, TEAM_TOASTS);
  stopEditing();
  return true;
}

/**
 * A click in the form or on its Save and Cancel: a switch, a limit's step. Returns whether it changed something to
 * draw (a click into a field doesn't, so its caret stays).
 * @param {HTMLElement} target
 * @returns {boolean}
 */
export function clickForm(target) {
  if (!editing) return true;
  if (target.closest('[data-tm-cancel]')) {
    const id = editing.id;
    stopEditing();
    editTeam(id);
    return true;
  }
  if (target.closest('[data-tm-save]')) {
    void saveShown(); // it stays shown as it was saved, till the host's teams come back with it
    return true;
  }
  const ask = /** @type {HTMLElement | null} */ (target.closest('[data-tm-ask]'));
  const step = /** @type {HTMLElement | null} */ (target.closest('[data-tm-step]'));
  if (ask) {
    const key = /** @type {keyof import('./teamstate.js').TeamAsks} */ (ask.dataset.tmAsk);
    return change(team => { team.asks[key] = !team.asks[key]; });
  }
  if (!step) return false;
  const key = /** @type {LimitKey} */ (step.dataset.tmStep);
  return change(team => setLimit(key, team[key] + Number(step.dataset.tmBy) * LIMIT_STEP[key]));
}
