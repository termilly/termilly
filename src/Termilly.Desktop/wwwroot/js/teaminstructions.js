// @ts-check
// A member's instructions in Settings › Teams (js/teamform.js): the pen and chip in its row, and the editor that opens
// under it, one at a time. Our default and Termilly's part come from the host (Teams/TeamDefaults.cs). Typing changes
// only the chip, Reset and the notice, in place, so the caret stays where it is.

import { escapeHtml, ICONS } from './ui.js';
import { teams } from './teamstate.js';
import { roleFileButtons, modelOfferHtml } from './teamrolefiles.js';
import { specialistChip, specialistEditorHtml } from './teamspecialist.js';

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

/** The editor that's open: whose team, which row, and whether Termilly's part is unfolded. */
const open = { team: '', row: -1, contract: false };

/** Shows another team's editor state: the same team read again keeps what was open. @param {string} teamId */
export function showInstructionsOf(teamId) {
  if (open.team !== teamId) closeInstructions();
  open.team = teamId;
}

/** The team shown goes by another id (saved as a copy): what was open stays open. @param {string} teamId */
export function moveInstructions(teamId) {
  open.team = teamId;
}

export function closeInstructions() {
  open.row = -1;
  open.contract = false;
}

/** A member was removed: its editor closes, one below it moves up with its member. @param {number} row */
export function removedRow(row) {
  if (row === open.row) closeInstructions();
  else if (row < open.row) open.row--;
}

/** Opens a row's editor, as its pen does. @param {number} row */
export function openRow(row) {
  closeInstructions();
  open.row = row;
}

/** Whether the editor is open under this row. @param {number} row */
export const isOpen = row => open.row === row;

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

/** The pen and chip in a member's row. @param {TeamMemberSpec} m @param {number} row */
export function instructionsCell(m, row) {
  const texts = textsOf(m);
  if (!texts) return '<span class="tm-instr-cell"></span>';
  const shown = isOpen(row);
  const chip = m.specialist ? specialistChip(m.specialist) : chipHtml(stateOf(m, texts));
  return `<span class="tm-instr-cell"><button class="tm-instr${shown ? ' open' : ''}" data-tm-instr="${row}" title="Instructions" aria-label="Instructions" aria-expanded="${shown}">
    ${ICONS.rename}${chip}<span class="tm-caret">${shown ? ICONS.chevronUp : ICONS.chevronDown}</span></button></span>`;
}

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
  return `<div class="tm-contract"><button type="button" class="tm-contract-head" data-tm-contract aria-expanded="${open.contract}">${ICONS.lock}<b>Termilly adds this</b>
    <span>${CONTRACT_NOTE}</span><span class="tm-caret">${open.contract ? ICONS.chevronUp : ICONS.chevronDown}</span></button>
    <div class="tm-contract-body"${open.contract ? '' : ' hidden'}>${lines}</div></div>`;
}

/** The editor under a member's row, when it's the open one. @param {TeamMemberSpec} m @param {number} row */
export function editorHtml(m, row) {
  const texts = textsOf(m);
  if (!texts || !isOpen(row)) return '';
  if (m.specialist) return specialistEditorHtml(m, row, contractHtml(texts.termilly));
  const state = stateOf(m, texts);
  const text = state === STATE.ours ? texts.current.text : m.instructions ?? '';
  const role = m.role.charAt(0).toUpperCase() + m.role.slice(1);
  return `<div class="tm-editor" data-row="${row}"><div class="tm-ed-head"><b>${escapeHtml(role)}</b>${chipHtml(state)}
    ${roleFileButtons()}<button class="btn small" data-tm-reset data-tm-reset-head${state === STATE.ours ? ' hidden' : ''}>${ICONS.reset}Reset to default</button></div>
    ${modelOfferHtml(m)}
    ${state === STATE.changed ? noticeHtml(m, texts) : ''}
    <textarea class="field tm-text tm-instructions" aria-label="Instructions" rows="${Math.max(MIN_LINES, text.split('\n').length + 1)}" spellcheck="false">
${escapeHtml(text)}</textarea>
    ${contractHtml(texts.termilly)}</div>`;
}

/**
 * Keeps what's typed: our text, or none, is ours (so a newer default reaches it); anything else is a copy that
 * remembers the version it was made from. The chips, Reset and the notice follow in place.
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
  for (const chip of form?.querySelectorAll(`[data-row="${open.row}"] .tm-instr-chip`) ?? []) chip.outerHTML = chipHtml(state);
  const reset = /** @type {HTMLElement | null} */ (form?.querySelector('[data-tm-reset-head]'));
  if (reset) reset.hidden = state === STATE.ours;
  const notice = /** @type {HTMLElement | null} */ (form?.querySelector('.tm-notice'));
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
  open.contract = !open.contract;
  head.setAttribute('aria-expanded', String(open.contract));
  const caret = head.querySelector('.tm-caret');
  if (caret) caret.innerHTML = open.contract ? ICONS.chevronUp : ICONS.chevronDown;
  const body = /** @type {HTMLElement | null} */ (head.nextElementSibling);
  if (body) body.hidden = !open.contract;
}

/**
 * A click on the pen or in the editor. `drawn` asks for the form again; `changed` says the team is different now.
 * Null: the click was for something else.
 * @param {HTMLElement} target
 * @param {TeamMemberSpec[]} members
 * @returns {{ drawn: boolean, changed: boolean } | null}
 */
export function clickInstructions(target, members) {
  const pen = /** @type {HTMLElement | null} */ (target.closest('[data-tm-instr]'));
  const head = target.closest('[data-tm-contract]');
  if (head) {
    toggleContract(head);
    return { drawn: false, changed: false };
  }
  if (pen) {
    const row = Number(pen.dataset.tmInstr);
    const shut = isOpen(row);
    if (shut) closeInstructions();
    else openRow(row);
    return { drawn: true, changed: false };
  }
  const member = members[open.row];
  const texts = member && textsOf(member);
  if (!texts) return null;
  if (target.closest('[data-tm-keep]')) member.defaultVersion = texts.current.version;
  else if (target.closest('[data-tm-reset]')) {
    member.instructions = null;
    member.defaultVersion = null;
  } else return null;
  return { drawn: true, changed: true };
}
