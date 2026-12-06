// @ts-check
// The saved goals in Settings › Teams, under the teams: each with its team, and Rename (its name becomes a field) and
// Delete (js/settings/teams.js asks first). It draws what the host has (js/savedgoals.js) and changes nothing itself.

import { escapeHtml, ICONS } from './ui.js';
import { iconHtml, TEAM_ICON } from './teamviews.js';
import { savedGoals, renameSavedGoal } from './savedgoals.js';

/** @typedef {import('./savedgoals.js').SavedGoal} SavedGoal */

/** The goal being renamed, or null. @type {string | null} */
let renamingId = null;

/** What is typed in the name's field: kept here, as the list is drawn again when the teams or goals change. */
let draft = '';

/** The goal being renamed. */
export const renaming = () => renamingId;

/** Whether a goal's name is being typed. */
export const isRenaming = () => renamingId !== null;

/** Keeps what is typed in the name's field. @param {string} text */
export const savedGoalsTyped = text => { draft = text; };

/** The field a name is typed in. */
export const NAME_FIELD = '[data-sg-name]';

/** A name's field, with its Save and Cancel. @param {SavedGoal} g */
const editHtml = g => `<div class="tm-def tm-saved on"><span class="tm-def-name"><input class="field" data-sg-name value="${escapeHtml(draft)}" aria-label="Name" spellcheck="false"></span>
  <button class="btn primary" data-sg-save="" data-sg-id="${escapeHtml(g.id)}">Save</button><button class="btn" data-sg-cancel>Cancel</button></div>`;

/** One goal: its name and its team, with Rename and Delete. @param {SavedGoal} g @param {string} team */
const rowHtml = (g, team) => `<div class="tm-def tm-saved">${iconHtml(TEAM_ICON, 'tm-team-ic')}<span class="tm-def-name">${escapeHtml(g.name)}</span>
  ${team ? `<span class="tm-saved-team">${escapeHtml(team)}</span>` : ''}
  <button class="pane-btn" data-sg-rename="" data-sg-id="${escapeHtml(g.id)}" title="Rename">${ICONS.rename}</button><button class="pane-btn" data-sg-delete="" data-sg-id="${escapeHtml(g.id)}" title="Delete">${ICONS.trash}</button></div>`;

/**
 * The list, or nothing while there are no saved goals.
 * @param {SavedGoal[]} goals
 * @param {{ id: string, name: string }[]} teams the teams there are: a goal whose team is gone shows none
 */
export function savedGoalsHtml(goals, teams) {
  if (!goals.length) return '';
  const rows = goals.map(g => (g.id === renamingId ? editHtml(g) : rowHtml(g, teams.find(t => t.id === g.teamId)?.name ?? ''))).join('');
  return `<h3 class="tm-saved-head">Saved goals</h3><div class="tm-team-list tm-saved-list">${rows}</div>`;
}

/** @param {{ closest: (selector: string) => any }} target @param {string} attribute the data attribute's selector */
const idOf = (target, attribute) => /** @type {string | null} */ (target.closest(attribute)?.dataset.sgId ?? null);

/** The id of the goal whose Delete was clicked, or null. @param {{ closest: (selector: string) => any }} target */
export const deleteClicked = target => idOf(target, '[data-sg-delete]');

/**
 * Takes a click in the list: Rename, Save or Cancel. Save sends the new name (not an empty one) and shows the list
 * again at once; the host's state follows.
 * @param {{ closest: (selector: string) => any }} target
 * @param {{ redraw?: () => void, failed?: (why: string) => void }} [then] redraw: the list shows something else; failed: the host couldn't write the new name
 * @returns {boolean} whether it was a click in the list
 */
export function savedGoalsClick(target, { redraw = () => {}, failed = () => {} } = {}) {
  const rename = idOf(target, '[data-sg-rename]');
  const save = idOf(target, '[data-sg-save]');
  if (rename !== null) {
    renamingId = rename;
    draft = savedGoals.list.find(g => g.id === rename)?.name ?? '';
  }
  else if (save !== null) {
    const name = draft.trim();
    if (!name) return true; // the field stays: a goal needs a name
    renamingId = null;
    renameSavedGoal(save, name).catch(e => failed(e.message));
  } else if (target.closest('[data-sg-cancel]')) renamingId = null;
  else return deleteClicked(target) !== null;
  redraw();
  return true;
}
