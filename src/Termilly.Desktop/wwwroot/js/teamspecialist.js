// @ts-check
// A specialist in Settings › Teams › Team members (js/memberform.js): a member of your own beside our roles, named as
// the member is, with what it works as, the files it may change, when the Orchestrator gives it a task, whether it
// reviews every task, and instructions of its own. There's no default to go back to.

import { escapeHtml } from './ui.js';
import { TEAM_ROLE, TEAM_AGENT, TEAM_STARTS } from './constants.js';

/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {import('./teamstate.js').TeamMember} TeamMember */
/** @typedef {import('./teamstate.js').Specialist} Specialist */

/** The chip of one written here, not imported. */
const YOURS = 'Yours';
/** What a specialist can work as: how it's said, and what starts it. */
const WORKS_AS = Object.freeze({
  [TEAM_ROLE.builder]: { word: 'Builder', starts: TEAM_STARTS.perTask, started: 'Tasks given to it' },
  [TEAM_ROLE.reviewer]: { word: 'Reviewer', starts: TEAM_STARTS.perCommit, started: 'Commits it\'s given' },
});
const FILES_HINT = 'A commit that changes other files goes back to it before review.';
const NO_PLAN = 'Without an Orchestrator there\'s no plan, so specialists get no tasks.';
/** The class of a specialist's own field, by what it keeps. */
const FIELD = Object.freeze({ when: 'tm-spec-when', files: 'tm-spec-files' });

/** A new specialist, with no name yet. @returns {TeamMember} */
export const newSpecialist = () => ({
  id: '', name: '', role: TEAM_ROLE.builder, agent: TEAM_AGENT.claude, model: '', effort: '', starts: TEAM_STARTS.perTask,
  instructions: '', defaultVersion: null, specialist: { name: '', when: '', files: [] },
});

/** @param {TeamMemberSpec} m */
const worksAs = m => WORKS_AS[/** @type {keyof typeof WORKS_AS} */ (m.role)] ?? WORKS_AS[TEAM_ROLE.builder];

/** @param {Specialist} s */
export const specialistChip = s => `<span class="tm-instr-chip edited">${escapeHtml(s.importedFrom || YOURS)}</span>`;

/** What starts it, which follows what it works as. @param {TeamMemberSpec} m */
export const specialistStarts = m => `<span class="tm-spec-starts">${worksAs(m).started}</span>`;

/** What it works as, as a choice. @param {TeamMemberSpec} m */
export const worksAsHtml = m => `<div class="tm-label">Works as<div class="seg">${Object.entries(WORKS_AS)
  .map(([role, w]) => `<button type="button" data-tm-works="${role}" class="${role === m.role ? 'on' : ''}">${w.word}</button>`).join('')}</div></div>`;

/** Reviews every task: a switch, for one that works as a Reviewer. @param {Specialist} s */
const everyTaskHtml = s => `<button type="button" class="tm-check-line tm-set-row" role="switch" aria-checked="${!!s.everyTask}" data-tm-every>
  <span>Reviews every task, planned or not</span><span class="switch"><span></span></span></button>`;

/**
 * A specialist's own fields, under the member's.
 * @param {TeamMemberSpec & { specialist: Specialist }} m
 */
export function specialistFieldsHtml(m) {
  const s = m.specialist;
  const files = m.role === TEAM_ROLE.builder
    ? `<label class="tm-label">Files it may change<input class="field ${FIELD.files}" value="${escapeHtml((s.files ?? []).join(', '))}" spellcheck="false"><span class="tm-hint">${FILES_HINT}</span></label>` : '';
  return `<div class="tm-spec-fields">${files}
    <label class="tm-label">When the Orchestrator gives it a task<textarea class="field ${FIELD.when}" rows="${(s.when ?? '').split('\n').length}">
${escapeHtml(s.when ?? '')}</textarea></label>
    ${m.role === TEAM_ROLE.reviewer ? everyTaskHtml(s) : ''}</div>`;
}

/**
 * Keeps what's typed in its own fields.
 * @param {TeamMemberSpec} m
 * @param {HTMLElement} target
 * @returns {boolean} whether the field was one of them
 */
export function typeSpecialist(m, target) {
  const s = m.specialist;
  if (!s) return false;
  const { value } = /** @type {HTMLInputElement} */ (target);
  if (target.classList.contains(FIELD.when)) s.when = value;
  else if (target.classList.contains(FIELD.files)) s.files = value.split(',').map(f => f.trim()).filter(Boolean);
  else return false;
  return true;
}

/** Another thing to work as: what starts it follows. @param {TeamMemberSpec} m @param {string} role */
export function setWorksAs(m, role) {
  m.role = role;
  m.starts = worksAs(m).starts;
}

/**
 * A click on Works as or Reviews every task; whether it changed the member.
 * @param {HTMLElement} target
 * @param {TeamMemberSpec} m
 */
export function clickSpecialist(target, m) {
  const works = /** @type {HTMLElement | null} */ (target.closest('[data-tm-works]'));
  if (!m.specialist) return false;
  if (works) {
    if (m.role === works.dataset.tmWorks) return false;
    setWorksAs(m, works.dataset.tmWorks ?? TEAM_ROLE.builder);
    return true;
  }
  if (!target.closest('[data-tm-every]')) return false;
  m.specialist.everyTask = !m.specialist.everyTask;
  return true;
}

/** Why specialists get no tasks in a team without a plan; nothing otherwise. @param {TeamMemberSpec[]} lines */
export const noPlanHtml = lines => (lines.some(m => m.specialist) && !lines.some(m => m.role === TEAM_ROLE.orchestrator)
  ? `<p class="tm-hint tm-no-plan">${NO_PLAN}</p>` : '');
