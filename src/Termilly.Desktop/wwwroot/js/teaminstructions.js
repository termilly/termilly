// @ts-check
// A team member's instructions in Settings › Teams › Team members (js/memberform.js): the field, whose they are
// (our default, edited, or edited before our default changed), Reset to default, and Termilly's part under it. Our
// default and Termilly's part come from the host (Teams/TeamDefaults.cs). Typing changes only the chip, Reset and the
// notice, in place, so the caret stays where it is.

import { escapeHtml, ICONS } from './ui.js';
import { teams } from './teamstate.js';
import { roleFileButtons, modelOfferHtml } from './teamrolefiles.js';
import { specialistChip } from './teamspecialist.js';

/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {import('./teamstate.js').RoleTexts} RoleTexts */

/** Whose instructions a member has, as its chip says it. */
const STATE = Object.freeze({
  ours: { word: 'Default', cls: '' },
  edited: { word: 'Edited', cls: ' edited' },
  changed: { word: 'Default changed', cls: ' changed' },
});
/** The version an edited copy that names none was made from: our first. */
const FIRST_VERSION = 1;
/** How many lines the field shows at least. */
const MIN_LINES = 3;
const CONTRACT_NOTE = 'Always sent after the instructions above. It\'s what the team runs on, so it can\'t be changed.';
/** The field, by its own attribute, as a refused save names it (js/teamrefusal.js). */
export const INSTRUCTIONS_FIELD = 'data-mf-field="instructions"';

/** Whether Termilly's part is unfolded. */
let contractOpen = false;

/** Another member shown: Termilly's part folds again. */
export function foldContract() {
  contractOpen = false;
}

/** The texts of a member's role; none for a role we have no default for. @param {TeamMemberSpec} m */
const textsOf = m => teams.roles.find(r => r.role === m.role);

/** @param {string} text @param {RoleTexts} texts */
const isOurText = (text, texts) => !text.trim() || text.trim() === texts.current.text;

/** @param {TeamMemberSpec} m @param {RoleTexts} texts */
function stateOf(m, texts) {
  if (m.instructions == null || isOurText(m.instructions, texts)) return STATE.ours;
  return (m.defaultVersion ?? FIRST_VERSION) < texts.current.version ? STATE.changed : STATE.edited;
}

/** @param {{ word: string, cls: string }} state */
const chipHtml = state => `<span class="tm-instr-chip${state.cls}">${state.word}</span>`;

/** What changed in our default under an edited copy. @param {TeamMemberSpec} m @param {RoleTexts} texts */
function noticeHtml(m, texts) {
  const was = texts.earlier.find(d => d.version === (m.defaultVersion ?? FIRST_VERSION));
  return `<div class="tm-notice"><span class="tm-notice-dot"></span><div><b>Our default changed in ${escapeHtml(texts.current.release)} since you edited this.</b> Yours is still used.
    <div class="tm-diff">${was ? `<div class="del">- ${escapeHtml(was.text)}</div>` : ''}<div class="add">+ ${escapeHtml(texts.current.text)}</div></div></div>
    <div class="tm-notice-btns"><button class="btn small" data-tm-keep>Keep mine</button><button class="btn small primary" data-tm-reset>Use the new default</button></div></div>`;
}

/** Termilly's part, folded to one row until it's asked for. @param {string} text */
function contractHtml(text) {
  const lines = text.split('\n').filter(l => l.trim()).map(l => `<p>${escapeHtml(l.trim())}</p>`).join('');
  return `<div class="tm-contract"><button type="button" class="tm-contract-head" data-tm-contract aria-expanded="${contractOpen}">${ICONS.lock}<b>Termilly adds this</b>
    <span>${CONTRACT_NOTE}</span><span class="tm-caret">${contractOpen ? ICONS.chevronUp : ICONS.chevronDown}</span></button>
    <div class="tm-contract-body"${contractOpen ? '' : ' hidden'}>${lines}</div></div>`;
}

/** The field and its rows. @param {string} text */
const fieldHtml = text => `<textarea class="field tm-text tm-instructions" ${INSTRUCTIONS_FIELD} aria-label="Instructions" rows="${Math.max(MIN_LINES, text.split('\n').length + 1)}" spellcheck="false">
${escapeHtml(text)}</textarea>`;

/**
 * The member's instructions: a specialist has only its own, with no default to go back to.
 * @param {TeamMemberSpec} m
 */
export function instructionsHtml(m) {
  const texts = textsOf(m);
  if (!texts) return '';
  const head = (/** @type {string} */ chip, /** @type {string} */ reset) => `<div class="tm-ed-head"><b>Instructions</b>${chip}${roleFileButtons()}${reset}</div>`;
  if (m.specialist) {
    return `<div class="tm-instr-box">${head(specialistChip(m.specialist), '')}${modelOfferHtml(m)}${fieldHtml(m.instructions ?? '')}${contractHtml(texts.termilly)}</div>`;
  }
  const state = stateOf(m, texts);
  const text = state === STATE.ours ? texts.current.text : m.instructions ?? '';
  const reset = `<button class="btn small" data-tm-reset data-tm-reset-head${state === STATE.ours ? ' hidden' : ''}>${ICONS.reset}Reset to default</button>`;
  return `<div class="tm-instr-box">${head(chipHtml(state), reset)}${modelOfferHtml(m)}
    ${state === STATE.changed ? noticeHtml(m, texts) : ''}${fieldHtml(text)}${contractHtml(texts.termilly)}</div>`;
}

/**
 * Keeps what's typed: our text, or none, is ours (so a newer default reaches it); anything else is a copy that
 * remembers the version it was made from. The chip, Reset and the notice follow in place.
 * @param {TeamMemberSpec} m
 * @param {string} text
 * @param {Element | null} form
 */
export function typeInstructions(m, text, form) {
  const texts = textsOf(m);
  if (!texts) return;
  // A specialist has no default to compare with: what's typed is what it has.
  if (m.specialist) {
    m.instructions = text;
    return;
  }
  const ours = isOurText(text, texts);
  m.instructions = ours ? null : text;
  m.defaultVersion = ours ? null : m.defaultVersion ?? texts.current.version;
  const state = stateOf(m, texts);
  const chip = form?.querySelector('.tm-instr-box .tm-instr-chip');
  if (chip) chip.outerHTML = chipHtml(state);
  const reset = /** @type {HTMLElement | null} */ (form?.querySelector('[data-tm-reset-head]') ?? null);
  if (reset) reset.hidden = state === STATE.ours;
  const notice = /** @type {HTMLElement | null} */ (form?.querySelector('.tm-notice') ?? null);
  if (notice) notice.hidden = state !== STATE.changed;
}

/**
 * Another role for a member: your text stays, as a copy of the new role's default now.
 * @param {TeamMemberSpec} m
 */
export function changedRole(m) {
  const texts = textsOf(m);
  if (!texts || m.instructions == null) return;
  const ours = isOurText(m.instructions, texts);
  if (ours) m.instructions = null;
  m.defaultVersion = ours ? null : texts.current.version;
}

/** Folds or unfolds Termilly's part, in place so the keyboard stays on its row. @param {Element} head */
function toggleContract(head) {
  contractOpen = !contractOpen;
  head.setAttribute('aria-expanded', String(contractOpen));
  const caret = head.querySelector('.tm-caret');
  if (caret) caret.innerHTML = contractOpen ? ICONS.chevronUp : ICONS.chevronDown;
  const body = /** @type {HTMLElement | null} */ (head.nextElementSibling);
  if (body) body.hidden = !contractOpen;
}

/**
 * A click on Termilly's part, Reset or Keep mine. `drawn` asks for the form again; `changed` says the member is
 * different now. Null: the click was for something else.
 * @param {HTMLElement} target
 * @param {TeamMemberSpec} member
 * @returns {{ drawn: boolean, changed: boolean } | null}
 */
export function clickInstructions(target, member) {
  const head = target.closest('[data-tm-contract]');
  if (head) {
    toggleContract(head);
    return { drawn: false, changed: false };
  }
  const texts = textsOf(member);
  if (!texts) return null;
  if (target.closest('[data-tm-keep]')) member.defaultVersion = texts.current.version;
  else if (target.closest('[data-tm-reset]')) {
    member.instructions = null;
    member.defaultVersion = null;
  } else return null;
  return { drawn: true, changed: true };
}
