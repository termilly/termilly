// @ts-check
// Settings › Teams › Teams (js/settings/teams.js shows it): the team picked, to change (js/teamform.js), its menus and
// dialogs, and the saved goals under it, with Save and Cancel only while it differs from what's saved.

import { ICONS } from './ui.js';
import { showMenu } from './popups.js';
import { teams } from './teamstate.js';
import {
  editTeam, isEditing, editedId, hasChanges, drawForm, inputForm, clickForm, duplicateShown, deleteShown, shownTeam,
  startNewTeam, addMembers, removeLine, renameShown,
} from './teamform.js';
import { switchTeam } from './teamswitch.js';
import { pickMembers, askTeamName, RENAME } from './teampickmembers.js';
import { savedGoals } from './savedgoals.js';
import { savedGoalsHtml } from './savedgoalslist.js';

/** Where the picked team's form is drawn. */
const FORM_PLACE = '.tm-form-place';
/** Save and Cancel, at the window's foot. */
const SAVE_BAR = '.tm-save-bar';

/** The team shown last, picked again after a save. */
let lastId = '';

/** @typedef {{ redraw: () => void, editMember: (id: string) => void }} TabActions what the tab asks of the page: to be drawn again, to show a member */

const saveBarHtml = () => `<div class="tm-save-bar"${hasChanges() ? '' : ' hidden'}><div><span>Unsaved changes</span><button class="btn" data-tm-cancel>Cancel</button><button class="btn primary" data-tm-save>Save team</button></div></div>`;

/**
 * A team is always being shown: the one being made or changed, else the one shown last, else the first. None until the
 * host's teams are in.
 */
export function pickOne() {
  if (isEditing() || !teams.loaded) return;
  editTeam(teams.list.some(t => t.id === lastId) ? lastId : teams.list[0]?.id ?? '');
}

/** The tab's markup; the form is drawn into it once it's in the page. */
export function teamsTabHtml() {
  pickOne();
  const none = teams.loaded && !teams.list.length ? '<p class="tm-hint">No teams yet. Make one with New team.</p>' : '';
  return `${none}<div class="tm-form-place"></div>${savedGoalsHtml(savedGoals.list, teams.list)}${saveBarHtml()}`;
}

/** The form of the picked team, in its place. @param {ParentNode} root */
export function drawTeamsTab(root) {
  const place = /** @type {HTMLElement | null} */ (root.querySelector(FORM_PLACE));
  if (!place) return;
  pickOne();
  lastId = editedId() ?? lastId;
  drawForm(place);
}

/** Shows Save and Cancel while there's something to save, in place, so the caret stays where it is. @param {ParentNode} root */
export function showSaveBar(root) {
  const bar = /** @type {HTMLElement | null} */ (root.querySelector(SAVE_BAR));
  if (bar) bar.hidden = !hasChanges();
}

/** New team: its name and members, then it's written and shown. @param {() => void} redraw */
export async function askNewTeam(redraw) {
  const picked = await pickMembers({ lines: [], create: true });
  if (!picked) return;
  void startNewTeam(picked.name, picked.ids);
  redraw();
}

/** The teams to switch to, the one shown ticked. @param {HTMLElement} button @param {() => void} redraw */
const openTeamPicker = (button, redraw) => showMenu(teams.list.map(t => ({
  label: t.name, picked: t.id === editedId(), action: () => { if (t.id !== editedId()) void switchTeam(t.id, redraw); },
})), button);

/** What's done to the whole team: a new one not saved yet can only be renamed. @param {HTMLElement} button @param {() => void} redraw */
function openTeamMenu(button, redraw) {
  const team = shownTeam();
  if (!team) return;
  const rename = { label: RENAME, icon: ICONS.rename, action: () => askTeamName(team).then(name => { if (name && renameShown(name)) redraw(); }) };
  const saved = button.dataset.tmUnsaved === undefined ? [
    { label: 'Duplicate', icon: ICONS.copy, action: () => { duplicateShown(); redraw(); } },
    { label: 'Delete', icon: ICONS.trash, danger: true, action: () => { deleteShown().then(deleted => { if (deleted) redraw(); }); } },
  ] : [];
  showMenu([rename, ...saved], button);
}

/** A member's row menu. @param {HTMLElement} button @param {TabActions} page */
function openLineMenu(button, page) {
  const row = Number(button.dataset.tmLineMore);
  const id = shownTeam()?.members[row]?.member;
  showMenu([
    ...(id ? [{ label: 'Edit member', icon: ICONS.rename, action: () => page.editMember(id) }] : []),
    { label: 'Remove from team', icon: ICONS.close, action: () => { if (removeLine(row)) page.redraw(); } },
  ], button);
}

/** Add members: the saved members not in the team yet. @param {() => void} redraw */
async function askAddMembers(redraw) {
  const team = shownTeam();
  const picked = team ? await pickMembers({ lines: team.members, create: false }) : null;
  if (picked && addMembers(picked.ids)) redraw();
}

/**
 * A click in the tab, past the saved goals.
 * @param {HTMLElement} target
 * @param {TabActions} page
 */
export function clickTeamsTab(target, page) {
  const at = (/** @type {string} */ selector) => /** @type {HTMLElement | null} */ (target.closest(selector));
  const picker = at('[data-tm-pick-team]');
  const more = at('[data-tm-more]');
  const line = at('[data-tm-line-more]');
  if (picker) openTeamPicker(picker, page.redraw);
  else if (more) openTeamMenu(more, page.redraw);
  else if (line) openLineMenu(line, page);
  else if (at('[data-tm-add-members]')) void askAddMembers(page.redraw);
  else if (clickForm(target)) page.redraw();
}

/** Typing or picking in the form. @param {HTMLElement} field @param {ParentNode} root */
export function typedInTeamsTab(field, root) {
  inputForm(field);
  showSaveBar(root);
}
