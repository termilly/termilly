// @ts-check
// A specialist in Settings › Teams (js/teamform.js): a member of your own, with a name, what it works as, the files it
// may change, when the Orchestrator gives it a task and instructions of its own. There's no default to go back to.

import { escapeHtml } from './ui.js';
import { roleFileButtons, modelOfferHtml } from './teamrolefiles.js';
import { TEAM_ROLE, TEAM_AGENT, TEAM_STARTS, SPECIALIST_FIELD } from './constants.js';

/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {import('./teamstate.js').Specialist} Specialist */

/** The chip of one written here, not imported. */
const YOURS = 'Yours';
/** What a specialist can work as: how its row says it, and what starts it. */
const WORKS_AS = Object.freeze({
  [TEAM_ROLE.builder]: { word: 'Builder', starts: TEAM_STARTS.perTask, started: 'Tasks given to it' },
  [TEAM_ROLE.reviewer]: { word: 'Reviewer', starts: TEAM_STARTS.perCommit, started: 'Commits it\'s given' },
});
/** What the row and editor call one with no name yet. */
const UNNAMED = 'Specialist';
const FILES_HINT = 'A commit that changes other files goes back to it before review.';
const NO_PLAN = 'Without an Orchestrator there\'s no plan, so specialists get no tasks.';
/** The line that says so. */
const NO_PLAN_LINE = '[data-tm-nospec]';

/** @returns {TeamMemberSpec} */
export const newSpecialist = () => ({
  role: TEAM_ROLE.builder, agent: TEAM_AGENT.claude, model: '', starts: TEAM_STARTS.perTask, instructions: '',
  specialist: { name: '', when: '', files: [] },
});

/** @param {TeamMemberSpec} m */
const worksAs = m => WORKS_AS[/** @type {keyof typeof WORKS_AS} */ (m.role)] ?? WORKS_AS[TEAM_ROLE.builder];

/** @param {Specialist} s */
const shownName = s => s.name.trim() || UNNAMED;

/** @param {Specialist} s */
export const specialistChip = s => `<span class="tm-instr-chip edited">${escapeHtml(s.importedFrom || YOURS)}</span>`;

/** The name cell of its row. @param {TeamMemberSpec & { specialist: Specialist }} m */
export const specialistRole = m => `<span class="tm-spec"><span class="tm-spec-name">${escapeHtml(shownName(m.specialist))}</span><small>a ${worksAs(m).word}</small></span>`;

/** What starts it, which follows what it works as. @param {TeamMemberSpec} m */
export const specialistStarts = m => `<span class="tm-spec-starts">${worksAs(m).started}</span>`;

/**
 * The editor under a specialist's row.
 * @param {TeamMemberSpec} m
 * @param {number} row
 * @param {string} contract Termilly's part for what it works as
 */
export function specialistEditorHtml(m, row, contract) {
  const s = /** @type {Specialist} */ (m.specialist);
  const as = Object.entries(WORKS_AS).map(([role, w]) => `<button type="button" data-tm-works="${role}" class="${role === m.role ? 'on' : ''}">${w.word}</button>`).join('');
  const files = m.role === TEAM_ROLE.builder
    ? `<label class="tm-label">Files it may change<input class="field tm-spec-files" value="${escapeHtml((s.files ?? []).join(', '))}" spellcheck="false"><span class="tm-hint">${FILES_HINT}</span></label>` : '';
  return `<div class="tm-editor" data-row="${row}"><div class="tm-ed-head"><b class="tm-spec-name">${escapeHtml(shownName(s))}</b>${specialistChip(s)}${roleFileButtons()}</div>
    ${modelOfferHtml(m)}<div class="tm-spec-fields"><label class="tm-label">Name<input class="field tm-spec-${SPECIALIST_FIELD.name}" value="${escapeHtml(s.name)}"></label>
    <div class="tm-label">Works as<div class="seg">${as}</div></div>${files}</div>
    <label class="tm-label">When the Orchestrator gives it a task<textarea class="field tm-spec-when" rows="${(s.when ?? '').split('\n').length}">
${escapeHtml(s.when ?? '')}</textarea></label>
    <label class="tm-label">Instructions<textarea class="field tm-text tm-instructions" rows="5" spellcheck="false">
${escapeHtml(m.instructions ?? '')}</textarea></label>
    ${contract}</div>`;
}

/**
 * Keeps what's typed in its own fields; the name shows in the row and the editor's head as it's typed.
 * @param {TeamMemberSpec} m
 * @param {HTMLElement} target
 * @param {Element | null} form
 * @returns {boolean} whether the field was one of them
 */
export function typeSpecialist(m, target, form) {
  const s = m.specialist;
  if (!s) return false;
  const { value } = /** @type {HTMLInputElement} */ (target);
  if (target.classList.contains(`tm-spec-${SPECIALIST_FIELD.name}`)) {
    s.name = value;
    const row = /** @type {HTMLElement | null} */ (target.closest('[data-row]'))?.dataset.row;
    for (const shown of form?.querySelectorAll(`[data-row="${row}"] .tm-spec-name`) ?? []) shown.textContent = shownName(s);
  } else if (target.classList.contains('tm-spec-when')) s.when = value;
  else if (target.classList.contains('tm-spec-files')) s.files = value.split(',').map(f => f.trim()).filter(Boolean);
  else return false;
  return true;
}

/** Another thing to work as: what starts it follows. @param {TeamMemberSpec} m @param {string} role */
export function setWorksAs(m, role) {
  m.role = role;
  m.starts = worksAs(m).starts;
}

/** @param {TeamMemberSpec[]} members */
const getsNoTasks = members => members.some(m => m.specialist) && !members.some(m => m.role === TEAM_ROLE.orchestrator);

/** Why specialists get no tasks in a team without a plan; hidden otherwise. @param {TeamMemberSpec[]} members */
export const noPlanHtml = members => `<p class="tm-hint tm-no-plan" data-tm-nospec${getsNoTasks(members) ? '' : ' hidden'}>${NO_PLAN}</p>`;

/** Shows or hides that line in place, after a role changed. @param {TeamMemberSpec[]} members @param {Element | null} form */
export function showNoPlan(members, form) {
  const line = /** @type {HTMLElement | null} */ (form?.querySelector(NO_PLAN_LINE) ?? null);
  if (line) line.hidden = !getsNoTasks(members);
}
