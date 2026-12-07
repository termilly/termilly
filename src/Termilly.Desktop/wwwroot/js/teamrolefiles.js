// @ts-check
// Import .md and Export .md in a member's editor (js/teaminstructions.js). The host reads, lists and writes the files
// (Features/RoleFiles.cs). A file's model is only offered. Export sends the form's instructions, never anything added
// to them for a run.

import { escapeHtml, ICONS } from './ui.js';
import { PAGE } from './protocol.js';
import { request } from './host.js';
import { openPopover, closePopover } from './popups.js';
import { showToast, TOAST } from './toasts.js';
import { teams } from './teamstate.js';
import { modelChoices } from './teamfields.js';

/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {{ file: string, name?: string | null, description?: string | null, model?: string | null, instructions: string }} ImportedRole */
/** @typedef {{ label: string, files: { path: string, file: string, description: string }[] }} RoleFileGroup */
/** @typedef {(m: TeamMemberSpec, text: string, form: null) => void} TypeInstructions */

const IMPORT_HEAD = 'Import instructions';
const IMPORT_SUB = 'From this computer and the team\'s last folder';
const NOTHING_TO_EXPORT = 'Write instructions first.';

/** The editor open under a member's row. */
export const EDITOR = '.tm-editor';

/** The model each member's imported file named, till it's taken. @type {WeakMap<TeamMemberSpec, string>} */
const offered = new WeakMap();

export const roleFileButtons = () => `<span class="tm-ed-files"><button type="button" class="btn small" data-tm-import>${ICONS.file}Import .md</button><button type="button" class="btn small" data-tm-export>Export .md</button></span>`;

/** The line offering the file's model, when the member's agent lists it and doesn't have it. @param {TeamMemberSpec} m */
export function modelOfferHtml(m) {
  const model = offered.get(m);
  const choices = modelChoices({ ...m, model: '' });
  if (!model || model === m.model || !Object.hasOwn(choices, model)) return '';
  return `<p class="tm-hint tm-offer">The file's model is ${escapeHtml(choices[model])}.<button type="button" class="btn small" data-tm-use-model>Use it</button></p>`;
}

/**
 * Puts a file into a member: a specialist takes its name, when and instructions; our roles only the instructions.
 * @param {TeamMemberSpec} m
 * @param {ImportedRole} role
 * @param {TypeInstructions} type
 */
export function applyRole(m, role, type) {
  if (role.model) offered.set(m, role.model);
  else offered.delete(m);
  const { specialist } = m;
  if (specialist) {
    specialist.name = role.name || specialist.name;
    specialist.when = role.description || specialist.when;
    specialist.importedFrom = role.file;
    m.instructions = role.instructions;
    return;
  }
  m.defaultVersion = null; // a copy of today's default, whatever the one it replaces was made from
  type(m, role.instructions, null);
}

/** @param {RoleFileGroup[]} groups */
const listHtml = groups => groups.map(g => `<div class="tm-imp-group">${escapeHtml(g.label)}</div>${g.files.map(f => `<button type="button" class="tm-imp" data-path="${escapeHtml(f.path)}">${ICONS.file}<span><b>${escapeHtml(f.file)}</b><small>${escapeHtml(f.description)}</small></span></button>`).join('')}`).join('');

/**
 * The list of files under the button: the path picked, '' for Choose a file, null when it's closed.
 * @param {HTMLElement} anchor
 * @param {RoleFileGroup[]} groups
 * @returns {Promise<string | null>}
 */
function pickFile(anchor, groups) {
  const el = document.createElement('div');
  el.className = 'popover tm-import';
  el.innerHTML = `<div class="tm-imp-head">${IMPORT_HEAD}<span>${IMPORT_SUB}</span></div><div class="tm-imp-list">${listHtml(groups)}</div>
    <div class="tm-imp-foot"><button type="button" class="btn" data-choose>Choose a file</button></div>`;
  return new Promise(resolve => {
    el.addEventListener('click', e => {
      const target = /** @type {HTMLElement} */ (e.target);
      const file = /** @type {HTMLElement | null} */ (target.closest('[data-path]'));
      if (!file && !target.closest('[data-choose]')) return;
      resolve(file?.dataset.path ?? '');
      closePopover(el);
    });
    openPopover(el, anchor, { dynamic: true, onClose: () => resolve(null) });
  });
}

/**
 * Import: true once a file is in the member.
 * @param {HTMLElement} button
 * @param {TeamMemberSpec} m
 * @param {string} teamId
 * @param {TypeInstructions} type
 */
async function importRole(button, m, teamId, type) {
  const { groups } = await request(PAGE.roleFilesList, { teamId });
  const path = await pickFile(button, groups ?? []);
  if (path === null) return false;
  const { role, error } = await request(PAGE.roleFilesImport, { path: path || null });
  if (error) showToast({ text: error, state: TOAST.failed });
  if (!role) return false;
  applyRole(m, role, type);
  return true;
}

/** @param {TeamMemberSpec} m @param {string} teamId */
async function exportRole(m, teamId) {
  const instructions = m.instructions ?? (m.specialist ? '' : teams.roles.find(r => r.role === m.role)?.current.text ?? '');
  if (!instructions.trim()) {
    showToast({ text: NOTHING_TO_EXPORT, state: TOAST.failed });
    return;
  }
  const name = m.specialist?.name.trim() || m.role;
  const { file, error } = await request(PAGE.roleFilesExport, {
    // Claude Code skips an agent file without a description.
    teamId, name, description: m.specialist?.when?.trim() ? m.specialist.when : name, model: m.model, instructions,
  });
  if (error) showToast({ text: error, state: TOAST.failed });
  else if (file) showToast({ text: `Saved ${file}` });
}

/**
 * A click on Import, Export or the offered model. Null: the click was for something else. Else whether the member
 * changed.
 * @param {HTMLElement} target
 * @param {{ id: string, members: TeamMemberSpec[] }} team the team being edited
 * @param {TypeInstructions} type
 * @returns {Promise<boolean> | null}
 */
export function clickRoleFiles(target, team, type) {
  const button = /** @type {HTMLElement | null} */ (target.closest('[data-tm-import], [data-tm-export], [data-tm-use-model]'));
  if (!button) return null;
  const member = team.members[Number(/** @type {HTMLElement} */ (button.closest(EDITOR)).dataset.row)];
  if (button.matches('[data-tm-import]')) return importRole(button, member, team.id, type);
  if (button.matches('[data-tm-export]')) return exportRole(member, team.id).then(() => false);
  member.model = offered.get(member) ?? member.model;
  offered.delete(member);
  return Promise.resolve(true);
}
