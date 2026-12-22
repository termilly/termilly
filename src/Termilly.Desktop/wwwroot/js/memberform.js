// @ts-check
// The team member being made or changed in Settings › Teams › Team members (js/memberformview.js draws it): a copy of
// the saved member, written on Save. A change reaches every team the member is in (Teams/LinkedTeams.cs).

import { teams, saveMember, deleteMember, memberById, Refused } from './teamstate.js';
import { emit, EVENTS } from './store.js';
import { TEAM_ROLE, TEAM_AGENT, SPECIALIST_FIELD } from './constants.js';
import { teamDraft } from './teamdraft.js';
import { sameMember } from './teamcopy.js';
import { refusedField } from './teamrefusal.js';
import { confirmDialog } from './dialogs.js';
import { noteTeamChange, TEAM_CHANGE, MEMBER_WORD } from './teamnotes.js';
import { TEAM_TOASTS } from './teamtoasts.js';
import { teamsUsing } from './teamlines.js';
import { DEFAULT_STARTS } from './teamfields.js';
import { effortsOf } from './teameffort.js';
import { newSpecialist, typeSpecialist, clickSpecialist } from './teamspecialist.js';
import { typeInstructions, changedRole, clickInstructions, foldContract } from './teaminstructions.js';
import { clickRoleFiles } from './teamrolefiles.js';

/** @typedef {import('./teamstate.js').TeamMember} TeamMember */

/** What New member makes. */
export const MEMBER_KIND = Object.freeze({ member: 'member', specialist: 'specialist' });
/** The member's pickers, by class. */
export const MEMBER_PICK = Object.freeze({ role: 'mf-role', agent: 'mf-agent', model: 'mf-model', effort: 'mf-effort', starts: 'mf-starts' });

/** A new member of one of our roles. @returns {TeamMember} */
const blankMember = () => ({
  id: '', name: '', role: TEAM_ROLE.builder, agent: TEAM_AGENT.claude, model: '', effort: '',
  starts: DEFAULT_STARTS[TEAM_ROLE.builder], instructions: null, defaultVersion: null, specialist: null,
});

/** The member being edited: a copy, saved on Save; a new one has no id till the host gives it one. @type {TeamMember | null} */
let editing = null;
/** A new member as it was first shown: left as it is, there's nothing of yours in it. @type {TeamMember | null} */
let fresh = null;
/** The member shown as it's saved; none for a new one. */
const savedMember = () => (editing?.id ? memberById(editing.id) : undefined);
const draft = teamDraft(() => {
  const kept = savedMember();
  return editing !== null && !(kept && sameMember(editing, kept));
});
/** The field a refused save has to show. */
const refusal = refusedField();
/** The last save sent: whether it was written. */
let lastSave = Promise.resolve(true);

/** Another member shown: what was open or refused for the last one goes. @param {TeamMember | null} m @param {boolean} isNew */
function show(m, isNew) {
  editing = m;
  fresh = isNew && m ? structuredClone(m) : null;
  foldContract();
  refusal.drop();
  draft.reset(isNew);
}

/** The member asked for last, shown once the members come when they weren't in yet. */
let wantedId = '';

/** Shows a saved member; an unknown id (or none) shows the first. @param {string | null | undefined} id */
export function editMember(id) {
  wantedId = id ?? '';
  const found = memberById(id) ?? teams.members[0];
  show(found ? structuredClone(found) : null, false);
}

/** The members came again: the one shown is read as it's saved now, or the one asked for. A new one stays. */
export function rereadMember() {
  const kept = savedMember();
  // As it was (a run changed, not a member): what's open in the form stays open.
  if (isNewMember() || (editing && kept && sameMember(editing, kept))) return;
  editMember(editing?.id || wantedId);
}

/** Shows a new member of one of our roles, or a specialist. @param {string} kind one of MEMBER_KIND */
export const newMember = kind => show(kind === MEMBER_KIND.specialist ? newSpecialist() : blankMember(), true);

/** Shows no member: what was changed and not saved is dropped. */
export const stopMember = () => show(null, false);

export const shownMember = () => editing;
/** Whether the member shown is a new one, not saved yet. */
export const isNewMember = () => editing !== null && fresh !== null;
export const memberHasChanges = () => draft.hasChanges();
/** Once nothing of the member shown is on its way to the host: false when it couldn't be written. Null when nothing is. */
export const memberSaveUnderWay = () => (draft.isSaving() ? lastSave : null);
/** Whether showing another member would lose something you made: not a new member left as it was. */
export const losesMemberChanges = () => editing !== null && draft.hasChanges() && !(fresh && sameMember(editing, fresh));
/** What the member being edited is called in a question about it. */
export const editedMemberName = () => editing?.name.trim() || 'this member';
/** Whether the form may be drawn again when the teams come: not over a field you're in with changes, unless a refused save has a field to show. @param {boolean} focusInside */
export const mayRedrawMember = focusInside => refusal.waits() || !(focusInside && draft.hasChanges());
/** Focuses the field a refused save named, once the form is drawn. @param {ParentNode} main */
export const focusRefused = main => refusal.focus(main);
/** The teams the member shown is in. */
export const teamsOfShown = () => (editing?.id ? teamsUsing(editing.id) : []);

/**
 * Keeps what's changed in the form; true when the form needs drawing again (a picker changed what else is offered).
 * @param {HTMLElement} target
 * @param {Element | null} form
 */
export function inputMember(target, form) {
  if (!editing) return false;
  const redraw = keepInput(editing, target, form);
  draft.edited();
  return redraw;
}

/** @param {TeamMember} m @param {HTMLElement} target @param {Element | null} form */
function keepInput(m, target, form) {
  const { value } = /** @type {HTMLInputElement} */ (target);
  const is = (/** @type {string} */ cls) => target.classList.contains(cls);
  if (target.dataset.mfField === SPECIALIST_FIELD.name) {
    m.name = value;
    if (m.specialist) m.specialist.name = value; // a specialist is called as its member
    return false;
  }
  if (target.dataset.mfField === SPECIALIST_FIELD.instructions) typeInstructions(m, value, form);
  else if (typeSpecialist(m, target)) return false;
  else if (is(MEMBER_PICK.role)) {
    m.role = value;
    m.starts = DEFAULT_STARTS[value] ?? m.starts;
    changedRole(m);
  } else if (is(MEMBER_PICK.agent)) Object.assign(m, { agent: value, model: '', effort: '' }); // another agent's model and effort mean nothing to this one
  else if (is(MEMBER_PICK.model)) {
    m.model = value;
    if (m.effort && !effortsOf(m).includes(m.effort)) m.effort = '';
  } else if (is(MEMBER_PICK.effort)) m.effort = value;
  else if (is(MEMBER_PICK.starts)) m.starts = value;
  else return false;
  return !target.matches('textarea');
}

/** Back to the member as it's saved, or a new one as it was first shown. */
function resetShown() {
  const kept = savedMember();
  if (kept) show(structuredClone(kept), false);
  else if (fresh) show(structuredClone(fresh), true);
}

/**
 * A click in the form: Reset, Save, Termilly's part, Import and Export, what a specialist works as. Returns whether it
 * changed something to draw.
 * @param {HTMLElement} target
 * @returns {Promise<boolean>}
 */
export async function clickMember(target) {
  const m = editing;
  if (!m) return false;
  const instructions = clickInstructions(target, m);
  if (instructions) {
    if (instructions.changed) draft.edited();
    return instructions.drawn;
  }
  const file = clickRoleFiles(target, m, teamsOfShown()[0]?.id ?? '', typeInstructions);
  // Answered late: a member no longer shown isn't drawn or marked as changed.
  if (file) return await file && editing === m && edited(() => { if (m.specialist) m.name = m.specialist.name; });
  if (clickSpecialist(target, m)) return edited();
  if (target.closest('[data-mf-reset]')) resetShown();
  else if (target.closest('[data-mf-save]')) void saveShownMember();
  else return false;
  return true;
}

/** Marks the member changed, after `change`; true, to draw it. @param {() => void} [change] */
function edited(change = () => {}) {
  change();
  draft.edited();
  return true;
}

/**
 * Saves the member shown; resolves with whether it's saved, once the host answers. A new one takes the id the host
 * gave it, found by its name, which is one of a kind.
 * @returns {Promise<boolean>}
 */
export function saveShownMember() {
  if (!editing) return Promise.resolve(false);
  const sent = structuredClone(editing);
  const answered = draft.saving();
  const written = saveMember(sent);
  /** @type {string | null} */
  let field = null;
  // Heard before the note below, so it's known when the form is shown again.
  written.catch(e => { field = e instanceof Refused ? e.at?.field ?? null : null; });
  lastSave = noteTeamChange(written, sent.id ? TEAM_CHANGE.saved : TEAM_CHANGE.added, sent.name, TEAM_TOASTS, MEMBER_WORD).then(ok => {
    if (ok && !sent.id) adoptId(sent.name);
    const reread = answered(ok);
    if (field) refusal.keep(field);
    if (reread || field) emit(EVENTS.teams);
    return ok;
  });
  return lastSave;
}

/** A new member, once written, is the saved one of its name. @param {string} name */
function adoptId(name) {
  const made = teams.members.find(m => m.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!made || !editing || editing.id) return;
  editing.id = made.id;
  fresh = null;
}

/** Asks, naming the teams it's taken out of, then deletes the member shown; resolves with whether it was. */
export async function deleteShownMember() {
  if (!editing?.id) return false;
  const { id, name } = editing; // the member asked about, whatever is shown once the question is answered
  const using = teamsUsing(id).map(t => t.name);
  const body = using.length ? `It’s taken out of ${using.length === 1 ? 'this team' : 'these teams'}.` : 'No team has it.';
  if (!await confirmDialog({ title: `Delete ${name}?`, body, confirm: 'Delete member', items: using })) return false;
  void noteTeamChange(deleteMember(id), TEAM_CHANGE.deleted, name, TEAM_TOASTS, MEMBER_WORD);
  editMember(teams.members.find(m => m.id !== id)?.id);
  return true;
}
